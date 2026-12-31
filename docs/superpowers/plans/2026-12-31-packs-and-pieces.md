# Packs and Pieces Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One product can be sold, bought, counted and moved as pieces or as packs (tray of 30, box of 100), with one stock count in pieces and each pack at its own price.

**Architecture:** A `product_packs` table lists a product's packs. Every line table gets `pack_id`, `pack_name`, `pack_size` (default 1); a BEFORE trigger fills name and size from the pack, so clients only send `pack_id`. Every stock movement and every cost uses `quantity × pack_size` pieces through one SQL helper; money stays `unit_price × quantity`, with the pack price as unit price. One shared TypeScript module does the pack maths for the app, the website and the eTIMS function.

**Tech Stack:** Supabase Postgres (plpgsql, RLS), React app (`src`), React website (`website/src`), Deno edge function (`supabase/functions/kra-etims`), bash DB tests (`supabase/tests/promotions/lib.sh`), app unit tests (`src/test/runTests.ts`).

**Spec:** `docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md`

## Global Constraints

- Money rules (CLAUDE.md): line total = unit price × quantity × (1 − discount) with the pack price as unit price; a pack line's `unit_cost` = `pack_size × products.cost` rounded to 2 decimals; every pack sale's books entry balances (debits = credits) and the money balance moves by the same amount.
- Number rules: money `numeric(14,2)`, shown with `formatMoney`/`formatCurrency` (website `formatPrice`); loose-piece quantities keep 1 decimal (`QTY_DECIMALS`); pack sizes and pack quantities are whole numbers.
- Stock is always stored and moved in pieces. Old lines are `pack_size = 1` and must behave exactly as before.
- Pack: name 1–30 characters, unique per product among live packs (case-insensitive); size whole, ≥ 2; price > 0; optional barcode unique per business across `products.sku`/barcode and live packs; soft delete (`deleted_at`).
- Single pieces always sell at `products.price` (owner decision 7); there is no default buying pack (decision 6); promotions count pieces (decision 5).
- New tables: RLS on, read by business staff, written only by people who may edit products (same check as `products` updates), `trg_zz_plan_read_only`, GRANT to `authenticated` matching the policies (permission rules; `permissions_test.sh` passes).
- Screens use shared components only (`SearchableDropdown`, `NumberInput decimals`, `Input`, `Switch`, `Segmented`/`Choice`).
- Every task's DB checks run with `C=supabase_db_isms-staff_5_`.
- Never credit Claude in commits. Never stage another session's files (they work in `website/worker/`, `src/test/platformPagesTests.ts`, `docs/TO_FINISH.md` ticks): stage by path.

## Review Focus

1. A pack sold when fewer pieces are left than it holds (29 eggs, sell 1 tray) is refused with the "Not enough" message in pieces — pinned in Task 1 (`tray refused with 29 left`).
2. A refund of part of a pack line (1 of 2 trays) gives back exactly 30 pieces and the refund money is 1 × the pack price — pinned in Task 1 (`refund 1 of 2 trays`).
3. A pack edited or removed after it was sold leaves the old sale's name, size, stock and refund unchanged — pinned in Task 1 (`pack edited after the sale`).
4. A website shopper and a till cashier selling the same product at once (tray held online, pieces at the till) never take stock below 0 — pinned in Task 2 (`hold in packs counts pieces`).
5. A purchase received in boxes at a price that doesn't divide evenly (KSh 1,000.00 for 30 pieces) keeps the line total exact and the average cost per piece rounded to 2 decimals — pinned in Task 2 (`receive 1 box of 30 at 1000`).

---

### Task 1: Database core: packs, line columns, sales, voids, refunds

**Files:**
- Create: `supabase/migrations/20261231090_product_packs.sql`
- Create: `supabase/tests/stock/packs_test.sh`

