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

-- ── 2. Tax lines ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kra_tax_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('sale', 'invoice', 'credit_note', 'void')),
    source_id uuid NOT NULL,            -- the transaction, sales invoice or credit note
    line_key text NOT NULL,             -- the item line's id, or 'delivery'
    doc_number text NOT NULL,           -- TXN-..., the invoice or credit note number
    occurred_at timestamptz NOT NULL,
    tax_month date NOT NULL,            -- the month it happened, Kenya time
    reported_month date NOT NULL,       -- the month it is filed in (tax_month, or the next open month)
    late boolean NOT NULL DEFAULT false,
    customer_name text,
    customer_pin text,
    product_id uuid,
    item_name text NOT NULL,
    quantity numeric(14,1) NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    vat_type text NOT NULL CHECK (vat_type IN ('A', 'B', 'C', 'D', 'E')),
    taxable numeric(14,2) NOT NULL,
    vat numeric(14,2) NOT NULL,
    total numeric(14,2) NOT NULL,
    orig_doc_number text,
    orig_date date,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (kind, source_id, line_key)
);
COMMENT ON TABLE public.kra_tax_lines IS
    'Every sale, invoice and credit note line as KRA would see it (types: B 16%, E 8%, C zero-rated, A exempt, D no VAT). Insert only; refunds and voids are negative rows.';
CREATE INDEX IF NOT EXISTS kra_tax_lines_month_idx ON public.kra_tax_lines (business_id, reported_month);
CREATE INDEX IF NOT EXISTS kra_tax_lines_source_idx ON public.kra_tax_lines (source_id);
ALTER TABLE public.kra_tax_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_kra_tax_lines_select ON public.kra_tax_lines;
CREATE POLICY pol_kra_tax_lines_select ON public.kra_tax_lines FOR SELECT
    USING (public.has_permission(business_id, 'kra.view'));
REVOKE ALL ON TABLE public.kra_tax_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.kra_tax_lines TO authenticated;
GRANT ALL ON TABLE public.kra_tax_lines TO service_role;

-- ── 3. Months ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kra_tax_months (
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    tax_month date NOT NULL CHECK (extract(day FROM tax_month) = 1),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'submitted')),
    submitted_by uuid,
    submitted_at timestamptz,
    file_path text,
    totals jsonb,
    reopened_reason text,
    PRIMARY KEY (business_id, tax_month)
);
COMMENT ON TABLE public.kra_tax_months IS 'A month marked submitted to KRA: its file and figures are kept and never change.';
ALTER TABLE public.kra_tax_months ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_kra_tax_months_select ON public.kra_tax_months;
CREATE POLICY pol_kra_tax_months_select ON public.kra_tax_months FOR SELECT
    USING (public.has_permission(business_id, 'kra.view'));
REVOKE ALL ON TABLE public.kra_tax_months FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.kra_tax_months TO authenticated;
GRANT ALL ON TABLE public.kra_tax_months TO service_role;

CREATE OR REPLACE FUNCTION public.fn_kra_month(p_at timestamptz) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
    SELECT date_trunc('month', p_at AT TIME ZONE 'Africa/Nairobi')::date;
$$;

-- A line's months: filed in its own month unless that month was submitted, then the next open one.
CREATE OR REPLACE FUNCTION public.fn_kra_tax_line_months() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_m date;
BEGIN
    -- Waits while a month of this business is being submitted, so a line can't slip into a month
    -- after its figures were taken (kra_submit_month holds the same lock, exclusive).
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('kra_month:' || NEW.business_id::text, 0));
    NEW.tax_month := public.fn_kra_month(NEW.occurred_at);
    v_m := NEW.tax_month;
    WHILE EXISTS (SELECT 1 FROM public.kra_tax_months
                  WHERE business_id = NEW.business_id AND tax_month = v_m AND status = 'submitted') LOOP
        v_m := (v_m + interval '1 month')::date;
    END LOOP;
    NEW.reported_month := v_m;
    NEW.late := v_m <> NEW.tax_month;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_line_months() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_kra_tax_line_months ON public.kra_tax_lines;
