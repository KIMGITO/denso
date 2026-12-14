-- 20261231044_guest_orders_tracking.sql
-- Guest checkout that works, a public status link for every order, and guest orders moving to a
-- later account (owner, 2026-12-13).
--
--   * online_orders.tracking_token: a long random link secret per order.
--   * order_status_by_token / find_order_status: what anyone with the link, or the order number and
--     phone, may see. No address, no email, phone partly hidden. Read only.
--   * claim_guest_orders: a signed-in account takes guest orders placed on the same device (the website
--     keeps their links only for orders it placed as a guest), or whose email
--     is the account's verified one. A matching phone number is never enough (phones are not verified).
--   * Guest logins come from shop-auth with app_metadata.guest and metadata guest_email (never
--     real_email, so the address can still sign up). Nothing is mailed to their placeholder address.
--
-- Reverse: SELECT cron.unschedule('guest-login-cleanup'); restore fn_signup_create_customer (20261231003), fn_email_queue_order and
-- fn_email_welcome (20261218003); DROP FUNCTION fn_email_order_payload(uuid) and rename
-- fn_email_order_payload_core back; drop the three new RPCs and online_orders.tracking_token.

ALTER TABLE public.online_orders ADD COLUMN IF NOT EXISTS tracking_token text NOT NULL
    DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
CREATE UNIQUE INDEX IF NOT EXISTS idx_online_orders_tracking_token ON public.online_orders (tracking_token);

-- Only the server writes app_metadata, so an account holder can't call themselves a guest.
CREATE OR REPLACE FUNCTION public.fn_is_guest(p_uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT u.raw_app_meta_data->>'guest' = 'true' FROM auth.users u WHERE u.id = p_uid), false);
$$;
REVOKE ALL ON FUNCTION public.fn_is_guest(uuid) FROM PUBLIC, anon, authenticated;

