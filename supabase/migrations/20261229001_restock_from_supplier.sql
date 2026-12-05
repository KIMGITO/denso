-- Stock you bought always moves the books and the money (audit docs/audits/STOCK_BOOKS_AUDIT_2026-12-05.md).
--
-- Before: Inventory > Adjust stock > Restock raised the count but posted nothing to the books and
-- recorded no supplier or payment. Sales then took the cost out of the books' Stock account, so it
-- went below zero (La Dicha: KSh -23,870.00 against KSh 11,130.00 on the shelf).
--
-- 1. restock_from_supplier: Restock asks who supplied it, what one unit cost and how it was paid (or
--    that it is owed). It reuses the buying records, so no new books source type: purchase -> goods
--    received (Stock / Goods not yet billed) -> supplier bill (-> We owe suppliers) -> bill payment
--    (We owe suppliers / money account, and the Payments balance).
-- 2. adjust_stock_manually / adjust_stock_bulk refuse a plain Restock (only counts and damage stay)
--    and refuse damage larger than the stock instead of quietly stopping at 0.
-- 3. A sale for more than the stock is refused instead of quietly stopping the count at 0 (the books
--    took the cost of the full quantity, so they drifted below the shelf).

-- 1 ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.restock_from_supplier(
    p_product_id    uuid,
    p_quantity      numeric,
    p_unit_cost     numeric,
    p_supplier_id   uuid,
    p_supplier_name text,
    p_paid_method   text DEFAULT NULL,
    p_reference     text DEFAULT NULL,
    p_note          text DEFAULT NULL,
    p_update_cost   boolean DEFAULT true
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_prod    public.products%ROWTYPE;
    v_qty     NUMERIC := round(COALESCE(p_quantity, 0), 1);
    v_cost    NUMERIC := round(COALESCE(p_unit_cost, 0), 2);
    v_total   NUMERIC;
    v_name    TEXT := NULLIF(trim(COALESCE(p_supplier_name, '')), '');
    v_method  TEXT := NULLIF(trim(COALESCE(p_paid_method, '')), '');
    v_note    TEXT := NULLIF(trim(COALESCE(p_note, '')), '');
    v_ref     TEXT := NULLIF(trim(COALESCE(p_reference, '')), '');
    v_me      TEXT;
    v_pid     UUID;
    v_item    UUID;
    v_recv    JSONB;
    v_bill    JSONB;
    v_pay     UUID;
BEGIN
    SELECT * INTO v_prod FROM public.products WHERE id = p_product_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'That product was not found.'; END IF;
    PERFORM public.assert_business_member(v_prod.business_id);
    PERFORM public.assert_permission(v_prod.business_id, 'inventory.adjust_stock', 'inventory.receive_stock');
    PERFORM public.assert_permission(v_prod.business_id, 'purchases.create', 'purchases.manage');

    IF v_qty <= 0 THEN RAISE EXCEPTION 'Enter how much arrived.'; END IF;
    IF v_cost <= 0 THEN RAISE EXCEPTION 'Enter what one % cost.', COALESCE(NULLIF(v_prod.unit, ''), 'unit'); END IF;
    v_total := round(v_qty * v_cost, 2);
    IF v_method IS NOT NULL AND v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'Choose how it was paid: Cash, M-Pesa, Airtel Money, Card, Bank, or not paid yet.';
    END IF;
    IF p_supplier_id IS NOT NULL THEN
        SELECT name INTO v_name FROM public.suppliers WHERE id = p_supplier_id AND business_id = v_prod.business_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'That supplier was not found.'; END IF;
    END IF;
    IF v_name IS NULL THEN RAISE EXCEPTION 'Name the supplier.'; END IF;
    IF public.fn_needs_approval(v_prod.business_id, v_total) THEN
        RAISE EXCEPTION 'KSh % is above your buying limit. Order it through Buying so it can be approved.',
            trim(to_char(v_total, 'FM999,999,999,990.00'));
    END IF;

    v_me := public.fn_my_display_name(v_prod.business_id);
    PERFORM public.fn_buying_ctx();
    INSERT INTO public.purchases (business_id, supplier_id, supplier_name, total_amount, status, ordered_at,
                                  approved_amount, notes, created_by)
    VALUES (v_prod.business_id, p_supplier_id, v_name, v_total, 'Ordered', NOW(), v_total,
            'Restock from Inventory' || COALESCE(' · ' || v_note, ''), v_me)
    RETURNING id INTO v_pid;
    INSERT INTO public.purchase_items (purchase_id, name, quantity, unit, price, product_id)
    VALUES (v_pid, v_prod.name, v_qty, COALESCE(NULLIF(v_prod.unit, ''), 'Unit'), v_cost, v_prod.id)
    RETURNING id INTO v_item;

    v_recv := public.receive_purchase_lines(v_pid, jsonb_build_array(jsonb_build_object('itemId', v_item, 'received', v_qty)),
                                            v_note, COALESCE(p_update_cost, true));
    v_bill := public.create_supplier_bill(v_prod.business_id, jsonb_build_object(
        'purchaseId', v_pid, 'subtotal', v_total, 'vatTotal', 0,
        'billDate', public.sd_today(), 'dueDate', public.sd_today(),
        'supplierInvoiceNo', v_ref, 'note', v_note));
    IF v_method IS NOT NULL THEN
        v_pay := public.record_bill_payment((v_bill->>'id')::UUID, v_total, v_method, v_ref, v_note, NULL);
    END IF;

    RETURN jsonb_build_object('purchaseId', v_pid, 'receipt', v_recv->>'number', 'billId', v_bill->>'id',
        'bill', v_bill->>'number', 'paymentId', v_pay, 'total', v_total, 'owed', v_method IS NULL);
END;
$$;

ALTER FUNCTION public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean) TO authenticated, service_role;

