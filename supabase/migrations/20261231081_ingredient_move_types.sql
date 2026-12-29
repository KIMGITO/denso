-- 20261231081_ingredient_move_types
-- Two kinds of stock row for moving a product for sale's stock to its kitchen ingredient and back
-- (design docs/superpowers/specs/2026-12-29-ingredients-section-design.md). Their own file: a new
-- enum value can't be used in the transaction that adds it; 20261231082 uses them.
ALTER TYPE public.inventory_adjustment_type ADD VALUE IF NOT EXISTS 'Moved to Ingredients';
ALTER TYPE public.inventory_adjustment_type ADD VALUE IF NOT EXISTS 'Moved from Product';
