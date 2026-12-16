-- The shop's exact place on Google Maps (the link from Google Maps > Share), set on Website >
-- Brand > Opening hours and contact. The website's "Open in maps" links go there; without it they
-- search Google Maps for the name and address, as before. Part of the draft's contact part, so it
-- saves to the draft and goes live on Publish like the WhatsApp number.

ALTER TABLE public.website_settings ADD COLUMN IF NOT EXISTS map_url text;

CREATE OR REPLACE FUNCTION public.fn_valid_map_url(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT p IS NULL OR (length(p) <= 500 AND p ~* '^https://((www\.)?google\.[a-z.]{2,10}/maps|maps\.google\.[a-z.]{2,10}|maps\.app\.goo\.gl|goo\.gl/maps)([/?#]|$)' AND p !~ '\s');
$$;

ALTER TABLE public.website_settings DROP CONSTRAINT IF EXISTS website_settings_map_url_check;
ALTER TABLE public.website_settings ADD CONSTRAINT website_settings_map_url_check CHECK (public.fn_valid_map_url(map_url));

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
        'contact', jsonb_build_object('openingHours', NULLIF(trim(s.opening_hours), ''), 'whatsapp', NULLIF(trim(s.whatsapp), ''), 'mapUrl', NULLIF(trim(s.map_url), '')))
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

    IF NOT public.fn_valid_map_url(NULLIF(trim(p_doc#>>'{contact,mapUrl}'), '')) THEN
        RAISE EXCEPTION 'The map link must come from Google Maps: open your shop there, press Share and copy the link.';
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
        whatsapp      = NULLIF(trim(p_doc#>>'{contact,whatsapp}'), ''),
        map_url       = NULLIF(trim(p_doc#>>'{contact,mapUrl}'), '')
    WHERE business_id = p_business_id;
END;
$$;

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
            'whatsapp', v_doc#>>'{contact,whatsapp}',
            'mapUrl', v_doc#>>'{contact,mapUrl}'),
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
    RETURN v_data || jsonb_build_object(
        'settings', COALESCE(v_data->'settings', '{}'::jsonb) || jsonb_build_object('mapUrl', NULLIF(trim(s.map_url), '')))
        || jsonb_strip_nulls(jsonb_build_object(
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
