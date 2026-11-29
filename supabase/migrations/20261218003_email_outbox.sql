-- Automatic customer emails (2026-11-29).
--
-- Customers get an email for every step of a website order, like other online shops:
--   order placed, payment received (the receipt), payment failed, being prepared, out for delivery
--   (with the rider's name), ready for pickup, completed, cancelled (including "your 30-minute hold
--   ended"), and a day after completion "How was your order?" asking them to rate the shop.
-- Also a welcome email once a website account's email is confirmed, and advert emails for a
-- marketing campaign, only to customers who agreed to offers (one-click unsubscribe).
--
-- How it works:
--   * Every email is first a row in email_outbox (server-only). Triggers on online_orders queue the
--     order emails, so every path that changes an order (payment callbacks, staff, riders, the
--     customer, the hold expiry) sends the same emails without its own email code.
--   * dedupe_key makes each email unique: a replayed callback or a status set twice never sends
--     twice.
--   * Opt-outs are checked when queued and again when sent (fn_contact_allowed): order emails follow
--     the customer's "service" choice, adverts their "promotions" choice; the welcome always goes.
--   * Every minute run_email_drain calls the email-drain edge function, which claims a batch, sends
--     through Resend (SMTP as fallback) and records the result. Failures retry 5 times with a
--     growing wait. Order and account emails go first; adverts are capped per day.
--   * An email problem never stops an order or a payment: queueing swallows its own errors.
--   * The amounts in an email are read from the order row, the same record the books use.
-- No money moves here, so there is no books entry.

-- ── Outbox ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_outbox (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('order_placed', 'payment_received', 'payment_failed', 'order_preparing',
        'out_for_delivery', 'ready_for_pickup', 'order_completed', 'order_cancelled', 'review_request',
        'welcome', 'promotion')),
    purpose text NOT NULL CHECK (purpose IN ('service', 'promotion', 'account')),
    to_email text,
    to_name text,
    customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
    account_id uuid,
    order_id uuid REFERENCES public.online_orders(id) ON DELETE CASCADE,
    campaign_id uuid REFERENCES public.marketing_campaigns(id) ON DELETE SET NULL,
    payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    dedupe_key text NOT NULL UNIQUE,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
    attempts integer NOT NULL DEFAULT 0,
    send_after timestamptz NOT NULL DEFAULT now(),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    locked_until timestamptz,
    last_error text,
    provider_id text,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_outbox_due_idx ON public.email_outbox (next_attempt_at)
    WHERE status IN ('queued', 'sending');
CREATE INDEX IF NOT EXISTS email_outbox_order_idx ON public.email_outbox (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_outbox_campaign_idx ON public.email_outbox (campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_outbox_business_idx ON public.email_outbox (business_id, created_at DESC);
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_outbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_outbox TO service_role;

ALTER TABLE public.marketing_campaigns ADD COLUMN IF NOT EXISTS emailed_at timestamptz;

-- ── Queueing ──────────────────────────────────────────────────────────────────────────────
-- The shop details every email shows (name, colour, contacts, website address).
CREATE OR REPLACE FUNCTION public.fn_email_shop(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'name', b.name,
        'color', b.primary_color,
        'email', NULLIF(trim(b.contact_email), ''),
        'phone', NULLIF(trim(b.contact_phone), ''),
        'address', NULLIF(trim(b.address), ''),
        'host', public.fn_website_home_host(b.id),
        'slug', b.website_slug))
    FROM public.businesses b WHERE b.id = p_business_id;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_enqueue(
    p_business_id uuid, p_kind text, p_purpose text, p_to text, p_name text,
    p_customer_id uuid, p_account_id uuid, p_order_id uuid, p_campaign_id uuid,
    p_payload jsonb, p_dedupe text, p_send_after timestamptz DEFAULT now()
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_to text := lower(trim(COALESCE(p_to, '')));
    v_status text := 'queued';
    v_reason text;
BEGIN
    IF v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        v_status := 'skipped'; v_reason := 'No email address.';
    ELSIF p_purpose <> 'account'
          AND NOT public.fn_contact_allowed(p_business_id, NULL, v_to,
                                            CASE WHEN p_purpose = 'promotion' THEN 'promotion' ELSE 'service' END) THEN
        v_status := 'skipped'; v_reason := 'The customer turned these emails off.';
    END IF;

    INSERT INTO public.email_outbox (business_id, kind, purpose, to_email, to_name, customer_id, account_id,
                                     order_id, campaign_id, payload, dedupe_key, status, last_error,
                                     send_after, next_attempt_at)
    VALUES (p_business_id, p_kind, p_purpose, NULLIF(v_to, ''), left(p_name, 120), p_customer_id, p_account_id,
            p_order_id, p_campaign_id, COALESCE(p_payload, '{}'::jsonb), p_dedupe, v_status, v_reason,
            COALESCE(p_send_after, now()), COALESCE(p_send_after, now()))
    ON CONFLICT (dedupe_key) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
    -- An email must never stop the order, payment or sign-up that queued it.
    RAISE WARNING 'fn_email_enqueue %: %', p_dedupe, SQLERRM;
END;
$$;

-- Everything an order email shows, read from the order itself.
CREATE OR REPLACE FUNCTION public.fn_email_order_payload(p_order_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'shop', public.fn_email_shop(o.business_id),
        'orderId', o.id,
        'orderNumber', o.order_number,
        'status', o.status,
        'fulfilment', o.fulfilment,
        'address', o.delivery_address,
        'zone', o.delivery_zone,
        'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', i.product_name, 'unit', i.unit,
                                                'quantity', trim_scale(i.quantity), 'unitPrice', i.unit_price,
                                                'lineTotal', i.line_total) ORDER BY i.product_name)
            FROM public.online_order_items i WHERE i.order_id = o.id), '[]'::jsonb),
        'subtotal', o.subtotal,
        'deliveryFee', o.delivery_fee,
        'discount', o.discount,
        'pointsUsed', NULLIF(o.points_used, 0),
        'promoCode', o.promo_code,
        'total', o.total,
        'paymentMethod', o.payment_method,
        'paymentReference', COALESCE(o.mpesa_receipt, o.payment_reference),
        'receiptNumber', CASE WHEN o.transaction_id IS NOT NULL THEN public.fn_receipt_number(o.transaction_id) END,
        'rider', (SELECT e.name FROM public.employees e WHERE e.id = o.rider_id),
        'cancelReason', o.cancel_reason,
        'holdEndsAt', o.hold_expires_at,
        'createdAt', o.created_at))
    FROM public.online_orders o WHERE o.id = p_order_id;
