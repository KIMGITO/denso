-- 20261231088_cart_and_stock_alerts
-- Two emails that win back sales on the website (online stores, job 1 of 4,
-- docs/superpowers/specs/2026-12-31-cart-and-stock-alerts-design.md):
--
-- 1. Cart reminder. A signed-in shopper's cart is saved here (website_carts) as well as in their
--    browser. A job every 15 minutes finds carts left alone for the kind's delay (Emails →
--    Automation, default 180 minutes) and queues one "You left ... items" email. One per cart: a
--    cart counts again only after its lines change. None when they placed an online order after the
--    last change, or no line is still for sale and in stock.
-- 2. Back in stock. A signed-in shopper asks on a sold-out product (stock_alert_requests). When
--    that product's stock goes from 0 to above 0, by any route (Restock, transfer received,
--    cancelled sale, stock count), a trigger queues one email per waiting request and closes it.
--    Requests lapse after 60 days. Products hidden from the website or deleted send nothing.
--
-- Both are purpose 'service' (they follow the customer's "Order updates and reminders" switch) and
-- each shop turns them on or off on Emails → Automation. Guests can't use either. The tables are
-- closed to clients: only the functions below read and write them. No money moves here.

-- ── 1. Tables ──────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.website_carts (
    account_id uuid PRIMARY KEY REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    lines jsonb NOT NULL DEFAULT '[]'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now(),
    reminded_at timestamptz
);
CREATE INDEX IF NOT EXISTS website_carts_due_idx ON public.website_carts (updated_at) WHERE reminded_at IS NULL;

CREATE TABLE IF NOT EXISTS public.stock_alert_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    notified_at timestamptz,
    cancelled_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_alert_requests_open_uidx
    ON public.stock_alert_requests (product_id, account_id) WHERE notified_at IS NULL AND cancelled_at IS NULL;

ALTER TABLE public.website_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_alert_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.website_carts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stock_alert_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.website_carts TO service_role;
GRANT ALL ON TABLE public.stock_alert_requests TO service_role;
-- A company on an ended plan is read-only for its shoppers too (grants_check rule 6).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.website_carts;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.website_carts
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.stock_alert_requests;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.stock_alert_requests
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- ── 2. The two email kinds (Emails → Automation) ───────────────────────────────────────────
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('cart_reminder', 'orders', 'business', 'service', 'Cart reminder', 'The items a signed-in shopper left in their cart, at today''s prices.', 'A cart is left alone for the delay (180 minutes unless changed). Once per cart.', 'The shopper', false, true, 'none', false, 180, 0, NULL, '{item_count,cart_total}', 48),
 ('back_in_stock', 'orders', 'business', 'service', 'Back in stock', 'Tells a shopper a sold-out product they asked about is back.', 'The product''s stock goes above 0 again.', 'Shoppers who asked', false, true, 'none', false, 0, 0, NULL, '{product_name,product_price}', 49)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ── 3. Who may use them: a signed-in shopper with an account, not a guest ──────────────────
CREATE OR REPLACE FUNCTION public.fn_shopper_account(p_what text) RETURNS public.customer_accounts
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts;
BEGIN
    IF auth.uid() IS NULL OR public.fn_is_guest(auth.uid()) THEN
        RAISE EXCEPTION 'Sign in to %.', p_what;
    END IF;
    SELECT * INTO a FROM public.customer_accounts WHERE id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sign in to %.', p_what;
    END IF;
    RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.fn_shopper_account(text) FROM PUBLIC, anon, authenticated;

-- A product a shopper can buy on the website now (the same rule the reminder uses).
CREATE OR REPLACE FUNCTION public.fn_product_buyable(p public.products) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p.deleted_at IS NULL AND p.show_on_website AND p.sold_to_customers AND (p.made_to_order OR p.stock > 0);
$$;
REVOKE ALL ON FUNCTION public.fn_product_buyable(public.products) FROM PUBLIC, anon, authenticated;

-- ── 4. The cart ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.save_my_cart(p_lines jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('keep your cart');
    v_lines jsonb;
BEGIN
    IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
        RAISE EXCEPTION 'A cart is a list of lines.';
    END IF;
    IF jsonb_array_length(p_lines) > 50 THEN
        RAISE EXCEPTION 'A cart holds at most 50 lines.';
    END IF;
    -- Keep only what the cart needs: product and amount (quantities have 1 decimal place).
    SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', l->>'productId',
                                                 'quantity', round((l->>'quantity')::numeric, 1)) ORDER BY o), '[]'::jsonb)
      INTO v_lines
      FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS t(l, o)
     WHERE (l->>'productId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND (l->>'quantity') ~ '^[0-9.]+$' AND (l->>'quantity')::numeric > 0;

    INSERT INTO public.website_carts AS c (account_id, business_id, lines)
    VALUES (a.id, a.business_id, v_lines)
    ON CONFLICT (account_id) DO UPDATE
        SET lines = EXCLUDED.lines, business_id = EXCLUDED.business_id, updated_at = now(), reminded_at = NULL
        WHERE c.lines IS DISTINCT FROM EXCLUDED.lines OR c.business_id IS DISTINCT FROM EXCLUDED.business_id;
END $$;

-- The saved lines and when they last changed, so a device can tell whose cart is newer.
CREATE OR REPLACE FUNCTION public.my_cart() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('keep your cart');
BEGIN
    RETURN COALESCE((SELECT jsonb_build_object('lines', lines, 'updatedAt', updated_at)
                       FROM public.website_carts WHERE account_id = a.id),
                    jsonb_build_object('lines', '[]'::jsonb, 'updatedAt', NULL));
END $$;

-- ── 5. Back-in-stock requests ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.request_stock_alert(p_product_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('get an alert');
    p public.products;
BEGIN
    SELECT * INTO p FROM public.products WHERE id = p_product_id AND deleted_at IS NULL AND show_on_website AND sold_to_customers;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'This product is not in the shop.';
    END IF;
    IF p.made_to_order OR p.stock > 0 THEN
        RAISE EXCEPTION 'This product is in stock now.';
    END IF;
    INSERT INTO public.stock_alert_requests (business_id, product_id, account_id)
    VALUES (p.business_id, p.id, a.id)
    ON CONFLICT (product_id, account_id) WHERE notified_at IS NULL AND cancelled_at IS NULL DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_stock_alert(p_product_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('change your alerts');
BEGIN
    UPDATE public.stock_alert_requests SET cancelled_at = now()
     WHERE product_id = p_product_id AND account_id = a.id AND notified_at IS NULL AND cancelled_at IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.my_stock_alerts() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('see your alerts');
BEGIN
    RETURN ARRAY(SELECT product_id FROM public.stock_alert_requests
                  WHERE account_id = a.id AND notified_at IS NULL AND cancelled_at IS NULL
                    AND created_at > now() - interval '60 days'
                  ORDER BY created_at);
END $$;

REVOKE ALL ON FUNCTION public.save_my_cart(jsonb), public.my_cart(), public.request_stock_alert(uuid),
    public.cancel_stock_alert(uuid), public.my_stock_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_cart(jsonb), public.my_cart(), public.request_stock_alert(uuid),
    public.cancel_stock_alert(uuid), public.my_stock_alerts() TO authenticated;

-- ── 6. The reminder job (every 15 minutes) ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_queue_cart_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    c record;
    au record;
    v_items jsonb;
    v_total numeric;
    v_result text;
    v_count integer := 0;
BEGIN
    -- Tidy up: carts untouched for 30 days, requests past their 60 days, closed requests after 30.
    DELETE FROM public.website_carts WHERE updated_at < now() - interval '30 days';
    DELETE FROM public.stock_alert_requests
     WHERE (notified_at IS NULL AND cancelled_at IS NULL AND created_at < now() - interval '60 days')
        OR COALESCE(notified_at, cancelled_at) < now() - interval '30 days';

    FOR c IN
        SELECT w.*, ca.email, ca.name, ca.customer_id
          FROM public.website_carts w
          JOIN public.customer_accounts ca ON ca.id = w.account_id
         WHERE w.reminded_at IS NULL AND jsonb_array_length(w.lines) > 0
           AND w.updated_at > now() - interval '7 days'
         FOR UPDATE OF w SKIP LOCKED
    LOOP
      -- One broken cart must never stop the others (each pass is its own subtransaction).
      BEGIN
        SELECT * INTO au FROM public.fn_email_automation(c.business_id, 'cart_reminder');
        -- Off at this shop, or not left long enough yet: look again next run.
        CONTINUE WHEN au.enabled IS NOT TRUE OR c.updated_at > now() - make_interval(mins => au.delay_minutes);

        UPDATE public.website_carts SET reminded_at = now() WHERE account_id = c.account_id;
        CONTINUE WHEN public.fn_is_guest(c.account_id);
        CONTINUE WHEN EXISTS (SELECT 1 FROM public.online_orders o
                               WHERE o.account_id = c.account_id AND o.created_at >= c.updated_at);

        SELECT jsonb_agg(jsonb_build_object('name', p.name, 'unit', p.unit, 'quantity', l.quantity, 'unitPrice', p.price,
                                 'lineTotal', round(l.quantity * p.price, 2)) ORDER BY l.o),
               round(sum(l.quantity * p.price), 2)
          INTO v_items, v_total
          FROM (SELECT (x->>'productId')::uuid AS id, (x->>'quantity')::numeric AS quantity, o
                  FROM jsonb_array_elements(c.lines) WITH ORDINALITY AS t(x, o)) l
          JOIN public.products p ON p.id = l.id AND p.business_id = c.business_id
         WHERE public.fn_product_buyable(p);
        CONTINUE WHEN v_items IS NULL;

        -- fn_email_queue adds the kind's delay; that delay was the idle time, so it sends now.
        v_result := public.fn_email_queue('cart_reminder', c.business_id, c.email, c.name,
            jsonb_build_object('items', v_items, 'total', v_total),
            'cart:' || c.account_id || ':' || extract(epoch FROM c.updated_at)::bigint,
            p_customer_id => c.customer_id, p_account_id => c.account_id,
            p_send_after => now() - make_interval(mins => au.delay_minutes));
        IF v_result IN ('queued', 'skipped') THEN
            v_count := v_count + 1;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_queue_cart_reminders %: %', c.account_id, SQLERRM;
      END;
    END LOOP;
    RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.fn_queue_cart_reminders() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('cart-reminders') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cart-reminders')$q$;
        PERFORM cron.schedule('cart-reminders', '*/15 * * * *', $job$SELECT public.fn_queue_cart_reminders()$job$);
    END IF;
END $$;

-- A shopper who switches branch (switch_my_store moves customer_accounts.business_id) takes the
-- saved cart along, so the reminder comes from the branch they shop at now.
CREATE OR REPLACE FUNCTION public.fn_cart_follows_branch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE public.website_carts SET business_id = NEW.business_id WHERE account_id = NEW.id;
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.fn_cart_follows_branch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_cart_follows_branch ON public.customer_accounts;
CREATE TRIGGER trg_cart_follows_branch
    AFTER UPDATE OF business_id ON public.customer_accounts
    FOR EACH ROW WHEN (OLD.business_id IS DISTINCT FROM NEW.business_id)
    EXECUTE FUNCTION public.fn_cart_follows_branch();

-- ── 7. Back in stock: watch every stock change ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_products_back_in_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r record;
BEGIN
    IF NEW.deleted_at IS NOT NULL OR NOT NEW.show_on_website OR NOT NEW.sold_to_customers THEN
        RETURN NULL;  -- the requests keep waiting until it is back in the shop and restocked
    END IF;
    FOR r IN
        SELECT q.id, q.account_id, ca.email, ca.name, ca.customer_id
          FROM public.stock_alert_requests q
          JOIN public.customer_accounts ca ON ca.id = q.account_id
         WHERE q.product_id = NEW.id AND q.notified_at IS NULL AND q.cancelled_at IS NULL
           AND q.created_at > now() - interval '60 days'
         FOR UPDATE OF q SKIP LOCKED
    LOOP
        PERFORM public.fn_email_queue('back_in_stock', NEW.business_id, r.email, r.name,
            jsonb_build_object('productId', NEW.id, 'productName', NEW.name, 'price', NEW.price),
            'stock:' || r.id, p_customer_id => r.customer_id, p_account_id => r.account_id);
        UPDATE public.stock_alert_requests SET notified_at = now() WHERE id = r.id;
    END LOOP;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    -- An alert must never stop the restock, transfer or sale that changed the stock.
    RAISE WARNING 'fn_products_back_in_stock %: %', NEW.id, SQLERRM;
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.fn_products_back_in_stock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_products_back_in_stock ON public.products;
CREATE TRIGGER trg_products_back_in_stock
    AFTER UPDATE OF stock ON public.products
    FOR EACH ROW WHEN (OLD.stock <= 0 AND NEW.stock > 0)
    EXECUTE FUNCTION public.fn_products_back_in_stock();
