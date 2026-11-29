-- Website stock hold (2026-11-29).
--
-- The website could sell stock the shop doesn't have: the order only checked stock when it was
-- placed, held nothing while the customer paid, and two checkouts at the same moment could both
-- take the last items. Now:
--   1. Placing an order holds its items for 30 minutes (online_orders.hold_expires_at). Other
--      customers can only buy what is left: available = stock - held. Nothing is written to
--      products.stock, so stock stays the one truth; only the sale (at payment) reduces it.
--   2. Placing an order locks its products, so two checkouts for the last items run one after the
--      other.
--   3. Starting a payment re-checks what is left and keeps the hold while the prompt is open.
--   4. Every minute, unpaid orders past their hold are cancelled (cancel_reason 'hold_expired').
--      Cancelling already returns points and promo codes (trg_refund_order_points). An order with a
--      payment prompt still waiting, or flagged for checking, is never expired: a payment for it may
--      still arrive and must become a sale.
--   5. The website sees how much is left (up to 100) and caps the cart at it.
-- online_orders.cancel_reason records who cancelled: customer, staff, hold_expired or system.

ALTER TABLE public.online_orders
    ADD COLUMN IF NOT EXISTS hold_expires_at timestamptz DEFAULT (now() + interval '30 minutes'),
    ADD COLUMN IF NOT EXISTS cancel_reason text;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'online_orders_cancel_reason_check') THEN
        ALTER TABLE public.online_orders ADD CONSTRAINT online_orders_cancel_reason_check
            CHECK (cancel_reason IS NULL OR cancel_reason IN ('customer', 'staff', 'hold_expired', 'system'));
    END IF;
END $$;
-- Orders already open keep 30 minutes from now; closed ones hold nothing.
UPDATE public.online_orders SET hold_expires_at = now() + interval '30 minutes'
WHERE status IN ('pending_payment', 'payment_failed') AND hold_expires_at IS NULL;
CREATE INDEX IF NOT EXISTS online_orders_open_holds_idx ON public.online_orders (business_id, hold_expires_at)
    WHERE status IN ('pending_payment', 'payment_failed');
CREATE INDEX IF NOT EXISTS online_order_items_product_idx ON public.online_order_items (product_id);