**Interfaces:**
- Produces:
  - Table `product_packs (id uuid pk, business_id, product_id → products ON DELETE CASCADE, name text, size numeric(14,1), price numeric(14,2), barcode text NULL, sort int default 0, created_at, updated_at, deleted_at)`.
  - On `transaction_items, online_order_items, quote_lines, sales_order_lines, sales_invoice_lines, sales_delivery_lines, credit_note_lines, purchase_items, purchase_receipt_lines, supplier_return_lines, regular_order_days, kra_tax_lines`: `pack_id uuid NULL REFERENCES product_packs(id) ON DELETE SET NULL`, `pack_name text NULL`, `pack_size numeric(14,1) NOT NULL DEFAULT 1 CHECK (pack_size >= 1)`.
  - `fn_line_pieces(p_quantity numeric, p_pack_size numeric) RETURNS numeric` (IMMUTABLE, `p_quantity * COALESCE(p_pack_size, 1)`).
  - `fn_fill_line_pack() RETURNS trigger`, BEFORE INSERT on every table above except `kra_tax_lines` and `credit_note_lines`: when `pack_id` is set, checks the pack is live and belongs to the line's product, and sets `pack_name`, `pack_size` from it (client values ignored); when null, `pack_name := NULL, pack_size := 1`. A pack line's quantity must be whole ("Packs are sold whole.").
  - `credit_note_lines` copies `pack_id/pack_name/pack_size` from the line it refunds.
- Edits (all via the text-patch helper from `20261231078` with an "already applied" guard, like `so_patch` in `20261231089`): `fn_process_transaction_item` (stock check and decrement use `fn_line_pieces(NEW.quantity, NEW.pack_size)`; the "Not enough" message names pieces and the pack, e.g. "only 29 piece in stock, the sale has 1 Tray (30)"), `fn_set_sale_line_cost` (`unit_cost := round(p.cost * NEW.pack_size, 2)`), `fn_sale_void_reverse`, `create_credit_note` (gives back `fn_line_pieces(refund quantity, pack_size)`).

