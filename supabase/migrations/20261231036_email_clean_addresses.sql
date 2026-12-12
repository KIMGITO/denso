-- A business that has its own email address sees and sends that address, not the one with the
-- 10-character code (2026-12-12): orders.kaykays@denso.co.ke, or orders@its-own-domain.
-- Outgoing shop emails already did this (mailer.ts); this covers the Mailboxes screen and replies
-- written in the Inbox. Mail to the old coded addresses still arrives.
--
-- Reverse: re-run the two functions from 20261223002 and DROP fn_email_public_address.

-- NULL when the business has no address of its own that can receive. Same order as mailer.ts.
CREATE OR REPLACE FUNCTION public.fn_email_public_address(p_business_id uuid, p_mailbox text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(
        (SELECT p_mailbox || '@' || e.domain FROM public.business_email_domains e
         WHERE e.business_id = p_business_id AND e.status = 'verified' AND e.receiving_status = 'receiving'
           AND public.has_module(p_business_id, 'own_domain') AND public.has_module(p_business_id, 'own_domain_email')),
        (SELECT CASE WHEN p_mailbox = 'support' THEN '' ELSE p_mailbox || '.' END || h.handle || '@' || s.domain
         FROM public.business_email_handles h,
              (SELECT NULLIF(lower(trim(email_inbound_domain)), '') AS domain FROM public.platform_settings LIMIT 1) s
         WHERE h.business_id = p_business_id AND public.has_module(p_business_id, 'business_email')));
$$;
REVOKE ALL ON FUNCTION public.fn_email_public_address(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_public_address(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.email_inbox_overview(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_domain text := (SELECT NULLIF(lower(trim(email_inbound_domain)), '') FROM public.platform_settings LIMIT 1);
    v_key text;
    v_manage boolean;
    v_me uuid := public.fn_my_user_id();
    v_boxes text[] := public.fn_email_my_mailboxes(p_business_id);
BEGIN
    v_manage := CASE WHEN p_business_id IS NULL THEN public.is_platform_admin()
                     ELSE public.has_permission(p_business_id, 'business.update') END;
    IF NOT v_manage AND cardinality(v_boxes) = 0 THEN
        RAISE EXCEPTION 'You don''t have access to any mailbox here.' USING ERRCODE = '42501';
    END IF;
    IF p_business_id IS NOT NULL THEN
        SELECT email_inbox_key INTO v_key FROM public.businesses WHERE id = p_business_id;
    END IF;
    RETURN jsonb_build_object(
        'domain', v_domain,
        'canManage', v_manage,
        'inboxReplies', CASE WHEN p_business_id IS NULL THEN true
                             ELSE COALESCE((SELECT inbox_replies FROM public.business_email_settings WHERE business_id = p_business_id), true) END,
        'mailboxes', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'mailbox', m.mailbox, 'label', m.label, 'description', m.description,
                'address', CASE WHEN v_domain IS NOT NULL THEN COALESCE(
                    public.fn_email_public_address(p_business_id, m.mailbox),
                    m.mailbox || CASE WHEN v_key IS NOT NULL THEN '+' || v_key ELSE '' END || '@' || v_domain) END,
                'roles', CASE WHEN p_business_id IS NULL THEN '{}'::text[] ELSE public.fn_email_mailbox_roles(p_business_id, m.mailbox) END,
                'defaultRoles', m.default_roles,
                'canRead', m.mailbox = ANY (v_boxes),
                'canReply', m.mailbox = ANY (v_boxes) AND public.fn_email_mailbox_access(p_business_id, m.mailbox, true),
                'open', (SELECT count(*) FROM public.email_threads t
                         WHERE t.business_id IS NOT DISTINCT FROM p_business_id AND t.mailbox = m.mailbox AND t.status = 'open'
                           AND m.mailbox = ANY (v_boxes)),
                'unread', (SELECT count(*) FROM public.email_threads t
                           LEFT JOIN public.email_thread_reads r ON r.thread_id = t.id AND r.user_id = v_me
                           WHERE t.business_id IS NOT DISTINCT FROM p_business_id AND t.mailbox = m.mailbox AND t.status = 'open'
                             AND m.mailbox = ANY (v_boxes)
                             AND t.last_inbound_at > COALESCE(r.read_at, '-infinity'::timestamptz)))
                ORDER BY m.sort)
            FROM public.email_mailboxes m
            WHERE m.scope = CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END
              AND (v_manage OR m.mailbox = ANY (v_boxes))), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.email_inbox_reply(p_thread_id uuid, p_body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t public.email_threads := public.fn_email_thread_for(p_thread_id, true);
    v_body text := btrim(COALESCE(p_body, ''));
    v_domain text := (SELECT NULLIF(lower(trim(email_inbound_domain)), '') FROM public.platform_settings LIMIT 1);
    v_key text;
    v_last public.email_messages;
    v_subject text;
    v_reply_to text;
    v_refs text;
    v_msg uuid;
    v_status text;
    v_outbox uuid;
    v_me uuid := public.fn_my_user_id();
BEGIN
    IF length(v_body) = 0 THEN
        RAISE EXCEPTION 'Write a reply first.';
    END IF;
    IF length(v_body) > 10000 THEN
        RAISE EXCEPTION 'The reply is too long (10,000 characters at most).';
    END IF;
    IF t.status = 'spam' THEN
        RAISE EXCEPTION 'This conversation is marked as spam. Move it back to the inbox first.';
    END IF;
    IF v_domain IS NULL THEN
        RAISE EXCEPTION 'Receiving email isn''t set up yet, so replies can''t come back. Ask the platform admin.';
    END IF;
    IF t.business_id IS NOT NULL THEN
        SELECT email_inbox_key INTO v_key FROM public.businesses WHERE id = t.business_id;
    END IF;
    SELECT * INTO v_last FROM public.email_messages WHERE thread_id = t.id AND direction = 'in' ORDER BY created_at DESC LIMIT 1;
    v_subject := CASE WHEN t.subject ~* '^\s*re\s*:' THEN t.subject ELSE 'Re: ' || COALESCE(NULLIF(t.subject, ''), 'Your email') END;
    -- A business with its own address replies with it, no code: the answer finds the conversation
    -- by the message it answers, or by the same person and subject.
    v_reply_to := COALESCE(public.fn_email_public_address(t.business_id, t.mailbox),
        t.mailbox || '+' || CASE WHEN v_key IS NOT NULL THEN v_key || '.' ELSE '' END || t.token || '@' || v_domain);
    SELECT string_agg(message_id, ' ' ORDER BY created_at) INTO v_refs
    FROM (SELECT message_id, created_at FROM public.email_messages
          WHERE thread_id = t.id AND message_id IS NOT NULL ORDER BY created_at DESC LIMIT 10) x;

    INSERT INTO public.email_messages (thread_id, business_id, direction, from_email, from_name, to_email, subject, body_text, sent_by)
    VALUES (t.id, t.business_id, 'out', t.mailbox || '@' || v_domain,
            (SELECT name FROM public.users WHERE id = v_me), t.contact_email, v_subject, v_body, v_me)
    RETURNING id INTO v_msg;

    v_status := public.fn_email_queue(
        CASE WHEN t.business_id IS NULL THEN 'platform_inbox_reply' ELSE 'inbox_reply' END,
        t.business_id, t.contact_email, COALESCE(t.contact_name, ''),
        jsonb_build_object(
            'subject', v_subject, 'body', v_body,
            'quoted', left(COALESCE(v_last.body_text, ''), 2000), 'quotedBy', COALESCE(v_last.from_name, v_last.from_email),
            'quotedAt', v_last.created_at,
            'inbox', jsonb_strip_nulls(jsonb_build_object('mailbox', t.mailbox, 'replyTo', v_reply_to,
                                                          'inReplyTo', v_last.message_id, 'references', v_refs))),
        'inbox:' || v_msg, NULL, t.customer_id, 'email_message', v_msg, NULL, NULL, NULL, NULL, true);
    SELECT id INTO v_outbox FROM public.email_outbox WHERE dedupe_key = 'inbox:' || v_msg;
    UPDATE public.email_messages SET outbox_id = v_outbox WHERE id = v_msg;
    IF v_status = 'error' OR v_outbox IS NULL THEN
        RAISE EXCEPTION 'The reply could not be queued. Try again.';
    END IF;

    UPDATE public.email_threads SET message_count = message_count + 1, last_message_at = now(), last_direction = 'out',
        preview = left(regexp_replace(v_body, '\s+', ' ', 'g'), 160), status = 'open'
    WHERE id = t.id;
    IF v_me IS NOT NULL THEN
        INSERT INTO public.email_thread_reads (thread_id, user_id, read_at) VALUES (t.id, v_me, now())
        ON CONFLICT (user_id, thread_id) DO UPDATE SET read_at = now();
    END IF;
    RETURN jsonb_build_object('id', v_msg, 'status', v_status,
        'message', CASE v_status WHEN 'skipped' THEN (SELECT last_error FROM public.email_outbox WHERE id = v_outbox) END);
END;
$$;
