-- 20261231091_packs_everywhere
-- Packs and pieces, part 2 (20261231090 has the table, the line columns, sales, voids, refunds):
-- every other place that moves stock or makes a line takes quantity x pack size pieces.
--   * Website: cart lines may name a pack (packId); the order prices it from the pack, the 30-minute
--     hold and the availability count pieces, the storefront lists each product's packs.
--   * Paid online orders and credit (customer account) sales carry the pack onto the sale.
--   * Purchases are priced per pack: receiving 10 boxes of 100 adds 1,000 pieces and the cost per
--     piece is the box price / 100. Supplier returns, sales-order deliveries and regular orders
--     move pieces. Promotions count pieces (owner's decision). Tax lines keep the pack.
--   * Stock transfers keep moving pieces (the app converts packs on screen); a product a transfer
--     creates at the receiving branch gets the sender's packs.

CREATE OR REPLACE FUNCTION pg_temp.pk_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- ── 1. Copying a line keeps its pack ───────────────────────────────────────────────────────
-- A server function copying lines (an online order onto its sale, a purchase line onto its
-- receipt) keeps the pack the first line had, even when staff removed that pack since.
CREATE OR REPLACE FUNCTION public.fn_fill_line_pack() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    k public.product_packs;
    v_qty numeric := COALESCE((to_jsonb(NEW)->>'quantity')::numeric, (to_jsonb(NEW)->>'qty_received')::numeric);
BEGIN
    IF NEW.pack_id IS NULL AND NEW.pack_name IS NULL THEN
        NEW.pack_size := 1;
        RETURN NEW;
    END IF;
    IF current_setting('app.copy_line_pack', true) = 'on' AND NEW.pack_name IS NOT NULL THEN
        RETURN NEW;  -- copied from a line that was checked when it was made
    END IF;
    SELECT * INTO k FROM public.product_packs WHERE id = NEW.pack_id AND deleted_at IS NULL;
    IF NOT FOUND OR k.product_id IS DISTINCT FROM NEW.product_id THEN
        RAISE EXCEPTION 'That pack is not sold with this product any more.';
    END IF;
    IF v_qty IS NOT NULL AND v_qty <> trunc(v_qty) THEN
        RAISE EXCEPTION 'Packs are sold whole: % %.', public.fn_qty(v_qty), k.name;
    END IF;
    NEW.pack_name := k.name;
    NEW.pack_size := k.size;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_fill_line_pack() FROM PUBLIC, anon, authenticated;

-- Paid online orders become sales with the same packs.
DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['public.confirm_online_order_payment', 'public.fn_settle_online_order_airtel', 'public.fn_settle_online_order_card'] LOOP
        PERFORM pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.oid = to_regproc(f)),
            $q$    INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, line_total)
    SELECT v_tx_id, product_id, product_name, unit_price, quantity, line_total
    FROM public.online_order_items
    WHERE order_id = v_order.id;$q$,
            $q$    PERFORM set_config('app.copy_line_pack', 'on', true);
    INSERT INTO public.transaction_items (transaction_id, product_id, product_name, unit_price, quantity, line_total, pack_id, pack_name, pack_size)
    SELECT v_tx_id, product_id, product_name, unit_price, quantity, line_total, pack_id, pack_name, pack_size
    FROM public.online_order_items
    WHERE order_id = v_order.id;
    PERFORM set_config('app.copy_line_pack', 'off', true);$q$);
    END LOOP;
END $$;

-- Credit (customer account) sales from the till send pack_id like paid ones.
SELECT pg_temp.pk_patch('public.process_customer_transaction'::regproc::regprocedure,
    $q$                (transaction_id, product_id, product_name, unit_price,
                 quantity, discount_percentage, line_total)$q$,
    $q$                (transaction_id, product_id, product_name, unit_price,
                 quantity, discount_percentage, line_total, pack_id)$q$);
