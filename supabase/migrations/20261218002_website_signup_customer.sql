-- Website sign-ups appear in the app at once (2026-11-29).
--
-- The customer row was only made when the website page called create_customer_account after the
-- customer confirmed their email and came back in the same browser. Anyone who confirmed on
-- another device, closed the tab, or hit an error never appeared in the app's Customers list.
-- Now the database makes the customer and their website account the moment they sign up, from
-- the details the sign-up form sends (name, phone, shop). The page's own call stays as a backup
-- and does nothing when the account already exists.

CREATE OR REPLACE FUNCTION public.fn_signup_create_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_slug text := lower(trim(COALESCE(v_meta->>'shop_slug', '')));
BEGIN
    IF v_meta->>'account_type' IS DISTINCT FROM 'customer' OR v_slug = '' THEN
        RETURN NULL;
    END IF;
    -- A bad phone or a closed shop must never stop the sign-up itself; the website asks again.
    BEGIN
        PERFORM public.fn_create_customer_account(NEW.id, v_slug, v_meta->>'name', v_meta->>'customer_phone');
        IF v_meta->>'offers' = 'true' THEN
            UPDATE public.customers c SET notify_promotions = TRUE
            FROM public.customer_accounts a
            WHERE a.id = NEW.id AND c.id = a.customer_id;
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'fn_signup_create_customer: % (%)', SQLERRM, NEW.id;
    END;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_signup_create_customer() FROM PUBLIC, anon, authenticated;

-- Runs after on_auth_user_created (triggers fire in name order).
DROP TRIGGER IF EXISTS trg_customer_signup_account ON auth.users;
CREATE TRIGGER trg_customer_signup_account AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.fn_signup_create_customer();
