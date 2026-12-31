-- Integrity fixes from the 2026-12-31 audit (docs/audits/INTEGRITY_AUDIT_2026-12-31.md).
-- Every change here makes the books, the Payments balances and the shelf agree again:
--   A1 Wallet top-up takes a payment method and goes through process_business_payment, like a debt
--      payment: a payment row, the money balance and the books, in one transaction. It used to be
--      booked as Cash and never moved the money balance.
--   A2 "Use wallet" is money paid back to the customer: wallet down, money balance down, books
--      Dr Customer wallet money / Cr the money account. It used to be booked as paying off debt.
--   A3 A cost change with stock on hand posts a Revaluation (Stock vs Stock losses & count differences).
--   A4 Stock received at a price other than its cost, and stock sent back to a supplier at a price
--      other than its cost, post the difference the same way. A supplier bill's price difference goes
--      to Stock losses & count differences (the shelf value doesn't change when a bill comes in).
--   A5 Debt added or reduced by hand is one server function (adjust_customer_debt), not two app writes.
--   B  The tables that hold money and stock refuse direct writes from the app's key (anon/authenticated)
--      that would skip the books: stock, customer balances, new lines on a saved sale, hard deletes of
--      expenses and of products with stock, and rows in payments, stock history and the customer ledger.
--      Server functions run as their owner, so they are not affected.
--   B8 A "Debt reduced by hand" ledger row lowers what customers owe in the books (it raised it).

ALTER TYPE public.inventory_adjustment_type ADD VALUE IF NOT EXISTS 'Revaluation';

CREATE OR REPLACE FUNCTION pg_temp.ix_patch(p_fn regprocedure, p_old text, p_new text, p_count int DEFAULT 1) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_def text := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_new IN v_def) > 0 THEN RETURN; END IF;  -- already applied
    IF (length(v_def) - length(replace(v_def, p_old, ''))) <> length(p_old) * p_count THEN
        RAISE EXCEPTION '% does not hold the expected text % time(s): %', p_fn, p_count, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- A3/A4. Stock value follows the shelf (count x cost).
-- ---------------------------------------------------------------------------------------------

-- Records the difference between what the shelf is worth now and what the books were told, for one
-- product: (stock x cost now) - (stock x cost before) - p_booked (the value the books already got
-- for this movement, + in / - out). A row in the stock history (Revaluation, quantity 0) carries the
-- amount in value_rounding, so rebuilding the books posts the same figure.
CREATE OR REPLACE FUNCTION public.fn_stock_value_gap(p_product_id uuid, p_old_stock numeric, p_old_cost numeric,
                                                     p_booked numeric, p_reason text, p_ref text, p_who text)
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    p public.products%ROWTYPE;
    v_gap numeric(14,2);
BEGIN
    SELECT * INTO p FROM public.products WHERE id = p_product_id;
    IF NOT FOUND OR p.made_to_order THEN RETURN 0; END IF;
    v_gap := round(GREATEST(p.stock, 0) * COALESCE(p.cost, 0), 2)
           - round(GREATEST(COALESCE(p_old_stock, 0), 0) * COALESCE(p_old_cost, 0), 2)
           - COALESCE(p_booked, 0);
    IF v_gap = 0 THEN RETURN 0; END IF;
    INSERT INTO public.inventory_adjustments
        (business_id, product_id, product_name, type, quantity_adjusted, previous_stock, new_stock,
         reason, staff_name, reference_number, value_rounding)
    VALUES (p.business_id, p.id, p.name, 'Revaluation', 0, p.stock, p.stock,
            left(COALESCE(p_reason, 'Stock value changed'), 500), COALESCE(NULLIF(p_who, ''), 'System'), p_ref, v_gap);
    RETURN v_gap;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_stock_value_gap(uuid, numeric, numeric, numeric, text, text, text) FROM PUBLIC, anon, authenticated;

