-- 20261231038_paystack_mpesa.sql
-- Paystack for businesses without their own Daraja or Airtel keys (2026-12-12).
-- Design: docs/superpowers/specs/2026-12-12-paystack-mpesa-and-setup-design.md
--
-- 1. Who sends an M-Pesa or Airtel prompt: the business's own keys first, else Paystack
--    (fn_prompt_provider). A Paystack prompt is an ordinary mpesa_transactions /
--    airtel_transactions row with provider 'paystack' and our reference.
-- 2. Money Paystack collects has its own balance and books account until Paystack pays it out.
--    The payment method stays M-Pesa, Airtel Money or Card: payments.collected_by and
--    transactions.paystack_amount (how much of the sale Paystack collected) say where the money is.
--    The existing functions post a payment to its method as before; the triggers here then move the
--    Paystack part, and acc_post_source books it in the same place.
-- 3. Paystack's fee is one expenses row per payment (provider_fee), out of that balance.
-- 4. settle_paystack_prompt / settle_paystack_card do 2 and 3 in the payment's own transaction.
--
-- Rollback: drop the functions and triggers created here; re-run the earlier definitions of
-- fn_post_money_asset, acc_money_key, acc_key_method, settle_card_payment,
-- fn_settle_online_order_card, website_accepts_airtel (20261120001), acc_ensure_accounts
-- (20261121001), acc_post_source (20261224003), acc_rebuild_start, acc_source_ids,
-- run_payment_sweep, fn_sale_mpesa_proven, sale_payment_status, attach_card_payment_to_sale and fn_audit_sale_change; restore the two
-- constraints in section 1. Columns can stay. Do this only while the Paystack balance is zero.

-- ── 1. Columns ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.mpesa_transactions ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'daraja'
    CHECK (provider IN ('daraja', 'paystack'));
ALTER TABLE public.airtel_transactions ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'airtel'
    CHECK (provider IN ('airtel', 'paystack'));
ALTER TABLE public.card_payment_settings
    ADD COLUMN IF NOT EXISTS prompts_enabled boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS last_webhook_at timestamptz,
    ADD COLUMN IF NOT EXISTS payout_to text NOT NULL DEFAULT 'Bank' CHECK (payout_to IN ('Bank', 'M-Pesa'));
ALTER TABLE public.card_payments
    ADD COLUMN IF NOT EXISTS paid_method text CHECK (paid_method IN ('Card', 'M-Pesa', 'Airtel Money')),
    -- Counted in the Paystack balance. Payments settled before this change stay in Card.
    ADD COLUMN IF NOT EXISTS in_paystack boolean NOT NULL DEFAULT false,
    -- Paystack's own reference for a card reader payment (its payouts name that one).
    ADD COLUMN IF NOT EXISTS charge_reference text;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS collected_by text CHECK (collected_by = 'paystack');
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS paystack_amount numeric(14, 2) NOT NULL DEFAULT 0
    CHECK (paystack_amount >= 0);
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS provider_fee boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.transactions.paystack_amount IS
    'How much of this sale Paystack collected. Set by the database from the proven payments, never by the app.';

