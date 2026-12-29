-- 20261231078_ingredients_made_to_order
-- Ingredients that are not sold, and dishes sold without counting them
-- (design docs/superpowers/specs/2026-12-29-ingredients-made-to-order-design.md,
--  audit docs/audits/RECIPES_RESTAURANTS_AUDIT_2026-12-29.md).
--
-- 1. products.sold_to_customers (default true). Off = an ingredient only (raw rice, flour): never on
--    the till or the website (show_on_website is forced off), refused on a sale and a delivery. It
--    stays in stock, restocking, alerts, recipes and the books. Any product, sold or not, can be in
--    a recipe: milk is sold and also goes into yoghurt, from the same stock.
-- 2. products.made_to_order (default false). A dish (plate of pilau) is sold without counting it.
--    Each sale takes its recipe off the ingredients: the latest recipe for the dish, per batch
--    (yield), units converted, waste included (food cost includes waste). Rows are
--    'Production Consumption' with the receipt (or delivery) number and for_product_id = the dish.
--    The sale line's unit_cost is what those ingredients cost, so the sale's existing books entry
--    (Cost of goods sold / Stock) keeps the books equal to the shelf. No new source type.
--    Short ingredients don't stop the sale (stock can't go below 0, products_stock_check): it
--    takes what is there and says so in the row's notes. A kitchen count fixes it later.
--    Turning it on needs stock 0 (its value must leave the books first), and clears the low-stock
--    level. A dish can't be made in batches.
-- 3. Undo: removing a sale or a delivery gives the ingredients back ('Production Reversal', not
--    posted: the removed sale's cost of goods leaves the books with it). A refund "back to stock"
--    of a dish puts nothing back and takes no cost back (cooked food).
-- 4. Website: a dish is always in stock. Daily email and shift report don't call a dish "out of stock".

-- 1 and 2. The two switches --------------------------------------------------------------------
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sold_to_customers boolean NOT NULL DEFAULT true;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS made_to_order boolean NOT NULL DEFAULT false;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_made_to_order_is_sold;
ALTER TABLE public.products ADD CONSTRAINT products_made_to_order_is_sold CHECK (sold_to_customers OR NOT made_to_order);

ALTER TABLE public.transaction_items ADD COLUMN IF NOT EXISTS made_to_order boolean NOT NULL DEFAULT false;
ALTER TABLE public.sales_delivery_lines ADD COLUMN IF NOT EXISTS made_to_order boolean NOT NULL DEFAULT false;
-- The dish an ingredient row was taken for (made to order only).
ALTER TABLE public.inventory_adjustments ADD COLUMN IF NOT EXISTS for_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_inv_adj_for_product_ref ON public.inventory_adjustments (reference_number) WHERE for_product_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_product_switches_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NOT NEW.sold_to_customers THEN
        NEW.show_on_website := false;
        NEW.made_to_order := false;
    END IF;
    IF NEW.made_to_order AND (TG_OP = 'INSERT' OR NOT OLD.made_to_order) THEN
        IF NEW.stock > 0 THEN
            RAISE EXCEPTION '% still has % % in stock. Count it to 0 first (Stock count), so its value leaves the books, then make it made to order.',
                NEW.name, public.fn_qty(NEW.stock), NEW.unit
                USING HINT = 'field:made_to_order';
        END IF;
        NEW.min_stock := 0;
        NEW.reorder_level := NULL;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_0_product_switches ON public.products;
CREATE TRIGGER trg_0_product_switches BEFORE INSERT OR UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.fn_product_switches_guard();

CREATE OR REPLACE FUNCTION public.fn_batch_not_made_to_order() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_name text;
BEGIN
    SELECT name INTO v_name FROM public.products WHERE id = NEW.product_id AND made_to_order;
    IF FOUND THEN
        RAISE EXCEPTION '% is made to order: each sale takes its ingredients, so it isn''t made in batches.', v_name;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_0_batch_not_made_to_order ON public.production_batches;
CREATE TRIGGER trg_0_batch_not_made_to_order BEFORE INSERT ON public.production_batches
    FOR EACH ROW EXECUTE FUNCTION public.fn_batch_not_made_to_order();

-- Refuses an ingredient-only product on a sale or delivery.
CREATE OR REPLACE FUNCTION public.fn_assert_sold(p_product_id uuid) RETURNS void
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE v_name text;
BEGIN
    SELECT name INTO v_name FROM public.products WHERE id = p_product_id AND NOT sold_to_customers;
    IF FOUND THEN
        RAISE EXCEPTION '% is not sold to customers: it is kept as an ingredient. Turn on "Sold to customers" on the product to sell it.', v_name
            USING ERRCODE = 'P0001', HINT = 'not_sold';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_assert_sold(uuid) FROM PUBLIC, anon, authenticated;

-- Takes a dish's recipe off its ingredients for p_qty of the dish. Returns what was taken cost.
CREATE OR REPLACE FUNCTION public.fn_take_recipe(p_business_id uuid, p_product_id uuid, p_qty numeric,
    p_ref text, p_who text) RETURNS numeric
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    d record; v_bom record; i record;
    v_scale numeric; v_need numeric; v_take numeric; v_cost numeric := 0; v_note text;
BEGIN
    SELECT id, name, unit INTO d FROM public.products WHERE id = p_product_id;
    SELECT * INTO v_bom FROM public.bill_of_materials
    WHERE product_id = p_product_id AND business_id = p_business_id
    ORDER BY updated_at DESC, created_at DESC LIMIT 1;
    IF NOT FOUND OR COALESCE(v_bom.yield_quantity, 0) <= 0 THEN RETURN 0; END IF;
    v_scale := public.fn_convert_qty(p_qty, d.unit, v_bom.yield_unit) / v_bom.yield_quantity;
    FOR i IN
        SELECT bi.quantity_required, bi.waste_percentage, bi.unit AS r_unit, p.id, p.name, p.stock, p.cost, p.unit
        FROM public.bom_ingredients bi JOIN public.products p ON p.id = bi.product_id
        WHERE bi.bom_id = v_bom.id AND p.id <> p_product_id ORDER BY p.id FOR UPDATE OF p
    LOOP
        v_need := round(public.fn_convert_qty(i.quantity_required * v_scale, i.r_unit, i.unit)
                        * (1 + COALESCE(i.waste_percentage, 0) / 100.0), 1);
        v_take := LEAST(v_need, GREATEST(i.stock, 0));
        v_note := public.fn_qty(p_qty, d.unit) || ' ' || d.name;
        IF v_take < v_need THEN
            v_note := v_note || '. Short: needed ' || public.fn_qty(v_need, i.unit) || ', only ' || public.fn_qty(v_take, i.unit) || ' was in stock';
        END IF;
        CONTINUE WHEN v_take <= 0 AND v_need <= 0;
        IF v_take > 0 THEN
            UPDATE public.products SET stock = i.stock - v_take, updated_at = now() WHERE id = i.id;
        END IF;
        INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
            previous_stock, new_stock, reason, reference_number, staff_name, notes, for_product_id)
        VALUES (p_business_id, i.id, i.name, 'Production Consumption', -v_take, i.stock, i.stock - v_take,
            'Used for ' || d.name, p_ref, COALESCE(p_who, 'System'), v_note, p_product_id);
        v_cost := v_cost + v_take * COALESCE(i.cost, 0);
    END LOOP;
    RETURN v_cost;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_take_recipe(uuid, uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;

-- Gives back every ingredient taken for dishes under one receipt or delivery number (once).
CREATE OR REPLACE FUNCTION public.fn_give_back_recipe(p_business_id uuid, p_ref text, p_who text, p_reason text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE r record; v_old numeric;
BEGIN
    IF p_ref IS NULL OR EXISTS (SELECT 1 FROM public.inventory_adjustments
        WHERE business_id = p_business_id AND reference_number = p_ref AND for_product_id IS NOT NULL
          AND type = 'Production Reversal') THEN
        RETURN;
    END IF;
    FOR r IN
        SELECT product_id, product_name, for_product_id, -sum(quantity_adjusted) AS qty
        FROM public.inventory_adjustments
        WHERE business_id = p_business_id AND reference_number = p_ref AND for_product_id IS NOT NULL
          AND type = 'Production Consumption' AND deleted_at IS NULL
        GROUP BY product_id, product_name, for_product_id ORDER BY product_id
    LOOP
        CONTINUE WHEN r.qty <= 0;
        SELECT stock INTO v_old FROM public.products WHERE id = r.product_id FOR UPDATE;
        CONTINUE WHEN NOT FOUND;
        UPDATE public.products SET stock = v_old + r.qty, updated_at = now() WHERE id = r.product_id;
        INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
            previous_stock, new_stock, reason, reference_number, staff_name, notes, for_product_id)
        VALUES (p_business_id, r.product_id, r.product_name, 'Production Reversal', r.qty, v_old, v_old + r.qty,
            p_reason, p_ref, COALESCE(p_who, 'System'), 'Ingredients back', r.for_product_id);
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_give_back_recipe(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

-- Selling ------------------------------------------------------------------------------------
-- Before the line is saved: refuse an ingredient, and for a dish take its recipe and cost it.
CREATE OR REPLACE FUNCTION public.fn_set_sale_line_cost() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p record; v_b uuid; v_who text;
BEGIN
    PERFORM public.fn_assert_sold(NEW.product_id);
    SELECT id, cost, made_to_order INTO p FROM public.products WHERE id = NEW.product_id;
    IF FOUND AND p.made_to_order THEN
        SELECT business_id, staff_name INTO v_b, v_who FROM public.transactions WHERE id = NEW.transaction_id;
        NEW.made_to_order := true;
        NEW.unit_cost := round(public.fn_take_recipe(v_b, NEW.product_id, NEW.quantity,
            public.fn_receipt_number(NEW.transaction_id), v_who) / NEW.quantity, 2);
    ELSE
        NEW.made_to_order := false;
        IF NEW.unit_cost IS NULL THEN NEW.unit_cost := p.cost; END IF;
    END IF;
    RETURN NEW;
END;
$$;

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
    -- A dish took its ingredients before it was saved (fn_set_sale_line_cost); it has no stock.
    IF NEW.made_to_order THEN RETURN NEW; END IF;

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

-- A line's dish flag and cost are set by the database, not changed later.
CREATE OR REPLACE FUNCTION public.fn_sale_line_flag_fixed() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.made_to_order := OLD.made_to_order;
    IF OLD.made_to_order THEN NEW.unit_cost := OLD.unit_cost; END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sale_line_flag_fixed ON public.transaction_items;
CREATE TRIGGER trg_sale_line_flag_fixed BEFORE UPDATE ON public.transaction_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_sale_line_flag_fixed();


-- 3. Removing a sale gives a dish's ingredients back -------------------------------------
CREATE OR REPLACE FUNCTION public.fn_sale_void_reverse() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_by  text := COALESCE(NULLIF(NEW.last_modified_by, ''), 'Staff');
    v_ref text := public.fn_receipt_number(NEW.id);
    i     record;
    v_old numeric;
BEGIN
    IF OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL THEN RETURN NEW; END IF;
    -- The money fn_process_completed_transaction added when the sale was saved.
    IF NEW.payment_method NOT IN ('Credit_Debt', 'Credit') AND NEW.final_total > 0 THEN
        PERFORM public.fn_post_money_asset(NEW.business_id, NEW.payment_method::text, -NEW.final_total,
            'Sale removed: ' || v_ref, NULL, NULL, v_by);
    END IF;
    -- The goods go back on the shelf (the books took the cost of goods back already).
    FOR i IN SELECT product_id, product_name, quantity FROM public.transaction_items
             WHERE transaction_id = NEW.id AND product_id IS NOT NULL AND NOT made_to_order LOOP
        SELECT stock INTO v_old FROM public.products WHERE id = i.product_id FOR UPDATE;
        IF FOUND THEN
            UPDATE public.products SET stock = v_old + i.quantity, updated_at = NOW() WHERE id = i.product_id;
            INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                previous_stock, new_stock, reason, reference_number, staff_name, notes)
            VALUES (NEW.business_id, i.product_id, i.product_name, 'Restock', i.quantity, v_old, v_old + i.quantity,
                'Sale removed', v_ref, v_by, 'Goods of removed sale ' || v_ref);
        END IF;
    END LOOP;
    -- A dish's ingredients go back instead (20261231078).
    PERFORM public.fn_give_back_recipe(NEW.business_id, v_ref, v_by, 'Sale removed');
    RETURN NEW;
END;
$$;

-- Quotes and orders: a dish takes its ingredients when delivered --------------------------
CREATE OR REPLACE FUNCTION "public"."deliver_sales_order"("p_order_id" "uuid", "p_lines" "jsonb", "p_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_o     public.sales_orders%ROWTYPE;
    v_l     public.sales_order_lines%ROWTYPE;
    v_id    UUID;
    v_no    TEXT;
    v_qty   NUMERIC;
    v_old   NUMERIC;
    v_cost  NUMERIC;
    v_pname TEXT;
    v_count INTEGER := 0;
    v_who   TEXT := public.acc_who();
    v_mto   BOOLEAN;
BEGIN
    SELECT * INTO v_o FROM public.sales_orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That order was not found.';
    END IF;
    PERFORM public.assert_business_member(v_o.business_id);
    PERFORM public.assert_permission(v_o.business_id, 'sales_orders.manage');
    IF v_o.status = 'cancelled' THEN
        RAISE EXCEPTION 'This order was cancelled.';
    END IF;

    v_no := public.sd_next_no(v_o.business_id, 'DN');
    INSERT INTO public.sales_deliveries (business_id, order_id, number, delivered_by, note)
    VALUES (v_o.business_id, v_o.id, v_no, v_who, left(NULLIF(trim(p_note), ''), 500))
    RETURNING id INTO v_id;

    FOR v_l IN SELECT * FROM public.sales_order_lines WHERE order_id = p_order_id ORDER BY position FOR UPDATE LOOP
        IF p_lines IS NULL THEN
            v_qty := GREATEST(v_l.quantity - v_l.qty_delivered, 0);
        ELSE
            SELECT round(COALESCE(SUM(NULLIF(x->>'quantity', '')::NUMERIC), 0), 3) INTO v_qty
            FROM jsonb_array_elements(p_lines) x WHERE x->>'lineId' = v_l.id::TEXT;
        END IF;
        CONTINUE WHEN v_qty <= 0;
        IF v_l.qty_delivered + v_qty > v_l.quantity THEN
            RAISE EXCEPTION 'Only % % of % is left to deliver.', v_l.quantity - v_l.qty_delivered, COALESCE(v_l.unit, ''), v_l.name;
        END IF;
        v_cost := 0;
        v_mto := false;
        IF v_l.product_id IS NOT NULL THEN
            PERFORM public.fn_assert_sold(v_l.product_id);
            SELECT made_to_order INTO v_mto FROM public.products WHERE id = v_l.product_id;
            v_mto := COALESCE(v_mto, false);
        END IF;
        IF v_mto THEN
            v_cost := public.fn_take_recipe(v_o.business_id, v_l.product_id, v_qty, v_no, v_who) / v_qty;
        ELSIF v_l.product_id IS NOT NULL THEN
            SELECT stock, COALESCE(cost, 0), name INTO v_old, v_cost, v_pname
            FROM public.products WHERE id = v_l.product_id FOR UPDATE;
            IF FOUND THEN
                UPDATE public.products SET stock = GREATEST(0, v_old - v_qty), updated_at = NOW() WHERE id = v_l.product_id;
                INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                    previous_stock, new_stock, reason, reference_number, staff_name, notes)
                VALUES (v_o.business_id, v_l.product_id, COALESCE(v_pname, v_l.name), 'Reconciliation', -v_qty,
                    v_old, GREATEST(0, v_old - v_qty), 'Sold', v_no, v_who, 'Order ' || v_o.number || ' · ' || v_o.customer_name);
            ELSE
                v_cost := 0;
            END IF;
        END IF;
        INSERT INTO public.sales_delivery_lines (delivery_id, business_id, order_line_id, product_id, name, quantity, unit_cost, made_to_order)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.product_id, v_l.name, v_qty, round(COALESCE(v_cost, 0), 2), v_mto);
        UPDATE public.sales_order_lines SET qty_delivered = qty_delivered + v_qty WHERE id = v_l.id;
        v_count := v_count + 1;
    END LOOP;

    IF v_count = 0 THEN
        RAISE EXCEPTION 'Nothing is left to deliver on this order.';
    END IF;
    UPDATE public.sales_deliveries d
    SET total_cost = (SELECT COALESCE(round(SUM(quantity * unit_cost), 2), 0) FROM public.sales_delivery_lines WHERE delivery_id = v_id)
    WHERE d.id = v_id;
    PERFORM public.sd_order_refresh(p_order_id);
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."cancel_sales_delivery"("p_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_d   public.sales_deliveries%ROWTYPE;
    v_l   RECORD;
    v_old NUMERIC;
    v_who TEXT := public.acc_who();
BEGIN
    SELECT * INTO v_d FROM public.sales_deliveries WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That delivery was not found.';
    END IF;
    PERFORM public.assert_business_member(v_d.business_id);
    PERFORM public.assert_permission(v_d.business_id, 'sales_orders.manage');
    IF v_d.cancelled_at IS NOT NULL THEN
        RETURN;
    END IF;
    PERFORM 1 FROM public.sales_orders WHERE id = v_d.order_id FOR UPDATE;
    FOR v_l IN SELECT * FROM public.sales_delivery_lines WHERE delivery_id = p_id LOOP
        UPDATE public.sales_order_lines SET qty_delivered = GREATEST(qty_delivered - v_l.quantity, 0) WHERE id = v_l.order_line_id;
        IF v_l.product_id IS NOT NULL AND NOT v_l.made_to_order THEN
            SELECT stock INTO v_old FROM public.products WHERE id = v_l.product_id FOR UPDATE;
            IF FOUND THEN
                UPDATE public.products SET stock = v_old + v_l.quantity, updated_at = NOW() WHERE id = v_l.product_id;
                INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                    previous_stock, new_stock, reason, reference_number, staff_name)
                VALUES (v_d.business_id, v_l.product_id, v_l.name, 'Restock', v_l.quantity, v_old, v_old + v_l.quantity,
                    'Delivery undone', v_d.number, v_who);
            END IF;
        END IF;
    END LOOP;
    PERFORM public.fn_give_back_recipe(v_d.business_id, v_d.number, v_who, 'Delivery undone');
    UPDATE public.sales_deliveries
    SET cancelled_at = NOW(), cancelled_by = v_who, cancel_reason = left(NULLIF(trim(p_reason), ''), 300)
    WHERE id = p_id;
    PERFORM public.sd_order_refresh(v_d.order_id);
