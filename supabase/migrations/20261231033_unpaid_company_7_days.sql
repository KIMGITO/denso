-- Companies never paid for are deleted after 7 days, not 30 (owner, 2026-12-11).
--
-- A company created through checkout and never paid for (status 'awaiting_payment', 20261231016)
-- is deleted with the owner's unused sign-in the night after day 7 (Nairobi date), instead of
-- day 30. Reminders go on day 2 and day 5, the last-day email on day 7, then the delete.
-- A company that started on a free trial is never deleted by this job: trial companies are never
-- 'awaiting_payment', and the job now also skips any subscription with a trial (trial_ends_at or
-- billing_cycle 'trial') in case one ever is. A payment still open, or any payment at all, still
-- stops the delete, as before.
--
-- On the first night after this goes live, companies already older than 7 days and still unpaid
-- are deleted at once (they had the day-2 email, and the day-15 email if they were that old).
--
-- Rollback: re-run fn_unpaid_delete_on, the email_kinds rows and run_unpaid_company_cleanup from
-- 20261231016.

CREATE OR REPLACE FUNCTION public.fn_unpaid_delete_on(p_created timestamptz)
RETURNS date
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT (p_created AT TIME ZONE 'Africa/Nairobi')::date + 7 $$;
GRANT EXECUTE ON FUNCTION public.fn_unpaid_delete_on(timestamptz) TO authenticated, service_role;

UPDATE public.email_kinds SET trigger_text = 'Day 2 and day 5 after the company was created, still not paid.'
WHERE kind = 'unpaid_company_reminder';
UPDATE public.email_kinds SET trigger_text = 'Day 7 after the company was created, still not paid.'
WHERE kind = 'unpaid_company_last_day';
UPDATE public.email_kinds SET trigger_text = 'The night after day 7, still not paid.'
WHERE kind = 'unpaid_company_deleted';

CREATE OR REPLACE FUNCTION public.run_unpaid_company_cleanup()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    r record;
    n integer := 0;
    v_today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
    v_day integer;
    v_owner record;
    v_login boolean;
BEGIN
    FOR r IN SELECT t.id, t.name, t.created_at, t.owner_user_id
             FROM public.tenants t JOIN public.tenant_subscriptions s ON s.tenant_id = t.id
             WHERE s.status = 'awaiting_payment' AND t.archived_at IS NULL
               -- A company that started on a free trial is never deleted for not paying.
               AND s.trial_ends_at IS NULL AND s.billing_cycle IS DISTINCT FROM 'trial'
    LOOP
        -- The countdown emails. An email problem never stops the deletes.
        v_day := v_today - (r.created_at AT TIME ZONE 'Africa/Nairobi')::date;
        BEGIN
            IF v_day IN (2, 5) THEN
                PERFORM public.fn_email_unpaid_company(r.id, 'unpaid_company_reminder', 'day' || v_day);
            ELSIF v_day = 7 THEN
                PERFORM public.fn_email_unpaid_company(r.id, 'unpaid_company_last_day', 'last_day');
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'unpaid company email %: %', r.id, SQLERRM;
        END;

        CONTINUE WHEN v_today <= public.fn_unpaid_delete_on(r.created_at);
        CONTINUE WHEN EXISTS (SELECT 1 FROM public.platform_payments x WHERE x.tenant_id = r.id AND x.voided_at IS NULL);
        CONTINUE WHEN EXISTS (SELECT 1 FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id
                              WHERE c.tenant_id = r.id AND k.status = 'pending');
        BEGIN
            SELECT * INTO v_owner FROM public.fn_email_tenant_owner(r.id);
            UPDATE public.tenants SET archived_at = now(), purge_after = now(), archive_reason = 'Not paid for within 7 days',
                   archived_prev_status = 'awaiting_payment'
            WHERE id = r.id;
            UPDATE public.platform_charges SET status = 'cancelled', cancelled_at = now()
            WHERE tenant_id = r.id AND status = 'open';
            PERFORM set_config('isms.unpaid_purge', 'on', true);
            PERFORM public.fn_purge_company(r.id);
            PERFORM set_config('isms.unpaid_purge', '', true);
            v_login := r.owner_user_id IS NOT NULL AND public.fn_remove_unused_login(r.owner_user_id);
            IF v_owner.email IS NOT NULL THEN
                PERFORM public.fn_email_queue('unpaid_company_deleted', NULL, v_owner.email, v_owner.name,
                    jsonb_build_object('platform', public.fn_email_platform(), 'company', r.name,
                        'deletedAt', now(), 'loginDeleted', v_login),
                    'tenant:' || r.id || ':unpaid:deleted',
                    CASE WHEN v_login THEN NULL ELSE v_owner.user_id END, NULL, 'tenant', r.id);
            END IF;
            PERFORM public.fn_platform_log(r.id, 'unpaid_company_deleted',
                jsonb_build_object('name', r.name, 'login_deleted', v_login));
            n := n + 1;
        EXCEPTION WHEN OTHERS THEN
            PERFORM public.fn_platform_log(r.id, 'unpaid_cleanup_failed', jsonb_build_object('error', SQLERRM));
        END;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.run_unpaid_company_cleanup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_unpaid_company_cleanup() TO service_role;
