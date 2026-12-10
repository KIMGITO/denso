-- 20261231028_bring_back
--
-- Bring records back from the change history (design: docs/superpowers/specs/2026-12-10-backup-maintenance-export-design.md,
-- stage 4A). The audit trigger already keeps every changed field's old and new value; now:
-- * it also covers customers, staff, categories, delivery zones and recipes;
-- * a removed record keeps its full last version (details.before), so it can be brought back;
-- * undo_audit_change(audit id) puts the fields of one change back as they were, or brings back a
--   removed record, after checking the same permission as editing that record. It runs as a normal
--   update, so every other check and the log run too.
-- Never: sales, payments, purchases, stock, books, debts, points (money rules: remove and record again).
-- Never restored even inside allowed tables: ids, branch, stock, balances, points, PINs and roles.

-- ============================================================================================
-- 1. The trigger keeps the full row on delete, and covers more tables
-- ============================================================================================
-- As 20261204007 (support name and flag), plus 'before' on delete and 'undo_of'.
CREATE OR REPLACE FUNCTION public.fn_audit_row_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_ignore  TEXT[] := ARRAY['updated_at', 'created_at', 'version', 'sync_status', 'last_modified_by', 'stock', 'search_vector'];
    v_old     JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) ELSE '{}'::JSONB END;
    v_new     JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) ELSE '{}'::JSONB END;
    v_row     JSONB := CASE WHEN TG_OP = 'DELETE' THEN v_old ELSE v_new END;
    v_changes JSONB := '{}'::JSONB;
    v_key     TEXT;
    v_action  TEXT;
    v_label   TEXT;
    v_biz     UUID;
    v_support BOOLEAN;
