-- Owner decisions (2027-01-01), found by running a new store on test:
--
-- 1. A website order needs a way to pay online. A shop that takes no M-Pesa, Airtel Money or card
--    online got orders it could only cancel (staff have no "paid at the shop" button, and unpaid
--    orders cancel after 48 hours). Now the order itself is refused, whichever way it is made:
--    every order is built by fn_build_online_order, which inserts into online_orders, so the check
--    is a BEFORE INSERT trigger there. The website asks website_pays_online() first and says so
--    before checkout (website/src/pages/usePaysOnline.ts).
--    "Pays online" is exactly what the website's own checks already mean (20261231038):
--    website_accepts_mpesa, website_accepts_airtel and website_accepts_cards, by business id.
--
-- 2. A new shop starts with pickup only. Delivery was on with a fee of 0 until the owner changed it,
--    so a new website promised free delivery. delivery_enabled now defaults to false, and every
--    business gets a website_settings row (the storefront and fn_build_online_order read a missing
--    row as delivery on). Existing businesses with no row get delivery off, unless they have already
--    taken a delivery order online: those keep delivery on, so no shop loses it without noticing.
--
-- Money: nothing here moves money; an order refused here never existed.

-- ---- 1. Pays online ----
CREATE OR REPLACE FUNCTION public.fn_business_pays_online(p_business_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id = p_business_id AND b.deleted_at IS NULL
          AND (
            public.fn_prompt_provider(b.id, 'M-Pesa') IS NOT NULL
            OR CASE public.fn_prompt_provider(b.id, 'Airtel Money')
                   WHEN 'paystack' THEN true
                   WHEN 'own' THEN EXISTS (SELECT 1 FROM public.airtel_payment_settings s
                                           WHERE s.business_id = b.id AND s.status = 'connected')
                   ELSE false END
            OR ('Card' = ANY(b.default_payment_methods)
                AND EXISTS (SELECT 1 FROM public.card_payment_settings c WHERE c.business_id = b.id AND c.online_enabled)
                AND EXISTS (SELECT 1 FROM public.card_payment_secrets k WHERE k.business_id = b.id))
          ));
$$;
REVOKE ALL ON FUNCTION public.fn_business_pays_online(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_business_pays_online(uuid) TO service_role;

-- One question for the website instead of three.
CREATE OR REPLACE FUNCTION public.website_pays_online(p_slug text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE((SELECT public.fn_business_pays_online(b.id) FROM public.businesses b
                     WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL), false);
$$;
REVOKE ALL ON FUNCTION public.website_pays_online(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_pays_online(text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_online_order_needs_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    -- A customer's order always carries their sign-in (place_online_order needs auth.uid()).
    -- Inserts by the server itself (jobs, tests) have none and are not customer orders.
    IF auth.uid() IS NOT NULL AND NOT public.fn_business_pays_online(NEW.business_id) THEN
        RAISE EXCEPTION 'This shop isn''t taking online orders yet. Please order in the shop or call them.';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_online_order_needs_payment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_online_order_needs_payment ON public.online_orders;
CREATE TRIGGER trg_online_order_needs_payment BEFORE INSERT ON public.online_orders
    FOR EACH ROW EXECUTE FUNCTION public.fn_online_order_needs_payment();

-- ---- 2. Pickup only until the owner turns delivery on ----
ALTER TABLE public.website_settings ALTER COLUMN delivery_enabled SET DEFAULT false;

INSERT INTO public.website_settings (business_id, delivery_enabled)
SELECT b.id, EXISTS (SELECT 1 FROM public.online_orders o WHERE o.business_id = b.id AND o.fulfilment = 'delivery')
FROM public.businesses b
ON CONFLICT (business_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_business_website_settings() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    INSERT INTO public.website_settings (business_id) VALUES (NEW.id) ON CONFLICT (business_id) DO NOTHING;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_business_website_settings() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_business_website_settings ON public.businesses;
CREATE TRIGGER trg_business_website_settings AFTER INSERT ON public.businesses
    FOR EACH ROW EXECUTE FUNCTION public.fn_business_website_settings();
