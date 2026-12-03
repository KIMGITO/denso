-- 20261227001_company_archive.sql
-- Deleting a company (platform admin) and keeping branches safe (owner), 2026-12-03.
--
--   * A platform admin deletes a company in two steps. First it is ARCHIVED: suspended at once
--     (staff can't sell or change anything, the online shop closes) and kept whole for 14
--     days. The owner is emailed at each step with the reason (section 3b). A platform admin can restore it in that
--     time. After 14 days the nightly job PURGES it: every branch and everything under them
--     (sales, stock, customers, books, staff links, website) is deleted for good.
--   * What stays after a purge, on purpose: the company row (name, who owned it, when and why
--     it was deleted) so the platform's own payments from that company still add up
--     (platform_payments, money rule 1), the platform log, AI usage counts, trial claims (no
--     second free trial) and the business audit log entries (their link is blanked, they are
--     kept 7 years like every audit entry).
--   * After a purge the old owner no longer owns anything, and the name is free again.
--   * While archived, nobody can add a branch to the company or move one into it.
--   * Branches (owner): closing a branch keeps refusing the last open one (fn_delete_blockers,
--     20261204007). Nothing changes there.
--
-- Reverse: DELETE the company_* email_kinds; restore fn_email_subscription from 20261223001;
--          DROP FUNCTION fn_email_company, fn_company_delete_at, platform_archive_company, platform_restore_company, run_company_purges,
--          fn_purge_company, fn_company_purging, fn_guard_company_open; drop the new tenants
--          columns; restore the guards, platform_set_suspended, platform_tenants,
--          platform_overview and the name checks from 20261204007 / 20261121001.

-- ============================================================================================
-- 1. Archive columns
-- ============================================================================================
ALTER TABLE public.tenants
    ADD COLUMN IF NOT EXISTS archived_at timestamptz,
    ADD COLUMN IF NOT EXISTS purge_after timestamptz,
    ADD COLUMN IF NOT EXISTS archived_by uuid,
    ADD COLUMN IF NOT EXISTS archive_reason text,
    ADD COLUMN IF NOT EXISTS archived_prev_status text,
    ADD COLUMN IF NOT EXISTS purged_at timestamptz,
    ADD COLUMN IF NOT EXISTS purged_owner jsonb;

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_archive_check;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_archive_check CHECK (
    (archived_at IS NULL AND purge_after IS NULL AND purged_at IS NULL)
    OR (archived_at IS NOT NULL AND purge_after IS NOT NULL));

CREATE INDEX IF NOT EXISTS idx_tenants_purge_due ON public.tenants (purge_after)
    WHERE archived_at IS NOT NULL AND purged_at IS NULL;

-- ============================================================================================
-- 2. The purge switch: only fn_purge_company turns it on, for its own transaction.
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_company_purging()
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = ''
AS $$
    SELECT COALESCE(current_setting('isms.company_purge', true), '') = 'on';
$$;

-- Guards that protect a working business step aside while a whole company is deleted.
CREATE OR REPLACE FUNCTION public.fn_guard_member_remove()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_block text[];
BEGIN
    IF OLD.role::text = 'Support' OR OLD.status <> 'Active' OR public.fn_company_purging() THEN
        RETURN OLD;
    END IF;
    v_block := public.fn_delete_blockers('worker', OLD.user_id, OLD.business_id);
    IF cardinality(v_block) > 0 THEN
        RAISE EXCEPTION '%', v_block[1] USING ERRCODE = 'P0001', HINT = 'delete_blocked';
    END IF;
    RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_trap_product_hard_deletes()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
    IF public.fn_company_purging() THEN
        RETURN OLD;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.transaction_items WHERE product_id = OLD.id LIMIT 1
    ) THEN
        UPDATE public.products
        SET deleted_at = NOW(), sync_status = 'synced'
        WHERE id = OLD.id;
        RETURN NULL;  -- Cancel the DELETE
    END IF;
    RETURN OLD;       -- Allow the DELETE
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_purchase_item_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public'
AS $$
DECLARE
    v_p public.purchases%ROWTYPE;
