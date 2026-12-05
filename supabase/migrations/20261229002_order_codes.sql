-- destructive-ok: the old number moves to order_seq, and a new text column keeps the name order_number, so older apps still read order_number (they now get the code).
-- Website orders get a 5-character code (letters and digits mixed, e.g. K7M2Q) instead of
-- 1, 2, 3. The old running number stays as order_seq (internal only). The new text column
-- keeps the name order_number, so every message, email, receipt and search that already
-- prints order_number now prints the code.

CREATE OR REPLACE FUNCTION public.fn_new_order_code() RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'public'
AS $$
DECLARE
    -- No 0/O, 1/I/L: they are misread on a phone or over a call.
    v_letters CONSTANT text := 'ABCDEFGHJKMNPQRSTUVWXYZ';
    v_digits  CONSTANT text := '23456789';
    v_all     CONSTANT text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_code    text;
    v_try     integer := 0;
BEGIN
    LOOP
        v_code := '';
        FOR i IN 1..5 LOOP
            v_code := v_code || substr(v_all, 1 + floor(random() * length(v_all))::int, 1);
        END LOOP;
        -- Always a mix: at least one letter and one digit.
        IF v_code ~ '[A-Z]' AND v_code ~ '[2-9]'
           AND NOT EXISTS (SELECT 1 FROM public.online_orders WHERE order_number = v_code) THEN
            RETURN v_code;
        END IF;
        v_try := v_try + 1;
        IF v_try > 200 THEN
            RAISE EXCEPTION 'Could not make a new order code';
        END IF;
    END LOOP;
END;
$$;

ALTER TABLE public.online_orders ALTER COLUMN order_number DROP DEFAULT;
ALTER TABLE public.online_orders RENAME COLUMN order_number TO order_seq;
ALTER TABLE public.online_orders RENAME CONSTRAINT online_orders_order_number_key TO online_orders_order_seq_key;
ALTER SEQUENCE public.online_orders_order_number_seq RENAME TO online_orders_order_seq_seq;
ALTER TABLE public.online_orders ALTER COLUMN order_seq SET DEFAULT nextval('public.online_orders_order_seq_seq'::regclass);

ALTER TABLE public.online_orders ADD COLUMN order_number text;
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT id FROM public.online_orders ORDER BY order_seq LOOP
        UPDATE public.online_orders SET order_number = public.fn_new_order_code() WHERE id = r.id;
    END LOOP;
END $$;
ALTER TABLE public.online_orders ALTER COLUMN order_number SET NOT NULL;
ALTER TABLE public.online_orders ALTER COLUMN order_number SET DEFAULT public.fn_new_order_code();
ALTER TABLE public.online_orders ADD CONSTRAINT online_orders_order_number_key UNIQUE (order_number);

GRANT EXECUTE ON FUNCTION public.fn_new_order_code() TO authenticated, service_role;

-- Search treated the number as a whole number. Patch it in place, and fail loudly if the text
-- it expects has changed.
DO $$
DECLARE
    v_def text;
    v_new text;
BEGIN
    -- Search: a typed code (with or without #) finds the order.
    SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'global_search';
    v_new := replace(v_def, 'v_int IS NOT NULL AND o.order_number = v_int', 'o.order_number = upper(ltrim(v_q, ''#''))');
    IF v_new = v_def THEN RAISE EXCEPTION 'global_search: order_number match not found'; END IF;
    EXECUTE v_new;
END $$;
