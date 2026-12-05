-- Website looks: the shape of the home banner, advert cards and footer, chosen per site.
-- Adds website_settings.look (checked by fn_valid_site_look), the new per-slide and per-card
-- choices (fn_valid_hero_slides / fn_valid_ad_cards), a public seed for the starting style
-- (fn_website_look_seed: a number made from the business id; the id itself is never sent), and the
-- look in the draft, the live document, the preview and the public storefront.
-- The footer's bottom bar (copyright, Terms, Privacy, version, Powered by) is not part of the look:
-- fn_valid_site_look refuses any footer key it does not know.
-- Reverse: ALTER TABLE public.website_settings DROP CONSTRAINT website_settings_look_check;
--          ALTER TABLE public.website_settings DROP COLUMN look; (and restore the earlier functions)

ALTER TABLE public.website_settings ADD COLUMN IF NOT EXISTS look jsonb;

CREATE OR REPLACE FUNCTION public.fn_website_look_seed(p_business_id uuid)
RETURNS integer
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT ('x' || left(md5(p_business_id::text), 7))::bit(28)::int $$;
REVOKE ALL ON FUNCTION public.fn_website_look_seed(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_website_look_seed(uuid) TO authenticated, service_role;

-- True when p_obj holds only the keys named in p_allowed, each with one of its listed values.
CREATE OR REPLACE FUNCTION public.fn_look_choices_ok(p_obj jsonb, p_allowed jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT jsonb_typeof(p_obj) = 'object'
       AND NOT EXISTS (SELECT 1 FROM jsonb_object_keys(p_obj) k WHERE NOT p_allowed ? k)
       AND NOT EXISTS (
            SELECT 1 FROM jsonb_each(p_obj) e
            WHERE jsonb_typeof(e.value) <> 'string' OR NOT (p_allowed->e.key) @> to_jsonb(e.value #>> '{}'));
$$;

CREATE OR REPLACE FUNCTION public.fn_valid_site_look(p jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_col jsonb;
    v_link jsonb;
    v_footer jsonb;
BEGIN
    IF p IS NULL OR jsonb_typeof(p) = 'null' THEN RETURN TRUE; END IF;
    IF jsonb_typeof(p) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN ('banner', 'cards', 'footer')) THEN
        RETURN FALSE;
    END IF;
    IF p ? 'banner' AND NOT public.fn_look_choices_ok(p->'banner', '{
        "arrows": ["round","square","pill","bar","none"], "markers": ["dots","lines","numbers","none"],
        "markerPlace": ["under","inside"], "corners": ["rounded","slight","square"],
        "motion": ["slide","fade","none"], "jump": ["notch","plain","none"], "width": ["inset","full"]}'::jsonb) THEN
        RETURN FALSE;
    END IF;
    IF p ? 'cards' AND NOT public.fn_look_choices_ok(p->'cards', '{
        "height": ["short","standard","tall"], "corners": ["rounded","slight","square"], "button": ["pill","square","link"]}'::jsonb) THEN
        RETURN FALSE;
    END IF;
    IF NOT p ? 'footer' THEN RETURN TRUE; END IF;
    v_footer := p->'footer';
    IF jsonb_typeof(v_footer) <> 'object' OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(v_footer) k WHERE k NOT IN ('layout', 'background', 'columns', 'contact', 'social', 'about')) THEN
        RETURN FALSE;
    END IF;
    IF v_footer ? 'layout' AND NOT (jsonb_typeof(v_footer->'layout') = 'string' AND v_footer->>'layout' IN ('columns','centred','light','bigname')) THEN RETURN FALSE; END IF;
    IF v_footer ? 'background' AND NOT (jsonb_typeof(v_footer->'background') = 'string' AND v_footer->>'background' IN ('dark','light','page')) THEN RETURN FALSE; END IF;
    IF v_footer ? 'social' AND jsonb_typeof(v_footer->'social') <> 'boolean' THEN RETURN FALSE; END IF;
    IF v_footer ? 'about' AND (jsonb_typeof(v_footer->'about') <> 'string' OR length(v_footer->>'about') > 200) THEN RETURN FALSE; END IF;
    IF v_footer ? 'contact' THEN
        IF jsonb_typeof(v_footer->'contact') <> 'object'
           OR EXISTS (SELECT 1 FROM jsonb_each(v_footer->'contact') e
                      WHERE e.key NOT IN ('phone','whatsapp','email','address','hours','rating') OR jsonb_typeof(e.value) <> 'boolean') THEN
            RETURN FALSE;
        END IF;
    END IF;
    IF v_footer ? 'columns' THEN
        IF jsonb_typeof(v_footer->'columns') <> 'array' OR jsonb_array_length(v_footer->'columns') > 4 THEN RETURN FALSE; END IF;
        FOR v_col IN SELECT value FROM jsonb_array_elements(v_footer->'columns') LOOP
            IF jsonb_typeof(v_col) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_col) k WHERE k NOT IN ('source','title','hidden','links')) THEN RETURN FALSE; END IF;
            IF jsonb_typeof(v_col->'source') IS DISTINCT FROM 'string' OR v_col->>'source' NOT IN ('shop','care','account','company','own') THEN RETURN FALSE; END IF;
            IF v_col ? 'title' AND (jsonb_typeof(v_col->'title') <> 'string' OR length(v_col->>'title') > 30) THEN RETURN FALSE; END IF;
            IF v_col ? 'hidden' AND jsonb_typeof(v_col->'hidden') <> 'boolean' THEN RETURN FALSE; END IF;
            IF v_col ? 'links' THEN
                IF v_col->>'source' <> 'own' OR jsonb_typeof(v_col->'links') <> 'array' OR jsonb_array_length(v_col->'links') > 8 THEN RETURN FALSE; END IF;
                FOR v_link IN SELECT value FROM jsonb_array_elements(v_col->'links') LOOP
                    IF jsonb_typeof(v_link) <> 'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_link) k WHERE k NOT IN ('label','href')) THEN RETURN FALSE; END IF;
                    IF jsonb_typeof(v_link->'label') IS DISTINCT FROM 'string' OR length(trim(v_link->>'label')) NOT BETWEEN 1 AND 30 THEN RETURN FALSE; END IF;
                    IF jsonb_typeof(v_link->'href') IS DISTINCT FROM 'string' OR NOT public.fn_valid_link(v_link->>'href') THEN RETURN FALSE; END IF;
                END LOOP;
            END IF;
        END LOOP;
    END IF;
    RETURN TRUE;
END;
$$;

ALTER TABLE public.website_settings DROP CONSTRAINT IF EXISTS website_settings_look_check;

-- New slide and card choices (the earlier checks, with the new keys added).
CREATE OR REPLACE FUNCTION public.fn_valid_ad_cards(p_cards jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path = 'public'
    AS $_$
DECLARE
    v_card JSONB;
    v_href TEXT;
    v_image TEXT;
BEGIN
    IF p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' OR jsonb_array_length(p_cards) > 9 THEN
        RETURN FALSE;
    END IF;
    FOR v_card IN SELECT value FROM jsonb_array_elements(p_cards) LOOP
        IF jsonb_typeof(v_card) <> 'object' THEN RETURN FALSE; END IF;
        IF EXISTS (
            SELECT 1 FROM jsonb_object_keys(v_card) k
            WHERE k NOT IN ('id', 'kind', 'title', 'body', 'kicker', 'ctaLabel', 'href', 'image', 'tone', 'hidden', 'picture', 'textPlace')
        ) THEN RETURN FALSE; END IF;
        IF v_card->>'kind' IS NULL OR v_card->>'kind' NOT IN ('poster', 'strip') THEN RETURN FALSE; END IF;
        IF jsonb_typeof(v_card->'title') IS DISTINCT FROM 'string'
           OR length(trim(v_card->>'title')) NOT BETWEEN 1 AND 60 THEN RETURN FALSE; END IF;
        IF v_card ? 'id' AND (jsonb_typeof(v_card->'id') <> 'string' OR length(v_card->>'id') > 40) THEN RETURN FALSE; END IF;
        IF v_card ? 'body' AND (jsonb_typeof(v_card->'body') <> 'string' OR length(v_card->>'body') > 120) THEN RETURN FALSE; END IF;
        IF v_card ? 'kicker' AND (jsonb_typeof(v_card->'kicker') <> 'string' OR length(v_card->>'kicker') > 30) THEN RETURN FALSE; END IF;
        IF v_card ? 'ctaLabel' AND (jsonb_typeof(v_card->'ctaLabel') <> 'string' OR length(v_card->>'ctaLabel') > 24) THEN RETURN FALSE; END IF;
        IF v_card ? 'picture' AND (jsonb_typeof(v_card->'picture') <> 'string'
           OR v_card->>'picture' NOT IN ('right', 'left', 'top', 'background')) THEN RETURN FALSE; END IF;
        IF v_card ? 'textPlace' AND (jsonb_typeof(v_card->'textPlace') <> 'string'
           OR v_card->>'textPlace' NOT IN ('top', 'middle', 'bottom')) THEN RETURN FALSE; END IF;
        IF v_card ? 'hidden' AND jsonb_typeof(v_card->'hidden') <> 'boolean' THEN RETURN FALSE; END IF;
        IF v_card ? 'tone' AND (v_card->>'tone' IS NULL
           OR v_card->>'tone' NOT IN ('ember', 'espresso', 'butter', 'peach', 'sage', 'cream')) THEN RETURN FALSE; END IF;
        IF v_card ? 'href' THEN
            IF jsonb_typeof(v_card->'href') <> 'string' THEN RETURN FALSE; END IF;
            v_href := v_card->>'href';
            -- A page on this site ("/shop?category=Milk", not "//elsewhere") or a secure web address.
            IF length(v_href) > 300
               OR v_href !~ '^(/([A-Za-z0-9._~%!$&''()*+,;=:@/?#-]*)?|https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%!$&''()*+,;=:@/?#-]*)?)$'
               OR v_href ~ '^//' THEN
                RETURN FALSE;
            END IF;
        END IF;
        IF v_card ? 'image' THEN
            IF jsonb_typeof(v_card->'image') <> 'string' THEN RETURN FALSE; END IF;
            v_image := v_card->>'image';
            IF length(v_image) > 500
               OR v_image !~ '^(https://[A-Za-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*|/hero/[a-z0-9-]+\.(webp|png|jpg))$' THEN
                RETURN FALSE;
            END IF;
        END IF;
    END LOOP;
    RETURN TRUE;
END;
$_$;


CREATE OR REPLACE FUNCTION public.fn_valid_hero_slides(p_slides jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    SET search_path = 'public'
    AS $_$
DECLARE
    v_slide JSONB;
    v_image JSONB;
    v_href  TEXT;
    v_box   JSONB;
BEGIN
    IF p_slides IS NULL OR jsonb_typeof(p_slides) <> 'array' OR jsonb_array_length(p_slides) > 6 THEN
        RETURN FALSE;
    END IF;
    FOR v_slide IN SELECT value FROM jsonb_array_elements(p_slides) LOOP
        IF jsonb_typeof(v_slide) <> 'object' THEN RETURN FALSE; END IF;
        -- Only the known keys, so nothing unexpected reaches the public website.
        IF EXISTS (
            SELECT 1 FROM jsonb_object_keys(v_slide) k
            WHERE k NOT IN ('id', 'title', 'body', 'ctaLabel', 'ctaHref', 'images', 'positions', 'phone', 'side', 'align', 'place', 'tone', 'hidden')
        ) THEN RETURN FALSE; END IF;
        IF jsonb_typeof(v_slide->'title') IS DISTINCT FROM 'string'
           OR length(trim(v_slide->>'title')) NOT BETWEEN 1 AND 90 THEN RETURN FALSE; END IF;
        IF v_slide ? 'id' AND (jsonb_typeof(v_slide->'id') <> 'string' OR length(v_slide->>'id') > 40) THEN RETURN FALSE; END IF;
        IF v_slide ? 'body' AND (jsonb_typeof(v_slide->'body') <> 'string' OR length(v_slide->>'body') > 160) THEN RETURN FALSE; END IF;
        IF v_slide ? 'hidden' AND jsonb_typeof(v_slide->'hidden') <> 'boolean' THEN RETURN FALSE; END IF;
        -- Layout choices: where the pictures go on phones and on wider screens, and the colour.
        IF v_slide ? 'phone' AND (jsonb_typeof(v_slide->'phone') <> 'string'
           OR v_slide->>'phone' NOT IN ('beside', 'above', 'below', 'none')) THEN RETURN FALSE; END IF;
        IF v_slide ? 'side' AND (jsonb_typeof(v_slide->'side') <> 'string'
           OR v_slide->>'side' NOT IN ('right', 'left', 'background')) THEN RETURN FALSE; END IF;
        IF v_slide ? 'align' AND (jsonb_typeof(v_slide->'align') <> 'string'
           OR v_slide->>'align' NOT IN ('left', 'centre')) THEN RETURN FALSE; END IF;
        IF v_slide ? 'place' AND (jsonb_typeof(v_slide->'place') <> 'string'
           OR v_slide->>'place' NOT IN ('top', 'middle', 'bottom')) THEN RETURN FALSE; END IF;
        IF v_slide ? 'tone' AND (jsonb_typeof(v_slide->'tone') <> 'string'
           OR v_slide->>'tone' NOT IN ('ember', 'espresso', 'butter', 'peach', 'sage', 'cream')) THEN RETURN FALSE; END IF;
        IF v_slide ? 'ctaLabel' AND (jsonb_typeof(v_slide->'ctaLabel') <> 'string' OR length(v_slide->>'ctaLabel') > 30) THEN RETURN FALSE; END IF;
        IF v_slide ? 'ctaHref' THEN
            IF jsonb_typeof(v_slide->'ctaHref') <> 'string' THEN RETURN FALSE; END IF;
            v_href := v_slide->>'ctaHref';
            -- A page on this site ("/shop?category=Milk", not "//elsewhere") or a secure web address.
            IF length(v_href) > 300
               OR v_href !~ '^(/([A-Za-z0-9._~%!$&''()*+,;=:@/?#-]*)?|https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%!$&''()*+,;=:@/?#-]*)?)$'
               OR v_href ~ '^//' THEN
                RETURN FALSE;
            END IF;
        END IF;
        IF jsonb_typeof(v_slide->'images') IS DISTINCT FROM 'array'
           OR jsonb_array_length(v_slide->'images') NOT BETWEEN 1 AND 3 THEN RETURN FALSE; END IF;
        FOR v_image IN SELECT value FROM jsonb_array_elements(v_slide->'images') LOOP
            IF jsonb_typeof(v_image) <> 'string'
               OR length(v_image #>> '{}') > 500
               OR (v_image #>> '{}') !~ '^(https://[A-Za-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9._~%!$&''()*+,;=:@/?-]*|/hero/[a-z0-9-]+\.(webp|png|jpg))$' THEN
                RETURN FALSE;
            END IF;
        END LOOP;
        -- Optional: where each picture sits, one box per picture, in percent of the display.
        IF v_slide ? 'positions' THEN
            IF jsonb_typeof(v_slide->'positions') <> 'array'
               OR jsonb_array_length(v_slide->'positions') <> jsonb_array_length(v_slide->'images') THEN RETURN FALSE; END IF;
            FOR v_box IN SELECT value FROM jsonb_array_elements(v_slide->'positions') LOOP
                IF jsonb_typeof(v_box) <> 'object'
                   OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_box) k WHERE k NOT IN ('x', 'y', 'w', 'h'))
                   OR jsonb_typeof(v_box->'x') IS DISTINCT FROM 'number'
                   OR jsonb_typeof(v_box->'y') IS DISTINCT FROM 'number'
                   OR jsonb_typeof(v_box->'w') IS DISTINCT FROM 'number'
                   OR jsonb_typeof(v_box->'h') IS DISTINCT FROM 'number'
                   OR (v_box->>'x')::numeric NOT BETWEEN -50 AND 100
                   OR (v_box->>'y')::numeric NOT BETWEEN -50 AND 100
                   OR (v_box->>'w')::numeric NOT BETWEEN 8 AND 200
                   OR (v_box->>'h')::numeric NOT BETWEEN 8 AND 200 THEN
                    RETURN FALSE;
                END IF;
            END LOOP;
        END IF;
    END LOOP;
    RETURN TRUE;
END;
$_$;


ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_look_check
    CHECK (public.fn_valid_site_look(look) AND pg_column_size(look) < 20000);

-- The look travels with the rest of the website document.
CREATE OR REPLACE FUNCTION public.fn_website_live_document(p_business_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object(
        'brand', jsonb_build_object(
                'industry', public.fn_guess_industry(b.business_type, b.name), 'personality', NULL, 'tone', 'warm',
                'design_preset', NULL, 'tagline', NULL, 'story', NULL, 'mission', NULL, 'audience', NULL,
                'positioning', NULL, 'guidelines', NULL, 'accent_color', NULL, 'background_color', NULL,
                'heading_font', NULL, 'body_font', NULL, 'heading_weight', NULL, 'corner_style', NULL,
                'button_style', NULL, 'density', NULL, 'image_style', NULL, 'image_ratio', NULL,
                'logo_light_url', NULL, 'logo_mark_url', NULL, 'favicon_url', NULL,
                'social_links', '{}'::jsonb, 'opening_hours', '[]'::jsonb)
            || COALESCE(to_jsonb(w) - ARRAY['business_id', 'created_at', 'updated_at', 'updated_by'], '{}'::jsonb)
            || jsonb_build_object(
                'description', NULLIF(b.description, ''), 'logo_url', NULLIF(b.logo_url, ''),
                'primary_color', NULLIF(b.primary_color, ''), 'secondary_color', NULLIF(b.secondary_color, '')),
        'home', COALESCE(s.home, 'null'::jsonb),
        'heroSlides', COALESCE(s.hero_slides, '[]'::jsonb),
        'adCards', COALESCE(s.ad_cards, '[]'::jsonb),
        'look', COALESCE(s.look, 'null'::jsonb),
        'pages', COALESCE(s.pages, '{}'::jsonb),
        'navigation', COALESCE(s.navigation, 'null'::jsonb),
        'seo', COALESCE(s.seo, 'null'::jsonb),
        'contact', jsonb_build_object('openingHours', NULLIF(trim(s.opening_hours), ''), 'whatsapp', NULLIF(trim(s.whatsapp), '')))
    FROM public.businesses b
    LEFT JOIN public.website_brand w ON w.business_id = b.id
    LEFT JOIN public.website_settings s ON s.business_id = b.id
    WHERE b.id = p_business_id;
$$;

CREATE OR REPLACE FUNCTION public.fn_website_apply(p_business_id uuid, p_doc jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_slides jsonb := COALESCE(NULLIF(p_doc->'heroSlides', 'null'::jsonb), '[]'::jsonb);
    v_cards jsonb := COALESCE(NULLIF(p_doc->'adCards', 'null'::jsonb), '[]'::jsonb);
    v_pages jsonb := COALESCE(NULLIF(p_doc->'pages', 'null'::jsonb), '{}'::jsonb);
BEGIN
    IF NOT public.has_permission(p_business_id, 'business.update') THEN
        RAISE EXCEPTION 'You do not have permission to change the website.';
    END IF;
    -- Clear messages for what the table checks would otherwise refuse with a constraint name.
    IF NOT public.fn_valid_home(p_doc->'home') THEN
        RAISE EXCEPTION 'The home page arrangement has a section the website does not know.';
    END IF;
    IF NOT public.fn_valid_navigation(p_doc->'navigation') THEN
        RAISE EXCEPTION 'A menu link is not allowed. Links go to a page of this website (starting with /) or a secure web address (https), with a name of up to 30 letters, and at most 8 links.';
    END IF;
    IF NOT public.fn_valid_seo(p_doc->'seo') THEN
        RAISE EXCEPTION 'Search engine text is too long: up to 70 letters for the title and 170 for the description. The sharing picture must be uploaded.';
    END IF;
    IF NOT public.fn_valid_pages(v_pages) THEN
        RAISE EXCEPTION 'A page has text the website cannot show.';
    END IF;

    IF NOT public.fn_valid_site_look(NULLIF(p_doc->'look', 'null'::jsonb)) THEN
        RAISE EXCEPTION 'A website look setting is not allowed. Footer links go to a page of this website (starting with /) or a secure web address (https).';
    END IF;

    PERFORM public.website_brand_save(p_business_id, p_doc->'brand');

    INSERT INTO public.website_settings (business_id) VALUES (p_business_id) ON CONFLICT (business_id) DO NOTHING;
    UPDATE public.website_settings SET
        hero_slides   = v_slides,
        ad_cards      = v_cards,
        look          = NULLIF(p_doc->'look', 'null'::jsonb),
        pages         = v_pages,
        home          = NULLIF(p_doc->'home', 'null'::jsonb),
        navigation    = NULLIF(p_doc->'navigation', 'null'::jsonb),
        seo           = NULLIF(p_doc->'seo', 'null'::jsonb),
        opening_hours = NULLIF(trim(p_doc#>>'{contact,openingHours}'), ''),
        whatsapp      = NULLIF(trim(p_doc#>>'{contact,whatsapp}'), '')
    WHERE business_id = p_business_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_website_check_document(p_business_id uuid, p_doc jsonb)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    BEGIN
        PERFORM public.fn_website_apply(p_business_id, p_doc);
        RAISE EXCEPTION USING ERRCODE = 'P0901', MESSAGE = 'website-check-ok';
    EXCEPTION
        WHEN SQLSTATE 'P0901' THEN
            RETURN NULL;
        WHEN check_violation THEN
            RETURN CASE
                WHEN SQLERRM LIKE '%hero_slides%' THEN 'A banner slide has a value the website cannot show. Check its link and picture.'
                WHEN SQLERRM LIKE '%ad_cards%' THEN 'An advert has a value the website cannot show. Check its link and picture.'
                WHEN SQLERRM LIKE '%look%' THEN 'A website look setting is not allowed.'
                WHEN SQLERRM LIKE '%hours%' THEN 'The WhatsApp number may hold digits, spaces and a leading + only, and opening hours up to 500 letters.'
                WHEN SQLERRM LIKE '%font%' THEN 'That font is not on the website''s list of fonts.'
                ELSE 'A website setting has a value that is not allowed. Check the colours, fonts and pictures.' END;
        WHEN OTHERS THEN
            RETURN SQLERRM;
    END;
END;
$$;

CREATE OR REPLACE FUNCTION public.website_draft_get(p_business_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_live jsonb;
    d public.website_drafts;
BEGIN
    IF NOT public.has_permission(p_business_id, 'business.update') THEN
        RAISE EXCEPTION 'You do not have permission to change the website.';
    END IF;
    v_live := public.fn_website_live_document(p_business_id);
    IF v_live IS NULL THEN
        RAISE EXCEPTION 'Shop not found.';
    END IF;
    SELECT * INTO d FROM public.website_drafts WHERE business_id = p_business_id;
    RETURN jsonb_build_object(
        'document', COALESCE(d.document, v_live),
        'revision', COALESCE(d.revision, 0),
        'lookSeed', public.fn_website_look_seed(p_business_id),
        'changed', d.document IS NOT NULL AND d.document IS DISTINCT FROM v_live,
        'savedAt', d.updated_at,
        'savedBy', (SELECT u.name FROM public.users u WHERE u.auth_user_id = d.updated_by LIMIT 1),
        'published', public.fn_website_published_info(p_business_id));
END;
$$;

-- Preview and public storefront carry the look and the seed.
CREATE OR REPLACE FUNCTION public.get_preview_storefront(p_slug text, p_secret text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_id uuid;
    v_doc jsonb;
    v_data jsonb;
    v_shop jsonb;
    st public.platform_settings;
BEGIN
    IF p_secret IS NULL OR p_secret !~ '^[0-9a-f]{48}$' THEN
        RETURN NULL;
    END IF;
    SELECT l.business_id INTO v_id
    FROM public.website_preview_links l
    JOIN public.businesses b ON b.id = l.business_id
    WHERE l.secret_hash = extensions.digest(p_secret, 'sha256')
      AND l.expires_at > now()
      AND b.deleted_at IS NULL
      AND b.website_slug = lower(trim(p_slug));
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    v_data := public.fn_public_storefront_data(lower(trim(p_slug)));
    IF v_data IS NULL THEN
        RETURN NULL;
    END IF;
    v_doc := COALESCE((SELECT document FROM public.website_drafts WHERE business_id = v_id),
                      public.fn_website_live_document(v_id));
    v_shop := public.fn_website_shop(v_id);
    SELECT * INTO st FROM public.platform_settings WHERE id;
    RETURN v_data || jsonb_build_object(
        'business', (v_data->'business') || jsonb_build_object(
            'description', v_doc#>>'{brand,description}',
            'logoUrl', v_doc#>>'{brand,logo_url}',
            'primaryColor', v_doc#>>'{brand,primary_color}'),
        'settings', (v_data->'settings') || jsonb_build_object(
            'openingHours', v_doc#>>'{contact,openingHours}',
            'whatsapp', v_doc#>>'{contact,whatsapp}'),
        'pages', v_doc->'pages',
        'heroSlides', COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(v_doc->'heroSlides') x
                                WHERE COALESCE((x->>'hidden')::boolean, FALSE) IS FALSE), '[]'::jsonb),
        'adCards', COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(v_doc->'adCards') x
                             WHERE COALESCE((x->>'hidden')::boolean, FALSE) IS FALSE), '[]'::jsonb),
        'brand', public.fn_website_brand_shape(v_doc->'brand'),
        'site', jsonb_build_object(
            'ordersOpen', FALSE,
            'poweredBy', (v_shop->>'powered_by')::boolean,
            'platformName', st.platform_name,
            'platformUrl', CASE WHEN st.platform_domain IS NOT NULL THEN 'https://' || st.platform_domain END,
            'host', public.fn_website_home_host(v_id),
            'preview', TRUE))
        || jsonb_strip_nulls(jsonb_build_object(
            'home', NULLIF(v_doc->'home', 'null'::jsonb),
            'navigation', NULLIF(v_doc->'navigation', 'null'::jsonb),
            'seo', NULLIF(v_doc->'seo', 'null'::jsonb),
            'look', NULLIF(v_doc->'look', 'null'::jsonb)))
        || jsonb_build_object('lookSeed', public.fn_website_look_seed(v_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.get_public_storefront(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_id uuid;
    v_shop jsonb;
    v_data jsonb;
    s public.website_settings;
    st public.platform_settings;
BEGIN
    SELECT b.id INTO v_id FROM public.businesses b
    WHERE b.website_slug = lower(trim(p_slug)) AND b.deleted_at IS NULL;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    v_shop := public.fn_website_shop(v_id);
    IF NOT (v_shop->>'open')::boolean THEN
        RETURN NULL;
    END IF;
    v_data := public.fn_public_storefront_data(lower(trim(p_slug)));
    IF v_data IS NULL THEN
        RETURN NULL;
    END IF;
    SELECT * INTO s FROM public.website_settings WHERE business_id = v_id;
    SELECT * INTO st FROM public.platform_settings WHERE id;
    RETURN v_data || jsonb_strip_nulls(jsonb_build_object(
        'home', s.home,
        'navigation', s.navigation,
        'seo', s.seo,
        'look', s.look)) || jsonb_build_object(
        'lookSeed', public.fn_website_look_seed(v_id),
        'stores', public.fn_company_stores(v_id),
        'brand', public.fn_website_brand_public(v_id),
        'site', jsonb_build_object(
            'ordersOpen', (v_shop->>'orders_open')::boolean,
            'poweredBy', (v_shop->>'powered_by')::boolean,
            'platformName', st.platform_name,
            'platformUrl', CASE WHEN st.platform_domain IS NOT NULL THEN 'https://' || st.platform_domain END,
            'host', public.fn_website_home_host(v_id)));
END;
$function$;
