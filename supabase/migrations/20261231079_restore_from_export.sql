-- 20261231079_restore_from_export
-- An owner brings back records from a full export ZIP (Settings > Export data > Bring back from a ZIP;
-- design docs/superpowers/specs/2026-12-29-restore-from-export-zip-design.md). The app reads csv/<table>.csv
-- from the ZIP and sends the rows here in batches.
-- * Only the kinds people edit (fn_undo_permissions): never sales, payments, purchases, stock, books, debts or
--   points (money rules: a ZIP is plain text anyone can edit). Never ids, branch, stock, balances, points, PINs,
--   roles (fn_undo_protected).
-- * Only rows of branches of the caller's company where the caller has export.data and the kind's edit
--   permission; the rest are counted, never written.
-- * Only the columns the file carries: a column left out of the export (secrets) or added since is left as it is.
-- * Missing rows are added back, changed rows put back; nothing is removed. Maintenance windows still block it
--   (no bypass), and the audit trigger logs every change as the caller, so each one can be undone.
-- The merge is now one helper, fn_restore_merge, shared with the backup tool's backup_restore_company_merge
-- (20261231075), which keeps its behaviour (every column, maintenance bypass, service role only).
-- Rollback: DROP FUNCTION public.restore_from_export(uuid, text, jsonb, boolean); then re-run the
--           backup_restore_company_merge body of 20261231075; DROP FUNCTION public.fn_restore_merge(text, uuid, boolean, text[], boolean);

CREATE OR REPLACE FUNCTION public.fn_restore_merge(p_table text, p_tenant_id uuid, p_apply boolean, p_cols text[], p_bypass boolean)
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
    v_cleared bigint := 0;
    v_n bigint;
    v_cmp text;
    fk record;
