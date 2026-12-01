-- Email inbox (2026-12-01). Emails people send or reply to a business arrive in the app, in the
-- mailbox they were written to (support, info, orders, billing...), and staff answer from the
-- same address. Builds on 20261223001 (outbox, kinds, webhook).
--
-- How a reply finds its business: every business email carries a Reply-To such as
-- "orders+3fa9c0d1e2@<inbound domain>". The part after "+" is the business's inbox key; a reply
-- written in the app adds the conversation's token ("orders+3fa9c0d1e2.9c1d2e3f4a5b@..."), so
-- the answer joins the right conversation. Plain "support@<domain>" is the platform's own inbox.
-- Resend receives the mail and calls email-webhook (email.received), which stores it through
-- fn_email_inbox_receive with the service key.
--
-- Who reads what: each mailbox has a list of roles (Email > Mailboxes; defaults below). Owners,
-- Admins and anyone with business.update read every mailbox. Others need email.inbox and a role
-- on that mailbox's list; replying also needs email.reply. Platform mailboxes: platform admins.
-- The database checks all of it (RLS on email_threads, every function, the files bucket).
-- No money moves here, so there is no books entry.

-- ── 1. Settings ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS email_inbound_domain text;

-- The key in a business's reply addresses (10 hex characters; a thread token has 12).
ALTER TABLE public.businesses
    ADD COLUMN IF NOT EXISTS email_inbox_key text DEFAULT substr(md5(gen_random_uuid()::text), 1, 10);
UPDATE public.businesses SET email_inbox_key = substr(md5(gen_random_uuid()::text), 1, 10) WHERE email_inbox_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS businesses_email_inbox_key_idx ON public.businesses (email_inbox_key);

-- Replies to this business's emails come to the app's inbox (true) or to its own reply-to address.
ALTER TABLE public.business_email_settings ADD COLUMN IF NOT EXISTS inbox_replies boolean NOT NULL DEFAULT true;

-- The kinds of reply the inbox sends. Category 'inbox' keeps them off Templates and Automation.
ALTER TABLE public.email_kinds DROP CONSTRAINT IF EXISTS email_kinds_category_check;
ALTER TABLE public.email_kinds ADD CONSTRAINT email_kinds_category_check
    CHECK (category IN ('account', 'team', 'billing', 'orders', 'sales', 'buying', 'stock', 'payments', 'marketing', 'inbox'));
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('inbox_reply', 'inbox', 'business', 'account', 'Reply from the inbox', 'A reply staff write in Email > Inbox.', 'Staff answer an email.', 'The person who wrote in', true, true, 'none', true, 0, 0, NULL, '{reply_subject}', 200),
 ('platform_inbox_reply', 'inbox', 'platform', 'account', 'Reply from the platform inbox', 'A reply platform admins write in the Console inbox.', 'A platform admin answers an email.', 'The person who wrote in', true, true, 'none', true, 0, 0, NULL, '{reply_subject}', 201)
ON CONFLICT (kind) DO UPDATE SET category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose,
    label = EXCLUDED.label, description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text,
    recipient_text = EXCLUDED.recipient_text, mandatory = EXCLUDED.mandatory, instant = EXCLUDED.instant,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ── 2. Mailboxes ──────────────────────────────────────────────────────────────────────────
-- The mailboxes (the part before the @). Same list as INBOX_MAILBOXES in
-- supabase/functions/shared/mailer.ts (npm test checks). default_roles: who reads it besides
-- Owners and Admins, until the business changes it.
CREATE TABLE IF NOT EXISTS public.email_mailboxes (
    scope text NOT NULL CHECK (scope IN ('business', 'platform')),
    mailbox text NOT NULL CHECK (mailbox ~ '^[a-z]+$'),
    label text NOT NULL,
    description text NOT NULL,
    default_roles text[] NOT NULL DEFAULT '{}',
    sort integer NOT NULL DEFAULT 0,
    PRIMARY KEY (scope, mailbox)
);
ALTER TABLE public.email_mailboxes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_mailboxes_read ON public.email_mailboxes;
CREATE POLICY email_mailboxes_read ON public.email_mailboxes FOR SELECT TO authenticated USING (true);
REVOKE ALL ON TABLE public.email_mailboxes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.email_mailboxes TO authenticated;
GRANT ALL ON TABLE public.email_mailboxes TO service_role;

