-- 20261224002_regular_order_pauses
-- ===================================================================
-- Regular orders: pause and resume, change everything, and a full history.
--
-- How deliveries come about (unchanged): nothing is generated ahead. Each day's lines are worked
-- out by fn_regular_order_lines from the order's week, its start/end dates and the day marks in
-- regular_order_days; a sale is made only when staff mark a day delivered
-- (deliver_regular_orders), which is the one place a regular order turns into a sale, debt,
-- invoice line, payment prompt or rider job. Ringing, tomorrow's stock notice, the app screens and
-- the customer's website page all read fn_regular_order_lines.
--
-- So a pause is enforced in exactly two places:
--   * fn_regular_order_lines: a paused day is state 'paused' with quantity 0 (not due, not owed,
--     not rung about, not counted for stock, not a failed delivery);
--   * deliver_regular_orders: refuses a paused day, so no sale (and nothing that follows from a
--     sale) can be made for it.
--
-- Pauses (regular_order_pauses): one row per pause, never deleted.
--   indefinite  from a day until resumed (ends_on NULL)
--   range       from a day to a day (resumes by itself the day after)
--   days        a number of days from a day (stored as a range)
--   dates       chosen single days (one row per day, sharing group_id)
-- Overlapping pauses are allowed; a day is paused if ANY live pause covers it. Resume ends every
-- live pause from the chosen day (ones that had not started are cancelled, ones running are cut
-- short), so overlaps can't leave a day paused by mistake.
--
-- Already recorded days are never touched by a pause: a delivered day stays delivered (it is a
-- sale), a skipped day stays skipped. A one-day amount change inside a pause is kept but not due
-- while paused; it counts again if the pause is removed.
--
-- The old status 'paused' (a switch on the order) becomes an indefinite pause, so there is one way
-- to pause. save_regular_order still accepts p_status 'paused' from older apps and turns it into a
-- pause.
--
-- History (regular_order_history): every create, change, pause, resume, removed pause, approval
-- and removal, with who, when, old and new status, pause dates, reason and the fields changed.
-- Changes to the order row are logged by a trigger, so every path (app, website, approvals) is
-- covered.
--
-- Also: how often (every_weeks: every week, every 2nd week, ...), and changing the product of an
-- order (delivered days keep the product they were sold as, so a refund still finds its day).
-- ===================================================================

-- ── Columns ───────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.regular_orders
    ADD COLUMN IF NOT EXISTS every_weeks smallint NOT NULL DEFAULT 1;
DO $$ BEGIN
    ALTER TABLE public.regular_orders ADD CONSTRAINT regular_orders_every_weeks CHECK (every_weeks BETWEEN 1 AND 4);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- The product a delivered day was sold as (the order's product can now change).
ALTER TABLE public.regular_order_days ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id) ON DELETE SET NULL;
UPDATE public.regular_order_days x SET product_id = o.product_id
FROM public.regular_orders o
WHERE o.id = x.regular_order_id AND x.product_id IS NULL AND x.status = 'delivered';

