-- 20261231024_phone_later_guest_checkout.sql
-- Shop sign-up without a phone number (2026-12-10).
--
--   * fn_create_customer_account accepts a blank phone and stores '' (the columns stay NOT NULL;
--     fn_phone_key('') is NULL, so duplicate checks and the phone index ignore it). A phone that is
--     typed but not valid is still refused. The shopper adds it on Account > Profile, at delivery
--     checkout, or on the payment step (the M-Pesa prompt asks for it anyway).
--   * Guest checkout uses Supabase anonymous sign-in (auth.users.is_anonymous). The guest gets a
--     normal customer account, so orders, payment and receipts work as for any shopper, and the
--     account turns permanent if they later add an email and password. Turn "Anonymous sign-ins"
--     on in the Supabase project (Authentication > Sign In / Providers): see docs/TO_FINISH.md.
--
-- Reverse: restore fn_create_customer_account from 20261231018 (existing accounts keep their rows).

CREATE OR REPLACE FUNCTION public.fn_create_customer_account(p_uid uuid, p_slug text, p_name text, p_phone text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid UUID := p_uid;
    v_business_id UUID;
    v_customer_id UUID;
    v_email TEXT;
    v_first TEXT := public.fn_clean_name(p_first_name);
    v_last  TEXT := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name TEXT := left(COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g')), 100);
    v_phone TEXT := public.fn_normalize_phone(p_phone);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.';
    END IF;
    -- The page and the auth listener can both call this right after sign-up.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::TEXT, 0));
    IF EXISTS (SELECT 1 FROM public.customer_accounts WHERE id = v_uid) THEN
        RETURN v_uid;
    END IF;
    IF v_name = '' THEN
        RAISE EXCEPTION 'Please enter your first name.';
    END IF;
    -- The phone number can wait: a shopper who gave none is asked when delivery or payment needs it.
    IF v_phone IS NULL AND btrim(COALESCE(p_phone, '')) <> '' THEN
        RAISE EXCEPTION 'Please enter a valid phone number, like 0712 345 678.';
    END IF;
    v_phone := COALESCE(v_phone, '');

    SELECT id INTO v_business_id
    FROM public.businesses
    WHERE website_slug = p_slug AND deleted_at IS NULL;
    IF v_business_id IS NULL THEN
        RAISE EXCEPTION 'This shop is not available.';
    END IF;

    SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

    INSERT INTO public.customers (business_id, name, first_name, last_name, phone, email, description, last_modified_by)
    VALUES (v_business_id, v_name, v_first, v_last, v_phone, v_email, 'Website account', 'website')
    RETURNING id, name, first_name, last_name, phone INTO v_customer_id, v_name, v_first, v_last, v_phone;

    INSERT INTO public.customer_accounts (id, business_id, customer_id, name, first_name, last_name, phone, email)
    VALUES (v_uid, v_business_id, v_customer_id, v_name, v_first, v_last, v_phone, v_email);

    RETURN v_uid;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_create_customer_account(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_create_customer_account(uuid, text, text, text, text, text) TO service_role;
