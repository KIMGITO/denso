-- Subscription renewals (spec: docs/superpowers/specs/2026-12-12-subscription-renewals-design.md)
--
-- 1. A saved card (Paystack authorization) per company, server-only; the owner sees brand,
--    last 4 and expiry through my_subscription.
-- 2. tenant_subscriptions: auto-renew, cancel, a scheduled smaller plan / other cycle / fewer
--    add-ons (applied at the paid-up date), failed-renewal counter.
-- 3. One renewal charge per period (unique index); automatic attempts are marked on the checkout.
-- 4. fn_next_bill / my_subscription: what the next bill is, card fee on top.
-- 5. Owner RPCs: owner_set_auto_renew, owner_cancel_subscription, owner_remove_card,
--    owner_schedule_change, owner_undo_change.
-- 6. run_subscription_renewals (daily 08:00 Nairobi): charges saved cards on days 0, 1, 3 and 5
--    after the paid-up date through the platform-pay edge function (action renew).
-- 7. Subscription charges paid through Paystack switch on at once (no admin approval);
--    add-on and maintenance charges still wait.
-- 8. Emails: renewal reminder / expired read current_period_end (were the frozen paid_before);
--    new kinds auto_renew_upcoming, renewal_failed, subscription_cancelled,
--    plan_change_scheduled, card_expiring.
-- No new kind of money movement: a renewal is a platform_charges row of kind subscription,
-- posted by fn_platform_post like any other.

-- ── 1. Columns and the saved-card table ─────────────────────────────────────────────────────
ALTER TABLE public.tenant_subscriptions
    ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS next_plan_code text REFERENCES public.plans(code),
    ADD COLUMN IF NOT EXISTS next_billing_cycle text CHECK (next_billing_cycle IS NULL OR next_billing_cycle IN ('monthly', 'annual')),
    ADD COLUMN IF NOT EXISTS next_addons text[],
    ADD COLUMN IF NOT EXISTS change_scheduled_at timestamptz,
    ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
    ADD COLUMN IF NOT EXISTS cancel_reason text CHECK (cancel_reason IS NULL OR length(cancel_reason) <= 500),
    ADD COLUMN IF NOT EXISTS renewal_failures integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_renewal_attempt_at timestamptz,
    ADD COLUMN IF NOT EXISTS card_save_note text;

CREATE TABLE IF NOT EXISTS public.platform_saved_cards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    authorization_code text NOT NULL,
    email text NOT NULL,
    brand text,
    last4 text,
    exp_month integer,
    exp_year integer,
    signature text,
    saved_by uuid,
    saved_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_saved_cards_one_live ON public.platform_saved_cards(tenant_id) WHERE removed_at IS NULL;
ALTER TABLE public.platform_saved_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_saved_cards FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.platform_saved_cards TO service_role;

ALTER TABLE public.platform_charges ADD COLUMN IF NOT EXISTS renewal_period_start date;
CREATE UNIQUE INDEX IF NOT EXISTS platform_charges_one_renewal ON public.platform_charges(tenant_id, renewal_period_start)
    WHERE renewal_period_start IS NOT NULL AND status <> 'cancelled';

ALTER TABLE public.platform_checkouts
    ADD COLUMN IF NOT EXISTS auto boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS save_card boolean NOT NULL DEFAULT false;