BEGIN
    v_biz := (v_row ->> 'business_id')::UUID;
    IF NOT EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = v_biz) THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
            CONTINUE WHEN v_key = ANY(v_ignore);
            IF (v_old -> v_key) IS DISTINCT FROM (v_new -> v_key) THEN
                v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key));
            END IF;
        END LOOP;
        IF v_changes = '{}'::JSONB THEN
            RETURN NEW;
        END IF;
    END IF;

    v_action := CASE
        WHEN TG_OP = 'INSERT' THEN 'CREATE'
        WHEN TG_OP = 'DELETE' THEN 'DELETE'
        WHEN v_changes ? 'deleted_at' AND (v_new ->> 'deleted_at') IS NOT NULL THEN 'DELETE'
        WHEN v_changes ? 'deleted_at' THEN 'RESTORE'
        WHEN v_changes ? 'status' THEN 'STATUS'
        ELSE 'UPDATE'
    END;
    v_label := COALESCE(v_row ->> 'name', v_row ->> 'supplier_name', v_row ->> 'reference_number', v_row ->> 'id');
    v_support := public.fn_is_support_in(v_biz);

    INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
    VALUES (
        v_biz,
        (SELECT u.id FROM public.users u WHERE u.id = auth.uid() OR u.auth_user_id = auth.uid() LIMIT 1),
        v_action,
        TG_TABLE_NAME,
        v_row ->> 'id',
        jsonb_build_object('label', v_label,
                           'by', CASE WHEN v_support THEN public.fn_support_label() ELSE public.fn_audit_actor_name() END)
            || CASE WHEN v_support THEN jsonb_build_object('support', true) ELSE '{}'::JSONB END
            || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changes', v_changes) ELSE '{}'::JSONB END
            || CASE WHEN v_action = 'STATUS' THEN jsonb_build_object('status', v_new ->> 'status') ELSE '{}'::JSONB END
            -- A record removed for good keeps its last version, so it can be brought back (20261231028).
            || CASE WHEN TG_OP = 'DELETE' AND pg_column_size(v_old) < 32768 THEN jsonb_build_object('before', v_old) ELSE '{}'::JSONB END
            || CASE WHEN COALESCE(current_setting('isms.undo_of', true), '') <> ''
                    THEN jsonb_build_object('undo_of', current_setting('isms.undo_of', true)) ELSE '{}'::JSONB END
    );
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['customers', 'employees', 'product_categories', 'delivery_zones', 'expense_categories',
                             'petty_cash_categories', 'recipes'] LOOP
        IF to_regclass('public.' || t) IS NOT NULL THEN
            EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_row_change ON public.%I', t);
            EXECUTE format('CREATE TRIGGER trg_audit_row_change AFTER INSERT OR DELETE OR UPDATE ON public.%I
                            FOR EACH ROW EXECUTE FUNCTION public.fn_audit_row_change()', t);
        END IF;
    END LOOP;
END;
$$;

-- ============================================================================================
-- 2. What may be undone, and who may undo it
-- ============================================================================================
-- table -> the permissions that may edit it (any one is enough).
CREATE OR REPLACE FUNCTION public.fn_undo_permissions(p_table text)
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
    SELECT CASE p_table
        WHEN 'products' THEN ARRAY['products.update']
        WHEN 'product_categories' THEN ARRAY['products.manage_categories']
        WHEN 'suppliers' THEN ARRAY['suppliers.update', 'suppliers.manage']
        WHEN 'customers' THEN ARRAY['customers.update', 'customers.manage']
        WHEN 'employees' THEN ARRAY['staff.update']
        WHEN 'business_assets' THEN ARRAY['assets.manage']
        WHEN 'delivery_zones' THEN ARRAY['deliveries.delivery_zones', 'deliveries.manage']
        WHEN 'expense_categories' THEN ARRAY['expenses.manage']
        WHEN 'petty_cash_categories' THEN ARRAY['expenses.manage']
        WHEN 'recipes' THEN ARRAY['production.update', 'production.manage']
    END;
$$;

-- Columns never put back: who/where the record is, stock, balances and points (they move only through
-- their own records), and staff sign-in (PIN, role, account).
CREATE OR REPLACE FUNCTION public.fn_undo_protected(p_column text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
    SELECT p_column ~ '^(id|business_id|tenant_id|created_at|updated_at|version|search_vector|sync_status|stock|pin|role|user_id|auth_user_id|ref_no)$'
        OR p_column ~ '(balance|wallet|points|_total$|total_spent|debt)';
$$;

-- What undoing an entry would do, for the screen: {can, why, fields[]}.
CREATE OR REPLACE FUNCTION public.undo_audit_preview(p_audit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.audit_logs;
    v_perms text[];
    v_fields text[];
BEGIN
    SELECT * INTO a FROM public.audit_logs WHERE id = p_audit_id;
    IF a.id IS NULL THEN
        RETURN jsonb_build_object('can', false, 'why', 'Not found.');
    END IF;
    v_perms := public.fn_undo_permissions(a.table_name);
    IF v_perms IS NULL THEN
        RETURN jsonb_build_object('can', false, 'why', 'Sales, payments, purchases and stock can''t be undone here. Remove the record and record it again.');
    END IF;
    IF NOT public.has_permission(a.business_id, VARIADIC v_perms) THEN
        RETURN jsonb_build_object('can', false, 'why', 'Your role can''t edit this kind of record.');
    END IF;
    IF a.action = 'DELETE' AND a.details ? 'before' THEN
        RETURN jsonb_build_object('can', true, 'kind', 'bring_back', 'fields', '[]'::jsonb);
    END IF;
    IF a.action IN ('UPDATE', 'STATUS', 'DELETE', 'RESTORE') AND a.details ? 'changes' THEN
        SELECT array_agg(k ORDER BY k) INTO v_fields FROM jsonb_object_keys(a.details -> 'changes') k WHERE NOT public.fn_undo_protected(k);
        IF COALESCE(array_length(v_fields, 1), 0) = 0 THEN
            RETURN jsonb_build_object('can', false, 'why', 'Nothing in this change can be put back here.');
        END IF;
        RETURN jsonb_build_object('can', true, 'kind', 'undo', 'fields', to_jsonb(v_fields));
    END IF;
    RETURN jsonb_build_object('can', false, 'why', 'Only changes and removals can be undone.');
END;
$$;

-- ============================================================================================
-- 3. Undo
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.undo_audit_change(p_audit_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    a public.audit_logs;
    v_perms text[];
    v_cols text[];
    v_set text;
    v_vals jsonb := '{}'::jsonb;
    v_before jsonb;
    v_n integer;
    k text;
BEGIN
    SELECT * INTO a FROM public.audit_logs WHERE id = p_audit_id;
    IF a.id IS NULL THEN
        RAISE EXCEPTION 'That change was not found.';
    END IF;
    v_perms := public.fn_undo_permissions(a.table_name);
    IF v_perms IS NULL THEN
        RAISE EXCEPTION 'Sales, payments, purchases and stock can''t be undone here. Remove the record and record it again.';
    END IF;
    IF NOT public.has_permission(a.business_id, VARIADIC v_perms) THEN
        RAISE EXCEPTION 'Your role can''t edit this kind of record.' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('isms.undo_of', p_audit_id::text, true);

    -- Removed for good: put the last version back.
    IF a.action = 'DELETE' AND a.details ? 'before' THEN
        v_before := a.details -> 'before';
        EXECUTE format('SELECT count(*) FROM public.%I WHERE id::text = $1', a.table_name) INTO v_n USING a.record_id;
        IF v_n > 0 THEN
            RAISE EXCEPTION 'This record is already back.';
        END IF;
        SELECT array_agg(c.column_name::text) INTO v_cols FROM information_schema.columns c
        WHERE c.table_schema = 'public' AND c.table_name = a.table_name AND v_before ? c.column_name
          AND (c.column_name IN ('id', 'business_id') OR NOT public.fn_undo_protected(c.column_name))
          AND c.is_generated = 'NEVER';
        EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_record(NULL::public.%I, $1)',
                       a.table_name, (SELECT string_agg(format('%I', x), ', ') FROM unnest(v_cols) x),
                       (SELECT string_agg(format('%I', x), ', ') FROM unnest(v_cols) x), a.table_name)
        USING v_before;
        RETURN jsonb_build_object('done', 'brought_back', 'table', a.table_name, 'id', a.record_id);
    END IF;

    IF NOT (a.details ? 'changes') THEN
        RAISE EXCEPTION 'Only changes and removals can be undone.';
    END IF;
    FOR k IN SELECT jsonb_object_keys(a.details -> 'changes') LOOP
        CONTINUE WHEN public.fn_undo_protected(k);
        CONTINUE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns c
                                  WHERE c.table_schema = 'public' AND c.table_name = a.table_name AND c.column_name = k
                                    AND c.is_generated = 'NEVER');
        v_vals := v_vals || jsonb_build_object(k, a.details -> 'changes' -> k -> 'from');
    END LOOP;
    IF v_vals = '{}'::jsonb THEN
        RAISE EXCEPTION 'Nothing in this change can be put back here.';
    END IF;
    SELECT string_agg(format('%I = r.%I', x, x), ', ') INTO v_set FROM jsonb_object_keys(v_vals) x;
    EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I, $1) r WHERE t.id::text = $2 AND t.business_id = $3',
                   a.table_name, v_set, a.table_name)
    USING v_vals, a.record_id, a.business_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n = 0 THEN
        RAISE EXCEPTION 'This record no longer exists.';
    END IF;
    RETURN jsonb_build_object('done', 'undone', 'table', a.table_name, 'id', a.record_id, 'fields', (SELECT jsonb_agg(x) FROM jsonb_object_keys(v_vals) x));
