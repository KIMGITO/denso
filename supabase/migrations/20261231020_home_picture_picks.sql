-- Home page sections can carry the products the owner picked for a look's picture spots:
-- "picks": [{"product": "<uuid>", "image": "https://..."} | null, ...] (up to 8, spot order).
-- Product ids and picture addresses are checked here so only well-formed values are stored; the
-- website then only shows products that belong to the shop (website/src/pages/spots.ts).
-- Section kinds: keep in step with SECTION_KINDS in website/src/engine/layout.ts
-- (src/test/websiteEngineTests.ts compares the two).
CREATE OR REPLACE FUNCTION public.fn_valid_home(p jsonb)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT p IS NULL OR jsonb_typeof(p) = 'null' OR (
        jsonb_typeof(p) = 'array' AND jsonb_array_length(p) <= 24
        AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p) e
            WHERE jsonb_typeof(e) <> 'object'
               OR NOT (COALESCE(e->>'kind', '') = ANY (ARRAY['hero', 'categories', 'adverts', 'strip', 'strip2',
                      'promotions', 'offers', 'products', 'reviewed', 'aisles', 'story', 'trust', 'testimonials',
                      'recent', 'guides', 'visit', 'contact', 'occasions', 'countdown', 'brands', 'faq', 'video']))
               OR (e ? 'variant' AND (jsonb_typeof(e->'variant') <> 'string' OR length(e->>'variant') > 20))
               OR (e ? 'title' AND jsonb_typeof(e->'title') <> 'null'
                   AND (jsonb_typeof(e->'title') <> 'string' OR length(e->>'title') > 60))
               OR (e ? 'hidden' AND jsonb_typeof(e->'hidden') <> 'boolean')
               OR (e ? 'picks' AND NOT (
                    jsonb_typeof(e->'picks') = 'array' AND jsonb_array_length(e->'picks') <= 8
                    AND NOT EXISTS (
                        SELECT 1 FROM jsonb_array_elements(e->'picks') k
                        WHERE jsonb_typeof(k) <> 'null'
                          AND (jsonb_typeof(k) <> 'object'
                               OR jsonb_typeof(k->'product') IS DISTINCT FROM 'string'
                               OR k->>'product' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                               OR (k ? 'image' AND (jsonb_typeof(k->'image') <> 'string'
                                    OR k->>'image' !~ '^https://[^\s<>"]+$' OR length(k->>'image') > 1000))
                               OR EXISTS (SELECT 1 FROM jsonb_object_keys(k) kk WHERE kk NOT IN ('product', 'image'))))))
               OR (e ? 'endsAt' AND (jsonb_typeof(e->'endsAt') <> 'string'
                    OR e->>'endsAt' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?Z?)?$'))
               OR (e ? 'video' AND (jsonb_typeof(e->'video') <> 'string'
                    OR e->>'video' !~ '^https://[^\s<>"]+$' OR length(e->>'video') > 1000))
               OR (e ? 'items' AND NOT (
                    jsonb_typeof(e->'items') = 'array' AND jsonb_array_length(e->'items') <= 8
                    AND NOT EXISTS (
                        SELECT 1 FROM jsonb_array_elements(e->'items') k
                        WHERE jsonb_typeof(k) <> 'object'
                           OR jsonb_typeof(k->'label') IS DISTINCT FROM 'string'
                           OR length(trim(k->>'label')) NOT BETWEEN 1 AND 40
                           OR (k ? 'text' AND (jsonb_typeof(k->'text') <> 'string' OR length(k->>'text') > 500))
                           OR (k ? 'href' AND (jsonb_typeof(k->'href') <> 'string' OR NOT public.fn_valid_link(k->>'href')))
                           OR (k ? 'image' AND (jsonb_typeof(k->'image') <> 'string'
                                OR k->>'image' !~ '^https://[^\s<>"]+$' OR length(k->>'image') > 1000))
                           OR (k ? 'product' AND (jsonb_typeof(k->'product') <> 'string'
                                OR k->>'product' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))
                           OR EXISTS (SELECT 1 FROM jsonb_object_keys(k) kk WHERE kk NOT IN ('label', 'text', 'href', 'image', 'product')))))
               OR EXISTS (SELECT 1 FROM jsonb_object_keys(e) k WHERE k NOT IN ('kind', 'variant', 'title', 'hidden', 'picks', 'items', 'endsAt', 'video'))));
$$;
