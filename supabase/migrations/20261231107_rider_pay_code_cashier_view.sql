-- Owner decisions (2027-01-01):
-- 1. Paying a rider by M-Pesa, Airtel Money or Bank needs the payment's code, as debt payments and
--    top-ups do since 20261231101. The code is kept on the expense (expenses.payment_code), named in
--    its description, and one code pays one thing: not a second rider payment, not a sale.
-- 2. A Cashier sees no profit and no business email inbox. Home (home.view, where profit is) and
--    reports.profit are not in the Cashier default; email.inbox and email.reply come out of it.
--    Existing businesses' Cashier roles are set the same way. dashboard.view stays: it is the Shift
--    screen (clock in and out), not Home.

-- 1. Rider pay code ------------------------------------------------------------------------------
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS payment_code text;
COMMENT ON COLUMN public.expenses.payment_code IS
    'M-Pesa, Airtel Money or bank code of money paid out (rider pay). One code, one live expense.';
CREATE UNIQUE INDEX IF NOT EXISTS expenses_payment_code_once
    ON public.expenses (business_id, payment_code)
    WHERE payment_code IS NOT NULL AND deleted_at IS NULL;

DROP FUNCTION IF EXISTS public.pay_rider(uuid, text, jsonb, text, text, text, text);
CREATE FUNCTION public.pay_rider(
    p_business_id uuid, p_rider_key text, p_items jsonb, p_from text, p_method text,
    p_note text DEFAULT NULL, p_reference_id text DEFAULT NULL, p_payment_code text DEFAULT NULL)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