SELECT pg_temp.pk_patch('public.process_customer_transaction'::regproc::regprocedure,
    $q$                COALESCE((v_item->>'discount_percentage')::NUMERIC, 0),
                v_line_total
            );$q$,
    $q$                COALESCE((v_item->>'discount_percentage')::NUMERIC, 0),
                v_line_total,
                NULLIF(v_item->>'pack_id', '')::UUID
            );$q$);

-- ── 2. Website orders and holds ────────────────────────────────────────────────────────────
-- Held stock is pieces.
SELECT pg_temp.pk_patch('public.fn_held_quantities(uuid, uuid)',
    $q$SELECT i.product_id, sum(i.quantity)$q$,
    $q$SELECT i.product_id, sum(public.fn_line_pieces(i.quantity, i.pack_size))$q$);

-- A cart line may name a pack: priced from the pack, checked in pieces across the whole cart.
SELECT pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = 'fn_build_online_order'),
    $q$        SELECT i.product_id, sum(i.quantity) AS quantity,
               p.name, p.unit, p.price, p.stock, p.id AS found_id
        FROM (
            SELECT (e->>'productId')::UUID AS product_id, (e->>'quantity')::NUMERIC(14,3) AS quantity
            FROM jsonb_array_elements(p_items) e
        ) i
        LEFT JOIN public.products p
            ON p.id = i.product_id
           AND p.business_id = v_account.business_id
           AND p.deleted_at IS NULL
           AND p.show_on_website
           AND p.price > 0
        GROUP BY i.product_id, p.name, p.unit, p.price, p.stock, p.id
    LOOP
        IF v_line.found_id IS NULL THEN
            RAISE EXCEPTION 'A product in your cart is no longer available.';
        END IF;$q$,
    $q$        SELECT g.*, sum(g.quantity * g.size) OVER (PARTITION BY g.product_id) AS product_pieces
        FROM (
            SELECT i.product_id, i.pack_id, sum(i.quantity) AS quantity,
                   p.name, p.unit, COALESCE(k.price, p.price) AS price, p.stock, p.id AS found_id,
                   COALESCE(k.size, 1) AS size, k.name AS pack_name, (i.pack_id IS NULL OR k.id IS NOT NULL) AS pack_ok
            FROM (
                SELECT (e->>'productId')::UUID AS product_id, (e->>'quantity')::NUMERIC(14,3) AS quantity,
                       NULLIF(e->>'packId', '')::UUID AS pack_id
                FROM jsonb_array_elements(p_items) e
            ) i
            LEFT JOIN public.products p
                ON p.id = i.product_id
               AND p.business_id = v_account.business_id
               AND p.deleted_at IS NULL
               AND p.show_on_website
               AND p.price > 0
            LEFT JOIN public.product_packs k
                ON k.id = i.pack_id AND k.product_id = i.product_id AND k.deleted_at IS NULL
            GROUP BY i.product_id, i.pack_id, p.name, p.unit, k.price, p.price, p.stock, p.id, k.size, k.name, k.id
        ) g
        ORDER BY g.product_id, g.size DESC
    LOOP
        IF v_line.found_id IS NULL OR NOT v_line.pack_ok THEN
            RAISE EXCEPTION 'A product in your cart is no longer available.';
        END IF;$q$);
