-- Add-ons on any paid plan, priced as a percentage of the plan that includes the module
-- (docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md).
--
-- * Every subscription plan can buy any priced module on top (was: Pro only, advanced modules only).
--   Trial stays "everything included".
-- * plan_modules.addon_pct + included_from give the price; fn_addon_reprice writes it into the
--   existing addon_monthly_price / addon_annual_price columns, so billing reads one source.
-- * fn_pricing_check proves, for every pair of plans, that one add-on is cheaper than upgrading
--   and that buying all the extras costs more than upgrading (plus a margin).
-- * A module a plan already includes is never charged again (fn_platform_rate).

-- --------------------------------------------------------------------------------------------
-- 1. Columns
-- --------------------------------------------------------------------------------------------
ALTER TABLE public.plan_modules
    ADD COLUMN IF NOT EXISTS addon_pct numeric(5,2) CHECK (addon_pct BETWEEN 0 AND 100),
    ADD COLUMN IF NOT EXISTS included_from text REFERENCES public.plans (code) ON UPDATE CASCADE;

-- Base plan: the cheapest subscription plan that already holds the module, else the top plan.
UPDATE public.plan_modules m SET included_from = COALESCE(
    (SELECT p.code FROM public.plans p
     WHERE p.kind = 'subscription' AND p.monthly_price IS NOT NULL AND m.key = ANY (p.modules)
     ORDER BY p.monthly_price LIMIT 1),
    (SELECT p.code FROM public.plans p
     WHERE p.kind = 'subscription' AND p.monthly_price IS NOT NULL
     ORDER BY p.monthly_price DESC LIMIT 1))
WHERE m.included_from IS NULL;

-- Percentage: from today's typed price where there is one, else a starting point by tier.
-- Own branch name stays unpriced until the owner of the platform sets its percentage.
UPDATE public.plan_modules m SET addon_pct = COALESCE(
    (SELECT LEAST(100, round(m.addon_monthly_price / NULLIF(p.monthly_price, 0) * 100, 2))
     FROM public.plans p WHERE p.code = m.included_from AND m.addon_monthly_price IS NOT NULL),
    CASE WHEN m.key = 'own_branch_name' THEN NULL WHEN m.tier = 'growth' THEN 10 ELSE 35 END)
WHERE m.addon_pct IS NULL;

-- --------------------------------------------------------------------------------------------
-- 2. Any paid plan, any module
-- --------------------------------------------------------------------------------------------
UPDATE public.plans SET addons_allowed = true WHERE kind = 'subscription' AND NOT addons_allowed;
UPDATE public.plan_modules SET addable = true WHERE NOT addable;

-- --------------------------------------------------------------------------------------------
-- 3. Prices come from the percentage
-- --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_addon_reprice()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
    UPDATE public.plan_modules m SET
        addon_monthly_price = round(p.monthly_price * m.addon_pct / 100, 2),
        addon_annual_price = round(p.annual_price * m.addon_pct / 100, 2)
    FROM public.plans p
    WHERE p.code = m.included_from AND m.addon_pct IS NOT NULL AND p.monthly_price IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.fn_addon_reprice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_addon_reprice() TO service_role;

SELECT public.fn_addon_reprice();

