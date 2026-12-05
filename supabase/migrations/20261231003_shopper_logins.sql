-- One shopper login per company (Part C, 2026-12-05).
--
-- Each (company, real email) is its own Supabase login behind an internal alias email, so the same
-- email can have a different password at each company and no shop shows that others exist.
-- The website talks to the shop-auth edge function (service role); nothing here is granted to
-- the app or website roles. Replaces the silent join (20261225002, removed, never on live).
--
-- Existing shopper accounts keep their login: they are mapped to their current company below.

CREATE TABLE IF NOT EXISTS public.shopper_logins (
    auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    tenant_id    uuid NOT NULL,                       -- the company (businesses.tenant_id, or the business itself when it has none)
    email        text NOT NULL CHECK (email = lower(trim(email))),
    google_sub   text,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS shopper_logins_email_uq ON public.shopper_logins (tenant_id, email);
CREATE UNIQUE INDEX IF NOT EXISTS shopper_logins_google_uq ON public.shopper_logins (tenant_id, google_sub) WHERE google_sub IS NOT NULL;
ALTER TABLE public.shopper_logins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shopper_logins FROM PUBLIC, anon, authenticated;

-- The company a shop address (main slug or branch key) belongs to.
CREATE OR REPLACE FUNCTION public.fn_shop_tenant(p_slug text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(b.tenant_id, b.id) FROM public.businesses b
    WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.shopper_login_find(p_slug text, p_email text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT auth_user_id FROM public.shopper_logins
    WHERE tenant_id = public.fn_shop_tenant(p_slug) AND email = lower(trim(p_email));
$$;

CREATE OR REPLACE FUNCTION public.shopper_login_find_google(p_slug text, p_sub text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT auth_user_id FROM public.shopper_logins
    WHERE tenant_id = public.fn_shop_tenant(p_slug) AND google_sub = p_sub AND p_sub <> '';
$$;

CREATE OR REPLACE FUNCTION public.shopper_login_add(p_slug text, p_email text, p_auth_user uuid, p_google_sub text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_tenant uuid := public.fn_shop_tenant(p_slug);
BEGIN
    IF v_tenant IS NULL THEN RAISE EXCEPTION 'This shop is not available.'; END IF;
    INSERT INTO public.shopper_logins (auth_user_id, tenant_id, email, google_sub)
    VALUES (p_auth_user, v_tenant, lower(trim(p_email)), NULLIF(p_google_sub, ''));
END;
$$;

REVOKE ALL ON FUNCTION public.fn_shop_tenant(text), public.shopper_login_find(text, text),
    public.shopper_login_find_google(text, text), public.shopper_login_add(text, text, uuid, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_shop_tenant(text), public.shopper_login_find(text, text),
    public.shopper_login_find_google(text, text), public.shopper_login_add(text, text, uuid, text) TO service_role;

-- Sign-up through shop-auth: the login's own email is an alias, the shopper's real email travels
-- in the metadata. The account, the customer and the map row are made together.
CREATE OR REPLACE FUNCTION public.fn_signup_create_customer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_slug text := lower(trim(COALESCE(v_meta->>'shop_slug', '')));
    v_real text := lower(trim(COALESCE(v_meta->>'real_email', '')));
BEGIN
    IF v_meta->>'account_type' IS DISTINCT FROM 'customer' OR v_slug = '' THEN
        RETURN NULL;
    END IF;
    -- A bad phone or a closed shop must never stop the sign-up itself; the website asks again.
    BEGIN
        PERFORM public.fn_create_customer_account(NEW.id, v_slug, v_meta->>'name', v_meta->>'customer_phone');
        IF v_real <> '' THEN
            UPDATE public.customer_accounts SET email = v_real WHERE id = NEW.id;
            UPDATE public.customers c SET email = v_real
            FROM public.customer_accounts a WHERE a.id = NEW.id AND c.id = a.customer_id;
            PERFORM public.shopper_login_add(v_slug, v_real, NEW.id, v_meta->>'google_sub');
        END IF;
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

-- The shop's own code emails (sent in the shop's name by shop-auth through send-email).
INSERT INTO public.email_kinds AS k (kind, category, identity, purpose, label, description, trigger_text, recipient_text,
    mandatory, default_on, attachment, instant, default_delay_minutes, default_cooldown_hours, default_roles, variables, sort)
VALUES
 ('shopper_code', 'account', 'business', 'account', 'Shopper email code', 'The 6-digit code that confirms a shopper''s email on the shop website.', 'Someone signs up on the shop website.', 'The shopper', true, true, 'none', true, 0, 0, NULL, '{code,expiry_minutes}', 15),
 ('shopper_reset', 'account', 'business', 'security', 'Shopper password reset code', 'The 6-digit code to choose a new shop website password.', 'A shopper asks to reset their website password.', 'The shopper', true, true, 'none', true, 0, 0, NULL, '{code,expiry_minutes}', 16)
ON CONFLICT (kind) DO UPDATE SET
    category = EXCLUDED.category, identity = EXCLUDED.identity, purpose = EXCLUDED.purpose, label = EXCLUDED.label,
    description = EXCLUDED.description, trigger_text = EXCLUDED.trigger_text, recipient_text = EXCLUDED.recipient_text,
    mandatory = EXCLUDED.mandatory, default_on = EXCLUDED.default_on, attachment = EXCLUDED.attachment,
    instant = EXCLUDED.instant, default_delay_minutes = EXCLUDED.default_delay_minutes,
    default_cooldown_hours = EXCLUDED.default_cooldown_hours, default_roles = EXCLUDED.default_roles,
    variables = EXCLUDED.variables, sort = EXCLUDED.sort;

-- Existing shoppers keep their login, mapped to their current company. The oldest account wins
-- when two share an email at one company.
INSERT INTO public.shopper_logins (auth_user_id, tenant_id, email, google_sub)
SELECT DISTINCT ON (COALESCE(b.tenant_id, b.id), lower(trim(u.email)))
       u.id, COALESCE(b.tenant_id, b.id), lower(trim(u.email)),
       (SELECT i.provider_id FROM auth.identities i WHERE i.user_id = u.id AND i.provider = 'google' LIMIT 1)
FROM public.customer_accounts a
JOIN auth.users u ON u.id = a.id
JOIN public.businesses b ON b.id = a.business_id
WHERE u.email IS NOT NULL AND trim(u.email) <> ''
ORDER BY COALESCE(b.tenant_id, b.id), lower(trim(u.email)), u.created_at
ON CONFLICT DO NOTHING;