-- ── Pauses ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.regular_order_pauses (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id      uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    regular_order_id uuid NOT NULL REFERENCES public.regular_orders(id) ON DELETE CASCADE,
    kind             text NOT NULL CHECK (kind IN ('indefinite', 'range', 'days', 'dates')),
    starts_on        date NOT NULL,
    -- NULL: until someone resumes it. Otherwise deliveries come back by themselves the day after.
    ends_on          date,
    -- Single days chosen together share one group, so they show as one pause.
    group_id         uuid,
    reason           text,
    created_by       text NOT NULL DEFAULT 'Staff',
    created_by_user  uuid,
    created_at       timestamptz NOT NULL DEFAULT now(),
    -- Ended early by Resume (ends_on was cut to the day before resuming).
    resumed_at       timestamptz,
    resumed_by       text,
    -- Removed before it started; it never paused anything.
    cancelled_at     timestamptz,
    cancelled_by     text,
    CONSTRAINT regular_order_pauses_dates CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS idx_regular_order_pauses_order
    ON public.regular_order_pauses (regular_order_id, starts_on) WHERE cancelled_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_regular_order_pauses_business ON public.regular_order_pauses (business_id);

-- ── History ───────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.regular_order_history (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id      uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    regular_order_id uuid NOT NULL REFERENCES public.regular_orders(id) ON DELETE CASCADE,
    -- created | changed | change_asked | approved | declined | status | paused | resumed |
    -- pause_removed | removed
    action           text NOT NULL,
    by_name          text NOT NULL DEFAULT 'Staff',
    by_user          uuid,
    at               timestamptz NOT NULL DEFAULT now(),
    old_status       text,
    new_status       text,
    pause_from       date,
    pause_to         date,
    auto_resume      boolean,
    reason           text,
    -- {field: {from, to}} for changes; {dates: [...]} for chosen days.
    changes          jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_regular_order_history_order ON public.regular_order_history (regular_order_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_regular_order_history_business ON public.regular_order_history (business_id, at DESC);

-- Like the other regular-order tables: reached only through the functions below.
ALTER TABLE public.regular_order_pauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regular_order_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.regular_order_pauses, public.regular_order_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.regular_order_pauses, public.regular_order_history TO service_role;

-- History is a record: never edited or removed (the business being deleted removes it).
CREATE OR REPLACE FUNCTION public.fn_regular_order_history_keep() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
    RAISE EXCEPTION 'Regular order history can''t be changed.';
END;
$$;
DROP TRIGGER IF EXISTS trg_regular_order_history_keep ON public.regular_order_history;
CREATE TRIGGER trg_regular_order_history_keep BEFORE UPDATE ON public.regular_order_history
    FOR EACH ROW EXECUTE FUNCTION public.fn_regular_order_history_keep();

-- Pauses are never deleted either: they are ended (resumed) or cancelled.
CREATE OR REPLACE FUNCTION public.fn_regular_order_pause_keep() RETURNS trigger
    LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
    -- A whole order or business going away takes its pauses with it (cascade from the parent).
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'A pause can''t be deleted. Resume the order or remove the pause instead.';
END;
$$;
DROP TRIGGER IF EXISTS trg_regular_order_pause_keep ON public.regular_order_pauses;
CREATE TRIGGER trg_regular_order_pause_keep BEFORE DELETE ON public.regular_order_pauses
    FOR EACH ROW EXECUTE FUNCTION public.fn_regular_order_pause_keep();

CREATE OR REPLACE FUNCTION public.fn_regular_order_log(
    p_business_id uuid, p_order_id uuid, p_action text,
    p_old_status text DEFAULT NULL, p_new_status text DEFAULT NULL,
    p_pause_from date DEFAULT NULL, p_pause_to date DEFAULT NULL, p_auto_resume boolean DEFAULT NULL,
    p_reason text DEFAULT NULL, p_changes jsonb DEFAULT '{}'::jsonb, p_by text DEFAULT NULL)
    RETURNS void
    LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
    INSERT INTO public.regular_order_history
        (business_id, regular_order_id, action, by_name, by_user, old_status, new_status,
         pause_from, pause_to, auto_resume, reason, changes)
    VALUES (p_business_id, p_order_id, p_action,
            COALESCE(NULLIF(trim(COALESCE(p_by, '')), ''), public.fn_my_name()), auth.uid(),
            p_old_status, p_new_status, p_pause_from, p_pause_to, p_auto_resume,
            left(NULLIF(trim(COALESCE(p_reason, '')), ''), 500), COALESCE(p_changes, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_log(uuid, uuid, text, text, text, date, date, boolean, text, jsonb, text) FROM PUBLIC, anon, authenticated;

-- Every change to an order row, from any path, goes into the history.
CREATE OR REPLACE FUNCTION public.fn_regular_order_track() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_changes jsonb := '{}'::jsonb;
    v_action  text;
    v_by      text := NULLIF(trim(COALESCE(NEW.updated_by, '')), '');
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM public.fn_regular_order_log(NEW.business_id, NEW.id,
            CASE WHEN NEW.status = 'requested' THEN 'change_asked' ELSE 'created' END,
            NULL, NEW.status, NULL, NULL, NULL, NULL,
            jsonb_build_object('product', (SELECT name FROM public.products WHERE id = NEW.product_id),
                               'dayQty', to_jsonb(NEW.day_qty), 'everyWeeks', NEW.every_weeks,
                               'fulfilment', NEW.fulfilment, 'address', NEW.delivery_address, 'note', NEW.note,
                               'startsOn', NEW.starts_on, 'endsOn', NEW.ends_on),
            COALESCE(v_by, CASE WHEN NEW.requested_by_customer THEN 'Customer' END));
        RETURN NEW;
    END IF;

    IF NEW.product_id IS DISTINCT FROM OLD.product_id THEN
        v_changes := v_changes || jsonb_build_object('product', jsonb_build_object(
            'from', (SELECT name FROM public.products WHERE id = OLD.product_id),
            'to', (SELECT name FROM public.products WHERE id = NEW.product_id)));
    END IF;
    IF NEW.day_qty IS DISTINCT FROM OLD.day_qty THEN
        v_changes := v_changes || jsonb_build_object('dayQty', jsonb_build_object('from', to_jsonb(OLD.day_qty), 'to', to_jsonb(NEW.day_qty)));
    END IF;
    IF NEW.every_weeks IS DISTINCT FROM OLD.every_weeks THEN
        v_changes := v_changes || jsonb_build_object('everyWeeks', jsonb_build_object('from', OLD.every_weeks, 'to', NEW.every_weeks));
    END IF;
    IF NEW.fulfilment IS DISTINCT FROM OLD.fulfilment THEN
        v_changes := v_changes || jsonb_build_object('fulfilment', jsonb_build_object('from', OLD.fulfilment, 'to', NEW.fulfilment));
    END IF;
    IF NEW.delivery_address IS DISTINCT FROM OLD.delivery_address THEN
        v_changes := v_changes || jsonb_build_object('address', jsonb_build_object('from', OLD.delivery_address, 'to', NEW.delivery_address));
    END IF;
    IF NEW.note IS DISTINCT FROM OLD.note THEN
        v_changes := v_changes || jsonb_build_object('note', jsonb_build_object('from', OLD.note, 'to', NEW.note));
    END IF;
    IF NEW.starts_on IS DISTINCT FROM OLD.starts_on THEN
        v_changes := v_changes || jsonb_build_object('startsOn', jsonb_build_object('from', OLD.starts_on, 'to', NEW.starts_on));
    END IF;
    IF NEW.ends_on IS DISTINCT FROM OLD.ends_on THEN
        v_changes := v_changes || jsonb_build_object('endsOn', jsonb_build_object('from', OLD.ends_on, 'to', NEW.ends_on));
    END IF;
    IF NEW.pending_day_qty IS DISTINCT FROM OLD.pending_day_qty AND NEW.pending_day_qty IS NOT NULL THEN
        v_changes := v_changes || jsonb_build_object('asked', jsonb_build_object('dayQty', to_jsonb(NEW.pending_day_qty),
            'fulfilment', NEW.pending_fulfilment, 'address', NEW.pending_address, 'note', NEW.pending_note));
    END IF;

    v_action := CASE
        WHEN NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN 'removed'
        WHEN OLD.status = 'requested' AND NEW.status = 'active' THEN 'approved'
        WHEN NEW.status = 'declined' AND OLD.status IS DISTINCT FROM 'declined' THEN 'declined'
        WHEN OLD.pending_day_qty IS NOT NULL AND NEW.pending_day_qty IS NULL AND NEW.decided_at IS DISTINCT FROM OLD.decided_at
             THEN CASE WHEN NEW.day_qty IS DISTINCT FROM OLD.day_qty OR NEW.status IS DISTINCT FROM OLD.status THEN 'approved' ELSE 'declined' END
        WHEN NEW.pending_day_qty IS NOT NULL AND NEW.pending_day_qty IS DISTINCT FROM OLD.pending_day_qty THEN 'change_asked'
        WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'status'
        WHEN v_changes <> '{}'::jsonb THEN 'changed'
        ELSE NULL END;
    IF v_action IS NULL THEN RETURN NEW; END IF;

    PERFORM public.fn_regular_order_log(NEW.business_id, NEW.id, v_action,
        OLD.status, NEW.status, NULL, NULL, NULL, NEW.decision_note, v_changes,
        COALESCE(CASE WHEN v_action = 'change_asked' THEN 'Customer' END, v_by));
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_track() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_regular_order_track ON public.regular_orders;
CREATE TRIGGER trg_regular_order_track AFTER INSERT OR UPDATE ON public.regular_orders
    FOR EACH ROW EXECUTE FUNCTION public.fn_regular_order_track();

-- ── The old "paused" switch becomes a pause ───────────────────────────────────────────────
INSERT INTO public.regular_order_pauses (business_id, regular_order_id, kind, starts_on, ends_on, reason, created_by, created_at)
SELECT o.business_id, o.id, 'indefinite',
       LEAST((o.updated_at AT TIME ZONE 'Africa/Nairobi')::date, public.fn_nairobi_today()), NULL,
       'Paused before pause dates were kept', COALESCE(o.updated_by, 'Staff'), o.updated_at
FROM public.regular_orders o
WHERE o.status = 'paused' AND o.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.regular_order_pauses p WHERE p.regular_order_id = o.id);
-- Done without the history trigger: this is the same state, written another way.
ALTER TABLE public.regular_orders DISABLE TRIGGER trg_regular_order_track;
UPDATE public.regular_orders SET status = 'active' WHERE status = 'paused' AND deleted_at IS NULL;
ALTER TABLE public.regular_orders ENABLE TRIGGER trg_regular_order_track;

-- ── Helpers ───────────────────────────────────────────────────────────────────────────────
-- Every week, or every 2nd/3rd/4th week counted from the week the order starts (weeks start Monday).
CREATE OR REPLACE FUNCTION public.fn_regular_order_week_ok(p_starts_on date, p_every_weeks integer, p_day date)
    RETURNS boolean LANGUAGE sql IMMUTABLE
AS $$
    SELECT COALESCE(p_every_weeks, 1) <= 1
        OR (((p_day - (EXTRACT(ISODOW FROM p_day)::int - 1))
             - (p_starts_on - (EXTRACT(ISODOW FROM p_starts_on)::int - 1))) / 7) % p_every_weeks = 0;
$$;

-- The live pause covering a day for an order, if any (newest first).
CREATE OR REPLACE FUNCTION public.fn_regular_order_pause_on(p_order_id uuid, p_day date)
    RETURNS public.regular_order_pauses
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    SELECT p.* FROM public.regular_order_pauses p
    WHERE p.regular_order_id = p_order_id AND p.cancelled_at IS NULL
      AND p.starts_on <= p_day AND (p.ends_on IS NULL OR p.ends_on >= p_day)
    ORDER BY p.created_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_pause_on(uuid, date) FROM PUBLIC, anon, authenticated;

-- First day from p_from that no live pause covers; NULL when paused until resumed.
CREATE OR REPLACE FUNCTION public.fn_regular_order_free_from(p_order_id uuid, p_from date)
    RETURNS date
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_day  date := p_from;
    v_end  date;
    v_open boolean;
BEGIN
    FOR i IN 1..400 LOOP
        SELECT bool_or(p.ends_on IS NULL), max(p.ends_on) INTO v_open, v_end
        FROM public.regular_order_pauses p
        WHERE p.regular_order_id = p_order_id AND p.cancelled_at IS NULL
          AND p.starts_on <= v_day AND (p.ends_on IS NULL OR p.ends_on >= v_day);
        IF v_open IS NULL THEN RETURN v_day; END IF;   -- nothing covers this day
        IF v_open THEN RETURN NULL; END IF;            -- until resumed
        v_day := v_end + 1;                            -- jump past the longest pause here
    END LOOP;
    RETURN v_day;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_free_from(uuid, date) FROM PUBLIC, anon, authenticated;

-- ── Lines: what is planned and what happened, now with pauses and every-N-weeks ───────────
-- state: due | changed | skipped | delivered | paused. quantity: to deliver (0 when skipped or
-- paused) or what was delivered. A delivered day always shows, even inside a pause or after the
-- order ended: it is a sale.
CREATE OR REPLACE FUNCTION public.fn_regular_order_lines_for(p_business_id uuid, p_from date, p_to date, p_order_id uuid)
    RETURNS TABLE(order_id uuid, customer_id uuid, product_id uuid, day date,
                  planned numeric, state text, quantity numeric, transaction_id uuid, message text, by_name text)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    WITH days AS (
        SELECT d::date AS day FROM generate_series(p_from, p_to, INTERVAL '1 day') d
    )
    SELECT o.id, o.customer_id, COALESCE(x.product_id, o.product_id), dd.day,
           o.day_qty[EXTRACT(DOW FROM dd.day)::int + 1],
           CASE WHEN x.status = 'delivered' THEN 'delivered'
                WHEN pz.id IS NOT NULL THEN 'paused'
                ELSE COALESCE(x.status, 'due') END,
           CASE WHEN x.status = 'delivered' THEN x.quantity
                WHEN pz.id IS NOT NULL OR x.status = 'skipped' THEN 0
                WHEN x.status = 'changed' THEN x.quantity
                ELSE o.day_qty[EXTRACT(DOW FROM dd.day)::int + 1] END,
           x.transaction_id,
           CASE WHEN x.status IS DISTINCT FROM 'delivered' AND pz.id IS NOT NULL
                THEN COALESCE('Paused' || COALESCE(': ' || pz.reason, ''), 'Paused') ELSE x.message END,
           CASE WHEN x.status IS DISTINCT FROM 'delivered' AND pz.id IS NOT NULL THEN pz.created_by ELSE x.by_name END
    FROM public.regular_orders o
    CROSS JOIN days dd
    LEFT JOIN public.regular_order_days x ON x.regular_order_id = o.id AND x.day = dd.day
    LEFT JOIN LATERAL (
        SELECT p.id, p.reason, p.created_by FROM public.regular_order_pauses p
        WHERE p.regular_order_id = o.id AND p.cancelled_at IS NULL
          AND p.starts_on <= dd.day AND (p.ends_on IS NULL OR p.ends_on >= dd.day)
        ORDER BY p.created_at DESC LIMIT 1) pz ON TRUE
    WHERE o.business_id = p_business_id
      AND o.deleted_at IS NULL
      AND (p_order_id IS NULL OR o.id = p_order_id)
      AND (x.status = 'delivered'
           OR (o.status = 'active'
               AND dd.day >= o.starts_on AND (o.ends_on IS NULL OR dd.day <= o.ends_on)
               AND ((o.day_qty[EXTRACT(DOW FROM dd.day)::int + 1] > 0
                     AND public.fn_regular_order_week_ok(o.starts_on, o.every_weeks, dd.day))
                    OR x.status IS NOT NULL)));
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_lines_for(uuid, date, date, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_regular_order_lines(p_business_id uuid, p_from date, p_to date)
    RETURNS TABLE(order_id uuid, customer_id uuid, product_id uuid, day date,
                  planned numeric, state text, quantity numeric, transaction_id uuid, message text, by_name text)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    SELECT * FROM public.fn_regular_order_lines_for(p_business_id, p_from, p_to, NULL);
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_lines(uuid, date, date) FROM PUBLIC, anon, authenticated;

-- The next day with something to deliver (within 4 months), and how much.
CREATE OR REPLACE FUNCTION public.fn_regular_order_next(p_business_id uuid, p_order_id uuid, p_from date)
    RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object('day', l.day, 'quantity', l.quantity)
    FROM public.fn_regular_order_lines_for(p_business_id, p_from, p_from + 120, p_order_id) l
    WHERE l.state IN ('due', 'changed') AND l.quantity > 0
    ORDER BY l.day LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.fn_regular_order_next(uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- A refund clears "delivered" for the product actually sold that day.
CREATE OR REPLACE FUNCTION public.fn_regular_order_sale_credited() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_ti public.transaction_items%ROWTYPE;
BEGIN
    IF NEW.transaction_item_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO v_ti FROM public.transaction_items WHERE id = NEW.transaction_item_id;
    IF NOT FOUND THEN RETURN NEW; END IF;
    IF (SELECT COALESCE(SUM(l.quantity), 0) FROM public.credit_note_lines l
        WHERE l.transaction_item_id = v_ti.id) >= v_ti.quantity THEN
        DELETE FROM public.regular_order_days x
        USING public.regular_orders o
        WHERE x.transaction_id = v_ti.transaction_id AND x.regular_order_id = o.id
          AND COALESCE(x.product_id, o.product_id) = v_ti.product_id;
    END IF;
    RETURN NEW;
END;
$$;

-- ── Staff: read ───────────────────────────────────────────────────────────────────────────
-- Adds to each order: everyWeeks, the live and coming pauses, whether it is paused today and
-- when it comes back, and its next delivery.
CREATE OR REPLACE FUNCTION public.get_regular_orders(p_business_id uuid, p_from date, p_to date, p_customer_id uuid DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today date := public.fn_nairobi_today();
    v_from  date := COALESCE(p_from, v_today);
    v_to    date := LEAST(COALESCE(p_to, v_from + 6), v_from + 62);
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.view', 'customers.schedules', 'pos.create_sale');

    RETURN jsonb_build_object(
        'today', v_today,
        'ringAt', to_char(COALESCE((SELECT ring_at FROM public.regular_order_settings WHERE business_id = p_business_id), '16:00'::time), 'HH24:MI'),
        'orders', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', o.id, 'customerId', o.customer_id, 'customerName', c.name, 'customerPhone', c.phone,
                'productId', o.product_id, 'productName', p.name, 'unit', COALESCE(p.unit, ''), 'price', p.price,
                'dayQty', to_jsonb(o.day_qty), 'everyWeeks', o.every_weeks, 'status', o.status, 'fulfilment', o.fulfilment,
                'address', o.delivery_address, 'note', o.note, 'startsOn', o.starts_on, 'endsOn', o.ends_on,
                'pendingDayQty', to_jsonb(o.pending_day_qty), 'pendingFulfilment', o.pending_fulfilment,
                'pendingAddress', o.pending_address, 'pendingNote', o.pending_note, 'pendingSince', o.pending_since,
                'requestedByCustomer', o.requested_by_customer, 'decisionNote', o.decision_note,
                'decidedBy', o.decided_by, 'decidedAt', o.decided_at,
                'createdBy', o.created_by, 'updatedBy', o.updated_by, 'updatedAt', o.updated_at,
                'walletBalance', c.wallet_balance, 'debtBalance', c.debt_balance,
                'pausedToday', (o.status = 'active' AND (public.fn_regular_order_pause_on(o.id, v_today)).id IS NOT NULL),
                'resumesOn', CASE WHEN o.status = 'active' THEN public.fn_regular_order_free_from(o.id, v_today) END,
                'pauses', COALESCE((
                    SELECT jsonb_agg(jsonb_build_object(
                        'id', pz.id, 'kind', pz.kind, 'startsOn', pz.starts_on, 'endsOn', pz.ends_on,
                        'groupId', pz.group_id, 'reason', pz.reason, 'by', pz.created_by, 'at', pz.created_at)
                        ORDER BY pz.starts_on)
                    FROM public.regular_order_pauses pz
                    WHERE pz.regular_order_id = o.id AND pz.cancelled_at IS NULL
                      AND (pz.ends_on IS NULL OR pz.ends_on >= v_today)), '[]'::jsonb),
                'next', CASE WHEN o.status = 'active' THEN public.fn_regular_order_next(p_business_id, o.id, v_today) END,
                'lastDelivered', (SELECT max(x.day) FROM public.regular_order_days x WHERE x.regular_order_id = o.id AND x.status = 'delivered'))
                ORDER BY c.name, p.name)
            FROM public.regular_orders o
            JOIN public.customers c ON c.id = o.customer_id
            JOIN public.products p ON p.id = o.product_id
            WHERE o.business_id = p_business_id AND o.deleted_at IS NULL
              AND (p_customer_id IS NULL OR o.customer_id = p_customer_id)
              AND (o.status IN ('requested', 'active', 'paused')
                   OR o.updated_at > NOW() - INTERVAL '90 days')), '[]'::jsonb),
        'lines', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'orderId', l.order_id, 'customerId', l.customer_id, 'productId', l.product_id,
                'day', l.day, 'planned', l.planned, 'state', l.state, 'quantity', l.quantity,
                'transactionId', l.transaction_id, 'message', l.message, 'by', l.by_name)
                ORDER BY l.day)
            FROM public.fn_regular_order_lines(p_business_id, v_from, v_to) l
            WHERE p_customer_id IS NULL OR l.customer_id = p_customer_id), '[]'::jsonb),
        'stock', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'productId', s.product_id, 'name', s.name, 'unit', s.unit, 'price', s.price, 'stock', s.stock,
                'avgOther', s.avg_other, 'soldTodayOther', s.sold_today_other))
            FROM public.fn_regular_order_stock(p_business_id) s), '[]'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.get_regular_orders(uuid, date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_regular_orders(uuid, date, date, uuid) TO authenticated, service_role;

-- One order's history, newest first.
CREATE OR REPLACE FUNCTION public.get_regular_order_history(p_business_id uuid, p_order_id uuid)
    RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.view', 'customers.schedules');
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', h.id, 'action', h.action, 'by', h.by_name, 'at', h.at,
            'oldStatus', h.old_status, 'newStatus', h.new_status,
            'pauseFrom', h.pause_from, 'pauseTo', h.pause_to, 'autoResume', h.auto_resume,
            'reason', h.reason, 'changes', h.changes) ORDER BY h.at DESC)
        FROM (SELECT * FROM public.regular_order_history
              WHERE business_id = p_business_id AND regular_order_id = p_order_id
              ORDER BY at DESC LIMIT 200) h), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.get_regular_order_history(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_regular_order_history(uuid, uuid) TO authenticated, service_role;

-- ── Staff: pause ──────────────────────────────────────────────────────────────────────────
-- p_mode: 'indefinite' (from p_from until resumed), 'range' (p_from..p_to), 'days' (p_days days
-- from p_from) or 'dates' (each of p_dates). Works on several orders at once (bulk pause), any
-- customers. Days already delivered or skipped inside the pause are left as they are.
-- p_message (optional) goes to each customer's website messages; the result lists customers
-- without an account so staff can send it by WhatsApp/SMS.
CREATE OR REPLACE FUNCTION public.pause_regular_orders(
    p_business_id uuid, p_order_ids uuid[], p_mode text, p_from date, p_to date, p_dates date[],
    p_days integer, p_reason text, p_message text DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today   date := public.fn_nairobi_today();
    v_by      text := public.fn_my_name();
    v_reason  text := left(NULLIF(trim(COALESCE(p_reason, '')), ''), 300);
    v_msg     text := left(NULLIF(trim(COALESCE(p_message, '')), ''), 1000);
    v_from    date := COALESCE(p_from, public.fn_nairobi_today());
    v_to      date;
    v_dates   date[];
    v_group   uuid := gen_random_uuid();
    v_o       public.regular_orders%ROWTYPE;
    v_done    integer := 0;
    v_already integer := 0;
    v_kept    integer := 0;
    v_custs   uuid[] := '{}';
    v_tell    jsonb := '[]'::jsonb;
    v_c       uuid;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.schedules');
    IF COALESCE(array_length(p_order_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Choose at least one regular order.'; END IF;
    IF array_length(p_order_ids, 1) > 200 THEN RAISE EXCEPTION 'Pause at most 200 orders at a time.'; END IF;

    IF p_mode = 'indefinite' THEN
        v_to := NULL;
    ELSIF p_mode = 'range' THEN
        IF p_to IS NULL THEN RAISE EXCEPTION 'Choose the last day of the pause.'; END IF;
        v_to := p_to;
    ELSIF p_mode = 'days' THEN
        IF p_days IS NULL OR p_days < 1 OR p_days > 366 THEN RAISE EXCEPTION 'Enter a number of days from 1 to 366.'; END IF;
        v_to := v_from + p_days - 1;
    ELSIF p_mode = 'dates' THEN
        SELECT array_agg(DISTINCT d ORDER BY d) INTO v_dates FROM unnest(p_dates) d WHERE d IS NOT NULL;
        IF COALESCE(array_length(v_dates, 1), 0) = 0 THEN RAISE EXCEPTION 'Choose the days to pause.'; END IF;
        IF array_length(v_dates, 1) > 90 THEN RAISE EXCEPTION 'Choose at most 90 days. For longer, pause from a day to a day.'; END IF;
        IF v_dates[1] < v_today THEN RAISE EXCEPTION 'A day you chose has passed. Pause today or later.'; END IF;
        IF v_dates[array_length(v_dates, 1)] > v_today + 366 THEN RAISE EXCEPTION 'Choose days within the next year.'; END IF;
        v_from := v_dates[1];
        v_to := v_dates[array_length(v_dates, 1)];
    ELSE
        RAISE EXCEPTION 'Choose how to pause.';
    END IF;
    IF v_from < v_today THEN RAISE EXCEPTION 'A pause can start today at the earliest. Days already gone are skipped or delivered.'; END IF;
    IF v_from > v_today + 366 THEN RAISE EXCEPTION 'Start the pause within the next year.'; END IF;
    IF v_to IS NOT NULL AND v_to < v_from THEN RAISE EXCEPTION 'The last day is before the first day.'; END IF;
    IF v_to IS NOT NULL AND v_to > v_from + 366 THEN RAISE EXCEPTION 'A pause can be at most a year. Pause until resumed instead.'; END IF;

    FOR v_o IN SELECT * FROM public.regular_orders
               WHERE id = ANY(p_order_ids) AND business_id = p_business_id AND deleted_at IS NULL
               ORDER BY id FOR UPDATE
    LOOP
        IF v_o.status <> 'active' THEN
            RAISE EXCEPTION 'Only running orders can be paused (% is %).',
                (SELECT name FROM public.customers WHERE id = v_o.customer_id), v_o.status;
        END IF;
        -- Already paused until resumed from this day or earlier: nothing to add.
        IF p_mode <> 'dates' AND EXISTS (
            SELECT 1 FROM public.regular_order_pauses p
            WHERE p.regular_order_id = v_o.id AND p.cancelled_at IS NULL AND p.ends_on IS NULL AND p.starts_on <= v_from) THEN
            v_already := v_already + 1;
            CONTINUE;
        END IF;

        IF p_mode = 'dates' THEN
            INSERT INTO public.regular_order_pauses
                (business_id, regular_order_id, kind, starts_on, ends_on, group_id, reason, created_by, created_by_user)
            SELECT p_business_id, v_o.id, 'dates', d, d, v_group, v_reason, v_by, auth.uid() FROM unnest(v_dates) d;
        ELSE
            INSERT INTO public.regular_order_pauses
                (business_id, regular_order_id, kind, starts_on, ends_on, group_id, reason, created_by, created_by_user)
            VALUES (p_business_id, v_o.id, p_mode, v_from, v_to, v_group, v_reason, v_by, auth.uid());
        END IF;

        v_kept := v_kept + (SELECT count(*) FROM public.regular_order_days x
                            WHERE x.regular_order_id = v_o.id AND x.status = 'delivered'
                              AND x.day >= v_from AND (v_to IS NULL OR x.day <= v_to)
                              AND (p_mode <> 'dates' OR x.day = ANY(v_dates)));

        PERFORM public.fn_regular_order_log(p_business_id, v_o.id, 'paused', 'active',
            CASE WHEN v_from <= v_today THEN 'paused' ELSE 'active' END,
            v_from, v_to, v_to IS NOT NULL, v_reason,
            jsonb_build_object('kind', p_mode) || CASE WHEN p_mode = 'dates' THEN jsonb_build_object('dates', to_jsonb(v_dates)) ELSE '{}'::jsonb END,
            v_by);
        v_done := v_done + 1;
        IF NOT v_o.customer_id = ANY(v_custs) THEN v_custs := v_custs || v_o.customer_id; END IF;
    END LOOP;
    IF v_done + v_already = 0 THEN RAISE EXCEPTION 'Regular order not found.'; END IF;

    IF v_msg IS NOT NULL THEN
        FOREACH v_c IN ARRAY v_custs LOOP
            v_tell := v_tell || jsonb_build_array((
                SELECT jsonb_build_object('customerId', c.id, 'name', c.name, 'phone', c.phone,
                                          'inApp', public.fn_regular_order_tell(p_business_id, c.id, v_msg))
                FROM public.customers c WHERE c.id = v_c));
        END LOOP;
    END IF;
    PERFORM public.fn_regular_orders_quiet(p_business_id);
    RETURN jsonb_build_object('paused', v_done, 'alreadyPaused', v_already, 'deliveredInside', v_kept,
                              'from', v_from, 'to', v_to, 'tell', v_tell, 'text', v_msg);
END;
$$;
REVOKE ALL ON FUNCTION public.pause_regular_orders(uuid, uuid[], text, date, date, date[], integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pause_regular_orders(uuid, uuid[], text, date, date, date[], integer, text, text) TO authenticated, service_role;

-- ── Staff: resume ─────────────────────────────────────────────────────────────────────────
-- Ends every live pause from p_from (default today): pauses not yet started are cancelled,
-- running ones end the day before. Days already recorded stay as they are; the usual week
-- carries on from p_from, so nothing is made twice. Returns each order's next delivery.
CREATE OR REPLACE FUNCTION public.resume_regular_orders(p_business_id uuid, p_order_ids uuid[], p_from date DEFAULT NULL, p_note text DEFAULT NULL)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today date := public.fn_nairobi_today();
    v_from  date := COALESCE(p_from, public.fn_nairobi_today());
    v_by    text := public.fn_my_name();
    v_o     public.regular_orders%ROWTYPE;
    v_n     integer;
    v_done  integer := 0;
    v_not   integer := 0;
    v_next  jsonb := '[]'::jsonb;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.schedules');
    IF COALESCE(array_length(p_order_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Choose at least one regular order.'; END IF;
    IF v_from < v_today THEN RAISE EXCEPTION 'Resume from today or a later day.'; END IF;

    FOR v_o IN SELECT * FROM public.regular_orders
               WHERE id = ANY(p_order_ids) AND business_id = p_business_id AND deleted_at IS NULL
               ORDER BY id FOR UPDATE
    LOOP
        SELECT count(*) INTO v_n FROM public.regular_order_pauses p
        WHERE p.regular_order_id = v_o.id AND p.cancelled_at IS NULL AND (p.ends_on IS NULL OR p.ends_on >= v_from);
        IF v_n = 0 AND v_o.status <> 'paused' THEN
            v_not := v_not + 1;
            CONTINUE;
        END IF;

        -- Not started by the resume day: they never pause anything.
        UPDATE public.regular_order_pauses
        SET cancelled_at = NOW(), cancelled_by = v_by
        WHERE regular_order_id = v_o.id AND cancelled_at IS NULL AND starts_on >= v_from;
        -- Running: they end the day before.
        UPDATE public.regular_order_pauses
        SET ends_on = v_from - 1, resumed_at = NOW(), resumed_by = v_by
        WHERE regular_order_id = v_o.id AND cancelled_at IS NULL AND starts_on < v_from
          AND (ends_on IS NULL OR ends_on >= v_from);
        IF v_o.status = 'paused' THEN
            UPDATE public.regular_orders SET status = 'active', updated_by = v_by WHERE id = v_o.id;
        END IF;

        PERFORM public.fn_regular_order_log(p_business_id, v_o.id, 'resumed', 'paused', 'active',
            NULL, NULL, NULL, p_note, jsonb_build_object('from', v_from, 'pausesEnded', v_n), v_by);
        v_done := v_done + 1;
        v_next := v_next || jsonb_build_array(jsonb_build_object('orderId', v_o.id,
                    'next', public.fn_regular_order_next(p_business_id, v_o.id, v_from)));
    END LOOP;
    IF v_done + v_not = 0 THEN RAISE EXCEPTION 'Regular order not found.'; END IF;
    RETURN jsonb_build_object('resumed', v_done, 'notPaused', v_not, 'from', v_from, 'next', v_next);
END;
$$;
REVOKE ALL ON FUNCTION public.resume_regular_orders(uuid, uuid[], date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resume_regular_orders(uuid, uuid[], date, text) TO authenticated, service_role;

-- Removes one pause (e.g. one of the chosen days, or a holiday that was moved). One that has
-- started ends yesterday instead, so days already paused stay paused in the record.
CREATE OR REPLACE FUNCTION public.remove_regular_order_pause(p_business_id uuid, p_pause_id uuid, p_reason text DEFAULT NULL)
    RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today date := public.fn_nairobi_today();
    v_by    text := public.fn_my_name();
    v_p     public.regular_order_pauses%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.schedules');
    SELECT * INTO v_p FROM public.regular_order_pauses
    WHERE id = p_pause_id AND business_id = p_business_id AND cancelled_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pause not found.'; END IF;
    IF v_p.ends_on IS NOT NULL AND v_p.ends_on < v_today THEN RAISE EXCEPTION 'That pause is already over.'; END IF;

    IF v_p.starts_on >= v_today THEN
        UPDATE public.regular_order_pauses SET cancelled_at = NOW(), cancelled_by = v_by WHERE id = v_p.id;
    ELSE
        UPDATE public.regular_order_pauses SET ends_on = v_today - 1, resumed_at = NOW(), resumed_by = v_by WHERE id = v_p.id;
    END IF;
    PERFORM public.fn_regular_order_log(p_business_id, v_p.regular_order_id, 'pause_removed', NULL, NULL,
        v_p.starts_on, v_p.ends_on, v_p.ends_on IS NOT NULL, p_reason, jsonb_build_object('kind', v_p.kind), v_by);
END;
$$;
REVOKE ALL ON FUNCTION public.remove_regular_order_pause(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_regular_order_pause(uuid, uuid, text) TO authenticated, service_role;

-- ── Staff: set up and change ──────────────────────────────────────────────────────────────
-- Now also: how often (p_every_weeks) and a new product. p_status 'paused' (older apps) is
-- turned into a pause from today; 'active' never removes a pause (use Resume).
DROP FUNCTION IF EXISTS public.save_regular_order(uuid, uuid, uuid, uuid, numeric[], text, text, text, date, date, text);
CREATE OR REPLACE FUNCTION public.save_regular_order(
    p_business_id uuid, p_id uuid, p_customer_id uuid, p_product_id uuid, p_day_qty numeric[],
    p_fulfilment text, p_address text, p_note text, p_starts_on date, p_ends_on date, p_status text,
    p_every_weeks integer DEFAULT NULL)
    RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_o      public.regular_orders%ROWTYPE;
    v_id     uuid;
    v_by     text := public.fn_my_name();
    v_asked  text := COALESCE(NULLIF(p_status, ''), 'active');
    v_status text;
    v_qty    numeric(12,3)[];
    v_every  smallint;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.schedules');

    IF p_day_qty IS NULL OR array_length(p_day_qty, 1) IS DISTINCT FROM 7
       OR EXISTS (SELECT 1 FROM unnest(p_day_qty) q WHERE q IS NULL OR q < 0 OR q > 100000) THEN
        RAISE EXCEPTION 'Enter a quantity (0 or more) for each day.';
    END IF;
    v_qty := ARRAY(SELECT round(q, 1) FROM unnest(p_day_qty) q);
    IF v_asked NOT IN ('active', 'paused', 'ended') THEN
        RAISE EXCEPTION 'Choose running, paused or ended.';
    END IF;
    v_status := CASE WHEN v_asked = 'paused' THEN 'active' ELSE v_asked END;
    IF v_status = 'active' AND NOT EXISTS (SELECT 1 FROM unnest(v_qty) q WHERE q > 0) THEN
        RAISE EXCEPTION 'Enter a quantity for at least one day.';
    END IF;
    IF p_every_weeks IS NOT NULL AND (p_every_weeks < 1 OR p_every_weeks > 4) THEN
        RAISE EXCEPTION 'Choose every week, or every 2, 3 or 4 weeks.';
    END IF;
    IF COALESCE(p_fulfilment, 'delivery') NOT IN ('delivery', 'pickup') THEN
        RAISE EXCEPTION 'Choose delivery or pickup.';
    END IF;
    IF p_ends_on IS NOT NULL AND p_ends_on < COALESCE(p_starts_on, public.fn_nairobi_today()) THEN
        RAISE EXCEPTION 'The end date is before the start date.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id AND business_id = p_business_id) THEN
        RAISE EXCEPTION 'Customer not found at this branch.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id AND business_id = p_business_id AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Product not found at this branch.';
    END IF;

    IF p_id IS NULL THEN
        BEGIN
            INSERT INTO public.regular_orders
                (business_id, customer_id, product_id, day_qty, every_weeks, status, fulfilment, delivery_address, note,
                 starts_on, ends_on, created_by, updated_by)
            VALUES (p_business_id, p_customer_id, p_product_id, v_qty, COALESCE(p_every_weeks, 1), v_status, COALESCE(p_fulfilment, 'delivery'),
                    NULLIF(trim(COALESCE(p_address, '')), ''), left(NULLIF(trim(COALESCE(p_note, '')), ''), 500),
                    COALESCE(p_starts_on, public.fn_nairobi_today()), p_ends_on, v_by, v_by)
            RETURNING id INTO v_id;
        EXCEPTION WHEN unique_violation THEN
            RAISE EXCEPTION 'This customer already has a regular order for this product. Change that one instead.';
        END;
        IF v_asked = 'paused' THEN
            PERFORM public.pause_regular_orders(p_business_id, ARRAY[v_id], 'indefinite', NULL, NULL, NULL, NULL, NULL, NULL);
        END IF;
        RETURN v_id;
    END IF;

    SELECT * INTO v_o FROM public.regular_orders
    WHERE id = p_id AND business_id = p_business_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Regular order not found.'; END IF;
    IF v_o.customer_id <> p_customer_id THEN
        RAISE EXCEPTION 'The customer of a regular order can''t change. End it and add one for the other customer.';
    END IF;
    -- A customer's request or change is the owner's to decide; editing it is deciding it.
    IF (v_o.status = 'requested' OR v_o.pending_day_qty IS NOT NULL)
       AND NOT public.has_permission(p_business_id, 'customers.manage') THEN
        RAISE EXCEPTION 'The customer asked for this. It needs approval by the owner or a manager.';
    END IF;
    v_every := COALESCE(p_every_weeks, v_o.every_weeks);

    BEGIN
        UPDATE public.regular_orders
        SET product_id = p_product_id,
            day_qty = v_qty, every_weeks = v_every, status = v_status, fulfilment = COALESCE(p_fulfilment, 'delivery'),
            delivery_address = NULLIF(trim(COALESCE(p_address, '')), ''),
            note = left(NULLIF(trim(COALESCE(p_note, '')), ''), 500),
            starts_on = COALESCE(p_starts_on, starts_on), ends_on = p_ends_on,
            pending_day_qty = NULL, pending_fulfilment = NULL, pending_address = NULL, pending_note = NULL, pending_since = NULL,
            decided_by = CASE WHEN v_o.status = 'requested' OR v_o.pending_day_qty IS NOT NULL THEN v_by ELSE decided_by END,
            decided_at = CASE WHEN v_o.status = 'requested' OR v_o.pending_day_qty IS NOT NULL THEN NOW() ELSE decided_at END,
            updated_by = v_by
        WHERE id = p_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'This customer already has a regular order for that product. Change that one instead.';
    END;

    IF v_asked = 'paused' AND v_status = 'active' THEN
        PERFORM public.pause_regular_orders(p_business_id, ARRAY[p_id], 'indefinite', NULL, NULL, NULL, NULL, NULL, NULL);
    END IF;

    IF v_o.status = 'requested' OR v_o.pending_day_qty IS NOT NULL THEN
        PERFORM public.fn_regular_order_tell(p_business_id, v_o.customer_id,
            'Your regular order for ' || (SELECT name FROM public.products WHERE id = p_product_id)
            || ' is confirmed: ' || public.fn_week_text(v_qty, (SELECT unit FROM public.products WHERE id = p_product_id)) || '.');
    END IF;
    PERFORM public.fn_regular_orders_quiet(p_business_id);
    RETURN p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_regular_order(uuid, uuid, uuid, uuid, numeric[], text, text, text, date, date, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_regular_order(uuid, uuid, uuid, uuid, numeric[], text, text, text, date, date, text, integer) TO authenticated, service_role;

-- ── One day: a different amount can't be set on a paused day ─────────────────────────────
CREATE OR REPLACE FUNCTION public.set_regular_order_day(
    p_business_id uuid, p_order_ids uuid[], p_day date, p_action text, p_qty numeric, p_message text)
    RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_by      text := public.fn_my_name();
    v_msg     text := left(NULLIF(trim(COALESCE(p_message, '')), ''), 1000);
    v_today   date := public.fn_nairobi_today();
    v_o       public.regular_orders%ROWTYPE;
    v_cust    uuid;
    v_in_app  boolean := FALSE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.schedules');
    IF p_action NOT IN ('change', 'skip', 'reset') THEN RAISE EXCEPTION 'Unknown action.'; END IF;
    IF p_day IS NULL OR p_day < v_today - 31 OR p_day > v_today + 366 THEN RAISE EXCEPTION 'Choose a day within the next year.'; END IF;
    IF p_action = 'change' AND (p_qty IS NULL OR p_qty < 0 OR p_qty > 100000) THEN RAISE EXCEPTION 'Enter a quantity of 0 or more.'; END IF;
    IF p_action = 'change' AND p_day < v_today THEN RAISE EXCEPTION 'That day has passed. Skip it or mark it delivered.'; END IF;
    IF COALESCE(array_length(p_order_ids, 1), 0) = 0 THEN RAISE EXCEPTION 'Choose an order.'; END IF;

    FOR v_o IN SELECT * FROM public.regular_orders
               WHERE id = ANY(p_order_ids) AND business_id = p_business_id AND deleted_at IS NULL FOR UPDATE
    LOOP
        IF v_cust IS NOT NULL AND v_cust <> v_o.customer_id THEN
            RAISE EXCEPTION 'Change one customer at a time.';
        END IF;
        v_cust := v_o.customer_id;
        IF EXISTS (SELECT 1 FROM public.regular_order_days WHERE regular_order_id = v_o.id AND day = p_day AND status = 'delivered') THEN
            RAISE EXCEPTION 'Already delivered that day. To undo, refund the sale in the Sales Log.';
        END IF;
        IF p_action = 'change' AND p_qty > 0 AND (public.fn_regular_order_pause_on(v_o.id, p_day)).id IS NOT NULL THEN
            RAISE EXCEPTION 'This order is paused that day. Remove the pause first.';
        END IF;

        IF p_action = 'reset' THEN
            DELETE FROM public.regular_order_days WHERE regular_order_id = v_o.id AND day = p_day;
        ELSE
            INSERT INTO public.regular_order_days (business_id, regular_order_id, day, status, quantity, message, by_name)
            VALUES (p_business_id, v_o.id, p_day,
                    CASE WHEN p_action = 'skip' OR p_qty = 0 THEN 'skipped' ELSE 'changed' END,
                    CASE WHEN p_action = 'skip' THEN 0 ELSE round(p_qty, 1) END, v_msg, v_by)
            ON CONFLICT (regular_order_id, day) DO UPDATE
            SET status = EXCLUDED.status, quantity = EXCLUDED.quantity, message = EXCLUDED.message, by_name = EXCLUDED.by_name;
        END IF;
    END LOOP;
    IF v_cust IS NULL THEN RAISE EXCEPTION 'Regular order not found.'; END IF;

    IF v_msg IS NOT NULL THEN
        v_in_app := public.fn_regular_order_tell(p_business_id, v_cust, v_msg);
    END IF;
    PERFORM public.fn_regular_orders_quiet(p_business_id);
    RETURN (SELECT jsonb_build_object('inApp', v_in_app, 'phone', c.phone, 'name', c.name, 'text', v_msg)
            FROM public.customers c WHERE c.id = v_cust);
END;
$$;
REVOKE ALL ON FUNCTION public.set_regular_order_day(uuid, uuid[], date, text, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_regular_order_day(uuid, uuid[], date, text, numeric, text) TO authenticated, service_role;

-- ── Delivered: never on a paused day ─────────────────────────────────────────────────────
-- Same as 20261217001, plus: a paused day is refused (no sale, so no debt, invoice line, payment
-- prompt or rider job for it), and the day records the product it was sold as.
CREATE OR REPLACE FUNCTION public.deliver_regular_orders(
    p_business_id uuid, p_customer_id uuid, p_day date, p_lines jsonb, p_payment_method text,
    p_rider_name text, p_rider_pay numeric, p_reference_id text, p_note text, p_payment_ref text DEFAULT NULL)
    RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_today    date := public.fn_nairobi_today();
    v_by       text := public.fn_my_name();
    v_c        public.customers%ROWTYPE;
    v_line     jsonb;
    v_o        public.regular_orders%ROWTYPE;
    v_p        public.products%ROWTYPE;
    v_qty      numeric(12,3);
    v_items    jsonb := '[]'::jsonb;
    v_done     jsonb := '[]'::jsonb;
    v_subtotal numeric(14,2) := 0;
    v_tax      numeric(14,2) := 0;
    v_final    numeric(14,2);
    v_delivery boolean := FALSE;
    v_tx       uuid;
    v_method   public.payment_method;
    v_ref      text := NULLIF(trim(COALESCE(p_reference_id, '')), '');
    v_note     text;
    v_pref     text := public.fn_tidy_payment_ref(p_payment_ref);
BEGIN
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale');
    IF v_ref IS NULL THEN RAISE EXCEPTION 'Missing reference.'; END IF;

    -- Already recorded (a double tap or a retry after a dropped connection).
    SELECT id INTO v_tx FROM public.transactions
    WHERE business_id = p_business_id AND reference_id = v_ref AND deleted_at IS NULL;
    IF FOUND THEN RETURN v_tx; END IF;

    IF p_day IS NULL OR p_day > v_today THEN RAISE EXCEPTION 'You can only mark today or an earlier day delivered.'; END IF;
    IF p_day < v_today - 31 THEN RAISE EXCEPTION 'That day is too long ago. Record it as a normal sale.'; END IF;
    BEGIN
        v_method := p_payment_method::public.payment_method;
    EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Choose how it was paid.';
    END;
    IF v_method NOT IN ('Credit_Debt', 'Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'Choose how it was paid.';
    END IF;
    -- Money first: M-Pesa, Airtel and bank need the payment's code before the day is marked delivered.
    IF v_method IN ('M-Pesa', 'Airtel Money', 'Bank') THEN
        IF v_pref IS NULL THEN
            RAISE EXCEPTION 'Enter the % code of the payment first. Not paid yet? Choose Credit.',
                CASE v_method WHEN 'Bank' THEN 'bank' ELSE v_method::text END;
        END IF;
        PERFORM set_config('isms.payment_ref', v_pref, true);
        PERFORM set_config('isms.need_payment_ref', 'on', true);
    ELSE
        PERFORM set_config('isms.payment_ref', '', true);
    END IF;
    IF COALESCE(p_rider_pay, 0) < 0 THEN RAISE EXCEPTION 'Rider pay can''t be negative.'; END IF;

    SELECT * INTO v_c FROM public.customers WHERE id = p_customer_id AND business_id = p_business_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer not found at this branch.'; END IF;
    IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
        RAISE EXCEPTION 'Nothing to deliver.';
    END IF;

    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
        v_qty := round(COALESCE((v_line->>'quantity')::numeric, 0), 3);
        CONTINUE WHEN v_qty <= 0;
        IF v_qty > 100000 THEN RAISE EXCEPTION 'Check the quantities.'; END IF;
        SELECT * INTO v_o FROM public.regular_orders
        WHERE id = (v_line->>'orderId')::uuid AND business_id = p_business_id
          AND customer_id = p_customer_id AND deleted_at IS NULL
        FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Regular order not found for this customer.'; END IF;
        IF v_o.status IN ('requested', 'declined') THEN RAISE EXCEPTION 'That regular order is not approved.'; END IF;
        IF v_o.status = 'paused' OR (public.fn_regular_order_pause_on(v_o.id, p_day)).id IS NOT NULL THEN
            RAISE EXCEPTION 'This regular order is paused on that day, so nothing is due. Resume it first, or record a normal sale.';
        END IF;
        IF EXISTS (SELECT 1 FROM public.regular_order_days WHERE regular_order_id = v_o.id AND day = p_day AND status = 'delivered') THEN
            RAISE EXCEPTION 'Already marked delivered for that day.';
        END IF;
        SELECT * INTO v_p FROM public.products WHERE id = v_o.product_id AND deleted_at IS NULL;
        IF NOT FOUND THEN RAISE EXCEPTION 'A product on this order was removed.'; END IF;

        v_items := v_items || jsonb_build_array(jsonb_build_object(
            'product_id', v_p.id, 'product_name', v_p.name, 'unit_price', v_p.price,
            'quantity', v_qty, 'discount_percentage', 0));
        v_done := v_done || jsonb_build_array(jsonb_build_object('orderId', v_o.id, 'quantity', v_qty, 'productId', v_p.id));
        v_subtotal := v_subtotal + round(v_p.price * v_qty, 2);
        v_delivery := v_delivery OR v_o.fulfilment = 'delivery';
    END LOOP;
    IF jsonb_array_length(v_items) = 0 THEN RAISE EXCEPTION 'Enter a quantity to deliver.'; END IF;

    -- VAT exactly as the till: only with KRA eTIMS connected and tax switched on.
    IF public.vat_allowed(p_business_id) THEN
        v_tax := round(v_subtotal * COALESCE((SELECT tax_percentage FROM public.businesses WHERE id = p_business_id), 0) / 100, 2);
    END IF;
    v_final := v_subtotal + v_tax;
    v_note := 'Regular order for ' || to_char(p_day, 'Dy DD Mon') || COALESCE('. ' || NULLIF(trim(COALESCE(p_note, '')), ''), '');

    v_tx := public.process_customer_transaction(
        p_business_id, p_customer_id, v_c.name, NULL, v_by,
        v_subtotal, 0, v_tax, v_final,
        CASE WHEN v_method = 'Credit_Debt' THEN 0 ELSE v_final END,
        v_method, NOW(), v_note,
        v_delivery, 0, NULLIF(trim(COALESCE(p_rider_name, '')), ''), v_ref, v_items,
        'free', CASE WHEN v_delivery THEN COALESCE(p_rider_pay, 0) ELSE 0 END, NULL);

    IF v_delivery THEN
        UPDATE public.transactions SET delivery_status = 'delivered', delivered_at = NOW()
        WHERE id = v_tx AND delivery_status IS DISTINCT FROM 'delivered';
    END IF;

    INSERT INTO public.regular_order_days (business_id, regular_order_id, day, status, quantity, transaction_id, by_name, message, product_id)
    SELECT p_business_id, (d->>'orderId')::uuid, p_day, 'delivered', (d->>'quantity')::numeric, v_tx, v_by, NULL, (d->>'productId')::uuid
    FROM jsonb_array_elements(v_done) d
    ON CONFLICT (regular_order_id, day) DO UPDATE
    SET status = 'delivered', quantity = EXCLUDED.quantity, transaction_id = EXCLUDED.transaction_id,
        by_name = EXCLUDED.by_name, message = NULL, product_id = EXCLUDED.product_id;

    PERFORM set_config('isms.payment_ref', '', true);
    PERFORM set_config('isms.need_payment_ref', '', true);
    PERFORM public.fn_regular_orders_quiet(p_business_id);
    RETURN v_tx;
END;
$$;
REVOKE ALL ON FUNCTION public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text) TO authenticated, service_role;

-- ── Customer's website page: show pauses ──────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_regular_orders() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
    v_me    record;
    v_today date := public.fn_nairobi_today();
BEGIN
    SELECT * INTO v_me FROM public.fn_my_store_customer();
    IF v_me.account_id IS NULL OR v_me.customer_id IS NULL THEN
        RETURN jsonb_build_object('orders', '[]'::jsonb, 'days', '[]'::jsonb, 'today', v_today);
    END IF;

    RETURN jsonb_build_object(
        'today', v_today,
        'orders', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', o.id, 'productId', o.product_id, 'productName', p.name, 'unit', COALESCE(p.unit, ''),
                'price', p.price, 'dayQty', to_jsonb(o.day_qty), 'everyWeeks', o.every_weeks, 'status', o.status,
                'fulfilment', o.fulfilment, 'address', o.delivery_address, 'note', o.note,
                'pendingDayQty', to_jsonb(o.pending_day_qty), 'pendingFulfilment', o.pending_fulfilment,
                'pendingAddress', o.pending_address, 'pendingNote', o.pending_note, 'decisionNote', o.decision_note,
                'pausedToday', (o.status = 'active' AND (public.fn_regular_order_pause_on(o.id, v_today)).id IS NOT NULL),
                'resumesOn', CASE WHEN o.status = 'active' THEN public.fn_regular_order_free_from(o.id, v_today) END)
                ORDER BY p.name)
            FROM public.regular_orders o JOIN public.products p ON p.id = o.product_id
            WHERE o.customer_id = v_me.customer_id AND o.business_id = v_me.business_id AND o.deleted_at IS NULL
              AND (o.status IN ('requested', 'active', 'paused') OR o.decided_at > NOW() - INTERVAL '14 days')), '[]'::jsonb),
        -- The coming two weeks, plus the last week's skips and deliveries.
        'days', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('orderId', l.order_id, 'day', l.day, 'state', l.state,
                                                'quantity', l.quantity, 'message', l.message) ORDER BY l.day)
            FROM public.fn_regular_order_lines(v_me.business_id, v_today - 7, v_today + 13) l
            WHERE l.customer_id = v_me.customer_id
              AND (l.day >= v_today OR l.state IN ('skipped', 'delivered'))), '[]'::jsonb)
    );
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_regular_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_regular_orders() TO authenticated;

-- A business on an ended plan is read-only here too, like regular_orders itself.
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.regular_order_pauses;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.regular_order_pauses
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.regular_order_history;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.regular_order_history
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
