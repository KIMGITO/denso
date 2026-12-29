-- 20261231075_restore_company_links
-- One company's records from a backup (scripts/db-backup.sh restore-company, 20261231028) no longer stop
-- on a link to a record that is gone (found 2026-12-29 against the live backup's schema):
--   customers.delivery_zone_id -> delivery_zones, products.preferred_supplier_id -> suppliers,
--   employees.active_shift_id -> shifts, customers.merged_into_id -> customers.
-- The tool now brings tables back parents first (zones and suppliers before customers and products).
-- Here, before comparing, every link of the backup's rows whose target exists neither on live nor among
-- the rows being brought back is emptied (all these links are ON DELETE SET NULL, so this is what live
-- itself would have done). The result says how many links were emptied. Changed rows are put back
-- before missing ones are added, so a row just added is never counted as put back too. Links to the branch/company and
-- protected columns (user_id) are untouched as before.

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
      AND (c.column_name IN ('id', 'business_id') OR NOT public.fn_undo_protected(c.column_name));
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

    v_cmp := (SELECT string_agg(format('b.%1$I IS DISTINCT FROM l.%1$I', x), ' OR ') FROM unnest(v_upd) x);
    EXECUTE format(
        'SELECT count(*) FILTER (WHERE l.id IS NULL), count(*) FILTER (WHERE l.id IS NOT NULL AND (%s))
         FROM pg_temp.restore_in b LEFT JOIN public.%I l ON l.id = b.id
         WHERE b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1)', v_cmp, p_table)
    INTO v_missing, v_changed USING p_tenant_id;
    IF p_apply THEN
        PERFORM set_config('isms.maintenance_bypass', 'on', true);
        EXECUTE format(
            'UPDATE public.%1$I l SET %2$s FROM pg_temp.restore_in b
             WHERE l.id = b.id AND l.business_id = b.business_id
               AND b.business_id IN (SELECT id FROM public.businesses WHERE tenant_id = $1) AND (%3$s)', p_table,
            (SELECT string_agg(format('%1$I = b.%1$I', x), ', ') FROM unnest(v_upd) x), v_cmp)
        USING p_tenant_id;
        GET DIAGNOSTICS v_up = ROW_COUNT;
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
REVOKE ALL ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backup_restore_company_merge(text, uuid, boolean) TO service_role;