INSERT INTO public.email_mailboxes (scope, mailbox, label, description, default_roles, sort) VALUES
 ('business', 'support', 'Support', 'Help requests, and anything sent to an address the app doesn''t know.', '{Manager}', 1),
 ('business', 'info', 'Info', 'General questions.', '{Manager}', 2),
 ('business', 'orders', 'Orders', 'Replies about orders and deliveries.', '{Manager,Cashier,"Sales Staff"}', 3),
 ('business', 'payments', 'Payments', 'Replies to receipts and payment emails.', '{Manager}', 4),
 ('business', 'billing', 'Billing', 'Replies to quotes, invoices and statements.', '{Manager}', 5),
 ('business', 'purchasing', 'Purchasing', 'Suppliers answering purchase orders.', '{Manager,"Inventory Manager"}', 6),
 ('business', 'welcome', 'Welcome', 'Replies to welcome emails.', '{Manager}', 7),
 ('business', 'feedback', 'Feedback', 'Replies to review requests.', '{Manager}', 8),
 ('business', 'offers', 'Offers', 'Replies to offers and adverts.', '{Manager}', 9),
 ('business', 'messages', 'Messages', 'Replies to messages sent to customers.', '{Manager}', 10),
 ('business', 'team', 'Team', 'Replies to invitations and team emails.', '{}', 11),
 ('platform', 'support', 'Support', 'Help requests to the platform, and unknown addresses.', '{}', 1),
 ('platform', 'info', 'Info', 'General questions.', '{}', 2),
 ('platform', 'welcome', 'Welcome', 'Replies to welcome and new-business emails.', '{}', 3),
 ('platform', 'billing', 'Billing', 'Replies about subscriptions and payments.', '{}', 4),
 ('platform', 'accounts', 'Accounts', 'Replies to sign-up and sign-in emails.', '{}', 5),
 ('platform', 'security', 'Security', 'Replies to security notices.', '{}', 6),
 ('platform', 'team', 'Team', 'Replies to team emails.', '{}', 7)
ON CONFLICT (scope, mailbox) DO UPDATE SET label = EXCLUDED.label, description = EXCLUDED.description,
    default_roles = EXCLUDED.default_roles, sort = EXCLUDED.sort;

-- A business's own choice of roles for a mailbox.
CREATE TABLE IF NOT EXISTS public.email_mailbox_settings (
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    mailbox text NOT NULL,
    roles text[] NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by uuid,
    PRIMARY KEY (business_id, mailbox)
);
ALTER TABLE public.email_mailbox_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_mailbox_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_mailbox_settings TO service_role;

-- ── 3. Conversations ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.email_threads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,  -- NULL: the platform's
    mailbox text NOT NULL,
    token text NOT NULL UNIQUE DEFAULT substr(md5(gen_random_uuid()::text), 1, 12),
    subject text NOT NULL DEFAULT '',
    subject_key text NOT NULL DEFAULT '',
    contact_email text NOT NULL,
    contact_name text,
    customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
    supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'spam')),
    message_count integer NOT NULL DEFAULT 0,
    last_message_at timestamptz NOT NULL DEFAULT now(),
    last_inbound_at timestamptz,
    last_direction text CHECK (last_direction IN ('in', 'out')),
    preview text,
    status_by uuid,
    status_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_threads_box_idx ON public.email_threads (business_id, mailbox, last_message_at DESC);
CREATE INDEX IF NOT EXISTS email_threads_contact_idx ON public.email_threads (business_id, contact_email, subject_key);

CREATE TABLE IF NOT EXISTS public.email_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id uuid NOT NULL REFERENCES public.email_threads(id) ON DELETE CASCADE,
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    direction text NOT NULL CHECK (direction IN ('in', 'out')),
    from_email text NOT NULL,
    from_name text,
    to_email text NOT NULL,
    subject text NOT NULL DEFAULT '',
    body_text text,
    body_html text,
    message_id text,
    in_reply_to text,
    provider_id text,
    auto_reply boolean NOT NULL DEFAULT false,
    outbox_id uuid REFERENCES public.email_outbox(id) ON DELETE SET NULL,
    sent_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_messages_thread_idx ON public.email_messages (thread_id, created_at);
CREATE INDEX IF NOT EXISTS email_messages_msgid_idx ON public.email_messages (business_id, message_id) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS email_messages_provider_idx ON public.email_messages (thread_id, provider_id) WHERE provider_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.email_message_files (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id uuid NOT NULL REFERENCES public.email_messages(id) ON DELETE CASCADE,
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    position integer NOT NULL,
    filename text NOT NULL,
    content_type text,
    bytes integer,
    path text NOT NULL UNIQUE,
    stored boolean NOT NULL DEFAULT false,
    skipped_reason text
);

-- When each person last opened a conversation (unread = a message came in after that).
CREATE TABLE IF NOT EXISTS public.email_thread_reads (
    thread_id uuid NOT NULL REFERENCES public.email_threads(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, thread_id)
);

-- Senders marked as spam: their mail to this business (or the platform) isn't kept.
CREATE TABLE IF NOT EXISTS public.email_inbox_blocks (
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    email text NOT NULL,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (business_id, email)
);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['email_messages', 'email_message_files', 'email_thread_reads', 'email_inbox_blocks'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
    END LOOP;
    -- Mail keeps arriving on an ended plan (the webhook uses the service key); staff changes stop.
    FOREACH t IN ARRAY ARRAY['email_mailbox_settings', 'email_threads', 'email_messages', 'email_message_files', 'email_inbox_blocks'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.%I
            FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only()', t);
    END LOOP;
END $$;

-- ── 4. Who may read and reply ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_email_mailbox_roles(p_business_id uuid, p_mailbox text) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT s.roles FROM public.email_mailbox_settings s WHERE s.business_id = p_business_id AND s.mailbox = p_mailbox),
                    (SELECT m.default_roles FROM public.email_mailboxes m WHERE m.scope = 'business' AND m.mailbox = p_mailbox),
                    '{}');
$$;