AS $$
DECLARE
    v_me     public.employees;
    v_exp    public.expenses;
    v_total  numeric;
    v_count  integer;
    v_name   text;
    v_method text;
    v_source text;
    v_code   text;
    v_by     text;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    IF p_from = 'petty_cash' THEN
        PERFORM public.assert_permission(p_business_id, 'pettycash.record', 'expenses.create');
        v_method := 'Cash';
        v_source := 'petty_cash';
    ELSIF p_from = 'account' THEN
        PERFORM public.assert_permission(p_business_id, 'expenses.create');
        v_method := p_method;
        v_source := 'expense';
        IF v_method IS NULL OR v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
            RAISE EXCEPTION 'Choose Cash, M-Pesa, Airtel Money, Card or Bank.';
        END IF;
    ELSE
        RAISE EXCEPTION 'Choose petty cash or an account to pay from.';
    END IF;

    IF p_reference_id IS NOT NULL THEN
        SELECT * INTO v_exp FROM public.expenses WHERE business_id = p_business_id AND reference_id = p_reference_id;
        IF FOUND THEN
            RETURN jsonb_build_object('expenseId', v_exp.id, 'amount', v_exp.amount);
        END IF;
    END IF;

    -- The code of the money sent, for M-Pesa, Airtel Money and Bank.
    IF v_method IN ('M-Pesa', 'Airtel Money', 'Bank') THEN
        v_code := public.fn_tidy_payment_ref(p_payment_code);
        IF v_code IS NULL THEN
            RAISE EXCEPTION 'Record the money first: enter the % code of this payment.',
                CASE v_method WHEN 'Bank' THEN 'bank' ELSE v_method END;
        END IF;
        IF length(v_code) < 6 OR length(v_code) > 40 OR v_code !~ '^[A-Z0-9/_.-]+$' THEN
            RAISE EXCEPTION 'That payment code doesn''t look right. Check it against the message (letters and numbers, at least 6).';
        END IF;
        IF EXISTS (SELECT 1 FROM public.expenses WHERE business_id = p_business_id
                   AND payment_code = v_code AND deleted_at IS NULL) THEN
            RAISE EXCEPTION 'The code % already paid something. Check the message again.', v_code;
        END IF;
        IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.business_id = p_business_id
                   AND t.payment_ref = v_code AND t.deleted_at IS NULL) THEN
            RAISE EXCEPTION 'The code % is a sale''s code. Enter the code of the money you sent.', v_code;
        END IF;
    END IF;

    -- One payment at a time per rider, so the same delivery is never paid twice.
    PERFORM pg_advisory_xact_lock(hashtext(p_business_id::text || '|rider|' || p_rider_key));

    CREATE TEMP TABLE IF NOT EXISTS _rider_pay ON COMMIT DROP AS
        SELECT * FROM public.fn_rider_pay_items(p_business_id) WITH NO DATA;
    TRUNCATE _rider_pay;
    INSERT INTO _rider_pay
    SELECT i.* FROM public.fn_rider_pay_items(p_business_id) i
    WHERE i.rider_key = p_rider_key AND i.balance > 0
      AND (p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
           OR (i.kind || ':' || i.item_id::text) IN (SELECT jsonb_array_elements_text(p_items)));

    SELECT COALESCE(SUM(balance), 0), COUNT(*), (array_agg(rider_name ORDER BY item_date DESC))[1]
    INTO v_total, v_count, v_name FROM _rider_pay;
    IF v_total <= 0 THEN
        RAISE EXCEPTION 'Nothing to pay this rider. Refresh the list.';
    END IF;
    IF v_source = 'petty_cash' AND v_total > 1000000 THEN
        RAISE EXCEPTION 'That amount is too large for petty cash. Pay it from an account.';
    END IF;

    v_me := public.fn_my_employee(p_business_id);
    v_by := public.fn_my_display_name(p_business_id);

    INSERT INTO public.expenses (
        business_id, category, amount, description, date, staff_name, payment_method, source,
        employee_id, reference_id, last_modified_by, rider_payment, payment_code
    ) VALUES (
        p_business_id, 'Rider pay', round(v_total, 2),
        v_name || ' · ' || v_count || CASE WHEN v_count = 1 THEN ' delivery' ELSE ' deliveries' END
            || COALESCE(' · ' || v_code, '')
            || COALESCE(' · ' || NULLIF(btrim(COALESCE(p_note, '')), ''), ''),
        NOW(), v_by, v_method, v_source,
        v_me.id, p_reference_id, v_by, true, v_code
    ) RETURNING * INTO v_exp;

    INSERT INTO public.rider_pay_links (business_id, expense_id, kind, item_id, rider_key, rider_name, amount)
    SELECT p_business_id, v_exp.id, r.kind, r.item_id, p_rider_key, v_name, round(r.balance, 2)
    FROM _rider_pay r;
    -- Post again now the links exist, so the books name the rider whatever the trigger timing.
    UPDATE public.expenses SET updated_at = NOW() WHERE id = v_exp.id;

    RETURN jsonb_build_object('expenseId', v_exp.id, 'amount', v_exp.amount, 'deliveries', v_count,
                              'rider', v_name, 'code', v_code);
END;
$$;
ALTER FUNCTION public.pay_rider(uuid, text, jsonb, text, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.pay_rider(uuid, text, jsonb, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_rider(uuid, text, jsonb, text, text, text, text, text) TO authenticated;

-- 2. Cashier: no profit, no business inbox ---------------------------------------------------------
-- New businesses (src/utils/permissions.ts SYSTEM_ROLES holds the same list).
INSERT INTO public.role_default_permissions (role, permissions) VALUES
('Cashier', ARRAY['ai.use', 'business.view', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.schedules', 'customers.view', 'dashboard.view', 'ingredients.view', 'inventory.receive_stock', 'inventory.view', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.create', 'orders.update', 'orders.view', 'payments.airtel', 'payments.card', 'payments.cash', 'payments.mpesa', 'payments.verify', 'pettycash.record', 'pos.apply_promotion', 'pos.cancel_sale', 'pos.close_shift', 'pos.create_sale', 'pos.discount', 'pos.open_shift', 'pos.walkin_customer', 'products.view', 'settings.theme'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;

-- Existing businesses: their Cashier role is set to not granted for these, whatever it was.
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT b.business_id, 'Cashier', p.permission, false
FROM (SELECT DISTINCT business_id FROM public.role_permissions WHERE role = 'Cashier') b
CROSS JOIN (VALUES ('home.view'), ('reports.profit'), ('email.inbox'), ('email.reply')) AS p(permission)
ON CONFLICT (business_id, role, permission) DO UPDATE SET granted = false;
