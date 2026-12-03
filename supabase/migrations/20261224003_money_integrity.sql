-- 20261224003_money_integrity
-- ===================================================================
-- Money audit (owner, 2026-12-03): one financial truth for sales, payments, refunds, money
-- balances and the books, online or offline. Found on a test DB built from the migrations:
--
--  1. A C2B confirmation that arrived AFTER the sale carrying its code (an offline sale synced
--     first, or a late callback) was never linked to that sale. It waited as "unclaimed", and
--     "Walk-in payment" then counted the same money a second time (money +100 for one 100 sale).
--     Fix: record_till_payment links it to the sale by its code; handle_till_payment refuses to
--     record a code a sale already counted; allocate_till_payment sends it to that sale first.
--  2. A refund could pay out cash for a credit sale nobody had paid yet. Fix: money back (or into
--     the wallet) is capped at what the sale actually received; the rest comes off the debt.
--  3. A refund retried after a lost reply made a second credit note. Fix: clientRef idempotency key.
--  4. An M-Pesa / Airtel / bank / card refund was counted as paid out the moment it was written.
--     Fix: it is "pending" (owed to the customer, books: Refunds to pay) until the code of the money
--     sent back is recorded (complete_refund), or "failed" with a reason (fail_refund). Cash is
--     paid at the counter and completes at once. New books source: refund_payout (money rule 3).
--  5. A sale the server refused during offline sync stayed on the phone only. Fix: the device
--     reports it (sale_sync_issues); it shows in reconciliation until it syncs or is discarded
--     with a reason. A sale arriving with that reference closes the issue by itself.
--  6. Reconciliation: money_reconciliation() lists every difference with a category (timing,
--     adjust, investigate), its age and the action that resolves it. It never changes records.
--
-- Nothing here moves money by itself except complete_refund (one money row + its books entry).

-- 1. Refund status on credit notes -----------------------------------------------------------
ALTER TABLE public.credit_notes
    ADD COLUMN IF NOT EXISTS client_ref       text,
    ADD COLUMN IF NOT EXISTS refund_status    text,
    ADD COLUMN IF NOT EXISTS refund_due       boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS refund_reference text,
    ADD COLUMN IF NOT EXISTS refund_paid_at   timestamptz,
    ADD COLUMN IF NOT EXISTS refund_paid_by   text,
    ADD COLUMN IF NOT EXISTS refund_note      text;
COMMENT ON COLUMN public.credit_notes.client_ref IS 'Idempotency key from the device: the same refund request twice returns the first.';
COMMENT ON COLUMN public.credit_notes.refund_status IS 'Money back only: pending (owed, not paid out), completed (paid, money moved), failed (a payout attempt failed; still owed).';
COMMENT ON COLUMN public.credit_notes.refund_due IS 'Recorded before it was paid: the books hold it in Refunds to pay until refund_payout posts the money.';
COMMENT ON COLUMN public.credit_notes.refund_reference IS 'Code of the money sent back (M-Pesa / Airtel code, bank or card reference).';

