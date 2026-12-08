-- Create the company first, then pay for it
--
-- The owner chooses a plan, types the company details and taps Create. The company, its first
-- business, main branch and Owner membership are made at once, locked with the subscription
-- status 'awaiting_payment' (nothing can be changed, fn_block_when_read_only). The app opens on
-- the checkout for that company: add-ons can be ticked there (the server prices every change),
-- and the payment switches the company on the moment Paystack confirms it.
--
--   tenant_subscriptions.status  + 'awaiting_payment'
--   fn_tenant_plan                status 'awaiting_payment', not writable
--   fn_platform_attempt_window    how long one payment stays open: M-Pesa 15 min, card 30 min
--   create_company_for_checkout   plan + details -> locked company (or the one already waiting)
--   start_company_checkout        price the plan + add-ons for that company; returns the charge
--   fn_platform_activate_company  first payment in: plan, cycle, add-ons on, paid-up date set
--   platform_settle_paystack      sign-up charge on a company -> fn_platform_activate_company
--   platform_checkouts            the owner can read their own attempts, and Realtime sends them
--                                 (the checkout screen updates from the database, not a timer)
--   run_unpaid_company_cleanup    companies never paid for in 30 days are deleted (02:50 daily),
--                                 with emails on day 2, 15 and 30, and the unused sign-in goes too
--   fn_platform_rechain           paid late: the grace days worked come out of the new period
--
-- The pay-first path (start_checkout, 20261231013) stays for app versions that still use it.
-- Reverse: set awaiting companies to 'trial' or delete them, restore the status check without
-- 'awaiting_payment', re-run the 20261231012/13 and 20261121001 versions of the replaced functions,
-- drop the new functions, the policy pol_platform_checkouts_owner and the cron job, DELETE the
-- unpaid_company_* email_kinds, and re-run fn_email_company from 20261227001.

-- ── 1. The new status ────────────────────────────────────────────────────────────────────────
ALTER TABLE public.tenant_subscriptions DROP CONSTRAINT IF EXISTS tenant_subscriptions_status_check;
ALTER TABLE public.tenant_subscriptions ADD CONSTRAINT tenant_subscriptions_status_check
    CHECK (status IN ('trial', 'active', 'suspended', 'awaiting_payment'));

