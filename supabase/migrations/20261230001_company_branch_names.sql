-- ============================================================================================
-- 20261230001_company_branch_names
-- Spec: docs/superpowers/specs/2026-12-05-companies-branches-website-design.md (sections 1, 2, 4)
--
-- A company (tenant) is named once; every branch is "company + place" ("Kaykays Westlands").
-- The first branch is the main branch. A branch may carry a different name ("Zimmerman") only
-- while it holds the paid "Own branch name" add-on (Pro and Pro Plus). The company can be
-- renamed twice a year (support any time), and one person may start several companies.
--
-- businesses.name stays the column everything reads; a trigger now sets it. A write to it from
-- the app is read as the place (or as the own name while the add-on is held), so it can never
-- carry an unrelated name.
--
-- Reverse: DROP TRIGGER trg_branch_name ON businesses; DROP TRIGGER trg_tenant_name_cascade ON
-- tenants; DROP FUNCTION rename_company, get_branch_naming, platform_set_branch_addon,
-- fn_refresh_branch_names; DROP TABLE tenant_branch_addons, tenant_name_changes; ALTER TABLE
-- businesses DROP place_label, own_name, is_main; ALTER TABLE plans DROP branch_name_addon;
-- restore request_module / platform_decide_module_request / create_business_with_owner from
-- 20261204007 / 20261121001; SELECT cron.unschedule('branch-names-refresh').
-- ============================================================================================

-- --------------------------------------------------------------------------------------------
-- 1. Columns and tables
-- --------------------------------------------------------------------------------------------
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS place_label text;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS own_name text;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS is_main boolean NOT NULL DEFAULT false;

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS branch_name_addon boolean NOT NULL DEFAULT false;
UPDATE public.plans SET branch_name_addon = true WHERE code IN ('pro', 'pro_plus');

-- Add-ons bought for one branch (not the whole company). Today: own_branch_name.
CREATE TABLE IF NOT EXISTS public.tenant_branch_addons (
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    addon text NOT NULL REFERENCES public.plan_modules(key),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    active_until timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid,
    PRIMARY KEY (business_id, addon)
);
CREATE INDEX IF NOT EXISTS tenant_branch_addons_tenant ON public.tenant_branch_addons (tenant_id);
ALTER TABLE public.tenant_branch_addons ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_tenant_branch_addons_select ON public.tenant_branch_addons;
CREATE POLICY pol_tenant_branch_addons_select ON public.tenant_branch_addons FOR SELECT TO authenticated
    USING (business_id = ANY (public.get_user_business_ids()) OR (SELECT public.is_platform_admin()));
REVOKE ALL ON public.tenant_branch_addons FROM anon, authenticated;
GRANT SELECT ON public.tenant_branch_addons TO authenticated;
GRANT ALL ON public.tenant_branch_addons TO service_role;

-- Every company rename, for the twice-a-year rule and the audit trail.
CREATE TABLE IF NOT EXISTS public.tenant_name_changes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    old_name text NOT NULL,
    new_name text NOT NULL,
    by_platform boolean NOT NULL DEFAULT false,
    changed_by uuid DEFAULT auth.uid(),
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_name_changes_tenant ON public.tenant_name_changes (tenant_id, changed_at DESC);
ALTER TABLE public.tenant_name_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_tenant_name_changes_select ON public.tenant_name_changes;
CREATE POLICY pol_tenant_name_changes_select ON public.tenant_name_changes FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.businesses b
                   WHERE b.tenant_id = tenant_name_changes.tenant_id AND b.id = ANY (public.get_user_business_ids()))
           OR (SELECT public.is_platform_admin()));
REVOKE ALL ON public.tenant_name_changes FROM anon, authenticated;
GRANT SELECT ON public.tenant_name_changes TO authenticated;
GRANT ALL ON public.tenant_name_changes TO service_role;

INSERT INTO public.plan_modules (key, name, tier, addable, sort)
VALUES ('own_branch_name', 'Own branch name', 'advanced', true, 200)
ON CONFLICT (key) DO NOTHING;

