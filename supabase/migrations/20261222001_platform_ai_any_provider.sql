-- 20261222001_platform_ai_any_provider.sql
-- Platform console, AI (owner request 2026-11-30):
--   * The platform admin picks ANY provider and model and types its API key in the console.
--     No more Hugging Face key rotation (HF_TOKEN_A..E): one provider, one key, one model.
--   * "custom" = any OpenAI-compatible service, reached through its base URL.
--   * The key is never readable by the app: column grants hide it; the console sees only
--     whether one is saved and its last 4 characters.
--   * Daily caps cut a company off for own-key plans too, when a cap is set (0 = no cap).
--   * platform_ai_usage_today(): every company's AI use today against its cap.

-- ============================================================================================
-- 1. Key and base URL
-- ============================================================================================
ALTER TABLE public.platform_ai_settings ADD COLUMN IF NOT EXISTS api_key text NOT NULL DEFAULT '';
ALTER TABLE public.platform_ai_settings ADD COLUMN IF NOT EXISTS base_url text NOT NULL DEFAULT '';
ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS base_url text NOT NULL DEFAULT '';

-- authenticated may read every column but the key.
REVOKE SELECT ON public.platform_ai_settings FROM authenticated;
GRANT SELECT (id, provider, model, temperature, max_tokens, top_p, top_k, enabled, updated_at, base_url)
    ON public.platform_ai_settings TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_ai_provider_ok(p_provider text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT p_provider IN ('huggingface', 'gemini', 'openai', 'anthropic', 'deepseek', 'groq',
                          'openrouter', 'mistral', 'xai', 'together', 'custom')
$$;

-- ============================================================================================
-- 2. Read and save (console)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.platform_ai_settings_get()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN (
        SELECT (to_jsonb(s) - 'api_key') || jsonb_build_object(
                   'has_key', s.api_key <> '',
                   'key_end', CASE WHEN length(s.api_key) > 8 THEN right(s.api_key, 4) END)
        FROM public.platform_ai_settings s WHERE s.id);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_ai_settings_get() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_ai_settings_get() TO authenticated, service_role;

-- p_settings: provider, model, base_url, temperature, max_tokens, top_p, top_k, enabled,
-- api_key (empty or missing keeps the saved key), clear_key (true removes it).
CREATE OR REPLACE FUNCTION public.platform_update_ai_settings(p_settings jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_provider text := lower(btrim(COALESCE(p_settings->>'provider', '')));
    v_model text := btrim(COALESCE(p_settings->>'model', ''));
    v_url text := btrim(COALESCE(p_settings->>'base_url', ''));
    v_key text := btrim(COALESCE(p_settings->>'api_key', ''));
    v_clear boolean := COALESCE((p_settings->>'clear_key')::boolean, false);
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF v_provider <> '' AND NOT public.fn_ai_provider_ok(v_provider) THEN
        RAISE EXCEPTION 'Unknown AI provider.';
    END IF;
    IF v_model ~ '\s' THEN
        RAISE EXCEPTION 'Enter the model name, without spaces.';
    END IF;
    IF v_key ~ '\s' THEN
        RAISE EXCEPTION 'That key has spaces in it. Paste it again.';
    END IF;
    IF v_url <> '' AND v_url !~ '^https://[^\s]+$' THEN
        RAISE EXCEPTION 'The address must start with https://';
    END IF;
    IF v_provider = 'custom' AND v_url = '' THEN
        RAISE EXCEPTION 'A custom provider needs its address (base URL).';
    END IF;

    UPDATE public.platform_ai_settings SET
        provider    = COALESCE(NULLIF(v_provider, ''), provider),
        model       = COALESCE(NULLIF(v_model, ''), model),
        base_url    = CASE WHEN p_settings ? 'base_url' THEN rtrim(v_url, '/') ELSE base_url END,
        api_key     = CASE WHEN v_clear THEN '' WHEN v_key <> '' THEN v_key ELSE api_key END,
        temperature = COALESCE((p_settings->>'temperature')::numeric, temperature),
        max_tokens  = COALESCE((p_settings->>'max_tokens')::integer, max_tokens),
        top_p       = COALESCE((p_settings->>'top_p')::numeric, top_p),
        top_k       = COALESCE((p_settings->>'top_k')::integer, top_k),
        enabled     = COALESCE((p_settings->>'enabled')::boolean, enabled),
        updated_at  = now()
    WHERE id;
    -- Never log the key itself.
    PERFORM public.fn_platform_log(NULL, 'ai_settings',
        (p_settings - 'api_key') || jsonb_build_object('new_key', v_key <> '', 'key_cleared', v_clear));
    RETURN public.platform_ai_settings_get();
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_ai_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_update_ai_settings(jsonb) TO authenticated, service_role;

-- ============================================================================================
-- 3. A company's own AI account (own-key plans): any provider, optional base URL
-- ============================================================================================
DROP FUNCTION IF EXISTS public.platform_set_company_ai(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.platform_set_company_ai(p_tenant_id uuid, p_provider text, p_model text,
                                                          p_api_key text DEFAULT NULL, p_base_url text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_provider text := lower(btrim(COALESCE(p_provider, '')));
    v_model text := btrim(COALESCE(p_model, ''));
    v_key text := btrim(COALESCE(p_api_key, ''));
    v_url text := rtrim(btrim(COALESCE(p_base_url, '')), '/');
    v_n integer;
BEGIN
    PERFORM public.fn_require_platform_admin();
    IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = p_tenant_id) THEN
        RAISE EXCEPTION 'Unknown company.';
    END IF;
    IF NOT public.fn_ai_provider_ok(v_provider) THEN
        RAISE EXCEPTION 'Unknown AI provider.';
    END IF;
    IF v_model = '' OR v_model ~ '\s' THEN
        RAISE EXCEPTION 'Enter the model name, without spaces.';
    END IF;
    IF v_key ~ '\s' THEN
        RAISE EXCEPTION 'That key has spaces in it. Paste it again.';
    END IF;
    IF v_url <> '' AND v_url !~ '^https://[^\s]+$' THEN
        RAISE EXCEPTION 'The address must start with https://';
    END IF;
    IF v_provider = 'custom' AND v_url = '' THEN
        RAISE EXCEPTION 'A custom provider needs its address (base URL).';
    END IF;

    INSERT INTO public.ai_settings (business_id, provider, model, api_key, base_url)
    SELECT b.id, v_provider, v_model, v_key, v_url
    FROM public.businesses b
    WHERE b.tenant_id = p_tenant_id AND b.deleted_at IS NULL
    ON CONFLICT (business_id) DO UPDATE SET
        provider = EXCLUDED.provider,
        model = EXCLUDED.model,
        base_url = EXCLUDED.base_url,
        api_key = CASE WHEN v_key = '' AND public.ai_settings.provider = EXCLUDED.provider
                       THEN public.ai_settings.api_key ELSE v_key END,
        updated_at = now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    PERFORM public.fn_platform_log(p_tenant_id, 'company_ai', jsonb_build_object('provider', v_provider, 'model', v_model, 'new_key', v_key <> ''));
    RETURN jsonb_build_object('branches', v_n);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_set_company_ai(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_set_company_ai(uuid, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.platform_company_ai(p_tenant_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN (
        SELECT jsonb_build_object('provider', a.provider, 'model', a.model, 'base_url', a.base_url,
                                  'has_key', COALESCE(a.api_key, '') <> '',
                                  'key_end', CASE WHEN length(COALESCE(a.api_key, '')) > 8 THEN right(a.api_key, 4) END)
        FROM public.ai_settings a JOIN public.businesses b ON b.id = a.business_id
        WHERE b.tenant_id = p_tenant_id AND b.deleted_at IS NULL
        ORDER BY (COALESCE(a.api_key, '') <> '') DESC, a.updated_at DESC
        LIMIT 1);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_company_ai(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_company_ai(uuid) TO authenticated, service_role;

-- ============================================================================================
-- 4. Daily cap cuts off own-key plans too when one is set (0 = no cap for own-key plans)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.fn_ai_use(p_business_id uuid, p_count boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_tenant uuid;
    r jsonb;
    v_cap integer;
    v_own boolean;
    v_used integer;
    v_open boolean;   -- no cap applies
BEGIN
    v_tenant := public.fn_business_tenant(p_business_id);
    r := public.fn_tenant_plan(v_tenant);
    IF r IS NULL THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'not_in_plan', 'used', 0, 'cap', 0, 'own_key', false);
    END IF;
    v_cap := COALESCE((r->>'ai_daily_cap')::integer, 0);
    v_own := COALESCE((r->>'own_ai_key')::boolean, false);
    v_open := v_own AND v_cap <= 0;
    SELECT calls INTO v_used FROM public.ai_usage WHERE tenant_id = v_tenant AND day = public.fn_ai_today();
    v_used := COALESCE(v_used, 0);

    IF NOT COALESCE(r->'modules' ? 'ai', false) THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'not_in_plan', 'used', v_used, 'cap', v_cap, 'own_key', v_own);
    END IF;
    IF NOT COALESCE((r->>'writable')::boolean, false) THEN
        RETURN jsonb_build_object('allowed', false, 'reason', 'read_only', 'used', v_used, 'cap', v_cap, 'own_key', v_own);
    END IF;
    IF NOT p_count THEN
        RETURN jsonb_build_object('allowed', v_open OR v_used < v_cap,
                                  'reason', CASE WHEN v_open OR v_used < v_cap THEN NULL ELSE 'cap_reached' END,
                                  'used', v_used, 'cap', v_cap, 'own_key', v_own);
    END IF;

    -- A platform-run plan with cap 0 has AI but no allowance set: nothing is allowed.
    IF NOT v_open AND v_cap <= 0 THEN
        UPDATE public.ai_usage SET refused = refused + 1 WHERE tenant_id = v_tenant AND day = public.fn_ai_today();
        RETURN jsonb_build_object('allowed', false, 'reason', 'cap_reached', 'used', v_used, 'cap', 0, 'own_key', v_own);
    END IF;

    INSERT INTO public.ai_usage AS u (tenant_id, day, calls)
    VALUES (v_tenant, public.fn_ai_today(), 1)
    ON CONFLICT (tenant_id, day) DO UPDATE SET calls = u.calls + 1
        WHERE v_open OR u.calls < v_cap
    RETURNING calls INTO v_used;

    IF v_used IS NULL THEN
        UPDATE public.ai_usage SET refused = refused + 1
        WHERE tenant_id = v_tenant AND day = public.fn_ai_today()
        RETURNING calls INTO v_used;
        RETURN jsonb_build_object('allowed', false, 'reason', 'cap_reached', 'used', v_used, 'cap', v_cap, 'own_key', v_own);
    END IF;
    RETURN jsonb_build_object('allowed', true, 'reason', NULL, 'used', v_used, 'cap', v_cap, 'own_key', v_own);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_ai_use(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_ai_use(uuid, boolean) TO service_role;

-- ============================================================================================
-- 5. Every company's AI use today, and whether it is cut off (console, AI)
-- ============================================================================================
CREATE OR REPLACE FUNCTION public.platform_ai_usage_today()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    PERFORM public.fn_require_platform_admin();
    RETURN COALESCE((
        SELECT jsonb_agg(x ORDER BY x.calls DESC, x.name)
        FROM (
            SELECT t.id AS tenant_id, t.name,
                   COALESCE((pl->>'ai_daily_cap')::integer, 0) AS cap,
                   COALESCE((pl->>'own_ai_key')::boolean, false) AS own_key,
                   COALESCE(pl->'modules' ? 'ai', false) AS has_ai,
                   COALESCE((pl->>'writable')::boolean, false) AS writable,
                   COALESCE(u.calls, 0) AS calls,
                   COALESCE(u.refused, 0) AS refused
            FROM public.tenants t
            CROSS JOIN LATERAL (SELECT public.fn_tenant_plan(t.id) AS pl) p
            LEFT JOIN public.ai_usage u ON u.tenant_id = t.id AND u.day = public.fn_ai_today()
        ) x), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.platform_ai_usage_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_ai_usage_today() TO authenticated, service_role;
