-- Finance profit counts stock lost or found (stock counts, damage write-offs), read from the books'
-- "Stock losses & count differences" account (system_key 'stock_loss'), so Finance > Summary and
-- Books > Profit & loss give the same net profit (money rule 2). Before this, a count that found
-- goods missing lowered profit in the books but not on the Summary.
-- Adds profit.stockLost (positive = lost, negative = found) and subtracts it from profit.net and
-- from each day's profit in daily.
CREATE OR REPLACE FUNCTION "public"."get_finance_report"("p_business_id" "uuid", "p_start" timestamp with time zone, "p_end" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v      JSONB;
    v_inc  NUMERIC := 0;
    v_cost NUMERIC := 0;
    v_lost NUMERIC := 0;
    v_cnt  INTEGER := 0;
    v_owed NUMERIC := 0;
    v_from DATE := (p_start AT TIME ZONE 'Africa/Nairobi')::DATE;
    v_to   DATE := (p_end AT TIME ZONE 'Africa/Nairobi')::DATE;
    v_daily JSONB;
BEGIN
    v := public.get_finance_report_till(p_business_id, p_start, p_end);

    WITH doc AS (
        SELECT l.entry_date AS d,
               SUM(CASE WHEN e.source_type IN ('sales_delivery', 'sales_invoice', 'credit_note')
                         AND a.type = 'income' THEN l.credit - l.debit ELSE 0 END) AS inc,
               SUM(CASE WHEN e.source_type IN ('sales_delivery', 'sales_invoice', 'credit_note')
                         AND a.system_key = 'cogs' THEN l.debit - l.credit ELSE 0 END) AS cost,
               SUM(CASE WHEN a.system_key = 'stock_loss' THEN l.debit - l.credit ELSE 0 END) AS lost
        FROM public.acc_lines l
        JOIN public.acc_entries e ON e.id = l.entry_id
        JOIN public.acc_accounts a ON a.id = l.account_id
        WHERE e.business_id = p_business_id
          AND (e.source_type IN ('sales_delivery', 'sales_invoice', 'credit_note') OR a.system_key = 'stock_loss')
          AND l.entry_date BETWEEN v_from AND v_to
        GROUP BY l.entry_date
    )
    SELECT COALESCE(SUM(inc), 0), COALESCE(SUM(cost), 0), COALESCE(SUM(lost), 0),
           COALESCE((SELECT jsonb_agg(
               CASE WHEN x.d IS NULL THEN dd ELSE dd || jsonb_build_object(
                   'sales', (dd->>'sales')::NUMERIC + x.inc,
                   'cost', (dd->>'cost')::NUMERIC + x.cost,
                   'stockLost', x.lost,
                   'profit', (dd->>'profit')::NUMERIC + x.inc - x.cost - x.lost) END
               ORDER BY dd->>'day')
             FROM jsonb_array_elements(v->'daily') dd
             LEFT JOIN doc x ON to_char(x.d, 'YYYY-MM-DD') = dd->>'day'), '[]'::JSONB)
    INTO v_inc, v_cost, v_lost, v_daily
    FROM doc;

    SELECT COUNT(*), COALESCE(SUM(GREATEST(0, balance)), 0)
    INTO v_cnt, v_owed
    FROM public.sales_invoices
    WHERE business_id = p_business_id AND status <> 'void'
      AND issue_date BETWEEN v_from AND v_to;

    RETURN v
        || jsonb_build_object(
            'daily', v_daily,
            'invoices', jsonb_build_object('count', v_cnt, 'income', v_inc, 'cost', v_cost, 'owed', v_owed),
            'profit', (v->'profit') || jsonb_build_object(
                'sales', (v->'profit'->>'sales')::NUMERIC + v_inc,
                'costOfGoods', (v->'profit'->>'costOfGoods')::NUMERIC + v_cost,
                'gross', (v->'profit'->>'gross')::NUMERIC + v_inc - v_cost,
                'stockLost', v_lost,
                'net', (v->'profit'->>'net')::NUMERIC + v_inc - v_cost - v_lost,
                'invoiced', v_inc));
END;
$$;

-- Stock lost (+) or found (-) per books entry, for Home's profit (src/features/home/metrics.ts).
-- Read from the same 'stock_loss' account as Finance and Books, so the three agree. Same access
-- as Home's other figures (get_business_dashboard_metrics).
CREATE OR REPLACE FUNCTION public.get_stock_losses(p_business_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    PERFORM public.assert_permission(p_business_id, 'home.view', 'reports.view');
    PERFORM public.assert_business_member(p_business_id);
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object('at', x.at, 'value', x.value) ORDER BY x.at DESC)
        FROM (
            SELECT e.created_at AS at, SUM(l.debit - l.credit) AS value
            FROM public.acc_lines l
            JOIN public.acc_entries e ON e.id = l.entry_id
            JOIN public.acc_accounts a ON a.id = l.account_id
            WHERE e.business_id = p_business_id AND a.system_key = 'stock_loss'
            GROUP BY e.id, e.created_at
            HAVING SUM(l.debit - l.credit) <> 0
            ORDER BY e.created_at DESC
            LIMIT 5000
        ) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.get_stock_losses(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_stock_losses(uuid) TO authenticated;
