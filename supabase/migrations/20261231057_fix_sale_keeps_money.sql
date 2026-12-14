-- 20261231057_fix_sale_keeps_money
-- ===================================================================
-- 1. Edit a sale (take it back, fix it in the till): the money already paid carries over.
--    Found: "Edit" wrote a refund as "To pay" (no money left the account) and the till then asked
--    for the whole new total, so a KSh 10 sale fixed to KSh 15 was paid 10 + 15.
--    Now the refund is held for the fixed sale. Saving that sale uses it up in the same database
--    step: the refund is paid out of the method the new sale goes into, so
--      KSh 10 M-Pesa, -10 refund, +15 new sale = 15, with 5 collected. Cash for the rest works too:
--      M-Pesa +10; Cash -10 +15 = 5.
--    The sale row keeps its full total; only the payment's code covers the difference.
--    Until the fixed sale is saved the refund is owed and shows in Payments > Reconcile.
-- 2. Remove card keeps it 30 days so the owner can link it again (owner_relink_card).

ALTER TABLE public.credit_notes ADD COLUMN IF NOT EXISTS held_for_fix boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.credit_notes.held_for_fix IS 'Sale taken back to be fixed in the till: its money pays for the fixed sale.';
ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS fixes_credit_note_id uuid REFERENCES public.credit_notes(id),
    ADD COLUMN IF NOT EXISTS carried_amount numeric(14,2) NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.transactions.fixes_credit_note_id IS 'The taken-back sale''s refund whose money pays part of this sale.';
COMMENT ON COLUMN public.transactions.carried_amount IS 'Money of that refund, used here. The customer paid final_total less this.';
CREATE UNIQUE INDEX IF NOT EXISTS transactions_fixes_credit_note_uniq ON public.transactions (fixes_credit_note_id) WHERE fixes_credit_note_id IS NOT NULL;

-- Small changes inside existing functions; stops if a function isn't the one expected.
CREATE FUNCTION pg_temp.patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) THEN
        RAISE EXCEPTION '% does not hold the expected text exactly once: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- Held: nothing is paid out yet, cash included.
SELECT pg_temp.patch('public.create_credit_note(uuid, jsonb)',
    $q$v_paid := v_set = 'refund' AND (v_method = 'Cash' OR v_payref IS NOT NULL);$q$,
    $q$v_paid := v_set = 'refund' AND (v_method = 'Cash' OR v_payref IS NOT NULL)
              AND NOT COALESCE((p_doc->>'holdForFix')::boolean, false);$q$);
SELECT pg_temp.patch('public.create_credit_note(uuid, jsonb)',
    $q$    RETURNING id INTO v_id;$q$,
    $q$    RETURNING id INTO v_id;
    IF v_set = 'refund' AND v_tx_id IS NOT NULL AND COALESCE((p_doc->>'holdForFix')::boolean, false) THEN
        UPDATE public.credit_notes SET held_for_fix = true WHERE id = v_id;
    END IF;$q$);

-- Before the sale is written: how much the taken-back sale already paid. Never taken from the app.
CREATE OR REPLACE FUNCTION public.fn_sale_carry_in() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.credit_notes%ROWTYPE;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.carried_amount IS DISTINCT FROM OLD.carried_amount OR NEW.fixes_credit_note_id IS DISTINCT FROM OLD.fixes_credit_note_id THEN
            RAISE EXCEPTION 'The money carried into a sale can''t be changed.';
        END IF;
        IF OLD.fixes_credit_note_id IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'This sale was paid partly by an earlier one. Refund it instead of removing it.';
        END IF;
        RETURN NEW;
    END IF;
    NEW.carried_amount := 0;
    IF NEW.fixes_credit_note_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO c FROM public.credit_notes WHERE id = NEW.fixes_credit_note_id FOR UPDATE;
    IF NOT FOUND OR c.business_id <> NEW.business_id OR NOT c.held_for_fix THEN
        RAISE EXCEPTION 'The sale being fixed was not found.';
    END IF;
    IF c.refund_status IS DISTINCT FROM 'pending' THEN
        RAISE EXCEPTION 'The money of the sale being fixed was already given back. Charge the full amount.';
    END IF;
    IF NEW.payment_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'This sale was already paid in part. Choose how the rest is paid, not credit.';
    END IF;
    IF NEW.final_total < c.total AND NEW.payment_method <> 'Cash' THEN
        RAISE EXCEPTION 'The fixed sale is less than what was paid. Give the difference back in cash.';
    END IF;
    NEW.carried_amount := c.total;
    IF NEW.final_total <= c.total THEN NEW.payment_ref := NULL; END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_0_sale_carry_in ON public.transactions;
