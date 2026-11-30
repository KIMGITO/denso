-- 20261219002_mobile_money_detection
-- ===================================================================
-- Automatic M-Pesa / Airtel Money detection (owner, 2026-11-30).
--
-- 1. Audit: every prompt keeps the network its number looked like (network_hint, from the
--    prefix in supabase/functions/shared/kenyaPhone.ts) and whether staff or the customer said
--    the number moved network (ported). The edge functions refuse a number on the other network
--    unless it is marked ported, so the app's detection is never the final word.
-- 2. Till prompts: in POS / Quick Sale the cashier prompts the customer's phone BEFORE the sale
--    is saved (money first, 20261217001). A paid till prompt records no money by itself:
--      M-Pesa:  goes into the till queue (mpesa_till_payments, unclaimed); the sale saved with
--               its code claims it (fn_sale_match_till_payment). Never finished? It stays on the
--               Unclaimed screen for staff to assign, as any till payment.
--      Airtel:  held on its airtel_transactions row; the sale saved with its code claims it
--               (fn_sale_claim_airtel_prompt). Not claimed within 30 minutes (sale cancelled or
--               removed): recorded as a walk-in payment (fn_airtel_till_sweep, payment-sweep).
--    Money and books still move from the one sale row (money rule 2). Removing the sale frees
--    the payment again (money rule 4).

ALTER TABLE public.mpesa_transactions
    ADD COLUMN IF NOT EXISTS for_till boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS network_hint text,
    ADD COLUMN IF NOT EXISTS ported boolean NOT NULL DEFAULT false;
ALTER TABLE public.airtel_transactions
    ADD COLUMN IF NOT EXISTS for_till boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS network_hint text,
    ADD COLUMN IF NOT EXISTS ported boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS sale_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS till_released_at timestamptz;

COMMENT ON COLUMN public.mpesa_transactions.network_hint IS 'Network the number was issued to (prefix), at the time of the prompt. A hint: numbers can be ported.';
COMMENT ON COLUMN public.mpesa_transactions.ported IS 'Sent although the prefix points to another network, because the number moved.';
COMMENT ON COLUMN public.mpesa_transactions.for_till IS 'Prompt for a till sale not saved yet: paid money goes to the till queue for the sale to claim.';
COMMENT ON COLUMN public.airtel_transactions.for_till IS 'Prompt for a till sale not saved yet: held for the sale that carries its code.';
COMMENT ON COLUMN public.airtel_transactions.sale_id IS 'The sale that claimed this paid till prompt by its code.';

ALTER TABLE public.mpesa_transactions DROP CONSTRAINT IF EXISTS mpesa_transactions_network_hint_check;
ALTER TABLE public.mpesa_transactions ADD CONSTRAINT mpesa_transactions_network_hint_check
    CHECK (network_hint IS NULL OR network_hint IN ('safaricom', 'airtel', 'telkom', 'equitel', 'faiba'));
ALTER TABLE public.airtel_transactions DROP CONSTRAINT IF EXISTS airtel_transactions_network_hint_check;
ALTER TABLE public.airtel_transactions ADD CONSTRAINT airtel_transactions_network_hint_check
    CHECK (network_hint IS NULL OR network_hint IN ('safaricom', 'airtel', 'telkom', 'equitel', 'faiba'));

CREATE INDEX IF NOT EXISTS airtel_transactions_till_code_idx
    ON public.airtel_transactions (business_id, upper(airtel_money_id))
    WHERE for_till AND status = 'Completed';
CREATE INDEX IF NOT EXISTS airtel_transactions_sale_idx
    ON public.airtel_transactions (sale_id) WHERE sale_id IS NOT NULL;

