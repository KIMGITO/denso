-- Packs and pieces, review fixes (docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md).
--   1. fn_fill_line_pack:
--      - a pack line is whole, copied lines too (half a tray can't be refunded);
--      - a made-to-order product sells by the piece only (its recipe is taken per piece);
--      - a till line saved by the offline sync may name a pack removed after it was rung up (its
--        name and size are still known); the live till (record_till_sale, credit sales), the
--        website and every other line still need a live pack (flag app.live_pack_only).
--      - refund lines (credit_note_lines copy the sale line's pack) are whole packs too.
--   2. Regular order days have no product on the row, so the pack trigger comes off them until
--      regular orders are done in packs.
--   3. The promotion check when a till sale is saved counts pieces, like the preview.
--   4. A product's unit can't change while it has packs (their sizes are in the old unit).
--   5. The refund sheet names a pack line "Eggs, Tray (30)".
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
CREATE OR REPLACE FUNCTION public.fn_fill_line_pack() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.product_packs;
    v_qty numeric := COALESCE((to_jsonb(NEW)->>'quantity')::numeric, (to_jsonb(NEW)->>'qty_received')::numeric);
BEGIN
    IF NEW.pack_id IS NULL AND NEW.pack_name IS NULL THEN
        NEW.pack_size := 1;
        RETURN NEW;
    END IF;
    IF current_setting('app.copy_line_pack', true) = 'on' AND NEW.pack_name IS NOT NULL THEN
        -- Copied from a line that was checked when it was made; still whole packs only.
        IF COALESCE(NEW.pack_size, 1) > 1 AND v_qty IS NOT NULL AND v_qty <> trunc(v_qty) THEN
            RAISE EXCEPTION 'Packs are sold whole: % %.', v_qty, NEW.pack_name;
        END IF;
        RETURN NEW;
    END IF;
    SELECT * INTO k FROM public.product_packs WHERE id = NEW.pack_id;
    IF NOT FOUND OR k.product_id IS DISTINCT FROM NEW.product_id
       OR (k.deleted_at IS NOT NULL AND (TG_TABLE_NAME <> 'transaction_items'
                                         OR current_setting('app.live_pack_only', true) = 'on')) THEN
        RAISE EXCEPTION 'That pack is not sold with this product any more.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.product_id AND p.made_to_order) THEN
        RAISE EXCEPTION 'A made-to-order product is sold by the piece, not in packs.';
    END IF;
    IF v_qty IS NOT NULL AND v_qty <> trunc(v_qty) THEN
        RAISE EXCEPTION 'Packs are sold whole: % %.', v_qty, k.name;
    END IF;
    NEW.pack_name := k.name;
    NEW.pack_size := k.size;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_fill_line_pack() FROM PUBLIC, anon, authenticated;

-- Live till sales need a live pack; only the offline sync's direct inserts may name a removed one.
SELECT pg_temp.pk_patch('public.record_till_sale(jsonb,jsonb)'::regprocedure,
    $q$INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total, pack_id)$q$,
    $q$PERFORM set_config('app.live_pack_only', 'on', true);
    INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total, pack_id)$q$, 2);
DO $$
DECLARE f regprocedure := (SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = 'process_customer_transaction');
BEGIN
    PERFORM pg_temp.pk_patch(f, E'            INSERT INTO public.transaction_items\n',
        E'            PERFORM set_config(''app.live_pack_only'', ''on'', true);\n            INSERT INTO public.transaction_items\n');
END $$;

-- Refund lines: whole packs only.
CREATE OR REPLACE FUNCTION public.fn_credit_line_whole_pack() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF COALESCE(NEW.pack_size, 1) > 1 AND NEW.quantity <> trunc(NEW.quantity) THEN
        RAISE EXCEPTION 'Packs are refunded whole: % %.', NEW.quantity, NEW.pack_name;
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_credit_line_whole_pack() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_credit_line_whole_pack ON public.credit_note_lines;
CREATE TRIGGER trg_credit_line_whole_pack BEFORE INSERT ON public.credit_note_lines
    FOR EACH ROW EXECUTE FUNCTION public.fn_credit_line_whole_pack();

-- 2.
DROP TRIGGER IF EXISTS trg_00_line_pack ON public.regular_order_days;

-- 3.
SELECT pg_temp.pk_patch('public.fn_sale_promotion_commit()'::regprocedure,
    $q$'discount_percentage', discount_percentage, 'product_name', product_name)),$q$,
    $q$'discount_percentage', discount_percentage, 'product_name', product_name, 'pack_id', pack_id)),$q$);

-- 4.
SELECT pg_temp.pk_patch('public.change_product_unit(uuid,text)'::regprocedure,
    $q$    IF length(v_unit) > 30 THEN RAISE EXCEPTION 'A unit is 30 characters at most.' USING HINT = 'field:unit'; END IF;$q$,
    $q$    IF length(v_unit) > 30 THEN RAISE EXCEPTION 'A unit is 30 characters at most.' USING HINT = 'field:unit'; END IF;
    IF lower(v_unit) <> lower(COALESCE(p.unit, '')) AND EXISTS (SELECT 1 FROM public.product_packs WHERE product_id = p.id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Remove this product''s packs first: their sizes are counted in %.', p.unit USING HINT = 'field:unit';
    END IF;$q$);

-- 5.
SELECT pg_temp.pk_patch('public.sale_refund_lines(uuid)'::regprocedure,
    $q$'id', ti.id, 'productId', ti.product_id, 'name', ti.product_name, 'quantity', ti.quantity,$q$,
    $q$'id', ti.id, 'productId', ti.product_id,
        'name', CASE WHEN ti.pack_size > 1 THEN ti.product_name || ', ' || ti.pack_name || ' (' || public.fn_qty(ti.pack_size) || ')' ELSE ti.product_name END,
        'quantity', ti.quantity,$q$);
