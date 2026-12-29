# Ingredients and made-to-order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Products can be "not sold" (ingredient only) or "made to order" (sold without counting; each sale takes its recipe's ingredients).

**Architecture:** Two product columns; one migration `20261231078_ingredients_made_to_order.sql` changes the stock-moving functions (sale, void, delivery, cancel delivery, refund, storefront availability) and adds guard triggers. The app reads the flags in `rowToProduct`, filters the till and caps quantities through one helper.

**Tech Stack:** Postgres (Supabase), React + Zustand, shell DB tests (`supabase/tests/promotions/lib.sh`).

**Spec:** `docs/superpowers/specs/2026-12-29-ingredients-made-to-order-design.md`

## Global Constraints

- Quantities 1 decimal, money 2 decimals (`roundMoney`, `formatMoney`); no `toFixed` on amounts.
- Money rule 2: after every case, books Stock = shelf value and debits = credits on the test DB.
- Shared components only (`Switch` for the two switches).
- No new `acc_post_source` type: ingredient rows are `Production Consumption` (not posted); the sale's Cost of goods sold carries their cost through `transaction_items.unit_cost`.

## Review Focus

- Same dish on two lines of one sale: ingredients taken twice, given back once per row on void.
- Ingredient short: sale goes through, stock ends at 0, books still equal shelf (cost = what was taken).
- Dish with no recipe: sells, takes nothing, unit_cost = product cost (0 normally).
- Turning Made to order on with stock > 0: refused with a message saying to count it to 0.
- Held cart / resumed cart of a made-to-order dish with stock 0: stays in the cart.

---

### Task 1: Database

**Files:** Create `supabase/migrations/20261231078_ingredients_made_to_order.sql`, test `supabase/tests/production/made_to_order_test.sh`.

- [ ] Test (extends the recipe_units fixtures): rice/oil bought; Pilau made-to-order with recipe "20 plates: 2 kg rice + 10% waste, 500 ml oil"; sell 10 plates -> rice 25-1.1=23.9, oil 4.75, no Pilau 'Sold' row, unit_cost = ingredient cost/10, books Stock = shelf, balanced; sell an unsold ingredient -> "is not sold to customers"; void the sale -> rice back to 25; refund back to stock of a dish -> no stock change; short rice -> sale ok, rice 0, books = shelf; made_to_order on with stock>0 refused; batch of a made-to-order dish refused; show_on_website forced off when not sold; get_product_availability says inStock for a 0-stock dish.
- [ ] Run, see it fail; write migration; run until pass; run recipe_units_test.sh and money tests still pass.

### Task 2: App

**Files:** `src/types.ts`, `src/services/repositories.ts`, `src/utils/stock.ts` (new: `sellLimit(p: Product): number`), `src/stores/cartStore.ts`, `src/stores/inventoryStore.ts`, `src/features/POSView.tsx`, `src/features/InventoryView.tsx`, quotes product picker, `src/test` unit test for `sellLimit`.

- [ ] `Product.soldToCustomers?: boolean`, `Product.madeToOrder?: boolean`, mapped both ways.
- [ ] Every till stock cap uses `sellLimit`; till lists drop `soldToCustomers === false`; dish tile says "Made to order" instead of "n left".
- [ ] Product form: two `Switch`es with short help text.
- [ ] `npx tsc --noEmit`, `npm test` pass.

### Task 3: Docs and finish

- [ ] User guide + technical doc sections, PDFs rebuilt, `docs/TO_FINISH.md` steps, audit status line.
