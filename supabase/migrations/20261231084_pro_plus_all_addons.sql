-- 20261231084_pro_plus_all_addons
-- Pro Plus includes every add-on, and KRA eTIMS automatic can be bought on any paid plan.
--
-- 1. KRA eTIMS automatic (kra_auto) had a percentage but no base plan, so it had no price and
--    the Add-ons tab could not sell it. Its base is now Pro Plus, the plan that includes it.
-- 2. Pro Plus gets every company-wide add-on module (kra_auto was missing), and any add-on added
--    later joins Pro Plus by itself. Own branch name stays bought per branch: as part of a plan,
--    every Pro Plus branch's place would be saved as its own name (20261230001 naming rules).
-- No money moves here, so there is no books entry. Prices follow fn_addon_reprice (20261231011).

-- 1 + 2 ---------------------------------------------------------------------------------------
UPDATE public.plan_modules SET included_from = 'pro_plus'
WHERE key = 'kra_auto' AND included_from IS NULL
  AND EXISTS (SELECT 1 FROM public.plans WHERE code = 'pro_plus');

UPDATE public.plans p SET modules = ARRAY(
    SELECT DISTINCT x FROM unnest(p.modules || ARRAY(SELECT m.key FROM public.plan_modules m WHERE m.addable AND m.key <> 'own_branch_name')) x ORDER BY x)
WHERE p.code = 'pro_plus';

SELECT public.fn_addon_reprice();

CREATE OR REPLACE FUNCTION public.fn_top_plan_has_every_addon()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.addable AND NEW.key <> 'own_branch_name' THEN
        UPDATE public.plans p SET modules = ARRAY(SELECT DISTINCT x FROM unnest(p.modules || ARRAY[NEW.key]) x ORDER BY x)
        WHERE p.code = 'pro_plus' AND NOT (NEW.key = ANY (p.modules));
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_top_plan_has_every_addon() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_top_plan_has_every_addon ON public.plan_modules;
CREATE TRIGGER trg_top_plan_has_every_addon AFTER INSERT OR UPDATE OF addable ON public.plan_modules
    FOR EACH ROW EXECUTE FUNCTION public.fn_top_plan_has_every_addon();