CREATE OR REPLACE FUNCTION public.fn_plan_read_only_message(p_status text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE p_status
        WHEN 'suspended' THEN 'This business is suspended. Contact support to continue.'
        WHEN 'awaiting_payment' THEN 'Pay for your plan to open this business.'
        ELSE 'This business is read-only until a plan is chosen. Your records are safe and can still be viewed and exported.'
    END;
$$;

-- ── 2. How long one payment stays open ───────────────────────────────────────────────────────
-- M-Pesa: the prompt, a retry and a slow confirmation. Card: Paystack's page, 3-D Secure, bank.
CREATE OR REPLACE FUNCTION public.fn_platform_attempt_window(p_channel text)
RETURNS interval
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT CASE p_channel WHEN 'mpesa' THEN interval '15 minutes' ELSE interval '30 minutes' END $$;
GRANT EXECUTE ON FUNCTION public.fn_platform_attempt_window(text) TO authenticated, service_role;

-- ── 3. Status, payment window and the checkout views ─────────────────────────────────────────
-- Status: trial (until trial_ends_at, then read_only), active (until current_period_end, then
-- grace for grace_days, then read_only for read_only_days, then suspended), suspended (by hand),
-- awaiting_payment (created, first payment not in yet: nothing can be changed; 20261231016).
CREATE OR REPLACE FUNCTION public.fn_tenant_plan(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    p public.plans;
    st public.platform_settings;
    c jsonb;
    v_key text;
    v_hit text;
    v_status text;
    v_mod text[];
    v_addons text[];
    v_cap integer;
    r jsonb;
BEGIN
    IF p_tenant_id IS NULL THEN
        RETURN NULL;
    END IF;
    v_key := 'isms_tp.t' || md5(p_tenant_id::text || '|' || public.fn_perm_cache_gen());
    v_hit := current_setting(v_key, true);
    IF v_hit IS NOT NULL AND v_hit <> '' THEN
        RETURN v_hit::jsonb;
    END IF;

    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT * INTO p FROM public.plans WHERE code = s.plan_code;
    SELECT * INTO st FROM public.platform_settings WHERE id;
    c := COALESCE(s.custom_limits, '{}'::jsonb);

    IF s.status = 'suspended' THEN
        v_status := 'suspended';
    ELSIF s.status = 'awaiting_payment' THEN
        v_status := 'awaiting_payment';
    ELSIF s.status = 'trial' THEN
        v_status := CASE WHEN s.trial_ends_at IS NULL OR now() < s.trial_ends_at THEN 'trial' ELSE 'read_only' END;
    ELSIF s.current_period_end IS NULL OR now() <= s.current_period_end THEN
        v_status := 'active';
    ELSIF now() <= s.current_period_end + make_interval(days => COALESCE(st.grace_days, 7)) THEN
        v_status := 'grace';
    ELSIF now() <= s.current_period_end + make_interval(days => COALESCE(st.grace_days, 7) + COALESCE(st.read_only_days, 30)) THEN
        v_status := 'read_only';
    ELSE
        v_status := 'suspended';
    END IF;

    v_addons := CASE WHEN p.addons_allowed
                     THEN ARRAY(SELECT a FROM unnest(s.addons) a
                                WHERE a IN (SELECT m.key FROM public.plan_modules m WHERE m.addable))
                     ELSE ARRAY[]::text[] END;
    v_mod := ARRAY(
        SELECT DISTINCT x FROM (
            SELECT unnest(p.modules) AS x
            UNION ALL SELECT unnest(v_addons)
            UNION ALL SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(c->'modules') = 'array' THEN c->'modules' ELSE '[]'::jsonb END)
        ) m WHERE x IN (SELECT key FROM public.plan_modules)
        ORDER BY x);

    v_cap := COALESCE((c->>'ai_daily_cap')::integer,
                      CASE WHEN 'ai' = ANY (v_addons) AND p.ai_addon_daily_cap > 0 THEN p.ai_addon_daily_cap
                           ELSE p.ai_daily_cap END);

    r := jsonb_build_object(
        'tenant_id', p_tenant_id,
        'plan', p.code,
        'plan_name', p.name,
        'kind', p.kind,
        'status', v_status,
        'writable', v_status IN ('trial', 'active', 'grace'),
        'billing_cycle', s.billing_cycle,
        'trial_ends_at', s.trial_ends_at,
        'period_end', s.current_period_end,
        'unpaid_delete_on', CASE WHEN v_status = 'awaiting_payment'
                                 THEN public.fn_unpaid_delete_on((SELECT x.created_at FROM public.tenants x WHERE x.id = p_tenant_id)) END,
        'max_branches', COALESCE((c->>'max_branches')::integer, p.max_branches),
        'max_staff', COALESCE((c->>'max_staff')::integer, p.max_staff),
        'storage_mb', COALESCE((c->>'storage_mb')::integer, p.storage_mb),
        'ai_daily_cap', v_cap,
        'modules', to_jsonb(v_mod),
        'addons', to_jsonb(v_addons),
        'own_ai_key', p.own_ai_key,
        'powered_by', p.show_powered_by AND NOT ('own_domain' = ANY (v_mod)));
    PERFORM set_config(v_key, r::text, true);
    RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_tenant_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_tenant_plan(uuid) TO service_role;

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
    WHERE charge_id = p_charge_id AND status = 'pending' AND created_at + public.fn_platform_attempt_window(channel) < now();
    IF EXISTS (SELECT 1 FROM public.platform_checkouts WHERE charge_id = p_charge_id AND status = 'pending') THEN
        RAISE EXCEPTION 'A payment is already waiting for this charge. Finish it, or cancel it first.';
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
                              'amount', v_due + v_fee, 'kind', c.kind,
                              'expires_at', now() + public.fn_platform_attempt_window(p_channel));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid) TO service_role;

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
                                              'url', k.paystack_url, 'created_at', k.created_at,
                                              'expires_at', k.created_at + public.fn_platform_attempt_window(k.channel))
                    FROM public.platform_checkouts k
                    WHERE k.charge_id = c.id AND k.status = 'pending' AND k.created_at + public.fn_platform_attempt_window(k.channel) > now()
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
    WHERE k.charge_id = c.id AND k.status = 'pending' AND k.created_at + public.fn_platform_attempt_window(k.channel) < now()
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