-- p_reply false: may read this mailbox. true: may also answer from it.
CREATE OR REPLACE FUNCTION public.fn_email_mailbox_access(p_business_id uuid, p_mailbox text, p_reply boolean DEFAULT false)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN false;
    END IF;
    IF p_business_id IS NULL THEN
        RETURN public.is_platform_admin();
    END IF;
    IF public.has_permission(p_business_id, 'business.update') THEN
        RETURN true;
    END IF;
    IF NOT public.has_permission(p_business_id, CASE WHEN p_reply THEN 'email.reply' ELSE 'email.inbox' END) THEN
        RETURN false;
    END IF;
    RETURN COALESCE(public.fn_my_role(p_business_id) = ANY (public.fn_email_mailbox_roles(p_business_id, p_mailbox)), false);
END;
$$;

-- The mailboxes this person can read here.
CREATE OR REPLACE FUNCTION public.fn_email_my_mailboxes(p_business_id uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(array_agg(m.mailbox), '{}')
    FROM public.email_mailboxes m
    WHERE m.scope = CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END
      AND public.fn_email_mailbox_access(p_business_id, m.mailbox);
$$;

-- Read only through the functions below; this policy is for the live unread counter.
ALTER TABLE public.email_threads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_threads FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.email_threads TO authenticated;
GRANT ALL ON TABLE public.email_threads TO service_role;
DROP POLICY IF EXISTS email_threads_read ON public.email_threads;
CREATE POLICY email_threads_read ON public.email_threads FOR SELECT TO authenticated
    USING (public.fn_email_mailbox_access(business_id, mailbox));

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'email_threads') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.email_threads;
    END IF;
END $$;

-- Attachments: a private bucket; a file can be opened by whoever can read its conversation.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('email-inbox', 'email-inbox', false, 10485760)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit;

CREATE OR REPLACE FUNCTION public.fn_email_file_readable(p_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.email_message_files f
        JOIN public.email_messages m ON m.id = f.message_id
        JOIN public.email_threads t ON t.id = m.thread_id
        WHERE f.path = p_path AND f.stored AND public.fn_email_mailbox_access(t.business_id, t.mailbox));
$$;

DROP POLICY IF EXISTS email_inbox_files_read ON storage.objects;
CREATE POLICY email_inbox_files_read ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'email-inbox' AND public.fn_email_file_readable(name));

-- ── 5. Branding: the reply addresses ──────────────────────────────────────────────────────
-- 20261223001's fn_email_shop plus the inbox key (only when replies come to the app).
CREATE OR REPLACE FUNCTION public.fn_email_shop(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'id', b.id,
        'name', b.name,
        'color', b.primary_color,
        'email', NULLIF(trim(b.contact_email), ''),
        'phone', NULLIF(trim(b.contact_phone), ''),
        'address', NULLIF(trim(b.address), ''),
        'host', public.fn_website_home_host(b.id),
        'slug', b.website_slug,
        'logo', CASE WHEN COALESCE(s.show_logo, true) AND b.logo_url ~ '^https://' THEN b.logo_url END,
        'senderName', NULLIF(trim(s.sender_name), ''),
        'replyTo', COALESCE(NULLIF(trim(s.reply_to), ''), NULLIF(trim(b.contact_email), '')),
        'footerNote', NULLIF(trim(s.footer_note), ''),
        'inboxKey', CASE WHEN COALESCE(s.inbox_replies, true)
                          AND (SELECT NULLIF(trim(ps.email_inbound_domain), '') FROM public.platform_settings ps LIMIT 1) IS NOT NULL
                         THEN b.email_inbox_key END,
        'poweredBy', COALESCE((SELECT pl.show_powered_by FROM public.tenant_subscriptions ts
                               JOIN public.plans pl ON pl.code = ts.plan_code
                               WHERE ts.tenant_id = b.tenant_id), true)))
    FROM public.businesses b
    LEFT JOIN public.business_email_settings s ON s.business_id = b.id
    WHERE b.id = p_business_id;
$$;

-- 20261223001's fn_email_platform plus the domain that receives mail.
CREATE OR REPLACE FUNCTION public.fn_email_platform() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'name', COALESCE(NULLIF(trim(ps.platform_name), ''), 'Denso'),
        'senderName', NULLIF(trim(ps.email_sender_name), ''),
        'replyTo', NULLIF(trim(ps.email_reply_to), ''),
        'footerNote', NULLIF(trim(ps.email_footer_note), ''),
        'supportEmail', NULLIF(trim(ps.support_email), ''),
        'appUrl', NULLIF(trim(ps.app_url), ''),
        'termsUrl', NULLIF(trim(ps.terms_url), ''),
        'inboundDomain', NULLIF(lower(trim(ps.email_inbound_domain)), ''),
        'downloads', jsonb_strip_nulls(jsonb_build_object(
            'android', NULLIF(trim(ps.download_android_url), ''),
            'windows', NULLIF(trim(ps.download_windows_url), ''),
            'linux', NULLIF(trim(ps.download_linux_url), '')))))
    FROM (SELECT 1) one LEFT JOIN public.platform_settings ps ON true
    LIMIT 1;
$$;

