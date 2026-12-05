-- ============================================================================================
-- 20261231001_company_website
-- Spec: docs/superpowers/specs/2026-12-05-companies-branches-website-design.md (sections 3, 5)
--
-- One website per company. The main branch's website name and own addresses are the company's.
-- A branch's own website name stays only as its store key (the branch picker, ?store=<key>):
-- its old address sends visitors to the company address with that branch picked, and only the
-- main branch can hold an own domain. Points are shown per branch plus a total, and a saved
-- delivery area can never belong to another branch.
--
-- Reverse: restore fn_website_home_host, resolve_website_host, website_address_info,
-- get_public_directory, get_public_storefront, fn_website_domain_rules, website_domain_start,
-- website_domain_set_primary, get_my_rewards from 20261226001 / 20261121001 / 20261120001;
-- DROP FUNCTION fn_company_main, fn_company_shop_branch, fn_company_stores,
-- fn_company_redirect; DROP TRIGGER trg_account_zone_branch ON customer_accounts and
-- trg_account_store_zone_branch ON customer_account_stores.
-- ============================================================================================

CREATE OR REPLACE FUNCTION public.fn_company_main(p_business_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE((SELECT m.id FROM public.businesses b
                     JOIN public.businesses m ON m.tenant_id = b.tenant_id AND m.is_main AND m.deleted_at IS NULL
                     WHERE b.id = p_business_id), p_business_id);
$$;
REVOKE ALL ON FUNCTION public.fn_company_main(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_company_main(uuid) TO service_role;

-- The branch the company address serves: the main branch when its shop is on, else the first
-- branch (by name) with a website name. NULL when none can serve.
CREATE OR REPLACE FUNCTION public.fn_company_shop_branch(p_business_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    WITH m AS (SELECT public.fn_company_main(p_business_id) AS id)
    SELECT x.id FROM public.businesses x, m
    WHERE x.deleted_at IS NULL AND x.website_slug IS NOT NULL
      AND (x.id = m.id OR (x.tenant_id IS NOT NULL AND x.tenant_id = (SELECT tenant_id FROM public.businesses WHERE id = m.id)))
      AND (public.fn_website_shop(x.id)->>'open')::boolean
    ORDER BY (x.id = m.id) DESC, x.name
    LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_company_shop_branch(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_company_shop_branch(uuid) TO service_role;

-- The branch picker list: the company's branches with a website name and the shop on.
CREATE OR REPLACE FUNCTION public.fn_company_stores(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'slug', x.website_slug, 'name', x.name, 'address', x.address,
        'phone', NULLIF(x.contact_phone, ''), 'logoUrl', x.logo_url,
        'openingHours', NULLIF(trim(xs.opening_hours), ''), 'isMain', x.is_main
    ) ORDER BY x.is_main DESC, x.name), '[]'::jsonb)
    FROM public.businesses x
    LEFT JOIN public.website_settings xs ON xs.business_id = x.id
    WHERE x.deleted_at IS NULL AND NULLIF(trim(COALESCE(x.website_slug, '')), '') IS NOT NULL
      AND (x.id = p_business_id OR public.fn_branches_share_owner(p_business_id, x.id))
      AND (public.fn_website_shop(x.id)->>'open')::boolean;
$$;
REVOKE ALL ON FUNCTION public.fn_company_stores(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_company_stores(uuid) TO service_role;

-- The company's home address (own domain when working, else main's subdomain).
CREATE OR REPLACE FUNCTION public.fn_website_home_host(p_business_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        (SELECT d.hostname FROM public.website_domains d
         WHERE d.business_id = b.id AND d.is_primary AND d.status = 'active'
           AND public.has_module(b.id, 'own_domain')),
        CASE WHEN s.platform_domain IS NOT NULL AND COALESCE(b.website_slug, bs.website_slug) IS NOT NULL
             THEN COALESCE(b.website_slug, bs.website_slug) || '.' || s.platform_domain END)
    FROM public.businesses b CROSS JOIN public.platform_settings s
    LEFT JOIN public.businesses bs ON bs.id = public.fn_company_shop_branch(b.id)
    WHERE b.id = public.fn_company_main(p_business_id) AND s.id;
$$;
REVOKE ALL ON FUNCTION public.fn_website_home_host(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_website_home_host(uuid) TO service_role;

-- Where a branch's old address goes: the company home with the branch picked.
CREATE OR REPLACE FUNCTION public.fn_company_redirect(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT CASE WHEN h IS NULL THEN NULL ELSE jsonb_strip_nulls(jsonb_build_object(
        'kind', 'redirect', 'host', h,
        'store', CASE WHEN NOT b.is_main THEN b.website_slug END)) END
    FROM public.businesses b, LATERAL (SELECT public.fn_website_home_host(b.id) AS h) q
    WHERE b.id = p_business_id;
$$;
REVOKE ALL ON FUNCTION public.fn_company_redirect(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_company_redirect(uuid) TO service_role;

-- Only the main branch holds the company's addresses.
CREATE OR REPLACE FUNCTION public.fn_website_domain_rules()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT COALESCE((SELECT is_main FROM public.businesses WHERE id = NEW.business_id), false) THEN
        RAISE EXCEPTION 'Only the main branch holds the company''s web addresses.';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF (SELECT count(*) FROM public.website_domains WHERE business_id = NEW.business_id) >= 5 THEN
            RAISE EXCEPTION 'A shop can have up to 5 own addresses. Remove one first.';
        END IF;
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

-- Back-fill: addresses on a non-main branch move to the company's main branch.
DO $$
DECLARE r record; v_main uuid;
BEGIN
    FOR r IN SELECT d.id, d.business_id, d.hostname FROM public.website_domains d
             JOIN public.businesses b ON b.id = d.business_id WHERE NOT b.is_main LOOP
        v_main := public.fn_company_main(r.business_id);
        IF v_main = r.business_id OR (SELECT count(*) FROM public.website_domains WHERE business_id = v_main) >= 5 THEN
            RAISE NOTICE 'Address % stays on a non-main branch; move it by hand.', r.hostname;
        ELSE
            UPDATE public.website_domains SET business_id = v_main, is_primary = false WHERE id = r.id;
        END IF;
    END LOOP;
END $$;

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
    IF NOT (SELECT is_main FROM public.businesses WHERE id = p_business_id) THEN
        RAISE EXCEPTION 'Only the main branch holds the company''s web addresses.';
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
    IF NOT (SELECT is_main FROM public.businesses WHERE id = p_business_id) THEN
        RAISE EXCEPTION 'Only the main branch holds the company''s web addresses.';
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
            WHERE b.deleted_at IS NULL AND b.is_main AND public.fn_company_shop_branch(b.id) IS NOT NULL
              AND COALESCE((ws.seo->>'listInDirectory')::boolean, false)
              AND NOT COALESCE((ws.seo->>'hideFromSearch')::boolean, false)
                          LIMIT 1000) y), '[]'::jsonb) END
    FROM public.platform_settings st WHERE st.id;
$$;
REVOKE ALL ON FUNCTION public.get_public_directory() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_directory() TO anon, authenticated, service_role;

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
        'is_main', b.is_main,
        'company_home', public.fn_website_home_host(p_business_id),
        'store_key', b.website_slug,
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
            IF v_id IS NOT NULL AND (public.fn_website_shop(v_id)->>'open')::boolean
               AND public.fn_company_redirect(v_id) IS NOT NULL THEN
                RETURN public.fn_company_redirect(v_id);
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
    IF NOT (v_shop->>'open')::boolean THEN
        RETURN jsonb_build_object('kind', 'closed', 'name', v_name);
    END IF;
    -- A branch's own address is only a store key: the company home, with that branch picked.
    IF NOT (SELECT is_main FROM public.businesses WHERE id = v_id)
       AND public.fn_company_main(v_id) <> v_id THEN
        RETURN COALESCE(public.fn_company_redirect(v_id), jsonb_build_object('kind', 'closed', 'name', v_name));
    END IF;
    -- The company address serves the main branch, or the first branch with its shop on.
    v_id := public.fn_company_shop_branch(v_id);
    IF v_id IS NULL THEN
        RETURN jsonb_build_object('kind', 'closed', 'name', v_name);
    END IF;
    SELECT b.website_slug INTO v_slug FROM public.businesses b WHERE b.id = v_id;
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

CREATE OR REPLACE FUNCTION public.get_public_storefront(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_id uuid;
    v_shop jsonb;
    v_data jsonb;
    s public.website_settings;
    st public.platform_settings;
BEGIN
    SELECT b.id INTO v_id FROM public.businesses b
    WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    v_shop := public.fn_website_shop(v_id);
    IF NOT (v_shop->>'open')::boolean THEN
        RETURN NULL;
    END IF;
    v_data := public.fn_public_storefront_data(lower(trim(p_slug)));
    IF v_data IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO s FROM public.website_settings WHERE business_id = v_id;
    SELECT * INTO st FROM public.platform_settings WHERE id;
    RETURN v_data || jsonb_strip_nulls(jsonb_build_object(
        'home', s.home,
        'navigation', s.navigation,
        'seo', s.seo)) || jsonb_build_object(
        'stores', public.fn_company_stores(v_id),
        'brand', public.fn_website_brand_public(v_id),
        'site', jsonb_build_object(
            'ordersOpen', (v_shop->>'orders_open')::boolean,
            'poweredBy', (v_shop->>'powered_by')::boolean,
            'platformName', st.platform_name,
            'platformUrl', CASE WHEN st.platform_domain IS NOT NULL THEN 'https://' || st.platform_domain END,
            'host', public.fn_website_home_host(v_id)));
END;
$function$;

-- ============================================================================================
-- Points: this branch's, each branch's, and the total (a shopper spends only this branch's).
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.get_my_rewards() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'points', c.loyalty_points,
        'tier', c.tier,
        'wallet', c.wallet_balance,
        'debt', c.debt_balance,
        'pointValue', public.fn_point_value(c.business_id, c.tier),
        'minRedeem', COALESCE(s.min_redeem_points, 100),
        'enabled', COALESCE(s.points_enabled, TRUE),
        'branches', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', x.name, 'slug', x.website_slug,
                                                'points', k.loyalty_points, 'current', k.id = c.id)
                             ORDER BY x.is_main DESC, x.name)
            FROM (SELECT DISTINCT st.customer_id FROM public.customer_account_stores st WHERE st.account_id = a.id
                  UNION SELECT a.customer_id) l
            JOIN public.customers k ON k.id = l.customer_id AND k.deleted_at IS NULL
            JOIN public.businesses x ON x.id = k.business_id AND x.deleted_at IS NULL
            WHERE x.tenant_id IS NOT DISTINCT FROM (SELECT b.tenant_id FROM public.businesses b WHERE b.id = c.business_id)
        ), '[]'::jsonb),
        'totalPoints', COALESCE((
            SELECT sum(k.loyalty_points)
            FROM (SELECT DISTINCT st.customer_id FROM public.customer_account_stores st WHERE st.account_id = a.id
                  UNION SELECT a.customer_id) l
            JOIN public.customers k ON k.id = l.customer_id AND k.deleted_at IS NULL
            JOIN public.businesses x ON x.id = k.business_id AND x.deleted_at IS NULL
            WHERE x.tenant_id IS NOT DISTINCT FROM (SELECT b.tenant_id FROM public.businesses b WHERE b.id = c.business_id)
        ), 0)
    )
    FROM public.customer_accounts a
    JOIN public.customers c ON c.id = a.customer_id
    LEFT JOIN public.loyalty_settings s ON s.business_id = c.business_id
    WHERE a.id = auth.uid();
