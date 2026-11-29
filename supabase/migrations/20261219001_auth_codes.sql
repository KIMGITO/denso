-- Sign-in, joining and reset codes (2026-11-29).
--
-- Rules (agreed with the owner):
--   * Email codes (confirm email, reset password): 6 digits, 10 minutes, 5 tries, used once.
--   * Business codes (personal invitation, shared join code): 8 letters/numbers (no I, O, 0, 1),
--     shown as ABCD-EFGH. One box takes both: check_code / use_code work out which it is.
--   * Every code works once:
--       - an invitation is deleted when it is used (finish_invitation);
--       - a join code is taken by the first person who uses it; nobody else can use it, and it is
--         revoked when that person is let in, turned away, or cancels. Workers then shows no QR.
--   * Invitation and email codes are stored only as a SHA-256 fingerprint (fn_code_hash). The
--     invitee gets the code by email (or the inviter copies it once, when it is made). Join codes
--     stay readable, because the manager shows the same QR picture until someone uses it.
--   * Before sign-in a code shows only the business, the role and a masked email (j***@gmail.com),
--     never the invitee's email or phone. Wrong guesses are limited per IP (10 per 15 minutes).
--   * One email = one account; it can be in any number of businesses. Inviting an email that
--     already has an account is allowed; only a second invitation to the same business is replaced.
--   * Someone with a request waiting at a business is told "Request already sent" (matched by
--     account, email or phone) instead of a second request being made.
-- No money moves here, so there is no books entry.

