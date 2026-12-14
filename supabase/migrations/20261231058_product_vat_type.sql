-- 20261231058_product_vat_type
-- ===================================================================
-- VAT per product. A shop sells VAT goods (sodas, 16%) next to zero-rated (plain milk, bread) and
-- exempt ones (unprocessed produce), so VAT is worked out line by line, never on the whole receipt.
--   products.vat_type, as KRA eTIMS names it:
--     B  standard VAT 16%      E  reduced VAT 8%
--     C  zero-rated, 0%        A  exempt, 0%
--   Default B: until now every product carried the business's VAT, so nothing changes for them.
-- VAT is still charged only while KRA eTIMS is connected and tax is on (vat_allowed); a product's
-- type only says how much of it, and which type KRA is told.
-- transaction_items.vat_type keeps the type the line was sold with, so a later change to the
-- product never rewrites a sale (KRA, credit notes and reports read the line).
-- Regular orders charge VAT per product the same way as the till.
-- No money moves here, so there is no books entry: VAT is still one amount on the sale (tax).

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS vat_type text NOT NULL DEFAULT 'B';
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_vat_type_check;
ALTER TABLE public.products ADD CONSTRAINT products_vat_type_check CHECK (vat_type IN ('A', 'B', 'C', 'E'));
COMMENT ON COLUMN public.products.vat_type IS 'KRA eTIMS tax type: B 16%, E 8%, C zero-rated, A exempt.';

ALTER TABLE public.transaction_items ADD COLUMN IF NOT EXISTS vat_type text;
ALTER TABLE public.transaction_items DROP CONSTRAINT IF EXISTS transaction_items_vat_type_check;
ALTER TABLE public.transaction_items ADD CONSTRAINT transaction_items_vat_type_check
    CHECK (vat_type IS NULL OR vat_type IN ('A', 'B', 'C', 'E'));
COMMENT ON COLUMN public.transaction_items.vat_type IS 'The product''s VAT type when it was sold.';

-- The percent a type charges.
CREATE OR REPLACE FUNCTION public.fn_vat_rate(p_type text) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
    SELECT CASE p_type WHEN 'B' THEN 16 WHEN 'E' THEN 8 ELSE 0 END::numeric;
$$;
GRANT EXECUTE ON FUNCTION public.fn_vat_rate(text) TO authenticated, service_role;

-- A sale line takes its product's type unless the app sent one.
CREATE OR REPLACE FUNCTION public.fn_line_vat_type() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.vat_type IS NULL AND NEW.product_id IS NOT NULL THEN
        SELECT vat_type INTO NEW.vat_type FROM public.products WHERE id = NEW.product_id;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_line_vat_type() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_line_vat_type ON public.transaction_items;
CREATE TRIGGER trg_line_vat_type BEFORE INSERT ON public.transaction_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_line_vat_type();

-- Regular orders: VAT per product, as the till does.
-- Own name and OR REPLACE: CI applies every migration in one session, where 057 already made pg_temp.patch.
CREATE OR REPLACE FUNCTION pg_temp.vat_patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) THEN
        RAISE EXCEPTION '% does not hold the expected text exactly once: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;
SELECT pg_temp.vat_patch(
    'public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text)',
    $q$v_tax := round(v_subtotal * COALESCE((SELECT tax_percentage FROM public.businesses WHERE id = p_business_id), 0) / 100, 2);$q$,
    $q$v_tax := (SELECT COALESCE(sum(round(round((x->>'unit_price')::numeric * (x->>'quantity')::numeric, 2)
                                         * public.fn_vat_rate(p.vat_type) / 100, 2)), 0)
                  FROM jsonb_array_elements(v_items) x
                  JOIN public.products p ON p.id = (x->>'product_id')::uuid);$q$);
DROP FUNCTION pg_temp.vat_patch(regprocedure, text, text);
