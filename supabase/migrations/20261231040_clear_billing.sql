-- Clear billing (spec: docs/superpowers/specs/2026-12-13-business-screen-billing-design.md)
--
-- 1. Every payment keeps what it was for: lines (label, amount), add-ons, first and last day.
-- 2. Renewing opens 30 days before the due date (7 when a month or less was paid last); never
--    again and again. owner_start_renewal lets the owner leave add-ons out; they stop on the due date.
-- 3. Changes: an add-on costs the days left to the due date; a bigger plan costs the difference;
--    another cycle starts a new count today less the unused days. fn_change_quote prices them all.
-- 4. A change paid for before the due date starts on it (next_change_on).
-- 5. One receipt (fn_platform_receipt_doc) for the email, its PDF and the app's download, with the
--    payment fee; the email is queued at commit, when the covered dates are known.
-- 6. An approved module request joins the billed add-ons instead of a never-billed list.
-- No new kind of money movement: fn_platform_post is unchanged.

-- ── 1. Columns ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.platform_payments
    ADD COLUMN IF NOT EXISTS lines jsonb,
    ADD COLUMN IF NOT EXISTS addons text[],
    -- Set when the days bought start before the old due date (another cycle from today).
    ADD COLUMN IF NOT EXISTS starts_on date;
ALTER TABLE public.platform_charges
    ADD COLUMN IF NOT EXISTS covers_from date,
    ADD COLUMN IF NOT EXISTS covers_to date;
ALTER TABLE public.tenant_subscriptions
    -- The booked change is already paid for (renewed early) and starts at this moment.
    ADD COLUMN IF NOT EXISTS next_change_on timestamptz;

-- What older payments were for, where their charge says so.
UPDATE public.platform_payments p SET lines = c.lines, addons = c.addons
FROM public.platform_charges c
WHERE c.id = p.charge_id AND p.lines IS NULL AND c.lines IS NOT NULL AND jsonb_array_length(c.lines) > 0;
-- Paid for the days left only: from the day it was paid to the last day paid for at that time.
UPDATE public.platform_payments p SET period_from = p.paid_on, period_to = x.last_day
FROM (SELECT a.id, (SELECT max(b.period_to) FROM public.platform_payments b
                    WHERE b.tenant_id = a.tenant_id AND b.kind = 'subscription' AND b.days > 0
                      AND b.voided_at IS NULL AND b.created_at <= a.created_at) AS last_day
      FROM public.platform_payments a JOIN public.platform_charges c ON c.id = a.charge_id
      WHERE c.kind = 'upgrade' AND c.days = 0) x
WHERE x.id = p.id AND x.last_day >= p.paid_on;

