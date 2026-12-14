-- 20261231060_kra_digitax
-- ===================================================================
-- KRA eTIMS through DigiTax, a KRA-approved integrator, as a second way to connect a shop.
--   kra_etims_settings.provider:
--     kra      Denso calls KRA's OSCU itself (needs KRA to approve Denso first)
--     digitax  Denso calls DigiTax with the shop's own DigiTax key; DigiTax reports to KRA under
--              the shop's KRA PIN
-- The queue, the credit notes and the receipts are the same for both (20261231059).
-- DigiTax refuses to sell goods it holds no stock of, so a DigiTax shop's stock is sent too:
--   * kra_etims_stock holds one row per product whose stock has to be compared with DigiTax.
--   * Connecting queues every product with stock; after that any change of products.stock does.
--   * The drain compares: what DigiTax should hold is the shop's stock, plus what is in sales
--     DigiTax has not had yet, less what is in refunds it has not had yet. It sends the
--     difference as one stock movement (purchase, adjustment, discard, transfer, production).
-- No money moves here, so there is no books entry.

-- Found while testing: the server (service_role) had no right to read or write the KRA connection,
-- receipts and items, nor to read credit notes, so no shop could have connected either way. Granted
-- at the end.

-- ── The connection ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.kra_etims_settings
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'kra',
    ADD COLUMN IF NOT EXISTS provider_business_id text,
    ALTER COLUMN device_serial DROP NOT NULL;
ALTER TABLE public.kra_etims_settings DROP CONSTRAINT IF EXISTS kra_etims_settings_provider_check;
ALTER TABLE public.kra_etims_settings ADD CONSTRAINT kra_etims_settings_provider_check
    CHECK (provider = 'digitax' OR (provider = 'kra' AND device_serial IS NOT NULL));
COMMENT ON COLUMN public.kra_etims_settings.provider IS 'kra: Denso calls KRA itself. digitax: through DigiTax with the shop''s key.';

ALTER TABLE public.kra_etims_secrets
    ADD COLUMN IF NOT EXISTS api_key text,
    ALTER COLUMN cmc_key DROP NOT NULL;
ALTER TABLE public.kra_etims_secrets DROP CONSTRAINT IF EXISTS kra_etims_secrets_one_key;
ALTER TABLE public.kra_etims_secrets ADD CONSTRAINT kra_etims_secrets_one_key
    CHECK (num_nonnulls(cmc_key, api_key) = 1);

ALTER TABLE public.kra_etims_items ADD COLUMN IF NOT EXISTS provider_item_id text;

-- ── Sales and credit notes: who they went through, and that system's own id ──────────────────
ALTER TABLE public.kra_etims_receipts
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'kra',
    ADD COLUMN IF NOT EXISTS provider_sale_id text;
ALTER TABLE public.kra_etims_credit_notes
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'kra',
    ADD COLUMN IF NOT EXISTS provider_sale_id text;
COMMENT ON COLUMN public.kra_etims_receipts.provider_sale_id IS
    'DigiTax''s id for the sale, kept from the moment DigiTax took it, so it is never sent twice.';

-- Denso numbers direct-KRA invoices itself; DigiTax gives its own numbers, which may overlap them.
ALTER TABLE public.kra_etims_receipts DROP CONSTRAINT IF EXISTS kra_etims_receipts_business_id_invoice_no_key;
ALTER TABLE public.kra_etims_credit_notes DROP CONSTRAINT IF EXISTS kra_etims_credit_notes_business_id_invoice_no_key;
CREATE UNIQUE INDEX IF NOT EXISTS kra_etims_receipts_own_invoice_no ON public.kra_etims_receipts (business_id, invoice_no)
    WHERE provider = 'kra';
CREATE UNIQUE INDEX IF NOT EXISTS kra_etims_credit_notes_own_invoice_no ON public.kra_etims_credit_notes (business_id, invoice_no)
    WHERE provider = 'kra';

-- ── Stock waiting to be compared with DigiTax ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kra_etims_stock (
    product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'pending', 'synced', 'failed')),
    stock_sent numeric(14,1),
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    queued_at timestamptz NOT NULL DEFAULT now(),
    synced_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.kra_etims_stock IS
    'One row per product of a DigiTax shop: whether DigiTax holds the same stock as the shop (synced) or has to be told (queued).';
CREATE INDEX IF NOT EXISTS kra_etims_stock_due_idx ON public.kra_etims_stock (next_attempt_at) WHERE status <> 'synced';
CREATE INDEX IF NOT EXISTS kra_etims_stock_business_idx ON public.kra_etims_stock (business_id, status);
ALTER TABLE public.kra_etims_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_kra_stock_select ON public.kra_etims_stock;
CREATE POLICY pol_kra_stock_select ON public.kra_etims_stock FOR SELECT
    USING (public.has_permission(business_id, VARIADIC ARRAY['settings.view', 'settings.integrations']));
