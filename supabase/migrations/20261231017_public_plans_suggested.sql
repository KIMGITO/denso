-- The suggested plan and the late-payment days on the public plans page
-- (docs/superpowers/plans/2026-12-08-landing-page-sell-online.md).
--
-- * plans.suggested: the plan denso.co.ke marks "Suggested". At most one; none is allowed.
--   Pro to start. Set from Console > Plans and prices (platform_set_suggested_plan).
-- * get_public_plans also returns platform_settings.grace_days and read_only_days, so the pages
--   quote the real days instead of "a few days".

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS suggested boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS plans_one_suggested ON public.plans ((true)) WHERE suggested;
UPDATE public.plans SET suggested = true
WHERE code = 'pro' AND kind = 'subscription' AND NOT EXISTS (SELECT 1 FROM public.plans WHERE suggested);

CREATE OR REPLACE FUNCTION public.platform_set_suggested_plan(p_plan_code text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_plan_code IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.plans WHERE code = p_plan_code AND kind = 'subscription') THEN
        RAISE EXCEPTION 'Only a subscription plan can be suggested.';
    END IF;
    UPDATE public.plans SET suggested = false, updated_at = now() WHERE suggested AND code IS DISTINCT FROM p_plan_code;
    UPDATE public.plans SET suggested = true, updated_at = now() WHERE code = p_plan_code AND NOT suggested;
    PERFORM public.fn_platform_log(NULL, 'plan_suggested', jsonb_build_object('plan', p_plan_code));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_suggested_plan(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_suggested_plan(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_public_plans()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'platform_name', s.platform_name,
        'app_url', s.app_url,
        'trial_enabled', s.trial_enabled,
        'trial_days', s.trial_days,
        'grace_days', s.grace_days,
        'read_only_days', s.read_only_days,
        'vat_percent', s.vat_percent,
        'terms_url', s.terms_url,
        'contact_text', s.contact_text,
        'plans', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'code', p.code, 'name', p.name, 'kind', p.kind, 'description', p.description,
                'monthly_price', p.monthly_price, 'annual_price', p.annual_price,
                'one_time_price', p.one_time_price, 'setup_fee', p.setup_fee,
                'max_branches', p.max_branches, 'max_staff', p.max_staff, 'storage_mb', p.storage_mb,
                'ai_daily_cap', p.ai_daily_cap, 'addons_allowed', p.addons_allowed,
                'show_powered_by', p.show_powered_by, 'suggested', p.suggested,
                'modules', COALESCE((SELECT jsonb_agg(m.key ORDER BY m.sort) FROM public.plan_modules m
                                     WHERE m.key = ANY (p.modules)), '[]'::jsonb))
                ORDER BY p.sort)
            FROM public.plans p
            WHERE p.active AND p.is_public AND (p.kind <> 'trial')), '[]'::jsonb),
        'modules', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'key', m.key, 'name', m.name, 'tier', m.tier, 'addable', m.addable,
                'addon_monthly_price', m.addon_monthly_price, 'addon_annual_price', m.addon_annual_price)
                ORDER BY m.sort)
            FROM public.plan_modules m), '[]'::jsonb))
    FROM public.platform_settings s WHERE s.id;
$$;
REVOKE ALL ON FUNCTION public.get_public_plans() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_plans() TO anon, authenticated, service_role;
