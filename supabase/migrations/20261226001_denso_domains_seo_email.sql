-- Denso as the platform address; every shop findable on its own (2026-12-03).
--
-- 1. Platform: old platform domains forward to the new one (shop.<old> -> shop.<new>, 301), the
--    platform's own search verification codes, and the opt-in shop directory switch.
-- 2. Own web addresses: up to five per shop (shop.example.co.ke, www.example.co.ke, ...), one
--    primary. The primary (when working) is the shop's home: every other address of the shop
--    forwards there with a 301, and canonical links, sitemaps and sharing use it. A shop can also
--    keep its free subdomain as the home. Hostname and certificate status are kept apart.
--    A hostname another shop added but never got working is released after 14 days, so nobody
--    can hold a domain they don't control.
-- 3. Search engines: more fields in a shop's SEO settings (social text, keywords as a note,
--    hide from search, directory consent, Google/Bing verification codes, per-page title and
--    description), an IndexNow key per shop, and what each search engine has been told
--    (website_search_status). Submitting is never shown as indexed.
-- 4. The public shop directory on the platform address: only shops that said yes.
-- 5. Branded email: one sending domain per business (Resend). Mail comes from it only once
--    Resend says it is verified; otherwise from the platform's address with the shop's name.

-- ============================================================================================
-- 1. Platform settings
-- ============================================================================================
ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS legacy_platform_domains text[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS google_site_verification text
        CHECK (google_site_verification IS NULL OR google_site_verification ~ '^[A-Za-z0-9_-]{10,100}$'),
    ADD COLUMN IF NOT EXISTS bing_site_verification text
        CHECK (bing_site_verification IS NULL OR bing_site_verification ~ '^[A-Fa-f0-9]{32}$'),
    ADD COLUMN IF NOT EXISTS directory_enabled boolean NOT NULL DEFAULT false;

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
                               'directory_enabled')) THEN
        RAISE EXCEPTION 'Unknown setting.';
    END IF;
    IF p_settings ? 'trial_plan' AND NOT EXISTS (SELECT 1 FROM public.plans WHERE code = p_settings->>'trial_plan') THEN
        RAISE EXCEPTION 'Unknown plan.';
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
        updated_at = now(), updated_by = auth.uid()
    WHERE id
    RETURNING to_jsonb(platform_settings.*) INTO r;
    PERFORM public.fn_platform_log(NULL, 'settings_changed', p_settings);
    RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_settings(jsonb) TO authenticated, service_role;

-- What the platform's own pages need (the website Worker; public values only).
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
        'directory', st.directory_enabled)
    FROM public.platform_settings st WHERE st.id;
$$;
REVOKE ALL ON FUNCTION public.get_platform_site() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_site() TO anon, authenticated, service_role;

-- ============================================================================================
-- 2. Own web addresses: several per shop, one primary
-- ============================================================================================
ALTER TABLE public.businesses
    -- The shop chose its free subdomain as its home even though it has an own domain.
    ADD COLUMN IF NOT EXISTS website_prefer_subdomain boolean NOT NULL DEFAULT false,
    -- IndexNow: the key file the website serves at /<key>.txt (public by design).
    ADD COLUMN IF NOT EXISTS indexnow_key text NOT NULL DEFAULT encode(extensions.gen_random_bytes(16), 'hex');