SELECT pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = 'fn_build_online_order'),
    $q$        v_left := public.fn_product_available(v_line.product_id, v_order_id);
        IF v_left < v_line.quantity THEN
            IF v_left <= 0 THEN
                RAISE EXCEPTION '% is sold out right now. Please remove it from your cart.', v_line.name;
            END IF;
            RAISE EXCEPTION 'Only % left of %. Please lower the amount in your cart.',
                trim_scale(v_left), v_line.name;
        END IF;

        INSERT INTO public.online_order_items
            (order_id, product_id, product_name, unit, unit_price, quantity, line_total)
        VALUES
            (v_order_id, v_line.product_id, v_line.name, v_line.unit, v_line.price, v_line.quantity,
             round(v_line.price * v_line.quantity, 2));$q$,
    $q$        -- Pieces: every line of this product in the cart together (a tray and loose pieces).
        v_left := public.fn_product_available(v_line.product_id, v_order_id);
        IF v_left < v_line.product_pieces THEN
            IF v_left < v_line.size THEN
                RAISE EXCEPTION '% is sold out right now. Please remove it from your cart.',
                    v_line.name || COALESCE(' (' || v_line.pack_name || ')', '');
            END IF;
            RAISE EXCEPTION 'Only % left of %. Please lower the amount in your cart.',
                trim_scale(floor(v_left / v_line.size)), v_line.name || COALESCE(' (' || v_line.pack_name || ')', '');
        END IF;

        INSERT INTO public.online_order_items
            (order_id, product_id, product_name, unit, unit_price, quantity, line_total, pack_id)
        VALUES
            (v_order_id, v_line.product_id, v_line.name, v_line.unit, v_line.price, v_line.quantity,
             round(v_line.price * v_line.quantity, 2), v_line.pack_id);$q$);

-- What a shopper can still buy of each pack (whole packs, up to 100), for the cart.
SELECT pg_temp.pk_patch('public.get_product_availability(text, uuid[])',
    $q$            'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0))$q$,
    $q$            'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) > 0,
            'packs', COALESCE((SELECT jsonb_object_agg(k.id, jsonb_build_object(
                    'available', CASE WHEN p.made_to_order THEN 100 ELSE LEAST(100, GREATEST(0, floor((p.stock - COALESCE(h.held, 0)) / k.size))) END,
                    'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) >= k.size))
                FROM public.product_packs k WHERE k.product_id = p.id AND k.deleted_at IS NULL), '{}'::jsonb)))$q$);

-- The storefront lists each product's packs.
SELECT pg_temp.pk_patch('public.fn_public_storefront_data(text)',
    $q$                'option', p.website_option$q$,
    $q$                'option', p.website_option,
                'packs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                        'id', k.id, 'name', k.name, 'size', trim_scale(k.size), 'price', k.price,
                        'available', CASE WHEN p.made_to_order THEN 100 ELSE LEAST(100, GREATEST(0, floor((p.stock - COALESCE(h.held, 0)) / k.size))) END,
                        'inStock', p.made_to_order OR p.stock - COALESCE(h.held, 0) >= k.size)
                        ORDER BY k.size, k.sort)
                    FROM public.product_packs k WHERE k.product_id = p.id AND k.deleted_at IS NULL), '[]'::jsonb)$q$);

-- ── 3. Buying ──────────────────────────────────────────────────────────────────────────────
-- A purchase line is priced per pack. The receipt line keeps the pack; stock gets pieces and the
-- cost per piece is the pack price / its size (rounded to 2 decimals; the money is the line total).
SELECT pg_temp.pk_patch('public.receive_purchase_lines'::regproc::regprocedure,
    $q$        INSERT INTO public.purchase_receipt_lines
            (business_id, receipt_id, purchase_item_id, product_id, name, unit, unit_price, qty_received, qty_damaged)
        VALUES (v_p.business_id, v_receipt, v_item.id, v_item.product_id, v_item.name, v_item.unit, v_item.price, v_rec, v_dmg);$q$,
    $q$        PERFORM set_config('app.copy_line_pack', 'on', true);
        INSERT INTO public.purchase_receipt_lines
            (business_id, receipt_id, purchase_item_id, product_id, name, unit, unit_price, qty_received, qty_damaged, pack_id, pack_name, pack_size)
        VALUES (v_p.business_id, v_receipt, v_item.id, v_item.product_id, v_item.name, v_item.unit, v_item.price, v_rec, v_dmg,
                v_item.pack_id, v_item.pack_name, v_item.pack_size);
        PERFORM set_config('app.copy_line_pack', 'off', true);$q$);
