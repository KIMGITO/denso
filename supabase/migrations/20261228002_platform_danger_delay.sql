-- 20261228002_platform_danger_delay.sql
-- Danger actions in the Console wait 3 minutes (2026-12-04).
--
--   * Suspend company and Delete company no longer run the moment the admin confirms. They are
--     queued in platform_pending_actions with run_at = now() + 3 minutes. Until then the admin
--     can cancel; nothing has changed for the company and no email has gone out.
--   * When the time is up the action runs as the admin who started it (their id is put in the
--     request claims, so platform_set_suspended / platform_archive_company re-check that they
--     are still a platform admin and log it under their name). The Console runs it on the dot
--     (platform_run_due_action); a 1-minute job runs any left over (the Console was closed).
--   * One waiting action per company. A failed run keeps its error on the row and in the log.
--
-- Reverse: SELECT cron.unschedule('platform-pending-actions'); DROP FUNCTION
--          run_platform_pending_actions, platform_run_due_action, fn_run_pending_action,
--          platform_cancel_action, platform_schedule_action; DROP TABLE platform_pending_actions.

CREATE TABLE IF NOT EXISTS public.platform_pending_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    action text NOT NULL CHECK (action IN ('suspend', 'delete')),
    reason text NOT NULL CHECK (length(btrim(reason)) >= 3),
    confirm_name text,
    run_at timestamptz NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    cancelled_by uuid,
    done_at timestamptz,
    error text
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_pending_open ON public.platform_pending_actions (tenant_id)
    WHERE cancelled_at IS NULL AND done_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_platform_pending_due ON public.platform_pending_actions (run_at)
    WHERE cancelled_at IS NULL AND done_at IS NULL;

ALTER TABLE public.platform_pending_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pol_platform_pending_select ON public.platform_pending_actions;
CREATE POLICY pol_platform_pending_select ON public.platform_pending_actions
    FOR SELECT TO authenticated USING ((SELECT public.is_platform_admin()));
REVOKE ALL ON public.platform_pending_actions FROM anon, authenticated;
GRANT SELECT ON public.platform_pending_actions TO authenticated;
GRANT ALL ON public.platform_pending_actions TO service_role;

-- Start the 3-minute wait. Checks the same things the action itself checks, so a mistake shows now.
CREATE OR REPLACE FUNCTION public.platform_schedule_action(p_tenant_id uuid, p_action text, p_reason text,
    p_confirm_name text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    t public.tenants;
    v_status text;
    r public.platform_pending_actions;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF p_action NOT IN ('suspend', 'delete') THEN
        RAISE EXCEPTION 'Unknown action.';
    END IF;
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
    IF NOT FOUND OR t.purged_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF t.archived_at IS NOT NULL THEN
        RAISE EXCEPTION 'This company is already set to be deleted.';
    END IF;
    IF length(btrim(COALESCE(p_reason, ''))) < 3 THEN
        RAISE EXCEPTION 'Say why.';
    END IF;
    SELECT status INTO v_status FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    IF p_action = 'suspend' AND v_status = 'suspended' THEN
        RAISE EXCEPTION 'This company is already suspended.';
    END IF;
    IF p_action = 'delete' AND lower(btrim(COALESCE(p_confirm_name, ''))) <> lower(btrim(t.name)) THEN
        RAISE EXCEPTION 'Type the company name exactly to confirm.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.platform_pending_actions
               WHERE tenant_id = p_tenant_id AND cancelled_at IS NULL AND done_at IS NULL) THEN
        RAISE EXCEPTION 'Something is already waiting to run on this company. Cancel it first.';
    END IF;
    INSERT INTO public.platform_pending_actions (tenant_id, action, reason, confirm_name, run_at, created_by)
    VALUES (p_tenant_id, p_action, btrim(p_reason), p_confirm_name, now() + interval '3 minutes', auth.uid())
    RETURNING * INTO r;
    PERFORM public.fn_platform_log(p_tenant_id, 'danger_scheduled',
        jsonb_build_object('what', p_action, 'reason', r.reason, 'runs_at', r.run_at));
    RETURN to_jsonb(r);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_schedule_action(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_schedule_action(uuid, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_cancel_action(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r public.platform_pending_actions;
BEGIN
    PERFORM public.fn_require_platform_admin();
    UPDATE public.platform_pending_actions SET cancelled_at = now(), cancelled_by = auth.uid()
    WHERE tenant_id = p_tenant_id AND cancelled_at IS NULL AND done_at IS NULL
    RETURNING * INTO r;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Nothing is waiting to run on this company. It may have run already.';
    END IF;
    PERFORM public.fn_platform_log(p_tenant_id, 'danger_cancelled', jsonb_build_object('what', r.action, 'reason', r.reason));
END;
$$;
REVOKE ALL ON FUNCTION public.platform_cancel_action(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_cancel_action(uuid) TO authenticated, service_role;

-- Run one due action as the admin who started it. Internal: callers lock the row first.
CREATE OR REPLACE FUNCTION public.fn_run_pending_action(r public.platform_pending_actions)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_claims text := current_setting('request.jwt.claims', true);
    v_sub text := current_setting('request.jwt.claim.sub', true);
    v_err text;
BEGIN
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', r.created_by, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', r.created_by::text, true);
    BEGIN
        IF r.action = 'suspend' THEN
            PERFORM public.platform_set_suspended(r.tenant_id, true, r.reason);
        ELSE
            PERFORM public.platform_archive_company(r.tenant_id, r.reason, r.confirm_name);
        END IF;
    EXCEPTION WHEN OTHERS THEN
        v_err := SQLERRM;
    END;
    PERFORM set_config('request.jwt.claims', COALESCE(v_claims, ''), true);
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_sub, ''), true);
    UPDATE public.platform_pending_actions SET done_at = now(), error = v_err WHERE id = r.id;
    IF v_err IS NOT NULL THEN
        PERFORM public.fn_platform_log(r.tenant_id, 'danger_failed', jsonb_build_object('what', r.action, 'error', v_err));
    END IF;
    RETURN v_err IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_run_pending_action(public.platform_pending_actions) FROM PUBLIC, anon, authenticated;

-- The Console calls this when its countdown ends, so the action happens on time.
CREATE OR REPLACE FUNCTION public.platform_run_due_action(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r public.platform_pending_actions;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO r FROM public.platform_pending_actions
    WHERE tenant_id = p_tenant_id AND cancelled_at IS NULL AND done_at IS NULL AND run_at <= now()
    FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ran', false);
    END IF;
    PERFORM public.fn_run_pending_action(r);
    SELECT * INTO r FROM public.platform_pending_actions WHERE id = r.id;
    RETURN jsonb_build_object('ran', true, 'action', r.action, 'error', r.error);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_run_due_action(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_run_due_action(uuid) TO authenticated, service_role;

-- Every minute: anything due that the Console did not run.
CREATE OR REPLACE FUNCTION public.run_platform_pending_actions()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r public.platform_pending_actions;
    n integer := 0;
BEGIN
    FOR r IN SELECT * FROM public.platform_pending_actions
             WHERE cancelled_at IS NULL AND done_at IS NULL AND run_at <= now()
             ORDER BY run_at FOR UPDATE SKIP LOCKED
    LOOP
        PERFORM public.fn_run_pending_action(r);
        n := n + 1;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.run_platform_pending_actions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_platform_pending_actions() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'platform-pending-actions';
        PERFORM cron.schedule('platform-pending-actions', '* * * * *', $job$SELECT public.run_platform_pending_actions()$job$);
    END IF;
END $$;
