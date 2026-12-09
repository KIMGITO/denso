-- Team seats: everyone registered counts, the owner and riders included (platform admin, 2026-12-09).
-- A plan for 3 people leaves 2 seats once the owner has registered; each rider, cashier or manager
-- who joins (or is invited) takes one. A person in several branches of a company counts once.
-- Only the platform's own Support access is outside the count. The owner is never blocked by the
-- limit (a company always has its owner), but still takes a seat.

CREATE OR REPLACE FUNCTION public.fn_tenant_staff_used(p_tenant_id uuid, p_exclude_user uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT count(DISTINCT bm.user_id)::integer
    FROM public.business_memberships bm
    JOIN public.businesses b ON b.id = bm.business_id
    WHERE b.tenant_id = p_tenant_id AND b.deleted_at IS NULL
      AND bm.status = 'Active'
      AND bm.role::text <> 'Support'
      AND bm.user_id IS DISTINCT FROM p_exclude_user;
$$;
REVOKE ALL ON FUNCTION public.fn_tenant_staff_used(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_tenant_staff_pending(p_tenant_id uuid, p_exclude_invitation uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT count(DISTINCT lower(COALESCE(NULLIF(i.email, ''), NULLIF(i.phone, ''), i.id::text)))::integer
    FROM public.invitations i
    JOIN public.businesses b ON b.id = i.business_id
    WHERE b.tenant_id = p_tenant_id AND b.deleted_at IS NULL
      AND i.status = 'Pending' AND i.expires_at > now()
      AND i.role::text <> 'Support'
      AND i.id IS DISTINCT FROM p_exclude_invitation
      AND NOT EXISTS (
          SELECT 1 FROM public.business_memberships bm
          JOIN public.businesses b2 ON b2.id = bm.business_id
          JOIN public.users u ON u.id = bm.user_id
          WHERE b2.tenant_id = p_tenant_id AND bm.status = 'Active'
            AND bm.role::text <> 'Support'
            AND i.email IS NOT NULL AND lower(u.email) = lower(i.email));
$$;
REVOKE ALL ON FUNCTION public.fn_tenant_staff_pending(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_staff_limit_message(r jsonb)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT format('Your plan (%s) allows %s people on the team, the owner and riders included. Upgrade or remove someone first.',
                  r->>'plan_name', r->>'max_staff');
$$;

CREATE OR REPLACE FUNCTION public.fn_check_invitation_staff_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    r jsonb;
BEGIN
    IF COALESCE(current_setting('role', true), 'none') NOT IN ('anon', 'authenticated')
       OR NEW.status <> 'Pending' OR NEW.role::text IN ('Owner', 'Support') THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'Pending' AND OLD.role::text NOT IN ('Owner', 'Support') THEN
        RETURN NEW;  -- already holding a place
    END IF;
    -- Someone who may not invite is refused by row security, without learning the plan's limits.
    IF NOT public.has_permission(NEW.business_id, 'staff.invite') THEN
        RETURN NEW;
    END IF;
    v_tenant := public.fn_business_tenant(NEW.business_id);
    -- Someone already on the team of this company takes no new place.
    IF NEW.email IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.business_memberships bm
        JOIN public.businesses b ON b.id = bm.business_id
        JOIN public.users u ON u.id = bm.user_id
        WHERE b.tenant_id = v_tenant AND bm.status = 'Active'
          AND bm.role::text <> 'Support' AND lower(u.email) = lower(NEW.email)) THEN
        RETURN NEW;
    END IF;
    PERFORM 1 FROM public.tenant_subscriptions WHERE tenant_id = v_tenant FOR UPDATE;
    r := public.fn_tenant_plan(v_tenant);
    IF r IS NULL THEN
        RETURN NEW;
    END IF;
    IF public.fn_tenant_staff_used(v_tenant) + public.fn_tenant_staff_pending(v_tenant, NEW.id)
       >= (r->>'max_staff')::integer THEN
        RAISE EXCEPTION '%', public.fn_staff_limit_message(r) USING ERRCODE = '42501', HINT = 'plan_limit_staff';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_check_invitation_staff_limit() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_check_membership_staff_limit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    r jsonb;
BEGIN
    IF COALESCE(current_setting('role', true), 'none') NOT IN ('anon', 'authenticated')
       OR NEW.status <> 'Active' OR NEW.role::text IN ('Owner', 'Support') THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'Active' AND OLD.role::text <> 'Support' THEN
        RETURN NEW;  -- already counted
    END IF;
    v_tenant := public.fn_business_tenant(NEW.business_id);
    IF EXISTS (SELECT 1 FROM public.business_memberships bm
               JOIN public.businesses b ON b.id = bm.business_id
               WHERE b.tenant_id = v_tenant AND bm.user_id = NEW.user_id AND bm.id <> NEW.id
                 AND bm.status = 'Active' AND bm.role::text <> 'Support') THEN
        RETURN NEW;
    END IF;
    PERFORM 1 FROM public.tenant_subscriptions WHERE tenant_id = v_tenant FOR UPDATE;
    r := public.fn_tenant_plan(v_tenant);
    IF r IS NULL THEN
        RETURN NEW;
    END IF;
    IF public.fn_tenant_staff_used(v_tenant, NEW.user_id) >= (r->>'max_staff')::integer THEN
        RAISE EXCEPTION '%', public.fn_staff_limit_message(r) USING ERRCODE = '42501', HINT = 'plan_limit_staff';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_check_membership_staff_limit() FROM PUBLIC, anon, authenticated;
