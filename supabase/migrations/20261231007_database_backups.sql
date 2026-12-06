-- Database backups (2026-12-06): what the backup runner reports and what the console shows.
-- Plan: docs/BACKUP_AND_RESTORE_RUNBOOK.md. The runner (public repo denso-backup-runner) makes the
-- backups into Cloudflare R2; this file holds only the records about them:
--
-- * backup_runs            one row per backup, files copy, cleanup, restore test (ok / failed / check_failed)
-- * backup_restore_requests an owner's request to roll live back to one backup (checked by the restore tool)
-- * backup_settings        the runner's key (stored as a hash), maintenance mode
-- * record_backup_run()    the runner reports a run; it proves itself with a long secret key
-- * Console screen         platform_backups_overview / _list / platform_backup_restore_request
-- * Watchdog               no verified backup for 2 hours rings Telegram (repeats every 6 h)
-- * Maintenance mode       while on, new sales are refused (used only while a restore runs)
--
-- Who may do what: the two permissions in the runbook (backups.view, backups.restore) are held by
-- every platform admin, as the console has no other levels. Nothing here is open to a business user.

-- ============================================================================================
-- Tables
-- ============================================================================================
CREATE TABLE IF NOT EXISTS public.backup_runs (
    id bigserial PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('backup', 'cleanup', 'files', 'restore_test')),
    status text NOT NULL CHECK (status IN ('ok', 'failed', 'check_failed')),
    name text,
    taken_at timestamptz,
    size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
    sha256 text,
    verified boolean NOT NULL DEFAULT false,
    is_daily boolean NOT NULL DEFAULT false,
    pinned_until timestamptz,
    tables_count integer,
    rows_count bigint,
    latest_migration text,
    code_commit text,
    step text,
    message text,
    run_url text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS backup_runs_kind_created_idx ON public.backup_runs (kind, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS backup_runs_name_idx ON public.backup_runs (name) WHERE name IS NOT NULL AND kind = 'backup';

CREATE TABLE IF NOT EXISTS public.backup_restore_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    backup_name text NOT NULL,
    taken_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'running', 'done', 'failed', 'cancelled')),
    sales_lost integer NOT NULL DEFAULT 0,
    businesses_affected integer NOT NULL DEFAULT 0,
    requested_by uuid DEFAULT auth.uid(),
    requested_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
    finished_at timestamptz,
    message text
);

CREATE TABLE IF NOT EXISTS public.backup_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    status_key_hash text,
    maintenance boolean NOT NULL DEFAULT false,
    maintenance_since timestamptz,
    last_no_backup_alert_at timestamptz
);
INSERT INTO public.backup_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

-- Nobody reads these tables directly; the console goes through the functions below.
ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_restore_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_runs, public.backup_restore_requests, public.backup_settings FROM anon, authenticated;
GRANT ALL ON public.backup_runs, public.backup_restore_requests, public.backup_settings TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.backup_runs_id_seq TO service_role;