-- --------------------------------------------------------------------------------------------
-- 2. Helpers
-- --------------------------------------------------------------------------------------------
-- "Kaykays Westlands" with company "Kaykays" -> "Westlands"; "Kaykays" -> ''; else the name.
CREATE OR REPLACE FUNCTION public.fn_strip_company(p_name text, p_company text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN lower(btrim(COALESCE(p_name, ''))) = lower(btrim(COALESCE(p_company, ''))) THEN ''
        WHEN lower(left(btrim(p_name), length(btrim(p_company)) + 1)) = lower(btrim(p_company)) || ' '
            THEN btrim(substr(btrim(p_name), length(btrim(p_company)) + 2))
        ELSE btrim(COALESCE(p_name, ''))
    END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_strip_company(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_branch_display_name(p_company text, p_place text, p_own text, p_addon boolean)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_addon AND NULLIF(btrim(p_own), '') IS NOT NULL THEN btrim(p_own)
        WHEN COALESCE(btrim(p_place), '') = '' THEN btrim(p_company)
        ELSE btrim(p_company) || ' ' || btrim(p_place)
    END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_branch_display_name(text, text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_branch_addon_active(p_business_id uuid, p_addon text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.tenant_branch_addons a
                   WHERE a.business_id = p_business_id AND a.addon = p_addon AND a.active_until > now());
$$;
REVOKE ALL ON FUNCTION public.fn_branch_addon_active(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_branch_addon_active(uuid, text) TO authenticated, service_role;

-- What the name trigger needs to see past row security.
CREATE OR REPLACE FUNCTION public.fn_branch_name_facts(p_tenant uuid, p_self uuid, p_place text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'company', (SELECT t.name FROM public.tenants t WHERE t.id = p_tenant),
        'has_main', EXISTS (SELECT 1 FROM public.businesses b
                            WHERE b.tenant_id = p_tenant AND b.id <> p_self AND b.is_main AND b.deleted_at IS NULL),
        'open_others', (SELECT count(*) FROM public.businesses b
                        WHERE b.tenant_id = p_tenant AND b.id <> p_self AND b.deleted_at IS NULL),
        'place_taken', COALESCE(btrim(p_place), '') <> '' AND EXISTS (
            SELECT 1 FROM public.businesses b
            WHERE b.tenant_id = p_tenant AND b.id <> p_self AND b.deleted_at IS NULL
              AND lower(btrim(COALESCE(b.place_label, ''))) = lower(btrim(p_place))),
        'addon', public.fn_branch_addon_active(p_self, 'own_branch_name'));
$$;
REVOKE ALL ON FUNCTION public.fn_branch_name_facts(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_branch_name_facts(uuid, uuid, text) TO authenticated, service_role;

-- --------------------------------------------------------------------------------------------
-- 3. Back-fill: oldest open branch is main, company name = main branch's name, place = the
--    rest of each branch's name (or the whole old name).
-- --------------------------------------------------------------------------------------------
UPDATE public.businesses b SET is_main = true
WHERE b.deleted_at IS NULL AND b.tenant_id IS NOT NULL AND NOT b.is_main
  AND b.id = (SELECT x.id FROM public.businesses x
              WHERE x.tenant_id = b.tenant_id AND x.deleted_at IS NULL
              ORDER BY x.created_at, x.id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM public.businesses y
                  WHERE y.tenant_id = b.tenant_id AND y.is_main AND y.deleted_at IS NULL);

DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT t.id, b.name FROM public.tenants t
             JOIN public.businesses b ON b.tenant_id = t.id AND b.is_main AND b.deleted_at IS NULL
             WHERE t.name IS DISTINCT FROM b.name LOOP
        BEGIN
            UPDATE public.tenants SET name = r.name, updated_at = now() WHERE id = r.id;
        EXCEPTION WHEN OTHERS THEN
            NULL;  -- another company already has that name: keep the company's own name
        END;
    END LOOP;
END $$;

UPDATE public.businesses b SET place_label = public.fn_strip_company(b.name, t.name)
FROM public.tenants t
WHERE t.id = b.tenant_id AND b.place_label IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS businesses_one_main ON public.businesses (tenant_id)
    WHERE is_main AND deleted_at IS NULL;

-- --------------------------------------------------------------------------------------------
-- 4. The name trigger. Not SECURITY DEFINER on purpose: current_user tells a direct app write
--    (authenticated) from one made inside a trusted function.
-- --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_branch_name()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    f jsonb;
    v_company text;
    v_app boolean := current_user IN ('authenticated', 'anon');
BEGIN
    IF NEW.tenant_id IS NULL THEN
        RETURN NEW;
    END IF;
    f := public.fn_branch_name_facts(NEW.tenant_id, NEW.id, NULL);
    v_company := f->>'company';

    IF TG_OP = 'INSERT' THEN
        NEW.is_main := NOT (f->>'has_main')::boolean;
        IF NEW.place_label IS NULL THEN
            NEW.place_label := public.fn_strip_company(NEW.name, v_company);
        END IF;
    ELSE
        IF v_app AND NEW.is_main IS DISTINCT FROM OLD.is_main THEN
            RAISE EXCEPTION 'Only support can change which branch is the main one.' USING ERRCODE = '42501';
        END IF;
        IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
            -- Moved into a company: it joins as a branch; its old name becomes its place.
            IF NEW.is_main AND (f->>'has_main')::boolean THEN
                NEW.is_main := false;
            END IF;
            IF COALESCE(btrim(NEW.place_label), '') = '' AND NOT NEW.is_main THEN
                NEW.place_label := public.fn_strip_company(OLD.name, v_company);
            END IF;
        ELSIF NEW.name IS DISTINCT FROM OLD.name
              AND NEW.place_label IS NOT DISTINCT FROM OLD.place_label
              AND NEW.own_name IS NOT DISTINCT FROM OLD.own_name THEN
            -- The name was typed. With the add-on it is the branch's own name (the plain
            -- company + place name turns the own name off); without it, it can only be the place.
            IF (f->>'addon')::boolean THEN
                IF lower(btrim(NEW.name)) = lower(public.fn_branch_display_name(v_company, NEW.place_label, NULL, false)) THEN
                    NEW.own_name := NULL;
                ELSE
                    NEW.own_name := btrim(NEW.name);
                END IF;
            ELSE
                NEW.place_label := public.fn_strip_company(NEW.name, v_company);
            END IF;
        END IF;
        IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.is_main
           AND (f->>'open_others')::int > 0 THEN
            RAISE EXCEPTION 'This is the main branch. Close the other branches first.' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    NEW.place_label := COALESCE(btrim(regexp_replace(NEW.place_label, '\s+', ' ', 'g')), '');
    NEW.own_name := NULLIF(btrim(regexp_replace(NEW.own_name, '\s+', ' ', 'g')), '');
    IF NEW.deleted_at IS NULL THEN
        IF NOT NEW.is_main AND NEW.place_label = '' THEN
            RAISE EXCEPTION 'Type the branch''s place, e.g. Westlands.' USING ERRCODE = 'P0001';
        END IF;
        IF (public.fn_branch_name_facts(NEW.tenant_id, NEW.id, NEW.place_label)->>'place_taken')::boolean THEN
            RAISE EXCEPTION 'This company already has a branch at %.', NEW.place_label USING ERRCODE = 'P0001';
        END IF;
    END IF;
    NEW.name := public.fn_branch_display_name(v_company, NEW.place_label, NEW.own_name, (f->>'addon')::boolean);
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_branch_name() FROM PUBLIC, anon, authenticated;
-- Sorts after trg_a_business_default_tenant / trg_b_branch_limit, before trg_business_name_unique.
DROP TRIGGER IF EXISTS trg_branch_name ON public.businesses;
CREATE TRIGGER trg_branch_name
    BEFORE INSERT OR UPDATE OF name, place_label, own_name, tenant_id, is_main, deleted_at
    ON public.businesses FOR EACH ROW EXECUTE FUNCTION public.fn_branch_name();

-- Branch names computed once for everything that exists (a clash keeps the old name).
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT id FROM public.businesses WHERE deleted_at IS NULL AND tenant_id IS NOT NULL LOOP
        BEGIN
            UPDATE public.businesses SET place_label = place_label WHERE id = r.id;
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;
END $$;

-- A company rename renames every open branch (the unique-name check runs for each).
CREATE OR REPLACE FUNCTION public.fn_tenant_name_cascade()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.name IS DISTINCT FROM OLD.name THEN
        UPDATE public.businesses SET name = name WHERE tenant_id = NEW.id AND deleted_at IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_tenant_name_cascade() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tenant_name_cascade ON public.tenants;
CREATE TRIGGER trg_tenant_name_cascade AFTER UPDATE OF name ON public.tenants
    FOR EACH ROW EXECUTE FUNCTION public.fn_tenant_name_cascade();

-- --------------------------------------------------------------------------------------------
-- 5. Company rename (Owner, twice a year; platform admin any time) and what the app shows
-- --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_company_renames(p_tenant uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'renames_left', greatest(0, 2 - count(*)),
        'next_rename_at', CASE WHEN count(*) >= 2 THEN min(changed_at) + interval '1 year' END)
    FROM (SELECT changed_at FROM public.tenant_name_changes
          WHERE tenant_id = p_tenant AND NOT by_platform AND changed_at > now() - interval '1 year'
          ORDER BY changed_at DESC LIMIT 2) x;
$$;
REVOKE ALL ON FUNCTION public.fn_company_renames(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_company_renames(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.rename_company(p_business_id uuid, p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    v_old text;
    v_admin boolean := public.is_platform_admin();
    v_name text := btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g'));
    v_left jsonb;
BEGIN
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id AND deleted_at IS NULL;
    IF v_tenant IS NULL THEN
        RAISE EXCEPTION 'Branch not found.';
    END IF;
    IF NOT v_admin AND NOT EXISTS (
        SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
        WHERE t.id = v_tenant AND u.auth_user_id = auth.uid()) THEN
        RAISE EXCEPTION 'Only the company owner can rename the company.' USING ERRCODE = '42501';
    END IF;
    IF v_name = '' THEN
        RAISE EXCEPTION 'Type the company name.';
    END IF;
    SELECT name INTO v_old FROM public.tenants WHERE id = v_tenant FOR UPDATE;
    IF v_old = v_name THEN
        RETURN jsonb_build_object('name', v_name) || public.fn_company_renames(v_tenant);
    END IF;
    IF NOT v_admin THEN
        v_left := public.fn_company_renames(v_tenant);
        IF (v_left->>'renames_left')::int = 0 THEN
            RAISE EXCEPTION 'A company name can be changed twice a year. You can change it again on %.',
                to_char((v_left->>'next_rename_at')::timestamptz, 'FMDD Mon YYYY') USING ERRCODE = 'P0001';
        END IF;
    END IF;
    UPDATE public.tenants SET name = v_name, updated_at = now() WHERE id = v_tenant;
    INSERT INTO public.tenant_name_changes (tenant_id, old_name, new_name, by_platform)
    VALUES (v_tenant, v_old, v_name, v_admin);
    PERFORM public.fn_platform_log(v_tenant, 'company_renamed',
        jsonb_build_object('from', v_old, 'to', v_name, 'by_platform', v_admin));
    RETURN jsonb_build_object('name', v_name) || public.fn_company_renames(v_tenant);
END;
$$;
REVOKE ALL ON FUNCTION public.rename_company(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rename_company(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_branch_naming(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    b public.businesses;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    SELECT * INTO b FROM public.businesses WHERE id = p_business_id;
    RETURN jsonb_build_object(
        'company_name', (SELECT t.name FROM public.tenants t WHERE t.id = b.tenant_id),
        'tenant_id', b.tenant_id,
        'is_main', b.is_main,
        'place_label', b.place_label,
        'own_name', b.own_name,
        'own_name_active', public.fn_branch_addon_active(b.id, 'own_branch_name'),
        'own_name_until', (SELECT a.active_until FROM public.tenant_branch_addons a
                           WHERE a.business_id = b.id AND a.addon = 'own_branch_name'),
        'addon_allowed', COALESCE((SELECT p.branch_name_addon FROM public.tenant_subscriptions s
                                   JOIN public.plans p ON p.code = s.plan_code WHERE s.tenant_id = b.tenant_id), false),
        'addon_price', (SELECT m.addon_monthly_price FROM public.plan_modules m WHERE m.key = 'own_branch_name'),
        'is_company_owner', EXISTS (SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                                    WHERE t.id = b.tenant_id AND u.auth_user_id = auth.uid()))
        || public.fn_company_renames(b.tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.get_branch_naming(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_branch_naming(uuid) TO authenticated, service_role;

-- --------------------------------------------------------------------------------------------
-- 6. Own branch name add-on: requested per branch (Pro, Pro Plus), approved with a payment like
--    other add-ons, a month at a time. A lapse puts the name back to company + place on the
--    nightly refresh; own_name is kept for when it is paid again.
-- --------------------------------------------------------------------------------------------
DROP INDEX IF EXISTS public.module_requests_one_pending;
CREATE UNIQUE INDEX IF NOT EXISTS module_requests_one_pending ON public.module_requests (
    tenant_id, module_key,
    (CASE WHEN module_key = 'own_branch_name' THEN business_id ELSE '00000000-0000-0000-0000-000000000000'::uuid END))
    WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.request_module(p_business_id uuid, p_module text, p_note text DEFAULT NULL, p_payment_reference text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tenant uuid; v_id uuid;
BEGIN
    IF NOT public.has_permission(p_business_id, 'business.update') THEN RAISE EXCEPTION 'Not allowed'; END IF;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;
    IF NOT EXISTS (SELECT 1 FROM public.plan_modules WHERE key = p_module) THEN RAISE EXCEPTION 'Unknown module'; END IF;
    IF p_module = 'own_branch_name' AND NOT COALESCE((
        SELECT p.branch_name_addon FROM public.tenant_subscriptions s JOIN public.plans p ON p.code = s.plan_code
        WHERE s.tenant_id = v_tenant), false) THEN
        RAISE EXCEPTION 'The Own branch name add-on is for the Pro and Pro Plus plans.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.plan_modules WHERE key = p_module AND addable AND addon_monthly_price IS NOT NULL) THEN
        RAISE EXCEPTION 'This module has no price yet and cannot be requested';
    END IF;
    INSERT INTO public.module_requests (tenant_id, business_id, module_key, note, payment_reference)
    VALUES (v_tenant, p_business_id, p_module, NULLIF(trim(p_note), ''), NULLIF(trim(p_payment_reference), ''))
    RETURNING id INTO v_id;
    PERFORM public.fn_platform_log(v_tenant, 'module_requested', jsonb_build_object('module', p_module, 'branch', p_business_id));
    RETURN v_id;
EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'This module is already requested and waiting';
END;
$$;
REVOKE ALL ON FUNCTION public.request_module(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_module(uuid, text, text, text) TO authenticated;

-- Sets (or with NULL removes) a branch add-on's paid-up date and refreshes the branch's name.
CREATE OR REPLACE FUNCTION public.fn_set_branch_addon(p_business_id uuid, p_addon text, p_active_until timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF p_active_until IS NULL THEN
        DELETE FROM public.tenant_branch_addons WHERE business_id = p_business_id AND addon = p_addon;
    ELSE
        INSERT INTO public.tenant_branch_addons (business_id, addon, tenant_id, active_until, updated_by)
        SELECT b.id, p_addon, b.tenant_id, p_active_until, auth.uid() FROM public.businesses b WHERE b.id = p_business_id
        ON CONFLICT (business_id, addon) DO UPDATE
            SET active_until = EXCLUDED.active_until, updated_at = now(), updated_by = EXCLUDED.updated_by;
    END IF;
    UPDATE public.businesses SET name = name WHERE id = p_business_id AND deleted_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_set_branch_addon(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_set_branch_addon(uuid, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_decide_module_request(p_id uuid, p_approve boolean, p_payment_id uuid DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.module_requests;
BEGIN
    IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
    SELECT * INTO r FROM public.module_requests WHERE id = p_id FOR UPDATE;
    IF r.id IS NULL OR r.status <> 'pending' THEN RAISE EXCEPTION 'Request not waiting'; END IF;
    IF p_approve THEN
        IF NOT EXISTS (SELECT 1 FROM public.plan_modules WHERE key = r.module_key AND addon_monthly_price IS NOT NULL) THEN
            RAISE EXCEPTION 'Set this module''s price first';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.platform_payments
                       WHERE id = p_payment_id AND tenant_id = r.tenant_id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Record their payment first, then pick it here';
        END IF;
        IF r.module_key = 'own_branch_name' THEN
            -- Per branch, a month from today or from the current paid-up date.
            PERFORM public.fn_set_branch_addon(r.business_id, r.module_key,
                greatest(now(), COALESCE((SELECT a.active_until FROM public.tenant_branch_addons a
                                          WHERE a.business_id = r.business_id AND a.addon = r.module_key), now()))
                + interval '1 month');
        ELSE
            UPDATE public.tenant_subscriptions
            SET custom_limits = jsonb_set(COALESCE(custom_limits, '{}'::jsonb), '{modules}',
                (SELECT to_jsonb(array_agg(DISTINCT m)) FROM (
                    SELECT jsonb_array_elements_text(COALESCE(custom_limits->'modules', '[]'::jsonb)) AS m
                    UNION SELECT r.module_key) x))
            WHERE tenant_id = r.tenant_id;
        END IF;
    END IF;
    UPDATE public.module_requests
    SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
        payment_id = CASE WHEN p_approve THEN p_payment_id END,
        decision_note = NULLIF(trim(p_note), ''), decided_by = auth.uid(), decided_at = now()
    WHERE id = p_id;
    PERFORM public.fn_platform_log(r.tenant_id, CASE WHEN p_approve THEN 'module_approved' ELSE 'module_rejected' END,
        jsonb_build_object('module', r.module_key, 'branch', r.business_id, 'note', NULLIF(trim(p_note), '')));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_decide_module_request(uuid, boolean, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_decide_module_request(uuid, boolean, uuid, text) TO authenticated;

-- Console by hand: set a branch's paid-up date for the add-on (NULL removes it).
CREATE OR REPLACE FUNCTION public.platform_set_branch_addon(p_business_id uuid, p_active_until timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tenant uuid;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only the platform admin can do this.' USING ERRCODE = '42501';
    END IF;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;
    IF v_tenant IS NULL THEN RAISE EXCEPTION 'Branch not found.'; END IF;
    PERFORM public.fn_set_branch_addon(p_business_id, 'own_branch_name', p_active_until);
    PERFORM public.fn_platform_log(v_tenant, 'branch_addon_set',
        jsonb_build_object('branch', p_business_id, 'addon', 'own_branch_name', 'until', p_active_until));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_branch_addon(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_branch_addon(uuid, timestamptz) TO authenticated, service_role;

-- Nightly: any branch whose shown name no longer matches its add-on state is renamed.
CREATE OR REPLACE FUNCTION public.fn_refresh_branch_names()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer := 0; r record;
BEGIN
    FOR r IN SELECT b.id FROM public.businesses b JOIN public.tenants t ON t.id = b.tenant_id
             WHERE b.deleted_at IS NULL
               AND b.name IS DISTINCT FROM public.fn_branch_display_name(t.name, b.place_label, b.own_name,
                                                public.fn_branch_addon_active(b.id, 'own_branch_name')) LOOP
        BEGIN
            UPDATE public.businesses SET name = name WHERE id = r.id;
            n := n + 1;
        EXCEPTION WHEN OTHERS THEN
            NULL;  -- the plain name clashes with another company's: tried again tomorrow
        END;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_refresh_branch_names() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_refresh_branch_names() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'branch-names-refresh';
        PERFORM cron.schedule('branch-names-refresh', '10 0 * * *', $job$SELECT public.fn_refresh_branch_names()$job$);
    END IF;
END $$;

-- --------------------------------------------------------------------------------------------
-- 7. Several companies per person. p_new_company starts a new company for anyone (support:
--    any plan; others: an approved request, else the one free trial per person, else "choose a
--    plan"). Otherwise the branch goes to p_tenant_id (must be the caller's company), or to the
--    caller's first company. p_name is the company name for a new company, else the place.
-- --------------------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_business_with_owner(text, text, text, text, text, text, text, text, boolean);
CREATE OR REPLACE FUNCTION public.create_business_with_owner(
  p_name text, p_type text, p_country text, p_currency text,
  p_logo_url text, p_description text, p_address text,
  p_plan_code text DEFAULT NULL, p_new_company boolean DEFAULT false, p_tenant_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_business_id UUID;
    v_user_id     UUID;
    v_uid         UUID := auth.uid();
    v_admin       BOOLEAN;
    v_tenant      UUID;
    v_req         public.signup_requests;
    v_plan        public.plans;
    s             public.platform_settings;
BEGIN
    IF NOT public.account_email_verified(v_uid) THEN
        RAISE EXCEPTION 'Please verify your email before creating a business.' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('create_business_with_owner'));

    SELECT id INTO v_user_id FROM public.users WHERE auth_user_id = v_uid;
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'User profile not found. Please complete signup first.';
    END IF;
    v_admin := public.is_platform_admin(v_uid);
    SELECT * INTO s FROM public.platform_settings WHERE id;

    -- A new branch: of the company named (theirs, or any for support), else their first one.
    IF NOT p_new_company THEN
        IF p_tenant_id IS NOT NULL THEN
            SELECT t.id INTO v_tenant FROM public.tenants t
            WHERE t.id = p_tenant_id AND t.archived_at IS NULL AND (v_admin OR t.owner_user_id = v_user_id);
            IF v_tenant IS NULL THEN
                RAISE EXCEPTION 'Only the company owner can add a branch to it.' USING ERRCODE = '42501';
            END IF;
        ELSE
            SELECT t.id INTO v_tenant FROM public.tenants t
            WHERE t.owner_user_id = v_user_id ORDER BY t.created_at LIMIT 1;
        END IF;
    END IF;

    IF v_tenant IS NULL THEN
        -- A new company: platform admin (any plan, no payment), an approved request, or a trial.
        IF v_admin THEN
            SELECT * INTO v_plan FROM public.plans WHERE code = COALESCE(p_plan_code, s.trial_plan);
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Unknown plan.';
            END IF;
        ELSE
            SELECT * INTO v_req FROM public.signup_requests
            WHERE auth_user_id = v_uid AND status = 'approved' AND kind = 'new'
            ORDER BY decided_at DESC NULLS LAST LIMIT 1 FOR UPDATE;
            IF FOUND THEN
                SELECT * INTO v_plan FROM public.plans WHERE code = v_req.plan_code;
            ELSIF public.fn_can_start_trial(v_uid) THEN
                SELECT * INTO v_plan FROM public.plans WHERE code = s.trial_plan;
            ELSE
                RAISE EXCEPTION 'Choose a plan to start your business.' USING ERRCODE = '42501', HINT = 'plan_required';
            END IF;
        END IF;

        INSERT INTO public.tenants (name, owner_user_id) VALUES (trim(p_name), v_user_id) RETURNING id INTO v_tenant;
        UPDATE public.tenant_subscriptions SET
            plan_code = v_plan.code,
            status = CASE WHEN v_plan.kind = 'trial' THEN 'trial' ELSE 'active' END,
            billing_cycle = CASE WHEN v_plan.kind = 'trial' THEN 'trial'
                                 WHEN v_req.id IS NOT NULL THEN v_req.billing_cycle
                                 ELSE 'manual' END,
            trial_ends_at = CASE WHEN v_plan.kind = 'trial' THEN now() + make_interval(days => s.trial_days) END,
            current_period_end = CASE WHEN v_req.billing_cycle = 'monthly' THEN now() + interval '1 month'
                                      WHEN v_req.billing_cycle = 'annual' THEN now() + interval '1 year' END,
            addons = COALESCE(v_req.addons, '{}'),
            note = CASE WHEN v_admin THEN 'Created by the platform admin' END,
            updated_at = now(), updated_by = v_uid
        WHERE tenant_id = v_tenant;

        IF v_req.id IS NOT NULL THEN
            UPDATE public.signup_requests SET status = 'used', tenant_id = v_tenant, updated_at = now() WHERE id = v_req.id;
        ELSIF v_plan.kind = 'trial' AND NOT v_admin THEN
            INSERT INTO public.trial_claims (auth_user_id, email, tenant_id)
            VALUES (v_uid, (SELECT email FROM auth.users WHERE id = v_uid), v_tenant);
        END IF;
        PERFORM public.fn_platform_log(v_tenant, 'company_created',
            jsonb_build_object('plan', v_plan.code, 'request', v_req.id, 'by_admin', v_admin));
    END IF;

    INSERT INTO public.businesses
        (name, business_type, country, currency, logo_url, description, address, tenant_id)
    VALUES
        (p_name, p_type, p_country, p_currency, p_logo_url, p_description, p_address, v_tenant)
    RETURNING id INTO v_business_id;

    INSERT INTO public.branches (business_id, name, address)
    VALUES (v_business_id, 'Main branch', p_address);

    INSERT INTO public.business_memberships (business_id, user_id, role, status)
    VALUES (v_business_id, v_user_id, 'Owner', 'Active');

    INSERT INTO public.employees
        (id, business_id, user_id, name, role, email, phone, pin, assigned_branches)
    SELECT
        v_user_id, v_business_id, v_user_id,
        name, 'Owner', email, phone, '0000',
        jsonb_build_array(v_business_id::TEXT)
    FROM public.users
    WHERE id = v_user_id
    ON CONFLICT (id) DO UPDATE SET
        business_id = v_business_id,
        role        = 'Owner';

    RETURN v_business_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_business_with_owner(text, text, text, text, text, text, text, text, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_business_with_owner(text, text, text, text, text, text, text, text, boolean, uuid) TO authenticated, service_role;

-- The start screen also knows how many companies the person already owns.
CREATE OR REPLACE FUNCTION public.my_signup_state()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_email text;
    v_req jsonb;
    s public.platform_settings;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.platform_settings WHERE id;
    SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id = v_uid;
    SELECT to_jsonb(r) INTO v_req FROM (
        SELECT id, plan_code, billing_cycle, business_name, status, decision_note, payment_reference, created_at, decided_at
        FROM public.signup_requests
        WHERE auth_user_id = v_uid AND kind = 'new' AND status IN ('pending', 'approved', 'rejected')
        ORDER BY created_at DESC LIMIT 1) r;
    RETURN jsonb_build_object(
        'email_verified', public.account_email_verified(v_uid),
        'owns_company', EXISTS (SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                                WHERE u.auth_user_id = v_uid),
        'companies', (SELECT count(*) FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                      WHERE u.auth_user_id = v_uid AND t.archived_at IS NULL),
        'trial_enabled', s.trial_enabled,
        'trial_days', s.trial_days,
        'can_start_trial', public.fn_can_start_trial(v_uid),
        'request', v_req,
        'is_platform_admin', public.is_platform_admin(v_uid),
        -- Invitations only once the email is proven to be theirs.
        'invites', CASE WHEN public.account_email_verified(v_uid) THEN COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', i.id, 'business_name', b.name, 'role', i.role,
                                                'expires_at', i.expires_at, 'supplier', i.supplier_id IS NOT NULL)
                             ORDER BY i.created_at DESC)
            FROM public.invitations i JOIN public.businesses b ON b.id = i.business_id
            WHERE lower(trim(i.email)) = v_email AND i.status = 'Pending' AND i.expires_at > now()
              AND b.deleted_at IS NULL), '[]'::jsonb) ELSE '[]'::jsonb END,
        'join_requests', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', j.id, 'business_name', b.name, 'status', j.status,
                                                'created_at', j.created_at) ORDER BY j.created_at DESC)
            FROM public.join_requests j JOIN public.businesses b ON b.id = j.business_id
            WHERE j.auth_user_id = v_uid
              AND (j.status = 'pending' OR (j.status = 'rejected' AND j.decided_at > now() - interval '14 days'))),
            '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.my_signup_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_signup_state() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
