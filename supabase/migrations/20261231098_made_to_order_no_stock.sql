-- A made-to-order product can't take stock (found 2026-12-31 on test, Kaykays Test).
-- Fresh milk and eggs were saved as made to order (stock 0, allowed), then Restock put 250 and 60 on
-- them. The guard only checked the moment the switch went on, so stock came in afterwards; every sale
-- then skipped the stock (dish rule), costed the line at 0 (no recipe) and the till hid the balance.
-- Now stock rising on a made-to-order product is refused, and any product already in that state is
-- made counted again (it holds stock, so it is counted). Live had none (checked 2026-12-31).

CREATE OR REPLACE FUNCTION public.fn_product_switches_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_src record; v_kitchen record;
BEGIN
    IF NOT NEW.sold_to_customers THEN
        NEW.show_on_website := false;
        NEW.made_to_order := false;
        NEW.category := 'Ingredients';
        NEW.price := 0;
    END IF;
    IF NEW.made_to_order AND (TG_OP = 'INSERT' OR NOT OLD.made_to_order) THEN
        IF NEW.stock > 0 THEN
            RAISE EXCEPTION '% still has % % in stock. Count it to 0 first (Stock count), so its value leaves the books, then make it made to order.',
                NEW.name, public.fn_qty(NEW.stock), NEW.unit
                USING HINT = 'field:made_to_order';
        END IF;
        IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.products k WHERE k.ingredient_of = NEW.id AND k.deleted_at IS NULL) THEN
            RAISE EXCEPTION '% has kitchen stock in Ingredients, so it can''t be made to order. Remove its kitchen ingredient first.', NEW.name
                USING HINT = 'field:made_to_order';
        END IF;
        NEW.min_stock := 0;
        NEW.reorder_level := NULL;
    END IF;
    -- A made-to-order dish has no stock of its own (20261231098): stock coming in (restock, goods
    -- received, transfer in, count) is refused, or sales would skip it and the till hide it.
    IF NEW.made_to_order AND TG_OP = 'UPDATE' AND OLD.made_to_order AND NEW.stock > OLD.stock THEN
        RAISE EXCEPTION '% is made to order, so it has no stock of its own. Switch Made to order off on the product first, then add its stock.',
            NEW.name USING HINT = 'field:made_to_order';
    END IF;

    -- A kitchen copy: linked only to a product for sale that is counted; same name and unit.
    IF NEW.ingredient_of IS NOT NULL THEN
        SELECT id, name, unit, sold_to_customers, made_to_order, business_id INTO v_src
        FROM public.products WHERE id = NEW.ingredient_of;
        IF NOT FOUND OR v_src.business_id <> NEW.business_id OR NOT v_src.sold_to_customers OR v_src.made_to_order THEN
            RAISE EXCEPTION 'Kitchen stock can only be linked to a counted product for sale in this branch.';
        END IF;
        NEW.name := v_src.name;
        NEW.unit := v_src.unit;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        -- A product for sale whose kitchen copy holds stock keeps its unit and isn't removed.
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
        IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND NOT OLD.sold_to_customers THEN
            IF NOT public.has_permission(NEW.business_id, 'products.delete', 'ingredients.delete') THEN
                RAISE EXCEPTION 'You don''t have permission to remove ingredients.' USING ERRCODE = '42501';
            END IF;
            IF EXISTS (SELECT 1 FROM public.bom_ingredients bi WHERE bi.product_id = NEW.id) THEN
                RAISE EXCEPTION '% is in a recipe. Take it out of the recipe first.', NEW.name;
            END IF;
            IF OLD.stock > 0 THEN
                RAISE EXCEPTION '% still has % in stock. %', NEW.name, public.fn_qty(OLD.stock, OLD.unit),
                    CASE WHEN OLD.ingredient_of IS NOT NULL THEN 'Move it back to the product first.'
                         ELSE 'Count it to 0 first (Stock count), so its value leaves the books.' END;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$function$;

UPDATE public.products SET made_to_order = false, updated_at = now()
WHERE made_to_order AND stock > 0;