-- ── 2. The next bill ─────────────────────────────────────────────────────────────────────────
-- One cycle of the plan the company will be on at its paid-up date (the scheduled one if set),
-- priced as owner_start_charge prices one unit; the card fee is shown on top.
CREATE OR REPLACE FUNCTION public.fn_next_bill(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_plan text;
    v_cycle text;
    v_addons text[];
    v_rate jsonb;
    v_price numeric;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND OR s.billing_cycle NOT IN ('monthly', 'annual') OR s.cancelled_at IS NOT NULL
       OR s.current_period_end IS NULL
       OR EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND archived_at IS NOT NULL) THEN
        RETURN NULL;
    END IF;
    v_plan := COALESCE(s.next_plan_code, s.plan_code);
    v_cycle := COALESCE(s.next_billing_cycle, s.billing_cycle);
    v_addons := CASE WHEN s.next_plan_code IS NOT NULL THEN COALESCE(s.next_addons, '{}') ELSE COALESCE(s.addons, '{}') END;
    v_rate := public.fn_platform_rate(v_plan, v_cycle, v_addons, s.agreed_price);
    v_price := round(CASE v_cycle WHEN 'annual' THEN (v_rate->>'year')::numeric ELSE (v_rate->>'month')::numeric END);
    IF v_price IS NULL OR v_price <= 0 THEN
        RETURN NULL;
    END IF;
    RETURN jsonb_build_object(
        'due_on', (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date,
        'plan_code', v_plan, 'plan_name', (SELECT name FROM public.plans WHERE code = v_plan),
        'billing_cycle', v_cycle, 'addons', to_jsonb(v_addons),
        'price', v_price, 'card_fee', public.fn_platform_fee('card', v_price),
        'total', v_price + public.fn_platform_fee('card', v_price));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_next_bill(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_next_bill(uuid) TO service_role;

-- ── 3. What the owner sees ───────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_subscription(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    k public.platform_saved_cards;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can see the subscription.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    SELECT * INTO k FROM public.platform_saved_cards WHERE tenant_id = p_tenant_id AND removed_at IS NULL;
    RETURN COALESCE(public.fn_next_bill(p_tenant_id), '{}'::jsonb) || jsonb_build_object(
        'plan_code_now', s.plan_code, 'billing_cycle_now', s.billing_cycle,
        'paid_up_to', s.current_period_end,
        'auto_renew', s.auto_renew,
        'card', CASE WHEN k.id IS NULL THEN 'null'::jsonb ELSE jsonb_build_object(
                     'brand', k.brand, 'last4', k.last4, 'exp_month', k.exp_month, 'exp_year', k.exp_year) END,
        'scheduled', CASE WHEN s.next_plan_code IS NULL THEN 'null'::jsonb ELSE jsonb_build_object(
                     'plan_code', s.next_plan_code, 'plan_name', (SELECT name FROM public.plans WHERE code = s.next_plan_code),
                     'billing_cycle', s.next_billing_cycle, 'addons', to_jsonb(COALESCE(s.next_addons, '{}'))) END,
        'cancelled_at', s.cancelled_at,
        'renewal_failures', s.renewal_failures,
        'card_save_note', s.card_save_note,
        'agreed_price', s.agreed_price IS NOT NULL,
        'can_renew', s.billing_cycle IN ('monthly', 'annual'));
END;
$$;
REVOKE ALL ON FUNCTION public.my_subscription(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_subscription(uuid) TO authenticated, service_role;

-- Owner check that raises, shared by the owner RPCs below.
CREATE OR REPLACE FUNCTION public.fn_require_company_owner(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can change the subscription.' USING ERRCODE = '42501';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_require_company_owner(uuid) FROM PUBLIC, anon, authenticated;

-- Owner emails for the subscription; quiet when the kind or the owner's address is missing.
CREATE OR REPLACE FUNCTION public.fn_subscription_mail(p_tenant_id uuid, p_kind text, p_payload jsonb, p_dedupe text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_owner record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.email_kinds WHERE kind = p_kind) THEN
        RETURN;
    END IF;
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(p_tenant_id);
    IF v_owner.email IS NULL THEN
        RETURN;
    END IF;
    PERFORM public.fn_email_queue(p_kind, NULL, v_owner.email, v_owner.name,
        COALESCE(p_payload, '{}'::jsonb) || jsonb_build_object(
            'company', (SELECT name FROM public.tenants WHERE id = p_tenant_id), 'platform', public.fn_email_platform()),
        p_dedupe, v_owner.user_id, NULL, 'tenant', p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_subscription_mail(uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.owner_set_auto_renew(p_tenant_id uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    IF p_on AND NOT EXISTS (SELECT 1 FROM public.platform_saved_cards WHERE tenant_id = p_tenant_id AND removed_at IS NULL) THEN
        RAISE EXCEPTION 'Add a card first: pay once by card and tick "Renew automatically with this card".';
    END IF;
    IF p_on AND NOT EXISTS (SELECT 1 FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id
                                                                       AND billing_cycle IN ('monthly', 'annual')) THEN
        RAISE EXCEPTION 'Only monthly and yearly plans renew automatically.';
    END IF;
    UPDATE public.tenant_subscriptions SET
        auto_renew = p_on,
        cancelled_at = CASE WHEN p_on THEN NULL ELSE cancelled_at END,
        cancel_reason = CASE WHEN p_on THEN NULL ELSE cancel_reason END,
        renewal_failures = CASE WHEN p_on THEN 0 ELSE renewal_failures END,
        updated_at = now()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, CASE WHEN p_on THEN 'auto_renew_on' ELSE 'auto_renew_off' END, '{}'::jsonb);
    RETURN public.my_subscription(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_set_auto_renew(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_set_auto_renew(uuid, boolean) TO authenticated;

-- Cancel: no more charges; the company keeps what it paid for, then the usual grace,
-- read-only and suspended steps follow. Nothing is refunded.
CREATE OR REPLACE FUNCTION public.owner_cancel_subscription(p_tenant_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE s public.tenant_subscriptions;
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    UPDATE public.tenant_subscriptions SET
        auto_renew = false, cancelled_at = now(),
        cancel_reason = NULLIF(left(btrim(COALESCE(p_reason, '')), 500), ''),
        next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL, change_scheduled_at = NULL,
        updated_at = now()
    WHERE tenant_id = p_tenant_id
    RETURNING * INTO s;
    -- An open renewal nobody has paid towards is withdrawn.
    UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
    WHERE c.tenant_id = p_tenant_id AND c.kind = 'subscription' AND c.status = 'open' AND c.renewal_period_start IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
    PERFORM public.fn_platform_log(p_tenant_id, 'subscription_cancelled', jsonb_build_object('reason', s.cancel_reason));
    PERFORM public.fn_subscription_mail(p_tenant_id, 'subscription_cancelled',
        jsonb_build_object('paid_up_to', (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date),
        'subscription_cancelled:' || p_tenant_id || ':' || extract(epoch FROM now())::bigint);
    RETURN public.my_subscription(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_cancel_subscription(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_cancel_subscription(uuid, text) TO authenticated;

-- Remove the saved card. Returns its Paystack code so the edge function can deactivate it there.
CREATE OR REPLACE FUNCTION public.owner_remove_card(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_code text;
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    UPDATE public.platform_saved_cards SET removed_at = now()
    WHERE tenant_id = p_tenant_id AND removed_at IS NULL
    RETURNING authorization_code INTO v_code;
    UPDATE public.tenant_subscriptions SET auto_renew = false, updated_at = now() WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'card_removed', '{}'::jsonb);
    RETURN v_code;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_remove_card(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_card(uuid) TO authenticated;

-- ── 4. Scheduled changes: smaller plan, other cycle, fewer add-ons, from the paid-up date ────
-- Bigger plans and new add-ons go through start_upgrade_checkout (paid now, on at once).
-- Nothing is refunded; the company keeps what it has until its paid-up date.
CREATE OR REPLACE FUNCTION public.owner_schedule_change(p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    p public.plans;
    v_price jsonb;
    v_addons text[];
    v_old_day numeric;
    v_new_day numeric;
    v_branches integer;
    v_staff integer;
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF s.agreed_price IS NOT NULL THEN
        RAISE EXCEPTION 'Your price was agreed with us. Ask us to change your plan.';
    END IF;
    IF s.billing_cycle NOT IN ('monthly', 'annual') THEN
        RAISE EXCEPTION 'Only monthly and yearly plans can be changed here. Ask us.';
    END IF;
    -- Checks the plan, the cycle and that each add-on can go on that plan.
    v_price := public.fn_checkout_price(p_plan_code, p_billing_cycle, p_addons, false);
    v_addons := ARRAY(SELECT jsonb_array_elements_text(v_price->'addons'));
    SELECT * INTO p FROM public.plans WHERE code = p_plan_code;

    IF p_plan_code = s.plan_code AND p_billing_cycle = s.billing_cycle AND v_addons = COALESCE(s.addons, '{}') THEN
        RETURN public.owner_undo_change(p_tenant_id);
    END IF;
    IF p_billing_cycle = s.billing_cycle THEN
        v_old_day := (public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, NULL)->>'day')::numeric;
        v_new_day := (public.fn_platform_rate(p_plan_code, p_billing_cycle, v_addons, NULL)->>'day')::numeric;
        IF v_new_day > v_old_day THEN
            RAISE EXCEPTION 'That costs more than you pay now. Use Upgrade: it starts at once.';
        END IF;
    END IF;
    v_branches := (SELECT count(*) FROM public.businesses WHERE tenant_id = p_tenant_id AND deleted_at IS NULL);
    v_staff := public.fn_tenant_staff_used(p_tenant_id);
    IF v_branches > p.max_branches THEN
        RAISE EXCEPTION 'You have % branches; % allows %. Close % first.', v_branches, p.name, p.max_branches, v_branches - p.max_branches;
    END IF;
    IF p.max_staff IS NOT NULL AND v_staff > p.max_staff THEN
        RAISE EXCEPTION 'You have % team members; % allows %. Remove % first.', v_staff, p.name, p.max_staff, v_staff - p.max_staff;
    END IF;

    UPDATE public.tenant_subscriptions SET
        next_plan_code = p_plan_code, next_billing_cycle = p_billing_cycle, next_addons = v_addons,
        change_scheduled_at = now(), updated_at = now()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'plan_change_scheduled',
        jsonb_build_object('plan', p_plan_code, 'cycle', p_billing_cycle, 'addons', v_addons));
    PERFORM public.fn_subscription_mail(p_tenant_id, 'plan_change_scheduled',
        jsonb_build_object('plan', p.name, 'cycle', p_billing_cycle, 'addons', to_jsonb(v_addons),
                           'from', (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date,
                           'total', public.fn_next_bill(p_tenant_id)->'total'),
        'plan_change_scheduled:' || p_tenant_id || ':' || extract(epoch FROM now())::bigint);
    RETURN public.my_subscription(p_tenant_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_undo_change(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    UPDATE public.tenant_subscriptions SET next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL,
                                           change_scheduled_at = NULL, updated_at = now()
    WHERE tenant_id = p_tenant_id AND next_plan_code IS NOT NULL;
    IF FOUND THEN
        PERFORM public.fn_platform_log(p_tenant_id, 'plan_change_undone', '{}'::jsonb);
    END IF;
    RETURN public.my_subscription(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_undo_change(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_undo_change(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_schedule_change(uuid, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_schedule_change(uuid, text, text, text[]) TO authenticated;

-- Once the paid-up date is reached the scheduled plan becomes the plan, before the next bill
-- is priced. Returns true when it changed something.
CREATE OR REPLACE FUNCTION public.fn_apply_scheduled_change(p_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    p public.plans;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    IF NOT FOUND OR s.next_plan_code IS NULL OR s.current_period_end IS NULL OR s.current_period_end > now() THEN
        RETURN false;
    END IF;
    SELECT * INTO p FROM public.plans WHERE code = s.next_plan_code;
    UPDATE public.tenant_subscriptions SET
        plan_code = s.next_plan_code,
        billing_cycle = s.next_billing_cycle,
        addons = ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(s.next_addons, '{}')) a WHERE NOT (a = ANY (p.modules)) ORDER BY 1),
        next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL, change_scheduled_at = NULL,
        updated_at = now()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'plan_change_applied',
        jsonb_build_object('from_plan', s.plan_code, 'from_cycle', s.billing_cycle, 'from_addons', s.addons,
                           'plan', s.next_plan_code, 'cycle', s.next_billing_cycle, 'addons', s.next_addons));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_apply_scheduled_change(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_apply_scheduled_change(uuid) TO service_role;

-- ── 5. Attempts: automatic ones are marked; a card can be asked to be saved ─────────────────
DROP FUNCTION IF EXISTS public.platform_start_attempt(uuid, text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.platform_start_attempt(p_charge_id uuid, p_channel text, p_phone text, p_reference text, p_user uuid,
                                                         p_auto boolean DEFAULT false, p_save_card boolean DEFAULT false)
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
    IF v_due <> trunc(v_due) THEN
        RAISE EXCEPTION 'The amount left to pay has cents (%). Ask us to correct it; payments are in whole shillings.', v_due;
    END IF;
    v_fee := public.fn_platform_fee(p_channel, v_due);
    INSERT INTO public.platform_checkouts (charge_id, channel, price_part, fee, amount, reference, phone, created_by, auto, save_card)
    VALUES (p_charge_id, p_channel, v_due, v_fee, v_due + v_fee, p_reference, p_phone, p_user,
            COALESCE(p_auto, false), COALESCE(p_save_card, false) AND p_channel = 'card')
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('checkout_id', v_id, 'tenant_id', c.tenant_id, 'price_part', v_due, 'fee', v_fee,
                              'amount', v_due + v_fee, 'kind', c.kind,
                              'expires_at', now() + public.fn_platform_attempt_window(p_channel));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_start_attempt(uuid, text, text, text, uuid, boolean, boolean) TO service_role;

-- A failed automatic renewal counts as one try and tells the owner, with Pay now.
CREATE OR REPLACE FUNCTION public.platform_attempt_failed(p_reference text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    k public.platform_checkouts;
    c public.platform_charges;
    n integer;
BEGIN
    UPDATE public.platform_checkouts
    SET status = 'failed', failure_reason = NULLIF(left(btrim(COALESCE(p_reason, '')), 200), '')
    WHERE reference = p_reference AND status = 'pending'
    RETURNING * INTO k;
    IF NOT FOUND OR NOT k.auto THEN
        RETURN;
    END IF;
    SELECT * INTO c FROM public.platform_charges WHERE id = k.charge_id;
    UPDATE public.tenant_subscriptions SET renewal_failures = renewal_failures + 1, updated_at = now()
    WHERE tenant_id = c.tenant_id
    RETURNING renewal_failures INTO n;
    PERFORM public.fn_platform_log(c.tenant_id, 'renewal_failed',
        jsonb_build_object('charge', c.id, 'reference', p_reference, 'try', n, 'reason', k.failure_reason));
    PERFORM public.fn_subscription_mail(c.tenant_id, 'renewal_failed',
        jsonb_build_object('try', n, 'of', 4, 'amount', k.amount, 'reason', k.failure_reason,
                           'paid_up_to', c.renewal_period_start, 'pay_path', '/?pay=renewal'),
        'renewal_failed:' || k.id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_attempt_failed(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_attempt_failed(text, text) TO service_role;

-- ── 6. Settle: subscription time paid through Paystack switches on at once ──────────────────
-- The latest body (20261231016) with three changes, marked below.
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

    -- Sign-ups, upgrades and subscription time paid through Paystack switch on at once
    -- (20261231037); add-ons and maintenance still wait for us.
    v_auto := c.kind IN ('signup', 'upgrade', 'subscription');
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
        ELSIF c.kind = 'subscription' THEN
            UPDATE public.platform_payments SET approved_at = now()
            WHERE charge_id = c.id AND voided_at IS NULL AND approved_at IS NULL;
            UPDATE public.tenant_subscriptions SET renewal_failures = 0, updated_at = now() WHERE tenant_id = c.tenant_id;
            PERFORM public.fn_platform_rechain(c.tenant_id);
        ELSE
            -- A paid upgrade replaces any smaller plan the owner had scheduled.
            UPDATE public.tenant_subscriptions SET next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL,
                                                   change_scheduled_at = NULL
            WHERE tenant_id = c.tenant_id AND next_plan_code IS NOT NULL;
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

-- ── 7. Paying by hand past the paid-up date pays for the scheduled plan ──────────────────────
-- The latest body (20261231022), plus fn_apply_scheduled_change first.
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
        -- Past the paid-up date a scheduled smaller plan is what is paid for (20261231037).
        PERFORM public.fn_apply_scheduled_change(p_tenant_id);
        SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
        IF NOT FOUND OR s.billing_cycle NOT IN ('monthly', 'annual') THEN
            RAISE EXCEPTION 'This company has no monthly or yearly plan to pay for. Ask us to set it up.';
        END IF;
        v_rate := public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, s.agreed_price);
        v_unit := CASE s.billing_cycle WHEN 'annual' THEN (v_rate->>'year')::numeric ELSE (v_rate->>'month')::numeric END;
        IF v_unit IS NULL OR v_unit <= 0 THEN
            RAISE EXCEPTION 'This plan has no price for that way of paying.';
        END IF;
        v_price := round(v_unit * p_units);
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
        v_price := round(v_unit * p_units);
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

-- ── 8. The daily renewal job ─────────────────────────────────────────────────────────────────
-- Asks the platform-pay edge function to charge one renewal (action renew). Without Vault (a
-- test database) the request is only logged.
CREATE OR REPLACE FUNCTION public.fn_renewal_dispatch(p_charge_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF to_regclass('vault.decrypted_secrets') IS NULL THEN
        RETURN false;
    END IF;
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_url USING 'project_url';
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_key USING 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'fn_renewal_dispatch: Vault secrets project_url and service_role_key are not set.';
        RETURN false;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/platform-pay',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := jsonb_build_object('action', 'renew', 'charge_id', p_charge_id),
        timeout_milliseconds := 30000);
    RETURN true;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_renewal_dispatch: %', SQLERRM;
    RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_renewal_dispatch(uuid) FROM PUBLIC, anon, authenticated;

-- Tries: on the paid-up date and 1, 3 and 5 days after it (inside the 7 grace days), at most
-- once a day and four times a period. Paying by hand moves the paid-up date, so the job stops.
CREATE OR REPLACE FUNCTION public.run_subscription_renewals()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_today date := public.fn_platform_today();
    v_start date;
    v_bill jsonb;
    c public.platform_charges;
    v_due integer := 0;
    v_sent integer := 0;
    v_applied integer := 0;
BEGIN
    -- Scheduled smaller plans start at the paid-up date, card or not.
    SELECT count(*) INTO v_applied FROM (
        SELECT public.fn_apply_scheduled_change(ts.tenant_id) AS changed
        FROM public.tenant_subscriptions ts
        WHERE ts.next_plan_code IS NOT NULL AND ts.current_period_end <= now()) x
    WHERE x.changed;

    FOR s IN
        SELECT ts.* FROM public.tenant_subscriptions ts
        JOIN public.tenants t ON t.id = ts.tenant_id AND t.archived_at IS NULL
        WHERE ts.auto_renew AND ts.cancelled_at IS NULL
          AND ts.billing_cycle IN ('monthly', 'annual') AND ts.current_period_end IS NOT NULL
          AND (v_today - (ts.current_period_end AT TIME ZONE 'Africa/Nairobi')::date) IN (0, 1, 3, 5)
          AND EXISTS (SELECT 1 FROM public.platform_saved_cards k WHERE k.tenant_id = ts.tenant_id AND k.removed_at IS NULL)
        FOR UPDATE OF ts
    LOOP
        v_start := (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date;
        SELECT * INTO c FROM public.platform_charges
        WHERE tenant_id = s.tenant_id AND renewal_period_start = v_start AND status <> 'cancelled';
        IF NOT FOUND THEN
            v_bill := public.fn_next_bill(s.tenant_id);
            IF v_bill IS NULL THEN
                CONTINUE;
            END IF;
            -- A charge for this period the owner started and has not paid gives way.
            UPDATE public.platform_charges x SET status = 'cancelled', cancelled_at = now()
            WHERE x.tenant_id = s.tenant_id AND x.kind = 'subscription' AND x.status = 'open'
              AND NOT EXISTS (SELECT 1 FROM public.platform_payments p WHERE p.charge_id = x.id AND p.voided_at IS NULL)
              AND NOT EXISTS (SELECT 1 FROM public.platform_checkouts k WHERE k.charge_id = x.id AND k.status = 'pending');
            INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, units, price, renewal_period_start, note)
            VALUES (s.tenant_id, 'subscription', v_bill->>'plan_code', v_bill->>'billing_cycle', 1, (v_bill->>'price')::numeric,
                    v_start, 'Automatic renewal.')
            ON CONFLICT DO NOTHING
            RETURNING * INTO c;
            IF c.id IS NULL THEN
                CONTINUE;
            END IF;
            UPDATE public.tenant_subscriptions SET renewal_failures = 0 WHERE tenant_id = s.tenant_id;
            s.renewal_failures := 0;
            PERFORM public.fn_platform_log(s.tenant_id, 'charge_started',
                jsonb_build_object('charge', c.id, 'kind', 'subscription', 'price', c.price, 'renewal', v_start));
        END IF;
        IF c.status <> 'open' OR s.renewal_failures >= 4
           OR (s.last_renewal_attempt_at AT TIME ZONE 'Africa/Nairobi')::date = v_today
           OR EXISTS (SELECT 1 FROM public.platform_checkouts k WHERE k.charge_id = c.id AND k.status = 'pending'
                                                                AND k.created_at + public.fn_platform_attempt_window(k.channel) > now()) THEN
            CONTINUE;
        END IF;
        v_due := v_due + 1;
        UPDATE public.tenant_subscriptions SET last_renewal_attempt_at = now() WHERE tenant_id = s.tenant_id;
        PERFORM public.fn_platform_log(s.tenant_id, 'renewal_sent', jsonb_build_object('charge', c.id, 'try', s.renewal_failures + 1));
        IF public.fn_renewal_dispatch(c.id) THEN
            v_sent := v_sent + 1;
        END IF;
    END LOOP;
    RETURN jsonb_build_object('due', v_due, 'sent', v_sent, 'changes_applied', v_applied);
END;
$$;
REVOKE ALL ON FUNCTION public.run_subscription_renewals() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_subscription_renewals() TO service_role;

-- The charge a renewal call is for, with the card to use (platform-pay, action renew).
CREATE OR REPLACE FUNCTION public.platform_renewal_card(p_charge_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT jsonb_build_object('charge_id', c.id, 'tenant_id', c.tenant_id, 'status', c.status,
                              'authorization_code', k.authorization_code, 'email', k.email)
    FROM public.platform_charges c
    JOIN public.tenant_subscriptions s ON s.tenant_id = c.tenant_id AND s.auto_renew AND s.cancelled_at IS NULL
    JOIN public.platform_saved_cards k ON k.tenant_id = c.tenant_id AND k.removed_at IS NULL
    WHERE c.id = p_charge_id AND c.renewal_period_start IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.platform_renewal_card(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_renewal_card(uuid) TO service_role;

-- Saving a card after a paid checkout that asked for it (platform-pay settle, webhook, sweep).
-- A card Paystack says can't be reused is not kept, and the owner is told on the plan card.
CREATE OR REPLACE FUNCTION public.platform_save_card(p_reference text, p_authorization jsonb, p_email text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    k public.platform_checkouts;
    v_tenant uuid;
BEGIN
    SELECT * INTO k FROM public.platform_checkouts WHERE reference = p_reference;
    IF NOT FOUND OR NOT k.save_card OR k.status <> 'paid' OR k.channel <> 'card' THEN
        RETURN 'not_asked';
    END IF;
    SELECT tenant_id INTO v_tenant FROM public.platform_charges WHERE id = k.charge_id;
    IF v_tenant IS NULL THEN
        RETURN 'not_asked';
    END IF;
    IF COALESCE((p_authorization->>'reusable')::boolean, false) IS NOT TRUE
       OR COALESCE(p_authorization->>'authorization_code', '') = '' OR COALESCE(btrim(p_email), '') = '' THEN
        UPDATE public.tenant_subscriptions SET card_save_note = 'card_not_reusable' WHERE tenant_id = v_tenant;
        RETURN 'not_reusable';
    END IF;
    IF EXISTS (SELECT 1 FROM public.platform_saved_cards WHERE tenant_id = v_tenant AND removed_at IS NULL
                                                          AND authorization_code = p_authorization->>'authorization_code') THEN
        RETURN 'saved';
    END IF;
    UPDATE public.platform_saved_cards SET removed_at = now() WHERE tenant_id = v_tenant AND removed_at IS NULL;
    INSERT INTO public.platform_saved_cards (tenant_id, authorization_code, email, brand, last4, exp_month, exp_year, signature, saved_by)
    VALUES (v_tenant, p_authorization->>'authorization_code', btrim(p_email),
            NULLIF(p_authorization->>'card_type', ''), NULLIF(p_authorization->>'last4', ''),
            NULLIF(p_authorization->>'exp_month', '')::integer, NULLIF(p_authorization->>'exp_year', '')::integer,
            NULLIF(p_authorization->>'signature', ''), k.created_by);
    UPDATE public.tenant_subscriptions SET auto_renew = true, cancelled_at = NULL, cancel_reason = NULL, card_save_note = NULL,
                                           updated_at = now()
    WHERE tenant_id = v_tenant AND billing_cycle IN ('monthly', 'annual');
    PERFORM public.fn_platform_log(v_tenant, 'card_saved', jsonb_build_object('reference', p_reference,
        'last4', p_authorization->>'last4'));
    RETURN 'saved';
END;
$$;
REVOKE ALL ON FUNCTION public.platform_save_card(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.platform_save_card(text, jsonb, text) TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('subscription-renewals') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'subscription-renewals')$q$;
        -- 05:00 UTC is 08:00 in Nairobi.
        PERFORM cron.schedule('subscription-renewals', '0 5 * * *', $job$SELECT public.run_subscription_renewals()$job$);
    END IF;
END $$;

-- ── 9. Emails ────────────────────────────────────────────────────────────────────────────────
-- run_email_schedules: the latest body (20261223001) with the subscription part rewritten.
CREATE OR REPLACE FUNCTION public.run_email_schedules(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b record;
    r record;
    t record;
    v_items jsonb;
    v_today date := (p_now AT TIME ZONE 'Africa/Nairobi')::date;
    v_hour integer := extract(hour FROM p_now AT TIME ZONE 'Africa/Nairobi');
    v_n integer := 0;
BEGIN
    IF v_hour >= 7 THEN
        -- Low stock: one list per business per day, to the chosen roles.
        FOR b IN SELECT DISTINCT p.business_id FROM public.products p
                 WHERE p.deleted_at IS NULL AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock LOOP
            SELECT jsonb_agg(jsonb_build_object('name', p.name, 'stock', p.stock, 'unit', p.unit, 'min', p.min_stock)
                             ORDER BY (p.stock > 0), p.name)
            INTO v_items
            FROM (SELECT * FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                  AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock ORDER BY (p.stock > 0), p.name LIMIT 60) p;
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'low_stock_digest') LOOP
                PERFORM public.fn_email_queue('low_stock_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'items', v_items,
                        'total', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                  AND p.min_stock IS NOT NULL AND p.stock <= p.min_stock),
                        'out', (SELECT count(*) FROM public.products p WHERE p.business_id = b.business_id AND p.deleted_at IS NULL
                                AND p.min_stock IS NOT NULL AND p.stock <= 0)),
                    'low_stock:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Till payments nobody matched for over an hour.
        FOR b IN SELECT tp.business_id, count(*) AS n, sum(tp.amount - COALESCE(tp.allocated, 0)) AS amount
                 FROM public.mpesa_till_payments tp
                 WHERE tp.status IN ('unclaimed', 'partial') AND tp.created_at < p_now - interval '1 hour'
                 GROUP BY tp.business_id LOOP
            FOR r IN SELECT * FROM public.fn_email_staff(b.business_id, 'unclaimed_payments_digest') LOOP
                PERFORM public.fn_email_queue('unclaimed_payments_digest', b.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(b.business_id), 'count', b.n, 'amount', b.amount),
                    'unclaimed:' || b.business_id || ':' || r.user_id || ':' || v_today, r.user_id);
                v_n := v_n + 1;
            END LOOP;
        END LOOP;

        -- Balance reminders on Mondays, where a business turned them on.
        IF extract(isodow FROM v_today) = 1 THEN
            FOR r IN SELECT c.* FROM public.customers c
                     WHERE c.deleted_at IS NULL AND c.debt_balance > 0 AND trim(COALESCE(c.email, '')) <> ''
                       AND (SELECT enabled FROM public.fn_email_automation(c.business_id, 'debt_reminder')) LOOP
                PERFORM public.fn_email_queue('debt_reminder', r.business_id, r.email, r.name,
                    jsonb_build_object('shop', public.fn_email_shop(r.business_id), 'balance', r.debt_balance),
                    'debt_reminder:' || r.id || ':' || v_today, NULL, r.id, 'customer', r.id);
                v_n := v_n + 1;
            END LOOP;
        END IF;

        -- Subscription (20261231037: from current_period_end, the date payments move; paid_before
        -- was frozen at the first payment). Paying by hand: reminders 7 and 1 days before, ended
        -- the day after. Auto-renew: "we'll charge your card" 7 and 1 days before (yearly) or 3
        -- and 1 (monthly), and a warning when the card runs out before the date.
        FOR t IN SELECT ts.*, pl.name AS plan_name, (ts.current_period_end AT TIME ZONE 'Africa/Nairobi')::date AS end_on,
                        k.last4 AS card_last4, k.brand AS card_brand,
                        CASE WHEN k.exp_year IS NOT NULL AND k.exp_month BETWEEN 1 AND 12
                             THEN (make_date(k.exp_year, k.exp_month, 1) + interval '1 month' - interval '1 day')::date END AS card_end
                 FROM public.tenant_subscriptions ts
                 LEFT JOIN public.plans pl ON pl.code = ts.plan_code
                 LEFT JOIN public.platform_saved_cards k ON k.tenant_id = ts.tenant_id AND k.removed_at IS NULL LOOP
            SELECT * INTO r FROM public.fn_email_tenant_owner(t.tenant_id);
            CONTINUE WHEN r.email IS NULL;
            IF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
               AND t.auto_renew AND t.cancelled_at IS NULL AND t.card_last4 IS NOT NULL THEN
                IF t.end_on - v_today IN (1, CASE t.billing_cycle WHEN 'annual' THEN 7 ELSE 3 END) THEN
                    PERFORM public.fn_email_queue('auto_renew_upcoming', NULL, r.email, r.name,
                        public.fn_next_bill(t.tenant_id) || jsonb_build_object('platform', public.fn_email_platform(),
                            'cardLast4', t.card_last4, 'cardBrand', t.card_brand, 'daysLeft', t.end_on - v_today),
                        'auto_renew:' || t.tenant_id || ':' || t.end_on || ':' || (t.end_on - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                    v_n := v_n + 1;
                END IF;
                IF t.card_end IS NOT NULL AND t.card_end < t.end_on AND t.end_on - v_today BETWEEN 0 AND 14 THEN
                    PERFORM public.fn_email_queue('card_expiring', NULL, r.email, r.name,
                        jsonb_build_object('platform', public.fn_email_platform(), 'cardLast4', t.card_last4,
                                           'cardEnd', t.card_end, 'dueOn', t.end_on),
                        'card_expiring:' || t.tenant_id || ':' || t.end_on, r.user_id, NULL, 'tenant', t.tenant_id);
                    v_n := v_n + 1;
                END IF;
            ELSIF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
                  AND t.cancelled_at IS NULL AND t.end_on - v_today IN (7, 1) THEN
                PERFORM public.fn_email_queue('subscription_renewal_reminder', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.end_on, 'daysLeft', t.end_on - v_today,
                                       'total', public.fn_next_bill(t.tenant_id)->'price'),
                    'renewal:' || t.tenant_id || ':' || t.end_on || ':' || (t.end_on - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
                  AND NOT t.auto_renew AND v_today - t.end_on = 1 THEN
                PERFORM public.fn_email_queue('subscription_expired', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.end_on),
                    'expired:' || t.tenant_id || ':' || t.end_on, r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'trial' AND t.trial_ends_at IS NOT NULL
                  AND (t.trial_ends_at AT TIME ZONE 'Africa/Nairobi')::date - v_today = 3 THEN
                PERFORM public.fn_email_queue('trial_ending', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'trialEnd', t.trial_ends_at, 'daysLeft', 3),
                    'trial:' || t.tenant_id || ':' || (t.trial_ends_at::date), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            END IF;
        END LOOP;
    END IF;

    -- Old emails go after 13 months (their events with them). Codes and documents were never kept.
    DELETE FROM public.email_outbox WHERE created_at < now() - interval '13 months';
    RETURN v_n;
END;
$$;

INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('auto_renew_upcoming', 'billing', 'platform', 'billing', 'Card will be charged', 'Tells the company owner the saved card will be charged for the next period, and how much.', '7 and 1 days before the paid-up date (yearly), 3 and 1 (monthly), when auto-renew is on.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{company,plan_name,due_on,total,card,days_left}', 40),
 ('renewal_failed', 'billing', 'platform', 'billing', 'Card charge failed', 'The automatic renewal could not charge the card. Says which try it was and links to Pay now.', 'An automatic renewal charge fails (tries on the paid-up date and 1, 3 and 5 days after).', 'The company owner', true, true, 'none', true, 0, 0, NULL, '{company,try_number,tries,amount,reason}', 41),
 ('subscription_cancelled', 'billing', 'platform', 'billing', 'Subscription cancelled', 'Confirms the subscription was cancelled and until when the company can still be used.', 'The owner cancels the subscription.', 'The company owner', true, true, 'none', true, 0, 0, NULL, '{company,paid_up_to}', 42),
 ('plan_change_scheduled', 'billing', 'platform', 'billing', 'Plan change booked', 'Confirms a smaller plan, other cycle or fewer add-ons from the paid-up date, and the new price.', 'The owner books a plan change for the paid-up date.', 'The company owner', false, true, 'none', true, 0, 0, NULL, '{company,plan,cycle,from,total}', 43),
 ('card_expiring', 'billing', 'platform', 'billing', 'Saved card runs out', 'The saved card expires before the next charge. Asks the owner to pay once with the new card.', 'Up to 14 days before the paid-up date, when the saved card expires before it. Once a period.', 'The company owner', false, true, 'none', false, 0, 0, NULL, '{company,card,card_end,due_on}', 44)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ── 10. Console: who renews automatically, the next charge, failed tries, cancelled ─────────
CREATE OR REPLACE FUNCTION public.platform_renewals_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'tenant_id', s.tenant_id,
            'auto_renew', s.auto_renew,
            'next_charge_on', CASE WHEN s.auto_renew AND s.cancelled_at IS NULL AND s.billing_cycle IN ('monthly', 'annual')
                                   THEN (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date END,
            'renewal_failures', s.renewal_failures,
            'last_try_at', s.last_renewal_attempt_at,
            'cancelled_at', s.cancelled_at,
            'cancel_reason', s.cancel_reason,
            'card_last4', k.last4,
            'scheduled_plan', s.next_plan_code,
            'due_today', s.auto_renew AND s.cancelled_at IS NULL
                         AND (public.fn_platform_today() - (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date) IN (0, 1, 3, 5)))
        FROM public.tenant_subscriptions s
        JOIN public.tenants t ON t.id = s.tenant_id AND t.archived_at IS NULL
        LEFT JOIN public.platform_saved_cards k ON k.tenant_id = s.tenant_id AND k.removed_at IS NULL
        WHERE s.auto_renew OR s.cancelled_at IS NOT NULL OR s.renewal_failures > 0 OR s.next_plan_code IS NOT NULL), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_renewals_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_renewals_overview() TO authenticated;
