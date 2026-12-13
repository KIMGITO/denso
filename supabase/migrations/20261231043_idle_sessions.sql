-- 20261231043_idle_sessions.sql
-- Staff sessions unused for 12 hours are refused (owner, 2026-12-13).
--
--   * The staff app calls touch_session() after real use (tap, click, key, scroll), at most once
--     every 5 minutes. The shop website never calls it.
--   * session_is_live() also refuses a session whose reported use is older than 12 hours (and the
--     5 minutes between reports). It runs
--     before every API request (check_request_session), so a stale session cannot call
--     touch_session() to revive itself. A session that never reported (shoppers, older app
--     versions) is not affected.
--
-- Reverse: restore session_is_live() from 20261121001_shop_features.sql, then
--   DROP FUNCTION public.touch_session(); DROP TABLE public.staff_sessions;

CREATE TABLE IF NOT EXISTS public.staff_sessions (
    session_id     uuid PRIMARY KEY REFERENCES auth.sessions(id) ON DELETE CASCADE,
    last_active_at timestamptz NOT NULL DEFAULT now()
);
-- Only the two functions below read or write it.
ALTER TABLE public.staff_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_sessions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.touch_session()
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
    INSERT INTO public.staff_sessions (session_id, last_active_at)
    SELECT s.id, now() FROM auth.sessions s
    WHERE s.id::text = auth.jwt() ->> 'session_id' AND s.user_id = auth.uid()
    ON CONFLICT (session_id) DO UPDATE SET last_active_at = now();
$$;
REVOKE ALL ON FUNCTION public.touch_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_session() TO authenticated;

CREATE OR REPLACE FUNCTION public.session_is_live()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    -- Only signed-in users have a session to check (anon / service_role pass).
    WHEN coalesce(auth.jwt() ->> 'role', '') <> 'authenticated' THEN true
    -- Every token the Auth server issues carries its session id.
    WHEN coalesce(auth.jwt() ->> 'session_id', '') = '' THEN false
    ELSE EXISTS (
      SELECT 1
      FROM auth.sessions s
      WHERE s.id::text = auth.jwt() ->> 'session_id'
        AND (s.not_after IS NULL OR s.not_after > now())
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_sessions idle
          -- 12 hours, plus the 5 minutes the app may wait between reports, so the app signs out
          -- first and can tell the person why.
          WHERE idle.session_id = s.id AND idle.last_active_at < now() - interval '12 hours 5 minutes'
        )
    )
  END;
$$;
NOTIFY pgrst, 'reload schema';
