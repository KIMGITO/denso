-- 20261224001_problem_reports_fix
-- ===================================================================
-- Report a problem never worked: the ops-alert function saves the report with the service
-- key, but service_role had no INSERT/SELECT/UPDATE on problem_reports (only REFERENCES,
-- TRIGGER, TRUNCATE, MAINTAIN), so every report failed with "permission denied for table
-- problem_reports" and the user saw "The report couldn't be saved".
--
-- This change:
--   1. gives service_role the table rights the function needs;
--   2. records how the alert went (notify_status, attempts, last error), so a report whose
--      alert failed is kept and can be sent again (ops-alert action "retry");
--   3. lets the business read its own reports (support.report) and platform admins read and
--      update all of them, through two functions; nobody writes the table directly.
-- ===================================================================

GRANT SELECT, INSERT, UPDATE ON public.problem_reports TO service_role;

ALTER TABLE public.problem_reports
    ADD COLUMN IF NOT EXISTS notify_status   text NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS notify_attempts integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS notify_error    text,
    ADD COLUMN IF NOT EXISTS notified_at     timestamptz,
    ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz,
    ADD COLUMN IF NOT EXISTS updated_at      timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN IF NOT EXISTS status_note     text,
    ADD COLUMN IF NOT EXISTS status_by       text;

DO $$ BEGIN
    ALTER TABLE public.problem_reports
        ADD CONSTRAINT problem_reports_notify_status_check CHECK (notify_status IN ('pending', 'sent', 'failed'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Reports saved before this change: sent if the alert went, otherwise failed (can be retried).
UPDATE public.problem_reports
SET notify_status = CASE WHEN alert_sent THEN 'sent' ELSE 'failed' END,
    notify_attempts = GREATEST(notify_attempts, 1)
WHERE notify_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_problem_reports_unsent
    ON public.problem_reports (created_at DESC) WHERE notify_status <> 'sent';

DROP TRIGGER IF EXISTS trg_problem_reports_updated_at ON public.problem_reports;
CREATE TRIGGER trg_problem_reports_updated_at BEFORE UPDATE ON public.problem_reports
    FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();

-- Reading follows the Roles screen (support.report), not a fixed role name; platform admins
-- see every business's reports.
DROP POLICY IF EXISTS pol_problem_reports_select ON public.problem_reports;
CREATE POLICY pol_problem_reports_select ON public.problem_reports FOR SELECT TO authenticated
    USING (public.has_permission(business_id, 'support.report') OR (SELECT public.is_platform_admin()));
GRANT SELECT ON public.problem_reports TO authenticated;

-- ── Read ──────────────────────────────────────────────────────────────────────────────────
-- p_business_id given: that business's reports (needs support.report).
-- p_business_id NULL: every report (platform admins only).
CREATE OR REPLACE FUNCTION public.get_problem_reports(p_business_id uuid DEFAULT NULL, p_status text DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_admin boolean := public.is_platform_admin();
BEGIN
    IF p_business_id IS NULL THEN
        IF NOT v_admin THEN RAISE EXCEPTION 'Only platform admins can see every report.' USING ERRCODE = '42501'; END IF;
    ELSIF NOT v_admin THEN
        PERFORM public.assert_permission(p_business_id, 'support.report');
    END IF;

    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', r.id, 'reference', r.reference, 'businessId', r.business_id, 'businessName', b.name,
            'reporter', COALESCE(r.reporter, u.name, 'Unknown'), 'severity', r.severity,
            'summary', r.summary, 'details', r.details, 'screen', r.screen, 'platform', r.platform,
            'appVersion', r.app_version, 'status', r.status, 'statusNote', r.status_note, 'statusBy', r.status_by,
            'notifyStatus', r.notify_status, 'notifyAttempts', r.notify_attempts, 'notifyError', r.notify_error,
            'notifiedAt', r.notified_at, 'createdAt', r.created_at, 'resolvedAt', r.resolved_at)
            ORDER BY r.created_at DESC)
        FROM (SELECT * FROM public.problem_reports
              WHERE (p_business_id IS NULL OR business_id = p_business_id)
                AND (p_status IS NULL OR status = p_status
                     OR (p_status = 'unsent' AND notify_status <> 'sent')
                     OR (p_status = 'not_resolved' AND status <> 'resolved'))
              ORDER BY created_at DESC
              LIMIT 300) r
        LEFT JOIN public.businesses b ON b.id = r.business_id
        LEFT JOIN public.users u ON u.id = r.reported_by), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.get_problem_reports(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_problem_reports(uuid, text) TO authenticated, service_role;

-- ── Status (platform admins: the people the reports are sent to) ─────────────────────────
CREATE OR REPLACE FUNCTION public.set_problem_report_status(p_id uuid, p_status text, p_note text DEFAULT NULL)
    RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can change a report''s status.' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('open', 'in_progress', 'resolved') THEN RAISE EXCEPTION 'Unknown status.'; END IF;
    UPDATE public.problem_reports
    SET status = p_status,
        status_note = COALESCE(left(NULLIF(trim(COALESCE(p_note, '')), ''), 500), status_note),
        status_by = public.fn_my_name(),
        resolved_at = CASE WHEN p_status = 'resolved' THEN COALESCE(resolved_at, NOW()) ELSE NULL END
    WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Report not found.'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_problem_report_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_problem_report_status(uuid, text, text) TO authenticated, service_role;
