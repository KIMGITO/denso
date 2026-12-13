-- 20261231053_payment_return.sql
-- Coming back from Paystack, and payment colours
-- (docs/superpowers/specs/2026-12-13-paystack-return-and-payment-colours-design.md).
--
-- 1. my_platform_attempt also returns the charge being paid, so the result sheet can say what was
--    paid for and offer the same charge again. Same check as before: its owner only.
-- 2. my_workspaces also says how each company stands with paying, to the company's owner only.
--    Everyone else gets null: staff have no need to see billing.
--
-- Rollback: re-run my_platform_attempt from 20261231032, my_workspaces from 20261220001 and
-- platform_home_stats from 20261204007.

CREATE OR REPLACE FUNCTION public.my_platform_attempt(p_reference text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_row jsonb; v_charge uuid;
BEGIN
    SELECT jsonb_build_object('status', k.status, 'amount', k.amount, 'channel', k.channel, 'url', k.paystack_url,
                              'created_at', k.created_at, 'expires_at', k.created_at + public.fn_platform_attempt_window(k.channel),
                              'charge_status', c.status, 'failure_reason', k.failure_reason), c.id
    INTO v_row, v_charge
    FROM public.platform_checkouts k JOIN public.platform_charges c ON c.id = k.charge_id WHERE k.reference = p_reference;
    IF v_row IS NULL OR NOT public.fn_platform_charge_owner_check(v_charge, auth.uid()) THEN
        RAISE EXCEPTION 'Unknown payment.';
    END IF;
    RETURN v_row || jsonb_build_object('charge', public.fn_platform_charge_view(v_charge));
END;
$$;
REVOKE ALL ON FUNCTION public.my_platform_attempt(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_platform_attempt(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_workspaces()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'platform_admin', public.is_platform_admin(auth.uid()),
        'workspaces', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'business_id', b.id, 'name', b.name, 'logo_url', NULLIF(b.logo_url, ''),
                       'tenant_id', b.tenant_id, 'company', t.name, 'role', m.role,
                       'job_title', e.job_title, 'support_until', m.support_until, 'joined_at', m.joined_at,
                       'billing', CASE WHEN public.fn_platform_is_owner(b.tenant_id) THEN (
                           SELECT jsonb_build_object('status', p->>'status', 'period_end', p->>'period_end')
                           FROM public.fn_tenant_plan(b.tenant_id) p WHERE p IS NOT NULL) END)
                   ORDER BY lower(COALESCE(t.name, b.name)), lower(b.name))
            FROM public.business_memberships m
            JOIN public.users u ON u.id = m.user_id
            JOIN public.businesses b ON b.id = m.business_id AND b.deleted_at IS NULL
            LEFT JOIN public.tenants t ON t.id = b.tenant_id
            LEFT JOIN public.employees e ON e.id = public.fn_employee_of(m.business_id, m.user_id)
            WHERE u.auth_user_id = auth.uid() AND m.status = 'Active'
              AND (m.support_until IS NULL OR m.support_until > now())), '[]'::jsonb));
$$;
ALTER FUNCTION public.my_workspaces() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.my_workspaces() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_workspaces() TO authenticated, service_role;

-- 3. Console Home's "Busiest companies" also says when each company is paid up to, so "Due soon" has the same colour there as everywhere else. Rewritten from the live definition,
--    so the rest of the function stays exactly as it is.
DO $$
DECLARE
    v_def text := pg_get_functiondef('public.platform_home_stats(integer)'::regprocedure);
    v_new text := replace(v_def, '''plan'', plan_name, ''status'', status,',
                                 '''plan'', plan_name, ''status'', status, ''period_end'', pl->>''period_end'',');
BEGIN
    IF v_new LIKE '%''period_end'', pl->>''period_end''%' AND v_new <> v_def THEN
        EXECUTE v_new;
    ELSIF v_def NOT LIKE '%''period_end'', pl->>''period_end''%' THEN
        RAISE EXCEPTION 'platform_home_stats: the busiest companies list was not found';
    END IF;
END;
$$;
