-- 20261231026_maintenance_windows
--
-- Maintenance windows (design: docs/superpowers/specs/2026-12-10-backup-maintenance-export-design.md).
-- The platform admin schedules a window for the whole platform or for one company. While it runs:
--   planned / emergency  -> read-only: people (signed-in users, shoppers) can't save anything; server work
--                           (payment callbacks, scheduled jobs, emails) keeps running, so no payment waits.
--   restore              -> closed: nothing is written to that company, server work included.
-- Platform admins are never blocked (the Console runs the window). The restore tool sets
-- isms.maintenance_bypass or session_replication_role = replica.
--
-- * maintenance_windows        one row per window
-- * fn_guard_maintenance       BEFORE INSERT/UPDATE/DELETE on every public table with business_id, + businesses
-- * maintenance_state(biz)     what the app and website show (public: holds no private data)
-- * platform_maintenance_*     Console: schedule, start, extend, end, cancel, list, incident
-- * run_maintenance_jobs()     every minute: start on time, 1 h reminder, push the status copy to Cloudflare
-- * emails                     maintenance_scheduled / _reminder / _cancelled / _ended to owners and staff
-- * backup_maintenance_set / app_maintenance keep working for the restore tool (now open/close a restore window)

-- ============================================================================================
-- 1. Tables
-- ============================================================================================
CREATE TABLE IF NOT EXISTS public.maintenance_windows (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    scope text NOT NULL CHECK (scope IN ('platform', 'company')),
    tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('planned', 'emergency', 'restore')),
    reason text NOT NULL,
    emergency_reason text,
    starts_at timestamptz NOT NULL,
    minutes integer NOT NULL CHECK (minutes BETWEEN 5 AND 1440),
    expected_end_at timestamptz NOT NULL,
    started_at timestamptz,
    ended_at timestamptz,
    cancelled_at timestamptz,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamptz NOT NULL DEFAULT now(),
    notified jsonb NOT NULL DEFAULT '{}'::jsonb,
    CHECK ((scope = 'platform') = (tenant_id IS NULL))
);
CREATE INDEX IF NOT EXISTS maintenance_windows_active_idx ON public.maintenance_windows (tenant_id)
    WHERE started_at IS NOT NULL AND ended_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS maintenance_windows_due_idx ON public.maintenance_windows (starts_at)
    WHERE started_at IS NULL AND cancelled_at IS NULL;

-- One row: the unplanned-outage message and the last status copy sent to Cloudflare.
CREATE TABLE IF NOT EXISTS public.maintenance_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    incident text,
    incident_since timestamptz,
    last_pushed jsonb,
    last_pushed_at timestamptz
);
INSERT INTO public.maintenance_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

ALTER TABLE public.maintenance_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maintenance_windows, public.maintenance_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.maintenance_windows, public.maintenance_settings TO service_role;

-- ============================================================================================
-- 2. What is running now
-- ============================================================================================
-- The window that applies to a company now (platform windows apply to every company). A restore
-- window wins, then the one that ends last. NULL tenant = only platform windows.
CREATE OR REPLACE FUNCTION public.fn_maintenance_now(p_tenant uuid)
RETURNS public.maintenance_windows
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT w.* FROM public.maintenance_windows w
    WHERE w.started_at IS NOT NULL AND w.ended_at IS NULL AND w.cancelled_at IS NULL
      AND (w.scope = 'platform' OR w.tenant_id = p_tenant)
    ORDER BY (w.kind = 'restore') DESC, w.expected_end_at DESC
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.fn_maintenance_any()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (SELECT 1 FROM public.maintenance_windows
                   WHERE started_at IS NOT NULL AND ended_at IS NULL AND cancelled_at IS NULL);
$$;

