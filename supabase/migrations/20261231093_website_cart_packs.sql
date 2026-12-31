-- Packs and pieces, part 4 (docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md).
-- The website cart can hold a pack (a tray of 30 eggs) as its own line:
--   1. save_my_cart keeps a line's packId (a cart saved before this has none: pieces).
--   2. The cart reminder email names the pack ("Eggs, Tray (30)") and prices it at the pack's
--      price; a line whose pack was removed since is left out, like a product no longer sold.
--   3. The order status page and the order emails name a pack line "Eggs, Tray (30)", counted
--      in trays (fn_order_public, fn_email_order_payload_core).
-- Safe to run again: each patch is skipped when it is already in place.

CREATE OR REPLACE FUNCTION pg_temp.pk_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- 1. A saved line keeps its pack id (only a well-formed id; anything else is dropped).
SELECT pg_temp.pk_patch('public.save_my_cart(jsonb)'::regprocedure,
    $q$'quantity', round((l->>'quantity')::numeric, 1)) ORDER BY o), '[]'::jsonb)$q$,
    $q$'quantity', round((l->>'quantity')::numeric, 1))
                                || CASE WHEN (l->>'packId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                        THEN jsonb_build_object('packId', l->>'packId') ELSE '{}'::jsonb END ORDER BY o), '[]'::jsonb)$q$);

-- 2. The reminder prices and names each line's pack.
SELECT pg_temp.pk_patch('public.fn_queue_cart_reminders()'::regprocedure,
    $q$        SELECT jsonb_agg(jsonb_build_object('name', p.name, 'unit', p.unit, 'quantity', l.quantity, 'unitPrice', p.price,
                                 'lineTotal', round(l.quantity * p.price, 2)) ORDER BY l.o),
               round(sum(l.quantity * p.price), 2)
          INTO v_items, v_total
          FROM (SELECT (x->>'productId')::uuid AS id, (x->>'quantity')::numeric AS quantity, o
                  FROM jsonb_array_elements(c.lines) WITH ORDINALITY AS t(x, o)) l
          JOIN public.products p ON p.id = l.id AND p.business_id = c.business_id
         WHERE public.fn_product_buyable(p);$q$,
    $q$        SELECT jsonb_agg(jsonb_build_object(
                                 'name', CASE WHEN k.id IS NULL THEN p.name ELSE p.name || ', ' || k.name || ' (' || public.fn_qty(k.size) || ')' END,
                                 'unit', COALESCE(k.name, p.unit), 'quantity', l.quantity, 'unitPrice', COALESCE(k.price, p.price),
                                 'lineTotal', round(l.quantity * COALESCE(k.price, p.price), 2)) ORDER BY l.o),
               round(sum(round(l.quantity * COALESCE(k.price, p.price), 2)), 2)
          INTO v_items, v_total
          FROM (SELECT (x->>'productId')::uuid AS id, (x->>'quantity')::numeric AS quantity,
                       NULLIF(x->>'packId', '')::uuid AS pack_id, o
                  FROM jsonb_array_elements(c.lines) WITH ORDINALITY AS t(x, o)) l
          JOIN public.products p ON p.id = l.id AND p.business_id = c.business_id
          LEFT JOIN public.product_packs k ON k.id = l.pack_id AND k.product_id = p.id AND k.deleted_at IS NULL
         WHERE public.fn_product_buyable(p) AND (l.pack_id IS NULL OR k.id IS NOT NULL);$q$);

-- 3. Order lines as the shopper sees them: the pack's name, counted in packs.
SELECT pg_temp.pk_patch('public.fn_order_public(public.online_orders,boolean)'::regprocedure,
    $q$jsonb_build_object('name', i.product_name, 'quantity', trim_scale(i.quantity),
                                                'unit', i.unit, 'lineTotal', i.line_total)$q$,
    $q$jsonb_build_object('name', CASE WHEN i.pack_size > 1 THEN i.product_name || ', ' || i.pack_name || ' (' || public.fn_qty(i.pack_size) || ')' ELSE i.product_name END,
                                                'quantity', trim_scale(i.quantity),
                                                'unit', CASE WHEN i.pack_size > 1 THEN i.pack_name ELSE i.unit END, 'lineTotal', i.line_total)$q$);
SELECT pg_temp.pk_patch('public.fn_email_order_payload_core(uuid)'::regprocedure,
    $q$jsonb_build_object('name', i.product_name, 'unit', i.unit,$q$,
    $q$jsonb_build_object('name', CASE WHEN i.pack_size > 1 THEN i.product_name || ', ' || i.pack_name || ' (' || public.fn_qty(i.pack_size) || ')' ELSE i.product_name END,
                                                'unit', CASE WHEN i.pack_size > 1 THEN i.pack_name ELSE i.unit END,$q$);