CREATE TRIGGER trg_kra_tax_line_months BEFORE INSERT ON public.kra_tax_lines
    FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_line_months();

-- The type of an invoice or credit line that has only a rate: its product's type when the rate
-- matches it (so zero-rated C and exempt A stay themselves), else by rate (16 B, 8 E), else no VAT (D).
-- Callers use D for every line of a business that is not VAT registered.
CREATE OR REPLACE FUNCTION public.fn_kra_type_for_rate(p_product_id uuid, p_rate numeric) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT CASE
        WHEN p.vat_type IS NOT NULL AND public.fn_vat_rate(p.vat_type) = COALESCE(p_rate, 0) THEN p.vat_type
        WHEN p_rate = 16 THEN 'B'
        WHEN p_rate = 8 THEN 'E'
        ELSE 'D' END
    FROM (SELECT (SELECT vat_type FROM public.products WHERE id = p_product_id) AS vat_type) p;
$$;

-- ── Sales (till, offline, website, regular orders) ───────────────────────────────────────────
-- The same line amounts the provider is sent (kra-etims/etims.ts saleRows + lineTotals): each line
-- after its own and its share of the cart discount, VAT on top at its type's rate, delivery as
-- no VAT, and the last line takes up the rounding so the lines add up to final_total.
CREATE OR REPLACE FUNCTION public.fn_kra_tax_sale(p_tx uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t record;
    r record;
    v_vat_charged boolean;
    v_item_disc numeric;
    v_net_sum numeric;
    v_cart_disc numeric;
    v_n integer;
    v_i integer := 0;
    v_before numeric := 0;
    v_total numeric;
    v_rate numeric;
    v_type text;
    v_pin text;
    v_has_delivery boolean;
BEGIN
    SELECT * INTO t FROM public.transactions WHERE id = p_tx;
    IF NOT FOUND OR t.deleted_at IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.kra_tax_lines WHERE kind = 'sale' AND source_id = p_tx)
       OR NOT EXISTS (SELECT 1 FROM public.transaction_items WHERE transaction_id = p_tx) THEN
        RETURN;  -- not saved yet, already done, or its items come in a later request
    END IF;
    v_vat_charged := COALESCE(t.tax, 0) > 0.004;
    SELECT kra_pin INTO v_pin FROM public.customers WHERE id = t.customer_id;
    SELECT COALESCE(sum(unit_price * quantity * discount_percentage / 100), 0),
           COALESCE(sum(unit_price * quantity * (1 - discount_percentage / 100)), 0),
           count(*)
    INTO v_item_disc, v_net_sum, v_n
    FROM public.transaction_items WHERE transaction_id = p_tx;
    v_cart_disc := greatest(0, COALESCE(t.discount, 0) - v_item_disc);
    v_has_delivery := COALESCE(t.is_delivery, false) AND COALESCE(t.delivery_fee, 0) > 0;
    IF v_has_delivery THEN
        v_n := v_n + 1;
    END IF;

    -- In id order, as the provider is sent (kra-etims/conn.ts readSale), so the same line takes the rounding.
    FOR r IN SELECT * FROM public.transaction_items WHERE transaction_id = p_tx ORDER BY id LOOP
        v_i := v_i + 1;
        v_type := CASE WHEN v_vat_charged AND COALESCE(r.vat_type, 'B') IN ('A', 'B', 'C', 'E')
                       THEN COALESCE(r.vat_type, 'B') ELSE 'D' END;
        v_rate := public.fn_vat_rate(v_type);
        v_total := round((r.unit_price * r.quantity * (1 - r.discount_percentage / 100)
                          - v_cart_disc * (r.unit_price * r.quantity * (1 - r.discount_percentage / 100))
                            / CASE WHEN v_net_sum = 0 THEN 1 ELSE v_net_sum END)
                         * (1 + v_rate / 100), 2);
        IF v_i = v_n THEN
            v_total := t.final_total - v_before;
        END IF;
        v_before := v_before + v_total;
        INSERT INTO public.kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at,
            tax_month, reported_month, customer_name, customer_pin, product_id, item_name, quantity, unit_price,
            vat_type, taxable, vat, total)
        VALUES (t.business_id, 'sale', p_tx, r.id::text, public.fn_receipt_number(p_tx), t."timestamp",
            public.fn_kra_month(t."timestamp"), public.fn_kra_month(t."timestamp"), t.customer_name, v_pin,
            r.product_id, r.product_name, round(r.quantity, 1), r.unit_price, v_type,
            v_total - round(v_total * v_rate / (100 + v_rate), 2), round(v_total * v_rate / (100 + v_rate), 2), v_total)
        ON CONFLICT (kind, source_id, line_key) DO NOTHING;
    END LOOP;

    IF v_has_delivery THEN
        INSERT INTO public.kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at,
            tax_month, reported_month, customer_name, customer_pin, item_name, quantity, unit_price,
            vat_type, taxable, vat, total)
        VALUES (t.business_id, 'sale', p_tx, 'delivery', public.fn_receipt_number(p_tx), t."timestamp",
            public.fn_kra_month(t."timestamp"), public.fn_kra_month(t."timestamp"), t.customer_name, v_pin,
            'Delivery', 1, t.delivery_fee, 'D', t.final_total - v_before, 0, t.final_total - v_before)
        ON CONFLICT (kind, source_id, line_key) DO NOTHING;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_sale(uuid) FROM PUBLIC, anon, authenticated;

