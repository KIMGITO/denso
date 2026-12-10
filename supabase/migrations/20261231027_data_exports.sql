-- 20261231027_data_exports
--
-- Everything a company has, in one ZIP (design: docs/superpowers/specs/2026-12-10-backup-maintenance-export-design.md).
-- The owner (permission export.data, which already existed) asks from Settings > Export data; the
-- export-company edge function builds the ZIP into the private bucket data-exports: one CSV per
-- record type (every table holding the company's rows, all time), a summary workbook, README and the
-- company's uploaded files. The person is emailed a link valid 7 days.
-- When a platform admin deletes a company (archived, purged 14 days later) one is built for the owner.
--
-- * data_exports                 one row per export; readable by people with export.data on its branch
-- * request_company_export       the owner asks (3 a day per company, one at a time)
-- * export_company_tables/files  what the function reads (service role only); secret tables left out
-- * data_export_claim / _finish  the function's queue
-- * run_data_exports()           every 5 minutes: wake the function when something waits
-- * email data_export_ready

-- ============================================================================================
-- 1. Table and bucket
-- ============================================================================================
CREATE TABLE IF NOT EXISTS public.data_exports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    requested_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    reason text NOT NULL DEFAULT 'owner' CHECK (reason IN ('owner', 'before_delete')),
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'building', 'ready', 'failed', 'expired')),
    path text,
    size_bytes bigint,
    tables_count integer,
    rows_count bigint,
    files_count integer,
    files_skipped integer,
    error text,
    attempts integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    ready_at timestamptz,
    expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS data_exports_tenant_idx ON public.data_exports (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS data_exports_queue_idx ON public.data_exports (created_at) WHERE status IN ('queued', 'building');

ALTER TABLE public.data_exports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS data_exports_read ON public.data_exports;
CREATE POLICY data_exports_read ON public.data_exports FOR SELECT TO authenticated
    USING (public.has_permission(business_id, 'export.data'));
REVOKE ALL ON public.data_exports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.data_exports TO authenticated;
GRANT ALL ON public.data_exports TO service_role;

-- Exports are reads: they keep working during a maintenance window.
CREATE OR REPLACE FUNCTION public.fn_maintenance_exempt_tables()
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
    SELECT ARRAY['daraja_callbacks', 'audit_logs', 'crash_reports', 'problem_reports',
                 'maintenance_windows', 'maintenance_settings', 'data_exports']
$$;

-- Found by grants_check (2026-12-10): email_template_drafts (20261231025) missed the read-only plan check.
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.email_template_drafts;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.email_template_drafts
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('data-exports', 'data-exports', false, 5368709120)
ON CONFLICT (id) DO NOTHING;
-- Files are <branch id>/<export id>.zip. Only people with export.data on that branch can open them.
DROP POLICY IF EXISTS "data-exports read" ON storage.objects;
CREATE POLICY "data-exports read" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'data-exports' AND public.fn_storage_folder_permission(split_part(name, '/', 1), VARIADIC ARRAY['export.data']));

-- ============================================================================================
-- 2. Asking
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_data_export_kick()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_url text;
    v_key text;
BEGIN
    IF to_regclass('vault.decrypted_secrets') IS NULL THEN
        RETURN;
    END IF;
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_url USING 'project_url';
    EXECUTE 'SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = $1' INTO v_key USING 'service_role_key';
    IF v_url IS NULL OR v_key IS NULL THEN
        RETURN;
    END IF;
    PERFORM net.http_post(
        url := rtrim(v_url, '/') || '/functions/v1/export-company',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key, 'apikey', v_key),
        body := '{"action":"drain"}'::jsonb,
        timeout_milliseconds := 5000);
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_data_export_kick: %', SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_company_export(p_business_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    v_id uuid;
    v_user uuid;
