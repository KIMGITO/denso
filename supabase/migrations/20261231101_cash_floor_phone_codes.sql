-- Three rules found while testing Kaykays on test (2027-01-01):
-- 1. Cash money can't go below 0: a payment out that needs more cash than the app has recorded is
--    refused (record the cash coming in first, count the drawer on Reconcile, or pay another way).
-- 2. Staff can't add a second customer with the same phone (website sign-ups still only flag it).
-- 3. A debt payment or wallet top-up by M-Pesa, Airtel Money or Bank needs the payment code, like a
--    sale. The code becomes the payment's reference, so one code pays one thing.

-- 1. Cash floor -----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_post_money_asset(p_business_id uuid, p_method text, p_delta numeric, p_description text, p_payment_id uuid DEFAULT NULL::uuid, p_expense_id uuid DEFAULT NULL::uuid, p_recorded_by text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_method   TEXT := CASE WHEN p_method = 'Mobile_Wallet' THEN 'M-Pesa' WHEN p_method = 'Other' THEN 'Cash' ELSE p_method END;
    v_asset_id UUID;
    v_after    NUMERIC(14,2);
BEGIN
    IF COALESCE(p_delta, 0) = 0 THEN
        RETURN;
    END IF;
    -- The business is being deleted along with this row: nothing to post to.
    IF NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = p_business_id) THEN
        RETURN;
    END IF;
    IF v_method IS NULL OR v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank', 'Paystack') THEN
        RAISE EXCEPTION 'Choose Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;

    INSERT INTO public.money_assets (business_id, method, balance)
    VALUES (p_business_id, v_method, p_delta)
    ON CONFLICT (business_id, method)
    DO UPDATE SET balance = money_assets.balance + p_delta, updated_at = NOW()
    RETURNING id, balance INTO v_asset_id, v_after;

    -- Cash can't go below 0. Raising undoes the update above.
    IF v_method = 'Cash' AND p_delta < 0 AND v_after < 0 THEN
        RAISE EXCEPTION 'Not enough cash: the app has KSh % in cash, this needs KSh %. Record the cash coming in first (or count the drawer on Payments, Reconcile), or pay another way.',
            to_char(v_after - p_delta, 'FM999,999,999,990.00'), to_char(-p_delta, 'FM999,999,999,990.00');
    END IF;

    INSERT INTO public.payment_asset_ledger (
        business_id, asset_id, payment_id, expense_id, type, method, amount,
        balance_before, balance_after, description, recorded_by
    )
    VALUES (
        p_business_id, v_asset_id, p_payment_id, p_expense_id,
        CASE WHEN p_delta > 0 THEN 'Credit' ELSE 'Debit' END, v_method, p_delta,
        v_after - p_delta, v_after, p_description, p_recorded_by
    );
END;
$function$;

-- 2. One customer per phone (staff) ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_customer_phone_once()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_name text;
BEGIN
    -- Only staff typing in the app; website sign-ups and merges run as the owner and are flagged instead.
    IF current_user <> 'authenticated' OR NEW.deleted_at IS NOT NULL OR public.fn_phone_key(NEW.phone) IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND public.fn_phone_key(OLD.phone) IS NOT DISTINCT FROM public.fn_phone_key(NEW.phone)
       AND OLD.deleted_at IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT c.name INTO v_name FROM public.customers c
    WHERE c.business_id = NEW.business_id AND c.id <> NEW.id AND c.deleted_at IS NULL
      AND c.merged_into_id IS NULL
      AND public.fn_phone_key(c.phone) = public.fn_phone_key(NEW.phone)
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'A customer with this phone already exists: %. Open that customer instead.', v_name;
    END IF;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_customer_phone_once ON public.customers;
CREATE TRIGGER trg_customer_phone_once
    BEFORE INSERT OR UPDATE OF phone, deleted_at ON public.customers
    FOR EACH ROW EXECUTE FUNCTION public.fn_customer_phone_once();

-- 3. Payment code on debt payments and wallet top-ups ---------------------------------------------
-- The code for M-Pesa, Airtel Money and Bank; NULL for the others. Raises when it's missing,
-- malformed or already used (a sale or another payment). Same wording as the till.
CREATE OR REPLACE FUNCTION public.fn_customer_payment_code(p_business_id uuid, p_method text, p_code text, p_customer_id uuid, p_amount numeric)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_code text := public.fn_tidy_payment_ref(p_code);
    v_pay  public.payments%ROWTYPE;