ALTER TABLE public.money_assets DROP CONSTRAINT IF EXISTS money_assets_method_check;
ALTER TABLE public.money_assets ADD CONSTRAINT money_assets_method_check
    CHECK (method IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank', 'Paystack'));
ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_payment_method_check;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_payment_method_check
    CHECK (payment_method IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank', 'Paystack'));

-- ── 2. The Paystack balance and its books account ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.acc_money_key(p_method text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE p_method
        WHEN 'M-Pesa' THEN 'mpesa' WHEN 'Mobile_Wallet' THEN 'mpesa'
        WHEN 'Airtel Money' THEN 'airtel'
        WHEN 'Bank' THEN 'bank'
        WHEN 'Card' THEN 'card'
        WHEN 'Paystack' THEN 'paystack'
        ELSE 'cash' END;
$$;
CREATE OR REPLACE FUNCTION public.acc_key_method(p_key text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE p_key
        WHEN 'cash' THEN 'Cash' WHEN 'mpesa' THEN 'M-Pesa' WHEN 'airtel' THEN 'Airtel Money'
        WHEN 'bank' THEN 'Bank' WHEN 'card' THEN 'Card' WHEN 'paystack' THEN 'Paystack' ELSE NULL END;
$$;

CREATE OR REPLACE FUNCTION public.fn_post_money_asset(p_business_id uuid, p_method text, p_delta numeric, p_description text, p_payment_id uuid DEFAULT NULL::uuid, p_expense_id uuid DEFAULT NULL::uuid, p_recorded_by text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_method   TEXT := CASE WHEN p_method = 'Mobile_Wallet' THEN 'M-Pesa' WHEN p_method = 'Other' THEN 'Cash' ELSE p_method END;
    v_asset_id UUID;
    v_after    NUMERIC(14,2);
BEGIN
    IF COALESCE(p_delta, 0) = 0 THEN
        RETURN;
    END IF;
    -- The business is being deleted along with this row: nothing to post to.
    IF NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business_id) THEN
        RETURN;
    END IF;
    IF v_method IS NULL OR v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank', 'Paystack') THEN
        RAISE EXCEPTION 'Choose Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;

    INSERT INTO public.money_assets (business_id, method, balance)
    VALUES (p_business_id, v_method, p_delta)
    ON CONFLICT (business_id, method)
    DO UPDATE SET balance = money_assets.balance + p_delta, updated_at = NOW()
    RETURNING id, balance INTO v_asset_id, v_after;

    INSERT INTO public.payment_asset_ledger (
        business_id, asset_id, payment_id, expense_id, type, method, amount,
        balance_before, balance_after, description, recorded_by
    )
    VALUES (
        p_business_id, v_asset_id, p_payment_id, p_expense_id,
        CASE WHEN p_delta > 0 THEN 'Credit' ELSE 'Debit' END, v_method, p_delta,
        v_after - p_delta, v_after, p_description, p_recorded_by
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.acc_ensure_accounts(p_business_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = p_business_id) THEN
        RETURN;
    END IF;
    INSERT INTO public.acc_accounts (business_id, code, name, type, system_key, description)
    SELECT p_business_id, a.code, a.name, a.type, a.k, a.d
    FROM (VALUES
        ('1000', 'Cash on hand',                    'asset',     'cash',         'Cash in the till and the safe'),
        ('1010', 'M-Pesa',                          'asset',     'mpesa',        'Till, paybill and M-Pesa prompts'),
        ('1015', 'Airtel Money',                    'asset',     'airtel',       'Airtel Money payments'),
        ('1020', 'Bank',                            'asset',     'bank',         'Bank account'),
        ('1030', 'Card payments',                   'asset',     'card',         'Card payments not yet paid out to the bank'),
        ('1040', 'Paystack, not yet paid out',      'asset',     'paystack',     'Money Paystack collected for us and has not sent to the bank or M-Pesa yet, after its fees'),
        ('1100', 'Customers owe us',                'asset',     'receivable',   'Debt from credit sales (receivables)'),
        ('1200', 'Stock',                           'asset',     'inventory',    'Value of goods in stock, at cost'),
        ('1210', 'Stock on the way to branches',    'asset',     'in_transit',   'Stock sent to another branch and not yet received there, at cost'),
        ('1300', 'VAT on purchases',                'asset',     'vat_input',    'VAT paid on supplier bills, claimed back from KRA'),
        ('1500', 'Equipment & fixed assets',        'asset',     'fixed_assets', 'Fridges, coolers, motorbikes, furniture'),
        ('1510', 'Depreciation so far',             'asset',     'acc_depreciation', 'Value used up on fixed assets (shown as minus)'),
        ('2000', 'We owe suppliers',                'liability', 'payable',      'Supplier bills not yet paid (payables)'),
        ('2050', 'Goods received, not billed',      'liability', 'grni',         'Goods that arrived before the supplier''s bill, at the order price'),
        ('2100', 'Customer wallet money',           'liability', 'wallets',      'Money customers keep with us in their wallets'),
        ('2150', 'Payments not matched to a sale',  'liability', 'unmatched',    'Walk-in payments received before a sale or customer is known'),
        ('2200', 'VAT to pay KRA',                  'liability', 'vat',          'VAT charged on sales, less VAT paid to KRA'),
        ('2300', 'Loans',                           'liability', 'loans',        'Money borrowed'),
        ('3000', 'Owner''s capital',                'equity',    'capital',      'Money the owner put into the business'),
        ('3050', 'Opening balances',                'equity',    'opening',      'Balances brought in when the books started'),
        ('3100', 'Owner drawings',                  'equity',    'drawings',     'Money the owner took out'),
        ('3200', 'Owner''s account between branches','equity',   'branches',     'Stock moved between branches of the same owner, at cost. Adds up to zero across all branches'),
        ('3900', 'Retained earnings',               'equity',    'retained',     'Profit kept from past years'),
        ('4000', 'Sales',                           'income',    'sales',        'Goods sold, after discounts, without VAT'),
        ('4010', 'Delivery fees',                   'income',    'delivery',     'Delivery charges on sales'),
        ('4900', 'Other income',                    'income',    'other_income', 'Income that is not from sales'),
        ('5000', 'Cost of goods sold',              'expense',   'cogs',         'What the goods sold cost us'),
        ('5100', 'Stock losses & count differences','expense',   'stock_loss',   'Damage, production waste, stock count differences and stock lost between branches'),
        ('5300', 'Loyalty points used on debt',     'expense',   'loyalty',      'Debt paid with loyalty points instead of money'),
        ('6000', 'General expenses',                'expense',   'expenses',     'Expenses without a category'),
        ('6900', 'Depreciation',                    'expense',   'depreciation', 'Value of fixed assets used up this period'),
        ('6990', 'Cash short or over',              'expense',   'cash_diff',    'Differences found when counting money')
    ) AS a(code, name, type, k, d)
    WHERE NOT EXISTS (SELECT 1 FROM public.acc_accounts x WHERE x.business_id = p_business_id AND x.system_key = a.k)
    ON CONFLICT DO NOTHING;
    -- A code already taken by a typed account: use the next free one in that hundred.
    INSERT INTO public.acc_accounts (business_id, code, name, type, system_key, description)
    SELECT p_business_id,
           (SELECT MIN(c)::TEXT FROM generate_series(a.code::INTEGER + 1, a.code::INTEGER + 89) c
            WHERE NOT EXISTS (SELECT 1 FROM public.acc_accounts y WHERE y.business_id = p_business_id AND y.code = c::TEXT)),
           a.name, a.type, a.k, a.d
    FROM (VALUES
        ('1040', 'Paystack, not yet paid out', 'asset', 'paystack', 'Money Paystack collected for us and has not sent to the bank or M-Pesa yet, after its fees'),
        ('1210', 'Stock on the way to branches', 'asset', 'in_transit', 'Stock sent to another branch and not yet received there, at cost'),
        ('1300', 'VAT on purchases', 'asset', 'vat_input', 'VAT paid on supplier bills, claimed back from KRA'),
        ('2050', 'Goods received, not billed', 'liability', 'grni', 'Goods that arrived before the supplier''s bill, at the order price'),
        ('3200', 'Owner''s account between branches', 'equity', 'branches', 'Stock moved between branches of the same owner, at cost. Adds up to zero across all branches'),
        ('4050', 'Promotion discounts', 'income', 'promo_discounts', 'Discounts given with promotion and referral codes at the till. A minus against sales'),
        ('6150', 'Referral rewards', 'expense', 'referral_rewards', 'Wallet credit given to customers for bringing new customers')
    ) AS a(code, name, type, k, d)
    WHERE NOT EXISTS (SELECT 1 FROM public.acc_accounts x WHERE x.business_id = p_business_id AND x.system_key = a.k)
    ON CONFLICT DO NOTHING;
    INSERT INTO public.acc_settings (business_id) VALUES (p_business_id) ON CONFLICT DO NOTHING;
END;
$function$;

CREATE OR REPLACE FUNCTION public.acc_post_source(p_type text, p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    v_ps     NUMERIC;
    v_place  TEXT;
BEGIN
    IF p_type = 'sale' THEN
        SELECT * INTO t FROM public.transactions WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := t.business_id;
        v_date := (t.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_cname := COALESCE(NULLIF(t.customer_name, ''), 'Walk-in');
        v_memo := 'Sale ' || public.fn_receipt_number(t.id) || ' · ' || v_cname;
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
            -- The part Paystack collected waits with Paystack until it is paid out (20261231038).
            v_ps := LEAST(t.paystack_amount, v_money);
            IF v_ps > 0 THEN
                v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'paystack'), v_ps);
            END IF;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_method)), v_money - v_ps);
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
                  || COALESCE(e.category, 'Other') || COALESCE(' · ' || NULLIF(e.description, ''), '');
        IF e.deleted_at IS NULL AND e.amount > 0 AND e.rider_payment THEN
            -- Rider pay (20261130004): paying a rider settles what is owed; the spending was booked on the
            -- delivery's day (source 'rider_pay').
            SELECT l.rider_key, l.rider_name INTO v_party, v_cname
            FROM public.rider_pay_links l WHERE l.expense_id = e.id LIMIT 1;
            v_memo := CASE WHEN e.source = 'petty_cash' THEN 'Petty cash: ' ELSE '' END
                      || 'Paid rider (' || COALESCE(e.payment_method, 'Cash') || ') · ' || COALESCE(NULLIF(e.description, ''), v_cname, 'Rider');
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
        v_place := NULL;
        IF v_ref ~ '^void-[0-9a-f-]{36}-' THEN
            SELECT method, CASE WHEN collected_by = 'paystack' THEN 'Paystack' ELSE method END INTO v_method, v_place FROM public.payments WHERE id = substring(v_ref FROM 6 FOR 36)::UUID;
        ELSIF v_ref ~ '-(debt-payment|wallet-topup)$' THEN
            SELECT method, CASE WHEN collected_by = 'paystack' THEN 'Paystack' ELSE method END INTO v_method, v_place FROM public.payments
            -- A voided payment's code changes; reference_id keeps the original (rebuilding the books).
            WHERE business_id = cl.business_id
              AND regexp_replace(v_ref, '-(debt-payment|wallet-topup)$', '') IN (reference_code, reference_id)
            LIMIT 1;
        END IF;
        IF v_method IS NULL THEN
            v_method := COALESCE(substring(cl.note FROM 'via (M-Pesa|Airtel Money|Cash|Card|Bank)'), 'Cash');
        END IF;

        v_place := COALESCE(v_place, v_method);
        IF cl.type = 'debt_payment' AND v_ref LIKE 'redeem-%' THEN
            v_memo := 'Debt paid with loyalty points · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'loyalty'), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'debt_payment' THEN
            v_memo := 'Debt payment (' || v_method || ') · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_place)), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'wallet_topup' AND v_ref NOT LIKE 'merge-%' THEN
            v_memo := 'Wallet top-up (' || v_method || ') · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_place)), cl.amount);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL AND v_ref LIKE 'void-%' THEN
            v_memo := 'Voided wallet top-up (' || v_method || ') · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_place)), -cl.amount);
        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL THEN
            v_memo := 'Wallet money paid debt · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
        ELSIF cl.type = 'debt_adjustment' AND v_ref LIKE 'void-%' THEN
            v_memo := 'Voided debt payment (' || v_method || ') · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_place)), -cl.amount);
        ELSIF cl.type IN ('debt_adjustment', 'debt_creation') AND cl.transaction_id IS NULL AND v_ref NOT LIKE 'merge-%' THEN
            v_memo := 'Debt added by hand · ' || v_cname;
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
        v_memo := 'Payment ' || COALESCE(py.reference_code, '') || ' (' || py.method || ') · ' || COALESCE(py.customer_name, py.sender_name, 'Walk-in');
        v_rest := py.amount - COALESCE(py.debt_applied, 0) - COALESCE(py.wallet_applied, 0);
        IF py.status = 'Success' AND v_rest > 0 THEN
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(CASE WHEN py.collected_by = 'paystack' THEN 'Paystack' ELSE py.method END)), v_rest);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'unmatched'), -v_rest, 'customer', py.customer_id::TEXT, COALESCE(py.customer_name, py.sender_name));
        END IF;

    ELSIF p_type = 'purchase' THEN
        SELECT * INTO pu FROM public.purchases WHERE id = p_id;
        IF NOT FOUND THEN RETURN; END IF;
        v_b := pu.business_id;
        v_date := (COALESCE(pu.received_at, pu.date) AT TIME ZONE 'Africa/Nairobi')::DATE;
        v_code := COALESCE(NULLIF(pu.reference_number, ''), 'PO-' || upper(left(replace(pu.id::TEXT, '-', ''), 8)));
        v_memo := 'Purchase ' || v_code || ' received · ' || COALESCE(pu.supplier_name, 'Supplier');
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
        v_memo := 'Paid supplier (' || sp.method || ') · ' || sp.supplier_name || COALESCE(' · ' || NULLIF(sp.reference, ''), '');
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
        v_memo := ia.type::TEXT || ': ' || COALESCE(ia.product_name, '') || COALESCE(' · ' || NULLIF(ia.reason, ''), '');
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

    ELSIF p_type = 'paystack_payout' THEN
        -- Paystack sent what it collected to the bank or M-Pesa (20261231038).
        SELECT o.business_id, o.settled_on, 'Paystack paid out to ' || o.paid_to || ' · ' || o.payments_count || ' payments',
               public.acc_l(public.acc_l('[]'::jsonb, public.acc_account(o.business_id, public.acc_money_key(o.paid_to)), o.amount),
                            public.acc_account(o.business_id, 'paystack'), -o.amount)
        INTO v_b, v_date, v_memo, v_lines FROM public.paystack_payouts o WHERE o.id = p_id;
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
$function$;

