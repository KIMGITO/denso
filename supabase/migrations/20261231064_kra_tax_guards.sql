-- KRA tax tables (20261231061) obey read-only plans (20261204001) and maintenance windows
-- (20261231026), like every business table. The server's own writes pass, as in 20261231060.
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['kra_tax_profile', 'kra_tax_lines', 'kra_tax_months'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only()', t);
        EXECUTE format('DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance()', t);
    END LOOP;
END;
$$;
