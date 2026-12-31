# Selling one product in packs and pieces

Date: 2026-12-31. Asked for by the owner: eggs come in trays but sell by the tray or the piece;
medicine comes in boxes and sells by the box, strip or tablet.

## Why

Today every product has one unit and its stock counts in that unit (`products.unit`,
`products.stock`). A shop that sells eggs by the tray and by the piece has two choices, both
bad:

- one product in trays: one egg is 0.033 of a tray, which the quantity rule (1 decimal place,
  `20261130007_quantity_one_decimal.sql`) can't record;
- two products, "Eggs tray" and "Eggs piece": two stock counts that never agree, and stock value,
  low-stock alerts and the books are wrong as soon as a tray is opened.

Tray and box are fixed units with no size (`src/utils/units.ts`), so the app can't convert them.
The goal is **one stock count per product that stays right however it is sold**, with each pack
at its own price, everywhere a product is bought, counted or sold.

## Decisions made by the owner

1. **One stock, counted in the smallest piece** (eggs in eggs, medicine in tablets).
2. **Each pack has its own price**, typed by staff (a tray is usually cheaper than 30 pieces).
3. **Packs work everywhere in the first build**: till and quick sale, stock screens and counts,
   restock and buying from suppliers, receipts, website, regular orders, recipes.
4. **Approach A: the sale line remembers its pack** (below).
5. **Promotions count pieces** ("buy X get Y" adds up quantity × pack size; the free item is
   pieces, valued at the piece price). 2 trays + 5 eggs = 65 pieces.
6. **No default buying pack**: supplier price, reorder level and reorder amount stay in pieces;
   staff pick the pack on each purchase.
7. **Single pieces always sell**: the piece is always offered at `products.price`; no switch.
8. Approved the design as played back on 2026-12-31 (pack list on the product, picker at the
   till, stock shown as "4 trays + 12", buying in packs, website pack buttons, recipes in packs).

## Goals

- A product can list packs: name, pieces per pack, price, optional barcode.
- Every place that makes a line (till, quick sale, held sale, quote, invoice, sales order, online
  order, regular order, purchase, receipt of stock) can pick a pack.
- Every stock movement takes quantity × pieces per pack, in pieces.
- Money stays exact: a line's total is still price × quantity × (1 − discount), with the pack's
  price and the number of packs.
- Stock screens show the stock in the largest pack that fits plus loose pieces.

## Non-goals

- Turning two existing products ("Eggs tray", "Eggs piece") into one.
- Nested pack prices (a strip priced differently inside different boxes). Packs are a flat list,
  each a whole number of pieces.
- Selling part of a pack (0.5 tray). Packs sell in whole numbers.
- Changing units of measure, recipes' unit conversion or the 1-decimal rule for loose pieces.

## Anti-goals (a failure even if it works)

- Any money figure that disagrees with the books (money rules 1 and 2): a line total that is not
  price × quantity, a cost that is not pieces × cost per piece.
- Any stock movement that moves packs instead of pieces, or a cancel/refund that gives back a
  different number of pieces than the sale took.
- Old records changing meaning. Every existing line is a pack of 1.
- A pack sold on the website or at the till when fewer pieces are left than it holds.

## Approaches considered

- **A. The line remembers its pack (picked).** A product's packs live in their own table. Every
  line table that names a product gets the pack's name and size copied onto the line (size 1 when
  no pack). Stock movements multiply by the size. Money untouched: unit price is the pack price.
  Cost: each stock-moving function is edited once; all of it is visible and testable.
