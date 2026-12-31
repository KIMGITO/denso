-- 20261231090_product_packs
-- Selling one product in packs and pieces (docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md):
-- eggs by the piece or the Tray of 30, medicine by the tablet, Strip of 10 or Box of 100.
--
-- * Stock is always counted in pieces (the product's own unit). A product can list packs
--   (product_packs): a name, how many pieces, its own price, an optional barcode.
-- * A line that names a product keeps the pack it was sold or bought in (pack_id, pack_name,
--   pack_size; size 1 when no pack). The name and size are copied when the line is made, from the
--   pack itself (fn_fill_line_pack), so a client can't send a wrong size and a pack edited later
--   never changes an old line.
-- * The line's quantity is the number of packs and its unit price the pack's price, so money stays
--   price x quantity everywhere. Stock moves quantity x size pieces (fn_line_pieces); a pack line's
--   cost is size x the cost per piece.
-- This file: the table, the line columns, and sales, voids and refunds. 20261231091 does every other
-- stock movement. Old lines are size 1 and behave exactly as before.

-- ── 1. Packs ───────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_packs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 30),
    size numeric(14,1) NOT NULL CHECK (size >= 2 AND size = trunc(size)),
    price numeric(14,2) NOT NULL CHECK (price > 0),
    barcode text CHECK (barcode IS NULL OR length(btrim(barcode)) BETWEEN 1 AND 60),
    sort int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS product_packs_name_uidx
    ON public.product_packs (product_id, lower(btrim(name))) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS product_packs_barcode_uidx
    ON public.product_packs (business_id, lower(btrim(barcode))) WHERE deleted_at IS NULL AND barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_packs_product_idx ON public.product_packs (product_id) WHERE deleted_at IS NULL;

-- The pack's business is its product's; names and barcodes are trimmed; a barcode can't be another
-- product's own code (sku) in the same business.
CREATE OR REPLACE FUNCTION public.fn_product_pack_tidy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    SELECT business_id INTO NEW.business_id FROM public.products WHERE id = NEW.product_id;
    IF NEW.business_id IS NULL THEN RAISE EXCEPTION 'That product is not here.'; END IF;
    NEW.name := btrim(NEW.name);
    NEW.barcode := NULLIF(btrim(NEW.barcode), '');
    NEW.updated_at := now();
    IF NEW.barcode IS NOT NULL AND NEW.deleted_at IS NULL AND EXISTS (
        SELECT 1 FROM public.products p
         WHERE p.business_id = NEW.business_id AND p.deleted_at IS NULL AND lower(btrim(p.sku)) = lower(NEW.barcode)) THEN
        RAISE EXCEPTION 'Barcode % is already a product''s code.', NEW.barcode;
    END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_product_pack_tidy() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_product_pack_tidy ON public.product_packs;
CREATE TRIGGER trg_product_pack_tidy BEFORE INSERT OR UPDATE ON public.product_packs
    FOR EACH ROW EXECUTE FUNCTION public.fn_product_pack_tidy();

ALTER TABLE public.product_packs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_product_packs_select ON public.product_packs;
CREATE POLICY pol_product_packs_select ON public.product_packs FOR SELECT TO authenticated
    USING (public.has_permission(business_id, VARIADIC '{products.view,inventory.view,pos.create_sale}'::text[]));
DROP POLICY IF EXISTS pol_product_packs_insert ON public.product_packs;
CREATE POLICY pol_product_packs_insert ON public.product_packs FOR INSERT TO authenticated
    WITH CHECK (public.has_permission((SELECT p.business_id FROM public.products p WHERE p.id = product_id), VARIADIC '{products.update}'::text[]));
DROP POLICY IF EXISTS pol_product_packs_update ON public.product_packs;
CREATE POLICY pol_product_packs_update ON public.product_packs FOR UPDATE TO authenticated
    USING (public.has_permission(business_id, VARIADIC '{products.update}'::text[]))
    WITH CHECK (public.has_permission(business_id, VARIADIC '{products.update}'::text[]));
