-- Workers, one login in many businesses, and switching between them (2026-11-30).
--
-- What already existed and stays:
--   users                 one row per sign-in account (the global identity, auth_user_id)
--   business_memberships  one row per person per branch, with that branch's role (unique pair)
--   employees             one row per person per branch: the business's own worker record
--   has_permission / get_user_business_ids look the role up per branch, so a role never
--   carries over from another business.
--
-- What was wrong, and is fixed here:
--   1. Editing a worker wrote the GLOBAL users row (update_team_member), and a trigger copied it
--      into every business's employee row: Business A renaming someone renamed them in B.
--      Now each business edits its own employees row. A person's own change of their account
--      name/phone/picture follows into a business only where that business hasn't changed it.
--   2. Accepting an invitation as an existing user overwrote their account name/phone with what
--      the inviting business typed, and an invitation for someone already in the business
--      silently changed their role there (an Owner could become a Cashier).
--   3. Removing someone left that business's employee row active (they still showed in rider
--      and staff pickers). It is now closed (kept for the records, money rule 4 / G-01).
--   4. No per-business employment details (number, title, department, status, schedule, pay)
--      and no field-level duplicate messages.
--   5. Switching business was a client-side id change. open_workspace() checks it on the server.
--
-- Nothing is deleted. Existing employee rows keep their values; new columns start empty.
-- Rollback: the new columns/table/functions can be dropped; the previous function bodies are in
-- 20261120001_schema.sql (update_team_member, fn_sync_employee, fn_user_sync_employees,
-- finish_invitation) and 20261219001_auth_codes.sql (use_code).

-- ============================================================================================
-- 1. The business's own worker record
-- ============================================================================================
ALTER TABLE public.employees
    ADD COLUMN IF NOT EXISTS employee_number   text,
    ADD COLUMN IF NOT EXISTS job_title         text,
    ADD COLUMN IF NOT EXISTS department        text,
    ADD COLUMN IF NOT EXISTS employment_status text NOT NULL DEFAULT 'Active',
    ADD COLUMN IF NOT EXISTS work_schedule     text,
    ADD COLUMN IF NOT EXISTS started_on        date,
    ADD COLUMN IF NOT EXISTS left_at           timestamptz;

ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employment_status_check;
ALTER TABLE public.employees ADD CONSTRAINT employees_employment_status_check
    CHECK (employment_status IN ('Active', 'On leave', 'Suspended', 'Left'));
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_detail_lengths_check;
ALTER TABLE public.employees ADD CONSTRAINT employees_detail_lengths_check
    CHECK (length(COALESCE(employee_number, '')) <= 30 AND length(COALESCE(job_title, '')) <= 80
           AND length(COALESCE(department, '')) <= 80 AND length(COALESCE(work_schedule, '')) <= 500);

COMMENT ON COLUMN public.employees.employee_number IS
    'The business''s own staff number. Unique among current workers of the branch (and checked across the company by save_team_member). Not global.';
COMMENT ON COLUMN public.employees.employment_status IS
    'Active, On leave, Suspended, Left. Left = removed from the branch (row kept for the records).';

-- Some people have two current employee rows in one branch (older data; nothing prevented it).
-- They are one person, so the rules below compare DIFFERENT people only (user_id <>), which a
-- unique index can't say: exclusion constraints (btree_gist) do. Error 23P01 names the rule.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

-- An employee number belongs to one current worker per branch.
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_business_employee_number_excl;
ALTER TABLE public.employees ADD CONSTRAINT employees_business_employee_number_excl
    EXCLUDE USING gist (business_id WITH =, (lower(btrim(employee_number))) WITH =, user_id WITH <>)
    WHERE (deleted_at IS NULL AND employee_number IS NOT NULL AND btrim(employee_number) <> '');

-- A phone number belongs to one current worker per branch. Two businesses may each have the
-- same person (or number); that is normal. Made only when today's data already obeys it, so the
-- migration never fails or changes anyone's record; save_team_member checks it either way.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.employees
        WHERE deleted_at IS NULL AND NULLIF(btrim(phone), '') IS NOT NULL
        GROUP BY business_id, phone HAVING count(DISTINCT user_id) > 1
    ) THEN
        ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_business_phone_excl;
        ALTER TABLE public.employees ADD CONSTRAINT employees_business_phone_excl
            EXCLUDE USING gist (business_id WITH =, phone WITH =, user_id WITH <>)
            WHERE (deleted_at IS NULL AND phone IS NOT NULL AND btrim(phone) <> '');
    ELSE
        RAISE NOTICE 'employees_business_phone_excl not made: some branch already has two current workers with one phone number.';
    END IF;
END;
$$;

