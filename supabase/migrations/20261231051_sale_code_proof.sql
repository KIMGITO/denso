-- Proof of a mobile money sale (design 2026-12-13). A typed M-Pesa or Airtel code used to be
-- checked only for shape and reuse, so an invented code let goods leave. Now the sale is saved
-- only when: the provider's record shows that money (matched), a manager approved that code and
-- amount from their phone (approved), a manager saved it (manager), or the till was offline
-- (offline, managers told). A shop whose provider has sent nothing for 60 days can't be checked,
-- so its codes are kept and marked (unverifiable). No money moves here.

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS code_proof text,
    ADD COLUMN IF NOT EXISTS code_approved_by text;
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_code_proof_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_code_proof_check
    CHECK (code_proof IN ('matched', 'approved', 'manager', 'offline', 'unverifiable'));

CREATE TABLE IF NOT EXISTS public.sale_code_approvals (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id       uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    method            text NOT NULL CHECK (method IN ('M-Pesa', 'Airtel Money')),
    code              text NOT NULL,
    amount            numeric(14,2) NOT NULL CHECK (amount > 0),
    requested_by      uuid NOT NULL,
    requested_by_name text NOT NULL,
    status            text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'used')),
    decided_by        uuid,
    decided_by_name   text,
    decided_at        timestamptz,
    expires_at        timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
    sale_id           uuid,
    created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sale_code_approvals_code_idx ON public.sale_code_approvals (business_id, code);
ALTER TABLE public.sale_code_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sale_code_approvals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sale_code_approvals TO authenticated;
GRANT ALL ON public.sale_code_approvals TO service_role;
DROP POLICY IF EXISTS pol_sale_code_approvals_select ON public.sale_code_approvals;
CREATE POLICY pol_sale_code_approvals_select ON public.sale_code_approvals FOR SELECT TO authenticated
    -- Anyone selling in the branch: the next cashier on the till follows the request too.
    USING (public.has_permission(business_id, 'payments.approve_code', 'pos.create_sale'));
