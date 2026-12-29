-- 20261231074_recipe_units
-- Recipes take the right amounts, in any unit, and keep the books equal to the shelf
-- (audit docs/audits/RECIPES_RESTAURANTS_AUDIT_2026-12-29.md, bugs R1 to R5).
--
-- 1. Units: fn_unit_info knows the same list as the app (src/utils/units.ts; a test compares them).
--    kg/g, L/ml, metre/cm and dozen/piece convert; any other unit, listed or typed, only matches
--    itself. fn_convert_qty turns an amount into another unit of the same kind, or refuses.
-- 2. A recipe line's unit must convert to its ingredient's stock unit, and a recipe's "makes" unit to
--    its product's unit. Checked when a recipe is saved (bom_ingredients, bill_of_materials).
-- 3. fn_create_production_batch:
--    * R1: amounts are per batch. Making N takes each ingredient x (N / what the recipe makes).
--    * R4: the recipe's unit is turned into the ingredient's stock unit (500 g of flour counted in
--      kg takes 0.5 kg).
--    * Quantities keep one decimal (20261130007). An amount that would round more than 5% (40 g of
--      salt counted in kg is 0.04 kg, which rounds to 0) is refused, and the message says to count
--      that ingredient in g or ml.
--    * R5: the extra for waste is its own "Production Waste" row, so the books show it as a stock loss.
--    * The cost of the ingredients used (not the waste) is kept on the batch (ingredient_cost).
-- 4. Completing a batch (here or in fn_complete_production_batch) adds what was made, in the
--    product's unit, and sets the product's cost to the average of what it had and what the batch
--    cost (R2, R3). A sale then takes that cost out of the books' Stock, so the books keep matching
--    the shelf. While a batch is In progress its ingredients are off the shelf but still in the
--    books' Stock (work in progress); completing or cancelling it settles that.
-- 5. change_product_unit: changing kg to g (or L to ml) turns the stock, minimum stock, reorder
--    levels, cost and prices with it, in one step, so the shelf value is unchanged. Refused when a
--    price or cost can't be written to the cent in the new unit, or the stock to one decimal.
--    A unit of another kind (Litres to piece, a common fix) only changes the name.
-- Money: the only books entries are the waste rows, which post through the existing stock_adj
-- source (stock_loss); no new source type.

