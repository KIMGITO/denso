-- 20261231022_platform_whole_shillings
-- Plans and platform payments are in whole shillings (bug 2026-12-10).
--
-- Found: an M-Pesa prompt can only ask for whole shillings, but platform prices carried cents.
-- fn_platform_fee rounded the payment fee UP TO THE CENT, add-on prices (a % of a plan price),
-- VAT and part-period upgrades were kept to 2 decimals, and typed plan prices could have cents.
-- So the amount sent to Paystack (M-Pesa prompt or card page) could be e.g. KSh 3,045.23.
--
-- Now every amount the platform charges is a whole number of shillings, at its source:
--   * the payment fee is rounded up to the next whole shilling;
--   * plan prices, add-on prices, the checkout lines (plan, add-ons, set-up, VAT), upgrades,
--     renewals and maintenance amounts are whole shillings (typed cents are refused);
--   * platform_start_attempt refuses to ask for an amount with cents;
--   * the tables refuse new prices, fees and amounts with cents.
-- Money still shows with 2 decimals (KSh 3,046.00), as the number rules say.
-- Existing data: plan prices are rounded to the nearest shilling, add-on prices worked out again,
-- and open, unpaid charges with cents are closed; the checkout makes a new whole-shilling charge
-- the next time it is opened. Paid charges and payments already received are not touched.

