-- The tables added for website carts and stock alerts (20261231088), saved items (20261231089) and
-- product packs (20261231090) had no maintenance guard, so they could still change while a company
-- is read-only for a maintenance window (20261231026). Every other business table has the guard;
-- supabase/tests/maintenance/maintenance_test.sh ("no business table without the guard") checks it.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['website_carts', 'stock_alert_requests', 'website_saved_items', 'product_packs'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.%I
            FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance()', t);
    END LOOP;
END $$;
