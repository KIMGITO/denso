-- Fixes found by the database tests (2026-12-16).
--
-- 1. platform_signin_addresses (20261231067) is the platform admin's to-do list; its business_id is
--    only a label. It is written by triggers on website_domains and by the admin's Done button, and a
--    company that is closing, deleted or on an ended plan must still produce its "remove" tasks.
--    So it is exempt from the maintenance guard and from the read-only plan check, like platform_charges.
CREATE OR REPLACE FUNCTION public.fn_maintenance_exempt_tables()
RETURNS text[]
LANGUAGE sql IMMUTABLE
AS $$
    SELECT ARRAY['daraja_callbacks', 'audit_logs', 'crash_reports', 'problem_reports',
                 'maintenance_windows', 'maintenance_settings', 'data_exports',
                 'platform_signin_addresses']
$$;

-- 2. 20261231066 added contact.mapUrl to the website document, but the cleaner still accepted only
--    openingHours and whatsapp: saving a map link on Website > Brand, and putting back any version
--    published since, failed with "Contact details hold opening hours and a WhatsApp number only."
CREATE OR REPLACE FUNCTION public.fn_website_clean_document(p_business_id uuid, p_doc jsonb, p_onto_draft boolean DEFAULT FALSE)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_live jsonb := public.fn_website_live_document(p_business_id);
    v_base jsonb;
    v_key text;
BEGIN
    v_base := CASE WHEN p_onto_draft THEN (SELECT document FROM public.website_drafts WHERE business_id = p_business_id) END;
    -- A draft saved before a new part existed gets that part from the live website.
    v_base := v_live || COALESCE(v_base, '{}'::jsonb);
    IF jsonb_typeof(COALESCE(p_doc, 'null'::jsonb)) <> 'object' THEN
        RAISE EXCEPTION 'Nothing to save.';
    END IF;
    FOR v_key IN SELECT jsonb_object_keys(p_doc) LOOP
        IF NOT v_live ? v_key THEN
            RAISE EXCEPTION 'Unknown website part: %', v_key;
        END IF;
    END LOOP;
    IF p_doc ? 'brand' THEN
        IF jsonb_typeof(p_doc->'brand') <> 'object' THEN
            RAISE EXCEPTION 'The brand must be a set of fields.';
        END IF;
        FOR v_key IN SELECT jsonb_object_keys(p_doc->'brand') LOOP
            IF NOT (v_live->'brand') ? v_key THEN
                RAISE EXCEPTION 'Unknown brand setting: %', v_key;
            END IF;
        END LOOP;
        p_doc := jsonb_set(p_doc, '{brand}', (v_live->'brand') || (v_base->'brand') || (p_doc->'brand'));
    END IF;
    IF p_doc ? 'contact' THEN
        IF jsonb_typeof(p_doc->'contact') <> 'object'
           OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_doc->'contact') k WHERE k NOT IN ('openingHours', 'whatsapp', 'mapUrl')) THEN
            RAISE EXCEPTION 'Contact details hold opening hours, a WhatsApp number and a map link only.';
        END IF;
        p_doc := jsonb_set(p_doc, '{contact}', (v_live->'contact') || (v_base->'contact') || (p_doc->'contact'));
    END IF;
    RETURN v_base || p_doc;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_website_clean_document(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_website_clean_document(uuid, jsonb, boolean) TO service_role;