-- 1. Functions ----------------------------------------------------------------------------------
-- fn_platform_fee: the fee is rounded up to a whole shilling (was: up to the cent).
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
    RETURN ceil((p_price + r.flat) / (1 - r.percent / 100)) - p_price;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_fee(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_platform_fee(text, numeric) TO authenticated, service_role;

-- fn_addon_reprice: add-on prices (a % of the plan price) are whole shillings.
CREATE OR REPLACE FUNCTION public.fn_addon_reprice()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
    UPDATE public.plan_modules m SET
        addon_monthly_price = round(p.monthly_price * m.addon_pct / 100),
        addon_annual_price = round(p.annual_price * m.addon_pct / 100)
    FROM public.plans p
    WHERE p.code = m.included_from AND m.addon_pct IS NOT NULL AND p.monthly_price IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.fn_addon_reprice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_addon_reprice() TO service_role;

-- platform_update_plan_prices: plan prices are whole shillings; cents are refused, not rounded away.
CREATE OR REPLACE FUNCTION public.platform_update_plan_prices(
    p_plan_code text, p_monthly numeric, p_annual numeric, p_one_time numeric, p_setup_fee numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_monthly <> trunc(p_monthly) OR p_annual <> trunc(p_annual) OR p_one_time <> trunc(p_one_time)
       OR COALESCE(p_setup_fee, 0) <> trunc(COALESCE(p_setup_fee, 0)) THEN
        RAISE EXCEPTION 'Prices are in whole shillings (no cents).';
    END IF;
    UPDATE public.plans SET
        monthly_price = round(p_monthly), annual_price = round(p_annual),
        one_time_price = round(p_one_time), setup_fee = round(COALESCE(p_setup_fee, 0)),
        updated_at = now()
    WHERE code = p_plan_code;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown plan.';
    END IF;
    PERFORM public.fn_addon_reprice();
    PERFORM public.fn_platform_log(NULL, 'plan_prices', jsonb_build_object('plan', p_plan_code,
        'monthly', p_monthly, 'annual', p_annual, 'one_time', p_one_time, 'setup_fee', p_setup_fee));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_plan_prices(text, numeric, numeric, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_plan_prices(text, numeric, numeric, numeric, numeric) TO authenticated, service_role;

-- fn_checkout_price: every line (plan, add-ons, set-up, VAT) is whole shillings, so the total is too.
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
                                             'amount', round(v_plan_price));
    v_sub := round(v_plan_price);
    FOR m IN SELECT pm.name, CASE p_cycle WHEN 'annual' THEN pm.addon_annual_price ELSE pm.addon_monthly_price END AS price
             FROM public.plan_modules pm WHERE pm.key = ANY (v_addons) ORDER BY pm.name LOOP
        IF m.price IS NULL OR m.price <= 0 THEN
            RAISE EXCEPTION 'The % add-on has no price yet. Ask us.', m.name;
        END IF;
        v_lines := v_lines || jsonb_build_object('label', m.name || ' add-on', 'amount', round(m.price));
        v_sub := v_sub + round(m.price);
    END LOOP;
    IF p_with_setup AND COALESCE(p.setup_fee, 0) > 0 THEN
        v_setup := round(p.setup_fee);
        v_lines := v_lines || jsonb_build_object('label', 'Set-up, once', 'amount', v_setup);
    END IF;
    SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
    v_vat_amt := round((v_sub + v_setup) * COALESCE(v_vat, 0) / 100);
    IF v_vat_amt > 0 THEN
        v_lines := v_lines || jsonb_build_object('label', 'VAT ' || v_vat || '%', 'amount', v_vat_amt);
    END IF;
    -- A month buys 30 days and a year 365, as fn_platform_days_for works it out.
    RETURN jsonb_build_object('price', v_sub + v_setup + v_vat_amt, 'lines', v_lines, 'addons', to_jsonb(v_addons),
                              'days', CASE p_cycle WHEN 'annual' THEN 365 ELSE 30 END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_checkout_price(text, text, text[], boolean) FROM PUBLIC, anon, authenticated;

-- start_upgrade_checkout: the part-period difference and its VAT are whole shillings.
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
        v_diff := round((v_new_day - COALESCE(v_old_day, 0)) * v_days_left);
        IF v_diff < 1 THEN
            RETURN jsonb_build_object('no_charge', true);
        END IF;
        SELECT name INTO v_plan_name FROM public.plans WHERE code = p_plan_code;
        v_lines := jsonb_build_array(jsonb_build_object(
            'label', CASE WHEN p_plan_code = s.plan_code THEN 'New add-ons' ELSE 'Move to ' || v_plan_name END
                     || ', ' || v_days_left || CASE WHEN v_days_left = 1 THEN ' day' ELSE ' days' END || ' to your paid-up date',
            'amount', v_diff));
        SELECT COALESCE(vat_percent, 0) INTO v_vat FROM public.platform_settings WHERE id;
        v_vat_amt := round(v_diff * v_vat / 100);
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

-- owner_start_charge: renewals and add-on months are whole shillings.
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

-- platform_set_maintenance_due: an amount due is whole shillings; cents are refused.
CREATE OR REPLACE FUNCTION public.platform_set_maintenance_due(p_tenant_id uuid, p_amount numeric, p_note text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter the amount due.'; END IF;
    IF p_amount <> trunc(p_amount) THEN RAISE EXCEPTION 'Amounts are in whole shillings (no cents).'; END IF;
    IF length(btrim(COALESCE(p_note, ''))) < 3 THEN RAISE EXCEPTION 'Say what the charge is for.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND archived_at IS NULL) THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    INSERT INTO public.platform_charges (tenant_id, kind, price, note)
    VALUES (p_tenant_id, 'maintenance', p_amount, btrim(p_note)) RETURNING id INTO v_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'maintenance_due', jsonb_build_object('charge', v_id, 'amount', p_amount));
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_maintenance_due(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_maintenance_due(uuid, numeric, text) TO authenticated;

-- platform_start_attempt: M-Pesa and Paystack are only ever asked for whole shillings.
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
    IF v_due <> trunc(v_due) THEN
        RAISE EXCEPTION 'The amount left to pay has cents (%). Ask us to correct it; payments are in whole shillings.', v_due;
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

-- 2. Existing prices -----------------------------------------------------------------------------
UPDATE public.plans SET
    monthly_price = round(monthly_price), annual_price = round(annual_price),
    one_time_price = round(one_time_price), setup_fee = round(setup_fee)
WHERE monthly_price <> trunc(monthly_price) OR annual_price <> trunc(annual_price)
   OR one_time_price <> trunc(one_time_price) OR setup_fee <> trunc(setup_fee);
SELECT public.fn_addon_reprice();
UPDATE public.plan_modules SET
    addon_monthly_price = round(addon_monthly_price), addon_annual_price = round(addon_annual_price)
WHERE addon_monthly_price <> trunc(addon_monthly_price) OR addon_annual_price <> trunc(addon_annual_price);

-- Open charges with cents and nothing paid on them: closed (the app asks for a fresh one).
-- A pending payment attempt on such a charge is closed with it.
UPDATE public.platform_checkouts k SET status = 'failed'
FROM public.platform_charges c
WHERE k.charge_id = c.id AND k.status = 'pending' AND c.status = 'open' AND c.price <> trunc(c.price)
  AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);
UPDATE public.platform_charges c SET status = 'cancelled', cancelled_at = now()
WHERE c.status = 'open' AND c.price <> trunc(c.price)
  AND NOT EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.charge_id = c.id AND x.voided_at IS NULL);

-- 3. The tables refuse cents from now on --------------------------------------------------------
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_whole_shillings;
ALTER TABLE public.plans ADD CONSTRAINT plans_whole_shillings CHECK (
    (monthly_price IS NULL OR monthly_price = trunc(monthly_price))
    AND (annual_price IS NULL OR annual_price = trunc(annual_price))
    AND (one_time_price IS NULL OR one_time_price = trunc(one_time_price))
    AND (setup_fee IS NULL OR setup_fee = trunc(setup_fee)));
ALTER TABLE public.plan_modules DROP CONSTRAINT IF EXISTS plan_modules_whole_shillings;
ALTER TABLE public.plan_modules ADD CONSTRAINT plan_modules_whole_shillings CHECK (
    (addon_monthly_price IS NULL OR addon_monthly_price = trunc(addon_monthly_price))
    AND (addon_annual_price IS NULL OR addon_annual_price = trunc(addon_annual_price)));
-- Charges and payment attempts: checked when an amount is written, so older rows with cents can
-- still be approved or closed (a NOT VALID check would refuse those status changes).
CREATE OR REPLACE FUNCTION public.fn_platform_whole_shillings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF TG_TABLE_NAME = 'platform_charges' THEN
        IF NEW.price <> trunc(NEW.price) THEN
            RAISE EXCEPTION 'Platform charges are in whole shillings (no cents).';
        END IF;
    ELSIF NEW.price_part <> trunc(NEW.price_part) OR NEW.fee <> trunc(NEW.fee) OR NEW.amount <> trunc(NEW.amount) THEN
        RAISE EXCEPTION 'Payments are in whole shillings (no cents).';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_platform_whole_shillings() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_platform_charges_whole_shillings ON public.platform_charges;
CREATE TRIGGER trg_platform_charges_whole_shillings
    BEFORE INSERT OR UPDATE OF price ON public.platform_charges
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_whole_shillings();
DROP TRIGGER IF EXISTS trg_platform_checkouts_whole_shillings ON public.platform_checkouts;
CREATE TRIGGER trg_platform_checkouts_whole_shillings
    BEFORE INSERT OR UPDATE OF price_part, fee, amount ON public.platform_checkouts
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_whole_shillings();
