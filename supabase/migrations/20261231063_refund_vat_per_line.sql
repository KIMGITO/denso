-- 20261231063_refund_vat_per_line
-- ===================================================================
-- A refund gives back each item's own VAT.
--   Found (review of the KRA monthly file, 2026-12-15): since VAT per product (20261231058) a sale
--   charges VAT line by line, but a refund still worked VAT out at the sale's average rate
--   (tax / net). Refunding a zero-rated KSh 65.00 milk from a basket with a 16% soda gave back
--   KSh 69.84, and the books and the KRA file recorded KSh 4.84 of VAT that was never charged on it.
-- Now create_credit_note and sale_refund_lines (the refund screen's amounts) use the item's own
-- VAT type (fn_vat_rate of transaction_items.vat_type; no type = 16%, as before 058), and none at
-- all when the sale carried no VAT. Refunding every item gives back exactly what was paid.
-- Money: the credit note's lines, total and books entry follow these amounts (create_credit_note
-- posts from them, as before); nothing else changes.

CREATE OR REPLACE FUNCTION pg_temp.refund_patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) THEN
        RAISE EXCEPTION '% does not hold the expected text exactly once: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

SELECT pg_temp.refund_patch(
    'public.create_credit_note(uuid, jsonb)',
    $q$v_vat := round(v_net * v_rate, 2);$q$,
    $q$v_vat := round(v_net * CASE WHEN v_rate > 0 THEN public.fn_vat_rate(COALESCE(v_ti.vat_type, 'B')) / 100 ELSE 0 END, 2);$q$);

SELECT pg_temp.refund_patch(
    'public.sale_refund_lines(uuid)',
    $q$'vatRate', round(v_rate * 100, 2))$q$,
    $q$'vatRate', CASE WHEN v_rate > 0 THEN public.fn_vat_rate(COALESCE(ti.vat_type, 'B')) ELSE 0 END)$q$);

DROP FUNCTION pg_temp.refund_patch(regprocedure, text, text);
