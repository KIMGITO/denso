-- 20261231034: Sign in and sign up with Google in the staff app (web, Android, desktop).
-- Decision record: docs/adr/0001-google-sign-in-staff-app.md.
--
-- The staff-auth edge function checks Google's ID token itself (Supabase's own Google provider
-- stays off for the staff app: with "Confirm email" off it would join Google to an unproven
-- password account). These two functions are the database half; only the service role calls them.
--
-- staff_google_find(email)   -> NULL when no login has that email, else {id, verified, customer}.
-- staff_google_finish(id, sub, scrub)
--   scrub = false: Google has proven the inbox, so the email is marked verified.
--   scrub = true : the account was never verified, so it may have been made by someone else.
--                  The edge function has already replaced its password; here the invite claims
--                  and sessions are dropped and the email verified (otp_after_password_reset).
--   Either way the Google account id (sub) is kept in app_metadata.google_sub, server-only.

CREATE OR REPLACE FUNCTION public.staff_google_find(p_email text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'id', au.id,
        'verified', public.account_email_verified(au.id),
        'customer', COALESCE(au.raw_user_meta_data->>'account_type', '') = 'customer'
    )
    FROM auth.users au
    WHERE LOWER(TRIM(au.email)) = LOWER(TRIM(p_email))
    ORDER BY au.created_at
    LIMIT 1;
$$;
ALTER FUNCTION public.staff_google_find(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.staff_google_find(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_google_find(text) TO service_role;

CREATE OR REPLACE FUNCTION public.staff_google_finish(p_auth_user_id uuid, p_sub text, p_scrub boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF p_auth_user_id IS NULL OR NULLIF(btrim(COALESCE(p_sub, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Google sign-in failed.' USING ERRCODE = '22023';
    END IF;

    IF p_scrub THEN
        PERFORM public.otp_after_password_reset(p_auth_user_id);
    ELSE
        UPDATE public.users u SET verified_email = au.email
        FROM auth.users au
        WHERE au.id = p_auth_user_id AND u.auth_user_id = au.id
          AND u.verified_email IS DISTINCT FROM au.email;

        UPDATE auth.users SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
        WHERE id = p_auth_user_id;
    END IF;

    UPDATE auth.users
    SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('google_sub', p_sub)
    WHERE id = p_auth_user_id;
END;
$$;
ALTER FUNCTION public.staff_google_finish(uuid, text, boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.staff_google_finish(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_google_finish(uuid, text, boolean) TO service_role;

-- ── A taken phone number stops a staff sign-up (owner, 2026-12-12) ────────────────────────
-- Before: handle_new_user quietly dropped a phone another account already had, so the account
-- was made without it. Now a staff sign-up with a taken phone is refused and nothing is saved
-- (the auth.users insert rolls back). The app asks staff_phone_taken first (through auth-otp)
-- so it can say so clearly. Customer logins are unchanged: their phone lives on the shop's
-- customer record, and USSD / phone sign-in logins are found by phone already.

CREATE OR REPLACE FUNCTION public.staff_phone_taken(p_phone text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT NULLIF(btrim(COALESCE(p_phone, '')), '') IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.users u WHERE u.phone = btrim(p_phone));
$$;
ALTER FUNCTION public.staff_phone_taken(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.staff_phone_taken(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_phone_taken(text) TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_phone TEXT := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'phone', NEW.phone, '')), '');
    m jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_first TEXT := NULLIF(btrim(COALESCE(m->>'first_name', m->>'given_name', '')), '');
    v_last  TEXT := NULLIF(btrim(COALESCE(m->>'last_name', m->>'family_name', '')), '');
    v_name  TEXT;
BEGIN
    IF v_phone IS NOT NULL AND EXISTS (SELECT 1 FROM public.users u WHERE u.phone = v_phone AND u.id <> NEW.id) THEN
        -- A staff sign-up typed this phone: refuse, so the account isn't made without it.
        IF COALESCE(m->>'account_type', '') <> 'customer' AND NULLIF(btrim(COALESCE(m->>'phone', '')), '') IS NOT NULL THEN
            RAISE EXCEPTION 'This phone number is already used by another account.' USING ERRCODE = '23505';
        END IF;
        v_phone := NULL;
    END IF;
    v_name := COALESCE(
        CASE WHEN v_first IS NOT NULL THEN concat_ws(' ', v_first, v_last) END,
        NULLIF(m->>'name', ''),
        NULLIF(m->>'full_name', ''),
        NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
        'User'
    );

    -- first_name NULL -> the names trigger splits v_name.
    INSERT INTO public.users (id, auth_user_id, name, first_name, last_name, email, phone, is_verified)
    VALUES (NEW.id, NEW.id, v_name, v_first, CASE WHEN v_first IS NOT NULL THEN v_last END, NEW.email, v_phone, FALSE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        phone = COALESCE(public.users.phone, EXCLUDED.phone);

    RETURN NEW;
END;
$$;
ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
