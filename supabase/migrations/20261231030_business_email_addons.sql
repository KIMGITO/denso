-- 20261231030_business_email_addons
-- Two paid add-ons for business email (docs/superpowers/specs/2026-12-10-business-email-addons-design.md):
--   business_email    "Business email address": a handle on the platform domain, kaykays@denso.co.ke,
--                     with optional mailboxes under it (orders.kaykays@denso.co.ke).
--   own_domain_email  "Email on your own domain": receiving on a domain the business owns
--                     (support@kaykays.co.ke). Needs the own_domain add-on (sending from the domain).
-- Prices are left unset (addon_pct NULL) until the platform owner sets them in Console > Pricing maths.
-- Part 1: modules, permissions, handles. Part 2 (receiving) and part 3 (own domains) follow below.

-- 1. Modules and their permissions ------------------------------------------------------------
INSERT INTO public.plan_modules (key, name, tier, addable, sort) VALUES
    ('business_email',   'Business email address',     'advanced', true, 140),
    ('own_domain_email', 'Email on your own domain',   'advanced', true, 150)
ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, tier = EXCLUDED.tier,
    addable = EXCLUDED.addable, sort = EXCLUDED.sort;

-- Base plan for pricing: the cheapest plan that holds the own web address add-on.
UPDATE public.plan_modules m SET included_from = (
    SELECT p.code FROM public.plans p
    WHERE p.kind = 'subscription' AND p.monthly_price IS NOT NULL AND 'own_domain' = ANY (p.modules)
    ORDER BY p.monthly_price LIMIT 1)
WHERE m.key IN ('business_email', 'own_domain_email') AND m.included_from IS NULL;

-- A plan that includes the own web address includes both (same rule as the own web address).
UPDATE public.plans p SET modules = ARRAY(
    SELECT DISTINCT x FROM unnest(p.modules || ARRAY['business_email', 'own_domain_email']) x ORDER BY x)
WHERE 'own_domain' = ANY (p.modules)
  AND NOT (p.modules @> ARRAY['business_email', 'own_domain_email']);

INSERT INTO public.module_permissions (pattern, module) VALUES
    ('email.manage_address', 'business_email'),
    ('email.manage_domain',  'own_domain_email')
ON CONFLICT (pattern) DO UPDATE SET module = EXCLUDED.module;

-- 2. Handles ----------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_email_handles (
    business_id uuid PRIMARY KEY REFERENCES public.businesses (id) ON DELETE CASCADE,
    handle text NOT NULL,
    previous_handle text,
    previous_until timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT business_email_handles_shape CHECK (handle ~ '^[a-z0-9-]{3,30}$' AND handle !~ '^-|-$')
);
CREATE UNIQUE INDEX IF NOT EXISTS business_email_handles_handle_idx ON public.business_email_handles (handle);
CREATE INDEX IF NOT EXISTS business_email_handles_previous_idx ON public.business_email_handles (previous_handle)
    WHERE previous_handle IS NOT NULL;
ALTER TABLE public.business_email_handles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS business_email_handles_read ON public.business_email_handles;
CREATE POLICY business_email_handles_read ON public.business_email_handles FOR SELECT TO authenticated
    USING (public.has_permission(business_id, 'email.manage_address'));
REVOKE ALL ON TABLE public.business_email_handles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.business_email_handles TO authenticated;
GRANT ALL ON TABLE public.business_email_handles TO service_role;
-- Read-only plans can't change it (same guard as every other business table).
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.business_email_handles;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.business_email_handles
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();
-- And during a maintenance window (people are read-only, the server keeps running).
DROP TRIGGER IF EXISTS trg_guard_maintenance ON public.business_email_handles;
CREATE TRIGGER trg_guard_maintenance BEFORE INSERT OR UPDATE OR DELETE ON public.business_email_handles
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_maintenance();

