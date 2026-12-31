-- 20261231087_edit_recipe
-- Recipes (Production → bill_of_materials) can be edited: name, product made, how many one batch
-- makes, and the ingredient lines. Before this a recipe could only be created and deleted.
--
-- update_bom replaces the header and every ingredient line in one call, so a failed save never
-- leaves a recipe with half its lines. Past batches keep what they used (a batch takes the
-- ingredients when it is made, fn_create_production_batch); only later batches use
-- the new lines. Needs bom.update (the table rules check the same). No money moves here.

CREATE OR REPLACE FUNCTION public.update_bom(
    p_bom_id uuid,
    p_name text,
    p_product_id uuid,
    p_yield_quantity numeric,
    p_yield_unit text,
    p_ingredients jsonb
) RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_business uuid;
    v_line jsonb;
BEGIN
    SELECT business_id INTO v_business FROM public.bill_of_materials WHERE id = p_bom_id;
    IF v_business IS NULL THEN
        RAISE EXCEPTION 'That recipe is no longer there.' USING ERRCODE = 'P0002';
    END IF;
    PERFORM public.assert_business_member(v_business);
    PERFORM public.assert_permission(v_business, 'bom.update');

    IF length(trim(COALESCE(p_name, ''))) = 0 THEN
        RAISE EXCEPTION 'Give the recipe a name.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(p_yield_quantity, 0) <= 0 THEN
        RAISE EXCEPTION 'Say how many one batch makes.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products
                   WHERE id = p_product_id AND business_id = v_business AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Choose a product from this shop.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(COALESCE(p_ingredients, 'null'::jsonb)) <> 'array' OR jsonb_array_length(p_ingredients) = 0 THEN
        RAISE EXCEPTION 'Add at least one ingredient.' USING ERRCODE = '22023';
    END IF;

    FOR v_line IN SELECT * FROM jsonb_array_elements(p_ingredients) LOOP
        IF NOT EXISTS (SELECT 1 FROM public.products
                       WHERE id = (v_line->>'product_id')::uuid AND business_id = v_business AND deleted_at IS NULL) THEN
            RAISE EXCEPTION 'An ingredient is not a product of this shop.' USING ERRCODE = '22023';
        END IF;
        IF COALESCE((v_line->>'quantity_required')::numeric, 0) <= 0 THEN
            RAISE EXCEPTION 'Each ingredient needs an amount above 0.' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    UPDATE public.bill_of_materials
    SET name = trim(p_name),
        product_id = p_product_id,
        yield_quantity = p_yield_quantity,
        yield_unit = COALESCE(NULLIF(trim(p_yield_unit), ''), 'Unit'),
        updated_at = now()
    WHERE id = p_bom_id;

    DELETE FROM public.bom_ingredients WHERE bom_id = p_bom_id;
    INSERT INTO public.bom_ingredients (bom_id, product_id, quantity_required, unit, waste_percentage)
    SELECT p_bom_id,
           (l->>'product_id')::uuid,
           (l->>'quantity_required')::numeric,
           COALESCE(NULLIF(trim(l->>'unit'), ''), 'Unit'),
           LEAST(100, GREATEST(0, COALESCE((l->>'waste_percentage')::numeric, 0)))
    FROM jsonb_array_elements(p_ingredients) AS l;
END;
$$;

REVOKE ALL ON FUNCTION public.update_bom(uuid, text, uuid, numeric, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_bom(uuid, text, uuid, numeric, text, jsonb) TO authenticated, service_role;
