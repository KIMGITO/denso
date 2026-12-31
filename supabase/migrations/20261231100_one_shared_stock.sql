-- 20261231100_one_shared_stock
-- One shared stock for recipes, dish rules, "how much came out" and a stock report that adds up
-- (owner, 2026-12-31; investigation on test, Kaykays: 20 L of milk moved to the kitchen for mala
-- showed as 20 short, and a tray of 30 eggs counted as 1).
--
-- 1. One shared stock. A recipe takes any counted product, sold or not: mala takes milk straight off
--    the fresh milk the till sells. The kitchen copy (products.ingredient_of, 20261231082) is no
--    longer made: move_to_ingredients refuses, a new link is refused, and every kitchen copy is
--    folded back (its stock moved back at its cost, its recipe lines pointed at the product, the
--    empty copy removed). The column stays (removed rows keep it, so old reports can say "kitchen").
--    "Sold to customers" off stays for things never sold (flour, potatoes).
-- 2. Dishes (made to order):
--    * a made-to-order item can't be an ingredient (it has no stock, so every sale would be short),
--      and a product used in a recipe can't be made made to order;
--    * a dish recipe whose amount for ONE item can't be counted to 1 decimal (10 g of sugar counted
--      in kg is 0.01 kg) is refused, like a batch (20261231074): count it in g or ml;
--    * dish_shortages() lists dishes whose ingredients can't make one more, for the till's warning.
--      A short dish still sells (fn_take_recipe, unchanged).
-- 3. Completing a batch can say how much came out (20 L of milk made 19 L of mala). The batch keeps
--    what was planned (planned_quantity); its ingredient cost is spread over what came out, so the
--    shelf value is still exactly what the ingredients cost. No books entry changes: ingredients and
--    what is made are both in Stock.
-- 4. Stock report (stock_period_report_core):
--    * sales count items, not packs (1 tray of 30 = 30);
--    * moves to and from a kitchen copy are their own line (old days still add up);
--    * what was used is split by batch or dish ("Mala batch 20", "Plate of chips 3");
--    * transfers are split by branch ("To Kaykays Zimmer 50");
--    * batches still being made at the end, dish sales that were short, and the branch's name.
-- Money: no new money movement and no new source type.

-- 1. One shared stock --------------------------------------------------------------------------
ALTER TABLE public.production_batches ADD COLUMN IF NOT EXISTS planned_quantity numeric(14,1);