- **B. Packs as hidden linked products** sharing the main product's stock through triggers. Less
  screen work (till and website treat packs as products; job 2's groups show them as options) but
  stock appears in several rows, every report, stock value, low-stock alert and count must skip
  pack rows, and holds on a tray and on pieces can oversell together. Rejected: hard to trust,
  failures land in the books.
- **Rejected without a vote: lines in pieces at a price per piece.** 30 pieces at 500 / 30 =
  16.67 gives 500.10, not 500.00. Line money is worked out as unit price × quantity in many
  places (`20261121001_shop_features.sql`, reports, books), so this breaks money rule 2.

## Design

### Data

- `product_packs` (id, business_id, product_id → products, name text 1–30 characters,
  size numeric(14,1) ≥ 2 and whole, price numeric(14,2) > 0, barcode text NULL, sort int,
  deleted_at). Unique name per product (case-insensitive) among live packs; unique barcode per
  business across products and packs. RLS: read by the business's staff, written with the same
  permission that edits products. The `trg_zz_plan_read_only` trigger (grants_check rule 6).
- The piece itself is not a row: a line with no pack is one piece at `products.price`.
- Every line table that names a product gets `pack_id uuid NULL`, `pack_name text NULL` and
  `pack_size numeric(14,1) NOT NULL DEFAULT 1`: `transaction_items`, `online_order_items`,
  `quote_lines`, `sales_order_lines`, `sales_invoice_lines`, `sales_delivery_lines`,
  `credit_note_lines` (copied from the sale line it refunds), `purchase_items`,
  `purchase_receipt_lines`, `supplier_return_lines`, regular order days (`regular_order_days`).
  The name and size are copied when the line is made, so a pack edited or deleted later never
  changes an old line.
- `quantity` on a line stays the number of packs (or pieces when no pack). Pieces moved =
  `quantity × pack_size`, in one SQL helper `fn_line_pieces(quantity, pack_size)`.
- A pack line's `unit_price` is the pack price; `unit_cost` is `pack_size × products.cost`
  (`fn_set_sale_line_cost` and its kin). Money columns stay `numeric(14,2)`.
- Storefront JSON: each product gets `packs: [{id, name, size, price, available, inStock}]`
  (only live packs, `available` = floor(available pieces / size), shown up to 100).

### Stock movements (every one takes pieces)

The functions that change `products.stock` today (found on the test database 2026-12-31):
`fn_process_transaction_item`, `fn_sale_void_reverse`, `create_credit_note`,
`cancel_sales_delivery`, `deliver_sales_order`, `receive_purchase_lines`,
`create_supplier_return`, `fn_transfer_dispatch`, `receive_stock_transfer`,
`cancel_stock_transfer`, `settle_transfer_shortage`, `fn_manual_adjust_one`,
`change_product_unit`, `fn_take_recipe`, `fn_give_back_recipe`, `fn_create_production_batch`,
`fn_cancel_production_batch`, `fn_production_add_output`, `fn_move_kitchen_stock`. Plus the
website's 30-minute holds (`fn_held_quantities`, `fn_product_available`,
`get_product_availability`, `fn_public_storefront_data`) and the books entries that value stock
moved. Each one that reads a line's quantity uses `fn_line_pieces`. Transfers and adjustments
are typed in pieces or packs on screen but always stored in pieces.

### Till (POS, quick sale, held sales, quotes, invoices, sales orders)

- A product with packs asks **Piece, Tray, Crate** (each with its price) when tapped. Scanning a
  pack's barcode adds that pack straight away; the product's own barcode adds a piece.
- The cart line reads "Eggs, Tray (30)" with the pack price. Two packs of one product are two lines.
- Receipts, invoices, eTIMS lines and emails name the pack ("Eggs, Tray (30)"); quantity and
  price are per pack.
- Stock checks before a sale compare pieces: quantity × size against stock.

### Stock screens

- Wherever stock is shown for a product with packs: "4 trays + 12 eggs (132)", using the largest
  pack that fits once, then loose pieces. Stock counts can be typed as packs plus pieces.
- Low-stock levels, reorder levels, stock value and reports stay in pieces.

### Buying

- Purchase orders, receipts, Restock and supplier returns can pick a pack. "10 boxes at
  KSh 2,000.00" moves 1,000 tablets; the cost per piece for the average cost and the books is
  2,000.00 / 100 = 20.00 (rounded to 2 decimals, the line total stays 20,000.00).

### Website