REVOKE ALL ON TABLE public.kra_etims_stock FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.kra_etims_stock TO authenticated;
GRANT ALL ON TABLE public.kra_etims_stock TO service_role;

-- A change that lands while the product is being sent puts it back in the queue.
CREATE OR REPLACE FUNCTION public.fn_kra_queue_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.kra_etims_settings
               WHERE business_id = NEW.business_id AND status = 'connected' AND provider = 'digitax') THEN
        INSERT INTO public.kra_etims_stock (product_id, business_id) VALUES (NEW.id, NEW.business_id)
        ON CONFLICT (product_id) DO UPDATE
            SET status = 'queued', attempts = 0, next_attempt_at = now(), updated_at = now(),
                queued_at = CASE WHEN kra_etims_stock.status = 'synced' THEN now() ELSE kra_etims_stock.queued_at END;
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_kra_queue_stock_change ON public.products;
CREATE TRIGGER trg_kra_queue_stock_change AFTER UPDATE OF stock ON public.products
    FOR EACH ROW WHEN (OLD.stock IS DISTINCT FROM NEW.stock) EXECUTE FUNCTION public.fn_kra_queue_stock();
DROP TRIGGER IF EXISTS trg_kra_queue_stock_new ON public.products;
CREATE TRIGGER trg_kra_queue_stock_new AFTER INSERT ON public.products
    FOR EACH ROW WHEN (NEW.stock > 0) EXECUTE FUNCTION public.fn_kra_queue_stock();

-- Connecting: the shop's stock as it stands.
CREATE OR REPLACE FUNCTION public.fn_kra_queue_all_stock(p_business_id uuid) RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    WITH q AS (
        INSERT INTO public.kra_etims_stock (product_id, business_id)
        SELECT id, business_id FROM public.products
        WHERE business_id = p_business_id AND deleted_at IS NULL AND stock > 0
        ON CONFLICT (product_id) DO UPDATE
            SET status = 'queued', attempts = 0, next_attempt_at = now(), queued_at = now(), updated_at = now()
        RETURNING 1
    )
    SELECT count(*)::integer FROM q;
$$;

