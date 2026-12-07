-- Checkout before business set-up, and one checkout for upgrades
-- (ADR: docs/superpowers/specs/2026-12-07-checkout-before-setup-design.md)
--
-- A new customer pays for the plan and add-ons first (Paystack: M-Pesa prompt, card, or wallet
-- through the card page), then fills in the business details. The price is worked out here, on
-- the server, every time the add-ons change, so the prompt Paystack sends is always for the
-- current total. A paid sign-up or upgrade is switched on at once: Paystack has verified the money,
-- and admins are told (and can void it). Renewals and maintenance still wait for approval.
--
--   platform_charges            + signup_request_id, addons, days, lines; kinds 'signup' and 'upgrade'
--   signup_requests             status 'checkout' (chosen, not paid); business name comes later
--   start_checkout              new company: price plan + add-ons + set-up + VAT for one period
--   start_upgrade_checkout      company owner: pro-rata to the paid-up date (or a full period)
--   platform_settle_paystack    settles the two new kinds and switches them on
--   platform_payment_problems   "Problem with a payment?": kept, and emailed to admins + a copy
--
-- Reverse: DROP the new functions and platform_payment_problems; the new columns can stay.

-- ── 1. Columns ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.platform_charges ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE public.platform_charges
    ADD COLUMN IF NOT EXISTS signup_request_id uuid REFERENCES public.signup_requests(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS addons text[],
    -- How many days of plan the charge buys (0 for a pro-rata upgrade: the paid-up date stays).
    ADD COLUMN IF NOT EXISTS days integer CHECK (days IS NULL OR days BETWEEN 0 AND 1100),
    -- What the price is made of, as the server worked it out: [{label, amount}].
    ADD COLUMN IF NOT EXISTS lines jsonb;
ALTER TABLE public.platform_charges DROP CONSTRAINT IF EXISTS platform_charges_kind_check;
ALTER TABLE public.platform_charges ADD CONSTRAINT platform_charges_kind_check
    CHECK (kind IN ('subscription', 'addon', 'maintenance', 'signup', 'upgrade'));
ALTER TABLE public.platform_charges DROP CONSTRAINT IF EXISTS platform_charges_target_check;
ALTER TABLE public.platform_charges ADD CONSTRAINT platform_charges_target_check
    CHECK (tenant_id IS NOT NULL OR (kind = 'signup' AND signup_request_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS idx_platform_charges_request ON public.platform_charges(signup_request_id) WHERE signup_request_id IS NOT NULL;

ALTER TABLE public.signup_requests ALTER COLUMN business_name DROP NOT NULL;
ALTER TABLE public.signup_requests DROP CONSTRAINT IF EXISTS signup_requests_status_check;
ALTER TABLE public.signup_requests ADD CONSTRAINT signup_requests_status_check
    CHECK (status IN ('checkout', 'pending', 'approved', 'rejected', 'used', 'cancelled'));

-- ── 2. Pricing ───────────────────────────────────────────────────────────────────────────────
-- One period of a plan with add-ons, plus the set-up fee (when asked) and VAT. Refuses anything
-- that can't be bought online: a plan or add-on without a list price, or an add-on the plan
-- can't take.
CREATE OR REPLACE FUNCTION public.fn_checkout_price(p_plan_code text, p_cycle text, p_addons text[], p_with_setup boolean)
RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
    p public.plans;
    v_vat numeric;
    v_addons text[] := ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(p_addons, '{}')) a ORDER BY 1);
    v_plan_price numeric;
    v_lines jsonb := '[]'::jsonb;
    v_sub numeric;
    v_setup numeric := 0;
    v_vat_amt numeric;
    m record;
BEGIN
    SELECT * INTO p FROM public.plans WHERE code = p_plan_code AND active;
    IF NOT FOUND OR p.kind <> 'subscription' THEN
        RAISE EXCEPTION 'That plan can''t be paid for online. Ask us.';
    END IF;
    IF p_cycle NOT IN ('monthly', 'annual') THEN
        RAISE EXCEPTION 'Choose monthly or yearly.';
    END IF;
    v_plan_price := CASE p_cycle WHEN 'annual' THEN p.annual_price ELSE p.monthly_price END;
    IF v_plan_price IS NULL OR v_plan_price <= 0 THEN
        RAISE EXCEPTION 'This plan has no price for that yet. Ask us.';
    END IF;
    IF cardinality(v_addons) > 0 AND NOT p.addons_allowed THEN
        RAISE EXCEPTION 'Add-ons can only be added to a paid plan.';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_addons) a
               WHERE a = ANY (p.modules) OR a NOT IN (SELECT key FROM public.plan_modules WHERE addable)) THEN
        RAISE EXCEPTION 'One of those add-ons can''t be added to this plan.';
    END IF;

    v_lines := v_lines || jsonb_build_object('label', p.name || CASE p_cycle WHEN 'annual' THEN ', 1 year' ELSE ', 1 month' END,
                                             'amount', round(v_plan_price, 2));
    v_sub := round(v_plan_price, 2);
    FOR m IN SELECT pm.name, CASE p_cycle WHEN 'annual' THEN pm.addon_annual_price ELSE pm.addon_monthly_price END AS price
             FROM public.plan_modules pm WHERE pm.key = ANY (v_addons) ORDER BY pm.name LOOP
        IF m.price IS NULL OR m.price <= 0 THEN
            RAISE EXCEPTION 'The % add-on has no price yet. Ask us.', m.name;
        END IF;
        v_lines := v_lines || jsonb_build_object('label', m.name || ' add-on', 'amount', round(m.price, 2));
        v_sub := v_sub + round(m.price, 2);
    END LOOP;
    IF p_with_setup AND COALESCE(p.setup_fee, 0) > 0 THEN
        v_setup := round(p.setup_fee, 2);
        v_lines := v_lines || jsonb_build_object('label', 'Set-up, once', 'amount', v_setup);
    END IF;
    SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
    v_vat_amt := round((v_sub + v_setup) * COALESCE(v_vat, 0) / 100, 2);
    IF v_vat_amt > 0 THEN
        v_lines := v_lines || jsonb_build_object('label', 'VAT ' || v_vat || '%', 'amount', v_vat_amt);
    END IF;
    -- A month buys 30 days and a year 365, as fn_platform_days_for works it out.
    RETURN jsonb_build_object('price', v_sub + v_setup + v_vat_amt, 'lines', v_lines, 'addons', to_jsonb(v_addons),
                              'days', CASE p_cycle WHEN 'annual' THEN 365 ELSE 30 END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checkout_price(text, text, text[], boolean) FROM PUBLIC, anon, authenticated;

-- ── 3. Who may pay a charge ──────────────────────────────────────────────────────────────────
-- The company owner, or (a sign-up) the person who started it.
CREATE OR REPLACE FUNCTION public.fn_platform_charge_owner_check(p_charge_id uuid, p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.platform_charges c
        LEFT JOIN public.signup_requests r ON r.id = c.signup_request_id
        WHERE c.id = p_charge_id
          AND (CASE WHEN c.tenant_id IS NOT NULL THEN public.fn_platform_owner_check(c.tenant_id, p_user)
                    ELSE r.auth_user_id = p_user END))
$$;
REVOKE ALL ON FUNCTION public.fn_platform_charge_owner_check(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_platform_charge_owner_check(uuid, uuid) TO service_role;

-- One charge as the app shows it: lines, what is paid, the total per way of paying, and the
-- payment still waiting (so a reopened screen carries on waiting for it).
CREATE OR REPLACE FUNCTION public.fn_platform_charge_view(p_charge_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'plan_code', c.plan_code, 'billing_cycle', c.billing_cycle, 'units', c.units,
        'module_key', c.module_key, 'addons', COALESCE(to_jsonb(c.addons), '[]'::jsonb), 'days', c.days,
        'lines', COALESCE(c.lines, '[]'::jsonb), 'price', c.price, 'note', c.note, 'status', c.status, 'created_at', c.created_at,
        'paid', COALESCE(p.paid, 0), 'remaining', GREATEST(c.price - COALESCE(p.paid, 0), 0),
        'quotes', CASE WHEN c.status = 'open' AND c.price - COALESCE(p.paid, 0) > 0 THEN jsonb_build_object(
            'mpesa', jsonb_build_object('fee', public.fn_platform_fee('mpesa', c.price - COALESCE(p.paid, 0)),
                'total', c.price - COALESCE(p.paid, 0) + public.fn_platform_fee('mpesa', c.price - COALESCE(p.paid, 0))),
            'card', jsonb_build_object('fee', public.fn_platform_fee('card', c.price - COALESCE(p.paid, 0)),
                'total', c.price - COALESCE(p.paid, 0) + public.fn_platform_fee('card', c.price - COALESCE(p.paid, 0)))) END,
        'pending', (SELECT jsonb_build_object('reference', k.reference, 'channel', k.channel, 'amount', k.amount,
                                              'url', k.paystack_url, 'created_at', k.created_at)
                    FROM public.platform_checkouts k
                    WHERE k.charge_id = c.id AND k.status = 'pending' AND k.created_at > now() - interval '20 minutes'
                    ORDER BY k.created_at DESC LIMIT 1))
    FROM public.platform_charges c
    LEFT JOIN LATERAL (SELECT sum(amount) AS paid FROM public.platform_payments
                       WHERE charge_id = c.id AND voided_at IS NULL) p ON true
    WHERE c.id = p_charge_id
$$;
REVOKE ALL ON FUNCTION public.fn_platform_charge_view(uuid) FROM PUBLIC, anon, authenticated;

-- A new open charge replaces the open ones before it that have no money on them. Refused while
-- a payment for one of them is still waiting (the phone may still have the prompt).
CREATE OR REPLACE FUNCTION public.fn_replace_open_charges(p_tenant_id uuid, p_request_id uuid, p_kind text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    UPDATE public.platform_checkouts k SET status = 'failed'
    FROM public.platform_charges c
    WHERE k.charge_id = c.id AND k.status = 'pending' AND k.created_at < now() - interval '20 minutes'
      AND c.kind = p_kind AND c.status = 'open'
      AND (c.tenant_id = p_tenant_id OR c.signup_request_id = p_request_id);
    IF EXISTS (SELECT 1 FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id
               WHERE k.status = 'pending' AND c.kind = p_kind AND c.status = 'open'
                 AND (c.tenant_id = p_tenant_id OR c.signup_request_id = p_request_id)) THEN
        RAISE EXCEPTION 'A payment is still waiting. Finish it on your phone, or cancel it first.' USING HINT = 'payment_waiting';
    END IF;
    UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
    WHERE c.kind = p_kind AND c.status = 'open'
      AND (c.tenant_id = p_tenant_id OR c.signup_request_id = p_request_id)
      AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_replace_open_charges(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- ── 4. Checkout for a new company ────────────────────────────────────────────────────────────
-- Called each time the plan, cycle or add-ons change. Returns the charge to pay.
CREATE OR REPLACE FUNCTION public.start_checkout(p_plan_code text, p_billing_cycle text, p_addons text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_req public.signup_requests;
    v_price jsonb;
    c public.platform_charges;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.account_email_verified(v_uid) THEN
        RAISE EXCEPTION 'Confirm your email address first.' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.signup_requests WHERE auth_user_id = v_uid AND kind = 'new' AND status = 'approved') THEN
        RAISE EXCEPTION 'Your plan is already paid. Set up your business now.' USING HINT = 'already_paid';
    END IF;
    IF EXISTS (SELECT 1 FROM public.signup_requests WHERE auth_user_id = v_uid AND kind = 'new' AND status = 'pending') THEN
        RAISE EXCEPTION 'You already have a request waiting for us. Cancel it first to pay online.';
    END IF;
    v_price := public.fn_checkout_price(p_plan_code, p_billing_cycle, p_addons, true);

    SELECT * INTO v_req FROM public.signup_requests
    WHERE auth_user_id = v_uid AND kind = 'new' AND status = 'checkout'
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;

    -- The same choice again: hand back the open charge as it is.
    IF FOUND THEN
        SELECT * INTO c FROM public.platform_charges
        WHERE signup_request_id = v_req.id AND kind = 'signup' AND status = 'open'
        ORDER BY created_at DESC LIMIT 1;
        IF FOUND AND c.plan_code = p_plan_code AND c.billing_cycle = p_billing_cycle
           AND c.addons = ARRAY(SELECT jsonb_array_elements_text(v_price->'addons')) AND c.price = (v_price->>'price')::numeric THEN
            RETURN public.fn_platform_charge_view(c.id);
        END IF;
        PERFORM public.fn_replace_open_charges(NULL, v_req.id, 'signup');
        UPDATE public.signup_requests SET plan_code = p_plan_code, billing_cycle = p_billing_cycle,
               addons = ARRAY(SELECT jsonb_array_elements_text(v_price->'addons')), updated_at = now()
        WHERE id = v_req.id;
    ELSE
        INSERT INTO public.signup_requests (auth_user_id, email, plan_code, billing_cycle, business_name, addons, status, kind)
        VALUES (v_uid, (SELECT email FROM auth.users WHERE id = v_uid), p_plan_code, p_billing_cycle, NULL,
                ARRAY(SELECT jsonb_array_elements_text(v_price->'addons')), 'checkout', 'new')
        RETURNING * INTO v_req;
    END IF;

    INSERT INTO public.platform_charges (tenant_id, signup_request_id, kind, plan_code, billing_cycle, units, addons, days, lines, price)
    VALUES (NULL, v_req.id, 'signup', p_plan_code, p_billing_cycle, 1, ARRAY(SELECT jsonb_array_elements_text(v_price->'addons')),
            (v_price->>'days')::integer, v_price->'lines', (v_price->>'price')::numeric)
    RETURNING * INTO c;
    RETURN public.fn_platform_charge_view(c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.start_checkout(text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_checkout(text, text, text[]) TO authenticated;

-- ── 5. Checkout for an upgrade ───────────────────────────────────────────────────────────────
-- Same cycle and paid up: the difference in daily rate for the days left (the paid-up date stays).
-- Trial, free, ended, or a switch between monthly and yearly: a full period, which moves the
-- paid-up date; the set-up fee only if the company has never paid for a plan.
-- Nothing to pay (a cheaper choice): {no_charge: true}, and the app sends it as a request instead.
CREATE OR REPLACE FUNCTION public.start_upgrade_checkout(p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_full jsonb;
    v_old_day numeric;
    v_new_day numeric;
    v_days_left integer;
    v_diff numeric;
    v_vat numeric;
    v_vat_amt numeric;
    v_lines jsonb;
    v_price numeric;
    v_days integer;
    v_plan_name text;
    v_paid_before boolean;
    c public.platform_charges;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can pay for the company.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF s.agreed_price IS NOT NULL THEN
        RAISE EXCEPTION 'Your price was agreed with us. Ask us to change your plan.';
    END IF;
    IF s.billing_cycle = 'one_time' THEN
        RAISE EXCEPTION 'Your plan is paid once. Ask us to change it.';
    END IF;
    v_paid_before := EXISTS (SELECT 1 FROM public.platform_payments WHERE tenant_id = p_tenant_id AND kind = 'subscription'
                                                                      AND voided_at IS NULL);
    v_full := public.fn_checkout_price(p_plan_code, p_billing_cycle, p_addons, NOT v_paid_before);

    IF s.billing_cycle = p_billing_cycle AND s.current_period_end > now() THEN
        v_old_day := (public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, NULL)->>'day')::numeric;
        v_new_day := (public.fn_platform_rate(p_plan_code, p_billing_cycle,
                                              ARRAY(SELECT jsonb_array_elements_text(v_full->'addons')), NULL)->>'day')::numeric;
        v_days_left := ceil(extract(epoch FROM s.current_period_end - now()) / 86400)::integer;
        v_diff := round((v_new_day - COALESCE(v_old_day, 0)) * v_days_left, 2);
        IF v_diff < 1 THEN
            RETURN jsonb_build_object('no_charge', true);
        END IF;
        SELECT name INTO v_plan_name FROM public.plans WHERE code = p_plan_code;
        v_lines := jsonb_build_array(jsonb_build_object(
            'label', CASE WHEN p_plan_code = s.plan_code THEN 'New add-ons' ELSE 'Move to ' || v_plan_name END
                     || ', ' || v_days_left || CASE WHEN v_days_left = 1 THEN ' day' ELSE ' days' END || ' to your paid-up date',
            'amount', v_diff));
        SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
        v_vat_amt := round(v_diff * v_vat / 100, 2);
        IF v_vat_amt > 0 THEN
            v_lines := v_lines || jsonb_build_object('label', 'VAT ' || v_vat || '%', 'amount', v_vat_amt);
        END IF;
        v_price := v_diff + v_vat_amt;
        v_days := 0;
    ELSE
        v_lines := v_full->'lines';
        v_price := (v_full->>'price')::numeric;
        v_days := (v_full->>'days')::integer;
    END IF;

    SELECT * INTO c FROM public.platform_charges
    WHERE tenant_id = p_tenant_id AND kind = 'upgrade' AND status = 'open' ORDER BY created_at DESC LIMIT 1;
    IF FOUND AND c.plan_code = p_plan_code AND c.billing_cycle = p_billing_cycle AND c.price = v_price
       AND c.addons = ARRAY(SELECT jsonb_array_elements_text(v_full->'addons')) THEN
        RETURN public.fn_platform_charge_view(c.id);
    END IF;
    PERFORM public.fn_replace_open_charges(p_tenant_id, NULL, 'upgrade');
    INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, addons, days, lines, price)
    VALUES (p_tenant_id, 'upgrade', p_plan_code, p_billing_cycle, ARRAY(SELECT jsonb_array_elements_text(v_full->'addons')),
            v_days, v_lines, v_price)
    RETURNING * INTO c;
    PERFORM public.fn_platform_log(p_tenant_id, 'charge_started', jsonb_build_object('charge', c.id, 'kind', 'upgrade', 'price', v_price));
    RETURN public.fn_platform_charge_view(c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.start_upgrade_checkout(uuid, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_upgrade_checkout(uuid, text, text, text[]) TO authenticated;

-- The owner's charges, now with lines and the waiting payment.
CREATE OR REPLACE FUNCTION public.my_platform_charges(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) AND NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only the company owner can see this.';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(public.fn_platform_charge_view(c.id) ORDER BY c.created_at DESC)
        FROM public.platform_charges c
        WHERE c.tenant_id = p_tenant_id AND (c.status IN ('open', 'paid') OR c.approved_at > now() - interval '30 days')), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_charges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_charges(uuid) TO authenticated;

-- What the app reads every couple of seconds while a payment is on the way: one row, no Paystack call.
CREATE OR REPLACE FUNCTION public.my_platform_attempt(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_row jsonb; v_charge uuid;
BEGIN
    SELECT jsonb_build_object('status', k.status, 'amount', k.amount, 'channel', k.channel, 'url', k.paystack_url,
                              'charge_status', c.status), c.id
    INTO v_row, v_charge
    FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id WHERE k.reference = p_reference;
    IF v_row IS NULL OR NOT public.fn_platform_charge_owner_check(v_charge, auth.uid()) THEN
        RAISE EXCEPTION 'Unknown payment.';
    END IF;
    RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_attempt(text) TO authenticated;

-- ── 6. Switching on what was paid ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_platform_apply_upgrade(c public.platform_charges)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE p public.plans;
BEGIN
    SELECT * INTO p FROM public.plans WHERE code = c.plan_code;
    UPDATE public.tenant_subscriptions SET
        plan_code = c.plan_code,
        billing_cycle = c.billing_cycle,
        status = CASE WHEN status = 'suspended' THEN 'suspended' ELSE 'active' END,
        -- Coming off a trial or free: owed from today, and this payment's days start today.
        current_period_end = CASE WHEN billing_cycle IN ('trial', 'manual') OR current_period_end IS NULL
                                  THEN now() ELSE current_period_end END,
        addons = ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(c.addons, '{}')) a WHERE NOT (a = ANY (p.modules)) ORDER BY 1),
        updated_at = now()
    WHERE tenant_id = c.tenant_id;
    PERFORM public.fn_platform_rechain(c.tenant_id);
    PERFORM public.fn_platform_log(c.tenant_id, 'upgrade_paid',
        jsonb_build_object('charge', c.id, 'plan', c.plan_code, 'cycle', c.billing_cycle, 'addons', c.addons));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_apply_upgrade(public.platform_charges) FROM PUBLIC, anon, authenticated;

-- The same as before, plus: a paid sign-up approves the request (the set-up page opens), and a
-- paid upgrade switches the plan and add-ons on. Both payments are approved on arrival.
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
    v_auto boolean;
    v_kind text;
    v_old_plan text;
    v_old_cycle text;
    v_req public.signup_requests;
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

    v_auto := c.kind IN ('signup', 'upgrade');
    IF c.kind = 'subscription' THEN
        v_days := public.fn_platform_days_for(c.tenant_id, k.price_part);
        v_kind := 'subscription';
    ELSIF c.kind = 'upgrade' THEN
        SELECT plan_code, billing_cycle INTO v_old_plan, v_old_cycle FROM public.tenant_subscriptions WHERE tenant_id = c.tenant_id;
        v_kind := CASE WHEN c.plan_code = v_old_plan AND c.billing_cycle = v_old_cycle AND c.days = 0 THEN 'addon' ELSE 'subscription' END;
    ELSIF c.kind = 'signup' THEN
        v_kind := 'subscription';
    ELSE
        v_kind := c.kind;
    END IF;

    INSERT INTO public.platform_payments (tenant_id, request_id, charge_id, kind, paid_on, amount, fee_charged, provider_fee, method,
                                          reference, provider, plan_code, billing_cycle, days, module_key, note, approved_at)
    VALUES (c.tenant_id, c.signup_request_id, c.id, v_kind, public.fn_platform_today(), k.price_part, k.fee, p_provider_fee,
            v_method, p_reference, 'paystack',
            CASE WHEN c.kind = 'subscription' THEN v_days->>'plan' WHEN v_kind = 'subscription' THEN c.plan_code END,
            CASE WHEN c.kind = 'subscription' THEN v_days->>'cycle' WHEN v_kind = 'subscription' THEN c.billing_cycle END,
            CASE WHEN c.kind = 'subscription' THEN (v_days->>'days')::integer WHEN v_kind = 'subscription' THEN c.days END,
            c.module_key,
            left(COALESCE(c.note, CASE c.kind WHEN 'signup' THEN 'New company, paid at sign-up.'
                                              WHEN 'upgrade' THEN 'Plan or add-ons changed online.' END, '')
                 || COALESCE(' Paystack id ' || p_paystack_id, ''), 500),
            CASE WHEN v_auto THEN now() END)
    RETURNING id INTO v_id;
    UPDATE public.platform_checkouts SET status = 'paid', paid_at = now() WHERE id = k.id;
    SELECT COALESCE(sum(amount), 0) >= c.price INTO v_covered FROM public.platform_payments WHERE charge_id = c.id AND voided_at IS NULL;

    IF v_covered AND v_auto THEN
        UPDATE public.platform_charges SET status = 'approved', approved_at = now() WHERE id = c.id;
        IF c.kind = 'signup' THEN
            SELECT * INTO v_req FROM public.signup_requests WHERE id = c.signup_request_id FOR UPDATE;
            -- Only one open request per person: a request still waiting for us gives way to the paid one.
            UPDATE public.signup_requests SET status = 'cancelled', updated_at = now()
            WHERE auth_user_id = v_req.auth_user_id AND kind = 'new' AND status = 'pending' AND id <> v_req.id;
            UPDATE public.signup_requests SET status = 'approved', plan_code = c.plan_code, billing_cycle = c.billing_cycle,
                   addons = COALESCE(c.addons, '{}'), decided_at = now(), decision_note = 'Paid online', updated_at = now()
            WHERE id = c.signup_request_id AND status IN ('checkout', 'pending');
        ELSE
            PERFORM public.fn_platform_apply_upgrade(c);
        END IF;
    ELSIF v_covered THEN
        UPDATE public.platform_charges SET status = 'paid' WHERE id = c.id;
    END IF;
    PERFORM public.fn_platform_log(c.tenant_id, 'payment_received_online',
        jsonb_build_object('payment', v_id, 'amount', k.price_part, 'fee', k.fee, 'channel', p_channel, 'covered', v_covered,
                           'kind', c.kind, 'request', c.signup_request_id));
    RETURN jsonb_build_object('result', 'recorded', 'payment', v_id, 'covered', v_covered, 'switched_on', v_covered AND v_auto);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_settle_paystack(text, numeric, numeric, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_settle_paystack(text, numeric, numeric, text, text, text) TO service_role;

-- ── 7. The new company's own form ────────────────────────────────────────────────────────────
-- Adds `checkout`: the plan chosen and not yet paid, with its charge, so the app reopens checkout.
CREATE OR REPLACE FUNCTION public.my_signup_state()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_email text;
    v_req jsonb;
    v_checkout jsonb;
    s public.platform_settings;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.platform_settings WHERE id;
    SELECT lower(trim(email)) INTO v_email FROM auth.users WHERE id = v_uid;
    SELECT to_jsonb(r) INTO v_req FROM (
        SELECT id, plan_code, billing_cycle, business_name, status, decision_note, payment_reference, created_at, decided_at
        FROM public.signup_requests
        WHERE auth_user_id = v_uid AND kind = 'new' AND status IN ('pending', 'approved', 'rejected')
        ORDER BY created_at DESC LIMIT 1) r;
    SELECT jsonb_build_object('request_id', r.id, 'plan_code', r.plan_code, 'billing_cycle', r.billing_cycle,
                              'addons', to_jsonb(r.addons),
                              'charge', (SELECT public.fn_platform_charge_view(c.id) FROM public.platform_charges c
                                         WHERE c.signup_request_id = r.id AND c.kind = 'signup' AND c.status = 'open'
                                         ORDER BY c.created_at DESC LIMIT 1))
    INTO v_checkout
    FROM public.signup_requests r
    WHERE r.auth_user_id = v_uid AND r.kind = 'new' AND r.status = 'checkout' AND r.created_at > now() - interval '30 days'
    ORDER BY r.created_at DESC LIMIT 1;
    RETURN jsonb_build_object(
        'email_verified', public.account_email_verified(v_uid),
        'owns_company', EXISTS (SELECT 1 FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                                WHERE u.auth_user_id = v_uid),
        'companies', (SELECT count(*) FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                      WHERE u.auth_user_id = v_uid AND t.archived_at IS NULL),
        'trial_enabled', s.trial_enabled,
        'trial_days', s.trial_days,
        'can_start_trial', public.fn_can_start_trial(v_uid),
        'request', v_req,
        'checkout', v_checkout,
        'is_platform_admin', public.is_platform_admin(v_uid),
        -- Invitations only once the email is proven to be theirs.
        'invites', CASE WHEN public.account_email_verified(v_uid) THEN COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', i.id, 'business_name', b.name, 'role', i.role,
                                                'expires_at', i.expires_at, 'supplier', i.supplier_id IS NOT NULL)
                             ORDER BY i.created_at DESC)
            FROM public.invitations i JOIN public.businesses b ON b.id = i.business_id
            WHERE lower(trim(i.email)) = v_email AND i.status = 'Pending' AND i.expires_at > now()
              AND b.deleted_at IS NULL), '[]'::jsonb) ELSE '[]'::jsonb END,
        'join_requests', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', j.id, 'business_name', b.name, 'status', j.status,
                                                'created_at', j.created_at) ORDER BY j.created_at DESC)
            FROM public.join_requests j JOIN public.businesses b ON b.id = j.business_id
            WHERE j.auth_user_id = v_uid
              AND (j.status = 'pending' OR (j.status = 'rejected' AND j.decided_at > now() - interval '14 days'))),
            '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.my_signup_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_signup_state() TO authenticated, service_role;