$$;

-- Who an order email goes to: the website account's email (or its sign-in email).
CREATE OR REPLACE FUNCTION public.fn_email_queue_order(p_order public.online_orders, p_kind text, p_send_after timestamptz DEFAULT now())
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_email text;
    v_customer uuid;
BEGIN
    IF p_order.account_id IS NULL THEN
        RETURN;
    END IF;
    SELECT COALESCE(NULLIF(trim(a.email), ''), u.email), public.fn_account_customer(a.id, p_order.business_id)
    INTO v_email, v_customer
    FROM public.customer_accounts a
    LEFT JOIN auth.users u ON u.id = a.id
    WHERE a.id = p_order.account_id;

    PERFORM public.fn_email_enqueue(p_order.business_id, p_kind, 'service', v_email, p_order.customer_name,
        v_customer, p_order.account_id, p_order.id, NULL, public.fn_email_order_payload(p_order.id),
        'order:' || p_order.id || ':' || p_kind, p_send_after);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_email_queue_order %: %', p_order.id, SQLERRM;
END;
$$;

-- Order placed: deferred to the end of the transaction, because the order is inserted first and
-- its items and totals are filled in after (fn_build_online_order).
CREATE OR REPLACE FUNCTION public.fn_email_order_placed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_order public.online_orders;
BEGIN
    SELECT * INTO v_order FROM public.online_orders WHERE id = NEW.id;
    IF FOUND AND v_order.status IN ('pending_payment', 'payment_failed', 'paid') THEN
        PERFORM public.fn_email_queue_order(v_order, 'order_placed');
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_order_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NULL;
    END IF;
    CASE NEW.status
        WHEN 'paid' THEN PERFORM public.fn_email_queue_order(NEW, 'payment_received');
        WHEN 'payment_failed' THEN PERFORM public.fn_email_queue_order(NEW, 'payment_failed');
        WHEN 'preparing' THEN PERFORM public.fn_email_queue_order(NEW, 'order_preparing');
        WHEN 'out_for_delivery' THEN PERFORM public.fn_email_queue_order(NEW, 'out_for_delivery');
        WHEN 'ready_for_pickup' THEN PERFORM public.fn_email_queue_order(NEW, 'ready_for_pickup');
        WHEN 'completed' THEN
            PERFORM public.fn_email_queue_order(NEW, 'order_completed');
            PERFORM public.fn_email_queue_order(NEW, 'review_request', now() + interval '1 day');
        WHEN 'cancelled' THEN PERFORM public.fn_email_queue_order(NEW, 'order_cancelled');
        ELSE NULL;
    END CASE;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_email_order_placed ON public.online_orders;
