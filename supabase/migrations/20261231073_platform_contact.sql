-- 20261231073_platform_contact
-- The platform's public pages get real contact details (website review, 2026-12-29).
--
-- 1. platform_settings gains a WhatsApp number, a phone number and a location, set in the Console
--    (Settings, next to "Contact us text"). The support email already exists (20261223001).
-- 2. get_platform_site (the website Worker, public values only) returns them, so denso.co.ke can
--    show a contact page, a WhatsApp button and the closing invitation. Nothing is shown while a
--    field is empty.
-- 3. The module "Production and BOM" is called "Recipes and ingredients": the same module, a
--    plainer name for owners.
-- No money moves here, so there is no books entry.

-- 1. Contact fields ---------------------------------------------------------------------------
ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS support_whatsapp text,
    ADD COLUMN IF NOT EXISTS support_phone text,
    ADD COLUMN IF NOT EXISTS business_location text;

DO $$ BEGIN
    ALTER TABLE public.platform_settings ADD CONSTRAINT platform_settings_contact_check CHECK (
        (support_whatsapp IS NULL OR support_whatsapp ~ '^\+?[0-9 ]{7,20}$')
        AND (support_phone IS NULL OR support_phone ~ '^\+?[0-9 ]{7,20}$')
        AND (business_location IS NULL OR length(business_location) <= 200));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Saving them (the 20261226001 function, plus the three keys) --------------------------------