-- null when the handle is fine, else the reason in plain words. Capitals are lower-cased first.
CREATE OR REPLACE FUNCTION public.fn_email_handle_valid(p text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v text := lower(btrim(COALESCE(p, '')));
BEGIN
    IF v !~ '^[a-z0-9-]+$' THEN
        RETURN 'Use only letters, digits and hyphens (no spaces or dots).';
    ELSIF length(v) < 3 THEN
        RETURN 'Use at least 3 characters.';
    ELSIF length(v) > 30 THEN
        RETURN 'Use at most 30 characters.';
    ELSIF v ~ '^-|-$' THEN
        RETURN 'Do not start or end with a hyphen.';
    ELSIF v = ANY (ARRAY['support', 'admin', 'info', 'welcome', 'postmaster', 'billing', 'accounts', 'security', 'team',
                         'noreply', 'no-reply', 'mail', 'www', 'abuse', 'root'])
          OR EXISTS (SELECT 1 FROM public.email_mailboxes WHERE mailbox = v) THEN
        RETURN 'That name is reserved. Choose another.';
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_handle_valid(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_email_handle_valid(text) TO authenticated, service_role;

-- Free to take: valid, not anyone's handle, not anyone's old handle that is still held.
CREATE OR REPLACE FUNCTION public.business_email_handle_available(p_handle text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT auth.uid() IS NOT NULL
       AND public.fn_email_handle_valid(p_handle) IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.business_email_handles h
                       WHERE h.handle = lower(btrim(p_handle))
                          OR (h.previous_handle = lower(btrim(p_handle)) AND h.previous_until > now()));
$$;
REVOKE ALL ON FUNCTION public.business_email_handle_available(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_email_handle_available(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.business_email_set_handle(p_business_id uuid, p_handle text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v text := lower(btrim(COALESCE(p_handle, '')));
    v_reason text;
    v_old text;
BEGIN
    IF NOT public.has_module(p_business_id, 'business_email') THEN
        RAISE EXCEPTION 'Add the Business email add-on to your plan first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_permission(p_business_id, 'email.manage_address') THEN
        RAISE EXCEPTION 'You can''t change the business email address.' USING ERRCODE = '42501';
    END IF;
    v_reason := public.fn_email_handle_valid(v);
    IF v_reason IS NOT NULL THEN
        RAISE EXCEPTION '%', v_reason;
    END IF;
    SELECT handle INTO v_old FROM public.business_email_handles WHERE business_id = p_business_id;
    IF v_old = v THEN
        RETURN v;
    END IF;
    IF EXISTS (SELECT 1 FROM public.business_email_handles h
               WHERE h.business_id <> p_business_id
                 AND (h.handle = v OR (h.previous_handle = v AND h.previous_until > now()))) THEN
        RAISE EXCEPTION 'That name is taken. Choose another.';
    END IF;
    BEGIN
        INSERT INTO public.business_email_handles (business_id, handle)
        VALUES (p_business_id, v)
        ON CONFLICT (business_id) DO UPDATE SET
            previous_handle = business_email_handles.handle,
            previous_until = now() + interval '60 days',
            handle = EXCLUDED.handle,
            updated_at = now();
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'That name is taken. Choose another.';
    END;
    RETURN v;
END;
$$;
REVOKE ALL ON FUNCTION public.business_email_set_handle(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_email_set_handle(uuid, text) TO authenticated, service_role;

-- What the Website > Email screen needs, for anyone who may use the inbox or manage the addresses.
CREATE OR REPLACE FUNCTION public.business_email_info(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    h public.business_email_handles;
    v_domain text;
BEGIN
    -- Anyone on the team may read it; the add-on flags say what the screen can offer.
    IF NOT EXISTS (SELECT 1 FROM public.business_memberships bm JOIN public.users u ON u.id = bm.user_id
                   WHERE u.auth_user_id = auth.uid() AND bm.business_id = p_business_id AND bm.status = 'Active') THEN
        RAISE EXCEPTION 'No access to this business.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO h FROM public.business_email_handles WHERE business_id = p_business_id;
    SELECT NULLIF(lower(trim(email_inbound_domain)), '') INTO v_domain FROM public.platform_settings LIMIT 1;
    RETURN jsonb_build_object(
        'has_module', public.has_module(p_business_id, 'business_email'),
        'own_domain', public.has_module(p_business_id, 'own_domain')
                      AND public.has_module(p_business_id, 'own_domain_email'),
        'handle', h.handle,
        'domain', v_domain,
        'address', CASE WHEN h.handle IS NOT NULL AND v_domain IS NOT NULL THEN h.handle || '@' || v_domain END,
        'previous_handle', CASE WHEN h.previous_until > now() THEN h.previous_handle END,
        'previous_until', CASE WHEN h.previous_until > now() THEN h.previous_until END);
END;
$$;
REVOKE ALL ON FUNCTION public.business_email_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_email_info(uuid) TO authenticated, service_role;

-- 3. Own domains (receiving) --------------------------------------------------------------------
-- business_email_domains (20261226001) already holds the business's own domain, one per business,
-- registered with Resend for SENDING. Receiving adds two columns to the same row: whether mail to
-- the domain reaches us. A new domain starts at 'waiting'; only the website-domain function, after
-- Resend says so, sets 'receiving'. Changing the domain deletes the row, so the status restarts.
ALTER TABLE public.business_email_domains
    ADD COLUMN IF NOT EXISTS receiving_status text NOT NULL DEFAULT 'waiting',
    ADD COLUMN IF NOT EXISTS receiving_verified_at timestamptz;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'business_email_domains_receiving_status_check') THEN
        ALTER TABLE public.business_email_domains ADD CONSTRAINT business_email_domains_receiving_status_check
            CHECK (receiving_status IN ('waiting', 'receiving', 'failing'));
    END IF;
END $$;

-- 4. Receiving: which business and mailbox does this address belong to? -----------------------
-- Returns {business_id, mailbox, suffix} when the address is a business address that may receive,
-- {reason} when it is one but cannot (kept in email_inbox_unfiled), and {} when it is not one
-- (platform mail and the old support+<key> routes go on as before).
CREATE OR REPLACE FUNCTION public.fn_email_resolve_recipient(p_address text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_addr text := lower(btrim(COALESCE(p_address, '')));
    v_local text := split_part(v_addr, '@', 1);
    v_domain text := split_part(v_addr, '@', 2);
    v_base text := split_part(v_local, '+', 1);
    v_suffix text := CASE WHEN position('+' IN v_local) > 0 THEN substr(v_local, position('+' IN v_local) + 1) ELSE '' END;
    v_main text;
    v_extra text[];
    v_handle text;
    v_mailbox text;
    v_business uuid;
    d public.business_email_domains;
BEGIN
    SELECT NULLIF(lower(trim(email_inbound_domain)), ''), COALESCE(email_inbound_extra_domains, '{}')
      INTO v_main, v_extra FROM public.platform_settings LIMIT 1;
    IF v_main IS NOT NULL AND (v_domain = v_main OR v_domain = ANY (v_extra)) THEN
        -- Platform domain: a bare mailbox name is the platform's (or the old support+key route).
        IF v_base ~ '\.' THEN
            v_handle := substr(v_base, length(regexp_replace(v_base, '\.[^.]*$', '')) + 2);
            v_mailbox := regexp_replace(v_base, '\.[^.]*$', '');
        ELSE
            IF EXISTS (SELECT 1 FROM public.email_mailboxes WHERE mailbox = v_base) THEN
                RETURN '{}'::jsonb;
            END IF;
            v_handle := v_base; v_mailbox := 'support';
        END IF;
        SELECT h.business_id INTO v_business FROM public.business_email_handles h
        WHERE h.handle = v_handle OR (h.previous_handle = v_handle AND h.previous_until > now());
        IF v_business IS NULL THEN
            RETURN '{}'::jsonb;
        END IF;
        IF NOT public.has_module(v_business, 'business_email') THEN
            RETURN jsonb_build_object('reason', 'The business email add-on is off for this address: ' || v_addr || '.');
        END IF;
    ELSE
        SELECT * INTO d FROM public.business_email_domains WHERE domain = v_domain;
        IF NOT FOUND THEN
            RETURN '{}'::jsonb;
        END IF;
        v_business := d.business_id; v_mailbox := v_base;
        IF d.status <> 'verified' THEN
            RETURN jsonb_build_object('reason', 'The domain ' || v_domain || ' is not verified yet: ' || v_addr || '.');
        END IF;
        IF NOT (public.has_module(v_business, 'own_domain') AND public.has_module(v_business, 'own_domain_email')) THEN
            RETURN jsonb_build_object('reason', 'The own-domain email add-on is off for this address: ' || v_addr || '.');
        END IF;
        IF d.receiving_status <> 'receiving' THEN
            RETURN jsonb_build_object('reason', 'The domain ' || v_domain || ' is not receiving yet: ' || v_addr || '.');
        END IF;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.email_mailboxes WHERE scope = 'business' AND mailbox = v_mailbox) THEN
        v_mailbox := 'support';
    END IF;
    RETURN jsonb_build_object('business_id', v_business, 'mailbox', v_mailbox, 'suffix', v_suffix);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_resolve_recipient(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_resolve_recipient(text) TO service_role;

-- The wrapper from 20261231025, now trying business addresses first. A business address is rewritten
-- to <mailbox>+<inbox key>[.<thread token>]@<main domain>, which the core already files.
CREATE OR REPLACE FUNCTION public.fn_email_inbox_receive(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_main text;
    v_domains text[];
    v_to text[];
    v_out text[] := '{}';
    v_a text;
    r jsonb;
    v_key text;
    v_hit boolean := false;
    v_any boolean;
    v_result jsonb;
    v_reasons text[];
    v_pid text := NULLIF(p->>'providerId', '');
    v_from text := left(lower(trim(COALESCE(p->>'from', ''))), 200);
    v_subject text := left(COALESCE(p->>'subject', ''), 300);
BEGIN
    SELECT NULLIF(lower(trim(email_inbound_domain)), ''), COALESCE(email_inbound_extra_domains, '{}')
      INTO v_main, v_domains FROM public.platform_settings LIMIT 1;
    v_to := ARRAY(SELECT lower(trim(a)) FROM jsonb_array_elements_text(COALESCE(p->'to', '[]'::jsonb)) a);
    IF v_main IS NULL THEN
        v_result := public.fn_email_inbox_receive_core(p);
        INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
        VALUES (v_pid, v_from, v_to, v_subject, 'Receiving is off (no receiving domain set in Mailboxes).')
        ON CONFLICT DO NOTHING;
        RETURN v_result;
    END IF;
    v_domains := array_append(v_domains, v_main);
    v_any := EXISTS (SELECT 1 FROM unnest(v_to) a WHERE split_part(a, '@', 2) = ANY (v_domains));
    FOREACH v_a IN ARRAY v_to LOOP
        r := public.fn_email_resolve_recipient(v_a);
        IF r ? 'business_id' THEN
            v_hit := true;
            SELECT email_inbox_key INTO v_key FROM public.businesses WHERE id = (r->>'business_id')::uuid;
            v_out := v_out || (r->>'mailbox' || '+' || v_key
                               || CASE WHEN COALESCE(r->>'suffix', '') <> '' THEN '.' || (r->>'suffix') ELSE '' END
                               || '@' || v_main);
        ELSIF r ? 'reason' THEN
            v_hit := true;
            INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
            VALUES (v_pid, v_from, v_to, v_subject, r->>'reason') ON CONFLICT DO NOTHING;
        ELSE
            v_out := v_out || CASE WHEN split_part(v_a, '@', 2) = ANY (v_domains)
                                   THEN split_part(v_a, '@', 1) || '@' || v_main ELSE v_a END;
        END IF;
    END LOOP;
    v_result := public.fn_email_inbox_receive_core(jsonb_set(p, '{to}', to_jsonb(v_out)));
    IF NOT v_any AND NOT v_hit THEN
        INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
        VALUES (v_pid, v_from, v_to, v_subject,
                'Sent to a domain that is not a receiving domain: ' || COALESCE(array_to_string(v_to, ', '), '(no recipient)') || '.')
        ON CONFLICT DO NOTHING;
    ELSIF cardinality(v_out) > 0 AND jsonb_array_length(COALESCE(v_result->'stored', '[]'::jsonb)) = 0 THEN
        v_reasons := ARRAY(SELECT s FROM jsonb_array_elements_text(COALESCE(v_result->'skipped', '[]'::jsonb)) s
                           WHERE s NOT LIKE '%already stored' AND s NOT LIKE '%marked as spam' AND s NOT LIKE '%too many from this sender'
                             AND s <> 'No sender address.');
        IF cardinality(v_reasons) > 0 THEN
            INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
            VALUES (v_pid, v_from, v_to, v_subject, array_to_string(v_reasons, '; '))
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_inbox_receive(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_inbox_receive(jsonb) TO service_role;

-- 5. The email look-up for a business now says which address replies should come to ----------------
-- fn_email_shop (20261226001) stays as it was, renamed; the new one adds the handle and the own
-- receiving domain, each only while its add-on is on and receiving is possible.
DO $$
BEGIN
    IF to_regprocedure('public.fn_email_shop_core(uuid)') IS NULL THEN
        ALTER FUNCTION public.fn_email_shop(uuid) RENAME TO fn_email_shop_core;
    END IF;
END $$;
REVOKE ALL ON FUNCTION public.fn_email_shop_core(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_shop_core(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_email_shop(p_business_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT public.fn_email_shop_core(p_business_id) || jsonb_strip_nulls(jsonb_build_object(
        'emailHandle', (SELECT h.handle FROM public.business_email_handles h
                        WHERE h.business_id = p_business_id AND public.has_module(p_business_id, 'business_email')),
        'receivingDomain', (SELECT e.domain FROM public.business_email_domains e
                            WHERE e.business_id = p_business_id AND e.status = 'verified' AND e.receiving_status = 'receiving'
                              AND public.has_module(p_business_id, 'own_domain')
                              AND public.has_module(p_business_id, 'own_domain_email'))));
$$;
REVOKE ALL ON FUNCTION public.fn_email_shop(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_shop(uuid) TO service_role;

-- 6. Receiving on the business's own domain: who may start the check, and how it is recorded ------
-- The domain itself is the one registered for sending (email_domain_start, own_domain add-on). Receiving
-- needs one more DNS record (MX). The website-domain function looks the MX up and records the result
-- here; nothing is called "receiving" on anyone's word.
CREATE OR REPLACE FUNCTION public.business_email_receiving_start(p_business_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_domain text;
    v_status text;
BEGIN
    IF NOT (public.has_module(p_business_id, 'own_domain') AND public.has_module(p_business_id, 'own_domain_email')) THEN
        RAISE EXCEPTION 'Add the own-domain email add-on (and the own web address) to your plan first.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_permission(p_business_id, 'email.manage_domain') THEN
        RAISE EXCEPTION 'You can''t change email on your own domain.' USING ERRCODE = '42501';
    END IF;
    SELECT domain, status INTO v_domain, v_status FROM public.business_email_domains WHERE business_id = p_business_id;
    IF v_domain IS NULL THEN
        RAISE EXCEPTION 'Add your email domain first (Website > Email), then turn on receiving.';
    END IF;
    -- Sending must be verified first: that proves the business controls the domain, so nobody can
    -- take over another company's mail by registering its domain and pointing the MX at us.
    IF v_status <> 'verified' THEN
        RAISE EXCEPTION 'Finish verifying your email domain (the SPF and DKIM records) first, then turn on receiving.';
    END IF;
    RETURN v_domain;
END;
$$;
REVOKE ALL ON FUNCTION public.business_email_receiving_start(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_email_receiving_start(uuid) TO authenticated, service_role;

-- Written by the website-domain function after it looked the MX up. Service key only.
CREATE OR REPLACE FUNCTION public.business_email_receiving_set(p_business_id uuid, p_status text, p_error text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF p_status NOT IN ('waiting', 'receiving', 'failing') THEN
        RAISE EXCEPTION 'Unknown receiving status.';
    END IF;
    UPDATE public.business_email_domains SET
        receiving_status = p_status,
        receiving_verified_at = CASE WHEN p_status = 'receiving' THEN COALESCE(receiving_verified_at, now()) ELSE NULL END,
        last_error = CASE WHEN p_status = 'receiving' THEN last_error ELSE COALESCE(left(p_error, 300), last_error) END
    WHERE business_id = p_business_id;
END;
$$;
REVOKE ALL ON FUNCTION public.business_email_receiving_set(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.business_email_receiving_set(uuid, text, text) TO service_role;

-- The screen also needs the own domain and its receiving status.
CREATE OR REPLACE FUNCTION public.business_email_info(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    h public.business_email_handles;
    d public.business_email_domains;
    v_domain text;
BEGIN
    -- Anyone on the team may read it; the add-on flags say what the screen can offer.
    IF NOT EXISTS (SELECT 1 FROM public.business_memberships bm JOIN public.users u ON u.id = bm.user_id
                   WHERE u.auth_user_id = auth.uid() AND bm.business_id = p_business_id AND bm.status = 'Active') THEN
        RAISE EXCEPTION 'No access to this business.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO h FROM public.business_email_handles WHERE business_id = p_business_id;
    SELECT * INTO d FROM public.business_email_domains WHERE business_id = p_business_id;
    SELECT NULLIF(lower(trim(email_inbound_domain)), '') INTO v_domain FROM public.platform_settings LIMIT 1;
    RETURN jsonb_strip_nulls(jsonb_build_object(
        'has_module', public.has_module(p_business_id, 'business_email'),
        'own_domain', public.has_module(p_business_id, 'own_domain')
                      AND public.has_module(p_business_id, 'own_domain_email'),
        'handle', h.handle,
        'domain', v_domain,
        'address', CASE WHEN h.handle IS NOT NULL AND v_domain IS NOT NULL THEN h.handle || '@' || v_domain END,
        'previous_handle', CASE WHEN h.previous_until > now() THEN h.previous_handle END,
        'previous_until', CASE WHEN h.previous_until > now() THEN h.previous_until END,
        'own_domain_name', d.domain,
        'sending_status', d.status,
        'receiving_status', d.receiving_status,
        'receiving_verified_at', d.receiving_verified_at));
END;
$$;
REVOKE ALL ON FUNCTION public.business_email_info(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.business_email_info(uuid) TO authenticated, service_role;