-- 'open' | 'read_only' | 'closed'
CREATE OR REPLACE FUNCTION public.fn_maintenance_mode(p_tenant uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE w.kind WHEN 'restore' THEN 'closed' WHEN 'planned' THEN 'read_only' WHEN 'emergency' THEN 'read_only' ELSE 'open' END
    FROM (SELECT (public.fn_maintenance_now(p_tenant)).kind) w;
$$;

-- Is this write made by a person (app user or shopper), not server work? Taken from the sign-in token,
-- because most app saves run inside SECURITY DEFINER functions where current_user is the owner.
CREATE OR REPLACE FUNCTION public.fn_request_is_person()
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT auth.uid() IS NOT NULL
        OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') IN ('anon', 'authenticated')
        OR current_user IN ('anon', 'authenticated');
$$;

-- ============================================================================================
-- 3. The guard
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_guard_maintenance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_row jsonb;
    v_tenant uuid;
    w public.maintenance_windows;
BEGIN
    -- Fast path: nothing is running (almost always).
    IF NOT public.fn_maintenance_any() THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF current_setting('isms.maintenance_bypass', true) = 'on' OR public.is_platform_admin(auth.uid()) THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    v_row := to_jsonb(COALESCE(NEW, OLD));
    IF TG_TABLE_NAME = 'businesses' THEN
        v_tenant := NULLIF(v_row ->> 'tenant_id', '')::uuid;
    ELSE
        SELECT b.tenant_id INTO v_tenant FROM public.businesses b WHERE b.id = NULLIF(v_row ->> 'business_id', '')::uuid;
    END IF;
    w := public.fn_maintenance_now(v_tenant);
    IF w.id IS NULL THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF w.kind = 'restore' OR public.fn_request_is_person() THEN
        RAISE EXCEPTION 'MAINTENANCE|%|%', to_char(w.expected_end_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), w.reason
            USING ERRCODE = '55000',
                  HINT = 'The system is under maintenance. Nothing can be saved until it ends.';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;

-- Tables the guard never touches: the inbox payments retry from, logs, email, problem reports.
CREATE OR REPLACE FUNCTION public.fn_maintenance_exempt_tables()
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
    SELECT ARRAY['daraja_callbacks', 'audit_logs', 'crash_reports', 'problem_reports',
                 'maintenance_windows', 'maintenance_settings']
$$;

-- Attach the guard to every public table with business_id (and businesses). Run again by any later
-- migration that adds such a table; supabase/tests/maintenance/maintenance_test.sh fails if one is missed.
CREATE OR REPLACE FUNCTION public.fn_maintenance_attach_guards()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    r record;
    n integer := 0;
BEGIN
    FOR r IN
        SELECT t.table_name
        FROM information_schema.tables t
        WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
          AND (t.table_name = 'businesses' OR EXISTS (
                SELECT 1 FROM information_schema.columns c
                WHERE c.table_schema = 'public' AND c.table_name = t.table_name AND c.column_name = 'business_id'))
          AND t.table_name <> ALL (public.fn_maintenance_exempt_tables())
          AND t.table_name NOT LIKE 'email\_%'
          AND t.table_name NOT LIKE 'backup\_%'
          AND NOT EXISTS (SELECT 1 FROM pg_trigger g
                          WHERE g.tgrelid = format('public.%I', t.table_name)::regclass
                            AND g.tgname = 'trg_guard_maintenance')
    LOOP
        EXECUTE format('CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance()', r.table_name);
        n := n + 1;
    END LOOP;
    RETURN n;
END;
$$;

DROP TRIGGER IF EXISTS trg_refuse_when_maintenance ON public.transactions;
DROP FUNCTION IF EXISTS public.fn_refuse_when_maintenance();
SELECT public.fn_maintenance_attach_guards();

REVOKE ALL ON FUNCTION public.fn_maintenance_now(uuid), public.fn_maintenance_any(), public.fn_maintenance_mode(uuid),
    public.fn_maintenance_attach_guards(), public.fn_guard_maintenance() FROM PUBLIC, anon, authenticated;
-- The guard runs as the writer; it needs to call these. Signed-out visitors write no table directly
-- (they only reach SECURITY DEFINER functions, which run as the owner), so anon doesn't need them.
GRANT EXECUTE ON FUNCTION public.fn_maintenance_now(uuid), public.fn_maintenance_any(), public.fn_maintenance_mode(uuid),
    public.fn_request_is_person() TO authenticated, service_role;

-- ============================================================================================
-- 4. What the app and website show
-- ============================================================================================
-- {mode, kind, scope, reason, until, started_at, upcoming:{...}|null, ended_at, incident, admin}
CREATE OR REPLACE FUNCTION public.maintenance_state(p_business_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    w public.maintenance_windows;
    u public.maintenance_windows;
    v_ended timestamptz;
    s public.maintenance_settings;
BEGIN
    IF p_business_id IS NOT NULL THEN
        SELECT b.tenant_id INTO v_tenant FROM public.businesses b WHERE b.id = p_business_id;
    END IF;
    w := public.fn_maintenance_now(v_tenant);
    SELECT x.* INTO u FROM public.maintenance_windows x
    WHERE x.started_at IS NULL AND x.cancelled_at IS NULL AND x.starts_at < now() + interval '7 days'
      AND (x.scope = 'platform' OR x.tenant_id = v_tenant)
    ORDER BY x.starts_at LIMIT 1;
    SELECT max(x.ended_at) INTO v_ended FROM public.maintenance_windows x
    WHERE x.ended_at > now() - interval '1 hour' AND (x.scope = 'platform' OR x.tenant_id = v_tenant);
    SELECT * INTO s FROM public.maintenance_settings WHERE id;
    RETURN jsonb_build_object(
        'mode', CASE WHEN w.id IS NULL THEN 'open' WHEN w.kind = 'restore' THEN 'closed' ELSE 'read_only' END,
        'kind', w.kind, 'scope', w.scope, 'reason', w.reason, 'until', w.expected_end_at, 'started_at', w.started_at,
        'upcoming', CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object(
            'kind', u.kind, 'scope', u.scope, 'reason', u.reason, 'starts_at', u.starts_at,
            'ends_at', u.starts_at + make_interval(mins => u.minutes),
            'mode', CASE WHEN u.kind = 'restore' THEN 'closed' ELSE 'read_only' END) END,
        'ended_at', CASE WHEN w.id IS NULL THEN v_ended END,
        'incident', s.incident, 'incident_since', s.incident_since,
        'admin', public.is_platform_admin(auth.uid()));
END;
$$;
REVOKE ALL ON FUNCTION public.maintenance_state(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.maintenance_state(uuid) TO anon, authenticated, service_role;

-- The status copy for Cloudflare: no names, tenant ids only.
CREATE OR REPLACE FUNCTION public.maintenance_status_json()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    WITH active AS (
        SELECT w.* FROM public.maintenance_windows w
        WHERE w.started_at IS NOT NULL AND w.ended_at IS NULL AND w.cancelled_at IS NULL
    ), s AS (SELECT * FROM public.maintenance_settings WHERE id)
    SELECT jsonb_build_object(
        'platform', COALESCE((SELECT jsonb_build_object('mode', CASE WHEN a.kind = 'restore' THEN 'closed' ELSE 'read_only' END,
                                  'until', a.expected_end_at, 'reason', a.reason)
                              FROM active a WHERE a.scope = 'platform'
                              ORDER BY (a.kind = 'restore') DESC, a.expected_end_at DESC LIMIT 1),
                             jsonb_build_object('mode', 'open')),
        'companies', COALESCE((SELECT jsonb_object_agg(a.tenant_id, jsonb_build_object(
                                  'mode', CASE WHEN a.kind = 'restore' THEN 'closed' ELSE 'read_only' END,
                                  'until', a.expected_end_at, 'reason', a.reason))
                               FROM active a WHERE a.scope = 'company'), '{}'::jsonb),
        'upcoming', COALESCE((SELECT jsonb_agg(jsonb_build_object('scope', u.scope, 'tenant_id', u.tenant_id,
                                  'starts_at', u.starts_at, 'ends_at', u.starts_at + make_interval(mins => u.minutes),
                                  'reason', u.reason, 'mode', CASE WHEN u.kind = 'restore' THEN 'closed' ELSE 'read_only' END)
                                  ORDER BY u.starts_at)
                              FROM public.maintenance_windows u
                              WHERE u.started_at IS NULL AND u.cancelled_at IS NULL AND u.starts_at < now() + interval '7 days'), '[]'::jsonb),
        'ended', COALESCE((SELECT jsonb_agg(jsonb_build_object('scope', e.scope, 'tenant_id', e.tenant_id, 'ended_at', e.ended_at))
                           FROM public.maintenance_windows e WHERE e.ended_at > now() - interval '1 hour'), '[]'::jsonb),
        'incident', (SELECT CASE WHEN s.incident IS NULL THEN NULL
                            ELSE jsonb_build_object('message', s.incident, 'since', s.incident_since) END FROM s));
$$;
REVOKE ALL ON FUNCTION public.maintenance_status_json() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.maintenance_status_json() TO service_role;

-- Send the status copy to the website Worker when it changed (or every 10 minutes). Quietly skipped until the
-- owner adds the Vault secrets status_push_url and status_push_key (docs/TO_FINISH.md).
CREATE OR REPLACE FUNCTION public.fn_maintenance_push(p_force boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_now jsonb := public.maintenance_status_json();
    s public.maintenance_settings;
    v_url text;
    v_key text;
BEGIN
    SELECT * INTO s FROM public.maintenance_settings WHERE id;
    IF NOT p_force AND s.last_pushed IS NOT DISTINCT FROM v_now AND s.last_pushed_at > now() - interval '10 minutes' THEN
        RETURN;
    END IF;
    BEGIN
        SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'status_push_url';
        SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'status_push_key';
    EXCEPTION WHEN OTHERS THEN
        RETURN;
    END;
    IF v_url IS NULL OR v_key IS NULL THEN
        RETURN;
    END IF;
    PERFORM net.http_post(url := v_url, body := v_now,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-status-key', v_key),
        timeout_milliseconds := 5000);
    UPDATE public.maintenance_settings SET last_pushed = v_now, last_pushed_at = now() WHERE id;
EXCEPTION WHEN OTHERS THEN
    -- A status copy that can't be sent never stops a window from opening or closing.
    RAISE WARNING 'maintenance status push failed: %', SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_maintenance_push(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_maintenance_push(boolean) TO service_role;

-- ============================================================================================
-- 5. Emails: owners and every active staff member with an email, of each company in scope
-- ============================================================================================
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('maintenance_scheduled', 'account', 'platform', 'account', 'Maintenance planned', 'When the system will be read-only or closed, for how long, and why.', 'A platform admin schedules maintenance (at least 24 hours ahead, or an emergency now).', 'Owners and staff of each company affected', true, true, 'none', true, 0, 0, NULL, '{company,starts,ends,reason,what_happens}', 60),
 ('maintenance_reminder', 'account', 'platform', 'account', 'Maintenance in 1 hour', 'Reminder 1 hour before planned maintenance starts.', '1 hour before a planned window.', 'Owners and staff of each company affected', true, true, 'none', true, 0, 0, NULL, '{company,starts,ends,reason,what_happens}', 61),
 ('maintenance_cancelled', 'account', 'platform', 'account', 'Maintenance cancelled', 'Planned maintenance will not happen.', 'A platform admin cancels a window that was announced.', 'Owners and staff of each company affected', true, true, 'none', true, 0, 0, NULL, '{company,starts}', 62),
 ('maintenance_ended', 'account', 'platform', 'account', 'Maintenance finished', 'The system is working normally again.', 'A platform admin ends the window.', 'Owners and staff of each company affected', true, true, 'none', true, 0, 0, NULL, '{company,ended}', 63)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- Queues one email per person per step. Returns how many were queued.
CREATE OR REPLACE FUNCTION public.fn_maintenance_notify(p_id uuid, p_step text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    w public.maintenance_windows;
    r record;
    n integer := 0;
    v_kind text := 'maintenance_' || p_step;
BEGIN
    SELECT * INTO w FROM public.maintenance_windows WHERE id = p_id;
    IF w.id IS NULL OR p_step NOT IN ('scheduled', 'reminder', 'cancelled', 'ended') THEN
        RETURN 0;
    END IF;
    FOR r IN
        WITH companies AS (
            SELECT t.id, t.name,
                   (SELECT b.id FROM public.businesses b WHERE b.tenant_id = t.id AND b.deleted_at IS NULL ORDER BY b.created_at LIMIT 1) AS business_id
            FROM public.tenants t
            WHERE t.purged_at IS NULL AND t.archived_at IS NULL
              AND (w.scope = 'platform' OR t.id = w.tenant_id)
        ), people AS (
            SELECT c.id AS tenant_id, c.name AS company, c.business_id, t.owner_user_id AS user_id
            FROM companies c JOIN public.tenants t ON t.id = c.id WHERE t.owner_user_id IS NOT NULL
            UNION
            SELECT c.id, c.name, c.business_id, m.user_id
            FROM companies c
            JOIN public.businesses b ON b.tenant_id = c.id AND b.deleted_at IS NULL
            JOIN public.business_memberships m ON m.business_id = b.id AND m.status = 'Active'
        )
        SELECT DISTINCT ON (e.email) p.company, p.business_id, p.user_id, e.email, e.name
        FROM people p CROSS JOIN LATERAL public.fn_email_user(p.user_id) e
        WHERE e.email IS NOT NULL AND e.email <> ''
        ORDER BY e.email, p.company
    LOOP
        PERFORM public.fn_email_queue(v_kind, NULL, r.email, r.name,
            jsonb_build_object('platform', public.fn_email_platform(), 'company', r.company,
                'startsAt', COALESCE(w.started_at, w.starts_at),
                'endsAt', CASE WHEN w.started_at IS NOT NULL THEN w.expected_end_at ELSE w.starts_at + make_interval(mins => w.minutes) END,
                'endedAt', w.ended_at, 'reason', w.reason, 'kind', w.kind, 'scope', w.scope,
                'emergency', w.kind <> 'planned'),
            'maintenance:' || w.id || ':' || p_step || ':' || r.email,
            r.user_id, NULL, 'maintenance', w.id);
        n := n + 1;
    END LOOP;
    UPDATE public.maintenance_windows SET notified = notified || jsonb_build_object(p_step, now()) WHERE id = p_id;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_maintenance_notify(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_maintenance_notify(uuid, text) TO service_role;

-- ============================================================================================
-- 6. Console
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_maintenance_admin()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT public.is_platform_admin(auth.uid()) THEN
        RAISE EXCEPTION 'Only the platform admin can manage maintenance.' USING ERRCODE = '42501';
    END IF;
END;
$$;

-- Opens a window now (used by start, emergency-now and the restore tool).
CREATE OR REPLACE FUNCTION public.fn_maintenance_begin(p_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.maintenance_windows
    SET started_at = now(), expected_end_at = now() + make_interval(mins => minutes)
    WHERE id = p_id AND started_at IS NULL AND cancelled_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_schedule(p_scope text, p_tenant_id uuid, p_starts_at timestamptz,
    p_minutes integer, p_reason text, p_emergency_reason text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    v_start timestamptz := COALESCE(p_starts_at, now());
    v_kind text;
BEGIN
    PERFORM public.fn_maintenance_admin();
    IF p_scope NOT IN ('platform', 'company') THEN
        RAISE EXCEPTION 'Choose the whole platform or one company.';
    END IF;
    IF p_scope = 'company' AND NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND purged_at IS NULL) THEN
        RAISE EXCEPTION 'Choose the company.';
    END IF;
    IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
        RAISE EXCEPTION 'Say why, in a few words. Users see this reason.';
    END IF;
    IF p_minutes IS NULL OR p_minutes < 5 OR p_minutes > 1440 THEN
        RAISE EXCEPTION 'The window must be between 5 minutes and 24 hours.';
    END IF;
    IF v_start < now() - interval '1 minute' THEN
        RAISE EXCEPTION 'The start time has already passed.';
    END IF;
    IF v_start < now() + interval '24 hours' THEN
        IF length(trim(COALESCE(p_emergency_reason, ''))) < 5 THEN
            RAISE EXCEPTION 'Maintenance must be announced at least 24 hours ahead. For an emergency, say why it can''t wait.';
        END IF;
        v_kind := 'emergency';
    ELSE
        v_kind := 'planned';
    END IF;
    IF EXISTS (SELECT 1 FROM public.maintenance_windows w
               WHERE w.ended_at IS NULL AND w.cancelled_at IS NULL
                 AND w.scope = p_scope AND w.tenant_id IS NOT DISTINCT FROM (CASE WHEN p_scope = 'company' THEN p_tenant_id END)
                 AND tstzrange(w.starts_at, w.starts_at + make_interval(mins => w.minutes))
                     && tstzrange(v_start, v_start + make_interval(mins => p_minutes))) THEN
        RAISE EXCEPTION 'Another window is already planned for that time.';
    END IF;
    INSERT INTO public.maintenance_windows (scope, tenant_id, kind, reason, emergency_reason, starts_at, minutes, expected_end_at)
    VALUES (p_scope, CASE WHEN p_scope = 'company' THEN p_tenant_id END, v_kind, trim(p_reason),
            NULLIF(trim(COALESCE(p_emergency_reason, '')), ''), v_start, p_minutes, v_start + make_interval(mins => p_minutes))
    RETURNING id INTO v_id;
    IF v_start <= now() + interval '1 minute' THEN
        PERFORM public.fn_maintenance_begin(v_id);
    END IF;
    PERFORM public.fn_maintenance_notify(v_id, 'scheduled');
    PERFORM public.fn_maintenance_push(true);
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_start(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    IF NOT EXISTS (SELECT 1 FROM public.maintenance_windows WHERE id = p_id AND started_at IS NULL AND cancelled_at IS NULL) THEN
        RAISE EXCEPTION 'This window has already started or was cancelled.';
    END IF;
    PERFORM public.fn_maintenance_begin(p_id);
    PERFORM public.fn_maintenance_push(true);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_extend(p_id uuid, p_minutes integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    IF p_minutes IS NULL OR p_minutes < 5 OR p_minutes > 720 THEN
        RAISE EXCEPTION 'Add between 5 minutes and 12 hours.';
    END IF;
    UPDATE public.maintenance_windows
    SET minutes = LEAST(minutes + p_minutes, 1440),
        expected_end_at = GREATEST(expected_end_at, now()) + make_interval(mins => p_minutes)
    WHERE id = p_id AND ended_at IS NULL AND cancelled_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'This window has ended or was cancelled.';
    END IF;
    PERFORM public.fn_maintenance_push(true);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_end(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    UPDATE public.maintenance_windows SET ended_at = now()
    WHERE id = p_id AND started_at IS NOT NULL AND ended_at IS NULL AND cancelled_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'This window is not running.';
    END IF;
    PERFORM public.fn_maintenance_notify(p_id, 'ended');
    PERFORM public.fn_maintenance_push(true);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_cancel(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    UPDATE public.maintenance_windows SET cancelled_at = now()
    WHERE id = p_id AND started_at IS NULL AND cancelled_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Only a window that has not started can be cancelled. End it instead.';
    END IF;
    PERFORM public.fn_maintenance_notify(p_id, 'cancelled');
    PERFORM public.fn_maintenance_push(true);
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_maintenance_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    RETURN jsonb_build_object(
        'windows', COALESCE((SELECT jsonb_agg(x ORDER BY x.sort_at DESC) FROM (
            SELECT w.id, w.scope, w.tenant_id, t.name AS company, w.kind, w.reason, w.emergency_reason, w.starts_at,
                   w.minutes, w.expected_end_at, w.started_at, w.ended_at, w.cancelled_at, w.notified,
                   CASE WHEN w.cancelled_at IS NOT NULL THEN 'cancelled' WHEN w.ended_at IS NOT NULL THEN 'ended'
                        WHEN w.started_at IS NOT NULL THEN 'running' ELSE 'planned' END AS status,
                   COALESCE(w.started_at, w.starts_at) AS sort_at
            FROM public.maintenance_windows w LEFT JOIN public.tenants t ON t.id = w.tenant_id
            ORDER BY COALESCE(w.started_at, w.starts_at) DESC LIMIT 40) x), '[]'::jsonb),
        'companies', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) ORDER BY t.name)
                               FROM public.tenants t WHERE t.purged_at IS NULL), '[]'::jsonb),
        'incident', (SELECT s.incident FROM public.maintenance_settings s WHERE s.id),
        'incident_since', (SELECT s.incident_since FROM public.maintenance_settings s WHERE s.id),
        'pushed_at', (SELECT s.last_pushed_at FROM public.maintenance_settings s WHERE s.id));
END;
$$;

-- Unplanned problem: a message every user sees (also in the Cloudflare copy, so it shows when the database is down
-- if it was set before). NULL or '' clears it. Writes nothing to business tables.
CREATE OR REPLACE FUNCTION public.platform_status_incident_set(p_message text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_maintenance_admin();
    UPDATE public.maintenance_settings
    SET incident = NULLIF(trim(COALESCE(p_message, '')), ''),
        incident_since = CASE WHEN NULLIF(trim(COALESCE(p_message, '')), '') IS NULL THEN NULL ELSE COALESCE(incident_since, now()) END
    WHERE id;
    PERFORM public.fn_maintenance_push(true);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_maintenance_admin(), public.fn_maintenance_begin(uuid),
    public.platform_maintenance_schedule(text, uuid, timestamptz, integer, text, text),
    public.platform_maintenance_start(uuid), public.platform_maintenance_extend(uuid, integer),
    public.platform_maintenance_end(uuid), public.platform_maintenance_cancel(uuid),
    public.platform_maintenance_list(), public.platform_status_incident_set(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_maintenance_schedule(text, uuid, timestamptz, integer, text, text),
    public.platform_maintenance_start(uuid), public.platform_maintenance_extend(uuid, integer),
    public.platform_maintenance_end(uuid), public.platform_maintenance_cancel(uuid),
    public.platform_maintenance_list(), public.platform_status_incident_set(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.fn_maintenance_admin(), public.fn_maintenance_begin(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.fn_maintenance_admin(), public.fn_maintenance_begin(uuid) TO service_role;

-- ============================================================================================
-- 7. Every minute
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.run_maintenance_jobs()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r record;
BEGIN
    FOR r IN SELECT id FROM public.maintenance_windows
             WHERE started_at IS NULL AND cancelled_at IS NULL AND starts_at <= now() LOOP
        PERFORM public.fn_maintenance_begin(r.id);
    END LOOP;
    FOR r IN SELECT id FROM public.maintenance_windows
             WHERE kind = 'planned' AND started_at IS NULL AND cancelled_at IS NULL
               AND starts_at <= now() + interval '1 hour' AND NOT notified ? 'reminder' LOOP
        PERFORM public.fn_maintenance_notify(r.id, 'reminder');
    END LOOP;
    PERFORM public.fn_maintenance_push(false);
END;
$$;
REVOKE ALL ON FUNCTION public.run_maintenance_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_maintenance_jobs() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('maintenance-jobs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'maintenance-jobs');
        PERFORM cron.schedule('maintenance-jobs', '* * * * *', 'SELECT public.run_maintenance_jobs()');
    END IF;
END;
$$;

-- Overrun: the watchdog rings Telegram while a window is past its expected end (its usual repeat rules).
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_maintenance_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_maintenance_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    w record;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_pre_maintenance_checks();
    check_key := 'maintenance:overrun';
    problem := NULL;
    SELECT x.reason, x.expected_end_at, COALESCE(t.name, 'the whole platform') AS what INTO w
    FROM public.maintenance_windows x LEFT JOIN public.tenants t ON t.id = x.tenant_id
    WHERE x.started_at IS NOT NULL AND x.ended_at IS NULL AND x.cancelled_at IS NULL AND x.expected_end_at < now()
    ORDER BY x.expected_end_at LIMIT 1;
    IF FOUND THEN
        problem := 'Maintenance on ' || w.what || ' is past its end time ('
            || to_char(w.expected_end_at AT TIME ZONE 'Africa/Nairobi', 'HH24:MI') || ' Nairobi). Users still see read-only. '
            || 'End it or extend it in Console > Maintenance.';
    END IF;
    RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_watchdog_checks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ops_watchdog_pre_maintenance_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_checks() TO service_role;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_pre_maintenance_checks() TO service_role;

-- ============================================================================================
-- 8. The restore tool keeps its two calls
-- ============================================================================================
-- on: open a closed platform window now ("Restoring data"); off: end every running restore window.
CREATE OR REPLACE FUNCTION public.backup_maintenance_set(p_on boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    r record;
BEGIN
    IF p_on THEN
        IF NOT EXISTS (SELECT 1 FROM public.maintenance_windows WHERE kind = 'restore' AND scope = 'platform'
                       AND started_at IS NOT NULL AND ended_at IS NULL) THEN
            INSERT INTO public.maintenance_windows (scope, kind, reason, starts_at, minutes, expected_end_at, started_at)
            VALUES ('platform', 'restore', 'Restoring data from a backup', now(), 120, now() + interval '120 minutes', now())
            RETURNING id INTO v_id;
            PERFORM public.fn_maintenance_notify(v_id, 'scheduled');
        END IF;
    ELSE
        FOR r IN UPDATE public.maintenance_windows SET ended_at = now()
                 WHERE kind = 'restore' AND scope = 'platform' AND started_at IS NOT NULL AND ended_at IS NULL
                 RETURNING id LOOP
            PERFORM public.fn_maintenance_notify(r.id, 'ended');
        END LOOP;
    END IF;
    UPDATE public.backup_settings SET maintenance = p_on, maintenance_since = CASE WHEN p_on THEN now() END WHERE id;
    PERFORM public.fn_maintenance_push(true);
END;
$$;

-- The same for one company (scripts/db-backup.sh restore-company).
CREATE OR REPLACE FUNCTION public.backup_company_maintenance_set(p_tenant_id uuid, p_on boolean, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    r record;
BEGIN
    IF p_on THEN
        IF NOT EXISTS (SELECT 1 FROM public.maintenance_windows WHERE kind = 'restore' AND tenant_id = p_tenant_id
                       AND started_at IS NOT NULL AND ended_at IS NULL) THEN
            INSERT INTO public.maintenance_windows (scope, tenant_id, kind, reason, starts_at, minutes, expected_end_at, started_at)
            VALUES ('company', p_tenant_id, 'restore', COALESCE(NULLIF(trim(p_reason), ''), 'Bringing back records from a backup'),
                    now(), 60, now() + interval '60 minutes', now())
            RETURNING id INTO v_id;
            PERFORM public.fn_maintenance_notify(v_id, 'scheduled');
        END IF;
    ELSE
        FOR r IN UPDATE public.maintenance_windows SET ended_at = now()
                 WHERE kind = 'restore' AND tenant_id = p_tenant_id AND started_at IS NOT NULL AND ended_at IS NULL
                 RETURNING id LOOP
            PERFORM public.fn_maintenance_notify(r.id, 'ended');
        END LOOP;
    END IF;
    PERFORM public.fn_maintenance_push(true);
END;
$$;

CREATE OR REPLACE FUNCTION public.app_maintenance()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT public.fn_maintenance_mode(NULL) <> 'open' $$;

REVOKE ALL ON FUNCTION public.backup_maintenance_set(boolean), public.backup_company_maintenance_set(uuid, boolean, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_maintenance_set(boolean), public.backup_company_maintenance_set(uuid, boolean, text)
    TO service_role;
REVOKE ALL ON FUNCTION public.app_maintenance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_maintenance() TO anon, authenticated, service_role;

-- ============================================================================================
-- 9. The shop website asks by its address (it never sees the business id)
-- ============================================================================================
-- Placing an order is refused by the guard during a window (the shopper is a person); paying for an
-- order already placed goes through the server and keeps working. This only drives the notice.
CREATE OR REPLACE FUNCTION public.shop_maintenance_state(p_slug text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.maintenance_state((SELECT b.id FROM public.businesses b
                                     WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL LIMIT 1)) - 'admin';
$$;
REVOKE ALL ON FUNCTION public.shop_maintenance_state(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shop_maintenance_state(text) TO anon, authenticated, service_role;
