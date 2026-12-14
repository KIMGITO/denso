-- Compose email (spec: docs/superpowers/specs/2026-12-13-compose-email-design.md)
--
-- Owners, admins and roles given email.send_workers write an email to chosen workers of a branch;
-- platform admins write to company owners (business_id NULL). An email is a subject and up to 30
-- pieces (heading, text, picture, button, notice), never HTML. Sending works out the people and each
-- one's values here, and queues one email per person through fn_email_queue; email-drain builds and
-- sends them (kinds staff_message, platform_owner_message). Somebody with no address, or without a
-- value the email uses, is left out and named. No money moves here, so there is no books entry.
--
-- Rollback: SELECT cron.unschedule('email-broadcasts'); DROP TABLE public.email_broadcasts CASCADE;
--   drop the functions named *email_broadcast*; delete the two kinds (and their email_outbox rows);
--   ALTER TABLE public.platform_settings DROP COLUMN email_broadcast_daily_cap; drop the
--   "email-media write" policy and the bucket.

-- 1. The two kinds ------------------------------------------------------------------------------
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort) VALUES
 ('staff_message', 'inbox', 'business', 'staff', 'Email to workers', 'An email an owner or admin writes to chosen workers.', 'Written in Email > Compose.', 'Chosen workers', true, true, 'none', false, 0, 0, NULL, '{broadcast_subject}', 202),
 ('platform_owner_message', 'inbox', 'platform', 'staff', 'News from the platform', 'An email the platform writes to company owners.', 'Written in Console > Email > Compose.', 'Chosen company owners', false, true, 'none', false, 0, 0, NULL, '{broadcast_subject}', 203)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- 2. The emails people write ---------------------------------------------------------------------
-- At most this many of them go out in a day, across the platform, so receipts and sign-in codes
-- always fit in the provider's daily limit. NULL = no limit (a paid plan).
ALTER TABLE public.platform_settings
    ADD COLUMN IF NOT EXISTS email_broadcast_daily_cap integer DEFAULT 80 CHECK (email_broadcast_daily_cap > 0);

