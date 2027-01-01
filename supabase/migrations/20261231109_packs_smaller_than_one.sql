-- 20261231109_packs_smaller_than_one
-- Packs can be smaller than one unit (owner, 2027-01-01). Mala counted in litres sells a 1 L at
-- KSh 160, a Half (0.5 L) at KSh 80 and a Quarter (0.25 L) at KSh 50: each is a pack of the
-- litre with its own price. A pack size is any amount from 0.01 up, except 1 (that is the unit
-- itself); packs are still sold whole (2 Quarters, never 1.5).
--
-- Sizes need 2 decimals, so pack sizes and the stock they move get 2 decimals: products.stock and
-- the stock log (inventory_adjustments), each line's pack_size, and the stock sent to KRA. This is
-- the one exception to "quantities have at most 1 decimal"; typed quantities stay at 1 decimal.
--
-- Every server function that asked "is this line a pack?" with pack_size > 1 now asks
-- pack_size <> 1, so a Half on a receipt, invoice, email, KRA line or refund still reads as a pack.
--
-- destructive-ok: only widens numeric(14,1) to numeric(14,2) (every value an older app writes still fits and reads back the same), and the two views are dropped and recreated from their saved definitions with the same options, grants and comments in the same transaction; triggers set aside are recreated unchanged.

-- ── 1. Sizes and stock with 2 decimals ─────────────────────────────────────────────────────
ALTER TABLE public.product_packs DROP CONSTRAINT IF EXISTS product_packs_size_check;
ALTER TABLE public.product_packs ALTER COLUMN size TYPE numeric(14,2);
ALTER TABLE public.product_packs ADD CONSTRAINT product_packs_size_check CHECK (size >= 0.01 AND size <> 1);

-- The two product views read stock: keep them as they are (options, grants, comments) around the change.
CREATE TEMP TABLE _pk_views ON COMMIT DROP AS
SELECT c.oid::regclass::text AS name, pg_get_viewdef(c.oid) AS def, c.reloptions AS opts,
       obj_description(c.oid, 'pg_class') AS note,
       (SELECT array_agg(format('GRANT %s ON %s TO %s', x.privilege_type, c.oid::regclass, quote_ident(r.rolname)))
          FROM aclexplode(c.relacl) x JOIN pg_roles r ON r.oid = x.grantee) AS grants
  FROM pg_class c
 WHERE c.oid IN ('public.v_low_stock_products'::regclass, 'public.v_active_products'::regclass);
DROP VIEW public.v_low_stock_products;
DROP VIEW public.v_active_products;

-- Triggers that name a changed column (WHEN or UPDATE OF) are kept the same way.
CREATE TEMP TABLE _pk_triggers ON COMMIT DROP AS
SELECT t.tgrelid::regclass::text AS tbl, t.tgname AS name, pg_get_triggerdef(t.oid) AS def, t.tgenabled AS enabled
  FROM pg_trigger t
 WHERE NOT t.tgisinternal
   AND t.tgrelid IN (SELECT ('public.' || x)::regclass FROM unnest(ARRAY['products','inventory_adjustments','kra_etims_stock',
        'transaction_items','online_order_items','quote_lines','sales_order_lines','sales_invoice_lines','sales_delivery_lines',
        'credit_note_lines','purchase_items','purchase_receipt_lines','supplier_return_lines','regular_order_days','kra_tax_lines']) x)
   AND (t.tgqual IS NOT NULL OR array_length(t.tgattr::int2[], 1) > 0);
DO $$
DECLARE v record;
BEGIN
    FOR v IN SELECT * FROM _pk_triggers LOOP
        EXECUTE format('DROP TRIGGER %I ON %s', v.name, v.tbl);
    END LOOP;
END $$;

ALTER TABLE public.products ALTER COLUMN stock TYPE numeric(14,2);

DO $$
DECLARE v record; g text;
BEGIN
    FOR v IN SELECT * FROM _pk_views ORDER BY name = 'public.v_low_stock_products' LOOP
        EXECUTE format('CREATE VIEW %s%s AS %s', v.name,
            CASE WHEN v.opts IS NULL THEN '' ELSE ' WITH (' || array_to_string(v.opts, ', ') || ')' END, v.def);
        EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated', v.name);
        FOREACH g IN ARRAY COALESCE(v.grants, '{}') LOOP EXECUTE g; END LOOP;
        IF v.note IS NOT NULL THEN EXECUTE format('COMMENT ON VIEW %s IS %L', v.name, v.note); END IF;
    END LOOP;
END $$;
ALTER TABLE public.inventory_adjustments
    ALTER COLUMN previous_stock TYPE numeric(14,2),
    ALTER COLUMN new_stock TYPE numeric(14,2),
    ALTER COLUMN quantity_adjusted TYPE numeric(14,2);
ALTER TABLE public.kra_etims_stock ALTER COLUMN stock_sent TYPE numeric(14,2);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['transaction_items','online_order_items','quote_lines','sales_order_lines',
        'sales_invoice_lines','sales_delivery_lines','credit_note_lines','purchase_items','purchase_receipt_lines',
        'supplier_return_lines','regular_order_days','kra_tax_lines'] LOOP
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_pack_size_check');
        EXECUTE format('ALTER TABLE public.%I ALTER COLUMN pack_size TYPE numeric(14,2)', t);
        EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (pack_size > 0)', t, t || '_pack_size_check');
    END LOOP;
END $$;

-- ── 2. "Is it a pack?" is size <> 1, not size > 1 ──────────────────────────────────────────
DO $$
DECLARE
    f regprocedure;
    v_def text;
    v_new text;
    v_done int := 0;
BEGIN
    FOR f IN
        SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.prokind = 'f'
           AND pg_get_functiondef(p.oid) ~ 'pack_size(, 1\))? > 1'
    LOOP
        v_def := pg_get_functiondef(f);
        v_new := regexp_replace(v_def, 'pack_size(, 1\))? > 1', 'pack_size\1 <> 1', 'g');
        EXECUTE v_new;
        v_done := v_done + 1;
    END LOOP;
    RAISE NOTICE 'packs: % functions now treat any size other than 1 as a pack', v_done;
END $$;

-- ── 3. The triggers set aside in step 1 come back unchanged ────────────────────────────────
DO $$
DECLARE v record;
BEGIN
    FOR v IN SELECT * FROM _pk_triggers LOOP
        EXECUTE v.def;
        IF v.enabled = 'D' THEN EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', v.tbl, v.name); END IF;
        IF v.enabled = 'R' THEN EXECUTE format('ALTER TABLE %s ENABLE REPLICA TRIGGER %I', v.tbl, v.name); END IF;
        IF v.enabled = 'A' THEN EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER %I', v.tbl, v.name); END IF;
    END LOOP;
END $$;
