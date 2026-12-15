-- 20261231061_kra_tax_lines
-- ===================================================================
-- KRA without a paid connection: every business keeps a monthly KRA file.
-- (design: docs/superpowers/specs/2026-12-15-kra-manual-file-design.md)
--
-- 1. Tax status. A business is VAT registered (with its KRA PIN) or on Turnover Tax (TOT, rate
--    per business). VAT is allowed once it is VAT registered: a KRA connection is no longer
--    needed (was: "VAT needs eTIMS", 20261121001). Customers can carry their KRA PIN, so sales to
--    VAT-registered buyers are listed by name in the monthly file.
-- 2. Tax lines. Every sale and every credit note writes its lines here when it is saved, as if it
--    were sent to KRA: amount, VAT type, VAT, buyer. Rows are never changed; a refund is a new,
--    negative row. The KRA screen and the monthly Excel read only these.
-- 3. Months. A month that has ended can be marked submitted: its file is kept and its figures
--    freeze. A line that arrives later for that month (a sale synced from offline) keeps its own
--    date and is filed in the next open month, on its Corrections sheet.
-- No money moves here, so there is no books entry.

-- ── 1. Tax status ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kra_tax_profile (
    business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
    vat_registered boolean NOT NULL DEFAULT false,
    kra_pin text CHECK (kra_pin IS NULL OR kra_pin ~ '^[AP][0-9]{9}[A-Z]$'),
    tot_rate numeric(5,2) NOT NULL DEFAULT 1.50 CHECK (tot_rate >= 0 AND tot_rate <= 100),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT kra_tax_profile_vat_needs_pin CHECK (NOT vat_registered OR kra_pin IS NOT NULL)
);
COMMENT ON TABLE public.kra_tax_profile IS
    'A business''s KRA tax status: VAT registered (with PIN) or Turnover Tax at tot_rate percent.';
ALTER TABLE public.kra_tax_profile ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_kra_tax_profile_select ON public.kra_tax_profile;
CREATE POLICY pol_kra_tax_profile_select ON public.kra_tax_profile FOR SELECT
    USING (public.has_permission(business_id, VARIADIC ARRAY['kra.view', 'kra.manage', 'settings.view', 'pos.create_sale']));
REVOKE ALL ON TABLE public.kra_tax_profile FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.kra_tax_profile TO authenticated;
GRANT ALL ON TABLE public.kra_tax_profile TO service_role;

-- A business that had VAT on with KRA connected keeps it (test data only; nothing is live).
INSERT INTO public.kra_tax_profile (business_id, vat_registered, kra_pin)
SELECT b.id, true, s.kra_pin
FROM public.businesses b
JOIN public.kra_etims_settings s ON s.business_id = b.id AND s.status = 'connected'
WHERE b.is_tax_enabled AND s.kra_pin ~ '^[AP][0-9]{9}[A-Z]$'
ON CONFLICT (business_id) DO NOTHING;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS kra_pin text;
ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_kra_pin_check;
ALTER TABLE public.customers ADD CONSTRAINT customers_kra_pin_check
    CHECK (kra_pin IS NULL OR kra_pin ~ '^[AP][0-9]{9}[A-Z]$');
COMMENT ON COLUMN public.customers.kra_pin IS 'The buyer''s KRA PIN, for the monthly KRA file (sales to registered buyers).';