CREATE TRIGGER trg_0_sale_carry_in BEFORE INSERT OR UPDATE OF carried_amount, fixes_credit_note_id, deleted_at ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_carry_in();

-- After: the held refund is paid out of the method this sale's money goes into (one money row; the
-- books follow from refund_payout, as for any refund).
CREATE OR REPLACE FUNCTION public.fn_sale_carry_out() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c     public.credit_notes%ROWTYPE;
    v_who text := COALESCE(NULLIF(NEW.staff_name, ''), 'Staff');
    v_ref text := public.fn_receipt_number(NEW.id);
BEGIN
    UPDATE public.credit_notes
    SET refund_status = 'completed', refund_method = NEW.payment_method::text, refund_paid_at = NOW(), refund_paid_by = v_who,
        refund_note = 'Used for the fixed sale ' || v_ref
    WHERE id = NEW.fixes_credit_note_id RETURNING * INTO c;
    PERFORM public.fn_post_money_asset(NEW.business_id, NEW.payment_method::text, -c.total,
        'Refund ' || c.number || ' used for sale ' || v_ref, NULL, NULL, v_who);
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_carry_out ON public.transactions;
CREATE TRIGGER trg_sale_carry_out AFTER INSERT ON public.transactions
    FOR EACH ROW WHEN (NEW.fixes_credit_note_id IS NOT NULL) EXECUTE FUNCTION public.fn_sale_carry_out();
REVOKE ALL ON FUNCTION public.fn_sale_carry_in() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_sale_carry_out() FROM PUBLIC, anon, authenticated;

-- The payment's code is needed for, and checked against, only what is still to pay.
SELECT pg_temp.patch('public.fn_sale_needs_payment_ref()', $q$('M-Pesa', 'Airtel Money') AND COALESCE(NEW.amount_paid, 0) > 0$q$,
    $q$('M-Pesa', 'Airtel Money') AND COALESCE(NEW.amount_paid, 0) > COALESCE(NEW.carried_amount, 0)$q$);
SELECT pg_temp.patch('public.fn_sale_needs_payment_ref()', $q$('M-Pesa', 'Airtel Money', 'Bank') AND COALESCE(NEW.amount_paid, 0) > 0$q$,
    $q$('M-Pesa', 'Airtel Money', 'Bank') AND COALESCE(NEW.amount_paid, 0) > COALESCE(NEW.carried_amount, 0)$q$);
-- The proof (20261231051) and a manager's approval are for what is still to pay, too.
SELECT pg_temp.patch('public.fn_sale_payment_proof()', 'v_total    numeric(14,2) := round(NEW.final_total, 2);', 'v_total    numeric(14,2) := round(NEW.final_total - NEW.carried_amount, 2);');
SELECT pg_temp.patch('public.fn_sale_match_till_payment()', 'v_amt := round(NEW.final_total, 2);', 'v_amt := round(NEW.final_total - NEW.carried_amount, 2);');
SELECT pg_temp.patch('public.fn_sale_claim_airtel_prompt()', 'abs(v_row.amount - round(NEW.final_total, 2))', 'abs(v_row.amount - round(NEW.final_total - NEW.carried_amount, 2))');
SELECT pg_temp.patch('public.fn_sale_claim_airtel_prompt()', $q$to_char(NEW.final_total, 'FM999,999,990.00')$q$, $q$to_char(NEW.final_total - NEW.carried_amount, 'FM999,999,990.00')$q$);
SELECT pg_temp.patch('public.fn_sale_claim_paystack_link()', 'abs(c.amount_paid - round(NEW.final_total, 2))', 'abs(c.amount_paid - round(NEW.final_total - NEW.carried_amount, 2))');
SELECT pg_temp.patch('public.fn_sale_claim_paystack_link()', $q$to_char(NEW.final_total, 'FM999,999,990.00')$q$, $q$to_char(NEW.final_total - NEW.carried_amount, 'FM999,999,990.00')$q$);
SELECT pg_temp.patch('public.record_till_sale(jsonb, jsonb)', 'reference_id, promotion_redemption_id, payment_ref)', 'reference_id, promotion_redemption_id, payment_ref, fixes_credit_note_id)');
SELECT pg_temp.patch('public.record_till_sale(jsonb, jsonb)', $q$(p_sale->>'promotion_redemption_id')::uuid, v_pref)$q$, $q$(p_sale->>'promotion_redemption_id')::uuid, v_pref, NULLIF(p_sale->>'fixes_credit_note_id', '')::uuid)$q$);

