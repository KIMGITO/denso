-- 20261231110_trips_after_rider_paid
-- A delivery the rider was already paid for can't join a trip, and a trip the rider was paid for
-- can't be undone or have its pay changed (owner, 2027-01-01). Grouping after paying would make the
-- rider owed less than was paid, so the payment and the books would no longer agree (money rule 4).
-- To change it: remove the payment on Riders to pay, change the trip, then pay again.
--
-- "Paid" means a rider_pay_links row whose payment (an expenses row with rider_payment) is not
-- removed. The delivery board also says which deliveries and trips are paid, so the screen hides
-- the tick box and the Undo button for them.

CREATE OR REPLACE FUNCTION public.fn_rider_paid_for(p_kind text, p_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    SELECT p_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.rider_pay_links l JOIN public.expenses e ON e.id = l.expense_id
         WHERE l.kind = p_kind AND l.item_id = p_id AND e.deleted_at IS NULL);
$$;
ALTER FUNCTION public.fn_rider_paid_for(text, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_rider_paid_for(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION pg_temp.pk_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- 1. Grouping refuses a paid delivery.
SELECT pg_temp.pk_patch('public.group_deliveries(uuid,jsonb,numeric,text)'::regprocedure,
    $q$    SELECT u.id, u.name INTO v_user, v_name FROM public.users u WHERE u.auth_user_id = auth.uid();$q$,
    $q$    IF EXISTS (SELECT 1 FROM _trip_pick p WHERE public.fn_rider_paid_for(p.source, p.id)) THEN
        RAISE EXCEPTION 'The rider was already paid for one of those deliveries, so it can''t join a trip. Remove that payment on Riders to pay first.';
    END IF;
    SELECT u.id, u.name INTO v_user, v_name FROM public.users u WHERE u.auth_user_id = auth.uid();$q$);

-- 2. A paid trip can't be undone or repriced.
SELECT pg_temp.pk_patch('public.ungroup_delivery_trip(uuid)'::regprocedure,
    $q$    PERFORM public.assert_permission(v_business, 'deliveries.assign');
    UPDATE public.transactions SET trip_id = NULL WHERE trip_id = p_trip_id;$q$,
    $q$    PERFORM public.assert_permission(v_business, 'deliveries.assign');
    IF public.fn_rider_paid_for('trip', p_trip_id) THEN
        RAISE EXCEPTION 'The rider was already paid for this trip, so it can''t be undone. Remove that payment on Riders to pay first.';
    END IF;
    UPDATE public.transactions SET trip_id = NULL WHERE trip_id = p_trip_id;$q$);

SELECT pg_temp.pk_patch('public.set_delivery_trip_pay(uuid,numeric)'::regprocedure,
    $q$    UPDATE public.delivery_trips SET rider_pay = round(p_rider_pay, 2) WHERE id = p_trip_id;$q$,
    $q$    IF public.fn_rider_paid_for('trip', p_trip_id) THEN
        RAISE EXCEPTION 'The rider was already paid for this trip, so its pay can''t change. Remove that payment on Riders to pay first.';
    END IF;
    UPDATE public.delivery_trips SET rider_pay = round(p_rider_pay, 2) WHERE id = p_trip_id;$q$);

-- 3. The board says what is paid.
SELECT pg_temp.pk_patch('public.get_delivery_board(uuid)'::regprocedure,
    $q$jsonb_build_object('rider_name', e.name)$q$,
    $q$jsonb_build_object('rider_name', e.name,
                   'rider_paid', public.fn_rider_paid_for(d.source, d.id) OR public.fn_rider_paid_for('trip', d.trip_id))$q$);