-- A change of where a sale's money is (20261231038) is bookkeeping, not an edit by a person.
CREATE OR REPLACE FUNCTION public.fn_audit_sale_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    -- Bookkeeping and the rider's delivery progress are not edits.
    v_ignore   TEXT[] := ARRAY['updated_at', 'created_at', 'version', 'sync_status', 'last_modified_by', 'status', 'paystack_amount'];
    v_delivery TEXT[] := ARRAY['rider_id', 'rider_name', 'delivery_status', 'delivered_at', 'trip_id'];
    v_old      JSONB := to_jsonb(OLD);
    v_new      JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(NEW) ELSE '{}'::JSONB END;
    v_changes  JSONB := '{}'::JSONB;
    v_key      TEXT;
    v_action   TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = OLD.business_id) THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
            CONTINUE WHEN v_key = ANY(v_ignore);
            IF (v_old -> v_key) IS DISTINCT FROM (v_new -> v_key) THEN
                v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key));
            END IF;
        END LOOP;
        -- Nothing changed, or only a rider taking / moving the delivery along.
        IF v_changes = '{}'::JSONB
           OR NOT EXISTS (SELECT 1 FROM jsonb_object_keys(v_changes) k WHERE k <> ALL(v_delivery)) THEN
            RETURN NULL;
        END IF;
    END IF;

    v_action := CASE
        WHEN TG_OP = 'DELETE' THEN 'DELETE'
        WHEN v_changes ? 'deleted_at' AND (v_new ->> 'deleted_at') IS NOT NULL THEN 'DELETE'
        WHEN v_changes ? 'deleted_at' THEN 'RESTORE'
        ELSE 'UPDATE'
    END;

    INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
    VALUES (
        OLD.business_id,
        (SELECT u.id FROM public.users u WHERE u.id = auth.uid() OR u.auth_user_id = auth.uid() LIMIT 1),
        v_action,
        'transactions',
        OLD.id::TEXT,
        jsonb_build_object('label', 'Sale ' || public.fn_receipt_number(OLD.id), 'by', public.fn_audit_actor_name())
            || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changes', v_changes) ELSE '{}'::JSONB END
    );
    RETURN NULL;
END;
$function$;