-- ── 6. Receiving (email-webhook, service key) ─────────────────────────────────────────────
-- "Re: Fwd: Your order" and "your order" are the same conversation.
CREATE OR REPLACE FUNCTION public.fn_email_subject_key(p_subject text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    -- Leading reply/forward marks: matches "Re: ", "FW: ", "Re[2]: ", "AW: " (repeated), not "Reorder".
    -- https://regex101.com/?regex=%5E%5Cs*((re%7Cfw%7Cfwd%7Caw%7Csv)%5Cs*(%5C%5B%5Cd%2B%5C%5D)%3F%5Cs*%3A%5Cs*)%2B&flags=i&testString=Re%3A%20Fwd%3A%20Your%20order
    SELECT lower(left(btrim(regexp_replace(COALESCE(p_subject, ''), '^\s*((re|fw|fwd|aw|sv)\s*(\[\d+\])?\s*:\s*)+', '', 'i')), 200));
$$;

-- One received email. p: { providerId, from, fromName, to[], subject, text, html, messageId,
-- inReplyTo, references[], autoReply, attachments[{ filename, contentType, bytes }] }.
-- Each address of ours it was sent to is one target (business + mailbox). Returns
-- { stored: [{ messageId, threadId, businessId, files: [{ id, position, path }] }], skipped: [...] }.
CREATE OR REPLACE FUNCTION public.fn_email_inbox_receive(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_domain text := (SELECT NULLIF(lower(trim(email_inbound_domain)), '') FROM public.platform_settings LIMIT 1);
    v_from text := lower(trim(COALESCE(p->>'from', '')));
    v_subject text := left(COALESCE(p->>'subject', ''), 300);
    v_key text := public.fn_email_subject_key(p->>'subject');
    v_refs text[] := ARRAY(SELECT jsonb_array_elements_text(COALESCE(p->'references', '[]'::jsonb)))
                     || ARRAY[NULLIF(p->>'inReplyTo', '')];
    v_text text := left(p->>'text', 100000);
    v_preview text;
    v_addr text;
    v_local text;
    v_base text;
    v_suffix text;
    v_bkey text;
    v_token text;
    v_business uuid;
    v_mailbox text;
    v_scope text;
    v_seen text[] := '{}';
    v_stored jsonb := '[]';
    v_skipped jsonb := '[]';
    v_thread public.email_threads;
    v_msg uuid;
    v_files jsonb;
    v_file jsonb;
    v_pos integer;
    v_customer uuid;
    v_supplier uuid;
    v_name text;
BEGIN
    IF v_domain IS NULL THEN
        RETURN jsonb_build_object('stored', '[]'::jsonb, 'skipped', jsonb_build_array('Receiving is off (no inbound domain).'));
    END IF;
    IF v_from !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RETURN jsonb_build_object('stored', '[]'::jsonb, 'skipped', jsonb_build_array('No sender address.'));
    END IF;
    v_preview := left(regexp_replace(COALESCE(v_text, regexp_replace(COALESCE(p->>'html', ''), '<[^>]*>', ' ', 'g')), '\s+', ' ', 'g'), 160);

    FOR v_addr IN SELECT DISTINCT lower(trim(a)) FROM jsonb_array_elements_text(COALESCE(p->'to', '[]'::jsonb)) a LOOP
        CONTINUE WHEN split_part(v_addr, '@', 2) <> v_domain;
        v_local := split_part(v_addr, '@', 1);
        v_base := split_part(v_local, '+', 1);
        v_suffix := CASE WHEN position('+' IN v_local) > 0 THEN substr(v_local, position('+' IN v_local) + 1) ELSE '' END;
        v_bkey := NULL; v_token := NULL; v_business := NULL; v_thread := NULL;
        IF v_suffix LIKE '%.%' THEN
            v_bkey := split_part(v_suffix, '.', 1); v_token := split_part(v_suffix, '.', 2);
        ELSIF length(v_suffix) = 10 THEN
            v_bkey := v_suffix;
        ELSIF v_suffix <> '' THEN
            v_token := v_suffix;
        END IF;
        IF v_bkey IS NOT NULL THEN
            SELECT id INTO v_business FROM public.businesses WHERE email_inbox_key = v_bkey;
            IF v_business IS NULL THEN
                v_skipped := v_skipped || to_jsonb(v_addr || ': unknown business');
                CONTINUE;
            END IF;
        END IF;
        v_scope := CASE WHEN v_business IS NULL THEN 'platform' ELSE 'business' END;
        v_mailbox := COALESCE((SELECT mailbox FROM public.email_mailboxes WHERE scope = v_scope AND mailbox = v_base), 'support');

        -- The conversation: its token, then the message it answers, then the same person and
        -- subject in this mailbox within 30 days, else a new one.
        IF v_token IS NOT NULL THEN
            SELECT * INTO v_thread FROM public.email_threads
            WHERE token = v_token AND business_id IS NOT DISTINCT FROM v_business;
        END IF;
        IF v_thread.id IS NULL AND cardinality(array_remove(v_refs, NULL)) > 0 THEN
            SELECT t.* INTO v_thread FROM public.email_messages m JOIN public.email_threads t ON t.id = m.thread_id
            WHERE m.business_id IS NOT DISTINCT FROM v_business AND m.message_id = ANY (v_refs)
            ORDER BY m.created_at DESC LIMIT 1;
        END IF;
        IF v_thread.id IS NULL THEN
            SELECT * INTO v_thread FROM public.email_threads
            WHERE business_id IS NOT DISTINCT FROM v_business AND mailbox = v_mailbox AND contact_email = v_from
              AND subject_key = v_key AND last_message_at > now() - interval '30 days'
            ORDER BY last_message_at DESC LIMIT 1;
        END IF;
        v_mailbox := COALESCE(v_thread.mailbox, v_mailbox);
        CONTINUE WHEN (COALESCE(v_business::text, '-') || ':' || v_mailbox) = ANY (v_seen);
        v_seen := v_seen || (COALESCE(v_business::text, '-') || ':' || v_mailbox);

        IF EXISTS (SELECT 1 FROM public.email_inbox_blocks b WHERE b.business_id IS NOT DISTINCT FROM v_business AND b.email = v_from) THEN
            v_skipped := v_skipped || to_jsonb(v_addr || ': sender marked as spam');
            CONTINUE;
        END IF;
        -- A flood from one sender (a loop or an attack) stops at 30 an hour per business.
        IF (SELECT count(*) FROM public.email_messages m
            WHERE m.business_id IS NOT DISTINCT FROM v_business AND m.direction = 'in' AND m.from_email = v_from
              AND m.created_at > now() - interval '1 hour') >= 30 THEN
            v_skipped := v_skipped || to_jsonb(v_addr || ': too many from this sender');
            CONTINUE;
        END IF;
        IF NULLIF(p->>'providerId', '') IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.email_messages m
            WHERE m.provider_id = p->>'providerId' AND m.business_id IS NOT DISTINCT FROM v_business AND m.direction = 'in') THEN
            v_skipped := v_skipped || to_jsonb(v_addr || ': already stored');
            CONTINUE;
        END IF;

        IF v_thread.id IS NULL THEN
            v_customer := NULL; v_supplier := NULL; v_name := NULLIF(left(trim(p->>'fromName'), 120), '');
            IF v_business IS NOT NULL THEN
                SELECT c.id, COALESCE(v_name, c.name) INTO v_customer, v_name FROM public.customers c
                WHERE c.business_id = v_business AND lower(c.email) = v_from AND c.deleted_at IS NULL LIMIT 1;
                IF v_customer IS NULL THEN
                    SELECT s.id, COALESCE(v_name, s.name) INTO v_supplier, v_name FROM public.suppliers s
                    WHERE s.business_id = v_business AND lower(s.email) = v_from AND s.deleted_at IS NULL LIMIT 1;
                END IF;
                v_name := COALESCE(v_name, NULLIF(left(trim(p->>'fromName'), 120), ''));
            END IF;
            INSERT INTO public.email_threads (business_id, mailbox, subject, subject_key, contact_email, contact_name, customer_id, supplier_id)
            VALUES (v_business, v_mailbox, v_subject, v_key, v_from, v_name, v_customer, v_supplier)
            RETURNING * INTO v_thread;
        END IF;

        INSERT INTO public.email_messages (thread_id, business_id, direction, from_email, from_name, to_email, subject,
                                           body_text, body_html, message_id, in_reply_to, provider_id, auto_reply)
        VALUES (v_thread.id, v_business, 'in', v_from, NULLIF(left(trim(p->>'fromName'), 120), ''), v_addr, v_subject,
                v_text, left(p->>'html', 400000), NULLIF(left(p->>'messageId', 300), ''), NULLIF(left(p->>'inReplyTo', 300), ''),
                NULLIF(p->>'providerId', ''), COALESCE((p->>'autoReply')::boolean, false))
        RETURNING id INTO v_msg;

        v_files := '[]';
        v_pos := 0;
        FOR v_file IN SELECT * FROM jsonb_array_elements(COALESCE(p->'attachments', '[]'::jsonb)) LOOP
            v_pos := v_pos + 1;
            EXIT WHEN v_pos > 20;
            INSERT INTO public.email_message_files (message_id, business_id, position, filename, content_type, bytes, path)
            VALUES (v_msg, v_business, v_pos,
                    COALESCE(NULLIF(left(v_file->>'filename', 150), ''), 'file-' || v_pos),
                    left(v_file->>'contentType', 100), NULLIF(v_file->>'bytes', '')::integer,
                    -- Path characters: anything but letters, digits, dot, dash and underscore becomes "_".
                    COALESCE(v_business::text, 'platform') || '/' || v_msg || '/' || v_pos || '-' ||
                    left(regexp_replace(COALESCE(v_file->>'filename', 'file'), '[^A-Za-z0-9._-]', '_', 'g'), 80))
            RETURNING jsonb_build_object('id', id, 'position', position, 'path', path) INTO v_file;
            v_files := v_files || v_file;
        END LOOP;

        UPDATE public.email_threads SET
            status = CASE WHEN status = 'spam' THEN 'spam' ELSE 'open' END,
            message_count = message_count + 1, last_message_at = now(), last_inbound_at = now(),
            last_direction = 'in', preview = v_preview,
            contact_name = COALESCE(contact_name, NULLIF(left(trim(p->>'fromName'), 120), ''))
        WHERE id = v_thread.id;
        v_stored := v_stored || jsonb_build_object('messageId', v_msg, 'threadId', v_thread.id, 'businessId', v_business, 'files', v_files);
    END LOOP;
    RETURN jsonb_build_object('stored', v_stored, 'skipped', v_skipped);
END;
$$;

-- After the webhook uploaded (or gave up on) an attachment.
CREATE OR REPLACE FUNCTION public.fn_email_inbox_file_done(p_id uuid, p_stored boolean, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.email_message_files SET stored = p_stored, skipped_reason = left(p_reason, 200) WHERE id = p_id;
$$;

-- ── 7. The Inbox screens ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_email_thread_for(p_thread_id uuid, p_reply boolean) RETURNS public.email_threads
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t public.email_threads;
BEGIN
    SELECT * INTO t FROM public.email_threads WHERE id = p_thread_id;
    IF NOT FOUND OR NOT public.fn_email_mailbox_access(t.business_id, t.mailbox, p_reply) THEN
        RAISE EXCEPTION '%', CASE WHEN p_reply THEN 'You can''t answer emails in this mailbox.' ELSE 'That conversation was not found.' END
            USING ERRCODE = '42501';
    END IF;
    RETURN t;
END;
$$;

-- Mailboxes, their addresses, who reads them and how many are unread for me.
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
                'address', CASE WHEN v_domain IS NOT NULL THEN
                    m.mailbox || CASE WHEN v_key IS NOT NULL THEN '+' || v_key ELSE '' END || '@' || v_domain END,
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

-- The badge: open conversations with mail I haven't opened, in the mailboxes I read.
CREATE OR REPLACE FUNCTION public.email_inbox_unread_count(p_business_id uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT count(*)::integer FROM public.email_threads t
    LEFT JOIN public.email_thread_reads r ON r.thread_id = t.id AND r.user_id = public.fn_my_user_id()
    WHERE t.business_id IS NOT DISTINCT FROM p_business_id AND t.status = 'open'
      AND t.mailbox = ANY (public.fn_email_my_mailboxes(p_business_id))
      AND t.last_inbound_at > COALESCE(r.read_at, '-infinity'::timestamptz);
$$;

-- p_filter: open, unread, closed, spam, all. p_mailbox NULL = every mailbox I read.
CREATE OR REPLACE FUNCTION public.email_inbox_threads(p_business_id uuid, p_mailbox text DEFAULT NULL, p_filter text DEFAULT 'open',
    p_search text DEFAULT NULL, p_before timestamptz DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_boxes text[] := public.fn_email_my_mailboxes(p_business_id);
    v_me uuid := public.fn_my_user_id();
    v_q text := NULLIF(lower(trim(COALESCE(p_search, ''))), '');
BEGIN
    IF p_mailbox IS NOT NULL THEN
        v_boxes := ARRAY(SELECT unnest(v_boxes) INTERSECT SELECT p_mailbox);
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(x ORDER BY x->>'lastAt' DESC) FROM (
            SELECT jsonb_build_object(
                'id', t.id, 'mailbox', t.mailbox, 'subject', t.subject, 'contactEmail', t.contact_email,
                'contactName', COALESCE(c.name, s.name, t.contact_name), 'customerId', t.customer_id, 'supplierId', t.supplier_id,
                'status', t.status, 'count', t.message_count, 'lastAt', t.last_message_at, 'preview', t.preview,
                'lastDirection', t.last_direction,
                'unread', t.last_inbound_at > COALESCE(r.read_at, '-infinity'::timestamptz)) AS x
            FROM public.email_threads t
            LEFT JOIN public.email_thread_reads r ON r.thread_id = t.id AND r.user_id = v_me
            LEFT JOIN public.customers c ON c.id = t.customer_id
            LEFT JOIN public.suppliers s ON s.id = t.supplier_id
            WHERE t.business_id IS NOT DISTINCT FROM p_business_id
              AND t.mailbox = ANY (v_boxes)
              AND CASE COALESCE(p_filter, 'open')
                    WHEN 'all' THEN t.status <> 'spam'
                    WHEN 'unread' THEN t.status = 'open' AND t.last_inbound_at > COALESCE(r.read_at, '-infinity'::timestamptz)
                    ELSE t.status = p_filter END
              AND (p_before IS NULL OR t.last_message_at < p_before)
              AND (v_q IS NULL OR t.contact_email LIKE '%' || v_q || '%' OR lower(COALESCE(t.contact_name, '')) LIKE '%' || v_q || '%'
                   OR lower(t.subject) LIKE '%' || v_q || '%' OR lower(COALESCE(t.preview, '')) LIKE '%' || v_q || '%')
            ORDER BY t.last_message_at DESC
            LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)) y), '[]'::jsonb);
END;
$$;

-- One conversation, oldest message first, and it counts as read for me.
CREATE OR REPLACE FUNCTION public.email_inbox_thread(p_thread_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t public.email_threads := public.fn_email_thread_for(p_thread_id, false);
    v_me uuid := public.fn_my_user_id();
BEGIN
    IF v_me IS NOT NULL THEN
        INSERT INTO public.email_thread_reads (thread_id, user_id, read_at) VALUES (t.id, v_me, now())
        ON CONFLICT (user_id, thread_id) DO UPDATE SET read_at = now();
    END IF;
    RETURN jsonb_build_object(
        'id', t.id, 'mailbox', t.mailbox, 'subject', t.subject, 'status', t.status,
        'contactEmail', t.contact_email,
        'contactName', COALESCE((SELECT name FROM public.customers WHERE id = t.customer_id),
                                (SELECT name FROM public.suppliers WHERE id = t.supplier_id), t.contact_name),
        'customerId', t.customer_id, 'supplierId', t.supplier_id,
        'canReply', public.fn_email_mailbox_access(t.business_id, t.mailbox, true),
        'messages', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', m.id, 'direction', m.direction, 'fromEmail', m.from_email, 'fromName', m.from_name,
                'toEmail', m.to_email, 'subject', m.subject, 'text', m.body_text, 'html', m.body_html,
                'at', m.created_at, 'autoReply', m.auto_reply,
                'sentBy', (SELECT u.name FROM public.users u WHERE u.id = m.sent_by),
                'status', o.status, 'error', o.last_error,
                'files', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'filename', f.filename, 'contentType', f.content_type,
                                                    'bytes', f.bytes, 'path', f.path, 'stored', f.stored, 'reason', f.skipped_reason)
                                                    ORDER BY f.position)
                                   FROM public.email_message_files f WHERE f.message_id = m.id), '[]'::jsonb))
                ORDER BY m.created_at)
            FROM public.email_messages m LEFT JOIN public.email_outbox o ON o.id = m.outbox_id
            WHERE m.thread_id = t.id), '[]'::jsonb));
