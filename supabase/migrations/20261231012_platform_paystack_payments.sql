-- Platform payments through Paystack (design: docs/superpowers/specs/2026-12-07-platform-paystack-payments-design.md)
--
-- Companies pay us (subscription, add-on, maintenance) by M-Pesa STK push or card through our own
-- Paystack account. The amount is fixed here, on the server. The customer pays Paystack's fee on top.
-- Every payment is one platform_payments row (money rule 1) that posts a balanced entry to a small
-- platform ledger (rule 2), and nothing is activated until a platform admin approves it.
--
--   platform_charges     what is owed (fixed price); an online payment settles part or all of it
--   platform_checkouts   one Paystack attempt for a charge (the unit the webhook finds by reference)
--   platform_fee_rates   editable fee percent + flat per channel (mpesa, card)
--   platform_accounts / platform_journal / platform_journal_lines   the platform ledger
--   platform_payments    + charge_id, kind, provider, provider_fee, fee_charged, approved_at ...
--
-- Reverse: DROP the objects above in reverse order; platform_payments columns can stay.

-- ── 1. Fee rates ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_fee_rates (
    channel text PRIMARY KEY CHECK (channel IN ('mpesa', 'card')),
    percent numeric(6, 3) NOT NULL CHECK (percent >= 0 AND percent < 30),
    flat numeric(14, 2) NOT NULL DEFAULT 0 CHECK (flat >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid
);
-- Starting values are only recommendations: check them against Paystack's published Kenya pricing.
-- Admins override them any time (Platform books > fee rates); plan and add-on prices likewise stay editable.
INSERT INTO public.platform_fee_rates (channel, percent, flat) VALUES ('mpesa', 1.500, 0), ('card', 3.200, 0)
ON CONFLICT (channel) DO NOTHING;

-- The fee to add so that Paystack's cut leaves us the full price. Rounded up to the cent.
CREATE OR REPLACE FUNCTION public.fn_platform_fee(p_channel text, p_price numeric)
RETURNS numeric
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE r public.platform_fee_rates;
BEGIN
    SELECT * INTO r FROM public.platform_fee_rates WHERE channel = p_channel;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That way of paying is not available.';
    END IF;
    RETURN ceil(((p_price + r.flat) / (1 - r.percent / 100)) * 100) / 100 - p_price;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_fee(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_platform_fee(text, numeric) TO authenticated, service_role;

-- ── 2. Charges and attempts ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_charges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('subscription', 'addon', 'maintenance')),
    plan_code text REFERENCES public.plans(code),
    billing_cycle text CHECK (billing_cycle IN ('monthly', 'annual')),
    units integer CHECK (units IS NULL OR units BETWEEN 1 AND 36),
    module_key text,
    business_id uuid,
    module_request_id uuid,
    price numeric(14, 2) NOT NULL CHECK (price > 0),
    note text CHECK (note IS NULL OR length(note) <= 500),
    -- open: nothing or not enough paid. paid: covered, waiting for approval. approved. cancelled.
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'approved', 'cancelled')),
    created_by uuid DEFAULT auth.uid(),
    created_at timestamptz NOT NULL DEFAULT now(),
    approved_at timestamptz,
    approved_by uuid,
    cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_platform_charges_tenant ON public.platform_charges(tenant_id, status);

CREATE TABLE IF NOT EXISTS public.platform_checkouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    charge_id uuid NOT NULL REFERENCES public.platform_charges(id) ON DELETE RESTRICT,
    channel text NOT NULL CHECK (channel IN ('mpesa', 'card')),
    price_part numeric(14, 2) NOT NULL CHECK (price_part > 0),
    fee numeric(14, 2) NOT NULL CHECK (fee >= 0),
    amount numeric(14, 2) NOT NULL CHECK (amount > 0),
    reference text NOT NULL UNIQUE,
    phone text,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
    paystack_url text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz,
    CHECK (amount = price_part + fee)
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_checkouts_one_pending ON public.platform_checkouts(charge_id) WHERE status = 'pending';

