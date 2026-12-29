-- 20261231082_ingredients_section
-- Ingredients get their own screen, short form and permissions; a product for sale can have one
-- linked kitchen ingredient that stock moves into and back from; recipes take ingredients only.
-- Design docs/superpowers/specs/2026-12-29-ingredients-section-design.md,
-- plan docs/superpowers/plans/2026-12-29-ingredients-section.md.
--
-- 1. An ingredient is a products row with sold_to_customers = false. It always has category
--    'Ingredients', price 0, show_on_website off. products.ingredient_of links the kitchen copy of
--    a product for sale (milk for cooking); its name and unit follow the product.
-- 2. move_to_ingredients / move_from_ingredients move stock between the two at the giver's cost.
--    The receiver's cost becomes the 2-dp average; the cents that rounding adds or loses are kept
--    on the receiving row (value_rounding) and posted Stock / Stock loss (source stock_adj), so
--    the books' Stock always equals stock x cost. Product-side rows are 'Moved to Ingredients',
--    kitchen-side rows 'Moved from Product'; the sign of the quantity shows the direction.
-- 3. A recipe line can't name a product for sale. Existing lines are moved to a kitchen copy
--    (stock 0) by fn_link_recipe_ingredients().
-- 4. Permissions ingredients.view/create/edit/delete (module production). Rows for sale stay
--    invisible to someone who only has ingredients.view.

