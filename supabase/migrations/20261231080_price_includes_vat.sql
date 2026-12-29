-- 20261231080_price_includes_vat
-- ===================================================================
-- A price typed "with VAT included" is kept as typed.
--   Found (owner, 2026-12-29): Add product with KSh 230.00 at VAT 8% and "The price I typed
--   includes VAT" saved the product at KSh 212.96 (230 / 1.08). The till then showed 212.96, and
--   without KRA eTIMS (no VAT added) the customer was charged KSh 212.96 instead of 230.00. With
--   VAT on, rounding the stored price drifted with quantity: 2 x 212.96 + 8% = 459.99, not 460.00.
-- Now products.price is the price the owner typed and products.price_includes_vat says whether
-- it already holds VAT. A sale line is still priced before VAT (unit_price), as every report,
-- refund and KRA file reads it:
--   VAT off (vat_allowed false, or No VAT at the till): unit_price = price, no VAT.
--   VAT on, price includes VAT: unit_price = round(price / (1 + rate)), and the line's VAT is
--     round(price x qty) - round(unit_price x qty), so the customer pays exactly the shelf price.
--   VAT on, price before VAT: unchanged (VAT added on top).
-- The till does this in the app (src/services/kra/vat.ts, cartForSale and cartVat);
-- deliver_regular_orders does it here.
-- Products saved before this were already stored before VAT, so false keeps them as they are.
-- Money: no new kind of money movement. A sale's total, tax and books entry are worked out the
-- same way, from the same lines; only the price before VAT of an "includes VAT" product changes.

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS price_includes_vat boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.products.price_includes_vat IS
    'On: price is what the customer pays, VAT included. The price before VAT is worked out per sale while VAT is on.';

-- The price before VAT a sale line uses for one item.
CREATE OR REPLACE FUNCTION public.fn_sale_unit_price(p_price numeric, p_type text, p_includes boolean, p_vat_on boolean)
RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
    SELECT CASE WHEN p_vat_on AND p_includes AND public.fn_vat_rate(p_type) > 0
                THEN round(p_price / (1 + public.fn_vat_rate(p_type) / 100), 2)
                ELSE p_price END;
$$;
GRANT EXECUTE ON FUNCTION public.fn_sale_unit_price(numeric, text, boolean, boolean) TO authenticated, service_role;

-- Regular orders: the same price before VAT and VAT as the till.
-- Own name and OR REPLACE: CI applies every migration in one session.
CREATE OR REPLACE FUNCTION pg_temp.incl_vat_patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) THEN
        RAISE EXCEPTION '% does not hold the expected text exactly once: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

SELECT pg_temp.incl_vat_patch(
    'public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text)',
    $q$'product_id', v_p.id, 'product_name', v_p.name, 'unit_price', v_p.price,$q$,
    $q$'product_id', v_p.id, 'product_name', v_p.name,
            'unit_price', public.fn_sale_unit_price(v_p.price, v_p.vat_type, v_p.price_includes_vat, public.vat_allowed(p_business_id)),$q$);

SELECT pg_temp.incl_vat_patch(
    'public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text)',
    $q$v_subtotal := v_subtotal + round(v_p.price * v_qty, 2);$q$,
    $q$v_subtotal := v_subtotal + round(public.fn_sale_unit_price(v_p.price, v_p.vat_type, v_p.price_includes_vat, public.vat_allowed(p_business_id)) * v_qty, 2);$q$);

SELECT pg_temp.incl_vat_patch(
    'public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text)',
    $q$v_tax := (SELECT COALESCE(sum(round(round((x->>'unit_price')::numeric * (x->>'quantity')::numeric, 2)
                                         * public.fn_vat_rate(p.vat_type) / 100, 2)), 0)$q$,
    $q$v_tax := (SELECT COALESCE(sum(CASE WHEN p.price_includes_vat AND public.fn_vat_rate(p.vat_type) > 0
                                     THEN round(p.price * (x->>'quantity')::numeric, 2)
                                          - round((x->>'unit_price')::numeric * (x->>'quantity')::numeric, 2)
                                     ELSE round(round((x->>'unit_price')::numeric * (x->>'quantity')::numeric, 2)
                                         * public.fn_vat_rate(p.vat_type) / 100, 2) END), 0)$q$);

DROP FUNCTION pg_temp.incl_vat_patch(regprocedure, text, text);