-- ── 3. Platform ledger ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_accounts (
    code text PRIMARY KEY,
    name text NOT NULL,
    type text NOT NULL CHECK (type IN ('asset', 'income', 'expense', 'holding')),
    sort integer NOT NULL
);
INSERT INTO public.platform_accounts (code, name, type, sort) VALUES
    ('paystack', 'Paystack balance', 'asset', 10),
    ('cash', 'Cash', 'asset', 20),
    ('bank', 'Bank', 'asset', 30),
    ('mpesa', 'M-Pesa and Airtel', 'asset', 40),
    ('unlinked', 'Unlinked receipts (not yet linked to a company)', 'holding', 50),
    ('inc_subscription', 'Subscription income', 'income', 60),
    ('inc_addon', 'Add-on income', 'income', 70),
    ('inc_maintenance', 'Maintenance income', 'income', 80),
    ('fees_recovered', 'Processing fees paid by customers', 'income', 90),
    ('fees_paystack', 'Paystack fees', 'expense', 100)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_journal (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid REFERENCES public.platform_payments(id) ON DELETE RESTRICT,
    posted_on date NOT NULL DEFAULT public.fn_platform_today(),
    entry text NOT NULL CHECK (entry IN ('payment', 'void', 'link')),
    memo text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_journal_payment ON public.platform_journal(payment_id);

CREATE TABLE IF NOT EXISTS public.platform_journal_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_id uuid NOT NULL REFERENCES public.platform_journal(id) ON DELETE RESTRICT,
    account text NOT NULL REFERENCES public.platform_accounts(code),
    debit numeric(14, 2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit numeric(14, 2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    CHECK (debit = 0 OR credit = 0)
);
CREATE INDEX IF NOT EXISTS idx_platform_journal_lines_journal ON public.platform_journal_lines(journal_id);

-- Debits = credits, checked when the transaction commits; entries are never changed.
CREATE OR REPLACE FUNCTION public.fn_platform_journal_check()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        RAISE EXCEPTION 'Ledger entries are kept. Post a reversing entry instead.' USING ERRCODE = '42501';
    END IF;
    IF (SELECT COALESCE(sum(debit), 0) - COALESCE(sum(credit), 0) FROM public.platform_journal_lines
        WHERE journal_id = NEW.journal_id) <> 0 THEN
        RAISE EXCEPTION 'Ledger entry does not balance (debits must equal credits).';
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_journal_balanced ON public.platform_journal_lines;
CREATE CONSTRAINT TRIGGER trg_platform_journal_balanced AFTER INSERT ON public.platform_journal_lines
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_platform_journal_check();
CREATE OR REPLACE FUNCTION public.fn_platform_journal_keep()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Ledger entries are kept. Post a reversing entry instead.' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_journal_keep ON public.platform_journal_lines;
CREATE TRIGGER trg_platform_journal_keep BEFORE UPDATE OR DELETE ON public.platform_journal_lines
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_journal_keep();
DROP TRIGGER IF EXISTS trg_platform_journal_keep_head ON public.platform_journal;
CREATE TRIGGER trg_platform_journal_keep_head BEFORE UPDATE OR DELETE ON public.platform_journal
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_journal_keep();

-- ── 4. Payment columns ───────────────────────────────────────────────────────────────────────
ALTER TABLE public.platform_payments
    ADD COLUMN IF NOT EXISTS charge_id uuid REFERENCES public.platform_charges(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'subscription' CHECK (kind IN ('subscription', 'addon', 'maintenance')),
    ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'paystack')),
    -- amount stays the PRICE; fee_charged is the processing fee the customer paid on top and
    -- provider_fee is what Paystack actually took.
    ADD COLUMN IF NOT EXISTS fee_charged numeric(14, 2) NOT NULL DEFAULT 0 CHECK (fee_charged >= 0),
    ADD COLUMN IF NOT EXISTS provider_fee numeric(14, 2) NOT NULL DEFAULT 0 CHECK (provider_fee >= 0),
    ADD COLUMN IF NOT EXISTS module_key text,
    ADD COLUMN IF NOT EXISTS approved_at timestamptz,
    ADD COLUMN IF NOT EXISTS approved_by uuid,
    ADD COLUMN IF NOT EXISTS last_reminded_at timestamptz;
-- Everything recorded before this change was recorded by an admin: already approved.
UPDATE public.platform_payments SET approved_at = created_at, approved_by = recorded_by WHERE approved_at IS NULL;
ALTER TABLE public.platform_payments ALTER COLUMN plan_code DROP NOT NULL;
ALTER TABLE public.platform_payments ALTER COLUMN billing_cycle DROP NOT NULL;
ALTER TABLE public.platform_payments DROP CONSTRAINT IF EXISTS platform_payments_check;
ALTER TABLE public.platform_payments ADD CONSTRAINT platform_payments_target_check
    CHECK (tenant_id IS NOT NULL OR request_id IS NOT NULL OR provider = 'paystack');
CREATE INDEX IF NOT EXISTS idx_platform_payments_waiting ON public.platform_payments(created_at)
    WHERE approved_at IS NULL AND voided_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_platform_payments_charge ON public.platform_payments(charge_id);

-- Entered by an admin = approved on entry (the admin is the approver).
CREATE OR REPLACE FUNCTION public.fn_platform_payment_defaults()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    IF NEW.provider = 'manual' AND NEW.approved_at IS NULL THEN
        NEW.approved_at := now();
        NEW.approved_by := auth.uid();
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_payment_defaults ON public.platform_payments;
CREATE TRIGGER trg_platform_payment_defaults BEFORE INSERT ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_payment_defaults();

-- Only approved payments move the paid-up date.
CREATE OR REPLACE FUNCTION public.fn_platform_rechain(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    t public.tenants;
    x record;
    v_next date;
    v_from date;
    v_paid numeric := 0;
    v_full numeric;
    v_any boolean := false;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id;
    IF NOT FOUND OR s.billing_cycle IN ('trial', 'manual') THEN
        RETURN;
    END IF;

    IF s.billing_cycle = 'one_time' THEN
        v_full := (public.fn_platform_rate(s.plan_code, 'one_time', s.addons, s.agreed_price)->>'full_price')::numeric;
        SELECT COALESCE(sum(amount), 0) INTO v_paid FROM public.platform_payments
        WHERE tenant_id = p_tenant_id AND voided_at IS NULL AND approved_at IS NOT NULL
          AND kind = 'subscription' AND billing_cycle = 'one_time';
        UPDATE public.tenant_subscriptions SET
            current_period_end = CASE WHEN v_full IS NOT NULL AND v_paid >= v_full THEN NULL
                                      ELSE COALESCE(current_period_end, now()) END,
            updated_at = now()
        WHERE tenant_id = p_tenant_id;
        RETURN;
    END IF;

    v_next := GREATEST((t.created_at AT TIME ZONE 'Africa/Nairobi')::date, COALESCE(s.paid_before, '-infinity'::date));
    FOR x IN SELECT * FROM public.platform_payments
             WHERE tenant_id = p_tenant_id AND voided_at IS NULL AND approved_at IS NOT NULL
               AND kind = 'subscription' AND billing_cycle IN ('monthly', 'annual')
             ORDER BY paid_on, created_at
    LOOP
        v_any := true;
        v_from := GREATEST(v_next, x.paid_on);
        UPDATE public.platform_payments
        SET period_from = v_from, period_to = v_from + GREATEST(x.days, 0) - 1
        WHERE id = x.id;
        v_next := v_from + GREATEST(x.days, 0);
    END LOOP;

    UPDATE public.tenant_subscriptions SET
        current_period_end = CASE WHEN v_any THEN (v_next::timestamp AT TIME ZONE 'Africa/Nairobi')
                                  WHEN s.paid_before IS NOT NULL THEN (s.paid_before::timestamp AT TIME ZONE 'Africa/Nairobi')
                                  ELSE LEAST(COALESCE(current_period_end, now()), now()) END,
        updated_at = now()
    WHERE tenant_id = p_tenant_id;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_rechain(uuid) FROM PUBLIC, anon, authenticated;

-- How many days an amount buys on a company's current plan (no admin check: used by the webhook).
CREATE OR REPLACE FUNCTION public.fn_platform_days_for(p_tenant_id uuid, p_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_rate jsonb;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND OR s.billing_cycle NOT IN ('monthly', 'annual') THEN
        RAISE EXCEPTION 'This company pays by another arrangement. Record it by hand.';
    END IF;
    v_rate := public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, s.agreed_price);
    IF (v_rate->>'month')::numeric IS NULL OR (v_rate->>'year')::numeric IS NULL THEN
        RAISE EXCEPTION 'This plan has no price for that way of paying. Set an agreed price.';
    END IF;
    RETURN jsonb_build_object('plan', s.plan_code, 'cycle', s.billing_cycle,
        'days', floor(p_amount * 365 / CASE s.billing_cycle WHEN 'annual' THEN (v_rate->>'year')::numeric
                                                           ELSE (v_rate->>'month')::numeric * 12 END),
        'month', (v_rate->>'month')::numeric, 'year', (v_rate->>'year')::numeric);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_days_for(uuid, numeric) FROM PUBLIC, anon, authenticated;

-- ── 5. Posting to the ledger ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_platform_income_account(p_kind text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT CASE p_kind WHEN 'addon' THEN 'inc_addon' WHEN 'maintenance' THEN 'inc_maintenance' ELSE 'inc_subscription' END
$$;

CREATE OR REPLACE FUNCTION public.fn_platform_post(p_pay public.platform_payments, p_entry text, p_memo text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    v_asset text;
    v_income text;
    v_unlinked boolean := p_pay.tenant_id IS NULL AND p_pay.request_id IS NULL;
    v_sign integer := CASE WHEN p_entry = 'void' THEN -1 ELSE 1 END;
    v_net numeric := p_pay.amount + p_pay.fee_charged - p_pay.provider_fee;
BEGIN
    v_asset := CASE WHEN p_pay.provider = 'paystack' OR p_pay.method = 'Card' THEN 'paystack'
                    WHEN p_pay.method = 'Cash' THEN 'cash'
                    WHEN p_pay.method = 'Bank' THEN 'bank'
                    ELSE 'mpesa' END;
    v_income := CASE WHEN v_unlinked THEN 'unlinked' ELSE public.fn_platform_income_account(p_pay.kind) END;
    INSERT INTO public.platform_journal (payment_id, entry, memo) VALUES (p_pay.id, p_entry, p_memo) RETURNING id INTO v_id;
    -- Debit side (reversed for a void): the money in, and the fee Paystack kept.
    INSERT INTO public.platform_journal_lines (journal_id, account, debit, credit)
    SELECT v_id, l.account, CASE WHEN v_sign = 1 THEN l.amt ELSE 0 END, CASE WHEN v_sign = -1 THEN l.amt ELSE 0 END
    FROM (VALUES (v_asset, v_net), ('fees_paystack', p_pay.provider_fee)) l(account, amt) WHERE l.amt > 0;
    -- Credit side: income (the price) and the fee the customer paid.
    INSERT INTO public.platform_journal_lines (journal_id, account, debit, credit)
    SELECT v_id, l.account, CASE WHEN v_sign = -1 THEN l.amt ELSE 0 END, CASE WHEN v_sign = 1 THEN l.amt ELSE 0 END
    FROM (VALUES (v_income, p_pay.amount), ('fees_recovered', p_pay.fee_charged)) l(account, amt) WHERE l.amt > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_post(public.platform_payments, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_platform_payment_ledger()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.fn_platform_post(NEW, 'payment', 'Payment received');
        RETURN NULL;
    END IF;
    IF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL THEN
        PERFORM public.fn_platform_post(NEW, 'void', 'Voided: ' || COALESCE(NEW.void_reason, ''));
    ELSIF OLD.tenant_id IS NULL AND OLD.request_id IS NULL AND NEW.tenant_id IS NOT NULL AND NEW.voided_at IS NULL THEN
        -- Linked to a company: move the holding amount into income.
        WITH j AS (
            INSERT INTO public.platform_journal (payment_id, entry, memo) VALUES (NEW.id, 'link', 'Linked to a company') RETURNING id)
        INSERT INTO public.platform_journal_lines (journal_id, account, debit, credit)
        SELECT j.id, l.account, l.debit, l.credit FROM j,
            (VALUES ('unlinked', NEW.amount, 0::numeric), (public.fn_platform_income_account(NEW.kind), 0::numeric, NEW.amount)) l(account, debit, credit);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_payment_ledger ON public.platform_payments;
CREATE TRIGGER trg_platform_payment_ledger AFTER INSERT OR UPDATE OF voided_at, tenant_id ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_payment_ledger();

-- Payments recorded before the ledger existed: post the ones still standing.
DO $$
DECLARE p public.platform_payments;
BEGIN
    FOR p IN SELECT * FROM public.platform_payments WHERE voided_at IS NULL
             AND NOT EXISTS (SELECT 1 FROM public.platform_journal j WHERE j.payment_id = platform_payments.id) ORDER BY created_at
    LOOP
        PERFORM public.fn_platform_post(p, 'payment', 'Recorded before the ledger');
    END LOOP;
END $$;

-- A void puts a covered charge back to open so it can be paid again.
CREATE OR REPLACE FUNCTION public.fn_platform_charge_after_void()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL AND NEW.charge_id IS NOT NULL THEN
        UPDATE public.platform_charges c SET status = 'open', approved_at = NULL, approved_by = NULL
        WHERE c.id = NEW.charge_id AND c.status IN ('paid', 'approved')
          AND COALESCE((SELECT sum(amount) FROM public.platform_payments WHERE charge_id = c.id AND voided_at IS NULL), 0) < c.price;
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_charge_after_void ON public.platform_payments;
CREATE TRIGGER trg_platform_charge_after_void AFTER UPDATE OF voided_at ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_charge_after_void();

-- ── 6. Charges the owner and the admin start ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_platform_is_owner(p_tenant_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                   WHERE t.id = p_tenant_id AND u.auth_user_id = auth.uid() AND t.archived_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.fn_platform_is_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_platform_is_owner(uuid) TO authenticated, service_role;

-- The same check for the edge function, which knows the signed-in person's auth id.
CREATE OR REPLACE FUNCTION public.fn_platform_owner_check(p_tenant_id uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                   WHERE t.id = p_tenant_id AND u.auth_user_id = p_user AND t.archived_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.fn_platform_owner_check(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_platform_owner_check(uuid, uuid) TO service_role;

-- The owner chooses what to pay for; the price comes from here, never from the app.
CREATE OR REPLACE FUNCTION public.owner_start_charge(p_tenant_id uuid, p_kind text, p_units integer,
                                                     p_module text DEFAULT NULL, p_business_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_rate jsonb;
    v_price numeric;
    v_unit numeric;
    v_req uuid;
    v_id uuid;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can pay for the company.';
    END IF;
    IF p_units IS NULL OR p_units < 1 OR p_units > 12 THEN
        RAISE EXCEPTION 'Choose how many to pay for.';
    END IF;
    IF p_kind = 'subscription' THEN
        SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
        IF NOT FOUND OR s.billing_cycle NOT IN ('monthly', 'annual') THEN
            RAISE EXCEPTION 'This company has no monthly or yearly plan to pay for. Ask us to set it up.';
        END IF;
        v_rate := public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, s.agreed_price);
        v_unit := CASE s.billing_cycle WHEN 'annual' THEN (v_rate->>'year')::numeric ELSE (v_rate->>'month')::numeric END;
        IF v_unit IS NULL OR v_unit <= 0 THEN
            RAISE EXCEPTION 'This plan has no price for that way of paying.';
        END IF;
        v_price := round(v_unit * p_units, 2);
        UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
        WHERE c.tenant_id = p_tenant_id AND c.kind = 'subscription' AND c.status = 'open'
          AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
        INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, units, price)
        VALUES (p_tenant_id, 'subscription', s.plan_code, s.billing_cycle, p_units, v_price) RETURNING id INTO v_id;
    ELSIF p_kind = 'addon' THEN
        IF p_module IS NULL OR p_business_id IS NULL THEN
            RAISE EXCEPTION 'Choose the add-on and the branch.';
        END IF;
        SELECT addon_monthly_price INTO v_unit FROM public.plan_modules WHERE key = p_module AND addable;
        IF v_unit IS NULL THEN
            RAISE EXCEPTION 'This module has no price yet and cannot be bought.';
        END IF;
        IF public.fn_business_tenant(p_business_id) IS DISTINCT FROM p_tenant_id THEN
            RAISE EXCEPTION 'That branch is not in this company.';
        END IF;
        BEGIN
            v_req := public.request_module(p_business_id, p_module, 'Paid online', NULL);
        EXCEPTION WHEN OTHERS THEN
            SELECT id INTO v_req FROM public.module_requests
            WHERE tenant_id = p_tenant_id AND business_id = p_business_id AND module_key = p_module AND status = 'pending';
            IF v_req IS NULL THEN RAISE; END IF;
        END;
        v_price := round(v_unit * p_units, 2);
        UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
        WHERE c.tenant_id = p_tenant_id AND c.kind = 'addon' AND c.module_key = p_module AND c.business_id = p_business_id
          AND c.status = 'open'
          AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
        INSERT INTO public.platform_charges (tenant_id, kind, units, module_key, business_id, module_request_id, price)
        VALUES (p_tenant_id, 'addon', p_units, p_module, p_business_id, v_req, v_price) RETURNING id INTO v_id;
    ELSE
        RAISE EXCEPTION 'Maintenance is charged by us. It shows here once we set an amount due.';
    END IF;
    PERFORM public.fn_platform_log(p_tenant_id, 'charge_started', jsonb_build_object('charge', v_id, 'kind', p_kind, 'price', v_price));
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_start_charge(uuid, text, integer, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_start_charge(uuid, text, integer, text, uuid) TO authenticated;

-- An amount due for maintenance or development work.
CREATE OR REPLACE FUNCTION public.platform_set_maintenance_due(p_tenant_id uuid, p_amount numeric, p_note text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_amount IS NULL OR round(p_amount, 2) <= 0 THEN RAISE EXCEPTION 'Enter the amount due.'; END IF;
    IF length(btrim(COALESCE(p_note, ''))) < 3 THEN RAISE EXCEPTION 'Say what the charge is for.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND archived_at IS NULL) THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    INSERT INTO public.platform_charges (tenant_id, kind, price, note)
    VALUES (p_tenant_id, 'maintenance', round(p_amount, 2), btrim(p_note)) RETURNING id INTO v_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'maintenance_due', jsonb_build_object('charge', v_id, 'amount', round(p_amount, 2)));
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_maintenance_due(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_maintenance_due(uuid, numeric, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_cancel_charge(p_charge_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    UPDATE public.platform_charges SET status = 'cancelled', cancelled_at = now()
    WHERE id = p_charge_id AND status = 'open'
      AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = p_charge_id AND x.voided_at IS NULL);
    IF NOT FOUND THEN RAISE EXCEPTION 'That charge has payments or is already closed.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_cancel_charge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_cancel_charge(uuid) TO authenticated;

-- What the owner sees: what is due, what is paid, and the fixed total for the next payment.
CREATE OR REPLACE FUNCTION public.my_platform_charges(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) AND NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only the company owner can see this.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC) FROM (
            SELECT c.id, c.kind, c.units, c.module_key, c.billing_cycle, c.price, c.note, c.status, c.created_at,
                   COALESCE(p.paid, 0) AS paid,
                   GREATEST(c.price - COALESCE(p.paid, 0), 0) AS remaining,
                   CASE WHEN c.status = 'open' AND c.price - COALESCE(p.paid, 0) > 0 THEN jsonb_build_object(
                       'mpesa', jsonb_build_object('fee', public.fn_platform_fee('mpesa', c.price - COALESCE(p.paid, 0)),
                           'total', c.price - COALESCE(p.paid, 0) + public.fn_platform_fee('mpesa', c.price - COALESCE(p.paid, 0))),
                       'card', jsonb_build_object('fee', public.fn_platform_fee('card', c.price - COALESCE(p.paid, 0)),
                           'total', c.price - COALESCE(p.paid, 0) + public.fn_platform_fee('card', c.price - COALESCE(p.paid, 0)))) END AS quotes
            FROM public.platform_charges c
            LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM public.platform_payments
                               WHERE charge_id = c.id AND voided_at IS NULL) p ON true
            WHERE c.tenant_id = p_tenant_id AND (c.status IN ('open', 'paid') OR c.approved_at > now() - interval '30 days')
        ) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_charges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_charges(uuid) TO authenticated;

-- ── 7. Paystack attempts (service role: the edge functions) ──────────────────────────────────
-- One attempt asks for exactly what is still due, plus the fee.
CREATE OR REPLACE FUNCTION public.platform_start_attempt(p_charge_id uuid, p_channel text, p_phone text, p_reference text, p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    c public.platform_charges;
    v_paid numeric;
    v_due numeric;
    v_fee numeric;
    v_id uuid;
BEGIN
    SELECT * INTO c FROM public.platform_charges WHERE id = p_charge_id FOR UPDATE;
    IF NOT FOUND OR c.status <> 'open' THEN
        RAISE EXCEPTION 'That charge is not waiting for payment.';
    END IF;
    UPDATE public.platform_checkouts SET status = 'failed'
    WHERE charge_id = p_charge_id AND status = 'pending' AND created_at < now() - interval '20 minutes';
    IF EXISTS (SELECT 1 FROM public.platform_checkouts WHERE charge_id = p_charge_id AND status = 'pending') THEN
        RAISE EXCEPTION 'A payment is already waiting for this charge. Finish it on your phone, or try again in a few minutes.';
    END IF;
    SELECT COALESCE(sum(amount), 0) INTO v_paid FROM public.platform_payments WHERE charge_id = p_charge_id AND voided_at IS NULL;
    v_due := c.price - v_paid;
    IF v_due <= 0 THEN
        RAISE EXCEPTION 'This charge is already paid.';
    END IF;
    v_fee := public.fn_platform_fee(p_channel, v_due);
    INSERT INTO public.platform_checkouts (charge_id, channel, price_part, fee, amount, reference, phone, created_by)
    VALUES (p_charge_id, p_channel, v_due, v_fee, v_due + v_fee, p_reference, p_phone, p_user) RETURNING id INTO v_id;
    RETURN jsonb_build_object('checkout_id', v_id, 'tenant_id', c.tenant_id, 'price_part', v_due, 'fee', v_fee,
                              'amount', v_due + v_fee, 'kind', c.kind);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_attempt_failed(p_reference text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ UPDATE public.platform_checkouts SET status = 'failed' WHERE reference = p_reference AND status = 'pending' $$;
REVOKE ALL ON FUNCTION public.platform_attempt_failed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_attempt_failed(text) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_attempt_url(p_reference text, p_url text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ UPDATE public.platform_checkouts SET paystack_url = p_url WHERE reference = p_reference $$;
REVOKE ALL ON FUNCTION public.platform_attempt_url(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_attempt_url(text, text) TO service_role;

-- What the app polls while the owner is paying.
CREATE OR REPLACE FUNCTION public.my_platform_attempt(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_row jsonb; v_tenant uuid;
BEGIN
    SELECT jsonb_build_object('status', k.status, 'amount', k.amount, 'channel', k.channel, 'url', k.paystack_url), c.tenant_id
    INTO v_row, v_tenant
    FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id WHERE k.reference = p_reference;
    IF v_row IS NULL OR NOT public.fn_platform_is_owner(v_tenant) THEN
        RAISE EXCEPTION 'Unknown payment.';
    END IF;
    RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_attempt(text) TO authenticated;

-- ── 8. Settling a Paystack payment ───────────────────────────────────────────────────────────
-- Called by the webhook after it has checked the signature and re-verified with Paystack.
-- Safe to call twice for the same reference. A payment that doesn't match a charge (unknown
-- reference, different amount or currency) is still recorded, as Unlinked, so no money has no record.
CREATE OR REPLACE FUNCTION public.platform_settle_paystack(p_reference text, p_amount numeric, p_provider_fee numeric,
                                                           p_channel text, p_currency text, p_paystack_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    k public.platform_checkouts;
    c public.platform_charges;
    v_method text := CASE WHEN p_channel = 'mpesa' THEN 'M-Pesa' ELSE 'Card' END;
    v_note text;
    v_id uuid;
    v_days jsonb;
    v_covered boolean;
BEGIN
    p_amount := round(p_amount, 2);
    p_provider_fee := COALESCE(round(p_provider_fee, 2), 0);
    IF EXISTS (SELECT 1 FROM public.platform_payments WHERE method = v_method AND upper(reference) = upper(p_reference)) THEN
        RETURN jsonb_build_object('result', 'duplicate');
    END IF;
    SELECT * INTO k FROM public.platform_checkouts WHERE reference = p_reference FOR UPDATE;
    IF FOUND THEN
        SELECT * INTO c FROM public.platform_charges WHERE id = k.charge_id FOR UPDATE;
        IF p_currency IS DISTINCT FROM 'KES' THEN
            v_note := 'Paid in ' || COALESCE(p_currency, 'an unknown currency') || ', not KES.';
        ELSIF p_amount <> k.amount THEN
            v_note := 'Paid ' || p_amount || ' but the charge asked for ' || k.amount || '.';
        END IF;
    ELSE
        v_note := 'No charge found for this Paystack reference.';
    END IF;

    IF v_note IS NOT NULL OR c.status <> 'open' THEN
        IF v_note IS NULL THEN v_note := 'The charge was already closed when this payment arrived.'; END IF;
        INSERT INTO public.platform_payments (tenant_id, paid_on, amount, method, reference, provider, provider_fee, note,
                                              plan_code, billing_cycle)
        VALUES (NULL, public.fn_platform_today(), p_amount, v_method, p_reference, 'paystack', p_provider_fee,
                left(v_note || COALESCE(' Paystack id ' || p_paystack_id || '.', ''), 500), NULL, NULL)
        RETURNING id INTO v_id;
        IF k.id IS NOT NULL THEN
            UPDATE public.platform_checkouts SET status = 'paid', paid_at = now() WHERE id = k.id;
        END IF;
        RETURN jsonb_build_object('result', 'unlinked', 'payment', v_id);
    END IF;

    IF c.kind = 'subscription' THEN
        v_days := public.fn_platform_days_for(c.tenant_id, k.price_part);
    END IF;
    INSERT INTO public.platform_payments (tenant_id, charge_id, kind, paid_on, amount, fee_charged, provider_fee, method, reference,
                                          provider, plan_code, billing_cycle, days, module_key, note)
    VALUES (c.tenant_id, c.id, c.kind, public.fn_platform_today(), k.price_part, k.fee, p_provider_fee, v_method, p_reference,
            'paystack', CASE WHEN c.kind = 'subscription' THEN v_days->>'plan' END,
            CASE WHEN c.kind = 'subscription' THEN v_days->>'cycle' END,
            CASE WHEN c.kind = 'subscription' THEN (v_days->>'days')::integer END,
            c.module_key, left(COALESCE(c.note, '') || COALESCE(' Paystack id ' || p_paystack_id, ''), 500))
    RETURNING id INTO v_id;
    UPDATE public.platform_checkouts SET status = 'paid', paid_at = now() WHERE id = k.id;
    SELECT COALESCE(sum(amount), 0) >= c.price INTO v_covered FROM public.platform_payments WHERE charge_id = c.id AND voided_at IS NULL;
    IF v_covered THEN
        UPDATE public.platform_charges SET status = 'paid' WHERE id = c.id;
    END IF;
    PERFORM public.fn_platform_log(c.tenant_id, 'payment_received_online',
        jsonb_build_object('payment', v_id, 'amount', k.price_part, 'fee', k.fee, 'channel', p_channel, 'covered', v_covered));
    RETURN jsonb_build_object('result', 'recorded', 'payment', v_id, 'covered', v_covered);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_settle_paystack(text, numeric, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_settle_paystack(text, numeric, numeric, text, text, text) TO service_role;

-- ── 9. Approval, linking, lists ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.platform_approve_payment(p_payment_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    x public.platform_payments;
    c public.platform_charges;
    v_covered boolean;
    r public.module_requests;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO x FROM public.platform_payments WHERE id = p_payment_id FOR UPDATE;
    IF NOT FOUND OR x.voided_at IS NOT NULL OR x.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'That payment is not waiting for approval.';
    END IF;
    IF x.tenant_id IS NULL AND x.request_id IS NULL THEN
        RAISE EXCEPTION 'Link this payment to a company first.';
    END IF;
    IF x.charge_id IS NOT NULL THEN
        SELECT * INTO c FROM public.platform_charges WHERE id = x.charge_id FOR UPDATE;
        SELECT COALESCE(sum(amount), 0) >= c.price INTO v_covered FROM public.platform_payments WHERE charge_id = c.id AND voided_at IS NULL;
        IF NOT v_covered THEN
            RAISE EXCEPTION 'Not enough has been paid yet: the payments must add up to %.', c.price;
        END IF;
        UPDATE public.platform_payments SET approved_at = now(), approved_by = auth.uid()
        WHERE charge_id = c.id AND voided_at IS NULL AND approved_at IS NULL;
        UPDATE public.platform_charges SET status = 'approved', approved_at = now(), approved_by = auth.uid() WHERE id = c.id;
    ELSE
        UPDATE public.platform_payments SET approved_at = now(), approved_by = auth.uid() WHERE id = x.id;
    END IF;
    IF x.kind = 'subscription' AND x.tenant_id IS NOT NULL THEN
        PERFORM public.fn_platform_rechain(x.tenant_id);
    ELSIF x.kind = 'addon' AND c.module_request_id IS NOT NULL THEN
        SELECT * INTO r FROM public.module_requests WHERE id = c.module_request_id;
        IF r.status = 'pending' THEN
            PERFORM public.platform_decide_module_request(r.id, true, x.id, 'Paid online');
        END IF;
    END IF;
    PERFORM public.fn_platform_log(x.tenant_id, 'payment_approved',
        jsonb_build_object('payment', x.id, 'kind', x.kind, 'amount', x.amount, 'note', NULLIF(btrim(COALESCE(p_note, '')), '')));
    RETURN jsonb_build_object('paid_up_to', (SELECT current_period_end FROM public.tenant_subscriptions WHERE tenant_id = x.tenant_id));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_approve_payment(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_approve_payment(uuid, text) TO authenticated;

-- A payment that arrived with no company: say whose it is and what it is for.
CREATE OR REPLACE FUNCTION public.platform_link_payment(p_payment_id uuid, p_tenant_id uuid, p_kind text, p_charge_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    x public.platform_payments;
    v_days jsonb;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_kind NOT IN ('subscription', 'addon', 'maintenance') THEN RAISE EXCEPTION 'Choose what it was for.'; END IF;
    SELECT * INTO x FROM public.platform_payments WHERE id = p_payment_id FOR UPDATE;
    IF NOT FOUND OR x.voided_at IS NOT NULL OR x.tenant_id IS NOT NULL OR x.request_id IS NOT NULL THEN
        RAISE EXCEPTION 'That payment is not waiting to be linked.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND archived_at IS NULL) THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF p_charge_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.platform_charges WHERE id = p_charge_id AND tenant_id = p_tenant_id
                                               AND kind = p_kind AND status = 'open') THEN
        RAISE EXCEPTION 'That charge is not open for this company.';
    END IF;
    IF p_kind = 'subscription' THEN
        v_days := public.fn_platform_days_for(p_tenant_id, x.amount);
        UPDATE public.platform_payments SET tenant_id = p_tenant_id, kind = p_kind, charge_id = p_charge_id,
            plan_code = v_days->>'plan', billing_cycle = v_days->>'cycle', days = (v_days->>'days')::integer
        WHERE id = x.id;
    ELSE
        UPDATE public.platform_payments SET tenant_id = p_tenant_id, kind = p_kind, charge_id = p_charge_id WHERE id = x.id;
    END IF;
    IF p_charge_id IS NOT NULL AND COALESCE((SELECT sum(amount) FROM public.platform_payments
                                             WHERE charge_id = p_charge_id AND voided_at IS NULL), 0)
                                   >= (SELECT price FROM public.platform_charges WHERE id = p_charge_id) THEN
        UPDATE public.platform_charges SET status = 'paid' WHERE id = p_charge_id;
    END IF;
    PERFORM public.fn_platform_log(p_tenant_id, 'payment_linked', jsonb_build_object('payment', x.id, 'kind', p_kind));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_link_payment(uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_link_payment(uuid, uuid, text, uuid) TO authenticated;

-- Cash, bank or other money for an add-on or maintenance, recorded by an admin (approved on entry).
CREATE OR REPLACE FUNCTION public.platform_record_other_payment(p_row jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_tenant uuid := NULLIF(p_row->>'tenant_id', '')::uuid;
    v_kind text := p_row->>'kind';
    v_amount numeric := round((p_row->>'amount')::numeric, 2);
    v_method text := p_row->>'method';
    v_ref text := NULLIF(btrim(p_row->>'reference'), '');
    v_by text := NULLIF(btrim(p_row->>'received_by'), '');
    v_charge uuid := NULLIF(p_row->>'charge_id', '')::uuid;
    v_id uuid;
    c public.platform_charges;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF v_kind NOT IN ('addon', 'maintenance') THEN RAISE EXCEPTION 'Choose add-on or maintenance.'; END IF;
    IF v_tenant IS NULL OR v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Choose the company and enter the amount.'; END IF;
    IF v_method NOT IN ('M-Pesa', 'Airtel Money', 'Cash', 'Bank') THEN RAISE EXCEPTION 'Choose how they paid.'; END IF;
    IF v_method <> 'Cash' AND v_ref IS NULL THEN RAISE EXCEPTION 'Enter the payment code or bank reference.'; END IF;
    IF v_method = 'Cash' AND v_by IS NULL THEN RAISE EXCEPTION 'Enter who received the cash.'; END IF;
    IF v_ref IS NOT NULL AND EXISTS (SELECT 1 FROM public.platform_payments WHERE method = v_method
                                     AND upper(reference) = upper(v_ref) AND voided_at IS NULL) THEN
        RAISE EXCEPTION 'That payment code is already recorded.';
    END IF;
    IF v_charge IS NOT NULL THEN
        SELECT * INTO c FROM public.platform_charges WHERE id = v_charge AND tenant_id = v_tenant AND kind = v_kind AND status = 'open';
        IF NOT FOUND THEN RAISE EXCEPTION 'That charge is not open for this company.'; END IF;
    END IF;
    INSERT INTO public.platform_payments (tenant_id, charge_id, kind, paid_on, amount, method, reference, received_by, note,
                                          module_key, recorded_by)
    VALUES (v_tenant, v_charge, v_kind, COALESCE((p_row->>'paid_on')::date, public.fn_platform_today()), v_amount, v_method,
            v_ref, v_by, NULLIF(btrim(p_row->>'note'), ''), c.module_key, auth.uid())
    RETURNING id INTO v_id;
    IF v_charge IS NOT NULL AND (SELECT COALESCE(sum(amount), 0) FROM public.platform_payments
                                 WHERE charge_id = v_charge AND voided_at IS NULL) >= c.price THEN
        UPDATE public.platform_charges SET status = 'approved', approved_at = now(), approved_by = auth.uid() WHERE id = v_charge;
        IF v_kind = 'addon' AND c.module_request_id IS NOT NULL
           AND (SELECT status FROM public.module_requests WHERE id = c.module_request_id) = 'pending' THEN
            PERFORM public.platform_decide_module_request(c.module_request_id, true, v_id, 'Paid by hand');
        END IF;
    END IF;
    PERFORM public.fn_platform_log(v_tenant, 'payment_recorded', jsonb_build_object('payment', v_id, 'kind', v_kind, 'amount', v_amount, 'method', v_method));
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_record_other_payment(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_record_other_payment(jsonb) TO authenticated;

-- Console lists.
CREATE OR REPLACE FUNCTION public.platform_waiting()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at) FROM (
        SELECT p.id, p.created_at, p.kind, p.amount, p.fee_charged, p.method, p.reference, p.note, p.provider, p.tenant_id,
               t.name AS company, p.charge_id, c.price AS charge_price, c.status AS charge_status, c.module_key,
               COALESCE(c.price - (SELECT sum(amount) FROM public.platform_payments WHERE charge_id = c.id AND voided_at IS NULL), 0) AS charge_remaining,
               (p.tenant_id IS NULL AND p.request_id IS NULL) AS unlinked,
               round(extract(epoch FROM now() - p.created_at) / 3600, 1) AS hours_waiting
        FROM public.platform_payments p
        LEFT JOIN public.tenants t ON t.id = p.tenant_id
        LEFT JOIN public.platform_charges c ON c.id = p.charge_id
        WHERE p.approved_at IS NULL AND p.voided_at IS NULL) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_waiting() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_waiting() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_open_charges(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN public.my_platform_charges(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_open_charges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_open_charges(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_ledger()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN jsonb_build_object(
        'accounts', COALESCE((SELECT jsonb_agg(row_to_json(a) ORDER BY a.sort) FROM (
            SELECT pa.code, pa.name, pa.type, pa.sort, COALESCE(sum(l.debit), 0) AS debit, COALESCE(sum(l.credit), 0) AS credit,
                   CASE WHEN pa.type IN ('asset', 'expense') THEN COALESCE(sum(l.debit - l.credit), 0)
                        ELSE COALESCE(sum(l.credit - l.debit), 0) END AS balance
            FROM public.platform_accounts pa LEFT JOIN public.platform_journal_lines l ON l.account = pa.code
            GROUP BY pa.code, pa.name, pa.type, pa.sort) a), '[]'::jsonb),
        'recent', COALESCE((SELECT jsonb_agg(row_to_json(j) ORDER BY j.created_at DESC) FROM (
            SELECT jr.id, jr.entry, jr.memo, jr.posted_on, jr.created_at, jr.payment_id,
                   (SELECT jsonb_agg(jsonb_build_object('account', l.account, 'debit', l.debit, 'credit', l.credit))
                    FROM public.platform_journal_lines l WHERE l.journal_id = jr.id) AS lines
            FROM public.platform_journal jr ORDER BY jr.created_at DESC LIMIT 60) j), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_ledger() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_ledger() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_fee_rates_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((SELECT jsonb_agg(row_to_json(r) ORDER BY r.channel) FROM public.platform_fee_rates r), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_fee_rates_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_fee_rates_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_save_fee_rate(p_channel text, p_percent numeric, p_flat numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    UPDATE public.platform_fee_rates SET percent = p_percent, flat = round(COALESCE(p_flat, 0), 2), updated_at = now(), updated_by = auth.uid()
    WHERE channel = p_channel;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown channel.'; END IF;
    PERFORM public.fn_platform_log(NULL, 'fee_rate_saved', jsonb_build_object('channel', p_channel, 'percent', p_percent, 'flat', p_flat));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_save_fee_rate(text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_save_fee_rate(text, numeric, numeric) TO authenticated;

-- ── 10. Emails ───────────────────────────────────────────────────────────────────────────────
INSERT INTO public.email_kinds (kind, category, identity, purpose, label, description, trigger_text, recipient_text, mandatory, default_on,
                                attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort) VALUES
 ('subscription_payment_waiting', 'billing', 'platform', 'billing', 'Payment received, waiting for approval', 'Tells the company owner their payment arrived and is being checked.', 'An online payment arrives.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{amount,what}', 34),
 ('platform_payment_admin', 'billing', 'platform', 'billing', 'Payment to approve', 'Tells platform admins a payment arrived, what it was for, and what to do.', 'An online payment arrives.', 'Every platform admin', true, true, 'none', false, 0, 0, NULL, '{company,amount,what,hours,actions}', 35),
 ('platform_payment_reminder', 'billing', 'platform', 'billing', 'Payment still waiting', 'Reminds platform admins that a payment has waited 12 hours or more.', 'Every 12 hours until approved or rejected.', 'Every platform admin', true, true, 'none', false, 0, 0, NULL, '{company,amount,what,hours,actions}', 36)
ON CONFLICT (kind) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_emails()
RETURNS TABLE (user_id uuid, email text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT u.id, lower(COALESCE(NULLIF(trim(u.verified_email), ''), NULLIF(trim(u.email), ''), a.email)), u.name
    FROM public.platform_admins pa
    JOIN public.users u ON u.auth_user_id = pa.auth_user_id
    LEFT JOIN auth.users a ON a.id = pa.auth_user_id
$$;
REVOKE ALL ON FUNCTION public.fn_platform_admin_emails() FROM PUBLIC, anon, authenticated;

-- What a payment was for, in words (emails and the console).
CREATE OR REPLACE FUNCTION public.fn_platform_what(p public.platform_payments)
RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT CASE p.kind
        WHEN 'addon' THEN 'Add-on' || COALESCE(': ' || (SELECT m.name FROM public.plan_modules m WHERE m.key = p.module_key), '')
        WHEN 'maintenance' THEN 'Maintenance'
        ELSE 'Subscription' || COALESCE(' (' || (SELECT pl.name FROM public.plans pl WHERE pl.code = p.plan_code) || ')', '') END
$$;

-- Owner: confirmation; receipt once approved. Admins: heads-up with the actions to take.
CREATE OR REPLACE FUNCTION public.fn_email_platform_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner record;
    v_doc jsonb;
    v_what text := public.fn_platform_what(NEW);
BEGIN
    IF NEW.voided_at IS NOT NULL OR NEW.tenant_id IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(NEW.tenant_id);
    IF v_owner.email IS NULL THEN
        RETURN NULL;
    END IF;
    IF NEW.approved_at IS NULL THEN
        PERFORM public.fn_email_queue('subscription_payment_waiting', NULL, v_owner.email, v_owner.name,
            jsonb_build_object('amount', NEW.amount + NEW.fee_charged, 'what', v_what, 'platform', public.fn_email_platform()),
            'platform_payment_waiting:' || NEW.id, v_owner.user_id, NULL, 'platform_payment', NEW.id);
        RETURN NULL;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.approved_at IS NOT NULL THEN
        RETURN NULL;
    END IF;
    v_doc := public.fn_email_doc('subscription_receipt', NEW.id);
    IF v_doc IS NOT NULL THEN
        PERFORM public.fn_email_queue('subscription_payment_received', NULL, v_owner.email, v_owner.name,
            v_doc || jsonb_build_object('platform', public.fn_email_platform()),
            'platform_payment:' || NEW.id, v_owner.user_id, NULL, 'platform_payment', NEW.id);
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_platform_payment ON public.platform_payments;
CREATE TRIGGER trg_email_platform_payment AFTER INSERT OR UPDATE OF approved_at, tenant_id ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_platform_payment();

-- Tells every admin; unlinked and online payments only (an admin who typed one in knows).
CREATE OR REPLACE FUNCTION public.fn_platform_payment_admin_mail(p public.platform_payments, p_kind text, p_hours numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a record;
    v_company text := COALESCE((SELECT name FROM public.tenants WHERE id = p.tenant_id), 'Not linked to a company yet');
    v_actions jsonb;
    v_what text := public.fn_platform_what(p);
BEGIN
    IF p.tenant_id IS NULL THEN
        v_actions := jsonb_build_array('Link this payment to the company that paid, then approve it.');
    ELSIF p.charge_id IS NOT NULL AND (SELECT status FROM public.platform_charges WHERE id = p.charge_id) = 'open' THEN
        v_actions := jsonb_build_array('The charge is not fully paid yet. Wait for the rest, or record the balance by hand.');
    ELSE
        v_actions := jsonb_build_array('Check the money on Paystack, then approve it. Nothing is activated until you do.',
            CASE p.kind WHEN 'addon' THEN 'Approving also switches the add-on on for the branch.'
                        WHEN 'subscription' THEN 'Approving moves the company''s paid-up date.'
                        ELSE 'Approving marks the maintenance charge as paid.' END);
    END IF;
    -- The fee we added is a guess from the rates table; Paystack's real fee is the truth.
    IF p.provider = 'paystack' AND p.fee_charged > 0 AND abs(p.fee_charged - p.provider_fee) > 1 THEN
        v_actions := v_actions || to_jsonb('Paystack took ' || p.provider_fee || ' but we charged the customer ' || p.fee_charged
                                           || ' for the fee. Check the fee rates under Platform books.');
    END IF;
    FOR a IN SELECT * FROM public.fn_platform_admin_emails() WHERE email IS NOT NULL LOOP
        PERFORM public.fn_email_queue(p_kind, NULL, a.email, a.name,
            jsonb_build_object('company', v_company, 'amount', p.amount + p.fee_charged, 'what', v_what, 'method', p.method,
                               'reference', p.reference, 'hours', p_hours, 'actions', v_actions, 'paymentId', p.id,
                               'platform', public.fn_email_platform()),
            p_kind || ':' || p.id || ':' || a.user_id || ':' || COALESCE(to_char(now(), 'YYYYMMDDHH24MI'), ''),
            a.user_id, NULL, 'platform_payment', p.id);
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_payment_admin_mail(public.platform_payments, text, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_email_platform_payment_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.approved_at IS NULL AND NEW.voided_at IS NULL THEN
        PERFORM public.fn_platform_payment_admin_mail(NEW, 'platform_payment_admin', 0);
        UPDATE public.platform_payments SET last_reminded_at = now() WHERE id = NEW.id;
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_email_platform_payment_admin ON public.platform_payments;
CREATE TRIGGER trg_email_platform_payment_admin AFTER INSERT ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_platform_payment_admin();

-- Every 12 hours after arrival, until approved or voided.
CREATE OR REPLACE FUNCTION public.platform_remind_waiting()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    p public.platform_payments;
    n integer := 0;
BEGIN
    FOR p IN SELECT * FROM public.platform_payments
             WHERE approved_at IS NULL AND voided_at IS NULL
               AND created_at <= now() - interval '12 hours'
               AND COALESCE(last_reminded_at, created_at) <= now() - interval '12 hours'
    LOOP
        PERFORM public.fn_platform_payment_admin_mail(p, 'platform_payment_reminder',
            round(extract(epoch FROM now() - p.created_at) / 3600, 0));
        UPDATE public.platform_payments SET last_reminded_at = now() WHERE id = p.id;
        n := n + 1;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_remind_waiting() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_remind_waiting() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('platform-payment-reminders', '*/15 * * * *', $job$SELECT public.platform_remind_waiting()$job$);
    END IF;
END $$;

-- ── 11. Access ───────────────────────────────────────────────────────────────────────────────
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['platform_fee_rates', 'platform_charges', 'platform_checkouts', 'platform_accounts',
                             'platform_journal', 'platform_journal_lines'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('DROP POLICY IF EXISTS pol_%s_select ON public.%I', t, t);
        EXECUTE format('CREATE POLICY pol_%s_select ON public.%I FOR SELECT TO authenticated USING (public.is_platform_admin())', t, t);
        EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
        EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO service_role', t);
    END LOOP;
END $$;