-- Every money refund made before this was paid out at once.
UPDATE public.credit_notes
SET refund_status = 'completed', refund_paid_at = COALESCE(refund_paid_at, created_at), refund_paid_by = COALESCE(refund_paid_by, created_by)
WHERE settlement = 'refund' AND refund_status IS NULL;
-- Run the deferred books triggers this fired now, so the table can be altered below.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE public.credit_notes DROP CONSTRAINT IF EXISTS credit_notes_refund_status_check;
ALTER TABLE public.credit_notes ADD CONSTRAINT credit_notes_refund_status_check CHECK (
    (settlement = 'refund' AND refund_status IN ('pending', 'completed', 'failed'))
    OR (settlement <> 'refund' AND refund_status IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS credit_notes_client_ref_uniq ON public.credit_notes (business_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS credit_notes_refund_ref_uniq ON public.credit_notes (business_id, refund_reference) WHERE refund_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS credit_notes_refund_open_idx ON public.credit_notes (business_id) WHERE refund_status IN ('pending', 'failed');

-- Money rule 4: a paid refund's money record can't be changed; an owed one only moves forward.
CREATE OR REPLACE FUNCTION public.fn_credit_note_refund_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF OLD.refund_status = 'completed' AND (
        NEW.refund_status IS DISTINCT FROM OLD.refund_status OR NEW.refund_method IS DISTINCT FROM OLD.refund_method
        OR NEW.refund_reference IS DISTINCT FROM OLD.refund_reference
        -- create_credit_note fills the totals right after the row is written (total still 0).
        OR (COALESCE(OLD.total, 0) <> 0 AND NEW.total IS DISTINCT FROM OLD.total)
        OR NEW.settlement IS DISTINCT FROM OLD.settlement OR NEW.refund_due IS DISTINCT FROM OLD.refund_due) THEN
        RAISE EXCEPTION 'A paid refund can''t be changed. Record a new sale for the customer if the refund was wrong.';
    END IF;
    IF OLD.refund_status IN ('pending', 'failed') AND NEW.refund_status IS DISTINCT FROM OLD.refund_status
       AND NEW.refund_status NOT IN ('completed', 'failed') THEN
        RAISE EXCEPTION 'A refund owed to the customer can only be paid or marked failed.';
    END IF;
    IF OLD.refund_due IS DISTINCT FROM NEW.refund_due OR OLD.client_ref IS DISTINCT FROM NEW.client_ref THEN
        RAISE EXCEPTION 'This refund''s record can''t be changed.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_credit_note_refund_guard ON public.credit_notes;
CREATE TRIGGER trg_credit_note_refund_guard BEFORE UPDATE ON public.credit_notes
    FOR EACH ROW EXECUTE FUNCTION public.fn_credit_note_refund_guard();

-- Who did what to a refund, kept in the audit log like products and purchases.
DROP TRIGGER IF EXISTS trg_audit_row_change ON public.credit_notes;
CREATE TRIGGER trg_audit_row_change AFTER INSERT OR DELETE OR UPDATE ON public.credit_notes
    FOR EACH ROW EXECUTE FUNCTION public.fn_audit_row_change();

-- "Refunds to pay": a liability, like "We owe riders".
CREATE OR REPLACE FUNCTION public.acc_refunds_due(p_business_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id uuid;
BEGIN
    SELECT id INTO v_id FROM public.acc_accounts WHERE business_id = p_business_id AND system_key = 'refunds_due';
    IF v_id IS NULL THEN
        PERFORM public.acc_ensure_accounts(p_business_id);
        INSERT INTO public.acc_accounts (business_id, code, name, type, system_key, description)
        SELECT p_business_id,
               (SELECT MIN(c)::text FROM generate_series(2160, 2199) c
                WHERE NOT EXISTS (SELECT 1 FROM public.acc_accounts y WHERE y.business_id = p_business_id AND y.code = c::text)),
               'Refunds to pay', 'liability', 'refunds_due', 'Refunds agreed with customers and not yet paid out'
        ON CONFLICT DO NOTHING;
        SELECT id INTO v_id FROM public.acc_accounts WHERE business_id = p_business_id AND system_key = 'refunds_due';
    END IF;
    RETURN v_id;
END;
$$;
ALTER FUNCTION public.acc_refunds_due(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.acc_refunds_due(uuid) FROM PUBLIC, anon, authenticated;

-- 2. Books -----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."acc_sales_doc_lines"("p_type" "text", "p_id" "uuid") RETURNS TABLE("b" "uuid", "d" "date", "m" "text", "l" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_lines JSONB := '[]'::JSONB;
    v_dl    public.sales_deliveries%ROWTYPE;
    v_i     public.sales_invoices%ROWTYPE;
    v_p     public.invoice_payments%ROWTYPE;
    v_c     public.credit_notes%ROWTYPE;
    v_o     TEXT;
    v_party TEXT;
    v_to    UUID;
BEGIN
    IF p_type = 'sales_delivery' THEN
        SELECT * INTO v_dl FROM public.sales_deliveries WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        SELECT number || '   ' || customer_name INTO v_o FROM public.sales_orders WHERE id = v_dl.order_id;
        IF v_dl.cancelled_at IS NULL AND v_dl.total_cost > 0 THEN
            v_lines := public.acc_l(v_lines, public.acc_account(v_dl.business_id, 'cogs'), v_dl.total_cost);
            v_lines := public.acc_l(v_lines, public.acc_account(v_dl.business_id, 'inventory'), -v_dl.total_cost);
        END IF;
        RETURN QUERY SELECT v_dl.business_id, (v_dl.delivered_at AT TIME ZONE 'Africa/Nairobi')::DATE,
            'Delivery ' || v_dl.number || ' (order ' || COALESCE(v_o, '') || ')', v_lines;

    ELSIF p_type = 'sales_invoice' THEN
        SELECT * INTO v_i FROM public.sales_invoices WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        IF v_i.status <> 'void' THEN
            v_party := COALESCE(v_i.customer_id::TEXT, 'name:' || lower(v_i.customer_name));
            v_lines := public.acc_l(v_lines, public.acc_account(v_i.business_id, 'receivable'), v_i.total, 'customer', v_party, v_i.customer_name);
            v_lines := public.acc_l(v_lines, public.acc_account(v_i.business_id, 'sales'), -v_i.subtotal);
            v_lines := public.acc_l(v_lines, public.acc_account(v_i.business_id, 'delivery'), -v_i.delivery_fee);
            v_lines := public.acc_l(v_lines, public.acc_account(v_i.business_id, 'vat'), -v_i.vat_total);
        END IF;
        RETURN QUERY SELECT v_i.business_id, v_i.issue_date, 'Invoice ' || v_i.number || '   ' || v_i.customer_name, v_lines;

    ELSIF p_type = 'invoice_payment' THEN
        SELECT * INTO v_p FROM public.invoice_payments WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        SELECT * INTO v_i FROM public.sales_invoices WHERE id = v_p.invoice_id;
        IF v_p.voided_at IS NULL THEN
            v_party := COALESCE(v_i.customer_id::TEXT, 'name:' || lower(v_i.customer_name));
            IF v_p.payment_id IS NOT NULL THEN
                -- The payment itself sits in "not matched"; this moves it to the invoice.
                v_lines := public.acc_l(v_lines, public.acc_account(v_p.business_id, 'unmatched'), v_p.amount);
            ELSE
                v_lines := public.acc_l(v_lines, public.acc_account(v_p.business_id, public.acc_money_key(v_p.method)), v_p.amount);
            END IF;
            v_lines := public.acc_l(v_lines, public.acc_account(v_p.business_id, 'receivable'), -v_p.amount, 'customer', v_party, v_i.customer_name);
        END IF;
        RETURN QUERY SELECT v_p.business_id, (v_p.paid_at AT TIME ZONE 'Africa/Nairobi')::DATE,
            'Invoice ' || v_i.number || ' paid (' || v_p.method || ')' || COALESCE('   ' || v_p.reference, ''), v_lines;

    ELSIF p_type = 'credit_note' THEN
        SELECT * INTO v_c FROM public.credit_notes WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_party := COALESCE(v_c.customer_id::TEXT, 'name:' || lower(v_c.customer_name));
        IF v_c.invoice_id IS NOT NULL THEN
            SELECT 'invoice ' || number INTO v_o FROM public.sales_invoices WHERE id = v_c.invoice_id;
        ELSE
            v_o := 'sale ' || public.fn_receipt_number(v_c.transaction_id);
        END IF;
        v_to := CASE v_c.settlement
            WHEN 'refund' THEN CASE WHEN v_c.refund_due THEN public.acc_refunds_due(v_c.business_id)
                                    ELSE public.acc_account(v_c.business_id, public.acc_money_key(v_c.refund_method)) END
            WHEN 'wallet' THEN public.acc_account(v_c.business_id, 'wallets')
            ELSE public.acc_account(v_c.business_id, 'receivable') END;
        v_lines := public.acc_l(v_lines, public.acc_account(v_c.business_id, 'sales'), v_c.subtotal);
        v_lines := public.acc_l(v_lines, public.acc_account(v_c.business_id, 'vat'), v_c.vat_total);
        IF v_c.settlement = 'refund' THEN
            v_lines := public.acc_l(v_lines, v_to, -v_c.total);
        ELSE
            v_lines := public.acc_l(v_lines, v_to, -v_c.total, 'customer', v_party, v_c.customer_name);
        END IF;
        IF v_c.return_stock AND v_c.cost_total > 0 THEN
            v_lines := public.acc_l(v_lines, public.acc_account(v_c.business_id, 'inventory'), v_c.cost_total);
            v_lines := public.acc_l(v_lines, public.acc_account(v_c.business_id, 'cogs'), -v_c.cost_total);
        END IF;
        RETURN QUERY SELECT v_c.business_id, v_c.issue_date,
            'Credit note ' || v_c.number || ' (' || COALESCE(v_o, '') || ')   ' || v_c.customer_name, v_lines;

    ELSIF p_type = 'refund_payout' THEN
        -- 20261224003: a refund recorded as "to pay" and paid later. Paying it clears what we owe
        -- the customer and takes the money from the account it was paid from.
        SELECT * INTO v_c FROM public.credit_notes WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        IF v_c.settlement = 'refund' AND v_c.refund_due AND v_c.refund_status = 'completed' AND v_c.total > 0 THEN
            v_party := COALESCE(v_c.customer_id::TEXT, 'name:' || lower(v_c.customer_name));
            v_lines := public.acc_l(v_lines, public.acc_refunds_due(v_c.business_id), v_c.total, 'customer', v_party, v_c.customer_name);
            v_lines := public.acc_l(v_lines, public.acc_account(v_c.business_id, public.acc_money_key(v_c.refund_method)), -v_c.total);
        END IF;
        RETURN QUERY SELECT v_c.business_id, COALESCE((v_c.refund_paid_at AT TIME ZONE 'Africa/Nairobi')::DATE, v_c.issue_date),
            'Refund ' || v_c.number || ' paid (' || COALESCE(v_c.refund_method, '') || ')'
            || COALESCE('   ' || v_c.refund_reference, '') || '   ' || v_c.customer_name, v_lines;
    END IF;
END;
$$;


ALTER FUNCTION public.acc_sales_doc_lines(text, uuid) OWNER TO postgres;

CREATE OR REPLACE FUNCTION "public"."acc_post_source"("p_type" "text", "p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
    v_b      UUID;
    v_date   DATE;
    v_memo   TEXT;
    v_lines  JSONB := '[]'::JSONB;
    t        public.transactions%ROWTYPE;
    e        public.expenses%ROWTYPE;
    cl       public.customer_ledger%ROWTYPE;
    py       public.payments%ROWTYPE;
    pu       public.purchases%ROWTYPE;
    sp       public.supplier_payments%ROWTYPE;
    ia       public.inventory_adjustments%ROWTYPE;
    v_cost   NUMERIC;
    v_goods  NUMERIC;
    v_deliv  NUMERIC;
    v_owed   NUMERIC;
    v_money  NUMERIC;
    v_method TEXT;
    v_cname  TEXT;
    v_code   TEXT;
    v_ref    TEXT;
    v_rest   NUMERIC;
    v_party  TEXT;
BEGIN
    IF p_type = 'sale' THEN
        SELECT * INTO t FROM public.transactions WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := t.business_id;
        v_date := (t.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_cname := COALESCE(NULLIF(t.customer_name, ''), 'Walk-in');
        v_memo := 'Sale ' || public.fn_receipt_number(t.id) || '   ' || v_cname;
        IF t.deleted_at IS NULL THEN
            v_deliv := CASE WHEN t.is_delivery THEN COALESCE(t.delivery_fee, 0) ELSE 0 END;
            v_goods := t.final_total - COALESCE(t.tax, 0) - v_deliv;
            IF t.payment_method IN ('Credit_Debt', 'Credit') THEN
                v_money := COALESCE(t.amount_paid, 0);
                v_method := 'Cash';
            ELSE
                v_money := t.final_total - COALESCE(t.wallet_applied, 0);
                v_method := t.payment_method::TEXT;
            END IF;
            v_owed := t.final_total - v_money - COALESCE(t.wallet_applied, 0);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), v_money);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), t.wallet_applied, 'customer', t.customer_id::TEXT, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), v_owed, 'customer', t.customer_id::TEXT, v_cname);
            -- Promotion codes (20261126003): sales at the price before the code, the code's
            -- discount on its own line, so the books show what promotions cost.
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'sales'), -(v_goods + COALESCE(t.promotion_discount, 0)));
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'promo_discounts'), COALESCE(t.promotion_discount, 0));
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'delivery'), -v_deliv);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'vat'), -COALESCE(t.tax, 0));
            SELECT COALESCE(SUM(ti.quantity * COALESCE(ti.unit_cost, p.cost, 0)), 0) INTO v_cost
            FROM public.transaction_items ti
            LEFT JOIN public.products p ON p.id = ti.product_id
            WHERE ti.transaction_id = t.id;
            v_cost := round(v_cost, 2);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'cogs'), v_cost);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), -v_cost);
        END IF;

    ELSIF p_type = 'expense' THEN
        SELECT * INTO e FROM public.expenses WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := e.business_id;
        v_date := (e.date AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_memo := CASE WHEN e.source = 'petty_cash' THEN 'Petty cash: ' ELSE 'Expense: ' END
                  || COALESCE(e.category, 'Other') || COALESCE('   ' || NULLIF(e.description, ''), '');
        IF e.deleted_at IS NULL AND e.amount > 0 AND e.rider_payment THEN
            -- Rider pay (20261130004): paying a rider settles what is owed; the spending was booked on the
            -- delivery's day (source 'rider_pay').
            SELECT l.rider_key, l.rider_name INTO v_party, v_cname
            FROM public.rider_pay_links l WHERE l.expense_id = e.id LIMIT 1;
            v_memo := CASE WHEN e.source = 'petty_cash' THEN 'Petty cash: ' ELSE '' END
                      || 'Paid rider (' || COALESCE(e.payment_method, 'Cash') || ')   ' || COALESCE(NULLIF(e.description, ''), v_cname, 'Rider');
            v_lines := public.acc_l(v_lines, public.acc_rider_payable(v_b), e.amount, 'rider', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(COALESCE(e.payment_method, 'Cash'))), -e.amount);
        ELSIF e.deleted_at IS NULL AND e.amount > 0 THEN
            v_lines := public.acc_l(v_lines, public.acc_expense_account(v_b, e.category), e.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(COALESCE(e.payment_method, 'Cash'))), -e.amount);
        END IF;

    ELSIF p_type = 'cledger' THEN
        -- Customer money that is not part of a sale. Rows are never changed once written.
        SELECT * INTO cl FROM public.customer_ledger WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := cl.business_id;
        v_date := (cl.created_at AT TIME ZONE 'Africa/Nairobi')::DATE;
        SELECT name INTO v_cname FROM public.customers WHERE id = cl.customer_id;
        v_cname := COALESCE(v_cname, 'Customer');
        v_party := cl.customer_id::TEXT;
        v_ref := COALESCE(cl.reference_id, '');

        -- Payment method: the payment this row came from, else the note ("… via M-Pesa"), else cash.
        v_method := NULL;
        IF v_ref ~ '^void-[0-9a-f-]{36}-' THEN
            SELECT method INTO v_method FROM public.payments WHERE id = substring(v_ref FROM 6 FOR 36)::UUID;
        ELSIF v_ref ~ '-(debt-payment|wallet-topup)$' THEN
            SELECT method INTO v_method FROM public.payments
            WHERE business_id = cl.business_id AND reference_code = regexp_replace(v_ref, '-(debt-payment|wallet-topup)$', '');
        END IF;
        IF v_method IS NULL THEN
            v_method := COALESCE(substring(cl.note FROM 'via (M-Pesa|Airtel Money|Cash|Card|Bank)'), 'Cash');
        END IF;

        IF cl.type = 'debt_payment' AND v_ref LIKE 'redeem-%' THEN
            v_memo := 'Debt paid with loyalty points   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'loyalty'), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'debt_payment' THEN
            v_memo := 'Debt payment (' || v_method || ')   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'wallet_topup' AND v_ref NOT LIKE 'merge-%' THEN
            v_memo := 'Wallet top-up (' || v_method || ')   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL AND v_ref LIKE 'void-%' THEN
            v_memo := 'Voided wallet top-up (' || v_method || ')   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), -cl.amount);
        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL THEN
            v_memo := 'Wallet money paid debt   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'debt_adjustment' AND v_ref LIKE 'void-%' THEN
            v_memo := 'Voided debt payment (' || v_method || ')   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), -cl.amount);
        ELSIF cl.type IN ('debt_adjustment', 'debt_creation') AND cl.transaction_id IS NULL AND v_ref NOT LIKE 'merge-%' THEN
            v_memo := 'Debt added by hand   ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'opening'), -cl.amount);
        ELSE
            RETURN; -- part of a sale (the sale posts it) or moved between merged customers
        END IF;

    ELSIF p_type = 'payment' THEN
        -- Only the part of a payment that is not applied to a customer's debt or wallet
        -- (those parts post from the customer ledger).
        SELECT * INTO py FROM public.payments WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := py.business_id;
        v_date := (COALESCE(py.date, py.created_at) AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_memo := 'Payment ' || COALESCE(py.reference_code, '') || ' (' || py.method || ')   ' || COALESCE(py.customer_name, py.sender_name, 'Walk-in');
        v_rest := py.amount - COALESCE(py.debt_applied, 0) - COALESCE(py.wallet_applied, 0);
        IF py.status = 'Success' AND v_rest > 0 THEN
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(py.method)), v_rest);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'unmatched'), -v_rest, 'customer', py.customer_id::TEXT, COALESCE(py.customer_name, py.sender_name));
        END IF;

    ELSIF p_type = 'purchase' THEN
        SELECT * INTO pu FROM public.purchases WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := pu.business_id;
        v_date := (COALESCE(pu.received_at, pu.date) AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_code := COALESCE(NULLIF(pu.reference_number, ''), 'PO-' || upper(left(replace(pu.id::TEXT, '-', ''), 8)));
        v_memo := 'Purchase ' || v_code || ' received   ' || COALESCE(pu.supplier_name, 'Supplier');
        IF pu.status = 'Received' AND pu.total_amount > 0
           AND NOT EXISTS (SELECT 1 FROM public.purchase_receipts r WHERE r.purchase_id = pu.id) THEN
            v_party := COALESCE(pu.supplier_id::TEXT, 'name:' || lower(trim(COALESCE(pu.supplier_name, ''))));
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), pu.total_amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'payable'), -pu.total_amount, 'supplier', v_party, pu.supplier_name);
        END IF;

    ELSIF p_type = 'supplier_payment' THEN
        SELECT * INTO sp FROM public.supplier_payments WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := sp.business_id;
        v_date := (sp.paid_at AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_memo := 'Paid supplier (' || sp.method || ')   ' || sp.supplier_name || COALESCE('   ' || NULLIF(sp.reference, ''), '');
        IF sp.voided_at IS NULL THEN
            v_party := COALESCE(sp.supplier_id::TEXT, 'name:' || lower(trim(sp.supplier_name)));
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'payable'), sp.amount, 'supplier', v_party, sp.supplier_name);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(sp.method)), -sp.amount);
        END IF;

    ELSIF p_type = 'stock_adj' THEN
        SELECT * INTO ia FROM public.inventory_adjustments WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := ia.business_id;
        v_date := (ia.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_memo := ia.type::TEXT || ': ' || COALESCE(ia.product_name, '') || COALESCE('   ' || NULLIF(ia.reason, ''), '');
        IF ia.deleted_at IS NULL AND ia.type::TEXT = 'Restock' AND ia.reason = 'Opening stock' THEN
            -- Stock a product started with (20261119001): it was there before the books.
            SELECT COALESCE(cost, 0) INTO v_cost FROM public.products WHERE id = ia.product_id;
            v_cost := round(COALESCE(v_cost, 0) * COALESCE(ia.quantity_adjusted, 0), 2);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), v_cost);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'opening'), -v_cost);
        ELSIF ia.deleted_at IS NULL
           AND (ia.type::TEXT IN ('Damage', 'Production Waste')
                OR (ia.type::TEXT = 'Reconciliation' AND COALESCE(ia.reason, '') <> 'Sold')) THEN
            SELECT COALESCE(cost, 0) INTO v_cost FROM public.products WHERE id = ia.product_id;
            v_cost := round(COALESCE(v_cost, 0) * COALESCE(ia.quantity_adjusted, 0), 2);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), v_cost);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'stock_loss'), -v_cost);
        END IF;

    ELSIF p_type IN ('sales_delivery', 'sales_invoice', 'invoice_payment', 'credit_note', 'refund_payout') THEN
        -- Quotes & invoices (20261117001).
        SELECT r.b, r.d, r.m, r.l INTO v_b, v_date, v_memo, v_lines FROM public.acc_sales_doc_lines(p_type, p_id) r;
        IF v_b IS NULL THEN RETURN; END IF;

    ELSIF p_type IN ('purchase_receipt', 'supplier_bill', 'supplier_return', 'transfer_out', 'transfer_close', 'transfer_in') THEN
        -- Buying and transfers (20261118001).
        SELECT r.b, r.d, r.m, r.l INTO v_b, v_date, v_memo, v_lines FROM public.acc_buying_lines(p_type, p_id) r;
        IF v_b IS NULL THEN RETURN; END IF;

    ELSIF p_type = 'referral_reward' THEN
        -- Referral wallet credit (20261126003).
        SELECT r.b, r.d, r.m, r.l INTO v_b, v_date, v_memo, v_lines FROM public.acc_referral_lines(p_id) r;
        IF v_b IS NULL THEN RETURN; END IF;

    ELSIF p_type = 'rider_pay' THEN
        -- Rider pay (20261130004): delivery pay owed to a rider, on the delivery's day.
        SELECT r.b, r.d, r.m, r.l INTO v_b, v_date, v_memo, v_lines FROM public.acc_rider_pay_lines(p_id) r;
        IF v_b IS NULL THEN RETURN; END IF;

    ELSE
        RAISE EXCEPTION 'Unknown source %', p_type;
    END IF;

    IF v_b IS NULL OR NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_b) THEN
        RETURN;
    END IF;
    PERFORM public.acc_apply(v_b, p_type, p_id, v_date, v_memo, v_lines);
    DELETE FROM public.acc_post_errors WHERE source_type = p_type AND source_id = p_id;