-- A cost change alone (Inventory > Edit, the assistant): the stock already on the shelf is now worth
-- more or less. Changes that also move stock or the unit (receiving, production, transfers, unit
-- change) value their own movement and are left to their functions.
CREATE OR REPLACE FUNCTION public.fn_product_cost_revalue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF public.fn_company_purging() THEN RETURN NULL; END IF;
    IF NEW.cost IS DISTINCT FROM OLD.cost AND NEW.stock = OLD.stock AND NEW.unit IS NOT DISTINCT FROM OLD.unit
       AND NEW.deleted_at IS NULL AND GREATEST(NEW.stock, 0) > 0 THEN
        PERFORM public.fn_stock_value_gap(NEW.id, OLD.stock, OLD.cost, 0,
            'Cost changed from KSh ' || to_char(COALESCE(OLD.cost, 0), 'FM999,999,990.00')
                || ' to KSh ' || to_char(COALESCE(NEW.cost, 0), 'FM999,999,990.00'),
            NULL, COALESCE(NULLIF(NEW.last_modified_by, ''), public.fn_my_display_name(NEW.business_id)));
    END IF;
    RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_product_cost_revalue ON public.products;
CREATE TRIGGER trg_product_cost_revalue AFTER UPDATE OF cost ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.fn_product_cost_revalue();

-- Receiving: the books get what was paid (the receipt), the shelf is counted at cost.
SELECT pg_temp.ix_patch('public.receive_purchase_lines(uuid, jsonb, text, boolean)',
    $q$    v_prod     public.products%ROWTYPE;$q$,
    $q$    v_prod     public.products%ROWTYPE;
    v_line_value NUMERIC;  -- what the receipt books for this line (20261231099)$q$);
SELECT pg_temp.ix_patch('public.receive_purchase_lines(uuid, jsonb, text, boolean)',
    $q$        v_value := v_value + round(v_rec * v_item.price, 2);$q$,
    $q$        v_line_value := round(v_rec * v_item.price, 2);
        v_value := v_value + v_line_value;$q$);
SELECT pg_temp.ix_patch('public.receive_purchase_lines(uuid, jsonb, text, boolean)',
    $q$                        || CASE WHEN v_dmg > 0 THEN ' · ' || public.fn_qty(v_dmg) || ' damaged, not added' ELSE '' END
                );$q$,
    $q$                        || CASE WHEN v_dmg > 0 THEN ' · ' || public.fn_qty(v_dmg) || ' damaged, not added' ELSE '' END
                );
                -- Bought at a price other than the cost, or the cost changed: the difference (20261231099).
                PERFORM public.fn_stock_value_gap(v_prod.id, v_prod.stock, v_prod.cost, v_line_value,
                    'Bought at KSh ' || to_char(v_item.price, 'FM999,999,990.00') || ' per ' || v_item.unit
                        || ', stock valued at its cost', v_no, v_me);$q$);

-- Sent back to a supplier: the books take out the return price, the shelf loses count x cost.
SELECT pg_temp.ix_patch('public.create_supplier_return(uuid, jsonb)',
    $q$        v_total := v_total + round(v_qty * v_cost, 2);$q$,
    $q$        v_total := v_total + round(v_qty * v_cost, 2);
        PERFORM public.fn_stock_value_gap(v_prod.id, v_prod.stock, v_prod.cost, -round(v_qty * v_cost, 2),
            'Sent back at KSh ' || to_char(v_cost, 'FM999,999,990.00') || ', stock valued at its cost', v_no, v_me);$q$);

-- A supplier bill that differs from what was received: a price difference, not stock on the shelf.
SELECT pg_temp.ix_patch('public.acc_buying_lines(text, uuid)',
    $q$public.acc_account(v_bill.business_id, 'inventory'), v_bill.difference);$q$,
    $q$public.acc_account(v_bill.business_id, 'stock_loss'), v_bill.difference);$q$);

-- The books: a Revaluation row posts its stored amount.
SELECT pg_temp.ix_patch('public.acc_post_source(text, uuid)',
    $q$        ELSIF ia.deleted_at IS NULL AND ia.type::TEXT IN ('Moved to Ingredients', 'Moved from Product')$q$,
    $q$        ELSIF ia.deleted_at IS NULL AND ia.type::TEXT = 'Revaluation' AND COALESCE(ia.value_rounding, 0) <> 0 THEN
            -- Stock value moved with the cost, or bought / sent back at another price (20261231099).
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'inventory'), ia.value_rounding);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'stock_loss'), -ia.value_rounding);
        ELSIF ia.deleted_at IS NULL AND ia.type::TEXT IN ('Moved to Ingredients', 'Moved from Product')$q$);