CREATE OR REPLACE FUNCTION public.kra_save_tax_profile(
    p_business_id uuid, p_vat_registered boolean, p_kra_pin text, p_tot_rate numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_pin text := NULLIF(upper(trim(COALESCE(p_kra_pin, ''))), '');
BEGIN
    IF NOT public.has_permission(p_business_id, 'kra.manage') THEN
        RAISE EXCEPTION 'You don''t have permission to change the KRA settings.' USING ERRCODE = '42501';
    END IF;
    IF v_pin IS NOT NULL AND v_pin !~ '^[AP][0-9]{9}[A-Z]$' THEN
        RAISE EXCEPTION 'That KRA PIN is not valid. It looks like P051234567X.';
    END IF;
    IF p_vat_registered AND v_pin IS NULL THEN
        RAISE EXCEPTION 'A VAT-registered business needs its KRA PIN.';
    END IF;
    INSERT INTO public.kra_tax_profile (business_id, vat_registered, kra_pin, tot_rate, updated_at)
    VALUES (p_business_id, p_vat_registered, v_pin, round(COALESCE(p_tot_rate, 1.50), 2), now())
    ON CONFLICT (business_id) DO UPDATE SET vat_registered = EXCLUDED.vat_registered,
        kra_pin = EXCLUDED.kra_pin, tot_rate = EXCLUDED.tot_rate, updated_at = now();
    UPDATE public.businesses SET is_tax_enabled = p_vat_registered WHERE id = p_business_id;
END;
$$;
REVOKE ALL ON FUNCTION public.kra_save_tax_profile(uuid, boolean, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kra_save_tax_profile(uuid, boolean, text, numeric) TO authenticated, service_role;

-- The rule, in one place (same signature as 20261121001).
CREATE OR REPLACE FUNCTION public.vat_allowed(p_business_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
    SELECT COALESCE((SELECT vat_registered FROM public.kra_tax_profile WHERE business_id = p_business_id), FALSE);
$$;
ALTER FUNCTION public.vat_allowed(uuid) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.vat_allowed(uuid) TO authenticated, service_role;

-- The business tax switch can only be on while VAT registered.
CREATE OR REPLACE FUNCTION public.fn_tax_needs_etims() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    IF NEW.is_tax_enabled AND NOT public.vat_allowed(NEW.id) THEN
        NEW.is_tax_enabled := false;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION public.fn_tax_needs_etims() OWNER TO postgres;

-- Permissions: kra.view (KRA screen, download) and kra.manage (tax status, submit, reopen).
-- Core, not an add-on. Owner and Admin have every permission; Manager gets kra.view; a saved
-- role gets kra.view when it can see Finances.
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT rp.business_id, rp.role, 'kra.view', bool_or(rp.permission = 'finance.view' AND rp.granted)
FROM public.role_permissions rp
GROUP BY rp.business_id, rp.role
ON CONFLICT (business_id, role, permission) DO NOTHING;
-- Manager: as 20261231050, plus kra.view (src/utils/permissions.ts SYSTEM_ROLES holds the same list).
INSERT INTO public.role_default_permissions (role, permissions) VALUES
    ('Manager', ARRAY['accounting.view', 'ai.insights', 'ai.use', 'assets.view', 'bom.create', 'bom.update', 'bom.view', 'business.switch', 'business.view', 'communication.send', 'communication.view', 'complaints.reply', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.manage', 'customers.schedules', 'customers.update', 'customers.view', 'dashboard.view', 'deliveries.assign', 'deliveries.cancel', 'deliveries.complete', 'deliveries.create', 'deliveries.view', 'email.inbox', 'email.reply', 'expenses.create', 'expenses.update', 'expenses.view', 'files.view', 'finance.view', 'home.view', 'inventory.adjust_stock', 'inventory.expiry', 'inventory.receive_stock', 'inventory.request_transfer', 'inventory.stock_count', 'inventory.stock_history', 'inventory.transfer_stock', 'inventory.view', 'inventory.wastage', 'invoices.manage', 'invoices.view', 'kra.view', 'loyalty.adjust', 'marketing.manage', 'marketing.view', 'notifications.send', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.complete', 'orders.create', 'orders.update', 'orders.view', 'payments.approve_code', 'payments.card', 'payments.cash', 'payments.prompt_debt', 'payments.verify', 'payments.view', 'pettycash.record', 'pos.apply_promotion', 'pos.close_shift', 'pos.create_sale', 'pos.open_shift', 'pos.walkin_customer', 'production.approve', 'production.create', 'production.update', 'production.view', 'products.create', 'products.export', 'products.import', 'products.manage_categories', 'products.update', 'products.view', 'promotions.manage', 'promotions.view', 'purchases.approve', 'purchases.create', 'purchases.export', 'purchases.print', 'purchases.request_quote', 'purchases.update', 'purchases.view', 'quotes.manage', 'quotes.view', 'referrals.manage', 'referrals.view', 'refunds.create', 'reports.customers', 'reports.deliveries', 'reports.inventory', 'reports.profit', 'reports.sales', 'reports.view', 'sales_orders.manage', 'sales_orders.view', 'settings.tax', 'settings.theme', 'settings.update', 'settings.view', 'staff.schedule', 'staff.view', 'stock_report.view', 'supplier_bills.manage', 'suppliers.create', 'suppliers.export', 'suppliers.import', 'suppliers.update', 'suppliers.view'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;
