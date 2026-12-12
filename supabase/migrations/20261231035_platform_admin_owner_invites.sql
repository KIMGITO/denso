-- Platform admins: a permanent owner, a "can manage admins" right, and invitations the person
-- accepts or declines (2026-12-12).
--
-- * The first platform admin is the owner. The owner can't be removed or demoted, even by SQL.
-- * Other admins can't invite or remove admins unless the owner switches that on for them.
-- * Nobody becomes an admin by being added: they are emailed, sign in with that confirmed email,
--   and accept or decline. An invitation lasts 7 days.
--
-- Reverse: restore the functions from 20261231008 and 20261204007; the new columns can stay.

ALTER TABLE public.platform_admins
    ADD COLUMN IF NOT EXISTS is_owner boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS can_manage_admins boolean NOT NULL DEFAULT false;

UPDATE public.platform_admins SET is_owner = true
WHERE auth_user_id = (SELECT auth_user_id FROM public.platform_admins ORDER BY created_at, auth_user_id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE is_owner);
CREATE UNIQUE INDEX IF NOT EXISTS platform_admins_one_owner ON public.platform_admins (is_owner) WHERE is_owner;

ALTER TABLE public.platform_admin_invites
    ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'declined')),
    ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
    ADD COLUMN IF NOT EXISTS responded_at timestamptz;

-- Whoever becomes an admin while there is no owner is the owner (the first sign-up's claim).
CREATE OR REPLACE FUNCTION public.fn_platform_admins_owner()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE is_owner) THEN
        NEW.is_owner := true;
    ELSE
        NEW.is_owner := false;
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_platform_admins_owner ON public.platform_admins;
CREATE TRIGGER trg_platform_admins_owner BEFORE INSERT ON public.platform_admins
    FOR EACH ROW EXECUTE FUNCTION public.fn_platform_admins_owner();

CREATE OR REPLACE FUNCTION public.fn_platform_admins_lock()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id THEN
        RAISE EXCEPTION 'A platform admin''s account can''t be changed' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.is_owner AND NOT NEW.is_owner THEN
        RAISE EXCEPTION 'The platform owner can''t be changed' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.auth_user_id) THEN
        IF OLD.is_owner THEN
            RAISE EXCEPTION 'The platform owner can''t be removed' USING ERRCODE = '42501';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id <> OLD.auth_user_id) THEN
            RAISE EXCEPTION 'The last platform admin can''t be removed' USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

-- The owner, or an admin the owner allowed.
CREATE OR REPLACE FUNCTION public.fn_require_admin_manager()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF NOT EXISTS (SELECT 1 FROM public.platform_admins
                   WHERE auth_user_id = auth.uid() AND (is_owner OR can_manage_admins)) THEN
        RAISE EXCEPTION 'Only the platform owner, or an admin they allowed, can change who the admins are.' USING ERRCODE = '42501';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_require_admin_manager() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.platform_admins_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN jsonb_build_object(
        'is_owner', EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id = auth.uid() AND is_owner),
        'can_manage', EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id = auth.uid() AND (is_owner OR can_manage_admins)),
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
                'is_me', pa.auth_user_id = auth.uid(),
                'is_owner', pa.is_owner,
                'can_manage', pa.is_owner OR pa.can_manage_admins
            ) ORDER BY pa.is_owner DESC, pa.created_at)
            FROM public.platform_admins pa
            LEFT JOIN auth.users au ON au.id = pa.auth_user_id
            LEFT JOIN public.users u ON u.auth_user_id = pa.auth_user_id
        ), '[]'::jsonb),
        'invites', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('email', i.email, 'created_at', i.created_at, 'expires_at', i.expires_at,
                'status', CASE WHEN i.status = 'pending' AND i.expires_at <= now() THEN 'expired' ELSE i.status END)
                ORDER BY i.created_at)
            FROM public.platform_admin_invites i
        ), '[]'::jsonb));
END;
$$;