-- The books trigger and the books rebuild list the stock history types that post; add Revaluation.
DROP TRIGGER IF EXISTS trg_acc_stock_adj ON public.inventory_adjustments;
CREATE CONSTRAINT TRIGGER trg_acc_stock_adj AFTER INSERT OR UPDATE ON public.inventory_adjustments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN ((new.type)::text = ANY (ARRAY['Damage'::text, 'Production Waste'::text, 'Reconciliation'::text])
          OR ((new.type)::text = 'Restock'::text AND new.reason = 'Opening stock'::text)
          OR ((new.type)::text = ANY (ARRAY['Moved to Ingredients'::text, 'Moved from Product'::text, 'Revaluation'::text])
              AND new.value_rounding <> (0)::numeric))
    EXECUTE FUNCTION public.acc_trg_post('stock_adj');
SELECT pg_temp.ix_patch('public.acc_source_ids(uuid, text, integer, integer)',
    $q$                 OR (type::TEXT IN ('Moved to Ingredients', 'Moved from Product') AND value_rounding <> 0))$q$,
    $q$                 OR (type::TEXT IN ('Moved to Ingredients', 'Moved from Product', 'Revaluation') AND value_rounding <> 0))$q$);

-- ---------------------------------------------------------------------------------------------
-- A2/B8. Customer ledger rows in the books.
-- ---------------------------------------------------------------------------------------------
SELECT pg_temp.ix_patch('public.acc_post_source(text, uuid)',
    $q$        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL THEN
            v_memo := 'Wallet money paid debt · ' || v_cname;$q$,
    $q$        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL AND v_ref LIKE 'payout-%' THEN
            -- Wallet money handed back to the customer (process_wallet_spend, 20261231099).
            v_memo := 'Wallet money paid back (' || v_method || ') · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'wallets'), cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, public.acc_money_key(v_place)), -cl.amount);
        ELSIF cl.type = 'wallet_usage' AND cl.transaction_id IS NULL THEN
            v_memo := 'Wallet money paid debt · ' || v_cname;$q$);
SELECT pg_temp.ix_patch('public.acc_post_source(text, uuid)',
    $q$        ELSIF cl.type IN ('debt_adjustment', 'debt_creation') AND cl.transaction_id IS NULL AND v_ref NOT LIKE 'merge-%' THEN$q$,
    $q$        ELSIF cl.type = 'debt_adjustment' AND cl.transaction_id IS NULL AND v_ref NOT LIKE 'merge-%' THEN
            -- Debt taken off by hand: what customers owe goes down (20261231099; it went up before).
            v_memo := 'Debt reduced by hand · ' || v_cname;
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'receivable'), -cl.amount, 'customer', v_party, v_cname);
            v_lines := public.acc_l(v_lines, public.acc_account(v_b, 'opening'), cl.amount);
        ELSIF cl.type = 'debt_creation' AND cl.transaction_id IS NULL AND v_ref NOT LIKE 'merge-%' THEN$q$);

-- ---------------------------------------------------------------------------------------------
-- A1. Wallet top-up: a payment with a method.
-- ---------------------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.process_wallet_topup(uuid, uuid, numeric, text, text, text);
CREATE OR REPLACE FUNCTION public.process_wallet_topup(p_business_id uuid, p_customer_id uuid, p_amount numeric,
    p_recorded_by text, p_note text, p_reference_id text, p_method text DEFAULT 'Cash')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_amount NUMERIC(14,2) := round(COALESCE(p_amount, 0), 2);
    v_method TEXT := COALESCE(NULLIF(trim(p_method), ''), 'Cash');
    v_ref    TEXT := COALESCE(NULLIF(trim(p_reference_id), ''), 'wallet-topup-' || gen_random_uuid());
    v_cust   public.customers%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.debts');
    PERFORM public.assert_business_member(p_business_id);

    -- Already recorded (old ledger-only top-ups, or a payment with this reference): safe to retry.
    IF EXISTS (SELECT 1 FROM public.customer_ledger WHERE business_id = p_business_id
                AND reference_id IN (v_ref, v_ref || '-debt-payment', v_ref || '-wallet-topup'))
       OR EXISTS (SELECT 1 FROM public.payments WHERE business_id = p_business_id AND reference_code = v_ref) THEN
        RETURN;
    END IF;
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be greater than zero.';
    END IF;

    SELECT * INTO v_cust FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found: %', p_customer_id;
    END IF;
    IF v_cust.merged_into_id IS NOT NULL THEN
        SELECT * INTO v_cust FROM public.customers WHERE id = v_cust.merged_into_id FOR UPDATE;
    END IF;

    -- Debt first, the rest to the wallet; money balance and books from the payment row.
    PERFORM public.process_business_payment(
        p_business_id, v_ref, v_amount, v_method, v_cust.name, v_cust.phone, 'Success', NOW(),
        v_cust.id, v_cust.name, 'customer',
        COALESCE(NULLIF(trim(p_note), ''), 'Wallet top-up via ' || v_method),
        p_recorded_by
    );