-- Quantities held by open website orders, per product. An order flagged for checking keeps its
-- hold until staff deal with it.
CREATE OR REPLACE FUNCTION public.fn_held_quantities(p_business_id uuid, p_exclude_order uuid DEFAULT NULL)
RETURNS TABLE (product_id uuid, held numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT i.product_id, sum(i.quantity)
    FROM public.online_order_items i
    JOIN public.online_orders o ON o.id = i.order_id
    WHERE o.business_id = p_business_id
      AND o.status IN ('pending_payment', 'payment_failed')
      AND (o.hold_expires_at > now() OR o.needs_attention)
      AND o.id IS DISTINCT FROM p_exclude_order
      AND i.product_id IS NOT NULL
    GROUP BY i.product_id;
$$;
REVOKE ALL ON FUNCTION public.fn_held_quantities(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_held_quantities(uuid, uuid) TO service_role;

-- How much of a product customers can still buy on the website.
CREATE OR REPLACE FUNCTION public.fn_product_available(p_product_id uuid, p_exclude_order uuid DEFAULT NULL)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT GREATEST(0, p.stock - COALESCE((
        SELECT h.held FROM public.fn_held_quantities(p.business_id, p_exclude_order) h
        WHERE h.product_id = p.id), 0))
    FROM public.products p WHERE p.id = p_product_id;
$$;
REVOKE ALL ON FUNCTION public.fn_product_available(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_product_available(uuid, uuid) TO service_role;

-- Who cancelled. The expiry job sets 'hold_expired' itself.
CREATE OR REPLACE FUNCTION public.fn_online_order_cancel_reason() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' AND NEW.cancel_reason IS NULL THEN
        NEW.cancel_reason := CASE
            WHEN auth.uid() IS NULL THEN 'system'
            WHEN auth.uid() = NEW.account_id THEN 'customer'
            ELSE 'staff' END;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_online_order_cancel_reason() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_online_order_cancel_reason ON public.online_orders;
CREATE TRIGGER trg_online_order_cancel_reason BEFORE UPDATE OF status ON public.online_orders
    FOR EACH ROW EXECUTE FUNCTION public.fn_online_order_cancel_reason();

-- Placing an order: lock the products, check what is left after other customers' holds.
CREATE OR REPLACE FUNCTION "public"."fn_build_online_order"("p_account_id" "uuid", "p_items" "jsonb", "p_fulfilment" "text", "p_address" "text", "p_notes" "text", "p_schedule_id" "uuid", "p_zone_id" "uuid" DEFAULT NULL::"uuid", "p_points" integer DEFAULT 0) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_account  public.customer_accounts%ROWTYPE;
    v_settings public.website_settings%ROWTYPE;
    v_order_id UUID;
    v_line     RECORD;
    v_subtotal NUMERIC(14,2) := 0;
    v_fee      NUMERIC(14,2) := 0;
    v_raw      NUMERIC(14,2);
    v_address  TEXT := NULLIF(trim(COALESCE(p_address, '')), '');
    v_zone     public.delivery_zones%ROWTYPE;
    v_customer public.customers%ROWTYPE;
    v_points   INTEGER := COALESCE(p_points, 0);
    v_point_value NUMERIC(10,4);
    v_min_redeem  INTEGER;
    v_points_value NUMERIC(14,2) := 0;
    v_schedule_business UUID;
    v_store    public.customer_account_stores%ROWTYPE;
    v_away     BOOLEAN := FALSE;
    v_left     NUMERIC;
BEGIN
    SELECT * INTO v_account FROM public.customer_accounts WHERE id = p_account_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Please finish setting up your account first.';
    END IF;

    -- A regular order belongs to the store it was set up at, even after the customer moves
    -- to another branch: build it there, with that store's customer and delivery area.
    IF p_schedule_id IS NOT NULL THEN
        SELECT business_id INTO v_schedule_business FROM public.customer_order_schedules WHERE id = p_schedule_id;
        IF v_schedule_business IS NOT NULL AND v_schedule_business <> v_account.business_id THEN
            SELECT * INTO v_store FROM public.customer_account_stores
            WHERE account_id = v_account.id AND business_id = v_schedule_business;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'This regular order is for a shop you no longer use. Please set it up again.';
            END IF;
            v_account.business_id := v_schedule_business;
            v_account.customer_id := v_store.customer_id;
            v_account.delivery_zone_id := v_store.delivery_zone_id;
            v_away := TRUE;
        END IF;
    END IF;

    IF jsonb_typeof(p_items) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 30 THEN
        RAISE EXCEPTION 'Your cart is empty.';
    END IF;

    IF p_fulfilment NOT IN ('delivery', 'pickup') THEN
        RAISE EXCEPTION 'Please choose delivery or pickup.';
    END IF;

    SELECT * INTO v_settings FROM public.website_settings WHERE business_id = v_account.business_id;
    v_settings.delivery_enabled := COALESCE(v_settings.delivery_enabled, TRUE);
    v_settings.delivery_fee := COALESCE(v_settings.delivery_fee, 0);
    v_settings.min_order := COALESCE(v_settings.min_order, 0);

    IF p_fulfilment = 'delivery' THEN
        IF NOT v_settings.delivery_enabled THEN
            RAISE EXCEPTION 'Delivery is not available right now. Please choose pickup.';
        END IF;
        IF v_address IS NULL THEN
            RAISE EXCEPTION 'Please enter your delivery location.';
        END IF;
        v_fee := v_settings.delivery_fee;

        IF EXISTS (SELECT 1 FROM public.delivery_zones z WHERE z.business_id = v_account.business_id AND z.active) THEN
            SELECT * INTO v_zone FROM public.delivery_zones z
            WHERE z.id = COALESCE(p_zone_id, v_account.delivery_zone_id)
              AND z.business_id = v_account.business_id
              AND z.active;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Please choose your delivery area.';
            END IF;
            v_fee := v_zone.fee;
            -- Scheduled orders reuse the area the customer last chose.
            IF v_away THEN
                UPDATE public.customer_account_stores SET delivery_zone_id = v_zone.id
                WHERE account_id = v_account.id AND business_id = v_account.business_id;
            ELSE
                UPDATE public.customer_accounts SET delivery_zone_id = v_zone.id WHERE id = v_account.id;
            END IF;
        END IF;
    END IF;

    INSERT INTO public.online_orders
        (business_id, account_id, schedule_id, customer_name, customer_phone, fulfilment,
         delivery_address, delivery_zone, notes, subtotal, delivery_fee, total)
    VALUES
        (v_account.business_id, v_account.id, p_schedule_id, v_account.name, v_account.phone, p_fulfilment,
         CASE WHEN p_fulfilment = 'delivery' THEN v_address END, v_zone.name,
         left(NULLIF(trim(COALESCE(p_notes, '')), ''), 500), 0, v_fee, 1)
    RETURNING id INTO v_order_id;

    -- Lock the cart's products in one fixed order, so two checkouts for the last items run one
    -- after the other and the second sees the first one's hold (no deadlock: same order).
    PERFORM 1 FROM public.products p
    WHERE p.business_id = v_account.business_id
      AND p.id IN (SELECT (e->>'productId')::UUID FROM jsonb_array_elements(p_items) e)
    ORDER BY p.id
    FOR UPDATE;

    FOR v_line IN
        SELECT i.product_id, sum(i.quantity) AS quantity,
               p.name, p.unit, p.price, p.stock, p.id AS found_id
        FROM (
            SELECT (e->>'productId')::UUID AS product_id, (e->>'quantity')::NUMERIC(14,3) AS quantity
            FROM jsonb_array_elements(p_items) e
        ) i
        LEFT JOIN public.products p
            ON p.id = i.product_id
           AND p.business_id = v_account.business_id
           AND p.deleted_at IS NULL
           AND p.show_on_website
           AND p.price > 0
        GROUP BY i.product_id, p.name, p.unit, p.price, p.stock, p.id
    LOOP
        IF v_line.found_id IS NULL THEN
            RAISE EXCEPTION 'A product in your cart is no longer available.';
        END IF;
        IF v_line.quantity IS NULL OR v_line.quantity <= 0 OR v_line.quantity > 1000 THEN
            RAISE EXCEPTION 'Please check the amount of %.', v_line.name;
        END IF;
        -- Stock other customers are paying for right now is held for them (fn_product_available).
        v_left := public.fn_product_available(v_line.product_id, v_order_id);
        IF v_left < v_line.quantity THEN
            IF v_left <= 0 THEN
                RAISE EXCEPTION '% is sold out right now. Please remove it from your cart.', v_line.name;
            END IF;
            RAISE EXCEPTION 'Only % left of %. Please lower the amount in your cart.',
                trim_scale(v_left), v_line.name;
        END IF;

        INSERT INTO public.online_order_items
            (order_id, product_id, product_name, unit, unit_price, quantity, line_total)
        VALUES
            (v_order_id, v_line.product_id, v_line.name, v_line.unit, v_line.price, v_line.quantity,
             round(v_line.price * v_line.quantity, 2));
        v_subtotal := v_subtotal + round(v_line.price * v_line.quantity, 2);
    END LOOP;

    IF v_subtotal < v_settings.min_order THEN
        RAISE EXCEPTION 'The minimum order is %.', v_settings.min_order;
    END IF;

    v_raw := v_subtotal + v_fee;
    IF floor(v_raw) < 1 THEN
        RAISE EXCEPTION 'Your order total is too small to pay by M-Pesa.';
    END IF;

    IF v_points <> 0 THEN
        SELECT * INTO v_customer FROM public.customers WHERE id = v_account.customer_id FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Please finish setting up your account first.';
        END IF;
        -- Points are worth less per point in higher tiers (fn_point_value).
        v_point_value := public.fn_point_value(v_account.business_id, v_customer.tier);
        SELECT min_redeem_points INTO v_min_redeem
        FROM public.loyalty_settings WHERE business_id = v_account.business_id;
        v_min_redeem := COALESCE(v_min_redeem, 100);

        IF v_points < v_min_redeem THEN
            RAISE EXCEPTION 'You can use points from % points.', v_min_redeem;
        END IF;
        IF v_points > v_customer.loyalty_points THEN
            RAISE EXCEPTION 'You only have % points.', v_customer.loyalty_points;
        END IF;

        v_points_value := round(v_points * v_point_value, 2);
        -- M-Pesa needs at least Ksh 1, and it's what confirms the order.
        IF floor(v_raw - v_points_value) < 1 THEN
            RAISE EXCEPTION 'Points can cover all but the last shilling of an order. Please use fewer points.';
        END IF;

        UPDATE public.customers SET loyalty_points = loyalty_points - v_points WHERE id = v_customer.id;
        INSERT INTO public.loyalty_redemptions (business_id, customer_id, points, value, recorded_by, order_id, kind)
        VALUES (v_account.business_id, v_customer.id, v_points, v_points_value, 'Customer', v_order_id, 'online');
    END IF;

    UPDATE public.online_orders
    SET subtotal = v_subtotal,
        discount = v_raw - floor(v_raw - v_points_value),
        total = floor(v_raw - v_points_value),
        points_used = v_points,
        points_value = v_points_value
    WHERE id = v_order_id;

    RETURN v_order_id;
EXCEPTION
    WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        RAISE EXCEPTION 'Your cart has an invalid item.';
END;
$$;
-- Starting a payment: the items must still be there, and the hold covers the prompt.
CREATE OR REPLACE FUNCTION public.begin_order_payment(p_order_id uuid, p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_order public.online_orders%ROWTYPE;
    v_short TEXT;
BEGIN
    SELECT * INTO v_order FROM public.online_orders
    WHERE id = p_order_id AND account_id = p_user_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found.';
    END IF;
    IF v_order.status NOT IN ('pending_payment', 'payment_failed') THEN
        RAISE EXCEPTION 'This order has already been paid or closed.';
    END IF;

    PERFORM 1 FROM public.products p
    WHERE p.id IN (SELECT i.product_id FROM public.online_order_items i WHERE i.order_id = p_order_id)
    ORDER BY p.id
    FOR UPDATE;

    SELECT i.product_name INTO v_short
    FROM public.online_order_items i
    WHERE i.order_id = p_order_id
      AND public.fn_product_available(i.product_id, p_order_id) < i.quantity
    LIMIT 1;
    IF v_short IS NOT NULL THEN
        IF v_order.hold_expires_at IS NULL OR v_order.hold_expires_at <= now() THEN
            -- The hold ended and someone else bought it: this order can't be paid any more. The
            -- expiry job cancels it within a minute (an error here would undo a cancel).
            RAISE EXCEPTION 'We held your items for 30 minutes and % has sold out since. Please order again.', v_short;
        END IF;
        RAISE EXCEPTION 'We no longer have enough % for this order. Please cancel it and order again.', v_short;
    END IF;

    -- A live hold gets at least 10 more minutes for the prompt; an ended one starts again.
    UPDATE public.online_orders
    SET hold_expires_at = CASE WHEN hold_expires_at > now()
                               THEN GREATEST(hold_expires_at, now() + interval '10 minutes')
                               ELSE now() + interval '30 minutes' END
    WHERE id = p_order_id;

    RETURN jsonb_build_object('total', v_order.total, 'orderNumber', v_order.order_number, 'businessId', v_order.business_id);
END;
$$;

-- Every minute: cancel unpaid orders whose hold has ended. Never one with a payment prompt still
-- open (its money may still arrive) or one flagged for staff to check.
CREATE OR REPLACE FUNCTION public.fn_expire_order_holds() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_count integer;
BEGIN
    WITH due AS (
        SELECT o.id FROM public.online_orders o
        WHERE o.status IN ('pending_payment', 'payment_failed')
          AND o.hold_expires_at <= now()
          AND NOT o.needs_attention
          AND NOT EXISTS (SELECT 1 FROM public.mpesa_transactions m
                          WHERE m.online_order_id = o.id AND m.status = 'Pending'
                            AND m.created_at > now() - interval '2 hours')
          AND NOT EXISTS (SELECT 1 FROM public.airtel_transactions a
                          WHERE a.online_order_id = o.id AND a.status = 'Pending'
                            AND a.created_at > now() - interval '2 hours')
          AND NOT EXISTS (SELECT 1 FROM public.card_payments c
                          WHERE c.online_order_id = o.id AND c.status = 'pending'
                            AND c.created_at > now() - interval '2 hours')
        ORDER BY o.hold_expires_at
        LIMIT 500
        FOR UPDATE OF o SKIP LOCKED
    )
    UPDATE public.online_orders o SET status = 'cancelled', cancel_reason = 'hold_expired'
    FROM due WHERE o.id = due.id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_expire_order_holds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_expire_order_holds() TO service_role;

-- The cart and product page ask how much is left without reloading the whole shop.
CREATE OR REPLACE FUNCTION public.get_product_availability(p_slug text, p_ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_business uuid;
BEGIN
    IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN
        RETURN '{}'::jsonb;
    END IF;
    IF cardinality(p_ids) > 50 THEN
        RAISE EXCEPTION 'Too many products at once.';
    END IF;
    SELECT b.id INTO v_business FROM public.businesses b
    WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL;
    IF v_business IS NULL THEN
        RETURN '{}'::jsonb;
    END IF;
    RETURN COALESCE((
        SELECT jsonb_object_agg(p.id, jsonb_build_object(
            'available', trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))),
            'inStock', p.stock - COALESCE(h.held, 0) > 0))
        FROM public.products p
        LEFT JOIN public.fn_held_quantities(v_business, NULL) h ON h.product_id = p.id
        WHERE p.business_id = v_business AND p.id = ANY (p_ids)
          AND p.deleted_at IS NULL AND p.show_on_website AND p.price > 0
    ), '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.get_product_availability(text, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_product_availability(text, uuid[]) TO anon, authenticated, service_role;

-- The public shop shows what is left after holds.
CREATE OR REPLACE FUNCTION "public"."fn_public_storefront_data"("p_slug" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
    SELECT jsonb_build_object(
        'business', jsonb_build_object(
            'name', b.name,
            'slug', b.website_slug,
            'description', b.description,
            'address', b.address,
            'contactEmail', NULLIF(b.contact_email, ''),
            'contactPhone', NULLIF(b.contact_phone, ''),
            'logoUrl', b.logo_url,
            'coverImageUrl', b.cover_image_url,
            'primaryColor', b.primary_color,
            'currency', b.currency,
            'paymentMethods', to_jsonb(b.default_payment_methods)
        ),
        'settings', jsonb_build_object(
            'deliveryEnabled', COALESCE(s.delivery_enabled, TRUE),
            'deliveryFee', COALESCE(s.delivery_fee, 0),
            'minOrder', COALESCE(s.min_order, 0),
            'assistantEnabled', COALESCE(s.assistant_enabled, TRUE),
            'openingHours', NULLIF(trim(s.opening_hours), ''),
            'whatsapp', NULLIF(trim(s.whatsapp), '')
        ),
        'pages', COALESCE(s.pages, '{}'::jsonb),
        -- Home page slides from Online Store > Home banner; hidden ones never leave the database.
        'heroSlides', COALESCE((
            SELECT jsonb_agg(slide) FROM jsonb_array_elements(s.hero_slides) AS slide
            WHERE COALESCE((slide->>'hidden')::boolean, FALSE) IS FALSE
        ), '[]'::jsonb),
        -- Advert cards from Online Store > Adverts; hidden ones never leave the database.
        'adCards', COALESCE((
            SELECT jsonb_agg(card) FROM jsonb_array_elements(s.ad_cards) AS card
            WHERE COALESCE((card->>'hidden')::boolean, FALSE) IS FALSE
        ), '[]'::jsonb),
        -- Branches customers can switch between: this shop and every other shop with the same
        -- owner that has its website switched on. The website shows a store picker at two or more.
        'stores', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'slug', x.website_slug,
                'name', x.name,
                'address', x.address,
                'phone', NULLIF(x.contact_phone, ''),
                'logoUrl', x.logo_url,
                'openingHours', NULLIF(trim(xs.opening_hours), '')
            ) ORDER BY x.name)
            FROM public.businesses x
            LEFT JOIN public.website_settings xs ON xs.business_id = x.id
            WHERE x.deleted_at IS NULL
              AND NULLIF(trim(COALESCE(x.website_slug, '')), '') IS NOT NULL
              AND (x.id = b.id OR public.fn_branches_share_owner(b.id, x.id))
        ), '[]'::jsonb),
        'loyalty', jsonb_build_object(
            'enabled', COALESCE(l.points_enabled, TRUE),
            'pointsPerShilling', 2,
            'valueBronze', COALESCE(l.value_bronze, 0.02),
            'valueSilver', COALESCE(l.value_silver, 0.01),
            'valueGold', COALESCE(l.value_gold, 0.005),
            'minRedeem', COALESCE(l.min_redeem_points, 100)
        ),
        'reviews', COALESCE((
            SELECT jsonb_agg(r ORDER BY r->>'createdAt' DESC)
            FROM (
                SELECT jsonb_build_object(
                    'id', rv.id,
                    'productId', rv.product_id,
                    'rating', rv.rating,
                    'title', rv.title,
                    'body', rv.body,
                    'name', rv.display_name,
                    'verified', rv.verified,
                    'featured', rv.featured,
                    'reply', rv.staff_reply,
                    'createdAt', rv.created_at
                ) AS r
                FROM public.website_reviews rv
                WHERE rv.business_id = b.id AND rv.status = 'approved'
                ORDER BY rv.featured DESC, rv.created_at DESC
                LIMIT 300
            ) recent
        ), '[]'::jsonb),
        'promotions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'code', pc.code,
                'description', pc.description,
                'kind', pc.kind,
                'value', pc.value,
                'minOrder', pc.min_order,
                'endsAt', pc.ends_at
            ) ORDER BY pc.created_at DESC)
            FROM public.website_promo_codes pc
            WHERE pc.business_id = b.id AND pc.active AND pc.show_on_website
              AND (pc.starts_at IS NULL OR pc.starts_at <= NOW())
              AND (pc.ends_at IS NULL OR pc.ends_at > NOW())
        ), '[]'::jsonb),
        'deliveryZones', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'fee', z.fee) ORDER BY z.name)
            FROM public.delivery_zones z
            WHERE z.business_id = b.id AND z.active
        ), '[]'::jsonb),
        'branches', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', br.name, 'address', br.address) ORDER BY br.name)
            FROM public.branches br
            WHERE br.business_id = b.id AND br.deleted_at IS NULL
        ), '[]'::jsonb),
        'products', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'category', p.category,
                'price', p.price,
                -- The "was" price for an offer ribbon; only when it is really higher.
                'wasPrice', CASE WHEN p.website_was_price > p.price THEN p.website_was_price END,
                'unit', p.unit,
                'description', p.description,
                'image', p.image,
                -- What customers can still buy: stock less what others are paying for. Shown up to
                -- 100 so the real stock count never leaves the shop.
                'available', trim_scale(LEAST(100, GREATEST(0, p.stock - COALESCE(h.held, 0)))),
                'inStock', p.stock - COALESCE(h.held, 0) > 0
            ) ORDER BY p.category, p.name)
            FROM public.products p
            LEFT JOIN public.fn_held_quantities(b.id, NULL) h ON h.product_id = p.id
            WHERE p.business_id = b.id
              AND p.deleted_at IS NULL
              AND p.show_on_website
              AND p.price > 0
        ), '[]'::jsonb),
        'articles', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', a.id,
                'slug', a.slug,
                'title', a.title,
                'summary', a.summary,
                'body', a.body,
                'category', a.category,
                'coverImageUrl', a.cover_image_url,
                'publishedAt', a.published_at
            ) ORDER BY a.published_at DESC)
            FROM public.website_articles a
            WHERE a.business_id = b.id AND a.published
        ), '[]'::jsonb)
    )
    FROM public.businesses b
    LEFT JOIN public.website_settings s ON s.business_id = b.id
    LEFT JOIN public.loyalty_settings l ON l.business_id = b.id
    WHERE b.website_slug = p_slug
      AND b.deleted_at IS NULL;
$$;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('expire-order-holds') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-order-holds')$q$;
        PERFORM cron.schedule('expire-order-holds', '* * * * *', $job$SELECT public.fn_expire_order_holds()$job$);
    END IF;
END $$;