- Packs show as option buttons on the product page and in the Choose size sheet (job 2's
  `OptionButtons`), labelled "Tray (30)". A pack is sold out when fewer pieces are left than its size.
- Cart lines carry `packId`; checkout (`place_online_order`) and the stock hold check pieces.
  Order emails, order status and regular orders name the pack.

### Promotions

- `fn_promo_evaluate` counts `quantity × pack_size` against `buy_qty` / `reward_qty` (owner's
  decision 5). The free reward is pieces at `products.price`; the discount is
  reward pieces × piece price, rounded to 2 decimals, booked as today.

### KRA eTIMS (DigiTax)

- DigiTax keeps its own stock per item in the product's unit and refuses a sale above it
  (`supabase/functions/kra-etims/digitax.ts`, `itemBody`, `stockMove`, `isShortOfStock`). How a pack
  line is sent (quantity in pieces, or each pack as its own DigiTax item) is decided in the plan
  after reading that code, under one rule: the tax filing's totals equal the sale's line totals and
  DigiTax's stock moves by the same pieces as ours.

### Recipes

- An ingredient line can be typed as a pack ("1 tray"); it is stored as pieces (30), so recipe
  costing and unit conversion stay as they are.

### Products screen (Inventory)

- A **Packs** part on the product sheet: add, edit, remove (soft delete) packs. A warning, not a
  block, when a pack's price is above size × piece price. A product's unit is the piece; the
  sheet says so ("Stock is counted in eggs").

### Errors and edge cases

- Removing a pack keeps old lines intact (name and size are on the line); it just stops showing.
- Changing a pack's size or price affects only new lines.
- `change_product_unit` (the existing unit change) multiplies pack sizes the same way, or is
  refused when the product has packs: builder's call, documented.
- Offline sales (sales outbox) carry the pack on the line like any other field.
- **A product already counted in packs** (unit "tray", stock 10): before packs can be added, the
  product sheet asks to switch it to pieces first ("1 tray = 30 eggs"), using the existing unit
  change (`change_product_unit`), so stock, cost and price scale together and the stock value in the
  books doesn't move.
- **Website group and packs together** (job 2): the size buttons (other products) show first,
  then the chosen product's pack buttons.
- **Branches:** packs belong to each branch's product row. When a stock transfer creates the
  product at the receiving branch (`fn_transfer_dispatch`), its packs are copied with it.

### Tests

- Database: `supabase/tests/stock/packs_test.sh` (new): selling 2 trays takes 60; voiding gives
  back 60; refunding 1 tray gives back 30; an online order holds and takes 60; receiving 10 boxes
  of 100 moves 1,000 and sets the cost per piece; transfer of 2 trays moves 60; a pack can't be
  sold with 29 left; old lines (pack_size 1) behave exactly as before; money: line total =
  price × quantity, books debits = credits for a pack sale; plan read-only trigger; permissions test.
- App: unit tests for the "4 trays + 12" display and the pack picker's price/cost maths.
- Website: unit tests for pack availability and cart lines with packs.

### Documents

User Guide (Inventory packs, POS, stock, buying, website), Technical Documentation (table, line
columns, `fn_line_pieces`), public User guide, Administration Guide if permissions change; PDFs;
To finish entry.

## Left to the builder

- The exact UI components for the pack picker and the Packs editor (shared components only).
- Whether `change_product_unit` scales or refuses packs.
- Migration split (one large migration or several in order) and the plan's task order.

## Calls I made (not the owner)

- Pack sizes are whole numbers of pieces, 2 or more; packs sell in whole numbers.
- Each pack can have its own barcode.
- A pack priced above its pieces is warned about, not blocked.
- The stock display uses the largest pack that fits plus loose pieces.
- The piece is not a row in `product_packs`; it is the product itself.
- eTIMS sending is settled in the plan under the rule above.
- A product counted in packs is switched to pieces before packs are added.
- Group buttons first, then pack buttons, on the website.
- Packs per branch product, copied when a transfer creates the product.
