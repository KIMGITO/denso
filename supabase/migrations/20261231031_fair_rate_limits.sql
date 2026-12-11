-- Fair rate limits and unverified sign-up cleanup (2026-12-11).
--
-- 1. rate_limit_wait: how many seconds until a limit has room again (0 = room now). It doesn't
--    count anything. The edge functions use it to say "try again in 12 minutes" instead of
--    "wait a moment".
-- 2. run_unverified_signup_cleanup: a sign-up whose email was never confirmed with the code is
--    removed after 7 days, so the address can sign up fresh. Before this, nothing removed them.
--    Removal uses fn_remove_unused_login (20261231016), so an account with a branch, a company,
--    a supplier or shop account, an admin role or a pending invitation is never touched.

CREATE OR REPLACE FUNCTION public.rate_limit_wait(p_key text, p_limit integer, p_window_seconds integer)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE((
        SELECT CASE
            WHEN r.window_start < NOW() - make_interval(secs => p_window_seconds) THEN 0
            WHEN r.count < p_limit THEN 0
            ELSE GREATEST(1, CEIL(EXTRACT(EPOCH FROM (
                r.window_start + make_interval(secs => p_window_seconds) - NOW())))::integer)
        END
        FROM public.rate_limits r WHERE r.key = p_key
    ), 0);
$$;
REVOKE ALL ON FUNCTION public.rate_limit_wait(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_wait(text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.run_unverified_signup_cleanup(p_older_than interval DEFAULT INTERVAL '7 days')
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_row record;
    v_removed integer := 0;
BEGIN
    FOR v_row IN
        SELECT u.id AS user_id, au.id AS auth_id, LOWER(TRIM(COALESCE(au.email, ''))) AS email
        FROM public.users u
        JOIN auth.users au ON au.id = u.auth_user_id
        WHERE u.verified_email IS NULL
          AND au.created_at < NOW() - p_older_than
          -- Google and other sign-ins prove the address themselves: only email+password sign-ups.
          AND NOT EXISTS (SELECT 1 FROM auth.identities i
                          WHERE i.user_id = au.id AND i.provider <> 'email')
          -- Someone who claimed an invitation is waiting on it; the invitation's own rules apply.
          AND NOT EXISTS (SELECT 1 FROM public.invitations i
                          WHERE i.status = 'Pending' AND i.claimed_by = au.id)
        LIMIT 500
    LOOP
        IF public.fn_remove_unused_login(v_row.user_id) THEN
            v_removed := v_removed + 1;
            IF v_row.email <> '' THEN
                DELETE FROM public.otps WHERE LOWER(TRIM(email)) = v_row.email;
            END IF;
        END IF;
    END LOOP;
    RETURN v_removed;
END;
$$;
REVOKE ALL ON FUNCTION public.run_unverified_signup_cleanup(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_unverified_signup_cleanup(interval) TO service_role;

DO $do$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        PERFORM cron.schedule('unverified-signup-cleanup', '40 2 * * *',
            $job$SELECT public.run_unverified_signup_cleanup()$job$);
    END IF;
END $do$;
