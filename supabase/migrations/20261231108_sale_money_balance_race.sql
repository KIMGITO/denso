-- 20261231108: the Payments balance fell behind the books when several sales saved at the same moment.
-- fn_process_completed_transaction read money_assets.balance, then wrote balance + sale total, so two
-- sales reading the same balance kept only one of the two amounts. The books and payment_asset_ledger
-- kept every sale, so Finance > Checks showed the money accounts off (found 2027-01-01 on the test DB
-- after the volume test: Cash KSh 1,200.00 and M-Pesa KSh 500.00 short in one shop).
-- Fix: add to the balance in one statement (row lock makes sales wait their turn).
-- Repair: a balance that differs from the sum of its own ledger rows is reset to that sum, with no
-- new ledger row (the ledger rows already record every movement).

CREATE OR REPLACE FUNCTION public.fn_process_completed_transaction()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    points_earned INTEGER;
    v_debt_amt    NUMERIC(14,2);
    v_asset_id     UUID;
    v_asset_before NUMERIC(14,2);
    v_asset_after  NUMERIC(14,2);
    v_method       TEXT;
BEGIN
    -- 1. Loyalty points (see fn_sale_points)
    IF NEW.customer_id IS NOT NULL THEN
        points_earned := public.fn_sale_points(NEW.final_total, NEW.delivery_fee, NEW.payment_method, NEW.wallet_applied);
        UPDATE public.customers
        SET loyalty_points = COALESCE(loyalty_points, 0) + points_earned,
            purchases_count = purchases_count + 1
        WHERE id = NEW.customer_id;
    END IF;

    -- 2. Shift sales
    IF NEW.staff_id IS NOT NULL THEN
        UPDATE public.shifts
        SET sales_count = sales_count + 1,
            sales_total = sales_total + NEW.final_total
        WHERE employee_id = NEW.staff_id AND status = 'Active' AND deleted_at IS NULL;
    END IF;

    -- 3. Money Asset Tracking
    v_method := CASE
        WHEN NEW.payment_method = 'Airtel Money' THEN 'Airtel Money'
        WHEN NEW.payment_method = 'M-Pesa' THEN 'M-Pesa'
        WHEN NEW.payment_method = 'Card' THEN 'Card'
        WHEN NEW.payment_method = 'Bank' THEN 'Bank'
        WHEN NEW.payment_method = 'Cash' THEN 'Cash'
        ELSE 'Cash'
    END;

    IF NEW.payment_method NOT IN ('Credit_Debt', 'Credit') AND NEW.final_total > 0 THEN
        -- One atomic add (20261231108). The old read-then-write lost sales when several saved at once.
        INSERT INTO public.money_assets (business_id, method, balance, last_payment_at)
        VALUES (NEW.business_id, v_method, NEW.final_total, NEW.timestamp)
        ON CONFLICT (business_id, method)
        DO UPDATE SET balance = money_assets.balance + EXCLUDED.balance,
                      last_payment_at = EXCLUDED.last_payment_at,
                      updated_at = NOW()
        RETURNING id, balance INTO v_asset_id, v_asset_after;
        v_asset_before := v_asset_after - NEW.final_total;

        INSERT INTO public.payment_asset_ledger (
            business_id, asset_id, transaction_id, type, amount,
            balance_before, balance_after, description, method
        )
        VALUES (
            NEW.business_id, v_asset_id, NEW.id, 'Credit', NEW.final_total,
            v_asset_before, v_asset_after, 'POS Sale: ' || NEW.id, v_method
        );
    END IF;

    -- 4. Debt / wallet settlement
    IF NEW.customer_id IS NOT NULL AND NEW.payment_method IN ('Credit_Debt', 'Credit') THEN
        v_debt_amt := NEW.final_total - COALESCE(NEW.amount_paid, 0) - COALESCE(NEW.wallet_applied, 0);
        IF COALESCE(NEW.wallet_applied, 0) > 0 THEN
            UPDATE public.customers SET wallet_balance = wallet_balance - NEW.wallet_applied WHERE id = NEW.customer_id;
        END IF;
        IF v_debt_amt > 0 THEN
            INSERT INTO public.credit_payments (business_id, transaction_id, customer_id, customer_name, amount_owed, amount_paid, status, recorded_by)
            VALUES (NEW.business_id, NEW.id, NEW.customer_id, COALESCE(NEW.customer_name, 'Unknown'), v_debt_amt, 0, 'Open', NEW.staff_name);
            UPDATE public.customers SET debt_balance = debt_balance + v_debt_amt WHERE id = NEW.customer_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

UPDATE public.money_assets ma
SET balance = l.total, updated_at = NOW()
FROM (SELECT asset_id, SUM(amount) AS total FROM public.payment_asset_ledger GROUP BY asset_id) l
WHERE l.asset_id = ma.id AND ma.balance <> l.total;
