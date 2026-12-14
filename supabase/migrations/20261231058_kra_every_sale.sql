-- 20261231058_kra_every_sale
-- ===================================================================
-- KRA eTIMS: every sale reaches KRA, and every sale taken back reaches it as a credit note.
--   Found: a sale was only sent to KRA when someone opened its receipt in the app. Offline sales,
--   website and regular orders, and any sale whose receipt nobody opened were never reported.
--   Refunds, cancelled and fixed sales were never reported at all, so KRA kept the first invoice.
-- Now:
--   * Saving a sale while the business is connected queues it (kra_etims_receipts, 'queued').
--   * A credit note on a sale that went to KRA queues a KRA credit note (kra_etims_credit_notes).
--     It is sent only after its sale is signed, because it names that sale's KRA invoice number.
--   * Every minute run_kra_drain calls the kra-etims function (action 'drain'), which sends what is
--     due. A failure waits longer each time (up to 6 hours) and is tried again, never dropped.
--   * The watchdog tells Telegram when something has waited more than 2 hours.
-- Opening a receipt still sends its sale at once; the queue makes sure nothing is missed.
-- No money moves here, so there is no books entry.

-- ── Sales queue ──────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.kra_etims_receipts
    ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS items jsonb,
    ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
COMMENT ON COLUMN public.kra_etims_receipts.items IS
    'The lines as KRA signed them (item code, tax type, price per sale line), so a credit note repeats them.';
ALTER TABLE public.kra_etims_receipts DROP CONSTRAINT IF EXISTS kra_etims_receipts_status_check;
ALTER TABLE public.kra_etims_receipts ADD CONSTRAINT kra_etims_receipts_status_check
    CHECK (status IN ('queued', 'pending', 'signed', 'failed'));
CREATE INDEX IF NOT EXISTS kra_etims_receipts_due_idx ON public.kra_etims_receipts (next_attempt_at)
    WHERE status <> 'signed';

-- ── Credit notes queue ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kra_etims_credit_notes (
    credit_note_id uuid PRIMARY KEY REFERENCES public.credit_notes(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    transaction_id uuid NOT NULL REFERENCES public.kra_etims_receipts(transaction_id) ON DELETE CASCADE,
    environment text NOT NULL CHECK (environment IN ('sandbox', 'production')),
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'pending', 'signed', 'failed')),
    invoice_no integer,
    org_invoice_no integer,
    kra_pin text,
    branch_id text,
    sdc_id text,
    mrc_no text,
    rcpt_no integer,
    tot_rcpt_no integer,
    internal_data text,
    rcpt_signature text,
    signed_at_kra text,
    qr_url text,
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, invoice_no)
);
COMMENT ON TABLE public.kra_etims_credit_notes IS
    'A credit note on a KRA-reported sale, sent to KRA as a refund receipt (rcptTyCd R) naming the sale''s invoice.';
CREATE INDEX IF NOT EXISTS kra_etims_credit_notes_due_idx ON public.kra_etims_credit_notes (next_attempt_at)
    WHERE status <> 'signed';
CREATE INDEX IF NOT EXISTS kra_etims_credit_notes_sale_idx ON public.kra_etims_credit_notes (transaction_id);
ALTER TABLE public.kra_etims_credit_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_kra_credit_notes_select ON public.kra_etims_credit_notes;
CREATE POLICY pol_kra_credit_notes_select ON public.kra_etims_credit_notes FOR SELECT
    USING (public.has_permission(business_id, VARIADIC ARRAY['orders.view', 'pos.create_sale']));
REVOKE ALL ON TABLE public.kra_etims_credit_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.kra_etims_credit_notes TO authenticated;
GRANT ALL ON TABLE public.kra_etims_credit_notes TO service_role;

