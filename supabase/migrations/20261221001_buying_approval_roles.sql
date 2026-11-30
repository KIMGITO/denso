-- Buying approval limits: real roles only, and approval requests go to people who can approve (2026-11-30).
--
-- What was checked and stays:
--   * fn_purchase_guard: an order above the placer's role limit is saved as 'Awaiting approval'.
--   * approve_purchase / approve_stock_transfer: need purchases.approve AND an amount within the
--     approver's own role limit (fn_can_approve). Owner/Admin have no limit.
--   * fn_push_new_notification -> send-fcm pushes every notification to its recipients.
--
-- What was wrong, and is fixed here:
--   1. Settings offered limits for roles nobody can be given (Inventory Manager, Inventory Staff,
--      Sales Staff, Production Staff, Staff). Staff are only ever Owner, Admin, Manager, Cashier,
--      Rider or Supplier. Owner/Admin never need approval and a Supplier never buys for the shop,
--      so limits are for Manager, Cashier and Rider only (fn_limit_roles). Other rows are removed
--      and save_buying_settings refuses them.
--   2. "Purchase needs approval" went to everyone with purchases.approve, including the person who
--      placed it and approvers whose own limit is too small to approve it. It now goes, by name, to
--      each person who can approve that amount (fallback: all approvers, as before).
--   3. Transfer approval message showed KSh without 2 decimals (number rule).
--   4. The screen could not say who approves. buying_limit_roles lists each limit role (people,
--      can order, can approve) and every approver with their limit.

-- 1. The roles a limit can be set for, in one place.
CREATE OR REPLACE FUNCTION public.fn_limit_roles() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    AS $$ SELECT ARRAY['Manager', 'Cashier', 'Rider']::text[]; $$;
REVOKE ALL ON FUNCTION public.fn_limit_roles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_limit_roles() TO authenticated, service_role;

DELETE FROM public.purchase_approval_limits WHERE NOT (role = ANY (public.fn_limit_roles()));