END;
$_$;

ALTER FUNCTION public.acc_post_source(text, uuid) OWNER TO postgres;

CREATE OR REPLACE FUNCTION "public"."acc_source_ids"("p_business_id" "uuid", "p_type" "text", "p_offset" integer, "p_limit" integer) RETURNS SETOF "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
    IF p_type = 'sale' THEN
        RETURN QUERY SELECT id FROM public.transactions WHERE business_id = p_business_id ORDER BY timestamp, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'expense' THEN
        RETURN QUERY SELECT id FROM public.expenses WHERE business_id = p_business_id ORDER BY date, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'cledger' THEN
        RETURN QUERY SELECT id FROM public.customer_ledger WHERE business_id = p_business_id
            AND type IN ('debt_payment', 'wallet_topup', 'wallet_usage', 'debt_adjustment', 'debt_creation')
            AND (transaction_id IS NULL) ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'payment' THEN
        RETURN QUERY SELECT id FROM public.payments WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'purchase' THEN
        RETURN QUERY SELECT id FROM public.purchases WHERE business_id = p_business_id ORDER BY date, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'supplier_payment' THEN
        RETURN QUERY SELECT id FROM public.supplier_payments WHERE business_id = p_business_id ORDER BY paid_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'stock_adj' THEN
        RETURN QUERY SELECT id FROM public.inventory_adjustments WHERE business_id = p_business_id
            AND ((type::TEXT IN ('Damage', 'Production Waste', 'Reconciliation') AND COALESCE(reason, '') <> 'Sold')
                 OR (type::TEXT = 'Restock' AND reason = 'Opening stock'))
            ORDER BY timestamp, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'sales_delivery' THEN
        RETURN QUERY SELECT id FROM public.sales_deliveries WHERE business_id = p_business_id ORDER BY delivered_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'sales_invoice' THEN
        RETURN QUERY SELECT id FROM public.sales_invoices WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'invoice_payment' THEN
        RETURN QUERY SELECT id FROM public.invoice_payments WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'credit_note' THEN
        RETURN QUERY SELECT id FROM public.credit_notes WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'refund_payout' THEN
        RETURN QUERY SELECT id FROM public.credit_notes WHERE business_id = p_business_id AND refund_due ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'purchase_receipt' THEN
        RETURN QUERY SELECT id FROM public.purchase_receipts WHERE business_id = p_business_id ORDER BY received_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'supplier_bill' THEN
        RETURN QUERY SELECT id FROM public.supplier_bills WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'supplier_return' THEN
        RETURN QUERY SELECT id FROM public.supplier_returns WHERE business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type IN ('transfer_out', 'transfer_close') THEN
        RETURN QUERY SELECT id FROM public.stock_transfers WHERE from_business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'referral_reward' THEN
        RETURN QUERY SELECT id FROM public.referral_rewards WHERE business_id = p_business_id AND kind = 'wallet' ORDER BY issued_at, id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'rider_pay' THEN
        -- Rider pay (20261130004): every delivery sale, website delivery and trip.
        RETURN QUERY SELECT x.id FROM (
            SELECT id, timestamp AS d FROM public.transactions WHERE business_id = p_business_id AND is_delivery
            UNION ALL SELECT id, created_at FROM public.online_orders WHERE business_id = p_business_id AND fulfilment = 'delivery'
            UNION ALL SELECT id, created_at FROM public.delivery_trips WHERE business_id = p_business_id
        ) x ORDER BY x.d, x.id OFFSET p_offset LIMIT p_limit;
    ELSIF p_type = 'transfer_in' THEN
        RETURN QUERY SELECT id FROM public.stock_transfers WHERE to_business_id = p_business_id ORDER BY created_at, id OFFSET p_offset LIMIT p_limit;
    END IF;
