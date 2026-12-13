-- A saved sale's money is fixed (design 2026-12-13). The screens only ever offered Edit and
-- Refund, but anyone with orders.update (Cashiers by default) could change a sale's method or
-- totals, or remove it, straight through the API. Now nobody signed in can: corrections are
-- credit notes (Sales Log > Edit or Refund). Server functions (not the signed-in role) still
-- update what they must. Customer, rider and delivery fields stay editable.
CREATE OR REPLACE FUNCTION public.fn_saved_sale_fixed() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF current_user <> 'authenticated' THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    -- PL/pgSQL evaluates every part of an OR, so the item rows are handled on their own.
    IF TG_TABLE_NAME = 'transaction_items' OR TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'A saved sale can''t be changed. Use Edit or Refund in Sales Log.';
    END IF;
    IF NEW.payment_method IS DISTINCT FROM OLD.payment_method
       OR NEW.total          IS DISTINCT FROM OLD.total
       OR NEW.discount       IS DISTINCT FROM OLD.discount
       OR NEW.tax            IS DISTINCT FROM OLD.tax
       OR NEW.final_total    IS DISTINCT FROM OLD.final_total
       OR NEW.amount_paid    IS DISTINCT FROM OLD.amount_paid
       OR NEW.wallet_applied IS DISTINCT FROM OLD.wallet_applied
       OR NEW.code_proof     IS DISTINCT FROM OLD.code_proof
       OR NEW.code_approved_by IS DISTINCT FROM OLD.code_approved_by
       OR NEW.deleted_at     IS DISTINCT FROM OLD.deleted_at THEN
        RAISE EXCEPTION 'A saved sale can''t be changed. Use Edit or Refund in Sales Log.';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_saved_sale_fixed() FROM PUBLIC, anon, authenticated;

-- "0" sorts first, so the refusal comes before any other trigger does work.
DROP TRIGGER IF EXISTS trg_0_saved_sale_fixed ON public.transactions;
CREATE TRIGGER trg_0_saved_sale_fixed BEFORE UPDATE OR DELETE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_saved_sale_fixed();
DROP TRIGGER IF EXISTS trg_0_saved_sale_items_fixed ON public.transaction_items;
CREATE TRIGGER trg_0_saved_sale_items_fixed BEFORE UPDATE OR DELETE ON public.transaction_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_saved_sale_fixed();
