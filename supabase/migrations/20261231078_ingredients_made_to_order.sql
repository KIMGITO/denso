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

-- Small changes inside existing functions, made on their current text; stops if a function
-- isn't the one expected (the text must be there exactly p_count times).
CREATE OR REPLACE FUNCTION pg_temp.mto_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- Selling ------------------------------------------------------------------------------------
-- Before the line is saved: refuse an ingredient, and for a dish take its recipe and cost it.

SELECT pg_temp.mto_patch('public.fn_set_sale_line_cost()',
    $q$BEGIN
    IF NEW.unit_cost IS NULL THEN
        SELECT cost INTO NEW.unit_cost FROM public.products WHERE id = NEW.product_id;
    END IF;
    RETURN NEW;
END;$q$,
    $q$DECLARE p record; v_b uuid; v_who text;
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
END;$q$);

SELECT pg_temp.mto_patch('public.fn_process_transaction_item()',
    $q$    v_staff_name  TEXT;
BEGIN
$q$,
    $q$    v_staff_name  TEXT;
BEGIN
    -- A dish took its ingredients before it was saved (20261231078); it has no stock.
    IF NEW.made_to_order THEN RETURN NEW; END IF;
$q$);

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
SELECT pg_temp.mto_patch('public.fn_sale_void_reverse()',
    $q$WHERE transaction_id = NEW.id AND product_id IS NOT NULL LOOP$q$,
    $q$WHERE transaction_id = NEW.id AND product_id IS NOT NULL AND NOT made_to_order LOOP$q$);
SELECT pg_temp.mto_patch('public.fn_sale_void_reverse()',
    $q$    END LOOP;
    RETURN NEW;$q$,
    $q$    END LOOP;
    -- A dish's ingredients go back instead (20261231078).
    PERFORM public.fn_give_back_recipe(NEW.business_id, v_ref, v_by, 'Sale removed');
    RETURN NEW;$q$);

-- Quotes and orders: a dish takes its ingredients when delivered --------------------------
SELECT pg_temp.mto_patch('public.deliver_sales_order(uuid, jsonb, text)',
    $q$    v_who   TEXT := public.acc_who();$q$,
    $q$    v_who   TEXT := public.acc_who();
    v_mto   BOOLEAN;$q$);
SELECT pg_temp.mto_patch('public.deliver_sales_order(uuid, jsonb, text)',
    $q$        v_cost := 0;
        IF v_l.product_id IS NOT NULL THEN
$q$,
    $q$        v_cost := 0;
        v_mto := false;
        IF v_l.product_id IS NOT NULL THEN
            PERFORM public.fn_assert_sold(v_l.product_id);
            SELECT made_to_order INTO v_mto FROM public.products WHERE id = v_l.product_id;
            v_mto := COALESCE(v_mto, false);
        END IF;
        IF v_mto THEN
            v_cost := public.fn_take_recipe(v_o.business_id, v_l.product_id, v_qty, v_no, v_who) / v_qty;
        ELSIF v_l.product_id IS NOT NULL THEN
$q$);
SELECT pg_temp.mto_patch('public.deliver_sales_order(uuid, jsonb, text)',
    $q$INSERT INTO public.sales_delivery_lines (delivery_id, business_id, order_line_id, product_id, name, quantity, unit_cost)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.product_id, v_l.name, v_qty, round(COALESCE(v_cost, 0), 2));$q$,
    $q$INSERT INTO public.sales_delivery_lines (delivery_id, business_id, order_line_id, product_id, name, quantity, unit_cost, made_to_order)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.product_id, v_l.name, v_qty, round(COALESCE(v_cost, 0), 2), v_mto);$q$);