-- ── 8. Emails ────────────────────────────────────────────────────────────────────────────────
INSERT INTO public.email_kinds (kind, category, identity, purpose, label, description, trigger_text, recipient_text, mandatory, default_on,
                                attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort) VALUES
 ('platform_payment_auto', 'billing', 'platform', 'billing', 'Paid online and switched on', 'Tells platform admins a sign-up or upgrade was paid online and switched on at once.', 'A sign-up or upgrade payment arrives.', 'Every platform admin', true, true, 'none', false, 0, 0, NULL, '{company,amount,what,method,reference}', 37),
 ('platform_payment_problem', 'billing', 'platform', 'billing', 'Payment problem reported', 'A customer reported a problem with a payment to us.', 'Someone sends "Problem with a payment?".', 'Every platform admin', true, true, 'none', false, 0, 0, NULL, '{account,company,reference,amount,status,message,mpesa_text}', 38),
 ('payment_problem_received', 'billing', 'platform', 'billing', 'We got your payment problem', 'A copy of the payment problem the customer sent us.', 'Someone sends "Problem with a payment?".', 'The person who sent it', true, true, 'none', false, 0, 0, NULL, '{reference,message}', 39)
ON CONFLICT (kind) DO NOTHING;

-- Receipts: a sign-up payment gets its company later, so the receipt goes out when it does.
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
    IF TG_OP = 'UPDATE' AND OLD.approved_at IS NOT NULL AND OLD.tenant_id IS NOT NULL THEN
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