SELECT pg_temp.pk_patch('public.receive_purchase_lines'::regproc::regprocedure,
    $q$        IF v_rec > 0 AND v_item.product_id IS NOT NULL THEN$q$,
    $q$        -- From here on, pieces: stock, cost per piece, the stock log and any transfer onwards.
        IF v_item.pack_size > 1 THEN
            v_rec := v_rec * v_item.pack_size;
            v_item.price := round(v_item.price / v_item.pack_size, 2);
        END IF;
        IF v_rec > 0 AND v_item.product_id IS NOT NULL THEN$q$);

-- A supplier return is entered in pieces; its default cost per piece comes from the purchase line.
SELECT pg_temp.pk_patch('public.create_supplier_return'::regproc::regprocedure,
    $q$SELECT price INTO v_cost FROM public.purchase_items WHERE purchase_id = v_pid AND product_id = v_prod.id LIMIT 1;$q$,
    $q$SELECT round(price / pack_size, 2) INTO v_cost FROM public.purchase_items WHERE purchase_id = v_pid AND product_id = v_prod.id LIMIT 1;$q$);

-- ── 4. Quotes, sales orders, deliveries, invoices ──────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
    FOREACH f IN ARRAY ARRAY['save_quote', 'save_sales_order'] LOOP
        PERFORM pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = f),
            $q$           l.discount_pct, l.vat_rate, l.line_net, l.line_vat, l.line_total
    FROM jsonb_to_recordset(v_lines) AS l(position INTEGER, product_id UUID, name TEXT, unit TEXT, quantity NUMERIC,
         unit_price NUMERIC, discount_pct NUMERIC, vat_rate NUMERIC, line_net NUMERIC, line_vat NUMERIC, line_total NUMERIC);$q$,
            $q$           l.discount_pct, l.vat_rate, l.line_net, l.line_vat, l.line_total, l.pack_id
    FROM jsonb_to_recordset(v_lines) AS l(position INTEGER, product_id UUID, name TEXT, unit TEXT, quantity NUMERIC,
         unit_price NUMERIC, discount_pct NUMERIC, vat_rate NUMERIC, line_net NUMERIC, line_vat NUMERIC, line_total NUMERIC, pack_id UUID);$q$);
        PERFORM pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = f),
            $q$discount_pct, vat_rate, line_net, line_vat, line_total)
    SELECT v_id, p_business_id, l.position,$q$,
            $q$discount_pct, vat_rate, line_net, line_vat, line_total, pack_id)
    SELECT v_id, p_business_id, l.position,$q$);
    END LOOP;
END $$;

SELECT pg_temp.pk_patch('public.quote_to_order(uuid)',
    $q$    INSERT INTO public.sales_order_lines (order_id, business_id, position, product_id, name, unit, quantity, unit_price,
                                          discount_pct, vat_rate, line_net, line_vat, line_total)
    SELECT v_id, business_id, position, product_id, name, unit, quantity, unit_price, discount_pct, vat_rate,
           line_net, line_vat, line_total$q$,
    $q$    PERFORM set_config('app.copy_line_pack', 'on', true);
    INSERT INTO public.sales_order_lines (order_id, business_id, position, product_id, name, unit, quantity, unit_price,
                                          discount_pct, vat_rate, line_net, line_vat, line_total, pack_id, pack_name, pack_size)
    SELECT v_id, business_id, position, product_id, name, unit, quantity, unit_price, discount_pct, vat_rate,
           line_net, line_vat, line_total, pack_id, pack_name, pack_size$q$);