BEGIN
    IF public.fn_undo_permissions(p_table) IS NULL THEN
        RAISE EXCEPTION '% is not restored this way (money, stock or not a record people edit).', p_table;
    END IF;
    SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = p_table AND c.is_generated = 'NEVER'
      AND (c.column_name IN ('id', 'business_id')
           OR (NOT public.fn_undo_protected(c.column_name) AND (p_cols IS NULL OR c.column_name = ANY (p_cols))));
    SELECT array_agg(x) INTO v_upd FROM unnest(v_cols) x WHERE x NOT IN ('id', 'business_id');

    -- Links to records that are gone: empty them (single-column foreign keys of restored columns).
    FOR fk IN
        SELECT a.attname::text AS col, cf.relname::text AS ref_table, af.attname::text AS ref_col,
               (c.confrelid = c.conrelid) AS self_ref
        FROM pg_constraint c
        JOIN pg_class ct ON ct.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = ct.relnamespace AND n.nspname = 'public'
        JOIN pg_class cf ON cf.oid = c.confrelid
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = c.confkey[1]
        WHERE c.contype = 'f' AND ct.relname = p_table AND array_length(c.conkey, 1) = 1
          AND a.attname::text = ANY (v_upd)
    LOOP
        EXECUTE format(
            'UPDATE pg_temp.restore_in b SET %1$I = NULL
             WHERE b.%1$I IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM public.%2$I r WHERE r.%3$I = b.%1$I)'
            || CASE WHEN fk.self_ref THEN ' AND NOT EXISTS (SELECT 1 FROM pg_temp.restore_in s WHERE s.%3$I = b.%1$I)' ELSE '' END,
            fk.col, fk.ref_table, fk.ref_col);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_cleared := v_cleared + v_n;
    END LOOP;

    -- Nothing but id and branch: nothing can differ.
    v_cmp := COALESCE((SELECT string_agg(format('b.%1$I IS DISTINCT FROM l.%1$I', x), ' OR ') FROM unnest(v_upd) x), 'false');
    EXECUTE format(
        'SELECT count(*) FILTER (WHERE l.id IS NULL), count(*) FILTER (WHERE l.id IS NOT NULL AND (%s))
         FROM pg_temp.restore_in b LEFT JOIN public.%I l ON l.id = b.id
         WHERE b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1)', v_cmp, p_table)
    INTO v_missing, v_changed USING p_tenant_id;
    IF p_apply THEN
        IF p_bypass THEN
            PERFORM set_config('isms.maintenance_bypass', 'on', true);
        END IF;
        IF v_upd IS NOT NULL THEN
            EXECUTE format(
                'UPDATE public.%1$I l SET %2$s FROM pg_temp.restore_in b
                 WHERE l.id = b.id AND l.business_id = b.business_id
                   AND b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1) AND (%3$s)', p_table,
                (SELECT string_agg(format('%1$I = b.%1$I', x), ', ') FROM unnest(v_upd) x), v_cmp)
            USING p_tenant_id;
            GET DIAGNOSTICS v_up = ROW_COUNT;
        END IF;
        EXECUTE format(
            'INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM pg_temp.restore_in b
             WHERE b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1)
               AND NOT EXISTS (SELECT 1 FROM public.%1$I l WHERE l.id = b.id)', p_table,
            (SELECT string_agg(format('%I', x), ', ') FROM unnest(v_cols) x))
        USING p_tenant_id;
        GET DIAGNOSTICS v_ins = ROW_COUNT;
    END IF;
    RETURN jsonb_build_object('table', p_table, 'missing', v_missing, 'changed', v_changed,
                              'inserted', v_ins, 'updated', v_up, 'links_cleared', v_cleared);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_restore_merge(text, uuid, boolean, text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_restore_merge(text, uuid, boolean, text[], boolean) TO service_role;

-- The backup tool's merge, unchanged in what it does: every column, past maintenance.
CREATE OR REPLACE FUNCTION public.backup_restore_company_merge(p_table text, p_tenant_id uuid, p_apply boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql
SET search_path = ''
AS $$ SELECT public.fn_restore_merge(p_table, p_tenant_id, p_apply, NULL, true) $$;
REVOKE ALL ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) TO service_role;

-- Columns a file never sets, even where fn_undo_protected allows them: merges (only the duplicates screen),
-- erasure, account numbers, and stamps the app keeps itself (who/when, open shift, counters).
CREATE OR REPLACE FUNCTION public.fn_restore_skipped(p_column text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT p_column IN ('merged_into_id', 'erased_at', 'account_number', 'active_shift_id', 'last_seen_at',
                        'last_modified_by', 'created_by', 'created_by_name', 'updated_by_name', 'purchases_count',
                        'details_updated_by_supplier_at');
$$;

-- One batch of one kind from the export ZIP. Rows are objects of the CSV's text cells (column -> text).
-- Returns {table, missing, changed, inserted, updated, links_cleared, other_branch, erased, unknown_columns,
-- changed_columns}. Check (p_apply false) runs the real writes and rolls them back, so whatever Bring back
-- would refuse is found at Check. Runs as its owner, so the rules customer triggers apply only to signed-in
-- callers (merges, account numbers, tiers, removing) are applied here instead.
CREATE OR REPLACE FUNCTION public.restore_from_export(p_business_id uuid, p_table text, p_rows jsonb, p_apply boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_perms text[] := public.fn_undo_permissions(p_table);
    v_tenant uuid;
    v_allowed text[];
    v_keys text[];
    v_cols text[];
    v_unknown text[];
    v_rows jsonb;
    v_other bigint;
    v_moved bigint := 0;
    v_erased bigint := 0;
    v_cleared bigint := 0;
    v_n bigint;
    v_col record;
    v_bad record;
    v_badtext text;
    v_changed_cols jsonb := '{}';
    v_result jsonb;
    fk record;
BEGIN
    IF v_perms IS NULL THEN
        RAISE EXCEPTION '% is not restored this way (money, stock or not a record people edit).', p_table;
    END IF;
    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
        RAISE EXCEPTION 'The records must be a list.';
    END IF;
    IF jsonb_array_length(p_rows) > 1000 THEN
        RAISE EXCEPTION 'At most 1000 records at a time.';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) e WHERE jsonb_typeof(e) <> 'object') THEN
        RAISE EXCEPTION 'The records must be a list.';
    END IF;
    IF NOT public.has_permission(p_business_id, 'export.data') OR NOT public.has_permission(p_business_id, VARIADIC v_perms) THEN
        RAISE EXCEPTION 'Your role does not allow bringing back these records.' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) e
               WHERE COALESCE(e->>'id', '') = '' OR COALESCE(e->>'business_id', '') = '') THEN
        RAISE EXCEPTION '%: every record needs its id and business_id (the columns of the export).', p_table;
    END IF;
    SELECT e->>'id' INTO v_badtext FROM jsonb_array_elements(p_rows) e GROUP BY e->>'id' HAVING count(*) > 1 LIMIT 1;
    IF v_badtext IS NOT NULL THEN
        RAISE EXCEPTION '%: the same record is in the file twice (id %).', p_table, v_badtext;
    END IF;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;

    -- Branches of this company where the caller may do both.
    SELECT array_agg(b.id::text) INTO v_allowed
    FROM public.businesses b
    WHERE b.tenant_id = v_tenant
      AND public.has_permission(b.id, 'export.data') AND public.has_permission(b.id, VARIADIC v_perms);

    SELECT array_agg(DISTINCT k) INTO v_keys FROM jsonb_array_elements(p_rows) e, jsonb_object_keys(e) k;
    SELECT array_agg(c.column_name::text) INTO v_cols
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = p_table AND c.is_generated = 'NEVER'
      AND c.column_name = ANY (COALESCE(v_keys, '{}'));
    SELECT array_agg(k ORDER BY k) INTO v_unknown FROM unnest(COALESCE(v_keys, '{}')) k WHERE k <> ALL (COALESCE(v_cols, '{}'));
    v_cols := ARRAY(SELECT x FROM unnest(v_cols) x WHERE NOT public.fn_restore_skipped(x));
    -- A tier changes only with loyalty.adjust (fn_guard_customer_balances), in every branch written to.
    IF p_table = 'customers' AND NOT COALESCE((SELECT bool_and(public.has_permission(b::uuid, 'loyalty.adjust')) FROM unnest(v_allowed) b), false) THEN
        v_cols := array_remove(v_cols, 'tier');
    END IF;

    SELECT count(*) INTO v_other FROM jsonb_array_elements(p_rows) e
    WHERE e->>'business_id' <> ALL (COALESCE(v_allowed, '{}'));

    -- A file Excel has opened and saved: long numbers turned into 2.54711E+11, dates turned round.
    SELECT kv.key AS col, kv.value #>> '{}' AS val, c.data_type INTO v_bad
    FROM jsonb_array_elements(p_rows) e, jsonb_each(e) kv
    JOIN information_schema.columns c ON c.table_schema = 'public' AND c.table_name = p_table AND c.column_name = kv.key
    WHERE kv.key = ANY (v_cols) AND jsonb_typeof(kv.value) = 'string' AND kv.value <> '""'
      AND ((c.data_type IN ('text', 'character varying') AND (kv.value #>> '{}') ~ '^[0-9](\.[0-9]+)?[eE]\+[0-9]+$')
        OR ((c.data_type = 'date' OR c.data_type LIKE 'timestamp%') AND (kv.value #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'))
    LIMIT 1;
    IF v_bad.col IS NOT NULL THEN
        IF v_bad.data_type IN ('text', 'character varying') THEN
            RAISE EXCEPTION '%: % looks changed by Excel (%). Use the ZIP as it was downloaded.', p_table, v_bad.col, left(v_bad.val, 40);
        END IF;
        RAISE EXCEPTION '%: % has a date that isn''t written as 2026-01-31 (%). Use the ZIP as it was downloaded.', p_table, v_bad.col, left(v_bad.val, 40);
    END IF;

    -- CSV text to each column's type: an empty cell is null (or empty text where the column can't be null),
    -- JSON and lists from their JSON text, booleans in any case. The rest is cast by jsonb_populate_recordset.
    SELECT COALESCE(jsonb_agg(conv), '[]') INTO v_rows FROM (
        SELECT (SELECT COALESCE(jsonb_object_agg(kv.key,
                    CASE WHEN kv.value = '""'::jsonb AND c.is_nullable = 'NO' AND c.data_type IN ('text', 'character varying') THEN kv.value
                         WHEN kv.value = '""'::jsonb THEN 'null'::jsonb
                         WHEN jsonb_typeof(kv.value) = 'string' AND c.data_type IN ('json', 'jsonb', 'ARRAY')
                              AND (kv.value #>> '{}') ~ '^\s*[\[{]' THEN public.fn_try_jsonb(kv.value #>> '{}', kv.value)
                         WHEN jsonb_typeof(kv.value) = 'string' AND c.data_type = 'boolean' THEN to_jsonb(lower(kv.value #>> '{}'))
                         ELSE kv.value END), '{}')
                FROM jsonb_each(e) kv
                JOIN information_schema.columns c
                  ON c.table_schema = 'public' AND c.table_name = p_table AND c.column_name = kv.key) AS conv
        FROM jsonb_array_elements(p_rows) e
        WHERE e->>'business_id' = ANY (COALESCE(v_allowed, '{}'))
    ) s;

    IF to_regclass('pg_temp.restore_in') IS NOT NULL THEN DROP TABLE pg_temp.restore_in; END IF;
    EXECUTE format('CREATE TEMP TABLE restore_in (LIKE public.%I INCLUDING DEFAULTS) ON COMMIT DROP', p_table);
    -- A file may carry only some columns: the copy takes empty ones (the real table still checks its own rules).
    FOR v_col IN SELECT a.attname::text AS name FROM pg_attribute a
                 WHERE a.attrelid = 'pg_temp.restore_in'::regclass AND a.attnum > 0 AND a.attnotnull AND NOT a.attisdropped LOOP
        EXECUTE format('ALTER TABLE pg_temp.restore_in ALTER COLUMN %I DROP NOT NULL', v_col.name);
    END LOOP;
    BEGIN
        EXECUTE format('INSERT INTO pg_temp.restore_in SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1)', p_table)
        USING v_rows;
    EXCEPTION WHEN data_exception THEN
        -- Say which column and value: try each column alone.
        FOR v_col IN SELECT unnest(v_cols) AS name LOOP
            BEGIN
                EXECUTE format('SELECT count(*) FROM jsonb_populate_recordset(NULL::public.%I, (SELECT jsonb_agg(jsonb_build_object(%L, r->%L)) FROM jsonb_array_elements($1) r))',
                               p_table, v_col.name, v_col.name) USING v_rows;
            EXCEPTION WHEN data_exception THEN
                SELECT r->>v_col.name INTO v_badtext FROM jsonb_array_elements(v_rows) r
                WHERE NOT public.fn_casts_to(p_table, v_col.name, r->v_col.name) LIMIT 1;
                RAISE EXCEPTION '%: % has a value that can''t be read (%)', p_table, v_col.name, left(COALESCE(v_badtext, '?'), 60);
            END;
        END LOOP;
        RAISE;
    END;

    -- A record whose id lives under another branch or company is never compared or written: nothing about it is told.
    EXECUTE format('DELETE FROM pg_temp.restore_in b WHERE EXISTS (SELECT 1 FROM public.%I l WHERE l.id = b.id AND l.business_id <> b.business_id)', p_table);
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    -- An erased customer stays erased (erase_customer).
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = p_table AND column_name = 'erased_at') THEN
        EXECUTE format('DELETE FROM pg_temp.restore_in b WHERE EXISTS (SELECT 1 FROM public.%I l WHERE l.id = b.id AND l.erased_at IS NOT NULL)', p_table);
        GET DIAGNOSTICS v_erased = ROW_COUNT;
    END IF;
    -- The export writes empty text and no value alike: where the shop has empty text, an empty cell means that.
    FOR v_col IN SELECT c.column_name::text AS name FROM information_schema.columns c
                 WHERE c.table_schema = 'public' AND c.table_name = p_table AND c.is_nullable = 'YES'
                   AND c.data_type IN ('text', 'character varying') AND c.column_name = ANY (v_cols) LOOP
        EXECUTE format('UPDATE pg_temp.restore_in b SET %1$I = '''' FROM public.%2$I l WHERE l.id = b.id AND b.%1$I IS NULL AND l.%1$I = ''''', v_col.name, p_table);
    END LOOP;
    -- A file can bring a removed record back, never remove one; customers need customers.delete either way.
    IF 'deleted_at' = ANY (v_cols) THEN
        EXECUTE format('UPDATE pg_temp.restore_in b SET deleted_at = l.deleted_at FROM public.%I l
                        WHERE l.id = b.id AND (b.deleted_at IS NOT NULL OR (%L = ''customers'' AND NOT public.has_permission(b.business_id, ''customers.delete'')))',
                       p_table, p_table);
    END IF;
    -- Links only to records of this company (or of this file, for links within one kind).
    FOR fk IN
        SELECT a.attname::text AS col, cf.relname::text AS ref_table, af.attname::text AS ref_col, (c.confrelid = c.conrelid) AS self_ref
        FROM pg_constraint c
        JOIN pg_class ct ON ct.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = ct.relnamespace AND n.nspname = 'public'
        JOIN pg_class cf ON cf.oid = c.confrelid
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        JOIN pg_attribute af ON af.attrelid = c.confrelid AND af.attnum = c.confkey[1]
        WHERE c.contype = 'f' AND ct.relname = p_table AND array_length(c.conkey, 1) = 1
          AND a.attname::text = ANY (v_cols) AND a.attname::text <> 'business_id'
          AND EXISTS (SELECT 1 FROM pg_attribute x WHERE x.attrelid = c.confrelid AND x.attname = 'business_id' AND NOT x.attisdropped)
    LOOP
        EXECUTE format(
            'UPDATE pg_temp.restore_in b SET %1$I = NULL
             WHERE b.%1$I IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM public.%2$I r WHERE r.%3$I = b.%1$I
                               AND r.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1))'
            || CASE WHEN fk.self_ref THEN ' AND NOT EXISTS (SELECT 1 FROM pg_temp.restore_in s WHERE s.%3$I = b.%1$I)' ELSE '' END,
            fk.col, fk.ref_table, fk.ref_col) USING v_tenant;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_cleared := v_cleared + v_n;
    END LOOP;
    -- Which columns would change, and in how many records.
    FOR v_col IN SELECT x AS name FROM unnest(v_cols) x WHERE x NOT IN ('id', 'business_id') AND NOT public.fn_undo_protected(x) LOOP
        EXECUTE format('SELECT count(*) FROM pg_temp.restore_in b JOIN public.%1$I l ON l.id = b.id WHERE b.%2$I IS DISTINCT FROM l.%2$I', p_table, v_col.name)
        INTO v_n;
        IF v_n > 0 THEN v_changed_cols := v_changed_cols || jsonb_build_object(v_col.name, v_n); END IF;
    END LOOP;

    BEGIN
        v_result := public.fn_restore_merge(p_table, v_tenant, true, v_cols, false);
        IF NOT p_apply THEN
            RAISE EXCEPTION 'check only' USING ERRCODE = 'RS001';
        END IF;
    EXCEPTION
        WHEN SQLSTATE 'RS001' THEN
            v_result := v_result || '{"inserted": 0, "updated": 0}'::jsonb;
        WHEN integrity_constraint_violation THEN
            RAISE EXCEPTION '%: a record clashes with one already in the shop or breaks one of its rules (%)', p_table, SQLERRM;
    END;
    DROP TABLE pg_temp.restore_in;
    RETURN v_result || jsonb_build_object(
        'links_cleared', (v_result->>'links_cleared')::bigint + v_cleared,
        'other_branch', v_other + v_moved, 'erased', v_erased,
        'unknown_columns', to_jsonb(COALESCE(v_unknown, '{}')), 'changed_columns', v_changed_cols);
END;
$$;
REVOKE ALL ON FUNCTION public.restore_from_export(uuid, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_from_export(uuid, text, jsonb, boolean) TO authenticated, service_role;

-- JSON text to jsonb, or the fallback when it isn't JSON.
CREATE OR REPLACE FUNCTION public.fn_try_jsonb(p_text text, p_fallback jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
    RETURN p_text::jsonb;
EXCEPTION WHEN others THEN
    RETURN p_fallback;
END;
$$;

-- Whether one JSON value fits one column of a table (for the error message only).
CREATE OR REPLACE FUNCTION public.fn_casts_to(p_table text, p_column text, p_value jsonb)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    EXECUTE format('SELECT (jsonb_populate_record(NULL::public.%I, $1)).%I', p_table, p_column)
    USING jsonb_build_object(p_column, p_value);
    RETURN true;
EXCEPTION WHEN others THEN
    RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_try_jsonb(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_casts_to(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_try_jsonb(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_casts_to(text, text, jsonb) TO service_role;