-- The public view of one order.
-- The link secret is only given back to someone who already has it (p_with_token): a lookup by
-- number and phone must never hand it out, or the finder could claim the order with it.
CREATE OR REPLACE FUNCTION public.fn_order_public(p_order public.online_orders, p_with_token boolean) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_digits text := regexp_replace(COALESCE(p_order.customer_phone, ''), '\D', '', 'g');
BEGIN
    IF v_digits ~ '^254\d{9}$' THEN v_digits := '0' || substr(v_digits, 4); END IF;
    RETURN jsonb_build_object(
        'orderNumber', p_order.order_number,
        'status', p_order.status,
        'fulfilment', p_order.fulfilment,
        'total', p_order.total,
        'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', i.product_name, 'quantity', trim_scale(i.quantity),
                                                'unit', i.unit, 'lineTotal', i.line_total) ORDER BY i.product_name)
            FROM public.online_order_items i WHERE i.order_id = p_order.id), '[]'::jsonb),
        'customerName', split_part(trim(p_order.customer_name), ' ', 1),
        'phoneMasked', CASE WHEN length(v_digits) >= 7 THEN left(v_digits, 4) || ' *** ' || right(v_digits, 3) ELSE '' END,
        'guest', public.fn_is_guest(p_order.account_id),
        'token', CASE WHEN p_with_token THEN p_order.tracking_token END,
        'createdAt', p_order.created_at);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_order_public(public.online_orders, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.order_status_by_token(p_slug text, p_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.fn_order_public(o, true) FROM public.online_orders o
    JOIN public.businesses b ON b.id = o.business_id
    WHERE o.tracking_token = p_token AND COALESCE(b.tenant_id, b.id) = public.fn_shop_tenant(p_slug);
$$;

-- Order numbers are short, so tries are limited. Per network first, so one person guessing can't
-- lock the real customer out; a high limit across all networks stops guessing from many places.
-- A wrong guess answers NULL (not an error), so the count is kept.
CREATE OR REPLACE FUNCTION public.fn_request_network() RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT COALESCE(NULLIF(trim(h->>'cf-connecting-ip'), ''), NULLIF(trim(split_part(h->>'x-forwarded-for', ',', 1)), ''), '')
    FROM (SELECT COALESCE(NULLIF(current_setting('request.headers', true), ''), '{}')::json AS h) x;
$$;
REVOKE ALL ON FUNCTION public.fn_request_network() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.find_order_status(p_slug text, p_number text, p_phone text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_tenant uuid := public.fn_shop_tenant(p_slug);
    v_number text := upper(regexp_replace(COALESCE(p_number, ''), '[^A-Za-z0-9]', '', 'g'));
    v_key text := public.fn_phone_key(p_phone);
    v_net text := public.fn_request_network();
    v_order public.online_orders;
BEGIN
    IF v_tenant IS NULL OR v_number = '' OR v_key IS NULL THEN
        RETURN NULL;
    END IF;
    IF NOT public.check_rate_limit('track:net:' || v_net, 60, 600)
       OR NOT public.check_rate_limit('track:n:' || v_tenant || ':' || v_number || ':' || v_net, 10, 600)
       OR NOT public.check_rate_limit('track:p:' || v_tenant || ':' || v_key || ':' || v_net, 10, 600)
       OR NOT public.check_rate_limit('track:n:' || v_tenant || ':' || v_number, 100, 600)
       OR NOT public.check_rate_limit('track:p:' || v_tenant || ':' || v_key, 100, 600) THEN
        RAISE EXCEPTION 'Too many tries. Please wait a few minutes.';
    END IF;
    SELECT o.* INTO v_order FROM public.online_orders o
    JOIN public.businesses b ON b.id = o.business_id
    WHERE upper(o.order_number::text) = v_number AND COALESCE(b.tenant_id, b.id) = v_tenant
      AND public.fn_phone_key(o.customer_phone) = v_key
    ORDER BY o.created_at DESC LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    RETURN public.fn_order_public(v_order, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_guest_orders(p_slug text, p_tokens text[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_tenant uuid := public.fn_shop_tenant(p_slug);
    v_email text;
    v_count integer;
BEGIN
    IF v_uid IS NULL OR public.fn_is_guest(v_uid) THEN
        RAISE EXCEPTION 'Sign in to an account first.';
    END IF;
    -- A shopper of this company only; shopper_logins is written by the server.
    SELECT CASE WHEN u.email_confirmed_at IS NOT NULL THEN l.email END INTO v_email
    FROM public.shopper_logins l JOIN auth.users u ON u.id = l.auth_user_id
    WHERE l.auth_user_id = v_uid AND l.tenant_id = v_tenant;
    IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.customer_accounts WHERE id = v_uid) THEN
        RETURN 0;
    END IF;
    -- The guest's email is the one saved when their login was made (customer_accounts, which they
    -- can't change), not their login metadata, which they can.
    UPDATE public.online_orders o SET account_id = v_uid
    FROM auth.users g, public.customer_accounts ga, public.businesses b
    WHERE g.id = o.account_id AND g.raw_app_meta_data->>'guest' = 'true' AND ga.id = g.id
      AND b.id = o.business_id AND COALESCE(b.tenant_id, b.id) = v_tenant
      AND (o.tracking_token = ANY (COALESCE(p_tokens, '{}'::text[]))
           OR (v_email IS NOT NULL AND v_email <> '' AND lower(trim(ga.email)) = v_email));
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.order_status_by_token(text, text), public.find_order_status(text, text, text),
    public.claim_guest_orders(text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_status_by_token(text, text), public.find_order_status(text, text, text)
    TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_guest_orders(text, text[]) TO authenticated;

-- Staff doing support copy an order's status link: the shop's home address, for anyone who may see
-- online orders (website_address_info is owners and admins only).
CREATE OR REPLACE FUNCTION public.shop_status_host(p_business_id uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.has_permission(p_business_id, VARIADIC ARRAY['online_store.view']) THEN
        RAISE EXCEPTION 'Your role does not allow this.';
    END IF;
    RETURN public.fn_website_home_host(p_business_id);
END;
$$;
REVOKE ALL ON FUNCTION public.shop_status_host(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_status_host(uuid) TO authenticated;

-- Guest logins nobody ordered with are removed after a day, with their empty customer record, so
-- junk sign-ups don't pile up. Anything with an order or a message stays.
CREATE OR REPLACE FUNCTION public.run_guest_login_cleanup(p_older_than interval DEFAULT INTERVAL '1 day')
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_row record;
    v_removed integer := 0;
BEGIN
    FOR v_row IN
        SELECT u.id, a.customer_id FROM auth.users u
        LEFT JOIN public.customer_accounts a ON a.id = u.id
        WHERE u.raw_app_meta_data->>'guest' = 'true' AND u.created_at < now() - p_older_than
          AND NOT EXISTS (SELECT 1 FROM public.online_orders o WHERE o.account_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM public.customer_messages m WHERE m.account_id = u.id)
        LIMIT 1000
    LOOP
        BEGIN
            DELETE FROM public.customer_accounts WHERE id = v_row.id;
            DELETE FROM auth.users WHERE id = v_row.id;
            v_removed := v_removed + 1;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'run_guest_login_cleanup %: %', v_row.id, SQLERRM;
            CONTINUE;
        END;
        -- The customer record goes too, unless something else (a sale, a debt) uses it.
        BEGIN
            DELETE FROM public.customers c WHERE c.id = v_row.customer_id
              AND NOT EXISTS (SELECT 1 FROM public.customer_accounts a WHERE a.customer_id = c.id);
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END LOOP;
    RETURN v_removed;
END;
$$;
REVOKE ALL ON FUNCTION public.run_guest_login_cleanup(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_guest_login_cleanup(interval) TO service_role;
DO $do$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        PERFORM cron.schedule('guest-login-cleanup', '50 2 * * *', $job$SELECT public.run_guest_login_cleanup()$job$);
    END IF;
END $do$;

-- A guest's account and customer record carry the address they typed (or none), never the alias.
CREATE OR REPLACE FUNCTION public.fn_signup_create_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_slug text := lower(trim(COALESCE(v_meta->>'shop_slug', '')));
    v_real text := lower(trim(COALESCE(v_meta->>'real_email', '')));
BEGIN
    IF v_meta->>'account_type' IS DISTINCT FROM 'customer' OR v_slug = '' THEN
        RETURN NULL;
    END IF;
    -- A bad phone or a closed shop must never stop the sign-up itself; the website asks again.
    BEGIN
        PERFORM public.fn_create_customer_account(NEW.id, v_slug, v_meta->>'name', v_meta->>'customer_phone');
        IF v_meta ? 'guest_email' THEN
            UPDATE public.customer_accounts SET email = lower(trim(v_meta->>'guest_email')) WHERE id = NEW.id;
            UPDATE public.customers c SET email = lower(trim(v_meta->>'guest_email'))
            FROM public.customer_accounts a WHERE a.id = NEW.id AND c.id = a.customer_id;
        ELSIF v_real <> '' THEN
            UPDATE public.customer_accounts SET email = v_real WHERE id = NEW.id;
            UPDATE public.customers c SET email = v_real
            FROM public.customer_accounts a WHERE a.id = NEW.id AND c.id = a.customer_id;
            PERFORM public.shopper_login_add(v_slug, v_real, NEW.id, v_meta->>'google_sub');
        END IF;
        IF v_meta->>'offers' = 'true' THEN
            UPDATE public.customers c SET notify_promotions = TRUE
            FROM public.customer_accounts a
            WHERE a.id = NEW.id AND c.id = a.customer_id;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_signup_create_customer: % (%)', SQLERRM, NEW.id;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_signup_create_customer() FROM PUBLIC, anon, authenticated;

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
    -- A guest without an email has nowhere to be written to: their login's address is a placeholder.
    SELECT COALESCE(NULLIF(trim(a.email), ''), CASE WHEN NOT public.fn_is_guest(a.id) THEN u.email END),
           public.fn_account_customer(a.id, p_order.business_id)
    INTO v_email, v_customer
    FROM public.customer_accounts a
    LEFT JOIN auth.users u ON u.id = a.id
    WHERE a.id = p_order.account_id;
    IF v_email IS NULL THEN
        RETURN;
    END IF;

    PERFORM public.fn_email_enqueue(p_order.business_id, p_kind, 'service', v_email, p_order.customer_name,
        v_customer, p_order.account_id, p_order.id, NULL, public.fn_email_order_payload(p_order.id),
        'order:' || p_order.id || ':' || p_kind, p_send_after);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_email_queue_order %: %', p_order.id, SQLERRM;
END;
$$;

-- The welcome is for accounts (it talks about points and order history), not guests.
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
    WHERE u.id = p_account_id AND u.email_confirmed_at IS NOT NULL
      -- app_metadata may not be written yet when the account row is made, so look at both.
      AND NOT COALESCE(u.raw_user_meta_data ? 'guest_email', false)
      AND u.raw_app_meta_data->>'guest' IS DISTINCT FROM 'true';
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

-- Order emails also carry the status link and whether it was a guest order.
DO $$ BEGIN
    IF to_regprocedure('public.fn_email_order_payload_core(uuid)') IS NULL THEN
        ALTER FUNCTION public.fn_email_order_payload(uuid) RENAME TO fn_email_order_payload_core;
    END IF;
END $$;
CREATE OR REPLACE FUNCTION public.fn_email_order_payload(p_order_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.fn_email_order_payload_core(p_order_id) || jsonb_strip_nulls(jsonb_build_object(
        'trackingPath', '/track/' || o.tracking_token,
        'guest', CASE WHEN public.fn_is_guest(o.account_id) THEN true END))
    FROM public.online_orders o WHERE o.id = p_order_id;
$$;
REVOKE ALL ON FUNCTION public.fn_email_order_payload_core(uuid), public.fn_email_order_payload(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_order_payload(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