-- Run at commit, when the sale and its items are both saved (offline sales save them separately).
CREATE OR REPLACE FUNCTION public.fn_kra_tax_sale_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_TABLE_NAME = 'transactions' THEN
        PERFORM public.fn_kra_tax_sale(NEW.id);
    ELSE
        PERFORM public.fn_kra_tax_sale(NEW.transaction_id);
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_sale_trg() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_kra_tax_sale ON public.transactions;
CREATE CONSTRAINT TRIGGER trg_kra_tax_sale AFTER INSERT ON public.transactions
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_sale_trg();
DROP TRIGGER IF EXISTS trg_kra_tax_sale_item ON public.transaction_items;
CREATE CONSTRAINT TRIGGER trg_kra_tax_sale_item AFTER INSERT ON public.transaction_items
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_sale_trg();

-- ── Sales invoices (quotes and orders) ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_kra_tax_invoice(p_inv uuid, p_void boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    i record;
    v_kind text := CASE WHEN p_void THEN 'void' ELSE 'invoice' END;
    v_sign numeric := CASE WHEN p_void THEN -1 ELSE 1 END;
    v_pin text;
    v_at timestamptz;
    v_vat boolean;
BEGIN
    SELECT * INTO i FROM public.sales_invoices WHERE id = p_inv;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.kra_tax_lines WHERE kind = v_kind AND source_id = p_inv)
       OR NOT EXISTS (SELECT 1 FROM public.sales_invoice_lines WHERE invoice_id = p_inv) THEN
        RETURN;
    END IF;
    IF p_void AND NOT EXISTS (SELECT 1 FROM public.kra_tax_lines WHERE kind = 'invoice' AND source_id = p_inv) THEN
        RETURN;  -- never reported, nothing to take back
    END IF;
    SELECT kra_pin INTO v_pin FROM public.customers WHERE id = i.customer_id;
    v_vat := public.vat_allowed(i.business_id);
    v_at := CASE WHEN p_void THEN COALESCE(i.voided_at, now()) ELSE i.created_at END;
    INSERT INTO public.kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at,
        tax_month, reported_month, customer_name, customer_pin, product_id, item_name, quantity, unit_price,
        vat_type, taxable, vat, total, orig_doc_number, orig_date)
    SELECT i.business_id, v_kind, p_inv, l.id::text, i.number, v_at, public.fn_kra_month(v_at), public.fn_kra_month(v_at),
           i.customer_name, v_pin, l.product_id, l.name, round(l.quantity, 1), l.unit_price,
           CASE WHEN NOT v_vat OR (COALESCE(l.line_vat, 0) = 0 AND COALESCE(l.vat_rate, 0) > 0) THEN 'D'
                ELSE public.fn_kra_type_for_rate(l.product_id, l.vat_rate) END,
           v_sign * l.line_net, v_sign * l.line_vat, v_sign * l.line_total,
           CASE WHEN p_void THEN i.number END, CASE WHEN p_void THEN i.issue_date END
    FROM public.sales_invoice_lines l WHERE l.invoice_id = p_inv
    ON CONFLICT (kind, source_id, line_key) DO NOTHING;
    IF COALESCE(i.delivery_fee, 0) > 0 THEN
        INSERT INTO public.kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at,
            tax_month, reported_month, customer_name, customer_pin, item_name, quantity, unit_price,
            vat_type, taxable, vat, total, orig_doc_number, orig_date)
        VALUES (i.business_id, v_kind, p_inv, 'delivery', i.number, v_at, public.fn_kra_month(v_at), public.fn_kra_month(v_at),
            i.customer_name, v_pin, 'Delivery', 1, i.delivery_fee, 'D',
            v_sign * i.delivery_fee, 0, v_sign * i.delivery_fee, CASE WHEN p_void THEN i.number END, CASE WHEN p_void THEN i.issue_date END)
        ON CONFLICT (kind, source_id, line_key) DO NOTHING;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_invoice(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_kra_tax_invoice_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.fn_kra_tax_invoice(NEW.id, false);
    ELSIF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL THEN
        PERFORM public.fn_kra_tax_invoice(NEW.id, true);
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_invoice_trg() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_kra_tax_invoice ON public.sales_invoices;
CREATE CONSTRAINT TRIGGER trg_kra_tax_invoice AFTER INSERT ON public.sales_invoices
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_invoice_trg();
DROP TRIGGER IF EXISTS trg_kra_tax_invoice_void ON public.sales_invoices;
CREATE TRIGGER trg_kra_tax_invoice_void AFTER UPDATE OF voided_at ON public.sales_invoices
    FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_invoice_trg();

-- ── Credit notes (refunds, cancelled and fixed sales, invoice credits) ──────────────────────
CREATE OR REPLACE FUNCTION public.fn_kra_tax_credit_note(p_cn uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c record;
    v_pin text;
    v_orig text;
    v_orig_date date;
BEGIN
    SELECT * INTO c FROM public.credit_notes WHERE id = p_cn;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.kra_tax_lines WHERE kind = 'credit_note' AND source_id = p_cn)
       OR NOT EXISTS (SELECT 1 FROM public.credit_note_lines WHERE credit_note_id = p_cn) THEN
        RETURN;
    END IF;
    SELECT kra_pin INTO v_pin FROM public.customers WHERE id = c.customer_id;
    IF c.transaction_id IS NOT NULL THEN
        SELECT public.fn_receipt_number(id), ("timestamp" AT TIME ZONE 'Africa/Nairobi')::date
        INTO v_orig, v_orig_date FROM public.transactions WHERE id = c.transaction_id;
    ELSIF c.invoice_id IS NOT NULL THEN
        SELECT number, issue_date INTO v_orig, v_orig_date FROM public.sales_invoices WHERE id = c.invoice_id;
    END IF;
    INSERT INTO public.kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at,
        tax_month, reported_month, customer_name, customer_pin, product_id, item_name, quantity, unit_price,
        vat_type, taxable, vat, total, orig_doc_number, orig_date)
    SELECT c.business_id, 'credit_note', p_cn, l.id::text, c.number, c.created_at,
           public.fn_kra_month(c.created_at), public.fn_kra_month(c.created_at), c.customer_name, v_pin,
           l.product_id, l.name, round(l.quantity, 1),
           CASE WHEN l.quantity > 0 THEN round(l.line_total / l.quantity, 2) ELSE 0 END,
           -- The type the item was reported with (its sale's line, found through the sale's id).
           COALESCE(
               (SELECT x.vat_type FROM public.kra_tax_lines x
                WHERE x.kind = 'sale' AND x.source_id = c.transaction_id AND x.line_key = l.transaction_item_id::text),
               (SELECT x.vat_type FROM public.kra_tax_lines x
                WHERE x.kind = 'invoice' AND x.source_id = c.invoice_id AND x.line_key = l.invoice_line_id::text),
               CASE WHEN COALESCE(l.line_vat, 0) = 0 THEN 'D' ELSE 'B' END),
           -l.line_net, -l.line_vat, -l.line_total, v_orig, v_orig_date
    FROM public.credit_note_lines l WHERE l.credit_note_id = p_cn
    ON CONFLICT (kind, source_id, line_key) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_credit_note(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_kra_tax_credit_note_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_kra_tax_credit_note(NEW.id);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_kra_tax_credit_note_trg() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_kra_tax_credit_note ON public.credit_notes;
CREATE CONSTRAINT TRIGGER trg_kra_tax_credit_note AFTER INSERT ON public.credit_notes
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_kra_tax_credit_note_trg();

-- ── Month figures, submit, reopen ────────────────────────────────────────────────────────────
-- Everything filed in a month: its own lines, plus late lines from submitted months.
CREATE OR REPLACE FUNCTION public.kra_month_totals(p_business_id uuid, p_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_out jsonb;
    v_rate numeric;
    v_vat boolean;
BEGIN
    IF NOT public.has_permission(p_business_id, VARIADIC ARRAY['kra.view', 'kra.manage'])
       AND COALESCE(auth.role(), '') <> 'service_role' THEN
        RAISE EXCEPTION 'You don''t have permission to see the KRA figures.' USING ERRCODE = '42501';
    END IF;
    SELECT COALESCE(vat_registered, false), COALESCE(tot_rate, 1.50) INTO v_vat, v_rate
    FROM (SELECT 1) one LEFT JOIN public.kra_tax_profile p ON p.business_id = p_business_id;
    SELECT jsonb_build_object(
        'by_type', COALESCE((SELECT jsonb_object_agg(vat_type, jsonb_build_object('taxable', tx, 'vat', vt, 'total', tt))
                             FROM (SELECT vat_type, sum(taxable) tx, sum(vat) vt, sum(total) tt
                                   FROM public.kra_tax_lines
                                   WHERE business_id = p_business_id AND reported_month = p_month
                                   GROUP BY vat_type) g), '{}'::jsonb),
        'sales_count', count(DISTINCT source_id) FILTER (WHERE kind IN ('sale', 'invoice')),
        'sales_total', COALESCE(sum(total) FILTER (WHERE kind IN ('sale', 'invoice')), 0),
        'credit_notes_count', count(DISTINCT source_id) FILTER (WHERE kind IN ('credit_note', 'void')),
        'credit_notes_total', COALESCE(sum(total) FILTER (WHERE kind IN ('credit_note', 'void')), 0),
        'taxable_total', COALESCE(sum(taxable), 0),
        'vat_total', COALESCE(sum(vat), 0),
        'net_total', COALESCE(sum(total), 0),
        'missing_pin_count', count(DISTINCT source_id) FILTER (WHERE kind IN ('sale', 'invoice') AND customer_pin IS NULL),
        'late_count', count(*) FILTER (WHERE late),
        'vat_registered', v_vat,
        'tot_rate', v_rate,
        'tot_due', CASE WHEN v_vat THEN 0 ELSE round(COALESCE(sum(total), 0) * v_rate / 100, 2) END)
    INTO v_out
    FROM public.kra_tax_lines
    WHERE business_id = p_business_id AND reported_month = p_month;
    RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.kra_month_totals(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kra_month_totals(uuid, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.kra_submit_month(p_business_id uuid, p_month date, p_file_path text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_totals jsonb;
BEGIN
    IF NOT public.has_permission(p_business_id, 'kra.manage') THEN
        RAISE EXCEPTION 'You don''t have permission to mark KRA months as submitted.' USING ERRCODE = '42501';
    END IF;
    IF p_month IS NULL OR extract(day FROM p_month) <> 1 THEN
        RAISE EXCEPTION 'Choose a month.';
    END IF;
    IF p_month >= public.fn_kra_month(now()) THEN
        RAISE EXCEPTION 'This month has not ended yet.';
    END IF;
    -- The file is kept in this business's own folder only (the KRA screen reads it back with the server key).
    IF p_file_path IS NOT NULL AND p_file_path NOT LIKE p_business_id::text || '/kra/%' THEN
        RAISE EXCEPTION 'The KRA file must be kept in this business''s own folder.';
    END IF;
    -- One submit at a time per business, and no new line while the figures are taken: lines take the
    -- same lock, shared (fn_kra_tax_line_months). Checked after the lock, so two submits can't both pass.
    PERFORM pg_advisory_xact_lock(hashtextextended('kra_month:' || p_business_id::text, 0));
    IF EXISTS (SELECT 1 FROM public.kra_tax_months WHERE business_id = p_business_id AND tax_month = p_month AND status = 'submitted') THEN
        RAISE EXCEPTION 'This month is already marked as submitted.';
    END IF;
    v_totals := public.kra_month_totals(p_business_id, p_month);
    INSERT INTO public.kra_tax_months (business_id, tax_month, status, submitted_by, submitted_at, file_path, totals)
    VALUES (p_business_id, p_month, 'submitted', auth.uid(), now(), p_file_path, v_totals)
    ON CONFLICT (business_id, tax_month) DO UPDATE SET status = 'submitted', submitted_by = auth.uid(),
        submitted_at = now(), file_path = EXCLUDED.file_path, totals = EXCLUDED.totals, reopened_reason = NULL;
    RETURN v_totals;
END;
$$;
REVOKE ALL ON FUNCTION public.kra_submit_month(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kra_submit_month(uuid, date, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.kra_reopen_month(p_business_id uuid, p_month date, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.has_permission(p_business_id, 'kra.manage') THEN
        RAISE EXCEPTION 'You don''t have permission to reopen KRA months.' USING ERRCODE = '42501';
    END IF;
    IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'Give a reason for reopening this month.';
    END IF;
    UPDATE public.kra_tax_months SET status = 'open', reopened_reason = trim(p_reason)
    WHERE business_id = p_business_id AND tax_month = p_month AND status = 'submitted';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'This month is not marked as submitted.';
    END IF;
    INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
    VALUES (p_business_id, (SELECT id FROM auth.users WHERE id = auth.uid()), 'kra_month_reopened', 'kra_tax_months', p_month::text,
            jsonb_build_object('month', p_month, 'reason', trim(p_reason)));
END;
$$;
REVOKE ALL ON FUNCTION public.kra_reopen_month(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kra_reopen_month(uuid, date, text) TO authenticated, service_role;

-- The KRA screen's current month moves as sales come in.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.kra_tax_lines;
    END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── Lines for this month's sales so far (earlier months start empty) ─────────────────────────
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN SELECT id FROM public.transactions
             WHERE "timestamp" >= (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')
             ORDER BY "timestamp" LOOP
        PERFORM public.fn_kra_tax_sale(r.id);
    END LOOP;
    FOR r IN SELECT id FROM public.sales_invoices
             WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')
             ORDER BY created_at LOOP
        PERFORM public.fn_kra_tax_invoice(r.id, false);
    END LOOP;
    FOR r IN SELECT id FROM public.credit_notes
             WHERE created_at >= (date_trunc('month', now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')
             ORDER BY created_at LOOP
        PERFORM public.fn_kra_tax_credit_note(r.id);
    END LOOP;
END $$;
