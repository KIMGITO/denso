-- Console > Email > Mailboxes: saving the receiving domain (e.g. mail.denso.co.ke) failed.
-- The update had no WHERE clause (refused on API calls) and did nothing when the single
-- platform_settings row was missing. Now it targets the row and creates it if needed.

CREATE OR REPLACE FUNCTION public.email_inbox_set_domain(p_domain text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v text := NULLIF(lower(btrim(COALESCE(p_domain, ''))), '');
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can change this.' USING ERRCODE = '42501';
    END IF;
    -- A domain name: matches "kaykays.com" and "in.kaykays.com", not "kaykays" or "-a.com".
    -- https://regex101.com/?regex=%5E%5Ba-z0-9%5D(%5Ba-z0-9-%5D*%5Ba-z0-9%5D)%3F(%5C.%5Ba-z0-9%5D(%5Ba-z0-9-%5D*%5Ba-z0-9%5D)%3F)%2B%24&testString=in.kaykays.com
    IF v IS NOT NULL AND v !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' THEN
        RAISE EXCEPTION 'Enter a domain such as mail.denso.co.ke.';
    END IF;
    INSERT INTO public.platform_settings (id, email_inbound_domain, updated_at)
    VALUES (true, v, now())
    ON CONFLICT (id) DO UPDATE SET email_inbound_domain = EXCLUDED.email_inbound_domain, updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.email_inbox_set_domain(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_inbox_set_domain(text) TO authenticated, service_role;