CREATE OR REPLACE FUNCTION public.platform_update_settings(p_settings jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r jsonb;
    v_legacy text[];
    v_domain text;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(COALESCE(p_settings, '{}')) k
               WHERE k NOT IN ('trial_enabled', 'trial_days', 'trial_plan', 'grace_days', 'read_only_days', 'platform_domain',
                               'vat_percent', 'payment_instructions', 'terms_url', 'contact_text',
                               'platform_name', 'custom_domain_target', 'app_url',
                               'legacy_platform_domains', 'google_site_verification', 'bing_site_verification',
                               'directory_enabled', 'support_whatsapp', 'support_phone', 'business_location')) THEN
        RAISE EXCEPTION 'Unknown setting.';
    END IF;
    IF p_settings ? 'trial_plan' AND NOT EXISTS (SELECT 1 FROM public.plans WHERE code = p_settings->>'trial_plan') THEN
        RAISE EXCEPTION 'Unknown plan.';
    END IF;
    IF NULLIF(trim(p_settings->>'support_whatsapp'), '') !~ '^\+?[0-9 ]{7,20}$' THEN
        RAISE EXCEPTION 'WhatsApp number: digits only, like 0712 345 678 or +254712345678.' USING HINT = 'field:support_whatsapp';
    END IF;
    IF NULLIF(trim(p_settings->>'support_phone'), '') !~ '^\+?[0-9 ]{7,20}$' THEN
        RAISE EXCEPTION 'Phone number: digits only, like 0712 345 678 or +254712345678.' USING HINT = 'field:support_phone';
    END IF;
    IF length(trim(p_settings->>'business_location')) > 200 THEN
        RAISE EXCEPTION 'Location: 200 characters at most.' USING HINT = 'field:business_location';
    END IF;
    IF p_settings ? 'legacy_platform_domains' THEN
        IF jsonb_typeof(p_settings->'legacy_platform_domains') <> 'array' THEN
            RAISE EXCEPTION 'Old platform domains are a list.';
        END IF;
        SELECT COALESCE(array_agg(DISTINCT public.fn_clean_hostname(e)), '{}') INTO v_legacy
        FROM jsonb_array_elements_text(p_settings->'legacy_platform_domains') e
        WHERE NULLIF(trim(e), '') IS NOT NULL;
        IF EXISTS (SELECT 1 FROM unnest(v_legacy) x WHERE x IS NULL) THEN
            RAISE EXCEPTION 'An old platform domain is not a web address.';
        END IF;
    END IF;
    v_domain := CASE WHEN p_settings ? 'platform_domain' THEN NULLIF(lower(trim(p_settings->>'platform_domain')), '')
                     ELSE (SELECT platform_domain FROM public.platform_settings WHERE id) END;
    IF v_domain IS NOT NULL AND v_domain = ANY (COALESCE(v_legacy, (SELECT legacy_platform_domains FROM public.platform_settings WHERE id))) THEN
        RAISE EXCEPTION 'The platform domain cannot also be an old one.';
    END IF;
    UPDATE public.platform_settings SET
        trial_enabled   = COALESCE((p_settings->>'trial_enabled')::boolean, trial_enabled),
        trial_days      = COALESCE((p_settings->>'trial_days')::integer, trial_days),
        trial_plan      = COALESCE(p_settings->>'trial_plan', trial_plan),
        grace_days      = COALESCE((p_settings->>'grace_days')::integer, grace_days),
        read_only_days  = COALESCE((p_settings->>'read_only_days')::integer, read_only_days),
        platform_domain = v_domain,
        vat_percent     = COALESCE((p_settings->>'vat_percent')::numeric, vat_percent),
        payment_instructions = CASE WHEN p_settings ? 'payment_instructions'
                               THEN NULLIF(trim(p_settings->>'payment_instructions'), '') ELSE payment_instructions END,
        terms_url       = CASE WHEN p_settings ? 'terms_url'
                               THEN NULLIF(trim(p_settings->>'terms_url'), '') ELSE terms_url END,
        contact_text    = CASE WHEN p_settings ? 'contact_text'
                               THEN NULLIF(trim(p_settings->>'contact_text'), '') ELSE contact_text END,
        platform_name   = CASE WHEN p_settings ? 'platform_name'
                               THEN NULLIF(trim(p_settings->>'platform_name'), '') ELSE platform_name END,
        custom_domain_target = CASE WHEN p_settings ? 'custom_domain_target'
                               THEN NULLIF(lower(trim(p_settings->>'custom_domain_target')), '') ELSE custom_domain_target END,
        app_url         = CASE WHEN p_settings ? 'app_url'
                               THEN NULLIF(rtrim(trim(p_settings->>'app_url'), '/'), '') ELSE app_url END,
        legacy_platform_domains = COALESCE(v_legacy, legacy_platform_domains),
        google_site_verification = CASE WHEN p_settings ? 'google_site_verification'
                               THEN NULLIF(trim(p_settings->>'google_site_verification'), '') ELSE google_site_verification END,
        bing_site_verification = CASE WHEN p_settings ? 'bing_site_verification'
                               THEN NULLIF(trim(p_settings->>'bing_site_verification'), '') ELSE bing_site_verification END,
        directory_enabled = COALESCE((p_settings->>'directory_enabled')::boolean, directory_enabled),
        support_whatsapp = CASE WHEN p_settings ? 'support_whatsapp'
                               THEN NULLIF(trim(p_settings->>'support_whatsapp'), '') ELSE support_whatsapp END,
        support_phone   = CASE WHEN p_settings ? 'support_phone'
                               THEN NULLIF(trim(p_settings->>'support_phone'), '') ELSE support_phone END,
        business_location = CASE WHEN p_settings ? 'business_location'
                               THEN NULLIF(trim(p_settings->>'business_location'), '') ELSE business_location END,
        updated_at = now(), updated_by = auth.uid()
    WHERE id
    RETURNING to_jsonb(platform_settings.*) INTO r;
    PERFORM public.fn_platform_log(NULL, 'settings_changed', p_settings);
    RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_settings(jsonb) TO authenticated, service_role;

-- 3. What the platform's own pages read (the 20261231002 function, plus the contact details) ----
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
        'indexnowKey', st.indexnow_key,
        'whatsapp', st.support_whatsapp,
        'phone', st.support_phone,
        'email', NULLIF(trim(st.support_email), ''),
        'location', st.business_location)
    FROM public.platform_settings st WHERE st.id;
$$;
REVOKE ALL ON FUNCTION public.get_platform_site() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_site() TO anon, authenticated, service_role;

-- 4. A plainer module name ---------------------------------------------------------------------
UPDATE public.plan_modules SET name = 'Recipes and ingredients' WHERE key = 'production' AND name = 'Production and BOM';