END;
$$;

CREATE OR REPLACE FUNCTION public.email_inbox_mark_unread(p_thread_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t public.email_threads := public.fn_email_thread_for(p_thread_id, false);
BEGIN
    DELETE FROM public.email_thread_reads WHERE thread_id = t.id AND user_id = public.fn_my_user_id();
END;
$$;

-- open / closed (done) / spam. Spam also stops this sender's mail to this business; reopening
-- a spam conversation lets them write again.
CREATE OR REPLACE FUNCTION public.email_inbox_set_status(p_thread_id uuid, p_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    t public.email_threads := public.fn_email_thread_for(p_thread_id, true);
BEGIN
    IF p_status NOT IN ('open', 'closed', 'spam') THEN
        RAISE EXCEPTION 'Unknown status.';
    END IF;
    UPDATE public.email_threads SET status = p_status, status_by = public.fn_my_user_id(), status_at = now() WHERE id = t.id;
    IF p_status = 'spam' THEN
        INSERT INTO public.email_inbox_blocks (business_id, email, created_by)
        VALUES (t.business_id, t.contact_email, public.fn_my_user_id()) ON CONFLICT DO NOTHING;
    ELSIF t.status = 'spam' THEN
        DELETE FROM public.email_inbox_blocks WHERE business_id IS NOT DISTINCT FROM t.business_id AND email = t.contact_email;
    END IF;
END;
$$;

-- Answer a conversation. The reply goes through the outbox (retries, delivery reports, Logs),
-- from the conversation's mailbox, with a reply address that brings the answer back here.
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
    v_reply_to := t.mailbox || '+' || CASE WHEN v_key IS NOT NULL THEN v_key || '.' ELSE '' END || t.token || '@' || v_domain;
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

-- Who reads a mailbox (business.update). Owners and Admins always do, so they aren't listed.
CREATE OR REPLACE FUNCTION public.email_inbox_save_mailbox(p_business_id uuid, p_mailbox text, p_roles text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_roles text[];
BEGIN
    PERFORM public.assert_permission(p_business_id, 'business.update');
    IF NOT EXISTS (SELECT 1 FROM public.email_mailboxes WHERE scope = 'business' AND mailbox = p_mailbox) THEN
        RAISE EXCEPTION 'Unknown mailbox.';
    END IF;
    v_roles := ARRAY(SELECT DISTINCT r FROM unnest(COALESCE(p_roles, '{}')) r
                     WHERE r = ANY (enum_range(NULL::public.employee_role)::text[])
                       AND r NOT IN ('Owner', 'Admin', 'Administrator', 'Supplier', 'Support') ORDER BY r);
    INSERT INTO public.email_mailbox_settings (business_id, mailbox, roles, updated_by)
    VALUES (p_business_id, p_mailbox, v_roles, public.fn_my_user_id())
    ON CONFLICT (business_id, mailbox) DO UPDATE SET roles = EXCLUDED.roles, updated_at = now(), updated_by = EXCLUDED.updated_by;
END;
$$;

-- Replies to this business's emails come to the inbox (true) or its own reply-to address.
CREATE OR REPLACE FUNCTION public.email_inbox_save_settings(p_business_id uuid, p_inbox_replies boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.assert_permission(p_business_id, 'business.update');
    INSERT INTO public.business_email_settings (business_id, inbox_replies, updated_by)
    VALUES (p_business_id, COALESCE(p_inbox_replies, true), public.fn_my_user_id())
    ON CONFLICT (business_id) DO UPDATE SET inbox_replies = EXCLUDED.inbox_replies, updated_at = now(), updated_by = EXCLUDED.updated_by;
END;
$$;

-- The domain Resend receives mail for (platform admins). Empty turns receiving off.
CREATE OR REPLACE FUNCTION public.email_inbox_set_domain(p_domain text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v text := NULLIF(lower(btrim(COALESCE(p_domain, ''))), '');
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can change this.' USING ERRCODE = '42501';
    END IF;
    -- A domain name: matches "kaykays.com" and "in.kaykays.com", not "kaykays" or "-a.com".
    -- https://regex101.com/?regex=%5E%5Ba-z0-9%5D(%5Ba-z0-9-%5D*%5Ba-z0-9%5D)%3F(%5C.%5Ba-z0-9%5D(%5Ba-z0-9-%5D*%5Ba-z0-9%5D)%3F)%2B%24&testString=in.kaykays.com
    IF v IS NOT NULL AND v !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' THEN
        RAISE EXCEPTION 'Enter a domain such as kaykays.com.';
    END IF;
    UPDATE public.platform_settings SET email_inbound_domain = v, updated_at = now();
END;
$$;

-- ── 8. Permissions ────────────────────────────────────────────────────────────────────────
-- email.inbox: read the mailboxes your role is given. email.reply: answer from them.
-- Manager: as 20261204007, plus both. Cashier: as 20261121001, plus both (Orders mailbox only by default).
INSERT INTO public.role_default_permissions (role, permissions) VALUES
    ('Manager', ARRAY['accounting.view', 'ai.insights', 'ai.use', 'assets.view', 'bom.create', 'bom.update', 'bom.view', 'business.switch', 'business.view', 'communication.send', 'communication.view', 'complaints.reply', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.manage', 'customers.schedules', 'customers.update', 'customers.view', 'dashboard.view', 'deliveries.assign', 'deliveries.cancel', 'deliveries.complete', 'deliveries.create', 'deliveries.view', 'email.inbox', 'email.reply', 'expenses.create', 'expenses.update', 'expenses.view', 'files.view', 'finance.view', 'home.view', 'inventory.adjust_stock', 'inventory.expiry', 'inventory.receive_stock', 'inventory.request_transfer', 'inventory.stock_count', 'inventory.stock_history', 'inventory.transfer_stock', 'inventory.view', 'inventory.wastage', 'invoices.manage', 'invoices.view', 'loyalty.adjust', 'marketing.manage', 'marketing.view', 'notifications.send', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.complete', 'orders.create', 'orders.update', 'orders.view', 'payments.card', 'payments.cash', 'payments.verify', 'payments.view', 'pettycash.record', 'pos.apply_promotion', 'pos.close_shift', 'pos.create_sale', 'pos.open_shift', 'pos.walkin_customer', 'production.approve', 'production.create', 'production.update', 'production.view', 'products.create', 'products.export', 'products.import', 'products.manage_categories', 'products.update', 'products.view', 'promotions.manage', 'promotions.view', 'purchases.approve', 'purchases.create', 'purchases.export', 'purchases.print', 'purchases.request_quote', 'purchases.update', 'purchases.view', 'quotes.manage', 'quotes.view', 'referrals.manage', 'referrals.view', 'refunds.create', 'reports.customers', 'reports.deliveries', 'reports.inventory', 'reports.profit', 'reports.sales', 'reports.view', 'sales_orders.manage', 'sales_orders.view', 'settings.tax', 'settings.theme', 'settings.update', 'settings.view', 'staff.schedule', 'staff.view', 'supplier_bills.manage', 'suppliers.create', 'suppliers.export', 'suppliers.import', 'suppliers.update', 'suppliers.view']),
    ('Cashier', ARRAY['ai.use', 'business.view', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.schedules', 'customers.view', 'dashboard.view', 'email.inbox', 'email.reply', 'inventory.view', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.create', 'orders.update', 'orders.view', 'payments.airtel', 'payments.card', 'payments.cash', 'payments.mpesa', 'payments.verify', 'pettycash.record', 'pos.apply_promotion', 'pos.cancel_sale', 'pos.close_shift', 'pos.create_sale', 'pos.discount', 'pos.open_shift', 'pos.walkin_customer', 'products.view', 'settings.theme'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;

DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['fn_email_inbox_receive(jsonb)', 'fn_email_inbox_file_done(uuid, boolean, text)',
                             'fn_email_mailbox_roles(uuid, text)', 'fn_email_subject_key(text)']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
    FOREACH f IN ARRAY ARRAY[
        'fn_email_mailbox_access(uuid, text, boolean)', 'fn_email_my_mailboxes(uuid)', 'fn_email_file_readable(text)',
        'fn_email_thread_for(uuid, boolean)',
        'email_inbox_overview(uuid)', 'email_inbox_unread_count(uuid)',
        'email_inbox_threads(uuid, text, text, text, timestamptz, integer)', 'email_inbox_thread(uuid)',
        'email_inbox_mark_unread(uuid)', 'email_inbox_set_status(uuid, text)', 'email_inbox_reply(uuid, text)',
        'email_inbox_save_mailbox(uuid, text, text[])', 'email_inbox_save_settings(uuid, boolean)',
        'email_inbox_set_domain(text)']
    LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END LOOP;
END $$;
