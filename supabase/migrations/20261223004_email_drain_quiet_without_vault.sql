-- run_email_drain without a Vault: stay quiet.
--
-- Since 20261223001 every invitation (and other email events) asks run_email_drain to send at
-- once. Databases without the Vault extension (CI and local test databases) then printed
-- "WARNING: run_email_drain: relation vault.decrypted_secrets does not exist" into the reply of
-- create_invitation and friends, which broke the DB tests that read that reply (auth_codes,
-- memberships). Real projects have the Vault, so nothing changes there: the email stays queued
-- either way, and a project whose Vault lacks the two secrets still gets the warning.

CREATE OR REPLACE FUNCTION public.run_email_drain() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.email_outbox
        WHERE (status = 'queued' OR (status = 'sending' AND locked_until < now()))
          AND send_after <= now() AND next_attempt_at <= now()
    ) THEN
        RETURN;
    END IF;
    -- No Vault at all: a test database with nowhere to send from. The email waits in the outbox.
    IF to_regclass('vault.decrypted_secrets') IS NULL THEN
        RETURN;
    END IF;
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_url USING 'project_url';
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_key USING 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'run_email_drain: Vault secrets project_url and service_role_key are not set.';
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/email-drain',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'run_email_drain: %', SQLERRM;
END;
$$;