END;
$$;

-- Refunds: cooked food does not go back on the shelf, and its cost stays spent --------------
CREATE OR REPLACE FUNCTION public.fn_credit_line_is_dish(p_transaction_item_id uuid, p_invoice_line_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public
AS $$
    SELECT COALESCE((SELECT ti.made_to_order FROM public.transaction_items ti WHERE ti.id = p_transaction_item_id), false)
        OR EXISTS (SELECT 1 FROM public.sales_invoice_lines il
                   JOIN public.sales_delivery_lines dl ON dl.order_line_id = il.order_line_id
                   WHERE il.id = p_invoice_line_id AND dl.made_to_order);
$$;
REVOKE ALL ON FUNCTION public.fn_credit_line_is_dish(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."create_credit_note"("p_business_id" "uuid", "p_doc" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_inv_id  UUID := NULLIF(p_doc->>'invoiceId', '')::UUID;
    v_tx_id   UUID := NULLIF(p_doc->>'transactionId', '')::UUID;
    v_set     TEXT := COALESCE(NULLIF(p_doc->>'settlement', ''), 'refund');
    v_method  TEXT := NULLIF(p_doc->>'method', '');
    v_reason  TEXT := left(NULLIF(trim(p_doc->>'reason'), ''), 300);
    v_stock   BOOLEAN := COALESCE((p_doc->>'returnStock')::BOOLEAN, FALSE);
    v_i       public.sales_invoices%ROWTYPE;
    v_t       public.transactions%ROWTYPE;
    v_cust    UUID;
    v_cname   TEXT;
    v_id      UUID;
    v_no      TEXT;
    v_el      JSONB;
    v_il      public.sales_invoice_lines%ROWTYPE;
    v_ti      public.transaction_items%ROWTYPE;
    v_qty     NUMERIC;
    v_done    NUMERIC;
    v_net     NUMERIC;
    v_vat     NUMERIC;
    v_cost    NUMERIC;
    v_factor  NUMERIC;
    v_rate    NUMERIC;
    v_total   NUMERIC;
    v_room    NUMERIC;
    v_old     NUMERIC;
    v_wallet  NUMERIC;
    v_debt    NUMERIC;
    v_cp      RECORD;
    v_who     TEXT := public.acc_who();
    -- 20261224003
    v_client  TEXT := left(NULLIF(trim(p_doc->>'clientRef'), ''), 80);
    v_payref  TEXT := public.fn_tidy_payment_ref(p_doc->>'reference');
    v_got     NUMERIC;
    v_back    NUMERIC;
    v_paid    BOOLEAN;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    -- The same request again (a double tap, or a retry after the reply was lost): the refund
    -- already made, never a second one.
    IF v_client IS NOT NULL THEN
        SELECT id INTO v_id FROM public.credit_notes WHERE business_id = p_business_id AND client_ref = v_client;
        IF FOUND THEN RETURN v_id; END IF;
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Say why (e.g. returned, damaged, wrong price).';
    END IF;
    IF jsonb_typeof(p_doc->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_doc->'lines') = 0 THEN
        RAISE EXCEPTION 'Tick at least one item to credit.';
    END IF;
    IF v_set NOT IN ('reduce', 'refund', 'wallet', 'debt') THEN
        RAISE EXCEPTION 'Choose how the customer gets it back.';
    END IF;
    IF v_set = 'refund' AND (v_method IS NULL OR v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank')) THEN
        RAISE EXCEPTION 'Choose how the money is given back: Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;
    IF v_set <> 'refund' THEN
        v_method := NULL;
        v_payref := NULL;
    END IF;
    IF v_payref IS NOT NULL AND (length(v_payref) < 6 OR length(v_payref) > 40 OR v_payref !~ '^[A-Z0-9/_.-]+$') THEN
        RAISE EXCEPTION 'That code doesn''t look right. Use the code of the money sent back (letters and numbers, at least 6).';
    END IF;
    IF v_payref IS NOT NULL AND EXISTS (SELECT 1 FROM public.credit_notes WHERE business_id = p_business_id AND refund_reference = v_payref) THEN
        RAISE EXCEPTION 'The code % is already on another refund.', v_payref;
    END IF;
    -- Cash is handed over at the counter. Other money is paid out when its code is known;
    -- until then the refund is owed, not paid (money rule: no money shown without a record).
    v_paid := v_set = 'refund' AND (v_method = 'Cash' OR v_payref IS NOT NULL);

    IF v_inv_id IS NOT NULL THEN
        SELECT * INTO v_i FROM public.sales_invoices WHERE id = v_inv_id AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'That invoice was not found.';
        END IF;
        PERFORM public.assert_permission(p_business_id, 'invoices.manage');
        IF v_i.status = 'void' THEN
            RAISE EXCEPTION 'This invoice is void.';
        END IF;
        IF v_set NOT IN ('reduce', 'refund') THEN
            RAISE EXCEPTION 'An invoice is credited as less owed or as money back.';
        END IF;
        v_cust := v_i.customer_id;
        v_cname := v_i.customer_name;
    ELSIF v_tx_id IS NOT NULL THEN
        SELECT * INTO v_t FROM public.transactions WHERE id = v_tx_id AND business_id = p_business_id FOR UPDATE;
        IF NOT FOUND OR v_t.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'That sale was not found.';
        END IF;
        IF NOT public.has_permission(p_business_id, 'refunds.create') THEN
            IF NOT public.has_permission(p_business_id, 'pos.cancel_sale')
               OR (v_t.timestamp AT TIME ZONE 'Africa/Nairobi')::DATE <> public.sd_today() THEN
                RAISE EXCEPTION 'You can refund only today''s sales. Ask a manager for older ones.';
            END IF;
        END IF;
        IF v_set = 'reduce' THEN
            RAISE EXCEPTION 'A till sale is refunded as money back, into the wallet, or off the customer''s debt.';
        END IF;
        IF v_set IN ('wallet', 'debt') AND v_t.customer_id IS NULL THEN
            RAISE EXCEPTION 'This sale has no customer. Give the money back instead.';
        END IF;
        v_cust := v_t.customer_id;
        v_cname := COALESCE(NULLIF(v_t.customer_name, ''), 'Walk-in');
        -- Shares of the cart discount and the VAT rate, as the till worked them out.
        SELECT CASE WHEN SUM(unit_price * quantity * (1 - discount_percentage / 100)) > 0
                    THEN (v_t.total - v_t.discount) / SUM(unit_price * quantity * (1 - discount_percentage / 100)) ELSE 0 END
        INTO v_factor FROM public.transaction_items WHERE transaction_id = v_tx_id;
        v_factor := LEAST(GREATEST(COALESCE(v_factor, 1), 0), 1);
        v_rate := CASE WHEN (v_t.total - v_t.discount) > 0 THEN COALESCE(v_t.tax, 0) / (v_t.total - v_t.discount) ELSE 0 END;
    ELSE
        RAISE EXCEPTION 'Choose the invoice or sale to credit.';
    END IF;

    v_no := public.sd_next_no(p_business_id, 'CN');
    INSERT INTO public.credit_notes (business_id, number, invoice_id, transaction_id, customer_id, customer_name, issue_date,
                                     reason, settlement, refund_method, return_stock, created_by,
                                     client_ref, refund_status, refund_due, refund_reference, refund_paid_at, refund_paid_by)
    VALUES (p_business_id, v_no, v_inv_id, v_tx_id, v_cust, v_cname, public.sd_today(), v_reason, v_set, v_method, v_stock, v_who,
            v_client,
            CASE WHEN v_set <> 'refund' THEN NULL WHEN v_paid THEN 'completed' ELSE 'pending' END,
            v_set = 'refund' AND NOT v_paid, v_payref,
            CASE WHEN v_paid THEN NOW() END, CASE WHEN v_paid THEN v_who END)
    RETURNING id INTO v_id;

    FOR v_el IN SELECT * FROM jsonb_array_elements(p_doc->'lines') LOOP
        v_qty := round(COALESCE(NULLIF(v_el->>'quantity', '')::NUMERIC, 0), 3);
        CONTINUE WHEN v_qty <= 0;
        IF v_inv_id IS NOT NULL THEN
            SELECT * INTO v_il FROM public.sales_invoice_lines
            WHERE id = NULLIF(v_el->>'invoiceLineId', '')::UUID AND invoice_id = v_inv_id FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'An item is not on this invoice.';
            END IF;
            IF v_il.qty_credited + v_qty > v_il.quantity THEN
                RAISE EXCEPTION 'Only % of % is left to credit.', v_il.quantity - v_il.qty_credited, v_il.name;
            END IF;
            IF v_il.qty_credited + v_qty = v_il.quantity THEN
                SELECT v_il.line_net - COALESCE(SUM(line_net), 0), v_il.line_vat - COALESCE(SUM(line_vat), 0)
                INTO v_net, v_vat FROM public.credit_note_lines WHERE invoice_line_id = v_il.id;
            ELSE
                v_net := round(v_il.line_net * v_qty / v_il.quantity, 2);
                v_vat := round(v_il.line_vat * v_qty / v_il.quantity, 2);
            END IF;
            -- Cost: what the delivered goods cost, else today's cost.
            SELECT CASE WHEN SUM(dl.quantity) > 0 THEN SUM(dl.quantity * dl.unit_cost) / SUM(dl.quantity) END INTO v_cost
            FROM public.sales_delivery_lines dl JOIN public.sales_deliveries d ON d.id = dl.delivery_id
            WHERE dl.order_line_id = v_il.order_line_id AND d.cancelled_at IS NULL;
            IF v_cost IS NULL THEN
                SELECT cost INTO v_cost FROM public.products WHERE id = v_il.product_id;
            END IF;
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, invoice_line_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_il.id, v_il.product_id, v_il.name, v_qty, v_net, v_vat, v_net + v_vat,
                    CASE WHEN v_stock AND v_il.product_id IS NOT NULL AND NOT public.fn_credit_line_is_dish(NULL, v_il.id) THEN round(COALESCE(v_cost, 0), 2) ELSE 0 END);
            UPDATE public.sales_invoice_lines SET qty_credited = qty_credited + v_qty WHERE id = v_il.id;
        ELSE
            SELECT * INTO v_ti FROM public.transaction_items
            WHERE id = NULLIF(v_el->>'transactionItemId', '')::UUID AND transaction_id = v_tx_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'An item is not on this sale.';
            END IF;
            SELECT COALESCE(SUM(cl.quantity), 0) INTO v_done
            FROM public.credit_note_lines cl WHERE cl.transaction_item_id = v_ti.id;
            IF v_done + v_qty > v_ti.quantity THEN
                RAISE EXCEPTION 'Only % of % is left to refund.', v_ti.quantity - v_done, v_ti.product_name;
            END IF;
            v_net := round(v_ti.unit_price * (1 - v_ti.discount_percentage / 100) * v_factor * v_qty, 2);
            v_vat := round(v_net * v_rate, 2);
            SELECT cost INTO v_cost FROM public.products WHERE id = v_ti.product_id;
            v_cost := COALESCE(v_ti.unit_cost, v_cost, 0);
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, transaction_item_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_ti.id, v_ti.product_id, v_ti.product_name, v_qty, v_net, v_vat, v_net + v_vat,
                    CASE WHEN v_stock AND NOT v_ti.made_to_order THEN round(v_cost, 2) ELSE 0 END);
        END IF;
    END LOOP;

    UPDATE public.credit_notes c
    SET subtotal = s.net, vat_total = s.vat, total = s.net + s.vat, cost_total = s.cost
    FROM (SELECT COALESCE(SUM(line_net), 0) AS net, COALESCE(SUM(line_vat), 0) AS vat,
                 COALESCE(round(SUM(quantity * unit_cost), 2), 0) AS cost
          FROM public.credit_note_lines WHERE credit_note_id = v_id) s
    WHERE c.id = v_id
    RETURNING c.total INTO v_total;
    IF COALESCE(v_total, 0) <= 0 THEN
        RAISE EXCEPTION 'Tick at least one item with a quantity to credit.';
    END IF;

    -- How much may come back this way.
    IF v_inv_id IS NOT NULL THEN
        IF v_set = 'reduce' AND v_total > v_i.balance THEN
            RAISE EXCEPTION 'Only % is still owed. Credit the rest as money back.', to_char(GREATEST(v_i.balance, 0), 'FM999,999,990.00');
        ELSIF v_set = 'refund' AND v_total > v_i.amount_paid - v_i.amount_refunded THEN
            RAISE EXCEPTION 'Only % was paid on this invoice and not yet given back. Credit the rest as less owed.',
                to_char(GREATEST(v_i.amount_paid - v_i.amount_refunded, 0), 'FM999,999,990.00');
        END IF;
    ELSE
        SELECT v_t.final_total - CASE WHEN v_t.is_delivery THEN COALESCE(v_t.delivery_fee, 0) ELSE 0 END - COALESCE(SUM(total), 0)
        INTO v_room FROM public.credit_notes WHERE transaction_id = v_tx_id AND id <> v_id;
        IF v_total > v_room + 0.05 THEN
            RAISE EXCEPTION 'Only % of this sale is left to refund.', to_char(GREATEST(v_room, 0), 'FM999,999,990.00');
        END IF;
        -- Money back (or into the wallet) never more than the sale actually received: an unpaid
        -- credit sale is taken off the debt, not paid out (20261224003).
        IF v_set IN ('refund', 'wallet') THEN
            IF v_t.payment_method IN ('Credit', 'Credit_Debt') THEN
                SELECT COALESCE(v_t.amount_paid, 0) + COALESCE(v_t.wallet_applied, 0) + COALESCE(SUM(cp.amount_paid), 0)
                INTO v_got FROM public.credit_payments cp WHERE cp.transaction_id = v_tx_id;
            ELSE
                v_got := v_t.final_total;
            END IF;
            SELECT COALESCE(SUM(total), 0) INTO v_back FROM public.credit_notes
            WHERE transaction_id = v_tx_id AND id <> v_id AND settlement IN ('refund', 'wallet');
            IF v_total > v_got - v_back + 0.05 THEN
                RAISE EXCEPTION 'Only % of this sale was paid and not yet given back. Take the rest off the customer''s debt.',
                    to_char(GREATEST(v_got - v_back, 0), 'FM999,999,990.00');
            END IF;
        END IF;
    END IF;

    -- Settle it.
    IF v_set = 'refund' AND v_paid THEN
        PERFORM public.fn_post_money_asset(p_business_id, v_method, -v_total,
            'Refund ' || v_no || ' · ' || v_cname || COALESCE(' · ' || v_payref, ''), NULL, NULL, v_who);
    ELSIF v_set = 'wallet' THEN
        SELECT COALESCE(wallet_balance, 0), COALESCE(debt_balance, 0) INTO v_wallet, v_debt
        FROM public.customers WHERE id = v_cust FOR UPDATE;
        UPDATE public.customers SET wallet_balance = v_wallet + v_total, updated_at = NOW() WHERE id = v_cust;
        INSERT INTO public.customer_ledger (business_id, customer_id, type, amount, wallet_balance, debt_balance,
                                            recorded_by, note, reference_id)
        VALUES (p_business_id, v_cust, 'refund', v_total, v_wallet + v_total, v_debt, v_who,
                'Credit note ' || v_no || ' into wallet', 'cn-' || v_id || '-wallet');
    ELSIF v_set = 'debt' THEN
        SELECT * INTO v_cp FROM public.credit_payments
        WHERE transaction_id = v_tx_id AND business_id = p_business_id AND status IN ('Open', 'Partial')
        ORDER BY created_at LIMIT 1 FOR UPDATE;
        IF NOT FOUND OR v_cp.balance < v_total THEN
            RAISE EXCEPTION 'Only % is still owed on this sale. Give the rest back as money or into the wallet.',
                to_char(COALESCE(v_cp.balance, 0), 'FM999,999,990.00');
        END IF;
        UPDATE public.credit_payments
        SET amount_owed = amount_owed - v_total,
            status = CASE WHEN amount_owed - v_total <= amount_paid THEN 'Settled'::public.credit_status ELSE status END,
            settled_at = CASE WHEN amount_owed - v_total <= amount_paid THEN NOW() ELSE settled_at END,
            updated_at = NOW()
        WHERE id = v_cp.id;
        SELECT COALESCE(wallet_balance, 0), COALESCE(debt_balance, 0) INTO v_wallet, v_debt
        FROM public.customers WHERE id = v_cust FOR UPDATE;
        UPDATE public.customers SET debt_balance = GREATEST(v_debt - v_total, 0), updated_at = NOW() WHERE id = v_cust;
        INSERT INTO public.customer_ledger (business_id, customer_id, type, amount, wallet_balance, debt_balance,
                                            recorded_by, note, reference_id, transaction_id)
        VALUES (p_business_id, v_cust, 'refund', v_total, v_wallet, GREATEST(v_debt - v_total, 0), v_who,
                'Credit note ' || v_no || ' taken off debt', 'cn-' || v_id || '-debt', v_tx_id);
    END IF;

    -- Stock back.
    IF v_stock THEN
        FOR v_el IN
            SELECT to_jsonb(cl) FROM public.credit_note_lines cl WHERE cl.credit_note_id = v_id AND cl.product_id IS NOT NULL
              AND NOT public.fn_credit_line_is_dish(cl.transaction_item_id, cl.invoice_line_id)
        LOOP
            SELECT stock INTO v_old FROM public.products WHERE id = (v_el->>'product_id')::UUID FOR UPDATE;
            IF FOUND THEN
                UPDATE public.products SET stock = v_old + (v_el->>'quantity')::NUMERIC, updated_at = NOW()
                WHERE id = (v_el->>'product_id')::UUID;
                INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                    previous_stock, new_stock, reason, reference_number, staff_name, notes)
                VALUES (p_business_id, (v_el->>'product_id')::UUID, v_el->>'name', 'Restock', (v_el->>'quantity')::NUMERIC,
                    v_old, v_old + (v_el->>'quantity')::NUMERIC, 'Returned', v_no, v_who, v_reason);
            END IF;
        END LOOP;
    END IF;

    IF v_inv_id IS NOT NULL THEN
        PERFORM public.sd_invoice_refresh(v_inv_id);
    END IF;
    RETURN v_id;

END;
$$;

-- 4. Website: a dish is always in stock ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_product_available(p_product_id uuid, p_exclude_order uuid DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE WHEN p.made_to_order THEN 100 ELSE GREATEST(0, p.stock - COALESCE((
        SELECT h.held FROM public.fn_held_quantities(p.business_id, p_exclude_order) h
        WHERE h.product_id = p.id), 0)) END
    FROM public.products p WHERE p.id = p_product_id;
$$;

CREATE OR REPLACE FUNCTION public.get_product_availability(p_slug text, p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_business uuid;
BEGIN
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN '{}'::jsonb;
    END IF;
    IF cardinality(p_ids) > 50 THEN
        RAISE EXCEPTION 'Too many products at once.';
    END IF;
    SELECT b.id INTO v_business FROM public.businesses b
    WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL;
    IF v_business IS NULL THEN
        RETURN '{}'::jsonb;
    END IF;
    RETURN COALESCE((
        SELECT jsonb_object_agg(p.id, jsonb_build_object(
            'available', CASE WHEN p.made_to_order THEN 100 ELSE trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))) END,
            'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0))
        FROM public.products p
        LEFT JOIN public.fn_held_quantities(v_business, NULL) h ON h.product_id = p.id
        WHERE p.business_id = v_business AND p.id = ANY (p_ids)
          AND p.deleted_at IS NULL AND p.show_on_website AND p.price > 0
    ), '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."fn_public_storefront_data"("p_slug" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
    SELECT jsonb_build_object(
        'business', jsonb_build_object(
            'name', b.name,
            'slug', b.website_slug,
            'description', b.description,
            'address', b.address,
            'contactEmail', NULLIF(b.contact_email, ''),
            'contactPhone', NULLIF(b.contact_phone, ''),
            'logoUrl', b.logo_url,
            'coverImageUrl', b.cover_image_url,
            'primaryColor', b.primary_color,
            'currency', b.currency,
            'paymentMethods', to_jsonb(b.default_payment_methods)
        ),
        'settings', jsonb_build_object(
            'deliveryEnabled', COALESCE(s.delivery_enabled, TRUE),
            'deliveryFee', COALESCE(s.delivery_fee, 0),
            'minOrder', COALESCE(s.min_order, 0),
            'assistantEnabled', COALESCE(s.assistant_enabled, TRUE),
            'openingHours', NULLIF(trim(s.opening_hours), ''),
            'whatsapp', NULLIF(trim(s.whatsapp), '')
        ),
        'pages', COALESCE(s.pages, '{}'::jsonb),
        -- Home page slides from Online Store > Home banner; hidden ones never leave the database.
        'heroSlides', COALESCE((
            SELECT jsonb_agg(slide) FROM jsonb_array_elements(s.hero_slides) AS slide
            WHERE COALESCE((slide->>'hidden')::boolean, FALSE) IS FALSE
        ), '[]'::jsonb),
        -- Advert cards from Online Store > Adverts; hidden ones never leave the database.
        'adCards', COALESCE((
            SELECT jsonb_agg(card) FROM jsonb_array_elements(s.ad_cards) AS card
            WHERE COALESCE((card->>'hidden')::boolean, FALSE) IS FALSE
        ), '[]'::jsonb),
        -- Branches customers can switch between: this shop and every other shop with the same
        -- owner that has its website switched on. The website shows a store picker at two or more.
        'stores', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'slug', x.website_slug,
                'name', x.name,
                'address', x.address,
                'phone', NULLIF(x.contact_phone, ''),
                'logoUrl', x.logo_url,
                'openingHours', NULLIF(trim(xs.opening_hours), '')
            ) ORDER BY x.name)
            FROM public.businesses x
            LEFT JOIN public.website_settings xs ON xs.business_id = x.id
            WHERE x.deleted_at IS NULL
              AND NULLIF(trim(COALESCE(x.website_slug, '')), '') IS NOT NULL
              AND (x.id = b.id OR public.fn_branches_share_owner(b.id, x.id))
        ), '[]'::jsonb),
        'loyalty', jsonb_build_object(
            'enabled', COALESCE(l.points_enabled, TRUE),
            'pointsPerShilling', 2,
            'valueBronze', COALESCE(l.value_bronze, 0.02),
            'valueSilver', COALESCE(l.value_silver, 0.01),
            'valueGold', COALESCE(l.value_gold, 0.005),
            'minRedeem', COALESCE(l.min_redeem_points, 100)
        ),
        'reviews', COALESCE((
            SELECT jsonb_agg(r ORDER BY r->>'createdAt' DESC)
            FROM (
                SELECT jsonb_build_object(
                    'id', rv.id,
                    'productId', rv.product_id,
                    'rating', rv.rating,
                    'title', rv.title,
                    'body', rv.body,
                    'name', rv.display_name,
                    'verified', rv.verified,
                    'featured', rv.featured,
                    'reply', rv.staff_reply,
                    'createdAt', rv.created_at
                ) AS r
                FROM public.website_reviews rv
                WHERE rv.business_id = b.id AND rv.status = 'approved'
                ORDER BY rv.featured DESC, rv.created_at DESC
                LIMIT 300
            ) recent
        ), '[]'::jsonb),
        'promotions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'code', pc.code,
                'description', pc.description,
                'kind', pc.kind,
                'value', pc.value,
                'minOrder', pc.min_order,
                'endsAt', pc.ends_at
            ) ORDER BY pc.created_at DESC)
            FROM public.website_promo_codes pc
            WHERE pc.business_id = b.id AND pc.active AND pc.show_on_website
              AND (pc.starts_at IS NULL OR pc.starts_at <= NOW())
              AND (pc.ends_at IS NULL OR pc.ends_at > NOW())
        ), '[]'::jsonb),
        'deliveryZones', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'fee', z.fee) ORDER BY z.name)
            FROM public.delivery_zones z
            WHERE z.business_id = b.id AND z.active
        ), '[]'::jsonb),
        'branches', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', br.name, 'address', br.address) ORDER BY br.name)
            FROM public.branches br
            WHERE br.business_id = b.id AND br.deleted_at IS NULL
        ), '[]'::jsonb),
        'products', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'category', p.category,
                'price', p.price,
                -- The "was" price for an offer ribbon; only when it is really higher.
                'wasPrice', CASE WHEN p.website_was_price > p.price THEN p.website_was_price END,
                'unit', p.unit,
                'description', p.description,
                'image', p.image,
                -- What customers can still buy: stock less what others are paying for. Shown up to
                -- 100 so the real stock count never leaves the shop.
                'available', CASE WHEN p.made_to_order THEN 100 ELSE trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))) END,
                'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0
            ) ORDER BY p.category, p.name)
            FROM public.products p
            LEFT JOIN public.fn_held_quantities(b.id, NULL) h ON h.product_id = p.id
            WHERE p.business_id = b.id
              AND p.deleted_at IS NULL
              AND p.show_on_website
              AND p.price > 0
        ), '[]'::jsonb),
        'articles', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', a.id,
                'slug', a.slug,
                'title', a.title,
                'summary', a.summary,
                'body', a.body,
                'category', a.category,
                'coverImageUrl', a.cover_image_url,
                'publishedAt', a.published_at
            ) ORDER BY a.published_at DESC)
            FROM public.website_articles a
            WHERE a.business_id = b.id AND a.published
        ), '[]'::jsonb)
    )
    FROM public.businesses b
    LEFT JOIN public.website_settings s ON s.business_id = b.id
    LEFT JOIN public.loyalty_settings l ON l.business_id = b.id
    WHERE b.website_slug = p_slug
      AND b.deleted_at IS NULL;
