-- Packs and pieces, part 3 (docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md).
-- 1. The emailed paper receipt names the pack ("Eggs, Tray (30)"), the same as the till's receipt:
-- fn_receipt_paper gives each sale line its pack as it was at the sale.
-- Safe to run again: the patch is skipped when it is already in place.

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

SELECT pg_temp.pk_patch('public.fn_receipt_paper(uuid)'::regprocedure,
    $q$'quantity', ti.quantity, 'discountPercentage', COALESCE(ti.discount_percentage, 0))$q$,
    $q$'quantity', ti.quantity, 'discountPercentage', COALESCE(ti.discount_percentage, 0),
                           'pack', CASE WHEN ti.pack_size > 1 THEN jsonb_build_object('name', ti.pack_name, 'size', trim_scale(ti.pack_size)) END)$q$);

-- Quotes and sales orders: the line maker kept no pack, so save_quote / save_sales_order (which
-- read pack_id since 20261231091) always got none. It now passes the line's packId through; the
-- line trigger checks the pack belongs to the product and fills its name and size.
SELECT pg_temp.pk_patch('public.sd_norm_lines(uuid,jsonb)'::regprocedure,
    $q$'line_net', v_net, 'line_vat', v_tax, 'line_total', v_net + v_tax));$q$,
    $q$'line_net', v_net, 'line_vat', v_tax, 'line_total', v_net + v_tax,
            'pack_id', NULLIF(v_el->>'packId', '')::UUID));$q$);
