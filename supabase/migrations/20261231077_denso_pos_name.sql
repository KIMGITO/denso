-- The platform is called "Denso POS", never "Denso" alone (owner, 2026-12-29): search engines and
-- people mix "Denso" up with the car-parts maker. The web addresses (denso.co.ke) stay.
--
-- The name lives in one row (platform_settings) that the website, the emails and the Console read.
-- Only a name that is empty or exactly the old one changes: a name the owner typed into the
-- Console stays. No money, no books, no permissions touched.

UPDATE public.platform_settings
   SET platform_name = 'Denso POS'
 WHERE platform_name IS NULL OR trim(platform_name) IN ('', 'Denso');

UPDATE public.platform_settings
   SET email_sender_name = 'Denso POS'
 WHERE trim(email_sender_name) = 'Denso';

-- Footer lines such as "Denso, Nairobi, Kenya" (the example the Console gives).
UPDATE public.platform_settings
   SET email_footer_note = regexp_replace(email_footer_note, '\mDenso\M(?! POS)', 'Denso POS', 'g')
 WHERE email_footer_note ~ '\mDenso\M(?! POS)';
