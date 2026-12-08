-- When email is down, people keep asking for codes. Failed sends must not use up the limits that
-- protect real people, and the app should stop hammering a provider that is not answering.
--   * rate_limit_peek  : "is there room?" without counting this request
--   * rate_limit_bump  : count one (called only after an email really went out, or failed)
--   * rate_limit_clear : forget a key (the breaker closes when a send works again)
-- check_rate_limit (counts every request) stays as it is for everything else.

CREATE OR REPLACE FUNCTION public.rate_limit_peek(p_key text, p_limit integer, p_window_seconds integer)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE((
        SELECT CASE WHEN r.window_start < NOW() - make_interval(secs => p_window_seconds) THEN TRUE
                    ELSE r.count < p_limit END
        FROM public.rate_limits r WHERE r.key = p_key
    ), TRUE);
$$;

CREATE OR REPLACE FUNCTION public.rate_limit_bump(p_key text, p_window_seconds integer)
RETURNS integer
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public'
AS $$
    INSERT INTO public.rate_limits AS r (key, window_start, count)
    VALUES (p_key, NOW(), 1)
    ON CONFLICT (key) DO UPDATE SET
        count        = CASE WHEN r.window_start < NOW() - make_interval(secs => p_window_seconds) THEN 1 ELSE r.count + 1 END,
        window_start = CASE WHEN r.window_start < NOW() - make_interval(secs => p_window_seconds) THEN NOW() ELSE r.window_start END
    RETURNING count;
$$;

CREATE OR REPLACE FUNCTION public.rate_limit_clear(p_key text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path TO 'public'
AS $$
    DELETE FROM public.rate_limits WHERE key = p_key;
$$;

REVOKE ALL ON FUNCTION public.rate_limit_peek(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_bump(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rate_limit_clear(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rate_limit_peek(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_bump(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.rate_limit_clear(text) TO service_role;