-- The product switches guard (20261231098), without kitchen copies, plus the dish rules.
CREATE OR REPLACE FUNCTION public.fn_product_switches_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_kitchen record; v_used text; v_bom uuid; v_problem text; i record;
BEGIN
    IF NOT NEW.sold_to_customers THEN
        NEW.show_on_website := false;
        NEW.made_to_order := false;
        NEW.category := 'Ingredients';
        NEW.price := 0;
    END IF;
    -- No new kitchen copies: recipes take stock straight from the product (20261231100).
    IF NEW.ingredient_of IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.ingredient_of IS DISTINCT FROM OLD.ingredient_of) THEN
        RAISE EXCEPTION 'Kitchen copies are no longer used. Put the product itself in the recipe.';
    END IF;
    IF NEW.made_to_order AND (TG_OP = 'INSERT' OR NOT OLD.made_to_order) THEN
        IF NEW.stock > 0 THEN
            RAISE EXCEPTION '% still has % % in stock. Count it to 0 first (Stock count), so its value leaves the books, then make it made to order.',
                NEW.name, public.fn_qty(NEW.stock), NEW.unit
                USING HINT = 'field:made_to_order';
        END IF;
        IF TG_OP = 'UPDATE' THEN
            -- Used in a recipe: a made-to-order item has no stock to take.
            SELECT bp.name INTO v_used
            FROM public.bom_ingredients bi
            JOIN public.bill_of_materials b ON b.id = bi.bom_id
            LEFT JOIN public.products bp ON bp.id = b.product_id
            WHERE bi.product_id = NEW.id LIMIT 1;
            IF FOUND THEN
                RAISE EXCEPTION '% is used in the recipe for %. A made-to-order item has no stock for a recipe to take. Take it out of that recipe first.',
                    NEW.name, COALESCE(v_used, 'another product') USING HINT = 'field:made_to_order';
            END IF;
            -- Its recipe must work for one item.
            SELECT id INTO v_bom FROM public.bill_of_materials
            WHERE product_id = NEW.id AND business_id = NEW.business_id
            ORDER BY updated_at DESC, created_at DESC LIMIT 1;
            IF v_bom IS NOT NULL THEN
                FOR i IN SELECT product_id, quantity_required, unit, waste_percentage FROM public.bom_ingredients WHERE bom_id = v_bom LOOP
                    v_problem := public.fn_dish_line_problem(v_bom, i.product_id, i.quantity_required, i.unit, i.waste_percentage, NEW.unit);
                    IF v_problem IS NOT NULL THEN
                        RAISE EXCEPTION '%', v_problem USING HINT = 'field:made_to_order';
                    END IF;
                END LOOP;
            END IF;
        END IF;
        NEW.min_stock := 0;
        NEW.reorder_level := NULL;
    END IF;
    -- A made-to-order dish has no stock of its own (20261231098).
    IF NEW.made_to_order AND TG_OP = 'UPDATE' AND OLD.made_to_order AND NEW.stock > OLD.stock THEN
        RAISE EXCEPTION '% is made to order, so it has no stock of its own. Switch Made to order off on the product first, then add its stock.',
            NEW.name USING HINT = 'field:made_to_order';
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- A product whose old kitchen copy still holds stock (none after this change) keeps its unit.
        SELECT id, stock INTO v_kitchen FROM public.products
        WHERE ingredient_of = NEW.id AND deleted_at IS NULL AND stock > 0;
        IF FOUND THEN
            IF NEW.unit IS DISTINCT FROM OLD.unit THEN
                RAISE EXCEPTION '% has % in the kitchen (Ingredients). Move it back first, then change the unit.',
                    NEW.name, public.fn_qty(v_kitchen.stock, OLD.unit) USING HINT = 'field:unit';
            END IF;
            IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
                RAISE EXCEPTION '% has % in the kitchen (Ingredients). Move its kitchen stock back first.',
                    NEW.name, public.fn_qty(v_kitchen.stock, OLD.unit);
            END IF;
        END IF;
        -- Removing an ingredient: its own permission, not while a recipe uses it or it holds stock.
        -- Server work with no signed-in person (this migration, jobs) skips the permission check.
        IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND NOT OLD.sold_to_customers THEN
            IF auth.uid() IS NOT NULL
               AND NOT public.has_permission(NEW.business_id, 'products.delete', 'ingredients.delete') THEN
                RAISE EXCEPTION 'You don''t have permission to remove ingredients.' USING ERRCODE = '42501';
            END IF;
            IF EXISTS (SELECT 1 FROM public.bom_ingredients bi WHERE bi.product_id = NEW.id) THEN
                RAISE EXCEPTION '% is in a recipe. Take it out of the recipe first.', NEW.name;
            END IF;
            IF OLD.stock > 0 THEN
                RAISE EXCEPTION '% still has % in stock. Count it to 0 first (Stock count), so its value leaves the books.',
                    NEW.name, public.fn_qty(OLD.stock, OLD.unit);
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_product_switches_guard() FROM PUBLIC, anon, authenticated;