END;
$$;
ALTER FUNCTION "public"."acc_source_ids"("p_business_id" "uuid", "p_type" "text", "p_offset" integer, "p_limit" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."acc_rebuild_start"("p_business_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_lock DATE;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'accounting.manage');
    PERFORM public.acc_ensure_accounts(p_business_id);
    SELECT lock_date INTO v_lock FROM public.acc_settings WHERE business_id = p_business_id;
    DELETE FROM public.acc_entries
    WHERE business_id = p_business_id AND source_type IS NOT NULL
      AND (v_lock IS NULL OR entry_date > v_lock);
    UPDATE public.acc_entries e SET reversed_at = NULL
    WHERE e.business_id = p_business_id AND e.reversed_at IS NOT NULL AND e.source_type IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.acc_entries r WHERE r.reversal_of = e.id);
    DELETE FROM public.acc_post_errors WHERE business_id = p_business_id;
    RETURN jsonb_build_object('kinds', jsonb_build_array('sale', 'expense', 'cledger', 'payment', 'purchase', 'supplier_payment',
        'stock_adj', 'sales_delivery', 'sales_invoice', 'invoice_payment', 'credit_note',
        'purchase_receipt', 'supplier_bill', 'supplier_return', 'transfer_out', 'transfer_close', 'transfer_in', 'referral_reward', 'rider_pay', 'refund_payout'));
END;
$$;


DROP TRIGGER IF EXISTS trg_acc_refund_payout ON public.credit_notes;
CREATE CONSTRAINT TRIGGER trg_acc_refund_payout AFTER INSERT OR UPDATE ON public.credit_notes
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.acc_trg_post('refund_payout');

-- 3. Refunds ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."create_credit_note"("p_business_id" "uuid", "p_doc" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_inv_id  UUID := NULLIF(p_doc->>'invoiceId', '')::UUID;
    v_tx_id   UUID := NULLIF(p_doc->>'transactionId', '')::UUID;
    v_set     TEXT := COALESCE(NULLIF(p_doc->>'settlement', ''), 'refund');
    v_method  TEXT := NULLIF(p_doc->>'method', '');
    v_reason  TEXT := left(NULLIF(trim(p_doc->>'reason'), ''), 300);
    v_stock   BOOLEAN := COALESCE((p_doc->>'returnStock')::BOOLEAN, FALSE);
    v_i       public.sales_invoices%ROWTYPE;
    v_t       public.transactions%ROWTYPE;
    v_cust    UUID;
    v_cname   TEXT;
    v_id      UUID;
    v_no      TEXT;
    v_el      JSONB;
    v_il      public.sales_invoice_lines%ROWTYPE;
    v_ti      public.transaction_items%ROWTYPE;
    v_qty     NUMERIC;
    v_done    NUMERIC;
    v_net     NUMERIC;
    v_vat     NUMERIC;
    v_cost    NUMERIC;
    v_factor  NUMERIC;
    v_rate    NUMERIC;
    v_total   NUMERIC;
    v_room    NUMERIC;
    v_old     NUMERIC;
    v_wallet  NUMERIC;
    v_debt    NUMERIC;
    v_cp      RECORD;
    v_who     TEXT := public.acc_who();
    -- 20261224003
    v_client  TEXT := left(NULLIF(trim(p_doc->>'clientRef'), ''), 80);
    v_payref  TEXT := public.fn_tidy_payment_ref(p_doc->>'reference');
    v_got     NUMERIC;
    v_back    NUMERIC;
    v_paid    BOOLEAN;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    -- The same request again (a double tap, or a retry after the reply was lost): the refund
    -- already made, never a second one.
    IF v_client IS NOT NULL THEN
        SELECT id INTO v_id FROM public.credit_notes WHERE business_id = p_business_id AND client_ref = v_client;
        IF FOUND THEN RETURN v_id; END IF;
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Say why (e.g. returned, damaged, wrong price).';
    END IF;
    IF jsonb_typeof(p_doc->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_doc->'lines') = 0 THEN
        RAISE EXCEPTION 'Tick at least one item to credit.';
    END IF;
    IF v_set NOT IN ('reduce', 'refund', 'wallet', 'debt') THEN
        RAISE EXCEPTION 'Choose how the customer gets it back.';
    END IF;
    IF v_set = 'refund' AND (v_method IS NULL OR v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank')) THEN
        RAISE EXCEPTION 'Choose how the money is given back: Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;
    IF v_set <> 'refund' THEN
        v_method := NULL;
        v_payref := NULL;
    END IF;
    IF v_payref IS NOT NULL AND (length(v_payref) < 6 OR length(v_payref) > 40 OR v_payref !~ '^[A-Z0-9/_.-]+$') THEN
        RAISE EXCEPTION 'That code doesn''t look right. Use the code of the money sent back (letters and numbers, at least 6).';
    END IF;
    IF v_payref IS NOT NULL AND EXISTS (SELECT 1 FROM public.credit_notes WHERE business_id = p_business_id AND refund_reference = v_payref) THEN
        RAISE EXCEPTION 'The code % is already on another refund.', v_payref;
    END IF;
    -- Cash is handed over at the counter. Other money is paid out when its code is known;
    -- until then the refund is owed, not paid (money rule: no money shown without a record).
    v_paid := v_set = 'refund' AND (v_method = 'Cash' OR v_payref IS NOT NULL);

    IF v_inv_id IS NOT NULL THEN
        SELECT * INTO v_i FROM public.sales_invoices WHERE id = v_inv_id AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'That invoice was not found.';
        END IF;
        PERFORM public.assert_permission(p_business_id, 'invoices.manage');
        IF v_i.status = 'void' THEN
            RAISE EXCEPTION 'This invoice is void.';
        END IF;
        IF v_set NOT IN ('reduce', 'refund') THEN
            RAISE EXCEPTION 'An invoice is credited as less owed or as money back.';
        END IF;
        v_cust := v_i.customer_id;
        v_cname := v_i.customer_name;
    ELSIF v_tx_id IS NOT NULL THEN
        SELECT * INTO v_t FROM public.transactions WHERE id = v_tx_id AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND OR v_t.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'That sale was not found.';
        END IF;
        IF NOT public.has_permission(p_business_id, 'refunds.create') THEN
            IF NOT public.has_permission(p_business_id, 'pos.cancel_sale')
               OR (v_t.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE <> public.sd_today() THEN
                RAISE EXCEPTION 'You can refund only today''s sales. Ask a manager for older ones.';
            END IF;
        END IF;
        IF v_set = 'reduce' THEN
            RAISE EXCEPTION 'A till sale is refunded as money back, into the wallet, or off the customer''s debt.';
        END IF;
        IF v_set IN ('wallet', 'debt') AND v_t.customer_id IS NULL THEN
            RAISE EXCEPTION 'This sale has no customer. Give the money back instead.';
        END IF;
        v_cust := v_t.customer_id;
        v_cname := COALESCE(NULLIF(v_t.customer_name, ''), 'Walk-in');
        -- Shares of the cart discount and the VAT rate, as the till worked them out.
        SELECT CASE WHEN SUM(unit_price * quantity * (1 - discount_percentage / 100)) > 0
                    THEN (v_t.total - v_t.discount) / SUM(unit_price * quantity * (1 - discount_percentage / 100)) ELSE 0 END
        INTO v_factor FROM public.transaction_items WHERE transaction_id = v_tx_id;
        v_factor := LEAST(GREATEST(COALESCE(v_factor, 1), 0), 1);
        v_rate := CASE WHEN (v_t.total - v_t.discount) > 0 THEN COALESCE(v_t.tax, 0) / (v_t.total - v_t.discount) ELSE 0 END;
    ELSE
        RAISE EXCEPTION 'Choose the invoice or sale to credit.';
    END IF;

    v_no := public.sd_next_no(p_business_id, 'CN');
    INSERT INTO public.credit_notes (business_id, number, invoice_id, transaction_id, customer_id, customer_name, issue_date,
                                     reason, settlement, refund_method, return_stock, created_by,
                                     client_ref, refund_status, refund_due, refund_reference, refund_paid_at, refund_paid_by)
    VALUES (p_business_id, v_no, v_inv_id, v_tx_id, v_cust, v_cname, public.sd_today(), v_reason, v_set, v_method, v_stock, v_who,
            v_client,
            CASE WHEN v_set <> 'refund' THEN NULL WHEN v_paid THEN 'completed' ELSE 'pending' END,
            v_set = 'refund' AND NOT v_paid, v_payref,
            CASE WHEN v_paid THEN NOW() END, CASE WHEN v_paid THEN v_who END)
    RETURNING id INTO v_id;

    FOR v_el IN SELECT * FROM jsonb_array_elements(p_doc->'lines') LOOP
        v_qty := round(COALESCE(NULLIF(v_el->>'quantity', '')::NUMERIC, 0), 3);
        CONTINUE WHEN v_qty <= 0;
        IF v_inv_id IS NOT NULL THEN
            SELECT * INTO v_il FROM public.sales_invoice_lines
            WHERE id = NULLIF(v_el->>'invoiceLineId', '')::UUID AND invoice_id = v_inv_id FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'An item is not on this invoice.';
            END IF;
            IF v_il.qty_credited + v_qty > v_il.quantity THEN
                RAISE EXCEPTION 'Only % of % is left to credit.', v_il.quantity - v_il.qty_credited, v_il.name;
            END IF;
            IF v_il.qty_credited + v_qty = v_il.quantity THEN
                SELECT v_il.line_net - COALESCE(SUM(line_net), 0), v_il.line_vat - COALESCE(SUM(line_vat), 0)
                INTO v_net, v_vat FROM public.credit_note_lines WHERE invoice_line_id = v_il.id;
            ELSE
                v_net := round(v_il.line_net * v_qty / v_il.quantity, 2);
                v_vat := round(v_il.line_vat * v_qty / v_il.quantity, 2);
            END IF;
            -- Cost: what the delivered goods cost, else today's cost.
            SELECT CASE WHEN SUM(dl.quantity) > 0 THEN SUM(dl.quantity * dl.unit_cost) / SUM(dl.quantity) END INTO v_cost
            FROM public.sales_delivery_lines dl JOIN public.sales_deliveries d ON d.id = dl.delivery_id
            WHERE dl.order_line_id = v_il.order_line_id AND d.cancelled_at IS NULL;
            IF v_cost IS NULL THEN
                SELECT cost INTO v_cost FROM public.products WHERE id = v_il.product_id;
            END IF;
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, invoice_line_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_il.id, v_il.product_id, v_il.name, v_qty, v_net, v_vat, v_net + v_vat,
                    CASE WHEN v_stock AND v_il.product_id IS NOT NULL THEN round(COALESCE(v_cost, 0), 2) ELSE 0 END);
            UPDATE public.sales_invoice_lines SET qty_credited = qty_credited + v_qty WHERE id = v_il.id;
        ELSE
            SELECT * INTO v_ti FROM public.transaction_items
            WHERE id = NULLIF(v_el->>'transactionItemId', '')::UUID AND transaction_id = v_tx_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'An item is not on this sale.';
            END IF;
            SELECT COALESCE(SUM(cl.quantity), 0) INTO v_done
            FROM public.credit_note_lines cl WHERE cl.transaction_item_id = v_ti.id;
            IF v_done + v_qty > v_ti.quantity THEN
                RAISE EXCEPTION 'Only % of % is left to refund.', v_ti.quantity - v_done, v_ti.product_name;
            END IF;
            v_net := round(v_ti.unit_price * (1 - v_ti.discount_percentage / 100) * v_factor * v_qty, 2);
            v_vat := round(v_net * v_rate, 2);
            SELECT cost INTO v_cost FROM public.products WHERE id = v_ti.product_id;
            v_cost := COALESCE(v_ti.unit_cost, v_cost, 0);
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, transaction_item_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_ti.id, v_ti.product_id, v_ti.product_name, v_qty, v_net, v_vat, v_net + v_vat,
                    CASE WHEN v_stock THEN round(v_cost, 2) ELSE 0 END);
        END IF;
    END LOOP;

    UPDATE public.credit_notes c
    SET subtotal = s.net, vat_total = s.vat, total = s.net + s.vat, cost_total = s.cost
    FROM (SELECT COALESCE(SUM(line_net), 0) AS net, COALESCE(SUM(line_vat), 0) AS vat,
                 COALESCE(round(SUM(quantity * unit_cost), 2), 0) AS cost
          FROM public.credit_note_lines WHERE credit_note_id = v_id) s
    WHERE c.id = v_id
    RETURNING c.total INTO v_total;
    IF COALESCE(v_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Tick at least one item with a quantity to credit.';
    END IF;

    -- How much may come back this way.
    IF v_inv_id IS NOT NULL THEN
        IF v_set = 'reduce' AND v_total > v_i.balance THEN
            RAISE EXCEPTION 'Only % is still owed. Credit the rest as money back.', to_char(GREATEST(v_i.balance, 0), 'FM999,999,990.00');
        ELSIF v_set = 'refund' AND v_total > v_i.amount_paid - v_i.amount_refunded THEN
            RAISE EXCEPTION 'Only % was paid on this invoice and not yet given back. Credit the rest as less owed.',
                to_char(GREATEST(v_i.amount_paid - v_i.amount_refunded, 0), 'FM999,999,990.00');
        END IF;
    ELSE
        SELECT v_t.final_total - CASE WHEN v_t.is_delivery THEN COALESCE(v_t.delivery_fee, 0) ELSE 0 END - COALESCE(SUM(total), 0)
        INTO v_room FROM public.credit_notes WHERE transaction_id = v_tx_id AND id <> v_id;
        IF v_total > v_room + 0.05 THEN
            RAISE EXCEPTION 'Only % of this sale is left to refund.', to_char(GREATEST(v_room, 0), 'FM999,999,990.00');
        END IF;
        -- Money back (or into the wallet) never more than the sale actually received: an unpaid
        -- credit sale is taken off the debt, not paid out (20261224003).
        IF v_set IN ('refund', 'wallet') THEN
            IF v_t.payment_method IN ('Credit', 'Credit_Debt') THEN
                SELECT COALESCE(v_t.amount_paid, 0) + COALESCE(v_t.wallet_applied, 0) + COALESCE(SUM(cp.amount_paid), 0)
                INTO v_got FROM public.credit_payments cp WHERE cp.transaction_id = v_tx_id;
            ELSE
                v_got := v_t.final_total;
            END IF;
            SELECT COALESCE(SUM(total), 0) INTO v_back FROM public.credit_notes
            WHERE transaction_id = v_tx_id AND id <> v_id AND settlement IN ('refund', 'wallet');
            IF v_total > v_got - v_back + 0.05 THEN
                RAISE EXCEPTION 'Only % of this sale was paid and not yet given back. Take the rest off the customer''s debt.',
                    to_char(GREATEST(v_got - v_back, 0), 'FM999,999,990.00');
            END IF;
        END IF;
    END IF;

    -- Settle it.
    IF v_set = 'refund' AND v_paid THEN
        PERFORM public.fn_post_money_asset(p_business_id, v_method, -v_total,
            'Refund ' || v_no || '   ' || v_cname || COALESCE('   ' || v_payref, ''), NULL, NULL, v_who);
    ELSIF v_set = 'wallet' THEN
        SELECT COALESCE(wallet_balance, 0), COALESCE(debt_balance, 0) INTO v_wallet, v_debt
        FROM public.customers WHERE id = v_cust FOR UPDATE;
        UPDATE public.customers SET wallet_balance = v_wallet + v_total, updated_at = NOW() WHERE id = v_cust;
        INSERT INTO public.customer_ledger (business_id, customer_id, type, amount, wallet_balance, debt_balance,
                                            recorded_by, note, reference_id)
        VALUES (p_business_id, v_cust, 'refund', v_total, v_wallet + v_total, v_debt, v_who,
                'Credit note ' || v_no || ' into wallet', 'cn-' || v_id || '-wallet');
    ELSIF v_set = 'debt' THEN
        SELECT * INTO v_cp FROM public.credit_payments
        WHERE transaction_id = v_tx_id AND business_id = p_business_id AND status IN ('Open', 'Partial')
        ORDER BY created_at LIMIT 1 FOR UPDATE;
        IF NOT FOUND OR v_cp.balance < v_total THEN
            RAISE EXCEPTION 'Only % is still owed on this sale. Give the rest back as money or into the wallet.',
                to_char(COALESCE(v_cp.balance, 0), 'FM999,999,990.00');
        END IF;
        UPDATE public.credit_payments
        SET amount_owed = amount_owed - v_total,
            status = CASE WHEN amount_owed - v_total <= amount_paid THEN 'Settled'::public.credit_status ELSE status END,
            settled_at = CASE WHEN amount_owed - v_total <= amount_paid THEN NOW() ELSE settled_at END,
            updated_at = NOW()
        WHERE id = v_cp.id;
        SELECT COALESCE(wallet_balance, 0), COALESCE(debt_balance, 0) INTO v_wallet, v_debt
        FROM public.customers WHERE id = v_cust FOR UPDATE;
        UPDATE public.customers SET debt_balance = GREATEST(v_debt - v_total, 0), updated_at = NOW() WHERE id = v_cust;
        INSERT INTO public.customer_ledger (business_id, customer_id, type, amount, wallet_balance, debt_balance,
                                            recorded_by, note, reference_id, transaction_id)
        VALUES (p_business_id, v_cust, 'refund', v_total, v_wallet, GREATEST(v_debt - v_total, 0), v_who,
                'Credit note ' || v_no || ' taken off debt', 'cn-' || v_id || '-debt', v_tx_id);
    END IF;

    -- Stock back.
    IF v_stock THEN
        FOR v_el IN
            SELECT to_jsonb(cl) FROM public.credit_note_lines cl WHERE cl.credit_note_id = v_id AND cl.product_id IS NOT NULL
        LOOP
            SELECT stock INTO v_old FROM public.products WHERE id = (v_el->>'product_id')::UUID FOR UPDATE;
            IF FOUND THEN
                UPDATE public.products SET stock = v_old + (v_el->>'quantity')::NUMERIC, updated_at = NOW()
                WHERE id = (v_el->>'product_id')::UUID;
                INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                    previous_stock, new_stock, reason, reference_number, staff_name, notes)
                VALUES (p_business_id, (v_el->>'product_id')::UUID, v_el->>'name', 'Restock', (v_el->>'quantity')::NUMERIC,
                    v_old, v_old + (v_el->>'quantity')::NUMERIC, 'Returned', v_no, v_who, v_reason);
            END IF;
        END LOOP;
    END IF;

    IF v_inv_id IS NOT NULL THEN
        PERFORM public.sd_invoice_refresh(v_inv_id);
    END IF;
    RETURN v_id;

END;
$$;

ALTER FUNCTION public.create_credit_note(uuid, jsonb) OWNER TO postgres;

-- Pays out a refund that is owed: the account it came from and the code of the money sent back.
-- One money row and (by trigger) one books entry. Safe to repeat with the same code.
CREATE OR REPLACE FUNCTION public.complete_refund(p_credit_note_id uuid, p_method text, p_reference text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_c    public.credit_notes%ROWTYPE;
    v_ref  text := public.fn_tidy_payment_ref(p_reference);
    v_who  text := public.acc_who();
BEGIN
    SELECT * INTO v_c FROM public.credit_notes WHERE id = p_credit_note_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Refund not found.'; END IF;
    PERFORM public.assert_business_member(v_c.business_id);
    PERFORM public.assert_permission(v_c.business_id, 'refunds.create');
    IF v_c.settlement <> 'refund' THEN RAISE EXCEPTION 'This credit note gives nothing back as money.'; END IF;
    IF v_c.refund_status = 'completed' THEN
        IF v_c.refund_reference IS NOT DISTINCT FROM v_ref OR v_ref IS NULL THEN
            RETURN jsonb_build_object('status', 'completed', 'already', true);
        END IF;
        RAISE EXCEPTION 'This refund was already paid (%).', COALESCE(v_c.refund_reference, v_c.refund_method);
    END IF;
    IF p_method IS NULL OR p_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'Choose how the money was given back: Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;
    IF p_method <> 'Cash' AND v_ref IS NULL THEN
        RAISE EXCEPTION 'Enter the code of the money sent back, from the % message.', p_method;
    END IF;
    IF v_ref IS NOT NULL AND (length(v_ref) < 6 OR length(v_ref) > 40 OR v_ref !~ '^[A-Z0-9/_.-]+$') THEN
        RAISE EXCEPTION 'That code doesn''t look right (letters and numbers, at least 6).';
    END IF;
    IF v_ref IS NOT NULL AND EXISTS (SELECT 1 FROM public.credit_notes WHERE business_id = v_c.business_id AND refund_reference = v_ref AND id <> v_c.id) THEN
        RAISE EXCEPTION 'The code % is already on another refund.', v_ref;
    END IF;
    UPDATE public.credit_notes
    SET refund_status = 'completed', refund_method = p_method, refund_reference = v_ref,
        refund_paid_at = NOW(), refund_paid_by = v_who,
        refund_note = COALESCE(NULLIF(trim(p_note), ''), refund_note)
    WHERE id = v_c.id;
    PERFORM public.fn_post_money_asset(v_c.business_id, p_method, -v_c.total,
        'Refund ' || v_c.number || ' paid   ' || v_c.customer_name || COALESCE('   ' || v_ref, ''), NULL, NULL, v_who);
    RETURN jsonb_build_object('status', 'completed', 'already', false);
END;
$$;
ALTER FUNCTION public.complete_refund(uuid, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.complete_refund(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_refund(uuid, text, text, text) TO authenticated, service_role;

-- A payout attempt failed (number wrong, reversal declined): no money moved, still owed.
CREATE OR REPLACE FUNCTION public.fail_refund(p_credit_note_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_c public.credit_notes%ROWTYPE;
BEGIN
    SELECT * INTO v_c FROM public.credit_notes WHERE id = p_credit_note_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Refund not found.'; END IF;
    PERFORM public.assert_business_member(v_c.business_id);
    PERFORM public.assert_permission(v_c.business_id, 'refunds.create');
    IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Say what went wrong.'; END IF;
    IF v_c.refund_status NOT IN ('pending', 'failed') THEN
        RAISE EXCEPTION 'Only a refund that is still owed can be marked failed.';
    END IF;
    UPDATE public.credit_notes
    SET refund_status = 'failed',
        refund_note = left(to_char(NOW() AT TIME ZONE 'Africa/Nairobi', 'DD Mon HH24:MI') || ' failed: ' || trim(p_reason)
                           || COALESCE(E'\n' || refund_note, ''), 2000)
    WHERE id = v_c.id;
END;
$$;
ALTER FUNCTION public.fail_refund(uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fail_refund(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fail_refund(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION "public"."sale_refund_lines"("p_transaction_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_t      public.transactions%ROWTYPE;
    v_factor NUMERIC;
    v_rate   NUMERIC;
    v_lines  JSONB;
    v_done   NUMERIC;
    v_owed   NUMERIC;
    v_got    NUMERIC;
    v_back   NUMERIC;
    v_open   NUMERIC;
    v_left   NUMERIC;
BEGIN
    SELECT * INTO v_t FROM public.transactions WHERE id = p_transaction_id;
    IF NOT FOUND OR v_t.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'That sale was not found.';
    END IF;
    PERFORM public.assert_business_member(v_t.business_id);
    PERFORM public.assert_permission(v_t.business_id, 'refunds.create', 'pos.cancel_sale');
    SELECT CASE WHEN SUM(unit_price * quantity * (1 - discount_percentage / 100)) > 0
                THEN (v_t.total - v_t.discount) / SUM(unit_price * quantity * (1 - discount_percentage / 100)) ELSE 0 END
    INTO v_factor FROM public.transaction_items WHERE transaction_id = p_transaction_id;
    v_factor := LEAST(GREATEST(COALESCE(v_factor, 1), 0), 1);
    v_rate := CASE WHEN (v_t.total - v_t.discount) > 0 THEN COALESCE(v_t.tax, 0) / (v_t.total - v_t.discount) ELSE 0 END;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', ti.id, 'productId', ti.product_id, 'name', ti.product_name, 'quantity', ti.quantity,
        'left', ti.quantity - COALESCE(c.qty, 0),
        'unitNet', round(ti.unit_price * (1 - ti.discount_percentage / 100) * v_factor, 4),
        'vatRate', round(v_rate * 100, 2)) ORDER BY ti.created_at, ti.id), '[]'::JSONB)
    INTO v_lines
    FROM public.transaction_items ti
    LEFT JOIN (SELECT transaction_item_id, SUM(quantity) AS qty FROM public.credit_note_lines GROUP BY 1) c
        ON c.transaction_item_id = ti.id
    WHERE ti.transaction_id = p_transaction_id;
    SELECT COALESCE(SUM(total), 0) INTO v_done FROM public.credit_notes WHERE transaction_id = p_transaction_id;
    SELECT COALESCE(SUM(balance), 0) INTO v_owed FROM public.credit_payments
    WHERE transaction_id = p_transaction_id AND status IN ('Open', 'Partial');
    -- 20261224003: how much money can still go back, refunds not paid out yet, and the sale's state.
    IF v_t.payment_method IN ('Credit', 'Credit_Debt') THEN
        SELECT COALESCE(v_t.amount_paid, 0) + COALESCE(v_t.wallet_applied, 0) + COALESCE(SUM(amount_paid), 0) INTO v_got
        FROM public.credit_payments WHERE transaction_id = p_transaction_id;
    ELSE
        v_got := v_t.final_total;
    END IF;
    SELECT COALESCE(SUM(total) FILTER (WHERE settlement IN ('refund', 'wallet')), 0),
           COALESCE(SUM(total) FILTER (WHERE refund_status IN ('pending', 'failed')), 0)
    INTO v_back, v_open FROM public.credit_notes WHERE transaction_id = p_transaction_id;
    SELECT COALESCE(SUM(left_qty), 0) INTO v_left FROM (
        SELECT ti.quantity - COALESCE((SELECT SUM(cl.quantity) FROM public.credit_note_lines cl WHERE cl.transaction_item_id = ti.id), 0) AS left_qty
        FROM public.transaction_items ti WHERE ti.transaction_id = p_transaction_id) q;
    RETURN jsonb_build_object(
        'moneyBackLeft', GREATEST(round(v_got - v_back, 2), 0),
        'refundOwed', v_open,
        'refundState', CASE WHEN v_done <= 0 THEN 'none' WHEN v_left <= 0 THEN 'refunded' ELSE 'partly_refunded' END,
        'receipt', public.fn_receipt_number(v_t.id), 'customerId', v_t.customer_id, 'customerName', v_t.customer_name,
        'paymentMethod', v_t.payment_method, 'finalTotal', v_t.final_total, 'refunded', v_done, 'owedOnSale', v_owed,
        'today', (v_t.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE = public.sd_today(),
        'fullAccess', public.has_permission(v_t.business_id, 'refunds.create'),
        'lines', v_lines);
END;
$$;


ALTER FUNCTION public.sale_refund_lines(uuid) OWNER TO postgres;

-- 4. Till payments: the sale that carries the code ------------------------------------------
CREATE OR REPLACE FUNCTION "public"."record_till_payment"("p_raw" "jsonb", "p_business_id" "uuid" DEFAULT NULL) RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_trans_id  TEXT := NULLIF(trim(p_raw->>'TransID'), '');
    v_amount    NUMERIC := NULLIF(p_raw->>'TransAmount', '')::NUMERIC;
    v_short     TEXT := NULLIF(trim(p_raw->>'BusinessShortCode'), '');
    v_ref       TEXT := NULLIF(trim(p_raw->>'BillRefNumber'), '');
    v_name      TEXT := NULLIF(trim(concat_ws(' ', p_raw->>'FirstName', p_raw->>'MiddleName', p_raw->>'LastName')), '');
    v_time      TIMESTAMPTZ;
    v_biz       UUID;
    v_cust_id   UUID;
    v_cust_name TEXT;
    v_row_id    UUID;
    v_pid       UUID;
    v_sale_id   UUID;
    v_sale_ref  TEXT;
    v_matches   INT;
    v_sale      public.transactions%ROWTYPE;
    v_room      NUMERIC(14,2);
    v_give      NUMERIC(14,2);
    v_status    TEXT;
BEGIN
    IF v_trans_id IS NULL OR COALESCE(v_amount, 0) <= 0 THEN
        RAISE EXCEPTION 'Till confirmation is missing TransID or TransAmount.';
    END IF;

    BEGIN
        -- Safaricom sends Nairobi local time as YYYYMMDDHHmmss.
        v_time := COALESCE(to_timestamp(p_raw->>'TransTime', 'YYYYMMDDHH24MISS')::TIMESTAMP AT TIME ZONE 'Africa/Nairobi', NOW());
    EXCEPTION WHEN OTHERS THEN
        v_time := NOW();
    END;

    -- The callback URL's token names the business. Otherwise only an exact till match counts:
    -- a payment to an unknown till never lands on some other business.
    v_biz := p_business_id;
    IF v_biz IS NULL THEN
        SELECT business_id INTO v_biz FROM public.mpesa_settings WHERE till_number = v_short;
    END IF;

    INSERT INTO public.mpesa_till_payments (
        business_id, trans_id, trans_type, amount, short_code, bill_ref, msisdn, payer_name, trans_time, raw
    )
    VALUES (
        v_biz, v_trans_id, p_raw->>'TransactionType', v_amount, v_short, v_ref,
        NULLIF(p_raw->>'MSISDN', ''), v_name, v_time, p_raw
    )
    ON CONFLICT (trans_id) DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NULL THEN
        RETURN 'duplicate';
    END IF;
    IF v_biz IS NULL THEN
        RAISE WARNING 'Till payment % for short code % matches no business', v_trans_id, v_short;
        RETURN 'no_business';
    END IF;

    -- 20261224003: the sale with this code was saved first (offline sale synced, or the callback
    -- was late). This payment is that sale's proof: link it, never leave it unclaimed, where a
    -- "walk-in payment" would count the same money a second time. Links move no money.
    SELECT t.* INTO v_sale FROM public.transactions t
    WHERE t.business_id = v_biz AND t.deleted_at IS NULL AND t.payment_method = 'M-Pesa'
      AND t.payment_ref = upper(v_trans_id)
    LIMIT 1 FOR UPDATE;
    IF FOUND THEN
        v_room := v_sale.final_total - public.fn_sale_till_linked(v_sale.id);
        v_give := LEAST(v_amount, GREATEST(v_room, 0));
        IF v_give > 0 THEN
            v_sale_ref := COALESCE(v_sale.reference_id, left(v_sale.id::text, 8));
            v_status := CASE WHEN v_give >= v_amount THEN 'matched_sale' ELSE 'partial' END;
            INSERT INTO public.mpesa_till_allocations (business_id, till_payment_id, sale_id, amount, allocated_by)
            VALUES (v_biz, v_row_id, v_sale.id, v_give, 'Matched by payment code');
            INSERT INTO public.mpesa_till_payment_events (business_id, till_payment_id, trans_id, action, previous_status, new_status, amount, sale_id, staff_name, note)
            VALUES (v_biz, v_row_id, v_trans_id, 'allocated', 'unclaimed', v_status, v_give, v_sale.id, 'M-Pesa', 'Code typed on sale ' || v_sale_ref);
            UPDATE public.mpesa_till_payments
            SET allocated = v_give, status = v_status, sale_id = v_sale.id,
                handled_by = 'Matched by payment code', handled_at = NOW(), note = 'Sale ' || v_sale_ref
            WHERE id = v_row_id;
            PERFORM public.fn_notify_sale_maker(v_sale.id, 'M-Pesa payment received',
                CASE WHEN v_amount < v_room
                     THEN format('Ksh %s for sale %s (%s). The sale is Ksh %s: Ksh %s is not proven yet.', v_amount, v_sale_ref, v_trans_id,
                                 v_sale.final_total, v_room - v_amount)
                     ELSE format('Ksh %s for sale %s (%s).', v_amount, v_sale_ref, v_trans_id) END,
                jsonb_build_object('tillPaymentId', v_row_id, 'saleId', v_sale.id));
            RETURN v_status;
        END IF;
        -- Already proven by the M-Pesa prompt that brought this same money (Safaricom also sends the
        -- till confirmation for it): one payment, not a second one waiting to be assigned.
        IF EXISTS (SELECT 1 FROM public.mpesa_transactions m WHERE m.transaction_id = v_sale.id
                   AND m.status = 'Completed' AND upper(m.receipt_number) = upper(v_trans_id)) THEN
            UPDATE public.mpesa_till_payments
            SET status = 'ignored', handled_by = 'Same as the M-Pesa prompt', handled_at = NOW(),
                note = 'Same money as the prompt for sale ' || COALESCE(v_sale.reference_id, left(v_sale.id::text, 8))
            WHERE id = v_row_id;
            RETURN 'duplicate_of_prompt';
        END IF;
    END IF;

    -- The payer typed a sale's receipt number as the account (paybill): link it only when exactly
    -- one M-Pesa sale has that number and still has room for this amount. Never by amount alone.
    IF v_ref IS NOT NULL THEN
        SELECT count(*), min(t.id::text)::uuid, min(t.reference_id) INTO v_matches, v_sale_id, v_sale_ref
        FROM public.transactions t
        WHERE t.business_id = v_biz AND t.deleted_at IS NULL AND t.payment_method = 'M-Pesa'
          AND upper(t.reference_id) = upper(v_ref)
          AND t.final_total - public.fn_sale_till_linked(t.id) >= v_amount;
        IF v_matches = 1 THEN
            UPDATE public.mpesa_till_payments
            SET status = 'matched_sale', sale_id = v_sale_id,
                handled_by = 'Matched by receipt number', handled_at = NOW(), note = 'Sale ' || v_sale_ref
            WHERE id = v_row_id;
            PERFORM public.fn_notify_sale_maker(v_sale_id, 'M-Pesa payment received',
                format('Ksh %s for sale %s (%s).', v_amount, v_sale_ref, v_trans_id),
                jsonb_build_object('tillPaymentId', v_row_id, 'saleId', v_sale_id));
            RETURN 'matched_sale';
        END IF;
    END IF;

    -- Paybill-style payments carry the account number, so those settle themselves.
    IF v_ref IS NOT NULL THEN
        SELECT id, name INTO v_cust_id, v_cust_name FROM public.customers
        WHERE business_id = v_biz AND deleted_at IS NULL
          AND upper(account_number) = upper(v_ref);
    END IF;

    IF v_cust_id IS NOT NULL THEN
        v_pid := public.process_business_payment(
            v_biz, v_trans_id, v_amount, 'M-Pesa', COALESCE(v_name, v_cust_name),
            p_raw->>'MSISDN', 'Success', v_time, v_cust_id, v_cust_name, 'customer',
            'M-Pesa till payment', 'M-Pesa'
        );
        UPDATE public.mpesa_till_payments
        SET status = 'recorded', customer_id = v_cust_id, payment_id = v_pid,
            handled_by = 'Matched by account number', handled_at = NOW()
        WHERE id = v_row_id;
        PERFORM public.fn_notify_staff(v_biz, 'M-Pesa payment received',
            format('Ksh %s from %s (%s).', v_amount, v_cust_name, v_trans_id),
            jsonb_build_object('paymentId', v_pid));
        RETURN 'recorded';
    END IF;

    PERFORM public.fn_notify_staff(v_biz, 'M-Pesa till payment to assign',
        format('Ksh %s from %s (%s). Open Payments > M-Pesa to assign it.', v_amount, COALESCE(v_name, 'a customer'), v_trans_id),
        jsonb_build_object('tillPaymentId', v_row_id));
    RETURN 'queued';
END;
$$;


ALTER FUNCTION public.record_till_payment(jsonb, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.record_till_payment(jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_till_payment(jsonb, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.handle_till_payment(
    p_till_payment_id uuid, p_action text, p_customer_id uuid DEFAULT NULL,
    p_note text DEFAULT NULL, p_handled_by text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_row  public.mpesa_till_payments%ROWTYPE;
    v_name TEXT;
    v_pid  UUID;
    v_by   TEXT := COALESCE(NULLIF(trim(p_handled_by), ''), 'Staff');
    v_left numeric(14,2);
    v_sale_ref text;
BEGIN
    SELECT * INTO v_row FROM public.mpesa_till_payments WHERE id = p_till_payment_id FOR UPDATE;
    IF NOT FOUND OR v_row.business_id IS NULL THEN
        RAISE EXCEPTION 'Till payment not found.';
    END IF;
    PERFORM public.assert_business_member(v_row.business_id);
    PERFORM public.assert_permission(v_row.business_id, 'payments.verify', 'payments.mpesa');

    IF p_action = 'reopen' THEN
        IF v_row.status NOT IN ('matched_sale', 'partial', 'ignored', 'under_review', 'disputed') THEN
            RAISE EXCEPTION 'Only payments linked to a sale, ignored or flagged can go back to the queue. Void the payment instead.';
        END IF;
        UPDATE public.mpesa_till_payments
        SET status = 'unclaimed', handled_by = v_by, handled_at = NULL, note = NULLIF(trim(p_note), '')
        WHERE id = v_row.id;
        RETURN NULL;
    END IF;

    IF v_row.status NOT IN ('unclaimed', 'under_review', 'partial') THEN
        RAISE EXCEPTION 'This payment was already handled by %.', COALESCE(v_row.handled_by, 'someone else');
    END IF;
    v_left := v_row.amount - v_row.allocated;

    -- 20261224003: a sale saved with this code already counted this money (money rule 2).
    IF p_action IN ('customer', 'walk_in') THEN
        SELECT COALESCE(t.reference_id, left(t.id::text, 8)) INTO v_sale_ref FROM public.transactions t
        WHERE t.business_id = v_row.business_id AND t.deleted_at IS NULL AND t.payment_ref = upper(v_row.trans_id)
        LIMIT 1;
        IF v_sale_ref IS NOT NULL THEN
            RAISE EXCEPTION 'The code % is on sale %, which already counted this money. Give the payment to that sale instead.',
                v_row.trans_id, v_sale_ref;
        END IF;
    END IF;

    IF p_action IN ('customer', 'walk_in') THEN
        IF p_action = 'customer' THEN
            SELECT name INTO v_name FROM public.customers
            WHERE id = p_customer_id AND business_id = v_row.business_id AND deleted_at IS NULL;
            IF v_name IS NULL THEN
                RAISE EXCEPTION 'Choose a customer for this payment.';
            END IF;
        END IF;
        v_pid := public.process_business_payment(
            v_row.business_id, v_row.trans_id, v_left, 'M-Pesa',
            COALESCE(v_row.payer_name, v_name, 'M-Pesa customer'), v_row.msisdn, 'Success', v_row.trans_time,
            CASE WHEN p_action = 'customer' THEN p_customer_id END, v_name,
            CASE WHEN p_action = 'customer' THEN 'customer' ELSE 'walk-in' END,
            COALESCE(NULLIF(trim(p_note), ''), 'M-Pesa till payment'), v_by
        );
        UPDATE public.mpesa_till_payments
        SET status = 'recorded', payment_id = v_pid,
            customer_id = CASE WHEN p_action = 'customer' THEN p_customer_id END,
            handled_by = v_by, handled_at = NOW(), note = NULLIF(trim(p_note), '')
        WHERE id = v_row.id;
        RETURN v_pid;
    END IF;

    IF p_action = 'ignore' AND COALESCE(trim(p_note), '') = '' THEN
        RAISE EXCEPTION 'Say why this payment is being ignored.';
    END IF;
    IF p_action = 'ignore' AND v_row.allocated > 0 THEN
        RAISE EXCEPTION 'Part of this payment is already given to a sale. Send it back to the queue first.';
    END IF;
    IF p_action NOT IN ('sale', 'ignore') THEN
        RAISE EXCEPTION 'Unknown action %.', p_action;
    END IF;
    IF p_action = 'sale' THEN
        RAISE EXCEPTION 'Choose the sale this payment is for.';
    END IF;

    UPDATE public.mpesa_till_payments
    SET status = 'ignored', handled_by = v_by, handled_at = NOW(), note = NULLIF(trim(p_note), '')
    WHERE id = v_row.id;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.allocate_till_payment(
    p_till_payment_id uuid,
    p_sale_id uuid,
    p_amount numeric,
    p_handled_by text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_row    public.mpesa_till_payments%ROWTYPE;
    v_sale   public.transactions%ROWTYPE;
    v_by     text := COALESCE(NULLIF(trim(p_handled_by), ''), 'Staff');
    v_amt    numeric(14,2) := round(p_amount, 2);
    v_left   numeric(14,2);
    v_room   numeric(14,2);
    v_status text;
    v_ref    text;
    v_owner  public.transactions%ROWTYPE;
BEGIN
    SELECT * INTO v_row FROM public.mpesa_till_payments WHERE id = p_till_payment_id FOR UPDATE;
    IF NOT FOUND OR v_row.business_id IS NULL THEN
        RAISE EXCEPTION 'Till payment not found.';
    END IF;
    PERFORM public.assert_business_member(v_row.business_id);
    PERFORM public.assert_permission(v_row.business_id, 'payments.verify', 'payments.mpesa');
    IF v_row.status NOT IN ('unclaimed', 'under_review', 'partial') THEN
        RAISE EXCEPTION 'This payment was already handled by %.', COALESCE(v_row.handled_by, 'someone else');
    END IF;
    IF v_amt IS NULL OR v_amt <= 0 THEN
        RAISE EXCEPTION 'Enter an amount above zero.';
    END IF;
    v_left := v_row.amount - v_row.allocated;
    IF v_amt > v_left THEN
        RAISE EXCEPTION 'Only KSh % of this payment is left to give.', to_char(v_left, 'FM999,999,990.00');
    END IF;

    SELECT * INTO v_sale FROM public.transactions WHERE id = p_sale_id FOR UPDATE;
    IF NOT FOUND OR v_sale.business_id <> v_row.business_id OR v_sale.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'Sale not found.';
    END IF;
    IF v_sale.payment_method <> 'M-Pesa' THEN
        RAISE EXCEPTION 'Only a sale paid by M-Pesa can take a till payment. Record it on the customer''s account instead.';
    END IF;
    -- 20261224003: the code was typed on another sale that still needs it: that is where it belongs.
    SELECT t.* INTO v_owner FROM public.transactions t
    WHERE t.business_id = v_row.business_id AND t.deleted_at IS NULL AND t.payment_ref = upper(v_row.trans_id)
      AND t.id <> v_sale.id
    LIMIT 1;
    IF FOUND AND v_owner.final_total - public.fn_sale_till_linked(v_owner.id) > 0 THEN
        RAISE EXCEPTION 'The code % was typed on sale %. Give it to that sale first.',
            v_row.trans_id, COALESCE(v_owner.reference_id, left(v_owner.id::text, 8));
    END IF;
    v_room := v_sale.final_total - public.fn_sale_till_linked(v_sale.id);
    IF v_amt > v_room THEN
        IF v_room <= 0 THEN
            RAISE EXCEPTION 'This sale is already covered by till payments. Choose another sale.';
        END IF;
        RAISE EXCEPTION 'This sale only needs KSh % more.', to_char(v_room, 'FM999,999,990.00');
    END IF;

    v_ref := COALESCE(v_sale.reference_id, left(v_sale.id::text, 8));
    INSERT INTO public.mpesa_till_allocations (business_id, till_payment_id, sale_id, amount, allocated_by)
    VALUES (v_row.business_id, v_row.id, v_sale.id, v_amt, v_by);

    v_status := CASE WHEN v_left - v_amt = 0 THEN 'matched_sale' ELSE 'partial' END;
    INSERT INTO public.mpesa_till_payment_events (business_id, till_payment_id, trans_id, action, previous_status, new_status, amount, sale_id, staff_name, note)
    VALUES (v_row.business_id, v_row.id, v_row.trans_id, 'allocated', v_row.status, v_status, v_amt, v_sale.id, v_by, 'Sale ' || v_ref);

    UPDATE public.mpesa_till_payments
    SET allocated = allocated + v_amt, status = v_status, sale_id = v_sale.id,
        handled_by = v_by, handled_at = now(),
        note = CASE WHEN v_status = 'matched_sale' THEN 'Sale ' || v_ref ELSE note END
    WHERE id = v_row.id;

    PERFORM public.fn_notify_sale_maker(v_sale.id, 'M-Pesa payment received',
        format('Ksh %s for sale %s (%s), matched by %s.', v_amt, v_ref, v_row.trans_id, v_by),
        jsonb_build_object('tillPaymentId', v_row.id, 'saleId', v_sale.id));

    RETURN jsonb_build_object('status', v_status, 'left', v_left - v_amt, 'sale_reference', v_ref);
END;
$$;


-- 5. Sales the server refused during offline sync -------------------------------------------
-- The device keeps the sale and keeps trying; this row makes it visible to the business, so a
-- refused sale is never known to one phone only.
CREATE TABLE IF NOT EXISTS public.sale_sync_issues (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id      uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    reference_id     text NOT NULL,
    sale             jsonb NOT NULL,
    amount           numeric(14,2),
    payment_method   text,
    payment_ref      text,
    error            text NOT NULL,
    attempts         int NOT NULL DEFAULT 1,
    reported_by      text,
    reported_by_user uuid DEFAULT auth.uid(),
    first_seen_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at     timestamptz NOT NULL DEFAULT now(),
    status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'synced', 'discarded')),
    resolved_at      timestamptz,
    resolved_by      text,
    resolution_note  text,
    UNIQUE (business_id, reference_id)
);
CREATE INDEX IF NOT EXISTS sale_sync_issues_open_idx ON public.sale_sync_issues (business_id, last_seen_at DESC) WHERE status = 'open';
ALTER TABLE public.sale_sync_issues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_sale_sync_issues_select ON public.sale_sync_issues;
CREATE POLICY pol_sale_sync_issues_select ON public.sale_sync_issues FOR SELECT
    USING (reported_by_user = auth.uid()
           OR public.has_permission(business_id, VARIADIC ARRAY['payments.view', 'payments.verify', 'accounting.view']));
REVOKE ALL ON public.sale_sync_issues FROM anon, authenticated;
GRANT SELECT ON public.sale_sync_issues TO authenticated;
GRANT ALL ON public.sale_sync_issues TO service_role;
-- A business on an ended plan is read-only here too (its sales can't sync either; the device keeps them).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.sale_sync_issues;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.sale_sync_issues
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- Called by the device when the server refuses a queued sale (not for a dropped connection).
CREATE OR REPLACE FUNCTION public.report_sale_sync_issue(p_business_id uuid, p_reference_id text, p_sale jsonb, p_error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ref text := left(NULLIF(trim(p_reference_id), ''), 80);
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale');
    IF v_ref IS NULL THEN RAISE EXCEPTION 'The sale has no reference.'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions WHERE business_id = p_business_id AND reference_id = v_ref AND deleted_at IS NULL) THEN
        UPDATE public.sale_sync_issues SET status = 'synced', resolved_at = now(), resolved_by = 'Sale arrived'
        WHERE business_id = p_business_id AND reference_id = v_ref AND status = 'open';
        RETURN 'synced';
    END IF;
    INSERT INTO public.sale_sync_issues (business_id, reference_id, sale, amount, payment_method, payment_ref, error, reported_by)
    VALUES (p_business_id, v_ref, COALESCE(p_sale, '{}'::jsonb),
            NULLIF(p_sale->>'finalTotal', '')::numeric, p_sale->>'paymentMethod', public.fn_tidy_payment_ref(p_sale->>'paymentRef'),
            left(COALESCE(NULLIF(trim(p_error), ''), 'Refused'), 500), public.fn_my_name())
    ON CONFLICT (business_id, reference_id) DO UPDATE
    SET error = EXCLUDED.error, sale = EXCLUDED.sale, payment_ref = EXCLUDED.payment_ref,
        attempts = sale_sync_issues.attempts + 1, last_seen_at = now(),
        status = CASE WHEN sale_sync_issues.status = 'discarded' THEN 'discarded' ELSE 'open' END;
    RETURN 'open';
END;
$$;
ALTER FUNCTION public.report_sale_sync_issue(uuid, text, jsonb, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.report_sale_sync_issue(uuid, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_sale_sync_issue(uuid, text, jsonb, text) TO authenticated, service_role;

-- The cashier gave up on a refused sale (it was never counted: no money, books or stock moved
-- on the server). Kept, with who and why.
CREATE OR REPLACE FUNCTION public.discard_sale_sync_issue(p_business_id uuid, p_reference_id text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale');
    IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'Say why this sale is dropped.'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions WHERE business_id = p_business_id AND reference_id = p_reference_id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'This sale is already saved. Refund or remove it from the Sales Log instead.';
    END IF;
    UPDATE public.sale_sync_issues
    SET status = 'discarded', resolved_at = now(), resolved_by = public.fn_my_name(), resolution_note = left(trim(p_reason), 500)
    WHERE business_id = p_business_id AND reference_id = p_reference_id AND status = 'open';
    IF NOT FOUND THEN
        INSERT INTO public.sale_sync_issues (business_id, reference_id, sale, error, status, resolved_at, resolved_by, resolution_note, reported_by)
        VALUES (p_business_id, p_reference_id, '{}'::jsonb, 'Dropped on the device', 'discarded', now(), public.fn_my_name(), left(trim(p_reason), 500), public.fn_my_name())
        ON CONFLICT (business_id, reference_id) DO NOTHING;
    END IF;
END;
$$;
ALTER FUNCTION public.discard_sale_sync_issue(uuid, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.discard_sale_sync_issue(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discard_sale_sync_issue(uuid, text, text) TO authenticated, service_role;

-- A sale arriving with the reference closes its issue.
CREATE OR REPLACE FUNCTION public.fn_sale_sync_issue_close() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.reference_id IS NOT NULL THEN
        UPDATE public.sale_sync_issues SET status = 'synced', resolved_at = now(), resolved_by = 'Sale arrived'
        WHERE business_id = NEW.business_id AND reference_id = NEW.reference_id AND status = 'open';
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_sync_issue_close ON public.transactions;
CREATE TRIGGER trg_sale_sync_issue_close AFTER INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_sync_issue_close();

-- 5b. Everything proving a sale's M-Pesa money, website orders included -----------------------
CREATE OR REPLACE FUNCTION public.fn_sale_mpesa_proven(p_sale_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT (public.fn_sale_till_linked(p_sale_id)
          + COALESCE((SELECT SUM(amount) FROM public.mpesa_transactions
                      WHERE transaction_id = p_sale_id AND online_order_id IS NOT NULL AND status = 'Completed'), 0))::numeric(14,2);
$$;
REVOKE ALL ON FUNCTION public.fn_sale_mpesa_proven(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sale_mpesa_proven(uuid) TO service_role;

-- 6. Is a sale's money proven? ----------------------------------------------------------------
-- confirmed: the provider's record covers it | partly_confirmed | awaiting_confirmation: the code
-- was typed but the provider's record hasn't arrived (or doesn't exist) | not_checked: M-Pesa till
-- not sending confirmations, so nothing to check against | recorded: cash, card, bank and credit
-- have no provider feed here.
CREATE OR REPLACE FUNCTION public.sale_payment_status(p_business_id uuid, p_sale_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    -- Without Safaricom's till confirmations an unproven M-Pesa code can't be checked here.
    v_feed boolean := EXISTS (SELECT 1 FROM public.mpesa_till_payments
                              WHERE business_id = p_business_id AND COALESCE(trans_type, '') <> 'Till prompt'
                                AND created_at > now() - interval '60 days');
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    RETURN COALESCE((
        SELECT jsonb_object_agg(t.id, jsonb_build_object(
            'status', CASE
                WHEN t.payment_method = 'M-Pesa' AND l.proven >= t.final_total - 0.004 THEN 'confirmed'
                WHEN t.payment_method = 'M-Pesa' AND l.proven > 0 THEN 'partly_confirmed'
                WHEN t.payment_method = 'M-Pesa' AND NOT v_feed THEN 'not_checked'
                WHEN t.payment_method = 'M-Pesa' THEN 'awaiting_confirmation'
                WHEN t.payment_method = 'Airtel Money' AND EXISTS (SELECT 1 FROM public.airtel_transactions a WHERE a.sale_id = t.id AND a.status = 'Completed') THEN 'confirmed'
                WHEN t.payment_method = 'Airtel Money' THEN 'awaiting_confirmation'
                ELSE 'recorded' END,
            'proven', l.proven, 'total', t.final_total, 'code', t.payment_ref))
        FROM public.transactions t
        CROSS JOIN LATERAL (SELECT CASE WHEN t.payment_method = 'M-Pesa' THEN public.fn_sale_mpesa_proven(t.id) ELSE 0 END AS proven) l
        WHERE t.business_id = p_business_id AND t.id = ANY(p_sale_ids[1:500])
    ), '{}'::jsonb);
END;
$$;
ALTER FUNCTION public.sale_payment_status(uuid, uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.sale_payment_status(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sale_payment_status(uuid, uuid[]) TO authenticated, service_role;

-- 7. Reconciliation ---------------------------------------------------------------------------
-- Every difference between the provider's records, the sales, refunds, money balances and the
-- books, each with a category (timing: clears by itself; adjust: needs a correction; investigate:
-- needs a person), its age, and the action that resolves it. Read-only: it never changes records.
CREATE OR REPLACE FUNCTION public.money_reconciliation(p_business_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_items jsonb := '[]'::jsonb;
    v_part  jsonb;
    v_c2b   boolean;
    v_dupes int;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'payments.verify', 'payments.mpesa', 'accounting.view');

    -- Does Safaricom send this till's confirmations? Without that feed an M-Pesa code can't be checked.
    v_c2b := EXISTS (SELECT 1 FROM public.mpesa_till_payments
                     WHERE business_id = p_business_id AND COALESCE(trans_type, '') <> 'Till prompt'
                       AND created_at > now() - interval '60 days');

    -- a. Money received whose code is on a sale but not linked to it (older rows, before 20261224003).
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'code_not_linked', 'category', 'investigate', 'id', p.id, 'tillPaymentId', p.id, 'saleId', t.id,
        'code', p.trans_id, 'saleRef', COALESCE(t.reference_id, left(t.id::text, 8)),
        'amount', LEAST(p.amount - p.allocated, t.final_total - public.fn_sale_till_linked(t.id)),
        'at', p.trans_time, 'payer', COALESCE(p.payer_name, p.msisdn),
        'action', 'link')), '[]'::jsonb) INTO v_part
    FROM public.mpesa_till_payments p
    JOIN public.transactions t ON t.business_id = p.business_id AND t.payment_ref = upper(p.trans_id)
         AND t.deleted_at IS NULL AND t.payment_method = 'M-Pesa'
    WHERE p.business_id = p_business_id AND p.status IN ('unclaimed', 'partial', 'under_review')
      AND p.amount - p.allocated > 0 AND t.final_total - public.fn_sale_till_linked(t.id) > 0;
    v_items := v_items || v_part;

    -- b. Money received, not given to any sale or customer yet.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'unassigned', 'category', CASE WHEN p.trans_time > now() - interval '1 day' THEN 'timing' ELSE 'investigate' END,
        'id', p.id, 'tillPaymentId', p.id, 'code', p.trans_id, 'amount', p.amount - p.allocated, 'status', p.status,
        'at', p.trans_time, 'payer', COALESCE(p.payer_name, p.msisdn), 'action', 'assign') ORDER BY p.trans_time), '[]'::jsonb) INTO v_part
    FROM public.mpesa_till_payments p
    WHERE p.business_id = p_business_id AND p.status IN ('unclaimed', 'partial', 'under_review', 'disputed')
      AND p.amount - p.allocated > 0
      AND NOT EXISTS (SELECT 1 FROM public.transactions t WHERE t.business_id = p.business_id AND t.payment_ref = upper(p.trans_id)
                      AND t.deleted_at IS NULL AND t.final_total - public.fn_sale_till_linked(t.id) > 0);
    v_items := v_items || v_part;

    -- c. M-Pesa sales counted as paid that the provider hasn't confirmed (only when the till feed works).
    IF v_c2b THEN
        SELECT COALESCE(jsonb_agg(x ORDER BY x->>'at'), '[]'::jsonb) INTO v_part FROM (
            SELECT jsonb_build_object(
                'kind', CASE WHEN l.proven > 0 THEN 'amount_short' ELSE 'not_confirmed' END,
                'category', CASE WHEN t.timestamp > now() - interval '1 day' AND l.proven = 0 THEN 'timing' ELSE 'investigate' END,
                'id', t.id, 'saleId', t.id, 'saleRef', COALESCE(t.reference_id, left(t.id::text, 8)), 'code', t.payment_ref,
                'amount', t.final_total - l.proven, 'total', t.final_total, 'proven', l.proven, 'at', t.timestamp,
                'payer', t.customer_name, 'action', 'check_statement') AS x
            FROM public.transactions t
            CROSS JOIN LATERAL (SELECT public.fn_sale_mpesa_proven(t.id) AS proven) l
            WHERE t.business_id = p_business_id AND t.deleted_at IS NULL AND t.payment_method = 'M-Pesa'
              AND t.timestamp > now() - interval '90 days' AND t.timestamp < now() - interval '10 minutes'
              AND l.proven < t.final_total - 0.004
            ORDER BY t.timestamp DESC LIMIT 300) s;
        v_items := v_items || v_part;
    END IF;

    -- d. A payment given to one sale while its code is typed on another.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'wrong_sale', 'category', 'investigate', 'id', a.id, 'tillPaymentId', p.id, 'saleId', a.sale_id,
        'otherSaleId', o.id, 'code', p.trans_id, 'amount', a.amount, 'at', a.allocated_at,
        'saleRef', COALESCE(s.reference_id, left(s.id::text, 8)), 'otherSaleRef', COALESCE(o.reference_id, left(o.id::text, 8)),
        'action', 'reassign')), '[]'::jsonb) INTO v_part
    FROM public.mpesa_till_allocations a
    JOIN public.mpesa_till_payments p ON p.id = a.till_payment_id
    JOIN public.transactions s ON s.id = a.sale_id
    JOIN public.transactions o ON o.business_id = p.business_id AND o.payment_ref = upper(p.trans_id) AND o.deleted_at IS NULL AND o.id <> a.sale_id
    WHERE a.business_id = p_business_id AND a.reversed_at IS NULL;
    v_items := v_items || v_part;

    -- e. Paid prompts that were meant for a sale and could not be matched to it.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'prompt_unmatched', 'category', 'investigate', 'id', m.id, 'saleId', m.unmatched_sale_id, 'code', m.receipt_number,
        'amount', m.amount, 'at', COALESCE(m.mpesa_receipt_timestamp, m.updated_at), 'payer', m.phone, 'action', 'resolve_prompt')), '[]'::jsonb) INTO v_part
    FROM public.mpesa_transactions m
    WHERE m.business_id = p_business_id AND m.unmatched_sale_id IS NOT NULL AND m.status = 'Completed' AND m.exception_resolved_at IS NULL;
    v_items := v_items || v_part;

    -- f. Refunds agreed and not paid out (or a payout failed).
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', CASE WHEN c.refund_status = 'failed' THEN 'refund_failed' ELSE 'refund_owed' END,
        'category', CASE WHEN c.refund_status = 'pending' AND c.created_at > now() - interval '1 day' THEN 'timing' ELSE 'investigate' END,
        'id', c.id, 'creditNoteId', c.id, 'saleId', c.transaction_id, 'number', c.number, 'amount', c.total,
        'method', c.refund_method, 'payer', c.customer_name, 'at', c.created_at, 'note', c.refund_note, 'action', 'pay_refund')
        ORDER BY c.created_at), '[]'::jsonb) INTO v_part
    FROM public.credit_notes c
    WHERE c.business_id = p_business_id AND c.refund_status IN ('pending', 'failed');
    v_items := v_items || v_part;

    -- g. Sales the server refused while syncing from a device.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'sync_refused', 'category', 'investigate', 'id', i.id, 'ref', i.reference_id, 'amount', i.amount,
        'method', i.payment_method, 'code', i.payment_ref, 'at', i.first_seen_at, 'note', i.error, 'attempts', i.attempts,
        'payer', i.reported_by, 'action', 'fix_on_device') ORDER BY i.first_seen_at), '[]'::jsonb) INTO v_part
    FROM public.sale_sync_issues i
    WHERE i.business_id = p_business_id AND i.status = 'open';
    v_items := v_items || v_part;

    -- h. Provider messages that could not be processed (they retry by themselves for 3 days).
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'callback_' || d.status, 'category', CASE WHEN d.status = 'rejected' THEN 'investigate' ELSE 'timing' END,
        'id', d.id, 'code', d.dedupe_key, 'at', d.received_at, 'note', COALESCE(d.error, d.result), 'attempts', d.attempts,
        'action', 'none')), '[]'::jsonb) INTO v_part
    FROM public.daraja_callbacks d
    WHERE d.business_id = p_business_id AND d.status IN ('failed', 'unmatched', 'rejected') AND d.received_at > now() - interval '30 days';
    v_items := v_items || v_part;

    -- i. Records the books could not post.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'books_error', 'category', 'adjust', 'id', e.source_id, 'ref', e.source_type, 'at', e.created_at,
        'note', e.message, 'action', 'retry_books')), '[]'::jsonb) INTO v_part
    FROM public.acc_post_errors e WHERE e.business_id = p_business_id;
    v_items := v_items || v_part;

    -- j. Payments screen balance against the books, per money account (GL vs subledger).
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'kind', 'balance_differs', 'category', 'adjust', 'id', a.id, 'method', public.acc_key_method(a.system_key),
        'books', b.books, 'app', COALESCE(ma.balance, 0), 'amount', round(COALESCE(ma.balance, 0) - b.books, 2),
        'action', 'count_money')), '[]'::jsonb) INTO v_part
    FROM public.acc_accounts a
    CROSS JOIN LATERAL (SELECT COALESCE(SUM(debit - credit), 0) AS books FROM public.acc_lines l WHERE l.account_id = a.id) b
    LEFT JOIN public.money_assets ma ON ma.business_id = p_business_id AND ma.method = public.acc_key_method(a.system_key)
    WHERE a.business_id = p_business_id AND public.acc_key_method(a.system_key) IS NOT NULL
      AND round(COALESCE(ma.balance, 0) - b.books, 2) <> 0;
    v_items := v_items || v_part;

    -- Duplicate deliveries Safaricom made (each stored once, processed once): shown as a count.
    SELECT COALESCE(SUM(d.deliveries - 1), 0) INTO v_dupes FROM public.daraja_callbacks d
    WHERE d.business_id = p_business_id AND d.deliveries > 1 AND d.received_at > now() - interval '30 days';

    RETURN jsonb_build_object(
        'items', v_items,
        'tillFeed', v_c2b,
        'duplicateCallbacks', v_dupes,
        'checkedAt', now());
