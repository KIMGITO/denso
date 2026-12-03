-- Shop access checks for the website, atomic "order at this shop", and fixed campaign page
-- addresses. Nothing here changes who may join which shop (that is 20261225002, which needs the
-- owner's approval); these only stop the website showing or using the wrong shop's account.
--
-- 1. my_shop_access(slug): is the signed-in customer's account at this shop? The website asks
--    before showing points, orders or messages, so a customer of shop A signing in on shop B
--    never sees shop A's account there (it used to: customer_accounts.id is the login, and its
--    business_id is whichever shop the account was made in).
-- 2. my_shops(): the shops this login has a customer record at, for "Your shops".
-- 3. place_online_order_at(slug, ...): moves the account to this branch and places the order in
--    one transaction, holding the account lock, so another tab switching branch in between can't
--    send the order (and its money) to the other branch.
-- 4. A published campaign's page address can't change: links already shared would break.

-- ── 1 ─────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_shop_access(p_slug text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_target uuid;
    a public.customer_accounts%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('state', 'signed_out');
    END IF;
    SELECT id INTO v_target FROM public.businesses WHERE website_slug = p_slug AND deleted_at IS NULL;
    IF v_target IS NULL THEN
        RAISE EXCEPTION 'This shop is not available.';
    END IF;
    SELECT * INTO a FROM public.customer_accounts WHERE id = auth.uid();
    IF NOT FOUND THEN
        RETURN jsonb_build_object('state', 'none');
    END IF;
    IF a.business_id = v_target THEN
        RETURN jsonb_build_object('state', 'here');
    END IF;
    IF public.fn_branches_share_owner(a.business_id, v_target) THEN
        RETURN jsonb_build_object('state', 'branch');
    END IF;
    IF EXISTS (SELECT 1 FROM public.customer_account_stores s
               JOIN public.customers c ON c.id = s.customer_id AND c.deleted_at IS NULL
               WHERE s.account_id = a.id AND s.business_id = v_target) THEN
        RETURN jsonb_build_object('state', 'joined');
    END IF;
    -- Another company's shop. Only the name of the customer's own shop is returned.
    RETURN jsonb_build_object('state', 'other',
        'homeShop', (SELECT name FROM public.businesses WHERE id = a.business_id));
END;
$$;
REVOKE ALL ON FUNCTION public.my_shop_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_shop_access(text) TO authenticated;

-- ── 2 ─────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_shops() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    WITH mine AS (
        SELECT a.business_id, true AS current FROM public.customer_accounts a WHERE a.id = auth.uid()
        UNION
        SELECT s.business_id, false FROM public.customer_account_stores s
        JOIN public.customers c ON c.id = s.customer_id AND c.deleted_at IS NULL
        WHERE s.account_id = auth.uid()
    ), one AS (
        SELECT business_id, bool_or(current) AS current FROM mine GROUP BY business_id
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'name', b.name, 'logoUrl', b.logo_url, 'type', b.business_type,
               'slug', b.website_slug, 'host', public.fn_website_home_host(b.id),
               'current', o.current) ORDER BY o.current DESC, b.name), '[]'::jsonb)
    FROM one o JOIN public.businesses b ON b.id = o.business_id
    WHERE b.deleted_at IS NULL AND b.website_slug IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.my_shops() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_shops() TO authenticated;

-- ── 3 ─────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.place_online_order_at(
    p_slug text, p_items jsonb, p_fulfilment text, p_address text, p_notes text,
    p_zone_id uuid DEFAULT NULL, p_points integer DEFAULT 0, p_promo_code text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.';
    END IF;
    -- switch_my_store takes this account's lock until the end of this transaction, so no other
    -- tab can move the account before the order is saved. It refuses another company's shop.
    PERFORM public.switch_my_store(p_slug);
    IF NOT EXISTS (SELECT 1 FROM public.customer_accounts a JOIN public.businesses b ON b.id = a.business_id
                   WHERE a.id = auth.uid() AND b.website_slug = p_slug) THEN
        RAISE EXCEPTION 'Your account is not at this shop. Please refresh the page.';
    END IF;
    RETURN public.place_online_order(p_items, p_fulfilment, p_address, p_notes, p_zone_id, p_points, p_promo_code);
END;
$$;
REVOKE ALL ON FUNCTION public.place_online_order_at(text, jsonb, text, text, text, uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_online_order_at(text, jsonb, text, text, text, uuid, integer, text) TO authenticated;

-- ── 4 ─────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_mkt_lock_landing_slug() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF OLD.published_at IS NOT NULL AND OLD.landing_slug IS NOT NULL
       AND NEW.landing_slug IS DISTINCT FROM OLD.landing_slug THEN
        RAISE EXCEPTION 'This campaign''s page has been public at /promotions/%, so its address can''t change. Copy the campaign to use a new address.', OLD.landing_slug
            USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_mkt_lock_landing_slug ON public.marketing_campaigns;
CREATE TRIGGER trg_mkt_lock_landing_slug BEFORE UPDATE OF landing_slug ON public.marketing_campaigns
    FOR EACH ROW EXECUTE FUNCTION public.fn_mkt_lock_landing_slug();
