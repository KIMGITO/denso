-- The platform's own "Get found" (Console > Settings > Get found, 2026-12-05): what Google and Bing
-- show for the platform address (denso.co.ke), the way shops record it for their own website.
-- Only a platform admin reads or records it; the IndexNow result is written by the
-- website-domain function (service role). Nothing here is ever shown as "listed" unless a person
-- recorded it.

ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS indexnow_key text NOT NULL DEFAULT encode(extensions.gen_random_bytes(16), 'hex');

CREATE TABLE IF NOT EXISTS public.platform_search_status (
    engine text PRIMARY KEY CHECK (engine IN ('google', 'bing', 'indexnow')),
    status text NOT NULL DEFAULT 'not_submitted'
        CHECK (status IN ('not_submitted', 'submitted', 'discovered', 'crawled', 'indexed', 'excluded', 'error')),
    detail text CHECK (length(detail) <= 500),
    urls integer CHECK (urls >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid
);
ALTER TABLE public.platform_search_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_platform_search_status_select ON public.platform_search_status;
CREATE POLICY pol_platform_search_status_select ON public.platform_search_status FOR SELECT TO authenticated
    USING ((SELECT public.is_platform_admin()));
REVOKE ALL ON public.platform_search_status FROM anon, authenticated;
GRANT SELECT ON public.platform_search_status TO authenticated;
GRANT ALL ON public.platform_search_status TO service_role;

-- A platform admin records what Google or Bing shows for the platform address.
CREATE OR REPLACE FUNCTION public.platform_search_status_set(p_engine text, p_status text, p_detail text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only a platform admin can change this.';
    END IF;
    IF p_engine NOT IN ('google', 'bing') THEN
        RAISE EXCEPTION 'Choose Google or Bing.';
    END IF;
    INSERT INTO public.platform_search_status (engine, status, detail, updated_by)
    VALUES (p_engine, p_status, NULLIF(left(trim(COALESCE(p_detail, '')), 500), ''), auth.uid())
    ON CONFLICT (engine) DO UPDATE
        SET status = EXCLUDED.status, detail = EXCLUDED.detail, updated_at = now(), updated_by = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.platform_search_status_set(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_search_status_set(text, text, text) TO authenticated, service_role;

-- The platform's public answer now carries its IndexNow key (it is served at /<key>.txt anyway).
CREATE OR REPLACE FUNCTION public.get_platform_site()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'name', COALESCE(NULLIF(trim(st.platform_name), ''), 'Denso'),
        'domain', st.platform_domain,
        'appUrl', st.app_url,
        'googleVerification', st.google_site_verification,
        'bingVerification', st.bing_site_verification,
        'directory', st.directory_enabled,
        'indexnowKey', st.indexnow_key)
    FROM public.platform_settings st WHERE st.id;
$$;
REVOKE ALL ON FUNCTION public.get_platform_site() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_site() TO anon, authenticated, service_role;