-- ── 2. Dates ─────────────────────────────────────────────────────────────────────────────────
-- The last day paid for (31 Dec), from the moment the paid time ends (1 Jan 00:00).
CREATE OR REPLACE FUNCTION public.fn_last_paid_day(p_end timestamptz)
RETURNS date LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT ((p_end - interval '1 second') AT TIME ZONE 'Africa/Nairobi')::date $$;
REVOKE ALL ON FUNCTION public.fn_last_paid_day(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_last_paid_day(timestamptz) TO authenticated, service_role;

-- The first day the company can renew online. NULL: nothing is paid ahead, so it is open.
CREATE OR REPLACE FUNCTION public.fn_renewal_opens_on(p_tenant_id uuid)
RETURNS date LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_days integer;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF s.current_period_end IS NULL OR s.billing_cycle NOT IN ('monthly', 'annual') THEN
        RETURN NULL;
    END IF;
    SELECT days INTO v_days FROM public.platform_payments
    WHERE tenant_id = p_tenant_id AND kind = 'subscription' AND billing_cycle IN ('monthly', 'annual') AND days > 0
      AND voided_at IS NULL AND approved_at IS NOT NULL
    ORDER BY period_to DESC NULLS LAST, created_at DESC LIMIT 1;
    v_days := COALESCE(v_days, CASE s.billing_cycle WHEN 'annual' THEN 365 ELSE 30 END);
    RETURN (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date - CASE WHEN v_days > 31 THEN 30 ELSE 7 END;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_renewal_opens_on(uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Prices ────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_clean_addons(p_plan_code text, p_addons text[])
RETURNS text[] LANGUAGE sql STABLE SET search_path = ''
AS $$
    SELECT ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(p_addons, '{}')) a
                 WHERE NOT EXISTS (SELECT 1 FROM public.plans p WHERE p.code = p_plan_code AND a = ANY (p.modules)) ORDER BY 1)
$$;
REVOKE ALL ON FUNCTION public.fn_clean_addons(text, text[]) FROM PUBLIC, anon, authenticated;

-- A renewal: the plan and each add-on for p_units months or years, VAT when we charge it.
CREATE OR REPLACE FUNCTION public.fn_renewal_quote(p_plan_code text, p_cycle text, p_addons text[], p_agreed numeric, p_units integer DEFAULT 1)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
    p public.plans;
    v_addons text[] := public.fn_clean_addons(p_plan_code, p_addons);
    v_rate jsonb := public.fn_platform_rate(p_plan_code, p_cycle, v_addons, p_agreed);
    v_unit numeric := CASE p_cycle WHEN 'annual' THEN (v_rate->>'year')::numeric ELSE (v_rate->>'month')::numeric END;
    v_span text := p_units || CASE p_cycle WHEN 'annual' THEN ' year' ELSE ' month' END || CASE WHEN p_units = 1 THEN '' ELSE 's' END;
    v_price numeric;
    v_lines jsonb;
    v_vat numeric;
    v_vat_amt numeric;
    v_extra numeric := 0;
BEGIN
    IF p_cycle NOT IN ('monthly', 'annual') OR v_unit IS NULL OR v_unit <= 0 THEN
        RETURN NULL;
    END IF;
    SELECT * INTO p FROM public.plans WHERE code = p_plan_code;
    v_price := round(v_unit * p_units);
    IF p_agreed IS NOT NULL THEN
        v_lines := jsonb_build_array(jsonb_build_object('label', p.name || ' plan, ' || v_span || ', agreed price', 'amount', v_price));
    ELSE
        SELECT COALESCE(sum(x.amount), 0),
               COALESCE(jsonb_agg(jsonb_build_object('label', x.name || ' add-on, ' || v_span, 'amount', x.amount) ORDER BY x.name), '[]'::jsonb)
        INTO v_extra, v_lines
        FROM (SELECT m.name, round(COALESCE(CASE p_cycle WHEN 'annual' THEN m.addon_annual_price ELSE m.addon_monthly_price END, 0) * p_units) AS amount
              FROM public.plan_modules m WHERE m.key = ANY (v_addons)) x;
        v_lines := jsonb_build_array(jsonb_build_object('label', p.name || ' plan, ' || v_span, 'amount', v_price - v_extra)) || v_lines;
        SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
        v_vat_amt := round(v_price * COALESCE(v_vat, 0) / 100);
        IF v_vat_amt > 0 THEN
            v_lines := v_lines || jsonb_build_object('label', 'VAT ' || v_vat || '%', 'amount', v_vat_amt);
            v_price := v_price + v_vat_amt;
        END IF;
    END IF;
    -- A month buys 30 days, 12 months 365, as fn_platform_days_for works it out.
    RETURN jsonb_build_object('price', v_price, 'lines', v_lines, 'addons', to_jsonb(v_addons),
                              'days', CASE p_cycle WHEN 'annual' THEN 365 * p_units ELSE floor(365 * p_units / 12.0)::integer END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_renewal_quote(text, text, text[], numeric, integer) FROM PUBLIC, anon, authenticated;

-- The first day a renewal paid today would cover, as fn_platform_rechain places it.
CREATE OR REPLACE FUNCTION public.fn_renewal_starts_on(p_end timestamptz)
RETURNS date LANGUAGE sql STABLE SET search_path = ''
AS $$
    SELECT GREATEST(COALESCE((p_end AT TIME ZONE 'Africa/Nairobi')::date, public.fn_platform_today()),
                    public.fn_platform_today() - COALESCE((SELECT grace_days FROM public.platform_settings WHERE id), 7))
$$;
REVOKE ALL ON FUNCTION public.fn_renewal_starts_on(timestamptz) FROM PUBLIC, anon, authenticated;

-- What a change costs today. mode:
--   none     nothing to pay now (a smaller plan: book it for the due date)
--   addons   only new add-ons: each for the days left
--   upgrade  a bigger plan on the same cycle: the new price less the unused part of the old one
--   switch   another cycle: a full period from today less the unused part of the old one
--   start    nothing is paid ahead: one full period
CREATE OR REPLACE FUNCTION public.fn_change_quote(p_tenant_id uuid, p_plan_code text, p_cycle text, p_addons text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_full jsonb;
    v_addons text[];
    v_new text[];
    v_names text;
    v_plan text;
    v_old_plan text;
    v_old_names text;
    v_mode text;
    v_today date := public.fn_platform_today();
    v_left integer;
    v_now_days integer;
    v_next_days integer := 0;
    v_old_day numeric;
    v_next_day numeric := 0;
    v_next_cycle text;
    v_days integer;
    v_to date;
    v_sub numeric := 0;
    v_gross numeric;
    v_unused numeric;
    v_amt numeric;
    v_lines jsonb := '[]'::jsonb;
    v_vat numeric;
    v_vat_amt numeric;
    v_span text;
    m record;
BEGIN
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
    -- Also checks the plan, the cycle and that each add-on can go on that plan. The set-up fee is
    -- charged once per company: never after a first payment.
    v_full := public.fn_checkout_price(p_plan_code, p_cycle, p_addons,
        NOT EXISTS (SELECT 1 FROM public.platform_payments WHERE tenant_id = p_tenant_id AND kind = 'subscription' AND voided_at IS NULL));
    v_addons := ARRAY(SELECT jsonb_array_elements_text(v_full->'addons'));

    IF s.billing_cycle NOT IN ('monthly', 'annual') OR s.current_period_end IS NULL OR s.current_period_end <= now() THEN
        RETURN v_full || jsonb_build_object('mode', 'start', 'from', public.fn_renewal_starts_on(
                   CASE WHEN s.billing_cycle IN ('monthly', 'annual') THEN s.current_period_end END),
               'to', public.fn_renewal_starts_on(CASE WHEN s.billing_cycle IN ('monthly', 'annual') THEN s.current_period_end END)
                     + (v_full->>'days')::integer - 1);
    END IF;

    SELECT name INTO v_plan FROM public.plans WHERE code = p_plan_code;
    SELECT name INTO v_old_plan FROM public.plans WHERE code = s.plan_code;
    v_left := GREATEST((s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date - v_today, 1);
    v_to := v_today + v_left - 1;
    v_now_days := v_left;
    IF s.next_change_on IS NOT NULL THEN
        -- Renewed early with another choice: the last part of the paid time is on that choice.
        v_now_days := LEAST(GREATEST((s.next_change_on AT TIME ZONE 'Africa/Nairobi')::date - v_today, 0), v_left);
        v_next_days := v_left - v_now_days;
        v_next_cycle := COALESCE(s.next_billing_cycle, s.billing_cycle);
        v_next_day := COALESCE((public.fn_platform_rate(COALESCE(s.next_plan_code, s.plan_code), v_next_cycle, s.next_addons, NULL)->>'day')::numeric, 0);
    END IF;
    v_old_day := COALESCE((public.fn_platform_rate(s.plan_code, s.billing_cycle, s.addons, NULL)->>'day')::numeric, 0);
    v_new := ARRAY(SELECT a FROM unnest(v_addons) a WHERE NOT (a = ANY (COALESCE(s.addons, '{}'))) ORDER BY 1);
    v_days := 0;

    IF p_plan_code = s.plan_code AND p_cycle = s.billing_cycle AND v_addons @> public.fn_clean_addons(s.plan_code, s.addons) THEN
        v_mode := 'addons';
        v_span := v_left || CASE WHEN v_left = 1 THEN ' day' ELSE ' days' END;
        FOR m IN SELECT pm.name, pm.key, COALESCE(pm.addon_monthly_price, 0) * 12 / 365 AS month_day, COALESCE(pm.addon_annual_price, 0) / 365 AS year_day
                 FROM public.plan_modules pm WHERE pm.key = ANY (v_new) ORDER BY pm.name LOOP
            v_amt := round((CASE s.billing_cycle WHEN 'annual' THEN m.year_day ELSE m.month_day END) * v_now_days
                           + (CASE WHEN EXISTS (SELECT 1 FROM public.plans np WHERE np.code = s.next_plan_code AND m.key = ANY (np.modules)) THEN 0
                                   WHEN v_next_cycle = 'annual' THEN m.year_day ELSE m.month_day END) * v_next_days);
            v_lines := v_lines || jsonb_build_object('label', m.name || ' add-on, ' || v_span, 'amount', v_amt);
            v_sub := v_sub + v_amt;
        END LOOP;
    ELSE
        SELECT string_agg(pm.name, ', ' ORDER BY pm.name) INTO v_names FROM public.plan_modules pm WHERE pm.key = ANY (v_addons);
        v_names := v_plan || ' plan' || COALESCE(' with ' || v_names, '');
        SELECT string_agg(pm.name, ', ' ORDER BY pm.name) INTO v_old_names FROM public.plan_modules pm WHERE pm.key = ANY (COALESCE(s.addons, '{}'));
        v_old_names := v_old_plan || ' plan' || COALESCE(' with ' || v_old_names, '');
        v_unused := v_old_day * v_now_days + v_next_day * v_next_days;
        IF p_cycle = s.billing_cycle THEN
            v_mode := 'upgrade';
            v_gross := (public.fn_platform_rate(p_plan_code, p_cycle, v_addons, NULL)->>'day')::numeric * v_left;
            v_span := v_left || CASE WHEN v_left = 1 THEN ' day' ELSE ' days' END;
        ELSE
            v_mode := 'switch';
            v_days := (v_full->>'days')::integer - v_left;
            v_to := v_today + (v_full->>'days')::integer - 1;
            v_gross := CASE p_cycle WHEN 'annual' THEN (public.fn_platform_rate(p_plan_code, p_cycle, v_addons, NULL)->>'year')::numeric
                                    ELSE (public.fn_platform_rate(p_plan_code, p_cycle, v_addons, NULL)->>'month')::numeric END;
            v_span := CASE p_cycle WHEN 'annual' THEN '1 year' ELSE '1 month' END;
        END IF;
        v_sub := round(v_gross - v_unused);
        v_lines := jsonb_build_array(
            jsonb_build_object('label', v_names || ', ' || v_span, 'amount', round(v_gross)),
            jsonb_build_object('label', 'Less ' || v_old_names || ' not used, ' || v_left || CASE WHEN v_left = 1 THEN ' day' ELSE ' days' END,
                               'amount', v_sub - round(v_gross)));
        IF v_mode = 'switch' AND v_days < 1 THEN
            v_sub := 0;
        END IF;
    END IF;
    IF v_sub < 1 THEN
        RETURN jsonb_build_object('mode', 'none', 'no_charge', true, 'addons', to_jsonb(v_addons));
    END IF;
    SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
    v_vat_amt := round(v_sub * COALESCE(v_vat, 0) / 100);
    IF v_vat_amt > 0 THEN
        v_lines := v_lines || jsonb_build_object('label', 'VAT ' || v_vat || '%', 'amount', v_vat_amt);
    END IF;
    RETURN jsonb_build_object('mode', v_mode, 'lines', v_lines, 'price', v_sub + v_vat_amt, 'days', v_days,
                              'addons', to_jsonb(v_addons), 'from', v_today, 'to', v_to);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_change_quote(uuid, text, text, text[]) FROM PUBLIC, anon, authenticated;

-- The same, for the owner to see before choosing to pay; with the next full bill.
CREATE OR REPLACE FUNCTION public.owner_quote_change(p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    RETURN public.fn_change_quote(p_tenant_id, p_plan_code, p_billing_cycle, p_addons)
           || jsonb_build_object('then', public.fn_renewal_quote(p_plan_code, p_billing_cycle, p_addons, NULL)->'price');
END;
$$;
REVOKE ALL ON FUNCTION public.owner_quote_change(uuid, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_quote_change(uuid, text, text, text[]) TO authenticated;

-- The charge as the checkout shows it, now with the dates it covers.
CREATE OR REPLACE FUNCTION public.fn_platform_charge_view(p_charge_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'plan_code', c.plan_code, 'billing_cycle', c.billing_cycle, 'units', c.units,
        'module_key', c.module_key, 'addons', COALESCE(to_jsonb(c.addons), '[]'::jsonb), 'days', c.days, 'covers_from', c.covers_from, 'covers_to', c.covers_to,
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

CREATE OR REPLACE FUNCTION public.start_upgrade_checkout(p_tenant_id uuid, p_plan_code text, p_billing_cycle text, p_addons text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    q jsonb;
    v_addons text[];
    c public.platform_charges;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can pay for the company.' USING ERRCODE = '42501';
    END IF;
    PERFORM public.fn_apply_scheduled_change(p_tenant_id);
    q := public.fn_change_quote(p_tenant_id, p_plan_code, p_billing_cycle, p_addons);
    IF (q->>'no_charge')::boolean THEN
        RETURN jsonb_build_object('no_charge', true);
    END IF;
    v_addons := ARRAY(SELECT jsonb_array_elements_text(q->'addons'));
    SELECT * INTO c FROM public.platform_charges
    WHERE tenant_id = p_tenant_id AND kind = 'upgrade' AND status = 'open' ORDER BY created_at DESC LIMIT 1;
    IF FOUND AND c.plan_code = p_plan_code AND c.billing_cycle = p_billing_cycle AND c.price = (q->>'price')::numeric
       AND c.addons = v_addons AND c.days = (q->>'days')::integer AND c.covers_from = (q->>'from')::date THEN
        RETURN public.fn_platform_charge_view(c.id);
    END IF;
    PERFORM public.fn_replace_open_charges(p_tenant_id, NULL, 'upgrade');
    INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, addons, days, lines, price, covers_from, covers_to)
    VALUES (p_tenant_id, 'upgrade', p_plan_code, p_billing_cycle, v_addons, (q->>'days')::integer, q->'lines', (q->>'price')::numeric,
            (q->>'from')::date, (q->>'to')::date)
    RETURNING * INTO c;
    PERFORM public.fn_platform_log(p_tenant_id, 'charge_started', jsonb_build_object('charge', c.id, 'kind', 'upgrade', 'price', c.price));
    RETURN public.fn_platform_charge_view(c.id);
END;
$$;

-- ── 4. Renewing ──────────────────────────────────────────────────────────────────────────────
-- The plan, add-ons, price, days and dates of a renewal. p_addons NULL: the add-ons on the next
-- bill. Others can be left out; they stop on the due date.
CREATE OR REPLACE FUNCTION public.fn_owner_renewal(p_tenant_id uuid, p_units integer, p_addons text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_plan text;
    v_cycle text;
    v_base text[];
    v_addons text[];
    v_bad text;
    v_from date;
    q jsonb;
BEGIN
    IF p_units IS NULL OR p_units < 1 OR p_units > 12 THEN
        RAISE EXCEPTION 'Choose how many to pay for.';
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND OR s.billing_cycle NOT IN ('monthly', 'annual') THEN
        RAISE EXCEPTION 'This company has no monthly or yearly plan to pay for. Ask us to set it up.';
    END IF;
    v_plan := COALESCE(s.next_plan_code, s.plan_code);
    v_cycle := COALESCE(s.next_billing_cycle, s.billing_cycle);
    v_base := public.fn_clean_addons(v_plan, CASE WHEN s.next_plan_code IS NOT NULL THEN s.next_addons ELSE s.addons END);
    v_addons := CASE WHEN p_addons IS NULL THEN v_base ELSE public.fn_clean_addons(v_plan, p_addons) END;
    -- Add-ons already on the company, or ones we sell.
    SELECT a INTO v_bad FROM unnest(v_addons) a
    WHERE NOT (a = ANY (v_base || COALESCE(s.addons, '{}')))
      AND NOT EXISTS (SELECT 1 FROM public.plan_modules m WHERE m.key = a AND m.addable AND m.addon_monthly_price > 0) LIMIT 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION 'One of those add-ons can''t be added to this plan.';
    END IF;
    q := public.fn_renewal_quote(v_plan, v_cycle, v_addons, s.agreed_price, p_units);
    IF q IS NULL THEN
        RAISE EXCEPTION 'This plan has no price for that way of paying.';
    END IF;
    v_from := public.fn_renewal_starts_on(s.current_period_end);
    RETURN q || jsonb_build_object('plan_code', v_plan, 'billing_cycle', v_cycle, 'units', p_units,
                                   'from', v_from, 'to', v_from + (q->>'days')::integer - 1,
                                   'opens_on', public.fn_renewal_opens_on(p_tenant_id));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_owner_renewal(uuid, integer, text[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.owner_start_renewal(p_tenant_id uuid, p_units integer DEFAULT 1, p_addons text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    q jsonb;
    v_addons text[];
    v_opens date;
    c public.platform_charges;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can pay for the company.' USING ERRCODE = '42501';
    END IF;
    -- Past the due date a booked smaller plan is what is paid for (20261231037).
    PERFORM public.fn_apply_scheduled_change(p_tenant_id);
    q := public.fn_owner_renewal(p_tenant_id, p_units, p_addons);
    v_opens := (q->>'opens_on')::date;
    IF v_opens IS NOT NULL AND public.fn_platform_today() < v_opens THEN
        RAISE EXCEPTION 'You are paid to %. You can renew from %.',
            to_char((SELECT public.fn_last_paid_day(current_period_end) FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id), 'FMDD Mon YYYY'),
            to_char(v_opens, 'FMDD Mon YYYY') USING HINT = 'paid_ahead';
    END IF;
    v_addons := ARRAY(SELECT jsonb_array_elements_text(q->'addons'));
    SELECT * INTO c FROM public.platform_charges
    WHERE tenant_id = p_tenant_id AND kind = 'subscription' AND status = 'open' ORDER BY created_at DESC LIMIT 1;
    IF FOUND AND c.plan_code = q->>'plan_code' AND c.billing_cycle = q->>'billing_cycle' AND c.units = p_units
       AND c.price = (q->>'price')::numeric AND c.addons = v_addons AND c.covers_from = (q->>'from')::date THEN
        RETURN public.fn_platform_charge_view(c.id);
    END IF;
    PERFORM public.fn_replace_open_charges(p_tenant_id, NULL, 'subscription');
    INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, units, addons, days, lines, price, covers_from, covers_to)
    VALUES (p_tenant_id, 'subscription', q->>'plan_code', q->>'billing_cycle', p_units, v_addons, (q->>'days')::integer, q->'lines',
            (q->>'price')::numeric, (q->>'from')::date, (q->>'to')::date)
    RETURNING * INTO c;
    PERFORM public.fn_platform_log(p_tenant_id, 'charge_started', jsonb_build_object('charge', c.id, 'kind', 'subscription', 'price', c.price));
    RETURN public.fn_platform_charge_view(c.id);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_start_renewal(uuid, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_start_renewal(uuid, integer, text[]) TO authenticated;

-- The older call (apps not updated yet): plan time goes through the same rules.
CREATE OR REPLACE FUNCTION public.owner_start_charge(p_tenant_id uuid, p_kind text, p_units integer,
                                                     p_module text DEFAULT NULL, p_business_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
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
        RETURN (public.owner_start_renewal(p_tenant_id, p_units)->>'id')::uuid;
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

-- The next bill, with its lines.
CREATE OR REPLACE FUNCTION public.fn_next_bill(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_plan text;
    v_cycle text;
    v_addons text[];
    q jsonb;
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
    q := public.fn_renewal_quote(v_plan, v_cycle, v_addons, s.agreed_price);
    v_price := (q->>'price')::numeric;
    IF v_price IS NULL OR v_price <= 0 THEN
        RETURN NULL;
    END IF;
    RETURN jsonb_build_object(
        'due_on', (s.current_period_end AT TIME ZONE 'Africa/Nairobi')::date,
        'plan_code', v_plan, 'plan_name', (SELECT name FROM public.plans WHERE code = v_plan),
        'billing_cycle', v_cycle, 'addons', q->'addons', 'lines', q->'lines', 'days', q->'days',
        'price', v_price, 'card_fee', public.fn_platform_fee('card', v_price),
        'total', v_price + public.fn_platform_fee('card', v_price));
END;
$$;

-- What the owner sees: the above plus dates, when renewing opens, and each add-on with its
-- price and last day.
CREATE OR REPLACE FUNCTION public.my_subscription(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    k public.platform_saved_cards;
    v_opens date;
    v_last date;
    v_change date;
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) THEN
        RAISE EXCEPTION 'Only the company owner can see the subscription.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    SELECT * INTO k FROM public.platform_saved_cards WHERE tenant_id = p_tenant_id AND removed_at IS NULL;
    v_opens := public.fn_renewal_opens_on(p_tenant_id);
    v_last := public.fn_last_paid_day(s.current_period_end);
    v_change := CASE WHEN s.next_plan_code IS NOT NULL THEN (COALESCE(s.next_change_on, s.current_period_end) AT TIME ZONE 'Africa/Nairobi')::date END;
    RETURN COALESCE(public.fn_next_bill(p_tenant_id), '{}'::jsonb) || jsonb_build_object(
        'plan_code_now', s.plan_code, 'billing_cycle_now', s.billing_cycle,
        'paid_up_to', s.current_period_end,
        'paid_to', v_last,
        'days_left', GREATEST(v_last - public.fn_platform_today() + 1, 0),
        'renew_opens_on', v_opens,
        'renew_open', v_opens IS NULL OR public.fn_platform_today() >= v_opens,
        'auto_renew', s.auto_renew,
        'card', CASE WHEN k.id IS NULL THEN 'null'::jsonb ELSE jsonb_build_object(
                     'brand', k.brand, 'last4', k.last4, 'exp_month', k.exp_month, 'exp_year', k.exp_year) END,
        'scheduled', CASE WHEN s.next_plan_code IS NULL THEN 'null'::jsonb ELSE jsonb_build_object(
                     'plan_code', s.next_plan_code, 'plan_name', (SELECT name FROM public.plans WHERE code = s.next_plan_code),
                     'billing_cycle', s.next_billing_cycle, 'addons', to_jsonb(COALESCE(s.next_addons, '{}')),
                     'from', v_change, 'paid', s.next_change_on IS NOT NULL) END,
        'addon_list', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('key', m.key, 'name', m.name,
                       'price', CASE s.billing_cycle WHEN 'annual' THEN m.addon_annual_price ELSE m.addon_monthly_price END,
                       'stops', x.stops, 'until', CASE WHEN x.stops THEN v_change - 1 ELSE v_last END) ORDER BY m.name)
            FROM public.plan_modules m
            CROSS JOIN LATERAL (SELECT s.next_plan_code IS NOT NULL AND NOT (m.key = ANY (COALESCE(s.next_addons, '{}')))
                                       AND NOT EXISTS (SELECT 1 FROM public.plans np WHERE np.code = s.next_plan_code AND m.key = ANY (np.modules)) AS stops) x
            WHERE m.key = ANY (COALESCE(s.addons, '{}'))), '[]'::jsonb),
        'cancelled_at', s.cancelled_at,
        'renewal_failures', s.renewal_failures,
        'card_save_note', s.card_save_note,
        'agreed_price', s.agreed_price IS NOT NULL,
        'can_renew', s.billing_cycle IN ('monthly', 'annual'));
END;
$$;

-- What a renewal costs and covers, before starting one (add-ons ticked and unticked).
CREATE OR REPLACE FUNCTION public.owner_quote_renewal(p_tenant_id uuid, p_units integer DEFAULT 1, p_addons text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    RETURN public.fn_owner_renewal(p_tenant_id, p_units, p_addons);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_quote_renewal(uuid, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_quote_renewal(uuid, integer, text[]) TO authenticated;

-- ── 5. Booked changes ────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_apply_scheduled_change(p_tenant_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    p public.plans;
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    IF NOT FOUND OR s.next_plan_code IS NULL OR s.current_period_end IS NULL OR COALESCE(s.next_change_on, s.current_period_end) > now() THEN
        RETURN false;
    END IF;
    SELECT * INTO p FROM public.plans WHERE code = s.next_plan_code;
    UPDATE public.tenant_subscriptions SET
        plan_code = s.next_plan_code,
        billing_cycle = s.next_billing_cycle,
        addons = ARRAY(SELECT DISTINCT a FROM unnest(COALESCE(s.next_addons, '{}')) a WHERE NOT (a = ANY (p.modules)) ORDER BY 1),
        next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL, change_scheduled_at = NULL, next_change_on = NULL,
        updated_at = now()
    WHERE tenant_id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'plan_change_applied',
        jsonb_build_object('from_plan', s.plan_code, 'from_cycle', s.billing_cycle, 'from_addons', s.addons,
                           'plan', s.next_plan_code, 'cycle', s.next_billing_cycle, 'addons', s.next_addons));
    RETURN true;
END;
$$;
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
    IF s.next_change_on > now() THEN
        RAISE EXCEPTION 'Your next period is already paid for. You can change it from %.', to_char((s.next_change_on AT TIME ZONE 'Africa/Nairobi')::date, 'FMDD Mon YYYY');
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
DECLARE s public.tenant_subscriptions;
BEGIN
    PERFORM public.fn_require_company_owner(p_tenant_id);
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF s.next_change_on > now() THEN
        RAISE EXCEPTION 'Your next period is already paid for. You can change it from %.', to_char((s.next_change_on AT TIME ZONE 'Africa/Nairobi')::date, 'FMDD Mon YYYY');
    END IF;
    UPDATE public.tenant_subscriptions SET next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL,
                                           change_scheduled_at = NULL, updated_at = now()
    WHERE tenant_id = p_tenant_id AND next_plan_code IS NOT NULL;
    IF FOUND THEN
        PERFORM public.fn_platform_log(p_tenant_id, 'plan_change_undone', '{}'::jsonb);
    END IF;
    RETURN public.my_subscription(p_tenant_id);
END;
$$;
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
        -- A change already paid for (renewed early) stays; one only booked goes.
        next_plan_code = CASE WHEN next_change_on IS NOT NULL THEN next_plan_code END,
        next_billing_cycle = CASE WHEN next_change_on IS NOT NULL THEN next_billing_cycle END,
        next_addons = CASE WHEN next_change_on IS NOT NULL THEN next_addons END,
        change_scheduled_at = CASE WHEN next_change_on IS NOT NULL THEN change_scheduled_at END,
        updated_at = now()
    WHERE tenant_id = p_tenant_id
    RETURNING * INTO s;
    -- An open renewal nobody has paid towards is withdrawn.
    UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
    WHERE c.tenant_id = p_tenant_id AND c.kind = 'subscription' AND c.status = 'open' AND c.renewal_period_start IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
    PERFORM public.fn_platform_log(p_tenant_id, 'subscription_cancelled', jsonb_build_object('reason', s.cancel_reason));
    PERFORM public.fn_subscription_mail(p_tenant_id, 'subscription_cancelled',
        jsonb_build_object('paid_up_to', public.fn_last_paid_day(s.current_period_end)),
        'subscription_cancelled:' || p_tenant_id || ':' || extract(epoch FROM now())::bigint);
    RETURN public.my_subscription(p_tenant_id);
END;
$$;

-- ── 6. Settling ──────────────────────────────────────────────────────────────────────────────
-- A renewal paid before the due date with another plan, cycle or fewer add-ons: the old choice
-- runs to the due date, then the paid one starts. Paid late: it starts at once.
CREATE OR REPLACE FUNCTION public.fn_platform_apply_renewal(c public.platform_charges)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_addons text[];
BEGIN
    PERFORM public.fn_apply_scheduled_change(c.tenant_id);
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = c.tenant_id FOR UPDATE;
    -- Charges made before this change carry no add-ons: nothing about the plan changes.
    IF c.addons IS NOT NULL THEN
        v_addons := public.fn_clean_addons(c.plan_code, c.addons);
        IF c.plan_code = s.plan_code AND c.billing_cycle = s.billing_cycle AND v_addons = public.fn_clean_addons(s.plan_code, s.addons) THEN
            UPDATE public.tenant_subscriptions SET next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL,
                   change_scheduled_at = NULL, next_change_on = NULL WHERE tenant_id = c.tenant_id;
        ELSIF s.current_period_end IS NULL OR s.current_period_end <= now() THEN
            UPDATE public.tenant_subscriptions SET plan_code = c.plan_code, billing_cycle = c.billing_cycle, addons = v_addons,
                   next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL, change_scheduled_at = NULL, next_change_on = NULL
            WHERE tenant_id = c.tenant_id;
        ELSE
            UPDATE public.tenant_subscriptions SET next_plan_code = c.plan_code, next_billing_cycle = c.billing_cycle, next_addons = v_addons,
                   change_scheduled_at = now(), next_change_on = s.current_period_end WHERE tenant_id = c.tenant_id;
        END IF;
    END IF;
    -- Paying again ends a cancel.
    UPDATE public.tenant_subscriptions SET renewal_failures = 0, cancelled_at = NULL, cancel_reason = NULL, updated_at = now()
    WHERE tenant_id = c.tenant_id;
    PERFORM public.fn_platform_rechain(c.tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_apply_renewal(public.platform_charges) FROM PUBLIC, anon, authenticated;

-- New add-ons only (p_addons_only): they join the company and any booked plan. Anything else
-- replaces the plan and add-ons, and whatever was booked.
CREATE OR REPLACE FUNCTION public.fn_platform_add_addons(c public.platform_charges)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    s public.tenant_subscriptions;
    v_new text[];
BEGIN
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = c.tenant_id FOR UPDATE;
    v_new := ARRAY(SELECT a FROM unnest(c.addons) a WHERE NOT (a = ANY (COALESCE(s.addons, '{}'))));
    UPDATE public.tenant_subscriptions SET
        addons = public.fn_clean_addons(s.plan_code, COALESCE(s.addons, '{}') || v_new),
        next_addons = CASE WHEN next_plan_code IS NULL THEN NULL
                           ELSE public.fn_clean_addons(next_plan_code, COALESCE(next_addons, '{}') || v_new) END,
        updated_at = now()
    WHERE tenant_id = c.tenant_id;
    PERFORM public.fn_platform_log(c.tenant_id, 'upgrade_paid',
        jsonb_build_object('charge', c.id, 'plan', c.plan_code, 'cycle', c.billing_cycle, 'addons', v_new));
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_add_addons(public.platform_charges) FROM PUBLIC, anon, authenticated;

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
    v_req public.signup_requests;
    v_old public.tenant_subscriptions;
    v_only_addons boolean := false;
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
        -- The days the charge was made for; a price changed since then doesn't change them.
        v_days := CASE WHEN c.days IS NULL THEN public.fn_platform_days_for(c.tenant_id, k.price_part)
                       ELSE jsonb_build_object('plan', c.plan_code, 'cycle', c.billing_cycle, 'days', floor(c.days * k.price_part / c.price)) END;
        v_kind := 'subscription';
    ELSIF c.kind = 'upgrade' THEN
        SELECT * INTO v_old FROM public.tenant_subscriptions WHERE tenant_id = c.tenant_id;
        v_only_addons := c.plan_code = v_old.plan_code AND c.billing_cycle = v_old.billing_cycle AND c.days = 0
                         AND COALESCE(c.addons, '{}') @> public.fn_clean_addons(v_old.plan_code, v_old.addons);
        v_kind := CASE WHEN v_only_addons THEN 'addon' ELSE 'subscription' END;
    ELSIF c.kind = 'signup' THEN
        v_kind := 'subscription';
    ELSE
        v_kind := c.kind;
    END IF;

    INSERT INTO public.platform_payments (tenant_id, request_id, charge_id, kind, paid_on, amount, fee_charged, provider_fee, method,
                                          reference, provider, plan_code, billing_cycle, days, module_key, note, approved_at,
                                          lines, addons, period_from, period_to, starts_on)
    VALUES (c.tenant_id, c.signup_request_id, c.id, v_kind, public.fn_platform_today(), k.price_part, k.fee, p_provider_fee,
            v_method, p_reference, 'paystack',
            CASE WHEN c.kind = 'subscription' THEN v_days->>'plan' WHEN v_kind = 'subscription' THEN c.plan_code END,
            CASE WHEN c.kind = 'subscription' THEN v_days->>'cycle' WHEN v_kind = 'subscription' THEN c.billing_cycle END,
            CASE WHEN c.kind = 'subscription' THEN (v_days->>'days')::integer WHEN v_kind = 'subscription' THEN c.days END,
            c.module_key,
            left(COALESCE(c.note, CASE c.kind WHEN 'signup' THEN 'New company, paid at sign-up.'
                                              WHEN 'upgrade' THEN 'Plan or add-ons changed online.' END, '')
                 || COALESCE(' Paystack id ' || p_paystack_id, ''), 500),
            CASE WHEN v_auto THEN now() END,
            NULLIF(COALESCE(c.lines, '[]'::jsonb), '[]'::jsonb),
            CASE WHEN v_only_addons THEN ARRAY(SELECT a FROM unnest(c.addons) a WHERE NOT (a = ANY (COALESCE(v_old.addons, '{}')))) ELSE c.addons END,
            -- Days bought are placed by fn_platform_rechain; these run on the time already paid.
            CASE WHEN c.kind = 'upgrade' AND c.days = 0 THEN public.fn_platform_today() END,
            CASE WHEN c.kind = 'upgrade' AND c.days = 0 THEN c.covers_to END,
            CASE WHEN c.kind = 'upgrade' AND c.days > 0 AND v_old.billing_cycle IN ('monthly', 'annual') AND v_old.current_period_end > now()
                 THEN public.fn_platform_today() END)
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
            PERFORM public.fn_platform_apply_renewal(c);
        ELSIF v_only_addons THEN
            PERFORM public.fn_platform_add_addons(c);
        ELSE
            -- A paid upgrade replaces any smaller plan the owner had scheduled.
            UPDATE public.tenant_subscriptions SET next_plan_code = NULL, next_billing_cycle = NULL, next_addons = NULL,
                                                   change_scheduled_at = NULL, next_change_on = NULL,
                                                   cancelled_at = NULL, cancel_reason = NULL
            WHERE tenant_id = c.tenant_id;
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

-- Places the days bought. Payments for days already paid (add-ons, upgrades) keep their own dates.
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
        SET period_from = COALESCE(x.starts_on, v_from), period_to = v_from + x.days - 1
        WHERE id = x.id AND x.days > 0;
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

-- A payment we record by hand keeps what it was for too: the full months or years it pays, or
-- one line with the days it buys.
CREATE OR REPLACE FUNCTION public.fn_platform_payment_snapshot()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    v_agreed numeric;
    v_addons text[];
    v_names text;
    q jsonb;
    u integer;
BEGIN
    IF NEW.lines IS NOT NULL OR NEW.kind <> 'subscription' OR NEW.plan_code IS NULL OR NEW.provider <> 'manual' THEN
        RETURN NEW;
    END IF;
    IF NEW.tenant_id IS NOT NULL THEN
        SELECT addons, agreed_price INTO v_addons, v_agreed FROM public.tenant_subscriptions WHERE tenant_id = NEW.tenant_id;
    ELSE
        SELECT addons INTO v_addons FROM public.signup_requests WHERE id = NEW.request_id;
    END IF;
    v_addons := public.fn_clean_addons(NEW.plan_code, v_addons);
    NEW.addons := v_addons;
    IF NEW.billing_cycle IN ('monthly', 'annual') THEN
        FOR u IN 1..12 LOOP
            q := public.fn_renewal_quote(NEW.plan_code, NEW.billing_cycle, v_addons, v_agreed, u);
            IF (q->>'price')::numeric = NEW.amount THEN
                NEW.lines := q->'lines';
                RETURN NEW;
            END IF;
        END LOOP;
    END IF;
    SELECT string_agg(m.name, ', ' ORDER BY m.name) INTO v_names FROM public.plan_modules m WHERE m.key = ANY (v_addons);
    NEW.lines := jsonb_build_array(jsonb_build_object(
        'label', (SELECT name FROM public.plans WHERE code = NEW.plan_code) || ' plan' || COALESCE(' with ' || v_names, '')
                 || CASE WHEN NEW.billing_cycle = 'one_time' THEN ', paid once' ELSE COALESCE(', ' || NEW.days || ' days', '') END,
        'amount', NEW.amount));
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_payment_snapshot() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_platform_payment_snapshot ON public.platform_payments;
CREATE TRIGGER trg_platform_payment_snapshot BEFORE INSERT ON public.platform_payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_payment_snapshot();

-- What was paid for is fixed once written, like the amount.
CREATE OR REPLACE FUNCTION public.fn_platform_payments_keep()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Payments are kept. Void it instead.' USING ERRCODE = '42501';
    END IF;
    IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.paid_on IS DISTINCT FROM OLD.paid_on
       OR NEW.method IS DISTINCT FROM OLD.method OR NEW.reference IS DISTINCT FROM OLD.reference
       OR (OLD.lines IS NOT NULL AND NEW.lines IS DISTINCT FROM OLD.lines)
       OR (OLD.addons IS NOT NULL AND NEW.addons IS DISTINCT FROM OLD.addons)
       OR NEW.received_by IS DISTINCT FROM OLD.received_by OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR (OLD.voided_at IS NOT NULL AND NEW.voided_at IS DISTINCT FROM OLD.voided_at) THEN
        RAISE EXCEPTION 'A recorded payment can''t be changed. Void it and record it again.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

-- ── 7. The daily job: renewals carry their lines, add-ons and days; paid changes start on time ──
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
        WHERE ts.next_plan_code IS NOT NULL AND COALESCE(ts.next_change_on, ts.current_period_end) <= now()) x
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
            INSERT INTO public.platform_charges (tenant_id, kind, plan_code, billing_cycle, units, price, renewal_period_start, note,
                                                 addons, lines, days, covers_from, covers_to)
            VALUES (s.tenant_id, 'subscription', v_bill->>'plan_code', v_bill->>'billing_cycle', 1, (v_bill->>'price')::numeric,
                    v_start, 'Automatic renewal.',
                    ARRAY(SELECT jsonb_array_elements_text(v_bill->'addons')), v_bill->'lines', (v_bill->>'days')::integer,
                    v_start, v_start + (v_bill->>'days')::integer - 1)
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

-- ── 8. Module requests: approved ones are billed with the plan from the next bill ───────────
CREATE OR REPLACE FUNCTION public.platform_decide_module_request(p_id uuid, p_approve boolean, p_payment_id uuid DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.module_requests;
BEGIN
    IF NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
    SELECT * INTO r FROM public.module_requests WHERE id = p_id FOR UPDATE;
    IF r.id IS NULL OR r.status <> 'pending' THEN RAISE EXCEPTION 'Request not waiting'; END IF;
    IF p_approve THEN
        IF NOT EXISTS (SELECT 1 FROM public.plan_modules WHERE key = r.module_key AND addon_monthly_price IS NOT NULL) THEN
            RAISE EXCEPTION 'Set this module''s price first';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.platform_payments
                       WHERE id = p_payment_id AND tenant_id = r.tenant_id AND voided_at IS NULL) THEN
            RAISE EXCEPTION 'Record their payment first, then pick it here';
        END IF;
        IF r.module_key = 'own_branch_name' THEN
            -- Per branch, a month from today or from the current paid-up date.
            PERFORM public.fn_set_branch_addon(r.business_id, r.module_key,
                greatest(now(), COALESCE((SELECT a.active_until FROM public.tenant_branch_addons a
                                          WHERE a.business_id = r.business_id AND a.addon = r.module_key), now()))
                + interval '1 month');
        ELSIF EXISTS (SELECT 1 FROM public.tenant_subscriptions s JOIN public.plans p ON p.code = s.plan_code
                      WHERE s.tenant_id = r.tenant_id AND s.billing_cycle IN ('monthly', 'annual') AND p.addons_allowed) THEN
            UPDATE public.tenant_subscriptions
            SET addons = public.fn_clean_addons(plan_code, COALESCE(addons, '{}') || r.module_key),
                next_addons = CASE WHEN next_plan_code IS NULL THEN NULL
                                   ELSE public.fn_clean_addons(next_plan_code, COALESCE(next_addons, '{}') || r.module_key) END,
                updated_at = now()
            WHERE tenant_id = r.tenant_id;
        ELSE
            UPDATE public.tenant_subscriptions
            SET custom_limits = jsonb_set(COALESCE(custom_limits, '{}'::jsonb), '{modules}',
                (SELECT to_jsonb(array_agg(DISTINCT m)) FROM (
                    SELECT jsonb_array_elements_text(COALESCE(custom_limits->'modules', '[]'::jsonb)) AS m
                    UNION SELECT r.module_key) x))
            WHERE tenant_id = r.tenant_id;
        END IF;
    END IF;
    UPDATE public.module_requests
    SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
        payment_id = CASE WHEN p_approve THEN p_payment_id END,
        decision_note = NULLIF(trim(p_note), ''), decided_by = auth.uid(), decided_at = now()
    WHERE id = p_id;
    PERFORM public.fn_platform_log(r.tenant_id, CASE WHEN p_approve THEN 'module_approved' ELSE 'module_rejected' END,
        jsonb_build_object('module', r.module_key, 'branch', r.business_id, 'note', NULLIF(trim(p_note), '')));
    RETURN true;
END;
$$;

-- ── 9. History and receipts ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_platform_receipt_number(p_id uuid)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT 'SUB-' || upper(left(replace(p_id::text, '-', ''), 8)) $$;

-- A short name for a payment: "Pro plan, 12 months", "2 add-ons", "Maintenance".
CREATE OR REPLACE FUNCTION public.fn_platform_payment_title(p public.platform_payments)
RETURNS text LANGUAGE sql STABLE SET search_path = ''
AS $$
    SELECT CASE
        WHEN p.kind = 'maintenance' THEN 'Maintenance'
        WHEN p.kind = 'addon' AND cardinality(COALESCE(p.addons, '{}')) > 1 THEN cardinality(p.addons) || ' add-ons'
        WHEN p.kind = 'addon' THEN COALESCE((SELECT m.name || ' add-on' FROM public.plan_modules m
                                             WHERE m.key = COALESCE(p.module_key, p.addons[1])), 'Add-on')
        WHEN p.plan_code IS NULL THEN 'Payment'
        ELSE (SELECT pl.name FROM public.plans pl WHERE pl.code = p.plan_code) || ' plan'
             || CASE WHEN p.billing_cycle = 'one_time' THEN ', paid once'
                     WHEN p.starts_on IS NOT NULL THEN CASE p.billing_cycle WHEN 'annual' THEN ', 1 year' ELSE ', 1 month' END
                     WHEN COALESCE(p.days, 0) = 0 THEN ', upgrade'
                     WHEN p.days % 365 = 0 THEN ', ' || CASE WHEN p.days = 365 AND p.billing_cycle = 'monthly' THEN '12 months'
                                                             ELSE p.days / 365 || CASE WHEN p.days = 365 THEN ' year' ELSE ' years' END END
                     WHEN p.days IN (30, 91, 182) THEN ', ' || CASE p.days WHEN 30 THEN '1 month' WHEN 91 THEN '3 months' ELSE '6 months' END
                     ELSE ', ' || p.days || ' days' END
    END
$$;
REVOKE ALL ON FUNCTION public.fn_platform_payment_title(public.platform_payments) FROM PUBLIC, anon, authenticated;

-- Emails to the owner and to us name a payment the same way.
CREATE OR REPLACE FUNCTION public.fn_platform_what(p public.platform_payments)
RETURNS text LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT public.fn_platform_payment_title(p) $$;

-- Everything the company has paid us, newest first. Rows recorded before add-ons were kept say so.
CREATE OR REPLACE FUNCTION public.owner_payments(p_tenant_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.fn_platform_is_owner(p_tenant_id) AND NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only the company owner can see this.' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', p.id, 'number', public.fn_platform_receipt_number(p.id), 'paid_on', p.paid_on,
            'title', public.fn_platform_payment_title(p), 'kind', p.kind,
            'amount', p.amount, 'fee', p.fee_charged, 'total', p.amount + p.fee_charged,
            'lines', COALESCE(p.lines, jsonb_build_array(jsonb_build_object('label', public.fn_platform_payment_title(p), 'amount', p.amount))),
            'addons_recorded', p.lines IS NOT NULL OR p.kind <> 'subscription',
            'period_from', p.period_from, 'period_to', p.period_to,
            'method', p.method, 'reference', p.reference, 'received_by', p.received_by,
            'status', CASE WHEN p.voided_at IS NOT NULL THEN 'void' WHEN p.approved_at IS NULL THEN 'waiting' ELSE 'paid' END,
            'void_reason', p.void_reason) ORDER BY p.paid_on DESC, p.created_at DESC)
        FROM public.platform_payments p WHERE p.tenant_id = p_tenant_id), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_payments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_payments(uuid) TO authenticated;

-- The receipt: the email, its PDF and the app's download are all drawn from this.
CREATE OR REPLACE FUNCTION public.fn_platform_receipt_doc(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    p public.platform_payments;
    s public.tenant_subscriptions;
    v_title text;
    v_number text;
BEGIN
    SELECT * INTO p FROM public.platform_payments WHERE id = p_id AND voided_at IS NULL AND tenant_id IS NOT NULL;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    SELECT * INTO s FROM public.tenant_subscriptions WHERE tenant_id = p.tenant_id;
    v_title := public.fn_platform_payment_title(p);
    v_number := public.fn_platform_receipt_number(p.id);
    RETURN jsonb_build_object('doc', jsonb_build_object(
        'type', 'subscription_receipt', 'title', 'Receipt', 'number', v_number, 'date', p.paid_on,
        'party', jsonb_build_object('label', 'Company', 'name', (SELECT name FROM public.tenants WHERE id = p.tenant_id)),
        'details', COALESCE((SELECT jsonb_agg(d) FROM jsonb_array_elements(jsonb_build_array(
            jsonb_build_array('For', v_title),
            jsonb_build_array('From', COALESCE(to_char(p.period_from, 'FMDD Mon YYYY'), '')),
            jsonb_build_array('To', COALESCE(to_char(p.period_to, 'FMDD Mon YYYY'), '')),
            jsonb_build_array('Paid by', p.method),
            jsonb_build_array('Code', COALESCE(p.reference, '')))) d WHERE d->>1 <> ''), '[]'::jsonb),
        'lines', (SELECT jsonb_agg(jsonb_build_object('name', l->>'label', 'total', (l->>'amount')::numeric) ORDER BY n)
                  FROM jsonb_array_elements(COALESCE(p.lines, jsonb_build_array(jsonb_build_object('label', v_title, 'amount', p.amount))))
                       WITH ORDINALITY AS x(l, n)),
        'totals', CASE WHEN p.fee_charged > 0 THEN jsonb_build_array(
                      jsonb_build_object('label', 'Subtotal', 'amount', p.amount),
                      jsonb_build_object('label', 'Payment fee', 'amount', p.fee_charged)) ELSE '[]'::jsonb END,
        'total', p.amount + p.fee_charged, 'balance', 0, 'status', 'paid',
        'planName', v_title, 'periodFrom', p.period_from, 'periodEnd', p.period_to,
        'paidTo', public.fn_last_paid_day(s.current_period_end), 'tenantId', p.tenant_id,
        'filename', v_number || '.pdf', 'businessId', NULL), 'shop', NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_receipt_doc(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_platform_receipt_doc(uuid) TO service_role;

-- For the download (platform-pay, action receipt, called as the signed-in person).
CREATE OR REPLACE FUNCTION public.owner_payment_receipt(p_payment_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_tenant uuid := (SELECT tenant_id FROM public.platform_payments WHERE id = p_payment_id AND voided_at IS NULL AND approved_at IS NOT NULL);
BEGIN
    IF v_tenant IS NULL OR NOT (public.fn_platform_is_owner(v_tenant) OR public.is_platform_admin()) THEN
        RAISE EXCEPTION 'There is no receipt for that payment.' USING ERRCODE = '42501';
    END IF;
    RETURN public.fn_platform_receipt_doc(p_payment_id) || jsonb_build_object('platform', public.fn_email_platform());
END;
$$;
REVOKE ALL ON FUNCTION public.owner_payment_receipt(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_payment_receipt(uuid) TO authenticated;

-- ── 10. Emails ───────────────────────────────────────────────────────────────────────────────
-- fn_email_doc: the receipt comes from the one function above.
CREATE OR REPLACE FUNCTION public.fn_email_doc(p_type text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v jsonb;
    v_business uuid;
    v_cust public.customers;
BEGIN
    CASE p_type
    WHEN 'quote' THEN
        SELECT q.business_id, jsonb_build_object(
            'type', 'quote', 'title', 'Quotation', 'number', q.number, 'date', q.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', q.customer_name, 'phone', q.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Valid until', to_char(q.valid_until, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.quote_lines l WHERE l.quote_id = q.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', q.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(q.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(q.delivery_fee, 0))),
            'total', q.total, 'notes', NULLIF(concat_ws(E'\n', NULLIF(q.notes, ''), NULLIF(q.terms, '')), ''),
            'validUntil', q.valid_until, 'customerId', q.customer_id)
        INTO v_business, v
        FROM public.quotes q LEFT JOIN public.customers c ON c.id = q.customer_id WHERE q.id = p_id;
    WHEN 'sales_order' THEN
        SELECT o.business_id, jsonb_build_object(
            'type', 'sales_order', 'title', 'Order confirmation', 'number', o.number, 'date', o.order_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', o.customer_name, 'phone', o.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Expected', COALESCE(to_char(o.expected_date, 'DD Mon YYYY'), ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.sales_order_lines l WHERE l.order_id = o.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', o.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(o.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(o.delivery_fee, 0))),
            'total', o.total, 'notes', NULLIF(concat_ws(E'\n', NULLIF(o.notes, ''), NULLIF(o.terms, '')), ''),
            'expectedDate', o.expected_date, 'customerId', o.customer_id, 'cancelled', o.cancelled_at IS NOT NULL)
        INTO v_business, v
        FROM public.sales_orders o LEFT JOIN public.customers c ON c.id = o.customer_id WHERE o.id = p_id;
    WHEN 'sales_invoice' THEN
        SELECT i.business_id, jsonb_build_object(
            'type', 'sales_invoice', 'title', 'Invoice', 'number', i.number, 'date', i.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Bill to', 'name', i.customer_name, 'phone', i.customer_phone, 'email', c.email)),
            'details', jsonb_build_array(jsonb_build_array('Due', to_char(i.due_date, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'unit', l.unit, 'quantity', l.quantity,
                       'unitPrice', l.unit_price, 'total', l.line_total) ORDER BY l.position) FROM public.sales_invoice_lines l WHERE l.invoice_id = i.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', i.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(i.vat_total, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(i.delivery_fee, 0)),
                jsonb_build_object('label', 'Credited', 'amount', NULLIF(-i.amount_credited, 0)),
                jsonb_build_object('label', 'Refunded', 'amount', NULLIF(i.amount_refunded, 0))),
            'total', i.total, 'paid', i.amount_paid, 'balance', i.balance,
            'status', CASE i.status WHEN 'paid' THEN 'paid' WHEN 'part_paid' THEN 'part_paid' WHEN 'void' THEN 'void'
                                    WHEN 'credited' THEN 'credited' ELSE 'unpaid' END,
            'dueDate', i.due_date, 'notes', NULLIF(i.notes, ''), 'customerId', i.customer_id)
        INTO v_business, v
        FROM public.sales_invoices i LEFT JOIN public.customers c ON c.id = i.customer_id WHERE i.id = p_id;
    WHEN 'credit_note' THEN
        SELECT n.business_id, jsonb_build_object(
            'type', 'credit_note', 'title', 'Credit note', 'number', n.number, 'date', n.issue_date,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'For', 'name', n.customer_name, 'email', c.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Against', COALESCE((SELECT si.number FROM public.sales_invoices si WHERE si.id = n.invoice_id),
                                                      CASE WHEN n.transaction_id IS NOT NULL THEN public.fn_receipt_number(n.transaction_id) END, '')),
                jsonb_build_array('Settled as', CASE n.settlement WHEN 'refund' THEN 'Refund' || COALESCE(' by ' || n.refund_method, '')
                                                                   WHEN 'credit' THEN 'Credit on account' ELSE COALESCE(n.settlement, '') END),
                jsonb_build_array('Reason', COALESCE(n.reason, ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l.name, 'quantity', l.quantity, 'total', l.line_total))
                               FROM public.credit_note_lines l WHERE l.credit_note_id = n.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', n.subtotal),
                jsonb_build_object('label', 'VAT', 'amount', NULLIF(n.vat_total, 0))),
            'total', n.total, 'customerId', n.customer_id)
        INTO v_business, v
        FROM public.credit_notes n LEFT JOIN public.customers c ON c.id = n.customer_id WHERE n.id = p_id;
    WHEN 'debt_invoice' THEN
        -- The issued document is the record (stored when the invoice was issued).
        SELECT i.business_id, jsonb_build_object(
            'type', 'debt_invoice', 'title', COALESCE(NULLIF(i.document->'texts'->>'title', ''), 'Invoice'),
            'number', COALESCE(i.invoice_no, i.number::text), 'date', i.issued_at,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Bill to', 'name', COALESCE(i.document->'to'->>'name', c.name),
                     'phone', i.document->'to'->>'phone', 'email', COALESCE(c.email, i.document->'to'->>'email'))),
            'details', jsonb_build_array(jsonb_build_array('Due', to_char(i.due_at, 'DD Mon YYYY'))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', l->>'description', 'unit', l->>'unit',
                       'quantity', (l->>'quantity')::numeric, 'unitPrice', (l->>'unitPrice')::numeric, 'total', (l->>'amount')::numeric, 'date', l->>'date'))
                       FROM jsonb_array_elements(i.document->'lines') l), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', (i.document->'totals'->>'subtotal')::numeric),
                jsonb_build_object('label', 'Discount', 'amount', NULLIF(-(i.document->'totals'->>'discount')::numeric, 0)),
                jsonb_build_object('label', 'Tax', 'amount', NULLIF((i.document->'totals'->>'tax')::numeric, 0))),
            'total', (i.document->'totals'->>'subtotal')::numeric - COALESCE((i.document->'totals'->>'discount')::numeric, 0)
                     + COALESCE((i.document->'totals'->>'tax')::numeric, 0),
            'paid', (i.document->'totals'->>'paid')::numeric, 'balance', i.balance_due,
            'status', CASE WHEN i.balance_due <= 0 THEN 'paid' WHEN COALESCE((i.document->'totals'->>'paid')::numeric, 0) > 0 THEN 'part_paid' ELSE 'unpaid' END,
            'dueDate', i.due_at, 'notes', NULLIF(concat_ws(E'\n', NULLIF(i.document->'texts'->>'note', ''),
                                                          NULLIF(i.document->'texts'->>'paymentInstructions', '')), ''),
            'customerId', i.customer_id)
        INTO v_business, v
        FROM public.invoices i LEFT JOIN public.customers c ON c.id = i.customer_id WHERE i.id = p_id;
    WHEN 'receipt' THEN
        SELECT t.business_id, jsonb_build_object(
            'type', 'receipt', 'title', 'Receipt', 'number', public.fn_receipt_number(t.id), 'date', t.timestamp,
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Customer', 'name', COALESCE(c.name, t.customer_name), 'email', c.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Paid by', replace(replace(t.payment_method::text, '_', ' '), 'Credit Debt', 'On account')),
                jsonb_build_array('Payment code', COALESCE(t.reference_id, '')),
                jsonb_build_array('Served by', COALESCE(t.staff_name, ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', ti.product_name, 'unit', p.unit, 'quantity', ti.quantity,
                       'unitPrice', ti.unit_price, 'total', ti.line_total) ORDER BY ti.created_at)
                       FROM public.transaction_items ti LEFT JOIN public.products p ON p.id = ti.product_id
                       WHERE ti.transaction_id = t.id), '[]'),
            'totals', jsonb_build_array(
                jsonb_build_object('label', 'Subtotal', 'amount', t.total),
                jsonb_build_object('label', 'Discount', 'amount', NULLIF(-t.discount, 0)),
                jsonb_build_object('label', 'Tax', 'amount', NULLIF(t.tax, 0)),
                jsonb_build_object('label', 'Delivery', 'amount', NULLIF(t.delivery_fee, 0))),
            'total', t.final_total,
            -- What is still owed comes from the credit record the books use, not from the sale row.
            'balance', COALESCE(cp.balance, 0),
            'paid', t.final_total - COALESCE(cp.balance, 0),
            'status', CASE WHEN COALESCE(cp.balance, 0) <= 0 THEN 'paid'
                           WHEN t.final_total - cp.balance > 0 THEN 'part_paid' ELSE 'unpaid' END,
            'customerId', t.customer_id)
        INTO v_business, v
        FROM public.transactions t
        LEFT JOIN public.customers c ON c.id = t.customer_id
        LEFT JOIN LATERAL (SELECT sum(x.balance) AS balance FROM public.credit_payments x WHERE x.transaction_id = t.id) cp ON true
        WHERE t.id = p_id AND t.deleted_at IS NULL;
    WHEN 'purchase_order' THEN
        SELECT pu.business_id, jsonb_build_object(
            'type', 'purchase_order', 'title', 'Purchase order', 'number', public.fn_purchase_ref(pu), 'date', COALESCE(pu.ordered_at, pu.date),
            'party', jsonb_strip_nulls(jsonb_build_object('label', 'Supplier', 'name', COALESCE(NULLIF(s.company, ''), pu.supplier_name),
                     'phone', s.phone, 'email', s.email)),
            'details', jsonb_build_array(
                jsonb_build_array('Ordered by', COALESCE(pu.created_by, '')),
                jsonb_build_array('Deliver by', COALESCE(to_char(pu.supplier_expected_date, 'DD Mon YYYY'), ''))),
            'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', it.name, 'unit', it.unit, 'quantity', it.quantity,
                       'unitPrice', it.price, 'total', round(it.quantity * it.price, 2)) ORDER BY it.created_at)
                       FROM public.purchase_items it WHERE it.purchase_id = pu.id), '[]'),
            'totals', '[]'::jsonb,
            'total', COALESCE(pu.approved_amount, pu.total_amount), 'notes', NULLIF(pu.notes, ''),
            'supplierId', pu.supplier_id, 'supplierName', COALESCE(NULLIF(s.company, ''), pu.supplier_name))
        INTO v_business, v
        FROM public.purchases pu LEFT JOIN public.suppliers s ON s.id = pu.supplier_id WHERE pu.id = p_id;
    WHEN 'statement' THEN
        SELECT * INTO v_cust FROM public.customers WHERE id = p_id AND deleted_at IS NULL;
        IF FOUND THEN
            v_business := v_cust.business_id;
            v := jsonb_build_object(
                'type', 'statement', 'title', 'Account statement',
                'number', COALESCE(NULLIF(v_cust.account_number, ''), upper(left(replace(v_cust.id::text, '-', ''), 8))),
                'date', current_date,
                'party', jsonb_strip_nulls(jsonb_build_object('label', 'Customer', 'name', v_cust.name, 'phone', v_cust.phone, 'email', v_cust.email)),
                'details', jsonb_build_array(jsonb_build_array('Period', to_char(current_date - 90, 'DD Mon YYYY') || ' to ' || to_char(current_date, 'DD Mon YYYY'))),
                'period', to_char(current_date - 90, 'DD Mon YYYY') || ' to ' || to_char(current_date, 'DD Mon YYYY'),
                'statement', true,
                'opening', COALESCE((SELECT l.debt_balance FROM public.customer_ledger l
                                     WHERE l.customer_id = v_cust.id AND l.created_at < current_date - 90
                                     ORDER BY l.created_at DESC LIMIT 1), 0),
                'lines', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'at') FROM (
                    SELECT jsonb_build_object('at', l.created_at, 'date', to_char(l.created_at AT TIME ZONE 'Africa/Nairobi', 'DD Mon'),
                           'name', initcap(replace(l.type, '_', ' ')) || COALESCE(' ' || NULLIF(l.ref_no, ''), ''),
                           'total', l.amount, 'balanceAfter', l.debt_balance) AS x
                    FROM public.customer_ledger l
                    WHERE l.customer_id = v_cust.id AND l.created_at >= current_date - 90
                    ORDER BY l.created_at DESC LIMIT 200) y), '[]'),
                'totals', jsonb_build_array(jsonb_build_object('label', 'Wallet', 'amount', NULLIF(v_cust.wallet_balance, 0))),
                'total', v_cust.debt_balance, 'balance', v_cust.debt_balance,
                'status', CASE WHEN v_cust.debt_balance > 0 THEN 'unpaid' ELSE 'paid' END,
                'customerId', v_cust.id);
        END IF;
    WHEN 'subscription_receipt' THEN
        RETURN public.fn_platform_receipt_doc(p_id);
    ELSE
        RAISE EXCEPTION 'Unknown document type %', p_type;
    END CASE;

    IF v IS NULL THEN
        RETURN NULL;
    END IF;
    -- Totals with no amount are dropped; the file is named after the document's own number.
    v := v || jsonb_build_object(
        'totals', COALESCE((SELECT jsonb_agg(t) FROM jsonb_array_elements(v->'totals') t WHERE t->'amount' <> 'null'::jsonb), '[]'),
        'details', COALESCE((SELECT jsonb_agg(d) FROM jsonb_array_elements(v->'details') d WHERE d->>1 <> ''), '[]'),
        'filename', CASE WHEN p_type = 'statement' THEN 'STATEMENT-' ELSE '' END
                    || regexp_replace(COALESCE(v->>'number', p_type), '[^A-Za-z0-9._-]+', '-', 'g')
                    || CASE WHEN p_type = 'statement' THEN '-' || to_char(current_date, 'YYYYMMDD') ELSE '' END || '.pdf',
        'businessId', v_business);
    RETURN jsonb_build_object('doc', v, 'shop', CASE WHEN v_business IS NOT NULL THEN public.fn_email_shop(v_business) END);