$$;

-- ============================================================================================
-- A saved delivery area always belongs to the branch the row is for.
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_account_zone_branch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.delivery_zone_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.delivery_zones z WHERE z.id = NEW.delivery_zone_id AND z.business_id = NEW.business_id) THEN
        NEW.delivery_zone_id := NULL;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_account_zone_branch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_account_zone_branch ON public.customer_accounts;
CREATE TRIGGER trg_account_zone_branch BEFORE INSERT OR UPDATE OF delivery_zone_id, business_id ON public.customer_accounts
    FOR EACH ROW EXECUTE FUNCTION public.fn_account_zone_branch();
DROP TRIGGER IF EXISTS trg_account_store_zone_branch ON public.customer_account_stores;
CREATE TRIGGER trg_account_store_zone_branch BEFORE INSERT OR UPDATE OF delivery_zone_id, business_id ON public.customer_account_stores
    FOR EACH ROW EXECUTE FUNCTION public.fn_account_zone_branch();
-- Clear any that are already wrong.
UPDATE public.customer_accounts a SET delivery_zone_id = NULL WHERE a.delivery_zone_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.delivery_zones z WHERE z.id = a.delivery_zone_id AND z.business_id = a.business_id);
UPDATE public.customer_account_stores a SET delivery_zone_id = NULL WHERE a.delivery_zone_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.delivery_zones z WHERE z.id = a.delivery_zone_id AND z.business_id = a.business_id);