-- Whether a role (not a person) has a permission in this branch: the branch's own setting,
-- else the role's default. Same rule as has_permission / fn_user_has_permission.
CREATE OR REPLACE FUNCTION public.fn_role_has_permission(p_business_id uuid, p_role text, p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
    SELECT CASE WHEN p_role IN ('Owner', 'Admin', 'Administrator') THEN TRUE ELSE COALESCE(
        (SELECT rp.granted FROM public.role_permissions rp
         WHERE rp.business_id = p_business_id AND rp.role::text = p_role AND rp.permission = p_permission),
        p_permission = ANY (COALESCE((SELECT d.permissions FROM public.role_default_permissions d WHERE d.role = p_role), '{}'))
    ) END;
$$;
REVOKE ALL ON FUNCTION public.fn_role_has_permission(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_role_has_permission(uuid, text, text) TO service_role;

-- 2. Save: only the limit roles.
CREATE OR REPLACE FUNCTION public.save_buying_settings(p_business_id uuid, p_tolerance_pct numeric, p_safety_days integer, p_limits jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_by TEXT := public.fn_my_display_name(p_business_id);
    v_el JSONB;
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    IF NOT public.is_owner_or_admin(p_business_id) THEN
        RAISE EXCEPTION 'Only the owner or an admin can set approval limits.';
    END IF;
    INSERT INTO public.buying_settings (business_id, bill_tolerance_pct, safety_days, updated_by, updated_at)
    VALUES (p_business_id, COALESCE(p_tolerance_pct, 2), COALESCE(p_safety_days, 3), v_by, NOW())
    ON CONFLICT (business_id) DO UPDATE
    SET bill_tolerance_pct = EXCLUDED.bill_tolerance_pct, safety_days = EXCLUDED.safety_days,
        updated_by = v_by, updated_at = NOW();

    DELETE FROM public.purchase_approval_limits WHERE business_id = p_business_id;
    FOR v_el IN SELECT * FROM jsonb_array_elements(COALESCE(p_limits, '[]'::JSONB)) LOOP
        CONTINUE WHEN NULLIF(v_el->>'max', '') IS NULL;
        IF NOT (COALESCE(v_el->>'role', '') = ANY (public.fn_limit_roles())) THEN
            RAISE EXCEPTION 'A limit can only be set for %.', array_to_string(public.fn_limit_roles(), ', ');
        END IF;
        IF (v_el->>'max')::NUMERIC < 0 THEN
            RAISE EXCEPTION 'A limit can''t be below zero.';
        END IF;
        INSERT INTO public.purchase_approval_limits (business_id, role, max_amount, updated_by)
        VALUES (p_business_id, v_el->>'role', round((v_el->>'max')::NUMERIC, 2), v_by)
        ON CONFLICT (business_id, role) DO UPDATE SET max_amount = EXCLUDED.max_amount, updated_by = v_by, updated_at = NOW();
    END LOOP;
END;
$$;

-- 3. Tell the people who can approve this amount, by name. Not the person who asked.
CREATE OR REPLACE FUNCTION public.fn_notify_approvers(p_business_id uuid, p_amount numeric, p_exclude_user uuid,
    p_title text, p_message text, p_target text, p_payload jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_user UUID;
    v_n    INTEGER := 0;
BEGIN
    FOR v_user IN
        SELECT m.user_id FROM public.business_memberships m
        WHERE m.business_id = p_business_id AND m.status = 'Active'
          AND m.user_id IS DISTINCT FROM p_exclude_user
          AND public.fn_user_has_permission(p_business_id, m.user_id, ARRAY['purchases.approve'])
          AND (public.fn_role_limit(p_business_id, m.role::text) IS NULL
               OR COALESCE(p_amount, 0) <= public.fn_role_limit(p_business_id, m.role::text))
    LOOP
        PERFORM public.fn_buying_notify(p_business_id, v_user, 'Purchase Approval', p_title, p_message, p_target, p_payload);
        v_n := v_n + 1;
    END LOOP;
    IF v_n = 0 THEN
        -- Nobody fits (should not happen: the owner has no limit). Tell every approver.
        PERFORM public.fn_buying_notify(p_business_id, NULL, 'Purchase Approval', p_title, p_message, p_target, p_payload);
    END IF;
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_notify_approvers(uuid, numeric, uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notify_approvers(uuid, numeric, uuid, text, text, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_purchase_notify() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    IF NEW.status = 'Awaiting approval' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
        PERFORM public.fn_notify_approvers(
            NEW.business_id, NEW.total_amount, NEW.requested_by_user_id, 'Purchase needs approval',
            public.fn_purchase_ref(NEW) || ' to ' || NEW.supplier_name || ' for KSh '
                || trim(to_char(NEW.total_amount, 'FM999,999,999,990.00')) || COALESCE(' from ' || NULLIF(NEW.created_by, ''), '')
                || ' is above their limit.',
            'buying', jsonb_build_object('purchaseId', NEW.id));
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_transfer_go(p_transfer_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
    v_t     public.stock_transfers%ROWTYPE;
    v_value NUMERIC;
    v_to    TEXT;
BEGIN
    SELECT * INTO v_t FROM public.stock_transfers WHERE id = p_transfer_id FOR UPDATE;
    v_value := public.fn_transfer_value(p_transfer_id);
    IF public.fn_needs_approval(v_t.from_business_id, v_value) THEN
        UPDATE public.stock_transfers SET status = 'awaiting_approval', updated_at = NOW() WHERE id = v_t.id;
        SELECT name INTO v_to FROM public.businesses WHERE id = v_t.to_business_id;
        PERFORM public.fn_notify_approvers(v_t.from_business_id, v_value, v_t.sent_by_user_id, 'Transfer needs approval',
            v_t.reference || ' to ' || v_to || ' is worth KSh ' || trim(to_char(v_value, 'FM999,999,999,990.00'))
                || ' at cost, above ' || COALESCE(v_t.sent_by_name, 'the sender') || '''s limit.',
            'stock-transfers', jsonb_build_object('transferId', v_t.id, 'reference', v_t.reference));
        RETURN jsonb_build_object('id', v_t.id, 'reference', v_t.reference, 'status', 'awaiting_approval', 'costValue', ROUND(v_value, 2));
    END IF;
    RETURN public.fn_transfer_dispatch(p_transfer_id);
END;
$$;

-- 4. Who the limits apply to, and who approves.
CREATE OR REPLACE FUNCTION public.buying_limit_roles(p_business_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
    PERFORM public.assert_business_member(p_business_id);
    PERFORM public.assert_permission(p_business_id, 'purchases.view', 'supplier_bills.manage', 'purchases.approve');
    RETURN jsonb_build_object(
        'roles', (SELECT jsonb_agg(jsonb_build_object(
                'role', r.role,
                'people', (SELECT count(*) FROM public.business_memberships m
                           WHERE m.business_id = p_business_id AND m.status = 'Active' AND m.role::text = r.role),
                'canOrder', public.fn_role_has_permission(p_business_id, r.role, 'purchases.create')
                         OR public.fn_role_has_permission(p_business_id, r.role, 'inventory.transfer_stock'),
                'canApprove', public.fn_role_has_permission(p_business_id, r.role, 'purchases.approve'),
                'max', public.fn_role_limit(p_business_id, r.role)
            ) ORDER BY r.ord)
            FROM unnest(public.fn_limit_roles()) WITH ORDINALITY AS r(role, ord)),
        'approvers', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'name', COALESCE(NULLIF(btrim(e.name), ''), u.name, 'Staff'),
                'role', m.role::text,
                'max', public.fn_role_limit(p_business_id, m.role::text)
            ) ORDER BY (public.fn_role_limit(p_business_id, m.role::text) IS NOT NULL), public.fn_role_limit(p_business_id, m.role::text) DESC, COALESCE(NULLIF(btrim(e.name), ''), u.name))
            FROM public.business_memberships m
            JOIN public.users u ON u.id = m.user_id
            LEFT JOIN LATERAL (SELECT e.name FROM public.employees e
                               WHERE e.business_id = p_business_id AND e.user_id = m.user_id LIMIT 1) e ON TRUE
            WHERE m.business_id = p_business_id AND m.status = 'Active'
              AND m.role::text NOT IN ('Supplier', 'Support')
              AND public.fn_user_has_permission(p_business_id, m.user_id, ARRAY['purchases.approve'])), '[]'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.buying_limit_roles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buying_limit_roles(uuid) TO authenticated, service_role;
