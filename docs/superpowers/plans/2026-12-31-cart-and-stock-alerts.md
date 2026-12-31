# Cart Reminder and Back-in-Stock Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-in shoppers get one email about a cart they left, and one email when a sold-out product they asked about is back.

**Architecture:** Everything runs in the database (approach A). A new table keeps each signed-in shopper's cart; a pg_cron job every 15 minutes queues reminders through the existing `fn_email_queue`. A trigger on `products.stock` queues back-in-stock emails whenever stock goes from 0 to above 0, whatever caused it. The existing email drain sends both; the shared renderer gets two templates; the website saves carts and shows the alert button.

**Tech Stack:** Postgres (Supabase, pg_cron), Deno email renderer (`supabase/functions/shared/email`), React website (`website/src`, zustand store).

**Spec:** `docs/superpowers/specs/2026-12-31-cart-and-stock-alerts-design.md`

## Global Constraints

- Both kinds have purpose `service` (they follow "Order updates and reminders"), category `orders`, identity `business`, `default_on = true`.
- Back-in-stock requests: signed-in, non-guest shoppers only. Requests older than 60 days never fire.
- One reminder per cart (a cart is "new" again only after it changes). None if the shopper placed an online order after the last cart change, or no line is in stock and shown on the website.
- Cart reminder idle time = the kind's automation delay, default `default_delay_minutes = 180`.
- Money in emails shows 2 decimals via the renderer's existing money formatter; quantities at most 1 decimal.
- New tables: RLS on, no client grants (all access through SECURITY DEFINER RPCs that use `auth.uid()`); `bash supabase/tests/permissions/permissions_test.sh` passes.
- Website controls use shared components (`ui.tsx`, `Checkbox.tsx`), no raw `<select>`.
- No Claude attribution in commits.
- Migration file: `supabase/migrations/20261231088_cart_and_stock_alerts.sql`, safe to rerun (`IF NOT EXISTS`, `CREATE OR REPLACE`, `ON CONFLICT`).

## Review Focus

1. Stock goes 0 → 5 → 0 → 3 in one day: each request fires once only (it is marked notified), so nobody gets two emails.
2. A product is restocked while hidden from the website or soft-deleted: no email; the request stays waiting.
3. A shopper saves a cart, orders it from another device, and the local cart still holds lines: no reminder, because an order exists after the last cart change.
4. A cart line names a product that was since deleted: the reminder lists only live products, and is skipped when none are left.
5. The shopper's branch differs from the product's (multi-branch company): requests and carts are keyed by the product's `business_id`, so the email comes from the branch that restocked.

---

### Task 1: Database: tables, RPCs, email kinds, job and trigger

**Files:**
- Create: `supabase/migrations/20261231088_cart_and_stock_alerts.sql`
- Create: `supabase/tests/website/cart_stock_alerts_test.sh` (style of `supabase/tests/website/email_outbox_test.sh`, uses `../promotions/lib.sh`)

**Interfaces:**
- Produces tables:
  - `website_carts (account_id uuid PK → customer_accounts(id) ON DELETE CASCADE, business_id uuid NOT NULL, lines jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now(), reminded_at timestamptz)`
  - `stock_alert_requests (id uuid PK, business_id uuid NOT NULL, product_id uuid NOT NULL → products(id) ON DELETE CASCADE, account_id uuid NOT NULL → customer_accounts(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), notified_at timestamptz, cancelled_at timestamptz)` with a unique partial index on `(product_id, account_id) WHERE notified_at IS NULL AND cancelled_at IS NULL`.
