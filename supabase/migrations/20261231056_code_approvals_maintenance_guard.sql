-- Code approvals (20261231051) also stop during a maintenance window (20261231026), like every
-- other business table: nobody asks for or decides an approval while the company is read-only.
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.sale_code_approvals;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.sale_code_approvals
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();
