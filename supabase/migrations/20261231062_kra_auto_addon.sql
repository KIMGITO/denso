-- 20261231062_kra_auto_addon
-- ===================================================================
-- Sending sales to KRA as they happen is now a paid add-on, and goes through DigiTax only.
-- (design: docs/superpowers/specs/2026-12-15-kra-manual-file-design.md)
--   * Module kra_auto ("KRA eTIMS automatic"), bought on top of any plan. It is in no plan and
--     unpriced until the platform owner sets its percentage on the Pricing maths screen.
--   * Every plan keeps the monthly KRA file (20261231061); the add-on only decides whether the
--     same sales also go to KRA through the provider.
--   * Direct KRA (OSCU, provider 'kra') is gone: Denso never got KRA's approval and it never ran.
--     Its rows (test data only) are removed. The provider is DigiTax for now; another provider
--     would be a new value here and a new sender in the kra-etims function.
--   * New sales and stock are queued only while the add-on is on. What was queued before still
--     goes, and a credit note on a sale KRA already has is still sent, so KRA never keeps an
--     invoice that was refunded.
-- No money moves here, so there is no books entry.

INSERT INTO public.plan_modules (key, name, tier, addable, sort) VALUES
    ('kra_auto', 'KRA eTIMS automatic', 'advanced', true, 140)
ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, tier = EXCLUDED.tier, addable = EXCLUDED.addable;

-- ── Direct KRA removed ───────────────────────────────────────────────────────────────────────
-- Rows of a DigiTax shop that DigiTax has not taken yet still say 'kra' (the column's old default,
-- 060), so the queue is cleared by the shop's connection, not by that column, and the rest relabelled.
DELETE FROM public.kra_etims_credit_notes WHERE status <> 'signed'
    AND business_id IN (SELECT business_id FROM public.kra_etims_settings WHERE provider = 'kra');
DELETE FROM public.kra_etims_receipts WHERE status <> 'signed'
    AND business_id IN (SELECT business_id FROM public.kra_etims_settings WHERE provider = 'kra');
UPDATE public.kra_etims_credit_notes SET provider = 'digitax' WHERE provider = 'kra' AND status <> 'signed';
UPDATE public.kra_etims_receipts SET provider = 'digitax' WHERE provider = 'kra' AND status <> 'signed';
DELETE FROM public.kra_etims_secrets WHERE business_id IN (SELECT business_id FROM public.kra_etims_settings WHERE provider = 'kra');
DELETE FROM public.kra_etims_settings WHERE provider = 'kra';

ALTER TABLE public.kra_etims_settings ALTER COLUMN provider SET DEFAULT 'digitax';
ALTER TABLE public.kra_etims_settings DROP CONSTRAINT IF EXISTS kra_etims_settings_provider_check;
ALTER TABLE public.kra_etims_settings ADD CONSTRAINT kra_etims_settings_provider_check CHECK (provider = 'digitax');
COMMENT ON COLUMN public.kra_etims_settings.provider IS 'digitax: through DigiTax with the shop''s key (the only provider since 20261231062).';
-- Signed receipts from direct KRA (test data) keep their value; new ones are DigiTax's.
ALTER TABLE public.kra_etims_receipts ALTER COLUMN provider SET DEFAULT 'digitax';
ALTER TABLE public.kra_etims_credit_notes ALTER COLUMN provider SET DEFAULT 'digitax';

-- ── Queue only with the add-on ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_kra_queue_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_env text;
BEGIN
    SELECT environment INTO v_env FROM public.kra_etims_settings
    WHERE business_id = NEW.business_id AND status = 'connected'
      AND (connected_at IS NULL OR NEW."timestamp" >= connected_at);
    IF v_env IS NOT NULL AND NEW.deleted_at IS NULL AND public.has_module(NEW.business_id, 'kra_auto') THEN
        INSERT INTO public.kra_etims_receipts (transaction_id, business_id, environment, status, updated_at)
        VALUES (NEW.id, NEW.business_id, v_env, 'queued', now())
        ON CONFLICT (transaction_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_kra_queue_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.kra_etims_settings
               WHERE business_id = NEW.business_id AND status = 'connected' AND provider = 'digitax')
       AND public.has_module(NEW.business_id, 'kra_auto') THEN
        INSERT INTO public.kra_etims_stock (product_id, business_id) VALUES (NEW.id, NEW.business_id)
        ON CONFLICT (product_id) DO UPDATE
            SET status = 'queued', attempts = 0, next_attempt_at = now(), updated_at = now(),
                queued_at = CASE WHEN kra_etims_stock.status = 'synced' THEN now() ELSE kra_etims_stock.queued_at END;
    END IF;
    RETURN NULL;
END;
$$;
