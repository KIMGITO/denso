-- Branches a worker can work in (owner, 2026-12-19). An owner (or anyone with staff.update) lets a
-- cashier, or any role, work in more branches of the same company. Each branch is its own
-- membership, so switching stays the one existing path (open_workspace) and the person never signs
-- out. The role in a new branch is the role they have where they are being edited. A person in
-- several branches of a company takes one team seat (fn_tenant_staff_used counts people).
--
--   get_member_branches(business, user)            the company's branches, ticked where they work
--   set_member_branches(business, user, branch[])  adds and removes branches to match the list

CREATE OR REPLACE FUNCTION public.get_member_branches(p_business_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_tenant uuid;
    v_here   public.business_memberships%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_permission(p_business_id, 'staff.view') THEN
        RAISE EXCEPTION 'You don''t have permission to see the team.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_here FROM public.business_memberships
    WHERE business_id = p_business_id AND user_id = p_user_id;
    IF v_here.id IS NULL OR v_here.role::text = 'Support' THEN
        RAISE EXCEPTION 'That team member was not found. They may have been removed.';
    END IF;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;

    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                   'business_id', b.id,
                   'name', b.name,
                   'here', b.id = p_business_id,
                   'works_here', COALESCE(bm.status = 'Active', false),
                   'role', bm.role::text,
                   -- The branch they are edited from, an owner's place and branches the caller can't
                   -- manage are shown but not changed here.
                   'can_change', b.id <> p_business_id
                       AND COALESCE(bm.role::text, '') NOT IN ('Owner', 'Support')
                       AND public.has_permission(b.id, 'staff.update'))
                   ORDER BY (b.id = p_business_id) DESC, b.name)
        FROM public.businesses b
        LEFT JOIN public.business_memberships bm ON bm.business_id = b.id AND bm.user_id = p_user_id
        WHERE b.deleted_at IS NULL
          AND (b.id = p_business_id OR (v_tenant IS NOT NULL AND b.tenant_id = v_tenant))
    ), '[]'::jsonb);
END;
$$;
ALTER FUNCTION public.get_member_branches(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_member_branches(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_member_branches(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_member_branches(p_business_id uuid, p_user_id uuid, p_branch_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_tenant uuid;
    v_here   public.business_memberships%ROWTYPE;
    v_wanted uuid[] := COALESCE(p_branch_ids, '{}'::uuid[]);
    b        record;
    v_had    public.business_memberships%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_permission(p_business_id, 'staff.update') THEN
        RAISE EXCEPTION 'You don''t have permission to change other workers.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_here FROM public.business_memberships
    WHERE business_id = p_business_id AND user_id = p_user_id;
    IF v_here.id IS NULL OR v_here.role::text = 'Support' THEN
        RAISE EXCEPTION 'That team member was not found. They may have been removed.';
    END IF;
    IF v_here.status <> 'Active' THEN
        RAISE EXCEPTION 'This person isn''t active here yet.';
    END IF;
    IF v_here.role::text = 'Owner' THEN
        RAISE EXCEPTION 'The owner already works in every branch.';
    END IF;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;
    IF v_tenant IS NULL THEN
        RAISE EXCEPTION 'This business has no other branches.';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(v_wanted) w(id)
               WHERE NOT EXISTS (SELECT 1 FROM public.businesses x
                                 WHERE x.id = w.id AND x.tenant_id = v_tenant AND x.deleted_at IS NULL)) THEN
        RAISE EXCEPTION 'That branch is not in this company.';
    END IF;

    FOR b IN
        SELECT x.id, x.name FROM public.businesses x
        WHERE x.tenant_id = v_tenant AND x.deleted_at IS NULL AND x.id <> p_business_id
        ORDER BY x.name
    LOOP
        SELECT * INTO v_had FROM public.business_memberships
        WHERE business_id = b.id AND user_id = p_user_id;

        IF b.id = ANY (v_wanted) THEN
            CONTINUE WHEN v_had.id IS NOT NULL AND v_had.status = 'Active';
            IF NOT public.has_permission(b.id, 'staff.update') THEN
                RAISE EXCEPTION 'You can''t add people to %.', b.name USING ERRCODE = '42501';
            END IF;
            IF public.fn_is_top_role(v_here.role::text) AND NOT public.is_owner_or_admin(b.id) THEN
                RAISE EXCEPTION 'Only the Owner or an Admin of % can add an Admin there.', b.name USING ERRCODE = '42501';
            END IF;
            INSERT INTO public.business_memberships (business_id, user_id, role, status)
            VALUES (b.id, p_user_id, v_here.role, 'Active')
            ON CONFLICT (business_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'Active';
            PERFORM public.fn_sync_employee(b.id, p_user_id);
        ELSIF v_had.id IS NOT NULL AND v_had.role::text NOT IN ('Owner', 'Support') THEN
            IF NOT public.has_permission(b.id, 'staff.update') THEN
                RAISE EXCEPTION 'You can''t remove people from %.', b.name USING ERRCODE = '42501';
            END IF;
            -- Removing closes their worker record there (trg_membership_close_employee); the
            -- admin guard still applies.
            DELETE FROM public.business_memberships WHERE id = v_had.id;
        END IF;
    END LOOP;

    RETURN public.get_member_branches(p_business_id, p_user_id);
END;
$$;
ALTER FUNCTION public.set_member_branches(uuid, uuid, uuid[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_member_branches(uuid, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_branches(uuid, uuid, uuid[]) TO authenticated, service_role;