END;
$$;

-- Queued when the payment is committed: the days it bought are placed after the row is inserted,
-- so before this the receipt email left its dates blank.
DROP TRIGGER IF EXISTS trg_email_platform_payment ON public.platform_payments;
CREATE CONSTRAINT TRIGGER trg_email_platform_payment AFTER INSERT OR UPDATE OF approved_at, tenant_id ON public.platform_payments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_email_platform_payment();

-- Reminders say the last day paid for, and what the next bill is made of.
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
                                       'paidUntil', t.end_on - 1, 'daysLeft', t.end_on - v_today, 'bill', public.fn_next_bill(t.tenant_id)),
                    'renewal:' || t.tenant_id || ':' || t.end_on || ':' || (t.end_on - v_today), r.user_id, NULL, 'tenant', t.tenant_id);
                v_n := v_n + 1;
            ELSIF t.status = 'active' AND t.billing_cycle IN ('monthly', 'annual') AND t.end_on IS NOT NULL
                  AND NOT t.auto_renew AND v_today - t.end_on = 1 THEN
                PERFORM public.fn_email_queue('subscription_expired', NULL, r.email, r.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(t.plan_name, t.plan_code),
                                       'paidUntil', t.end_on - 1, 'bill', public.fn_next_bill(t.tenant_id)),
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
 ('subscription_payment_received', 'billing', 'platform', 'billing', 'Subscription payment received', 'Receipt for a subscription payment, with the PDF: what was paid for, the dates it covers, the fee and the total.', 'The payment is confirmed.', 'The company owner', true, true, 'pdf', false, 0, 0, NULL, '{amount,plan_name,period_end,covers,receipt_number}', 30)