-- 1. Columns ---------------------------------------------------------------------------------------
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS ingredient_of uuid REFERENCES public.products(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_ingredient_of ON public.products (ingredient_of)
    WHERE ingredient_of IS NOT NULL AND deleted_at IS NULL;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_ingredient_of_not_sold;
ALTER TABLE public.products ADD CONSTRAINT products_ingredient_of_not_sold CHECK (ingredient_of IS NULL OR NOT sold_to_customers);
ALTER TABLE public.inventory_adjustments ADD COLUMN IF NOT EXISTS value_rounding numeric(14,2) NOT NULL DEFAULT 0;

-- The product switches guard (20261231078), plus the ingredient rules.
CREATE OR REPLACE FUNCTION public.fn_product_switches_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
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
$$;
REVOKE ALL ON FUNCTION public.fn_product_switches_guard() FROM PUBLIC, anon, authenticated;

-- The kitchen copy follows its product's name and unit.
CREATE OR REPLACE FUNCTION public.fn_kitchen_follows_product() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        -- The product is gone (its kitchen copy was empty, the guard checked): the copy stays as a
        -- plain ingredient, so nothing can be moved back into a removed product.
        UPDATE public.products SET ingredient_of = NULL, updated_at = now()
        WHERE ingredient_of = NEW.id AND deleted_at IS NULL;
    ELSIF NEW.name IS DISTINCT FROM OLD.name OR NEW.unit IS DISTINCT FROM OLD.unit THEN
        UPDATE public.products SET name = NEW.name, unit = NEW.unit, updated_at = now()
        WHERE ingredient_of = NEW.id AND deleted_at IS NULL;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kitchen_follows_product() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_kitchen_follows_product ON public.products;
CREATE TRIGGER trg_kitchen_follows_product AFTER UPDATE OF name, unit, deleted_at ON public.products
    FOR EACH ROW WHEN (NEW.sold_to_customers) EXECUTE FUNCTION public.fn_kitchen_follows_product();

-- Ingredients made before this change: Ingredients category, no price.
UPDATE public.products SET category = 'Ingredients', price = 0, updated_at = now()
WHERE NOT sold_to_customers AND (category <> 'Ingredients' OR price <> 0);

-- 2. Moving stock ----------------------------------------------------------------------------------
-- The kitchen copy of a product for sale, made (stock 0, the product's cost) when it isn't there.
CREATE OR REPLACE FUNCTION public.fn_kitchen_row(p_product_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
    SELECT id INTO v_id FROM public.products WHERE ingredient_of = p_product_id AND deleted_at IS NULL;
    IF v_id IS NULL THEN
        INSERT INTO public.products (business_id, name, category, price, cost, stock, unit, sold_to_customers,
            show_on_website, ingredient_of, perishable, expiry_days, last_modified_by)
        SELECT business_id, name, 'Ingredients', 0, cost, 0, unit, false, false, id, perishable, expiry_days,
            COALESCE(public.fn_my_display_name(business_id), 'System')
        FROM public.products WHERE id = p_product_id
        RETURNING id INTO v_id;
    END IF;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kitchen_row(uuid) FROM PUBLIC, anon, authenticated;

-- Moves p_qty from one row to the other. p_to_kitchen says which way; returns both rows after.
CREATE OR REPLACE FUNCTION public.fn_move_kitchen_stock(p_product_id uuid, p_kitchen_id uuid, p_qty numeric, p_to_kitchen boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    g record; r record; v_q numeric; v_value numeric; v_new numeric; v_cost numeric; v_round numeric;
    v_ref text; v_who text; v_giver uuid; v_taker uuid;
BEGIN
    v_q := round(p_qty, 1);
    IF v_q IS NULL OR v_q <= 0 THEN RAISE EXCEPTION 'How much to move must be more than 0.'; END IF;
    PERFORM 1 FROM public.products WHERE id IN (p_product_id, p_kitchen_id) ORDER BY id FOR UPDATE;
    v_giver := CASE WHEN p_to_kitchen THEN p_product_id ELSE p_kitchen_id END;
    v_taker := CASE WHEN p_to_kitchen THEN p_kitchen_id ELSE p_product_id END;
    SELECT * INTO g FROM public.products WHERE id = v_giver;
    SELECT * INTO r FROM public.products WHERE id = v_taker;
    IF v_q > g.stock THEN
        RAISE EXCEPTION 'Only % of % is in stock%.', public.fn_qty(g.stock, g.unit), g.name,
            CASE WHEN p_to_kitchen THEN '' ELSE ' in the kitchen' END;
    END IF;

    v_value := r.stock * r.cost + v_q * g.cost;          -- what the taker holds after, at true value
    v_new := r.stock + v_q;
    v_cost := round(v_value / v_new, 2);
    v_round := round(v_new * v_cost - v_value, 2);       -- cents the 2-dp cost adds (or loses)
    v_ref := 'MOV-' || public.fn_short_id(gen_random_uuid());
    v_who := COALESCE(public.fn_my_display_name(g.business_id), 'System');

    UPDATE public.products SET stock = g.stock - v_q, updated_at = now(), last_modified_by = v_who WHERE id = g.id;
    UPDATE public.products SET stock = v_new, cost = v_cost, updated_at = now(), last_modified_by = v_who WHERE id = r.id;

    INSERT INTO public.inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted,
        previous_stock, new_stock, reason, reference_number, staff_name, notes, value_rounding)
    VALUES
        (g.business_id, g.id, g.name,
         CASE WHEN p_to_kitchen THEN 'Moved to Ingredients' ELSE 'Moved from Product' END::public.inventory_adjustment_type,
         -v_q, g.stock, g.stock - v_q,
         CASE WHEN p_to_kitchen THEN 'Moved to the kitchen' ELSE 'Moved back from the kitchen' END,
         v_ref, v_who, public.fn_qty(v_q, g.unit) || ' at KSh ' || to_char(g.cost, 'FM999,999,990.00'), 0),
        (r.business_id, r.id, r.name,
         CASE WHEN p_to_kitchen THEN 'Moved from Product' ELSE 'Moved to Ingredients' END::public.inventory_adjustment_type,
         v_q, r.stock, v_new,
         CASE WHEN p_to_kitchen THEN 'Moved to the kitchen' ELSE 'Moved back from the kitchen' END,
         v_ref, v_who, 'Cost now KSh ' || to_char(v_cost, 'FM999,999,990.00'), v_round);

    RETURN jsonb_build_object('reference', v_ref, 'productId', p_product_id, 'ingredientId', p_kitchen_id,
        'productStock', CASE WHEN p_to_kitchen THEN g.stock - v_q ELSE v_new END,
        'ingredientStock', CASE WHEN p_to_kitchen THEN v_new ELSE g.stock - v_q END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_move_kitchen_stock(uuid, uuid, numeric, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.move_to_ingredients(p_product_id uuid, p_qty numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p record;
BEGIN
    SELECT id, business_id, name, sold_to_customers, made_to_order INTO p
    FROM public.products WHERE id = p_product_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'That product was not found.'; END IF;
    PERFORM public.assert_permission(p.business_id, 'ingredients.edit');
    PERFORM public.assert_business_member(p.business_id);
    IF NOT p.sold_to_customers THEN RAISE EXCEPTION '% is already an ingredient.', p.name; END IF;
    IF p.made_to_order THEN RAISE EXCEPTION '% is made to order: it has no counted stock to move.', p.name; END IF;
    IF round(p_qty, 1) IS NULL OR round(p_qty, 1) <= 0 THEN RAISE EXCEPTION 'How much to move must be more than 0.'; END IF;
    RETURN public.fn_move_kitchen_stock(p.id, public.fn_kitchen_row(p.id), p_qty, true);
END;
$$;

CREATE OR REPLACE FUNCTION public.move_from_ingredients(p_ingredient_id uuid, p_qty numeric) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE k record;
BEGIN
    SELECT id, business_id, name, ingredient_of INTO k
    FROM public.products WHERE id = p_ingredient_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'That ingredient was not found.'; END IF;
    PERFORM public.assert_permission(k.business_id, 'ingredients.edit');
    PERFORM public.assert_business_member(k.business_id);
    IF k.ingredient_of IS NULL OR NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = k.ingredient_of
            AND p.deleted_at IS NULL AND p.sold_to_customers AND NOT p.made_to_order) THEN
        RAISE EXCEPTION '% isn''t linked to a product for sale.', k.name;
    END IF;
    RETURN public.fn_move_kitchen_stock(k.ingredient_of, k.id, p_qty, false);
END;
$$;
REVOKE ALL ON FUNCTION public.move_to_ingredients(uuid, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.move_from_ingredients(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_to_ingredients(uuid, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.move_from_ingredients(uuid, numeric) TO authenticated;

-- Books: the rounding cents of a move go Stock / Stock loss (stock_adj, no new source type).
CREATE OR REPLACE FUNCTION pg_temp.ing_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

SELECT pg_temp.ing_patch('public.acc_post_source(text,uuid)'::regprocedure,
$old$            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'stock_loss'), -v_cost);
        END IF;

    ELSIF p_type IN ('sales_delivery'$old$,
$new$            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'stock_loss'), -v_cost);
        ELSIF ia.deleted_at IS NULL AND ia.type::TEXT IN ('Moved to Ingredients', 'Moved from Product')
              AND COALESCE(ia.value_rounding, 0) <> 0 THEN
            -- Cents the 2-dp average cost added or lost on a kitchen move (20261231082).
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), ia.value_rounding);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'stock_loss'), -ia.value_rounding);
        END IF;

    ELSIF p_type IN ('sales_delivery'$new$);

SELECT pg_temp.ing_patch('public.acc_source_ids(uuid,text,integer,integer)'::regprocedure,
$old$                 OR (type::TEXT = 'Restock' AND reason = 'Opening stock'))$old$,
$new$                 OR (type::TEXT = 'Restock' AND reason = 'Opening stock')
                 OR (type::TEXT IN ('Moved to Ingredients', 'Moved from Product') AND value_rounding <> 0))$new$);