END;
$$;
REVOKE ALL ON FUNCTION public.process_wallet_topup(uuid, uuid, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_topup(uuid, uuid, numeric, text, text, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- A2. Use wallet = money paid back to the customer.
-- ---------------------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.process_wallet_spend(uuid, uuid, numeric, text, text, text);
CREATE OR REPLACE FUNCTION public.process_wallet_spend(p_business_id uuid, p_customer_id uuid, p_amount numeric,
    p_recorded_by text, p_note text, p_reference_id text, p_method text DEFAULT 'Cash')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_amount NUMERIC(14,2) := round(COALESCE(p_amount, 0), 2);
    v_method TEXT := COALESCE(NULLIF(trim(p_method), ''), 'Cash');
    v_ref    TEXT := 'payout-' || COALESCE(NULLIF(trim(p_reference_id), ''), gen_random_uuid()::text);
    v_cust   public.customers%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'pos.create_sale', 'customers.debts');
    PERFORM public.assert_business_member(p_business_id);
    IF v_method NOT IN ('Cash', 'M-Pesa', 'Airtel Money', 'Card', 'Bank') THEN
        RAISE EXCEPTION 'Choose how the money was paid back: Cash, M-Pesa, Airtel Money, Card or Bank.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.customer_ledger WHERE business_id = p_business_id
                AND reference_id IN (v_ref, NULLIF(trim(p_reference_id), ''))) THEN
        RETURN;
    END IF;
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be greater than zero.';
    END IF;

    SELECT * INTO v_cust FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found: %', p_customer_id;
    END IF;
    IF v_amount > COALESCE(v_cust.wallet_balance, 0) THEN
        RAISE EXCEPTION 'Not enough money in the wallet.';
    END IF;

    UPDATE public.customers SET wallet_balance = COALESCE(wallet_balance, 0) - v_amount WHERE id = v_cust.id;
    -- "via <method>" first: the books read the method from the note.
    INSERT INTO public.customer_ledger
        (business_id, customer_id, type, amount, wallet_balance, debt_balance, recorded_by, note, reference_id)
    VALUES (p_business_id, v_cust.id, 'wallet_usage', v_amount,
            COALESCE(v_cust.wallet_balance, 0) - v_amount, COALESCE(v_cust.debt_balance, 0), p_recorded_by,
            'Paid back via ' || v_method || COALESCE(': ' || NULLIF(trim(p_note), ''), ''), v_ref);
    PERFORM public.fn_post_money_asset(p_business_id, v_method, -v_amount,
        'Wallet money paid back · ' || v_cust.name, NULL, NULL, COALESCE(p_recorded_by, 'Staff'));
