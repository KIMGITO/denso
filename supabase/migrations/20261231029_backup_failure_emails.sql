-- A failed scheduled backup emails every platform admin (owner's request, 2026-12-10).
--
-- * The runner reports every run through record_backup_run. A run that comes back failed
--   (backup, check, files copy, cleanup or restore test) queues one "Backup failed" email to each
--   platform admin, besides the Telegram message the runner already sends.
-- * The watchdog's "no backup for 2 hours" check emails them too. That covers the failures the
--   runner can't report itself: GitHub or the Worker not starting it, or wrong secrets.
--   One email per quiet spell (it starts again only after a good backup).
-- * At most one of these emails per admin every 6 hours (the kind's cooldown), so a failure that
--   repeats every hour doesn't flood the inbox. Telegram keeps ringing every time.
-- * The runner now says which database it backs up (live or test); each email names it.

ALTER TABLE public.backup_runs ADD COLUMN IF NOT EXISTS target text
    CHECK (target IS NULL OR target IN ('live', 'test'));

-- ============================================================================================
-- 1. The email kind
-- ============================================================================================
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('backup_failed', 'account', 'platform', 'account', 'Backup failed', 'A scheduled backup, files copy, cleanup or restore test failed, or no backup was made for 2 hours.', 'The backup runner reports a failure, or the watchdog finds no backup for 2 hours. At most one every 6 hours per admin.', 'Every platform admin', true, true, 'none', true, 0, 6, NULL, '{environment,what,when_failed,step,reason,last_good}', 70)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ============================================================================================
-- 2. Email every platform admin. Returns how many were queued (or skipped by the cooldown).
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_backup_email_admins(p_payload jsonb, p_dedupe text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r record;
    n integer := 0;
    v_last timestamptz;
    v_target text;
BEGIN
    SELECT max(taken_at) INTO v_last FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND verified;
    SELECT target INTO v_target FROM public.backup_runs WHERE target IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1;
    FOR r IN
        SELECT DISTINCT ON (x.email) x.email, x.name, x.user_id
        FROM (
            SELECT lower(COALESCE(NULLIF(trim(u.verified_email), ''), NULLIF(trim(u.email), ''), a.email)) AS email,
                   COALESCE(NULLIF(trim(pa.name), ''), u.name) AS name, u.id AS user_id
            FROM public.platform_admins pa
            JOIN auth.users a ON a.id = pa.auth_user_id
            LEFT JOIN public.users u ON u.auth_user_id = pa.auth_user_id
        ) x
        WHERE x.email IS NOT NULL AND x.email <> ''
        ORDER BY x.email
    LOOP
        PERFORM public.fn_email_queue('backup_failed', NULL, r.email, r.name,
            jsonb_build_object('platform', public.fn_email_platform(),
                               'environment', COALESCE(p_payload ->> 'environment', v_target),
                               'lastGoodAt', v_last) || COALESCE(p_payload, '{}'::jsonb),
            'backup_failed:' || p_dedupe || ':' || r.email,
            r.user_id, NULL, 'backup', NULL);
        n := n + 1;
    END LOOP;
    RETURN n;
EXCEPTION WHEN OTHERS THEN
    -- An email must never stop the run being recorded or the watchdog from answering.
    RAISE WARNING 'fn_backup_email_admins: %', SQLERRM;
    RETURN 0;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_backup_email_admins(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_backup_email_admins(jsonb, text) TO service_role;

-- ============================================================================================
-- 3. The runner's report: as 20261231010, plus the database name and the email on failure
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.record_backup_run(p_key text, p_run jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_hash text;
    v_kind text := p_run ->> 'kind';
    v_name text := p_run ->> 'name';
    v_status text := p_run ->> 'status';
    v_target text := CASE WHEN p_run ->> 'target' IN ('live', 'test') THEN p_run ->> 'target' END;
    v_id bigint;
BEGIN
    SELECT status_key_hash INTO v_hash FROM public.backup_settings WHERE id;
    -- The same answer for "not set up" and "wrong key": nothing to learn from guessing.
    IF v_hash IS NULL OR p_key IS NULL
       OR encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_hash THEN
        RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.backup_runs (kind, status, name, taken_at, size_bytes, sha256, verified, is_daily,
                                    tables_count, rows_count, latest_migration, code_commit, step, message, run_url, target)
    VALUES (v_kind, v_status, v_name,
            NULLIF(p_run ->> 'taken_at', '')::timestamptz,
            NULLIF(p_run ->> 'size_bytes', '')::bigint,
            p_run ->> 'sha256',
            COALESCE((p_run ->> 'verified')::boolean, false),
            COALESCE((p_run ->> 'daily')::boolean, false),
            NULLIF(p_run ->> 'tables', '')::integer,
            NULLIF(p_run ->> 'rows', '')::bigint,
            p_run ->> 'latest_migration', p_run ->> 'code_commit',
            left(p_run ->> 'step', 200), left(p_run ->> 'message', 1000), left(p_run ->> 'run_url', 300), v_target)
    ON CONFLICT (name) WHERE name IS NOT NULL AND kind = 'backup' DO NOTHING
    RETURNING id INTO v_id;

    IF v_id IS NOT NULL AND v_status <> 'ok' THEN
        PERFORM public.fn_backup_email_admins(jsonb_build_object(
            'environment', v_target,
            'what', v_kind,
            'failedAt', now(),
            'step', left(p_run ->> 'step', 200),
            'reason', left(COALESCE(p_run ->> 'message', CASE WHEN v_status = 'check_failed' THEN 'The backup file did not pass its checks.' END), 500),
            'runUrl', left(p_run ->> 'run_url', 300)), 'run:' || v_id);
    END IF;

    -- Keep the list short: runs older than 30 days go (the backups themselves are in R2, not here).
    DELETE FROM public.backup_runs WHERE created_at < now() - interval '30 days';
END;
$$;
REVOKE ALL ON FUNCTION public.record_backup_run(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_backup_run(text, jsonb) TO anon, authenticated, service_role;

-- ============================================================================================
-- 4. Watchdog: "no backup for 2 hours" also emails the admins, once per quiet spell
-- ============================================================================================
DO $$
BEGIN
    IF to_regprocedure('public.ops_watchdog_pre_backup_email_checks()') IS NULL THEN
        ALTER FUNCTION public.ops_watchdog_checks() RENAME TO ops_watchdog_pre_backup_email_checks;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.ops_watchdog_checks()
RETURNS TABLE(check_key text, problem text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    r record;
    v_last_id bigint;
BEGIN
    FOR r IN SELECT * FROM public.ops_watchdog_pre_backup_email_checks() c LOOP
        check_key := r.check_key;
        problem := r.problem;
        IF r.check_key = 'backup:fresh' AND r.problem IS NOT NULL THEN
            SELECT max(id) INTO v_last_id FROM public.backup_runs WHERE kind = 'backup' AND status = 'ok' AND verified;
            PERFORM public.fn_backup_email_admins(jsonb_build_object(
                'what', 'stale', 'failedAt', now(), 'step', 'none started',
                'reason', 'No backup has been made for 2 hours. The runner may not be starting (Worker, GitHub or its secrets).'),
                'stale:' || COALESCE(v_last_id::text, 'none'));
        END IF;
        RETURN NEXT;
    END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_watchdog_checks() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ops_watchdog_pre_backup_email_checks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_checks() TO service_role;
GRANT EXECUTE ON FUNCTION public.ops_watchdog_pre_backup_email_checks() TO service_role;
