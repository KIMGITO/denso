-- 20261231041_audit_log_clear
--
-- The Audit Log showed almost nothing but "Staff changed" (owner, 2026-12-13). Since 20261231028 logs the employees
-- table, every open app's "I'm online" beat (touch_my_presence, every 2 minutes) was logged as a change, and pushed
-- the real changes out of the 500 the screen loads. Now:
-- * being online, clocking in and the side effects of a sale on its customer (points, count, balances) are not logged;
--   the sale, shift and payment are records of their own;
-- * a PIN is never written to the log (UPDATE_PIN says it changed), and a worker's pay never is either;
-- * an added or removed record keeps a few facts (price, cost, amount, phone...) so the entry says something;
-- * expenses and the Roles screen's permissions are logged; a refund is named by its credit note number.
-- Nothing already in the log is changed or removed: it is append-only. The app leaves old beats out of the list.
-- Rollback: fn_audit_row_change as in 20261231028; drop trg_audit_row_change on expenses and trg_audit_role_permissions.

CREATE OR REPLACE FUNCTION public.fn_audit_row_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_ignore  TEXT[] := ARRAY['updated_at', 'created_at', 'version', 'sync_status', 'last_modified_by', 'stock', 'search_vector',
                              'last_seen_at', 'active_shift_id'];
    -- Worth saying about a record that was added or removed.
    v_facts   TEXT[] := ARRAY['price', 'cost', 'unit', 'category', 'phone', 'company', 'role', 'job_title', 'fee', 'value',
                              'amount', 'description', 'payment_method', 'total_amount', 'status', 'total', 'reason', 'customer_name'];
    v_old     JSONB := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) ELSE '{}'::JSONB END;
    v_new     JSONB := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) ELSE '{}'::JSONB END;
    v_row     JSONB := CASE WHEN TG_OP = 'DELETE' THEN v_old ELSE v_new END;
    v_changes JSONB := '{}'::JSONB;
    v_said    JSONB;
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

    IF TG_OP = 'INSERT' THEN
        -- Made by the database itself: a new shop's starting categories, a product's new category, a provider's fee.
        IF TG_TABLE_NAME IN ('product_categories', 'expense_categories', 'petty_cash_categories') AND pg_trigger_depth() > 1 THEN
            RETURN NEW;
        END IF;
        IF TG_TABLE_NAME = 'expenses' AND (v_new ->> 'provider_fee')::BOOLEAN THEN
            RETURN NEW;
        END IF;
    END IF;

    IF TG_TABLE_NAME = 'employees' THEN
        -- fn_employee_sensitive_audit says a PIN or role changed. The PIN itself is never kept here.
        v_ignore := v_ignore || ARRAY['pin', 'role'];
        v_old := v_old - 'pin';
        v_new := v_new - 'pin';
        v_row := v_row - 'pin';
    ELSIF TG_TABLE_NAME = 'customers' AND TG_OP = 'UPDATE' AND (v_old -> 'purchases_count') IS DISTINCT FROM (v_new -> 'purchases_count') THEN
        v_ignore := v_ignore || ARRAY['purchases_count', 'loyalty_points', 'tier', 'debt_balance', 'wallet_balance'];
    ELSIF TG_TABLE_NAME = 'expenses' AND (v_row ->> 'employee_id') IS NOT NULL THEN
        -- A worker's pay: the log has more readers than the pay does (as UPDATE_PAY).
        v_old := v_old - ARRAY['amount', 'description'];
        v_new := v_new - ARRAY['amount', 'description'];
        v_row := v_row - ARRAY['amount', 'description'];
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
    v_label := CASE TG_TABLE_NAME
        WHEN 'expenses' THEN v_row ->> 'category'
        WHEN 'credit_notes' THEN v_row ->> 'number'
        ELSE COALESCE(v_row ->> 'name', v_row ->> 'supplier_name', v_row ->> 'reference_number', v_row ->> 'id')
    END;
    IF v_action IN ('CREATE', 'DELETE') THEN
        SELECT jsonb_object_agg(f, v_row -> f) INTO v_said FROM unnest(v_facts) f
        WHERE COALESCE(v_row ->> f, '') <> '' AND (v_row ->> f) IS DISTINCT FROM v_label;
    END IF;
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
            || CASE WHEN v_said IS NOT NULL THEN jsonb_build_object('facts', v_said) ELSE '{}'::JSONB END
            || CASE WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('changes', v_changes) ELSE '{}'::JSONB END
            || CASE WHEN v_action = 'STATUS' THEN jsonb_build_object('status', v_new ->> 'status') ELSE '{}'::JSONB END
            -- A record removed for good keeps its last version, so it can be brought back (20261231028).
            || CASE WHEN TG_OP = 'DELETE' AND pg_column_size(v_row) < 32768 THEN jsonb_build_object('before', v_row) ELSE '{}'::JSONB END
            || CASE WHEN COALESCE(current_setting('isms.undo_of', true), '') <> ''
                    THEN jsonb_build_object('undo_of', current_setting('isms.undo_of', true)) ELSE '{}'::JSONB END
    );
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
ALTER FUNCTION public.fn_audit_row_change() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_audit_row_change ON public.expenses;
CREATE TRIGGER trg_audit_row_change AFTER INSERT OR DELETE OR UPDATE ON public.expenses
    FOR EACH ROW EXECUTE FUNCTION public.fn_audit_row_change();

