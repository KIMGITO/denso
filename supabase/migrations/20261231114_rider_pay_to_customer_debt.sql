-- ===================================================================
-- Rider pay on regular orders is added to the customer's bill (total)
-- and, if paid on Credit_Debt, reflected on the customer's debt balance.
-- ===================================================================

<<<<<<< HEAD
=======
DROP FUNCTION IF EXISTS public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, integer, text, text);
DROP FUNCTION IF EXISTS public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, double precision, text, text);

>>>>>>> 3fbc6d58 (fix:  ' wiped ')
CREATE OR REPLACE FUNCTION public.deliver_regular_orders(
    p_business_id uuid,
    p_customer_id uuid,
    p_day date,
    p_lines jsonb,
    p_payment_method text,
    p_rider_name text,
    p_rider_pay numeric,
    p_reference_id text,
    p_note text
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today          date := public.fn_nairobi_today();
    v_by             text := public.fn_my_name();
    v_c              public.customers%ROWTYPE;
    v_line           jsonb;
    v_o              public.regular_orders%ROWTYPE;
    v_p              public.products%ROWTYPE;
    v_qty            numeric(12,3);
    v_items          jsonb := '[]'::jsonb;
    v_done           jsonb := '[]'::jsonb;
    v_subtotal       numeric(14,2) := 0;
    v_tax            numeric(14,2) := 0;
    v_rider_pay      numeric(14,2) := 0;
    v_final          numeric(14,2);
    v_delivery       boolean := FALSE;
    v_tx             uuid;
    v_method         public.payment_method;
    v_ref            text := NULLIF(trim(COALESCE(p_reference_id, '')), '');
    v_rider_name     text := COALESCE(NULLIF(trim(COALESCE(p_rider_name, '')), ''), 'unknown');
    v_note           text;
    v_wallet_after   numeric(14,2);
    v_debt_after     numeric(14,2);
BEGIN
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale');
    IF v_ref IS NULL THEN RAISE EXCEPTION 'Missing reference.'; END IF;

    SELECT id INTO v_tx FROM public.transactions
    WHERE business_id = p_business_id AND reference_id = v_ref AND deleted_at IS NULL;
    IF FOUND THEN RETURN v_tx; END IF;

    IF p_day IS NULL OR p_day > v_today THEN RAISE EXCEPTION 'You can only mark today or an earlier day delivered.'; END IF;
    IF p_day < v_today - 31 THEN RAISE EXCEPTION 'That day is too long ago. Record it as a normal sale.'; END IF;
    BEGIN
        v_method := p_payment_method::public.payment_method;
    EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Choose how it was paid.';
    END;
    IF v_method NOT IN ('Credit_Debt', 'Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'Choose how it was paid.';
    END IF;
    IF COALESCE(p_rider_pay, 0) < 0 THEN RAISE EXCEPTION 'Rider pay can''t be negative.'; END IF;

    SELECT * INTO v_c FROM public.customers WHERE id = p_customer_id AND business_id = p_business_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found at this branch.'; END IF;
    IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
        RAISE EXCEPTION 'Nothing to deliver.';
    END IF;

    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
        v_qty := round(COALESCE((v_line->>'quantity')::numeric, 0), 3);
        CONTINUE WHEN v_qty <= 0;
        IF v_qty > 100000 THEN RAISE EXCEPTION 'Check the quantities.'; END IF;
        SELECT * INTO v_o FROM public.regular_orders
        WHERE id = (v_line->>'orderId')::uuid AND business_id = p_business_id
          AND customer_id = p_customer_id AND deleted_at IS NULL
        FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Regular order not found for this customer.'; END IF;
        IF v_o.status IN ('requested', 'declined') THEN RAISE EXCEPTION 'That regular order is not approved.'; END IF;
        IF EXISTS (SELECT 1 FROM public.regular_order_days WHERE regular_order_id = v_o.id AND day = p_day AND status = 'delivered') THEN
            RAISE EXCEPTION 'Already marked delivered for that day.';
        END IF;
        SELECT * INTO v_p FROM public.products WHERE id = v_o.product_id AND deleted_at IS NULL;
        IF NOT FOUND THEN RAISE EXCEPTION 'A product on this order was removed.'; END IF;

        v_items := v_items || jsonb_build_array(jsonb_build_object(
            'product_id', v_p.id, 'product_name', v_p.name, 'unit_price', v_p.price,
            'quantity', v_qty, 'discount_percentage', 0));
        v_done := v_done || jsonb_build_array(jsonb_build_object('orderId', v_o.id, 'quantity', v_qty));
        v_subtotal := v_subtotal + round(v_p.price * v_qty, 2);
        v_delivery := v_delivery OR v_o.fulfilment = 'delivery';
    END LOOP;
    IF jsonb_array_length(v_items) = 0 THEN RAISE EXCEPTION 'Enter a quantity to deliver.'; END IF;

    IF public.vat_allowed(p_business_id) THEN
        v_tax := round(v_subtotal * COALESCE((SELECT tax_percentage FROM public.businesses WHERE id = p_business_id), 0) / 100, 2);
    END IF;
    v_rider_pay := CASE WHEN v_delivery THEN COALESCE(p_rider_pay, 0) ELSE 0 END;
    v_final := v_subtotal + v_tax + v_rider_pay;
    v_note := 'Regular order for ' || to_char(p_day, 'Dy DD Mon') || COALESCE('. ' || NULLIF(trim(COALESCE(p_note, '')), ''), '');

<<<<<<< HEAD
    -- Pass v_rider_pay as delivery_fee (and 0 for the internal rider_pay arg so it isn't double-counted
    -- if process_customer_transaction adds rider_pay separately; verify its body if your tests assert delivery_fee).
=======
>>>>>>> 3fbc6d58 (fix:  ' wiped ')
    v_tx := public.process_customer_transaction(
        p_business_id, p_customer_id, v_c.name, NULL, v_by,
        v_subtotal, 0, v_tax, v_final,
        CASE WHEN v_method = 'Credit_Debt' THEN 0 ELSE v_final END,
        v_method, NOW(), v_note,
        v_delivery, v_rider_pay, NULLIF(trim(COALESCE(p_rider_name, '')), ''), v_ref, v_items,
        'free', 0, NULL);

    IF v_delivery THEN
        UPDATE public.transactions SET delivery_status = 'delivered', delivered_at = NOW()
        WHERE id = v_tx AND delivery_status IS DISTINCT FROM 'delivered';
    END IF;

<<<<<<< HEAD
    -- Only record a separate rider-pay debt_creation entry if process_customer_transaction
    -- does not already post Credit_Debt balances for delivery fees.
=======
>>>>>>> 3fbc6d58 (fix:  ' wiped ')
    IF v_rider_pay > 0 AND v_method = 'Credit_Debt' THEN
        SELECT wallet_balance, debt_balance INTO v_wallet_after, v_debt_after
        FROM public.customers WHERE id = p_customer_id;

        INSERT INTO public.customer_ledger
            (business_id, customer_id, type, amount, wallet_balance, debt_balance,
             recorded_by, note, transaction_id, reference_id)
        VALUES (
            p_business_id, p_customer_id, 'debt_creation', v_rider_pay,
            v_wallet_after, v_debt_after,
            v_by,
            'Rider pay for regular order delivered on ' || to_char(p_day, 'Dy DD Mon') || ' (rider: ' || v_rider_name || ')',
            v_tx,
            'tx-' || v_tx::text || '-rider-pay'
        )
        ON CONFLICT (business_id, reference_id) WHERE reference_id IS NOT NULL DO NOTHING;
    END IF;

    INSERT INTO public.regular_order_days (business_id, regular_order_id, day, status, quantity, transaction_id, by_name, message)
    SELECT p_business_id, (d->>'orderId')::uuid, p_day, 'delivered', (d->>'quantity')::numeric, v_tx, v_by, NULL
    FROM jsonb_array_elements(v_done) d
    ON CONFLICT (regular_order_id, day) DO UPDATE
    SET status = 'delivered', quantity = EXCLUDED.quantity, transaction_id = EXCLUDED.transaction_id,
        by_name = EXCLUDED.by_name, message = NULL;

    PERFORM public.fn_regular_orders_quiet(p_business_id);
    RETURN v_tx;
END;
$$;

REVOKE ALL ON FUNCTION public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text) TO authenticated, service_role;