DROP FUNCTION pg_temp.ing_patch(regprocedure, text, text, int);

DROP TRIGGER IF EXISTS trg_acc_stock_adj ON public.inventory_adjustments;
CREATE CONSTRAINT TRIGGER trg_acc_stock_adj AFTER INSERT OR UPDATE ON public.inventory_adjustments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN ((NEW.type)::text = ANY (ARRAY['Damage', 'Production Waste', 'Reconciliation'])
          OR ((NEW.type)::text = 'Restock' AND NEW.reason = 'Opening stock')
          OR ((NEW.type)::text = ANY (ARRAY['Moved to Ingredients', 'Moved from Product']) AND NEW.value_rounding <> 0))
    EXECUTE FUNCTION public.acc_trg_post('stock_adj');

-- 3. Recipes take ingredients only -------------------------------------------------------------
-- Every recipe line that names a product for sale is moved to that product's kitchen copy.
CREATE OR REPLACE FUNCTION public.fn_link_recipe_ingredients() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r record; v_n integer := 0;
BEGIN
    FOR r IN
        SELECT DISTINCT bi.product_id FROM public.bom_ingredients bi
        JOIN public.products p ON p.id = bi.product_id
        WHERE p.sold_to_customers AND NOT p.made_to_order AND p.deleted_at IS NULL
    LOOP
        UPDATE public.bom_ingredients SET product_id = public.fn_kitchen_row(r.product_id)
        WHERE product_id = r.product_id;
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_link_recipe_ingredients() FROM PUBLIC, anon, authenticated;
SELECT public.fn_link_recipe_ingredients();

