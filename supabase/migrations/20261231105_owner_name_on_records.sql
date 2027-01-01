-- The person's own name on records they make, not "Staff" (role test 2027-01-01: the owner paid a
-- rider and the expense said staff_name "Staff"). An owner often has no employee row in a branch, so
-- fn_my_employee(...).name is NULL. fn_my_display_name (employee name, then users.name, then 'Staff';
-- support shows its own label) is used instead, as record_petty_cash does since 20261231102.
CREATE OR REPLACE FUNCTION pg_temp.nm_patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_old IN v_def) = 0 THEN
        IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
        RAISE EXCEPTION '% does not hold the expected text: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- Rider pay and removing a rider payment (both take p_business_id).
SELECT pg_temp.nm_patch('public.pay_rider(uuid, text, jsonb, text, text, text, text)'::regprocedure,
    $q$COALESCE(v_me.name, 'Staff')$q$, $q$public.fn_my_display_name(p_business_id)$q$);
SELECT pg_temp.nm_patch('public.remove_rider_payment(uuid, uuid, text)'::regprocedure,
    $q$COALESCE(v_me.name, 'Staff')$q$, $q$public.fn_my_display_name(p_business_id)$q$);

-- Promotions and referrals.
DO $$
DECLARE r record; v_def text; v_new text;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS fn FROM pg_proc p
             WHERE p.pronamespace = 'public'::regnamespace
               AND p.proname IN ('decide_referral', 'save_promotion', 'save_referral_campaign', 'set_referral_code_status')
    LOOP
        v_def := pg_get_functiondef(r.fn);
        v_new := regexp_replace(v_def,
            'COALESCE\(\(public\.fn_my_employee\(([a-z_.]+)\)\)\.name, ''Staff''\)',
            'public.fn_my_display_name(\1)', 'g');
        IF v_new = v_def THEN RAISE NOTICE '% already uses fn_my_display_name', r.fn; ELSE EXECUTE v_new; END IF;
    END LOOP;
END;
$$;