SELECT pg_temp.pk_patch('public.invoice_sales_order(uuid, jsonb, date, integer, text)',
    $q$        INSERT INTO public.sales_invoice_lines (invoice_id, business_id, order_line_id, position, product_id, name, unit,
            quantity, unit_price, discount_pct, vat_rate, line_net, line_vat, line_total)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.position, v_l.product_id, v_l.name, v_l.unit, v_qty, v_l.unit_price,
            v_l.discount_pct, v_l.vat_rate, v_net, v_vat, v_net + v_vat);$q$,
    $q$        PERFORM set_config('app.copy_line_pack', 'on', true);
        INSERT INTO public.sales_invoice_lines (invoice_id, business_id, order_line_id, position, product_id, name, unit,
            quantity, unit_price, discount_pct, vat_rate, line_net, line_vat, line_total, pack_id, pack_name, pack_size)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.position, v_l.product_id, v_l.name, v_l.unit, v_qty, v_l.unit_price,
            v_l.discount_pct, v_l.vat_rate, v_net, v_vat, v_net + v_vat, v_l.pack_id, v_l.pack_name, v_l.pack_size);
        PERFORM set_config('app.copy_line_pack', 'off', true);$q$);

-- Delivering takes pieces; a delivery line keeps the order line's pack and costs size x cost per piece.
SELECT pg_temp.pk_patch('public.deliver_sales_order'::regproc::regprocedure,
    $q$                UPDATE public.products SET stock = GREATEST(0, v_old - v_qty), updated_at = NOW() WHERE id = v_l.product_id;$q$,
    $q$                UPDATE public.products SET stock = GREATEST(0, v_old - v_qty * v_l.pack_size), updated_at = NOW() WHERE id = v_l.product_id;$q$);
SELECT pg_temp.pk_patch('public.deliver_sales_order'::regproc::regprocedure,
    $q$'Reconciliation', -v_qty,
                    v_old, GREATEST(0, v_old - v_qty), 'Sold'$q$,
    $q$'Reconciliation', -v_qty * v_l.pack_size,
                    v_old, GREATEST(0, v_old - v_qty * v_l.pack_size), 'Sold'$q$);
SELECT pg_temp.pk_patch('public.deliver_sales_order'::regproc::regprocedure,
    $q$        INSERT INTO public.sales_delivery_lines (delivery_id, business_id, order_line_id, product_id, name, quantity, unit_cost, made_to_order)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.product_id, v_l.name, v_qty, round(COALESCE(v_cost, 0), 2), v_mto);$q$,
    $q$        PERFORM set_config('app.copy_line_pack', 'on', true);
        INSERT INTO public.sales_delivery_lines (delivery_id, business_id, order_line_id, product_id, name, quantity, unit_cost, made_to_order,
                                                 pack_id, pack_name, pack_size)
        VALUES (v_id, v_o.business_id, v_l.id, v_l.product_id, v_l.name, v_qty,
                round(COALESCE(v_cost, 0) * CASE WHEN v_mto THEN 1 ELSE v_l.pack_size END, 2), v_mto,
                v_l.pack_id, v_l.pack_name, v_l.pack_size);
        PERFORM set_config('app.copy_line_pack', 'off', true);$q$);
-- Cancelling a delivery gives back pieces.
SELECT pg_temp.pk_patch('public.cancel_sales_delivery'::regproc::regprocedure,
    $q$v_old + v_l.quantity$q$, $q$v_old + v_l.quantity * v_l.pack_size$q$, 2);
SELECT pg_temp.pk_patch('public.cancel_sales_delivery'::regproc::regprocedure,
    $q$'Restock', v_l.quantity, v_old$q$, $q$'Restock', v_l.quantity * v_l.pack_size, v_old$q$);

