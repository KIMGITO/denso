-- One-off repair, La Dicha milk (audit docs/audits/STOCK_BOOKS_AUDIT_2026-12-05.md). Run ONCE on live
-- in the Supabase SQL editor, after migration 20261229001 is live. Moves no stock: the count
-- (115.5 L) is already right; this puts the books and the supplier debt behind it.
--
-- A. The real 250 L delivery of 2 Dec 17:17 (entered as a bare Restock) becomes a received purchase
--    from "Milk supplier" at KSh 70.00 a litre, KSh 17,500.00, not paid yet: purchase, goods-received
--    note and an open supplier bill dated 2 Dec, linked to the existing stock entry.
--    Books: Stock +17,500.00 / We owe suppliers 17,500.00 (through Goods not yet billed).
-- B. This morning's test pair (09:24 +250 L, 09:27 -250 L as Damage) is removed. The Damage had
--    booked a KSh 17,500.00 stock loss; removing it reverses that entry. The count doesn't change.
--
-- Refuses to run twice or against the wrong rows. Prints the check at the end.

BEGIN;
DO $$
DECLARE
    c_biz       CONSTANT uuid := '8251ac9e-6df9-42cc-be39-de5ccfe3c6ec';  -- kaykays La Dicha
    c_restock   CONSTANT uuid := '7af491fe-db77-401f-9cf8-6521863def4d';  -- 2 Dec 17:17, +250 L, real
    c_test_in   CONSTANT uuid := '1246ecfb-ff54-4637-b4ae-87f87f496ce3';  -- 5 Dec 09:24, +250 L, test
    c_test_out  CONSTANT uuid := '15a7d665-1394-4fa3-ae89-1d827cfaaa47';  -- 5 Dec 09:27, -250 L Damage, test
    c_supplier  CONSTANT text := 'Milk supplier';
    c_cost      CONSTANT numeric := 70.00;
    ia     public.inventory_adjustments%ROWTYPE;
    p      public.purchases%ROWTYPE;
    v_unit TEXT;
    v_tot  NUMERIC;
    v_day  DATE;
    v_item UUID;
    v_rec  UUID;
    v_grn  TEXT;
    v_bill UUID;
    v_net  NUMERIC;
BEGIN
    -- A ------------------------------------------------------------------------------------------
    SELECT * INTO ia FROM public.inventory_adjustments
    WHERE id = c_restock AND business_id = c_biz AND type::TEXT = 'Restock' AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Repair A: the 2 Dec restock row was not found.'; END IF;
    IF ia.reference_number IS NOT NULL THEN RAISE EXCEPTION 'Repair A already done (%).', ia.reference_number; END IF;
    SELECT COALESCE(NULLIF(unit, ''), 'Unit') INTO v_unit FROM public.products WHERE id = ia.product_id;
    v_tot := round(ia.quantity_adjusted * c_cost, 2);
    v_day := (ia.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE;

    PERFORM public.fn_buying_ctx();
    INSERT INTO public.purchases (business_id, supplier_name, total_amount, status, date, ordered_at, approved_amount,
                                  received_at, received_by, notes, created_by)
    VALUES (c_biz, c_supplier, v_tot, 'Received', ia.timestamp, ia.timestamp, v_tot, ia.timestamp, ia.staff_name,
            'Restock entered without a supplier on ' || to_char(v_day, 'DD Mon YYYY') || '; recorded 05 Dec 2026 (stock audit)', 'Repair')
    RETURNING * INTO p;
    UPDATE public.purchases SET reference_number = public.fn_purchase_ref(p) WHERE id = p.id RETURNING * INTO p;
    INSERT INTO public.purchase_items (purchase_id, name, quantity, unit, price, product_id, qty_received)
    VALUES (p.id, ia.product_name, ia.quantity_adjusted, v_unit, c_cost, ia.product_id, ia.quantity_adjusted)
    RETURNING id INTO v_item;

    v_grn := public.sd_next_no(c_biz, 'GRN', v_day);
    INSERT INTO public.purchase_receipts (business_id, purchase_id, number, received_at, received_by, note, total_value)
    VALUES (c_biz, p.id, v_grn, ia.timestamp, ia.staff_name, 'Recorded 05 Dec 2026 (stock audit)', v_tot)
    RETURNING id INTO v_rec;
    INSERT INTO public.purchase_receipt_lines (business_id, receipt_id, purchase_item_id, product_id, name, unit, unit_price, qty_received)
    VALUES (c_biz, v_rec, v_item, ia.product_id, ia.product_name, v_unit, c_cost, ia.quantity_adjusted);

    INSERT INTO public.supplier_bills (business_id, number, supplier_name, purchase_id, bill_date, due_date,
                                       subtotal, vat_total, total, receipts_value, difference, status, balance, note, created_by)
    VALUES (c_biz, public.sd_next_no(c_biz, 'BILL', v_day), c_supplier, p.id, v_day, v_day,
            v_tot, 0, v_tot, v_tot, 0, 'open', v_tot, 'Milk delivered ' || to_char(v_day, 'DD Mon YYYY') || ', not paid yet', 'Repair')
    RETURNING id INTO v_bill;
    UPDATE public.purchase_receipts SET bill_id = v_bill WHERE id = v_rec;

    UPDATE public.inventory_adjustments
    SET reason = 'Received from ' || c_supplier, reference_number = v_grn,
        notes = 'Purchase ' || p.reference_number || ' at KSh ' || to_char(c_cost, 'FM999,990.00') || ' per ' || v_unit || ' (recorded 05 Dec 2026)'
    WHERE id = c_restock;

    -- B ------------------------------------------------------------------------------------------
    SELECT SUM(quantity_adjusted) INTO v_net FROM public.inventory_adjustments
    WHERE id IN (c_test_in, c_test_out) AND business_id = c_biz AND deleted_at IS NULL;
    IF (SELECT count(*) FROM public.inventory_adjustments WHERE id IN (c_test_in, c_test_out) AND business_id = c_biz AND deleted_at IS NULL) <> 2 THEN
        RAISE EXCEPTION 'Repair B: the two test rows were not found (or already removed).';
    END IF;
    IF v_net <> 0 THEN RAISE EXCEPTION 'Repair B: the test rows don''t cancel out (net %).', v_net; END IF;
    UPDATE public.inventory_adjustments
    SET deleted_at = NOW(), notes = 'Test entry removed 05 Dec 2026 (stock audit); the count was not changed'
    WHERE id IN (c_test_in, c_test_out);
END;
$$;
COMMIT;

-- Check: books Stock should equal the shelf value, and the books balance.
SELECT
  (SELECT round(SUM(l.debit - l.credit), 2) FROM public.acc_lines l JOIN public.acc_accounts a ON a.id = l.account_id
    WHERE a.business_id = '8251ac9e-6df9-42cc-be39-de5ccfe3c6ec' AND a.system_key = 'inventory') AS books_stock,
  (SELECT round(SUM(stock * cost), 2) FROM public.products
    WHERE business_id = '8251ac9e-6df9-42cc-be39-de5ccfe3c6ec' AND deleted_at IS NULL) AS shelf_value,
  (SELECT round(SUM(debit) - SUM(credit), 2) FROM public.acc_lines
    WHERE business_id = '8251ac9e-6df9-42cc-be39-de5ccfe3c6ec') AS debits_minus_credits;