-- Invite by email. Always 'invited': the person has to accept. Inviting again sends a new email
-- and starts the 7 days again.
CREATE OR REPLACE FUNCTION public.platform_admin_add(p_email text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text := lower(trim(COALESCE(p_email, '')));
    v_by text;
BEGIN
    PERFORM public.fn_require_admin_manager();
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter a valid email address.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.platform_admins pa JOIN auth.users au ON au.id = pa.auth_user_id
               WHERE lower(au.email) = v_email) THEN
        RAISE EXCEPTION 'That person is already a platform admin.';
    END IF;

    INSERT INTO public.platform_admin_invites (email, invited_by) VALUES (v_email, auth.uid())
    ON CONFLICT (email) DO UPDATE SET invited_by = auth.uid(), status = 'pending', responded_at = NULL,
        created_at = now(), expires_at = now() + interval '7 days';

    SELECT COALESCE(NULLIF(trim(u.name), ''), pa.name) INTO v_by
    FROM public.platform_admins pa LEFT JOIN public.users u ON u.auth_user_id = pa.auth_user_id
    WHERE pa.auth_user_id = auth.uid() LIMIT 1;
    PERFORM public.fn_email_queue('platform_admin_invite', NULL, v_email, '',
        jsonb_build_object('invitedBy', COALESCE(v_by, 'A platform admin'), 'email', v_email,
                           'expiresOn', now() + interval '7 days', 'platform', public.fn_email_platform()),
        'platform_admin_invite:' || v_email || ':' || extract(epoch FROM now())::text);
    PERFORM public.fn_platform_log(NULL, 'admin_invited', jsonb_build_object('email', v_email));
    RETURN 'invited';
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_admin_invite_cancel(p_email text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text := lower(trim(COALESCE(p_email, '')));
BEGIN
    PERFORM public.fn_require_admin_manager();
    DELETE FROM public.platform_admin_invites WHERE email = v_email;
    IF FOUND THEN
        PERFORM public.fn_platform_log(NULL, 'admin_invite_cancelled', jsonb_build_object('email', v_email));
    END IF;
END;
$$;

-- The invitation waiting for the signed-in person, if any.
CREATE OR REPLACE FUNCTION public.platform_admin_invite_mine()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object('invited_by_name', COALESCE(NULLIF(trim(u.name), ''), pa.name, 'A platform admin'),
                              'expires_at', i.expires_at)
    FROM auth.users au
    JOIN public.platform_admin_invites i ON i.email = lower(au.email) AND i.status = 'pending' AND i.expires_at > now()
    LEFT JOIN public.platform_admins pa ON pa.auth_user_id = i.invited_by
    LEFT JOIN public.users u ON u.auth_user_id = i.invited_by
    WHERE au.id = auth.uid() AND au.email_confirmed_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.platform_admins me WHERE me.auth_user_id = au.id)
    LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_invite_mine() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_invite_mine() TO authenticated, service_role;

-- Accept or decline it. True when they are now an admin.
CREATE OR REPLACE FUNCTION public.platform_admin_invite_respond(p_accept boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text;
    v_by uuid;
BEGIN
    SELECT lower(au.email) INTO v_email FROM auth.users au
    WHERE au.id = auth.uid() AND au.email_confirmed_at IS NOT NULL;
    SELECT i.invited_by INTO v_by FROM public.platform_admin_invites i
    WHERE i.email = v_email AND i.status = 'pending' AND i.expires_at > now()
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That invitation is no longer valid. Ask for a new one.';
    END IF;
    IF p_accept IS NOT TRUE THEN
        UPDATE public.platform_admin_invites SET status = 'declined', responded_at = now() WHERE email = v_email;
        PERFORM public.fn_platform_log(NULL, 'admin_invite_declined', jsonb_build_object('email', v_email));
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
REVOKE ALL ON FUNCTION public.platform_admin_invite_respond(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_invite_respond(boolean) TO authenticated, service_role;

-- App builds from before this change call it at sign-in. Nobody is made an admin without accepting.
CREATE OR REPLACE FUNCTION public.platform_admin_claim()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT false $$;

-- Owner only: let another admin invite and remove admins, or stop them.
CREATE OR REPLACE FUNCTION public.platform_admin_set_manage(p_auth_user_id uuid, p_allow boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id = auth.uid() AND is_owner) THEN
        RAISE EXCEPTION 'Only the platform owner can change what an admin may do.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.platform_admins SET can_manage_admins = COALESCE(p_allow, false)
    WHERE auth_user_id = p_auth_user_id AND NOT is_owner;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That person is not another platform admin.';
    END IF;
    IF p_allow IS NOT TRUE THEN
        DELETE FROM public.platform_admin_invites WHERE invited_by = p_auth_user_id;
    END IF;
    PERFORM public.fn_platform_log(NULL, 'admin_rights_changed', jsonb_build_object(
        'email', (SELECT au.email FROM auth.users au WHERE au.id = p_auth_user_id), 'can_manage', COALESCE(p_allow, false)));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_admin_set_manage(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_admin_set_manage(uuid, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_admin_remove(p_auth_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text;
BEGIN
    PERFORM public.fn_require_admin_manager();
    IF p_auth_user_id = auth.uid() THEN
        RAISE EXCEPTION 'You cannot remove yourself. Ask the platform owner.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.platform_admins WHERE auth_user_id = p_auth_user_id AND is_owner) THEN
        RAISE EXCEPTION 'The platform owner can''t be removed.' USING ERRCODE = '42501';
    END IF;
    SELECT au.email INTO v_email FROM auth.users au WHERE au.id = p_auth_user_id;
    DELETE FROM public.platform_admins WHERE auth_user_id = p_auth_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That person is not a platform admin.';
    END IF;
    DELETE FROM public.platform_admin_invites WHERE invited_by = p_auth_user_id;
    PERFORM public.fn_platform_log(NULL, 'admin_removed', jsonb_build_object('email', v_email));
END;
$$;

INSERT INTO public.email_kinds (kind, category, identity, purpose, label, description, trigger_text, recipient_text, mandatory, default_on,
                                attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort) VALUES
 ('platform_admin_invite', 'team', 'platform', 'account', 'Platform admin invitation', 'Asks someone to accept or decline being a platform admin.', 'A platform admin invites them.', 'The person invited', true, true, 'none', false, 0, 0, NULL, '{invited_by,expires_on}', 40)
ON CONFLICT (kind) DO NOTHING;