BEGIN
    IF public.fn_company_purging() THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    SELECT * INTO v_p FROM public.purchases WHERE id = COALESCE(NEW.purchase_id, OLD.purchase_id);
    IF NOT FOUND THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    IF NOT public.fn_in_buying_ctx() THEN
        IF v_p.status IN ('Part received', 'Received') THEN
            RAISE EXCEPTION 'Goods have arrived on this purchase, so its items can''t be changed.';
        END IF;
        IF TG_OP <> 'DELETE' THEN
            NEW.qty_received := COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.qty_received END, 0);
            NEW.qty_damaged := COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.qty_damaged END, 0);
        END IF;
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.for_business_id IS NOT NULL THEN
        IF NEW.for_business_id = v_p.business_id THEN
            NEW.for_business_id := NULL;
        ELSIF NOT public.fn_branches_share_owner(v_p.business_id, NEW.for_business_id) THEN
            RAISE EXCEPTION 'You can only buy for another branch of this business.';
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;

-- ============================================================================================
-- 3. No new branches in a company that is being deleted
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_guard_company_open()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.tenant_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
       AND EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = NEW.tenant_id AND t.archived_at IS NOT NULL) THEN
        RAISE EXCEPTION 'This company is being deleted, so no branch can be added to it. Contact support.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_businesses_company_open ON public.businesses;
CREATE TRIGGER trg_businesses_company_open BEFORE INSERT OR UPDATE OF tenant_id ON public.businesses
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_company_open();