-- Admins hear about every online payment: to approve, or (sign-up, upgrade) already switched on.
CREATE OR REPLACE FUNCTION public.fn_email_platform_payment_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a record;
    v_company text;
BEGIN
    IF NEW.voided_at IS NOT NULL THEN
        RETURN NULL;
    END IF;
    IF NEW.approved_at IS NULL THEN
        PERFORM public.fn_platform_payment_admin_mail(NEW, 'platform_payment_admin', 0);
        UPDATE public.platform_payments SET last_reminded_at = now() WHERE id = NEW.id;
        RETURN NULL;
    END IF;
    IF NEW.provider <> 'paystack' THEN
        RETURN NULL;
    END IF;
    v_company := COALESCE((SELECT name FROM public.tenants WHERE id = NEW.tenant_id),
                          (SELECT 'New sign-up (' || COALESCE(email, 'no email') || ')' FROM public.signup_requests WHERE id = NEW.request_id),
                          'A company');
    FOR a IN SELECT * FROM public.fn_platform_admin_emails() WHERE email IS NOT NULL LOOP
        PERFORM public.fn_email_queue('platform_payment_auto', NULL, a.email, a.name,
            jsonb_build_object('company', v_company, 'amount', NEW.amount + NEW.fee_charged, 'what', public.fn_platform_what(NEW),
                               'method', NEW.method, 'reference', NEW.reference, 'paymentId', NEW.id,
                               'platform', public.fn_email_platform()),
            'platform_payment_auto:' || NEW.id || ':' || a.user_id, a.user_id, NULL, 'platform_payment', NEW.id);
    END LOOP;
    RETURN NULL;