-- The one record that stands for a person in a branch (the oldest current one), as
-- fn_sync_employee has always chosen it.
CREATE OR REPLACE FUNCTION public.fn_employee_of(p_business_id uuid, p_user_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT id FROM public.employees
    WHERE business_id = p_business_id AND user_id = p_user_id AND deleted_at IS NULL
    ORDER BY created_at, id
    LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_employee_of(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Pay is private: only people with staff.pay (Owner and Admin, or whoever the Roles screen
-- gives it to) see it. The rest of the team reads employees, so pay lives in its own table.
-- A salary is not a money movement; paying it is an expense (money rule 1).
CREATE TABLE IF NOT EXISTS public.employee_pay (
    employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    salary      numeric(14,2) CHECK (salary IS NULL OR salary >= 0),
    pay_period  text NOT NULL DEFAULT 'Monthly' CHECK (pay_period IN ('Hourly', 'Daily', 'Weekly', 'Monthly')),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    updated_by  text
);
CREATE INDEX IF NOT EXISTS idx_employee_pay_business ON public.employee_pay (business_id);
ALTER TABLE public.employee_pay ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_pay FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_pay TO authenticated;
GRANT ALL ON public.employee_pay TO service_role;
DROP POLICY IF EXISTS pol_employee_pay_select ON public.employee_pay;
CREATE POLICY pol_employee_pay_select ON public.employee_pay FOR SELECT
    USING (public.has_permission(business_id, 'staff.pay'));
-- Written only by save_team_member (no insert/update/delete grant).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.employee_pay;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.employee_pay
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- ============================================================================================
-- 2. Keeping the business's record and the account apart
-- ============================================================================================
-- Makes sure the person's employee row exists while they are an active member. A new row starts
-- from the account; an existing row only follows the membership (role, back after re-joining).
-- It never overwrites what the business wrote on its record.
CREATE OR REPLACE FUNCTION public.fn_sync_employee(p_business_id uuid, p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_user  public.users%ROWTYPE;
    v_role  public.employee_role;
    v_id    uuid;
    v_row   public.employees%ROWTYPE;
    v_phone text;
BEGIN
    SELECT * INTO v_user FROM public.users WHERE id = p_user_id;
    SELECT role INTO v_role FROM public.business_memberships
    WHERE business_id = p_business_id AND user_id = p_user_id AND status = 'Active';
    IF v_user.id IS NULL OR v_role IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_row FROM public.employees
    WHERE business_id = p_business_id AND user_id = p_user_id
    ORDER BY (deleted_at IS NULL) DESC, created_at, id
    LIMIT 1;

    IF v_row.id IS NULL THEN
        v_phone := NULLIF(btrim(COALESCE(v_user.phone, '')), '');
        -- Another current worker here has that number: start without it (never block a join).
        IF v_phone IS NOT NULL AND EXISTS (SELECT 1 FROM public.employees
                                           WHERE business_id = p_business_id AND phone = v_phone AND deleted_at IS NULL) THEN
            v_phone := NULL;
        END IF;
        v_id := CASE WHEN EXISTS (SELECT 1 FROM public.employees WHERE id = p_user_id)
                     THEN gen_random_uuid() ELSE p_user_id END;
        INSERT INTO public.employees (id, business_id, user_id, name, role, email, phone, avatar, assigned_branches)
        VALUES (v_id, p_business_id, p_user_id, COALESCE(NULLIF(btrim(v_user.name), ''), 'Team member'), v_role,
                v_user.email, v_phone, v_user.avatar, jsonb_build_array(p_business_id::text));
        RETURN v_id;
    END IF;

    v_phone := v_row.phone;
    IF v_row.deleted_at IS NOT NULL AND NULLIF(btrim(COALESCE(v_phone, '')), '') IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.employees WHERE business_id = p_business_id AND phone = v_phone
                   AND deleted_at IS NULL AND user_id IS DISTINCT FROM p_user_id) THEN
        v_phone := NULL;  -- back after leaving; someone else has the number now
    END IF;

    UPDATE public.employees
    SET role = v_role,
        email = v_user.email,              -- the sign-in email is the account's, not the business's
        phone = v_phone,
        deleted_at = NULL,
        left_at = NULL,
        employment_status = CASE WHEN employment_status = 'Left' THEN 'Active' ELSE employment_status END
    WHERE id = v_row.id
      AND (role, email, phone, deleted_at, employment_status) IS DISTINCT FROM
          (v_role, v_user.email, v_phone, NULL::timestamptz,
           CASE WHEN v_row.employment_status = 'Left' THEN 'Active' ELSE v_row.employment_status END);
    -- Any second current row of the same person follows the membership too.
    UPDATE public.employees
    SET role = v_role, email = v_user.email
    WHERE business_id = p_business_id AND user_id = p_user_id AND deleted_at IS NULL AND id <> v_row.id
      AND (role, email) IS DISTINCT FROM (v_role, v_user.email);
    RETURN v_row.id;
END;
$$;
ALTER FUNCTION public.fn_sync_employee(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_sync_employee(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sync_employee(uuid, uuid) TO service_role;

-- Someone changed their own account (My Profile, sign-up): their records follow only where the
-- business still shows the old value. A business that wrote its own name or number keeps it.
CREATE OR REPLACE FUNCTION public.fn_user_sync_employees()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    UPDATE public.employees e
    SET name = CASE WHEN e.name IS NOT DISTINCT FROM OLD.name AND NULLIF(btrim(NEW.name), '') IS NOT NULL
                    THEN NEW.name ELSE e.name END,
        phone = CASE WHEN e.phone IS NOT DISTINCT FROM OLD.phone
                      AND NOT EXISTS (SELECT 1 FROM public.employees o
                                      WHERE o.business_id = e.business_id AND o.user_id IS DISTINCT FROM e.user_id
                                        AND o.deleted_at IS NULL AND o.phone = NEW.phone)
                     THEN NEW.phone ELSE e.phone END,
        avatar = CASE WHEN e.avatar IS NOT DISTINCT FROM OLD.avatar THEN COALESCE(NEW.avatar, e.avatar) ELSE e.avatar END,
        email = NEW.email
    WHERE e.user_id = NEW.id AND e.deleted_at IS NULL
      AND ((e.name IS NOT DISTINCT FROM OLD.name AND NEW.name IS DISTINCT FROM OLD.name)
           OR (e.phone IS NOT DISTINCT FROM OLD.phone AND NEW.phone IS DISTINCT FROM OLD.phone)
           OR (e.avatar IS NOT DISTINCT FROM OLD.avatar AND NEW.avatar IS DISTINCT FROM OLD.avatar)
           OR e.email IS DISTINCT FROM NEW.email);
    RETURN NEW;
END;
$$;

-- Removed from a branch: the employee record is closed, never deleted (sales, shifts, rider
-- pay and the audit trail point at it). Re-joining opens it again (fn_sync_employee).
CREATE OR REPLACE FUNCTION public.fn_membership_close_employee()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    UPDATE public.employees
    SET deleted_at = now(), left_at = now(), employment_status = 'Left'
    WHERE business_id = OLD.business_id AND user_id = OLD.user_id AND deleted_at IS NULL;
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_membership_close_employee ON public.business_memberships;
CREATE TRIGGER trg_membership_close_employee AFTER DELETE ON public.business_memberships
    FOR EACH ROW EXECUTE FUNCTION public.fn_membership_close_employee();

-- Rows of people removed before this change are closed too (same rule, past cases).
UPDATE public.employees e
SET deleted_at = now(), left_at = now(), employment_status = 'Left'
WHERE e.deleted_at IS NULL AND e.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.business_memberships m
                  WHERE m.business_id = e.business_id AND m.user_id = e.user_id);

-- ============================================================================================
-- 3. Saving a worker: one call, every check, and which box was wrong
-- ============================================================================================
-- Errors carry HINT 'field:<name>' so the app can mark the box. A duplicate is SQLSTATE 23505.
CREATE OR REPLACE FUNCTION public.fn_field_error(p_field text, p_message text, p_code text DEFAULT 'P0001')
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION '%', p_message USING ERRCODE = p_code, HINT = 'field:' || p_field;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_field_error(text, text, text) FROM PUBLIC, anon, authenticated;

-- The worker as the app shows it: the business's record (+ pay for those allowed).
CREATE OR REPLACE FUNCTION public.fn_team_member_json(p_employee_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'employee_id', e.id, 'user_id', e.user_id, 'business_id', e.business_id,
        'name', e.name, 'email', e.email, 'phone', e.phone, 'avatar', e.avatar, 'role', m.role,
        'employee_number', e.employee_number, 'job_title', e.job_title, 'department', e.department,
        'employment_status', e.employment_status, 'work_schedule', e.work_schedule,
        'started_on', e.started_on, 'assigned_branches', e.assigned_branches,
        'updated_at', e.updated_at,
        'pay', CASE WHEN public.has_permission(e.business_id, 'staff.pay')
                    THEN (SELECT jsonb_build_object('salary', p.salary, 'pay_period', p.pay_period)
                          FROM public.employee_pay p WHERE p.employee_id = e.id)
               END)
    FROM public.employees e
    LEFT JOIN public.business_memberships m ON m.business_id = e.business_id AND m.user_id = e.user_id
    WHERE e.id = p_employee_id;
$$;
REVOKE ALL ON FUNCTION public.fn_team_member_json(uuid) FROM PUBLIC, anon, authenticated;

-- Only the keys present in p_profile change: name, phone, avatar, role, employee_number,
-- job_title, department, employment_status, work_schedule, started_on, salary, pay_period.
-- Someone may change their own name, phone and picture here; everything else needs staff.update
-- (role: staff.roles, pay: staff.pay). Returns the saved worker, so the app needs no reload.
CREATE OR REPLACE FUNCTION public.save_team_member(p_business_id uuid, p_user_id uuid, p_profile jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_me      uuid := public.fn_my_user_id();
    v_self    boolean;
    v_m       public.business_memberships%ROWTYPE;
    v_emp     public.employees%ROWTYPE;
    v_tenant  uuid;
    v_p       jsonb := COALESCE(p_profile, '{}'::jsonb);
    v_name    text;
    v_phone   text;
    v_num     text;
    v_status  text;
    v_started date;
    v_salary  numeric;
    v_period  text;
    v_role    public.employee_role;
    v_other   text;
    v_con     text;
    v_keys    text[];
BEGIN
    IF v_me IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.' USING ERRCODE = '42501';
    END IF;
    IF jsonb_typeof(v_p) <> 'object' THEN
        RAISE EXCEPTION 'Nothing to save.';
    END IF;
    v_self := p_user_id = v_me;

    -- Membership of the CALLER in this branch first: nobody learns anything about a branch
    -- they are not in (a changed business id gets the same answer as a wrong one).
    IF NOT (p_business_id = ANY (public.get_user_business_ids())) THEN
        RAISE EXCEPTION 'You are not in this business.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_m FROM public.business_memberships
    WHERE business_id = p_business_id AND user_id = p_user_id AND status = 'Active'
    FOR UPDATE;
    IF NOT FOUND OR v_m.role::text = 'Support' THEN
        RAISE EXCEPTION 'That team member was not found. They may have been removed.';
    END IF;

    v_keys := ARRAY(SELECT jsonb_object_keys(v_p));
    IF NOT v_self THEN
        IF NOT public.has_permission(p_business_id, 'staff.update') THEN
            RAISE EXCEPTION 'You don''t have permission to change other workers.' USING ERRCODE = '42501';
        END IF;
    ELSIF v_keys && ARRAY['employee_number', 'job_title', 'department', 'employment_status',
                          'work_schedule', 'started_on', 'salary', 'pay_period']
          AND NOT public.has_permission(p_business_id, 'staff.update') THEN
        RAISE EXCEPTION 'Your employment details are changed by the business.' USING ERRCODE = '42501';
    END IF;

    PERFORM public.fn_sync_employee(p_business_id, p_user_id);
    SELECT * INTO v_emp FROM public.employees
    WHERE id = public.fn_employee_of(p_business_id, p_user_id)
    FOR UPDATE;
    SELECT tenant_id INTO v_tenant FROM public.businesses WHERE id = p_business_id;

    -- Name
    IF v_p ? 'name' THEN
        v_name := NULLIF(btrim(COALESCE(v_p->>'name', '')), '');
        IF v_name IS NULL THEN PERFORM public.fn_field_error('name', 'Enter their name.'); END IF;
        IF length(v_name) > 120 THEN PERFORM public.fn_field_error('name', 'The name is too long (120 letters at most).'); END IF;
        v_emp.name := v_name;
    END IF;

    -- Phone: one current worker per number in the company. Other businesses don't matter.
    IF v_p ? 'phone' THEN
        v_phone := NULLIF(regexp_replace(COALESCE(v_p->>'phone', ''), '[\s()-]', '', 'g'), '');
        IF v_phone IS NOT NULL AND v_phone !~ '^\+[1-9][0-9]{6,14}$' THEN
            PERFORM public.fn_field_error('phone', 'Enter the phone number with its country code, e.g. +254712345678.');
        END IF;
        IF v_phone IS NOT NULL THEN
            SELECT e.name INTO v_other FROM public.employees e JOIN public.businesses b ON b.id = e.business_id
            WHERE e.phone = v_phone AND e.deleted_at IS NULL AND e.user_id IS DISTINCT FROM p_user_id
              AND (e.business_id = p_business_id OR (v_tenant IS NOT NULL AND b.tenant_id = v_tenant))
            LIMIT 1;
            IF v_other IS NOT NULL THEN
                PERFORM public.fn_field_error('phone', format('This phone number is already used by %s on your team.', v_other), '23505');
            END IF;
        END IF;
        v_emp.phone := v_phone;
    END IF;

    IF v_p ? 'avatar' AND NULLIF(v_p->>'avatar', '') IS NOT NULL THEN
        v_emp.avatar := v_p->>'avatar';
    END IF;

    -- Employment details (the business's own)
    IF v_p ? 'employee_number' THEN
        v_num := NULLIF(btrim(COALESCE(v_p->>'employee_number', '')), '');
        IF length(v_num) > 30 THEN PERFORM public.fn_field_error('employee_number', 'The employee number is too long (30 characters at most).'); END IF;
        IF v_num IS NOT NULL THEN
            SELECT e.name INTO v_other FROM public.employees e JOIN public.businesses b ON b.id = e.business_id
            WHERE lower(btrim(e.employee_number)) = lower(v_num) AND e.deleted_at IS NULL
              AND e.user_id IS DISTINCT FROM p_user_id
              AND (e.business_id = p_business_id OR (v_tenant IS NOT NULL AND b.tenant_id = v_tenant))
            LIMIT 1;
            IF v_other IS NOT NULL THEN
                PERFORM public.fn_field_error('employee_number', format('Employee number %s is already given to %s.', v_num, v_other), '23505');
            END IF;
        END IF;
        v_emp.employee_number := v_num;
    END IF;
    IF v_p ? 'job_title' THEN
        v_emp.job_title := NULLIF(btrim(COALESCE(v_p->>'job_title', '')), '');
        IF length(v_emp.job_title) > 80 THEN PERFORM public.fn_field_error('job_title', 'The job title is too long (80 letters at most).'); END IF;
    END IF;
    IF v_p ? 'department' THEN
        v_emp.department := NULLIF(btrim(COALESCE(v_p->>'department', '')), '');
        IF length(v_emp.department) > 80 THEN PERFORM public.fn_field_error('department', 'The department is too long (80 letters at most).'); END IF;
    END IF;
    IF v_p ? 'work_schedule' THEN
        v_emp.work_schedule := NULLIF(btrim(COALESCE(v_p->>'work_schedule', '')), '');
        IF length(v_emp.work_schedule) > 500 THEN PERFORM public.fn_field_error('work_schedule', 'The work schedule is too long (500 letters at most).'); END IF;
    END IF;
    IF v_p ? 'employment_status' THEN
        v_status := COALESCE(NULLIF(btrim(v_p->>'employment_status'), ''), 'Active');
        IF v_status NOT IN ('Active', 'On leave', 'Suspended') THEN
            PERFORM public.fn_field_error('employment_status',
                CASE WHEN v_status = 'Left' THEN 'To mark someone as left, remove them from the branch.'
                     ELSE 'Choose Active, On leave or Suspended.' END);
        END IF;
        v_emp.employment_status := v_status;
    END IF;
    IF v_p ? 'started_on' THEN
        BEGIN
            v_started := NULLIF(btrim(COALESCE(v_p->>'started_on', '')), '')::date;
        EXCEPTION WHEN others THEN
            PERFORM public.fn_field_error('started_on', 'Enter the start date as a date.');
        END;
        IF v_started > current_date + 366 THEN
            PERFORM public.fn_field_error('started_on', 'The start date is too far ahead.');
        END IF;
        v_emp.started_on := v_started;
    END IF;

    -- Role: the existing rules (not your own, never Owner, staff.roles; Admin needs Owner/Admin,
    -- enforced again by trg_membership_top_role_guard).
    IF v_p ? 'role' AND NULLIF(v_p->>'role', '') IS NOT NULL AND v_p->>'role' <> v_m.role::text THEN
        IF v_self THEN PERFORM public.fn_field_error('role', 'You can''t change your own role.', '42501'); END IF;
        IF v_m.role = 'Owner' OR v_p->>'role' = 'Owner' THEN
            PERFORM public.fn_field_error('role', 'The owner''s role can''t be changed here.', '42501');
        END IF;
        IF v_p->>'role' IN ('Support', 'Supplier') THEN
            PERFORM public.fn_field_error('role', 'Choose a staff role.');
        END IF;
        IF NOT public.has_permission(p_business_id, 'staff.roles') THEN
            PERFORM public.fn_field_error('role', 'You don''t have permission to change roles.', '42501');
        END IF;
        BEGIN
            v_role := (v_p->>'role')::public.employee_role;
        EXCEPTION WHEN invalid_text_representation THEN
            PERFORM public.fn_field_error('role', 'That role is not valid.');
        END;
        UPDATE public.business_memberships SET role = v_role WHERE id = v_m.id;
        v_emp.role := v_role;
    END IF;

    UPDATE public.employees
    SET name = v_emp.name, phone = v_emp.phone, avatar = v_emp.avatar, role = v_emp.role,
        employee_number = v_emp.employee_number, job_title = v_emp.job_title,
        department = v_emp.department, employment_status = v_emp.employment_status,
        work_schedule = v_emp.work_schedule, started_on = v_emp.started_on
    WHERE business_id = p_business_id AND user_id = p_user_id AND deleted_at IS NULL;  -- every current row of theirs

    -- Your own name, phone and picture are also your account's (your other businesses follow
    -- where they haven't written their own).
    IF v_self AND (v_p ? 'name' OR v_p ? 'phone' OR v_p ? 'avatar') THEN
        UPDATE public.users
        SET name = v_emp.name, phone = v_emp.phone, avatar = COALESCE(v_emp.avatar, avatar)
        WHERE id = v_me AND (name, phone, avatar) IS DISTINCT FROM (v_emp.name, v_emp.phone, COALESCE(v_emp.avatar, avatar));
    END IF;

    -- Pay
    IF v_p ? 'salary' OR v_p ? 'pay_period' THEN
        IF NOT public.has_permission(p_business_id, 'staff.pay') THEN
            PERFORM public.fn_field_error('salary', 'You don''t have permission to change pay.', '42501');
        END IF;
        BEGIN
            v_salary := NULLIF(btrim(COALESCE(v_p->>'salary', '')), '')::numeric;
        EXCEPTION WHEN others THEN
            PERFORM public.fn_field_error('salary', 'Enter the pay as an amount.');
        END;
        IF v_salary < 0 THEN PERFORM public.fn_field_error('salary', 'Pay can''t be below zero.'); END IF;
        IF v_salary >= 1e12 THEN PERFORM public.fn_field_error('salary', 'That amount is too large.'); END IF;
        v_period := COALESCE(NULLIF(v_p->>'pay_period', ''),
                             (SELECT pay_period FROM public.employee_pay WHERE employee_id = v_emp.id), 'Monthly');
        IF v_period NOT IN ('Hourly', 'Daily', 'Weekly', 'Monthly') THEN
            PERFORM public.fn_field_error('pay_period', 'Choose hourly, daily, weekly or monthly.');
        END IF;
        INSERT INTO public.employee_pay (employee_id, business_id, salary, pay_period, updated_at, updated_by)
        VALUES (v_emp.id, p_business_id, round(v_salary, 2), v_period, now(), public.fn_audit_actor_name())
        ON CONFLICT (employee_id) DO UPDATE
        SET salary = EXCLUDED.salary, pay_period = EXCLUDED.pay_period, updated_at = now(), updated_by = EXCLUDED.updated_by
        WHERE (employee_pay.salary, employee_pay.pay_period) IS DISTINCT FROM (EXCLUDED.salary, EXCLUDED.pay_period);
        IF FOUND THEN
            -- The trail says pay changed, never the amount (the audit log has more readers).
            INSERT INTO public.audit_logs (business_id, employee_id, action, table_name, record_id, details)
            VALUES (p_business_id, v_emp.id, 'UPDATE_PAY', 'employees', v_emp.id::text,
                    jsonb_build_object('label', v_emp.name, 'employee_name', v_emp.name, 'by', public.fn_audit_actor_name()));
        END IF;
    END IF;

    RETURN public.fn_team_member_json(v_emp.id);
EXCEPTION
    -- Two people saving at once: the index refuses the second, still with the box named.
    WHEN unique_violation OR exclusion_violation THEN
        GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
        IF v_con = 'employees_business_employee_number_excl' THEN
            RAISE EXCEPTION 'That employee number is already given to someone else.' USING ERRCODE = '23505', HINT = 'field:employee_number';
        ELSIF v_con = 'employees_business_phone_excl' THEN
            RAISE EXCEPTION 'This phone number is already used by someone on your team.' USING ERRCODE = '23505', HINT = 'field:phone';
        END IF;
        RAISE;
END;
$$;
ALTER FUNCTION public.save_team_member(uuid, uuid, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.save_team_member(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_team_member(uuid, uuid, jsonb) TO authenticated, service_role;

-- Older apps: same rules, through save_team_member (no longer writes the account for others).
CREATE OR REPLACE FUNCTION public.update_team_member(p_business_id uuid, p_user_id uuid, p_name text, p_phone text,
                                                     p_avatar text DEFAULT NULL, p_role text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    PERFORM public.save_team_member(p_business_id, p_user_id,
        jsonb_strip_nulls(jsonb_build_object('name', p_name, 'phone', COALESCE(p_phone, ''),
                                             'avatar', p_avatar, 'role', p_role)));
END;
$$;

-- The team of one branch for the Workers screen in one call (was 3 sequential queries over the
-- account rows). Support visitors are not on the team.
CREATE OR REPLACE FUNCTION public.get_team(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NOT (p_business_id = ANY (public.get_user_business_ids())) THEN
        RAISE EXCEPTION 'You are not in this business.' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(public.fn_team_member_json(e.id) || jsonb_build_object('membership_id', m.id, 'joined_at', m.joined_at)
                         ORDER BY lower(e.name))
        FROM public.business_memberships m
        JOIN public.employees e ON e.id = public.fn_employee_of(m.business_id, m.user_id)
        WHERE m.business_id = p_business_id AND m.status = 'Active' AND m.role::text <> 'Support'
    ), '[]'::jsonb);
END;
$$;
ALTER FUNCTION public.get_team(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team(uuid) TO authenticated, service_role;

-- Active members that have no employee row yet get one now, so get_team lists everyone.
SELECT public.fn_sync_employee(m.business_id, m.user_id)
FROM public.business_memberships m
WHERE m.status = 'Active' AND m.role::text <> 'Support'
  AND NOT EXISTS (SELECT 1 FROM public.employees e
                  WHERE e.business_id = m.business_id AND e.user_id = m.user_id AND e.deleted_at IS NULL);

-- ============================================================================================
-- 4. Invitations: an existing account joins without being changed
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.finish_invitation(p_invite_id uuid, p_auth_user_id uuid, p_name text, p_phone text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_invite  public.invitations%ROWTYPE;
    v_user_id uuid;
    v_shop    text;
    v_name    text;
    v_emp     uuid;
    v_phone   text;
BEGIN
    SELECT * INTO v_invite FROM public.invitations WHERE id = p_invite_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF NOT public.account_email_verified(p_auth_user_id)
       OR NOT EXISTS (SELECT 1 FROM auth.users
                      WHERE id = p_auth_user_id AND lower(btrim(email)) = lower(btrim(v_invite.email))) THEN
        RAISE EXCEPTION 'Please verify your email before joining.';
    END IF;

    SELECT name INTO v_shop FROM public.businesses WHERE id = v_invite.business_id;
    v_name := NULLIF(btrim(COALESCE(p_name, '')), '');
    IF v_name IS NULL OR v_name = btrim(v_shop) THEN
        v_name := COALESCE(NULLIF(btrim(v_invite.name), ''), v_name, 'Team member');
    END IF;

    SELECT id INTO v_user_id FROM public.users WHERE auth_user_id = p_auth_user_id;
    IF v_user_id IS NULL THEN
        -- A new account: its profile starts from what they typed (else the invitation).
        INSERT INTO public.users (id, auth_user_id, name, email, phone, is_verified)
        VALUES (p_auth_user_id, p_auth_user_id, v_name, v_invite.email,
                NULLIF(btrim(COALESCE(p_phone, '')), ''), FALSE)
        RETURNING id INTO v_user_id;
    END IF;
    -- An existing account is left as it is: joining another business never renames anyone.

    IF v_invite.supplier_id IS NOT NULL THEN
        INSERT INTO public.supplier_accounts (business_id, supplier_id, user_id, status, invited_by)
        VALUES (v_invite.business_id, v_invite.supplier_id, v_user_id, 'active',
                (SELECT u.name FROM public.users u WHERE u.id = v_invite.invited_by))
        ON CONFLICT (supplier_id, user_id) DO UPDATE SET status = 'active', removed_at = NULL, removed_by = NULL;
        DELETE FROM public.invitations WHERE id = v_invite.id;
        RETURN;
    END IF;

    -- Already in this business: the invitation is used up and nothing changes (their role stays).
    IF EXISTS (SELECT 1 FROM public.business_memberships
               WHERE business_id = v_invite.business_id AND user_id = v_user_id AND status = 'Active') THEN
        DELETE FROM public.invitations WHERE id = v_invite.id;
        RETURN;
    END IF;

    INSERT INTO public.business_memberships (business_id, user_id, role, status)
    VALUES (v_invite.business_id, v_user_id, v_invite.role, 'Active')
    ON CONFLICT (business_id, user_id) DO UPDATE SET role = v_invite.role, status = 'Active';
    v_emp := public.fn_sync_employee(v_invite.business_id, v_user_id);

    -- The business's record: no phone on the account -> the one the inviter wrote (if free).
    v_phone := NULLIF(btrim(COALESCE(v_invite.phone, '')), '');
    IF v_emp IS NOT NULL AND v_phone IS NOT NULL THEN
        UPDATE public.employees e SET phone = v_phone
        WHERE e.id = v_emp AND NULLIF(btrim(COALESCE(e.phone, '')), '') IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.employees o WHERE o.business_id = e.business_id
                          AND o.user_id IS DISTINCT FROM e.user_id AND o.deleted_at IS NULL AND o.phone = v_phone);
    END IF;

    DELETE FROM public.invitations WHERE id = v_invite.id;
END;
$$;
ALTER FUNCTION public.finish_invitation(uuid, uuid, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.finish_invitation(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_invitation(uuid, uuid, text, text) TO service_role;

-- use_code (20261219001) with one change: someone already in the business is told so
-- (status already_member) instead of "joined", and the invitation is used up.
CREATE OR REPLACE FUNCTION public.use_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_clean text := public.fn_code_clean(p_code);
    v_email text;
    v_user public.users;
    i public.invitations;
    c public.business_join_codes;
    v_biz text;
    v_req uuid;
    v_role text;
BEGIN
    IF v_uid IS NULL OR NOT public.account_email_verified(v_uid) THEN
        RAISE EXCEPTION 'Please verify your email first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.check_rate_limit('join_code:' || v_uid::text, 10, 900)
       OR NOT public.check_rate_limit('join_code_ip:' || public.request_ip(), 30, 900) THEN
        RAISE EXCEPTION 'Too many tries. Please wait 15 minutes and try again.';
    END IF;

    SELECT lower(btrim(email)) INTO v_email FROM auth.users WHERE id = v_uid;
    SELECT * INTO v_user FROM public.users WHERE auth_user_id = v_uid;

    -- A personal invitation
    SELECT * INTO i FROM public.invitations
    WHERE invitation_token = public.fn_code_hash(v_clean) AND status = 'Pending' AND expires_at > now()
    FOR UPDATE;
    IF FOUND THEN
        v_biz := (SELECT name FROM public.businesses WHERE id = i.business_id);
        IF lower(btrim(i.email)) <> v_email THEN
            RETURN jsonb_build_object('error',
                'This invitation was sent to ' || public.fn_mask_email(i.email) || '. Sign in with that email to use it.');
        END IF;
        IF i.supplier_id IS NULL AND v_user.id IS NOT NULL THEN
            SELECT m.role::text INTO v_role FROM public.business_memberships m
            WHERE m.business_id = i.business_id AND m.user_id = v_user.id AND m.status = 'Active';
            IF v_role IS NOT NULL THEN
                DELETE FROM public.invitations WHERE id = i.id;
                RETURN jsonb_build_object('kind', 'invite', 'status', 'already_member', 'business_id', i.business_id,
                                          'business_name', v_biz, 'role', v_role);
            END IF;
        END IF;
        PERFORM public.finish_invitation(i.id, v_uid, v_user.name, v_user.phone);
        RETURN jsonb_build_object('kind', 'invite', 'status', 'joined', 'business_id', i.business_id,
                                  'business_name', v_biz, 'supplier', i.supplier_id IS NOT NULL);
    END IF;

    -- A shared join code
    SELECT * INTO c FROM public.business_join_codes
    WHERE code = v_clean AND revoked_at IS NULL AND expires_at > now()
    FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'That code is wrong, used or expired. Ask for a new one.');
    END IF;
    v_biz := (SELECT name FROM public.businesses WHERE id = c.business_id);

    IF EXISTS (SELECT 1 FROM public.business_memberships
               WHERE business_id = c.business_id AND user_id = v_user.id AND status = 'Active') THEN
        RETURN jsonb_build_object('error', 'You are already in ' || v_biz || '.');
    END IF;

    SELECT id INTO v_req FROM public.join_requests
    WHERE business_id = c.business_id AND status = 'pending'
      AND (auth_user_id = v_uid
           OR lower(btrim(email)) = v_email
           OR (NULLIF(btrim(COALESCE(v_user.phone, '')), '') IS NOT NULL AND phone = v_user.phone))
    LIMIT 1;
    IF v_req IS NOT NULL THEN
        RETURN jsonb_build_object('kind', 'join', 'status', 'already_sent', 'request_id', v_req, 'business_name', v_biz);
    END IF;

    IF c.used_by IS NOT NULL THEN
        RETURN jsonb_build_object('error', 'That code is wrong, used or expired. Ask for a new one.');
    END IF;

    UPDATE public.business_join_codes SET used_by = v_uid, used_at = now() WHERE id = c.id;
    INSERT INTO public.join_requests (business_id, auth_user_id, user_id, name, email, phone, join_code_id)
    VALUES (c.business_id, v_uid, v_user.id,
            COALESCE(NULLIF(btrim(v_user.name), ''), 'New team member'), v_email,
            NULLIF(btrim(COALESCE(v_user.phone, '')), ''), c.id)
    RETURNING id INTO v_req;
    RETURN jsonb_build_object('kind', 'join', 'status', 'requested', 'request_id', v_req, 'business_name', v_biz);
END;
$$;
ALTER FUNCTION public.use_code(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.use_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.use_code(text) TO authenticated, service_role;

-- ============================================================================================
-- 5. Workspaces: which businesses I'm in, and opening one (checked here, not in the app)
-- ============================================================================================
-- Every branch I'm an active member of, with my role there, plus whether I'm a platform admin
-- (from platform_admins only: no business role makes anyone a platform admin, or the reverse).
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
                       'job_title', e.job_title, 'support_until', m.support_until, 'joined_at', m.joined_at)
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

-- Before the app opens a business: am I really in it now? Answers my role there, or refuses.
-- (Data access never depended on the app's choice: every table checks membership itself.)
CREATE OR REPLACE FUNCTION public.open_workspace(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    r jsonb;
BEGIN
    SELECT w INTO r FROM jsonb_array_elements(public.my_workspaces()->'workspaces') w
    WHERE w->>'business_id' = p_business_id::text;
    IF r IS NULL THEN
        RAISE EXCEPTION 'You are not a member of this business.' USING ERRCODE = '42501';
    END IF;
    RETURN r;
END;
$$;
ALTER FUNCTION public.open_workspace(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.open_workspace(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_workspace(uuid) TO authenticated, service_role;

-- Leave a business yourself. Your account and your other businesses stay. The owner can't
-- leave (hand the business over first); the usual checks apply (clocked in, deliveries).
CREATE OR REPLACE FUNCTION public.leave_business(p_business_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_me uuid := public.fn_my_user_id();
    v_m  public.business_memberships%ROWTYPE;
BEGIN
    SELECT * INTO v_m FROM public.business_memberships
    WHERE business_id = p_business_id AND user_id = v_me AND status = 'Active';
    IF v_me IS NULL OR NOT FOUND THEN
        RAISE EXCEPTION 'You are not a member of this business.' USING ERRCODE = '42501';
    END IF;
    IF v_m.role = 'Owner' THEN
        RAISE EXCEPTION 'The owner can''t leave the business.';
    END IF;
    IF v_m.role::text = 'Support' THEN
        RAISE EXCEPTION 'Support access is ended from the console.';
    END IF;
    DELETE FROM public.business_memberships WHERE id = v_m.id;  -- trg_memberships_guard_remove checks blockers
END;
$$;
ALTER FUNCTION public.leave_business(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.leave_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_business(uuid) TO authenticated, service_role;

-- ============================================================================================
-- 6. Live updates of the team
-- ============================================================================================
-- The Workers screen follows its own branch's worker records (filter business_id=eq.<open
-- branch>), so one manager's save shows on another's screen. 20261121001 had dropped employees
-- from realtime as unused. Row rules (pol_employees_select: members of that branch) decide
-- what each viewer receives; employee_pay is not published.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
                       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'employees') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.employees;
    END IF;
END;
$$;
