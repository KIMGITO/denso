-- An add-on controls starting new work; finishing what exists is on every plan (owner decision
-- 2026-12-13, audit docs/audits/ADDON_GATING_AUDIT_2026-12-13.md).
--
-- Found: when an add-on lapsed, its open records stayed but every way to finish them was refused:
-- restock, unpaid supplier bills, ordered goods, stock on the way, production batches, regular
-- orders, paid online orders. Sales also kept earning points that could not be spent.
--
-- Now:
--   * The functions that finish, pay, cancel or stop a record set app.open_module for their
--     request, and has_permission then checks that module's permissions by role only. Functions that
--     start new work don't, so they stay closed.
--   * Restock works on every plan. Without Buying it must say how it was paid, because a plan
--     without Buying has no screen for supplier bills.
--   * No points are earned without Promotions; points already held can still be spent.
--   * addon_open_work lists what is still open, for the Unfinished work screen and the warnings
--     before an add-on is removed.

-- 1. has_permission opens the named module -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_open_module() RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$ SELECT COALESCE(NULLIF(current_setting('app.open_module', TRUE), ''),
                          CASE WHEN public.fn_in_restock_ctx() THEN 'buying' END, '') $$;
REVOKE ALL ON FUNCTION public.fn_open_module() FROM PUBLIC, anon;

-- Rewritten from the live definitions so everything else in them stays exactly as it is.
CREATE OR REPLACE FUNCTION public.fn_patch_function(p_fn text, p_old text, p_new text) RETURNS void
    LANGUAGE plpgsql SET search_path TO 'public'
    AS $$
DECLARE
    v_def text := pg_get_functiondef(p_fn::regproc);
BEGIN
    IF position(p_old in v_def) = 0 THEN
        RAISE EXCEPTION 'addons_keep_finishing: % no longer contains "%"', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_patch_function(text, text, text) FROM PUBLIC, anon, authenticated;

-- 045 opened Buying for restock only (app.restock). Now the same gate reads the general setting.
SELECT public.fn_patch_function('public.has_permission',
    '(public.fn_in_restock_ctx() AND public.fn_permission_module(c) = ''buying'')',
    'public.fn_permission_module(c) = public.fn_open_module()');
SELECT public.fn_patch_function('public.has_permission',
    '|| public.fn_perm_cache_gen() || public.fn_in_restock_ctx()::text);',
    '|| public.fn_perm_cache_gen() || public.fn_open_module());');