-- 1. Units ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_unit_info(p_unit text, OUT unit_key text, OUT kind text, OUT factor numeric)
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    WITH n AS (
        SELECT COALESCE(NULLIF(lower(regexp_replace(regexp_replace(btrim(COALESCE(p_unit, '')), '\s+', ' ', 'g'), '\.$', '')), ''), 'piece') AS u
    ), d(k, kd, f, names) AS (VALUES
        ('kg', 'mass', 1000, ARRAY['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms']),
        ('g', 'mass', 1, ARRAY['g', 'gm', 'gms', 'gram', 'grams', 'gramme', 'grammes', 'gr']),
        ('L', 'volume', 1000, ARRAY['l', 'l', 'litre', 'litres', 'liter', 'liters', 'ltr', 'ltrs', 'lt', 'lts']),
        ('ml', 'volume', 1, ARRAY['ml', 'mls', 'millilitre', 'millilitres', 'milliliter', 'milliliters']),
        ('piece', 'piece', 1, ARRAY['piece', 'pieces', 'pc', 'pcs', 'unit', 'units', 'item', 'items', 'each', 'no', 'nos']),
        ('dozen', 'piece', 12, ARRAY['dozen', 'dozens', 'doz', 'dz']),
        ('plate', 'plate', 1, ARRAY['plate', 'plates']),
        ('packet', 'packet', 1, ARRAY['packet', 'packets', 'pkt', 'pkts', 'pack', 'packs']),
        ('bottle', 'bottle', 1, ARRAY['bottle', 'bottles', 'btl']),
        ('can', 'can', 1, ARRAY['can', 'cans', 'tin', 'tins']),
        ('cup', 'cup', 1, ARRAY['cup', 'cups']),
        ('glass', 'glass', 1, ARRAY['glass', 'glasses']),
        ('bowl', 'bowl', 1, ARRAY['bowl', 'bowls']),
        ('bag', 'bag', 1, ARRAY['bag', 'bags', 'sack', 'sacks']),
        ('box', 'box', 1, ARRAY['box', 'boxes', 'carton', 'cartons']),
        ('tray', 'tray', 1, ARRAY['tray', 'trays']),
        ('bunch', 'bunch', 1, ARRAY['bunch', 'bunches']),
        ('loaf', 'loaf', 1, ARRAY['loaf', 'loaves']),
        ('jar', 'jar', 1, ARRAY['jar', 'jars']),
        ('tub', 'tub', 1, ARRAY['tub', 'tubs']),
        ('block', 'block', 1, ARRAY['block', 'blocks']),
        ('roll', 'roll', 1, ARRAY['roll', 'rolls']),
        ('pair', 'pair', 1, ARRAY['pair', 'pairs']),
        ('set', 'set', 1, ARRAY['set', 'sets']),
        ('metre', 'length', 100, ARRAY['metre', 'm', 'metres', 'meter', 'meters', 'mtr']),
        ('cm', 'length', 1, ARRAY['cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters'])
    )
    SELECT COALESCE(d.k, btrim(p_unit)), COALESCE(d.kd, 'unit:' || n.u), COALESCE(d.f, 1)::numeric
    FROM n LEFT JOIN d ON n.u = ANY (d.names)
    LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION public.fn_unit_info(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_convert_qty(p_qty numeric, p_from text, p_to text)
RETURNS numeric
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE f record; t record;
BEGIN
    SELECT * INTO f FROM public.fn_unit_info(p_from);
    SELECT * INTO t FROM public.fn_unit_info(p_to);
    IF f.kind <> t.kind THEN
        RAISE EXCEPTION '% can''t be turned into %. Use a unit of the same kind (kg and g, L and ml).',
            COALESCE(NULLIF(btrim(p_from), ''), 'piece'), COALESCE(NULLIF(btrim(p_to), ''), 'piece')
            USING HINT = 'unit_mismatch';
    END IF;
    RETURN p_qty * f.factor / t.factor;
END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_convert_qty(numeric, text, text) TO authenticated, service_role;

-- 2. Recipes use units that convert -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_bom_units_check() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE v_name text; v_unit text;
BEGIN
    IF TG_TABLE_NAME = 'bom_ingredients' THEN
        SELECT name, unit INTO v_name, v_unit FROM public.products WHERE id = NEW.product_id;
        IF FOUND AND (SELECT kind FROM public.fn_unit_info(NEW.unit)) <> (SELECT kind FROM public.fn_unit_info(v_unit)) THEN
            RAISE EXCEPTION '% is counted in %, so the recipe can''t use %. Use % or a unit that converts with it (kg and g, L and ml).',
                v_name, v_unit, NEW.unit, v_unit
                USING HINT = 'field:unit';
        END IF;
    ELSE
        SELECT name, unit INTO v_name, v_unit FROM public.products WHERE id = NEW.product_id;
        IF FOUND AND (SELECT kind FROM public.fn_unit_info(NEW.yield_unit)) <> (SELECT kind FROM public.fn_unit_info(v_unit)) THEN
            RAISE EXCEPTION '% is counted in %, so the recipe must make % too, not %.', v_name, v_unit, v_unit, NEW.yield_unit
                USING HINT = 'field:yield_unit';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_bom_ingredients_units ON public.bom_ingredients;
CREATE TRIGGER trg_bom_ingredients_units BEFORE INSERT OR UPDATE OF unit, product_id ON public.bom_ingredients
    FOR EACH ROW EXECUTE FUNCTION public.fn_bom_units_check();
DROP TRIGGER IF EXISTS trg_bill_of_materials_units ON public.bill_of_materials;
CREATE TRIGGER trg_bill_of_materials_units BEFORE INSERT OR UPDATE OF yield_unit, product_id ON public.bill_of_materials
    FOR EACH ROW EXECUTE FUNCTION public.fn_bom_units_check();

-- 3 and 4. Making a batch -------------------------------------------------------------------------
ALTER TABLE public.production_batches ADD COLUMN IF NOT EXISTS ingredient_cost numeric(14,2) NOT NULL DEFAULT 0;

-- What made stock costs: the average of what was on the shelf and what the batch cost.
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
        'Added ' || public.fn_qty(v_out, p.unit) || ', ingredients KSh ' || to_char(b.ingredient_cost, 'FM999,999,990.00'));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_production_add_output(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_create_production_batch(p_business_id uuid, p_bom_id uuid, p_recipe_name text,
    p_quantity_produced numeric, p_unit text, p_status text, p_staff_name text, p_date timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_bom record; i record;
    v_scale numeric; v_need numeric; v_waste numeric; v_total numeric; v_total_r numeric; v_waste_r numeric; v_use_r numeric;
    v_batch_id uuid; v_ref text; v_status text; v_cost numeric := 0; v_unit text; v_result jsonb;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'production.create');
    PERFORM public.assert_business_member(p_business_id);
    SELECT * INTO v_bom FROM public.bill_of_materials WHERE id = p_bom_id AND business_id = p_business_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'That recipe is not in this business.'; END IF;
    IF p_quantity_produced IS NULL OR p_quantity_produced <= 0 THEN
        RAISE EXCEPTION 'How much is made must be more than 0.';
    END IF;
    v_status := COALESCE(p_status, 'In Progress');
    IF v_status NOT IN ('Pending', 'In Progress', 'Completed') THEN RAISE EXCEPTION 'Unknown batch status.'; END IF;
    v_unit := COALESCE(NULLIF(btrim(p_unit), ''), v_bom.yield_unit);
    -- R1: the recipe is for one batch that makes yield_quantity.
    v_scale := public.fn_convert_qty(p_quantity_produced, v_unit, v_bom.yield_unit) / v_bom.yield_quantity;

    -- Check every ingredient first (locks the rows), so nothing moves unless all of it can.
    FOR i IN
        SELECT bi.quantity_required, bi.waste_percentage, bi.unit AS r_unit, p.id, p.name, p.stock, p.cost, p.unit
        FROM public.bom_ingredients bi JOIN public.products p ON p.id = bi.product_id
        WHERE bi.bom_id = p_bom_id ORDER BY p.id FOR UPDATE OF p
    LOOP
        v_need := public.fn_convert_qty(i.quantity_required * v_scale, i.r_unit, i.unit);
        v_total := v_need * (1 + i.waste_percentage / 100.0);
        v_total_r := round(v_total, 1);
        IF v_total > 0 AND abs(v_total_r - v_total) > v_total * 0.05 THEN
            RAISE EXCEPTION '% is counted in %, so % can''t be taken exactly (it rounds to %). Count % in a smaller unit (g or ml), or make a bigger batch.',
                i.name, i.unit, public.fn_qty(v_total, i.unit), public.fn_qty(v_total_r, i.unit), i.name
                USING HINT = 'unit_too_big';
        END IF;
        IF i.stock < v_total_r THEN
            RAISE EXCEPTION 'Not enough %: the batch needs %, there is %.', i.name, public.fn_qty(v_total_r, i.unit), public.fn_qty(i.stock, i.unit)
                USING HINT = 'not_enough_stock';
        END IF;
    END LOOP;

    v_ref := 'BATCH-' || to_char(COALESCE(p_date, now()), 'YYYYMMDD') || '-' || upper(substring(gen_random_uuid()::text FROM 1 FOR 4));
    INSERT INTO public.production_batches (business_id, recipe_name, product_id, bom_id, quantity_produced, unit,
        status, staff_name, reference_number, date, created_at, updated_at)
    VALUES (p_business_id, COALESCE(NULLIF(btrim(p_recipe_name), ''), v_bom.name), v_bom.product_id, p_bom_id,
        p_quantity_produced, v_unit, v_status, p_staff_name, v_ref, COALESCE(p_date, now()), now(), now())
    RETURNING id INTO v_batch_id;

    FOR i IN
        SELECT bi.quantity_required, bi.waste_percentage, bi.unit AS r_unit, p.id, p.name, p.stock, p.cost, p.unit
        FROM public.bom_ingredients bi JOIN public.products p ON p.id = bi.product_id
        WHERE bi.bom_id = p_bom_id ORDER BY p.id
    LOOP
        v_need := public.fn_convert_qty(i.quantity_required * v_scale, i.r_unit, i.unit);
        v_waste := v_need * i.waste_percentage / 100.0;
        v_total_r := round(v_need + v_waste, 1);
        v_waste_r := LEAST(round(v_waste, 1), v_total_r);
        v_use_r := v_total_r - v_waste_r;
        CONTINUE WHEN v_total_r <= 0;
        UPDATE public.products SET stock = stock - v_total_r, updated_at = now() WHERE id = i.id;
        IF v_use_r > 0 THEN
            INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                previous_stock, new_stock, timestamp, reason, staff_name, batch_id, reference_number, notes)
            VALUES (p_business_id, i.id, i.name, 'Production Consumption', -v_use_r, i.stock, i.stock - v_use_r, now(),
                'Used in batch ' || v_ref || ' (' || COALESCE(NULLIF(btrim(p_recipe_name), ''), v_bom.name) || ')', p_staff_name, v_batch_id, v_ref,
                public.fn_qty(v_use_r, i.unit) || ' for ' || public.fn_qty(p_quantity_produced, v_unit));
            v_cost := v_cost + v_use_r * i.cost;
        END IF;
        IF v_waste_r > 0 THEN
            -- Posted to the books as a stock loss (acc_post_source stock_adj).
            INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
                previous_stock, new_stock, timestamp, reason, staff_name, batch_id, reference_number, notes)
            VALUES (p_business_id, i.id, i.name, 'Production Waste', -v_waste_r, i.stock - v_use_r, i.stock - v_total_r, now(),
                'Waste in batch ' || v_ref || ' (' || i.waste_percentage || '% in the recipe)', p_staff_name, v_batch_id, v_ref,
                public.fn_qty(v_waste_r, i.unit) || ' expected waste');
        END IF;
    END LOOP;

    UPDATE public.production_batches SET ingredient_cost = round(v_cost, 2) WHERE id = v_batch_id;
    IF v_status = 'Completed' THEN
        PERFORM public.fn_production_add_output(v_batch_id, p_staff_name);
    END IF;
    SELECT row_to_json(b)::jsonb INTO v_result FROM public.production_batches b WHERE b.id = v_batch_id;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_create_production_batch(uuid, uuid, text, numeric, text, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_create_production_batch(uuid, uuid, text, numeric, text, text, text, timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_complete_production_batch(p_batch_id uuid, p_staff_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_batch record; v_result jsonb;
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
    UPDATE public.production_batches SET status = 'Completed', updated_at = now() WHERE id = p_batch_id;
    PERFORM public.fn_production_add_output(p_batch_id, p_staff_name);
    SELECT row_to_json(b)::jsonb INTO v_result FROM public.production_batches b WHERE b.id = p_batch_id;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_complete_production_batch(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_complete_production_batch(uuid, text) TO authenticated, service_role;

-- 5. Changing a product's unit ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.change_product_unit(p_product_id uuid, p_unit text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    p record; f record; t record; r numeric; v_unit text := btrim(COALESCE(p_unit, ''));
    v_stock numeric; v_cost numeric; v_price numeric;
BEGIN
    SELECT * INTO p FROM public.products WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That product was not found.'; END IF;
    PERFORM public.assert_permission(p.business_id, 'products.update');
    PERFORM public.assert_business_member(p.business_id);
    IF v_unit = '' THEN RAISE EXCEPTION 'Choose a unit.' USING HINT = 'field:unit'; END IF;
    IF length(v_unit) > 30 THEN RAISE EXCEPTION 'A unit is 30 characters at most.' USING HINT = 'field:unit'; END IF;
    SELECT * INTO f FROM public.fn_unit_info(p.unit);
    SELECT * INTO t FROM public.fn_unit_info(v_unit);
    v_unit := t.unit_key;
    IF f.kind <> t.kind OR f.factor = t.factor THEN
        -- Another kind of unit (a fix such as Litres to piece) or the same size: only the name changes.
        UPDATE public.products SET unit = v_unit, updated_at = now() WHERE id = p.id;
        RETURN jsonb_build_object('unit', v_unit, 'converted', false, 'stock', p.stock);
    END IF;
    r := f.factor / t.factor;   -- kg to g: 1000
    v_stock := p.stock * r; v_cost := p.cost / r; v_price := p.price / r;
    IF v_stock <> round(v_stock, 1) THEN
        RAISE EXCEPTION '% in stock can''t be written in % to one decimal. Keep %.', public.fn_qty(p.stock, p.unit), v_unit, p.unit
            USING HINT = 'field:unit';
    END IF;
    IF v_cost <> round(v_cost, 2) OR v_price <> round(v_price, 2)
       OR p.website_was_price / r <> round(p.website_was_price / r, 2) OR p.supplier_price / r <> round(p.supplier_price / r, 2) THEN
        RAISE EXCEPTION 'The price or cost of one % can''t be written to the cent for one %. Keep %, or change the price first.', p.unit, v_unit, p.unit
            USING HINT = 'field:unit';
    END IF;
    UPDATE public.products SET unit = v_unit, stock = v_stock, cost = v_cost, price = v_price,
        min_stock = round(min_stock * r, 1), reorder_level = round(reorder_level * r, 1), reorder_qty = GREATEST(round(reorder_qty * r, 1), 0.1),
        website_was_price = website_was_price / r, supplier_price = supplier_price / r, updated_at = now()
    WHERE id = p.id;
    RETURN jsonb_build_object('unit', v_unit, 'converted', true, 'stock', v_stock);
END;
$$;
REVOKE ALL ON FUNCTION public.change_product_unit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_product_unit(uuid, text) TO authenticated, service_role;
