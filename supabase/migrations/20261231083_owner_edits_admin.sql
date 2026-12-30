-- 20261231083_owner_edits_admin
-- The Owner always has every permission. Admin keeps every permission until the Owner changes the
-- Admin role on the Roles screen; from then on Admin has exactly what is ticked (rows in
-- role_permissions for that business). Only the Owner may change Admin. Nobody changes Owner.
--
-- Areas whose policies call is_owner_or_admin() directly still let Admin in; those are the
-- owner-level areas (billing, company, roles) and are listed in the system document.

-- 1. Who has every permission -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_role_is_full(p_business_id uuid, p_role text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE
        WHEN p_role = 'Owner' THEN TRUE
        WHEN p_role IN ('Admin', 'Administrator') THEN NOT EXISTS (
            SELECT 1 FROM public.role_permissions rp
            WHERE rp.business_id = p_business_id AND rp.role::text = p_role)
        ELSE FALSE
    END;
$$;
REVOKE ALL ON FUNCTION public.fn_role_is_full(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_role_is_full(uuid, text) TO authenticated, service_role;

-- 2. The permission checks use it in place of the fixed Owner/Admin list ------------------------
DO $do$
DECLARE
    v_name TEXT;
    v_def  TEXT;
    v_from TEXT;
    v_to   TEXT;
BEGIN
    FOR v_name, v_from, v_to IN VALUES
        ('has_permission',
         'ELSIF v_role IN (''Owner'', ''Admin'', ''Administrator'') THEN',
         'ELSIF public.fn_role_is_full(p_business_id, v_role) THEN'),
        ('my_permissions',
         'IF v_role IN (''Owner'', ''Admin'', ''Administrator'') THEN',
         'IF public.fn_role_is_full(p_business_id, v_role) THEN'),
        ('fn_user_has_permission',
         'IF p_permissions IS NULL OR v_role IN (''Owner'', ''Admin'', ''Administrator'') THEN',
         'IF p_permissions IS NULL OR public.fn_role_is_full(p_business_id, v_role) THEN'),
        ('fn_role_has_permission',
         'CASE WHEN p_role IN (''Owner'', ''Admin'', ''Administrator'') THEN TRUE',
         'CASE WHEN public.fn_role_is_full(p_business_id, p_role) THEN TRUE')
    LOOP
        v_def := pg_get_functiondef((SELECT p.oid FROM pg_proc p
                                     WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_name));
        CONTINUE WHEN position('fn_role_is_full' IN v_def) > 0;
        IF (length(v_def) - length(replace(v_def, v_from, ''))) / length(v_from) <> 1 THEN
            RAISE EXCEPTION '% no longer checks Owner/Admin the way this migration expects', v_name;
        END IF;
        EXECUTE replace(v_def, v_from, v_to);
    END LOOP;
END;
$do$;

-- 3. Who may change a role --------------------------------------------------------------------
-- Owner: every role but Owner. Others with staff.roles (Admin included): roles below Admin, not their own.
CREATE OR REPLACE FUNCTION public.fn_can_edit_role_permissions(p_business_id UUID, p_role TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT p_role IS DISTINCT FROM 'Owner' AND (
        public.fn_my_role(p_business_id) = 'Owner'
        OR (public.has_permission(p_business_id, 'staff.roles')
            AND NOT public.fn_is_top_role(p_role)
            AND p_role IS DISTINCT FROM public.fn_my_role(p_business_id)));
$$;
REVOKE ALL ON FUNCTION public.fn_can_edit_role_permissions(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_can_edit_role_permissions(UUID, TEXT) TO authenticated;