-- One payment attempt as the app shows it: read when the screen opens or comes back, and after a
-- Realtime change. No Paystack call.
CREATE OR REPLACE FUNCTION public.my_platform_attempt(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_row jsonb; v_charge uuid;
BEGIN
    SELECT jsonb_build_object('status', k.status, 'amount', k.amount, 'channel', k.channel, 'url', k.paystack_url,
                              'created_at', k.created_at, 'expires_at', k.created_at + public.fn_platform_attempt_window(k.channel),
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

-- ── 4. Create the company, locked until paid ─────────────────────────────────────────────────
-- Returns {tenant_id, business_id, existing}. One company waiting for payment per person: asking
-- again hands back the one already waiting (its name is not changed).
CREATE OR REPLACE FUNCTION public.create_company_for_checkout(
    p_plan_code text, p_billing_cycle text, p_addons text[],
    p_name text, p_type text, p_country text, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_user uuid;
    v_tenant uuid;
    v_business uuid;
    v_price jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.account_email_verified(v_uid) THEN
        RAISE EXCEPTION 'Please verify your email before creating a business.' USING ERRCODE = '42501';
    END IF;
    IF length(btrim(COALESCE(p_name, ''))) < 2 THEN
        RAISE EXCEPTION 'Enter the business name.';
    END IF;
    IF length(btrim(COALESCE(p_type, ''))) < 2 THEN
        RAISE EXCEPTION 'Type what kind of business it is.';
    END IF;
    SELECT id INTO v_user FROM public.users WHERE auth_user_id = v_uid;
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'User profile not found. Please complete signup first.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('create_company_for_checkout:' || v_uid));

    SELECT t.id INTO v_tenant FROM public.tenants t JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
    WHERE t.owner_user_id = v_user AND t.archived_at IS NULL AND s.status = 'awaiting_payment'
    ORDER BY t.created_at DESC LIMIT 1;
    IF v_tenant IS NOT NULL THEN
        SELECT id INTO v_business FROM public.businesses WHERE tenant_id = v_tenant AND deleted_at IS NULL
        ORDER BY created_at LIMIT 1;
        RETURN jsonb_build_object('tenant_id', v_tenant, 'business_id', v_business, 'existing', true);
    END IF;

    -- Refuses a plan or add-on that can't be bought online, before anything is made.
    v_price := public.fn_checkout_price(p_plan_code, p_billing_cycle, p_addons, true);

    INSERT INTO public.tenants (name, owner_user_id) VALUES (btrim(p_name), v_user) RETURNING id INTO v_tenant;
    -- The first business, main branch, Owner membership and staff record, as every company gets.
    -- Made while the new company still has the default status, so the read-only block lets it in.
    v_business := public.create_business_with_owner(
        btrim(p_name), btrim(p_type), p_country, p_currency, '', btrim(p_name) || ' branch',
        COALESCE(NULLIF(btrim(p_country), ''), 'Kenya') || ' Outlet', NULL, false, v_tenant);

    UPDATE public.tenant_subscriptions SET
        plan_code = p_plan_code,
        status = 'awaiting_payment',
        billing_cycle = p_billing_cycle,
        trial_ends_at = NULL,
        current_period_end = NULL,
        addons = ARRAY(SELECT jsonb_array_elements_text(v_price->'addons')),
        note = 'Waiting for the first payment',
        updated_at = now(), updated_by = v_uid
    WHERE tenant_id = v_tenant;
    PERFORM public.fn_platform_log(v_tenant, 'company_created',
        jsonb_build_object('plan', p_plan_code, 'cycle', p_billing_cycle, 'awaiting_payment', true));
    RETURN jsonb_build_object('tenant_id', v_tenant, 'business_id', v_business, 'existing', false);
END;
$$;
REVOKE ALL ON FUNCTION public.create_company_for_checkout(text, text, text[], text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_company_for_checkout(text, text, text[], text, text, text, text) TO authenticated;

-- ── 5. The checkout for that company ─────────────────────────────────────────────────────────
-- Called when the checkout opens and each time the plan, cycle or add-ons change. The choice is
-- kept on the company, so a reopened checkout shows it again.
CREATE OR REPLACE FUNCTION public.start_company_checkout(p_tenant_id uuid, p_plan_code text, p_billing_cycle text,
                                                         p_addons text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_price jsonb;
    v_addons text[];
    c public.platform_charges;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can pay for the company.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF s.status <> 'awaiting_payment' THEN
        RAISE EXCEPTION 'This company is already paid for.' USING HINT = 'already_paid';
    END IF;
    v_price := public.fn_checkout_price(p_plan_code, p_billing_cycle, p_addons, true);
    v_addons := ARRAY(SELECT jsonb_array_elements_text(v_price->'addons'));

    SELECT * INTO c FROM public.platform_charges
    WHERE tenant_id = p_tenant_id AND kind = 'signup' AND status = 'open' ORDER BY created_at DESC LIMIT 1;
    IF FOUND AND c.plan_code = p_plan_code AND c.billing_cycle = p_billing_cycle AND c.addons = v_addons
       AND c.price = (v_price->>'price')::numeric THEN
        RETURN public.fn_platform_charge_view(c.id);
    END IF;
    PERFORM public.fn_replace_open_charges(p_tenant_id, NULL, 'signup');
    INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, units, addons, days, lines, price)
    VALUES (p_tenant_id, 'signup', p_plan_code, p_billing_cycle, 1, v_addons, (v_price->>'days')::integer,
            v_price->'lines', (v_price->>'price')::numeric)
    RETURNING * INTO c;
    UPDATE public.tenant_subscriptions SET plan_code = p_plan_code, billing_cycle = p_billing_cycle, addons = v_addons,
           updated_at = now(), updated_by = auth.uid()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'charge_started',
        jsonb_build_object('charge', c.id, 'kind', 'signup', 'price', c.price));
    RETURN public.fn_platform_charge_view(c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.start_company_checkout(uuid, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_company_checkout(uuid, text, text, text[]) TO authenticated;

-- ── 6. First payment in: switch the company on ───────────────────────────────────────────────
-- The payment row (kind subscription, the charge's days, approved) is already in; rechain turns
-- it into the paid-up date, counted from today.
CREATE OR REPLACE FUNCTION public.fn_platform_activate_company(c public.platform_charges)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE p public.plans;
BEGIN
    SELECT * INTO p FROM public.plans WHERE code = c.plan_code;
    UPDATE public.tenant_subscriptions SET
        plan_code = c.plan_code,
        billing_cycle = c.billing_cycle,
        status = 'active',
        trial_ends_at = NULL,
        current_period_end = now(),
        addons = ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(c.addons, '{}')) a WHERE NOT (a = ANY (p.modules)) ORDER BY 1),
        note = NULL,
        updated_at = now()
    WHERE tenant_id = c.tenant_id AND status = 'awaiting_payment';
    PERFORM public.fn_platform_rechain(c.tenant_id);
    PERFORM public.fn_platform_log(c.tenant_id, 'company_paid',
        jsonb_build_object('charge', c.id, 'plan', c.plan_code, 'cycle', c.billing_cycle, 'addons', c.addons));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_activate_company(public.platform_charges) FROM PUBLIC, anon, authenticated;

-- ── 7. Settling a payment ────────────────────────────────────────────────────────────────────
-- As in 20261231013, plus: a sign-up charge on a company that already exists (created, waiting for
-- its first payment) switches that company on. Both new kinds are approved on arrival.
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
        IF c.kind = 'signup' AND c.tenant_id IS NOT NULL THEN
            PERFORM public.fn_platform_activate_company(c);
        ELSIF c.kind = 'signup' THEN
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

-- ── 8. The checkout screen follows the database ──────────────────────────────────────────────
-- The owner reads their own payment attempts, and Realtime sends each change to the open
-- checkout (paid, failed), so the screen moves the moment the money is recorded.
CREATE OR REPLACE FUNCTION public.fn_platform_my_charge(p_charge_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT auth.uid() IS NOT NULL AND public.fn_platform_charge_owner_check(p_charge_id, auth.uid()) $$;
REVOKE ALL ON FUNCTION public.fn_platform_my_charge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_platform_my_charge(uuid) TO authenticated;

DROP POLICY IF EXISTS pol_platform_checkouts_owner ON public.platform_checkouts;
CREATE POLICY pol_platform_checkouts_owner ON public.platform_checkouts FOR SELECT TO authenticated
    USING (public.fn_platform_my_charge(charge_id));
GRANT SELECT ON public.platform_checkouts TO authenticated;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'platform_checkouts') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.platform_checkouts;
    END IF;
END $$;

-- ── 9. Companies never paid for (owner, 2026-12-08) ─────────────────────────────────────────
-- A company still waiting for its first payment is kept 30 days from the day it was created
-- (Nairobi date). The owner is emailed on day 2 and day 15 (how many days are left; pay to keep
-- it), on day 30 (the last day) and once it is deleted. The night after day 30 it is deleted
-- like any company (fn_purge_company), so the name is free again, and the owner's sign-in goes
-- with it unless it is still used (fn_remove_unused_login). Money already on the company, or a
-- payment still open, keeps it. One that fails is logged and tried the next night.
CREATE OR REPLACE FUNCTION public.fn_unpaid_delete_on(p_created timestamptz)
RETURNS date
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT (p_created AT TIME ZONE 'Africa/Nairobi')::date + 30 $$;
GRANT EXECUTE ON FUNCTION public.fn_unpaid_delete_on(timestamptz) TO authenticated, service_role;

INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('unpaid_company_reminder', 'billing', 'platform', 'billing', 'Unpaid company reminder', 'A company created and not paid for yet: days left before it and the sign-in are deleted, and how to pay.', 'Day 2 and day 15 after the company was created, still not paid.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{company,plan,amount,delete_on,days_left}', 40),
 ('unpaid_company_last_day', 'billing', 'platform', 'billing', 'Unpaid company: last day', 'Today is the last day to pay before the company and the sign-in are deleted.', 'Day 30 after the company was created, still not paid.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{company,plan,amount,delete_on,days_left}', 41),
 ('unpaid_company_deleted', 'billing', 'platform', 'billing', 'Unpaid company deleted', 'The company was never paid for and has been deleted, and whether the sign-in went too.', 'The night after day 30, still not paid.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{company,deleted_on,login_note}', 42)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- 20261227001's company email, except that the plain "company deleted" email is skipped while an
-- unpaid company is deleted (unpaid_company_deleted says it, with the sign-in).
CREATE OR REPLACE FUNCTION public.fn_email_company(t public.tenants, p_kind text, p_tag text, p_at timestamptz,
    p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner record;
    v_morning timestamptz := ((now() AT TIME ZONE 'Africa/Nairobi')::date + time '08:00') AT TIME ZONE 'Africa/Nairobi';
BEGIN
    IF p_kind = 'company_deleted' AND current_setting('isms.unpaid_purge', true) = 'on' THEN
        RETURN;
    END IF;
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(t.id);
    IF v_owner.email IS NULL THEN
        RETURN;
    END IF;
    PERFORM public.fn_email_queue(p_kind, NULL, v_owner.email, v_owner.name,
        jsonb_build_object('platform', public.fn_email_platform(), 'reason', t.archive_reason,
            'deleteOn', t.purge_after, 'deletedAt', p_at,
            'daysLeft', (t.purge_after AT TIME ZONE 'Africa/Nairobi')::date - (now() AT TIME ZONE 'Africa/Nairobi')::date)
            || COALESCE(p_extra, '{}'::jsonb),
        'tenant:' || t.id || ':' || p_tag || ':' || floor(extract(epoch FROM t.archived_at))::bigint,
        v_owner.user_id, NULL, 'tenant', t.id,
        CASE WHEN p_kind IN ('company_deletion_reminder', 'company_deleted') AND v_morning > now() THEN v_morning END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_company(public.tenants, text, text, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_company(public.tenants, text, text, timestamptz, jsonb) TO service_role;

-- One countdown email about an unpaid company: what the open checkout costs and the delete day.
-- Sent at 08:00 Nairobi time, once per step (the dedupe key carries the step).
CREATE OR REPLACE FUNCTION public.fn_email_unpaid_company(p_tenant_id uuid, p_kind text, p_tag text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    t public.tenants;
    v_owner record;
    v_plan text;
    v_amount numeric;
    v_delete date;
    v_morning timestamptz := ((now() AT TIME ZONE 'Africa/Nairobi')::date + time '08:00') AT TIME ZONE 'Africa/Nairobi';
BEGIN
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id;
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(p_tenant_id);
    IF NOT FOUND OR v_owner.email IS NULL THEN
        RETURN;
    END IF;
    SELECT p.name, c.price INTO v_plan, v_amount
    FROM public.platform_charges c LEFT JOIN public.plans p ON p.code = c.plan_code
    WHERE c.tenant_id = p_tenant_id AND c.status = 'open'
    ORDER BY c.created_at DESC LIMIT 1;
    IF v_plan IS NULL THEN
        -- The checkout was never opened: the price of the plan chosen at Create.
        SELECT p.name, (public.fn_checkout_price(s.plan_code, s.billing_cycle, s.addons, true)->>'price')::numeric
        INTO v_plan, v_amount
        FROM public.tenant_subscriptions s JOIN public.plans p ON p.code = s.plan_code
        WHERE s.tenant_id = p_tenant_id;
    END IF;
    v_delete := public.fn_unpaid_delete_on(t.created_at);
    PERFORM public.fn_email_queue(p_kind, NULL, v_owner.email, v_owner.name,
        jsonb_build_object('platform', public.fn_email_platform(), 'company', t.name, 'planName', v_plan,
            'amount', v_amount, 'deleteOn', v_delete,
            'daysLeft', v_delete - (now() AT TIME ZONE 'Africa/Nairobi')::date),
        'tenant:' || t.id || ':unpaid:' || p_tag,
        v_owner.user_id, NULL, 'tenant', t.id,
        CASE WHEN v_morning > now() THEN v_morning END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_unpaid_company(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_unpaid_company(uuid, text, text) TO service_role;

-- Deletes a sign-in nobody uses any more: no branch, no company it owns, no supplier or shop
-- account, not a platform admin or the system creator. True when it was deleted. A row that still
-- points at the user (a record kept for the law) keeps the sign-in instead of failing.
CREATE OR REPLACE FUNCTION public.fn_remove_unused_login(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_auth uuid;
BEGIN
    SELECT auth_user_id INTO v_auth FROM public.users WHERE id = p_user_id;
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    IF v_auth IS NOT NULL AND (public.is_system_creator(v_auth) OR public.is_platform_admin(v_auth)) THEN
        RETURN false;
    END IF;
    IF EXISTS (SELECT 1 FROM public.business_memberships WHERE user_id = p_user_id)
       OR EXISTS (SELECT 1 FROM public.tenants WHERE owner_user_id = p_user_id AND purged_at IS NULL)
       OR EXISTS (SELECT 1 FROM public.supplier_accounts WHERE user_id = p_user_id)
       OR (v_auth IS NOT NULL AND EXISTS (SELECT 1 FROM public.customer_accounts WHERE id = v_auth)) THEN
        RETURN false;
    END IF;
    BEGIN
        -- trg_on_public_user_deleted removes the auth.users row too.
        DELETE FROM public.users WHERE id = p_user_id;
        IF v_auth IS NOT NULL THEN
            DELETE FROM auth.users WHERE id = v_auth;
        END IF;
    EXCEPTION WHEN foreign_key_violation THEN
        RETURN false;
    END;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_remove_unused_login(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_remove_unused_login(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.run_unpaid_company_cleanup()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    r record;
    n integer := 0;
    v_today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
    v_day integer;
    v_owner record;
    v_login boolean;
BEGIN
    FOR r IN SELECT t.id, t.name, t.created_at, t.owner_user_id
             FROM public.tenants t JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
             WHERE s.status = 'awaiting_payment' AND t.archived_at IS NULL
    LOOP
        -- The countdown emails. An email problem never stops the deletes.
        v_day := v_today - (r.created_at AT TIME ZONE 'Africa/Nairobi')::date;
        BEGIN
            IF v_day IN (2, 15) THEN
                PERFORM public.fn_email_unpaid_company(r.id, 'unpaid_company_reminder', 'day' || v_day);
            ELSIF v_day = 30 THEN
                PERFORM public.fn_email_unpaid_company(r.id, 'unpaid_company_last_day', 'last_day');
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'unpaid company email %: %', r.id, SQLERRM;
        END;

        CONTINUE WHEN v_today <= public.fn_unpaid_delete_on(r.created_at);
        CONTINUE WHEN EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.tenant_id = r.id AND x.voided_at IS NULL);
        CONTINUE WHEN EXISTS (SELECT 1 FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id
                              WHERE c.tenant_id = r.id AND k.status = 'pending');
        BEGIN
            SELECT * INTO v_owner FROM public.fn_email_tenant_owner(r.id);
            UPDATE public.tenants SET archived_at = now(), purge_after = now(), archive_reason = 'Not paid for within 30 days',
                   archived_prev_status = 'awaiting_payment'
            WHERE id = r.id;
            UPDATE public.platform_charges SET status = 'cancelled', cancelled_at = now()
            WHERE tenant_id = r.id AND status = 'open';
            PERFORM set_config('isms.unpaid_purge', 'on', true);
            PERFORM public.fn_purge_company(r.id);
            PERFORM set_config('isms.unpaid_purge', '', true);
            v_login := r.owner_user_id IS NOT NULL AND public.fn_remove_unused_login(r.owner_user_id);
            IF v_owner.email IS NOT NULL THEN
                PERFORM public.fn_email_queue('unpaid_company_deleted', NULL, v_owner.email, v_owner.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'company', r.name,
                        'deletedAt', now(), 'loginDeleted', v_login),
                    'tenant:' || r.id || ':unpaid:deleted',
                    CASE WHEN v_login THEN NULL ELSE v_owner.user_id END, NULL, 'tenant', r.id);
            END IF;
            PERFORM public.fn_platform_log(r.id, 'unpaid_company_deleted',
                jsonb_build_object('name', r.name, 'login_deleted', v_login));
            n := n + 1;
        EXCEPTION WHEN OTHERS THEN
            PERFORM public.fn_platform_log(r.id, 'unpaid_cleanup_failed', jsonb_build_object('error', SQLERRM));
        END;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.run_unpaid_company_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_unpaid_company_cleanup() TO service_role;

DO $do$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        PERFORM cron.schedule('unpaid-company-cleanup', '50 2 * * *', $job$SELECT public.run_unpaid_company_cleanup()$job$);
    END IF;
END $do$;

-- ── 10. Paying late (owner, 2026-12-08) ──────────────────────────────────────────────────────
-- The first payment starts the count on the day it is paid. After that, each payment carries on
-- from where the last paid time ended. Paid late, the days the company kept working unpaid (the
-- grace days, platform_settings.grace_days, 7) are taken out of the new period; days it was
-- locked after the grace (read-only, suspended) are not: it starts at the later of the due date
-- and the payment day less the grace days.
-- Otherwise 20261231012's fn_platform_rechain.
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
    v_grace integer;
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

    SELECT COALESCE(grace_days, 7) INTO v_grace FROM public.platform_settings WHERE id;
    v_grace := COALESCE(v_grace, 7);
    v_next := GREATEST((t.created_at AT TIME ZONE 'Africa/Nairobi')::date, COALESCE(s.paid_before, '-infinity'::date));
    FOR x IN SELECT * FROM public.platform_payments
             WHERE tenant_id = p_tenant_id AND voided_at IS NULL AND approved_at IS NOT NULL
               AND kind = 'subscription' AND billing_cycle IN ('monthly', 'annual')
             ORDER BY paid_on, created_at
    LOOP
        IF v_any OR s.paid_before IS NOT NULL THEN
            -- A paid time came before: carry on from its end. The grace days (worked unpaid) are
            -- charged; only days past the grace (locked) are skipped.
            v_from := GREATEST(v_next, x.paid_on - v_grace);
        ELSE
            v_from := GREATEST(v_next, x.paid_on);
        END IF;
        v_any := true;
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