-- ============================================================================================
-- 3b. Emails to the owner (2026-12-03): every step tells the company's owner, with the reason.
--     subscription_suspended (now with the reason), company_deletion_scheduled,
--     company_deletion_reminder (7, 3 and 1 days before), company_restored, company_deleted.
--     Platform look, mandatory (the owner can't turn them off). Texts are editable in the
--     Console like every platform email.
-- ============================================================================================
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('subscription_suspended', 'billing', 'platform', 'billing', 'Account suspended', 'The company''s access is suspended, and why.', 'The platform suspends the company.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{reason}', 35),
 ('company_deletion_scheduled', 'billing', 'platform', 'billing', 'Company to be deleted', 'The company is suspended and will be deleted on a date, with the reason.', 'A platform admin deletes the company (kept 14 days first).', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{reason,delete_on,days_left}', 37),
 ('company_deletion_reminder', 'billing', 'platform', 'billing', 'Deletion reminder', 'Days left before the company is deleted, with the reason.', '7, 3 and 1 days before the delete date.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{reason,delete_on,days_left}', 38),
 ('company_restored', 'billing', 'platform', 'billing', 'Company kept', 'The company will no longer be deleted.', 'A platform admin restores the company.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{access_note}', 39),
 ('company_deleted', 'billing', 'platform', 'billing', 'Company deleted', 'The company and all its records were deleted for good, with the reason.', 'The delete date is reached.', 'The company owner', true, true, 'none', false, 0, 0, NULL, '{reason,deleted_on}', 39)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- The nightly job runs at 02:40 UTC, so a company is deleted at the first run on or after its
-- 14 days. purge_after is that run, so the date in the Console and the emails is the real one.
CREATE OR REPLACE FUNCTION public.fn_company_delete_at(p_at timestamptz)
RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v timestamptz := (date_trunc('day', p_at AT TIME ZONE 'UTC') + interval '2 hours 40 minutes') AT TIME ZONE 'UTC';
BEGIN
    RETURN CASE WHEN v < p_at THEN v + interval '1 day' ELSE v END;
END;
$$;

-- One email about the company to its owner. p_tag keeps each step to one email per deletion
-- (the dedupe key carries the archive time, so a second deletion later emails again).
-- Countdown and "deleted" emails wait until 08:00 Nairobi time, not the 05:40 job.
CREATE OR REPLACE FUNCTION public.fn_email_company(t public.tenants, p_kind text, p_tag text, p_at timestamptz,
    p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_owner record;
    v_morning timestamptz := ((now() AT TIME ZONE 'Africa/Nairobi')::date + time '08:00') AT TIME ZONE 'Africa/Nairobi';
BEGIN
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(t.id);
    IF v_owner.email IS NULL THEN
        RETURN;
    END IF;
    PERFORM public.fn_email_queue(p_kind, NULL, v_owner.email, v_owner.name,
        jsonb_build_object('platform', public.fn_email_platform(), 'reason', t.archive_reason,
            'deleteOn', t.purge_after, 'deletedAt', p_at,
            'daysLeft', (t.purge_after AT TIME ZONE 'Africa/Nairobi')::date - (now() AT TIME ZONE 'Africa/Nairobi')::date)
            || COALESCE(p_extra, '{}'::jsonb),
        'tenant:' || t.id || ':' || p_tag || ':' || floor(extract(epoch FROM t.archived_at))::bigint,
        v_owner.user_id, NULL, 'tenant', t.id,
        CASE WHEN p_kind IN ('company_deletion_reminder', 'company_deleted') AND v_morning > now() THEN v_morning END);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_company(public.tenants, text, text, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_company(public.tenants, text, text, timestamptz, jsonb) TO service_role;

-- 20261223001's subscription emails, plus: the reason in the "suspended" email, and no plain
-- suspended/active email while a deletion is started or undone (the company emails say it).
CREATE OR REPLACE FUNCTION public.fn_email_subscription() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner record;
    v_base jsonb;
    v_old public.plans;
    v_new public.plans;
    v_archive boolean := COALESCE(current_setting('isms.company_archive', true), '') = 'on';
BEGIN
    SELECT * INTO v_owner FROM public.fn_email_tenant_owner(NEW.tenant_id);
    IF v_owner.email IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO v_new FROM public.plans WHERE code = NEW.plan_code;
    v_base := jsonb_build_object('platform', public.fn_email_platform(), 'planName', COALESCE(v_new.name, NEW.plan_code),
                                 'paidUntil', NEW.paid_before);
    IF v_archive THEN
        NULL;
    ELSIF NEW.status = 'suspended' AND OLD.status IS DISTINCT FROM 'suspended' THEN
        PERFORM public.fn_email_queue('subscription_suspended', NULL, v_owner.email, v_owner.name,
            v_base || jsonb_build_object('reason', NULLIF(current_setting('isms.suspend_reason', true), '')),
            'tenant:' || NEW.tenant_id || ':suspended:' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    ELSIF OLD.status = 'suspended' AND NEW.status <> 'suspended' THEN
        PERFORM public.fn_email_queue('subscription_reactivated', NULL, v_owner.email, v_owner.name, v_base,
            'tenant:' || NEW.tenant_id || ':reactivated:' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    END IF;
    IF NEW.plan_code IS DISTINCT FROM OLD.plan_code THEN
        SELECT * INTO v_old FROM public.plans WHERE code = OLD.plan_code;
        PERFORM public.fn_email_queue('subscription_plan_changed', NULL, v_owner.email, v_owner.name,
            v_base || jsonb_build_object('oldPlan', COALESCE(v_old.name, OLD.plan_code),
                'change', CASE WHEN COALESCE(v_new.monthly_price, 0) > COALESCE(v_old.monthly_price, 0) THEN 'upgraded'
                               WHEN COALESCE(v_new.monthly_price, 0) < COALESCE(v_old.monthly_price, 0) THEN 'downgraded'
                               ELSE 'changed' END),
            'tenant:' || NEW.tenant_id || ':plan:' || NEW.plan_code || ':' || txid_current(), v_owner.user_id, NULL, 'tenant', NEW.tenant_id);
    END IF;
    RETURN NULL;
END;
$$;

-- ============================================================================================
-- 4. Archive and restore (platform admin)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.platform_archive_company(p_tenant_id uuid, p_reason text, p_confirm_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    t public.tenants;
    v_status text;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
    IF NOT FOUND OR t.purged_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF t.archived_at IS NOT NULL THEN
        RAISE EXCEPTION 'This company is already set to be deleted on %.',
            to_char(t.purge_after AT TIME ZONE 'Africa/Nairobi', 'DD Mon YYYY');
    END IF;
    IF length(btrim(COALESCE(p_reason, ''))) < 3 THEN
        RAISE EXCEPTION 'Say why the company is deleted.';
    END IF;
    IF lower(btrim(COALESCE(p_confirm_name, ''))) <> lower(btrim(t.name)) THEN
        RAISE EXCEPTION 'Type the company name exactly to confirm.';
    END IF;

    SELECT status INTO v_status FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id FOR UPDATE;
    UPDATE public.tenants SET
        archived_at = now(), purge_after = public.fn_company_delete_at(now() + interval '14 days'), archived_by = auth.uid(),
        archive_reason = btrim(p_reason), archived_prev_status = v_status, updated_at = now()
    WHERE id = p_tenant_id
    RETURNING * INTO t;
    -- Suspended from now: nothing can be sold or changed, the shop closes. The owner gets the
    -- deletion email (with the reason and the date) instead of the plain "suspended" one.
    PERFORM set_config('isms.company_archive', 'on', true);
    UPDATE public.tenant_subscriptions SET status = 'suspended', updated_at = now(), updated_by = auth.uid()
    WHERE tenant_id = p_tenant_id AND status <> 'suspended';
    PERFORM set_config('isms.company_archive', '', true);
    PERFORM public.fn_email_company(t, 'company_deletion_scheduled', 'scheduled', now());

    PERFORM public.fn_platform_log(p_tenant_id, 'company_archived',
        jsonb_build_object('reason', t.archive_reason, 'deletes_on', t.purge_after));
    RETURN jsonb_build_object('archived_at', t.archived_at, 'purge_after', t.purge_after);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_archive_company(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_archive_company(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_restore_company(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    t public.tenants;
    v_back text;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF t.purged_at IS NOT NULL THEN
        RAISE EXCEPTION 'This company was already deleted for good. It can''t be brought back.';
    END IF;
    IF t.archived_at IS NULL THEN
        RAISE EXCEPTION 'This company is not set to be deleted.';
    END IF;
    UPDATE public.tenants SET archived_at = NULL, purge_after = NULL, archived_by = NULL, archive_reason = NULL,
        archived_prev_status = NULL, updated_at = now()
    WHERE id = p_tenant_id;
    -- Back to how it was before (a company that was already suspended stays suspended).
    v_back := COALESCE(t.archived_prev_status, 'active');
    IF v_back <> 'suspended' THEN
        PERFORM set_config('isms.company_archive', 'on', true);
        UPDATE public.tenant_subscriptions SET
            status = CASE WHEN billing_cycle = 'trial' THEN 'trial' ELSE 'active' END,
            updated_at = now(), updated_by = auth.uid()
        WHERE tenant_id = p_tenant_id;
        PERFORM set_config('isms.company_archive', '', true);
    END IF;
    PERFORM public.fn_email_company(t, 'company_restored', 'restored', now(),
        jsonb_build_object('stillSuspended', v_back = 'suspended'));
    PERFORM public.fn_platform_log(p_tenant_id, 'company_restored',
        jsonb_build_object('was_due', t.purge_after, 'still_suspended', v_back = 'suspended'));
    RETURN public.fn_tenant_plan(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_restore_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_restore_company(uuid) TO authenticated, service_role;

-- "Let them back in" can't skip the restore step.
CREATE OR REPLACE FUNCTION public.platform_set_suspended(p_tenant_id uuid, p_suspended boolean, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id AND archived_at IS NOT NULL) THEN
        RAISE EXCEPTION 'This company is set to be deleted. Restore it first.';
    END IF;
    IF p_suspended AND length(btrim(COALESCE(p_reason, ''))) < 3 THEN
        RAISE EXCEPTION 'Say why the company is suspended.';
    END IF;
    -- The "suspended" email tells the owner why (fn_email_subscription reads it).
    PERFORM set_config('isms.suspend_reason', COALESCE(btrim(p_reason), ''), true);
    UPDATE public.tenant_subscriptions SET
        status = CASE WHEN p_suspended THEN 'suspended'
                      WHEN billing_cycle = 'trial' THEN 'trial' ELSE 'active' END,
        updated_at = now(), updated_by = auth.uid()
    WHERE tenant_id = p_tenant_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    PERFORM set_config('isms.suspend_reason', '', true);
    PERFORM public.fn_platform_log(p_tenant_id, CASE WHEN p_suspended THEN 'suspended' ELSE 'unsuspended' END,
                                   jsonb_build_object('reason', NULLIF(btrim(p_reason), '')));
    RETURN public.fn_tenant_plan(p_tenant_id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_suspended(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_suspended(uuid, boolean, text) TO authenticated, service_role;

-- ============================================================================================
-- 5. The purge (nightly job only; no app user can call it)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_purge_company(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    t public.tenants;
    v_ids uuid[];
    v_sales bigint;
    v_owner jsonb;
BEGIN
    SELECT * INTO t FROM public.tenants WHERE id = p_tenant_id FOR UPDATE;
    IF NOT FOUND OR t.archived_at IS NULL OR t.purged_at IS NOT NULL THEN
        RAISE EXCEPTION 'Company % is not waiting to be deleted.', p_tenant_id;
    END IF;
    IF t.purge_after > now() THEN
        RAISE EXCEPTION 'Company % is kept until %.', p_tenant_id, t.purge_after;
    END IF;

    SELECT array_agg(id) INTO v_ids FROM public.businesses WHERE tenant_id = p_tenant_id;
    v_ids := COALESCE(v_ids, '{}');
    SELECT count(*) INTO v_sales FROM public.transactions WHERE business_id = ANY (v_ids);
    SELECT jsonb_build_object('name', u.name, 'email', u.email) INTO v_owner
    FROM public.users u WHERE u.id = t.owner_user_id;

    PERFORM set_config('isms.company_purge', 'on', true);
    -- Rows that name a branch without a foreign key.
    DELETE FROM public.canva_oauth_states WHERE business_id = ANY (v_ids);
    DELETE FROM public.marketing_ad_daily WHERE business_id = ANY (v_ids);
    DELETE FROM public.marketing_campaign_events WHERE business_id = ANY (v_ids);
    DELETE FROM public.marketing_conversions WHERE business_id = ANY (v_ids);
    -- Rows that hold on to a product, promo code or purchase (RESTRICT keys) go first, in this
    -- order, so the cascade below never meets one.
    DELETE FROM public.transactions WHERE business_id = ANY (v_ids);
    DELETE FROM public.online_orders WHERE business_id = ANY (v_ids);
    DELETE FROM public.referral_rewards WHERE business_id = ANY (v_ids);
    DELETE FROM public.referrals WHERE business_id = ANY (v_ids);
    DELETE FROM public.promotion_redemptions WHERE business_id = ANY (v_ids);
    DELETE FROM public.referral_campaigns WHERE business_id = ANY (v_ids);
    DELETE FROM public.website_promo_codes WHERE business_id = ANY (v_ids);
    DELETE FROM public.purchase_receipt_lines WHERE business_id = ANY (v_ids);
    DELETE FROM public.purchase_receipts WHERE business_id = ANY (v_ids);
    -- Everything else hangs off the branches and goes with them.
    DELETE FROM public.businesses WHERE id = ANY (v_ids);
    -- Company-level rows that are theirs, not the platform's.
    DELETE FROM public.support_messages WHERE tenant_id = p_tenant_id;
    DELETE FROM public.module_requests WHERE tenant_id = p_tenant_id;
    DELETE FROM public.tenant_subscriptions WHERE tenant_id = p_tenant_id;
    PERFORM set_config('isms.company_purge', '', true);

    -- Last email to the owner, queued before the company lets go of them.
    PERFORM public.fn_email_company(t, 'company_deleted', 'deleted', now());
    UPDATE public.tenants SET purged_at = now(), purged_owner = v_owner, owner_user_id = NULL, updated_at = now()
    WHERE id = p_tenant_id;
    PERFORM public.fn_platform_log(p_tenant_id, 'company_purged',
        jsonb_build_object('name', t.name, 'branches', cardinality(v_ids), 'sales', v_sales,
                           'reason', t.archive_reason));
    RETURN jsonb_build_object('tenant_id', p_tenant_id, 'branches', cardinality(v_ids), 'sales', v_sales);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_purge_company(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_purge_company(uuid) TO service_role;

-- One company failing never stops the others; the failure is logged for the platform admin.
CREATE OR REPLACE FUNCTION public.run_company_purges()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r record;
    n integer := 0;
    v_left integer;
    t public.tenants;
BEGIN
    -- Countdown emails: 7, 3 and 1 days before the delete date. An email problem never stops
    -- the purges below.
    FOR t IN SELECT * FROM public.tenants WHERE archived_at IS NOT NULL AND purged_at IS NULL LOOP
        v_left := (t.purge_after AT TIME ZONE 'Africa/Nairobi')::date - (now() AT TIME ZONE 'Africa/Nairobi')::date;
        IF v_left IN (7, 3, 1) THEN
            BEGIN
                PERFORM public.fn_email_company(t, 'company_deletion_reminder', 'reminder:' || v_left, now());
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'company reminder %: %', t.id, SQLERRM;
            END;
        END IF;
    END LOOP;
    FOR r IN SELECT id FROM public.tenants
             WHERE archived_at IS NOT NULL AND purged_at IS NULL AND purge_after <= now()
             ORDER BY purge_after LOOP
        BEGIN
            PERFORM public.fn_purge_company(r.id);
            n := n + 1;
        EXCEPTION WHEN OTHERS THEN
            PERFORM public.fn_platform_log(r.id, 'company_purge_failed', jsonb_build_object('error', SQLERRM));
        END;
    END LOOP;
    RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.run_company_purges() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_company_purges() TO service_role;

DO $do$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        PERFORM cron.schedule('purge-deleted-companies', '40 2 * * *', $job$SELECT public.run_company_purges()$job$);
    END IF;
END $do$;

-- ============================================================================================
-- 6. A deleted company's name is free again
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_tenant_name_unique()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_key text := public.fn_business_name_key(NEW.name);
BEGIN
    IF TG_OP = 'UPDATE' AND public.fn_business_name_key(OLD.name) = v_key THEN RETURN NEW; END IF;
    IF length(v_key) < 2 THEN
        RAISE EXCEPTION 'Please give the business a fuller name.';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('tenant_name:' || v_key));
    IF EXISTS (SELECT 1 FROM public.tenants t
               WHERE t.id <> NEW.id AND t.purged_at IS NULL AND public.fn_business_name_key(t.name) = v_key) THEN
        RAISE EXCEPTION 'A business with this name (or one very like it) is already registered. Please choose another name.';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.business_name_available(p_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT length(public.fn_business_name_key(p_name)) >= 2
       AND NOT EXISTS (SELECT 1 FROM public.tenants t
                       WHERE t.purged_at IS NULL
                         AND public.fn_business_name_key(t.name) = public.fn_business_name_key(p_name));
$$;

-- ============================================================================================
-- 7. Console lists: archived companies show their delete date; purged ones are gone.
-- ============================================================================================
DROP FUNCTION IF EXISTS public.platform_tenants();
CREATE FUNCTION public.platform_tenants()
RETURNS TABLE(tenant_id uuid, name text, owner_name text, owner_email text, plan text, plan_name text, status text,
              trial_ends_at timestamptz, period_end timestamptz, addons jsonb, branches integer, max_branches integer,
              staff integer, max_staff integer, created_at timestamptz, last_sale_at timestamptz,
              archived_at timestamptz, purge_after timestamptz, archive_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN QUERY
    SELECT t.id, t.name, u.name, u.email,
           r->>'plan', r->>'plan_name', r->>'status',
           (r->>'trial_ends_at')::timestamptz, (r->>'period_end')::timestamptz, r->'addons',
           (SELECT count(*)::integer FROM public.businesses b WHERE b.tenant_id = t.id AND b.deleted_at IS NULL),
           (r->>'max_branches')::integer,
           public.fn_tenant_staff_used(t.id), (r->>'max_staff')::integer,
           t.created_at,
           (SELECT max(tx.timestamp) FROM public.transactions tx JOIN public.businesses b ON b.id = tx.business_id
            WHERE b.tenant_id = t.id),
           t.archived_at, t.purge_after, t.archive_reason
    FROM public.tenants t
    LEFT JOIN public.users u ON u.id = t.owner_user_id
    CROSS JOIN LATERAL (SELECT public.fn_tenant_plan(t.id) AS r) x
    WHERE t.purged_at IS NULL
    ORDER BY t.created_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_tenants() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_tenants() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r jsonb;
BEGIN
    PERFORM public.fn_require_platform_admin();
    SELECT jsonb_build_object(
        'companies', count(*),
        'by_status', COALESCE(jsonb_object_agg(x.status, x.n) FILTER (WHERE x.status IS NOT NULL), '{}'::jsonb),
        'by_plan', (SELECT COALESCE(jsonb_object_agg(y.plan, y.n), '{}'::jsonb) FROM (
                        SELECT public.fn_tenant_plan(t.id)->>'plan' AS plan, count(*) AS n
                        FROM public.tenants t WHERE t.purged_at IS NULL GROUP BY 1) y),
        'trials_ending_7_days', (SELECT count(*) FROM public.tenant_subscriptions
                                 WHERE status = 'trial' AND trial_ends_at BETWEEN now() AND now() + interval '7 days'),
        'requests_waiting', (SELECT count(*) FROM public.signup_requests WHERE status = 'pending'),
        'ai_calls_today', (SELECT COALESCE(sum(calls), 0) FROM public.ai_usage WHERE day = public.fn_ai_today()),
        'ai_refused_today', (SELECT COALESCE(sum(refused), 0) FROM public.ai_usage WHERE day = public.fn_ai_today()),
        'branches', (SELECT count(*) FROM public.businesses WHERE deleted_at IS NULL),
        'active_7_days', (SELECT count(DISTINCT b.tenant_id) FROM public.transactions tx
                          JOIN public.businesses b ON b.id = tx.business_id
                          WHERE tx.timestamp > now() - interval '7 days'))
    INTO r
    FROM (SELECT public.fn_tenant_plan(t.id)->>'status' AS status, count(*) AS n
          FROM public.tenants t WHERE t.purged_at IS NULL GROUP BY 1) x;
    RETURN r;
END;
$$;