-- The Roles screen saves a role by deleting its rows and inserting every permission again, so one entry is written
-- per save: what the role has now against what the last entry for that role said. The first has nothing to compare with.
CREATE OR REPLACE FUNCTION public.fn_audit_role_permissions()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    r         RECORD;
    v_now     JSONB;
    v_last    JSONB;
    v_added   JSONB;
    v_removed JSONB;
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NULL;  -- migrations and set-up, not a person
    END IF;
    FOR r IN SELECT DISTINCT n.business_id, n.role::text AS role FROM new_rows n LOOP
        SELECT COALESCE(jsonb_agg(p.permission ORDER BY p.permission), '[]'::jsonb) INTO v_now
        FROM public.role_permissions p WHERE p.business_id = r.business_id AND p.role::text = r.role AND p.granted;
        v_last := NULL;
        SELECT a.details -> 'granted' INTO v_last FROM public.audit_logs a
        WHERE a.business_id = r.business_id AND a.table_name = 'role_permissions' AND a.record_id = r.role
        ORDER BY a."timestamp" DESC, a.created_at DESC LIMIT 1;
        CONTINUE WHEN v_last = v_now;
        SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_added FROM jsonb_array_elements_text(v_now) x WHERE NOT v_last ? x;
        SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_removed FROM jsonb_array_elements_text(v_last) x WHERE NOT v_now ? x;
        INSERT INTO public.audit_logs (business_id, user_id, action, table_name, record_id, details)
        VALUES (r.business_id,
                (SELECT u.id FROM public.users u WHERE u.id = auth.uid() OR u.auth_user_id = auth.uid() LIMIT 1),
                'UPDATE_PERMISSIONS', 'role_permissions', r.role,
                jsonb_build_object('label', r.role,
                                   'by', CASE WHEN public.fn_is_support_in(r.business_id) THEN public.fn_support_label() ELSE public.fn_audit_actor_name() END,
                                   'granted', v_now)
                    || CASE WHEN v_last IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('added', v_added, 'removed', v_removed) END);
    END LOOP;
    RETURN NULL;
END;
$$;
ALTER FUNCTION public.fn_audit_role_permissions() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_audit_role_permissions() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_audit_role_permissions ON public.role_permissions;
CREATE TRIGGER trg_audit_role_permissions AFTER INSERT ON public.role_permissions
    REFERENCING NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION public.fn_audit_role_permissions();

-- The app-wide search lists log entries too: a worker's name found their old online beats first. Everything else in
-- global_search stays exactly as it is (the same way as 20261231021).
DO $do$
DECLARE
    v_def  TEXT := pg_get_functiondef((SELECT p.oid FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'global_search'));
    v_from TEXT := 'FROM public.audit_logs a';
BEGIN
    IF v_def LIKE '%last_seen_at%' THEN
        RETURN;
    END IF;
    IF (length(v_def) - length(replace(v_def, v_from, ''))) / length(v_from) <> 1 THEN
        RAISE EXCEPTION 'global_search no longer reads audit_logs the way this migration expects';
    END IF;
    EXECUTE regexp_replace(v_def, 'FROM public\.audit_logs a\s+WHERE a\.business_id = p_business_id',
        E'FROM public.audit_logs a\n            WHERE a.business_id = p_business_id\n              AND (a.details #> ''{changes,last_seen_at}'') IS NULL');
END;
$do$;