SELECT pg_temp.mto_patch('public.cancel_sales_delivery(uuid, text)',
    $q$        IF v_l.product_id IS NOT NULL THEN
$q$,
    $q$        IF v_l.product_id IS NOT NULL AND NOT v_l.made_to_order THEN
$q$);
SELECT pg_temp.mto_patch('public.cancel_sales_delivery(uuid, text)',
    $q$    END LOOP;
    UPDATE public.sales_deliveries$q$,
    $q$    END LOOP;
    PERFORM public.fn_give_back_recipe(v_d.business_id, v_d.number, v_who, 'Delivery undone');
    UPDATE public.sales_deliveries$q$);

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
SELECT pg_temp.mto_patch('public.create_credit_note(uuid, jsonb)',
    $q$CASE WHEN v_stock AND v_il.product_id IS NOT NULL THEN round(COALESCE(v_cost, 0), 2) ELSE 0 END$q$,
    $q$CASE WHEN v_stock AND v_il.product_id IS NOT NULL AND NOT public.fn_credit_line_is_dish(NULL, v_il.id) THEN round(COALESCE(v_cost, 0), 2) ELSE 0 END$q$);
SELECT pg_temp.mto_patch('public.create_credit_note(uuid, jsonb)',
    $q$CASE WHEN v_stock THEN round(v_cost, 2) ELSE 0 END$q$,
    $q$CASE WHEN v_stock AND NOT v_ti.made_to_order THEN round(v_cost, 2) ELSE 0 END$q$);
SELECT pg_temp.mto_patch('public.create_credit_note(uuid, jsonb)',
    $q$WHERE cl.credit_note_id = v_id AND cl.product_id IS NOT NULL
$q$,
    $q$WHERE cl.credit_note_id = v_id AND cl.product_id IS NOT NULL
              AND NOT public.fn_credit_line_is_dish(cl.transaction_item_id, cl.invoice_line_id)
$q$);

-- 4. Website: a dish is always in stock ---------------------------------------------------
SELECT pg_temp.mto_patch('public.fn_product_available(uuid, uuid)',
    $q$    SELECT GREATEST(0, p.stock - COALESCE((
        SELECT h.held FROM public.fn_held_quantities(p.business_id, p_exclude_order) h
        WHERE h.product_id = p.id), 0))
$q$,
    $q$    SELECT CASE WHEN p.made_to_order THEN 100 ELSE GREATEST(0, p.stock - COALESCE((
        SELECT h.held FROM public.fn_held_quantities(p.business_id, p_exclude_order) h
        WHERE h.product_id = p.id), 0)) END
$q$);
SELECT pg_temp.mto_patch('public.get_product_availability(text, uuid[])',
    $q$trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0))))$q$,
    $q$CASE WHEN p.made_to_order THEN 100 ELSE trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))) END$q$);
SELECT pg_temp.mto_patch('public.get_product_availability(text, uuid[])',
    $q$'inStock', p.stock - COALESCE(h.held, 0) > 0$q$,
    $q$'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0$q$);
SELECT pg_temp.mto_patch('public.fn_public_storefront_data(text)',
    $q$trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0))))$q$,
    $q$CASE WHEN p.made_to_order THEN 100 ELSE trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))) END$q$);
SELECT pg_temp.mto_patch('public.fn_public_storefront_data(text)',
    $q$'inStock', p.stock - COALESCE(h.held, 0) > 0$q$,
    $q$'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0$q$);

-- Reports: a dish is never "out of stock" ---------------------------------------------------
SELECT pg_temp.mto_patch('public.fn_shift_report_text(uuid, timestamp with time zone, text)',
    $q$WHERE p.stock <= 0 OR (p.min_stock > 0 AND p.stock <= p.min_stock)$q$,
    $q$WHERE NOT p.made_to_order AND (p.stock <= 0 OR (p.min_stock > 0 AND p.stock <= p.min_stock))$q$);
SELECT pg_temp.mto_patch('public.run_email_schedules(timestamp with time zone)',
    $q$p.min_stock IS NOT NULL AND$q$,
    $q$p.min_stock IS NOT NULL AND NOT p.made_to_order AND$q$, 4);