CREATE OR REPLACE FUNCTION public.fn_bom_ingredients_only() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_name text;
BEGIN
    SELECT name INTO v_name FROM public.products WHERE id = NEW.product_id AND sold_to_customers;
    IF FOUND THEN
        RAISE EXCEPTION '% is for sale. Move it to ingredients first (Ingredients, Move from a product), then use the kitchen %.', v_name, v_name
            USING HINT = 'not_ingredient';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_bom_ingredients_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_bom_ingredients_only ON public.bom_ingredients;
CREATE TRIGGER trg_bom_ingredients_only BEFORE INSERT OR UPDATE OF product_id ON public.bom_ingredients
    FOR EACH ROW EXECUTE FUNCTION public.fn_bom_ingredients_only();

-- 4. Permissions -------------------------------------------------------------------------------
INSERT INTO public.module_permissions (pattern, module) VALUES ('ingredients.%', 'production')
ON CONFLICT (pattern) DO UPDATE SET module = EXCLUDED.module;

-- Saved roles: ingredients.view where they could see stock or recipes; the rest where they could
-- add products (src/utils/permissions.ts SYSTEM_ROLES holds the same rule for the defaults).
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT rp.business_id, rp.role, 'ingredients.view',
       bool_or(rp.permission IN ('inventory.view', 'bom.view') AND rp.granted)
FROM public.role_permissions rp GROUP BY rp.business_id, rp.role
ON CONFLICT (business_id, role, permission) DO NOTHING;
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT rp.business_id, rp.role, c.code, bool_or(rp.permission = 'products.create' AND rp.granted)
FROM public.role_permissions rp
CROSS JOIN (VALUES ('ingredients.create'), ('ingredients.edit'), ('ingredients.delete')) AS c(code)
GROUP BY rp.business_id, rp.role, c.code
ON CONFLICT (business_id, role, permission) DO NOTHING;

