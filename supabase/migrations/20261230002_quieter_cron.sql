-- Quieter scheduled jobs (2026-12-05).
--
-- Supabase warned that the project's log ingestion was nearly used up. pg_cron logs every run
-- (cron.log_statement and cron.log_run are on and can't be changed on Supabase), and five jobs
-- ran every minute: ~6,700 runs a day, almost all finding nothing to do.
--
-- These four are safe every 5 minutes:
--   expire-order-holds          holds last 30 minutes; a few minutes later changes nothing.
--   email-drain                 new email is sent the moment it is queued; this only retries.
--   escalate-unaccepted-alerts  escalates after 15 minutes unanswered.
--   auto-clock-out              the shift's end time is fixed (when "Still working?" was asked),
--                               not the time the job runs, so worked hours don't change.
-- Kept every minute: process-schedule-reminders (reminders ring on the minute) and
-- platform-pending-actions (console's 3-minute danger delay).

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        RETURN;
    END IF;
    PERFORM cron.alter_job(j.jobid, schedule := '*/5 * * * *')
    FROM cron.job j
    WHERE j.jobname IN ('expire-order-holds', 'email-drain', 'escalate-unaccepted-alerts', 'auto-clock-out');
END $$;