END;
$$;

REVOKE ALL ON FUNCTION public.undo_audit_change(uuid), public.undo_audit_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_audit_change(uuid), public.undo_audit_preview(uuid) TO authenticated, service_role;

-- ============================================================================================
-- 4. From a backup, for one company (scripts/db-backup.sh restore-company; platform admin's computer)
-- ============================================================================================
-- The tool loads the backup's rows of one table into the temp table pg_temp.restore_in (same columns
-- as live), then calls this: rows of that company's branches only, missing ones inserted, changed
-- ones put back (protected columns untouched: ids, stock, balances, points, PINs, roles).
-- Only the tables Undo allows; never money or stock. Server only.
CREATE OR REPLACE FUNCTION public.backup_restore_company_merge(p_table text, p_tenant_id uuid, p_apply boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_cols text[];
    v_upd text[];
    v_missing bigint;
    v_changed bigint;
    v_ins bigint := 0;
    v_up bigint := 0;
    v_cmp text;
BEGIN
    IF public.fn_undo_permissions(p_table) IS NULL THEN
        RAISE EXCEPTION '% is not restored this way (money, stock or not a record people edit).', p_table;
    END IF;
    SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = p_table AND c.is_generated = 'NEVER'
      AND (c.column_name IN ('id', 'business_id') OR NOT public.fn_undo_protected(c.column_name));
    SELECT array_agg(x) INTO v_upd FROM unnest(v_cols) x WHERE x NOT IN ('id', 'business_id');
    v_cmp := (SELECT string_agg(format('b.%1$I IS DISTINCT FROM l.%1$I', x), ' OR ') FROM unnest(v_upd) x);
    EXECUTE format(
        'SELECT count(*) FILTER (WHERE l.id IS NULL), count(*) FILTER (WHERE l.id IS NOT NULL AND (%s))
         FROM pg_temp.restore_in b LEFT JOIN public.%I l ON l.id = b.id
         WHERE b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1)', v_cmp, p_table)
    INTO v_missing, v_changed USING p_tenant_id;
    IF p_apply THEN
        PERFORM set_config('isms.maintenance_bypass', 'on', true);
        EXECUTE format(
            'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM pg_temp.restore_in b
             WHERE b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1)
               AND NOT EXISTS (SELECT 1 FROM public.%1$I l WHERE l.id = b.id)', p_table,
            (SELECT string_agg(format('%I', x), ', ') FROM unnest(v_cols) x))
        USING p_tenant_id;
        GET DIAGNOSTICS v_ins = ROW_COUNT;
        EXECUTE format(
            'UPDATE public.%1$I l SET %2$s FROM pg_temp.restore_in b
             WHERE l.id = b.id AND l.business_id = b.business_id
               AND b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1) AND (%3$s)', p_table,
            (SELECT string_agg(format('%1$I = b.%1$I', x), ', ') FROM unnest(v_upd) x), v_cmp)
        USING p_tenant_id;
        GET DIAGNOSTICS v_up = ROW_COUNT;
    END IF;
    RETURN jsonb_build_object('table', p_table, 'missing', v_missing, 'changed', v_changed, 'inserted', v_ins, 'updated', v_up);
END;
$$;
REVOKE ALL ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) TO service_role;