-- What DigiTax should hold of a product, and the kind of movement that explains a difference:
-- the newest stock record in that direction since the product was last sent (sales aside, they
-- are reported as sales). busy: a sale or refund of it is on its way right now, so compare later.
CREATE OR REPLACE FUNCTION public.fn_kra_stock_target(p_product_id uuid)
RETURNS TABLE(name text, unit text, price numeric, vat_type text, target numeric, busy boolean, move_in text, move_out text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    WITH p AS (
        SELECT * FROM public.products WHERE id = p_product_id AND deleted_at IS NULL
    ), sales AS (
        SELECT COALESCE(sum(ti.quantity), 0) AS qty, COALESCE(bool_or(r.status = 'pending'), false) AS busy
        FROM public.kra_etims_receipts r
        JOIN p ON p.business_id = r.business_id
        JOIN public.transactions t ON t.id = r.transaction_id AND t.deleted_at IS NULL
        JOIN public.transaction_items ti ON ti.transaction_id = r.transaction_id AND ti.product_id = p.id
        WHERE r.status <> 'signed' AND r.provider_sale_id IS NULL
    ), notes AS (
        SELECT COALESCE(sum(cl.quantity), 0) AS qty, COALESCE(bool_or(c.status = 'pending'), false) AS busy
        FROM public.kra_etims_credit_notes c
        JOIN p ON p.business_id = c.business_id
        JOIN public.credit_note_lines cl ON cl.credit_note_id = c.credit_note_id AND cl.product_id = p.id
        WHERE c.status <> 'signed' AND c.provider_sale_id IS NULL
    ), moves AS (
        SELECT a.type::text AS type, a.reason, a.quantity_adjusted > 0 AS incoming, a."timestamp"
        FROM public.inventory_adjustments a
        WHERE a.product_id = p_product_id AND a.reason <> 'Sold'
          AND a."timestamp" > COALESCE((SELECT synced_at FROM public.kra_etims_stock WHERE product_id = p_product_id), '-infinity')
    )
    SELECT p.name, p.unit, p.price, p.vat_type,
           GREATEST(p.stock + sales.qty - notes.qty, 0),
           sales.busy OR notes.busy,
           COALESCE((SELECT CASE WHEN m.reason IN ('Returned', 'Sale removed', 'Delivery undone') THEN '03'
                                 WHEN m.type = 'Restock' THEN '02'
                                 WHEN m.type LIKE 'Production%' THEN '05'
                                 WHEN m.type LIKE 'Transfer%' THEN '04'
                                 ELSE '06' END
                     FROM moves m WHERE m.incoming ORDER BY m."timestamp" DESC LIMIT 1), '06'),
           COALESCE((SELECT CASE WHEN m.type IN ('Damage', 'Production Waste') THEN '15'
                                 WHEN m.type = 'Production Consumption' THEN '14'
                                 WHEN m.type LIKE 'Transfer%' THEN '13'
                                 WHEN m.type = 'Supplier Return' THEN '12'
                                 ELSE '16' END
                     FROM moves m WHERE NOT m.incoming ORDER BY m."timestamp" DESC LIMIT 1), '16')
    FROM p, sales, notes;
$$;

-- ── The drain takes stock after sales and credit notes ───────────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.fn_kra_claim_sales(integer)') IS NULL THEN
        ALTER FUNCTION public.fn_kra_claim_batch(integer) RENAME TO fn_kra_claim_sales;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_kra_claim_batch(p_limit integer DEFAULT 25)
RETURNS TABLE(kind text, id uuid, business_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    RETURN QUERY SELECT * FROM public.fn_kra_claim_sales(p_limit);

    RETURN QUERY
    WITH due AS (
        SELECT s.product_id FROM public.kra_etims_stock s
        JOIN public.kra_etims_settings c ON c.business_id = s.business_id AND c.status = 'connected' AND c.provider = 'digitax'
        WHERE s.next_attempt_at <= now()
          AND (s.status IN ('queued', 'failed') OR (s.status = 'pending' AND s.updated_at < now() - interval '2 minutes'))
        ORDER BY s.next_attempt_at
        LIMIT p_limit
        FOR UPDATE OF s SKIP LOCKED
    )
    UPDATE public.kra_etims_stock s SET status = 'pending', updated_at = now()
    FROM due WHERE s.product_id = due.product_id
    RETURNING 'stock'::text, s.product_id, s.business_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.run_kra_drain() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.kra_etims_receipts
        WHERE status <> 'signed' AND next_attempt_at <= now()
          AND (status <> 'pending' OR updated_at < now() - interval '2 minutes')
    ) AND NOT EXISTS (
        SELECT 1 FROM public.kra_etims_credit_notes c
        JOIN public.kra_etims_receipts s ON s.transaction_id = c.transaction_id AND s.status = 'signed'
        WHERE c.status <> 'signed' AND c.next_attempt_at <= now()
          AND (c.status <> 'pending' OR c.updated_at < now() - interval '2 minutes')
    ) AND NOT EXISTS (
        SELECT 1 FROM public.kra_etims_stock s
        JOIN public.kra_etims_settings c ON c.business_id = s.business_id AND c.status = 'connected' AND c.provider = 'digitax'
        WHERE s.status <> 'synced' AND s.next_attempt_at <= now()
          AND (s.status <> 'pending' OR s.updated_at < now() - interval '2 minutes')
    ) THEN
        RETURN;
    END IF;
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/kra-etims',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{"action":"drain"}'::jsonb,
        timeout_milliseconds := 55000);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'run_kra_drain: %', SQLERRM;
END;
$$;

-- ── Watchdog: stock DigiTax keeps refusing ───────────────────────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_kra_stock_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_kra_stock_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_stock integer;
    v_error text;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_pre_kra_stock_checks();

    SELECT count(*), max(s.last_error) INTO v_stock, v_error FROM public.kra_etims_stock s
    JOIN public.kra_etims_settings c ON c.business_id = s.business_id AND c.status = 'connected' AND c.provider = 'digitax'
    WHERE s.status <> 'synced' AND s.queued_at < now() - interval '2 hours';
    check_key := 'kra:stock';
    problem := NULL;
    IF v_stock > 0 THEN
        problem := concat_ws(' ', 'The stock of ' || v_stock || ' products has waited over 2 hours to reach DigiTax.',
            CASE WHEN v_error IS NOT NULL THEN 'Last error: ' || left(v_error, 200) END,
            'Check the kra-etims function logs and the shop''s DigiTax connection.');
    END IF;
    RETURN NEXT;
END;
$$;

-- ── Both queues obey read-only plans and maintenance windows, like every business table ───────
-- (The server's own writes pass: what a shop already sold still reaches KRA.)
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['kra_etims_credit_notes', 'kra_etims_stock'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only()', t);
        EXECUTE format('DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance()', t);
    END LOOP;
END;
$$;

-- ── What the kra-etims function may touch ────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.kra_etims_settings, public.kra_etims_secrets,
    public.kra_etims_items, public.kra_etims_receipts TO service_role;
GRANT SELECT ON TABLE public.credit_notes, public.credit_note_lines TO service_role;

-- ── Who may call what ────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['fn_kra_queue_stock()', 'fn_kra_queue_all_stock(uuid)', 'fn_kra_stock_target(uuid)',
                             'fn_kra_claim_sales(integer)', 'fn_kra_claim_batch(integer)', 'run_kra_drain()',
                             'ops_watchdog_checks()', 'ops_watchdog_pre_kra_stock_checks()']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
END;
$$;