-- A company on a read-only plan changes nothing here either (20261204001).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.sale_code_approvals;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.sale_code_approvals
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
-- And nothing changes during a maintenance window (20261231026).
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.sale_code_approvals;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.sale_code_approvals
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.sale_code_approvals;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- One ringing notice for everyone who can approve in this branch, except the person asking.
CREATE OR REPLACE FUNCTION public.fn_notify_code_approvers(p_business_id uuid, p_exclude_user uuid, p_title text,
    p_message text, p_payload jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO public.notifications
        (business_id, user_id, title, message, type, priority, action_type, action_target, payload, created_by, ring)
    SELECT m.business_id, m.user_id, p_title, p_message, 'Payment Approval', 'critical', 'navigate', 'sales',
           p_payload, 'system', TRUE
    FROM public.business_memberships m
    WHERE m.business_id = p_business_id AND m.status = 'Active' AND m.user_id IS DISTINCT FROM p_exclude_user
      AND public.fn_user_has_permission(p_business_id, m.user_id, ARRAY['payments.approve_code']);
$$;
REVOKE ALL ON FUNCTION public.fn_notify_code_approvers(uuid, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.request_sale_code_approval(p_business_id uuid, p_method text, p_code text, p_amount numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_code text := public.fn_tidy_payment_ref(p_code);
    v_amt  numeric(14,2) := round(p_amount, 2);
    v_user uuid;
    v_name text;
    v_id   uuid;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale');
    IF p_method NOT IN ('M-Pesa', 'Airtel Money') THEN
        RAISE EXCEPTION 'Only M-Pesa and Airtel Money codes are approved.';
    END IF;
    IF v_code IS NULL OR length(v_code) < 6 OR length(v_code) > 40 OR v_code !~ '^[A-Z0-9/_.-]+$' THEN
        RAISE EXCEPTION 'That payment code doesn''t look right. Check it against the message.';
    END IF;
    IF COALESCE(v_amt, 0) <= 0 THEN RAISE EXCEPTION 'The amount is missing.'; END IF;
    IF EXISTS (SELECT 1 FROM public.transactions WHERE business_id = p_business_id AND payment_ref = v_code AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'The code % already paid another sale. Check the message again.', v_code;
    END IF;
    SELECT u.id, u.name INTO v_user, v_name FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1;

    SELECT id INTO v_id FROM public.sale_code_approvals
    WHERE business_id = p_business_id AND method = p_method AND code = v_code AND amount = v_amt
      AND requested_by = v_user AND status IN ('pending', 'approved') AND (status = 'approved' OR expires_at > now())
    ORDER BY created_at DESC LIMIT 1;
    IF FOUND THEN RETURN v_id; END IF;

    INSERT INTO public.sale_code_approvals (business_id, method, code, amount, requested_by, requested_by_name)
    VALUES (p_business_id, p_method, v_code, v_amt, v_user, v_name)
    RETURNING id INTO v_id;
    PERFORM public.fn_notify_code_approvers(p_business_id, v_user, 'Approve ' || p_method || ' code',
        v_name || ': KSh ' || to_char(v_amt, 'FM999,999,999,990.00') || ', code ' || v_code || '. It has not arrived.',
        jsonb_build_object('approvalId', v_id));
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_sale_code_approval(p_id uuid, p_approve boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_row public.sale_code_approvals%ROWTYPE;
BEGIN
    SELECT * INTO v_row FROM public.sale_code_approvals WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That request is gone.'; END IF;
    PERFORM public.assert_permission(v_row.business_id, 'payments.approve_code');
    IF v_row.status <> 'pending' THEN RAISE EXCEPTION 'This request was already %.', v_row.status; END IF;
    IF v_row.expires_at <= now() THEN RAISE EXCEPTION 'This request has expired. Ask them to send it again.'; END IF;
    UPDATE public.sale_code_approvals
    SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END, decided_at = now(),
        decided_by = (SELECT u.id FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1),
        decided_by_name = (SELECT u.name FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1)
    WHERE id = p_id;
    RETURN CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
END;
$$;

-- Anyone selling in that branch may cancel (the cashier who asked may have gone off shift).
CREATE OR REPLACE FUNCTION public.cancel_sale_code_approval(p_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.sale_code_approvals SET status = 'cancelled'
    WHERE id = p_id AND status IN ('pending', 'approved')
      AND public.has_permission(business_id, 'pos.create_sale');
$$;
REVOKE ALL ON FUNCTION public.request_sale_code_approval(uuid, text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decide_sale_code_approval(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_sale_code_approval(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_sale_code_approval(uuid, text, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_sale_code_approval(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_sale_code_approval(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_sale_needs_payment_ref() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
    v_need boolean := current_user = 'authenticated' OR COALESCE(current_setting('isms.need_payment_ref', true), '') = 'on';
BEGIN
    -- The till never chooses these. 'pending' asks trg_sale_payment_proof to prove the money.
    NEW.code_proof := NULL;
    NEW.code_approved_by := NULL;
    IF NEW.payment_method IN ('M-Pesa', 'Airtel Money') AND COALESCE(NEW.amount_paid, 0) > 0 AND v_need THEN
        NEW.code_proof := 'pending';
    END IF;
    NEW.payment_ref := public.fn_tidy_payment_ref(COALESCE(NEW.payment_ref, NULLIF(current_setting('isms.payment_ref', true), '')));
    IF NEW.payment_method IN ('M-Pesa', 'Airtel Money', 'Bank') AND COALESCE(NEW.amount_paid, 0) > 0 AND v_need THEN
        IF NEW.payment_ref IS NULL THEN
            RAISE EXCEPTION 'Record the money first: enter the % code of this payment. Not paid yet? Hold the sale.',
                CASE NEW.payment_method WHEN 'Bank' THEN 'bank' ELSE NEW.payment_method::text END;
        END IF;
        IF length(NEW.payment_ref) < 6 OR length(NEW.payment_ref) > 40 OR NEW.payment_ref !~ '^[A-Z0-9/_.-]+$' THEN
            RAISE EXCEPTION 'That payment code doesn''t look right. Check it against the message (letters and numbers, at least 6).';
        END IF;
    END IF;
    IF NEW.payment_ref IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.transactions t
        WHERE t.business_id = NEW.business_id AND t.payment_ref = NEW.payment_ref
          AND t.deleted_at IS NULL AND t.id IS DISTINCT FROM NEW.id) THEN
        RAISE EXCEPTION 'The code % already paid another sale. Check the message again.', NEW.payment_ref;
    END IF;
    RETURN NEW;
END;
$$;

-- Runs after trg_sale_needs_payment_ref (triggers fire in name order).
CREATE OR REPLACE FUNCTION public.fn_sale_payment_proof() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_total    numeric(14,2) := round(NEW.final_total, 2);
    v_approval public.sale_code_approvals%ROWTYPE;
    v_since    timestamptz := now() - interval '60 days';
BEGIN
    IF NEW.code_proof IS DISTINCT FROM 'pending' THEN RETURN NEW; END IF;

    IF (NEW.payment_method = 'M-Pesa' AND (
            -- The till received this code. Too small or already used is refused right after by
            -- trg_sale_match_till_payment, with its own message.
            EXISTS (SELECT 1 FROM public.mpesa_till_payments p
                    WHERE p.business_id = NEW.business_id AND upper(p.trans_id) = NEW.payment_ref)
            OR EXISTS (SELECT 1 FROM public.mpesa_transactions m
                    WHERE m.business_id = NEW.business_id AND upper(m.receipt_number) = NEW.payment_ref
                      AND m.status = 'Completed' AND m.for_till AND m.transaction_id IS NULL AND m.amount + 0.004 >= v_total)))
       -- A paid Airtel till prompt: trg_sale_claim_airtel_prompt checks its amount and use after.
       OR (NEW.payment_method = 'Airtel Money' AND EXISTS (SELECT 1 FROM public.airtel_transactions a
                    WHERE a.business_id = NEW.business_id AND upper(a.airtel_money_id) = NEW.payment_ref
                      AND a.status = 'Completed' AND (a.for_till OR (a.sale_id IS NULL AND a.payment_id IS NULL
                      AND a.amount + 0.004 >= v_total))))
       OR EXISTS (SELECT 1 FROM public.card_payments c
                    WHERE c.business_id = NEW.business_id AND upper(c.reference) = NEW.payment_ref
                      AND c.status = 'success' AND c.purpose = 'sale' AND COALESCE(c.paid_method, '') = NEW.payment_method::text
                      AND c.transaction_id IS NULL AND c.amount + 0.004 >= v_total)
    THEN
        NEW.code_proof := 'matched';
        RETURN NEW;
    END IF;

    SELECT * INTO v_approval FROM public.sale_code_approvals
    WHERE business_id = NEW.business_id AND method = NEW.payment_method::text AND code = NEW.payment_ref
      AND status = 'approved' AND amount + 0.004 >= v_total
    ORDER BY decided_at DESC LIMIT 1
    FOR UPDATE;
    IF FOUND THEN
        UPDATE public.sale_code_approvals SET status = 'used', sale_id = NEW.id WHERE id = v_approval.id;
        NEW.code_proof := 'approved';
        NEW.code_approved_by := v_approval.decided_by_name;
    ELSIF public.has_permission(NEW.business_id, 'payments.approve_code') THEN
        NEW.code_proof := 'manager';
        NEW.code_approved_by := (SELECT u.name FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1);
    ELSIF current_setting('isms.offline_sale', true) = 'on' THEN
        NEW.code_proof := 'offline';
        PERFORM public.fn_notify_code_approvers(NEW.business_id, NULL, 'Offline sale not confirmed',
            COALESCE(NEW.staff_name, 'Staff') || ' sold KSh ' || to_char(v_total, 'FM999,999,999,990.00')
                || ' offline with ' || NEW.payment_method::text || ' code ' || NEW.payment_ref || '. Check the money arrived.',
            jsonb_build_object('saleId', NEW.id));
    ELSIF (NEW.payment_method = 'M-Pesa' AND NOT EXISTS (SELECT 1 FROM public.mpesa_till_payments
                WHERE business_id = NEW.business_id AND COALESCE(trans_type, '') <> 'Till prompt' AND created_at > v_since))
       OR (NEW.payment_method = 'Airtel Money' AND NOT EXISTS (SELECT 1 FROM public.airtel_transactions
                WHERE business_id = NEW.business_id AND status = 'Completed' AND created_at > v_since)) THEN
        NEW.code_proof := 'unverifiable';
    ELSE
        IF COALESCE(current_setting('isms.need_payment_ref', true), '') = 'on' THEN
            -- A server path (regular orders) has no ask button.
            RAISE EXCEPTION 'Payment not received yet. A manager must record this sale, or wait for the payment to arrive.';
        END IF;
        RAISE EXCEPTION 'Payment not received yet. Ask a manager to approve this code.';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sale_payment_proof() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sale_payment_proof ON public.transactions;
CREATE TRIGGER trg_sale_payment_proof BEFORE INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_payment_proof();

CREATE OR REPLACE FUNCTION public.record_till_sale(p_sale jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_id    uuid;
    v_b     uuid := (p_sale->>'business_id')::uuid;
    v_ref   text := NULLIF(p_sale->>'reference_id', '');
    v_total numeric := (p_sale->>'total')::numeric;
    v_disc  numeric := COALESCE((p_sale->>'discount')::numeric, 0);
    v_tax   numeric := COALESCE((p_sale->>'tax')::numeric, 0);
    v_final numeric := (p_sale->>'final_total')::numeric;
    v_pref  text := public.fn_tidy_payment_ref(p_sale->>'payment_ref');
    v_fee   numeric := CASE WHEN COALESCE((p_sale->>'is_delivery')::boolean, false)
                            THEN COALESCE((p_sale->>'delivery_fee')::numeric, 0) ELSE 0 END;
BEGIN
    -- Saved on the till without a connection and sent now (read by trg_sale_payment_proof).
    PERFORM set_config('isms.offline_sale', CASE WHEN COALESCE((p_sale->>'offline')::boolean, false) THEN 'on' ELSE '' END, true);
    IF jsonb_typeof(COALESCE(p_items, '[]'::jsonb)) <> 'array' OR jsonb_array_length(COALESCE(p_items, '[]'::jsonb)) = 0 THEN
        RAISE EXCEPTION 'The cart is empty.';
    END IF;

    IF v_ref IS NOT NULL THEN
        SELECT id INTO v_id FROM public.transactions WHERE business_id = v_b AND reference_id = v_ref AND deleted_at IS NULL;
        IF FOUND THEN
            -- Saved before by an older app whose items request never arrived: add them now.
            IF NOT EXISTS (SELECT 1 FROM public.transaction_items WHERE transaction_id = v_id) THEN
                INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total)
                SELECT v_id, x.product_id, COALESCE(x.product_name, 'Item'), x.unit_price, x.quantity, COALESCE(x.discount_percentage, 0),
                       round(x.unit_price * (1 - COALESCE(x.discount_percentage, 0) / 100) * x.quantity, 2)
                FROM jsonb_to_recordset(p_items) AS x(product_id uuid, product_name text, unit_price numeric, quantity numeric, discount_percentage numeric);
            END IF;
            RETURN v_id;
        END IF;
    END IF;

    IF COALESCE(p_sale->>'payment_method', '') IN ('Credit', 'Credit_Debt') THEN
        RAISE EXCEPTION 'Credit sales are saved with process_customer_transaction.';
    END IF;

    PERFORM public.fn_check_sale_totals(v_total, v_disc, v_tax, v_final, v_fee, p_items);

    INSERT INTO public.transactions (id, business_id, total, discount, tax, final_total, amount_paid, wallet_applied,
        payment_method, customer_id, customer_name, staff_id, staff_name, status, timestamp, note, is_delivery,
        delivery_fee, delivery_mode, rider_pay, rider_name, reference_id, promotion_redemption_id, payment_ref)
    VALUES (COALESCE((p_sale->>'id')::uuid, gen_random_uuid()), v_b,
        v_total, v_disc, v_tax, v_final, v_final, 0,
        (p_sale->>'payment_method')::public.payment_method, (p_sale->>'customer_id')::uuid, NULLIF(p_sale->>'customer_name', ''),
        (p_sale->>'staff_id')::uuid, COALESCE(p_sale->>'staff_name', 'Staff'), 'Synced',
        COALESCE((p_sale->>'timestamp')::timestamptz, now()), p_sale->>'note', COALESCE((p_sale->>'is_delivery')::boolean, false),
        COALESCE((p_sale->>'delivery_fee')::numeric, 0),
        CASE WHEN COALESCE((p_sale->>'is_delivery')::boolean, false) THEN COALESCE(p_sale->>'delivery_mode', 'charged') ELSE 'charged' END,
        CASE WHEN COALESCE((p_sale->>'is_delivery')::boolean, false) THEN GREATEST(COALESCE((p_sale->>'rider_pay')::numeric, 0), 0) ELSE 0 END,
        NULLIF(p_sale->>'rider_name', ''), v_ref, (p_sale->>'promotion_redemption_id')::uuid, v_pref)
    RETURNING id INTO v_id;
    INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total)
    SELECT v_id, x.product_id, COALESCE(x.product_name, 'Item'), x.unit_price, x.quantity, COALESCE(x.discount_percentage, 0),
           round(x.unit_price * (1 - COALESCE(x.discount_percentage, 0) / 100) * x.quantity, 2)
    FROM jsonb_to_recordset(p_items) AS x(product_id uuid, product_name text, unit_price numeric, quantity numeric, discount_percentage numeric);
    RETURN v_id;
END;
$function$;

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
            'proven', l.proven, 'total', t.final_total, 'code', t.payment_ref,
            'proof', t.code_proof, 'approvedBy', t.code_approved_by))
        FROM public.transactions t
        CROSS JOIN LATERAL (SELECT CASE WHEN t.payment_method = 'M-Pesa' THEN public.fn_sale_mpesa_proven(t.id) ELSE 0 END AS proven) l
        WHERE t.business_id = p_business_id AND t.id = ANY(p_sale_ids[1:500])
    ), '{}'::jsonb);
END;
$$;