REVOKE ALL ON TABLE public.product_packs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.product_packs TO authenticated;
GRANT ALL ON TABLE public.product_packs TO service_role;
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.product_packs;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.product_packs
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- ── 2. The pack on every line ──────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['transaction_items','online_order_items','quote_lines','sales_order_lines',
        'sales_invoice_lines','sales_delivery_lines','credit_note_lines','purchase_items','purchase_receipt_lines',
        'supplier_return_lines','regular_order_days','kra_tax_lines'] LOOP
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS pack_id uuid REFERENCES public.product_packs(id) ON DELETE SET NULL', t);
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS pack_name text', t);
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS pack_size numeric(14,1) NOT NULL DEFAULT 1', t);
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_pack_size_check');
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (pack_size >= 1)', t, t || '_pack_size_check');
    END LOOP;
END $$;

-- Pieces a line moves.
CREATE OR REPLACE FUNCTION public.fn_line_pieces(p_quantity numeric, p_pack_size numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$ SELECT p_quantity * COALESCE(p_pack_size, 1) $$;

-- A new line takes its pack's name and size from the pack, never from the client.
CREATE OR REPLACE FUNCTION public.fn_fill_line_pack() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.product_packs;
    v_qty numeric := COALESCE((to_jsonb(NEW)->>'quantity')::numeric, (to_jsonb(NEW)->>'qty_received')::numeric);
BEGIN
    IF NEW.pack_id IS NULL THEN
        NEW.pack_name := NULL;
        NEW.pack_size := 1;
        RETURN NEW;
    END IF;
    SELECT * INTO k FROM public.product_packs WHERE id = NEW.pack_id AND deleted_at IS NULL;
    IF NOT FOUND OR k.product_id IS DISTINCT FROM NEW.product_id THEN
        RAISE EXCEPTION 'That pack is not sold with this product any more.';
    END IF;
    IF v_qty IS NOT NULL AND v_qty <> trunc(v_qty) THEN
        RAISE EXCEPTION 'Packs are sold whole: % %.', public.fn_qty(v_qty), k.name;
    END IF;
    NEW.pack_name := k.name;
    NEW.pack_size := k.size;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_fill_line_pack() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['transaction_items','online_order_items','quote_lines','sales_order_lines',
        'sales_invoice_lines','sales_delivery_lines','purchase_items','purchase_receipt_lines',
        'supplier_return_lines','regular_order_days'] LOOP
        -- "00" so it runs before every other BEFORE trigger (cost, VAT type, the fixed-sale check).
        EXECUTE format('DROP TRIGGER IF EXISTS trg_00_line_pack ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_00_line_pack BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_fill_line_pack()', t);
    END LOOP;
END $$;

-- ── 3. Sales, voids and refunds move pieces ────────────────────────────────────────────────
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

-- The till sends pack_id with each line.
SELECT pg_temp.pk_patch('public.record_till_sale(jsonb, jsonb)',
    $q$INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total)$q$,
    $q$INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total, pack_id)$q$, 2);
SELECT pg_temp.pk_patch('public.record_till_sale(jsonb, jsonb)',
    $q$round(x.unit_price * (1 - COALESCE(x.discount_percentage, 0) / 100) * x.quantity, 2)$q$,
    $q$round(x.unit_price * (1 - COALESCE(x.discount_percentage, 0) / 100) * x.quantity, 2), x.pack_id$q$, 2);
SELECT pg_temp.pk_patch('public.record_till_sale(jsonb, jsonb)',
    $q$AS x(product_id uuid, product_name text, unit_price numeric, quantity numeric, discount_percentage numeric)$q$,
    $q$AS x(product_id uuid, product_name text, unit_price numeric, quantity numeric, discount_percentage numeric, pack_id uuid)$q$, 2);

