-- 20261231089_saved_items_product_options
-- Online stores, job 2 of 4 (docs/superpowers/specs/2026-12-31-saved-items-and-product-options-design.md):
--
-- 1. Product options on the website. Staff give products the same group ("Fresh Milk") and each one
--    an option name ("1 L"); the website shows them as one item with a button per option. Each
--    option stays its own product: till, stock, recipes, orders, receipts and books don't change.
--    The two columns only travel out in the storefront JSON.
-- 2. Saved items follow the account. The website already keeps a saved list on the device; a
--    signed-in shopper's list is also kept here, per shop, so it follows them to other devices.
--    Only products on the website can be saved (in stock or not), at most 100. Rows for products
--    hidden later are kept but not listed, so they come back when the product is shown again.
--
-- Guests can't use the server list (their list stays on the device). The table is closed to
-- clients: only the functions below read and write it. No money moves here.

-- ── 1. Product groups ──────────────────────────────────────────────────────────────────────
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS website_group text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS website_option text;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_website_group_check;
ALTER TABLE public.products ADD CONSTRAINT products_website_group_check CHECK (length(website_group) <= 60);
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_website_option_check;
ALTER TABLE public.products ADD CONSTRAINT products_website_option_check CHECK (length(website_option) <= 60);

-- Trimmed, and empty means "not in a group", so the website never sees "  " as a group.
CREATE OR REPLACE FUNCTION public.fn_tidy_website_group() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.website_group := NULLIF(btrim(NEW.website_group), '');
    NEW.website_option := NULLIF(btrim(NEW.website_option), '');
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_tidy_website_group() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tidy_website_group ON public.products;
CREATE TRIGGER trg_tidy_website_group BEFORE INSERT OR UPDATE OF website_group, website_option ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.fn_tidy_website_group();

-- The storefront carries them (null when not grouped).
CREATE OR REPLACE FUNCTION pg_temp.so_patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) THEN
        RAISE EXCEPTION '% does not hold the expected text once: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;
SELECT pg_temp.so_patch('public.fn_public_storefront_data(text)',
    $q$'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0$q$,
    $q$'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0,
                'group', p.website_group,
                'option', p.website_option$q$);

-- ── 2. Saved items ─────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.website_saved_items (
    account_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
    business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (account_id, product_id)
);
CREATE INDEX IF NOT EXISTS website_saved_items_list_idx
    ON public.website_saved_items (account_id, business_id, created_at DESC);

ALTER TABLE public.website_saved_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.website_saved_items FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.website_saved_items TO service_role;
DROP TRIGGER IF EXISTS trg_zz_plan_read_only ON public.website_saved_items;
CREATE TRIGGER trg_zz_plan_read_only BEFORE INSERT OR UPDATE OR DELETE ON public.website_saved_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_block_when_read_only();

-- A product a shopper may save: in their shop and on the website. In stock is not needed.
CREATE OR REPLACE FUNCTION public.fn_savable_product(p_product_id uuid, p_business_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE
        WHEN p.id IS NULL OR p.business_id <> p_business_id THEN 'That product isn''t in this shop.'
        WHEN p.deleted_at IS NOT NULL OR NOT p.show_on_website OR NOT p.sold_to_customers THEN 'That product isn''t on the website.'
    END
    FROM (SELECT 1) one LEFT JOIN public.products p ON p.id = p_product_id;
$$;
REVOKE ALL ON FUNCTION public.fn_savable_product(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- The shopper's list for their current shop, newest first, without products no longer on the website.
CREATE OR REPLACE FUNCTION public.fn_saved_list(p_account_id uuid, p_business_id uuid) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(array_agg(s.product_id ORDER BY s.created_at DESC, s.product_id), '{}')
      FROM public.website_saved_items s
      JOIN public.products p ON p.id = s.product_id
     WHERE s.account_id = p_account_id AND s.business_id = p_business_id
       AND p.deleted_at IS NULL AND p.show_on_website AND p.sold_to_customers;
$$;
REVOKE ALL ON FUNCTION public.fn_saved_list(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_item(p_product_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('save items');
    v_why text := public.fn_savable_product(p_product_id, a.business_id);
BEGIN
    IF v_why IS NOT NULL THEN RAISE EXCEPTION '%', v_why; END IF;
    IF EXISTS (SELECT 1 FROM public.website_saved_items WHERE account_id = a.id AND product_id = p_product_id) THEN
        RETURN;
    END IF;
    IF (SELECT count(*) FROM public.website_saved_items WHERE account_id = a.id AND business_id = a.business_id) >= 100 THEN
        RAISE EXCEPTION 'You can save up to 100 items.';
    END IF;
    INSERT INTO public.website_saved_items (account_id, business_id, product_id)
    VALUES (a.id, a.business_id, p_product_id) ON CONFLICT DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION public.unsave_item(p_product_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('save items');
BEGIN
    DELETE FROM public.website_saved_items WHERE account_id = a.id AND product_id = p_product_id;
END $$;

-- On sign-in: add the device's list (oldest first, so the device's newest stays newest), skipping
-- products that can't be saved and stopping at 100. Returns the whole list.
CREATE OR REPLACE FUNCTION public.merge_saved_items(p_product_ids uuid[]) RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('save items');
    v_id uuid;
    v_count int;
BEGIN
    IF cardinality(p_product_ids) > 100 THEN p_product_ids := p_product_ids[1:100]; END IF;
    SELECT count(*) INTO v_count FROM public.website_saved_items WHERE account_id = a.id AND business_id = a.business_id;
    -- The device list is newest first; add from its end.
    FOR v_id IN SELECT x FROM unnest(COALESCE(p_product_ids, '{}')) WITH ORDINALITY AS t(x, o) ORDER BY o DESC LOOP
        EXIT WHEN v_count >= 100;
        CONTINUE WHEN public.fn_savable_product(v_id, a.business_id) IS NOT NULL;
        INSERT INTO public.website_saved_items (account_id, business_id, product_id)
        VALUES (a.id, a.business_id, v_id) ON CONFLICT DO NOTHING;
        IF FOUND THEN v_count := v_count + 1; END IF;
    END LOOP;
    RETURN public.fn_saved_list(a.id, a.business_id);
END $$;

CREATE OR REPLACE FUNCTION public.my_saved_items() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    a public.customer_accounts := public.fn_shopper_account('save items');
BEGIN
    RETURN public.fn_saved_list(a.id, a.business_id);
END $$;

REVOKE ALL ON FUNCTION public.save_item(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unsave_item(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.merge_saved_items(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_saved_items() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unsave_item(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.merge_saved_items(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_saved_items() TO authenticated;