- Produces RPCs (SECURITY DEFINER, `GRANT EXECUTE ... TO authenticated`, refuse guests: `auth.jwt()->'app_metadata'->>'guest' = 'true'` → `RAISE EXCEPTION 'Sign in to ...'`):
  - `save_my_cart(p_lines jsonb) RETURNS void`: upsert for `auth.uid()`; sets `updated_at = now()` and `reminded_at = NULL` only when `lines` changed; at most 50 lines, quantities > 0.
  - `my_cart() RETURNS jsonb`: the saved lines or `'[]'`.
  - `request_stock_alert(p_product_id uuid) RETURNS void`: product must be live and shown on website; idempotent.
  - `cancel_stock_alert(p_product_id uuid) RETURNS void`: sets `cancelled_at` on the open request.
  - `my_stock_alerts() RETURNS uuid[]`: product ids with an open request less than 60 days old.
- Produces `fn_queue_cart_reminders() RETURNS integer` (count queued), scheduled `cron.schedule('cart-reminders', '*/15 * * * *', ...)` guarded like `expire-order-holds`.
- Produces trigger `trg_products_back_in_stock AFTER UPDATE OF stock ON products FOR EACH ROW WHEN (OLD.stock <= 0 AND NEW.stock > 0)` calling `fn_products_back_in_stock()`.
- Email payloads (Task 2 renders them):
  - `cart_reminder`: `{"items":[{"name":text,"quantity":numeric,"price":numeric}], "total": numeric}`
  - `back_in_stock`: `{"productId":uuid, "productName":text, "price":numeric}`
- Dedupe keys: `'cart:' || account_id || ':' || extract(epoch from updated_at)::bigint` and `'stock:' || request id`.

- [ ] **Step 1: Write the failing test** `cart_stock_alerts_test.sh`, with these checks (`eq`/`has`/`ok` from `lib.sh`; shopper Ann as in `email_outbox_test.sh`, `notify_service = true`):
  - `save_my_cart` as Ann, then set `updated_at = now() - interval '4 hours'`; `select fn_queue_cart_reminders()` → `1`; `email_outbox` has one `cart_reminder` to `ann@t.test` with `payload->'items'->0->>'name'` = `Eggs tray` and `payload->>'total'` = `800.00` (2 × 400).
  - Running `fn_queue_cart_reminders()` again → `0` (one per cart).
  - Cart idle only 1 hour → `0`.
  - Ann places an online order after the cart change → `0`.
  - Product stock 0 for every line → `0`.
  - Ann sets `notify_service = false` → the row is `skipped` (existing queue rule).
  - `email_automation` off for `cart_reminder` on this business → `0` rows queued.
  - `request_stock_alert` as Ann on a product with stock 0; `update products set stock = 5` → one `back_in_stock` row; request has `notified_at`. Then `stock = 0`, then `stock = 3` → still one row (Review Focus 1).
  - Hidden product (`show_on_website = false`) restocked → no row, request still open (Review Focus 2).
  - Request with `created_at = now() - interval '61 days'` restocked → no row.
  - `cancel_stock_alert` then restock → no row.
  - Guest JWT (`app_metadata.guest = true`) calling `request_stock_alert` → `ERROR` containing `Sign in`.
  - `select count(*) from website_carts` as Ann (client role) → `ERROR` (no grant).
- [ ] **Step 2: Run to verify it fails**
  Run: `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/website/cart_stock_alerts_test.sh`
  Expected: failures, `function save_my_cart(...) does not exist`.
- [ ] **Step 3: Write the migration.** Register the two kinds in `email_kinds` with the same column list and `ON CONFLICT (kind) DO UPDATE` as `20261223001_email_system.sql` (rows one per line in the ` ('kind', 'orders', 'business', ...` shape, because `email_render_test.ts` parses them): `cart_reminder` delay 180, cooldown 0, variables `{item_count,cart_total}`, sort 48; `back_in_stock` delay 0, cooldown 0, variables `{product_name,product_price}`, sort 49. In `fn_queue_cart_reminders`, read the idle time per business with `fn_email_automation(business_id, 'cart_reminder')`, and pass `p_send_after := now() - make_interval(mins => a.delay_minutes)` so `fn_email_queue` (which adds the delay again) sends now. Set `reminded_at = now()` whatever the queue returns, so a cart is never retried. Price lines from current `products.price`, only rows with `deleted_at IS NULL AND show_on_website AND stock > 0`; total via `round(..., 2)`. The trigger skips rows where `NEW.deleted_at IS NOT NULL OR NOT NEW.show_on_website`, otherwise queues one email per open request under 60 days (recipient: `customer_accounts.email`) and sets `notified_at`. The job also deletes requests older than 60 days and notified/cancelled ones older than 30 days.
- [ ] **Step 4: Run the test and the permissions test**
  Run: the Step 2 command, then `bash supabase/tests/permissions/permissions_test.sh`
  Expected: `passed N, failed 0` for both.