END;
$$;
ALTER FUNCTION public.money_reconciliation(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.money_reconciliation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.money_reconciliation(uuid) TO authenticated, service_role;

-- 8. A paid till prompt whose code is already on a sale proves that sale ----------------------
-- (20261219002 skipped queuing it, so nothing linked the provider's record to the sale.)
CREATE OR REPLACE FUNCTION public.fn_queue_till_prompt(p_prompt_id uuid, p_receipt text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_req  public.mpesa_transactions%ROWTYPE;
    v_sale public.transactions%ROWTYPE;
BEGIN
    SELECT * INTO v_req FROM public.mpesa_transactions WHERE id = p_prompt_id;
    IF NOT FOUND OR NOT v_req.for_till THEN RETURN; END IF;
    -- The cashier already saved the sale with this code (typed from the SMS while the real code
    -- was late): the sale recorded the money, so queuing it would let it pay a second sale.
    -- The paid prompt becomes that sale's proof instead (it moves no money).
    SELECT t.* INTO v_sale FROM public.transactions t
    WHERE t.business_id = v_req.business_id AND t.payment_ref = upper(p_receipt) AND t.deleted_at IS NULL
    LIMIT 1 FOR UPDATE;
    IF FOUND THEN
        IF v_sale.payment_method = 'M-Pesa' AND v_req.transaction_id IS NULL
           AND public.fn_sale_till_linked(v_sale.id) + v_req.amount <= v_sale.final_total + 0.004 THEN
            UPDATE public.mpesa_transactions SET transaction_id = v_sale.id WHERE id = v_req.id;
        END IF;
        RETURN;
    END IF;
    INSERT INTO public.mpesa_till_payments (business_id, trans_id, trans_type, amount, msisdn, payer_name, trans_time, note, raw)
    VALUES (v_req.business_id, p_receipt, 'Till prompt', v_req.amount, v_req.phone, NULL, NOW(),
            'Prompt sent from the till by ' || COALESCE(v_req.requested_by, 'staff'),
            jsonb_build_object('source', 'till_prompt', 'promptId', v_req.id))
    ON CONFLICT (trans_id) DO NOTHING;
    PERFORM public.fn_notify_user(v_req.business_id, v_req.requested_user_id, 'M-Pesa payment received',
        format('Ksh %s from %s (%s). Finish the sale with this code.', v_req.amount, v_req.phone, p_receipt),
        jsonb_build_object('tillPaymentCode', p_receipt));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_queue_till_prompt(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_queue_till_prompt(uuid, text) TO service_role;

-- 9. Removing a sale reverses money and stock too, not only the books -----------------------
-- Found: a removed (voided) sale left the books (acc_post_source posts nothing for it) but its
-- money stayed on the Payments balance and its goods stayed out of stock, so the Payments screen
-- and the books disagreed by the sale's total (money rule 2; rule 4 says removing reverses both).
-- A credit sale or a refunded sale can't be removed: its debt / refund would contradict it.
CREATE OR REPLACE FUNCTION public.fn_sale_void_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
        RAISE EXCEPTION 'A removed sale can''t come back. Record it again.';
    END IF;
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        IF OLD.payment_method IN ('Credit', 'Credit_Debt') THEN
            RAISE EXCEPTION 'A credit sale can''t be removed: refund it, taking it off the customer''s debt.';
        END IF;
        IF EXISTS (SELECT 1 FROM public.credit_notes WHERE transaction_id = OLD.id) THEN
            RAISE EXCEPTION 'This sale has refunds. Refund the rest instead of removing it.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_0_sale_void_guard ON public.transactions;
CREATE TRIGGER trg_0_sale_void_guard BEFORE UPDATE OF deleted_at ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_void_guard();

CREATE OR REPLACE FUNCTION public.fn_sale_void_reverse() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_by  text := COALESCE(NULLIF(NEW.last_modified_by, ''), 'Staff');
    v_ref text := public.fn_receipt_number(NEW.id);
    i     record;
    v_old numeric;
BEGIN
    IF OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
    -- The money fn_process_completed_transaction added when the sale was saved.
    IF NEW.payment_method NOT IN ('Credit_Debt', 'Credit') AND NEW.final_total > 0 THEN
        PERFORM public.fn_post_money_asset(NEW.business_id, NEW.payment_method::text, -NEW.final_total,
            'Sale removed: ' || v_ref, NULL, NULL, v_by);
    END IF;
    -- The goods go back on the shelf (the books took the cost of goods back already).
    FOR i IN SELECT product_id, product_name, quantity FROM public.transaction_items
             WHERE transaction_id = NEW.id AND product_id IS NOT NULL LOOP
        SELECT stock INTO v_old FROM public.products WHERE id = i.product_id FOR UPDATE;
        IF FOUND THEN
            UPDATE public.products SET stock = v_old + i.quantity, updated_at = NOW() WHERE id = i.product_id;
            INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                previous_stock, new_stock, reason, reference_number, staff_name, notes)
            VALUES (NEW.business_id, i.product_id, i.product_name, 'Restock', i.quantity, v_old, v_old + i.quantity,
                'Sale removed', v_ref, v_by, 'Goods of removed sale ' || v_ref);
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_void_reverse ON public.transactions;
CREATE TRIGGER trg_sale_void_reverse AFTER UPDATE OF deleted_at ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_void_reverse();