-- Defaults: Manager gets all four, Cashier ingredients.view (it sees stock). As 20261231061 (Manager)
-- and 20261223002 (Cashier), plus these; src/utils/permissions.ts SYSTEM_ROLES holds the same lists.
INSERT INTO public.role_default_permissions (role, permissions) VALUES
('Manager', ARRAY['accounting.view', 'ai.insights', 'ai.use', 'assets.view', 'bom.create', 'bom.update', 'bom.view', 'business.switch', 'business.view', 'communication.send', 'communication.view', 'complaints.reply', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.manage', 'customers.schedules', 'customers.update', 'customers.view', 'dashboard.view', 'deliveries.assign', 'deliveries.cancel', 'deliveries.complete', 'deliveries.create', 'deliveries.view', 'email.inbox', 'email.reply', 'expenses.create', 'expenses.update', 'expenses.view', 'files.view', 'finance.view', 'home.view', 'ingredients.create', 'ingredients.delete', 'ingredients.edit', 'ingredients.view', 'inventory.adjust_stock', 'inventory.expiry', 'inventory.receive_stock', 'inventory.request_transfer', 'inventory.stock_count', 'inventory.stock_history', 'inventory.transfer_stock', 'inventory.view', 'inventory.wastage', 'invoices.manage', 'invoices.view', 'kra.view', 'loyalty.adjust', 'marketing.manage', 'marketing.view', 'notifications.send', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.complete', 'orders.create', 'orders.update', 'orders.view', 'payments.approve_code', 'payments.card', 'payments.cash', 'payments.prompt_debt', 'payments.verify', 'payments.view', 'pettycash.record', 'pos.apply_promotion', 'pos.close_shift', 'pos.create_sale', 'pos.open_shift', 'pos.walkin_customer', 'production.approve', 'production.create', 'production.update', 'production.view', 'products.create', 'products.export', 'products.import', 'products.manage_categories', 'products.update', 'products.view', 'promotions.manage', 'promotions.view', 'purchases.approve', 'purchases.create', 'purchases.export', 'purchases.print', 'purchases.request_quote', 'purchases.update', 'purchases.view', 'quotes.manage', 'quotes.view', 'referrals.manage', 'referrals.view', 'refunds.create', 'reports.customers', 'reports.deliveries', 'reports.inventory', 'reports.profit', 'reports.sales', 'reports.view', 'sales_orders.manage', 'sales_orders.view', 'settings.tax', 'settings.theme', 'settings.update', 'settings.view', 'staff.schedule', 'staff.view', 'stock_report.view', 'supplier_bills.manage', 'suppliers.create', 'suppliers.export', 'suppliers.import', 'suppliers.update', 'suppliers.view']),
    ('Cashier', ARRAY['ai.use', 'business.view', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.schedules', 'customers.view', 'dashboard.view', 'email.inbox', 'email.reply', 'ingredients.view', 'inventory.view', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.create', 'orders.update', 'orders.view', 'payments.airtel', 'payments.card', 'payments.cash', 'payments.mpesa', 'payments.verify', 'pettycash.record', 'pos.apply_promotion', 'pos.cancel_sale', 'pos.close_shift', 'pos.create_sale', 'pos.discount', 'pos.open_shift', 'pos.walkin_customer', 'products.view', 'settings.theme'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;

-- Policies: ingredient rows (never for sale, no selling price) for ingredients.* holders.
DROP POLICY IF EXISTS pol_products_select ON public.products;
CREATE POLICY pol_products_select ON public.products FOR SELECT USING (
    public.has_permission(business_id, VARIADIC '{products.view,inventory.view,pos.create_sale}'::text[])
    OR (NOT sold_to_customers AND public.has_permission(business_id, VARIADIC '{ingredients.view}'::text[])));
DROP POLICY IF EXISTS pol_products_insert ON public.products;
CREATE POLICY pol_products_insert ON public.products FOR INSERT WITH CHECK (
    public.has_permission(business_id, VARIADIC '{products.create}'::text[])
    OR (NOT sold_to_customers AND public.has_permission(business_id, VARIADIC '{ingredients.create}'::text[])));
DROP POLICY IF EXISTS pol_products_update ON public.products;
CREATE POLICY pol_products_update ON public.products FOR UPDATE
    USING (public.has_permission(business_id, VARIADIC '{products.update,products.delete,inventory.adjust_stock,inventory.manage}'::text[])
           OR (NOT sold_to_customers AND public.has_permission(business_id, VARIADIC '{ingredients.edit,ingredients.delete}'::text[])))
    WITH CHECK (public.has_permission(business_id, VARIADIC '{products.update,products.delete,inventory.adjust_stock,inventory.manage}'::text[])
           OR (NOT sold_to_customers AND public.has_permission(business_id, VARIADIC '{ingredients.edit,ingredients.delete}'::text[])));
GRANT SELECT, INSERT, UPDATE ON public.products TO authenticated;
