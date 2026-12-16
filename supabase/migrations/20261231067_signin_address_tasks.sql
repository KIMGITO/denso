-- Google sign-in needs every shop website address listed by hand: in Google Cloud (Authorised
-- JavaScript origins of the Web client) and in Supabase (Authentication > URL Configuration).
-- Google has no way for the app to do it. So the database keeps a to-do list for the platform
-- admin: when a company's website address appears, changes, or goes away (address renamed, own
-- domain connected or removed, company deleted), a task says which address to add or remove.
--
-- * Console > Approvals > Google sign-in lists the open tasks; the admin makes the change and
--   presses Done (platform_signin_address_done).
-- * The watchdog sends them to Telegram (check 'signin:addresses'), again every realert period
--   while any is open, and "fixed" once all are done.
-- * The shop owner sees "Google sign-in on <address> will work within 12 hours, once the admin
--   approves the change" while an add task for their address is open (website_signin_status).
--
-- Addresses of a company: its platform address (<slug>.<platform domain>) and its active own
-- domains, read from the main branch. Kept per company in platform_signin_hosts so a change can be
-- compared with what was there before.

CREATE TABLE IF NOT EXISTS public.platform_signin_hosts (
    company_key uuid PRIMARY KEY,           -- the tenant id, or the business id of a one-shop company
    hosts text[] NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_signin_hosts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_signin_hosts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.platform_signin_hosts TO service_role;

CREATE TABLE IF NOT EXISTS public.platform_signin_addresses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_key uuid NOT NULL,
    business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
    company_name text NOT NULL,
    host text NOT NULL,
    action text NOT NULL CHECK (action IN ('add', 'remove')),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    done_at timestamptz,
    done_by uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_signin_addresses_open
    ON public.platform_signin_addresses (host, action) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS platform_signin_addresses_company
    ON public.platform_signin_addresses (company_key) WHERE done_at IS NULL;
ALTER TABLE public.platform_signin_addresses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_signin_addresses_admin ON public.platform_signin_addresses;
CREATE POLICY pol_signin_addresses_admin ON public.platform_signin_addresses
    FOR SELECT TO authenticated USING ((SELECT public.is_platform_admin()));
REVOKE ALL ON public.platform_signin_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_signin_addresses TO authenticated;
GRANT ALL ON public.platform_signin_addresses TO service_role;

-- The company a business belongs to, as tracked here.
CREATE OR REPLACE FUNCTION public.fn_signin_company_key(p_business_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE((SELECT tenant_id FROM public.businesses WHERE id = p_business_id), p_business_id);
$$;

-- The website addresses a company has now (none once it is deleted).
CREATE OR REPLACE FUNCTION public.fn_signin_company_hosts(p_company_key uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    WITH m AS (
        SELECT b.* FROM public.businesses b
        WHERE b.deleted_at IS NULL AND (b.tenant_id = p_company_key OR (b.tenant_id IS NULL AND b.id = p_company_key))
        ORDER BY b.is_main DESC, b.created_at
        LIMIT 1
    ), slug AS (
        SELECT COALESCE(m.website_slug,
            (SELECT x.website_slug FROM public.businesses x
             WHERE x.tenant_id = m.tenant_id AND x.deleted_at IS NULL AND x.website_slug IS NOT NULL
             ORDER BY x.name LIMIT 1)) AS s
        FROM m
    )
    SELECT COALESCE(array_agg(DISTINCT h ORDER BY h) FILTER (WHERE h IS NOT NULL), '{}')
    FROM (
        SELECT slug.s || '.' || st.platform_domain AS h
        FROM slug CROSS JOIN public.platform_settings st
        WHERE st.id AND st.platform_domain IS NOT NULL AND slug.s IS NOT NULL
        UNION ALL
        SELECT d.hostname FROM public.website_domains d JOIN m ON d.business_id = m.id
        WHERE d.status = 'active'
    ) q;
$$;

-- Compares a company's addresses with the last ones seen and writes the tasks for the difference.
-- An add still open for an address that goes away is simply closed (nothing to undo), and so is a
-- remove still open for an address that comes back.
CREATE OR REPLACE FUNCTION public.fn_signin_sync(p_company_key uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_old text[];
    v_new text[] := public.fn_signin_company_hosts(p_company_key);
    v_business uuid;
    v_name text;
    h text;
BEGIN
    IF p_company_key IS NULL THEN
        RETURN;
    END IF;
    SELECT hosts INTO v_old FROM public.platform_signin_hosts WHERE company_key = p_company_key;
    v_old := COALESCE(v_old, '{}');
    IF v_old = v_new THEN
        RETURN;
    END IF;

    SELECT b.id, COALESCE(t.name, b.name) INTO v_business, v_name
    FROM public.businesses b LEFT JOIN public.tenants t ON t.id = b.tenant_id
    WHERE b.tenant_id = p_company_key OR b.id = p_company_key
    ORDER BY (b.deleted_at IS NULL) DESC, b.is_main DESC, b.created_at
    LIMIT 1;

    FOREACH h IN ARRAY v_old LOOP
        CONTINUE WHEN h = ANY (v_new);
        DELETE FROM public.platform_signin_addresses WHERE host = h AND action = 'add' AND done_at IS NULL;
        IF NOT FOUND THEN
            INSERT INTO public.platform_signin_addresses (company_key, business_id, company_name, host, action, reason)
            VALUES (p_company_key, v_business, COALESCE(v_name, 'A company'), h, 'remove', p_reason)
            ON CONFLICT DO NOTHING;
        END IF;
    END LOOP;
    FOREACH h IN ARRAY v_new LOOP
        CONTINUE WHEN h = ANY (v_old);
        DELETE FROM public.platform_signin_addresses WHERE host = h AND action = 'remove' AND done_at IS NULL;
        IF NOT FOUND THEN
            INSERT INTO public.platform_signin_addresses (company_key, business_id, company_name, host, action, reason)
            VALUES (p_company_key, v_business, COALESCE(v_name, 'A company'), h, 'add', p_reason)
            ON CONFLICT DO NOTHING;
        END IF;
    END LOOP;

    INSERT INTO public.platform_signin_hosts (company_key, hosts, updated_at)
    VALUES (p_company_key, v_new, now())
    ON CONFLICT (company_key) DO UPDATE SET hosts = EXCLUDED.hosts, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.fn_signin_company_key(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_signin_company_hosts(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_signin_sync(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_signin_company_key(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_signin_company_hosts(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_signin_sync(uuid, text) TO service_role;

-- Never blocks the change that set it off: a failure here is only a warning.
CREATE OR REPLACE FUNCTION public.fn_signin_on_business() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    BEGIN
        IF TG_OP = 'DELETE' THEN
            PERFORM public.fn_signin_sync(COALESCE(OLD.tenant_id, OLD.id), 'Company deleted');
        ELSE
            PERFORM public.fn_signin_sync(COALESCE(NEW.tenant_id, NEW.id), CASE
                WHEN TG_OP = 'INSERT' THEN 'New website address'
                WHEN NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN 'Company deleted'
                WHEN NEW.deleted_at IS NULL AND OLD.deleted_at IS NOT NULL THEN 'Company brought back'
                ELSE 'Website address changed' END);
            IF TG_OP = 'UPDATE' AND OLD.tenant_id IS DISTINCT FROM NEW.tenant_id THEN
                PERFORM public.fn_signin_sync(COALESCE(OLD.tenant_id, OLD.id), 'Branch moved to another company');
            END IF;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_signin_on_business: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_signin_on_domain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    BEGIN
        PERFORM public.fn_signin_sync(public.fn_signin_company_key(COALESCE(NEW.business_id, OLD.business_id)),
            CASE WHEN TG_OP = 'DELETE' THEN 'Own domain removed' ELSE 'Own domain connected or changed' END);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_signin_on_domain: %', SQLERRM;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_signin_on_business() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_signin_on_domain() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_signin_business ON public.businesses;
CREATE TRIGGER trg_signin_business
    AFTER INSERT OR DELETE OR UPDATE OF website_slug, deleted_at, is_main, tenant_id ON public.businesses
    FOR EACH ROW EXECUTE FUNCTION public.fn_signin_on_business();

DROP TRIGGER IF EXISTS trg_signin_domain ON public.website_domains;
CREATE TRIGGER trg_signin_domain
    AFTER INSERT OR DELETE OR UPDATE OF hostname, status, business_id ON public.website_domains
    FOR EACH ROW EXECUTE FUNCTION public.fn_signin_on_domain();

-- ── Console: the list and Done ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.platform_signin_address_done(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can do this.';
    END IF;
    UPDATE public.platform_signin_addresses SET done_at = now(), done_by = auth.uid()
    WHERE id = p_id AND done_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That address is already done or was cancelled.';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_signin_address_done(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_signin_address_done(uuid) TO authenticated, service_role;

-- ── The shop owner: which of its addresses are waiting ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.website_signin_status(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT public.has_permission(p_business_id, 'business.update') THEN
        RAISE EXCEPTION 'You do not have permission to see this.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object('host', a.host, 'since', a.created_at) ORDER BY a.created_at)
        FROM public.platform_signin_addresses a
        WHERE a.company_key = public.fn_signin_company_key(p_business_id)
          AND a.action = 'add' AND a.done_at IS NULL), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.website_signin_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.website_signin_status(uuid) TO authenticated, service_role;

-- ── Watchdog: open tasks go to Telegram ──────────────────────────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_signin_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_signin_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_count integer;
    v_list text;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_pre_signin_checks();

    SELECT count(*), string_agg(initcap(a.action) || ' ' || a.host || ' (' || a.company_name || ', ' || lower(a.reason) || ')', '; ' ORDER BY a.created_at)
    INTO v_count, v_list
    FROM (SELECT * FROM public.platform_signin_addresses WHERE done_at IS NULL ORDER BY created_at LIMIT 10) a;
    check_key := 'signin:addresses';
    problem := NULL;
    IF v_count > 0 THEN
        SELECT count(*) INTO v_count FROM public.platform_signin_addresses WHERE done_at IS NULL;
        problem := 'Google sign-in: ' || v_count || ' website address(es) to update. ' || v_list
            || '. In Google Cloud > Credentials > Web client > Authorised JavaScript origins, and Supabase > Authentication > URL Configuration. Then Console > Approvals > Google sign-in > Done.';
    END IF;
    RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_watchdog_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_checks() TO service_role;

-- ── Start: every company's current addresses become tasks once, for the admin to confirm ─────
DO $$
DECLARE
    k uuid;
BEGIN
    FOR k IN SELECT DISTINCT COALESCE(tenant_id, id) FROM public.businesses WHERE deleted_at IS NULL LOOP
        PERFORM public.fn_signin_sync(k, 'Already live: check it is listed');
    END LOOP;
END;
$$;