END;
$$;
REVOKE ALL ON FUNCTION public.process_wallet_spend(uuid, uuid, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_wallet_spend(uuid, uuid, numeric, text, text, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- A5. Debt added or reduced by hand, in one transaction.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_customer_debt(p_business_id uuid, p_customer_id uuid, p_amount numeric,
    p_operation text, p_recorded_by text, p_note text, p_reference_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_amount NUMERIC(14,2) := round(COALESCE(p_amount, 0), 2);
    v_ref    TEXT := COALESCE(NULLIF(trim(p_reference_id), ''), 'debt-adj-' || gen_random_uuid());
    v_cust   public.customers%ROWTYPE;
    v_after  public.customers%ROWTYPE;
BEGIN
    PERFORM public.assert_permission(p_business_id, 'customers.debts');
    PERFORM public.assert_business_member(p_business_id);
    IF p_operation NOT IN ('add', 'subtract') THEN
        RAISE EXCEPTION 'Choose add or subtract.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.customer_ledger WHERE business_id = p_business_id AND reference_id = v_ref) THEN
        SELECT * INTO v_after FROM public.customers WHERE id = p_customer_id;
        RETURN jsonb_build_object('debt', v_after.debt_balance, 'wallet', v_after.wallet_balance, 'already', true);
    END IF;
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be greater than zero.';
    END IF;

    SELECT * INTO v_cust FROM public.customers
    WHERE id = p_customer_id AND business_id = p_business_id AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Customer not found: %', p_customer_id;
    END IF;
    IF v_cust.merged_into_id IS NOT NULL THEN
        RAISE EXCEPTION 'This customer was merged into another. Open that one.';
    END IF;

    IF p_operation = 'add' THEN
        INSERT INTO public.customer_ledger
            (business_id, customer_id, type, amount, wallet_balance, debt_balance, recorded_by, note, reference_id)
        VALUES (p_business_id, v_cust.id, 'debt_creation', v_amount, COALESCE(v_cust.wallet_balance, 0),
                COALESCE(v_cust.debt_balance, 0) + v_amount, p_recorded_by,
                COALESCE(NULLIF(trim(p_note), ''), 'Manual debt increase'), v_ref);
        -- Money in the wallet pays the new debt at once (trg_wallet_pays_debt), as for any new debt.
        UPDATE public.customers SET debt_balance = COALESCE(debt_balance, 0) + v_amount WHERE id = v_cust.id;
    ELSE
        IF v_amount > COALESCE(v_cust.debt_balance, 0) THEN
            RAISE EXCEPTION 'That is more than the customer owes.';
        END IF;
        INSERT INTO public.customer_ledger
            (business_id, customer_id, type, amount, wallet_balance, debt_balance, recorded_by, note, reference_id)
        VALUES (p_business_id, v_cust.id, 'debt_adjustment', v_amount, COALESCE(v_cust.wallet_balance, 0),
                COALESCE(v_cust.debt_balance, 0) - v_amount, p_recorded_by,
                COALESCE(NULLIF(trim(p_note), ''), 'Manual debt reduction'), v_ref);
        UPDATE public.customers SET debt_balance = COALESCE(debt_balance, 0) - v_amount WHERE id = v_cust.id;
    END IF;

    SELECT * INTO v_after FROM public.customers WHERE id = v_cust.id;
    RETURN jsonb_build_object('debt', v_after.debt_balance, 'wallet', v_after.wallet_balance, 'already', false);
END;
$$;
REVOKE ALL ON FUNCTION public.adjust_customer_debt(uuid, uuid, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_customer_debt(uuid, uuid, numeric, text, text, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- B. Direct writes from the app's key that would skip the books.
-- These guards run as the caller (no SECURITY DEFINER): inside server functions current_user is the
-- owner, so only writes sent straight to the table by a signed-in user (or anon) are refused.
-- ---------------------------------------------------------------------------------------------

-- B2. Customer balances: a new customer starts at 0; balances change only through payments, sales,
-- the Pay sheet functions and refunds.
SELECT pg_temp.ix_patch('public.fn_guard_customer_balances()',
    $q$        IF NOT public.has_permission(NEW.business_id, 'customers.manage') THEN
            NEW.wallet_balance := 0;
            NEW.debt_balance := 0;
        END IF;
        RETURN NEW;$q$,
    $q$        -- An opening balance would have no ledger row or books entry (20261231099): add it with Pay.
        NEW.wallet_balance := 0;
        NEW.debt_balance := 0;
        RETURN NEW;$q$);
SELECT pg_temp.ix_patch('public.fn_guard_customer_balances()',
    $q$    IF (NEW.wallet_balance, NEW.debt_balance) IS DISTINCT FROM (OLD.wallet_balance, OLD.debt_balance)
       AND NOT public.has_permission(NEW.business_id, 'customers.manage') THEN
        RAISE EXCEPTION 'Your role does not allow changing balances.' USING ERRCODE = '42501';$q$,
    $q$    IF (NEW.wallet_balance, NEW.debt_balance) IS DISTINCT FROM (OLD.wallet_balance, OLD.debt_balance) THEN
        -- Every role (20261231099): a balance typed in has no ledger row or books entry.
        RAISE EXCEPTION 'Balances change through Pay (debt paid, top-up, debt added), sales and refunds. Refresh and try again.'
            USING ERRCODE = '42501';$q$);

-- Helpers the guards call (they read rows the caller may not see).
CREATE OR REPLACE FUNCTION public.fn_sale_has_saved_lines(p_transaction_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT EXISTS (SELECT 1 FROM public.transaction_items WHERE transaction_id = p_transaction_id AND created_at < now());
$$;
CREATE OR REPLACE FUNCTION public.fn_assert_product_removable(p_product_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_block text[];
BEGIN
    IF public.fn_company_purging() THEN RETURN; END IF;
    v_block := public.fn_delete_blockers('product', p_product_id);
    IF cardinality(v_block) > 0 THEN
        RAISE EXCEPTION '%', v_block[1] USING ERRCODE = 'P0001', HINT = 'delete_blocked';
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_sale_has_saved_lines(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_assert_product_removable(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_sale_has_saved_lines(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.fn_assert_product_removable(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_guard_direct_books_write()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
    IF current_user NOT IN ('anon', 'authenticated') THEN
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    IF TG_TABLE_NAME = 'products' THEN
        IF TG_OP = 'UPDATE' AND NEW.stock IS DISTINCT FROM OLD.stock THEN
            -- B1: a typed-in count has no stock history and no books entry.
            RAISE EXCEPTION 'Stock changes go through Adjust stock, Stock count or Restock from supplier, so they are logged and in the books.'
                USING ERRCODE = '42501';
        ELSIF TG_OP = 'DELETE' THEN
            -- B7: a product never sold is really deleted; with stock left its value would stay in the books.
            PERFORM public.fn_assert_product_removable(OLD.id);
            RETURN OLD;
        END IF;
        RETURN NEW;
    ELSIF TG_TABLE_NAME = 'transaction_items' THEN
        -- B3: lines are added to a sale only while it is being saved (the same transaction), or to a
        -- sale saved with no lines (the till's retry). A line added later is goods with no money.
        IF public.fn_sale_has_saved_lines(NEW.transaction_id) THEN
            RAISE EXCEPTION 'A saved sale can''t be changed. Use Edit or Refund in Sales Log.' USING ERRCODE = '42501';
        END IF;
        RETURN NEW;
    ELSIF TG_TABLE_NAME = 'expenses' THEN
        -- B4: removing keeps the record and reverses the money and the books.
        RAISE EXCEPTION 'Remove the expense instead of deleting it: that keeps the record and puts the money back.'
            USING ERRCODE = '42501';
    ELSIF TG_TABLE_NAME = 'payments' THEN
        -- B5: a payment row moves the books; the money balance moves only through the payment functions.
        RAISE EXCEPTION 'Payments are recorded with Record payment, Pay debt or Top up, so the money balance moves too.'
            USING ERRCODE = '42501';
    ELSIF TG_TABLE_NAME = 'inventory_adjustments' THEN
        -- B6: a history row with no stock change.
        RAISE EXCEPTION 'Stock history is written by Adjust stock, Stock count, Restock and sales.' USING ERRCODE = '42501';
    ELSIF TG_TABLE_NAME = 'customer_ledger' THEN
        -- A ledger row with no balance change.
        RAISE EXCEPTION 'Customer balances change through Pay (debt paid, top-up, debt added), sales and refunds.'
            USING ERRCODE = '42501';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_0_guard_direct_write ON public.products;
CREATE TRIGGER trg_0_guard_direct_write BEFORE UPDATE OR DELETE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
DROP TRIGGER IF EXISTS trg_0_guard_direct_write ON public.transaction_items;
CREATE TRIGGER trg_0_guard_direct_write BEFORE INSERT ON public.transaction_items
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
-- After trg_expense_fee_guard (triggers run in name order), so a Paystack fee keeps its own message.
DROP TRIGGER IF EXISTS trg_guard_direct_write ON public.expenses;
CREATE TRIGGER trg_guard_direct_write BEFORE DELETE ON public.expenses
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
DROP TRIGGER IF EXISTS trg_0_guard_direct_write ON public.payments;
CREATE TRIGGER trg_0_guard_direct_write BEFORE INSERT OR UPDATE OR DELETE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
DROP TRIGGER IF EXISTS trg_0_guard_direct_write ON public.inventory_adjustments;
CREATE TRIGGER trg_0_guard_direct_write BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_adjustments
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
DROP TRIGGER IF EXISTS trg_0_guard_direct_write ON public.customer_ledger;
CREATE TRIGGER trg_0_guard_direct_write BEFORE INSERT OR UPDATE OR DELETE ON public.customer_ledger
    FOR EACH ROW EXECUTE FUNCTION public.fn_guard_direct_books_write();