ON CONFLICT (kind) DO UPDATE SET description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, variables = EXCLUDED.variables;

-- ── 11. Modules approved earlier through "Request modules" ───────────────────────────────────
-- They sat in custom_limits and were never billed again. Owner's decision 2026-12-13: companies
-- start paying from their next bill, so they become add-ons. Nothing is charged for the days left,
-- and the owner can stop them before the due date. Only modules the company asked for, with a
-- price, on a monthly or yearly plan; anything we gave by hand stays free.
-- begin: bill requested modules
DO $bill$
DECLARE
    x record;
BEGIN
    FOR x IN
        SELECT s.tenant_id, array_agg(DISTINCT m.key) AS keys
        FROM public.tenant_subscriptions s
        JOIN public.plans p ON p.code = s.plan_code AND p.addons_allowed
        JOIN public.module_requests r ON r.tenant_id = s.tenant_id AND r.status = 'approved'
        JOIN public.plan_modules m ON m.key = r.module_key AND m.addable AND m.addon_monthly_price > 0 AND m.addon_annual_price > 0
        WHERE s.billing_cycle IN ('monthly', 'annual') AND s.custom_limits->'modules' ? m.key
        GROUP BY s.tenant_id
    LOOP
        UPDATE public.tenant_subscriptions SET
            addons = public.fn_clean_addons(plan_code, COALESCE(addons, '{}') || x.keys),
            next_addons = CASE WHEN next_plan_code IS NULL THEN NULL
                               ELSE public.fn_clean_addons(next_plan_code, COALESCE(next_addons, '{}') || x.keys) END,
            custom_limits = jsonb_set(custom_limits, '{modules}', (custom_limits->'modules') - x.keys),
            updated_at = now()
        WHERE tenant_id = x.tenant_id;
        PERFORM public.fn_platform_log(x.tenant_id, 'addons_set', jsonb_build_object('addons', x.keys, 'why', 'Requested modules are billed from the next bill'));
    END LOOP;
END $bill$;
-- end: bill requested modules