- [ ] **Step 1: Write the failing test** `supabase/tests/stock/packs_test.sh` (fixtures like `supabase/tests/kra/kra_tax_lines_test.sh`: business B1, cashier `cash`, owner). Product Eggs (unit piece, price 16, cost 12, stock 132), pack Tray (30, 450). Checks:
  - `ok "owner adds a pack"` via insert as owner; `has "cashier can't add a pack"` → permission error; `has "size 1 refused"`, `has "size 2.5 refused"`, `has "duplicate name refused"`, `has "price 0 refused"`, `has "barcode used by another product refused"` (same as a product's `sku` in the business), `has "barcode used by another pack refused"`.
  - `till` sale of 2 × Tray (send `pack_id` only, `unit_price` 450): `eq "stock 72"`; `eq "line pack_size 30"`; `eq "line pack_name Tray"`; `eq "line unit_cost 360.00"`; `eq "line total 900.00"`.
  - `eq "sale books balance"`: sum of debits = credits for the sale's `acc_post_source` entry.
  - client sends `pack_size 1` with the tray: stored 30 (`eq "size from the pack, not the client"`).
  - `has "tray refused with 29 left"` after setting stock 29 → "Not enough".
  - `has "half a tray refused"` (quantity 1.5 with a pack) → "Packs are sold whole".
  - `has "another product's pack refused"`.
  - void the sale: `eq "void gives back 60"`.
  - `refund 1 of 2 trays`: credit note for quantity 1 of the tray line → stock +30, credit line pack_size 30, refund amount 450.00.
  - `pack edited after the sale`: change the pack to size 24, price 400 → the old line still 30/450, refunding its second tray gives back 30.
  - old style line (no pack, quantity 3) → stock −3, unit_cost 12.00 (`eq "piece line unchanged"`).
  - `eq "plan check trigger"` on `product_packs`.
- [ ] **Step 2: Run** `C=supabase_db_isms-staff_5_ bash supabase/tests/stock/packs_test.sh` → FAIL (relation product_packs does not exist).
- [ ] **Step 3: Write the migration** with the table, policies (check how `products` UPDATE is authorised in its policy and use the same function), grants, columns, `fn_line_pieces`, `fn_fill_line_pack` triggers, and the four function patches.
- [ ] **Step 4: Apply and run**: apply to promo_test (`docker exec -i … psql … < migration`), run the test → all pass; rerun the migration once (must be safe); run `supabase/tests/permissions/permissions_test.sh`, `supabase/tests/sales/sale_totals_test.sh`, `supabase/tests/kra/kra_tax_lines_test.sh`, `supabase/tests/recipes/*.sh` → all pass.
- [ ] **Step 5: Commit**: `feat: database for selling products in packs`.

### Task 2: Database: every other stock movement, website, promotions, eTIMS lines

**Files:**
- Create: `supabase/migrations/20261231091_packs_everywhere.sql`
- Modify: `supabase/tests/stock/packs_test.sh` (new sections)

**Interfaces:**
- Consumes: Task 1 columns, `fn_line_pieces`.
- Produces:
  - Pieces in: `cancel_sales_delivery`, `deliver_sales_order`, `receive_purchase_lines` (cost per piece = line total ÷ pieces, rounded 2), `create_supplier_return`, `fn_transfer_dispatch`/`send_stock_transfer`, `receive_stock_transfer`, `cancel_stock_transfer`, `settle_transfer_shortage`, the online order path (`fn_build_online_order` accepts `packId` per item and prices it from the pack; `place_online_order`), `fn_held_quantities` (held pieces), `fn_product_available`, `get_product_availability`, the regular-order sale builder, `fn_kra_tax_sale_trg` (copies pack fields; quantity stays packs on the tax line, pieces = quantity × pack_size for DigiTax, see Task 7), `fn_promo_evaluate` (counts `fn_line_pieces`).
  - When `fn_transfer_dispatch` creates the product at the receiving branch it copies its live packs (a pack line on a transfer to an existing product with no matching pack name is sent in pieces).
  - Storefront JSON (`fn_public_storefront_data`) per product: `packs: [{id, name, size, price, available, inStock}]` with `available = LEAST(100, floor(available pieces / size))`, `inStock = available pieces >= size`; `[]` when none.
  - Stock counts and manual adjustments (`adjust_stock_manually`, `adjust_stock_bulk`, `fn_manual_adjust_one`) keep taking pieces; the app converts (Task 5).

- [ ] **Step 1: Add failing sections** to `packs_test.sh`: `online tray order takes 60` (place an online order with `packId`, complete it); `hold in packs counts pieces` (hold 4 trays online with 132 in stock → `get_product_availability` pieces 12, tray inStock false); `receive 10 boxes` (pack Box 100 on Tablets, receive 10 at 2,000.00 → stock +1,000, cost 20.00); `receive 1 box of 30 at 1000` (line total 1,000.00, cost per piece 33.33); `supplier return 1 box` → −100; `transfer 2 trays` → −60 at sender, +60 at receiver, packs copied when the receiver had no such product; `sales order delivery in trays`; `promo buy 60 get 6 counts pieces` (2 trays = 60 qualifies); `storefront packs` (`packs[0].size` 30, `available` 4 with 132); `kra line carries pack` (pack_size 30 on the tax line).
- [ ] **Step 2: Run** the test → the new sections FAIL.
- [ ] **Step 3: Write** `20261231091_packs_everywhere.sql` patching each function listed (read each live definition first: `select pg_get_functiondef('name'::regproc)` on promo_test; patch by text with the guard).
- [ ] **Step 4: Apply and run** the test, then `supabase/tests/buying/*.sh`, `supabase/tests/regular_orders/*.sh`, `supabase/tests/promotions/promotions_test.sh`, `supabase/tests/website/*.sh`, `supabase/tests/production/*.sh`, `supabase/tests/kra/*.sh`, `permissions_test.sh` → all pass.
- [ ] **Step 5: Commit**: `feat: purchases, transfers, online orders and promotions count packs in pieces`.

### Task 3: Shared pack maths

**Files:**
- Create: `supabase/functions/shared/packs.ts`
- Create: `src/test/packsTests.ts`; Modify: `src/test/runTests.ts`

**Interfaces:**
- Produces:
  - `export interface Pack { id: string; name: string; size: number; price: number; barcode?: string | null }`
  - `export function linePieces(quantity: number, packSize?: number | null): number`
  - `export function stockInPacks(pieces: number, packs: Pack[], unit: string): string` — largest pack that fits once, then loose pieces: `stockInPacks(132, [tray30], "egg")` → `"4 Tray + 12 egg (132)"`; no pack fits → `"12 egg"`; no packs → `"132 egg"`; uses the app's quantity formatting (1 decimal).
  - `export function packAvailable(availablePieces: number, size: number): number` (floor, capped 100).
  - `export function packCostsMore(pack: Pack, piecePrice: number): boolean` (price > size × piece price).
  - `export function packLabel(pack: Pick<Pack, 'name' | 'size'>): string` → `"Tray (30)"`.
  - `export function packByBarcode(code: string, packs: Pack[]): Pack | null` (trimmed, case-insensitive).

- [ ] **Step 1: Write failing tests** `src/test/packsTests.ts` with the examples above plus `linePieces(2, 30) === 60`, `linePieces(3, null) === 3`, `packAvailable(132, 30) === 4`, `packAvailable(29, 30) === 0`, `packCostsMore({size:30, price:500}, 16) === true`, `packCostsMore({size:30, price:450}, 16) === false`.
- [ ] **Step 2: Run** `npm test` → FAIL (module not found).
- [ ] **Step 3: Implement** `supabase/functions/shared/packs.ts` (no Deno- or DOM-only APIs, so the app, website and edge function can all import it).
- [ ] **Step 4: Run** `npm test` → pass; `npm run website:lint` → exit 0.
- [ ] **Step 5: Commit**: `feat: shared pack maths`.

### Task 4: App: Packs on the product sheet

**Files:**
- Modify: `src/features/InventoryView.tsx` (product sheet), product loading in `src/services/repositories.ts` (load live packs with products), `src/types.ts` (`Product.packs?: Pack[]`, `CartItem.pack?: Pack | null`)
- Create: `src/components/products/PacksEditor.tsx`

**Interfaces:**
- Consumes: Task 3 `Pack`, `packCostsMore`, `packLabel`.
- Produces: `Product.packs` filled wherever products load; `PacksEditor({ product, onChange })`.

- [ ] **Step 1:** `PacksEditor`: rows of Name (`Input`, 30 max), Pieces (`NumberInput decimals={0}`, min 2), Price (`NumberInput` money), Barcode (`Input`, optional), remove; Add pack. Saves straight to `product_packs` (insert/update/soft delete) and shows database refusals through the screen's error toast. Shows the warning line "A Tray costs more than 30 single egg" when `packCostsMore`. Header line: "Stock is counted in {unit}."
- [ ] **Step 2:** When the product's unit is a pack-like unit (`tray`, `box`, `dozen` or any unit with no conversion in `src/utils/units.ts` other than piece), Add pack first opens the existing unit change (`change_product_unit`) with "1 {unit} = ? pieces" so stock, cost and price scale before packs exist (spec "already counted in packs").
- [ ] **Step 3: Check**: `npm run lint` (ignore errors only in files another session is editing; list them in the commit body) and `npm test` → pass. Look at it in the running app (`npm run dev`, test DB after Task 1–2 are on it, or note in the commit that it wasn't looked at).
- [ ] **Step 4: Commit**: `feat: staff set packs on a product`.

### Task 5: App: till, documents, buying, stock, recipes, regular orders

**Files:**
- Create: `src/components/products/PackPicker.tsx` (`Choice` buttons: Piece and each pack with price)
- Modify: `src/features/POSView.tsx`, quick sale, held sales, the offline sales outbox payloads (`src/services/supabaseService.ts` `createTransaction`, `syncOfflineSale`, `tillSalePayload`), receipts (`src/services/invoice/*`, receipt text), quotes/invoices/sales orders (`src/services/salesDocs.ts` and their screens), buying (`src/services/buying.ts`, receive/restock screens), transfers screen, stock adjust/count screens, stock displays (Inventory list, product detail, stock report), recipe ingredient amount input, regular order day editor.

**Interfaces:**
- Consumes: Task 3 helpers, Task 4 `Product.packs`, `CartItem.pack`; DB columns from Tasks 1–2.
- Produces: every line payload sends `pack_id` (never size or name) and `unit_price` = pack price for pack lines.

- [ ] **Step 1: Failing tests** in `src/test/packsTests.ts`: `till line for 2 trays` — the helper that builds a `transaction_items` payload from a `CartItem` (extract it from `createTransaction` into `src/services/salePayload.ts` as `saleLinePayload(item: CartItem, transactionId: string)`) gives `pack_id`, `unit_price 450`, `quantity 2`, `line_total 900`; a piece line has `pack_id null`, `unit_price 16`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `saleLinePayload` and use it in `createTransaction`, `syncOfflineSale` and `tillSalePayload`. POS: tapping a product with packs opens `PackPicker`; a scanned barcode matching `packByBarcode` adds that pack; cart lines show `packLabel`; two packs of one product are two lines; the stock check before adding compares `linePieces` with stock.
- [ ] **Step 4:** Documents, buying, transfers, recipes, regular orders: each line editor gets the same `PackPicker` (pack optional) and sends `pack_id`. Recipes: the amount can be entered as a pack and is saved in pieces (`linePieces`), nothing stored about the pack. Stock count/adjust: an optional pack box (packs + loose pieces → pieces). Stock displays use `stockInPacks`. Receipts, invoices, quotes and PDFs name `"{product}, {packLabel}"`.
- [ ] **Step 5: Check**: `npm run lint`, `npm test` → pass; one browser look at the POS with a pack product (or say it wasn't looked at).
- [ ] **Step 6: Commit** (may be several commits by area): `feat: till, documents, buying and stock work in packs`.

### Task 6: Website: packs on the shop

**Files:**
- Modify: `website/src/api.ts` (`Product.packs?: StorefrontPack[]`, cart line `packId?: string | null`, checkout payload), `website/src/store.ts` (cart lines keyed by product + pack; job 1 `save_my_cart` lines carry `packId`), `website/src/cartRules.ts` (caps by `packAvailable`), `website/src/pages/ProductPage.tsx`, `website/src/pages/OptionPicker.tsx` (pack buttons after group buttons), `website/src/pages/CartPage.tsx`, order status and account order list names.
- Modify (DB, in a small migration `20261231092_website_cart_packs.sql`): `save_my_cart` keeps `packId`; the cart reminder email lines name the pack.

**Interfaces:**
- Consumes: storefront `packs` (Task 2), Task 3 helpers.
- Produces: `CartLine { productId: string; quantity: number; packId?: string | null }`.

- [ ] **Step 1: Failing tests** (`src/test/cartSyncTests.ts` or a new `websitePacksTests.ts`): a tray and pieces of one product are two cart lines; `capQuantity` for a tray with 132 available pieces caps at 4; an old saved cart line without `packId` still loads as pieces.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** Product page and Choose size sheet: group buttons (job 2) first, then "Piece · KSh 16.00" and each "Tray (30) · KSh 450.00"; sold-out packs greyed. Cards keep showing the piece price; when packs exist the card button opens the sheet (Choose size), as for groups.
- [ ] **Step 4: Run** `npm test`, `npm run website:lint`, `C=… bash supabase/tests/website/cart_stock_alerts_test.sh` → pass; look at it in the demo shop (add a pack to a demo product in `website/src/dev/demoStorefront.ts`).
- [ ] **Step 5: Commit**: `feat: website sells packs`.

### Task 7: KRA eTIMS sends pack lines in pieces

**Files:**
- Modify: `supabase/functions/kra-etims/digitax.ts` (line building), its tests in `supabase/tests/functions/` (or the existing digitax test file)

**Interfaces:**
- Consumes: tax line `pack_size` (Task 1/2), `linePieces`.
- Rule (spec): a pack line is sent with `qty = quantity × pack_size` pieces and `net` = the line's net total; `lineAmounts` already raises the unit price by cents until `unit × qty ≥ net`, so the filed total is never below what was paid; DigiTax stock moves by the same pieces as ours.

- [ ] **Step 1: Failing test**: a tax line of 2 × Tray (30) at 450 → item `quantity 60`, total ≥ 900.00 and < 900.00 + 60 × 0.01; stock move −60.
- [ ] **Step 2: Run** `deno test supabase/tests/functions/<digitax test>` → FAIL.
- [ ] **Step 3: Implement** using `linePieces`.
- [ ] **Step 4: Run** the deno tests → pass.
- [ ] **Step 5: Commit**: `feat: eTIMS sends pack lines as pieces`.

### Task 8: Documents and To finish

**Files:**
- Modify: `documentation/current/02-user-guide.md` (Inventory packs, POS, stock, buying, website), `documentation/current/04-technical-documentation.md` (table, columns, `fn_line_pieces`, eTIMS rule), `documentation/public/06-user-guide.md`, `documentation/current/03-administration-guide.md` if who may edit packs is described there; `docs/TO_FINISH.md` (new entry at the top, staged by path only).
- Regenerate: `python3 documentation/tools/generate_reference.py`, `build_current_pdf.py`, `build_public_pdf.py`.

- [ ] **Step 1:** Write the document changes from the code as built (version line and date).
- [ ] **Step 2:** To finish: (1) `npm run ship`, then `bash scripts/check-live-grants.sh`; (2) **You:** on Denso POS Test, Inventory → Eggs → Packs: add Tray 30 at KSh 450.00; stock shows "4 Tray + 12 egg"; (3) **You:** sell 2 trays at the till: stock drops by 60, the receipt says "Eggs, Tray (30)"; refund 1 tray: stock +30; (4) **You:** receive 10 boxes from a supplier; the cost per piece is the box price ÷ size; (5) **You:** on the test shop buy a tray online; (6) with KRA connected on test, a pack sale's eTIMS line shows the pieces; (7) `npm run promote`, then `bash scripts/check-live-grants.sh`.
- [ ] **Step 3:** Rebuild generated tables and PDFs; commit: `docs: selling products in packs and pieces`.