- [ ] **Step 5: Commit**
  `git add supabase/migrations/20261231088_cart_and_stock_alerts.sql supabase/tests/website/cart_stock_alerts_test.sh && git commit -m "feat: database for cart reminders and back-in-stock alerts"`

### Task 2: Email templates

**Files:**
- Create: `supabase/functions/shared/email/templates/shopping.ts` (exports `SHOPPING`)
- Modify: `supabase/functions/shared/email/render.ts` (spread `...SHOPPING` into `TEMPLATES`)
- Modify: `supabase/functions/shared/email/samples.json` (samples for both kinds, Kenyan names, KSh amounts)
- Modify: `supabase/tests/functions/email_render_test.ts` (add `"20261231088_cart_and_stock_alerts.sql"` to `MIGRATIONS`)
- Test: `supabase/tests/functions/customer_emails_test.ts`

**Interfaces:**
- Consumes: Task 1 payloads and variable names.
- Produces: `SHOPPING: Readonly<Record<"cart_reminder" | "back_in_stock", Template>>` (`Template` from `../types.ts`).

- [ ] **Step 1: Add failing tests** in `customer_emails_test.ts`:
  - `cart_reminder` with items `[{name:"Eggs tray",quantity:2,price:400},{name:"Milk 500ml",quantity:1.5,price:65}]`, total `897.5`: the text part includes `KSh 897.50`, `1.5`, `Eggs tray`; the button links to `https://shop.example/cart`.
  - `back_in_stock` with `productName "Eggs tray"`, `price 400`: subject includes `Eggs tray`, text includes `KSh 400.00`; the button links to `https://shop.example/products/<productId>` (Task 3 makes the website forward an id to the product's readable path).
- [ ] **Step 2: Run to verify they fail**
  Run: `deno test --allow-env --allow-read --no-config supabase/tests/functions/customer_emails_test.ts supabase/tests/functions/email_render_test.ts`
  Expected: FAIL, unknown kind / missing template.
- [ ] **Step 3: Write the templates.** Copy (owner may edit later on Emails → Automation):
  - cart_reminder: subject `You left {{item_count}} items in your cart`, heading `Still want these?`, intro `Hello {{first_name}},\n\nYour cart at {{business_name}} is saved. Prices below are today's.`, button `Go to your cart`, body = item table + total row (reuse the money/quantity helpers used by `orderItems` in `templates/orders.ts`), why `You're getting this because you added items to your cart at {{business_name}}.`
  - back_in_stock: subject `{{product_name}} is back in stock`, heading `It's back`, intro `Hello {{first_name}},\n\n**{{product_name}}** is back at {{business_name}} for {{product_price}}. Stock can run out again, so order soon if you want it.`, button `See it in the shop`, why `You're getting this because you asked us to tell you when it was back.`
- [ ] **Step 4: Run the tests**
  Run: the Step 2 command. Expected: all pass (render test confirms the variables match `email_kinds`).
- [ ] **Step 5: Commit**
  `git add supabase/functions/shared/email supabase/tests/functions && git commit -m "feat: cart reminder and back-in-stock emails"`

### Task 3: Website: save the cart, alert button

**Files:**
- Modify: `website/src/api.ts` (add `saveMyCart(lines: CartLine[]): Promise<void>`, `fetchMyCart(): Promise<CartLine[]>`, `requestStockAlert(productId: string): Promise<void>`, `cancelStockAlert(productId: string): Promise<void>`, `fetchMyStockAlerts(): Promise<string[]>`, each a `supabase.rpc` call to Task 1's function; errors go through `friendlyError`)
- Modify: `website/src/store.ts` (cart sync)
- Create: `website/src/pages/StockAlertButton.tsx` (`export function StockAlertButton({ product }: { product: Product })`)
- Modify: `website/src/pages/ProductPage.tsx` (render `StockAlertButton` where the out-of-stock branch of the `product.inStock ?` block is, around line 212; when the route's slug matches no product but equals a product id, replace the URL with that product's path from `productPaths` in `website/src/seo.ts`)

**Interfaces:**
- Consumes: Task 1 RPC names and arguments (`p_lines`, `p_product_id`).

- [ ] **Step 1: Cart sync in `store.ts`.** When signed in and not `isGuest`: subscribe to `useCart` line changes and call `saveMyCart` 2 s after the last change (one pending timer). After sign-in, if the local cart is empty, load `fetchMyCart()` into it (so the email's button works on another device); if it is not empty, save the local cart. Placing an order already clears the cart, which saves `[]`. Guests and signed-out visitors: no server calls.
- [ ] **Step 2: `StockAlertButton`.** Not signed in or guest: a link styled as the secondary button, `Sign in to get an alert`, to the website's sign-in route returning to this product. Signed in: `Tell me when it's back` → after success shows `We'll email you when it's back` with a `Cancel` text button. Initial state from `fetchMyStockAlerts()`. Errors show under the button in the page's existing error style.
- [ ] **Step 3: Type check and build**
  Run: `npm run website:lint && npm run website:build`
  Expected: no errors.
- [ ] **Step 4: Check in the browser on the test DB** (`npm run website:dev`, after Task 1's migration is on the test project): add to cart while signed in, see a `website_carts` row; open a sold-out product, press the button, see a `stock_alert_requests` row; signed out, see `Sign in to get an alert`.
- [ ] **Step 5: Commit**
  `git add website/src && git commit -m "feat: website saves signed-in carts and offers back-in-stock alerts"`

### Task 4: Documents and To finish

**Files:**
- Modify: affected docs found by `grep -rln -i "automation\|out of stock\|cart" documentation/public documentation/current README.md` (expected: `documentation/current/02-user-guide.md` email automation and website sections, `documentation/current/04-technical-documentation.md` email kinds, tables and cron jobs; the public user guide if it lists emails). Update the version line and date.
- Modify: `docs/TO_FINISH.md` (new section at the top)

- [ ] **Step 1: Update the documents** from the code just written (name the migration and template file). Label as "on test, not yet in a release".
- [ ] **Step 2: Regenerate and rebuild**
  Run: `python3 documentation/tools/generate_reference.py && python3 documentation/tools/build_current_pdf.py && python3 documentation/tools/build_public_pdf.py`
  Expected: each finishes without errors; PDFs updated.
- [ ] **Step 3: Write the To finish steps:**
  1. Apply to test: `bash scripts/db-push.sh` (test), then `bash scripts/check-live-grants.sh`. Check `select jobname from cron.job where jobname = 'cart-reminders'` returns one row.
  2. Deploy the email functions to test so they know the new templates: `npx supabase functions deploy email-admin`, then `npx supabase functions deploy email-drain send-email --no-verify-jwt`. Emails → Automation should list "Cart reminder" and "Back in stock".
  3. On the test shop: leave a cart signed in; set the cart reminder delay to 15 min on Emails → Automation; a "You left ... items" email should arrive within 30 min.
  4. Mark a product out of stock, ask for an alert, restock it: a "... is back in stock" email should arrive within a minute or two.
  5. Release to live with `npm run promote` after the test checks.
- [ ] **Step 4: Commit**
  `git add documentation docs/TO_FINISH.md && git commit -m "docs: cart reminders and back-in-stock alerts"`
