-- Platform admins can add and remove each other from the console (2026-12-05), and save their own
-- profile there without a business open. Before this, admins were added by SQL only.
--
-- * An admin adds a person by email. A confirmed account with that email becomes an admin at once.
--   No account yet: a pending invite waits, and the person becomes an admin the first time they
--   sign in with that email confirmed (platform_admin_claim). Nobody is an admin by typing an email.
-- * The last admin can't be removed, and nobody removes themselves (ask another admin).
-- * Every change is written to platform_audit (Console > Activity).

ALTER TABLE public.platform_admins
    ADD COLUMN IF NOT EXISTS added_by uuid;

CREATE TABLE IF NOT EXISTS public.platform_admin_invites (
    email text PRIMARY KEY CHECK (email = lower(email) AND position('@' IN email) > 1),
    invited_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_admin_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_admin_invites FROM anon, authenticated;
GRANT ALL ON public.platform_admin_invites TO service_role;

-- Who the admins are, and who is waiting to become one.
CREATE OR REPLACE FUNCTION public.platform_admins_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN jsonb_build_object(
        'admins', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'auth_user_id', pa.auth_user_id,
                'name', COALESCE(NULLIF(trim(u.name), ''), pa.name),
                'email', au.email,
                'avatar', u.avatar,
                'added_at', pa.created_at,
                'added_by_name', (SELECT COALESCE(NULLIF(trim(bu.name), ''), b.name)
                                  FROM public.platform_admins b LEFT JOIN public.users bu ON bu.auth_user_id = b.auth_user_id
                                  WHERE b.auth_user_id = pa.added_by),
                'is_me', pa.auth_user_id = auth.uid()
            ) ORDER BY pa.created_at)
            FROM public.platform_admins pa
            LEFT JOIN auth.users au ON au.id = pa.auth_user_id
            LEFT JOIN public.users u ON u.auth_user_id = pa.auth_user_id
        ), '[]'::jsonb),
        'invites', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('email', i.email, 'created_at', i.created_at) ORDER BY i.created_at)
            FROM public.platform_admin_invites i
        ), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admins_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admins_list() TO authenticated, service_role;

-- Add an admin by email. Returns 'added' (had an account) or 'invited' (waits for sign-in).
CREATE OR REPLACE FUNCTION public.platform_admin_add(p_email text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text := lower(trim(COALESCE(p_email, '')));
    v_uid uuid;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter a valid email address.';
    END IF;

    SELECT au.id INTO v_uid FROM auth.users au
    WHERE lower(au.email) = v_email AND au.email_confirmed_at IS NOT NULL
    ORDER BY au.created_at LIMIT 1;

    IF v_uid IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id = v_uid) THEN
            RAISE EXCEPTION 'That person is already a platform admin.';
        END IF;
        INSERT INTO public.platform_admins (auth_user_id, name, added_by)
        VALUES (v_uid, (SELECT u.name FROM public.users u WHERE u.auth_user_id = v_uid LIMIT 1), auth.uid());
        DELETE FROM public.platform_admin_invites WHERE email = v_email;
        PERFORM public.fn_platform_log(NULL, 'admin_added', jsonb_build_object('email', v_email));
        RETURN 'added';
    END IF;

    INSERT INTO public.platform_admin_invites (email, invited_by) VALUES (v_email, auth.uid())
    ON CONFLICT (email) DO NOTHING;
    PERFORM public.fn_platform_log(NULL, 'admin_invited', jsonb_build_object('email', v_email));
    RETURN 'invited';
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_add(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_add(text) TO authenticated, service_role;

-- Take a waiting invite back.
CREATE OR REPLACE FUNCTION public.platform_admin_invite_cancel(p_email text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text := lower(trim(COALESCE(p_email, '')));
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF EXISTS (SELECT 1 FROM public.platform_admin_invites WHERE email = v_email) THEN
        DELETE FROM public.platform_admin_invites WHERE email = v_email;
        PERFORM public.fn_platform_log(NULL, 'admin_invite_cancelled', jsonb_build_object('email', v_email));
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_invite_cancel(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_invite_cancel(text) TO authenticated, service_role;

-- Remove another admin. Never yourself, never the last one.
CREATE OR REPLACE FUNCTION public.platform_admin_remove(p_auth_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_auth_user_id = auth.uid() THEN
        RAISE EXCEPTION 'You cannot remove yourself. Ask another platform admin.';
    END IF;
    IF (SELECT count(*) FROM public.platform_admins) <= 1 THEN
        RAISE EXCEPTION 'The last platform admin cannot be removed.';
    END IF;
    SELECT au.email INTO v_email FROM auth.users au WHERE au.id = p_auth_user_id;
    DELETE FROM public.platform_admins WHERE auth_user_id = p_auth_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That person is not a platform admin.';
    END IF;
    PERFORM public.fn_platform_log(NULL, 'admin_removed', jsonb_build_object('email', v_email));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_remove(uuid) TO authenticated, service_role;

-- Called when someone signs in and is not an admin: turns a waiting invite for their confirmed
-- email into the admin role. Returns true when they just became an admin.
CREATE OR REPLACE FUNCTION public.platform_admin_claim()
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text;
    v_by uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    SELECT lower(au.email) INTO v_email FROM auth.users au
    WHERE au.id = auth.uid() AND au.email_confirmed_at IS NOT NULL;
    IF v_email IS NULL THEN
        RETURN false;
    END IF;
    SELECT i.invited_by INTO v_by FROM public.platform_admin_invites i WHERE i.email = v_email;
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO public.platform_admins (auth_user_id, name, added_by)
    VALUES (auth.uid(), (SELECT u.name FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1), v_by)
    ON CONFLICT DO NOTHING;
    DELETE FROM public.platform_admin_invites WHERE email = v_email;
    PERFORM public.fn_platform_log(NULL, 'admin_added', jsonb_build_object('email', v_email, 'by', 'invite accepted'));
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_claim() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_claim() TO authenticated, service_role;

-- My own profile from the console (works with no business open): name, phone, picture.
CREATE OR REPLACE FUNCTION public.platform_my_profile_save(p_name text, p_phone text, p_avatar text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_name text := left(regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g'), 100);
    v_phone text := public.fn_normalize_phone(p_phone);
    v_row public.users%ROWTYPE;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF v_name = '' THEN
        RAISE EXCEPTION 'Please enter your name.';
    END IF;
    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'Please enter a valid phone number, like 0712 345 678.';
    END IF;
    UPDATE public.users
    SET name = v_name, phone = v_phone, avatar = NULLIF(trim(COALESCE(p_avatar, '')), ''), updated_at = now()
    WHERE auth_user_id = auth.uid()
    RETURNING * INTO v_row;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Your profile was not found.';
    END IF;
    UPDATE public.platform_admins SET name = v_name WHERE auth_user_id = auth.uid();
    RETURN jsonb_build_object('name', v_row.name, 'phone', v_row.phone, 'avatar', v_row.avatar);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_my_profile_save(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_my_profile_save(text, text, text) TO authenticated, service_role;
