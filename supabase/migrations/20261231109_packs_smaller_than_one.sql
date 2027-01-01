-- 20261231109_packs_smaller_than_one
-- Withdrawn (owner, 2027-01-01) before it ran on test or live: it gave pack sizes and stock 2
-- decimals so a Quarter litre could be 0.25 L. Quantities keep 1 decimal instead, and a half or
-- quarter litre is a pack of a product counted in ml (1 L = 1000, Half = 500, Quarter = 250), using
-- change_product_unit. Kept as an empty file so the migration history stays the same everywhere.
SELECT 1;