-- Crediting an invoice line keeps its pack (stock back in pieces, cost per pack).
SELECT pg_temp.pk_patch('public.create_credit_note(uuid, jsonb)',
    $q$            IF v_cost IS NULL THEN
                SELECT cost INTO v_cost FROM public.products WHERE id = v_il.product_id;
            END IF;
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, invoice_line_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, unit_cost)
            VALUES (v_id, p_business_id, v_il.id, v_il.product_id, v_il.name, v_qty, v_net, v_vat, v_net + v_vat,$q$,
    $q$            IF v_cost IS NULL THEN
                SELECT cost * v_il.pack_size INTO v_cost FROM public.products WHERE id = v_il.product_id;
            END IF;
            INSERT INTO public.credit_note_lines (credit_note_id, business_id, invoice_line_id, product_id, name, quantity,
                                                  line_net, line_vat, line_total, pack_id, pack_name, pack_size, unit_cost)
            VALUES (v_id, p_business_id, v_il.id, v_il.product_id, v_il.name, v_qty, v_net, v_vat, v_net + v_vat,
                    v_il.pack_id, v_il.pack_name, v_il.pack_size,$q$);

-- ── 5. Transfers: a product created at the receiving branch gets the sender's packs ────────
SELECT pg_temp.pk_patch('public.receive_stock_transfer'::regproc::regprocedure,
    $q$            RETURNING * INTO v_dest;
            v_created := v_created + 1;$q$,
    $q$            RETURNING * INTO v_dest;
            v_created := v_created + 1;
            INSERT INTO public.product_packs (business_id, product_id, name, size, price, sort)
            SELECT v_t.to_business_id, v_dest.id, k.name, k.size, k.price, k.sort
              FROM public.product_packs k
             WHERE k.product_id = v_item.from_product_id AND k.deleted_at IS NULL;$q$);

-- ── 6. Promotions count pieces (owner's decision): 2 trays of 30 are 60 ────────────────────
SELECT pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = 'fn_promo_evaluate'),
    $q$'q', x.quantity, 'dp'$q$,
    $q$'q', x.quantity * COALESCE(pk.size, 1), 'dp'$q$);
SELECT pg_temp.pk_patch((SELECT p.oid::regprocedure FROM pg_proc p WHERE p.proname = 'fn_promo_evaluate'),
    $q$             AS (product_id uuid, quantity numeric, unit_price numeric, discount_percentage numeric, product_name text))
         WITH ORDINALITY AS x(product_id, quantity, unit_price, discount_percentage, product_name, ord)
    LEFT JOIN public.products pr ON pr.id = x.product_id;$q$,
    $q$             AS (product_id uuid, quantity numeric, unit_price numeric, discount_percentage numeric, product_name text, pack_id uuid))
         WITH ORDINALITY AS x(product_id, quantity, unit_price, discount_percentage, product_name, pack_id, ord)
    LEFT JOIN public.products pr ON pr.id = x.product_id
    LEFT JOIN public.product_packs pk ON pk.id = x.pack_id AND pk.product_id = x.product_id;$q$);

-- ── 7. Tax lines keep the pack of the line they describe (eTIMS sends pieces) ──────────────
CREATE OR REPLACE FUNCTION public.fn_kra_line_pack() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
    IF NEW.line_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN NEW; END IF;
    v_id := NEW.line_key::uuid;
    IF NEW.kind = 'sale' THEN
        SELECT pack_id, pack_name, pack_size INTO NEW.pack_id, NEW.pack_name, NEW.pack_size FROM public.transaction_items WHERE id = v_id;
    ELSIF NEW.kind = 'credit_note' THEN
        SELECT pack_id, pack_name, pack_size INTO NEW.pack_id, NEW.pack_name, NEW.pack_size FROM public.credit_note_lines WHERE id = v_id;
    ELSE
        SELECT pack_id, pack_name, pack_size INTO NEW.pack_id, NEW.pack_name, NEW.pack_size FROM public.sales_invoice_lines WHERE id = v_id;
    END IF;
    NEW.pack_size := COALESCE(NEW.pack_size, 1);
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.fn_kra_line_pack() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_00_kra_line_pack ON public.kra_tax_lines;
CREATE TRIGGER trg_00_kra_line_pack BEFORE INSERT ON public.kra_tax_lines
    FOR EACH ROW EXECUTE FUNCTION public.fn_kra_line_pack();
