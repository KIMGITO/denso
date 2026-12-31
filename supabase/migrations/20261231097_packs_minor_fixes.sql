-- Packs and pieces, small fixes after the review (docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md).
--   1. The KRA monthly file names a pack line "Eggs, Tray (30)" (kra_tax_lines.item_name), so the
--      file says what was sold; a line already named with its pack (an invoice made from a quote)
--      is left as it is.
--   2. The website lists no packs for a made-to-order product: it is sold by the piece only
--      (20261231094), so its packs could never be bought.
--   3. quote_to_order switches app.copy_line_pack off again once the order lines are copied, so
--      nothing later in the same transaction can save a line with a removed pack.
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

-- 1.
SELECT pg_temp.pk_patch('public.fn_kra_line_pack()'::regprocedure,
    $q$    NEW.pack_size := COALESCE(NEW.pack_size, 1);
    RETURN NEW;$q$,
    $q$    NEW.pack_size := COALESCE(NEW.pack_size, 1);
    IF NEW.pack_size > 1 AND NEW.pack_name IS NOT NULL
       AND position(', ' || NEW.pack_name || ' (' IN NEW.item_name) = 0 THEN
        NEW.item_name := NEW.item_name || ', ' || NEW.pack_name || ' (' || public.fn_qty(NEW.pack_size) || ')';
    END IF;
    RETURN NEW;$q$);

-- 2.
SELECT pg_temp.pk_patch('public.fn_public_storefront_data(text)',
    $q$                    FROM public.product_packs k WHERE k.product_id = p.id AND k.deleted_at IS NULL), '[]'::jsonb)$q$,
    $q$                    FROM public.product_packs k WHERE k.product_id = p.id AND k.deleted_at IS NULL AND NOT p.made_to_order), '[]'::jsonb)$q$);

-- 3.
SELECT pg_temp.pk_patch('public.quote_to_order(uuid)',
    $q$           line_net, line_vat, line_total, pack_id, pack_name, pack_size
    FROM public.quote_lines WHERE quote_id = v_q.id;$q$,
    $q$           line_net, line_vat, line_total, pack_id, pack_name, pack_size
    FROM public.quote_lines WHERE quote_id = v_q.id;
    PERFORM set_config('app.copy_line_pack', 'off', true);$q$);