CREATE CONSTRAINT TRIGGER trg_email_order_placed AFTER INSERT ON public.online_orders
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.fn_email_order_placed();
DROP TRIGGER IF EXISTS trg_email_order_status ON public.online_orders;
CREATE TRIGGER trg_email_order_status AFTER UPDATE OF status ON public.online_orders
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_order_status();

-- Welcome: once, when a website account has a confirmed email.
CREATE OR REPLACE FUNCTION public.fn_email_welcome(p_account_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_account public.customer_accounts;
    v_email text;
BEGIN
    SELECT * INTO v_account FROM public.customer_accounts WHERE id = p_account_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    SELECT u.email INTO v_email FROM auth.users u
    WHERE u.id = p_account_id AND u.email_confirmed_at IS NOT NULL;
    IF v_email IS NULL THEN
        RETURN;
    END IF;
    PERFORM public.fn_email_enqueue(v_account.business_id, 'welcome', 'account', v_email, v_account.name,
        v_account.customer_id, v_account.id, NULL, NULL,
        jsonb_build_object('shop', public.fn_email_shop(v_account.business_id)),
        'account:' || v_account.id || ':welcome');
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_email_welcome %: %', p_account_id, SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_welcome_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_welcome(NEW.id);
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_welcome_confirmed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL THEN
        PERFORM public.fn_email_welcome(NEW.id);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_email_welcome ON public.customer_accounts;
CREATE TRIGGER trg_email_welcome AFTER INSERT ON public.customer_accounts
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_welcome_account();
DROP TRIGGER IF EXISTS trg_email_welcome_confirmed ON auth.users;
CREATE TRIGGER trg_email_welcome_confirmed AFTER UPDATE OF email_confirmed_at ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_welcome_confirmed();

-- ── Advert emails for a marketing campaign ────────────────────────────────────────────────
-- Customers of the shop with an email who agreed to offers.
CREATE OR REPLACE FUNCTION public.fn_campaign_email_audience(p_business_id uuid)
RETURNS TABLE (customer_id uuid, email text, name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT DISTINCT ON (lower(trim(c.email))) c.id, lower(trim(c.email)), c.name
    FROM public.customers c
    WHERE c.business_id = p_business_id AND c.deleted_at IS NULL
      AND c.notify_promotions
      AND trim(COALESCE(c.email, '')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ORDER BY lower(trim(c.email)), c.created_at;
$$;

CREATE OR REPLACE FUNCTION public.staff_campaign_email_info(p_campaign_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c public.marketing_campaigns;
BEGIN
    SELECT * INTO c FROM public.marketing_campaigns WHERE id = p_campaign_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found.';
    END IF;
    PERFORM public.assert_permission(c.business_id, 'business.update', 'marketing.manage');
    RETURN jsonb_build_object(
        'audience', (SELECT count(*) FROM public.fn_campaign_email_audience(c.business_id)),
        'queued', (SELECT count(*) FROM public.email_outbox o WHERE o.campaign_id = c.id),
        'sent', (SELECT count(*) FROM public.email_outbox o WHERE o.campaign_id = c.id AND o.status = 'sent'),
        'emailedAt', c.emailed_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_queue_campaign_email(p_campaign_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c public.marketing_campaigns;
    v_creative public.marketing_creatives;
    v_image text;
    v_payload jsonb;
    v_before integer;
    v_after integer;
BEGIN
    SELECT * INTO c FROM public.marketing_campaigns WHERE id = p_campaign_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Campaign not found.';
    END IF;
    PERFORM public.assert_permission(c.business_id, 'business.update', 'marketing.manage');
    IF c.state <> 'live' OR (c.ends_at IS NOT NULL AND c.ends_at <= now()) THEN
        RAISE EXCEPTION 'Only a live campaign can be emailed. Publish it first.';
    END IF;

    SELECT * INTO v_creative FROM public.marketing_creatives mc
    WHERE mc.campaign_id = c.id AND NOT mc.hidden
    ORDER BY (mc.media_id IS NULL), mc.position LIMIT 1;
    SELECT m.url INTO v_image FROM public.website_media m WHERE m.id = v_creative.media_id AND m.kind = 'image';

    v_payload := jsonb_strip_nulls(jsonb_build_object(
        'shop', public.fn_email_shop(c.business_id),
        'campaign', c.name,
        'headline', COALESCE(NULLIF(v_creative.headline, ''), c.name),
        'body', COALESCE(NULLIF(v_creative.body, ''), c.description),
        'discountLabel', c.discount_label,
        'ctaLabel', COALESCE(NULLIF(v_creative.cta_label, ''), NULLIF(c.cta_label, ''), 'Shop now'),
        'landing', CASE WHEN c.cta_kind = 'landing' THEN c.landing_slug END,
        'link', CASE WHEN c.cta_kind = 'link' THEN c.cta_target END,
        'image', v_image,
        'imageAlt', v_creative.alt_text,
        'endsAt', c.ends_at));

    SELECT count(*) INTO v_before FROM public.email_outbox WHERE campaign_id = c.id;
    -- Run again later, it only adds customers who opted in since.
    PERFORM public.fn_email_enqueue(c.business_id, 'promotion', 'promotion', a.email, a.name, a.customer_id,
                                    NULL, NULL, c.id, v_payload,
                                    'campaign:' || c.id || ':' || a.email)
    FROM public.fn_campaign_email_audience(c.business_id) a;
    SELECT count(*) INTO v_after FROM public.email_outbox WHERE campaign_id = c.id;

    UPDATE public.marketing_campaigns SET emailed_at = now() WHERE id = c.id;
    RETURN v_after - v_before;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_unsubscribe_promotions(p_customer_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE public.customers SET notify_promotions = FALSE WHERE id = p_customer_id;
    -- Adverts not yet sent to them are dropped.
    UPDATE public.email_outbox SET status = 'skipped', last_error = 'Unsubscribed.'
    WHERE customer_id = p_customer_id AND purpose = 'promotion' AND status = 'queued';
    RETURN FOUND OR EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id);
END;
$$;

-- ── Sending ───────────────────────────────────────────────────────────────────────────────
-- A batch for the sender. Order and account emails first; adverts only up to what is left of
-- today's cap (Resend's free plan sends 100 a day). A row stuck in 'sending' (the sender crashed)
-- is taken again after 5 minutes.
CREATE OR REPLACE FUNCTION public.fn_email_claim_batch(p_limit integer DEFAULT 25, p_promo_cap integer DEFAULT 80)
RETURNS SETOF public.email_outbox
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_promo_left integer;
BEGIN
    SELECT GREATEST(0, p_promo_cap - count(*)) INTO v_promo_left FROM public.email_outbox
    WHERE purpose = 'promotion' AND (status = 'sending' OR (status = 'sent' AND sent_at >= date_trunc('day', now())));

    RETURN QUERY
    WITH locked AS (
        SELECT o.id, o.purpose, o.next_attempt_at
        FROM public.email_outbox o
        WHERE (o.status = 'queued' OR (o.status = 'sending' AND o.locked_until < now()))
          AND o.send_after <= now() AND o.next_attempt_at <= now()
        ORDER BY (o.purpose = 'promotion'), o.next_attempt_at
        LIMIT GREATEST(1, LEAST(p_limit, 100)) * 2
        FOR UPDATE SKIP LOCKED
    ), due AS (
        SELECT l.id, l.purpose,
               row_number() OVER (PARTITION BY (l.purpose = 'promotion') ORDER BY l.next_attempt_at) AS n
        FROM locked l
    ), picked AS (
        SELECT d.id FROM due d
        WHERE d.purpose <> 'promotion' OR d.n <= v_promo_left
        ORDER BY (d.purpose = 'promotion'), d.n
        LIMIT GREATEST(1, LEAST(p_limit, 100))
    )
    UPDATE public.email_outbox o
    SET status = 'sending', attempts = o.attempts + 1, locked_until = now() + interval '5 minutes'
    FROM picked WHERE o.id = picked.id
    RETURNING o.*;
END;
$$;

-- The sender's result. A failure waits 2, 4, 8, 16 minutes, then gives up after 5 tries.
CREATE OR REPLACE FUNCTION public.fn_email_mark(p_id uuid, p_status text, p_provider_id text DEFAULT NULL, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_status NOT IN ('sent', 'failed', 'skipped') THEN
        RAISE EXCEPTION 'Unknown email status %', p_status;
    END IF;
    UPDATE public.email_outbox
    SET status = CASE WHEN p_status = 'failed' AND attempts < 5 THEN 'queued' ELSE p_status END,
        next_attempt_at = CASE WHEN p_status = 'failed' THEN now() + make_interval(mins => power(2, attempts)::int) ELSE next_attempt_at END,
        locked_until = NULL,
        provider_id = COALESCE(p_provider_id, provider_id),
        last_error = CASE WHEN p_status = 'sent' THEN NULL ELSE left(p_error, 500) END,
        sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE sent_at END
    WHERE id = p_id AND status = 'sending';
END;
$$;

-- Every minute (pg_cron): wake the email-drain edge function when something is due.
CREATE OR REPLACE FUNCTION public.run_email_drain() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.email_outbox
        WHERE (status = 'queued' OR (status = 'sending' AND locked_until < now()))
          AND send_after <= now() AND next_attempt_at <= now()
    ) THEN
        RETURN;
    END IF;
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RAISE WARNING 'run_email_drain: Vault secrets project_url and service_role_key are not set.';
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/email-drain',
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'run_email_drain: %', SQLERRM;
END;
$$;

-- ── Watchdog: emails failing or stuck reach Telegram ──────────────────────────────────────
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_storage_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_storage_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_failed integer;
    v_stuck integer;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_storage_checks();

    SELECT count(*) INTO v_failed FROM public.email_outbox
    WHERE status = 'failed' AND created_at > now() - interval '24 hours';
    SELECT count(*) INTO v_stuck FROM public.email_outbox
    WHERE status IN ('queued', 'sending') AND send_after < now() - interval '15 minutes';
    check_key := 'email:delivery';
    problem := NULL;
    IF v_failed > 0 OR v_stuck > 0 THEN
        problem := concat_ws(' ',
            CASE WHEN v_failed > 0 THEN v_failed || ' customer emails failed in the last day.' END,
            CASE WHEN v_stuck > 0 THEN v_stuck || ' are waiting over 15 minutes.' END,
            'Check the RESEND_API_KEY secret, the sending domain in Resend, and the email-drain function logs.');
    END IF;
    RETURN NEXT;
END;
$$;

-- ── Who may call what ─────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY[
        'fn_email_shop(uuid)',
        'fn_email_enqueue(uuid, text, text, text, text, uuid, uuid, uuid, uuid, jsonb, text, timestamptz)',
        'fn_email_order_payload(uuid)',
        'fn_email_queue_order(public.online_orders, text, timestamptz)',
        'fn_email_order_placed()', 'fn_email_order_status()',
        'fn_email_welcome(uuid)', 'fn_email_welcome_account()', 'fn_email_welcome_confirmed()',
        'fn_campaign_email_audience(uuid)', 'fn_unsubscribe_promotions(uuid)',
        'fn_email_claim_batch(integer, integer)', 'fn_email_mark(uuid, text, text, text)',
        'run_email_drain()', 'ops_watchdog_checks()', 'ops_watchdog_storage_checks()']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
    FOREACH f IN ARRAY ARRAY['staff_campaign_email_info(uuid)', 'staff_queue_campaign_email(uuid)']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END LOOP;
END;
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('email-drain') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-drain')$q$;
        PERFORM cron.schedule('email-drain', '* * * * *', $job$SELECT public.run_email_drain()$job$);
    END IF;
END $$;