-- ============================================================================================
-- The runner reports a run
-- ============================================================================================
-- The runner keeps a long random key (APP_STATUS_KEY). Here only its hash is stored. Set or change it
-- in the SQL editor:   SELECT public.set_backup_status_key('<the same long random key>');
CREATE OR REPLACE FUNCTION public.set_backup_status_key(p_key text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF length(COALESCE(p_key, '')) < 32 THEN
        RAISE EXCEPTION 'The key must be at least 32 characters (openssl rand -hex 32).';
    END IF;
    UPDATE public.backup_settings SET status_key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') WHERE id;
END;
$$;
REVOKE ALL ON FUNCTION public.set_backup_status_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_backup_status_key(text) TO service_role;

CREATE OR REPLACE FUNCTION public.record_backup_run(p_key text, p_run jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hash text;
    v_kind text := p_run ->> 'kind';
    v_name text := p_run ->> 'name';
BEGIN
    SELECT status_key_hash INTO v_hash FROM public.backup_settings WHERE id;
    -- The same answer for "not set up" and "wrong key": nothing to learn from guessing.
    IF v_hash IS NULL OR p_key IS NULL
       OR encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_hash THEN
        RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.backup_runs (kind, status, name, taken_at, size_bytes, sha256, verified, is_daily,
                                    tables_count, rows_count, latest_migration, code_commit, step, message, run_url)
    VALUES (v_kind, p_run ->> 'status', v_name,
            NULLIF(p_run ->> 'taken_at', '')::timestamptz,
            NULLIF(p_run ->> 'size_bytes', '')::bigint,
            p_run ->> 'sha256',
            COALESCE((p_run ->> 'verified')::boolean, false),
            COALESCE((p_run ->> 'daily')::boolean, false),
            NULLIF(p_run ->> 'tables', '')::integer,
            NULLIF(p_run ->> 'rows', '')::bigint,
            p_run ->> 'latest_migration', p_run ->> 'code_commit',
            left(p_run ->> 'step', 200), left(p_run ->> 'message', 1000), left(p_run ->> 'run_url', 300))
    ON CONFLICT (name) WHERE name IS NOT NULL AND kind = 'backup' DO NOTHING;

    -- Keep the list short: runs older than 30 days go (the backups themselves are in R2, not here).
    DELETE FROM public.backup_runs WHERE created_at < now() - interval '30 days';
END;
$$;
REVOKE ALL ON FUNCTION public.record_backup_run(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_backup_run(text, jsonb) TO anon, authenticated, service_role;

-- ============================================================================================
-- The console screen
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.platform_backups_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_last public.backup_runs;
    v_set public.backup_settings;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO v_set FROM public.backup_settings WHERE id;
    SELECT * INTO v_last FROM public.backup_runs
    WHERE kind = 'backup' AND status = 'ok' AND verified ORDER BY taken_at DESC NULLS LAST, id DESC LIMIT 1;
    RETURN jsonb_build_object(
        'last_ok_at', v_last.taken_at,
        'last_ok_name', v_last.name,
        'last_size_bytes', v_last.size_bytes,
        'healthy', v_last.taken_at IS NOT NULL AND v_last.taken_at > now() - interval '2 hours',
        'next_run_at', date_trunc('hour', now()) + interval '1 hour 7 minutes' - CASE WHEN extract(minute FROM now()) < 7 THEN interval '1 hour' ELSE interval '0' END,
        'kept_hourly', (SELECT count(*) FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND created_at > now() - interval '10 hours'),
        'kept_daily', (SELECT count(*) FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND is_daily AND created_at > now() - interval '7 days'),
        'size_30d_bytes', (SELECT COALESCE(sum(size_bytes), 0) FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND created_at > now() - interval '10 hours'),
        'last_cleanup', (SELECT jsonb_build_object('at', created_at, 'status', status, 'message', message)
                         FROM public.backup_runs WHERE kind = 'cleanup' ORDER BY created_at DESC LIMIT 1),
        'last_files', (SELECT jsonb_build_object('at', created_at, 'status', status, 'message', message)
                       FROM public.backup_runs WHERE kind = 'files' ORDER BY created_at DESC LIMIT 1),
        'last_restore_test', (SELECT jsonb_build_object('at', created_at, 'status', status, 'message', message)
                              FROM public.backup_runs WHERE kind = 'restore_test' ORDER BY created_at DESC LIMIT 1),
        'failures_7d', (SELECT count(*) FROM public.backup_runs WHERE status <> 'ok' AND created_at > now() - interval '7 days'),
        'runner_connected', v_set.status_key_hash IS NOT NULL,
        'maintenance', v_set.maintenance,
        'restores', COALESCE((
            SELECT jsonb_agg(to_jsonb(r) ORDER BY r.requested_at DESC)
            FROM (SELECT id, backup_name, taken_at, status, sales_lost, businesses_affected, requested_at, finished_at, message
                  FROM public.backup_restore_requests ORDER BY requested_at DESC LIMIT 10) r), '[]'::jsonb));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_backups_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_backups_overview() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_backups_list(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((
        SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC)
        FROM (SELECT id, kind, status, name, taken_at, size_bytes, verified, is_daily, (pinned_until > now()) AS pinned, tables_count, rows_count,
                     step, message, run_url, created_at
              FROM public.backup_runs ORDER BY created_at DESC LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_backups_list(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_backups_list(integer) TO authenticated, service_role;

-- "Request restore": shows what rolling back costs, and records the request the restore tool checks.
-- p_preview = true only shows the cost. The admin must type the backup's time (UTC, YYYY-MM-DD HH24:MI).
CREATE OR REPLACE FUNCTION public.platform_backup_restore_request(p_name text, p_confirm text DEFAULT NULL, p_preview boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_run public.backup_runs;
    v_sales integer;
    v_biz integer;
    v_id uuid;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO v_run FROM public.backup_runs WHERE kind = 'backup' AND name = p_name;
    IF v_run.id IS NULL OR v_run.status <> 'ok' OR NOT v_run.verified THEN
        RAISE EXCEPTION 'That backup is not listed as verified.';
    END IF;
    SELECT count(*), count(DISTINCT business_id) INTO v_sales, v_biz
    FROM public.transactions WHERE created_at > v_run.taken_at;

    IF p_preview THEN
        RETURN jsonb_build_object('taken_at', v_run.taken_at, 'size_bytes', v_run.size_bytes, 'verified', v_run.verified,
            'hours_lost', round(extract(epoch FROM (now() - v_run.taken_at)) / 3600.0, 1),
            'sales_lost', v_sales, 'businesses_affected', v_biz);
    END IF;

    IF p_confirm IS DISTINCT FROM to_char(v_run.taken_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') THEN
        RAISE EXCEPTION 'Type the backup time exactly as shown (UTC) to confirm.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.backup_restore_requests WHERE status IN ('requested', 'running') AND expires_at > now()) THEN
        RAISE EXCEPTION 'A restore request is already open. Finish or cancel it first.';
    END IF;

    INSERT INTO public.backup_restore_requests (backup_name, taken_at, sales_lost, businesses_affected)
    VALUES (p_name, v_run.taken_at, v_sales, v_biz) RETURNING id INTO v_id;
    PERFORM public.fn_platform_log(NULL, 'backup_restore_requested',
        jsonb_build_object('backup', p_name, 'sales_lost', v_sales, 'businesses', v_biz));
    PERFORM public.fn_backup_tell('Restore of ' || to_char(v_run.taken_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI')
        || ' UTC requested (' || v_sales || ' sales since then would be lost). Nothing happens until the restore tool is run.');
    RETURN jsonb_build_object('id', v_id, 'backup', p_name, 'sales_lost', v_sales, 'businesses_affected', v_biz);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_backup_restore_request(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_backup_restore_request(text, text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_backup_restore_cancel(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    UPDATE public.backup_restore_requests SET status = 'cancelled', finished_at = now()
    WHERE id = p_id AND status = 'requested';
    IF NOT FOUND THEN RAISE EXCEPTION 'Only a waiting request can be cancelled.'; END IF;
    PERFORM public.fn_platform_log(NULL, 'backup_restore_cancelled', jsonb_build_object('request', p_id));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_backup_restore_cancel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_backup_restore_cancel(uuid) TO authenticated, service_role;

-- ============================================================================================
-- The restore tool (runs with the database login, from the owner's computer)
-- ============================================================================================
-- Telegram through the existing alert function. Never fails the caller.
CREATE OR REPLACE FUNCTION public.fn_backup_tell(p_text text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'project_url';
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN RETURN; END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/ops-alert',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
        body := jsonb_build_object('action', 'watchdog', 'test', false, 'fixed', '[]'::jsonb,
            'problems', jsonb_build_array(jsonb_build_object('key', 'backup', 'problem', p_text, 'since', now()))),
        timeout_milliseconds := 15000);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_backup_tell: %', SQLERRM;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_backup_tell(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_backup_tell(text) TO service_role;

-- The tool asks: is there an open, unexpired request for this backup? Marks it running and returns its id.
CREATE OR REPLACE FUNCTION public.backup_restore_begin(p_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
    UPDATE public.backup_restore_requests SET status = 'running'
    WHERE id = (SELECT id FROM public.backup_restore_requests
                WHERE backup_name = p_name AND status = 'requested' AND expires_at > now()
                ORDER BY requested_at DESC LIMIT 1)
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'No open restore request for % (it expires after 24 hours). Request it in the console first.', p_name;
    END IF;
    UPDATE public.backup_runs SET pinned_until = now() + interval '30 days' WHERE kind = 'backup' AND name = p_name;
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.backup_restore_finish(p_id uuid, p_ok boolean, p_message text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.backup_restore_requests
    SET status = CASE WHEN p_ok THEN 'done' ELSE 'failed' END, finished_at = now(), message = left(p_message, 1000)
    WHERE id = p_id;
    PERFORM public.fn_backup_tell('Restore ' || CASE WHEN p_ok THEN 'OK' ELSE 'FAILED' END || ': ' || COALESCE(p_message, ''));
END;
$$;

-- Pin a backup (a safety copy before a restore): cleanup will not delete it for N days.
CREATE OR REPLACE FUNCTION public.backup_pin(p_name text, p_days integer DEFAULT 30)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.backup_runs SET pinned_until = now() + make_interval(days => GREATEST(COALESCE(p_days, 30), 0))
    WHERE kind = 'backup' AND name = p_name;
$$;

-- Cleanup (in the runner) asks which backups to leave alone. Same key as record_backup_run.
CREATE OR REPLACE FUNCTION public.backup_pinned_names(p_key text)
RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_hash text;
BEGIN
    SELECT status_key_hash INTO v_hash FROM public.backup_settings WHERE id;
    IF v_hash IS NULL OR p_key IS NULL OR encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_hash THEN
        RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((SELECT array_agg(name) FROM public.backup_runs WHERE kind = 'backup' AND pinned_until > now()), '{}');
END;
$$;
REVOKE ALL ON FUNCTION public.backup_pinned_names(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.backup_pinned_names(text) TO anon, authenticated, service_role;

-- Maintenance mode: new sales are refused while it is on.
CREATE OR REPLACE FUNCTION public.backup_maintenance_set(p_on boolean)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.backup_settings SET maintenance = p_on, maintenance_since = CASE WHEN p_on THEN now() END WHERE id;
$$;

-- The app asks this before it shows "Under maintenance". Public on purpose: it holds nothing private.
CREATE OR REPLACE FUNCTION public.app_maintenance()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT COALESCE((SELECT maintenance FROM public.backup_settings WHERE id), false) $$;

CREATE OR REPLACE FUNCTION public.fn_refuse_when_maintenance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    IF public.app_maintenance() THEN
        RAISE EXCEPTION 'Under maintenance. Please try again in a few minutes.' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_refuse_when_maintenance ON public.transactions;
CREATE TRIGGER trg_refuse_when_maintenance BEFORE INSERT ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.fn_refuse_when_maintenance();

REVOKE ALL ON FUNCTION public.backup_restore_begin(text), public.backup_restore_finish(uuid, boolean, text),
    public.backup_maintenance_set(boolean), public.backup_pin(text, integer), public.fn_refuse_when_maintenance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_restore_begin(text), public.backup_restore_finish(uuid, boolean, text),
    public.backup_maintenance_set(boolean), public.backup_pin(text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.app_maintenance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_maintenance() TO anon, authenticated, service_role;

-- ============================================================================================
-- Watchdog: no verified backup for 2 hours
-- ============================================================================================
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_backup_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_backup_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_last timestamptz;
    v_set public.backup_settings;
BEGIN
    RETURN QUERY SELECT * FROM public.ops_watchdog_pre_backup_checks();

    SELECT * INTO v_set FROM public.backup_settings WHERE id;
    check_key := 'backup:fresh';
    problem := NULL;
    -- Only once the runner has reported at least once or its key is set: no alarm before it is set up.
    IF v_set.status_key_hash IS NOT NULL THEN
        SELECT max(taken_at) INTO v_last FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND verified;
        IF v_last IS NULL OR v_last < now() - interval '2 hours' THEN
            problem := 'No backup for 2 h. Last good backup: '
                || COALESCE(to_char(v_last AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC', 'none') || '.';
        END IF;
    END IF;
    RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_watchdog_checks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ops_watchdog_pre_backup_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_checks() TO service_role;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_pre_backup_checks() TO service_role;