-- 2. The finishing functions open their module ---------------------------------------------------
DO $$
DECLARE
    r record;
    v_def text;
    v_new text;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('restock_from_supplier', 'buying'),
            ('record_bill_payment', 'buying'), ('record_supplier_payment', 'buying'),
            ('void_supplier_bill', 'buying'), ('void_supplier_payment', 'buying'),
            ('approve_supplier_bill', 'buying'), ('create_supplier_bill', 'buying'),
            ('receive_purchase_lines', 'buying'), ('close_purchase', 'buying'),
            ('receive_stock_transfer', 'transfers'), ('cancel_stock_transfer', 'transfers'),
            ('fn_complete_production_batch', 'production'), ('fn_cancel_production_batch', 'production'),
            ('remove_regular_order', 'regular_orders'),
            ('staff_update_online_order', 'online_store'),
            ('spend_points_at_till', 'promotions'), ('refund_till_points', 'promotions'),
            ('redeem_customer_points', 'promotions')
        ) AS t(fn, module)
    LOOP
        v_def := pg_get_functiondef(('public.' || r.fn)::regproc);
        -- The first BEGIN on a line of its own is the body's.
        v_new := regexp_replace(v_def, '(\n[ \t]*BEGIN[ \t]*\n)',
                                E'\\1    PERFORM set_config(''app.open_module'', ''' || r.module || E''', TRUE);\n');
        IF v_new = v_def THEN
            RAISE EXCEPTION 'addons_keep_finishing: no BEGIN found in %', r.fn;
        END IF;
        EXECUTE v_new;
    END LOOP;
END;
$$;

-- 4. No new points without Promotions --------------------------------------------------------------
-- Every earning path writes loyalty_points_earned; this trigger already takes the points back when
-- they are switched off. Spending is not blocked.
SELECT public.fn_patch_function('public.fn_cancel_points_when_off',
    'IF public.fn_points_on(NEW.business_id) THEN',
    'IF public.fn_points_on(NEW.business_id) AND public.has_module(NEW.business_id, ''promotions'') THEN');

-- 4b. The Console lists open work in the modules the company no longer has (section 6) ------------
SELECT public.fn_patch_function('public.platform_change_plan',
    'RETURN r || jsonb_build_object(''warnings'', to_jsonb(v_warn));',
    'v_warn := v_warn || public.fn_addon_open_warnings(p_tenant_id,
        ARRAY(SELECT m.key FROM public.plan_modules m WHERE NOT ((r->''modules'') ? m.key)));
    RETURN r || jsonb_build_object(''warnings'', to_jsonb(v_warn));');
SELECT public.fn_patch_function('public.platform_set_addons',
    'RETURN public.fn_tenant_plan(p_tenant_id);',
    'RETURN public.fn_tenant_plan(p_tenant_id) || jsonb_build_object(''warnings'', to_jsonb(
        public.fn_addon_open_warnings(p_tenant_id, ARRAY(SELECT m.key FROM public.plan_modules m
            WHERE NOT ((public.fn_tenant_plan(p_tenant_id)->''modules'') ? m.key)))));');

DROP FUNCTION public.fn_patch_function(text, text, text);

-- 5. What is still open ---------------------------------------------------------------------------
-- p_modules NULL = the modules the plan lacks (the Unfinished work screen); given = those modules
-- whether or not the plan has them (the warning before removal). Each row is listed only when the
-- caller's role may finish it.
CREATE OR REPLACE FUNCTION public.addon_open_work(
    p_business_id uuid, p_modules text[] DEFAULT NULL, p_company boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    b      record;
    v_out  jsonb := '[]'::jsonb;
    v_rows jsonb;
    -- Is this module asked about, and if so open it for the role check that follows.
    v_want text;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    FOR b IN
        SELECT id, name FROM public.businesses
        WHERE deleted_at IS NULL AND (id = p_business_id
              OR (p_company AND tenant_id = public.fn_business_tenant(p_business_id)
                  AND id = ANY (public.get_user_business_ids())))
        ORDER BY name
    LOOP
        FOREACH v_want IN ARRAY ARRAY['buying','transfers','production','regular_orders','online_store'] LOOP
            IF (CASE WHEN p_modules IS NULL THEN public.has_module(b.id, v_want)
                    ELSE NOT v_want = ANY (p_modules) END) THEN
                CONTINUE;
            END IF;
            PERFORM set_config('app.open_module', v_want, TRUE);
            v_rows := NULL;

            IF v_want = 'buying' THEN
                IF public.has_permission(b.id, 'purchases.approve', 'accounting.manage') THEN
                    SELECT jsonb_agg(jsonb_build_object('kind', 'bill_open', 'id', s.id,
                               'title', s.number || ' · ' || s.supplier_name,
                               'detail', 'Owed to the supplier', 'amount', s.balance,
                               'status', s.status, 'paid', s.paid))
                      INTO v_rows FROM public.supplier_bills s
                     WHERE s.business_id = b.id AND s.status IN ('open', 'needs_check') AND s.balance > 0;
                    v_out := v_out || COALESCE(public.fn_stamp_open_work(v_rows, v_want, b.id, b.name), '[]'::jsonb);
                    v_rows := NULL;
                END IF;
                IF public.has_permission(b.id, 'purchases.update', 'purchases.approve') THEN
                    SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_rows FROM (
                        SELECT jsonb_build_object('kind', 'purchase_receive', 'id', p.id,
                                   'title', p.supplier_name,
                                   'detail', 'Ordered, not all received', 'amount', p.total_amount,
                                   'lines', (SELECT jsonb_agg(jsonb_build_object('itemId', i.id,
                                                 'received', i.quantity - COALESCE(i.qty_received, 0)))
                                             FROM public.purchase_items i WHERE i.purchase_id = p.id
                                              AND i.quantity > COALESCE(i.qty_received, 0))) AS x
                          FROM public.purchases p
                         WHERE p.business_id = b.id AND p.status IN ('Ordered', 'Part received')
                        UNION ALL
                        SELECT jsonb_build_object('kind', 'purchase_bill', 'id', p.id,
                                   'title', p.supplier_name,
                                   'detail', 'Received, no bill yet', 'amount', sum(r.total_value))
                          FROM public.purchases p
                          JOIN public.purchase_receipts r ON r.purchase_id = p.id AND r.bill_id IS NULL
                         WHERE p.business_id = b.id
                         GROUP BY p.id, p.supplier_name
                    ) q;
                END IF;

            ELSIF v_want = 'transfers' THEN
                SELECT jsonb_agg(x) INTO v_rows FROM (
                    SELECT jsonb_build_object('kind', 'transfer_in', 'id', t.id,
                               'title', t.reference, 'detail', 'On the way from ' || f.name) AS x
                      FROM public.stock_transfers t JOIN public.businesses f ON f.id = t.from_business_id
                     WHERE t.to_business_id = b.id AND t.status = 'in_transit'
                       AND public.has_permission(b.id, 'inventory.receive_stock', 'inventory.transfer_stock')
                    UNION ALL
                    SELECT jsonb_build_object('kind', 'transfer_out', 'id', t.id,
                               'title', t.reference, 'detail', 'On the way to ' || d.name)
                      FROM public.stock_transfers t JOIN public.businesses d ON d.id = t.to_business_id
                     WHERE t.from_business_id = b.id AND t.status = 'in_transit'
                       AND public.has_permission(b.id, 'inventory.transfer_stock')
                ) q;

            ELSIF v_want = 'production' AND public.has_permission(b.id, 'production.update') THEN
                SELECT jsonb_agg(jsonb_build_object('kind', 'batch', 'id', p.id,
                           'title', p.recipe_name,
                           'detail', 'In progress: ' || public.fn_qty(p.quantity_produced) || ' ' || p.unit,
                           'return_items', COALESCE((
                               SELECT jsonb_agg(jsonb_build_object('productId', a.product_id, 'returnQty', abs(a.qty)))
                                 FROM (SELECT product_id, sum(quantity_adjusted) AS qty FROM public.inventory_adjustments
                                        WHERE batch_id = p.id AND type = 'Production Consumption'
                                        GROUP BY product_id) a), '[]'::jsonb)))
                  INTO v_rows FROM public.production_batches p
                 WHERE p.business_id = b.id AND p.status IN ('Pending', 'In Progress');

            ELSIF v_want = 'regular_orders' AND public.has_permission(b.id, 'customers.schedules') THEN
                SELECT jsonb_agg(jsonb_build_object('kind', 'regular_order', 'id', o.id,
                           'title', c.name, 'detail', 'Regular order: ' || pr.name))
                  INTO v_rows FROM public.regular_orders o
                  JOIN public.customers c ON c.id = o.customer_id
                  JOIN public.products pr ON pr.id = o.product_id
                 WHERE o.business_id = b.id AND o.deleted_at IS NULL
                   AND (o.ends_on IS NULL OR o.ends_on >= public.sd_today());

            ELSIF v_want = 'online_store' AND public.has_permission(b.id, 'online_store.view') THEN
                SELECT jsonb_agg(jsonb_build_object('kind', 'online_order', 'id', o.id,
                           'title', '#' || o.order_number || ' · ' || o.customer_name,
                           'detail', 'Paid online, ' || replace(o.status, '_', ' '), 'amount', o.total,
                           'status', o.status, 'fulfilment', o.fulfilment))
                  INTO v_rows FROM public.online_orders o
                 WHERE o.business_id = b.id
                   AND o.status IN ('paid', 'preparing', 'out_for_delivery', 'ready_for_pickup');
            END IF;

            v_out := v_out || COALESCE(public.fn_stamp_open_work(v_rows, v_want, b.id, b.name), '[]'::jsonb);
        END LOOP;
    END LOOP;
    PERFORM set_config('app.open_module', '', TRUE);
    RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_stamp_open_work(p_rows jsonb, p_module text, p_business_id uuid, p_branch text)
    RETURNS jsonb LANGUAGE sql IMMUTABLE
    SET search_path TO ''
    AS $$
    SELECT jsonb_agg(x || jsonb_build_object('module', p_module, 'business_id', p_business_id, 'branch', p_branch))
      FROM jsonb_array_elements(p_rows) x
$$;
REVOKE ALL ON FUNCTION public.fn_stamp_open_work(jsonb, text, uuid, text) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.addon_open_work(uuid, text[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.addon_open_work(uuid, text[], boolean) TO authenticated, service_role;

-- 6. The Console is told too when it changes a company's plan --------------------------------------
CREATE OR REPLACE FUNCTION public.fn_addon_open_warnings(p_tenant_id uuid, p_lost text[])
    RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
    WITH b AS (SELECT id FROM public.businesses WHERE tenant_id = p_tenant_id AND deleted_at IS NULL),
    c(module, n, label) AS (
        SELECT 'buying', count(*), 'unpaid supplier bill(s)' FROM public.supplier_bills
         WHERE business_id IN (SELECT id FROM b) AND status IN ('open', 'needs_check') AND balance > 0
        UNION ALL SELECT 'transfers', count(*), 'transfer(s) on the way' FROM public.stock_transfers
         WHERE from_business_id IN (SELECT id FROM b) AND status = 'in_transit'
        UNION ALL SELECT 'production', count(*), 'production batch(es) in progress' FROM public.production_batches
         WHERE business_id IN (SELECT id FROM b) AND status IN ('Pending', 'In Progress')
        UNION ALL SELECT 'regular_orders', count(*), 'regular order(s)' FROM public.regular_orders
         WHERE business_id IN (SELECT id FROM b) AND deleted_at IS NULL
        UNION ALL SELECT 'online_store', count(*), 'paid online order(s) not finished' FROM public.online_orders
         WHERE business_id IN (SELECT id FROM b) AND status IN ('paid', 'preparing', 'out_for_delivery', 'ready_for_pickup')
    )
    SELECT COALESCE(array_agg(format('%s %s.', n, label)), '{}') FROM c WHERE module = ANY (p_lost) AND n > 0
$$;
REVOKE ALL ON FUNCTION public.fn_addon_open_warnings(uuid, text[]) FROM PUBLIC, anon, authenticated;
