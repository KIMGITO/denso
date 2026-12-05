-- The silent "join another shop" login is gone (2026-12-05): each company has its own shopper
-- logins now (20261231003_shopper_logins.sql). 20261225002 was never applied to live; this
-- undoes it so a database that did apply it ends up the same as one that did not.
-- destructive-ok: join_shop and fn_account_joined were never called by any released app or website.

DROP FUNCTION IF EXISTS public.join_shop(text);

-- switch_my_store back to the branches-of-one-owner-only rule (as before 20261225002).
CREATE OR REPLACE FUNCTION public.switch_my_store(p_slug text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
    IF NOT public.fn_branches_share_owner(v_account.business_id, v_target) THEN
        RAISE EXCEPTION 'You can only switch between branches of the same shop.';
    END IF;

    -- Keep the store being left, so its points and delivery area are there on the way back.
    INSERT INTO public.customer_account_stores (account_id, business_id, customer_id, delivery_zone_id)
    VALUES (v_account.id, v_account.business_id, v_account.customer_id, v_account.delivery_zone_id)
    ON CONFLICT (account_id, business_id) DO UPDATE
    SET customer_id = EXCLUDED.customer_id,
        delivery_zone_id = EXCLUDED.delivery_zone_id,
        updated_at = NOW();

    SELECT * INTO v_store FROM public.customer_account_stores
    WHERE account_id = v_account.id AND business_id = v_target;
    v_customer := v_store.customer_id;

    -- First visit to this store (or its customer was removed): a new customer there. Never
    -- matched to an existing customer by phone, because the phone number is unverified.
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

DROP FUNCTION IF EXISTS public.fn_account_joined(uuid, uuid);