-- Moves money the normal functions put under its method to the Paystack balance (or back, when
-- p_amount is negative).
CREATE OR REPLACE FUNCTION public.fn_paystack_move(p_business_id uuid, p_method text, p_amount numeric, p_what text,
                                                   p_payment_id uuid DEFAULT NULL, p_by text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF COALESCE(p_amount, 0) = 0 THEN RETURN; END IF;
    PERFORM public.fn_post_money_asset(p_business_id, p_method, -p_amount, p_what, p_payment_id, NULL, p_by);
    PERFORM public.fn_post_money_asset(p_business_id, 'Paystack', p_amount, p_what, p_payment_id, NULL, p_by);
    IF p_amount > 0 THEN
        UPDATE public.money_assets SET last_payment_at = now() WHERE business_id = p_business_id AND method = 'Paystack';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_paystack_move(uuid, text, numeric, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Is this code one of our Paystack payments for this business?
CREATE OR REPLACE FUNCTION public.fn_is_paystack_code(p_business_id uuid, p_code text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT p_code IS NOT NULL AND (
        EXISTS (SELECT 1 FROM public.mpesa_transactions
                WHERE checkout_request_id = p_code AND business_id = p_business_id AND provider = 'paystack')
     OR EXISTS (SELECT 1 FROM public.airtel_transactions
                WHERE reference = p_code AND business_id = p_business_id AND provider = 'paystack')
     OR EXISTS (SELECT 1 FROM public.card_payments
                WHERE reference = p_code AND business_id = p_business_id AND in_paystack));
$$;
REVOKE ALL ON FUNCTION public.fn_is_paystack_code(uuid, text) FROM PUBLIC, anon, authenticated;

-- 2a. Payments (walk-in, debt, wallet).
CREATE OR REPLACE FUNCTION public.fn_payment_collected_by() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        NEW.collected_by := OLD.collected_by;
    ELSE
        NEW.collected_by := CASE WHEN NEW.method IN ('M-Pesa', 'Airtel Money', 'Card')
                                  AND public.fn_is_paystack_code(NEW.business_id, NEW.reference_code) THEN 'paystack' END;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_payment_collected_by ON public.payments;
CREATE TRIGGER trg_payment_collected_by BEFORE INSERT OR UPDATE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_payment_collected_by();

CREATE OR REPLACE FUNCTION public.fn_payment_paystack_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.collected_by IS DISTINCT FROM 'paystack' THEN RETURN NULL; END IF;
    IF NEW.status = 'Success' AND (TG_OP = 'INSERT' OR OLD.status <> 'Success') THEN
        PERFORM public.fn_paystack_move(NEW.business_id, NEW.method, NEW.amount,
            'Collected by Paystack: ' || COALESCE(NEW.reference_code, ''), NEW.id, NEW.recorded_by);
    ELSIF TG_OP = 'UPDATE' AND OLD.status = 'Success' AND NEW.status <> 'Success' THEN
        PERFORM public.fn_paystack_move(NEW.business_id, NEW.method, -OLD.amount,
            'Voided, was with Paystack: ' || COALESCE(OLD.reference_code, ''), NEW.id, NEW.voided_by);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_payment_paystack_money ON public.payments;
CREATE TRIGGER trg_payment_paystack_money AFTER INSERT OR UPDATE OF status ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_payment_paystack_money();

-- 2b. Sales: how much of the sale is proven to be Paystack money.
CREATE OR REPLACE FUNCTION public.fn_sale_paystack_recount(p_sale_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_sum numeric;
BEGIN
    IF p_sale_id IS NULL THEN RETURN; END IF;
    SELECT COALESCE((SELECT SUM(a.amount) FROM public.mpesa_till_allocations a
                     JOIN public.mpesa_till_payments p ON p.id = a.till_payment_id
                     JOIN public.mpesa_transactions m ON m.checkout_request_id = p.trans_id AND m.provider = 'paystack'
                     WHERE a.sale_id = p_sale_id AND a.reversed_at IS NULL), 0)
         + COALESCE((SELECT SUM(m.amount) FROM public.mpesa_transactions m
                     WHERE m.transaction_id = p_sale_id AND m.provider = 'paystack' AND m.status = 'Completed'), 0)
         + COALESCE((SELECT SUM(x.amount) FROM public.airtel_transactions x
                     WHERE x.sale_id = p_sale_id AND x.provider = 'paystack' AND x.status = 'Completed'), 0)
         + COALESCE((SELECT SUM(c.amount_paid) FROM public.card_payments c
                     WHERE c.transaction_id = p_sale_id AND c.in_paystack AND c.status = 'success'), 0)
    INTO v_sum;
    PERFORM set_config('isms.paystack_sale', 'on', true);
    -- A removed sale keeps its last figure: the money went back out when it was removed.
    UPDATE public.transactions t SET paystack_amount = LEAST(v_sum, t.final_total)
    WHERE t.id = p_sale_id AND t.deleted_at IS NULL AND t.payment_method IN ('M-Pesa', 'Airtel Money', 'Card')
      AND t.paystack_amount <> LEAST(v_sum, t.final_total);
    PERFORM set_config('isms.paystack_sale', '', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sale_paystack_recount(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_sale_paystack_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.paystack_amount := 0;
    ELSIF COALESCE(current_setting('isms.paystack_sale', true), '') <> 'on' THEN
        NEW.paystack_amount := OLD.paystack_amount;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_paystack_guard ON public.transactions;
CREATE TRIGGER trg_sale_paystack_guard BEFORE INSERT OR UPDATE OF paystack_amount ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_paystack_guard();

CREATE OR REPLACE FUNCTION public.fn_sale_paystack_money() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
        -- fn_sale_void_reverse takes the whole sale out of its method: this part was with Paystack.
        PERFORM public.fn_paystack_move(NEW.business_id, NEW.payment_method::text, -NEW.paystack_amount,
            'Sale removed, was with Paystack: ' || public.fn_receipt_number(NEW.id), NULL, NEW.last_modified_by);
    ELSIF NEW.deleted_at IS NULL THEN
        PERFORM public.fn_paystack_move(NEW.business_id, NEW.payment_method::text, NEW.paystack_amount - OLD.paystack_amount,
            CASE WHEN NEW.paystack_amount > OLD.paystack_amount THEN 'Collected by Paystack: ' ELSE 'Unlinked from Paystack: ' END
                || public.fn_receipt_number(NEW.id), NULL, NEW.staff_name);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_paystack_money ON public.transactions;
CREATE TRIGGER trg_sale_paystack_money AFTER UPDATE OF paystack_amount, deleted_at ON public.transactions
    FOR EACH ROW WHEN (OLD.paystack_amount IS DISTINCT FROM NEW.paystack_amount OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
    EXECUTE FUNCTION public.fn_sale_paystack_money();

-- A till sale paid by a payment link carries the link's reference as its code: that links them.
CREATE OR REPLACE FUNCTION public.fn_sale_claim_paystack_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.card_payments;
BEGIN
    IF NEW.payment_ref IS NULL OR NEW.payment_method NOT IN ('M-Pesa', 'Airtel Money') THEN RETURN NULL; END IF;
    SELECT * INTO c FROM public.card_payments
    WHERE business_id = NEW.business_id AND reference = NEW.payment_ref AND purpose = 'sale' AND status = 'success' AND in_paystack FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF c.transaction_id IS NOT NULL THEN
        RAISE EXCEPTION 'The payment % was already used. Check the code again.', c.reference;
    END IF;
    IF c.payment_id IS NOT NULL THEN
        RAISE EXCEPTION 'The payment % was already recorded as a walk-in payment. Void that payment first, then save the sale.', c.reference;
    END IF;
    IF abs(c.amount_paid - round(NEW.final_total, 2)) > 0.004 THEN
        RAISE EXCEPTION 'The payment % is KSh %, but this sale is KSh %.', c.reference,
            to_char(c.amount_paid, 'FM999,999,990.00'), to_char(NEW.final_total, 'FM999,999,990.00');
    END IF;
    UPDATE public.card_payments SET transaction_id = NEW.id, updated_at = now() WHERE id = c.id;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_claim_paystack_link ON public.transactions;
CREATE TRIGGER trg_sale_claim_paystack_link AFTER INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_claim_paystack_link();

-- A removed sale frees its link or card payment, like an Airtel prompt (20261219002): it can pay
-- the sale again, and the 30-minute wait before it counts as a walk-in payment starts again.
CREATE OR REPLACE FUNCTION public.fn_sale_release_card_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE public.card_payments SET transaction_id = NULL, updated_at = now()
    WHERE transaction_id = NEW.id AND purpose = 'sale' AND in_paystack;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_release_card_payment ON public.transactions;
CREATE TRIGGER trg_sale_release_card_payment AFTER UPDATE OF deleted_at ON public.transactions
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION public.fn_sale_release_card_payment();

-- As before (20261120001), and a payment already recorded on its own can't also pay a sale.
CREATE OR REPLACE FUNCTION public.attach_card_payment_to_sale(p_card_payment_id uuid, p_transaction_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_card public.card_payments%ROWTYPE;
BEGIN
    SELECT * INTO v_card FROM public.card_payments WHERE id = p_card_payment_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Card payment not found.';
    END IF;
    PERFORM public.assert_business_member(v_card.business_id);
    PERFORM public.assert_permission(v_card.business_id, 'pos.create_sale', 'payments.card');
    IF v_card.purpose <> 'sale' OR v_card.status <> 'success' THEN
        RAISE EXCEPTION 'Only a paid card sale can be linked to a sale.';
    END IF;
    IF v_card.payment_id IS NOT NULL THEN
        RAISE EXCEPTION 'The payment % was already recorded as a walk-in payment. Void that payment first.', v_card.reference;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE id = p_transaction_id AND business_id = v_card.business_id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Sale not found.';
    END IF;
    UPDATE public.card_payments SET transaction_id = p_transaction_id, updated_at = NOW()
    WHERE id = v_card.id AND transaction_id IS NULL;
END;
$$;

-- Whatever links or unlinks a payment and a sale, the sale is counted again.
CREATE OR REPLACE FUNCTION public.fn_paystack_link_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_col text := TG_ARGV[0];
    v_new uuid := (to_jsonb(NEW)->>v_col)::uuid;
    v_old uuid := CASE WHEN TG_OP = 'UPDATE' THEN (to_jsonb(OLD)->>v_col)::uuid END;
BEGIN
    PERFORM public.fn_sale_paystack_recount(v_new);
    IF v_old IS DISTINCT FROM v_new THEN
        PERFORM public.fn_sale_paystack_recount(v_old);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_paystack_link ON public.mpesa_till_allocations;
CREATE TRIGGER trg_paystack_link AFTER INSERT OR UPDATE ON public.mpesa_till_allocations
    FOR EACH ROW EXECUTE FUNCTION public.fn_paystack_link_changed('sale_id');
DROP TRIGGER IF EXISTS trg_paystack_link ON public.mpesa_transactions;
CREATE TRIGGER trg_paystack_link AFTER UPDATE OF transaction_id, status, amount ON public.mpesa_transactions
    FOR EACH ROW WHEN (NEW.provider = 'paystack') EXECUTE FUNCTION public.fn_paystack_link_changed('transaction_id');
DROP TRIGGER IF EXISTS trg_paystack_link ON public.airtel_transactions;
CREATE TRIGGER trg_paystack_link AFTER UPDATE OF sale_id, status, amount ON public.airtel_transactions
    FOR EACH ROW WHEN (NEW.provider = 'paystack') EXECUTE FUNCTION public.fn_paystack_link_changed('sale_id');
DROP TRIGGER IF EXISTS trg_paystack_link ON public.card_payments;
CREATE TRIGGER trg_paystack_link AFTER UPDATE OF transaction_id, status, amount_paid ON public.card_payments
    FOR EACH ROW WHEN (NEW.in_paystack) EXECUTE FUNCTION public.fn_paystack_link_changed('transaction_id');

-- ── 3. The fee ───────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_expense_fee_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_ours boolean := COALESCE(current_setting('isms.paystack_fee', true), '') = 'on'
                   OR COALESCE(current_setting('isms.company_purge', true), '') = 'on';
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.provider_fee AND NOT v_ours THEN
            RAISE EXCEPTION 'This is Paystack''s fee. It can''t be changed.';
        END IF;
        RETURN OLD;
    END IF;
    IF v_ours THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' AND NEW.provider_fee THEN
        RAISE EXCEPTION 'This is Paystack''s fee. It is recorded by itself.';
    END IF;
    IF TG_OP = 'UPDATE' AND (OLD.provider_fee OR NEW.provider_fee)
       AND (NEW.provider_fee, NEW.amount, NEW.payment_method, NEW.category, NEW.business_id, NEW.reference_id, NEW.deleted_at, NEW.date)
           IS DISTINCT FROM
           (OLD.provider_fee, OLD.amount, OLD.payment_method, OLD.category, OLD.business_id, OLD.reference_id, OLD.deleted_at, OLD.date) THEN
        RAISE EXCEPTION 'This is Paystack''s fee. It can''t be changed.';
    END IF;
    IF NEW.payment_method = 'Paystack' AND NOT NEW.provider_fee THEN
        RAISE EXCEPTION 'Money with Paystack can''t be spent until Paystack pays it out.';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_expense_fee_guard ON public.expenses;
CREATE TRIGGER trg_expense_fee_guard BEFORE INSERT OR UPDATE OR DELETE ON public.expenses
    FOR EACH ROW EXECUTE FUNCTION public.fn_expense_fee_guard();

-- One row per payment. The expense triggers take it out of the balance and post it to the books.
CREATE OR REPLACE FUNCTION public.fn_record_paystack_fee(p_business_id uuid, p_reference text, p_fee numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF round(COALESCE(p_fee, 0), 2) <= 0 THEN RETURN; END IF;
    PERFORM set_config('isms.paystack_fee', 'on', true);
    INSERT INTO public.expenses (business_id, category, amount, description, staff_name, payment_method, reference_id, provider_fee, last_modified_by)
    VALUES (p_business_id, 'Payment fees', round(p_fee, 2), 'Paystack fee on ' || p_reference, 'Paystack', 'Paystack',
            'paystack-fee-' || p_reference, true, 'Paystack')
    ON CONFLICT (business_id, reference_id) WHERE reference_id IS NOT NULL DO NOTHING;
    PERFORM set_config('isms.paystack_fee', '', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_record_paystack_fee(uuid, text, numeric) FROM PUBLIC, anon, authenticated;

-- ── 4. Settling ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.settle_card_payment(p_reference text, p_success boolean, p_amount_paid numeric, p_provider_reference text, p_card_brand text, p_card_last4 text, p_failure_reason text, p_raw jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_card   public.card_payments%ROWTYPE;
    v_pid    UUID;
    v_result TEXT := 'paid';
    v_last4  TEXT := CASE WHEN p_card_last4 ~ '^[0-9]{4}$' THEN p_card_last4 END;
BEGIN
    SELECT * INTO v_card FROM public.card_payments WHERE reference = p_reference FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unknown';
    END IF;
    IF v_card.status = 'success' THEN
        RETURN 'duplicate';
    END IF;

    IF NOT p_success THEN
        IF v_card.status = 'pending' THEN
            UPDATE public.card_payments
            SET status = 'failed', failure_reason = left(COALESCE(p_failure_reason, 'Not paid'), 300),
                raw = COALESCE(p_raw, raw), updated_at = NOW()
            WHERE id = v_card.id;
            IF v_card.online_order_id IS NOT NULL THEN
                UPDATE public.online_orders SET status = 'payment_failed'
                WHERE id = v_card.online_order_id AND status = 'pending_payment'
                  AND NOT EXISTS (SELECT 1 FROM public.mpesa_transactions m
                                  WHERE m.online_order_id = v_card.online_order_id AND m.status = 'Pending');
            END IF;
        END IF;
        RETURN 'failed';
    END IF;

    UPDATE public.card_payments
    SET status = 'success',
        amount_paid = round(COALESCE(p_amount_paid, amount), 2),
        provider_reference = COALESCE(p_provider_reference, provider_reference),
        card_brand = COALESCE(initcap(p_card_brand), card_brand),
        card_last4 = COALESCE(v_last4, card_last4),
        failure_reason = NULL,
        raw = COALESCE(p_raw, raw),
        paid_at = NOW(),
        updated_at = NOW()
    WHERE id = v_card.id
    RETURNING * INTO v_card;

    IF v_card.purpose = 'payment' THEN
        v_pid := public.process_business_payment(
            v_card.business_id, v_card.reference, v_card.amount_paid, COALESCE(v_card.paid_method, 'Card'),
            COALESCE(v_card.payer_name, COALESCE(v_card.paid_method, 'Card') || ' payment'), v_card.payer_phone, 'Success', NOW(),
            v_card.customer_id, NULL,
            CASE WHEN v_card.customer_id IS NULL THEN 'walk-in' ELSE 'customer' END,
            COALESCE(v_card.description, COALESCE(v_card.paid_method, 'Card') || ' payment') || COALESCE(' (' || v_card.card_brand || ' •••• ' || v_card.card_last4 || ')', ''),
            v_card.requested_by
        );
        UPDATE public.card_payments SET payment_id = v_pid WHERE id = v_card.id;
    ELSIF v_card.purpose = 'online_order' THEN
        v_result := public.fn_settle_online_order_card(v_card.id);
    END IF;

    IF v_card.purpose <> 'online_order' AND v_card.amount_paid <> v_card.amount THEN
        PERFORM public.fn_notify_staff(v_card.business_id, 'Card payment amount differs',
            format('Card payment %s was for %s but %s was paid.', v_card.reference, v_card.amount, v_card.amount_paid),
            jsonb_build_object('cardPaymentId', v_card.id));
    END IF;

    RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_settle_online_order_card(p_card_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_card   public.card_payments%ROWTYPE;
    v_order  public.online_orders%ROWTYPE;
    v_tx_id  UUID;
    v_short  TEXT;
    v_reason TEXT;
    v_label  TEXT;
    v_method TEXT;
BEGIN
    SELECT * INTO v_card FROM public.card_payments WHERE id = p_card_id;
    v_method := COALESCE(v_card.paid_method, 'Card');  -- a payment link can be paid by phone too
    SELECT * INTO v_order FROM public.online_orders WHERE id = v_card.online_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unknown';
    END IF;
    v_label := v_method || ' ' || COALESCE(v_card.card_brand || ' ', '') || COALESCE('•••• ' || v_card.card_last4 || ' ', '') || v_card.reference;

    IF COALESCE(v_card.amount_paid, 0) <> v_order.total THEN
        v_reason := format('%s paid %s but the order total is %s.', v_label, v_card.amount_paid, v_order.total);
    ELSIF v_order.status NOT IN ('pending_payment', 'payment_failed') THEN
        v_reason := format('Extra payment %s of %s arrived on an order that was already %s. It may need a refund.',
                           v_card.reference, v_card.amount_paid, v_order.status);
    END IF;

    IF v_reason IS NOT NULL THEN
        UPDATE public.online_orders
        SET needs_attention = TRUE, attention_reason = concat_ws(' ', attention_reason, v_reason)
        WHERE id = v_order.id;
        PERFORM public.fn_notify_staff(v_order.business_id, 'Online payment needs checking',
            'Order #' || v_order.order_number || ': ' || v_reason, jsonb_build_object('orderId', v_order.id));
        RETURN 'flagged';
    END IF;

    SELECT i.product_name INTO v_short
    FROM public.online_order_items i
    JOIN public.products p ON p.id = i.product_id
    WHERE i.order_id = v_order.id AND p.stock < i.quantity
    LIMIT 1;

    INSERT INTO public.transactions
        (business_id, total, discount, tax, final_total, amount_paid, payment_method,
         customer_id, customer_name, staff_name, note, is_delivery, delivery_fee, reference_id)
    SELECT v_order.business_id, v_order.subtotal + v_order.delivery_fee, v_order.discount, 0, v_order.total, v_order.total, v_method::public.payment_method,
           public.fn_account_customer(a.id, v_order.business_id), v_order.customer_name, 'Website',
           'Online order #' || v_order.order_number || ', ' || v_label,
           v_order.fulfilment = 'delivery', v_order.delivery_fee, 'online-' || v_order.id
    FROM (SELECT 1) one
    LEFT JOIN public.customer_accounts a ON a.id = v_order.account_id
    RETURNING id INTO v_tx_id;

    INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, line_total)
    SELECT v_tx_id, product_id, product_name, unit_price, quantity, line_total
    FROM public.online_order_items
    WHERE order_id = v_order.id;

    UPDATE public.card_payments SET transaction_id = v_tx_id WHERE id = v_card.id;

    UPDATE public.online_orders
    SET status = 'paid',
        paid_at = NOW(),
        payment_method = v_method,
        payment_reference = v_card.reference,
        transaction_id = v_tx_id,
        needs_attention = v_short IS NOT NULL,
        attention_reason = CASE WHEN v_short IS NOT NULL
            THEN 'Paid, but stock of ' || v_short || ' ran short before payment arrived.' END
    WHERE id = v_order.id;

    PERFORM public.fn_customer_message(v_order.account_id, v_order.id,
        'We received your ' || CASE WHEN v_method = 'Card' THEN 'card' ELSE v_method END || ' payment for order #' || v_order.order_number || '. Reference: ' || v_card.reference || '.');
    PERFORM public.fn_notify_staff(v_order.business_id, 'New online order',
        'Order #' || v_order.order_number || ' from ' || v_order.customer_name || ' is paid by ' || CASE WHEN v_method = 'Card' THEN 'card' ELSE v_method END || '.'
            || CASE WHEN v_short IS NOT NULL THEN ' Stock of ' || v_short || ' is short.' ELSE '' END,
        jsonb_build_object('orderId', v_order.id));
    RETURN 'paid';
END;
$function$;

-- A prompt sent through Paystack. p_amount and p_fee are what Paystack's verify says.
CREATE OR REPLACE FUNCTION public.settle_paystack_prompt(p_reference text, p_success boolean, p_amount numeric, p_fee numeric, p_raw jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    m public.mpesa_transactions;
    a public.airtel_transactions;
    v_result text;
    v_business uuid;
    v_order uuid;
    v_phone text;
    v_method text;
    v_paid numeric;
BEGIN
    SELECT * INTO m FROM public.mpesa_transactions WHERE checkout_request_id = p_reference FOR UPDATE;
    IF FOUND THEN
        IF m.provider <> 'paystack' THEN RAISE EXCEPTION 'Prompt % was not sent through Paystack.', p_reference; END IF;
        v_business := m.business_id; v_order := m.online_order_id; v_phone := m.phone; v_method := 'M-Pesa';
        v_paid := COALESCE(p_amount, m.amount);
        IF v_order IS NOT NULL THEN
            v_result := public.confirm_online_order_payment(p_reference, CASE WHEN p_success THEN 0 ELSE 1 END, v_paid, p_reference, p_raw);
        ELSE
            v_result := public.confirm_store_payment_request(p_reference, CASE WHEN p_success THEN 0 ELSE 1 END, v_paid, p_reference, p_raw);
        END IF;
    ELSE
        SELECT * INTO a FROM public.airtel_transactions WHERE reference = p_reference FOR UPDATE;
        IF NOT FOUND THEN RETURN 'unknown'; END IF;
        IF a.provider <> 'paystack' THEN RAISE EXCEPTION 'Prompt % was not sent through Paystack.', p_reference; END IF;
        v_business := a.business_id; v_order := a.online_order_id; v_phone := a.phone; v_method := 'Airtel Money';
        v_paid := COALESCE(p_amount, a.amount);
        IF p_success AND a.status <> 'Completed' AND a.amount <> v_paid THEN
            UPDATE public.airtel_transactions SET amount = v_paid WHERE id = a.id;
        END IF;
        v_result := public.confirm_airtel_payment(p_reference, p_success, p_reference, NULL, p_raw->>'reason', p_raw);
        IF v_result = 'paid' THEN
            -- The order's sale: this link is what counts it as Paystack money.
            UPDATE public.airtel_transactions x SET sale_id = o.transaction_id
            FROM public.online_orders o WHERE x.id = a.id AND o.id = x.online_order_id;
        END IF;
    END IF;

    IF p_success AND v_result NOT IN ('unknown', 'failed') THEN
        IF v_result = 'flagged' THEN
            PERFORM public.fn_paystack_extra_money(v_business, v_order, p_reference, v_paid, v_method, v_phone);
        END IF;
        PERFORM public.fn_record_paystack_fee(v_business, p_reference, p_fee);
    END IF;
    RETURN v_result;
END;
$$;

-- An order paid twice, or with the wrong amount: the money arrived, so it is recorded (money rule 1)
-- as a payment to match or refund.
CREATE OR REPLACE FUNCTION public.fn_paystack_extra_money(p_business_id uuid, p_order_id uuid, p_reference text, p_amount numeric, p_method text, p_phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.online_orders;
BEGIN
    SELECT * INTO o FROM public.online_orders WHERE id = p_order_id;
    PERFORM public.process_business_payment(p_business_id, p_reference, p_amount, p_method,
        COALESCE(o.customer_name, 'Website customer'), COALESCE(p_phone, o.customer_phone), 'Success', now(), NULL, o.customer_name, 'walk-in',
        'Online order #' || o.order_number || ': extra or different payment, check if it needs a refund', 'Website');
END;
$$;

-- A card, or a payment link paid by card or phone.
CREATE OR REPLACE FUNCTION public.settle_paystack_card(p_reference text, p_success boolean, p_amount_paid numeric, p_fee numeric,
    p_provider_reference text, p_card_brand text, p_card_last4 text, p_paid_method text, p_failure_reason text, p_raw jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    c public.card_payments;
    v_result text;
BEGIN
    SELECT * INTO c FROM public.card_payments WHERE reference = p_reference FOR UPDATE;
    IF NOT FOUND THEN RETURN 'unknown'; END IF;
    IF p_success AND c.status <> 'success' THEN
        UPDATE public.card_payments SET in_paystack = true, paid_method = COALESCE(p_paid_method, 'Card') WHERE id = c.id;
        c.in_paystack := true;
    END IF;
    v_result := public.settle_card_payment(p_reference, p_success, p_amount_paid, p_provider_reference, p_card_brand, p_card_last4, p_failure_reason, p_raw);
    IF p_success AND c.in_paystack THEN
        IF v_result = 'flagged' THEN
            PERFORM public.fn_paystack_extra_money(c.business_id, c.online_order_id, p_reference, COALESCE(p_amount_paid, c.amount),
                COALESCE(p_paid_method, 'Card'), c.payer_phone);
        END IF;
        PERFORM public.fn_record_paystack_fee(c.business_id, p_reference, p_fee);
    END IF;
    RETURN v_result;
END;
$$;

-- A till prompt, link or card that was paid and no sale used, recorded as a walk-in payment like
-- Airtel's (fn_airtel_till_sweep), so its money is in the books before Paystack pays it out.
-- A prompt is left on Unclaimed when an M-Pesa sale of the same amount, saved about then, has no
-- proof: the cashier probably typed the SMS code, and recording it again would count it twice.
CREATE OR REPLACE FUNCTION public.fn_paystack_till_sweep(p_minutes integer DEFAULT 30) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    r public.mpesa_till_payments;
    c public.card_payments;
    v_sale public.transactions;
    v_pid uuid;
    v_n integer := 0;
BEGIN
    FOR r IN
        SELECT p.* FROM public.mpesa_till_payments p
        JOIN public.mpesa_transactions m ON m.checkout_request_id = p.trans_id AND m.provider = 'paystack'
        WHERE p.status = 'unclaimed' AND p.allocated = 0 AND p.payment_id IS NULL
          AND GREATEST(p.created_at, COALESCE(p.handled_at, p.created_at)) <= now() - make_interval(mins => p_minutes)
          -- Voided by someone on purpose: theirs to decide.
          AND NOT EXISTS (SELECT 1 FROM public.payments x WHERE x.business_id = p.business_id AND x.reference_id = p.trans_id)
        FOR UPDATE OF p SKIP LOCKED
    LOOP
        SELECT t.* INTO v_sale FROM public.transactions t
        WHERE t.business_id = r.business_id AND t.deleted_at IS NULL AND t.payment_method = 'M-Pesa'
          AND abs(t.final_total - r.amount) < 0.005
          AND t.created_at BETWEEN r.created_at - interval '15 minutes' AND r.created_at + interval '60 minutes'
          AND public.fn_sale_mpesa_proven(t.id) < t.final_total - 0.004
        ORDER BY t.created_at LIMIT 1;
        IF FOUND THEN
            IF COALESCE(r.note, '') NOT LIKE 'Looks like sale %' THEN
                UPDATE public.mpesa_till_payments
                SET note = 'Looks like sale ' || public.fn_receipt_number(v_sale.id) || '. Link it there, or mark it as a walk-in payment.'
                WHERE id = r.id;
                PERFORM public.fn_notify_staff(r.business_id, 'Is this payment for a sale?',
                    format('Ksh %s (%s) was paid by prompt, and sale %s has the same amount with no confirmed payment. Open Unclaimed Payments and link them.',
                           r.amount, r.trans_id, public.fn_receipt_number(v_sale.id)),
                    jsonb_build_object('tillPaymentId', r.id));
            END IF;
            CONTINUE;
        END IF;
        v_pid := public.process_business_payment(r.business_id, r.trans_id, r.amount, 'M-Pesa', 'M-Pesa ' || COALESCE(r.msisdn, ''),
            r.msisdn, 'Success', r.trans_time, NULL, NULL, 'walk-in', 'M-Pesa till prompt; no sale used it', 'System');
        UPDATE public.mpesa_till_payments SET status = 'recorded', payment_id = v_pid, handled_by = 'System', handled_at = now()
        WHERE id = r.id;
        PERFORM public.fn_notify_staff(r.business_id, 'M-Pesa payment recorded',
            format('Ksh %s from %s (%s) was paid at the till but no sale used it, so it was recorded as a walk-in payment.',
                   r.amount, COALESCE(r.msisdn, 'a customer'), r.trans_id),
            jsonb_build_object('paymentId', v_pid));
        v_n := v_n + 1;
    END LOOP;

    FOR c IN
        SELECT k.* FROM public.card_payments k
        WHERE k.purpose = 'sale' AND k.status = 'success' AND k.in_paystack AND k.transaction_id IS NULL AND k.payment_id IS NULL
          AND GREATEST(k.paid_at, k.updated_at) <= now() - make_interval(mins => p_minutes)
          AND NOT EXISTS (SELECT 1 FROM public.payments x WHERE x.business_id = k.business_id AND x.reference_code = k.reference)
        FOR UPDATE OF k SKIP LOCKED
    LOOP
        v_pid := public.process_business_payment(c.business_id, c.reference, c.amount_paid, COALESCE(c.paid_method, 'Card'),
            COALESCE(c.payer_name, COALESCE(c.paid_method, 'Card') || ' payment'), c.payer_phone, 'Success', c.paid_at, NULL, NULL,
            'walk-in', 'Paid by link or card at the till; no sale used it', 'System');
        UPDATE public.card_payments SET payment_id = v_pid, updated_at = now() WHERE id = c.id;
        PERFORM public.fn_notify_staff(c.business_id, 'Payment recorded',
            format('Ksh %s by %s (%s) was paid at the till but no sale used it, so it was recorded as a walk-in payment.',
                   c.amount_paid, COALESCE(c.paid_method, 'Card'), c.reference),
            jsonb_build_object('paymentId', v_pid));
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;

-- ── 5. Who sends the prompt ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_prompt_provider(p_business_id uuid, p_method text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT CASE
        WHEN p_method NOT IN ('M-Pesa', 'Airtel Money') OR NOT public.fn_method_enabled(p_business_id, p_method) THEN NULL
        WHEN p_method = 'M-Pesa' AND EXISTS (SELECT 1 FROM public.mpesa_payment_secrets WHERE business_id = p_business_id) THEN 'own'
        WHEN p_method = 'Airtel Money' AND EXISTS (SELECT 1 FROM public.airtel_payment_secrets WHERE business_id = p_business_id) THEN 'own'
        WHEN EXISTS (SELECT 1 FROM public.card_payment_secrets k JOIN public.card_payment_settings s ON s.business_id = k.business_id
                     WHERE k.business_id = p_business_id AND s.prompts_enabled) THEN 'paystack'
    END;
$$;

CREATE OR REPLACE FUNCTION public.website_accepts_mpesa(p_slug text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM public.businesses b
                   WHERE b.website_slug = p_slug AND b.deleted_at IS NULL
                     AND public.fn_prompt_provider(b.id, 'M-Pesa') IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.website_accepts_mpesa(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_accepts_mpesa(text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.website_accepts_airtel(p_slug text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM public.businesses b
                   WHERE b.website_slug = p_slug AND b.deleted_at IS NULL
                     AND CASE public.fn_prompt_provider(b.id, 'Airtel Money')
                         WHEN 'paystack' THEN true
                         WHEN 'own' THEN EXISTS (SELECT 1 FROM public.airtel_payment_settings s WHERE s.business_id = b.id AND s.status = 'connected')
                         ELSE false END);
$$;

REVOKE ALL ON FUNCTION public.settle_paystack_prompt(text, boolean, numeric, numeric, jsonb),
    public.settle_paystack_card(text, boolean, numeric, numeric, text, text, text, text, text, jsonb),
    public.fn_paystack_extra_money(uuid, uuid, text, numeric, text, text),
    public.fn_paystack_till_sweep(integer), public.fn_prompt_provider(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_paystack_prompt(text, boolean, numeric, numeric, jsonb),
    public.settle_paystack_card(text, boolean, numeric, numeric, text, text, text, text, text, jsonb),
    public.fn_paystack_till_sweep(integer), public.fn_prompt_provider(uuid, text) TO service_role;

-- ── 6. The sweep also wakes for Paystack prompts, payment links and unused till payments ─────
CREATE OR REPLACE FUNCTION public.run_payment_sweep()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.mpesa_transactions
        WHERE status = 'Pending' AND checkout_request_id IS NOT NULL
          AND created_at < now() - interval '60 seconds'
          AND created_at > now() - interval '1 day'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.mpesa_settings m
        JOIN public.mpesa_payment_secrets s ON s.business_id = m.business_id
        WHERE s.environment = 'sandbox' AND m.registered_at IS NOT NULL
          AND m.registered_at < now() - interval '4 minutes'
    ) AND NOT EXISTS (
        -- A payment to the platform still waiting (payment-sweep step 4).
        SELECT 1 FROM public.platform_checkouts
        WHERE status = 'pending'
          AND created_at < now() - interval '45 seconds'
          AND created_at > now() - interval '1 day'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.airtel_transactions
        WHERE provider = 'paystack' AND status = 'Pending'
          AND created_at < now() - interval '60 seconds' AND created_at > now() - interval '1 day'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.card_payments
        WHERE channel = 'online' AND status = 'pending'
          AND created_at < now() - interval '30 minutes' AND created_at > now() - interval '1 day'
    ) AND NOT EXISTS (
        -- Paid till prompts no sale used: recorded after 30 minutes.
        SELECT 1 FROM public.airtel_transactions
        WHERE for_till AND status = 'Completed' AND sale_id IS NULL AND payment_id IS NULL AND paid_at > now() - interval '2 days'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.mpesa_till_payments p
        JOIN public.mpesa_transactions m ON m.checkout_request_id = p.trans_id AND m.provider = 'paystack'
        WHERE p.status = 'unclaimed' AND p.created_at > now() - interval '2 days'
    ) AND NOT EXISTS (
        SELECT 1 FROM public.card_payments
        WHERE purpose = 'sale' AND status = 'success' AND in_paystack AND transaction_id IS NULL AND payment_id IS NULL
          AND GREATEST(paid_at, updated_at) > now() - interval '2 days'
    ) THEN
        RETURN;
    END IF;

    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'run_payment_sweep: Vault secrets project_url and service_role_key are not set.';
        RETURN;
    END IF;

    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/payment-sweep',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
    );
END;
$function$;

-- ── 7. Payouts ───────────────────────────────────────────────────────────────────────────────
-- What Paystack sent this branch from one settlement. A settlement can cover several branches that
-- share a Paystack account: each gets its own row, for its own payments, less their fees.
CREATE TABLE IF NOT EXISTS public.paystack_payouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
    settlement_id text NOT NULL,
    amount numeric(14, 2) NOT NULL CHECK (amount > 0),
    paid_to text NOT NULL CHECK (paid_to IN ('Bank', 'M-Pesa')),
    settled_on date NOT NULL,
    payments_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, settlement_id)
);
-- Each payment is paid out once.
CREATE TABLE IF NOT EXISTS public.paystack_payout_items (
    business_id uuid NOT NULL REFERENCES public.businesses (id) ON DELETE CASCADE,
    reference text NOT NULL,
    payout_id uuid NOT NULL REFERENCES public.paystack_payouts (id) ON DELETE CASCADE,
    net numeric(14, 2) NOT NULL,
    PRIMARY KEY (business_id, reference)
);
ALTER TABLE public.paystack_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paystack_payout_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.paystack_payouts, public.paystack_payout_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.paystack_payouts TO authenticated;
GRANT ALL ON public.paystack_payouts, public.paystack_payout_items TO service_role;
DROP POLICY IF EXISTS paystack_payouts_read ON public.paystack_payouts;
CREATE POLICY paystack_payouts_read ON public.paystack_payouts FOR SELECT TO authenticated
    USING (public.has_permission(business_id, 'payments.view'));

DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.paystack_payouts;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.paystack_payouts
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.paystack_payout_items;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR DELETE OR UPDATE ON public.paystack_payout_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- And during a maintenance window (people are read-only, the server keeps running).
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.paystack_payouts;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.paystack_payouts
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.paystack_payout_items;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.paystack_payout_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();

DROP TRIGGER IF EXISTS trg_acc_paystack_payout ON public.paystack_payouts;
CREATE CONSTRAINT TRIGGER trg_acc_paystack_payout AFTER INSERT OR UPDATE ON public.paystack_payouts
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.acc_trg_post('paystack_payout');

-- Records the payments of one settlement that are ours and already counted. One that isn't counted
-- yet (a paid prompt waiting for its sale) is added when the settlement is read again.
CREATE OR REPLACE FUNCTION public.record_paystack_payout(p_business_id uuid, p_settlement_id text, p_settled_on date, p_references text[])
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_id uuid;
    v_to text;
    v_sum numeric(14, 2);
    v_n integer;
BEGIN
    PERFORM 1 FROM public.businesses WHERE id = p_business_id FOR UPDATE;
    CREATE TEMP TABLE IF NOT EXISTS payout_rows (reference text, net numeric) ON COMMIT DROP;
    DELETE FROM pg_temp.payout_rows;
    INSERT INTO pg_temp.payout_rows
    SELECT x.ref, x.gross - COALESCE((SELECT e.amount FROM public.expenses e
                                      WHERE e.business_id = p_business_id AND e.provider_fee AND e.deleted_at IS NULL
                                        AND e.reference_id = 'paystack-fee-' || x.ref), 0)
    FROM (
        SELECT m.checkout_request_id AS ref, m.amount AS gross, m.transaction_id AS sale FROM public.mpesa_transactions m
        WHERE m.business_id = p_business_id AND m.provider = 'paystack' AND m.status = 'Completed' AND m.checkout_request_id = ANY (p_references)
        UNION ALL
        SELECT a.reference, a.amount, a.sale_id FROM public.airtel_transactions a
        WHERE a.business_id = p_business_id AND a.provider = 'paystack' AND a.status = 'Completed' AND a.reference = ANY (p_references)
        UNION ALL
        SELECT c.reference, c.amount_paid, c.transaction_id FROM public.card_payments c
        WHERE c.business_id = p_business_id AND c.in_paystack AND c.status = 'success'
          AND (c.reference = ANY (p_references) OR c.charge_reference = ANY (p_references))
    ) x
    WHERE NOT EXISTS (SELECT 1 FROM public.paystack_payout_items i WHERE i.business_id = p_business_id AND i.reference = x.ref)
      -- Counted: as a payment, or in a sale that still stands.
      AND (EXISTS (SELECT 1 FROM public.payments y WHERE y.business_id = p_business_id AND y.collected_by = 'paystack'
                     AND y.status = 'Success' AND y.reference_code = x.ref)
        OR EXISTS (SELECT 1 FROM public.transactions t WHERE t.id = x.sale AND t.deleted_at IS NULL AND t.paystack_amount > 0)
        OR EXISTS (SELECT 1 FROM public.mpesa_till_payments p WHERE p.business_id = p_business_id AND p.trans_id = x.ref
                     AND p.status = 'matched_sale'));

    SELECT COALESCE(SUM(net), 0), count(*) INTO v_sum, v_n FROM pg_temp.payout_rows;
    IF v_sum <= 0 THEN RETURN 0; END IF;
    INSERT INTO public.paystack_payouts (business_id, settlement_id, amount, paid_to, settled_on, payments_count)
    VALUES (p_business_id, p_settlement_id, v_sum,
            COALESCE((SELECT payout_to FROM public.card_payment_settings WHERE business_id = p_business_id), 'Bank'), p_settled_on, v_n)
    ON CONFLICT (business_id, settlement_id) DO UPDATE
        SET amount = public.paystack_payouts.amount + EXCLUDED.amount,
            payments_count = public.paystack_payouts.payments_count + EXCLUDED.payments_count, updated_at = now()
    RETURNING id, paid_to INTO v_id, v_to;
    INSERT INTO public.paystack_payout_items (business_id, reference, payout_id, net)
    SELECT p_business_id, reference, v_id, net FROM pg_temp.payout_rows;
    PERFORM public.fn_post_money_asset(p_business_id, 'Paystack', -v_sum, 'Paid out by Paystack to ' || v_to, NULL, NULL, 'Paystack');
    PERFORM public.fn_post_money_asset(p_business_id, v_to, v_sum, 'Paid out by Paystack', NULL, NULL, 'Paystack');
    RETURN v_sum;
END;
$$;
REVOKE ALL ON FUNCTION public.record_paystack_payout(uuid, text, date, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_paystack_payout(uuid, text, date, text[]) TO service_role;

-- Every morning (07:30 Nairobi) payment-sweep reads each connected account's payouts.
CREATE OR REPLACE FUNCTION public.run_paystack_payouts() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.card_payment_secrets) THEN RETURN; END IF;
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'run_paystack_payouts: Vault secrets project_url and service_role_key are not set.';
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/payment-sweep',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{"task":"payouts"}'::jsonb,
        timeout_milliseconds := 120000
    );
END;
$$;
REVOKE ALL ON FUNCTION public.run_paystack_payouts() FROM PUBLIC, anon, authenticated;
DO $do$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        PERFORM cron.schedule('paystack-payouts', '30 4 * * *', $job$SELECT public.run_paystack_payouts()$job$);
    END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.acc_rebuild_start(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        'purchase_receipt', 'supplier_bill', 'supplier_return', 'transfer_out', 'transfer_close', 'transfer_in', 'referral_reward', 'rider_pay', 'refund_payout', 'paystack_payout'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.acc_source_ids(p_business_id uuid, p_type text, p_offset integer, p_limit integer)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    ELSIF p_type = 'paystack_payout' THEN
        RETURN QUERY SELECT id FROM public.paystack_payouts WHERE business_id = p_business_id ORDER BY settled_on, id OFFSET p_offset LIMIT p_limit;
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
$function$;

-- ── 8. "Confirmed" on a sale also means proven through Paystack ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_sale_mpesa_proven(p_sale_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT GREATEST(
            (SELECT paystack_amount FROM public.transactions WHERE id = p_sale_id AND payment_method = 'M-Pesa'),
            public.fn_sale_till_linked(p_sale_id)
          + COALESCE((SELECT SUM(amount) FROM public.mpesa_transactions
                      WHERE transaction_id = p_sale_id AND online_order_id IS NOT NULL AND status = 'Completed'), 0))::numeric(14,2);
$$;
CREATE OR REPLACE FUNCTION public.sale_payment_status(p_business_id uuid, p_sale_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                WHEN t.payment_method = 'Airtel Money' AND t.paystack_amount >= t.final_total THEN 'confirmed'
                WHEN t.payment_method = 'Airtel Money' AND EXISTS (SELECT 1 FROM public.airtel_transactions a WHERE a.sale_id = t.id AND a.status = 'Completed') THEN 'confirmed'
                WHEN t.payment_method = 'Airtel Money' THEN 'awaiting_confirmation'
                ELSE 'recorded' END,
            'proven', l.proven, 'total', t.final_total, 'code', t.payment_ref))
        FROM public.transactions t
        CROSS JOIN LATERAL (SELECT CASE WHEN t.payment_method = 'M-Pesa' THEN public.fn_sale_mpesa_proven(t.id) ELSE 0 END AS proven) l
        WHERE t.business_id = p_business_id AND t.id = ANY(p_sale_ids[1:500])
    ), '{}'::jsonb);
END;
$function$;