BEGIN
    IF NOT public.has_permission(p_business_id, 'export.data') THEN
        RAISE EXCEPTION 'Your role does not allow exporting all the data.' USING ERRCODE = '42501';
    END IF;
    SELECT b.tenant_id INTO v_tenant FROM public.businesses b WHERE b.id = p_business_id AND b.deleted_at IS NULL;
    IF v_tenant IS NULL THEN
        RAISE EXCEPTION 'Choose a branch first.';
    END IF;
    SELECT e.id INTO v_id FROM public.data_exports e
    WHERE e.tenant_id = v_tenant AND e.status IN ('queued', 'building') LIMIT 1;
    IF v_id IS NOT NULL THEN
        RETURN v_id;
    END IF;
    IF (SELECT count(*) FROM public.data_exports e WHERE e.tenant_id = v_tenant AND e.reason = 'owner'
          AND e.status <> 'failed' AND e.created_at > now() - interval '24 hours') >= 3 THEN
        RAISE EXCEPTION 'Your company has made 3 full exports today. The links in your email still work; try again tomorrow.';
    END IF;
    SELECT u.id INTO v_user FROM public.users u WHERE u.auth_user_id = auth.uid() OR u.id = auth.uid() LIMIT 1;
    INSERT INTO public.data_exports (tenant_id, business_id, requested_by, reason)
    VALUES (v_tenant, p_business_id, v_user, 'owner') RETURNING id INTO v_id;
    INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
    VALUES (p_business_id, v_user, 'EXPORT', 'data_exports', v_id::text,
            jsonb_build_object('label', 'Full data export', 'by', public.fn_audit_actor_name()));
    PERFORM public.fn_data_export_kick();
    RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.request_company_export(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_company_export(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.fn_data_export_kick() FROM PUBLIC, anon, authenticated;

-- A company set to be deleted gets one for its owner, sent with the link.
CREATE OR REPLACE FUNCTION public.fn_export_before_delete()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_biz uuid;
    v_owner uuid;
BEGIN
    IF NEW.archived_at IS NULL OR OLD.archived_at IS NOT NULL THEN
        RETURN NEW;
    END IF;
    SELECT b.id INTO v_biz FROM public.businesses b WHERE b.tenant_id = NEW.id ORDER BY b.deleted_at NULLS FIRST, b.created_at LIMIT 1;
    IF v_biz IS NULL THEN
        RETURN NEW;
    END IF;
    v_owner := NEW.owner_user_id;
    INSERT INTO public.data_exports (tenant_id, business_id, requested_by, reason)
    VALUES (NEW.id, v_biz, v_owner, 'before_delete');
    PERFORM public.fn_data_export_kick();
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_export_before_delete ON public.tenants;
CREATE TRIGGER trg_export_before_delete AFTER UPDATE OF archived_at ON public.tenants
    FOR EACH ROW EXECUTE FUNCTION public.fn_export_before_delete();

-- ============================================================================================
-- 3. What the function reads (service role only)
-- ============================================================================================
-- Every public table with business_id, minus tables that hold secrets or only plumbing.
CREATE OR REPLACE FUNCTION public.export_company_tables()
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(array_agg(t.table_name::text ORDER BY t.table_name), '{}')
    FROM information_schema.tables t
    WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema = 'public' AND c.table_name = t.table_name AND c.column_name = 'business_id')
      AND t.table_name !~ '(_secrets|_tokens|_oauth_states)$'
      AND t.table_name NOT IN ('integration_configurations', 'ai_settings', 'daraja_callbacks', 'data_exports',
                               'email_mailbox_settings', 'rate_limits', 'security_events');
$$;

-- Columns never written to a CSV (checked by name in the function too).
CREATE OR REPLACE FUNCTION public.export_secret_column_pattern()
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$ SELECT '(secret|password|passkey|token|api_key|apikey|private_key|pin_hash|^pin$|^otp|otp_|webhook_key|rider_key)' $$;

-- The company's uploaded files: every object whose first folder is one of its branches.
CREATE OR REPLACE FUNCTION public.export_company_files(p_tenant_id uuid)
RETURNS TABLE(bucket text, name text, size_bytes bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT o.bucket_id::text, o.name::text, COALESCE((o.metadata ->> 'size')::bigint, 0)
    FROM storage.objects o
    WHERE o.bucket_id IN ('business-files', 'business-logos', 'employee-avatars', 'expense-receipts', 'product-images', 'website-media')
      AND split_part(o.name, '/', 1) IN (SELECT b.id::text FROM public.businesses b WHERE b.tenant_id = p_tenant_id)
    ORDER BY o.bucket_id, o.name;
$$;

-- ============================================================================================
-- 4. The function's queue
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.data_export_claim()
RETURNS public.data_exports
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    r public.data_exports;
BEGIN
    -- A build that died (function timed out) is tried again, at most 3 times.
    UPDATE public.data_exports SET status = 'failed', error = 'Could not be built after 3 tries.'
    WHERE status = 'building' AND started_at < now() - interval '15 minutes' AND attempts >= 3;
    SELECT * INTO r FROM public.data_exports
    WHERE status = 'queued' OR (status = 'building' AND started_at < now() - interval '15 minutes')
    ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF r.id IS NULL THEN
        RETURN NULL;
    END IF;
    UPDATE public.data_exports SET status = 'building', started_at = now(), attempts = attempts + 1
    WHERE id = r.id RETURNING * INTO r;
    RETURN r;
END;
$$;

CREATE OR REPLACE FUNCTION public.data_export_finish(p_id uuid, p_ok boolean, p_path text, p_size bigint, p_tables integer,
    p_rows bigint, p_files integer, p_files_skipped integer, p_url text, p_error text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    e public.data_exports;
    t public.tenants;
    v_to record;
    v_expires timestamptz;
BEGIN
    SELECT * INTO e FROM public.data_exports WHERE id = p_id;
    IF e.id IS NULL THEN
        RETURN;
    END IF;
    SELECT * INTO t FROM public.tenants WHERE id = e.tenant_id;
    v_expires := GREATEST(now() + interval '7 days', COALESCE(CASE WHEN e.reason = 'before_delete' THEN t.purge_after END, now()));
    IF NOT p_ok THEN
        UPDATE public.data_exports SET status = 'failed', error = left(COALESCE(p_error, 'failed'), 500) WHERE id = p_id;
        RETURN;
    END IF;
    UPDATE public.data_exports
    SET status = 'ready', path = p_path, size_bytes = p_size, tables_count = p_tables, rows_count = p_rows,
        files_count = p_files, files_skipped = p_files_skipped, ready_at = now(), expires_at = v_expires, error = NULL
    WHERE id = p_id;
    SELECT * INTO v_to FROM public.fn_email_user(COALESCE(e.requested_by, t.owner_user_id));
    IF v_to.email IS NOT NULL THEN
        PERFORM public.fn_email_queue('data_export_ready', NULL, v_to.email, v_to.name,
            jsonb_build_object('platform', public.fn_email_platform(), 'company', t.name, 'url', p_url,
                'expiresAt', v_expires, 'deleteOn', CASE WHEN e.reason = 'before_delete' THEN t.purge_after END,
                'size', p_size, 'rows', p_rows, 'files', p_files),
            'export:' || p_id, COALESCE(e.requested_by, t.owner_user_id), NULL, 'data_export', p_id);
    END IF;
END;
$$;

-- Ready exports past their date: the function deletes the file, then this marks them.
CREATE OR REPLACE FUNCTION public.data_export_expired()
RETURNS TABLE(id uuid, path text)
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
    UPDATE public.data_exports e SET status = 'expired'
    WHERE e.status = 'ready' AND e.expires_at < now()
    RETURNING e.id, e.path;
$$;

CREATE OR REPLACE FUNCTION public.run_data_exports()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.data_exports
               WHERE status = 'queued' OR (status = 'building' AND started_at < now() - interval '15 minutes')
                  OR (status = 'ready' AND expires_at < now())) THEN
        PERFORM public.fn_data_export_kick();
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.export_company_tables(), public.export_company_files(uuid), public.data_export_claim(),
    public.data_export_finish(uuid, boolean, text, bigint, integer, bigint, integer, integer, text, text),
    public.data_export_expired(), public.run_data_exports(), public.fn_export_before_delete() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.export_company_tables(), public.export_company_files(uuid), public.data_export_claim(),
    public.data_export_finish(uuid, boolean, text, bigint, integer, bigint, integer, integer, text, text),
    public.data_export_expired(), public.run_data_exports(), public.export_secret_column_pattern() TO service_role;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('data-exports') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'data-exports');
        PERFORM cron.schedule('data-exports', '*/5 * * * *', 'SELECT public.run_data_exports()');
    END IF;
END;
$$;

-- ============================================================================================
-- 5. Email
-- ============================================================================================
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('data_export_ready', 'account', 'platform', 'account', 'Your data is ready', 'A link to download every record and file of the company, valid for a limited time.', 'A full export finishes (asked for by someone with Export data, or made when a company is set to be deleted).', 'The person who asked (the owner when the company is being deleted)', true, true, 'none', true, 0, 0, NULL, '{company,expires,size,delete_note}', 64)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- ============================================================================================
-- 6. One customer's own data (Data Protection Act request), next to Erase personal details
-- ============================================================================================
-- Everything that names the customer in this company's branches: the profile and every row of a
-- table with customer_id (sales with their items, payments, debts, invoices, points, messages...).
-- Secret columns are left out. Needs customers.export; logged.
CREATE OR REPLACE FUNCTION public.customer_data_export(p_customer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_biz uuid;
    v_out jsonb := '{}'::jsonb;
    v_rows jsonb;
    v_pattern text := public.export_secret_column_pattern();
    r record;
BEGIN
    SELECT c.business_id INTO v_biz FROM public.customers c WHERE c.id = p_customer_id;
    IF v_biz IS NULL OR NOT public.has_permission(v_biz, 'customers.export') THEN
        RAISE EXCEPTION 'Your role does not allow exporting customer data.' USING ERRCODE = '42501';
    END IF;
    FOR r IN
        SELECT c.table_name::text AS t
        FROM information_schema.columns c JOIN information_schema.tables tb USING (table_schema, table_name)
        WHERE c.table_schema = 'public' AND tb.table_type = 'BASE TABLE' AND c.column_name = 'customer_id'
          AND EXISTS (SELECT 1 FROM information_schema.columns c2
                      WHERE c2.table_schema = 'public' AND c2.table_name = c.table_name AND c2.column_name = 'business_id')
          AND c.table_name::text <> ALL (public.export_company_tables_excluded())
        ORDER BY 1
    LOOP
        EXECUTE format(
            'SELECT COALESCE(jsonb_agg((SELECT jsonb_object_agg(k, v) FROM jsonb_each(to_jsonb(x)) AS e(k, v) WHERE k !~* %L)), ''[]'')
             FROM public.%I x WHERE x.customer_id = $1 AND x.business_id = $2', v_pattern, r.t)
        INTO v_rows USING p_customer_id, v_biz;
        IF jsonb_array_length(v_rows) > 0 THEN
            v_out := v_out || jsonb_build_object(r.t, v_rows);
        END IF;
    END LOOP;
    SELECT COALESCE(jsonb_agg(to_jsonb(i)), '[]') INTO v_rows
    FROM public.transaction_items i JOIN public.transactions t ON t.id = i.transaction_id
    WHERE t.customer_id = p_customer_id AND t.business_id = v_biz;
    IF jsonb_array_length(v_rows) > 0 THEN
        v_out := v_out || jsonb_build_object('transaction_items', v_rows);
    END IF;
    INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
    VALUES (v_biz, (SELECT u.id FROM public.users u WHERE u.auth_user_id = auth.uid() LIMIT 1), 'EXPORT', 'customers',
            p_customer_id::text, jsonb_build_object('label', 'Customer data export', 'by', public.fn_audit_actor_name()));
    RETURN jsonb_build_object(
        'customer', (SELECT jsonb_object_agg(k, v) FROM jsonb_each((SELECT to_jsonb(c) FROM public.customers c WHERE c.id = p_customer_id)) AS e(k, v)
                     WHERE k !~* v_pattern),
        'records', v_out,
        'exported_at', now());
END;
$$;

-- Tables a customer export never reads (secrets, plumbing). Shared with export_company_tables' rules.
CREATE OR REPLACE FUNCTION public.export_company_tables_excluded()
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$ SELECT ARRAY['integration_configurations', 'ai_settings', 'daraja_callbacks', 'data_exports', 'email_mailbox_settings',
                   'rate_limits', 'security_events', 'email_threads'] $$;

REVOKE ALL ON FUNCTION public.customer_data_export(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_data_export(uuid) TO authenticated, service_role;