-- 2 ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_manual_adjust_one(
    p_product_id uuid, p_adj_type public.inventory_adjustment_type, p_quantity numeric, p_reason text, p_staff_name text
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_old  NUMERIC(14,3);
    v_new  NUMERIC(14,3);
    v_biz  UUID;
    v_name TEXT;
    v_unit TEXT;
    v_qty  NUMERIC := round(COALESCE(p_quantity, 0), 1);
BEGIN
    SELECT stock, business_id, name, unit INTO v_old, v_biz, v_name, v_unit
    FROM public.products WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found: %', p_product_id; END IF;

    IF p_adj_type::TEXT = 'Restock' THEN
        RAISE EXCEPTION 'Stock you bought goes in with Restock from supplier, so the books and the money record it.';
    ELSIF p_adj_type::TEXT = 'Damage' THEN
        IF v_qty <= 0 THEN RAISE EXCEPTION 'Enter how much was damaged.'; END IF;
        IF v_qty > v_old THEN
            RAISE EXCEPTION 'Only % % of % in stock, so % can''t be damaged.', public.fn_qty(v_old), v_unit, v_name, public.fn_qty(v_qty);
        END IF;
        v_new := v_old - v_qty;
    ELSIF p_adj_type::TEXT = 'Reconciliation' THEN
        IF v_qty < 0 THEN RAISE EXCEPTION 'A count can''t be below zero.'; END IF;
        v_new := v_qty;
    ELSE
        RAISE EXCEPTION 'Choose damage or a stock count.';
    END IF;

    UPDATE public.products SET stock = v_new, updated_at = NOW() WHERE id = p_product_id;
    INSERT INTO public.inventory_adjustments
        (business_id, product_id, product_name, type, quantity_adjusted, previous_stock, new_stock, reason, staff_name)
    VALUES (v_biz, p_product_id, v_name, p_adj_type, v_new - v_old, v_old, v_new, p_reason, p_staff_name);
END;
$$;

ALTER FUNCTION public.fn_manual_adjust_one(uuid, public.inventory_adjustment_type, numeric, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_manual_adjust_one(uuid, public.inventory_adjustment_type, numeric, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.adjust_stock_manually(p_product_id uuid, p_employee_id uuid, p_staff_name text, p_adj_type public.inventory_adjustment_type, p_quantity numeric, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    PERFORM public.assert_permission((SELECT business_id FROM public.products WHERE id = p_product_id), 'inventory.adjust_stock');
    PERFORM public.assert_business_member((SELECT business_id FROM public.products WHERE id = p_product_id));
    PERFORM public.fn_manual_adjust_one(p_product_id, p_adj_type, p_quantity, p_reason, p_staff_name);
END;
$$;

CREATE OR REPLACE FUNCTION public.adjust_stock_bulk(p_adjustments jsonb, p_employee_id uuid, p_staff_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_adj JSONB;
BEGIN
    PERFORM public.assert_permission(pr.business_id, 'inventory.adjust_stock') FROM public.products pr WHERE pr.id IN (SELECT (e->>'product_id')::UUID FROM jsonb_array_elements(p_adjustments) e);
    PERFORM public.assert_business_member(pr.business_id) FROM public.products pr WHERE pr.id IN (SELECT (e->>'product_id')::UUID FROM jsonb_array_elements(p_adjustments) e);
    FOR v_adj IN SELECT * FROM jsonb_array_elements(p_adjustments)
    LOOP
        PERFORM public.fn_manual_adjust_one((v_adj->>'product_id')::UUID, (v_adj->>'type')::public.inventory_adjustment_type,
                                            (v_adj->>'quantity')::NUMERIC, v_adj->>'reason', p_staff_name);
    END LOOP;
END;
$$;

-- 3 ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_process_transaction_item() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_old_stock   NUMERIC(14,3);
    v_prod_name   TEXT;
    v_unit        TEXT;
    v_business_id UUID;
    v_staff_name  TEXT;
BEGIN
    SELECT business_id, staff_name INTO v_business_id, v_staff_name
    FROM public.transactions WHERE id = NEW.transaction_id;

    SELECT stock, name, unit INTO v_old_stock, v_prod_name, v_unit
    FROM public.products WHERE id = NEW.product_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION '% is no longer a product here.', COALESCE(NEW.product_name, 'An item');
    END IF;
    IF NEW.quantity > v_old_stock THEN
        RAISE EXCEPTION 'Not enough %: only % % in stock, the sale has %.',
            COALESCE(v_prod_name, NEW.product_name), public.fn_qty(v_old_stock), v_unit, public.fn_qty(NEW.quantity)
            USING ERRCODE = 'P0001', HINT = 'not_enough_stock';
    END IF;

    UPDATE public.products SET stock = v_old_stock - NEW.quantity, updated_at = NOW() WHERE id = NEW.product_id;

    INSERT INTO public.inventory_adjustments
        (business_id, product_id, product_name, type, quantity_adjusted,
         previous_stock, new_stock, reason, reference_number, staff_name)
    VALUES (v_business_id, NEW.product_id, COALESCE(v_prod_name, NEW.product_name), 'Reconciliation', -NEW.quantity,
            v_old_stock, v_old_stock - NEW.quantity, 'Sold', public.fn_receipt_number(NEW.transaction_id),
            COALESCE(v_staff_name, 'System'));
    RETURN NEW;
END;
$$;
