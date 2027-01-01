-- Found testing Kaykays on test (2027-01-01):
-- 1. An expense of KSh 0 was accepted (the check was >= 0). No expense is 0 on test or live.
-- 2. Petty cash taken by the owner was saved as 'Staff': the owner has no employees row in that branch.
--    Now it records the signed-in person's own name.

ALTER TABLE public.expenses DROP CONSTRAINT IF EXISTS expenses_amount_check;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_amount_check CHECK (amount > 0);

CREATE OR REPLACE FUNCTION public.record_petty_cash(p_business_id uuid, p_amount numeric, p_category text, p_description text, p_receipt_ref text DEFAULT NULL::text, p_reference_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_who  text;
    v_me  public.employees;
    v_row public.expenses;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'pettycash.record', 'expenses.create');

    IF p_reference_id IS NOT NULL THEN
        SELECT * INTO v_row FROM public.expenses WHERE business_id = p_business_id AND reference_id = p_reference_id;
        IF FOUND THEN
            RETURN jsonb_build_object('id', v_row.id, 'amount', v_row.amount);
        END IF;
    END IF;

    IF COALESCE(p_amount, 0) <= 0 THEN
        RAISE EXCEPTION 'Enter how much was spent.';
    END IF;
    IF p_amount > 1000000 THEN
        RAISE EXCEPTION 'That amount is too large for petty cash. Ask a manager to record it as an expense.';
    END IF;
    IF NULLIF(btrim(COALESCE(p_description, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Say what the money was spent on.';
    END IF;

    v_me := public.fn_my_employee(p_business_id);
    -- The owner often has no employees row in a branch: their own name, never a bare 'Staff'.
    v_who := COALESCE(v_me.name, (SELECT NULLIF(btrim(u.name), '') FROM public.users u WHERE u.auth_user_id = auth.uid()), 'Staff');

    INSERT INTO public.expenses (
        business_id, category, amount, description, date, staff_name, receipt_ref,
        payment_method, source, employee_id, reference_id, last_modified_by
    ) VALUES (
        p_business_id,
        COALESCE(NULLIF(btrim(p_category), ''), 'Petty cash'),
        ROUND(p_amount, 2),
        btrim(p_description),
        NOW(),
        v_who,
        NULLIF(btrim(COALESCE(p_receipt_ref, '')), ''),
        'Cash',
        'petty_cash',
        v_me.id,
        p_reference_id,
        v_who
    )
    RETURNING * INTO v_row;

    RETURN jsonb_build_object('id', v_row.id, 'amount', v_row.amount);
END;
$function$;

-- remove_petty_cash: the same own-name fallback for who removed it.
CREATE OR REPLACE FUNCTION public.remove_petty_cash(p_expense_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_who text;
    v_row public.expenses;
    v_me  public.employees;
BEGIN
    SELECT * INTO v_row FROM public.expenses WHERE id = p_expense_id AND source = 'petty_cash' FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Entry not found.';
    END IF;
    PERFORM public.assert_business_member(v_row.business_id);
    IF v_row.deleted_at IS NOT NULL THEN
        RETURN;
    END IF;
    IF NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Say why this entry is being removed.';
    END IF;

    v_me := public.fn_my_employee(v_row.business_id);
    v_who := COALESCE(v_me.name, (SELECT NULLIF(btrim(u.name), '') FROM public.users u WHERE u.auth_user_id = auth.uid()), 'Staff');
    IF NOT public.has_permission(v_row.business_id, 'expenses.delete') THEN
        IF v_me.id IS NULL OR v_row.employee_id IS DISTINCT FROM v_me.id THEN
            RAISE EXCEPTION 'Only a manager can remove someone else''s entry.' USING ERRCODE = '42501';
        END IF;
        IF v_row.created_at < NOW() - INTERVAL '24 hours' THEN
            RAISE EXCEPTION 'This entry is more than a day old. Ask a manager to remove it.' USING ERRCODE = '42501';
        END IF;
    END IF;

    UPDATE public.expenses
    SET deleted_at = NOW(),
        removed_by = v_who,
        removed_reason = btrim(p_reason),
        last_modified_by = v_who
    WHERE id = p_expense_id;
END;
$function$;

-- 3. Removing an ordinary expense says why, like petty cash (the Expenses screen removed it with no reason).
--    Same record (soft delete): the money balance and the books follow the existing expense triggers.
CREATE OR REPLACE FUNCTION public.remove_expense(p_expense_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_row public.expenses;
    v_who text;
BEGIN
    SELECT * INTO v_row FROM public.expenses WHERE id = p_expense_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Expense not found.';
    END IF;
    PERFORM public.assert_business_member(v_row.business_id);
    PERFORM public.assert_permission(v_row.business_id, 'expenses.delete');
    IF v_row.deleted_at IS NOT NULL THEN
        RETURN;
    END IF;
    IF NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Say why this expense is being removed.';
    END IF;
    v_who := COALESCE((public.fn_my_employee(v_row.business_id)).name,
                      (SELECT NULLIF(btrim(u.name), '') FROM public.users u WHERE u.auth_user_id = auth.uid()), 'Staff');
    UPDATE public.expenses
    SET deleted_at = NOW(), removed_by = v_who, removed_reason = left(btrim(p_reason), 300), last_modified_by = v_who
    WHERE id = p_expense_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_expense(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_expense(uuid, text) TO authenticated, service_role;