-- Changing a plan's price moves the add-on prices that follow it.
CREATE OR REPLACE FUNCTION public.platform_update_plan_prices(
    p_plan_code text, p_monthly numeric, p_annual numeric, p_one_time numeric, p_setup_fee numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    UPDATE public.plans SET
        monthly_price = round(p_monthly, 2), annual_price = round(p_annual, 2),
        one_time_price = round(p_one_time, 2), setup_fee = round(COALESCE(p_setup_fee, 0), 2),
        updated_at = now()
    WHERE code = p_plan_code;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown plan.';
    END IF;
    PERFORM public.fn_addon_reprice();
    PERFORM public.fn_platform_log(NULL, 'plan_prices', jsonb_build_object('plan', p_plan_code,
        'monthly', p_monthly, 'annual', p_annual, 'one_time', p_one_time, 'setup_fee', p_setup_fee));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_plan_prices(text, numeric, numeric, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_plan_prices(text, numeric, numeric, numeric, numeric) TO authenticated, service_role;

-- Typed prices would drift from the percentage; the percentage is the only way now.
CREATE OR REPLACE FUNCTION public.platform_update_addon_prices(p_module text, p_monthly numeric, p_annual numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RAISE EXCEPTION 'Add-on prices come from the percentage. Use Pricing maths.';
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_addon_prices(text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_addon_prices(text, numeric, numeric) TO authenticated, service_role;

-- A company's price: the plan plus add-ons the plan does not already include.
CREATE OR REPLACE FUNCTION public.fn_platform_rate(p_plan_code text, p_cycle text, p_addons text[], p_agreed numeric)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
    p public.plans;
    v_list_month numeric;
    v_list_year numeric;
    v_month numeric;
    v_year numeric;
BEGIN
    SELECT * INTO p FROM public.plans WHERE code = p_plan_code;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    v_list_month := p.monthly_price + COALESCE((SELECT sum(m.addon_monthly_price) FROM public.plan_modules m
                                                WHERE m.key = ANY (COALESCE(p_addons, '{}'))
                                                  AND NOT (m.key = ANY (p.modules))), 0);
    v_list_year := p.annual_price + COALESCE((SELECT sum(m.addon_annual_price) FROM public.plan_modules m
                                              WHERE m.key = ANY (COALESCE(p_addons, '{}'))
                                                AND NOT (m.key = ANY (p.modules))), 0);
    IF p_cycle = 'one_time' THEN
        RETURN jsonb_build_object('cycle', 'one_time', 'list_price', p.one_time_price,
                                  'full_price', COALESCE(p_agreed, p.one_time_price), 'agreed', p_agreed IS NOT NULL);
    END IF;
    v_month := COALESCE(p_agreed, v_list_month);
    v_year := CASE WHEN p_agreed IS NOT NULL THEN p_agreed * 12 ELSE v_list_year END;
    RETURN jsonb_build_object(
        'cycle', p_cycle,
        'list_month', round(v_list_month, 2),
        'list_year', round(v_list_year, 2),
        'month', round(v_month, 2),
        'year', round(v_year, 2),
        'agreed', p_agreed IS NOT NULL,
        'day', CASE p_cycle WHEN 'annual' THEN v_year / 365 WHEN 'monthly' THEN v_month * 12 / 365 END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_rate(text, text, text[], numeric) FROM PUBLIC, anon, authenticated;

-- Add-ons a company holds: any paid plan, any known module. Modules the plan already includes
-- are dropped from the list (never held twice, never charged).
CREATE OR REPLACE FUNCTION public.platform_set_addons(p_tenant_id uuid, p_addons text[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    p public.plans;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT pl.* INTO p
    FROM public.tenant_subscriptions s JOIN public.plans pl ON pl.code = s.plan_code
    WHERE s.tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF cardinality(COALESCE(p_addons, '{}')) > 0 AND NOT p.addons_allowed THEN
        RAISE EXCEPTION 'Add-ons can only be added to a paid plan.';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_addons, '{}')) a
               WHERE a NOT IN (SELECT key FROM public.plan_modules WHERE addable)) THEN
        RAISE EXCEPTION 'That module can''t be bought on its own.';
    END IF;
    UPDATE public.tenant_subscriptions
    SET addons = ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(p_addons, '{}')) a WHERE NOT (a = ANY (p.modules)) ORDER BY 1),
        updated_at = now(), updated_by = auth.uid()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'addons_set', jsonb_build_object('addons', p_addons));
    RETURN public.fn_tenant_plan(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_addons(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_addons(uuid, text[]) TO authenticated, service_role;

-- --------------------------------------------------------------------------------------------
-- 4. The proof: for every pair of paid plans (cheaper A, dearer B)
--    single_ok: each extra module of B costs less than B - A (one add-on beats upgrading)
--    lot_ok:    A + all extras >= B x (1 + margin)            (piling on beats nothing)
--    break_even: how many add-ons, cheapest first, before upgrading is cheaper (null = never)
-- --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_pricing_check(p_margin numeric DEFAULT 0.1)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    WITH sub AS (
        SELECT code, monthly_price AS m, modules FROM public.plans
        WHERE kind = 'subscription' AND monthly_price IS NOT NULL
    ), pairs AS (
        SELECT a.code AS f, b.code AS t, a.m AS am, b.m AS bm, a.modules AS amod, b.modules AS bmod
        FROM sub a JOIN sub b ON a.m < b.m
    ), ex AS (
        SELECT p.f, p.t, md.key, md.addon_monthly_price AS price
        FROM pairs p
        JOIN public.plan_modules md ON md.key = ANY (p.bmod) AND NOT (md.key = ANY (p.amod))
        WHERE md.addon_monthly_price IS NOT NULL
    ), run AS (
        SELECT f, t, sum(price) OVER (PARTITION BY f, t ORDER BY price, key) AS cum FROM ex
    )
    SELECT COALESCE(jsonb_agg(r.row ORDER BY r.am, r.bm), '[]'::jsonb) FROM (
        SELECT p.am, p.bm, jsonb_build_object(
            'from', p.f, 'to', p.t,
            'gap', p.bm - p.am,
            'extras_total', COALESCE((SELECT sum(price) FROM ex WHERE ex.f = p.f AND ex.t = p.t), 0),
            'max_extra', COALESCE((SELECT max(price) FROM ex WHERE ex.f = p.f AND ex.t = p.t), 0),
            'break_even', CASE WHEN EXISTS (SELECT 1 FROM run WHERE run.f = p.f AND run.t = p.t AND run.cum >= p.bm - p.am)
                               THEN (SELECT count(*) + 1 FROM run WHERE run.f = p.f AND run.t = p.t AND run.cum < p.bm - p.am)
                          END,
            'single_ok', NOT EXISTS (SELECT 1 FROM ex WHERE ex.f = p.f AND ex.t = p.t AND ex.price >= p.bm - p.am),
            'lot_ok', p.am + COALESCE((SELECT sum(price) FROM ex WHERE ex.f = p.f AND ex.t = p.t), 0)
                      >= round(p.bm * (1 + p_margin), 2)) AS row
        FROM pairs p
    ) r;
$$;
REVOKE ALL ON FUNCTION public.fn_pricing_check(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pricing_check(numeric) TO authenticated, service_role;

-- Platform admin sets one module's percentage. A result that breaks the upgrade rule is refused
-- unless a reason is given (it goes in the platform log).
CREATE OR REPLACE FUNCTION public.platform_set_addon_pct(p_module text, p_pct numeric, p_override_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_old numeric;
    v_check jsonb;
    v_breach boolean;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_pct IS NULL OR p_pct < 0 OR p_pct > 100 THEN
        RAISE EXCEPTION 'Percentage must be between 0 and 100';
    END IF;
    SELECT addon_pct INTO v_old FROM public.plan_modules WHERE key = p_module FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown module.';
    END IF;
    UPDATE public.plan_modules SET addon_pct = round(p_pct, 2) WHERE key = p_module;
    PERFORM public.fn_addon_reprice();
    v_check := public.fn_pricing_check();
    v_breach := EXISTS (SELECT 1 FROM jsonb_array_elements(v_check) e
                        WHERE NOT (e->>'single_ok')::boolean OR NOT (e->>'lot_ok')::boolean);
    IF v_breach AND COALESCE(btrim(p_override_reason), '') = '' THEN
        RAISE EXCEPTION 'This breaks the upgrade rule. Give a reason to save it anyway.';
    END IF;
    PERFORM public.fn_platform_log(NULL, 'addon_pct', jsonb_build_object('module', p_module, 'from', v_old, 'to', round(p_pct, 2),
        'breach', v_breach, 'reason', NULLIF(btrim(p_override_reason), '')));
    RETURN v_check;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_addon_pct(text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_addon_pct(text, numeric, text) TO authenticated, service_role;
