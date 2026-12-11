-- Payments to the platform: a cancelled or failed payment shows at once (2026-12-11).
--
-- Found 2026-12-11: an owner who cancelled the M-Pesa prompt (or closed Paystack's card page) kept
-- seeing "Check your phone" for 15 minutes. Paystack only calls platform-webhook when money arrives,
-- and the 2-minute job (run_payment_sweep) only woke for shop M-Pesa prompts, so nothing closed a
-- cancelled platform payment until the checkout's own window ended.
--
-- 1. run_payment_sweep also wakes when a platform payment is waiting (older than 45 seconds, as
--    payment-sweep's PLATFORM_SETTLE_AFTER_MS), so it is settled or closed with nobody watching.
-- 2. platform_checkouts.failed_at and failure_reason: when and why an attempt ended unpaid
--    (Paystack's own words, e.g. "Request cancelled by user"). The checkout shows the reason.
-- 3. platform_attempt_failed takes the reason (optional, so older edge functions keep working).
-- 4. my_platform_attempt returns failure_reason.
--
-- Rollback: drop the trigger and function trg_platform_checkout_failed_at, the two columns, the
-- two-argument platform_attempt_failed, and re-run the earlier definitions of
-- platform_attempt_failed (20261231012), my_platform_attempt (20261231016) and run_payment_sweep
-- (20261204007).

ALTER TABLE public.platform_checkouts ADD COLUMN IF NOT EXISTS failed_at timestamptz;
ALTER TABLE public.platform_checkouts ADD COLUMN IF NOT EXISTS failure_reason text;

-- failed_at is set by the database whichever path fails the attempt (start, cancel, webhook, sweep).
CREATE OR REPLACE FUNCTION public.trg_platform_checkout_failed_at()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed' AND NEW.failed_at IS NULL THEN
        NEW.failed_at := now();
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS platform_checkout_failed_at ON public.platform_checkouts;
CREATE TRIGGER platform_checkout_failed_at BEFORE UPDATE OF status ON public.platform_checkouts
    FOR EACH ROW EXECUTE FUNCTION public.trg_platform_checkout_failed_at();

DROP FUNCTION IF EXISTS public.platform_attempt_failed(text);
CREATE OR REPLACE FUNCTION public.platform_attempt_failed(p_reference text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
    UPDATE public.platform_checkouts
    SET status = 'failed', failure_reason = NULLIF(left(btrim(COALESCE(p_reason, '')), 200), '')
    WHERE reference = p_reference AND status = 'pending'
$$;
REVOKE ALL ON FUNCTION public.platform_attempt_failed(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_attempt_failed(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.my_platform_attempt(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_row jsonb; v_charge uuid;
BEGIN
    SELECT jsonb_build_object('status', k.status, 'amount', k.amount, 'channel', k.channel, 'url', k.paystack_url,
                              'created_at', k.created_at, 'expires_at', k.created_at + public.fn_platform_attempt_window(k.channel),
                              'charge_status', c.status, 'failure_reason', k.failure_reason), c.id
    INTO v_row, v_charge
    FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id WHERE k.reference = p_reference;
    IF v_row IS NULL OR NOT public.fn_platform_charge_owner_check(v_charge, auth.uid()) THEN
        RAISE EXCEPTION 'Unknown payment.';
    END IF;
    RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_attempt(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.run_payment_sweep() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
$$;
REVOKE ALL ON FUNCTION public.run_payment_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_payment_sweep() TO service_role;