-- Selling: the stock check and the stock taken are in pieces.
SELECT pg_temp.pk_patch('public.fn_process_transaction_item()',
    $q$    IF NEW.quantity > v_old_stock THEN
        RAISE EXCEPTION 'Not enough %: only % % in stock, the sale has %.',
            COALESCE(v_prod_name, NEW.product_name), public.fn_qty(v_old_stock), v_unit, public.fn_qty(NEW.quantity)
            USING ERRCODE = 'P0001', HINT = 'not_enough_stock';
    END IF;

    UPDATE public.products SET stock = v_old_stock - NEW.quantity, updated_at = NOW() WHERE id = NEW.product_id;$q$,
    $q$    IF public.fn_line_pieces(NEW.quantity, NEW.pack_size) > v_old_stock THEN
        RAISE EXCEPTION 'Not enough %: only % % in stock, the sale has %.',
            COALESCE(v_prod_name, NEW.product_name), public.fn_qty(v_old_stock), v_unit,
            public.fn_qty(NEW.quantity) || CASE WHEN NEW.pack_size > 1 THEN ' ' || NEW.pack_name || ' (' || public.fn_qty(NEW.pack_size) || ')' ELSE '' END
            USING ERRCODE = 'P0001', HINT = 'not_enough_stock';
    END IF;

    UPDATE public.products SET stock = v_old_stock - public.fn_line_pieces(NEW.quantity, NEW.pack_size), updated_at = NOW() WHERE id = NEW.product_id;$q$);
SELECT pg_temp.pk_patch('public.fn_process_transaction_item()',
    $q$'Reconciliation', -NEW.quantity,
            v_old_stock, v_old_stock - NEW.quantity,$q$,
    $q$'Reconciliation', -public.fn_line_pieces(NEW.quantity, NEW.pack_size),
            v_old_stock, v_old_stock - public.fn_line_pieces(NEW.quantity, NEW.pack_size),$q$);

-- A pack line's cost is size x the cost per piece.
SELECT pg_temp.pk_patch('public.fn_set_sale_line_cost()',
    $q$IF NEW.unit_cost IS NULL THEN NEW.unit_cost := p.cost; END IF;$q$,
    $q$IF NEW.unit_cost IS NULL THEN NEW.unit_cost := round(p.cost * COALESCE(NEW.pack_size, 1), 2); END IF;$q$);

-- A removed sale gives back pieces.
SELECT pg_temp.pk_patch('public.fn_sale_void_reverse()',
    $q$FOR i IN SELECT product_id, product_name, quantity FROM public.transaction_items$q$,
    $q$FOR i IN SELECT product_id, product_name, public.fn_line_pieces(quantity, pack_size) AS quantity FROM public.transaction_items$q$);

-- A refund keeps the sale line's pack and gives back pieces.
SELECT pg_temp.pk_patch('public.create_credit_note(uuid, jsonb)',
    $q$            INSERT INTO public.credit_note_lines (credit_note_id, business_id, transaction_item_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_ti.id, v_ti.product_id, v_ti.product_name, v_qty, v_net, v_vat, v_net + v_vat,$q$,
    $q$            INSERT INTO public.credit_note_lines (credit_note_id, business_id, transaction_item_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, pack_id, pack_name, pack_size, unit_cost)
            VALUES (v_id, p_business_id, v_ti.id, v_ti.product_id, v_ti.product_name, v_qty, v_net, v_vat, v_net + v_vat,
                    v_ti.pack_id, v_ti.pack_name, v_ti.pack_size,$q$);
SELECT pg_temp.pk_patch('public.create_credit_note(uuid, jsonb)',
    $q$(v_el->>'quantity')::NUMERIC$q$,
    $q$public.fn_line_pieces((v_el->>'quantity')::NUMERIC, COALESCE((v_el->>'pack_size')::NUMERIC, 1))$q$, 3);
