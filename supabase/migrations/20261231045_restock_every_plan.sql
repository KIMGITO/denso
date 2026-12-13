-- Restock on every plan (owner decision 2026-12-13).
--
-- Found: restock_from_supplier records a purchase, so it asked for purchases.* and
-- supplier_bills.manage. Those belong to the Buying add-on, so on a plan without it (Starter) nobody,
-- the Owner included, could add bought stock: a plain Restock is refused (20261229001).
--
-- Now: while restock_from_supplier runs, the Buying add-on's permissions are checked by role only.
-- Purchase orders, supplier bills and supplier screens stay in the add-on. Because a plan without
-- Buying has no screen to pay a supplier bill, a restock there must say how it was paid.

CREATE OR REPLACE FUNCTION public.fn_in_restock_ctx() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$ SELECT COALESCE(current_setting('app.restock', TRUE), '') = 'on' $$;
REVOKE ALL ON FUNCTION public.fn_in_restock_ctx() FROM PUBLIC, anon;

-- Rewritten from the live definitions so everything else in them stays exactly as it is.
DO $$
DECLARE
    v_def text;
    v_new text;
    -- old text, new text
    r record;
BEGIN
    FOR r IN
        SELECT * FROM (VALUES
            ('public.has_permission(uuid, text[])',
             'WHERE public.has_module(p_business_id, public.fn_permission_module(c)));',
             'WHERE public.has_module(p_business_id, public.fn_permission_module(c))' ||
             E'\n                        OR (public.fn_in_restock_ctx() AND public.fn_permission_module(c) = ''buying''));'),
            ('public.has_permission(uuid, text[])',
             '|| public.fn_perm_cache_gen());',
             '|| public.fn_perm_cache_gen() || public.fn_in_restock_ctx()::text);'),
            ('public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean)',
             'PERFORM public.assert_business_member(v_prod.business_id);',
             E'PERFORM public.assert_business_member(v_prod.business_id);\n    PERFORM set_config(''app.restock'', ''on'', TRUE);'),
            ('public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean)',
             'IF p_supplier_id IS NOT NULL THEN',
             E'IF v_method IS NULL AND NOT public.has_module(v_prod.business_id, ''buying'') THEN\n' ||
             E'        RAISE EXCEPTION ''Choose how it was paid. Owing a supplier needs the Buying add-on.'';\n' ||
             E'    END IF;\n    IF p_supplier_id IS NOT NULL THEN'),
            ('public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean)',
             'Order it through Buying so it can be approved.',
             'Ask someone with a higher limit to record it.'),
            ('public.restock_from_supplier(uuid, numeric, numeric, uuid, text, text, text, text, boolean)',
             'RETURN jsonb_build_object(''purchaseId''',
             E'PERFORM set_config(''app.restock'', ''off'', TRUE);\n    RETURN jsonb_build_object(''purchaseId''')
        ) AS t(fn, old, new)
    LOOP
        v_def := pg_get_functiondef(r.fn::regprocedure);
        v_new := replace(v_def, r.old, r.new);
        IF v_new = v_def THEN
            RAISE EXCEPTION 'restock_every_plan: % no longer contains "%"', r.fn, r.old;
        END IF;
        EXECUTE v_new;
    END LOOP;
END;
$$;