$$;

-- Reports: a dish is never "out of stock" ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_shift_report_text(p_shift_id uuid, p_end timestamptz, p_note text DEFAULT NULL)
RETURNS text
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path TO 'public'
AS $$
DECLARE
    v_s public.shifts;
    v_name text;
    v_lines text[] := ARRAY[]::text[];
    v_r record;
    v_first boolean := true;
    v_mins int;
    v_tz constant text := 'Africa/Nairobi';
    v_cash numeric := 0; v_credit numeric := 0; v_cash_debt numeric := 0; v_cash_exp numeric := 0;
    v_money_total numeric := 0; v_expected numeric; v_exp_total numeric := 0; v_debt_total numeric := 0;
    v_till numeric;
    v_attention text[] := ARRAY[]::text[];
BEGIN
    SELECT * INTO v_s FROM public.shifts WHERE id = p_shift_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT name INTO v_name FROM public.employees WHERE id = v_s.employee_id;
    v_name := COALESCE(v_name, 'Staff');
    v_mins := GREATEST(0, round(extract(epoch FROM (p_end - v_s.start_time)) / 60));

    -- Sales by this person in the window, with each product's share of the sale's final total.
    CREATE TEMP TABLE IF NOT EXISTS _sr_sales (id uuid, final_total numeric, method text) ON COMMIT DROP;
    CREATE TEMP TABLE IF NOT EXISTS _sr_lines (product_id uuid, name text, qty numeric, share numeric, method text) ON COMMIT DROP;
    TRUNCATE _sr_sales; TRUNCATE _sr_lines;

    INSERT INTO _sr_sales
    SELECT t.id, t.final_total, t.payment_method::text
    FROM public.transactions t
    WHERE t.business_id = v_s.business_id AND t.staff_id = v_s.employee_id AND t.deleted_at IS NULL
      AND t."timestamp" BETWEEN v_s.start_time AND p_end;

    INSERT INTO _sr_lines
    SELECT i.product_id, i.product_name, i.quantity,
           CASE WHEN sum(i.unit_price * i.quantity * (1 - i.discount_percentage / 100)) OVER w > 0
                THEN s.final_total * (i.unit_price * i.quantity * (1 - i.discount_percentage / 100))
                     / sum(i.unit_price * i.quantity * (1 - i.discount_percentage / 100)) OVER w
                ELSE s.final_total / count(*) OVER w END,
           s.method
    FROM _sr_sales s JOIN public.transaction_items i ON i.transaction_id = s.id
    WINDOW w AS (PARTITION BY s.id);

    SELECT COALESCE(sum(final_total) FILTER (WHERE method = 'Cash'), 0),
           COALESCE(sum(final_total) FILTER (WHERE method IN ('Credit', 'Credit_Debt')), 0)
      INTO v_cash, v_credit FROM _sr_sales;
    SELECT COALESCE(sum(amount_paid) FILTER (WHERE payment_method = 'Cash'), 0), COALESCE(sum(amount_paid), 0)
      INTO v_cash_debt, v_debt_total
      FROM public.debt_payments
     WHERE business_id = v_s.business_id AND recorded_by = v_name AND created_at BETWEEN v_s.start_time AND p_end;
    SELECT COALESCE(sum(amount) FILTER (WHERE COALESCE(payment_method, 'Cash') = 'Cash'), 0), COALESCE(sum(amount), 0)
      INTO v_cash_exp, v_exp_total
      FROM public.expenses
     WHERE business_id = v_s.business_id AND deleted_at IS NULL AND COALESCE(created_at, date) BETWEEN v_s.start_time AND p_end;
    v_expected := round(v_cash + v_cash_debt - v_cash_exp, 2);

    v_lines := v_lines || ('*Shift report: ' || v_name || '*');
    v_lines := v_lines || (to_char(p_end AT TIME ZONE v_tz, 'Dy, FMDD Mon YYYY') || ', '
        || lower(to_char(v_s.start_time AT TIME ZONE v_tz, 'FMHH12:MI am')) || ' – '
        || lower(to_char(p_end AT TIME ZONE v_tz, 'FMHH12:MI am')) || ' ('
        || CASE WHEN v_mins >= 60 THEN (v_mins / 60) || 'h ' || (v_mins % 60) || 'm' ELSE v_mins || 'm' END || ')');
    IF p_note IS NOT NULL THEN v_lines := v_lines || p_note; END IF;

    -- Summary per product
    v_lines := v_lines || ARRAY['', '*Summary*'];
    FOR v_r IN
        SELECT l.name, COALESCE(p.unit, '') AS unit, sum(l.qty) AS sold, sum(l.share) AS earned, count(*) AS sales,
               sum(l.share) FILTER (WHERE l.method = 'Cash') AS cash,
               sum(l.share) FILTER (WHERE l.method = 'M-Pesa') AS till,
               sum(l.share) FILTER (WHERE l.method NOT IN ('Cash', 'M-Pesa', 'Credit', 'Credit_Debt')) AS other,
               sum(l.share) FILTER (WHERE l.method IN ('Credit', 'Credit_Debt')) AS credit
        FROM _sr_lines l LEFT JOIN public.products p ON p.id = l.product_id
        GROUP BY l.product_id, l.name, p.unit ORDER BY earned DESC
    LOOP
        IF NOT v_first THEN v_lines := v_lines || ''::text; END IF;
        v_first := false;
        v_lines := v_lines || v_r.name;
        v_lines := v_lines || ('- Sales: ' || fn_ksh(v_r.earned) || ' from ' || v_r.sales || CASE WHEN v_r.sales = 1 THEN ' sale' ELSE ' sales' END
            || ' (' || fn_qty(v_r.sold, v_r.unit) || ')');
        v_lines := v_lines || ('- Money taken in: ' || fn_ksh(COALESCE(v_r.cash, 0) + COALESCE(v_r.till, 0) + COALESCE(v_r.other, 0))
            || COALESCE(' (' || NULLIF(concat_ws(', ',
                   CASE WHEN COALESCE(v_r.cash, 0) <> 0 THEN 'cash ' || fn_ksh(v_r.cash) END,
                   CASE WHEN COALESCE(v_r.till, 0) <> 0 THEN 'till ' || fn_ksh(v_r.till) END,
                   CASE WHEN COALESCE(v_r.other, 0) <> 0 THEN 'other ' || fn_ksh(v_r.other) END), '') || ')', ''));
        IF COALESCE(v_r.credit, 0) <> 0 THEN v_lines := v_lines || ('- On credit: ' || fn_ksh(v_r.credit)); END IF;
    END LOOP;
    IF v_first THEN v_lines := v_lines || 'No sales this shift.'::text; END IF;

    -- Amount made: Cash, then till, then the rest by size
    v_lines := v_lines || ARRAY['', '*Amount made today*'];
    FOR v_r IN
        WITH m AS (
            SELECT method, final_total AS sales, 0::numeric AS debt FROM _sr_sales WHERE method NOT IN ('Credit', 'Credit_Debt')
            UNION ALL
            SELECT payment_method, 0, amount_paid FROM public.debt_payments
             WHERE business_id = v_s.business_id AND recorded_by = v_name AND created_at BETWEEN v_s.start_time AND p_end
            UNION ALL SELECT 'Cash', 0, 0 UNION ALL SELECT 'M-Pesa', 0, 0
        )
        SELECT method, sum(sales + debt) AS total, sum(debt) AS debt FROM m GROUP BY method
        ORDER BY CASE method WHEN 'Cash' THEN 0 WHEN 'M-Pesa' THEN 1 ELSE 2 END, total DESC
    LOOP
        v_lines := v_lines || ('- ' || CASE WHEN v_r.method = 'M-Pesa' THEN 'Till (M-Pesa)' ELSE v_r.method END || ': ' || fn_ksh(v_r.total)
            || CASE WHEN v_r.debt <> 0 THEN ' (incl. ' || fn_ksh(v_r.debt) || ' debt repaid)' ELSE '' END);
        v_money_total := v_money_total + v_r.total;
        IF v_r.method = 'M-Pesa' THEN v_till := v_r.total; END IF;
    END LOOP;
    v_lines := v_lines || ('- Total: ' || fn_ksh(v_money_total) || CASE WHEN v_credit <> 0 THEN ', plus ' || fn_ksh(v_credit) || ' on credit' ELSE '' END);
    IF v_cash_exp <> 0 THEN v_lines := v_lines || ('- Cash spent: ' || fn_ksh(v_cash_exp)); END IF;
    v_lines := v_lines || ('- Cash to hand over: ' || fn_ksh(v_expected));

    -- Needs attention: uncounted cash and stock running low on things sold
    IF v_expected > 0 THEN v_attention := v_attention || 'Cash in the drawer was not counted'::text; END IF;
    FOR v_r IN
        SELECT DISTINCT p.name, p.stock, p.unit, p.stock <= 0 AS out
        FROM _sr_lines l JOIN public.products p ON p.id = l.product_id
        WHERE NOT p.made_to_order AND (p.stock <= 0 OR (p.min_stock > 0 AND p.stock <= p.min_stock))
        ORDER BY out DESC, p.stock
    LOOP
        v_attention := v_attention || CASE WHEN v_r.out THEN v_r.name || ' is out of stock'
                                           ELSE v_r.name || ' is running low (' || fn_qty(v_r.stock, v_r.unit) || ' left)' END;
    END LOOP;
    IF array_length(v_attention, 1) > 0 THEN
        v_lines := v_lines || ARRAY['', '*Needs attention*'];
        FOR i IN 1 .. array_length(v_attention, 1) LOOP v_lines := v_lines || ('- ' || v_attention[i]); END LOOP;
    END IF;

    v_lines := v_lines || ARRAY['', '*Closing balances*'];
    v_lines := v_lines || ('- Cash in drawer: ' || fn_ksh(v_expected) || ' (expected, not counted)');
    IF v_till IS NOT NULL THEN v_lines := v_lines || ('- Till (M-Pesa) received: ' || fn_ksh(v_till)); END IF;
    FOR v_r IN
        SELECT p.name, p.stock, p.unit, sum(l.share) AS earned
        FROM _sr_lines l JOIN public.products p ON p.id = l.product_id
        GROUP BY p.id, p.name, p.stock, p.unit ORDER BY earned DESC
    LOOP
        v_lines := v_lines || ('- ' || v_r.name || ': ' || fn_qty(v_r.stock, v_r.unit) || ' left');
    END LOOP;

    -- Details
    IF v_credit <> 0 THEN
        v_lines := v_lines || ARRAY['', ('*Credit given (' || fn_ksh(v_credit) || ')*')];
        FOR v_r IN
            WITH cs AS (
                SELECT s.id, s.final_total, COALESCE(t.customer_id::text, t.customer_name, 'unknown') AS who,
                       COALESCE(t.customer_name, c.name, 'Unknown customer') AS name, c.debt_balance
                FROM _sr_sales s JOIN public.transactions t ON t.id = s.id LEFT JOIN public.customers c ON c.id = t.customer_id
                WHERE s.method IN ('Credit', 'Credit_Debt')
            )
            SELECT max(cs.name) AS name, sum(cs.final_total) AS amount, max(cs.debt_balance) AS owes,
                   (SELECT string_agg(fn_qty(i.quantity, '') || ' × ' || i.product_name, ', ')
                      FROM public.transaction_items i JOIN cs c2 ON c2.id = i.transaction_id WHERE c2.who = cs.who) AS items
            FROM cs GROUP BY cs.who
        LOOP
            v_lines := v_lines || ('- ' || v_r.name || ': ' || fn_ksh(v_r.amount) || ' (' || COALESCE(v_r.items, '') || ') | now owes ' || fn_ksh(v_r.owes));
        END LOOP;
    END IF;

    IF v_debt_total <> 0 THEN
        v_lines := v_lines || ARRAY['', ('*Debt repaid (' || fn_ksh(v_debt_total) || ')*')];
        FOR v_r IN
            SELECT COALESCE(c.name, 'Unknown customer') AS name, d.amount_paid, d.payment_method, d.remaining_debt
            FROM public.debt_payments d LEFT JOIN public.customers c ON c.id = d.customer_id
            WHERE d.business_id = v_s.business_id AND d.recorded_by = v_name AND d.created_at BETWEEN v_s.start_time AND p_end
            ORDER BY d.created_at
        LOOP
            v_lines := v_lines || ('- ' || v_r.name || ': ' || fn_ksh(v_r.amount_paid) || ' by '
                || CASE WHEN v_r.payment_method = 'M-Pesa' THEN 'Till (M-Pesa)' ELSE v_r.payment_method END
                || ' | still owes ' || fn_ksh(v_r.remaining_debt));
        END LOOP;
    END IF;

    IF v_exp_total <> 0 THEN
        v_lines := v_lines || ARRAY['', ('*Expenses (' || fn_ksh(v_exp_total) || ')*')];
        FOR v_r IN
            SELECT category, amount, COALESCE(payment_method, 'Cash') AS method, description
            FROM public.expenses
            WHERE business_id = v_s.business_id AND deleted_at IS NULL AND COALESCE(created_at, date) BETWEEN v_s.start_time AND p_end
            ORDER BY COALESCE(created_at, date)
        LOOP
            v_lines := v_lines || ('- ' || v_r.category || ': ' || fn_ksh(v_r.amount) || ' ('
                || CASE WHEN v_r.method = 'M-Pesa' THEN 'Till (M-Pesa)' ELSE v_r.method END || ')'
                || CASE WHEN COALESCE(v_r.description, '') <> '' THEN ', ' || v_r.description ELSE '' END);
        END LOOP;
    END IF;

    RETURN array_to_string(v_lines, E'\n');