-- ── Queueing ─────────────────────────────────────────────────────────────────────────────────
-- A sale made while connected (offline sales count from their own time, when they sync).
CREATE OR REPLACE FUNCTION public.fn_kra_queue_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_env text;
BEGIN
    SELECT environment INTO v_env FROM public.kra_etims_settings
    WHERE business_id = NEW.business_id AND status = 'connected'
      AND (connected_at IS NULL OR NEW."timestamp" >= connected_at);
    IF v_env IS NOT NULL AND NEW.deleted_at IS NULL THEN
        INSERT INTO public.kra_etims_receipts (transaction_id, business_id, environment, status, updated_at)
        VALUES (NEW.id, NEW.business_id, v_env, 'queued', now())
        ON CONFLICT (transaction_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_kra_queue_sale ON public.transactions;
CREATE TRIGGER trg_kra_queue_sale AFTER INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_kra_queue_sale();

-- A credit note on a sale that KRA knows about (queued or signed).
CREATE OR REPLACE FUNCTION public.fn_kra_queue_credit_note() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_env text;
BEGIN
    IF NEW.transaction_id IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT environment INTO v_env FROM public.kra_etims_receipts WHERE transaction_id = NEW.transaction_id;
    IF v_env IS NOT NULL THEN
        INSERT INTO public.kra_etims_credit_notes (credit_note_id, business_id, transaction_id, environment)
        VALUES (NEW.id, NEW.business_id, NEW.transaction_id, v_env)
        ON CONFLICT (credit_note_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_kra_queue_credit_note ON public.credit_notes;
CREATE TRIGGER trg_kra_queue_credit_note AFTER INSERT ON public.credit_notes
    FOR EACH ROW EXECUTE FUNCTION public.fn_kra_queue_credit_note();

-- ── Claiming work for the drain ──────────────────────────────────────────────────────────────
-- Returns due sales first, then credit notes whose sale is signed, oldest first. A row in
-- 'pending' for over 2 minutes is a send that died half way and is taken again.
CREATE OR REPLACE FUNCTION public.fn_kra_claim_batch(p_limit integer DEFAULT 25)
RETURNS TABLE(kind text, id uuid, business_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    RETURN QUERY
    WITH due AS (
        SELECT r.transaction_id FROM public.kra_etims_receipts r
        WHERE r.next_attempt_at <= now()
          AND (r.status IN ('queued', 'failed') OR (r.status = 'pending' AND r.updated_at < now() - interval '2 minutes'))
        ORDER BY r.next_attempt_at
        LIMIT p_limit
        FOR UPDATE SKIP LOCKED
    )
    UPDATE public.kra_etims_receipts r SET status = 'pending', updated_at = now()
    FROM due WHERE r.transaction_id = due.transaction_id
    RETURNING 'sale'::text, r.transaction_id, r.business_id;

    RETURN QUERY
    WITH due AS (
        SELECT c.credit_note_id FROM public.kra_etims_credit_notes c
        JOIN public.kra_etims_receipts s ON s.transaction_id = c.transaction_id AND s.status = 'signed'
        WHERE c.next_attempt_at <= now()
          AND (c.status IN ('queued', 'failed') OR (c.status = 'pending' AND c.updated_at < now() - interval '2 minutes'))
        ORDER BY c.next_attempt_at
        LIMIT p_limit
        FOR UPDATE OF c SKIP LOCKED
    )
    UPDATE public.kra_etims_credit_notes c SET status = 'pending', updated_at = now()
    FROM due WHERE c.credit_note_id = due.credit_note_id
    RETURNING 'credit_note'::text, c.credit_note_id, c.business_id;
END;
$$;

-- ── Every minute: call the kra-etims function when something is due ──────────────────────────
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

-- ── Watchdog: KRA reports waiting over 2 hours reach Telegram ─────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_kra_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_kra_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_sales integer;
    v_notes integer;
    v_error text;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_pre_kra_checks();

    SELECT count(*), max(last_error) INTO v_sales, v_error FROM public.kra_etims_receipts
    WHERE status <> 'signed' AND created_at < now() - interval '2 hours';
    SELECT count(*) INTO v_notes FROM public.kra_etims_credit_notes
    WHERE status <> 'signed' AND created_at < now() - interval '2 hours';
    check_key := 'kra:reporting';
    problem := NULL;
    IF v_sales > 0 OR v_notes > 0 THEN
        problem := concat_ws(' ',
            v_sales || ' sales and ' || v_notes || ' credit notes have waited over 2 hours to reach KRA eTIMS.',
            CASE WHEN v_error IS NOT NULL THEN 'Last error: ' || left(v_error, 200) END,
            'Check the kra-etims function logs and the shop''s KRA connection.');
    END IF;
    RETURN NEXT;
END;
$$;

-- ── Who may call what ────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['fn_kra_queue_sale()', 'fn_kra_queue_credit_note()', 'fn_kra_claim_batch(integer)',
                             'run_kra_drain()', 'ops_watchdog_checks()', 'ops_watchdog_pre_kra_checks()']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('kra-drain') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'kra-drain')$q$;
        PERFORM cron.schedule('kra-drain', '* * * * *', $job$SELECT public.run_kra_drain()$job$);
    END IF;
END $$;
