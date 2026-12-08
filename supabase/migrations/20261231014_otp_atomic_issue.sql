-- One sign-up / reset code per email per 45 seconds, decided in a single statement.
-- Before: otp_issue checked "was one sent lately?" and then saved, as two steps, so two requests
-- at the same moment both passed and both sent an email (the second code replaced the first).
-- Now: the insert-or-update itself carries the cooldown, so only one simultaneous request wins.

-- Returns 0 when a new code was saved (send it), otherwise the seconds left to wait.
CREATE OR REPLACE FUNCTION public.otp_issue_wait(p_email text, p_type text, p_code text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_email   TEXT := LOWER(TRIM(p_email));
    v_saved   UUID;
    v_created TIMESTAMPTZ;
BEGIN
    INSERT INTO public.otps AS o (email, code, type, expires_at, attempts, created_at)
    VALUES (v_email, public.fn_code_hash(p_code), p_type, NOW() + INTERVAL '10 minutes', 0, NOW())
    ON CONFLICT (email, type) DO UPDATE SET
        code       = EXCLUDED.code,
        expires_at = EXCLUDED.expires_at,
        attempts   = 0,
        created_at = NOW()
    WHERE o.created_at <= NOW() - INTERVAL '45 seconds'
    RETURNING o.id INTO v_saved;

    IF v_saved IS NOT NULL THEN
        RETURN 0;
    END IF;

    SELECT created_at INTO v_created FROM public.otps WHERE email = v_email AND type = p_type;
    RETURN GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_created + INTERVAL '45 seconds' - NOW())))::integer);
END;
$$;

-- Older callers (shop-auth) keep the yes/no answer.
CREATE OR REPLACE FUNCTION public.otp_issue(p_email text, p_type text, p_code text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT public.otp_issue_wait(p_email, p_type, p_code) = 0;
$$;

-- The email could not be sent: drop the unused code so the person can ask again straight away.
-- Only removes a code created within the last minute, so it cannot wipe a code in use.
CREATE OR REPLACE FUNCTION public.otp_release(p_email text, p_type text, p_code text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public'
AS $$
    DELETE FROM public.otps
    WHERE email = LOWER(TRIM(p_email)) AND type = p_type
      AND code = public.fn_code_hash(p_code)
      AND created_at > NOW() - INTERVAL '1 minute';
$$;

REVOKE ALL ON FUNCTION public.otp_issue_wait(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.otp_issue_wait(text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.otp_issue(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.otp_issue(text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.otp_release(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.otp_release(text, text, text) TO service_role;