-- ── 1. Fingerprints ───────────────────────────────────────────────────────────────────────
-- Upper case, letters and numbers only (so "abcd-efgh" and "ABCDEFGH" match), old INV- prefix dropped.
CREATE OR REPLACE FUNCTION public.fn_code_clean(p_code text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT upper(regexp_replace(regexp_replace(COALESCE(p_code, ''), '^\s*INV-', '', 'i'), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.fn_code_hash(p_code text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT encode(extensions.digest(public.fn_code_clean(p_code), 'sha256'), 'hex');
$$;

-- "jane.doe@gmail.com" -> "ja***@gmail.com"
CREATE OR REPLACE FUNCTION public.fn_mask_email(p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_email IS NULL OR position('@' IN p_email) = 0 THEN NULL
        ELSE left(split_part(p_email, '@', 1), CASE WHEN length(split_part(p_email, '@', 1)) > 3 THEN 2 ELSE 1 END)
             || '***@' || split_part(p_email, '@', 2)
    END;
$$;

REVOKE ALL ON FUNCTION public.fn_code_clean(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_code_hash(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_mask_email(text) FROM PUBLIC, anon, authenticated;

-- ── 2. Invitations keep only the fingerprint ──────────────────────────────────────────────
-- Whatever writes a code (create_invitation, invite_supplier_user, an older app) stores the
-- fingerprint. A 64-character hex value is already one (or the unguessable default token).
CREATE OR REPLACE FUNCTION public.fn_hash_invitation_token()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.invitation_token IS NOT NULL AND NEW.invitation_token !~ '^[0-9a-f]{64}$' THEN
        NEW.invitation_token := public.fn_code_hash(NEW.invitation_token);
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_hash_invitation_token() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_hash_invitation_token ON public.invitations;
CREATE TRIGGER trg_hash_invitation_token
    BEFORE INSERT OR UPDATE OF invitation_token ON public.invitations
    FOR EACH ROW EXECUTE FUNCTION public.fn_hash_invitation_token();

-- Open invitations keep working: their emailed code matches its fingerprint.
UPDATE public.invitations
SET invitation_token = public.fn_code_hash(invitation_token)
WHERE invitation_token !~ '^[0-9a-f]{64}$';

-- An email that already has an account may be invited (one account, many businesses). Only a
-- second open invitation to the same business (or the same supplier) is refused.
CREATE OR REPLACE FUNCTION public.fn_check_invitation_email()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.email IS NOT NULL AND NEW.email <> '' AND EXISTS (
        SELECT 1 FROM public.invitations
        WHERE lower(email) = lower(NEW.email)
          AND business_id = NEW.business_id
          AND supplier_id IS NOT DISTINCT FROM NEW.supplier_id
          AND status = 'Pending'
          AND expires_at > NOW()
          AND id <> NEW.id
    ) THEN
        RAISE EXCEPTION 'This email already has an open invitation to this business.';
    END IF;
    RETURN NEW;
END;
$$;

-- Invitations are made by create_invitation only (the database makes the code).
DROP POLICY IF EXISTS pol_invitations_insert ON public.invitations;
REVOKE INSERT ON public.invitations FROM anon, authenticated;

-- ── 3. Making an invitation ───────────────────────────────────────────────────────────────
-- Returns the code once, for the email (and for the inviter to copy). Asking again for the same
-- email at the same business replaces the old code ("Send a new code").
CREATE OR REPLACE FUNCTION public.create_invitation(
    p_business_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL, p_role text DEFAULT 'Staff')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_email text := lower(btrim(COALESCE(p_email, '')));
    v_role public.employee_role;
    v_code text;
    v_id uuid;
    v_expires timestamptz := now() + interval '72 hours';
    v_try integer := 0;
BEGIN
    IF NOT public.has_permission(p_business_id, 'staff.invite', 'invitations.create') THEN
        RAISE EXCEPTION 'You do not have permission to invite staff.' USING ERRCODE = '42501';
    END IF;
    IF NULLIF(btrim(COALESCE(p_name, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Enter their name.';
    END IF;
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter a valid email address.';
    END IF;
    BEGIN
        v_role := p_role::public.employee_role;
    EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Choose a role.';
    END;
    IF v_role = 'Owner' THEN
        RAISE EXCEPTION 'A business has one owner. Choose another role.';
    END IF;
    IF v_role = 'Supplier' THEN
        RAISE EXCEPTION 'Invite supplier staff from Suppliers.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.business_memberships m
        JOIN public.users u ON u.id = m.user_id
        JOIN auth.users a ON a.id = u.auth_user_id
        WHERE m.business_id = p_business_id AND m.status = 'Active' AND lower(a.email) = v_email
    ) THEN
        RAISE EXCEPTION 'They are already in this business.';
    END IF;

    DELETE FROM public.invitations
    WHERE business_id = p_business_id AND lower(email) = v_email AND supplier_id IS NULL;

    LOOP
        v_try := v_try + 1;
        v_code := public.fn_new_join_code();
        BEGIN
            INSERT INTO public.invitations (business_id, invited_by, name, email, phone, role, invitation_token, expires_at, status)
            VALUES (p_business_id, public.fn_my_user_id(), left(btrim(p_name), 120), v_email,
                    NULLIF(btrim(COALESCE(p_phone, '')), ''), v_role, v_code, v_expires, 'Pending')
            RETURNING id INTO v_id;
            EXIT;
        EXCEPTION WHEN unique_violation THEN
            IF v_try >= 5 THEN RAISE; END IF;
        END;
    END LOOP;

    RETURN jsonb_build_object('id', v_id, 'code', v_code, 'expires_at', v_expires,
                              'business_name', (SELECT name FROM public.businesses WHERE id = p_business_id));
END;
$$;
ALTER FUNCTION public.create_invitation(uuid, text, text, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_invitation(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invitation(uuid, text, text, text, text) TO authenticated, service_role;

-- Supplier staff: same 8-letter code from the database's random source (was random()).
CREATE OR REPLACE FUNCTION public.invite_supplier_user(p_supplier_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_s     public.suppliers%ROWTYPE;
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
    v_code  TEXT;
    v_id    UUID;
BEGIN
    SELECT * INTO v_s FROM public.suppliers WHERE id = p_supplier_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'That supplier was not found.'; END IF;
    PERFORM public.assert_business_member(v_s.business_id);
    PERFORM public.assert_permission(v_s.business_id, 'suppliers.portal');
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter the email address they will sign in with.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.business_memberships m JOIN public.users u ON u.id = m.user_id
        WHERE m.business_id = v_s.business_id AND m.status = 'Active' AND lower(u.email) = v_email
    ) THEN
        RAISE EXCEPTION 'That email belongs to someone on your team. Use the supplier''s own email.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.supplier_accounts a JOIN public.users u ON u.id = a.user_id
        WHERE a.supplier_id = p_supplier_id AND a.status = 'active' AND lower(u.email) = v_email
    ) THEN
        RAISE EXCEPTION 'They already have app access for this supplier.';
    END IF;
    DELETE FROM public.invitations
    WHERE business_id = v_s.business_id AND supplier_id = p_supplier_id AND lower(email) = v_email;
    v_code := public.fn_new_join_code();
    INSERT INTO public.invitations (business_id, invited_by, name, email, phone, role, invitation_token, expires_at, status, supplier_id)
    VALUES (v_s.business_id, public.fn_my_user_id(), left(COALESCE(NULLIF(btrim(p_name), ''), v_s.name), 120), v_email,
            NULLIF(btrim(COALESCE(p_phone, '')), ''), 'Supplier', v_code, NOW() + INTERVAL '7 days', 'Pending', p_supplier_id)
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('id', v_id, 'code', v_code, 'supplierName', COALESCE(NULLIF(v_s.company, ''), v_s.name));
END;
$$;

-- The supplier sheet no longer shows old codes (only the fingerprint is kept): "Send a new code".
CREATE OR REPLACE FUNCTION public.supplier_access_list(p_supplier_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_b UUID;
BEGIN
    SELECT business_id INTO v_b FROM public.suppliers WHERE id = p_supplier_id;
    IF v_b IS NULL THEN RETURN '{}'::JSONB; END IF;
    PERFORM public.assert_business_member(v_b);
    PERFORM public.assert_permission(v_b, 'suppliers.view');
    RETURN jsonb_build_object(
        'accounts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', u.name, 'email', u.email, 'since', a.created_at,
                                                                 'lastSeen', a.last_seen_at) ORDER BY a.created_at)
                              FROM public.supplier_accounts a JOIN public.users u ON u.id = a.user_id
                              WHERE a.supplier_id = p_supplier_id AND a.status = 'active'), '[]'::JSONB),
        'invitations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'email', i.email, 'phone', i.phone,
                                                                    'expiresAt', i.expires_at) ORDER BY i.created_at)
                                 FROM public.invitations i
                                 WHERE i.supplier_id = p_supplier_id AND i.status = 'Pending' AND i.expires_at > NOW()), '[]'::JSONB));
END;
$$;

-- ── 4. Accepting by code (signing up, or signed in) ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.accept_invitation_with_token(p_token text, p_auth_user_id uuid, p_name text, p_phone text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_invite      RECORD;
    v_login_email TEXT;
BEGIN
    IF NOT public.invite_guesses_left() THEN
        RAISE EXCEPTION 'Too many wrong codes. Please wait 15 minutes and try again.';
    END IF;

    SELECT * INTO v_invite
    FROM public.invitations
    WHERE invitation_token = public.fn_code_hash(p_token)
      AND status = 'Pending'
      AND expires_at > NOW()
    FOR UPDATE;

    IF NOT FOUND THEN
        PERFORM public.check_rate_limit(public.invite_guess_key(), 1000000, 900);
        RETURN FALSE;
    END IF;

    IF auth.uid() IS NOT NULL AND auth.uid() <> p_auth_user_id THEN
        RAISE EXCEPTION 'This invitation belongs to a different account.';
    END IF;

    SELECT email INTO v_login_email FROM auth.users WHERE id = p_auth_user_id;
    IF v_login_email IS NULL
       OR LOWER(TRIM(v_login_email)) <> LOWER(TRIM(v_invite.email)) THEN
        RAISE EXCEPTION 'This invitation was sent to another email. Use that email.';
    END IF;

    IF public.account_email_verified(p_auth_user_id) THEN
        PERFORM public.finish_invitation(v_invite.id, p_auth_user_id, p_name, p_phone);
    ELSE
        -- Held for this account until the email is confirmed (otp_confirm_signup finishes it).
        UPDATE public.invitations
        SET claimed_by = p_auth_user_id, claimed_at = NOW(), claimed_name = p_name, claimed_phone = p_phone
        WHERE id = v_invite.id;
    END IF;

    RETURN TRUE;
END;
$$;

-- The old lookup showed the invitee's email and phone to anyone with the code.
DROP FUNCTION IF EXISTS public.get_invitation_by_token(text);

-- ── 5. Join codes: one person each ────────────────────────────────────────────────────────
ALTER TABLE public.business_join_codes
    ADD COLUMN IF NOT EXISTS used_by uuid,
    ADD COLUMN IF NOT EXISTS used_at timestamptz;
ALTER TABLE public.join_requests
    ADD COLUMN IF NOT EXISTS join_code_id uuid REFERENCES public.business_join_codes(id) ON DELETE SET NULL;

-- The branch's live code with who used it (then the panel hides the QR), or NULL.
CREATE OR REPLACE FUNCTION public.get_join_code(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_permission(p_business_id, 'staff.invite') THEN
        RAISE EXCEPTION 'You do not have permission to invite staff.' USING ERRCODE = '42501';
    END IF;
    RETURN (SELECT jsonb_build_object('code', c.code, 'expires_at', c.expires_at, 'created_at', c.created_at,
                                      'used', c.used_by IS NOT NULL, 'used_at', c.used_at,
                                      'used_by_name', (SELECT j.name FROM public.join_requests j
                                                       WHERE j.join_code_id = c.id ORDER BY j.created_at DESC LIMIT 1))
            FROM public.business_join_codes c
            WHERE c.business_id = p_business_id AND c.revoked_at IS NULL AND c.expires_at > now());
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_revoke_used_join_code(p_request_id uuid)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
    UPDATE public.business_join_codes c SET revoked_at = now()
    FROM public.join_requests j
    WHERE j.id = p_request_id AND c.id = j.join_code_id AND c.revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.fn_revoke_used_join_code(uuid) FROM PUBLIC, anon, authenticated;

-- ── 6. One box for both kinds ─────────────────────────────────────────────────────────────
-- Before (or after) sign-in: what the code is for. Shows no personal details.
CREATE OR REPLACE FUNCTION public.check_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_clean text := public.fn_code_clean(p_code);
    v_uid uuid := auth.uid();
    i public.invitations;
    c public.business_join_codes;
BEGIN
    IF NOT public.invite_guesses_left() THEN
        RETURN jsonb_build_object('error', 'Too many wrong codes. Wait 15 minutes and try again.');
    END IF;

    IF length(v_clean) BETWEEN 6 AND 8 THEN
        SELECT * INTO i FROM public.invitations
        WHERE invitation_token = public.fn_code_hash(v_clean) AND status = 'Pending' AND expires_at > now();
        IF FOUND THEN
            RETURN jsonb_build_object(
                'kind', 'invite',
                'business_name', (SELECT name FROM public.businesses WHERE id = i.business_id),
                'role', i.role,
                'supplier', i.supplier_id IS NOT NULL,
                'email_hint', public.fn_mask_email(i.email),
                'expires_at', i.expires_at);
        END IF;

        SELECT * INTO c FROM public.business_join_codes
        WHERE code = v_clean AND revoked_at IS NULL AND expires_at > now();
        IF FOUND AND (c.used_by IS NULL OR c.used_by = v_uid) THEN
            RETURN jsonb_build_object(
                'kind', 'join',
                'business_name', (SELECT name FROM public.businesses WHERE id = c.business_id),
                'already_sent', c.used_by IS NOT NULL);
        END IF;
    END IF;

    PERFORM public.check_rate_limit(public.invite_guess_key(), 1000000, 900);
    RETURN jsonb_build_object('error', 'That code is wrong, used or expired. Ask for a new one.');
END;
$$;
ALTER FUNCTION public.check_code(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_code(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_code(text) TO anon, authenticated, service_role;

-- Signed in with a confirmed email: join (invitation) or ask to join (join code).
-- Answers {kind, status: joined | requested | already_sent, business_id?, business_name, request_id?}
-- or {error}. A wrong code is an answer, not an error, so the guess stays counted.
CREATE OR REPLACE FUNCTION public.use_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_clean text := public.fn_code_clean(p_code);
    v_email text;
    v_user public.users;
    i public.invitations;
    c public.business_join_codes;
    v_biz text;
    v_req uuid;
BEGIN
    IF v_uid IS NULL OR NOT public.account_email_verified(v_uid) THEN
        RAISE EXCEPTION 'Please verify your email first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.check_rate_limit('join_code:' || v_uid::text, 10, 900)
       OR NOT public.check_rate_limit('join_code_ip:' || public.request_ip(), 30, 900) THEN
        RAISE EXCEPTION 'Too many tries. Please wait 15 minutes and try again.';
    END IF;

    SELECT lower(btrim(email)) INTO v_email FROM auth.users WHERE id = v_uid;
    SELECT * INTO v_user FROM public.users WHERE auth_user_id = v_uid;

    -- A personal invitation
    SELECT * INTO i FROM public.invitations
    WHERE invitation_token = public.fn_code_hash(v_clean) AND status = 'Pending' AND expires_at > now()
    FOR UPDATE;
    IF FOUND THEN
        v_biz := (SELECT name FROM public.businesses WHERE id = i.business_id);
        IF lower(btrim(i.email)) <> v_email THEN
            RETURN jsonb_build_object('error',
                'This invitation was sent to ' || public.fn_mask_email(i.email) || '. Sign in with that email to use it.');
        END IF;
        PERFORM public.finish_invitation(i.id, v_uid, v_user.name, v_user.phone);
        RETURN jsonb_build_object('kind', 'invite', 'status', 'joined', 'business_id', i.business_id,
                                  'business_name', v_biz, 'supplier', i.supplier_id IS NOT NULL);
    END IF;

    -- A shared join code
    SELECT * INTO c FROM public.business_join_codes
    WHERE code = v_clean AND revoked_at IS NULL AND expires_at > now()
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'That code is wrong, used or expired. Ask for a new one.');
    END IF;
    v_biz := (SELECT name FROM public.businesses WHERE id = c.business_id);

    IF EXISTS (SELECT 1 FROM public.business_memberships
               WHERE business_id = c.business_id AND user_id = v_user.id AND status = 'Active') THEN
        RETURN jsonb_build_object('error', 'You are already in ' || v_biz || '.');
    END IF;

    -- Already waiting there (this account, or the same email or phone): no second request.
    SELECT id INTO v_req FROM public.join_requests
    WHERE business_id = c.business_id AND status = 'pending'
      AND (auth_user_id = v_uid
           OR lower(btrim(email)) = v_email
           OR (NULLIF(btrim(COALESCE(v_user.phone, '')), '') IS NOT NULL AND phone = v_user.phone))
    LIMIT 1;
    IF v_req IS NOT NULL THEN
        RETURN jsonb_build_object('kind', 'join', 'status', 'already_sent', 'request_id', v_req, 'business_name', v_biz);
    END IF;

    -- Used once: someone else took it.
    IF c.used_by IS NOT NULL THEN
        RETURN jsonb_build_object('error', 'That code is wrong, used or expired. Ask for a new one.');
    END IF;

    UPDATE public.business_join_codes SET used_by = v_uid, used_at = now() WHERE id = c.id;
    INSERT INTO public.join_requests (business_id, auth_user_id, user_id, name, email, phone, join_code_id)
    VALUES (c.business_id, v_uid, v_user.id,
            COALESCE(NULLIF(btrim(v_user.name), ''), 'New team member'), v_email,
            NULLIF(btrim(COALESCE(v_user.phone, '')), ''), c.id)
    RETURNING id INTO v_req;
    RETURN jsonb_build_object('kind', 'join', 'status', 'requested', 'request_id', v_req, 'business_name', v_biz);
END;
$$;
ALTER FUNCTION public.use_code(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.use_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.use_code(text) TO authenticated, service_role;

-- Older apps: same rules. The name and phone come from the account, not from what was typed.
CREATE OR REPLACE FUNCTION public.redeem_join_code(p_code text, p_name text DEFAULT NULL, p_phone text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    RETURN public.use_code(p_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_join_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.join_requests SET status = 'cancelled', decided_at = now()
    WHERE id = p_request_id AND auth_user_id = auth.uid() AND status = 'pending';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'That request can''t be cancelled.';
    END IF;
    PERFORM public.fn_revoke_used_join_code(p_request_id);
END;
$$;

-- Let them in with a role, or turn them away. Either way the code they used is revoked.
CREATE OR REPLACE FUNCTION public.decide_join_request(p_request_id uuid, p_approve boolean, p_role text DEFAULT 'Staff')
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r public.join_requests;
    v_role public.employee_role;
    v_user uuid;
BEGIN
    SELECT * INTO r FROM public.join_requests WHERE id = p_request_id FOR UPDATE;
    IF NOT FOUND OR NOT public.has_permission(r.business_id, 'staff.invite') THEN
        RAISE EXCEPTION 'You do not have permission to add staff.' USING ERRCODE = '42501';
    END IF;
    IF r.status <> 'pending' THEN
        RAISE EXCEPTION 'That request has already been answered.';
    END IF;
    IF NOT p_approve THEN
        UPDATE public.join_requests SET status = 'rejected', decided_by = auth.uid(), decided_at = now() WHERE id = r.id;
        PERFORM public.fn_revoke_used_join_code(r.id);
        RETURN;
    END IF;
    BEGIN
        v_role := p_role::public.employee_role;
    EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Choose a role.';
    END;
    IF v_role = 'Owner' THEN
        RAISE EXCEPTION 'A business has one owner. Choose another role.';
    END IF;
    IF v_role IN ('Admin', 'Administrator') AND NOT EXISTS (
        SELECT 1 FROM public.business_memberships m JOIN public.users u ON u.id = m.user_id
        WHERE m.business_id = r.business_id AND u.auth_user_id = auth.uid() AND m.role = 'Owner' AND m.status = 'Active') THEN
        RAISE EXCEPTION 'Only the owner can make someone an admin.' USING ERRCODE = '42501';
    END IF;
    v_user := r.user_id;
    IF v_user IS NULL THEN
        SELECT id INTO v_user FROM public.users WHERE auth_user_id = r.auth_user_id;
    END IF;
    IF v_user IS NULL THEN
        INSERT INTO public.users (id, auth_user_id, name, email, phone, is_verified)
        VALUES (r.auth_user_id, r.auth_user_id, r.name, r.email, r.phone, true)
        RETURNING id INTO v_user;
    END IF;
    -- The staff limit trigger refuses this when the plan is full.
    INSERT INTO public.business_memberships (business_id, user_id, role, status)
    VALUES (r.business_id, v_user, v_role, 'Active')
    ON CONFLICT (business_id, user_id) DO UPDATE SET role = v_role, status = 'Active';
    PERFORM public.fn_sync_employee(r.business_id, v_user);
    UPDATE public.join_requests
    SET status = 'approved', role = v_role, user_id = v_user, decided_by = auth.uid(), decided_at = now()
    WHERE id = r.id;
    PERFORM public.fn_revoke_used_join_code(r.id);
END;
$$;

-- ── 7. Email codes: fingerprint only, 10 minutes ──────────────────────────────────────────
DELETE FROM public.otps;  -- codes in flight were stored readable; a new one is one tap away

CREATE OR REPLACE FUNCTION public.otp_issue(p_email text, p_type text, p_code text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_email TEXT := LOWER(TRIM(p_email));
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.otps
        WHERE email = v_email AND type = p_type AND created_at > NOW() - INTERVAL '45 seconds'
    ) THEN
        RETURN FALSE;
    END IF;

    INSERT INTO public.otps (email, code, type, expires_at, attempts)
    VALUES (v_email, public.fn_code_hash(p_code), p_type, NOW() + INTERVAL '10 minutes', 0)
    ON CONFLICT (email, type) DO UPDATE SET
        code       = EXCLUDED.code,
        expires_at = EXCLUDED.expires_at,
        attempts   = 0,
        created_at = NOW();

    RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.otp_check(p_email text, p_type text, p_code text, p_consume boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_email TEXT := LOWER(TRIM(p_email));
    v_otp   public.otps%ROWTYPE;
BEGIN
    SELECT * INTO v_otp FROM public.otps WHERE email = v_email AND type = p_type FOR UPDATE;

    IF NOT FOUND OR v_otp.expires_at <= NOW() OR v_otp.attempts >= 5 THEN
        RETURN FALSE;
    END IF;

    IF v_otp.code <> public.fn_code_hash(p_code) THEN
        UPDATE public.otps SET attempts = attempts + 1 WHERE id = v_otp.id;
        RETURN FALSE;
    END IF;

    IF p_consume THEN
        DELETE FROM public.otps WHERE id = v_otp.id;
    END IF;

    RETURN TRUE;
END;
$$;

-- Old reset path, replaced by the auth-otp function (server-only, unused).
DROP FUNCTION IF EXISTS public.request_password_reset_otp(text);
DROP FUNCTION IF EXISTS public.save_otp(text, text, text);
DROP FUNCTION IF EXISTS public.update_user_password_by_email(text, text);
DROP FUNCTION IF EXISTS public.verify_password_reset_otp(text, text);