-- What is wrong with one dish recipe line for ONE item, or NULL. p_dish_unit: the dish's unit
-- (passed by the product guard, whose row isn't saved yet); NULL reads it.
CREATE OR REPLACE FUNCTION public.fn_dish_line_problem(p_bom_id uuid, p_ingredient_id uuid, p_qty numeric,
    p_unit text, p_waste numeric, p_dish_unit text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE b record; d record; ing record; v_one numeric; v_need numeric; v_r numeric;
BEGIN
    SELECT * INTO b FROM public.bill_of_materials WHERE id = p_bom_id;
    IF NOT FOUND OR COALESCE(b.yield_quantity, 0) <= 0 THEN RETURN NULL; END IF;
    SELECT name, unit, made_to_order INTO d FROM public.products WHERE id = b.product_id;
    IF NOT FOUND OR (p_dish_unit IS NULL AND NOT d.made_to_order) THEN RETURN NULL; END IF;
    SELECT name, unit INTO ing FROM public.products WHERE id = p_ingredient_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    BEGIN
        v_one := public.fn_convert_qty(1, COALESCE(p_dish_unit, d.unit), b.yield_unit) / b.yield_quantity;
        v_need := public.fn_convert_qty(p_qty * v_one, p_unit, ing.unit) * (1 + COALESCE(p_waste, 0) / 100.0);
    EXCEPTION WHEN OTHERS THEN
        RETURN NULL;   -- units that don't convert are refused by fn_bom_units_check
    END;
    v_r := round(v_need, 1);
    IF v_need > 0 AND abs(v_r - v_need) > v_need * 0.05 THEN
        RETURN format('One %s of %s takes %s of %s, which can''t be counted (it rounds to %s). Count %s in a smaller unit (g or ml).',
            COALESCE(p_dish_unit, d.unit), d.name, public.fn_qty(v_need, ing.unit), ing.name, public.fn_qty(v_r, ing.unit), ing.name);
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_dish_line_problem(uuid, uuid, numeric, text, numeric, text) FROM PUBLIC, anon, authenticated;

-- Recipe lines: any counted product (sold or not), never a made-to-order item or the product
-- itself, and a dish line must work for one item. Replaces fn_bom_ingredients_only.
CREATE OR REPLACE FUNCTION public.fn_bom_line_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE ing record; v_made uuid; v_problem text;
BEGIN
    SELECT name, made_to_order INTO ing FROM public.products WHERE id = NEW.product_id;
    IF FOUND AND ing.made_to_order THEN
        RAISE EXCEPTION '% is made to order, so it has no stock for a recipe to take. Use what it is made from instead.', ing.name
            USING HINT = 'made_to_order_ingredient';
    END IF;
    SELECT product_id INTO v_made FROM public.bill_of_materials WHERE id = NEW.bom_id;
    IF v_made IS NOT NULL AND v_made = NEW.product_id THEN
        RAISE EXCEPTION 'A recipe can''t use the product it makes.';
    END IF;
    v_problem := public.fn_dish_line_problem(NEW.bom_id, NEW.product_id, NEW.quantity_required, NEW.unit, NEW.waste_percentage);
    IF v_problem IS NOT NULL THEN
        RAISE EXCEPTION '%', v_problem USING HINT = 'unit_too_big';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_bom_line_rules() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_bom_ingredients_only ON public.bom_ingredients;
DROP TRIGGER IF EXISTS trg_bom_line_rules ON public.bom_ingredients;
-- Named after trg_bom_ingredients_units, so units are checked first.
CREATE TRIGGER trg_bom_line_rules BEFORE INSERT OR UPDATE OF product_id, quantity_required, unit, waste_percentage
    ON public.bom_ingredients FOR EACH ROW EXECUTE FUNCTION public.fn_bom_line_rules();
DROP FUNCTION IF EXISTS public.fn_bom_ingredients_only();

-- No new moves into a kitchen copy.
CREATE OR REPLACE FUNCTION public.move_to_ingredients(p_product_id uuid, p_qty numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RAISE EXCEPTION 'Moving stock to the kitchen is no longer needed: recipes take it straight from the product.';
END;
$$;

-- Fold every kitchen copy back into its product.
DO $$
DECLARE k record;
BEGIN
    FOR k IN SELECT id, ingredient_of, stock FROM public.products
             WHERE ingredient_of IS NOT NULL AND deleted_at IS NULL ORDER BY id LOOP
        IF k.stock > 0 THEN
            PERFORM public.fn_move_kitchen_stock(k.ingredient_of, k.id, k.stock, false);
        END IF;
        UPDATE public.bom_ingredients SET product_id = k.ingredient_of WHERE product_id = k.id;
        UPDATE public.products SET deleted_at = now(), updated_at = now(), last_modified_by = 'System'
        WHERE id = k.id;
    END LOOP;
END;
$$;

-- 2. Dishes the till should warn about ---------------------------------------------------------
-- Every made-to-order dish whose ingredients can't make one more, with the first one short.
CREATE OR REPLACE FUNCTION public.dish_shortages(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v jsonb;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    WITH latest AS (
        SELECT DISTINCT ON (b.product_id) b.id, b.product_id, b.yield_quantity, b.yield_unit, d.name AS dish, d.unit AS dish_unit
        FROM public.bill_of_materials b
        JOIN public.products d ON d.id = b.product_id AND d.made_to_order AND d.deleted_at IS NULL
        WHERE b.business_id = p_business_id AND COALESCE(b.yield_quantity, 0) > 0
        ORDER BY b.product_id, b.updated_at DESC, b.created_at DESC
    ), need AS (
        SELECT l.product_id AS dish_id, p.name, p.unit, p.stock,
               round(public.fn_convert_qty(bi.quantity_required * public.fn_convert_qty(1, l.dish_unit, l.yield_unit) / l.yield_quantity,
                     bi.unit, p.unit) * (1 + COALESCE(bi.waste_percentage, 0) / 100.0), 1) AS need
        FROM latest l
        JOIN public.bom_ingredients bi ON bi.bom_id = l.id
        JOIN public.products p ON p.id = bi.product_id
    ), short AS (
        SELECT DISTINCT ON (dish_id) dish_id, name, unit, stock, need
        FROM need WHERE stock < need ORDER BY dish_id, stock / NULLIF(need, 0)
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object('dishId', dish_id, 'ingredient', name, 'unit', unit,
        'need', need, 'have', GREATEST(stock, 0))), '[]'::jsonb) INTO v FROM short;
    RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.dish_shortages(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dish_shortages(uuid) TO authenticated;

-- 3. Completing a batch with what came out -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_complete_production_batch(p_batch_id uuid, p_staff_name text, p_actual numeric)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_batch record; v_result jsonb; v_actual numeric;
BEGIN
    -- Finishing is open on every plan (20261231055).
    PERFORM set_config('app.open_module', 'production', TRUE);
    PERFORM public.assert_permission((SELECT business_id FROM public.production_batches WHERE id = p_batch_id), 'production.update');
    PERFORM public.assert_business_member((SELECT business_id FROM public.production_batches WHERE id = p_batch_id));
    SELECT * INTO v_batch FROM public.production_batches WHERE id = p_batch_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That batch was not found.'; END IF;
    IF v_batch.status = 'Completed' THEN
        RAISE EXCEPTION 'Batch % is already completed.', COALESCE(v_batch.reference_number, v_batch.id::text);
    END IF;
    IF v_batch.status = 'Cancelled' THEN
        RAISE EXCEPTION 'Batch % was cancelled, so it can''t be completed.', COALESCE(v_batch.reference_number, v_batch.id::text);
    END IF;
    v_actual := round(p_actual, 1);
    IF p_actual IS NOT NULL AND (v_actual IS NULL OR v_actual <= 0) THEN
        RAISE EXCEPTION 'How much came out must be more than 0. If nothing came out, cancel the batch.'
            USING HINT = 'field:actual';
    END IF;
    IF v_actual IS NOT NULL AND v_actual <> v_batch.quantity_produced THEN
        -- The ingredient cost stays the same, so it is spread over what really came out.
        UPDATE public.production_batches
        SET planned_quantity = COALESCE(planned_quantity, quantity_produced), quantity_produced = v_actual
        WHERE id = p_batch_id;
    END IF;
    UPDATE public.production_batches SET status = 'Completed', updated_at = now() WHERE id = p_batch_id;
    PERFORM public.fn_production_add_output(p_batch_id, p_staff_name);
    SELECT row_to_json(b)::jsonb INTO v_result FROM public.production_batches b WHERE b.id = p_batch_id;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_complete_production_batch(uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_complete_production_batch(uuid, text, numeric) TO authenticated;

-- The two-argument form (older apps) completes with what was planned.
CREATE OR REPLACE FUNCTION public.fn_complete_production_batch(p_batch_id uuid, p_staff_name text)
RETURNS jsonb
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.fn_complete_production_batch(p_batch_id, p_staff_name, NULL::numeric) $$;

-- What was made says what was planned when it differs.
CREATE OR REPLACE FUNCTION public.fn_production_add_output(p_batch_id uuid, p_staff_name text) RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    b record; p record; v_out numeric; v_new numeric;
BEGIN
    SELECT * INTO b FROM public.production_batches WHERE id = p_batch_id;
    IF b.product_id IS NULL THEN RETURN; END IF;
    SELECT id, name, stock, cost, unit INTO p FROM public.products WHERE id = b.product_id FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    v_out := round(public.fn_convert_qty(b.quantity_produced, b.unit, p.unit), 1);
    IF v_out <= 0 THEN
        RAISE EXCEPTION '% of % rounds to 0 %. Make more, or count % in a smaller unit.',
            public.fn_qty(b.quantity_produced, b.unit), p.name, p.unit, p.name;
    END IF;
    v_new := p.stock + v_out;
    UPDATE public.products SET stock = v_new,
        cost = round((p.stock * p.cost + b.ingredient_cost) / v_new, 2),
        updated_at = now()
    WHERE id = p.id;
    INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
        previous_stock, new_stock, timestamp, reason, staff_name, batch_id, reference_number, notes)
    VALUES (b.business_id, p.id, p.name, 'Production Output', v_out, p.stock, v_new, now(),
        'Made in batch ' || COALESCE(b.reference_number, b.id::text), p_staff_name, b.id, b.reference_number,
        'Added ' || public.fn_qty(v_out, p.unit)
        || CASE WHEN b.planned_quantity IS NOT NULL AND b.planned_quantity <> b.quantity_produced
                THEN ' (planned ' || public.fn_qty(b.planned_quantity, b.unit) || ')' ELSE '' END
        || ', ingredients KSh ' || to_char(b.ingredient_cost, 'FM999,999,990.00'));
END;
$$;

-- 4. The stock report ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stock_period_report_core(p_business_id uuid, p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_products jsonb;
    v_sales jsonb;
    v_debts jsonb;
    v_making jsonb;
    v_branch jsonb;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'stock_report.view');
    IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN
        RAISE EXCEPTION 'Pick a start that is before the end.';
    END IF;
    IF p_to - p_from > interval '400 days' THEN
        RAISE EXCEPTION 'Pick at most a year at a time.';
    END IF;

    -- Per product. Every change is measured as new_stock - previous_stock, so the parts add up
    -- to closing - opening; whatever no kind explains (sales logged, stock counts) is the rest.
    WITH adj AS (
        SELECT a.product_id, a.type::text AS kind, COALESCE(a.reason, '') AS reason,
               (a.new_stock - a.previous_stock) AS delta, a.batch_id, a.for_product_id,
               a.reference_number, COALESCE(a.notes, '') AS notes
        FROM public.inventory_adjustments a
        WHERE a.business_id = p_business_id AND a.timestamp >= p_from AND a.timestamp < p_to
    ),
    moves AS (
        SELECT product_id,
            SUM(delta) FILTER (WHERE kind = 'Restock' AND reason <> 'Returned') AS received,
            SUM(delta) FILTER (WHERE kind = 'Restock' AND reason = 'Returned') AS returned,
            SUM(delta) FILTER (WHERE kind = 'Transfer In') AS from_branches,
            SUM(delta) FILTER (WHERE kind IN ('Transfer Out', 'Transfer Return')) AS to_branches,
            SUM(delta) FILTER (WHERE kind = 'Production Output' OR (kind = 'Production Reversal' AND delta < 0)) AS made,
            SUM(delta) FILTER (WHERE kind = 'Production Consumption' OR (kind = 'Production Reversal' AND delta > 0)) AS used,
            SUM(delta) FILTER (WHERE kind IN ('Damage', 'Production Waste')) AS waste,
            SUM(delta) FILTER (WHERE kind = 'Supplier Return') AS to_supplier,
            SUM(delta) FILTER (WHERE kind IN ('Moved to Ingredients', 'Moved from Product')) AS kitchen,
            SUM(delta) FILTER (WHERE kind = 'Reconciliation' AND reason = 'Sold') AS sold_logged,
            SUM(delta) FILTER (WHERE kind = 'Reconciliation' AND reason <> 'Sold') AS counted,
            COUNT(*) FILTER (WHERE kind = 'Production Consumption' AND for_product_id IS NOT NULL AND notes LIKE '%Short:%') AS dish_short,
            COUNT(*) AS changes
        FROM adj GROUP BY product_id
    ),
    -- What was used, per batch product or dish: "Mala batch 20", "Plate of chips 3".
    used_by AS (
        SELECT u.product_id, jsonb_agg(jsonb_build_object('label', u.label, 'qty', u.qty) ORDER BY u.qty DESC, u.label) AS lines
        FROM (
            SELECT a.product_id,
                   CASE WHEN a.batch_id IS NOT NULL THEN COALESCE(bp.name, pb.recipe_name, 'Production') || ' batch'
                        WHEN a.for_product_id IS NOT NULL THEN COALESCE(dp.name, 'Dishes')
                        ELSE 'Production' END AS label,
                   -SUM(a.delta) AS qty
            FROM adj a
            LEFT JOIN public.production_batches pb ON pb.id = a.batch_id
            LEFT JOIN public.products bp ON bp.id = pb.product_id
            LEFT JOIN public.products dp ON dp.id = a.for_product_id
            WHERE a.kind = 'Production Consumption' OR (a.kind = 'Production Reversal' AND a.delta > 0)
            GROUP BY 1, 2
            HAVING SUM(a.delta) <> 0
        ) u GROUP BY u.product_id
    ),
    -- Transfers, per other branch. Out lines are positive when stock left.
    branch_moves AS (
        SELECT t.product_id,
               jsonb_agg(jsonb_build_object('label', t.label, 'qty', t.qty) ORDER BY t.qty DESC) FILTER (WHERE t.dir = 'out') AS out_lines,
               jsonb_agg(jsonb_build_object('label', t.label, 'qty', t.qty) ORDER BY t.qty DESC) FILTER (WHERE t.dir = 'in') AS in_lines
        FROM (
            SELECT r.product_id, r.dir, r.label, SUM(r.qty) AS qty
            FROM (
                SELECT a.product_id,
                       CASE WHEN a.kind = 'Transfer In' THEN 'in' ELSE 'out' END AS dir,
                       COALESCE(ob.name, 'other branches') AS label,
                       CASE WHEN a.kind = 'Transfer In' THEN a.delta ELSE -a.delta END AS qty
                FROM adj a
                LEFT JOIN public.stock_transfers st ON st.reference = a.reference_number
                     AND p_business_id IN (st.from_business_id, st.to_business_id)
                LEFT JOIN public.businesses ob ON ob.id = CASE WHEN st.from_business_id = p_business_id THEN st.to_business_id ELSE st.from_business_id END
                WHERE a.kind IN ('Transfer In', 'Transfer Out', 'Transfer Return')
            ) r
            GROUP BY r.product_id, r.dir, r.label
            HAVING SUM(r.qty) <> 0
        ) t GROUP BY t.product_id
    )
    SELECT COALESCE(jsonb_agg(row ORDER BY row->>'name'), '[]'::jsonb) INTO v_products
    FROM (
        SELECT jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'unit', COALESCE(p.unit, ''),
            'price', p.price,
            'stockNow', p.stock,
            'madeToOrder', p.made_to_order,
            'ingredient', NOT p.sold_to_customers,
            'kitchen', p.ingredient_of IS NOT NULL,
            'opening', COALESCE(
                (SELECT a.new_stock FROM public.inventory_adjustments a
                  WHERE a.product_id = p.id AND a.timestamp < p_from ORDER BY a.timestamp DESC, a.created_at DESC LIMIT 1),
                (SELECT a.previous_stock FROM public.inventory_adjustments a
                  WHERE a.product_id = p.id AND a.timestamp >= p_from ORDER BY a.timestamp, a.created_at LIMIT 1),
                p.stock),
            'closing', COALESCE(
                (SELECT a.new_stock FROM public.inventory_adjustments a
                  WHERE a.product_id = p.id AND a.timestamp < p_to ORDER BY a.timestamp DESC, a.created_at DESC LIMIT 1),
                (SELECT a.previous_stock FROM public.inventory_adjustments a
                  WHERE a.product_id = p.id AND a.timestamp >= p_to ORDER BY a.timestamp, a.created_at LIMIT 1),
                p.stock),
            'received', COALESCE(m.received, 0),
            'returned', COALESCE(m.returned, 0),
            'fromBranches', COALESCE(m.from_branches, 0),
            'toBranches', COALESCE(-m.to_branches, 0),
            'fromBranchLines', COALESCE(bm.in_lines, '[]'::jsonb),
            'toBranchLines', COALESCE(bm.out_lines, '[]'::jsonb),
            'made', COALESCE(m.made, 0),
            'used', COALESCE(-m.used, 0),
            'usedLines', COALESCE(ub.lines, '[]'::jsonb),
            'kitchenMove', COALESCE(m.kitchen, 0),
            'waste', COALESCE(-m.waste, 0),
            'toSupplier', COALESCE(-m.to_supplier, 0),
            'soldLogged', COALESCE(-m.sold_logged, 0),
            'counted', COALESCE(m.counted, 0),
            'dishShort', COALESCE(m.dish_short, 0),
            'changes', COALESCE(m.changes, 0)
        ) AS row
        FROM public.products p
        LEFT JOIN moves m ON m.product_id = p.id
        LEFT JOIN used_by ub ON ub.product_id = p.id
        LEFT JOIN branch_moves bm ON bm.product_id = p.id
        WHERE p.business_id = p_business_id
          AND (p.deleted_at IS NULL OR m.product_id IS NOT NULL)
    ) q;

    -- Sales in the range, grouped. Each line gets its share of what the sale charged (less any
    -- delivery fee), so discounts are spread fairly and the lines add up to the sale. Quantities
    -- are items: a tray of 30 is 30 (pack_size, 20261231089).
    WITH lines AS (
        SELECT t.id AS tx_id, t.customer_id, t.customer_name, t.payment_method::text AS method, t.is_delivery,
               ti.product_id, ti.quantity * COALESCE(NULLIF(ti.pack_size, 0), 1) AS quantity,
               COALESCE(ti.line_total, 0) AS line_total,
               GREATEST(t.final_total - CASE WHEN t.is_delivery THEN COALESCE(t.delivery_fee, 0) ELSE 0 END, 0) AS charged,
               SUM(COALESCE(ti.line_total, 0)) OVER (PARTITION BY t.id) AS tx_lines,
               COUNT(*) OVER (PARTITION BY t.id) AS tx_count
        FROM public.transactions t
        JOIN public.transaction_items ti ON ti.transaction_id = t.id
        WHERE t.business_id = p_business_id AND t.deleted_at IS NULL
          AND t.timestamp >= p_from AND t.timestamp < p_to
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productId', g.product_id,
        'customerId', g.customer_id,
        'customerName', g.customer_name,
        'customerType', g.customer_type,
        'method', g.method,
        'delivery', g.is_delivery,
        'qty', g.qty,
        'value', g.value,
        'sales', g.sales
    )), '[]'::jsonb) INTO v_sales
    FROM (
        SELECT l.product_id, l.customer_id,
               COALESCE(c.name, NULLIF(TRIM(l.customer_name), '')) AS customer_name,
               c.customer_type, l.method, l.is_delivery,
               SUM(l.quantity) AS qty,
               ROUND(SUM(CASE WHEN l.tx_lines > 0 THEN l.charged * l.line_total / l.tx_lines ELSE l.charged / l.tx_count END), 2) AS value,
               COUNT(DISTINCT l.tx_id) AS sales
        FROM lines l
        LEFT JOIN public.customers c ON c.id = l.customer_id
        GROUP BY l.product_id, l.customer_id, COALESCE(c.name, NULLIF(TRIM(l.customer_name), '')), c.customer_type, l.method, l.is_delivery
    ) g;

    -- Who owes money now (not as at the end of the range: debts are not logged per day).
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'owes', c.debt_balance) ORDER BY c.debt_balance DESC), '[]'::jsonb)
    INTO v_debts
    FROM public.customers c
    WHERE c.business_id = p_business_id AND c.deleted_at IS NULL AND c.debt_balance > 0;

    -- Batches being made at the end of the range: started before it, not cancelled, nothing added yet.
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'name', COALESCE(bp.name, b.recipe_name, 'Batch'), 'qty', b.quantity_produced, 'unit', COALESCE(b.unit, bp.unit, ''),
        'startedAt', b.created_at, 'reference', b.reference_number) ORDER BY b.created_at), '[]'::jsonb)
    INTO v_making
    FROM public.production_batches b
    LEFT JOIN public.products bp ON bp.id = b.product_id
    WHERE b.business_id = p_business_id AND b.created_at < p_to AND b.status <> 'Cancelled'
      AND NOT EXISTS (SELECT 1 FROM public.inventory_adjustments o
                      WHERE o.batch_id = b.id AND o.type = 'Production Output' AND o.timestamp < p_to)
      AND (b.status <> 'Completed' OR EXISTS (SELECT 1 FROM public.inventory_adjustments o
                      WHERE o.batch_id = b.id AND o.type = 'Production Output'));

    SELECT jsonb_build_object('name', b.name, 'place', COALESCE(b.place_label, ''), 'isMain', COALESCE(b.is_main, false))
    INTO v_branch FROM public.businesses b WHERE b.id = p_business_id;

    RETURN jsonb_build_object('products', v_products, 'sales', v_sales, 'debts', v_debts,
        'beingMade', v_making, 'branch', v_branch);
END;
$$;
REVOKE ALL ON FUNCTION public.stock_period_report_core(uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