END;
$$;

-- ── 9. "Problem with a payment?" ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.platform_payment_problems (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id uuid NOT NULL,
    email text,
    reference text CHECK (reference IS NULL OR length(reference) <= 60),
    checkout_id uuid REFERENCES public.platform_checkouts(id) ON DELETE SET NULL,
    tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL,
    message text NOT NULL CHECK (length(btrim(message)) BETWEEN 5 AND 2000),
    mpesa_text text CHECK (mpesa_text IS NULL OR length(mpesa_text) <= 1000),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_payment_problems_user ON public.platform_payment_problems(auth_user_id, created_at);
ALTER TABLE public.platform_payment_problems ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_platform_payment_problems_select ON public.platform_payment_problems;
CREATE POLICY pol_platform_payment_problems_select ON public.platform_payment_problems FOR SELECT TO authenticated
    USING (public.is_platform_admin());
REVOKE ALL ON public.platform_payment_problems FROM anon, authenticated;
GRANT SELECT ON public.platform_payment_problems TO authenticated;
GRANT SELECT, INSERT ON public.platform_payment_problems TO service_role;

-- The reference is linked only when the payment is the sender's own; otherwise it is kept as text.
CREATE OR REPLACE FUNCTION public.report_payment_problem(p_message text, p_reference text DEFAULT NULL, p_mpesa_text text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_email text;
    v_name text;
    k public.platform_checkouts;
    c public.platform_charges;
    v_ref text := NULLIF(upper(btrim(COALESCE(p_reference, ''))), '');
    v_company text;
    v_id uuid;
    a record;
    v_payload jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in.' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(COALESCE(p_message, ''))) < 5 THEN
        RAISE EXCEPTION 'Tell us what went wrong.';
    END IF;
    IF (SELECT count(*) FROM public.platform_payment_problems
        WHERE auth_user_id = v_uid AND created_at > now() - interval '1 hour') >= 5 THEN
        RAISE EXCEPTION 'You have sent several already. We will answer by email soon.';
    END IF;
    SELECT lower(email) INTO v_email FROM auth.users WHERE id = v_uid;
    SELECT name INTO v_name FROM public.users WHERE auth_user_id = v_uid;
    IF v_ref IS NOT NULL THEN
        SELECT * INTO k FROM public.platform_checkouts WHERE reference = v_ref;
        IF FOUND AND public.fn_platform_charge_owner_check(k.charge_id, v_uid) THEN
            SELECT * INTO c FROM public.platform_charges WHERE id = k.charge_id;
        ELSE
            k := NULL;
        END IF;
    END IF;
    -- A sign-up charge has no company; the company made from its request is the one.
    c.tenant_id := COALESCE(c.tenant_id, (SELECT tenant_id FROM public.signup_requests WHERE id = c.signup_request_id));
    v_company := COALESCE((SELECT name FROM public.tenants WHERE id = c.tenant_id),
                          CASE WHEN c.kind = 'signup' THEN 'New sign-up, no company yet' END,
                          (SELECT string_agg(t.name, ', ') FROM public.tenants t JOIN public.users u ON u.id = t.owner_user_id
                           WHERE u.auth_user_id = v_uid AND t.archived_at IS NULL),
                          'No company yet');
    INSERT INTO public.platform_payment_problems (auth_user_id, email, reference, checkout_id, tenant_id, message, mpesa_text)
    VALUES (v_uid, v_email, left(v_ref, 60), k.id, c.tenant_id, btrim(p_message), NULLIF(left(btrim(COALESCE(p_mpesa_text, '')), 1000), ''))
    RETURNING id INTO v_id;

    v_payload := jsonb_build_object(
        'account', COALESCE(v_name || ' (' || v_email || ')', v_email, 'Unknown'),
        'company', v_company,
        'reference', COALESCE(v_ref, 'Not given'),
        'amount', k.amount,
        'channel', k.channel,
        'status', CASE WHEN k.id IS NULL THEN CASE WHEN v_ref IS NULL THEN 'No reference given' ELSE 'Reference not found for this account' END
                       ELSE k.status || ' (charge ' || c.status || ')' END,
        'message', btrim(p_message),
        'mpesa_text', NULLIF(btrim(COALESCE(p_mpesa_text, '')), ''),
        'replyTo', v_email,
        'platform', public.fn_email_platform());
    FOR a IN SELECT * FROM public.fn_platform_admin_emails() WHERE email IS NOT NULL LOOP
        PERFORM public.fn_email_queue('platform_payment_problem', NULL, a.email, a.name, v_payload,
            'platform_payment_problem:' || v_id || ':' || a.user_id, a.user_id, NULL, 'platform_payment_problem', v_id);
    END LOOP;
    IF v_email IS NOT NULL THEN
        PERFORM public.fn_email_queue('payment_problem_received', NULL, v_email, v_name, v_payload,
            'payment_problem_received:' || v_id, NULL, NULL, 'platform_payment_problem', v_id);
    END IF;
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.report_payment_problem(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_payment_problem(text, text, text) TO authenticated;

-- Admins: the problems sent in, newest first.
CREATE OR REPLACE FUNCTION public.platform_payment_problems_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC) FROM (
        SELECT pp.id, pp.created_at, pp.email, pp.reference, pp.message, pp.mpesa_text, t.name AS company,
               k.amount, k.channel, k.status AS checkout_status
        FROM public.platform_payment_problems pp
        LEFT JOIN public.tenants t ON t.id = pp.tenant_id
        LEFT JOIN public.platform_checkouts k ON k.id = pp.checkout_id
        ORDER BY pp.created_at DESC LIMIT 200) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_payment_problems_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_payment_problems_list() TO authenticated;
