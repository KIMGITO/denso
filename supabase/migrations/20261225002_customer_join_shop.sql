-- Approved by the owner 2026-12-03 as the "silent join" (website joins on sign-in; no button,
-- no other shop named). To be replaced by separate per-shop accounts (separate-customer-accounts plan).
--
-- One login, a customer record at each shop. A person who signed up at shop A (email, phone or
-- Google) is joined to shop B when they sign in on shop B's website, with the same login. Shop B
-- gets a NEW customer record of its own: nothing is copied or matched from shop A (no orders,
-- points, debts, addresses), and shop A's record is untouched. Each shop still only sees its own
-- customers (RLS unchanged).
--
-- Before: customer_accounts.id is the login and points at one shop; switch_my_store only moved it
-- between branches with the same owner, so a shop A customer could not buy at shop B at all with
-- the same Google account (and was shown shop A's account on shop B's website).
--
-- Rules:
--   * The website calls join_shop when someone signs in on that shop's site (never on a mere visit:
--     a session is per website address), and never names the other shop.
--   * Only a shop that is open for online orders can be joined.
--   * Never matched to an existing customer by phone or email (both unverified here); staff can
--     merge records later with the existing merge tools.
--   * After joining, switch_my_store may move the account to that shop like a branch.

CREATE OR REPLACE FUNCTION public.fn_account_joined(p_account uuid, p_business uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.customer_account_stores s
                   JOIN public.customers c ON c.id = s.customer_id AND c.deleted_at IS NULL
                   WHERE s.account_id = p_account AND s.business_id = p_business);
$$;
REVOKE ALL ON FUNCTION public.fn_account_joined(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Same as before, plus: a shop this account has already joined counts like a branch.
CREATE OR REPLACE FUNCTION public.switch_my_store(p_slug text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_account  public.customer_accounts%ROWTYPE;
    v_target   UUID;
    v_store    public.customer_account_stores%ROWTYPE;
    v_customer UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::TEXT, 0));

    SELECT * INTO v_account FROM public.customer_accounts WHERE id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT id INTO v_target FROM public.businesses
    WHERE website_slug = p_slug AND deleted_at IS NULL;
    IF v_target IS NULL THEN
        RAISE EXCEPTION 'This shop is not available.';
    END IF;
    IF v_target = v_account.business_id THEN
        RETURN p_slug;
    END IF;
    IF NOT public.fn_branches_share_owner(v_account.business_id, v_target)
       AND NOT public.fn_account_joined(v_account.id, v_target) THEN
        RAISE EXCEPTION 'Join this shop first.' USING ERRCODE = 'P0001', HINT = 'not_joined';
    END IF;

    INSERT INTO public.customer_account_stores (account_id, business_id, customer_id, delivery_zone_id)
    VALUES (v_account.id, v_account.business_id, v_account.customer_id, v_account.delivery_zone_id)
    ON CONFLICT (account_id, business_id) DO UPDATE
    SET customer_id = EXCLUDED.customer_id,
        delivery_zone_id = EXCLUDED.delivery_zone_id,
        updated_at = NOW();

    SELECT * INTO v_store FROM public.customer_account_stores
    WHERE account_id = v_account.id AND business_id = v_target;
    v_customer := v_store.customer_id;

    IF v_customer IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.customers WHERE id = v_customer AND deleted_at IS NULL
    ) THEN
        INSERT INTO public.customers (business_id, name, phone, email, description, last_modified_by)
        VALUES (v_target, v_account.name, v_account.phone, v_account.email, 'Website account', 'website')
        RETURNING id INTO v_customer;
        INSERT INTO public.customer_account_stores (account_id, business_id, customer_id)
        VALUES (v_account.id, v_target, v_customer)
        ON CONFLICT (account_id, business_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, updated_at = NOW();
    END IF;

    UPDATE public.customer_accounts
    SET business_id = v_target,
        customer_id = v_customer,
        delivery_zone_id = v_store.delivery_zone_id
    WHERE id = v_account.id;

    RETURN p_slug;
END;
$$;
REVOKE ALL ON FUNCTION public.switch_my_store(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.switch_my_store(text) TO authenticated;

-- "Join <shop>": a new customer record at that shop for this login, then the account moves there.
CREATE OR REPLACE FUNCTION public.join_shop(p_slug text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_account public.customer_accounts%ROWTYPE;
    v_target  uuid;
    v_customer uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::TEXT, 0));
    SELECT * INTO v_account FROM public.customer_accounts WHERE id = auth.uid();
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Please finish creating your account first.';
    END IF;
    SELECT id INTO v_target FROM public.businesses WHERE website_slug = p_slug AND deleted_at IS NULL;
    IF v_target IS NULL OR NOT COALESCE((public.fn_website_shop(v_target)->>'orders_open')::boolean, false) THEN
        RAISE EXCEPTION 'This shop is not taking new customers online right now.';
    END IF;
    IF v_target <> v_account.business_id
       AND NOT public.fn_branches_share_owner(v_account.business_id, v_target)
       AND NOT public.fn_account_joined(v_account.id, v_target) THEN
        INSERT INTO public.customers (business_id, name, phone, email, description, last_modified_by)
        VALUES (v_target, v_account.name, v_account.phone, v_account.email, 'Website account', 'website')
        RETURNING id INTO v_customer;
        INSERT INTO public.customer_account_stores (account_id, business_id, customer_id)
        VALUES (v_account.id, v_target, v_customer)
        ON CONFLICT (account_id, business_id) DO UPDATE SET customer_id = EXCLUDED.customer_id, updated_at = NOW();
    END IF;
    RETURN public.switch_my_store(p_slug);
END;
$$;
REVOKE ALL ON FUNCTION public.join_shop(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_shop(text) TO authenticated;