END;
$$;

CREATE OR REPLACE FUNCTION public.run_email_schedules(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b record;
    r record;
    t record;
    v_items jsonb;
    v_today date := (p_now AT TIME ZONE 'Africa/Nairobi')::date;
    v_hour integer := extract(hour FROM p_now AT TIME ZONE 'Africa/Nairobi');
    v_n integer := 0;
BEGIN
    IF v_hour >= 7 THEN
        -- Low stock: one list per business per day, to the chosen roles.
        FOR b IN SELECT DISTINCT p.business_id FROM public.products p
                 WHERE p.deleted_at IS NULL AND p.min_stock IS NOT NULL AND NOT p.made_to_order AND p.stock <= p.min_stock LOOP
            SELECT jsonb_agg(jsonb_build_object('name', p.name, 'stock', p.stock, 'unit', p.unit, 'min', p.min_stock)
                             ORDER BY (p.stock > 0), p.name)
            INTO v_items
            FROM (SELECT * FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                  AND p.min_stock IS NOT NULL AND NOT p.made_to_order AND p.stock <= p.min_stock ORDER BY (p.stock > 0), p.name LIMIT 60) p;
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'low_stock_digest') LOOP
                PERFORM public.fn_email_queue('low_stock_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'items', v_items,
                        'total', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                  AND p.min_stock IS NOT NULL AND NOT p.made_to_order AND p.stock <= p.min_stock),
                        'out', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                AND p.min_stock IS NOT NULL AND NOT p.made_to_order AND p.stock <= 0)),
                    'low_stock:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Till payments nobody matched for over an hour.
        FOR b IN SELECT tp.business_id, count(*) AS n, sum(tp.amount - COALESCE(tp.allocated, 0)) AS amount
                 FROM public.mpesa_till_payments tp
                 WHERE tp.status IN ('unclaimed', 'partial') AND tp.created_at < p_now - interval '1 hour'
                 GROUP BY tp.business_id LOOP
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'unclaimed_payments_digest') LOOP
                PERFORM public.fn_email_queue('unclaimed_payments_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'count', b.n, 'amount', b.amount),
                    'unclaimed:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Balance reminders on Mondays, where a business turned them on.
        IF extract(isodow FROM v_today) = 1 THEN
            FOR r IN SELECT c.* FROM public.customers c
                     WHERE c.deleted_at IS NULL AND c.debt_balance > 0 AND trim(COALESCE(c.email, '')) <> ''
                       AND (SELECT enabled FROM public.fn_email_automation(c.business_id, 'debt_reminder')) LOOP
                PERFORM public.fn_email_queue('debt_reminder', r.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(r.business_id), 'balance', r.debt_balance),
                    'debt_reminder:' || r.id || ':' || v_today, NULL, r.id, 'customer', r.id);
                v_n := v_n + 1;
            END LOOP;
        END IF;

        -- Subscription (20261231037: from current_period_end, the date payments move; paid_before
        -- was frozen at the first payment). Paying by hand: reminders 7 and 1 days before, ended
        -- the day after. Auto-renew: "we'll charge your card" 7 and 1 days before (yearly) or 3
        -- and 1 (monthly), and a warning when the card runs out before the date.
        FOR t IN SELECT ts.*, pl.name AS plan_name, (ts.current_period_end AT TIME ZONE 'Africa/Nairobi')::date AS end_on,
                        k.last4 AS card_last4, k.brand AS card_brand,
                        CASE WHEN k.exp_year IS NOT NULL AND k.exp_month BETWEEN 1 AND 12
                             THEN (make_date(k.exp_year, k.exp_month, 1) + interval '1 month' - interval '1 day')::date END AS card_end
                 FROM public.tenant_subscriptions ts
                 LEFT JOIN public.plans pl ON pl.code = ts.plan_code
                 LEFT JOIN public.platform_saved_cards k ON k.tenant_id = ts.tenant_id AND k.removed_at IS NULL LOOP
            SELECT * INTO r FROM public.fn_email_tenant_owner(t.tenant_id);
            CONTINUE WHEN r.email IS NULL;
            IF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
               AND t.auto_renew AND t.cancelled_at IS NULL AND t.card_last4 IS NOT NULL THEN
                IF t.end_on - v_today IN (1, CASE t.billing_cycle WHEN 'annual' THEN 7 ELSE 3 END) THEN
                    PERFORM public.fn_email_queue('auto_renew_upcoming', NULL, r.email, r.name,
                        public.fn_next_bill(t.tenant_id) || jsonb_build_object('platform', public.fn_email_platform(),
                            'cardLast4', t.card_last4, 'cardBrand', t.card_brand, 'daysLeft', t.end_on - v_today),
                        'auto_renew:' || t.tenant_id || ':' || t.end_on || ':' || (t.end_on - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                    v_n := v_n + 1;
                END IF;
                IF t.card_end IS NOT NULL AND t.card_end < t.end_on AND t.end_on - v_today BETWEEN 0 AND 14 THEN
                    PERFORM public.fn_email_queue('card_expiring', NULL, r.email, r.name,
                        jsonb_build_object('platform', public.fn_email_platform(), 'cardLast4', t.card_last4,
                                           'cardEnd', t.card_end, 'dueOn', t.end_on),
                        'card_expiring:' || t.tenant_id || ':' || t.end_on, r.user_id, NULL, 'tenant', t.tenant_id);
                    v_n := v_n + 1;
                END IF;
            ELSIF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
                  AND t.cancelled_at IS NULL AND t.end_on - v_today IN (7, 1) THEN
                PERFORM public.fn_email_queue('subscription_renewal_reminder', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.end_on - 1, 'daysLeft', t.end_on - v_today, 'bill', public.fn_next_bill(t.tenant_id)),
                    'renewal:' || t.tenant_id || ':' || t.end_on || ':' || (t.end_on - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
                  AND NOT t.auto_renew AND v_today - t.end_on = 1 THEN
                PERFORM public.fn_email_queue('subscription_expired', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.end_on - 1, 'bill', public.fn_next_bill(t.tenant_id)),
                    'expired:' || t.tenant_id || ':' || t.end_on, r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'trial' AND t.trial_ends_at IS NOT NULL
                  AND (t.trial_ends_at AT TIME ZONE 'Africa/Nairobi')::date - v_today = 3 THEN
                PERFORM public.fn_email_queue('trial_ending', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'trialEnd', t.trial_ends_at, 'daysLeft', 3),
                    'trial:' || t.tenant_id || ':' || (t.trial_ends_at::date), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            END IF;
        END LOOP;
    END IF;

    -- Old emails go after 13 months (their events with them). Codes and documents were never kept.
    DELETE FROM public.email_outbox WHERE created_at < now() - interval '13 months';
    RETURN v_n;
END;
$$;