ALTER TABLE public.website_domains
    ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS is_primary boolean NOT NULL DEFAULT false,
    -- Cloudflare's own words, shown as they are: hostname (DNS) and certificate (SSL).
    ADD COLUMN IF NOT EXISTS hostname_status text,
    ADD COLUMN IF NOT EXISTS ssl_status text,
    ADD COLUMN IF NOT EXISTS active_since timestamptz;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'website_domains_pkey'
               AND conrelid = 'public.website_domains'::regclass
               AND pg_get_constraintdef(oid) LIKE '%(business_id)%') THEN
        -- Every shop had at most one own address, and it was the home: keep it so.
        UPDATE public.website_domains SET is_primary = true;
        UPDATE public.website_domains SET active_since = COALESCE(checked_at, created_at) WHERE status = 'active';
        ALTER TABLE public.website_domains DROP CONSTRAINT website_domains_pkey;
        ALTER TABLE public.website_domains ADD CONSTRAINT website_domains_pkey PRIMARY KEY (id);
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_website_domains_business ON public.website_domains(business_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_website_domains_primary ON public.website_domains(business_id) WHERE is_primary;

CREATE OR REPLACE FUNCTION public.fn_website_domain_rules()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF (SELECT count(*) FROM public.website_domains WHERE business_id = NEW.business_id) >= 5 THEN
            RAISE EXCEPTION 'A shop can have up to 5 own addresses. Remove one first.';
        END IF;
        -- The first own address becomes the home once it works, unless the shop chose its subdomain.
        IF NOT EXISTS (SELECT 1 FROM public.website_domains WHERE business_id = NEW.business_id AND is_primary)
           AND NOT COALESCE((SELECT website_prefer_subdomain FROM public.businesses WHERE id = NEW.business_id), false) THEN
            NEW.is_primary := true;
        END IF;
    END IF;
    IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
        NEW.active_since := now();
    ELSIF NEW.status <> 'active' THEN
        NEW.active_since := NULL;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_website_domain_rules() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_website_domain_rules ON public.website_domains;
CREATE TRIGGER trg_website_domain_rules BEFORE INSERT OR UPDATE ON public.website_domains
    FOR EACH ROW EXECUTE FUNCTION public.fn_website_domain_rules();

-- Is this address the platform's, now or before? (A shop may never claim one.)
CREATE OR REPLACE FUNCTION public.fn_is_platform_host(p_host text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.platform_settings st,
               unnest(array_append(st.legacy_platform_domains, st.platform_domain)) d
        WHERE st.id AND d IS NOT NULL AND (p_host = d OR right(p_host, length(d) + 1) = '.' || d));
$$;
REVOKE ALL ON FUNCTION public.fn_is_platform_host(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_is_platform_host(text) TO service_role;

-- Step 1 of adding an own address (the edge function then registers it with Cloudflare).
-- Adds; never replaces. Returns {hostname, cf_id (already registered), old_cf_id (a stale claim
-- by another shop that was released, to remove at Cloudflare)}.
CREATE OR REPLACE FUNCTION public.website_domain_start(p_business_id uuid, p_hostname text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_host text := public.fn_clean_hostname(p_hostname);
    v_row public.website_domains;
    v_released text;
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change the web address.';
    END IF;
    IF NOT public.has_module(p_business_id, 'own_domain') THEN
        RAISE EXCEPTION 'Your plan does not include your own web address. It comes with Pro Plus, or as an add-on to Pro.'
            USING HINT = 'plan_module';
    END IF;
    IF v_host IS NULL THEN
        RAISE EXCEPTION 'That is not a web address. Type it like shop.example.co.ke';
    END IF;
    IF public.fn_is_platform_host(v_host) THEN
        RAISE EXCEPTION 'That address belongs to the platform. Use your own domain.';
    END IF;

    SELECT * INTO v_row FROM public.website_domains WHERE hostname = v_host;
    IF FOUND AND v_row.business_id = p_business_id THEN
        RETURN jsonb_build_object('hostname', v_host, 'old_cf_id', NULL, 'cf_id', v_row.cf_hostname_id);
    END IF;
    IF FOUND THEN
        -- Another shop has it. Working, or added in the last 14 days: it stays theirs.
        IF v_row.status = 'active' OR v_row.created_at > now() - interval '14 days' THEN
            RAISE EXCEPTION 'That address is already in use by another shop.';
        END IF;
        DELETE FROM public.website_domains WHERE id = v_row.id RETURNING cf_hostname_id INTO v_released;
    END IF;
    INSERT INTO public.website_domains (business_id, hostname, created_by) VALUES (p_business_id, v_host, auth.uid());
    RETURN jsonb_build_object('hostname', v_host, 'old_cf_id', v_released, 'cf_id', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.website_domain_start(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.website_domain_start(uuid, text) TO authenticated, service_role;

-- Removes one own address (or the only one, for older apps that don't say which).
-- Returns the Cloudflare id to remove there.
DROP FUNCTION IF EXISTS public.website_domain_remove(uuid);
CREATE OR REPLACE FUNCTION public.website_domain_remove(p_business_id uuid, p_hostname text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cf text;
    v_host text := public.fn_clean_hostname(p_hostname);
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change the web address.';
    END IF;
    IF v_host IS NULL THEN
        IF (SELECT count(*) FROM public.website_domains WHERE business_id = p_business_id) > 1 THEN
            RAISE EXCEPTION 'Say which address to remove.';
        END IF;
        DELETE FROM public.website_domains WHERE business_id = p_business_id RETURNING cf_hostname_id INTO v_cf;
    ELSE
        DELETE FROM public.website_domains WHERE business_id = p_business_id AND hostname = v_host
        RETURNING cf_hostname_id INTO v_cf;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'This shop has no such address.';
        END IF;
    END IF;
    RETURN v_cf;
END;
$$;
REVOKE ALL ON FUNCTION public.website_domain_remove(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.website_domain_remove(uuid, text) TO authenticated, service_role;

-- Chooses the shop's home address: one of its own addresses, or NULL for the free subdomain.
-- Every other address then forwards there (301), and search engines are told the new one.
CREATE OR REPLACE FUNCTION public.website_domain_set_primary(p_business_id uuid, p_hostname text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_host text := public.fn_clean_hostname(p_hostname);
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change the web address.';
    END IF;
    IF v_host IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.website_domains WHERE business_id = p_business_id AND hostname = v_host) THEN
        RAISE EXCEPTION 'This shop has no such address.';
    END IF;
    IF v_host IS NULL AND (SELECT website_slug FROM public.businesses WHERE id = p_business_id) IS NULL THEN
        RAISE EXCEPTION 'Set a website name first, so the free address exists.';
    END IF;
    UPDATE public.website_domains SET is_primary = false WHERE business_id = p_business_id AND is_primary;
    IF v_host IS NOT NULL THEN
        UPDATE public.website_domains SET is_primary = true WHERE business_id = p_business_id AND hostname = v_host;
    END IF;
    UPDATE public.businesses SET website_prefer_subdomain = (v_host IS NULL) WHERE id = p_business_id;
    RETURN jsonb_build_object('home', public.fn_website_home_host(p_business_id));
END;
$$;
REVOKE ALL ON FUNCTION public.website_domain_set_primary(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.website_domain_set_primary(uuid, text) TO authenticated, service_role;

-- The address a shop is shown at: its primary own domain when working (plan allowing), else
-- its free subdomain.
CREATE OR REPLACE FUNCTION public.fn_website_home_host(p_business_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        (SELECT d.hostname FROM public.website_domains d
         WHERE d.business_id = b.id AND d.is_primary AND d.status = 'active'
           AND public.has_module(b.id, 'own_domain')),
        CASE WHEN s.platform_domain IS NOT NULL AND b.website_slug IS NOT NULL
             THEN b.website_slug || '.' || s.platform_domain END)
    FROM public.businesses b CROSS JOIN public.platform_settings s
    WHERE b.id = p_business_id AND s.id;
$$;
REVOKE ALL ON FUNCTION public.fn_website_home_host(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_website_home_host(uuid) TO service_role;

-- The website Worker asks this for every address it serves (cached for a minute there).
-- Same answers as 20261204004, plus: an address on an old platform domain forwards to the same
-- one on the new domain, and the shop answer carries the IndexNow key.
CREATE OR REPLACE FUNCTION public.resolve_website_host(p_host text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_host text := public.fn_clean_hostname(p_host);
    st public.platform_settings;
    v_sub text;
    v_id uuid;
    v_name text;
    v_slug text;
    v_home text;
    v_shop jsonb;
    v_old text;
    v_next jsonb;
BEGIN
    IF v_host IS NULL THEN
        RETURN jsonb_build_object('kind', 'none');
    END IF;
    SELECT * INTO st FROM public.platform_settings WHERE id;

    IF st.platform_domain IS NOT NULL AND (v_host = st.platform_domain OR v_host = 'www.' || st.platform_domain) THEN
        RETURN jsonb_build_object('kind', 'platform');
    END IF;

    -- An old platform domain: the platform's address moved, so every address on it moved too.
    IF st.platform_domain IS NOT NULL THEN
        FOREACH v_old IN ARRAY st.legacy_platform_domains LOOP
            IF v_host = v_old OR v_host = 'www.' || v_old THEN
                RETURN jsonb_build_object('kind', 'redirect', 'host', st.platform_domain);
            END IF;
            IF right(v_host, length(v_old) + 1) = '.' || v_old THEN
                v_next := public.resolve_website_host(left(v_host, length(v_host) - length(v_old) - 1) || '.' || st.platform_domain);
                IF v_next->>'kind' IN ('shop', 'redirect') THEN
                    RETURN jsonb_build_object('kind', 'redirect', 'host', v_next->>'host');
                END IF;
                RETURN v_next;
            END IF;
        END LOOP;
    END IF;

    IF st.platform_domain IS NOT NULL AND right(v_host, length(st.platform_domain) + 1) = '.' || st.platform_domain THEN
        v_sub := left(v_host, length(v_host) - length(st.platform_domain) - 1);
        IF position('.' IN v_sub) > 0 THEN
            RETURN jsonb_build_object('kind', 'none');
        END IF;
        SELECT b.id, b.name, b.website_slug INTO v_id, v_name, v_slug
        FROM public.businesses b WHERE b.website_slug = v_sub AND b.deleted_at IS NULL;
        IF NOT FOUND THEN
            -- An old name within its 90 days: send visitors to where the shop is now.
            SELECT h.business_id INTO v_id FROM public.website_slug_history h
            JOIN public.businesses b ON b.id = h.business_id AND b.deleted_at IS NULL
            WHERE h.old_slug = v_sub AND h.redirect_until > now()
            ORDER BY h.changed_at DESC LIMIT 1;
            v_home := CASE WHEN v_id IS NOT NULL THEN public.fn_website_home_host(v_id) END;
            IF v_home IS NOT NULL AND (public.fn_website_shop(v_id)->>'open')::boolean THEN
                RETURN jsonb_build_object('kind', 'redirect', 'host', v_home);
            END IF;
            RETURN jsonb_build_object('kind', 'none');
        END IF;
    ELSE
        -- Only a working address (Cloudflare checked the DNS and issued the certificate).
        SELECT b.id, b.name, b.website_slug INTO v_id, v_name, v_slug
        FROM public.website_domains d
        JOIN public.businesses b ON b.id = d.business_id AND b.deleted_at IS NULL
        WHERE d.hostname = v_host AND d.status = 'active';
        IF NOT FOUND THEN
            RETURN jsonb_build_object('kind', 'none');
        END IF;
    END IF;

    v_shop := public.fn_website_shop(v_id);
    IF v_slug IS NULL OR NOT (v_shop->>'open')::boolean THEN
        RETURN jsonb_build_object('kind', 'closed', 'name', v_name);
    END IF;
    v_home := public.fn_website_home_host(v_id);
    IF v_home IS NOT NULL AND v_home <> v_host THEN
        RETURN jsonb_build_object('kind', 'redirect', 'host', v_home);
    END IF;
    RETURN jsonb_build_object(
        'kind', 'shop',
        'slug', v_slug,
        'host', COALESCE(v_home, v_host),
        'powered_by', (v_shop->>'powered_by')::boolean,
        'orders_open', (v_shop->>'orders_open')::boolean,
        'platform_name', st.platform_name,
        'platform_url', CASE WHEN st.platform_domain IS NOT NULL THEN 'https://' || st.platform_domain END,
        'indexnow_key', (SELECT b.indexnow_key FROM public.businesses b WHERE b.id = v_id));
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_website_host(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_website_host(text) TO anon, authenticated, service_role;

-- What the app's address screen shows. Same as 20261204004, plus every own address ('domains'),
-- the home choice and the email sending domain. 'domain' (the primary, else the first) stays for
-- older apps.
CREATE OR REPLACE FUNCTION public.website_address_info(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    b public.businesses;
    st public.platform_settings;
    v_shop jsonb;
    v_count integer;
    v_next timestamptz;
    v_domains jsonb;
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can see the web address settings.';
    END IF;
    SELECT * INTO b FROM public.businesses WHERE id = p_business_id;
    SELECT * INTO st FROM public.platform_settings WHERE id;
    v_shop := public.fn_website_shop(p_business_id);
    SELECT count(*), min(changed_at) + interval '365 days' INTO v_count, v_next
    FROM public.website_slug_history
    WHERE business_id = p_business_id AND changed_at > now() - interval '365 days';
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'hostname', d.hostname, 'status', d.status, 'is_primary', d.is_primary,
               'hostname_status', d.hostname_status, 'ssl_status', d.ssl_status,
               'dns_records', d.dns_records, 'last_error', d.last_error, 'checked_at', d.checked_at,
               'active_since', d.active_since, 'created_at', d.created_at)
               ORDER BY d.is_primary DESC, d.created_at), '[]'::jsonb)
    INTO v_domains FROM public.website_domains d WHERE d.business_id = p_business_id;

    RETURN jsonb_build_object(
        'slug', b.website_slug,
        'platform_domain', st.platform_domain,
        'address', CASE WHEN b.website_slug IS NOT NULL AND st.platform_domain IS NOT NULL
                        THEN b.website_slug || '.' || st.platform_domain END,
        'home', public.fn_website_home_host(p_business_id),
        'prefer_subdomain', b.website_prefer_subdomain,
        'open', (v_shop->>'open')::boolean,
        'orders_open', (v_shop->>'orders_open')::boolean,
        'changes_left', CASE WHEN b.website_slug IS NULL THEN NULL ELSE greatest(0, 2 - v_count) END,
        'next_change_at', CASE WHEN v_count >= 2 THEN v_next END,
        'old_names', COALESCE((SELECT jsonb_agg(jsonb_build_object('slug', h.old_slug, 'until', h.redirect_until)
                                                ORDER BY h.changed_at DESC)
                               FROM public.website_slug_history h
                               WHERE h.business_id = p_business_id AND h.redirect_until > now()), '[]'::jsonb),
        'own_domain_allowed', (v_shop->>'own_domain')::boolean,
        'domain_target', COALESCE(st.custom_domain_target,
                                  CASE WHEN st.platform_domain IS NOT NULL THEN 'customers.' || st.platform_domain END),
        'max_domains', 5,
        'domains', v_domains,
        'domain', CASE WHEN jsonb_array_length(v_domains) > 0 THEN v_domains->0 END,
        'indexnow_key', b.indexnow_key,
        'email_domain', (SELECT jsonb_build_object('domain', e.domain, 'status', e.status, 'records', e.records,
                                                   'last_error', e.last_error, 'checked_at', e.checked_at,
                                                   'verified_at', e.verified_at)
                         FROM public.business_email_domains e WHERE e.business_id = p_business_id));
END;
$$;

-- ============================================================================================
-- 3. Search engines
-- ============================================================================================
-- A shop's SEO settings (website_settings.seo, part of the draft/publish document).
--   title, description, shareImage       home page (20261206002)
--   socialTitle, socialDescription       when the link is shared (else title/description)
--   keywords                             a note for whoever writes the text; never sent as a tag
--   hideFromSearch                       ask search engines not to list the shop at all
--   listInDirectory                      yes to being listed in the platform's shop directory
--   googleVerification, bingVerification the codes Search Console / Bing Webmaster Tools give
--   pages                                {"/about": {title, description}, ...} per public page
CREATE OR REPLACE FUNCTION public.fn_valid_seo(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT p IS NULL OR jsonb_typeof(p) = 'null' OR (
        jsonb_typeof(p) = 'object'
        AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN (
            'title', 'description', 'shareImage', 'socialTitle', 'socialDescription', 'keywords',
            'hideFromSearch', 'listInDirectory', 'googleVerification', 'bingVerification', 'pages'))
        AND (NOT p ? 'title' OR (jsonb_typeof(p->'title') = 'string' AND length(p->>'title') <= 70))
        AND (NOT p ? 'description' OR (jsonb_typeof(p->'description') = 'string' AND length(p->>'description') <= 170))
        AND (NOT p ? 'shareImage' OR (jsonb_typeof(p->'shareImage') = 'string'
             AND p->>'shareImage' ~ '^https://[^\s<>"]+$' AND length(p->>'shareImage') <= 1000))
        AND (NOT p ? 'socialTitle' OR (jsonb_typeof(p->'socialTitle') = 'string' AND length(p->>'socialTitle') <= 70))
        AND (NOT p ? 'socialDescription' OR (jsonb_typeof(p->'socialDescription') = 'string' AND length(p->>'socialDescription') <= 200))
        AND (NOT p ? 'keywords' OR (jsonb_typeof(p->'keywords') = 'string' AND length(p->>'keywords') <= 300))
        AND (NOT p ? 'hideFromSearch' OR jsonb_typeof(p->'hideFromSearch') = 'boolean')
        AND (NOT p ? 'listInDirectory' OR jsonb_typeof(p->'listInDirectory') = 'boolean')
        AND (NOT p ? 'googleVerification' OR (jsonb_typeof(p->'googleVerification') = 'string'
             AND p->>'googleVerification' ~ '^[A-Za-z0-9_-]{10,100}$'))
        AND (NOT p ? 'bingVerification' OR (jsonb_typeof(p->'bingVerification') = 'string'
             AND p->>'bingVerification' ~ '^[A-Fa-f0-9]{32}$'))
        AND (NOT p ? 'pages' OR (
            jsonb_typeof(p->'pages') = 'object'
            AND (SELECT count(*) FROM jsonb_object_keys(p->'pages')) <= 300
            AND NOT EXISTS (
                SELECT 1 FROM jsonb_each(p->'pages') e
                WHERE e.key !~ '^/([a-z0-9][a-z0-9_-]*(/[a-z0-9][a-z0-9_-]*){0,2})?$' OR length(e.key) > 160
                   OR jsonb_typeof(e.value) <> 'object'
                   OR EXISTS (SELECT 1 FROM jsonb_object_keys(e.value) k WHERE k NOT IN ('title', 'description'))
                   OR (e.value ? 'title' AND (jsonb_typeof(e.value->'title') <> 'string' OR length(e.value->>'title') > 70))
                   OR (e.value ? 'description' AND (jsonb_typeof(e.value->'description') <> 'string'
                                                    OR length(e.value->>'description') > 170))))));
$$;
GRANT EXECUTE ON FUNCTION public.fn_valid_seo(jsonb) TO authenticated, service_role;

-- What each search engine has been told about each address of a shop. Set by the shop (from
-- what Search Console or Bing shows them) or by the website-domain function (IndexNow).
CREATE TABLE IF NOT EXISTS public.website_search_status (
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    hostname text NOT NULL,
    engine text NOT NULL CHECK (engine IN ('google', 'bing', 'indexnow')),
    status text NOT NULL DEFAULT 'not_submitted'
        CHECK (status IN ('not_submitted', 'submitted', 'discovered', 'crawled', 'indexed', 'excluded', 'error')),
    detail text CHECK (length(detail) <= 500),
    urls integer CHECK (urls >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid,
    PRIMARY KEY (business_id, hostname, engine)
);
ALTER TABLE public.website_search_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_website_search_status_select ON public.website_search_status;
CREATE POLICY pol_website_search_status_select ON public.website_search_status FOR SELECT TO authenticated
    USING ((SELECT public.is_owner_or_admin(business_id)));
REVOKE ALL ON public.website_search_status FROM anon, authenticated;
GRANT SELECT ON public.website_search_status TO authenticated;
GRANT ALL ON public.website_search_status TO service_role;
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.website_search_status;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.website_search_status
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- The shop records what Google or Bing shows it. Only for the shop's own addresses.
CREATE OR REPLACE FUNCTION public.website_search_status_set(p_business_id uuid, p_hostname text, p_engine text,
                                                           p_status text, p_detail text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_host text := public.fn_clean_hostname(p_hostname);
    st public.platform_settings;
    b public.businesses;
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change this.';
    END IF;
    IF p_engine NOT IN ('google', 'bing') THEN
        RAISE EXCEPTION 'Choose Google or Bing.';
    END IF;
    SELECT * INTO st FROM public.platform_settings WHERE id;
    SELECT * INTO b FROM public.businesses WHERE id = p_business_id;
    IF v_host IS NULL OR NOT (
        v_host = b.website_slug || '.' || st.platform_domain
        OR EXISTS (SELECT 1 FROM public.website_domains d WHERE d.business_id = p_business_id AND d.hostname = v_host)) THEN
        RAISE EXCEPTION 'That is not one of this shop''s addresses.';
    END IF;
    INSERT INTO public.website_search_status (business_id, hostname, engine, status, detail, updated_by)
    VALUES (p_business_id, v_host, p_engine, p_status, NULLIF(left(trim(COALESCE(p_detail, '')), 500), ''), auth.uid())
    ON CONFLICT (business_id, hostname, engine) DO UPDATE
        SET status = EXCLUDED.status, detail = EXCLUDED.detail, updated_at = now(), updated_by = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.website_search_status_set(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.website_search_status_set(uuid, text, text, text, text) TO authenticated, service_role;

-- ============================================================================================
-- 4. The shop directory on the platform address (opt-in only)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.get_public_directory()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE WHEN NOT st.directory_enabled THEN '[]'::jsonb ELSE COALESCE((
        SELECT jsonb_agg(x ORDER BY x->>'name') FROM (
            SELECT jsonb_strip_nulls(jsonb_build_object(
                'name', b.name,
                'url', 'https://' || public.fn_website_home_host(b.id),
                'industry', public.fn_website_brand_public(b.id)->>'industry',
                'tagline', NULLIF(trim(public.fn_website_brand_public(b.id)->>'tagline'), ''),
                'town', NULLIF(trim(split_part(COALESCE(b.address, ''), ',', -1)), ''))) x
            FROM public.businesses b
            JOIN public.website_settings ws ON ws.business_id = b.id
            WHERE b.deleted_at IS NULL AND b.website_slug IS NOT NULL
              AND COALESCE((ws.seo->>'listInDirectory')::boolean, false)
              AND NOT COALESCE((ws.seo->>'hideFromSearch')::boolean, false)
              AND (public.fn_website_shop(b.id)->>'open')::boolean
            LIMIT 1000) y), '[]'::jsonb) END
    FROM public.platform_settings st WHERE st.id;
$$;
REVOKE ALL ON FUNCTION public.get_public_directory() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_directory() TO anon, authenticated, service_role;

-- ============================================================================================
-- 5. Branded email: the business's own sending domain (Resend)
-- ============================================================================================
CREATE TABLE IF NOT EXISTS public.business_email_domains (
    business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
    domain text NOT NULL UNIQUE CHECK (public.fn_clean_hostname(domain) = domain),
    resend_id text UNIQUE,
    -- Resend's words: not_started, pending, verified, partially_verified, failed, temporary_failure.
    status text NOT NULL DEFAULT 'not_started',
    -- [{record, type, name, value, priority?, status}] exactly as Resend gives them.
    records jsonb NOT NULL DEFAULT '[]'::jsonb,
    last_error text,
    checked_at timestamptz,
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid
);
ALTER TABLE public.business_email_domains ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_business_email_domains_select ON public.business_email_domains;
CREATE POLICY pol_business_email_domains_select ON public.business_email_domains FOR SELECT TO authenticated
    USING ((SELECT public.is_owner_or_admin(business_id)));
REVOKE ALL ON public.business_email_domains FROM anon, authenticated;
GRANT SELECT ON public.business_email_domains TO authenticated;
GRANT ALL ON public.business_email_domains TO service_role;
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.business_email_domains;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.business_email_domains
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- Step 1 of branded email (the email-domain function then registers it with Resend).
-- Returns {domain, resend_id (already registered), old_resend_ids (to remove at Resend)}.
CREATE OR REPLACE FUNCTION public.email_domain_start(p_business_id uuid, p_domain text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_domain text := public.fn_clean_hostname(p_domain);
    v_row public.business_email_domains;
    v_old text;
    v_mine text;
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change the email domain.';
    END IF;
    IF NOT public.has_module(p_business_id, 'own_domain') THEN
        RAISE EXCEPTION 'Sending email from your own domain comes with your own web address (Pro Plus, or an add-on to Pro).'
            USING HINT = 'plan_module';
    END IF;
    IF v_domain IS NULL THEN
        RAISE EXCEPTION 'That is not a domain. Type it like example.co.ke';
    END IF;
    IF public.fn_is_platform_host(v_domain) THEN
        RAISE EXCEPTION 'That domain belongs to the platform. Use your own domain.';
    END IF;
    SELECT * INTO v_row FROM public.business_email_domains WHERE domain = v_domain;
    IF FOUND AND v_row.business_id = p_business_id THEN
        RETURN jsonb_build_object('domain', v_domain, 'resend_id', v_row.resend_id, 'old_resend_ids', '[]'::jsonb);
    END IF;
    IF FOUND THEN
        IF v_row.status = 'verified' OR v_row.created_at > now() - interval '14 days' THEN
            RAISE EXCEPTION 'That domain is already used by another business.';
        END IF;
        DELETE FROM public.business_email_domains WHERE domain = v_domain RETURNING resend_id INTO v_old;
    END IF;
    -- One sending domain per business: a new one replaces the old.
    DELETE FROM public.business_email_domains WHERE business_id = p_business_id RETURNING resend_id INTO v_mine;
    INSERT INTO public.business_email_domains (business_id, domain, created_by) VALUES (p_business_id, v_domain, auth.uid());
    -- Every Resend id to remove there (each one left behind uses up a domain on the plan).
    RETURN jsonb_build_object('domain', v_domain, 'resend_id', NULL,
        'old_resend_ids', to_jsonb(array_remove(ARRAY[v_old, v_mine], NULL)));
END;
$$;
REVOKE ALL ON FUNCTION public.email_domain_start(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_domain_start(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.email_domain_remove(p_business_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id text;
BEGIN
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can change the email domain.';
    END IF;
    DELETE FROM public.business_email_domains WHERE business_id = p_business_id RETURNING resend_id INTO v_id;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.email_domain_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_domain_remove(uuid) TO authenticated, service_role;

-- Resend's domain report (email-webhook, domain.updated / domain.deleted). Service key only.
CREATE OR REPLACE FUNCTION public.fn_email_domain_event(p_resend_id text, p_status text, p_records jsonb)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.business_email_domains SET
        status = COALESCE(NULLIF(left(p_status, 40), ''), status),
        records = CASE WHEN jsonb_typeof(p_records) = 'array' THEN p_records ELSE records END,
        verified_at = CASE WHEN p_status = 'verified' THEN COALESCE(verified_at, now()) ELSE NULL END,
        last_error = CASE WHEN p_status IN ('failed', 'temporary_failure')
                          THEN 'Resend could not find the DNS records yet.' ELSE NULL END,
        checked_at = now()
    WHERE resend_id = p_resend_id;
    RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_domain_event(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_domain_event(text, text, jsonb) TO service_role;

-- 20261223002's fn_email_shop plus the business's verified sending domain. Mail comes from it
-- only while Resend says it is verified; never from another business's domain.
CREATE OR REPLACE FUNCTION public.fn_email_shop(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'id', b.id,
        'name', b.name,
        'color', b.primary_color,
        'email', NULLIF(trim(b.contact_email), ''),
        'phone', NULLIF(trim(b.contact_phone), ''),
        'address', NULLIF(trim(b.address), ''),
        'host', public.fn_website_home_host(b.id),
        'slug', b.website_slug,
        'logo', CASE WHEN COALESCE(s.show_logo, true) AND b.logo_url ~ '^https://' THEN b.logo_url END,
        'senderName', NULLIF(trim(s.sender_name), ''),
        'replyTo', COALESCE(NULLIF(trim(s.reply_to), ''), NULLIF(trim(b.contact_email), '')),
        'footerNote', NULLIF(trim(s.footer_note), ''),
        'inboxKey', CASE WHEN COALESCE(s.inbox_replies, true)
                          AND (SELECT NULLIF(trim(ps.email_inbound_domain), '') FROM public.platform_settings ps LIMIT 1) IS NOT NULL
                         THEN b.email_inbox_key END,
        'sendingDomain', (SELECT e.domain FROM public.business_email_domains e
                          WHERE e.business_id = b.id AND e.status = 'verified'
                            AND public.has_module(b.id, 'own_domain')),
        'poweredBy', COALESCE((SELECT pl.show_powered_by FROM public.tenant_subscriptions ts
                               JOIN public.plans pl ON pl.code = ts.plan_code
                               WHERE ts.tenant_id = b.tenant_id), true)))
    FROM public.businesses b
    LEFT JOIN public.business_email_settings s ON s.business_id = b.id
    WHERE b.id = p_business_id;
$$;

-- The nightly check (website-domain, recheck_all) now also asks Resend about sending domains.
CREATE OR REPLACE FUNCTION public.website_domains_recheck()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.website_domains WHERE cf_hostname_id IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM public.business_email_domains WHERE resend_id IS NOT NULL) THEN
        RETURN;
    END IF;
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'website_domains_recheck: Vault secrets project_url and service_role_key are not set; addresses not checked.';
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/website-domain',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
        body := jsonb_build_object('action', 'recheck_all'),
        timeout_milliseconds := 60000);
END;
$$;
REVOKE ALL ON FUNCTION public.website_domains_recheck() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.website_domains_recheck() TO service_role;