-- Carried money is already proven, so Reconcile and late payments only look for the rest.
CREATE OR REPLACE FUNCTION public.fn_sale_till_linked(p_sale_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT (
        COALESCE((SELECT carried_amount FROM public.transactions WHERE id = p_sale_id), 0)
      + COALESCE((SELECT SUM(amount) FROM public.mpesa_till_allocations
                  WHERE sale_id = p_sale_id AND reversed_at IS NULL), 0)
      + COALESCE((SELECT SUM(amount) FROM public.mpesa_transactions
                  WHERE transaction_id = p_sale_id AND online_order_id IS NULL
                    AND status IN ('Pending', 'Completed')), 0)
    )::numeric(14,2);
$$;
SELECT pg_temp.patch('public.fn_sale_mpesa_proven(uuid)', '(SELECT paystack_amount FROM', '(SELECT paystack_amount + carried_amount FROM');
-- Airtel money that Paystack collected is confirmed (20261231038; 20261231051 left that line out).
SELECT pg_temp.patch('public.sale_payment_status(uuid, uuid[])',
    $q$WHEN t.payment_method = 'Airtel Money' THEN 'awaiting_confirmation'$q$,
    $q$WHEN t.payment_method = 'Airtel Money' AND t.paystack_amount + t.carried_amount >= t.final_total THEN 'confirmed'
                WHEN t.payment_method = 'Airtel Money' THEN 'awaiting_confirmation'$q$);

-- ── 2. The saved card can be linked again ───────────────────────────────────────────────────
ALTER TABLE public.platform_saved_cards ADD COLUMN IF NOT EXISTS relinkable boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.platform_saved_cards.relinkable IS 'Removed by the owner but still usable at Paystack, so it can be linked again. Cards removed before 20261231057 were switched off there.';

-- The card that can be linked again: the last one removed, within 30 days and not expired.
CREATE OR REPLACE FUNCTION public.fn_previous_card(p_tenant_id uuid) RETURNS public.platform_saved_cards
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT c FROM public.platform_saved_cards c
    WHERE c.tenant_id = p_tenant_id AND c.relinkable AND c.removed_at > now() - interval '30 days'
      AND (c.exp_year IS NULL OR c.exp_month IS NULL
           OR make_date(c.exp_year, c.exp_month, 1) + interval '1 month' > now())
      AND NOT EXISTS (SELECT 1 FROM public.platform_saved_cards l WHERE l.tenant_id = p_tenant_id AND l.removed_at IS NULL)
    ORDER BY c.removed_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_previous_card(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.owner_unlink_card(p_tenant_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    UPDATE public.platform_saved_cards SET removed_at = now(), relinkable = true
    WHERE tenant_id = p_tenant_id AND removed_at IS NULL;
    UPDATE public.tenant_subscriptions SET auto_renew = false, updated_at = now() WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'card_removed', '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_relink_card(p_tenant_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    PERFORM 1 FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    v_id := (public.fn_previous_card(p_tenant_id)).id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'That card can''t be linked again. Pay by card to connect a new one.'; END IF;
    UPDATE public.platform_saved_cards SET removed_at = NULL, relinkable = false WHERE id = v_id;
    UPDATE public.tenant_subscriptions SET auto_renew = (cancelled_at IS NULL), renewal_failures = 0, updated_at = now() WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'card_relinked', '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_unlink_card(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owner_relink_card(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_unlink_card(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_relink_card(uuid) TO authenticated;

SELECT pg_temp.patch('public.my_subscription(uuid)', $q$'card_save_note', s.card_save_note,$q$,
    $q$'card_save_note', s.card_save_note,
        'previous_card', (SELECT jsonb_build_object('brand', pc.brand, 'last4', pc.last4, 'exp_month', pc.exp_month, 'exp_year', pc.exp_year)
                          FROM public.fn_previous_card(p_tenant_id) pc WHERE pc.id IS NOT NULL),$q$);