CREATE TABLE IF NOT EXISTS public.email_broadcasts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,  -- NULL = the platform
    name text,
    subject text NOT NULL DEFAULT '',
    blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
    audience jsonb NOT NULL DEFAULT '{"mode":"all"}'::jsonb,
    -- draft -> sent, or draft -> scheduled -> sent. cancelled: it was due while the company was suspended
    -- or the branch closed.
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'template', 'scheduled', 'sent', 'cancelled')),
    send_at timestamptz,
    sent_at timestamptz,
    -- Who didn't get it when it was sent: [{name, reason}].
    left_out jsonb NOT NULL DEFAULT '[]'::jsonb,
    created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_broadcasts_list_idx ON public.email_broadcasts (business_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS email_broadcasts_due_idx ON public.email_broadcasts (send_at) WHERE status = 'scheduled';
ALTER TABLE public.email_broadcasts ENABLE ROW LEVEL SECURITY;  -- no policy: only the functions below
REVOKE ALL ON TABLE public.email_broadcasts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_broadcasts TO service_role;
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.email_broadcasts;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.email_broadcasts
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- 3. Who may write -------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_allowed(p_business_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT auth.uid() IS NOT NULL AND CASE WHEN p_business_id IS NULL THEN public.is_platform_admin()
                                           ELSE public.has_permission(p_business_id, 'email.send_workers') END;
$$;

CREATE OR REPLACE FUNCTION public.fn_email_broadcast_require(p_business_id uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT COALESCE(public.fn_email_broadcast_allowed(p_business_id), false) THEN
        RAISE EXCEPTION '%', CASE WHEN p_business_id IS NULL THEN 'You are not allowed to email company owners.'
                                  ELSE 'You are not allowed to email workers.' END USING ERRCODE = '42501';
    END IF;
END;
$$;

-- One email, only for someone who may write here. Locked when it is about to change.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_for(p_id uuid, p_lock boolean) RETURNS public.email_broadcasts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts;
BEGIN
    IF p_lock THEN
        SELECT * INTO b FROM public.email_broadcasts WHERE id = p_id FOR UPDATE;
    ELSE
        SELECT * INTO b FROM public.email_broadcasts WHERE id = p_id;
    END IF;
    IF b.id IS NULL OR NOT COALESCE(public.fn_email_broadcast_allowed(b.business_id), false) THEN
        RAISE EXCEPTION 'This email was not found.' USING ERRCODE = 'P0002';
    END IF;
    RETURN b;
END;
$$;

-- 4. Who gets it ---------------------------------------------------------------------------------
-- A value as it goes into the email: no braces, so a name can never look like a {{value}}.
CREATE OR REPLACE FUNCTION public.fn_email_value(p text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT btrim(translate(COALESCE(p, ''), '{}', '')); $$;

-- The chosen people with their values. person_id: the user, or the company when owners are written to
-- (an owner of two companies gets one email about each). The value names are the ones in
-- shared/email/templates/broadcast.ts and src/services/emailBroadcasts.ts.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_people(p_business_id uuid, p_audience jsonb, p_sender uuid)
RETURNS TABLE (person_id uuid, user_id uuid, name text, email text, detail text, vals jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
    v_mode text := COALESCE(p_audience->>'mode', '');
    v_pick text[];
BEGIN
    IF v_mode <> ALL (CASE WHEN p_business_id IS NULL THEN ARRAY['all', 'plans', 'status', 'people']
                                                      ELSE ARRAY['all', 'roles', 'people'] END) THEN
        RAISE EXCEPTION 'Choose who gets this email.';
    END IF;
    v_pick := ARRAY(SELECT jsonb_array_elements_text(CASE
        WHEN jsonb_typeof(p_audience->(CASE v_mode WHEN 'people' THEN 'ids' ELSE v_mode END)) = 'array'
        THEN p_audience->(CASE v_mode WHEN 'people' THEN 'ids' ELSE v_mode END) ELSE '[]'::jsonb END));

    IF p_business_id IS NOT NULL THEN
        RETURN QUERY
        SELECT DISTINCT ON (u.id) u.id, u.id, u.name, e.email, m.role::text, jsonb_build_object(
            'first_name', public.fn_email_value(u.first_name), 'last_name', public.fn_email_value(u.last_name),
            'full_name', public.fn_email_value(u.name), 'role', public.fn_email_value(m.role::text),
            'branch', public.fn_email_value(b.name), 'company', public.fn_email_value(t.name),
            'phone', public.fn_email_value(u.phone),
            'sender_name', public.fn_email_value((SELECT s.name FROM public.users s WHERE s.id = p_sender)))
        FROM public.business_memberships m
        JOIN public.users u ON u.id = m.user_id
        JOIN public.businesses b ON b.id = m.business_id
        LEFT JOIN public.tenants t ON t.id = b.tenant_id
        LEFT JOIN LATERAL public.fn_email_user(u.id) e ON true
        WHERE m.business_id = p_business_id AND b.deleted_at IS NULL AND m.status = 'Active' AND m.role::text NOT IN ('Support', 'Supplier')
          AND (v_mode = 'all' OR (v_mode = 'roles' AND m.role::text = ANY (v_pick)) OR (v_mode = 'people' AND u.id::text = ANY (v_pick)));
        RETURN;
    END IF;

    RETURN QUERY
    SELECT t.id, u.id, u.name, e.email, t.name, jsonb_build_object(
        'first_name', public.fn_email_value(u.first_name), 'last_name', public.fn_email_value(u.last_name),
        'full_name', public.fn_email_value(u.name), 'company', public.fn_email_value(t.name),
        'plan', public.fn_email_value(x.plan->>'plan_name'),
        'renewal_date', COALESCE(to_char(x.ends, 'FMDD Mon YYYY'), ''),
        'amount_due', COALESCE('KSh ' || to_char((x.bill->>'price')::numeric, 'FM999,999,990.00'), ''),
        'days_left', COALESCE(GREATEST(x.ends - (now() AT TIME ZONE 'Africa/Nairobi')::date, 0)::text, ''))
    FROM public.tenants t
    JOIN public.users u ON u.id = t.owner_user_id
    LEFT JOIN LATERAL public.fn_email_user(u.id) e ON true
    CROSS JOIN LATERAL (
        SELECT p.plan, p.bill, COALESCE((p.bill->>'due_on')::date,
            ((CASE WHEN p.plan->>'billing_cycle' = 'trial' THEN p.plan->>'trial_ends_at' ELSE p.plan->>'period_end' END)::timestamptz
                AT TIME ZONE 'Africa/Nairobi')::date) AS ends
        FROM (SELECT public.fn_tenant_plan(t.id) AS plan, public.fn_next_bill(t.id) AS bill) p) x
    WHERE t.archived_at IS NULL
      AND (v_mode = 'all'
        OR (v_mode = 'plans' AND x.plan->>'plan' = ANY (v_pick))
        OR (v_mode = 'people' AND t.id::text = ANY (v_pick))
        OR (v_mode = 'status' AND (
               ('trial' = ANY (v_pick) AND x.plan->>'status' = 'trial')
            OR ('active' = ANY (v_pick) AND x.plan->>'status' IN ('active', 'grace'))
            OR ('ending' = ANY (v_pick) AND x.plan->>'status' IN ('trial', 'active', 'grace')
                AND x.ends <= (now() AT TIME ZONE 'Africa/Nairobi')::date + 7)
            OR ('suspended' = ANY (v_pick) AND x.plan->>'status' IN ('read_only', 'suspended')))));
END;
$$;

CREATE OR REPLACE FUNCTION public.email_broadcast_people(p_business_id uuid, p_audience jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_broadcast_require(p_business_id);
    RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.person_id, 'name', p.name, 'email', p.email,
                                                         'detail', p.detail, 'values', p.vals) ORDER BY lower(p.name), p.detail)
                     FROM public.fn_email_broadcast_people(p_business_id, p_audience, public.fn_my_user_id()) p), '[]'::jsonb);
END;
$$;

-- 5. What it says ----------------------------------------------------------------------------------
-- Everything typed, one after the other: where {{values}} can be.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_words(p_subject text, p_blocks jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT concat_ws(E'\n', p_subject, (SELECT string_agg(concat_ws(E'\n', b->>'text', b->>'label', b->>'alt'), E'\n')
                                        FROM jsonb_array_elements(p_blocks) b));
$$;

-- The values used, each once.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_uses(p_subject text, p_blocks jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT COALESCE(array_agg(DISTINCT btrim(m[1])), '{}')
    FROM regexp_matches(public.fn_email_broadcast_words(p_subject, p_blocks), '\{\{([^{}]*)\}\}', 'g') m;
$$;

-- Limits that hold for drafts too, so nothing oversized or unknown is ever stored.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_shape(p_subject text, p_blocks jsonb) RETURNS void
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
    b jsonb;
BEGIN
    IF jsonb_typeof(p_blocks) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'This email could not be read.';
    END IF;
    IF jsonb_array_length(p_blocks) > 30 THEN
        RAISE EXCEPTION 'An email can have up to 30 pieces.';
    END IF;
    IF length(p_subject) > 150 THEN
        RAISE EXCEPTION 'The subject is too long (150 letters at most).';
    END IF;
    FOR b IN SELECT * FROM jsonb_array_elements(p_blocks) LOOP
        IF COALESCE(b->>'t', '') NOT IN ('heading', 'text', 'image', 'button', 'notice') THEN
            RAISE EXCEPTION 'This email has a piece we don''t know.';
        END IF;
        IF length(COALESCE(b->>'text', '')) > (CASE WHEN b->>'t' = 'heading' THEN 120 ELSE 3000 END)
           OR length(COALESCE(b->>'label', '')) > 40 OR length(COALESCE(b->>'alt', '')) > 120
           OR length(COALESCE(b->>'url', '')) > 1000 THEN
            RAISE EXCEPTION 'A piece of this email is too long.';
        END IF;
    END LOOP;
END;
$$;

-- What stops it from being sent, in words for the person writing it. NULL = ready.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_problem(b public.email_broadcasts) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_known text[] := CASE WHEN b.business_id IS NULL
        THEN ARRAY['first_name', 'last_name', 'full_name', 'company', 'plan', 'renewal_date', 'amount_due', 'days_left']
        ELSE ARRAY['first_name', 'last_name', 'full_name', 'role', 'branch', 'company', 'phone', 'sender_name'] END;
    v_words text := public.fn_email_broadcast_words(b.subject, b.blocks);
    v_bad text;
BEGIN
    IF btrim(b.subject) = '' THEN RETURN 'Write a subject.'; END IF;
    IF jsonb_array_length(b.blocks) = 0 THEN RETURN 'Write something first.'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(b.blocks) x
               WHERE (x->>'t' IN ('heading', 'text', 'notice') AND btrim(COALESCE(x->>'text', ''), E' \t\r\n') = '')
                  OR (x->>'t' = 'button' AND btrim(COALESCE(x->>'label', '')) = '')) THEN
        RETURN 'A piece is empty. Write in it or remove it.';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(b.blocks) x
               WHERE x->>'t' IN ('image', 'button') AND COALESCE(x->>'url', '') !~ '^https://[^\s/]+') THEN
        RETURN 'Links and pictures must start with https://.';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(b.blocks) x WHERE x->>'url' ~ '[{}]') THEN
        RETURN 'A link can''t hold a {{value}}.';
    END IF;
    SELECT u INTO v_bad FROM unnest(public.fn_email_broadcast_uses(b.subject, b.blocks)) u WHERE u <> ALL (v_known) LIMIT 1;
    IF v_bad IS NOT NULL THEN RETURN format('We don''t know the value {{%s}}.', v_bad); END IF;
    v_words := regexp_replace(v_words, '\{\{[^{}]*\}\}', '', 'g');
    -- Any brace left over, even one: "{{{name}}" would pass here and stop every copy in the sender.
    IF v_words ~ '[{}]' THEN RETURN 'There is an unfinished {{value}}.'; END IF;
    RETURN NULL;
END;
$$;

-- 6. Sending -----------------------------------------------------------------------------------------
-- When each of p_n emails goes: at p_from, or at 08:00 on the next day with room left.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_slots(p_n integer, p_from timestamptz) RETURNS timestamptz[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_cap integer := (SELECT email_broadcast_daily_cap FROM public.platform_settings WHERE id);
    v_first date := (p_from AT TIME ZONE 'Africa/Nairobi')::date;
    v_day date := v_first;
    v_room integer;
    v_out timestamptz[] := '{}';
BEGIN
    IF v_cap IS NULL THEN
        RETURN array_fill(p_from, ARRAY[p_n]);
    END IF;
    WHILE cardinality(v_out) < p_n LOOP
        SELECT GREATEST(0, v_cap - count(*)) INTO v_room FROM public.email_outbox o
        WHERE o.ref_type = 'broadcast' AND o.status <> 'skipped'
          AND o.send_after >= (v_day::timestamp AT TIME ZONE 'Africa/Nairobi')
          AND o.send_after < ((v_day + 1)::timestamp AT TIME ZONE 'Africa/Nairobi');
        v_room := LEAST(v_room, p_n - cardinality(v_out));
        IF v_room > 0 THEN
            v_out := v_out || array_fill(CASE WHEN v_day = v_first THEN p_from
                                              ELSE (v_day + time '08:00') AT TIME ZONE 'Africa/Nairobi' END, ARRAY[v_room]);
        END IF;
        v_day := v_day + 1;
    END LOOP;
    RETURN v_out;
END;
$$;

-- Who would get it and who not, and when the first and last of them go (a full day moves them on).
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_plan(b public.email_broadcasts, p_from timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uses text[] := public.fn_email_broadcast_uses(b.subject, b.blocks);
    v_kind text := CASE WHEN b.business_id IS NULL THEN 'platform_owner_message' ELSE 'staff_message' END;
    v_slots timestamptz[];
    r jsonb;
BEGIN
    WITH people AS (
        SELECT p.person_id, p.vals, p.email,
               p.name || CASE WHEN b.business_id IS NULL THEN ' (' || p.detail || ')' ELSE '' END AS label,
               (SELECT u FROM unnest(v_uses) u WHERE COALESCE(p.vals->>u, '') = '' ORDER BY u LIMIT 1) AS missing,
               EXISTS (SELECT 1 FROM public.email_suppressions s WHERE s.email = p.email)
                 OR EXISTS (SELECT 1 FROM public.email_user_optouts o JOIN public.email_kinds k ON k.kind = o.kind AND NOT k.mandatory
                            WHERE o.user_id = p.user_id AND o.kind = v_kind) AS off
        FROM public.fn_email_broadcast_people(b.business_id, b.audience, b.created_by) p
    ), sorted AS (
        SELECT *, CASE WHEN email IS NULL THEN 'noEmail' WHEN off THEN 'off' WHEN missing IS NOT NULL THEN 'missing' ELSE 'gets' END AS bucket
        FROM people
    )
    SELECT jsonb_build_object(
        'gets', COALESCE(jsonb_agg(person_id ORDER BY label) FILTER (WHERE bucket = 'gets'), '[]'::jsonb),
        'willGet', count(*) FILTER (WHERE bucket = 'gets'),
        'noEmail', COALESCE(jsonb_agg(label ORDER BY label) FILTER (WHERE bucket = 'noEmail'), '[]'::jsonb),
        'off', COALESCE(jsonb_agg(label ORDER BY label) FILTER (WHERE bucket = 'off'), '[]'::jsonb),
        'missing', COALESCE(jsonb_agg(jsonb_build_object('name', label, 'value', missing) ORDER BY label)
                            FILTER (WHERE bucket = 'missing'), '[]'::jsonb))
    INTO r FROM sorted;
    v_slots := public.fn_email_broadcast_slots((r->>'willGet')::integer, p_from);
    RETURN r || (SELECT jsonb_build_object('days', count(DISTINCT (s AT TIME ZONE 'Africa/Nairobi')::date), 'first', min(s), 'last', max(s))
                 FROM unnest(v_slots) s);
END;
$$;

-- Whether a business may still send: its branch isn't closed and its company can work.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_open(p_business_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE((SELECT b.deleted_at IS NULL FROM public.businesses b WHERE b.id = p_business_id), false)
       AND COALESCE((public.fn_tenant_plan(public.fn_business_tenant(p_business_id))->>'writable')::boolean, false);
$$;

-- Queues one email per person. The caller holds the row's lock and has checked what it says.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_deliver(b public.email_broadcasts) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_plan jsonb;
    v_slots timestamptz[];
    v_result text;
    p record;
BEGIN
    -- One at a time, so two sends can't both take the same room in a day.
    PERFORM pg_advisory_xact_lock(hashtext('email_broadcasts'));
    v_plan := public.fn_email_broadcast_plan(b, now());
    v_slots := public.fn_email_broadcast_slots((v_plan->>'willGet')::integer, now());
    FOR p IN
        SELECT x.*, row_number() OVER (ORDER BY lower(x.name), x.person_id) AS n
        FROM public.fn_email_broadcast_people(b.business_id, b.audience, b.created_by) x
        WHERE v_plan->'gets' ? x.person_id::text
    LOOP
        v_result := public.fn_email_queue(
            CASE WHEN b.business_id IS NULL THEN 'platform_owner_message' ELSE 'staff_message' END,
            b.business_id, p.email, p.name,
            jsonb_build_object('broadcastSubject', b.subject, 'blocks', b.blocks, 'values', p.vals,
                               'to_first_name', p.vals->>'first_name'),
            'bcast:' || b.id || ':' || p.person_id, p.user_id, p_ref_type => 'broadcast', p_ref_id => b.id,
            p_send_after => v_slots[p.n], p_explicit => true);
        IF v_result = 'error' THEN
            RAISE EXCEPTION 'The email could not be sent. Nobody got it. Try again.';
        END IF;
    END LOOP;
    UPDATE public.email_broadcasts SET status = 'sent', sent_at = now(), updated_at = now(), left_out =
        COALESCE((SELECT jsonb_agg(jsonb_build_object('name', n, 'reason', 'No email address.')) FROM jsonb_array_elements_text(v_plan->'noEmail') n), '[]'::jsonb)
        || COALESCE((SELECT jsonb_agg(jsonb_build_object('name', n, 'reason', 'Turned these emails off, or the address bounced.')) FROM jsonb_array_elements_text(v_plan->'off') n), '[]'::jsonb)
        || COALESCE((SELECT jsonb_agg(jsonb_build_object('name', n->>'name', 'reason', 'No ' || replace(n->>'value', '_', ' ') || '.')) FROM jsonb_array_elements(v_plan->'missing') n), '[]'::jsonb)
    WHERE id = b.id;
    RETURN v_plan - 'gets';
END;
$$;

-- Just before one of them is sent (email-drain): it may have waited days for room. Skips somebody who
-- left, a closed branch, a suspended company, an address that bounced or a value that is gone; otherwise
-- the values are today's (days left, amount due), and are kept on the email. {skip: reason} or {values}.
CREATE OR REPLACE FUNCTION public.fn_email_broadcast_recheck(p_outbox uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    o public.email_outbox;
    b public.email_broadcasts;
    v_plan jsonb;
    v_vals jsonb;
BEGIN
    SELECT * INTO o FROM public.email_outbox WHERE id = p_outbox AND ref_type = 'broadcast';
    SELECT * INTO b FROM public.email_broadcasts WHERE id = o.ref_id;
    IF b.id IS NULL THEN
        RETURN jsonb_build_object('skip', 'This email was removed.');
    END IF;
    IF b.business_id IS NOT NULL AND NOT public.fn_email_broadcast_open(b.business_id) THEN
        RETURN jsonb_build_object('skip', CASE
            WHEN EXISTS (SELECT 1 FROM public.businesses x WHERE x.id = b.business_id AND x.deleted_at IS NULL)
            THEN 'The company was suspended before it was sent.' ELSE 'The branch was closed before it was sent.' END);
    END IF;
    -- The same rules as before sending, for this one person (the last part of the key).
    b.audience := jsonb_build_object('mode', 'people', 'ids', jsonb_build_array(split_part(o.dedupe_key, ':', 3)));
    v_plan := public.fn_email_broadcast_plan(b, now());
    IF (v_plan->>'willGet')::integer = 0 THEN
        RETURN jsonb_build_object('skip', CASE
            WHEN jsonb_array_length(v_plan->'missing') > 0 THEN 'No ' || replace(v_plan->'missing'->0->>'value', '_', ' ') || '.'
            WHEN jsonb_array_length(v_plan->'off') > 0 THEN 'Turned these emails off, or the address bounced.'
            WHEN jsonb_array_length(v_plan->'noEmail') > 0 THEN 'No email address.'
            WHEN b.business_id IS NULL THEN 'This company is no longer on the platform.'
            ELSE 'They no longer work here.' END);
    END IF;
    SELECT p.vals INTO v_vals FROM public.fn_email_broadcast_people(b.business_id, b.audience, b.created_by) p;
    UPDATE public.email_outbox SET payload = payload || jsonb_build_object('values', v_vals, 'to_first_name', v_vals->>'first_name')
    WHERE id = o.id;
    RETURN jsonb_build_object('values', v_vals);
END;
$$;

-- 7. What the app calls ---------------------------------------------------------------------------------
-- p_fields: {name, subject, blocks, audience}. p_status: draft or template.
CREATE OR REPLACE FUNCTION public.email_broadcast_save(p_id uuid, p_business_id uuid, p_fields jsonb, p_status text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts;
    v_subject text := COALESCE(p_fields->>'subject', '');
    v_blocks jsonb := COALESCE(p_fields->'blocks', '[]'::jsonb);
    v_id uuid;
BEGIN
    PERFORM public.fn_email_broadcast_require(p_business_id);
    IF p_status NOT IN ('draft', 'template') THEN
        RAISE EXCEPTION 'Unknown status.';
    END IF;
    PERFORM public.fn_email_broadcast_shape(v_subject, v_blocks);
    IF p_id IS NULL THEN
        INSERT INTO public.email_broadcasts (business_id, name, subject, blocks, audience, status, created_by)
        VALUES (p_business_id, NULLIF(left(btrim(p_fields->>'name'), 80), ''), v_subject, v_blocks,
                COALESCE(p_fields->'audience', '{"mode":"all"}'::jsonb), p_status, public.fn_my_user_id())
        RETURNING id INTO v_id;
        RETURN v_id;
    END IF;
    b := public.fn_email_broadcast_for(p_id, true);
    IF b.business_id IS DISTINCT FROM p_business_id THEN
        RAISE EXCEPTION 'This email was not found.' USING ERRCODE = 'P0002';
    ELSIF b.status = 'scheduled' THEN
        RAISE EXCEPTION 'This email is set to go later. Cancel it first.';
    ELSIF b.status NOT IN ('draft', 'template') THEN
        RAISE EXCEPTION 'This email was already sent.';
    END IF;
    UPDATE public.email_broadcasts SET name = NULLIF(left(btrim(p_fields->>'name'), 80), ''), subject = v_subject, blocks = v_blocks,
        audience = COALESCE(p_fields->'audience', audience), status = p_status, updated_at = now() WHERE id = b.id;
    RETURN b.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_broadcast_list(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_broadcast_require(p_business_id);
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', b.id, 'name', b.name, 'subject', b.subject, 'status', b.status, 'sendAt', b.send_at, 'sentAt', b.sent_at,
            'updatedAt', b.updated_at, 'createdBy', (SELECT u.name FROM public.users u WHERE u.id = b.created_by),
            'people', c.people, 'delivered', c.delivered, 'opened', c.opened, 'problems', c.problems) ORDER BY b.updated_at DESC)
        FROM (SELECT * FROM public.email_broadcasts WHERE business_id IS NOT DISTINCT FROM p_business_id ORDER BY updated_at DESC LIMIT 300) b
        CROSS JOIN LATERAL (
            SELECT count(*) AS people, count(*) FILTER (WHERE o.delivered_at IS NOT NULL) AS delivered,
                   count(*) FILTER (WHERE o.opened_at IS NOT NULL) AS opened,
                   count(*) FILTER (WHERE o.status IN ('bounced', 'complained', 'failed')) AS problems
            FROM public.email_outbox o WHERE o.ref_type = 'broadcast' AND o.ref_id = b.id) c), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.email_broadcast_get(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts := public.fn_email_broadcast_for(p_id, false);
BEGIN
    RETURN jsonb_build_object(
        'id', b.id, 'name', b.name, 'subject', b.subject, 'blocks', b.blocks, 'audience', b.audience, 'status', b.status,
        'sendAt', b.send_at, 'sentAt', b.sent_at, 'updatedAt', b.updated_at, 'leftOut', b.left_out,
        'createdBy', (SELECT u.name FROM public.users u WHERE u.id = b.created_by),
        'recipients', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('name', o.to_name, 'email', o.to_email, 'status', o.status, 'error', o.last_error,
                                                'sendAfter', o.send_after, 'openedAt', o.opened_at) ORDER BY lower(o.to_name))
            FROM public.email_outbox o WHERE o.ref_type = 'broadcast' AND o.ref_id = b.id), '[]'::jsonb));
END;
$$;

-- p_send_at: the time it would go, when it isn't now.
CREATE OR REPLACE FUNCTION public.email_broadcast_check(p_id uuid, p_send_at timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts := public.fn_email_broadcast_for(p_id, false);
BEGIN
    RETURN (public.fn_email_broadcast_plan(b, GREATEST(COALESCE(p_send_at, now()), now())) - 'gets') || jsonb_build_object('problem', public.fn_email_broadcast_problem(b));
END;
$$;

-- Now, or at p_send_at. Pressed twice, nobody gets it twice: the second call only reports.
CREATE OR REPLACE FUNCTION public.email_broadcast_send(p_id uuid, p_send_at timestamptz DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts := public.fn_email_broadcast_for(p_id, true);
    v_problem text;
    v_plan jsonb;
BEGIN
    IF b.status = 'sent' THEN
        RETURN jsonb_build_object('already', true, 'willGet', (SELECT count(*) FROM public.email_outbox WHERE ref_type = 'broadcast' AND ref_id = b.id),
                                  'noEmail', '[]'::jsonb, 'off', '[]'::jsonb, 'missing', '[]'::jsonb, 'days', 0);
    ELSIF b.status = 'template' THEN
        RAISE EXCEPTION 'This is a template. Start an email from it first.';
    ELSIF b.status <> 'draft' THEN
        RAISE EXCEPTION 'This email is set to go later. Cancel it first.';
    END IF;
    v_problem := public.fn_email_broadcast_problem(b);
    IF v_problem IS NOT NULL THEN
        RAISE EXCEPTION '%', v_problem;
    END IF;
    -- The person sending is the sender named in it, whoever started the draft.
    UPDATE public.email_broadcasts SET created_by = COALESCE(public.fn_my_user_id(), created_by) WHERE id = b.id RETURNING * INTO b;
    v_plan := public.fn_email_broadcast_plan(b, COALESCE(p_send_at, now()));
    IF (v_plan->>'willGet')::integer = 0 THEN
        RAISE EXCEPTION 'Nobody would get this email. Choose other people.';
    END IF;
    IF p_send_at IS NOT NULL AND p_send_at > now() THEN
        IF p_send_at > now() + interval '1 year' THEN
            RAISE EXCEPTION 'Choose a time within a year.';
        END IF;
        UPDATE public.email_broadcasts SET status = 'scheduled', send_at = p_send_at, updated_at = now() WHERE id = b.id;
        RETURN v_plan - 'gets';
    END IF;
    RETURN public.fn_email_broadcast_deliver(b);
END;
$$;

-- A scheduled email becomes a draft again; one being sent stops for whoever hasn't got it yet.
CREATE OR REPLACE FUNCTION public.email_broadcast_cancel(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts := public.fn_email_broadcast_for(p_id, true);
BEGIN
    IF b.status = 'scheduled' THEN
        UPDATE public.email_broadcasts SET status = 'draft', send_at = NULL, updated_at = now() WHERE id = b.id;
    ELSIF b.status = 'sent' THEN
        WITH stopped AS (
            UPDATE public.email_outbox SET status = 'skipped', last_error = 'Cancelled before it was sent.', finished_at = now()
            WHERE ref_type = 'broadcast' AND ref_id = b.id AND status = 'queued' RETURNING id)
        INSERT INTO public.email_events (outbox_id, event, detail) SELECT id, 'skipped', 'Cancelled before it was sent.' FROM stopped;
    ELSE
        RAISE EXCEPTION 'There is nothing to cancel.';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.email_broadcast_delete(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts := public.fn_email_broadcast_for(p_id, true);
BEGIN
    IF b.status = 'scheduled' THEN
        RAISE EXCEPTION 'This email is set to go later. Cancel it first.';
    ELSIF b.status = 'sent' THEN
        RAISE EXCEPTION 'This email was already sent, so it stays in the list.';
    END IF;
    DELETE FROM public.email_broadcasts WHERE id = b.id;
END;
$$;

-- Every minute: the scheduled emails that are due. The people are worked out now, so somebody who
-- left meanwhile gets nothing. One that fails is tried again the next minute and stops no other.
CREATE OR REPLACE FUNCTION public.run_email_broadcasts() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    b public.email_broadcasts;
BEGIN
    FOR b IN SELECT * FROM public.email_broadcasts WHERE status = 'scheduled' AND send_at <= now()
             ORDER BY send_at FOR UPDATE SKIP LOCKED LOOP
        BEGIN
            IF b.business_id IS NOT NULL AND NOT public.fn_email_broadcast_open(b.business_id) THEN
                UPDATE public.email_broadcasts SET status = 'cancelled', updated_at = now() WHERE id = b.id;
            ELSE
                PERFORM public.fn_email_broadcast_deliver(b);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'run_email_broadcasts %: %', b.id, SQLERRM;
        END;
    END LOOP;
END;
$$;

DO $$
DECLARE
    f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['fn_email_broadcast_allowed(uuid)', 'fn_email_broadcast_require(uuid)', 'fn_email_broadcast_for(uuid, boolean)',
        'fn_email_value(text)', 'fn_email_broadcast_people(uuid, jsonb, uuid)', 'fn_email_broadcast_words(text, jsonb)',
        'fn_email_broadcast_uses(text, jsonb)', 'fn_email_broadcast_shape(text, jsonb)', 'fn_email_broadcast_problem(public.email_broadcasts)',
        'fn_email_broadcast_slots(integer, timestamptz)', 'fn_email_broadcast_plan(public.email_broadcasts, timestamptz)',
        'fn_email_broadcast_deliver(public.email_broadcasts)', 'fn_email_broadcast_open(uuid)', 'fn_email_broadcast_recheck(uuid)', 'run_email_broadcasts()'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
    END LOOP;
    FOREACH f IN ARRAY ARRAY['email_broadcast_people(uuid, jsonb)', 'email_broadcast_save(uuid, uuid, jsonb, text)', 'email_broadcast_list(uuid)',
        'email_broadcast_get(uuid)', 'email_broadcast_check(uuid, timestamptz)', 'email_broadcast_send(uuid, timestamptz)',
        'email_broadcast_cancel(uuid)', 'email_broadcast_delete(uuid)'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END LOOP;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        EXECUTE $q$SELECT cron.unschedule('email-broadcasts') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-broadcasts')$q$;
        PERFORM cron.schedule('email-broadcasts', '* * * * *', $job$SELECT public.run_email_broadcasts()$job$);
    END IF;
END $$;

-- 8. Pictures in emails: public to read (mail apps fetch them). The app's uploader puts them in the
-- branch's folder; a platform admin may have no branch open, so theirs can be in any folder. -----------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
    ('email-media', 'email-media', true, 5242880, '{image/jpeg,image/png,image/webp,image/gif}')
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "email-media write" ON storage.objects;
CREATE POLICY "email-media write" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated
    USING (bucket_id = 'email-media' AND (public.is_platform_admin()
        OR public.fn_storage_folder_permission(split_part(name, '/', 1), VARIADIC ARRAY['email.send_workers'])))
    WITH CHECK (bucket_id = 'email-media' AND (public.is_platform_admin()
        OR public.fn_storage_folder_permission(split_part(name, '/', 1), VARIADIC ARRAY['email.send_workers'])));