BEGIN
    IF p_method NOT IN ('M-Pesa', 'Airtel Money', 'Bank') THEN
        RETURN NULL;
    END IF;
    IF v_code IS NULL THEN
        RAISE EXCEPTION 'Record the money first: enter the % code of this payment.',
            CASE p_method WHEN 'Bank' THEN 'bank' ELSE p_method END;
    END IF;
    IF length(v_code) < 6 OR length(v_code) > 40 OR v_code !~ '^[A-Z0-9/_.-]+$' THEN
        RAISE EXCEPTION 'That payment code doesn''t look right. Check it against the message (letters and numbers, at least 6).';
    END IF;
    IF EXISTS (SELECT 1 FROM public.transactions t WHERE t.business_id = p_business_id
               AND t.payment_ref = v_code AND t.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'The code % already paid a sale. Check the message again.', v_code;
    END IF;
    SELECT * INTO v_pay FROM public.payments WHERE business_id = p_business_id AND reference_code = v_code;
    IF FOUND AND NOT (v_pay.customer_id IS NOT DISTINCT FROM p_customer_id AND v_pay.amount = round(p_amount, 2)
                      AND v_pay.voided_at IS NULL) THEN
        RAISE EXCEPTION 'The code % is already recorded on Payments. If it came in by itself, attach it to the customer there.', v_code;
    END IF;
    RETURN v_code;
END;
$function$;

DROP FUNCTION IF EXISTS public.process_debt_payment(uuid, uuid, numeric, text, text, text, text);
CREATE FUNCTION public.process_debt_payment(p_business_id uuid, p_customer_id uuid, p_amount numeric, p_method text, p_recorded_by text, p_note text, p_reference_id text, p_payment_code text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_amount NUMERIC(14,2) := round(COALESCE(p_amount, 0), 2);
    v_ref    TEXT := COALESCE(NULLIF(trim(p_reference_id), ''), 'debt-pay-' || gen_random_uuid());
    v_code   TEXT;
    v_cust   public.customers%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.debts', 'payments.cash');
    PERFORM public.assert_business_member(p_business_id);

    -- Already recorded (old ledger-only rows, or a payment with this reference): safe to retry.
    IF EXISTS (SELECT 1 FROM public.customer_ledger WHERE business_id = p_business_id AND reference_id = v_ref)
       OR EXISTS (SELECT 1 FROM public.payments WHERE business_id = p_business_id AND reference_code = v_ref) THEN
        RETURN;
    END IF;

    SELECT * INTO v_cust FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found: %', p_customer_id;
    END IF;
    IF v_cust.merged_into_id IS NOT NULL THEN
        SELECT * INTO v_cust FROM public.customers WHERE id = v_cust.merged_into_id FOR UPDATE;
    END IF;

    v_code := public.fn_customer_payment_code(p_business_id, p_method, p_payment_code, v_cust.id, v_amount);
    -- The same code sent again for the same customer and amount: already recorded.
    IF v_code IS NOT NULL AND EXISTS (SELECT 1 FROM public.payments WHERE business_id = p_business_id AND reference_code = v_code) THEN
        RETURN;
    END IF;

    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be greater than zero.';
    END IF;
    IF v_amount > COALESCE(v_cust.debt_balance, 0) THEN
        RAISE EXCEPTION 'Cannot pay off more than outstanding debt.';
    END IF;

    PERFORM public.process_business_payment(
        p_business_id, COALESCE(v_code, v_ref), v_amount, p_method, v_cust.name, v_cust.phone, 'Success', NOW(),
        v_cust.id, v_cust.name, 'customer',
        COALESCE(NULLIF(trim(p_note), ''), 'Debt payment via ' || p_method),
        p_recorded_by
    );
END;
$function$;

DROP FUNCTION IF EXISTS public.process_wallet_topup(uuid, uuid, numeric, text, text, text, text);
CREATE FUNCTION public.process_wallet_topup(p_business_id uuid, p_customer_id uuid, p_amount numeric, p_recorded_by text, p_note text, p_reference_id text, p_method text DEFAULT 'Cash'::text, p_payment_code text DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_amount NUMERIC(14,2) := round(COALESCE(p_amount, 0), 2);
    v_method TEXT := COALESCE(NULLIF(trim(p_method), ''), 'Cash');
    v_ref    TEXT := COALESCE(NULLIF(trim(p_reference_id), ''), 'wallet-topup-' || gen_random_uuid());
    v_code   TEXT;
    v_cust   public.customers%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.debts');
    PERFORM public.assert_business_member(p_business_id);

    -- Already recorded (old ledger-only top-ups, or a payment with this reference): safe to retry.
    IF EXISTS (SELECT 1 FROM public.customer_ledger WHERE business_id = p_business_id
                AND reference_id IN (v_ref, v_ref || '-debt-payment', v_ref || '-wallet-topup'))
       OR EXISTS (SELECT 1 FROM public.payments WHERE business_id = p_business_id AND reference_code = v_ref) THEN
        RETURN;
    END IF;
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be greater than zero.';
    END IF;

    SELECT * INTO v_cust FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found: %', p_customer_id;
    END IF;
    IF v_cust.merged_into_id IS NOT NULL THEN
        SELECT * INTO v_cust FROM public.customers WHERE id = v_cust.merged_into_id FOR UPDATE;
    END IF;

    v_code := public.fn_customer_payment_code(p_business_id, v_method, p_payment_code, v_cust.id, v_amount);
    IF v_code IS NOT NULL AND EXISTS (SELECT 1 FROM public.payments WHERE business_id = p_business_id AND reference_code = v_code) THEN
        RETURN;
    END IF;

    -- Debt first, the rest to the wallet; money balance and books from the payment row.
    PERFORM public.process_business_payment(
        p_business_id, COALESCE(v_code, v_ref), v_amount, v_method, v_cust.name, v_cust.phone, 'Success', NOW(),
        v_cust.id, v_cust.name, 'customer',
        COALESCE(NULLIF(trim(p_note), ''), 'Wallet top-up via ' || v_method),
        p_recorded_by
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_customer_payment_code(uuid, text, text, uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.process_debt_payment(uuid, uuid, numeric, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_debt_payment(uuid, uuid, numeric, text, text, text, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.process_wallet_topup(uuid, uuid, numeric, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup(uuid, uuid, numeric, text, text, text, text, text) TO authenticated, service_role;
