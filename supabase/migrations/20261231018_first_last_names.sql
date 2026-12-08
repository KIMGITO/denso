-- People have a first name and a last name (owner, 2026-12-08).
--
-- users, customers, customer_accounts (website logins), employees, invitations and suppliers (the contact person; suppliers.company is
-- the business) get first_name + last_name. `name` stays and is always "First Last", so receipts,
-- reports, search, sale snapshots and every older function keep reading one field.
--
-- * First name is required (name is NOT NULL and never blank); last name is optional
--   (walk-in customers and riders often give one name).
-- * One trigger keeps the three in step whichever way a row is written:
--     - first_name/last_name given or changed -> name = "First Last";
--     - only name given or changed (older code, RPCs taking p_name) -> split it:
--       first word = first name, the rest = last name.
--   Customers that are not individuals (business, institution, other) keep the whole name as the
--   first name and no last name.
-- * Existing rows are split the same way (first word / rest), so old records keep reading.
-- * Sign-up (handle_new_user) reads first_name/last_name, then Google's given_name/family_name,
--   then the old name/full_name.
-- The trigger is named trg_aa_* so it runs before the other BEFORE triggers on these tables
-- (trg_guard_customer_balances must see a first/last change as a name change).

-- ------------------------------------------------------------------ helpers
-- One name part, tidied: single spaces, trimmed, NULL when blank.
CREATE OR REPLACE FUNCTION public.fn_clean_name(p text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT NULLIF(btrim(regexp_replace(COALESCE(p, ''), '\s+', ' ', 'g')), '') $$;
GRANT EXECUTE ON FUNCTION public.fn_clean_name(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_split_person_name(p_name text, p_whole boolean DEFAULT false)
RETURNS text[]
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    WITH n AS (SELECT NULLIF(btrim(regexp_replace(COALESCE(p_name, ''), '\s+', ' ', 'g')), '') AS v)
    SELECT CASE
        WHEN v IS NULL THEN ARRAY[NULL, NULL]::text[]
        WHEN p_whole OR position(' ' IN v) = 0 THEN ARRAY[v, NULL]::text[]
        ELSE ARRAY[split_part(v, ' ', 1), substr(v, position(' ' IN v) + 1)]::text[]
    END FROM n;
$$;
GRANT EXECUTE ON FUNCTION public.fn_split_person_name(text, boolean) TO authenticated, service_role;

-- ------------------------------------------------------------------ sync trigger
CREATE OR REPLACE FUNCTION public.fn_sync_person_names()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_first text := NULLIF(btrim(regexp_replace(COALESCE(NEW.first_name, ''), '\s+', ' ', 'g')), '');
    v_last  text := NULLIF(btrim(regexp_replace(COALESCE(NEW.last_name, ''), '\s+', ' ', 'g')), '');
    v_whole boolean := TG_TABLE_NAME = 'customers'
                       AND COALESCE(to_jsonb(NEW)->>'customer_type', 'individual') <> 'individual';
    v_given boolean;
    v_parts text[];
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_given := v_first IS NOT NULL;
    ELSE
        v_given := v_first IS NOT NULL
                   AND (NEW.first_name IS DISTINCT FROM OLD.first_name OR NEW.last_name IS DISTINCT FROM OLD.last_name);
    END IF;

    IF v_given THEN
        NEW.first_name := v_first;
        NEW.last_name := v_last;
        NEW.name := concat_ws(' ', v_first, v_last);
    ELSIF TG_OP = 'INSERT' OR NEW.name IS DISTINCT FROM OLD.name OR v_first IS NULL THEN
        -- Only the full name came in (or the first name was blanked): split the full name.
        v_parts := public.fn_split_person_name(NEW.name, v_whole);
        IF v_parts[1] IS NOT NULL THEN
            NEW.first_name := v_parts[1];
            NEW.last_name := v_parts[2];
            NEW.name := concat_ws(' ', v_parts[1], v_parts[2]);
        ELSIF TG_OP = 'UPDATE' THEN
            -- Blank name and blank first name: keep what was there.
            NEW.first_name := OLD.first_name;
            NEW.last_name := OLD.last_name;
            NEW.name := OLD.name;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------ columns, backfill, trigger
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['users', 'customers', 'customer_accounts', 'employees', 'invitations', 'suppliers'] LOOP
        EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS first_name text, ADD COLUMN IF NOT EXISTS last_name text', t);
        -- Split existing names without firing audit / updated_at / cache triggers.
        EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', t);
        IF t = 'customers' THEN
            EXECUTE 'UPDATE public.customers c SET first_name = s[1], last_name = s[2]
                     FROM (SELECT id, public.fn_split_person_name(name, COALESCE(customer_type, ''individual'') <> ''individual'') s
                           FROM public.customers WHERE first_name IS NULL) x
                     WHERE c.id = x.id';
        ELSE
            EXECUTE format('UPDATE public.%I SET first_name = (public.fn_split_person_name(name))[1],
                                                 last_name  = (public.fn_split_person_name(name))[2]
                            WHERE first_name IS NULL', t);
        END IF;
        EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
        EXECUTE format('DROP TRIGGER IF EXISTS trg_aa_person_names ON public.%I', t);
        EXECUTE format('CREATE TRIGGER trg_aa_person_names BEFORE INSERT OR UPDATE ON public.%I
                        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_person_names()', t);
    END LOOP;
END;
$$;

COMMENT ON COLUMN public.users.first_name IS 'Required. name is kept as "First Last" by trg_aa_person_names.';
COMMENT ON COLUMN public.users.last_name IS 'Optional.';
COMMENT ON COLUMN public.customers.first_name IS 'Required. Non-individual customers hold the whole name here. name is kept as "First Last".';
COMMENT ON COLUMN public.suppliers.first_name IS 'Contact person first name. name is kept as "First Last"; company is the business.';

-- ------------------------------------------------------------------ customers: capitals and the website copy
-- Customer names are capitalised (fn_capitalize_customer_name); the parts get the same treatment so
-- name stays "First Last". It runs after trg_aa_person_names.
CREATE OR REPLACE FUNCTION public.fn_capitalize_customer_name()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_TABLE_NAME = 'customers' THEN
        NEW.name := public.fn_capitalize_words(NEW.name);
        NEW.first_name := public.fn_capitalize_words(NEW.first_name);
        NEW.last_name := public.fn_capitalize_words(NEW.last_name);
    ELSE
        NEW.customer_name := public.fn_capitalize_words(NEW.customer_name);
    END IF;
    RETURN NEW;
END;
$$;

-- The website login copy follows the customer record, name parts included.
CREATE OR REPLACE FUNCTION public.fn_customer_to_account()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    UPDATE public.customer_accounts a
    SET name = NEW.name,
        first_name = NEW.first_name,
        last_name = NEW.last_name,
        phone = NEW.phone,
        delivery_address = NEW.delivery_address,
        delivery_building = NEW.delivery_building,
        delivery_landmark = NEW.delivery_landmark,
        delivery_notes = NEW.delivery_notes,
        delivery_zone_id = COALESCE(NEW.delivery_zone_id, a.delivery_zone_id)
    WHERE a.customer_id = NEW.id
      AND (a.name, a.first_name, a.last_name, a.phone, a.delivery_address, a.delivery_building, a.delivery_landmark,
           a.delivery_notes, a.delivery_zone_id)
          IS DISTINCT FROM
          (NEW.name, NEW.first_name, NEW.last_name, NEW.phone, NEW.delivery_address, NEW.delivery_building,
           NEW.delivery_landmark, NEW.delivery_notes, COALESCE(NEW.delivery_zone_id, a.delivery_zone_id));
    RETURN NULL;
END;
$$;

-- ------------------------------------------------------------------ sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_phone TEXT := COALESCE(NEW.raw_user_meta_data->>'phone', NEW.phone);
    m jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_first TEXT := NULLIF(btrim(COALESCE(m->>'first_name', m->>'given_name', '')), '');
    v_last  TEXT := NULLIF(btrim(COALESCE(m->>'last_name', m->>'family_name', '')), '');
    v_name  TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM public.users u WHERE u.phone = v_phone AND u.id <> NEW.id) THEN
        v_phone := NULL;
    END IF;
    v_name := COALESCE(
        CASE WHEN v_first IS NOT NULL THEN concat_ws(' ', v_first, v_last) END,
        NULLIF(m->>'name', ''),
        NULLIF(m->>'full_name', ''),
        NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
        'User'
    );

    -- first_name NULL -> the names trigger splits v_name.
    INSERT INTO public.users (id, auth_user_id, name, first_name, last_name, email, phone, is_verified)
    VALUES (NEW.id, NEW.id, v_name, v_first, CASE WHEN v_first IS NOT NULL THEN v_last END, NEW.email, v_phone, FALSE)
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        phone = COALESCE(public.users.phone, EXCLUDED.phone);

    RETURN NEW;
END;
$$;
ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

-- ------------------------------------------------------------------ functions that take a name
-- Each takes optional p_first_name / p_last_name after its old parameters. Given, they are stored as
-- typed ("Mary Ann" + "Wanjiku"); left out (older app versions), p_name is used and split.

DROP FUNCTION IF EXISTS public.update_my_profile(text, text, text, text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.update_my_profile(p_name text, p_phone text, p_address text, p_building text, p_landmark text, p_notes text, p_zone_id uuid DEFAULT NULL::uuid, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_first TEXT := public.fn_clean_name(p_first_name);
    v_last  TEXT := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name TEXT := left(COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g')), 100);
    v_phone TEXT := public.fn_normalize_phone(p_phone);
    v_account public.customer_accounts%ROWTYPE;
    v_zone UUID;
BEGIN
    IF v_name = '' THEN
        RAISE EXCEPTION 'Please enter your first name.';
    END IF;
    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'Please enter a valid phone number, like 0712 345 678.';
    END IF;

    SELECT * INTO v_account FROM public.customer_accounts WHERE id = auth.uid() FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Please finish setting up your account first.';
    END IF;

    SELECT z.id INTO v_zone FROM public.delivery_zones z
    WHERE z.id = p_zone_id AND z.business_id = v_account.business_id AND z.active;

    UPDATE public.customer_accounts
    SET name = v_name, first_name = COALESCE(v_first, first_name), last_name = CASE WHEN v_first IS NOT NULL THEN v_last ELSE last_name END,
        phone = v_phone,
        delivery_address = left(NULLIF(trim(COALESCE(p_address, '')), ''), 200),
        delivery_building = left(NULLIF(trim(COALESCE(p_building, '')), ''), 120),
        delivery_landmark = left(NULLIF(trim(COALESCE(p_landmark, '')), ''), 120),
        delivery_notes = left(NULLIF(trim(COALESCE(p_notes, '')), ''), 300),
        delivery_zone_id = COALESCE(v_zone, delivery_zone_id)
    WHERE id = v_account.id;

    UPDATE public.customers
    SET name = v_name, first_name = COALESCE(v_first, first_name), last_name = CASE WHEN v_first IS NOT NULL THEN v_last ELSE last_name END,
        phone = v_phone,
        delivery_address = p_address,
        delivery_building = p_building,
        delivery_landmark = p_landmark,
        delivery_notes = p_notes,
        delivery_zone_id = COALESCE(v_zone, delivery_zone_id)
    WHERE id = v_account.customer_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.update_my_profile(text, text, text, text, text, text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_profile(text, text, text, text, text, text, uuid, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.update_my_account(text, text, text, text);
CREATE OR REPLACE FUNCTION public.update_my_account(p_name text, p_phone text, p_address text, p_notes text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_account public.customer_accounts%ROWTYPE;
BEGIN
    SELECT * INTO v_account FROM public.customer_accounts WHERE id = auth.uid();
    PERFORM public.update_my_profile(p_name, p_phone, p_address, v_account.delivery_building,
                                     v_account.delivery_landmark, p_notes, NULL, p_first_name, p_last_name);
END;
$function$;
REVOKE ALL ON FUNCTION public.update_my_account(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_account(text, text, text, text, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.fn_create_customer_account(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.fn_create_customer_account(p_uid uuid, p_slug text, p_name text, p_phone text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid UUID := p_uid;
    v_business_id UUID;
    v_customer_id UUID;
    v_email TEXT;
    v_first TEXT := public.fn_clean_name(p_first_name);
    v_last  TEXT := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name TEXT := left(COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g')), 100);
    v_phone TEXT := public.fn_normalize_phone(p_phone);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.';
    END IF;
    -- The page and the auth listener can both call this right after sign-up.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::TEXT, 0));
    IF EXISTS (SELECT 1 FROM public.customer_accounts WHERE id = v_uid) THEN
        RETURN v_uid;
    END IF;
    IF v_name = '' THEN
        RAISE EXCEPTION 'Please enter your first name.';
    END IF;
    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'Please enter a valid phone number, like 0712 345 678.';
    END IF;

    SELECT id INTO v_business_id
    FROM public.businesses
    WHERE website_slug = p_slug AND deleted_at IS NULL;
    IF v_business_id IS NULL THEN
        RAISE EXCEPTION 'This shop is not available.';
    END IF;

    SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

    INSERT INTO public.customers (business_id, name, first_name, last_name, phone, email, description, last_modified_by)
    VALUES (v_business_id, v_name, v_first, v_last, v_phone, v_email, 'Website account', 'website')
    RETURNING id, name, first_name, last_name, phone INTO v_customer_id, v_name, v_first, v_last, v_phone;

    INSERT INTO public.customer_accounts (id, business_id, customer_id, name, first_name, last_name, phone, email)
    VALUES (v_uid, v_business_id, v_customer_id, v_name, v_first, v_last, v_phone, v_email);

    RETURN v_uid;
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_create_customer_account(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_create_customer_account(uuid, text, text, text, text, text) TO service_role;

DROP FUNCTION IF EXISTS public.create_customer_account(text, text, text);
CREATE OR REPLACE FUNCTION public.create_customer_account(p_slug text, p_name text, p_phone text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT public.fn_create_customer_account(auth.uid(), p_slug, p_name, p_phone, p_first_name, p_last_name);
$function$;
REVOKE ALL ON FUNCTION public.create_customer_account(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_account(text, text, text, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.merge_customers(uuid, uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.merge_customers(p_keep_id uuid, p_merge_id uuid, p_name text, p_phone text, p_email text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_keep  public.customers%ROWTYPE;
    v_merge public.customers%ROWTYPE;
    v_first TEXT := public.fn_clean_name(p_first_name);
    v_last  TEXT := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name  TEXT := left(COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), trim(COALESCE(p_name, ''))), 100);
    v_phone TEXT := trim(COALESCE(p_phone, ''));
    v_by    TEXT;
    v_fk    RECORD;
    v_count BIGINT;
    v_moved JSONB := '{}'::jsonb;
    v_debt  NUMERIC(14,2);
    v_wallet NUMERIC(14,2);
    v_offset NUMERIC(14,2);
    v_merge_id UUID := uuid_generate_v4();
    v_open RECORD;
    v_applied NUMERIC(14,2);
    v_left NUMERIC(14,2);
BEGIN
    IF p_keep_id IS NULL OR p_merge_id IS NULL OR p_keep_id = p_merge_id THEN
        RAISE EXCEPTION 'Please choose two different customers.';
    END IF;

    -- A fixed lock order, so two people merging the same pair can't deadlock.
    PERFORM 1 FROM public.customers WHERE id IN (p_keep_id, p_merge_id) ORDER BY id FOR UPDATE;

    SELECT * INTO v_keep FROM public.customers WHERE id = p_keep_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'The customer to keep was not found.';
    END IF;
    SELECT * INTO v_merge FROM public.customers WHERE id = p_merge_id AND deleted_at IS NULL;
    IF NOT FOUND OR v_merge.business_id <> v_keep.business_id THEN
        RAISE EXCEPTION 'The customer to merge was not found.';
    END IF;

    PERFORM public.assert_permission(v_keep.business_id, 'customers.manage');

    IF v_name = '' THEN
        RAISE EXCEPTION 'Please choose a name.';
    END IF;
    IF v_phone = '' THEN
        RAISE EXCEPTION 'Please choose a phone number.';
    END IF;

    v_by := COALESCE((SELECT name FROM public.users WHERE auth_user_id = auth.uid()), 'system');

    -- Every table pointing at customers moves across, including any added later.
    FOR v_fk IN
        SELECT c.conrelid AS tbl, c.conrelid::regclass::text AS tbl_name, a.attname AS col
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
        WHERE c.contype = 'f'
          AND c.confrelid = 'public.customers'::regclass
          AND c.conrelid <> 'public.customers'::regclass
    LOOP
        EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', v_fk.tbl_name, v_fk.col, v_fk.col)
            USING p_keep_id, p_merge_id;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        IF v_count > 0 THEN
            v_moved := v_moved || jsonb_build_object(v_fk.tbl_name, v_count);
        END IF;

        -- Reports read the name saved on each row.
        IF EXISTS (SELECT 1 FROM pg_attribute
                   WHERE attrelid = v_fk.tbl AND attname = 'customer_name' AND NOT attisdropped) THEN
            EXECUTE format('UPDATE %s SET customer_name = $1 WHERE %I = $2 AND customer_name IS DISTINCT FROM $1',
                           v_fk.tbl_name, v_fk.col)
                USING v_name, p_keep_id;
        END IF;
    END LOOP;

    -- Tracked report items hold the id as text.
    UPDATE public.report_tracked_items t
    SET item_key = p_keep_id::TEXT, label = v_name
    WHERE t.item_type = 'customer' AND t.item_key = p_merge_id::TEXT
      AND NOT EXISTS (SELECT 1 FROM public.report_tracked_items o
                      WHERE o.business_id = t.business_id AND o.item_type = 'customer'
                        AND o.item_key = p_keep_id::TEXT);
    DELETE FROM public.report_tracked_items
    WHERE item_type = 'customer' AND item_key = p_merge_id::TEXT AND business_id = v_keep.business_id;

    -- Wallet money clears debt first, because a customer can't hold debt and wallet together.
    v_debt   := v_keep.debt_balance + v_merge.debt_balance;
    v_wallet := v_keep.wallet_balance + v_merge.wallet_balance;
    v_offset := LEAST(v_debt, v_wallet);
    v_debt   := v_debt - v_offset;
    v_wallet := v_wallet - v_offset;

    UPDATE public.customers
    SET merged_into_id = p_keep_id,
        deleted_at = NOW(),
        debt_balance = 0,
        wallet_balance = 0,
        loyalty_points = 0,
        purchases_count = 0,
        last_modified_by = v_by
    WHERE id = p_merge_id;

    -- Records merged into this one earlier now point at the record that survives.
    UPDATE public.customers SET merged_into_id = p_keep_id WHERE merged_into_id = p_merge_id;

    UPDATE public.customers
    SET name = v_name, first_name = COALESCE(v_first, first_name), last_name = CASE WHEN v_first IS NOT NULL THEN v_last ELSE last_name END,
        phone = v_phone,
        email = NULLIF(trim(COALESCE(p_email, '')), ''),
        debt_balance = v_debt,
        wallet_balance = v_wallet,
        loyalty_points = v_keep.loyalty_points + v_merge.loyalty_points,
        tier = GREATEST(v_keep.tier, v_merge.tier),
        purchases_count = v_keep.purchases_count + v_merge.purchases_count,
        join_date = LEAST(v_keep.join_date, v_merge.join_date),
        -- An opt-out on either record stands, and so does agreeing to offers.
        notify_service = v_keep.notify_service AND v_merge.notify_service,
        notify_promotions = v_keep.notify_promotions OR v_merge.notify_promotions,
        last_modified_by = v_by
    WHERE id = p_keep_id;

    -- The wallet money used on debt also settles the oldest open debts, so they match the balance.
    v_left := v_offset;
    FOR v_open IN
        SELECT id, balance FROM public.credit_payments
        WHERE customer_id = p_keep_id AND status IN ('Open', 'Partial')
        ORDER BY created_at
    LOOP
        EXIT WHEN v_left <= 0;
        v_applied := LEAST(v_left, v_open.balance);
        v_left := v_left - v_applied;
        UPDATE public.credit_payments
        SET amount_paid = amount_paid + v_applied,
            status = CASE WHEN amount_paid + v_applied >= amount_owed
                          THEN 'Settled'::public.credit_status ELSE 'Partial'::public.credit_status END,
            settled_at = CASE WHEN amount_paid + v_applied >= amount_owed THEN NOW() END
        WHERE id = v_open.id;
    END LOOP;

    IF v_merge.debt_balance > 0 THEN
        INSERT INTO public.customer_ledger
            (business_id, customer_id, type, amount, wallet_balance, debt_balance, recorded_by, note, reference_id)
        VALUES (v_keep.business_id, p_keep_id, 'debt_adjustment', v_merge.debt_balance, v_wallet, v_debt, v_by,
                'Debt moved from merged record: ' || v_merge.name, 'merge-debt-' || v_merge_id);
    END IF;
    IF v_merge.wallet_balance > 0 THEN
        INSERT INTO public.customer_ledger
            (business_id, customer_id, type, amount, wallet_balance, debt_balance, recorded_by, note, reference_id)
        VALUES (v_keep.business_id, p_keep_id, 'wallet_topup', v_merge.wallet_balance, v_wallet, v_debt, v_by,
                'Wallet moved from merged record: ' || v_merge.name, 'merge-wallet-' || v_merge_id);
    END IF;

    INSERT INTO public.customer_merges
        (id, business_id, kept_customer_id, merged_customer_id, kept_before, merged_before, moved_rows, merged_by)
    VALUES (v_merge_id, v_keep.business_id, p_keep_id, p_merge_id, to_jsonb(v_keep), to_jsonb(v_merge), v_moved, v_by);

    RETURN jsonb_build_object(
        'keepId', p_keep_id,
        'debt', v_debt,
        'wallet', v_wallet,
        'points', v_keep.loyalty_points + v_merge.loyalty_points,
        'movedRows', v_moved
    );
END;
$function$;
REVOKE ALL ON FUNCTION public.merge_customers(uuid, uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_customers(uuid, uuid, text, text, text, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.create_invitation(uuid, text, text, text, text, text);
CREATE OR REPLACE FUNCTION public.create_invitation(p_business_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL::text, p_role text DEFAULT 'Staff'::text, p_message text DEFAULT NULL::text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_email text := lower(btrim(COALESCE(p_email, '')));
    v_role public.employee_role;
    v_code text;
    v_id uuid;
    v_expires timestamptz := now() + interval '72 hours';
    v_try integer := 0;
    v_first text := public.fn_clean_name(p_first_name);
    v_last  text := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name text := COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), btrim(COALESCE(p_name, '')));
BEGIN
    PERFORM set_config('isms.invite_message', left(btrim(COALESCE(p_message, '')), 500), true);
    IF NOT public.has_permission(p_business_id, 'staff.invite', 'invitations.create') THEN
        RAISE EXCEPTION 'You do not have permission to invite staff.' USING ERRCODE = '42501';
    END IF;
    IF NULLIF(v_name, '') IS NULL THEN
        RAISE EXCEPTION 'Enter their first name.';
    END IF;
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter a valid email address.';
    END IF;
    BEGIN
        v_role := p_role::public.employee_role;
    EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Choose a role.';
    END;
    IF v_role = 'Owner' THEN
        RAISE EXCEPTION 'A business has one owner. Choose another role.';
    END IF;
    IF v_role = 'Supplier' THEN
        RAISE EXCEPTION 'Invite supplier staff from Suppliers.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.business_memberships m
        JOIN public.users u ON u.id = m.user_id
        JOIN auth.users a ON a.id = u.auth_user_id
        WHERE m.business_id = p_business_id AND m.status = 'Active' AND lower(a.email) = v_email
    ) THEN
        RAISE EXCEPTION 'They are already in this business.';
    END IF;

    DELETE FROM public.invitations
    WHERE business_id = p_business_id AND lower(email) = v_email AND supplier_id IS NULL;

    LOOP
        v_try := v_try + 1;
        v_code := public.fn_new_join_code();
        BEGIN
            INSERT INTO public.invitations (business_id, invited_by, name, first_name, last_name, email, phone, role, invitation_token, expires_at, status)
            VALUES (p_business_id, public.fn_my_user_id(), left(v_name, 120), v_first, v_last, v_email,
                    NULLIF(btrim(COALESCE(p_phone, '')), ''), v_role, v_code, v_expires, 'Pending')
            RETURNING id INTO v_id;
            EXIT;
        EXCEPTION WHEN unique_violation THEN
            IF v_try >= 5 THEN RAISE; END IF;
        END;
    END LOOP;

    RETURN jsonb_build_object('id', v_id, 'code', v_code, 'expires_at', v_expires,
                              'business_name', (SELECT name FROM public.businesses WHERE id = p_business_id));
END;
$function$;
REVOKE ALL ON FUNCTION public.create_invitation(uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invitation(uuid, text, text, text, text, text, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.invite_supplier_user(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.invite_supplier_user(p_supplier_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL::text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_s     public.suppliers%ROWTYPE;
    v_email TEXT := lower(btrim(COALESCE(p_email, '')));
    v_code  TEXT;
    v_id    UUID;
    v_first TEXT := public.fn_clean_name(p_first_name);
    v_last  TEXT := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
BEGIN
    SELECT * INTO v_s FROM public.suppliers WHERE id = p_supplier_id AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'That supplier was not found.'; END IF;
    PERFORM public.assert_business_member(v_s.business_id);
    PERFORM public.assert_permission(v_s.business_id, 'suppliers.portal');
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'Enter the email address they will sign in with.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.business_memberships m JOIN public.users u ON u.id = m.user_id
        WHERE m.business_id = v_s.business_id AND m.status = 'Active' AND lower(u.email) = v_email
    ) THEN
        RAISE EXCEPTION 'That email belongs to someone on your team. Use the supplier''s own email.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.supplier_accounts a JOIN public.users u ON u.id = a.user_id
        WHERE a.supplier_id = p_supplier_id AND a.status = 'active' AND lower(u.email) = v_email
    ) THEN
        RAISE EXCEPTION 'They already have app access for this supplier.';
    END IF;
    DELETE FROM public.invitations
    WHERE business_id = v_s.business_id AND supplier_id = p_supplier_id AND lower(email) = v_email;
    v_code := public.fn_new_join_code();
    INSERT INTO public.invitations (business_id, invited_by, name, first_name, last_name, email, phone, role, invitation_token, expires_at, status, supplier_id)
    VALUES (v_s.business_id, public.fn_my_user_id(), left(COALESCE(public.fn_clean_name(concat_ws(' ', v_first, v_last)), NULLIF(btrim(p_name), ''), v_s.name), 120), v_first, v_last, v_email,
            NULLIF(btrim(COALESCE(p_phone, '')), ''), 'Supplier', v_code, NOW() + INTERVAL '7 days', 'Pending', p_supplier_id)
    RETURNING id INTO v_id;
    RETURN jsonb_build_object('id', v_id, 'code', v_code, 'supplierName', COALESCE(NULLIF(v_s.company, ''), v_s.name));
END;
$function$;
REVOKE ALL ON FUNCTION public.invite_supplier_user(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_supplier_user(uuid, text, text, text, text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.platform_my_profile_save(text, text, text);
CREATE OR REPLACE FUNCTION public.platform_my_profile_save(p_name text, p_phone text, p_avatar text DEFAULT NULL::text, p_first_name text DEFAULT NULL::text, p_last_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_first text := public.fn_clean_name(p_first_name);
    v_last  text := CASE WHEN public.fn_clean_name(p_first_name) IS NOT NULL THEN public.fn_clean_name(p_last_name) END;
    v_name text := left(COALESCE(public.fn_clean_name(concat_ws(' ', public.fn_clean_name(p_first_name), public.fn_clean_name(p_last_name))), regexp_replace(trim(COALESCE(p_name, '')), '\s+', ' ', 'g')), 100);
    v_phone text := public.fn_normalize_phone(p_phone);
    v_row public.users%ROWTYPE;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF v_name = '' THEN
        RAISE EXCEPTION 'Please enter your first name.';
    END IF;
    IF v_phone IS NULL THEN
        RAISE EXCEPTION 'Please enter a valid phone number, like 0712 345 678.';
    END IF;
    UPDATE public.users
    SET name = v_name, first_name = COALESCE(v_first, first_name), last_name = CASE WHEN v_first IS NOT NULL THEN v_last ELSE last_name END, phone = v_phone, avatar = NULLIF(trim(COALESCE(p_avatar, '')), ''), updated_at = now()
    WHERE auth_user_id = auth.uid()
    RETURNING * INTO v_row;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Your profile was not found.';
    END IF;
    UPDATE public.platform_admins SET name = v_name WHERE auth_user_id = auth.uid();
    RETURN jsonb_build_object('name', v_row.name, 'firstName', v_row.first_name, 'lastName', COALESCE(v_row.last_name, ''), 'phone', v_row.phone, 'avatar', v_row.avatar);
END;
$function$;
REVOKE ALL ON FUNCTION public.platform_my_profile_save(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_my_profile_save(text, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_team_member(p_business_id uuid, p_user_id uuid, p_profile jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

    -- Name: first_name (+ last_name) wins over the older single 'name'.
    IF v_p ? 'first_name' THEN
        IF public.fn_clean_name(v_p->>'first_name') IS NULL THEN PERFORM public.fn_field_error('first_name', 'Enter their first name.'); END IF;
        v_p := v_p || jsonb_build_object('name', concat_ws(' ', public.fn_clean_name(v_p->>'first_name'), public.fn_clean_name(v_p->>'last_name')));
    END IF;
    IF v_p ? 'name' THEN
        v_name := NULLIF(btrim(COALESCE(v_p->>'name', '')), '');
        IF v_name IS NULL THEN PERFORM public.fn_field_error('name', 'Enter their name.'); END IF;
        IF length(v_name) > 120 THEN PERFORM public.fn_field_error('name', 'The name is too long (120 letters at most).'); END IF;
        v_emp.name := v_name;
        IF v_p ? 'first_name' THEN
            v_emp.first_name := public.fn_clean_name(v_p->>'first_name');
            v_emp.last_name := public.fn_clean_name(v_p->>'last_name');
        ELSE
            v_emp.first_name := (public.fn_split_person_name(v_name))[1];
            v_emp.last_name := (public.fn_split_person_name(v_name))[2];
        END IF;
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
    SET name = v_emp.name, first_name = v_emp.first_name, last_name = v_emp.last_name,
        phone = v_emp.phone, avatar = v_emp.avatar, role = v_emp.role,
        employee_number = v_emp.employee_number, job_title = v_emp.job_title,
        department = v_emp.department, employment_status = v_emp.employment_status,
        work_schedule = v_emp.work_schedule, started_on = v_emp.started_on
    WHERE business_id = p_business_id AND user_id = p_user_id AND deleted_at IS NULL;  -- every current row of theirs

    -- Your own name, phone and picture are also your account's (your other businesses follow
    -- where they haven't written their own).
    IF v_self AND (v_p ? 'name' OR v_p ? 'phone' OR v_p ? 'avatar') THEN
        UPDATE public.users
        SET name = v_emp.name, first_name = v_emp.first_name, last_name = v_emp.last_name,
            phone = v_emp.phone, avatar = COALESCE(v_emp.avatar, avatar)
        WHERE id = v_me AND (name, first_name, last_name, phone, avatar)
              IS DISTINCT FROM (v_emp.name, v_emp.first_name, v_emp.last_name, v_emp.phone, COALESCE(v_emp.avatar, avatar));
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
$function$;


-- ------------------------------------------------------------------ lists carry the name parts
-- get_team and supplier_access_list add first_name / last_name, so edit forms fill both boxes as typed.
CREATE OR REPLACE FUNCTION public.get_team(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF NOT (p_business_id = ANY (public.get_user_business_ids())) THEN
        RAISE EXCEPTION 'You are not in this business.' USING ERRCODE = '42501';
    END IF;
    RETURN COALESCE((
        SELECT jsonb_agg(public.fn_team_member_json(e.id) || jsonb_build_object('membership_id', m.id, 'joined_at', m.joined_at,
                                                                         'first_name', e.first_name, 'last_name', COALESCE(e.last_name, ''))
                         ORDER BY lower(e.name))
        FROM public.business_memberships m
        JOIN public.employees e ON e.id = public.fn_employee_of(m.business_id, m.user_id)
        WHERE m.business_id = p_business_id AND m.status = 'Active' AND m.role::text <> 'Support'
    ), '[]'::jsonb);
END;
$function$;
CREATE OR REPLACE FUNCTION public.supplier_access_list(p_supplier_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_b UUID;
BEGIN
    SELECT business_id INTO v_b FROM public.suppliers WHERE id = p_supplier_id;
    IF v_b IS NULL THEN RETURN '{}'::JSONB; END IF;
    PERFORM public.assert_business_member(v_b);
    PERFORM public.assert_permission(v_b, 'suppliers.view');
    RETURN jsonb_build_object(
        'accounts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', u.name, 'first_name', u.first_name, 'last_name', COALESCE(u.last_name, ''), 'email', u.email, 'since', a.created_at,
                                                                 'lastSeen', a.last_seen_at) ORDER BY a.created_at)
                              FROM public.supplier_accounts a JOIN public.users u ON u.id = a.user_id
                              WHERE a.supplier_id = p_supplier_id AND a.status = 'active'), '[]'::JSONB),
        'invitations', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'first_name', i.first_name, 'last_name', COALESCE(i.last_name, ''), 'email', i.email, 'phone', i.phone,
                                                                    'expiresAt', i.expires_at) ORDER BY i.created_at)
                                 FROM public.invitations i
                                 WHERE i.supplier_id = p_supplier_id AND i.status = 'Pending' AND i.expires_at > NOW()), '[]'::JSONB));
END;
$function$;
