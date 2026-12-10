-- 20261231023_website_more_designs.sql
-- Website designs (2026-12-10): six more design approaches and seven more fonts.
--
--   * fn_website_fonts() gains Bodoni Moda, Jost, Marcellus, Oswald, Karla, Quicksand, Spectral
--     (website/src/engine/brand.ts FONTS). Marcellus and Oswald are display faces: the website uses
--     them for headings only.
--   * personality and design_preset accept 'boutique', 'streetwear', 'luxe', 'wellness', 'heritage',
--     'marketplace' (website/src/engine/presets.ts).
--   * Colour sets need no change: they fill the existing colour columns.
--   * No data changes. Shops keep the design they have.
--
-- Reverse: restore fn_website_fonts() and the two checks from 20261216001 (only if no row uses the
--          new values: UPDATE website_brand SET design_preset = NULL, personality = NULL first).

CREATE OR REPLACE FUNCTION public.fn_website_fonts()
RETURNS text[]
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    -- Keep in step with FONTS in website/src/engine/brand.ts.
    SELECT ARRAY['Poppins', 'Inter', 'DM Sans', 'Manrope', 'Work Sans', 'Nunito Sans', 'Outfit',
                 'Archivo', 'Space Grotesk', 'IBM Plex Sans', 'Lora', 'Playfair Display',
                 'Cormorant Garamond', 'Fraunces', 'Source Serif 4',
                 'Plus Jakarta Sans', 'Figtree', 'Sora', 'Lexend', 'Rubik', 'Montserrat', 'Raleway',
                 'Josefin Sans', 'Barlow', 'Bricolage Grotesque', 'Syne', 'Bebas Neue',
                 'DM Serif Display', 'Libre Baskerville', 'EB Garamond', 'Merriweather', 'Abril Fatface',
                 'Bodoni Moda', 'Jost', 'Marcellus', 'Oswald', 'Karla', 'Quicksand', 'Spectral'];
$$;

ALTER TABLE public.website_brand DROP CONSTRAINT IF EXISTS website_brand_personality_check;
ALTER TABLE public.website_brand ADD CONSTRAINT website_brand_personality_check CHECK (personality IS NULL OR personality IN (
    'premium', 'friendly', 'bold', 'classic', 'minimal', 'natural', 'technical', 'playful',
    'fresh', 'editorial', 'care', 'workshop', 'bistro',
    'boutique', 'streetwear', 'luxe', 'wellness', 'heritage', 'marketplace'));

ALTER TABLE public.website_brand DROP CONSTRAINT IF EXISTS website_brand_design_preset_check;
ALTER TABLE public.website_brand ADD CONSTRAINT website_brand_design_preset_check CHECK (design_preset IS NULL OR design_preset IN (
    'original', 'premium', 'friendly', 'bold', 'classic', 'minimal', 'natural', 'technical', 'playful',
    'fresh', 'editorial', 'care', 'workshop', 'bistro',
    'boutique', 'streetwear', 'luxe', 'wellness', 'heritage', 'marketplace'));
