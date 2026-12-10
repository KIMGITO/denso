-- Mail for several domains, and nothing dropped silently (2026-12-10).
-- Before: fn_email_inbox_receive filed mail for ONE domain (platform_settings.email_inbound_domain)
-- and quietly skipped every other address, so a mail to support@denso.co.ke was lost whenever the
-- saved domain was mail.denso.co.ke. Now:
--   * email_inbound_domain stays the main domain (addresses we hand out use it);
--   * email_inbound_extra_domains are more domains whose mail is accepted the same way;
--   * mail that cannot be filed (domain not ours, unknown business, receiving off) is kept in
--     email_inbox_unfiled with the reason, visible to platform admins.
-- The old function becomes fn_email_inbox_receive_core; the wrapper below keeps its name and shape.

ALTER TABLE public.platform_settings ADD COLUMN IF NOT EXISTS email_inbound_extra_domains text[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS public.email_inbox_unfiled (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id text,
    from_address text NOT NULL DEFAULT '',
    to_addresses text[] NOT NULL DEFAULT '{}',
    subject text NOT NULL DEFAULT '',
    reason text NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_inbox_unfiled_provider_idx ON public.email_inbox_unfiled (provider_id) WHERE provider_id IS NOT NULL;
ALTER TABLE public.email_inbox_unfiled ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS email_inbox_unfiled_read ON public.email_inbox_unfiled;
CREATE POLICY email_inbox_unfiled_read ON public.email_inbox_unfiled FOR SELECT TO authenticated USING (public.is_platform_admin());
REVOKE ALL ON TABLE public.email_inbox_unfiled FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.email_inbox_unfiled TO authenticated;
GRANT ALL ON TABLE public.email_inbox_unfiled TO service_role;

DO $$
BEGIN
    IF to_regprocedure('public.fn_email_inbox_receive_core(jsonb)') IS NULL THEN
        ALTER FUNCTION public.fn_email_inbox_receive(jsonb) RENAME TO fn_email_inbox_receive_core;
    END IF;
END $$;
REVOKE ALL ON FUNCTION public.fn_email_inbox_receive_core(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_inbox_receive_core(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_email_inbox_receive(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_main text;
    v_domains text[];
    v_to text[];
    v_mapped jsonb;
    v_any boolean;
    v_result jsonb;
    v_reasons text[];
    v_pid text := NULLIF(p->>'providerId', '');
BEGIN
    SELECT NULLIF(lower(trim(email_inbound_domain)), ''), COALESCE(email_inbound_extra_domains, '{}')
      INTO v_main, v_domains FROM public.platform_settings LIMIT 1;
    v_to := ARRAY(SELECT lower(trim(a)) FROM jsonb_array_elements_text(COALESCE(p->'to', '[]'::jsonb)) a);
    IF v_main IS NULL THEN
        v_result := public.fn_email_inbox_receive_core(p);
        INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
        VALUES (v_pid, left(lower(trim(COALESCE(p->>'from', ''))), 200), v_to, left(COALESCE(p->>'subject', ''), 300),
                'Receiving is off (no receiving domain set in Mailboxes).')
        ON CONFLICT DO NOTHING;
        RETURN v_result;
    END IF;
    v_domains := array_append(v_domains, v_main);
    v_any := EXISTS (SELECT 1 FROM unnest(v_to) a WHERE split_part(a, '@', 2) = ANY (v_domains));
    -- Every accepted domain files exactly like the main one.
    v_mapped := jsonb_set(p, '{to}', to_jsonb(ARRAY(
        SELECT CASE WHEN split_part(a, '@', 2) = ANY (v_domains) THEN split_part(a, '@', 1) || '@' || v_main ELSE a END
        FROM unnest(v_to) a)));
    v_result := public.fn_email_inbox_receive_core(v_mapped);
    IF NOT v_any THEN
        INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
        VALUES (v_pid, left(lower(trim(COALESCE(p->>'from', ''))), 200), v_to, left(COALESCE(p->>'subject', ''), 300),
                'Sent to a domain that is not a receiving domain: ' || COALESCE(array_to_string(v_to, ', '), '(no recipient)') || '.')
        ON CONFLICT DO NOTHING;
    ELSIF jsonb_array_length(COALESCE(v_result->'stored', '[]'::jsonb)) = 0 THEN
        -- Ours, but nothing filed: keep it unless it is a duplicate, spam or flood the core meant to drop.
        v_reasons := ARRAY(SELECT s FROM jsonb_array_elements_text(COALESCE(v_result->'skipped', '[]'::jsonb)) s
                           WHERE s NOT LIKE '%already stored' AND s NOT LIKE '%marked as spam' AND s NOT LIKE '%too many from this sender'
                             AND s <> 'No sender address.');
        IF cardinality(v_reasons) > 0 THEN
            INSERT INTO public.email_inbox_unfiled (provider_id, from_address, to_addresses, subject, reason)
            VALUES (v_pid, left(lower(trim(COALESCE(p->>'from', ''))), 200), v_to, left(COALESCE(p->>'subject', ''), 300),
                    array_to_string(v_reasons, '; '))
            ON CONFLICT DO NOTHING;
        END IF;
    END IF;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_email_inbox_receive(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_email_inbox_receive(jsonb) TO service_role;

-- Domains: the first is the main one; the rest are extra. Platform admins only.
CREATE OR REPLACE FUNCTION public.email_inbox_set_domains(p_domains text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v text[];
    d text;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Only platform admins can change this.' USING ERRCODE = '42501';
    END IF;
    -- Keep the order the person gave: the first is the main domain.
    v := ARRAY(SELECT lower(btrim(x)) FROM unnest(COALESCE(p_domains, '{}')) WITH ORDINALITY t(x, ord)
               WHERE btrim(x) <> '' GROUP BY lower(btrim(x)) ORDER BY min(ord));
    FOREACH d IN ARRAY v LOOP
        -- A domain name: matches "denso.co.ke" and "mail.denso.co.ke", not "denso" or "-a.com".
        IF d !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' THEN
            RAISE EXCEPTION 'Enter a domain such as mail.denso.co.ke.';
        END IF;
    END LOOP;
    INSERT INTO public.platform_settings (id, email_inbound_domain, email_inbound_extra_domains, updated_at)
    VALUES (true, v[1], COALESCE(v[2:array_length(v, 1)], '{}'), now())
    ON CONFLICT (id) DO UPDATE SET email_inbound_domain = EXCLUDED.email_inbound_domain,
        email_inbound_extra_domains = EXCLUDED.email_inbound_extra_domains, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.email_inbox_set_domains(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_inbox_set_domains(text[]) TO authenticated, service_role;

-- The receiving domains, main first (platform admins).
CREATE OR REPLACE FUNCTION public.email_inbox_domains() RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE WHEN public.is_platform_admin() THEN
        COALESCE((SELECT array_remove(ARRAY[NULLIF(lower(trim(email_inbound_domain)), '')] || email_inbound_extra_domains, NULL)
                  FROM public.platform_settings LIMIT 1), '{}')
    ELSE '{}'::text[] END;
$$;
REVOKE ALL ON FUNCTION public.email_inbox_domains() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_inbox_domains() TO authenticated, service_role;

-- Mail kept because it could not be filed, newest first (platform admins).
CREATE OR REPLACE FUNCTION public.email_inbox_unfiled_list() RETURNS SETOF public.email_inbox_unfiled
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM public.email_inbox_unfiled WHERE public.is_platform_admin() ORDER BY received_at DESC LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.email_inbox_unfiled_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_inbox_unfiled_list() TO authenticated, service_role;

-- ── Drafts of email words (2026-12-10) ───────────────────────────────────────────────────
-- The email editor saves what is typed here as it goes. It changes nothing that is sent: only
-- email_admin_save_template ("Use these words") does, and it clears the draft.
CREATE TABLE IF NOT EXISTS public.email_template_drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
    kind text NOT NULL REFERENCES public.email_kinds(kind) ON DELETE CASCADE,
    fields jsonb NOT NULL DEFAULT '{}',
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS email_template_drafts_one_idx
    ON public.email_template_drafts ((COALESCE(business_id, '00000000-0000-0000-0000-000000000000'::uuid)), kind);
ALTER TABLE public.email_template_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_template_drafts FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_template_drafts TO service_role;

CREATE OR REPLACE FUNCTION public.email_admin_save_template_draft(p_business_id uuid, p_kind text, p_fields jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.email_kinds;
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    SELECT * INTO k FROM public.email_kinds WHERE kind = p_kind;
    IF NOT FOUND OR k.identity <> (CASE WHEN p_business_id IS NULL THEN 'platform' ELSE 'business' END) THEN
        RAISE EXCEPTION 'This email can''t be changed here.';
    END IF;
    IF pg_column_size(p_fields) > 20000 THEN
        RAISE EXCEPTION 'That draft is too long.';
    END IF;
    INSERT INTO public.email_template_drafts (business_id, kind, fields, updated_by)
    VALUES (p_business_id, p_kind, p_fields, public.fn_my_user_id())
    ON CONFLICT ((COALESCE(business_id, '00000000-0000-0000-0000-000000000000'::uuid)), kind)
    DO UPDATE SET fields = EXCLUDED.fields, updated_by = EXCLUDED.updated_by, updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_get_template_draft(p_business_id uuid, p_kind text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, false);
    RETURN (SELECT jsonb_build_object('fields', d.fields, 'updatedAt', d.updated_at)
            FROM public.email_template_drafts d WHERE d.business_id IS NOT DISTINCT FROM p_business_id AND d.kind = p_kind);
END;
$$;

CREATE OR REPLACE FUNCTION public.email_admin_discard_template_draft(p_business_id uuid, p_kind text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    PERFORM public.fn_email_admin_check(p_business_id, true);
    DELETE FROM public.email_template_drafts WHERE business_id IS NOT DISTINCT FROM p_business_id AND kind = p_kind;
END;
$$;

-- Using the words clears the draft; restoring the defaults does too.
CREATE OR REPLACE FUNCTION public.fn_email_template_draft_clear() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    DELETE FROM public.email_template_drafts WHERE business_id IS NOT DISTINCT FROM COALESCE(NEW.business_id, OLD.business_id)
        AND kind = COALESCE(NEW.kind, OLD.kind);
    RETURN COALESCE(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS email_template_overrides_clear_draft ON public.email_template_overrides;
CREATE TRIGGER email_template_overrides_clear_draft AFTER INSERT OR UPDATE OR DELETE ON public.email_template_overrides
    FOR EACH ROW EXECUTE FUNCTION public.fn_email_template_draft_clear();

DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['email_admin_save_template_draft(uuid, text, jsonb)', 'email_admin_get_template_draft(uuid, text)',
                             'email_admin_discard_template_draft(uuid, text)'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', f);
    END LOOP;
END $$;
