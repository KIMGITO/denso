-- 20261231086_category_delete_in_use
-- Product and expense categories can be deleted (and expense categories renamed) only while
-- nothing uses them. The owner's rule (2026-12-31): "can delete only if no product is tied to it".
--
--   product_categories: DELETE is refused while a product of the business (not deleted) has that
--     category. The app's Manage Categories sheet offers Delete; renaming stays allowed (the
--     products follow, update_product_category_bulk).
--   expense_categories: deleting (deleted_at set, or a real DELETE) or renaming is refused while an
--     expense of the business (not deleted) has that category, by id or by name. Each expense
--     category name is its own books account (acc_expense_account, 'exp:<name>'), so renaming a
--     used one would split its expenses across two names and two accounts (money rule 4: block
--     edits that would make linked records disagree).
-- No money moves here, so there is no books entry. Permissions are the tables' existing row rules
-- (products.manage_categories; expenses.update), plus expenses.delete for an expense category's
-- soft delete, which the row rules only see as an update.

CREATE OR REPLACE FUNCTION public.fn_product_category_in_use_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_used integer;
BEGIN
    -- Deleting the whole company (company purge) removes its categories by cascade: allowed.
    IF pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    SELECT count(*) INTO v_used
    FROM public.products p
    WHERE p.business_id = OLD.business_id
      AND p.deleted_at IS NULL
      AND lower(trim(p.category)) = lower(trim(OLD.name));
    IF v_used > 0 THEN
        RAISE EXCEPTION '% product% still in this category. Move them to another category first.',
            v_used, CASE WHEN v_used = 1 THEN ' is' ELSE 's are' END
            USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_category_in_use ON public.product_categories;
CREATE TRIGGER trg_product_category_in_use BEFORE DELETE ON public.product_categories
    FOR EACH ROW EXECUTE FUNCTION public.fn_product_category_in_use_guard();

CREATE OR REPLACE FUNCTION public.fn_expense_category_in_use_guard() RETURNS trigger
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_used integer;
    v_what text;
BEGIN
    -- Deleting the whole company (company purge) removes its categories by cascade: allowed.
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    IF TG_OP = 'DELETE' THEN
        v_what := 'deleted';
    ELSIF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        v_what := 'deleted';
    ELSIF lower(trim(NEW.name)) IS DISTINCT FROM lower(trim(OLD.name)) THEN
        v_what := 'renamed';
    ELSE
        RETURN NEW;
    END IF;

    -- Deleting is a soft delete (an UPDATE), which the row rules check as expenses.update: a
    -- signed-in person also needs expenses.delete, as the app asks. Server jobs (no one signed in)
    -- are not people and pass.
    IF v_what = 'deleted' AND auth.uid() IS NOT NULL
       AND NOT public.has_permission(OLD.business_id, VARIADIC ARRAY['expenses.delete']) THEN
        RAISE EXCEPTION 'You can''t delete expense categories.' USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_used
    FROM public.expenses e
    WHERE e.business_id = OLD.business_id
      AND e.deleted_at IS NULL
      AND (e.category_id = OLD.id OR lower(trim(e.category)) = lower(trim(OLD.name)));
    IF v_used > 0 THEN
        RAISE EXCEPTION 'This category is on % expense%, so it can''t be %. Expenses keep their category.',
            v_used, CASE WHEN v_used = 1 THEN '' ELSE 's' END, v_what
            USING ERRCODE = '55000';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_category_in_use ON public.expense_categories;
CREATE TRIGGER trg_expense_category_in_use BEFORE UPDATE OR DELETE ON public.expense_categories
    FOR EACH ROW EXECUTE FUNCTION public.fn_expense_category_in_use_guard();

REVOKE ALL ON FUNCTION public.fn_product_category_in_use_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_expense_category_in_use_guard() FROM PUBLIC, anon, authenticated;