-- A paid M-Pesa till prompt into the till queue. Same receipt already there (Safaricom also sent
-- the till confirmation): nothing to add, it is one payment.
CREATE OR REPLACE FUNCTION public.fn_queue_till_prompt(p_prompt_id uuid, p_receipt text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_req public.mpesa_transactions%ROWTYPE;
    v_new uuid;
BEGIN
    SELECT * INTO v_req FROM public.mpesa_transactions WHERE id = p_prompt_id;
    IF NOT FOUND OR NOT v_req.for_till THEN RETURN; END IF;
    -- The cashier already saved the sale with this code (typed from the SMS while the real code
    -- was late): the sale recorded the money, so queuing it would let it pay a second sale.
    IF EXISTS (SELECT 1 FROM public.transactions t
               WHERE t.business_id = v_req.business_id AND t.payment_ref = upper(p_receipt)
                 AND t.deleted_at IS NULL) THEN
        RETURN;
    END IF;
    INSERT INTO public.mpesa_till_payments (business_id, trans_id, trans_type, amount, msisdn, payer_name, trans_time, note, raw)
    VALUES (v_req.business_id, p_receipt, 'Till prompt', v_req.amount, v_req.phone, NULL, NOW(),
            'Prompt sent from the till by ' || COALESCE(v_req.requested_by, 'staff'),
            jsonb_build_object('source', 'till_prompt', 'promptId', v_req.id))
    ON CONFLICT (trans_id) DO NOTHING
    RETURNING id INTO v_new;
    PERFORM public.fn_notify_user(v_req.business_id, v_req.requested_user_id, 'M-Pesa payment received',
        format('Ksh %s from %s (%s). Finish the sale with this code.', v_req.amount, v_req.phone, p_receipt),
        jsonb_build_object('tillPaymentCode', p_receipt));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_queue_till_prompt(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_queue_till_prompt(uuid, text) TO service_role;

-- Airtel ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_airtel_payment(p_reference text, p_success boolean, p_airtel_money_id text, p_code text, p_message text, p_raw jsonb) RETURNS text
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_req  public.airtel_transactions%ROWTYPE;
    v_name TEXT;
    v_pid  UUID;
    v_ref  TEXT;
BEGIN
    SELECT * INTO v_req FROM public.airtel_transactions WHERE reference = p_reference FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unknown';
    END IF;
    IF v_req.status = 'Completed' OR (v_req.status <> 'Pending' AND NOT p_success) THEN
        RETURN 'duplicate';
    END IF;

    IF NOT p_success THEN
        UPDATE public.airtel_transactions
        SET status = 'Failed', result_code = p_code, result_message = p_message,
            raw = COALESCE(p_raw, raw), updated_at = NOW()
        WHERE id = v_req.id;
        IF v_req.online_order_id IS NOT NULL THEN
            UPDATE public.online_orders SET status = 'payment_failed'
            WHERE id = v_req.online_order_id AND status = 'pending_payment'
              AND NOT EXISTS (SELECT 1 FROM public.mpesa_transactions m
                              WHERE m.online_order_id = v_req.online_order_id AND m.status = 'Pending')
              AND NOT EXISTS (SELECT 1 FROM public.card_payments c
                              WHERE c.online_order_id = v_req.online_order_id AND c.status = 'pending')
              AND NOT EXISTS (SELECT 1 FROM public.airtel_transactions t
                              WHERE t.online_order_id = v_req.online_order_id AND t.status = 'Pending' AND t.id <> v_req.id);
        END IF;
        RETURN 'failed';
    END IF;

    v_ref := COALESCE(NULLIF(trim(p_airtel_money_id), ''), 'AIRTEL-' || v_req.reference);

    IF v_req.online_order_id IS NOT NULL THEN
        UPDATE public.airtel_transactions
        SET status = 'Completed', airtel_money_id = v_ref, result_code = p_code, result_message = p_message,
            raw = COALESCE(p_raw, raw), paid_at = NOW(), updated_at = NOW()
        WHERE id = v_req.id;
        RETURN public.fn_settle_online_order_airtel(v_req.id);
    END IF;

    -- Till prompt (20261219002): held for the sale that carries its code
    -- (fn_sale_claim_airtel_prompt). If no sale takes it, fn_airtel_till_sweep records it as a
    -- walk-in payment, so the money is never lost (money rule 1).
    IF v_req.for_till THEN
        UPDATE public.airtel_transactions
        SET status = 'Completed', airtel_money_id = v_ref, result_code = p_code, result_message = p_message,
            raw = COALESCE(p_raw, raw), paid_at = NOW(), updated_at = NOW()
        WHERE id = v_req.id;
        RETURN 'till_held';
    END IF;

    SELECT name INTO v_name FROM public.customers WHERE id = v_req.customer_id;

    v_pid := public.process_business_payment(
        v_req.business_id, v_ref, v_req.amount, 'Airtel Money',
        COALESCE(v_name, 'Airtel ' || v_req.phone), v_req.phone, 'Success', NOW(),
        v_req.customer_id, v_name,
        CASE WHEN v_req.customer_id IS NULL THEN 'walk-in' ELSE 'customer' END,
        COALESCE(v_req.description, 'Airtel Money prompt'), v_req.requested_by
    );

    UPDATE public.airtel_transactions
    SET status = 'Completed', airtel_money_id = v_ref, result_code = p_code, result_message = p_message,
        raw = COALESCE(p_raw, raw), payment_id = v_pid, paid_at = NOW(), updated_at = NOW()
    WHERE id = v_req.id;

    PERFORM public.fn_notify_staff(v_req.business_id, 'Airtel Money payment received',
        format('Ksh %s from %s (%s).', v_req.amount, COALESCE(v_name, v_req.phone), v_ref),
        jsonb_build_object('paymentId', v_pid));
    RETURN 'recorded';
END;
$$;




-- A sale saved with the code of a paid Airtel till prompt claims it. Must match the sale
-- exactly (Airtel has no part-payments here). A code typed by hand that isn't a till prompt is
-- left alone, as before.
CREATE OR REPLACE FUNCTION public.fn_sale_claim_airtel_prompt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_row public.airtel_transactions%ROWTYPE;
BEGIN
    IF NEW.payment_ref IS NULL OR NEW.payment_method <> 'Airtel Money' THEN RETURN NEW; END IF;
    SELECT * INTO v_row FROM public.airtel_transactions
    WHERE business_id = NEW.business_id AND for_till AND status = 'Completed'
      AND upper(airtel_money_id) = NEW.payment_ref
    ORDER BY paid_at DESC LIMIT 1
    FOR UPDATE;
    IF NOT FOUND THEN RETURN NEW; END IF;
    IF v_row.sale_id IS NOT NULL OR v_row.payment_id IS NOT NULL THEN
        RAISE EXCEPTION 'The Airtel Money payment % was already used. Check the message again.', v_row.airtel_money_id;
    END IF;
    IF abs(v_row.amount - round(NEW.final_total, 2)) > 0.004 THEN
        RAISE EXCEPTION 'The Airtel Money payment % is KSh %, but this sale is KSh %.',
            v_row.airtel_money_id, to_char(v_row.amount, 'FM999,999,990.00'), to_char(NEW.final_total, 'FM999,999,990.00');
    END IF;
    UPDATE public.airtel_transactions SET sale_id = NEW.id, updated_at = NOW() WHERE id = v_row.id;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_claim_airtel_prompt ON public.transactions;
CREATE TRIGGER trg_sale_claim_airtel_prompt AFTER INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_claim_airtel_prompt();

-- A removed sale frees its Airtel till prompt (the 30-minute wait starts again).
CREATE OR REPLACE FUNCTION public.fn_sale_release_airtel_prompt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
    UPDATE public.airtel_transactions
    SET sale_id = NULL, till_released_at = NOW(), updated_at = NOW()
    WHERE sale_id = NEW.id;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_release_airtel_prompt ON public.transactions;
CREATE TRIGGER trg_sale_release_airtel_prompt AFTER UPDATE OF deleted_at ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_release_airtel_prompt();

-- Paid Airtel till prompts no sale took: recorded as walk-in payments (money rule 1).
-- Run by payment-sweep every 2 minutes. Returns how many were recorded.
CREATE OR REPLACE FUNCTION public.fn_airtel_till_sweep(p_minutes integer DEFAULT 30) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r     public.airtel_transactions%ROWTYPE;
    v_pid uuid;
    v_n   integer := 0;
BEGIN
    FOR r IN
        SELECT * FROM public.airtel_transactions
        WHERE for_till AND status = 'Completed' AND sale_id IS NULL AND payment_id IS NULL
          AND GREATEST(paid_at, COALESCE(till_released_at, paid_at)) < NOW() - make_interval(mins => p_minutes)
        FOR UPDATE SKIP LOCKED
    LOOP
        v_pid := public.process_business_payment(
            r.business_id, r.airtel_money_id, r.amount, 'Airtel Money',
            'Airtel ' || r.phone, r.phone, 'Success', COALESCE(r.paid_at, NOW()),
            NULL, NULL, 'walk-in',
            'Airtel Money till prompt; no sale used it', r.requested_by
        );
        UPDATE public.airtel_transactions SET payment_id = v_pid, updated_at = NOW() WHERE id = r.id;
        PERFORM public.fn_notify_staff(r.business_id, 'Airtel Money payment recorded',
            format('Ksh %s from %s (%s) was paid at the till but no sale used it, so it was recorded as a walk-in payment.',
                   r.amount, r.phone, r.airtel_money_id),
            jsonb_build_object('paymentId', v_pid));
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_airtel_till_sweep(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_airtel_till_sweep(integer) TO service_role;

-- M-Pesa ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."confirm_store_payment_request"("p_checkout_request_id" "text", "p_result_code" integer, "p_amount" numeric, "p_receipt" "text", "p_raw" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_req     public.mpesa_transactions%ROWTYPE;
    v_name    TEXT;
    v_pid     UUID;
    v_amount  NUMERIC;
    v_sale    public.transactions%ROWTYPE;
    v_other   NUMERIC;
BEGIN
    SELECT * INTO v_req FROM public.mpesa_transactions
    WHERE checkout_request_id = p_checkout_request_id
      AND online_order_id IS NULL AND business_id IS NOT NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN 'unknown';
    END IF;
    -- Settled earlier from the status query (stand-in receipt): the late callback brings the
    -- real receipt number. Only the reference text changes; no money moves.
    IF v_req.status = 'Completed' AND p_result_code = 0 AND p_receipt IS NOT NULL
       AND p_receipt NOT LIKE 'QRY-%' AND v_req.receipt_number LIKE 'QRY-%' THEN
        UPDATE public.payments SET reference_code = p_receipt
        WHERE id = v_req.payment_id AND reference_code = v_req.receipt_number;
        UPDATE public.mpesa_transactions
        SET receipt_number = p_receipt, raw_callback = p_raw, updated_at = NOW()
        WHERE id = v_req.id;
        -- A till prompt waits for its real code before it goes into the till queue.
        IF v_req.for_till THEN
            PERFORM public.fn_queue_till_prompt(v_req.id, p_receipt);
        END IF;
        RETURN 'receipt_added';
    END IF;
    IF v_req.status = 'Completed' OR (v_req.status <> 'Pending' AND p_result_code <> 0) THEN
        RETURN 'duplicate';
    END IF;

    IF p_result_code <> 0 THEN
        UPDATE public.mpesa_transactions
        SET status = 'Failed', raw_callback = COALESCE(p_raw, raw_callback), updated_at = NOW()
        WHERE id = v_req.id;
        RETURN 'failed';
    END IF;

    IF p_receipt IS NULL THEN
        RAISE EXCEPTION 'A successful M-Pesa result arrived without a receipt number.';
    END IF;

    v_amount := COALESCE(p_amount, v_req.amount);

    -- Till prompt (20261219002): the sale isn't saved yet. The money goes into the till queue,
    -- where the sale claims it by its code (fn_sale_match_till_payment), or staff assign it on
    -- the Unclaimed screen if the sale was never finished. No payment row here (money rule 2).
    -- A stand-in receipt from the status query (QRY-) waits for the real code first.
    IF v_req.for_till THEN
        UPDATE public.mpesa_transactions
        SET status = 'Completed', receipt_number = p_receipt, amount = v_amount,
            mpesa_receipt_timestamp = NOW(), raw_callback = p_raw, updated_at = NOW()
        WHERE id = v_req.id;
        IF p_receipt NOT LIKE 'QRY-%' THEN
            PERFORM public.fn_queue_till_prompt(v_req.id, p_receipt);
        END IF;
        RETURN 'till_queued';
    END IF;

    -- Prompt sent for a sale: the sale already counted this money. Only the proof is stored,
    -- as long as the sale still exists and this doesn't take it over its total.
    IF v_req.transaction_id IS NOT NULL THEN
        SELECT * INTO v_sale FROM public.transactions WHERE id = v_req.transaction_id FOR UPDATE;
        IF FOUND AND v_sale.deleted_at IS NULL AND v_sale.payment_method = 'M-Pesa' THEN
            v_other := public.fn_sale_till_linked(v_sale.id) - v_req.amount;
            IF v_other + v_amount <= v_sale.final_total THEN
                UPDATE public.mpesa_transactions
                SET status = 'Completed', receipt_number = p_receipt, amount = v_amount,
                    mpesa_receipt_timestamp = NOW(), raw_callback = p_raw, updated_at = NOW()
                WHERE id = v_req.id;
                PERFORM public.fn_notify_sale_maker(v_sale.id, 'M-Pesa payment received',
                    format('Ksh %s for sale %s (%s).', v_amount,
                           COALESCE(v_sale.reference_id, left(v_sale.id::text, 8)), p_receipt),
                    jsonb_build_object('saleId', v_sale.id));
                RETURN 'matched_sale';
            END IF;
        END IF;
        -- The sale is gone or already covered: unlink and record the money as a payment below.
        UPDATE public.mpesa_transactions SET transaction_id = NULL WHERE id = v_req.id;
    END IF;

    SELECT name INTO v_name FROM public.customers WHERE id = v_req.customer_id;

    v_pid := public.process_business_payment(
        v_req.business_id, p_receipt, v_amount, 'M-Pesa',
        COALESCE(v_name, 'M-Pesa ' || v_req.phone), v_req.phone, 'Success', NOW(),
        v_req.customer_id, v_name,
        CASE WHEN v_req.customer_id IS NULL THEN 'walk-in' ELSE 'customer' END,
        COALESCE(v_req.description, 'M-Pesa prompt'), v_req.requested_by
    );

    UPDATE public.mpesa_transactions
    SET status = 'Completed', receipt_number = p_receipt,
        amount = v_amount, mpesa_receipt_timestamp = NOW(),
        raw_callback = p_raw, payment_id = v_pid, updated_at = NOW()
    WHERE id = v_req.id;

    PERFORM public.fn_notify_user(v_req.business_id, v_req.requested_user_id, 'M-Pesa payment received',
        format('Ksh %s from %s (%s).', v_amount, COALESCE(v_name, v_req.phone), p_receipt),
        jsonb_build_object('paymentId', v_pid));
    RETURN 'recorded';
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_store_payment_request(text, integer, numeric, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_store_payment_request(text, integer, numeric, text, jsonb) TO service_role;

