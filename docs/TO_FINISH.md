# To finish

Every change that isn't fully live yet has its steps here, in order. A step marked **You:** needs the owner. The others can be run by the developer (or Claude when asked). When a step is done, tick it and add the date. When every step of an item is ticked, move it to **Done** at the bottom.

Rule: [CLAUDE.md](../CLAUDE.md) → "Finishing rule".

All the owner's account settings (Supabase passwords and MFA, backups, GitHub safety, 2FA), with click-by-click steps: [operations/owner-setup.md](operations/owner-setup.md).

## Half and quarter litres in ml, trips after rider pay, what the shop keeps (2027-01-01, 20261231110)

Half and quarter litres are packs of a product counted in ml (1 L = 1000, Half = 500, Quarter = 250), so the
1-decimal quantity rule stays. The first try (`20261231109`, 2-decimal stock) was withdrawn before it ran anywhere.
The Packs box tells staff to switch L to ml (or kg to g) first. A delivery the rider was paid for can't join a trip,
and a paid trip can't be undone or repriced (`20261231110`). Each trip shows "Customers paid 400, rider gets 200,
shop keeps 200" (that 200 is already delivery income in the books). Checked on a local test DB: `packs_test.sh`,
`rider_pay_test.sh` and `npm test` pass.

1. [ ] Commit, then `npm run ship` so CI runs `20261231110` on test.
2. [ ] In Denso POS Test, Inventory > edit a litre product: change Unit to ml (10 L should become 10,000 ml at KSh 0.16). Then Packs: add 1 L 1000 at 160, Half 500 at 80, Quarter 250 at 50. Sell 3 Quarters: stock should drop by 750 ml.
3. [ ] Deliveries > Trips: pay a rider for two deliveries, then try to group them. It should be refused. Group two unpaid ones at 200: the card should say "Shop keeps KSh 200.00" and, after paying, hide Undo.
4. [ ] `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Payments balance lost sales saved at the same moment (2027-01-01, 20261231108)

Finance > Checks showed Cash and M-Pesa off from the books. The cause was the sale code, not supplier payments:
`fn_process_completed_transaction` read the balance and then wrote back old balance + the sale, so sales saving at
the same moment lost each other's amounts. It now adds in one statement, and the migration resets any balance that
differs from its own `payment_asset_ledger` rows. Already run on test (2027-01-01): every money account there matches the books. Live had no drift.

1. [x] Run on test via the SQL API (2027-01-01). `db push` will run it again later; it is safe to run twice.
2. [ ] Commit, then `npm run ship`, then `npm run promote` so CI runs `20261231108` on live. After that, `bash scripts/check-live-grants.sh`.
3. [ ] On test, make several sales at the same moment (the volume test). Finance > Checks should still show each money account matching the books.

## KRA file: Sales register sheet, notes on empty sheets (2027-01-01)

The KRA monthly file only listed sales to buyers with a KRA PIN, plus one total per tax type, so a shop with no
PIN buyers got sheets that looked empty. `kra-month-file` now adds a **Sales register** sheet (every sale and
invoice, one row each), and each empty sheet says why in one line. Tests pass (`deno test -A supabase/tests/functions/kra_month_file_test.ts`).

1. [ ] Deploy to test: `npm run ship` (CI deploys the function), or `npx supabase functions deploy kra-month-file` on the test project.
2. [ ] In Denso POS Test, Finances > KRA > Download this month. The Sales register sheet should list every sale; the other sheets show a row or a note.
3. [ ] Promote: `npm run promote`. A month already marked submitted keeps its stored file (old layout); only new downloads of open months change.

## WhatsApp layout for the stock and shift reports (2027-01-01)

Owner's choice of 2027-01-01: bold titles, figures in ``` boxes with values lined up, each part between two
divider lines with no blank lines, status and notes as quotes. App only (`src/utils/whatsappText.ts`,
`stockReportText`, `shiftReportText`, `MarkdownBlock` shows quotes and `*bold*`). Tests pass (`npm test`).
Phone width (same day): box lines are at most 26 characters (`WA_WIDTH`, narrowest 360 dp phone); a row that
does not fit puts its amount on the next line; "Paid:" / "Not paid:" head their lines; each part starts with a
blank line and a full-width ``` underline ```.

1. [ ] Ship to test (`npm run ship` as usual), open Stock report, copy the report and paste it into a WhatsApp chat on a phone. The titles should be bold, the numbers in each box should line up, no box line should wrap, and each underline should reach across the bubble on one line. If the underline is clearly shorter than the bubble on your phone, tell the developer: `WA_WIDTH` can go up (26 is the safe value for small phones).
2. [ ] End a shift in Denso POS Test and open the owner's notification. The report should show boxes and quotes, with no stray `*` or `>`.
3. [ ] Server copy for automatic clock-out: rewrite `fn_shift_report_text` in a new migration to the same layout and make `fn_ksh` show 2 decimals (today it rounds to whole shillings, against the money rule). Then `npx supabase db push` on test and `SELECT public.fn_shift_report_text(<shift id>, now());` should print the boxed layout with KSh 0.00 style money.
4. [ ] Promote when 1 to 3 look right: `npm run promote`.

## Rider pay needs the payment code; Cashier sees no profit or business inbox (2027-01-01)

Owner decisions of 2027-01-01. Migration `20261231107_rider_pay_code_cashier_view.sql`: `pay_rider` takes
`p_payment_code`, required for M-Pesa, Airtel Money and Bank, kept in the new `expenses.payment_code` (one code per
live expense) and named in the description; a sale's code is refused. The Cashier default drops `email.inbox` and
`email.reply`, and every business's Cashier role gets `home.view`, `reports.profit`, `email.inbox`, `email.reply`
switched off (`dashboard.view` stays: it is the Shift screen). App: code box on the Pay rider sheet
(`src/components/RidersToPay.tsx`), `SYSTEM_ROLES` Cashier in `src/utils/permissions.ts`. Docs: User Guide 5.2
Deliveries and 9.1 Roles, Administration Guide roles table, Technical Documentation 6.4. Checked: `tsc`, and
`rider_pay_test.sh` 30/30 on a local copy of the test build with `20261231107` applied. Committed; not pushed
(another session ships).

1. [ ] Ship to test (`npm run ship`: CI applies `20261231107`), then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
2. [ ] On Denso POS Test, Payments & Expenses > Expenses > Pay a rider > Account > M-Pesa: **Pay** stays off until a code
   of 6+ letters/numbers is typed; the payment's description shows the code. The same code again: "already paid something".
3. [ ] **You:** sign in as the Cashier (`test/role-logins.txt`): no Home in the menu, no Email inbox; Shift still opens.
4. [ ] **You:** remove one of the owner's two employee rows on Kaykays Zimmer (Workers).
5. [ ] Release to live with the next `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Rows of buttons, pills and tabs scroll sideways instead of wrapping (2027-01-01)

Commits 5ec8d7a0 + 5f61ef2f, on `origin/test` (`scroll-row` in `src/index.css`; `Segmented` and `GroupedTabs` scroll past three options). tsc and `npm test` pass; not yet seen at phone width.

1. **You:** in Denso POS Test, at phone width (a phone, or 360 px in browser device mode), check POS (held sales, delivery zones), Expenses (categories, methods), Audit Log periods, Suppliers purchase filters and the More sheet group tabs. Each row should stay on one line and slide sideways, with no label cut short.
2. When it looks right, promote it to live with the next release (`npm run promote`).

## Online store: orders need an online payment, pickup-only start, checkout fixes, one-line buttons (2027-01-01)

Found by running a new store on test (demo shop Mama Njeri Mini Mart, made with `node scripts/seed-demo-shop.mjs`,
web address name `mamanjeri`) and placing, tracking and cancelling a guest order. Owner decisions: a website
order needs a way to pay online, and a new shop starts with pickup only. Migration
`20261231104_store_needs_online_payment.sql`: orders refused at a shop with no online M-Pesa, Airtel Money or
card (trigger on `online_orders`), `website_pays_online(slug)` for the website, delivery off for new shops (and
for shops that never saved settings, unless they have taken a delivery order). Website: promo **Apply** on
checkout reloaded the page instead of applying the code; cart panel + went past the stock left; prices read
"KES"/"Ksh"; Rewards wallet/debt had no decimals; guests saw a points box; **Pay now** and M-Pesa promises at a
shop with no online payment; Google One Tap restarted on every page; Ideas and Reviews pages wider than a phone
(chip rows); header pushed the cart off a 320 px screen; Google button wrapped. App: publish blocker says where to
add a phone or email, new "Customers can pay online" check, store screens use shared inputs. Checked: app and
website tsc, `npm test` (390), DB tests on a local build (`needs_online_payment_test.sh` 18, stock_hold 32, packs
89, cart_stock_alerts 38, shop_access 16, company_website 27, guest_tracking 43, email_outbox 41, paystack_mpesa
581, drafts 73, grants check clean), every website page scanned for wrapping or off-screen buttons at 320 and
360 px in a desktop browser (not on a phone). App Website screens not tried in the browser (owner sign-in
blocked). Uncommitted.

1. [ ] Ship to test (`npm run ship`: CI applies `20261231104`), then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
2. [ ] On the test website of a shop with no online payment (the demo shop `mamanjeri`), the cart says
   "... isn't taking online orders yet" and Checkout is off; on Kaykays test (if it takes M-Pesa online) an order still goes through.
3. [ ] On test checkout, type a wrong promo code and press **Apply**: "We don't recognise that promo code." shows and the page does not reload.
4. [ ] **You:** on a phone, open the test website: no button label on two lines, nothing off the right edge (home, shop, product, cart, checkout, ideas, reviews, account).
5. [ ] **You:** before the live release, check each live shop's **Online Store > Settings**: delivery is on where the shop delivers
   (shops that never saved these settings and never had a delivery order start with delivery off).
6. [ ] Release to live with the next `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Rider deliveries end to end, owner's name on records, notification clash (2027-01-01)

Role test with the Test Rider login on Kaykays (test): till delivery sale to a named rider and one open
request, the rider accepts and delivers both on a phone, books owe KSh 300 (Rider pay / We owe riders),
paying from Cash is refused while Cash is below 0, M-Pesa pays and the debt goes to 0. Found and fixed:
the rider payment said "Staff" for the owner (migration `20261231105_owner_name_on_records.sql`: pay_rider,
remove_rider_payment, promotions and referrals use `fn_my_display_name`); two notifications in one second
got the same id and the second was lost (409; `notificationService.ts` uses `crypto.randomUUID()`); raw
inputs on the till's delivery Location and the rider pay note. New test `supabase/tests/payments/rider_pay_test.sh` (15).

1. [ ] Ship to test: push `test`; CI "Release and Deploy" green; test DB max migration `20261231105`.
2. [ ] On Denso POS Test as the owner, Payments & Expenses > Expenses > Pay a rider: the payment row shows
   your name, not "Staff".
3. [x] Decided 2027-01-01: the code is required (built in `20261231107`, see the entry at the top).
4. [ ] Release to live with the next `npm run promote`.
5. [x] Fixed 2027-01-01 (Home reads the range from the server, `TransactionRepository.getRange`; Home 30 days on Zimmer = KSh 292,700.00, 1,464 orders, checked in the browser). Was: Home counts only about the newest 1,000 sales. Volume test (2027-01-01, 2,963 seeded sales on
   Kaykays Zimmer, test DB): Home "30 days" showed Sales KSh 200K, the database has KSh 292,700.00 (1,464 sales),
   and the chart was empty before 11 Dec. "7 days" (318 sales) matched. Home reads the app's loaded sales
   (`useTransactionStore` in `src/features/home/HomeDashboard.tsx`); it needs the range's sales paged from the
   server (as `branchSales.ts` does) or a server total. Check: Home "30 days" on Kaykays Zimmer = KSh 292,700.00.
6. [ ] Two tills selling the same product at the same moment could deadlock. Fixed in
   `20261231106_sale_lock_order.sql` (a sale locks its products first, in id order; committed 4648d8eb). Local DB:
   `supabase/tests/sales/parallel_sales_test.sh` 8/8, 0 deadlocks in 960 parallel sales (was about 1 in 300),
   and the sales, payments and promotions suites pass. Left: once CI has applied it on the test DB, rerun the
   seed (`SKIP_RESTOCK=1 N=3000 CONC=3 node volume_seed.mjs` in the BOM session's scratchpad): 0 x `40P01`.
   The `57014` timeouts were sales waiting their turn on a busy test DB; check they're gone in the same run.

## Expense rules, function sign-in, role test logins, phone fixes (2027-01-01)

Migration `20261231102_expense_above_zero_petty_name.sql` (expense above 0, remove with a reason, own name on
petty cash). Edge functions canva-connect, website-domain, ops-alert and send-email refused every signed-in user
("Sign in first."); fixed. Bill sheet hides VAT without eTIMS; Deliveries phone margin; Promotions room for the
chat button; Regular Orders text; shared inputs in Buying and Petty Cash; zbus 5.19.3 (RUSTSEC-2026-0752).
Test role logins made on test (Kaykays): Manager, Cashier, Rider, Supplier, example.com emails, in
`~/denso-secrets/test/role-logins.txt`. The first ship (94e0487b) failed CI: the cash floor broke tests that
paid cash with no float; fixtures now count KSh 1,000,000 in.

1. [x] Ship to test (done 2027-01-01: test DB at 20261231102, canva-connect no longer 401 for the Manager): push `test`; CI "Release and Deploy" green (database tests and cargo audit included).
2. [ ] `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
3. [ ] **You:** on Denso POS Test sign in as the Manager (login in `test/role-logins.txt`), Settings: no
   "Sign in first." error; Payments & Expenses > remove an expense asks "Why remove this expense?".
4. [ ] **You:** run `bash ~/denso-secrets/save-locked-copy.sh` (new file `test/role-logins.txt`) and put the new
   `~/denso-secrets-<date>.tar.age` on Google Drive.
5. [x] Decided 2027-01-01: a Cashier sees no profit and no business inbox (built in `20261231107`, see the entry at the top;
   `dashboard.view` is the Shift screen, so it stays). (Receiving a branch transfer: decided yes, migration
   `20261231103`, goes to test with the next push.)
6. [ ] **You:** Kaykays Zimmer has two employee rows for the owner (Dennis Kimanthi): remove one on Workers.

## Cash floor, one phone per customer, codes on debt payments, test fixes (2027-01-01)

Found by testing Kaykays on test in the browser. Migration `20261231101_cash_floor_phone_codes.sql`: Cash money
can't go below 0 (a cash payment out is refused with "Not enough cash..."), staff can't add a second customer
with the same phone, and Pay debt / Top up by M-Pesa, Airtel Money or Bank need the payment code (Pay sheet box).
App fixes: Roles saves no longer fail with 409, Sales Log redraw loop, light/dark text contrast, product form shows
"name required" and refuses a price below 0, recipe amount under 0.1 explains itself, Escape closes the Stock
Report picker, Notifications menu and Home full-screen chart, removed products say "(removed)" in the report
picker, the till hides empty categories (Ingredients), Ingredients described as "Stock that recipes use",
Expenses boxes use shared inputs. Checked on a local database (`cash_floor_codes_test.sh` 34,
`debt_payment_money_test.sh` 21, `books_agree_test.sh`, `restock_from_supplier_test.sh`) and tsc. Not yet on test.

1. [ ] Ship to test: `npm run ship`, then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
2. [ ] **You:** Kaykays test Cash is KSh -2,790.00 from before this rule. Count the drawer on Payments > Reconcile
   (or record the cash that came in); until then every cash payment out is refused with "Not enough cash".
3. [ ] **You:** on Denso POS Test, Customers > a customer who owes > Pay debt > M-Pesa: the button stays off until
   a code of 6+ letters/numbers is typed; the payment shows on Payments with that code.
4. [ ] **You:** add a customer with a phone another customer has: "A customer with this phone already exists: <name>".
5. [ ] Release to live with the next promote (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## One shared stock, dish rules, "how much came out", stock report fixes (2026-12-31)

Found on test (Kaykays): 20 L of milk moved to the kitchen for mala showed as 20 short, and 1 tray of 30 eggs
counted as 1 (29 short). Migration `20261231100_one_shared_stock.sql`: recipes take any counted product (milk
straight into mala), kitchen copies fold back, dish rules (no dish in a recipe, amounts per plate must count
to 1 decimal), `dish_shortages` for the till, Complete Batch asks how much came out, and the stock report
counts items, names each branch, batch and dish, lists batches being made and names the branch. App: kitchen
moves removed, recipe picker, Complete sheet, till "Short:" label, new WhatsApp layout. Checked on a local
database (`one_shared_stock_test.sh` 50, made_to_order 48, recipe_units 45, edit_recipe 9, packs 89) and
`npm test` (390); not yet on test or a phone. Uncommitted.

1. [ ] **You:** the test database password in `~/denso-secrets/test/app.env` (`DATABASE_URL`, also in `.env.test`)
   is refused ("password authentication failed", 2026-12-31). In Supabase (test project) > Settings > Database,
   reset the password, write the new one in `test/app.env` (`SUPABASE_DB_PASSWORD` and `DATABASE_URL`), run
   `bash ~/denso-secrets/save-locked-copy.sh` and put the new `~/denso-secrets-<date>.tar.age` on Google Drive.
2. [ ] Ship to test: `npm run ship`, then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
3. [ ] On test run `select count(*) from products where ingredient_of is not null and deleted_at is null;`
   It should be 0, and Kaykays' Mala recipe should name the fresh milk for sale.
4. [ ] **You:** on Denso POS Test (Kaykays), Stock Report for Thu 31 Dec: fresh milk shows "To Kaykays Zimmer: 50"
   and kienyenji shows 30 sold and Status: Balanced. Complete the Mala batch with 19: mala goes up by 19 L.
5. [ ] **You:** make Plate of chips (Made to order) with 0.3 kg potatoes and 50 ml oil; sell one. The till shows
   "Short: Potatoes" when potatoes are below 0.3 kg, and the sale still goes through.
6. [ ] Before live: run the step 3 query on live to see how many kitchen copies the migration will fold (each
   one's stock goes back to its product at its cost). Then ship with the next `npm run promote` and
   `bash scripts/check-live-grants.sh`: "no problems".

## Books and screens agree: integrity fixes from the audit (2026-12-31)

Audit `docs/audits/INTEGRITY_AUDIT_2026-12-31.md`. Migration `20261231099_integrity_fixes.sql`: wallet top-up
asks the method and moves that money balance; Pay back (was Use wallet) pays wallet money out; Add debt is one
server function; a cost change, and stock bought or sent back at another price, post the stock value change
(Stock History "Stock value"); direct writes to stock, balances, payments, stock history and the ledger are
refused. App: Pay sheet, customer save no longer sends balances, the assistant's top-up method and unit change.
Checked by `supabase/tests/payments/books_agree_test.sh` (62 checks) and the full database and app tests on
a local database; not yet on test or a phone.

1. [ ] Ship to test: `npm run ship`, then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
2. [ ] **You:** on Denso POS Test, open a customer > Pay > Top up KSh 100.00 by M-Pesa. Payments shows M-Pesa up
   KSh 100.00, and Accounting > Check shows no difference for M-Pesa.
3. [ ] **You:** same customer > Pay > Pay back KSh 50.00 by Cash: the wallet drops by 50.00 and Cash on Payments drops by 50.00.
4. [ ] **You:** Inventory > a product with stock > Edit: change Buying cost. Stock History shows a "Stock value" line,
   and Accounting > Check shows no stock difference.
5. [ ] Ships to live with the next `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Platform pages: the header hides on scroll down, comes back on scroll up (2026-12-31)

`website/public/platform/header.js` (the pages' only script) and `.top` sticky in `website/worker/platformLayout.ts`.
Checked by the app tests only, not yet in a browser.

1. [ ] Deploy the website to test (`npm run ship`). On the test platform home page, on a phone and a computer:
   scroll down and the header slides away; scroll up a little and it slides back; at the top it always shows;
   with the menu open it stays.
2. [ ] Ships to live with the next `npm run promote`.

## Sales not taking stock: made-to-order products with stock (2026-12-31)

On test, Kaykays Test's fresh milk and kienyeji were made to order but Restock gave them stock, so
sales skipped the stock, cost 0 and the till hid the balance. Test data repaired 2026-12-31 (stock
197 L / 29.5, 4 Sold rows, cost of goods reposted, books balanced). Migration
`20261231098_made_to_order_no_stock.sql` refuses stock on a made-to-order product. Sales Log and
Stock History now show a product's current name and unit (app only).

1. [x] (2026-12-31, test-v1.37.0-329) Push to `test` so CI applies `20261231098` to the test DB: `git push origin test`. Then on test,
   try Restock on a made-to-order dish: it should refuse with "... is made to order".
2. **You:** on the test app, rename a product and change its unit: Sales Log and Stock History show
   the new name at once; sell 1 of fresh milk at Kaykays Test and its stock drops by 1.
3. [x] (2026-12-31, v1.37.0, live at 20261231098, access rules: no problems) Ships to live with the next `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Profit = sold minus cost; spending on its own line (2026-12-31)

Home and Finance show Profit as sales minus the cost of the goods sold. Expenses, points used and
stock lost come off a separate **After spending** line. App only, no database change.

1. [ ] `npm run ship`, then on Denso Test sell one product (price 100, cost 60) and record a 10 expense. Home Profit should show KSh 40.00 and After spending KSh 30.00; Finance should show the same two figures.
2. [ ] `npm run promote` with the next release.

## Packs and pieces: sell, buy and count one product by the piece and in packs (2026-12-31)

Eggs by the egg or the tray, tablets by the tablet or the box (design
`docs/superpowers/specs/2026-12-31-packs-and-pieces-design.md`). Stock stays in pieces; each pack has its own
price; till, receipts, quotes, buying, stock counts, transfers, recipes, the website, promotions and KRA eTIMS all
work in packs. Migrations `20261231090` to `20261231094` and `20261231097` (097: KRA month file names packs, camera and scan sheet read
pack barcodes, pack barcodes editable, sold-out pack note on the website cart). Not done in packs: the regular order day editor. Docs:
User Guide (4.1 Packs and pieces, 2.1, Part XI), Technical Documentation (row "Packs and pieces"), public User
guide (Inventory). Checked only by the database and app tests and in the developer demo shop; not tried on the
test project or a phone.

1. [ ] Ship to test: `npm run ship`, then `bash scripts/check-live-grants.sh` for test: "no problems".
2. [ ] **You:** on Denso POS Test, Inventory > Eggs (unit piece) > Edit > Packs: add Tray, 30, KSh 450.00. Restock 132 eggs: the list shows "4 Tray + 12 egg (132)".
3. [ ] **You:** at the till tap Eggs: "Piece or pack" opens. Sell 2 trays: stock drops by 60 and the receipt says "Eggs, Tray (30)". Refund 1 tray in the Sales Log: stock goes up by 30.
4. [ ] **You:** Buying: order 10 boxes of a product with a Box (100) pack, "Bought as" Box, and receive them: stock goes up by 1,000 and the product's cost becomes the box price divided by 100.
5. [ ] **You:** on the test shop, open Eggs: buttons "Single egg" and "Tray (30)". Buy a tray online: the order page says "Eggs, Tray (30)" and stock drops by 30 when it is paid.
6. [ ] With KRA connected on test, sell a tray: the eTIMS line in KRA shows 30 pieces and the sale's total.
7. [ ] **You:** decide the cents left over when a pack's price doesn't split evenly into pieces (KSh 1,000.00 for 30 is 33.33 each, so the shelf is worth 999.90 while the books say 1,000.00). Choose: post the 0.10 to Stock losses on each receipt (books and shelf agree, recommended), or leave it. Until then such receipts leave the two 0.10 apart.
8. [ ] Promote to live: `npm run promote`, then `bash scripts/check-live-grants.sh`: "no problems".

## Selling pages rebuilt: features and every business page (2026-12-31)

`/features` and the nine business pages share one layout (`website/worker/sellingLayout.ts`): sections that explain
each selling point in two paragraphs with a picture, no cards, no dot separators, questions with structured data.
The free trial shows the days set in the Console, and nothing when it is off or 0 days. Home, Questions, Online shop,
Download and the legal pages no longer let text run off the screen from 320 to 1920 px. The owner's 16 feature
pictures are in `website/public/platform/art/f-*.webp`. Docs: Technical Documentation (row "Selling pages
rebuilt"), PDF rebuilt. Picture brief and prompts: `docs/superpowers/specs/2026-12-31-features-page-pictures.md`.

1. [x] 2026-12-31: all 34 business pictures are on the pages, and every business page is written for its own business (no shared sentences, a test checks it).
2. [x] 2026-12-31: prepared with `prepare-feature-art.py`, in `ART_TEXT`, placed on each page; `npm test` passes.
3. [ ] Ship to test: `npm run ship`. On the test site, open `/features`, `/hardware-shops` and `/milk-bars` on a phone, a tablet and a computer: no text runs off the screen and no section sits in a box.
4. [ ] **You:** in the test Console, set the free trial to 4 days: every test page and plan card says "4 Days". Switch the trial off: no page says "free".
5. [ ] Promote only together with, or after, "Cart reminder and back-in-stock emails" below, because `/features` and some business pages describe those emails: `npm run promote`.
6. [ ] **You:** in Google Search Console, URL Inspection, Request indexing for `/features` and each business page.

## Website product options and saved items that follow the account (2026-12-31)

Online stores, job 2 of 4 (design `docs/superpowers/specs/2026-12-31-saved-items-and-product-options-design.md`).
Products given the same Group in Online Store → Settings show on the website as one card with **Choose size**;
signed-in shoppers' saved items are kept on the account. Migration `20261231089`. Docs: User Guide (online shop),
Technical Documentation (website options row), public User guide (Online Store settings), PDFs rebuilt. Looked at
only in the developer demo shop; not yet on the test shop or a phone.

1. [ ] Ship to test: `npm run ship`, then `bash scripts/check-live-grants.sh`: "no problems".
2. [ ] **You:** in Denso POS Test, Online Store → Settings: give two products the Group "Fresh milk" and Option names "500 ml" and "1 L". The test shop then shows one "Fresh milk" card with "from KSh …" and **Choose size**.
3. [ ] **You:** on the test shop, press **Choose size**, pick each size and add one: the cart holds the size picked. Open the product: the size buttons switch the price, picture and address.
4. [ ] **You:** sign in on the test shop on a phone, tap the heart on a product, then sign in on a computer: the product is on **Saved items** there.
5. [ ] Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`: "no problems".

## Cart reminder and back-in-stock emails (2026-12-31)

Online stores, job 1 of 4 (design `docs/superpowers/specs/2026-12-31-cart-and-stock-alerts-design.md`). Signed-in
shoppers' carts are saved on the server; one "You left ... items" email after 180 minutes (Emails → Automation
delay); "Tell me when it's back" on sold-out products, one email when stock goes above 0. Migration `20261231088`,
templates `supabase/functions/shared/email/templates/shopping.ts`, website `StockAlertButton.tsx`, cart sync in
`website/src/store.ts`, `/products/<id>` forwarded by the website worker. Tests on a local copy of the database:
`cart_stock_alerts_test.sh` 38 passed, permissions 42 passed, email tests 30 passed, `npm test` passed. Not yet
tried on the test project or in a browser. Docs: User Guide Part XI, Technical Documentation (Email rows), public
User guide (online shop), PDFs rebuilt.

1. [ ] Ship to test: `npm run ship` (pushes the migration and the email functions). Then `bash scripts/check-live-grants.sh`. In the test SQL editor, `select jobname from cron.job where jobname = 'cart-reminders'` returns one row.
2. [ ] On the test app, open **Emails → Automation**, **Orders** tab: "Cart reminder" and "Back in stock" are listed and on. Set the cart reminder delay to 15 minutes and save.
3. [ ] On the test shop, sign in as a shopper, add two products to the cart and leave it. Within 30 minutes a "You left 2 items in your cart" email arrives with today's prices and a **Go to your cart** button that opens the cart.
4. [ ] Set a product's stock to 0, open it on the test shop while signed in and press **Tell me when it's back** (it changes to "We'll email you when it's back"). Restock it in the app: within two minutes a "... is back in stock" email arrives; its button opens the product's page.
5. [ ] Signed out, a sold-out product shows **Sign in to get an alert**. Put the cart reminder delay back to 180 minutes.
6. [ ] Promote to live: `npm run promote`, then `bash scripts/check-live-grants.sh`.

## denso.co.ke: lead with what it solves, every kind of business, shops not dukas (2026-12-31)

Owner's SEO direction: attract every kind of business, lead with the online shop (no extra website), then
stock, books, customers, orders, promotions and adverts; "shops" not "dukas"; cheap next to others, without
named rivals. Home title and description, problems-solved cards (`website/worker/solves.ts`) on home and every
business page, `/dukas` became `/retail-shops` (301), five new pages (`/supermarkets`, `/beauty-shops`,
`/hardware-shops`, `/fashion-shops`, `/electronics-shops`), features reordered and extended, one value line on
`/plans`, share pictures for the new pages. Tests: `npm test` 338 passed. Checked in Chrome at 1366 px and 390 px.
The Console's Get found page list (`src/features/console/PlatformGetFound.tsx`) names the new pages.
Docs: Technical Documentation (platform pages row), PDFs rebuilt. No database change.

1. [x] (2026-12-31, in 6ed640d on test) Commit, then ship to test: `npm run ship`. Open the test site's `/`, `/hardware-shops` and `/dukas` (it should open `/retail-shops`).
2. [x] (2026-12-31, v1.36.0: sitemap has the 5 new pages and /retail-shops, /dukas answers 301, new home title) Promote to live: `npm run promote`. Open https://denso.co.ke/sitemap.xml: it lists `/retail-shops` and the five new pages, not `/dukas`.
3. [ ] **You:** in Google Search Console, ask for the new pages to be indexed (URL inspection > Request indexing) for `/`, `/retail-shops` and the five new pages.
4. [ ] **You:** to show registered businesses on https://denso.co.ke/shops: in the Console platform settings turn on **Shop directory at /shops**; each business then ticks **List my shop in the platform's shop directory** on its Website search screen. https://denso.co.ke/shops should then show that business's name.
5. [ ] **You:** send pictures for supermarkets, beauty, hardware, fashion and electronics (they use a grocery basket or a plain counter for now); then they are cut into `website/public/platform/art/` and set as each page's `hero`.

## Lists update at once; category delete; expense categories; edit recipes (2026-12-31)

Own saves show in the list at once (`echoChange` in `src/services/realtimeHub.ts`, used by
`repositories.ts`, `inventoryStore.ts`, `restock.ts`), and open lists reload when the connection comes back,
a channel rejoins, or the app is back after 30 s hidden (`catchUpAll`, `onCatchUp`). Product categories can be
deleted when no product is in them; expense categories get a Categories sheet (add, switch off, rename and
delete only while no expense uses them); recipes can be edited (`update_bom`). Raw text boxes on Manage
Categories, Expenses and Recipes replaced with shared components. Migrations `20261231086_category_delete_in_use.sql`,
`20261231087_edit_recipe.sql` (on no server yet). Tests: `npm test` 338 passed (5 Realtime hub tests, 3 new);
database tests `supabase/tests/categories/category_in_use_test.sh` 18 passed, `supabase/tests/recipes/edit_recipe_test.sh`
9 passed, on a local database built from the migrations. Docs: User Guide (1.3a, Inventory, Recipes, Payments &
Expenses), Technical Documentation (3.3), public User Guide, public database reference regenerated. Not tried in a
browser or on a phone. Note: commit bb5fffd8 already holds this change's edits to `DashboardView.tsx` and
`InventoryView.tsx`; commit the rest before shipping, or `HEAD` does not type-check.

1. [ ] Commit the remaining files, then ship to test: `npm run ship` (pushes both migrations to the test database). Then `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`: "no problems".
2. [ ] **You:** on Denso POS Test, Inventory > Adjust stock > Restock 5 on a product: its stock in the list changes as soon as the sheet closes, with no reload.
3. [ ] **You:** Inventory > Categories: each row shows its product count. Delete a category with products: "N products are in ...". Make a new one and delete it: it disappears at once.
4. [ ] **You:** Payments & Expenses > Expenses > Categories: add "Test", rename it, delete it. On a category used by an expense, rename and delete say "On N expenses, so it can't be ...". Switch one off: it is gone from Record expense.
5. [ ] **You:** Recipes > open a recipe > Edit: change an amount, Save changes. The recipe shows the new amount; a new batch uses it.
6. [ ] **You:** two devices signed in to one branch. Lock the phone for a minute; on the computer add a product. Unlock the phone and open Inventory: the product is there without pulling to refresh.
7. [x] (2026-12-31, v1.36.0, 20261231086-087 on live, grants: no problems) Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`: "no problems".

## New products and ingredients start at 0 stock; clock in and out on the Shift screen (2026-12-31)

Add product has no stock box: a new product is saved with 0 and stock comes by Adjust stock > Restock, which
records its cost (`src/features/InventoryView.tsx`). The clock bar left the top of every screen and is now at
the top of the Shift screen (`src/features/DashboardView.tsx`); other screens show only "Still working?" and
the clocked-out notice (`ClockBar alertsOnly` in `src/App.tsx`); hiding the bar is gone; the guided tour opens
the Shift screen. Add ingredient lost its Opening stock box the same way (`src/components/ingredients/IngredientSheet.tsx`).
Tests: `src/test/shiftStockLayoutTests.ts`, `npm test` 339 passed. Docs: User Guide (Inventory, Ingredients,
Shift), Getting Started (step 5). Not tried in a browser or on a phone. The Shift screenshot (Figure 25) is old.

1. [ ] Ship to test: `git push origin test`; the run "Release and Deploy" on test should end green.
2. [ ] **You:** on Denso POS Test, Inventory > Add Product: no stock box, a "Stock: starts at 0" note. Save, then Adjust stock > Restock 10: stock shows 10. Do the same in Stock > Ingredients > Add ingredient.
3. [ ] **You:** open any screen other than Shift: no clock bar at the top. Open Shift: Clock in is at the top; clock in, then Clock out sends the report.
4. [x] (2026-12-31, v1.36.0) Promote with the selling pages (`npm run promote`).

## Selling pages, share pictures, legal pages out of search; Ingredients on phones (2026-12-31)

New `/features` and `/download`; home and business pages in the owner's selling words, no prices in their
descriptions; Terms, Privacy and License `noindex` and out of the sitemap; a share picture per page
(`website/public/share/`, `npx tsx scripts/platform-share-images.ts`); sitemap dates. Design and plan:
`docs/superpowers/specs/2026-12-30-selling-pages-design.md`, `docs/superpowers/plans/2026-12-30-selling-pages.md`.
Also: Ingredients was missing from the phone and tablet menu (Stock tab); fixed in `src/app/navConfig.ts`
(on test since 0b8dff1). Tests: `npm test` 333 passed. Docs: Technical Documentation (Selling pages row),
User Guide (Ingredients). Not live.

1. [x] (2026-12-31, 2088b07: sitemap lists both with dates, /license noindex, /download links v1.35.0 files) Ship to test: `npm run ship`. Then `curl -s https://interlockingblockbuilders.co.ke/sitemap.xml` should list `/features` and `/download` with `<lastmod>`, and `curl -s https://interlockingblockbuilders.co.ke/license | grep noindex` should print the robots line.
2. [ ] **You:** on a phone with Denso POS Test updated, open the menu > Stock: Ingredients should be there, below Recipes.
3. [ ] **You:** open https://interlockingblockbuilders.co.ke/, /features, /download and /dukas on a phone and a computer. The download buttons should fetch the newest Android, Windows and Linux files.
4. [x] (2026-12-31, v1.36.0; the Deploy website job resubmitted the sitemap) Promote: `npm run promote`. Then `npm run seo:google:submit`.
5. [ ] **You:** paste https://denso.co.ke/features into a WhatsApp chat (to yourself): the preview should show "Everything your shop needs" with the picture. WhatsApp caches previews, so an old link may need a day.
6. [ ] **You:** Search Console > URL Inspection > Request indexing for `/`, `/features`, `/download`, `/dukas`, `/milk-bars`, `/restaurants`, `/chemists`. In a few days `npm run seo:google` should show them indexed and /license gone.
7. [ ] **You:** make a Google Business Profile, and add denso.co.ke to the Facebook page and Kenyan business directories: new pages alone will not rank "POS Kenya" without outside links.

## Google Search Console by computer (2026-12-30)

`scripts/search-console.mjs` (no packages): `npm run seo:google` shows when Google last read the sitemap,
pages found and which pages are indexed; `npm run seo:google:submit` resubmits. CI resubmits
`https://denso.co.ke/sitemap.xml` after every live website deploy (`deploy-web.yml`, skipped until
`GSC_SERVICE_ACCOUNT_JSON` is set). "Request indexing" has no API and stays manual. Set-up:
[operations/search-console-api.md](operations/search-console-api.md). Docs: Technical Documentation section 13 (PDF rebuilt).
Not committed; not tried against Google yet (no key).

1. [x] (2026-12-30) **You:** make the service account key (`seo-service@my-seo-project-519315`), saved as `~/denso-secrets/shared/search-console-key.json`.
2. [x] (2026-12-30) Add user refused the email ("email not found"), so the key verified the domain itself: TXT record in Cloudflare, `verify`; `sites` lists `sc-domain:denso.co.ke (siteOwner)`. Keep that TXT record.
3. [x] (2026-12-30) Submitted; Google read the sitemap 2026-12-30 15:48 UTC, 12 pages found, 0 errors. Indexed: /, /plans, /terms, /privacy, /license; the other 7 not yet.
3a. [ ] **You:** the key was pasted into a chat on 2026-12-30: on the service account's Keys tab make a new JSON key, leave it in Downloads, have it moved to `~/denso-secrets/shared/search-console-key.json`, then delete the old key (ID starting `0495142d`). `node scripts/search-console.mjs sites` should still list the site.
3b. [ ] **You:** Search Console > URL Inspection > Request indexing for `/help`, `/online-shop`, `/restaurants`, `/contact` (the API can't). In a few days `npm run seo:google` should show them indexed.
4. [ ] **You:** after 3a, `gh secret set GSC_SERVICE_ACCOUNT_JSON < ~/denso-secrets/shared/search-console-key.json`, then `bash ~/denso-secrets/save-locked-copy.sh` and put the new `~/denso-secrets-<date>.tar.age` off the computer.
5. [x] (2026-12-31, v1.36.0: "Resubmit sitemap to Google" passed) Commit, ship (`npm run ship`) and promote (`npm run promote`). The Deploy website job should show "Submitted https://denso.co.ke/sitemap.xml".

## Public pages: no long dashes, colour pictures, dark green footer; app sign-up colours and AI icons (2026-12-30)

Every public page (home, plans, questions, online shop, the four business pages, contact, shops and the three
legal pages): no long dashes, colour vector pictures with nothing behind them in place of icons and circled
pictures, questions as a plain list, a dark green footer in columns. Contact, shops and legal pages now share
the green and cream look. In the app, the start screen's "Choose a plan" kept dark colours inside the light
card (white text on white); fixed in `src/index.css` for every light-only screen. AI-style icons (Bot,
Sparkles, Zap, Wand, Lightbulb for AI advice) replaced. On test (test-v1.34.0-312); not live.

1. [x] Push to test (`git push` on the `test` branch) and wait for the test release. Done 2026-12-30: test-v1.34.0-312.
2. [ ] **You:** on the test app with the dark theme on, sign in with an account that has no business and open Start a business. "Denso POS", "Choose a plan", the trial box and the plan cards should all be readable on the light card, and the Monthly / Yearly switch should be light.
3. [ ] **You:** open https://interlockingblockbuilders.co.ke/help, /contact and /terms on a phone and a computer: no cards around the questions, no circles behind pictures, the dark green footer at the bottom.
4. [ ] Promote to live (`npm run promote`), then open https://denso.co.ke and check the same three pages.

## Problem reports: 50 an hour, only saved ones count (2026-12-30)

`ops-alert` allowed 10 reports per person per hour and counted every press, so a long list of
reports hit "Too many tries… 12 minutes". Now 50 an hour, counted only when a report is saved.
Code only; not on test or live.

1. [ ] Deploy to test: `npx supabase functions deploy ops-alert --no-verify-jwt --project-ref alydvbkyxylthxmwsibe`. Then send 11 reports in a row from About this app → Report a problem: all 11 should save, each with a reference, and arrive in Telegram.
2. [ ] Deploy to live with the next promote (`npm run promote`), or `npx supabase functions deploy ops-alert --no-verify-jwt --project-ref eotlehntswllsvzhtioy`. One report from live should arrive in Telegram.

## Public pages copied from the mock-ups (2026-12-30)

denso.co.ke rebuilt as copies of the owner's 23 mock-ups, three sizes each: `/`, `/plans`, `/help`, `/online-shop`,
`/dukas`, `/milk-bars`, `/restaurants`, `/chemists`. On test after the push; not live.

1. **You:** open https://interlockingblockbuilders.co.ke on a phone, a tablet and a computer and compare each page with its mock-up. Say what still differs.
2. **You:** decide about the chemist pictures: they show "Near expiry" labels from the mock-up, but the app has no expiry alerts yet (only a shelf life in days). Keep them, or have them painted out.
3. **You:** decide whether `/plans` should get back the add-on prices, the comparison table and the KRA and late-payment notes (not in the mock-ups, so removed).
4. Promote to live (`npm run promote`), then open https://denso.co.ke and https://denso.co.ke/sitemap.xml (it should list `/help` and `/online-shop`).

## Quick fixes: roles, plans, products, profile, stickers, votes, steps (2026-12-30)

Roles: tabs switch at once and every switch saves by itself (no Save bar); the Owner can limit Admin
(`20261231083_owner_edits_admin.sql`). Pro Plus holds every add-on and KRA eTIMS automatic gets a price
(`20261231084_pro_plus_all_addons.sql`). Product ideas: vote for or against, shoppers see the total only
(`20261231085_idea_up_down_votes.sql`). App only: about 45 long descriptions cut to 9 words or fewer;
new products start with empty price, cost, stock and warning boxes, clearer labels; Profile in three
tabs; stickers for label printers (bar code 50 x 25 mm, QR 25 x 25 mm); the business name opens the
branch list (Start your own company, Platform administration) on phones too, even with one branch;
campaign, promotion and referral forms in steps. Tests: `npm test`, `tsc` (app and website),
`supabase/tests/permissions/owner_edits_admin_test.sh` 12/12, `supabase/tests/website/idea_votes_test.sh`
14/14, `kra/kra_queue_test.sh` 34/34 (its shop moved to Pro, since Pro Plus now includes KRA automatic).
Pro Plus does not include Own branch name: it stays bought per branch, because as part of a plan every
Pro Plus branch's place would be saved as its own name. Full DB suite: everything else passes;
`records/restore_company_links_test.sh` (7) and `saas/company_archive_test.sh` (4) already failed on the
committed migrations before this change (products_preferred_supplier_id_fkey on restore).
Not tried in the browser yet. Not committed.

1. [ ] Commit, then ship to test: `npm run ship`. The Telegram message should say the run passed and migrations 20261231083-085 are on test.
2. [ ] On Denso Test as the owner: Roles → tap Cashier, Manager, Rider. Each opens at once. Switch one permission off, leave, come back: it should still be off. There is no Save button.
3. [ ] Roles → Admin as the owner: switch off **Export customers**. Signed in as an Admin, Customers → Export should be refused. **Use standard** on Admin gives it back.
4. [ ] Business → Add-ons on a Pro shop: **KRA eTIMS automatic** should show a price (not "Ask us"). On a Pro Plus shop every add-on should show as included.
5. [ ] Console → Pricing maths, live only: **You:** check KRA eTIMS automatic has a percentage (it is 20% on test). Without one it can't be bought.
6. [ ] Stock → Add product: every number box should be empty. Labels: Selling price, Buying cost, Stock you have now, Low-stock warning at.
7. [ ] Codes → Stickers → Label printer → Bar code 50 x 25 mm, 2 stickers: the PDF should have 2 pages of 50 x 25 mm. Print one on the label printer and scan it at the till.
8. [ ] On a phone: tap the business name at the top. The branch list should open with Start your own company (and Platform administration for a platform admin).
9. [ ] Website /ideas as a shopper: vote for an idea, then against. The number should stay the total. Online orders → Product ideas should show 1 against.
10. [ ] Marketing → New campaign, and Promotions → New promotion: the forms should show numbered steps with Back and Next.
11. [ ] On test, sell with a promotion code, then Finance → books: the sale's entry should show the code's discount on Promotion discounts and debits equal credits.
12. [ ] Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`. It should report no grant problems.

## Ingredients section (2026-12-29)

Stock → **Ingredients**: rice, flour, oil and other things bought to cook with have their own screen, a short
form (name, unit, cost, opening stock, low-stock level, reorder amount, main supplier) and permissions
`ingredients.view/create/edit/delete`. They are gone from Products. Milk for sale stays on Products; **Move
from a product** moves an amount to a kitchen copy, and recipes take ingredients only. The books stay equal
to the shelf (rounding cents post to Stock loss). "Recipes & ingredients" is now "Recipes". Migrations
`20261231081_ingredient_move_types.sql` and `20261231082_ingredients_section.sql`. Design:
`docs/superpowers/specs/2026-12-29-ingredients-section-design.md`. Tests pass locally
(`supabase/tests/production/ingredients_section_test.sh` 71/71, made_to_order 47/47, recipe_units 45/45,
restock_from_supplier 52/52, permissions 42/42, `npm test`, `tsc`). Final review done: its 3 important findings fixed, 8 minor ones listed in the reply of 2026-12-30. Not tried in the browser yet.

1. [x] (2026-12-30, 16bd481 pushed to test; run 52729093883 passed, migrations 20261231081-082 applied to test, test-v1.34.0-308) Ship to test: `npm run ship` (CI applies both migrations to the test database and deploys Denso Test). The Telegram message should say the run passed. Two new dependency advisories had to be cleared first: tar 8.2.3 (1feed53), zbus 5.19.2 and zvariant 5.15.2 (16bd481).
1a. [ ] (2026-12-30) The laptop/desktop sidebar had no Ingredients item (only the phone menu did); added in `src/app/Sidebar.tsx`, uncommitted. Commit it and run `npm run ship`. After the update, Ingredients should show under Stock, below Recipes, in the sidebar.
2. [ ] On Denso Test as the owner: Stock → Ingredients → **Add ingredient** "Rice", kg, cost 100.00, opening stock 25. It should show on Ingredients and not on Products or the till.
3. [ ] Add a product "Milk" for sale, restock 50 L at 100.00. On Ingredients press **Move from a product**, choose Milk, 10. Products should show Milk 40 with "Kitchen: 10 L"; Ingredients should show Milk 10 "From Milk".
4. [ ] Recipes: make a recipe for "Mala" with 1 L of kitchen milk per L (the milk for sale should not be in the ingredient list). Make 10 L; sell 10 L at 200.00. Finance should show sales KSh 2,000.00 and cost of goods KSh 1,000.00.
5. [ ] Roles: give a test role only **See ingredients**. Signed in with it, Ingredients should open with no prices, and Products should not be in the menu.
6. [ ] Before promoting, in the live SQL editor: `select count(*) from bom_ingredients bi join products p on p.id = bi.product_id where p.sold_to_customers;`. If it is above 0, those recipes will use a kitchen copy at 0 stock after the promote: **You:** move stock to the kitchen for those products right after.
7. [ ] Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`. It should report no grant problems.

## Price with VAT included, stock starts at 0, dropdown search (2026-12-29)

A price typed "includes VAT" is kept as typed (KSh 230.00 at 8% was saved as 212.96 and charged as
212.96 without eTIMS). With VAT on, the till splits it so the customer pays exactly the shelf price.
Add product starts with stock 0, not 20. `SearchableDropdown` searches only from 10 choices and doesn't
pop the phone keyboard when opened. Migration `20261231080_price_includes_vat.sql`. Tests pass locally
(`npm test` VAT tests, `supabase/tests/regular_orders/regular_orders_test.sh` 80/80, `tsc`). Not tried in the browser yet.
Products saved "includes VAT" before this were stored at the lower price; edit them and type the shelf price again.

1. [x] (2026-12-29, 245e586) Ship to test: `npm run ship` (CI applies the migration to the test database and deploys Denso Test).
2. [ ] On Denso Test: Add product at KSh 230.00, VAT 8%, **The price I typed includes VAT** on. Stock should start at 0. Inventory and the till should show 230.00. Sell 2: the till should ask 460.00 (with VAT on, 425.92 + VAT 34.08).
3. [ ] On a phone, open a short dropdown (under 10 choices): no search box. Open a long one (e.g. Category with 10+): the keyboard should stay down until the search box is tapped.
4. [ ] **You:** edit any product you saved earlier with "includes VAT" on and type its shelf price again.
5. [ ] Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`. It should report no grant problems.

## Bring back from a ZIP (2026-12-29)

Settings → Export data → **Bring back from a ZIP**: an owner loads products, customers, suppliers, staff
details, recipes, categories, zones and assets back from their own full export (never sales, money, stock,
debts or points). Migration `20261231079_restore_from_export.sql`, `src/components/export/RestoreFromZipPanel.tsx`.
Design: `docs/superpowers/specs/2026-12-29-restore-from-export-zip-design.md`. Tests pass locally
(`supabase/tests/records/restore_from_export_test.sh` 40/40, permissions 42/42, the backup tool's two restore tests, `npm test`). Reviewed; the review's critical and important findings are fixed. Not tried in the browser yet.

1. [x] (2026-12-29, f8f79dd pushed to test; run 52580988834 passed, migration 20261231079 applied to test) Ship to test: `npm run ship` (CI applies the migration to the test database and deploys Denso Test).
2. [ ] On Denso Test as an owner: Settings → Export data → **Export everything**, open the emailed link and save the ZIP. Remove one product, then in **Bring back from a ZIP** choose the ZIP and press **Check**. "Products: 1 missing" should show. Press **Bring back**. The product should be back in Inventory and in the Audit Log.
3. [ ] Same screen as a cashier: the card should not show.
4. [ ] Promote: `npm run promote` (CI pushes the migration to live), then `bash scripts/check-live-grants.sh`. It should report no grant problems.
5. [ ] On live, repeat step 2 on a demo product.

## How-to videos on YouTube (2026-12-29)

37 how-to videos for shop staff, one per user-guide topic, made from the scripts in
`documentation/videos/` by the tool in `~/Projects/denso-ads/howto/` (design:
`docs/superpowers/specs/2026-12-29-howto-videos-design.md`). Finished files and what to paste are in
`~/Projects/denso-ads/howto/upload/` (`youtube-details.md`). Filmed on the TEST demo shop only.

1. [ ] **You:** watch a few of the files in `~/Projects/denso-ads/howto/upload/` and say what to change.
2. [ ] **You:** add what the four missing videos need on TEST, then ask for them to be filmed: a second
   branch on the demo shop for **Stock transfers**, an M-Pesa till (Daraja sandbox) for **Unclaimed
   payments**; **Recipes** waits for the made-to-order screens to settle. (Maintenance notices are covered
   in "When something looks wrong".)
3. [ ] **You:** choose the final voice: keep the free edge-tts voice, or set up the Azure Speech free tier
   (same Andrew voice, clear licence for business use; key in `~/denso-secrets/shared/azure-speech.txt`)
   and have the videos re-voiced before upload.
4. [ ] **You:** in YouTube Studio, verify the channel by phone (allows custom thumbnails) and create the
   playlist "Denso how-to videos".
5. [ ] **You:** drag the `.mp4` files from `~/Projects/denso-ads/howto/upload/` into Studio, up to 15 at a
   time; paste each title, description and tags from `youtube-details.md`, add the matching `.jpg` as the
   thumbnail, set Public, add to the playlist. Each should play up to 1080p once YouTube has processed it.
6. [ ] **You:** send the YouTube links (or the playlist link). Then they go into each script's `youtube:`
   line (`npm run videos:catalogue`, `npm test`), a "Watch how" line under each topic in
   `documentation/current/02-user-guide.md` and `documentation/public/06-user-guide.md`, and the PDFs are
   rebuilt (`python3 documentation/tools/build_current_pdf.py`, `python3 documentation/tools/build_public_pdf.py`).
7. [ ] **You:** to upload updates by computer later, follow
   [operations/youtube-api-audit.md](operations/youtube-api-audit.md) (Google Cloud project and the
   YouTube API audit; until it passes, computer uploads stay private).

## Website findability fixes (2026-12-29)

Shop and platform addresses: `/plans/` and `/shop/` forward to `/plans` and `/shop` (301); the feedback
form and the ideas votes are out of the sitemap (noindex); the contact page and business structured data
list every branch; product offers name the seller and always have a picture; the directory says
"Shops on Denso POS". Code only, no database change (`website/worker/index.ts`, `website/worker/hosts.ts`,
`website/src/seo.ts`, `website/src/render.ts`, `website/worker/directoryPage.ts`).

1. [x] (2026-12-29, 39e1824: `/plans/` answers 301 to `/plans` on the test site) Ship to test: `npm run ship`. CI deploys the test website. Then `curl -sI https://<a test shop address>/shop/` should answer `301` with `location: .../shop`.
2. [ ] On the test shop, open `/sitemap.xml`: `/feedback` and `/ideas` should be gone. Open `/contact` on a shop with two branches with addresses: "Our branches" lists both.
3. [ ] Paste a test product page into https://search.google.com/test/rich-results (code view): Product with an offer, seller and image, no errors.
4. [x] (2026-12-29, v1.33.0: `/plans/` answers 301 on denso.co.ke, directory titled "Shops on Denso POS") Promote: `npm run promote`. Then `curl -sI https://denso.co.ke/plans/` should answer `301` to `/plans`.
5. [ ] **You:** in Google Search Console and Bing Webmaster Tools for denso.co.ke and each shop with its own domain, resubmit `/sitemap.xml` (Website > Search engines > Send pages does Bing and others for a shop).
6. [x] (2026-12-29) Remove "not yet in a release" from Administration Guide section 16 and the Technical Documentation row, then `python3 documentation/tools/build_current_pdf.py`.

## Ingredients that aren't sold, dishes made to order (2026-12-29)

Every product now has **Sold to customers** (off = ingredient only: raw rice, flour) and **Made to order**
(a dish not counted: each sale takes its recipe off the ingredients and costs what they cost). Removing
a sale gives the ingredients back; a refund back to stock puts no food back; short ingredients don't stop
a sale. Migration `20261231078` (needs `20261231074` first), app `src/utils/sellable.ts`,
`src/components/products/ProductSaleSwitches.tsx`. Tests: `supabase/tests/production/made_to_order_test.sh`
47/47 (till sale, removal, refund, short stock, quote/order delivery and undo). Recipes, money integrity,
website stock, saved sales, sale totals, restock, regular orders and number tests still pass; `npm test` and
`tsc` clean. Not tried in a browser. Docs: User
Guide 4.4, Technical Documentation, public Features (PDFs rebuilt). Not on test or live.

1. [x] (2026-12-29, test-v1.33.0-298, CI database checks passed) Ship to test: `npm run ship` (CI applies `20261231074` and `20261231078`). Then `C=<db container> bash supabase/tests/production/made_to_order_test.sh` on a rebuilt local DB should end "47 passed, 0 failed".
2. [ ] On the test app, Inventory: make "Rice" with **Sold to customers** off. It should vanish from the till and show "Ingredient, not sold" in the stock list.
3. [ ] Make "Pilau" with **Made to order** on, give it a recipe (Recipes & ingredients: 1 pot makes 20 plates, 2 kg rice), sell 10 plates at the till with 0 counted. Rice should drop by 1 kg, and Stock History should show "Used for Pilau" with the receipt number.
4. [ ] Remove that sale in Sales Log. Rice should go back up by 1 kg.
5. [x] (2026-12-29, v1.33.0 live; check-live-grants: no problems; doc labels now say since v1.33.0) Promote: `npm run promote`, then `bash scripts/check-live-grants.sh` (no problems). Then remove "not in a release yet" from the lines about this in `documentation/current/02-user-guide.md`, `04-technical-documentation.md` and `documentation/public/02-features.md`, and rebuild the PDFs.

## Renamed to Denso POS, new logo words (2026-12-29)

Every name people see is now **Denso POS** (app label, installer, window title, About, Terms, emails, website,
metadata), so it is not mixed up with the car-parts maker. The DS mark and icons stay. The splash, the logos and the
link-preview picture now say "Denso POS" ("Denso" amber, "POS" black or white), and the `_ Denso _` dashes are gone
(`scripts/denso-icon/generate.py`). Web addresses and release file names (`Denso-1.2.3-...`) stay. Migration
`20261231077_denso_pos_name.sql` renames the platform row. Linux: the package is now `denso-pos` and replaces `denso`
(`denso-pos-test` replaces `denso-test`).

1. [ ] Send to test: `npm run ship`. CI applies `20261231077` to the test database. In the Console → Settings, the platform name should read "Denso POS".
2. [ ] On each test device, let Denso Test update. It should come back as **Denso POS Test**, as one app (not two): Windows Start menu, Linux menu (`dpkg -l | grep denso` shows `denso-pos-test` and no `denso-test`), Android label.
3. [ ] Open the test web app: the splash should show "Denso POS" with no dashes, and the browser tab should read "Denso POS".
4. [ ] Go live: `npm run promote`. After the build, `dpkg -l | grep denso` on a Linux till should show `denso-pos` only, and Windows should have one "Denso POS" in Apps.
5. [ ] Sign-in emails sender name: `SUPABASE_ACCESS_TOKEN=sbp_... bash scripts/set-auth-smtp.sh`, then again with `PROJECT_REF=alydvbkyxylthxmwsibe`. A password-reset email should come from "Denso POS".
6. [ ] **You:** Google Cloud → APIs & Services → OAuth consent screen (live and test projects): set the app name to "Denso POS" and upload `assets/brand/png/icon/denso-icon-128.png`. The Google sign-in box should say "Denso POS".
7. [ ] **You:** Google Search Console and Bing Webmaster Tools → URL inspection → `https://denso.co.ke/` → Request indexing. In a few days, search results should show "Denso POS".
8. [ ] **You (optional):** any place you typed "Denso" by hand: Telegram bot name, WhatsApp Business profile, social pages, Google Business profile. Use `assets/brand/` for the pictures.

## One-shop restore fixed, offline backup copy (2026-12-29)

`scripts/db-backup.sh restore-company` was run for the first time against a real (live) backup, in a local copy with
a stand-in live database. Fixed: a product whose supplier was removed, or a staff member whose shift was removed,
stopped the whole restore (now the link is left empty, migration `20261231075`); kinds now come back in link
order; rows just brought back were also counted as put back; it needed a `psql` this computer doesn't have; an
empty line in the settings file wiped a value given in the environment; the first database start (4 min here) was
given up after 3. New: `get latest` saves a locked backup for an offline copy, `restore <file>` opens one without R2.
Test: `supabase/tests/records/restore_company_links_test.sh` 8/8 (fails on the old version). Docs: runbook
section 6 and new 6a, `BACKUP_AND_RECOVERY.md` 4.3, Administration Guide section 27, Technical Documentation
(PDFs rebuilt). Not on test or live; `restore-company` has not been run against test or live itself.

1. Ship to test: `npm run ship`. CI applies `20261231075`. Then on the local test database or test: `C=<db container> bash supabase/tests/records/restore_company_links_test.sh` should end "8 passed, 0 failed".
2. **You:** fill in the Read-only R2 token in `~/.config/kaykays-backup/env.test` and the test admin `SUPABASE_DB_URL` (steps 7 and 12 of "Database backups for live AND test" below). Then do step 14 there: `scripts/db-backup.sh --test restore latest`, then `scripts/db-backup.sh --test restore-company <test company id>` (counts), then rename a product in the test app and run it again with `products --apply`. The old name should be back and the company open again.
3. Promote: `npm run promote`, then `bash scripts/check-live-grants.sh` (no problems).
4. **You:** first offline copy: `scripts/db-backup.sh get latest`, then upload `~/denso-offline/live/` to Google Drive, in a different folder from `~/denso-secrets-<date>.tar.age`. Repeat monthly (`BACKUP_AND_RECOVERY.md` 4.3).

(The local copy of live used for this check was removed the same day: container stopped, opened files deleted.)

## Product stickers on A4 (2026-12-29)

Inventory > Codes > **Stickers**: type how many stickers of each product, pick Small (40 a page),
Medium (24) or Large (10), QR + bar code / QR / bar code, and Show price; **Download stickers** saves
one A4 PDF with grey cut lines (`src/services/productStickers.ts`, `src/components/products/ProductCodesSheet.tsx`).
App only, no migration. `tsc` clean, `npm test` passes; sample PDFs rendered and every sticker's QR
and bar code decoded with zxing at 300 dpi. Not tried in a browser, on a phone or on a real printer.

1. [ ] Ship to test (`npm run ship`). On the test app, Inventory > Codes > Stickers, type 3 next to one product and 2 next to another: the title should say "5 stickers, 1 A4 page" and **Download stickers** should save a PDF.
2. [ ] **You:** print one page at actual size (100%) on plain A4, cut one sticker of each size, and scan it at the till with the phone camera and a USB scanner: the right product should go into the cart.
3. [ ] Promote to live (`npm run promote`), then remove "Not yet in a release" / "Not in a release yet" from the sticker lines in `documentation/public/06-user-guide.md` and `documentation/current/02-user-guide.md`, and rebuild the PDFs (`python3 documentation/tools/build_public_pdf.py`, `python3 documentation/tools/build_current_pdf.py`).

## Own domain made easier, plus a guide for businesses (2026-12-29)

Website > Publishing > Your own domains: each DNS record also shows its short name ("or just `www`",
`shortName` in `src/utils/domains.ts`), a bare domain gets a **Use www.<domain>** button with a plain
reason, the next step says to delete an old record with the same name, and Cloudflare users are told
DNS only. New guide [documentation/public/07-own-domain-guide.md](../documentation/public/07-own-domain-guide.md)
(+ PDF), linked from the public README, public and current user guides. App only, no migration.
`tsc` clean, `npm test` passes. Not tried in a browser. Own domains have never been
connected end to end with a real domain (test zone step 4 in "Test and live keys kept apart" is open).

1. [ ] Ship to test (`npm run ship`). On the test app, Website > Publishing, type a bare domain: the **Use www.** button shows and fills the box.
2. [ ] **You:** finish step 4 of "Test and live keys kept apart" (test fallback origin and `CF_SAAS_ZONE_ID`), so own domains can be registered on test.
3. [ ] **You:** connect a real domain you own (a spare `.co.ke` or a subdomain such as `shop.<your domain>`) on the test app by following the guide word for word. It should reach **Working** and open the test shop over https. Note any step that confused you, so the guide can be fixed.
4. [ ] Promote to live (`npm run promote`), then remove "Not in a release yet" from the guide and the user guide, and rebuild the PDFs (`python3 documentation/tools/build_public_pdf.py`, `python3 documentation/tools/build_current_pdf.py`).

## Recipes take the right amounts, units convert (2026-12-29)

Audit `docs/audits/RECIPES_RESTAURANTS_AUDIT_2026-12-29.md` (bugs R1 to R5). Migration `20261231074`:
per-batch amounts, kg/g and L/ml conversion, waste recorded as waste, made items cost their
ingredients, unit picker (pick or type), and changing kg to g converts stock, cost and price.

1. [ ] Before it goes live, check whether any business on live already has recipes: in the live SQL editor run `SELECT b.name, count(*) FROM bill_of_materials m JOIN businesses b ON b.id = m.business_id GROUP BY 1;`. For any recipe with "makes" above 1, check its amounts are per batch, not per item. Otherwise batches will take less than before.
2. [ ] Put it on test (CI applies the migration). In Denso Test, open Inventory, edit a product and change Sold by from kg to g. The stock should multiply by 1000 and a toast should say so.
3. [ ] In Recipes & ingredients, make a recipe "makes 20 plates" with 2 kg rice and 500 ml oil, then make 40. The preview should show 4 kg rice and 1 L oil, and stock should drop by exactly that.
4. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Website review fixes: Denso POS, contact, Mama Ciku's day, restaurants (2026-12-29)

Code done on branch `test`, uncommitted: titles with POS/M-Pesa/eTIMS, "Denso POS" name, contact page and
WhatsApp buttons, Wanjiru's Groceries pictures, day story with screens, closing invitation, KRA wording,
add-on rows, "Ask us" to WhatsApp, `/restaurants`, "Recipes and ingredients". Migration `20261231073`.
The pages work before the migration too (no contact details shown until it is applied and filled in).

1. [ ] Commit, then put it on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`. Then `npm run website:deploy:test`.
2. [ ] On the test website open `/`, `/plans`, `/restaurants`, `/contact`. The tab title should read "Denso POS: M-Pesa & eTIMS Till for Kenyan Shops", and `/sitemap.xml` should list `/restaurants` and `/contact`.
3. [ ] **You:** in the Console, Settings > Name and addresses > Contact on the public pages, enter the WhatsApp number, phone and location, then Save. Set the support email in Email settings. Within 5 minutes `/contact` should list them and "Ask us on WhatsApp" should appear on the home page.
4. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`. Repeat step 3 on live.
5. [ ] **You:** set up Google Search Console for denso.co.ke (paste the code in Console > Name and addresses > Google verification code), then submit `https://denso.co.ke/sitemap.xml`. Search Console should show 8 pages found.
6. [ ] **You:** get one real customer's photo, name, area and quote, with their written permission. Then ask for it to be added to the home page.
7. [ ] **You:** record a 20 to 30 second phone video of one sale, from order to receipt. Also take real phone screenshots of the till, low-stock alert, offline sale and shift report, to replace the drawn screens.
8. [ ] **You:** decide on yearly pricing (for example two months free) and set the yearly prices in Console > Plans.
9. [ ] **You:** decide what the set-up fee covers and whether to promise "send your menu on WhatsApp and we load it". Then ask for that wording to be added to /plans.
10. [ ] **You:** get trademark advice on the name "Denso" before spending heavily on the brand. Create a Google Business Profile if customers are met in person.
11. [ ] Later: two guides a month (first: "How to match M-Pesa payments at closing"), a Swahili home page, and counting trial sign-ups, WhatsApp taps and paid trials.

## Link previews on WhatsApp for every Denso address (2026-12-24)

Checked on 2026-12-24: denso.co.ke and /plans already send title, description and picture. app.denso.co.ke
sent none (tags now in `index.html`). Shop and product pictures are WebP, and the JPEG copy
(`website/worker/shareImage.ts`) needs Cloudflare Image Transformations, which is **off** on denso.co.ke
(the API can't switch it on).

1. [x] Image Transformations switched on for denso.co.ke through the API (2026-12-24, free up to 5,000
   pictures a month). `https://denso.co.ke/cdn-cgi/image/format=jpeg,width=1200/og-image.png` answers
   `content-type: image/jpeg`. [ ] Once a live shop has a product photo, `curl -sI
   https://<shop>.denso.co.ke/share-image/product-images/<file>.webp` should answer `content-type: image/jpeg`.
2. [x] Released as Denso 1.32.0 (2026-12-24, run 51598484416). app.denso.co.ke now sends og:title "Denso" and
   the og:image; live grants check: no problems.
3. [ ] **You:** WhatsApp keeps an old empty preview for a while. Open https://developers.facebook.com/tools/debug/,
   paste each address (denso.co.ke, app.denso.co.ke, a shop, a product) and press *Scrape Again*. The page
   should show the title, description and picture.
4. [ ] **You:** in WhatsApp, Settings → Privacy → Advanced: *Disable link previews* must be off. Then paste a
   product link in a chat: the card with picture should appear before you press send.

## Quieter notifications: Ring, Sound, Quiet (2026-12-19)

Design `docs/superpowers/specs/2026-12-19-quieter-notifications-design.md`. Each notification type rings,
sounds or is quiet; owners set Sound/Quiet for everyone, each person can go quieter or Off; repeats within
2 minutes and sounds within 30 s of the last one arrive silently; one sale makes one stock alert. Migration
`20261231072_notification_levels.sql`, `send-fcm` (`pushPlan.ts`), Android channel `quiet`, settings panel.
Tests pass: `supabase/tests/notifications/levels_test.sh` (23), `npm test`, permissions test (38).

1. [x] Duplicate migration number cleared (2026-12-19, owner chose archive): mine renumbered to `20261231072`,
   the old `20261231071_notification_levels.sql` kept in `supabase/migrations_archive/` and listed in
   `SQUASH`. It never reached test or live.
2. [x] Pushed to test 2026-12-19: release run 50492908481 applied `20261231072` on test and deployed
   `send-fcm` (test app test-v1.32.0-284). [ ] **You:** link the CLI to test (`npx supabase login` with the test
   account, then `npx supabase link --project-ref alydvbkyxylthxmwsibe`), run
   `SUPABASE_TARGET=test bash scripts/check-live-grants.sh`, then link back to live. Exit 0 = no problems.
3. [ ] On test, Settings → Notifications as the owner: change Payment Received to Quiet, reload, it stays
   Quiet. As a cashier there is no "For everyone here" part.
4. [ ] **You:** install the new test app on a phone. Two stock alerts 20 s apart: one sound, the second
   replaces the first silently. Payment Received shows in the list with no sound. A new online order
   still rings, and two at once ring one after the other.
5. [x] Promoted to live as Denso 1.32.0 on 2026-12-24 at the owner's request, before 3-4 were tried; live
   grants check: no problems. Steps 3-4 can now be tried on live.

## Receipts and printing fixes (2026-12-19)

Pushed to test 2026-12-19. One receipt layout shared by the app and the email server (`supabase/functions/shared/receipt/`).
The cash drawer opens only on the first copy of the till's new cash sale, never on a reprint. Each printer can
have its own roll. *Characters per line* now picks the printer font and QR width (58 mm 32/42, 80 mm 48/42/64).
One paper feed before the cut. Bluetooth reconnects once after the printer was switched off, and unpaired printers
that report no type are listed. The desktop app prints to printers installed on the computer (USB) through Windows'
print queue or CUPS (`src-tauri/src/system_printer.rs`). The emailed receipt is the paper-width receipt
(migration `20261231071_receipt_paper_email.sql`, `email-drain/receiptPaper.ts`). Preview and PDF are black on
white like the paper; odd characters fold the same on every copy. Tests: `src/test/receiptPrintTests.ts`
(`npm test`, all pass). Docs: user guide 2.2a, technical 3.6, public features; PDFs rebuilt.

1. [x] Commit and push to test (2026-12-19). [ ] CI applies `20261231071` on test and deploys `email-drain`;
   then `bash scripts/check-live-grants.sh`. `fn_receipt_paper` must be callable only by service_role.
2. [ ] Check the CI Windows build passes. `system_printer.rs` was checked against the `windows-sys` 0.59 source,
   but it was never compiled for Windows here.
3. [ ] On test, Sales Log → open a sale → Email it to yourself. The attachment should be `receipt_TXN-….pdf`, a
   58 mm or 80 mm strip with the shop's header, footer and thank-you, not an A4 page. Its QR codes should scan.
4. [ ] **You:** Settings → Receipts & printing → Printers → **Test print** on your real printer. The number line
   should fill exactly one line, the large print should look large, the QR should scan, and the paper should
   cut once (or feed past the tear bar with *Cut* off). If the line wraps or stops short, change
   *Characters per line* and print the test again.
5. [ ] **You:** with *Open the cash drawer on cash sales* on, make a cash sale and print it: the drawer opens
   once (with 2 copies, still once). Print it again, then reprint it from the Sales Log: the drawer stays shut.
6. [ ] **You:** Android with a Bluetooth printer: print, switch the printer off and on, print again. It should
   print on the first try. A new, unpaired printer should show in the search.
7. [ ] **You:** Windows desktop app with a USB receipt printer installed (its driver): Choose a printer should
   list it with the USB icon. Print a receipt. An office printer in the list says "Receipt printers only" and
   is not chosen for you.
8. [ ] **You:** two tills with different rolls: Printers → give the 80 mm printer "80 mm, 48 per line". The 58 mm
   till still prints 32 per line.
9. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Sign-in, own company, staff branches, quiet updates, Settings headers (2026-12-19)

Committed d8cad91 and pushed to test 2026-12-19. Sign in and Join: email form first, Continue with Google at the bottom with a full-screen "Opening Google… / Signing you in…" panel (`GoogleButton.tsx`). Create account in two steps: first name + email, then phone + password (`RegisterScreen.tsx`). An emailed code survives the phone closing the app (`src/app/auth/pendingCode.ts`). Idle sign-out says "Session expired. Please sign in again." Anyone (a cashier too) can start their own company from My Profile or the branch list. Owners tick **Branches they can work in** on a worker's record (migration `20261231070_staff_branches.sql`, test `supabase/tests/saas/member_branches_test.sh`, 23 passed). Background update checks never show an error or a notification; About shows **Update available**. Settings sections show one header, not two. Docs and PDFs updated.

1. [x] Commit and push to test (d8cad91, 2026-12-19). [ ] CI applies `20261231070` on test; then `bash scripts/check-live-grants.sh`.
2. [ ] On test, phone: **Create your account** asks only first name and email, then phone and password. On Sign in the email form is on top and Google at the bottom. Tap Google: the full-screen "Opening Google…" panel shows until signed in.
3. [ ] **You:** on an Android phone, create an account, switch to Gmail to read the code, swipe the Denso Test app away, open it again: it should open on the code screen with your email filled in.
4. [ ] On test, sign in as a cashier: My Profile shows **Start your own company**; it opens the plan or trial choice.
5. [ ] On test, as the owner of a company with two branches: Workers → open the cashier → tick the second branch ("Branch added"). Sign in as the cashier: the branch name at the top has ▼; tap it and pick the other branch, with no sign-out.
6. [ ] On the Denso Test app while signed out, wait for the background update check (about 15 s after start): no "Update failed" notification and no red error. About this app shows "Up to date" or "Update available (version)".
7. [ ] On test, Settings → Receipts & printing (and any other section): one title and description at the top, not two.
8. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Faster scanner, full-screen camera (2026-12-19)

Code only, pushed to test 2026-12-19 (`src/components/products/CodeCamera.tsx`, `ScanProductsSheet.tsx`, `src/services/codeCamera.ts`, `src/services/codeReader/codeReader.worker.ts`). Bar code reader no longer tries turned and colour-swapped pictures (about 20 times faster, same codes read in the test set); handwriting runs in its own worker so it never holds up a bar code; a sure handwriting match shows at once; camera fills the screen with a clear box. Later the same day: QR and bar codes are read anywhere in the whole view (passing the phone over is enough) and lit up where found; continuous focus asked for; light button where the phone has one.

1. [x] Commit and push to test (`git push origin test`) (2026-12-19). [ ] Then install the Denso Test app on an Android phone once CI has built it.
2. [ ] **You:** POS > Scan on the phone: pass the phone quickly over a product bar code, then a QR code, without stopping. Each should be found on the pass (within about 1 to 1.5 seconds) and lit up where it is. Then hold a written code in the box: it should show within about 1.5 seconds. Try the light button in a dim spot.
3. [ ] Promote to live (`npm run promote`).

## Profit counts stock lost or found (2026-12-16)

On test (198bdf1), not pushed yet. Migration `20261231069_profit_counts_stock_loss.sql`: Finance summary (`get_finance_report`, `profit.stockLost`) and Home (`get_stock_losses`) take stock lost in counts and write-offs off profit, from the books' Stock losses account, so they agree with Profit & loss. Before, a count that found goods missing lowered profit only in Books.

1. [ ] Push test (`git push origin test`; CI applies the migration on test), then on the test project `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
2. [ ] On test, Inventory: count a product lower than its stock (Reconciliation). Finance > Summary should show a **Stock lost** line and the same Net profit as Finance > Books > Profit & loss for the month; Home's profit should drop by the same amount.
3. [ ] Promote to live (`npm run promote`).

## Continue with Google always shown on the web (2026-12-16)

Code only (`src/app/auth/GoogleButton.tsx`, `src/services/googleSignIn.ts`). When Google's script can't load, the app's own button goes to Google's sign-in page and back (ID token to staff-auth, same checks as before).

1. [ ] **You:** Google Cloud > Credentials > the Web client > **Authorised redirect URIs**: add the test app's address with `/` at the end; later `https://app.denso.co.ke/` for live (docs/operations/google-sign-in.md).
2. [ ] On test, open the sign-in screen in a browser that blocks Google's script (Brave with shields up, or an ad blocker blocking accounts.google.com/gsi): **Continue with Google** still shows. Press it, pick an account: you should land back signed in. In a normal browser, Google's own button shows as before.
3. [ ] Promote to live (`npm run promote`) after step 1 is done for the live address.

## Admin told which addresses to add to Google sign-in (2026-12-16)

Migration `20261231067_signin_address_tasks.sql`: a task per website address set, renamed, own domain connected/removed, or company deleted (`platform_signin_addresses`); Console > Approvals > **Google sign-in** with Done; watchdog check `signin:addresses` sends them to Telegram; Website > Publishing tells the owner sign-in works within 12 hours.

1. [ ] Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
2. [ ] On test, Console > Approvals > Google sign-in: every current company address shows as **Add** ("Already live: check it is listed"). Tick each one that is already in Google Cloud and Supabase with **Done**.
3. [ ] On test, change a shop's Website name (Website > Publishing). Console should show **Add** for the new address and **Remove** for the old one; the shop's Publishing screen should show "Google sign-in on ... will work within 12 hours".
4. [ ] Run `SELECT public.run_ops_watchdog(true);` in the test SQL editor. The Telegram message should include "Google sign-in: ... website address(es) to update".
5. [ ] **You:** for each open task, add or remove the address in Google Cloud (Web client > Authorised JavaScript origins) and Supabase (Authentication > URL Configuration), then press Done. The owner's note should go away.
6. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`, then repeat step 2 on live.

## Shop location on Google Maps (2026-12-16)

Migration `20261231066_shop_map_location.sql` adds `website_settings.map_url` (checked by `fn_valid_map_url`) and carries it through the draft, preview and live website. Website > Brand > Opening hours and contact has **Location on Google Maps**; the website's "Open in maps" goes there (`website/src/mapLink.ts`).

1. [ ] Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
2. [ ] On test, Website > Brand: paste a Google Maps Share link (`https://maps.app.goo.gl/...`), wait for "Saved", Publish. The website's Contact page **Open in Google Maps** should open that exact place. Paste `hello` and leave the box: it should turn red with "Paste the link from Google Maps Share", and no error pop-up while typing.
3. [ ] Deploy the website (it reads `settings.mapUrl`), then promote to live (`npm run promote`) and `bash scripts/check-live-grants.sh`.

## Website auto-save waits quietly on a half-typed box (2026-12-16)

Code only (`src/features/website/ui.tsx`, `BrandScreen.tsx`). No database change.

1. [ ] On test, Website > Brand: type `25` in WhatsApp number and wait. No error pop-up; the bar says "Not saved yet: ...". Leave the box: red "Use 7 to 20 digits". Finish the number: it saves by itself.
2. [ ] Promote to live (`npm run promote`).

## Email settings save says what is wrong; POS sale shows a toast only (2026-12-15)

Migration `20261231065_email_settings_save_fix.sql`: the platform save had no `WHERE`, which hosted Supabase refuses, so Console > Email > Settings only said "Could not save.". Each refusal now names the box (reply-to, support email, sender, footer, download link); the screen checks the same before sending (`src/features/email/SettingsScreen.tsx`). POS: the big "Sale saved" card is gone, the small toast shows receipt number and change; Alt+R opens the last sale's receipt (`src/features/POSView.tsx`). About 170 database messages written for people (raised with codes like 42501, 23505, 22023, P0002) were replaced by "You don't have permission" or "Could not save"; `src/utils/userError.ts` now shows them as written.

1. [ ] Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`. In Console > Email > Settings, fill Sender, Replies go to, Support email, press **Save settings**: "Email settings saved." should show. Type `abc` in Support email: the toast should say "Support email: enter a full email address...".
2. [ ] On test, make a POS sale: only the small toast "TXN-...: KSh ... saved" shows; Alt+R opens its receipt.
3. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## No project .env: live keys from the secrets folder (2026-12-15)

The project `.env` was removed. Live keys are read from `~/denso-secrets/live/app.env`, test keys from `.env.test` (`scripts/with-live-env.sh`, `check-env-split.mjs`, `set-auth-smtp.sh`, `move-supabase-project.sh`; see `docs/ENVIRONMENTS.md`). Live `RESEND_API_KEY` replaced the same day; the owner received the test email.

1. [ ] Run `npm run check:envs` once Supabase's maintenance is over. It should no longer show a "live: RESEND_API_KEY ... is not the RESEND_API_KEY on the live project" line.
2. [ ] **You:** if the new Resend key is from a new account, add the webhook there (`https://eotlehntswllsvzhtioy.supabase.co/functions/v1/email-webhook`, all email events) and set its signing secret as live `RESEND_WEBHOOK_SECRET`. A sent email should then show **Delivered** in the app's email screens.
3. [ ] **You:** `bash ~/denso-secrets/save-locked-copy.sh`, then put the new `~/denso-secrets-<date>.tar.age` off the computer (it is the first copy with working Supabase tokens and the new Resend key).

## Admin console from an unpaid company's checkout (2026-12-15)

App only, no migration. A platform admin who created a company and did not pay sees **Go to admin console** on its checkout screen (`CompanyCheckoutGate.tsx`).

1. Commit and push to `test`; CI goes green and releases a new Denso Test.
2. **You:** in Denso Test, signed in as the platform admin, open the unpaid company: **Go to admin console** shows under the checkout and opens the console. Signed in as anyone else, it does not show.
3. Promote to live: `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Plan page breakdown, add-ons at checkout; KRA tables guarded (2026-12-15)

Commit `cfdc8cd` on test, CI green, released as test-v1.30.0-270. Migration `20261231064_kra_tax_guards.sql` (read-only and maintenance triggers on the three `kra_tax_*` tables) is on the test database.

1. **You:** in Denso Test, Start a business, pick a paid plan: "What you will pay" shows first with Due now large, no "Paid to others", Monthly/Yearly tab amber. Accept terms, Continue, enter details, Create: checkout shows 3 add-ons and "See N more".
2. Promote to live: `npm run promote`, then `bash scripts/check-live-grants.sh`. The same steps on the live app should look the same.

## KRA: monthly file for every plan, DigiTax as the add-on (2026-12-15)

Branch `kra-etims` (worktree `../ISMS-kra`), commits after `f3810bd`, not on test yet. Migrations `20261231063_refund_vat_per_line.sql` (a refund gives back each item's own VAT), `20261231061_kra_tax_lines.sql` (tax status, `vat_allowed` follows it, `kra_tax_lines` for every sale/invoice/credit note, months, `kra.view` / `kra.manage`) and `20261231062_kra_auto_addon.sql` (add-on `kra_auto`, direct KRA removed). New edge function `kra-month-file`; `kra-etims` changed. App: Settings → KRA (tax status), Finance & Accounting → KRA → KRA monthly file, KRA PIN on Edit customer. Design `docs/superpowers/specs/2026-12-15-kra-manual-file-design.md`. Tests: `kra_tax_profile_test.sh` 13/13, `kra_tax_lines_test.sh` 28/28, `kra_queue_test.sh` 34/34, `kra_month_file_local.sh` 12/12, `digitax_end_to_end.sh` 31/31 (real DigiTax test calls), deno 23/23, `npm test` 276/276, build clean. The screens have not been looked at in a browser.

1. **You:** download the current VAT return (VAT3) Excel template from iTax (Returns → File Return → VAT) and send it to the developer. Its sales sheets' headers go into `supabase/functions/kra-month-file/itax_columns.ts` (set `ITAX_COLUMNS_CHECKED = true`) and `supabase/tests/functions/kra_month_file_test.ts`. Until then the file says "Check the sales sheets' columns against the current iTax template".
2. Merge `kra-etims` into `test` and push. CI applies `20261231061` and `20261231062` and deploys `kra-month-file` and `kra-etims` to the test project; the run goes green. Then `bash scripts/check-live-grants.sh` on test prints no problems.
3. **You:** on Denso Test, Settings → KRA: choose VAT registered, type the KRA PIN, Save. Sell one item: the receipt shows VAT. Choose Turnover Tax, Save, sell again: no VAT.
4. **You:** on Denso Test, Finance & Accounting → KRA → KRA monthly file: this month shows the two sales. Refund one: the credit notes count goes up. Download: the Excel opens with five sheets.
5. **You:** on Denso Test, give the test company the add-on (Console → company → add-ons, `kra_auto`), then Settings → KRA shows the DigiTax steps; connect with the key in `~/denso-secrets/test/digitax.txt` (the DigiTax entry below, steps 2-3).
6. **You:** set the price of **KRA eTIMS automatic** on the Pricing maths screen once DigiTax has quoted (DigiTax entry below, step 4).
7. After the first full month on test: Mark as submitted on last month; then a backdated sale for that month shows on this month's Corrections sheet.
8. `npm run promote`. On live, check one VAT-registered company's VAT and one download.

## Live keys (2026-12-14)

The release that was blocked by an old Supabase token went out on 2026-12-14 as v1.29.0. What is left is the owner's. Every value also goes in `~/denso-secrets/live/`.

1. ✅ 2026-12-14: new live token in `.env` and in GitHub, proven by run 49360633892.
2. ✅ 2026-12-14: new test token in `.env` (checked, opens test only). GitHub's own `TEST_SUPABASE_ACCESS_TOKEN` is the older one and last worked on 2026-12-14 in run 49327239610; if a test run says "Invalid access token", run `gh secret set TEST_SUPABASE_ACCESS_TOKEN -R KIMGITO/denso`.
3. ✅ 2026-12-14: `npm run check:envs` reads both projects. No required secret is missing on either, and no secret that must differ is the same on both. Left: `RESEND_API_KEY` in `.env` is not live's key (step 7).
4. ✅ 2026-12-14: v1.29.0 is live (run 49360633892, attempt 2, after the GitHub token was replaced). Live database at `20261231060`; live access rules checked, no problems; app and website answer 200. If a live run stops at the database step, rerun the WHOLE run (`gh run rerun ID`), not `--failed`: the failed run deletes its installers.
5. ✅ 2026-12-14: live backups run and restore ("Database backups for live AND test" on this page, steps 17-21). The second copy in GitHub stays off while the repo is public.
6. ✅ 2026-12-14: the owner confirms live's Paystack key is the real one. The first real plan payment proves it.
7. **You:** Resend live account: add `RESEND_INBOUND_MX` on live (Part 4). `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` are set on live, but the key in `.env` is a different one and Resend refuses it: save the right one. A test email from live then arrives from `@denso.co.ke`.
8. ✅ 2026-12-14: live web and desktop clients set on live and in GitHub (Google accepts the desktop secret). **You:** still to make: the live **Android** client in the same Google project ([google-sign-in.md](operations/google-sign-in.md), step 2), and `https://app.denso.co.ke` in the web client's JavaScript origins. Builds made after the next `npm run promote` use them.
9. ✅ `CF_SAAS_API_TOKEN` and `CF_SAAS_ZONE_ID` are set on live (2026-12-09). Cloudflare refuses the token saved in `.env`; whether live's works is not checked.
10. **You:** `bash ~/denso-secrets/save-locked-copy.sh`, then put the new locked file off this computer.

## Scanner: a strip for codes, a square for QR (2026-12-14)

Branch `scan-rework` (worktree `../ISMS-codes`), live in v1.29.0 2026-12-14. App only. POS > Scan opens on a low strip for written codes and bar codes; **QR code** switches to a tall square; the last one used opens next time on that device. Checked in a browser with a pretend camera, upright and sideways: handwriting 36/36 in six fonts, bar codes, QR, the switch and the remembering. Not checked on a real phone.

1. ✅ 2026-12-14: test run 49327239610 is green.
2. **You:** on Denso Test on a phone, POS > Scan: the strip shows. Scan a written code and a bar code. Tap **QR code**, scan a QR code, close, open Scan again: it opens on QR code.
3. ✅ 2026-12-14: live in v1.29.0.

## Scanner that reads handwriting, and short codes (2026-12-14)

Branch `scan-rework` (worktree `../ISMS-codes`), live in v1.29.0 2026-12-14. App only: no migration, no edge function. The app now carries its own reader for QR codes, bar codes and handwriting (`src/services/codeReader/`), so ML Kit's text reader is gone from the Android app. New codes are two company letters, two category letters and three digits: `TRFR533`. `public/_headers` allows WebAssembly, which the reader needs (checked: without it the reader refuses to start).

Checked in a browser with a pretend camera and shop: handwriting 24/24 in six handwriting fonts, usually under 1 second; QR, bar codes, Add, Scan again, Done to checkout; Inventory buttons at 320-768 px. Not yet checked: a real phone, real handwriting, a real USB scanner.

1. Check the test run is green (Actions tab, Telegram). The Android build must pass without the ML Kit text library.
2. **You:** install the new Denso Test app on an Android phone. A web update is not enough.
3. **You:** Inventory > Codes > **Make codes**. Every old code becomes a short one like `TRFR533`. Print or download the sheet again: sheets with the old codes no longer match.
4. **You:** write a real code with 10 after it (`TRFR53310`) on paper, POS > Scan, hold it in the frame. The product shows with 10. Press **Add**, scan a second one, then **Done**: the checkout opens with both.
5. **You:** scan a QR code and a bar code from the sheet with the phone, and a bar code with the USB scanner on the computer.
6. **You:** let two or three workers write codes their own way and scan them. Note any that show the wrong product or quantity.
7. `npm run promote` when steps 3-6 are right. In the live shop, press **Make codes** once and print the new sheet.

## KRA eTIMS through DigiTax (2026-12-14)

> 2026-12-15: connecting now needs the **KRA eTIMS automatic** add-on, and Settings → KRA eTIMS is now Settings → KRA (see the entry at the top). "Directly with KRA" is gone.

Branch `kra-etims`, live in v1.29.0 2026-12-14 together with the entry below. Migration `20261231060_kra_digitax.sql`, edge function `kra-etims` (`conn.ts`, `digitax.ts`, `digitax_send.ts`), Settings → KRA eTIMS now offers **Through DigiTax** or **Directly with KRA**. Sales, refunds and the shop's stock go to DigiTax, which reports to KRA under the shop's PIN. Proven with real calls to DigiTax's test system from a local database: `supabase/tests/kra/digitax_end_to_end.sh` 29/29. Also `kra_queue_test.sh` 31/31, `digitax_test.ts` 9/9, permissions 38/38, type check clean. The screen has not been looked at in a browser, and no live key has been used.

The migration also gives the server (`service_role`) the rights the function needs on the KRA tables; a database built from the migrations lacked them, so no shop could have connected either way.

1. Check the test run is green (Actions tab, Telegram) and the test database lists `20261231059` and `20261231060`.
2. **You:** on Denso Test, Settings → KRA eTIMS → Through DigiTax, paste the key from `~/denso-secrets/test/digitax.txt` and press Connect. It says Connected, and the Stock box counts up to all your products with stock.
3. **You:** sell one item and open its receipt: the KRA section and QR code show within about 15 seconds. Refund it. Both show in your DigiTax dashboard.
4. **You:** email info@namiri.tech: the price per shop and who pays, whether Denso must be approved by KRA itself when shops use their own DigiTax keys, and whether a shop can sign up from inside Denso. Going live waits for this.
5. Check that the server can read every table it uses on test and live. In each SQL editor run: `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not has_table_privilege('service_role', oid, 'select');`. A database built from the migrations lists about 45, including `card_payment_secrets`, `card_payments` and `invoices`. If test or live lists those too, shops' card payments need the same grant in a new migration.
6. After `npm run promote`, the first shop connects with its live key and one small sale is checked on KRA's site with the QR code.
7. Still to build: the customer's KRA PIN on a sale (DigiTax takes it), and a class code per product instead of one per shop.

## KRA eTIMS: every sale and every credit note reaches KRA (2026-12-14)

> Superseded 2026-12-15: direct KRA (OSCU) was removed in `20261231062`; steps 1-4 below no longer apply. The queue itself stays, for DigiTax.

Branch `kra-etims` (worktree `../ISMS-kra`), live in v1.29.0 2026-12-14 with the DigiTax entry above. Migration `20261231059_kra_every_sale.sql`, edge function `kra-etims` (new `etims.ts`, action `drain`, `verify_jwt = false` in `config.toml`), receipt screen wording, docs. Tests: `supabase/tests/kra/kra_queue_test.sh` 18/18, `supabase/tests/functions/kra_etims_test.ts` 8/8, fix-sale carry 48/48, type check clean. The direct way has never been run against KRA.

1. **You:** register on KRA's eTIMS sandbox (OSCU) and get a test KRA PIN, branch ID and device serial. Write them in `~/denso-secrets/test/kra-etims.txt`, add a line for it in `~/denso-secrets/README.txt`, then run `bash ~/denso-secrets/save-locked-copy.sh`.
2. Write `scripts/kra-sandbox-check.sh`: connect on the test project, make a sale, wait for the drain, open the QR link and see KRA's page show the invoice; then refund it and see the credit note signed.
3. Check against the sandbox what the code only assumes: the refund reason code (`REFUND_REASON` in `etims.ts`), the item code format, the verify-QR address, and what KRA answers when the same invoice number is sent twice.
4. Still to build before any shop connects directly: the customer's KRA PIN on invoices, one KRA connection per branch, a category code per product from KRA's list, stock movements to KRA, and unique item codes when two tills register new products at once.
5. Decided 2026-12-14: an already approved integrator first (DigiTax, entry above). Steps 1-3 here are only needed for the direct way.

## VAT per product, line by line (2026-12-14)

Branch `vat-per-product` (split from `kra-etims`), live in v1.29.0 2026-12-14. Migration `20261231058_product_vat_type.sql`: `products.vat_type` (B 16%, E 8%, C zero-rated, A exempt; existing products B), sale lines keep the type (`trg_line_vat_type`), regular orders charge VAT per product. App: VAT choice and "price includes VAT" switch on Add/Edit product (`ProductVatFields.tsx`); till, cart and quotes work VAT out line by line (`src/services/kra/vat.ts`); Business → Settings → VAT loses Rate %. Tests: `product_vat_test.sh` 7/7, regular orders 66/66 and pauses 41/41, app tests (5 new VAT tests). Not looked at in a browser.

1. Check the test run is green (Actions tab, Telegram) and the test database lists `20261231058`.
2. **You:** on Denso Test, Add product with **The price I typed includes VAT** on, KSh 116: the form says it saves 100.00 and the customer pays 116.00.
3. **You:** VAT shows only with KRA connected, so first connect DigiTax (its entry above, step 2). Then: one product Zero-rated, one 16%, sell both, VAT on the 16% line only.
4. `npm run promote` when 2 is right.

## Product codes and scan to sell (2026-12-14)

Codes and the first scanner are on test (branch `product-codes`). The scanner rebuild and the short codes (`TRFR533`) are the entry at the top of this file; its steps replace the ones that were here.

## Fixing a paid sale, plan card, colours and storage (2026-12-14)

Branch `business-screen-billing`, merged with the till lock and payment proof, pushed to test 2026-12-14, not live. Migration `20261231057_fix_sale_keeps_money.sql`, edge function `platform-pay`, app. Tests: `supabase/tests/sales/fix_sale_carry_test.sh` 48/48, payment proof 24/24, money integrity 120/120, renewals, checkout, create-then-pay and clear billing pass; type check clean. Not looked at in a browser.

1. Check the test run is green (Actions tab, Telegram): CI applies the migration and deploys `platform-pay`.
2. **You:** on Denso Test, sell KSh 10 by M-Pesa, Sales Log > Edit, keep **Use it for the fixed sale**, add a KSh 5 item. POS says Left to pay KSh 5.00, the prompt asks for 5 (reload while it waits: it still asks for 5), and the M-Pesa balance ends 15 higher than before the first sale.
3. **You:** type a registered customer's number in the prompt box. **Link sale to** shows before sending.
4. **You:** Business > Plan > Remove card. A warning shows first; then **Link ... again** brings the card back. Choosing a plan shows Card only.
5. **You:** Business > Settings shows Colours (save one, reload, it stays). Settings > Storage & old records shows storage used.
6. `npm run promote` when steps 2-5 are right.
7. Sales already taken back with no code: pay or close them in Payments > Reconcile. They are still owed there.
8. Still to build: switch off at Paystack a removed card that was not linked again within 30 days; connecting a new card before renewing opens.

## Restock on every plan; add-ons never strand open work (2026-12-13)

Audit: [audits/ADDON_GATING_AUDIT_2026-12-13.md](audits/ADDON_GATING_AUDIT_2026-12-13.md). Migrations `20261231045_restock_every_plan.sql` and `20261231055_addons_keep_finishing.sql`; Home "Still open" card, Add-ons Stop warning, Console warnings, docs. Tests: finishing 35/35, plans 107/107, restock 52/52, permissions 38/38, type check clean, app tests 260 pass. Pushed to test 2026-12-13 together with `paystack-return` and `sale-payment-lock` (branch `ship-three-2026-12-13`).

1. Check the test run is green (Actions tab, Telegram) and the test database lists `20261231055`.
2. **You:** on Denso Test, a company without Buying: Inventory > a product > Adjust stock > Restock from supplier, pay Cash. Stock goes up, Cash goes down by the total.
3. **You:** on Denso Test, while a company has Buying, restock one item "Not paid yet", then move it to Starter in Console. A "Check this" note lists 1 unpaid supplier bill. Home shows **Still open** with the bill; **Pay** clears it and Cash goes down.
4. **You:** on that Starter company, make a sale to a customer with points: no new points; **Use points** at the till still works.
5. `npm run promote` when steps 2-4 are right.
## Back to Denso after Paystack, Refresh payment, payment colours (2026-12-13)

Branch `paystack-return`, pushed to test 2026-12-13 with the two other branches. Migration `20261231053_payment_return.sql`, edge functions `platform-pay`, `platform-webhook`, `payment-sweep`, the web app, new phone app (`PayPagePlugin.java`) and computer app (`focus_window`). Design `docs/superpowers/specs/2026-12-13-paystack-return-and-payment-colours-design.md`. Also fixes: an open card page was counted as "Not paid" seconds after it opened.

1. Merge `paystack-return` into the branch being shipped. `npm run lint` and `npm test` stay clean. Migration numbers 050-052 belong to `sale-payment-lock`; 053 can go first.
2. `npm run ship`. The run is green and the test database lists `20261231053`.
3. Check that the test app address is right: in the test SQL editor, `select app_url from platform_settings;` gives `https://app.interlockingblockbuilders.co.ke`. Opening `<that>/pay-return?to=desktop` shows "Go back to Denso".
4. **You:** on the Denso Test website, Business > Plan or Add-ons, pay by Card with a Paystack test card. The same tab goes to Paystack, comes back to the same screen, and says Payment received.
5. **You:** again, press Cancel on Paystack's page. It comes back and says Payment cancelled.
6. **You:** again, use a Paystack test card that is declined. Paystack stays open; open Denso by hand: it is waiting and shows the reason. Refresh payment and Cancel both work.
7. **You:** steps 4 and 5 on the Android phone (new Denso Test). Paystack opens over the app and the app comes back by itself. If a "Back to Denso" button shows, tap it: the app opens with the result.
8. **You:** steps 4 and 5 in the computer app. The browser opens, then the Denso window comes forward or its icon flashes, with the result.
9. **You:** on any of them, pay and close Denso before it finishes. Open it again: the result shows once.
10. `npm run promote` when 4-9 are right, then `bash scripts/check-live-grants.sh`, and check the live `app_url` is `https://app.denso.co.ke`.
## Sale payment proof and lock (2026-12-13)

Branch `sale-payment-lock` (worktree `../ISMS-sale-lock`), pushed to test 2026-12-13 with the two other branches; the review fix `20261231054_credit_sale_needs_proof.sql` (renumbered from 053, which `paystack-return` uses) is included. Migrations
`20261231050_payment_permissions.sql`, `20261231051_sale_code_proof.sql`, `20261231052_saved_sale_fixed.sql`, `20261231056_code_approvals_maintenance_guard.sql`;
edge functions `mpesa-payments`, `airtel-payments`, `card-payments`. Design:
`docs/superpowers/specs/2026-12-13-sale-payment-lock-design.md`.

1. Check the test run is green (Actions tab, Telegram) and the test database lists `20261231050`, `051`, `052`, `054` and `056` (056 adds the maintenance-window guard to code approvals). The functions `mpesa-payments`, `airtel-payments` and `card-payments` are deployed.
2. **You:** on Denso Test as a Cashier: the top bar has no **Prompt** button and Payment Prompts is not in the menu. As a Manager it is.
3. **You:** as a Cashier in POS, prompt a phone for an M-Pesa sale. While it waits, Hold, Empty the cart and the payment buttons do nothing. Reload the page: the sale comes back waiting. Pay on the phone: only **Complete sale** is left; press it twice: one sale in the Sales Log.
4. **You:** as a Cashier, type a made-up M-Pesa code and press Complete: it says "Ask a manager". Tap **Ask a manager to approve**: the manager's phone rings and shows an approval card. Approve: the till says "A manager approved". Save: the sale shows **Not confirmed** in the Sales Log.
5. **You:** in Sales Log, try to change a sale another way: there is none; Edit and Refund still work.
6. **You:** send KSh 1 to the live M-Pesa till and see it under Payments > Paid to the till. Without these confirmations the till can't check codes, so typed codes are kept without approval ("unverifiable").
7. `npm run promote`, then update every till (phone and computer apps): an older app can't ask a manager, so its cashiers can't save an M-Pesa sale whose money hasn't arrived.

## Email Automation tabs, small Logs and Settings tools (2026-12-13)

Sent to test on 2026-12-13 with branch `ship-finished-2026-12-13`, not live.

1. [x] `npm run ship`. (2026-12-13)
2. **You:** open Email > Automation: change one email in two tabs, press Save once, reload, both changes are kept. On a phone, Logs and Settings show small icon buttons.

## Saved-file sheet, receipt logo, buttons on the right (2026-12-13)

Sent to test on 2026-12-13 with branch `ship-finished-2026-12-13`, not live. App, computer app (Rust, tests pass), Android plugin `SavedFilesPlugin.java` (first compiled by the test build), edge functions `platform-pay`, `email-drain`, `email-admin` (PDF logo).

1. The test build's "Build Android" job is green: that is the Android part's first compile.
2. [x] `npm run ship`; it deploys the edge functions too. (2026-12-13)
3. **You:** on the phone, download a receipt in Business > Payments. The sheet says it is in Downloads; WhatsApp attaches the PDF.
4. **You:** on the computer app, download one. The sheet shows the full path; Show in folder selects the file.
5. **You:** open the PDF: the Denso logo is top left.
6. Look at Business > Plan: Renew, Change plan, Remove card (no wrap) and Start another company are on the right.
7. [x] User guide section 1.5 and the PDFs. (2026-12-13)

## Compose emails to workers and company owners, template buttons, unread counts (2026-12-13)

Sent to test on 2026-12-13 with branch `ship-finished-2026-12-13`, not live. Built on branch `compose-email`. Migration `20261231046_compose_email.sql`, edge functions `email-drain` and `email-admin`, app. Design `docs/superpowers/specs/2026-12-13-compose-email-design.md`.

1. [x] Merged. The migration was renumbered from 043 to 046, because the idle sign-out has 043. (2026-12-13)
2. [x] `npm run ship`; it applies the migration and deploys both functions. (2026-12-13)
3. **You:** on Denso Test, Email > Templates > open one: the buttons sit in one row on top. Email > Inbox: open an unread email; the number on Inbox and on the menu goes down.
4. **You:** Email > Compose > New email: write to one worker with First name in it, add a picture, press Send me a test, then Send. It arrives with the right name and the picture; answer it, and the answer shows in Email > Inbox (Team).
5. **You:** Console > Email > Compose: send one to a single company. It arrives from the platform.
6. Compose > set one for five minutes later. It moves to Sent by itself and arrives.
7. **You:** once on a paid email plan or Amazon SES, remove the daily limit: `update platform_settings set email_broadcast_daily_cap = null;`.
8. Promote with the next release: `npm run promote`, then `bash scripts/check-live-grants.sh` says no problems.
9. Take a picture of the Compose screen for the user guide (`documentation/tools/capture_screens.mjs`), then rebuild the PDFs.

## Guest checkout, order tracking and confirm before paying (2026-12-13)

Sent to test on 2026-12-13 with branch `ship-finished-2026-12-13`, not live. Branch `idle-signout-guest-checkout`. Migration `20261231044_guest_orders_tracking.sql`, edge functions `shop-auth`, `customer-checkout`, `card-payments`, `email-drain`, shop website and app. Design `docs/superpowers/specs/2026-12-13-idle-signout-and-pay-confirm-design.md`. Anonymous sign-ins stay **off**.

1. [ ] The test build applies the database change. Then `bash scripts/check-live-grants.sh`. The check passes.
2. [x] Ship to test (`npm run ship`): database, functions and website together. (2026-12-13)
3. [ ] On the test shop, signed out: check out as a guest with a name and phone only, choose Pickup, place the order. The status link shows; Copy link opens it in a private window without sign-in. `/track` finds it by order number and phone.
4. [ ] **You:** pay a guest order and an account order with M-Pesa. The account order asks for Google or password if signed in over a minute ago, then sends the prompt; the guest is not asked. Try a card too.
5. [ ] Place a guest order with an email: the order email has the status link and the guest note.
6. [ ] Make an account on the same device: the guest order appears under My orders.
7. [ ] In the app, Online orders: search by the phone number; Copy status link works.
8. [ ] Check the nightly guest clean-up is scheduled on test: `SELECT jobname, schedule FROM cron.job WHERE jobname = 'guest-login-cleanup';` returns one row (`50 2 * * *`).
9. [ ] Confirm with a different Google account on the Pay sheet: "That's a different account" and no new shopper appears in Customers.
10. [ ] **You:** read the changed Privacy Policy (`PRIVACY.md`, version 1.3) and the shop privacy and terms pages.
11. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Signed out after 12 hours unused (2026-12-13)

Sent to test on 2026-12-13 with branch `ship-finished-2026-12-13`, not live. Branch `idle-signout-guest-checkout`. Migration `20261231043_idle_sessions.sql`, edge functions that use `shared/cors.ts`, app. Design `docs/superpowers/specs/2026-12-13-idle-signout-and-pay-confirm-design.md`.

1. [ ] The test build applies the database change. Then `bash scripts/check-live-grants.sh`. The check passes.
2. [ ] Shipped to test on 2026-12-13, edge functions too. Sign in on the test app and tap around.
3. [ ] In the test project's SQL editor run `UPDATE public.staff_sessions SET last_active_at = now() - interval '13 hours';`, then press anything that loads data. The app signs out. (The "after 12 hours unused" message shows when the device itself was idle that long.)
4. [ ] **You:** leave a phone signed in overnight (more than 12 hours) and open it: the sign-in screen says "Signed out after 12 hours unused."
5. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Business screen in tabs and clear billing (2026-12-13)

Built on branch `business-tabs`, sent to test with `ship-all-2026-12-13`, not live. Migration `20261231042_clear_billing.sql`, edge functions `platform-pay` (new action `receipt`), `email-drain`, `email-admin` (email templates), app. Design `docs/superpowers/specs/2026-12-13-business-screen-billing-design.md`.

1. [x] Merged with the shortened texts and the Audit Log fix on branch `ship-all-2026-12-13`; the migration was renumbered from 040 to 042 because test already had 041. (2026-12-13)
2. [x] On test: run 49039168809 green, `e506e7f`. (2026-12-13)
3. **You:** on Denso Test, as a company owner, open Business. Overview, Plan, Add-ons, Payments, Settings and Support show, and the figures match the plan.
4. **You:** Add-ons > Not in your plan: tick two, Pay (Paystack test number). Both switch on, and the due date does not move.
5. **You:** Payments: open that payment, check From and To, and press Download receipt. Do it on the phone and on the computer. The PDF matches the emailed one.
6. **You:** Plan: Renew is closed and shows the day it opens. In the test SQL editor run `update tenant_subscriptions set current_period_end = now() + interval '5 days' where tenant_id = '<that company>';`, reopen Business, press Renew, untick one add-on and pay. Payments shows the new dates, and Add-ons says when the unticked one stops.
7. Before promoting, list who this affects on live (the owner decided 2026-12-13 that modules approved through "Request modules" are paid for from the next bill; the migration does it): `select t.name, array_agg(distinct r.module_key) from module_requests r join tenants t on t.id = r.tenant_id join tenant_subscriptions s on s.tenant_id = t.id where r.status = 'approved' and s.custom_limits->'modules' ? r.module_key group by 1;`. **You:** tell those companies. After promoting, the modules show under their Add-ons and on their next bill.
8. Promote with the rest of 1.27.0: `npm run promote`, then `bash scripts/check-live-grants.sh` for live.
9. Take a new picture of the Business screen for the guides (`documentation/tools/capture_screens.mjs`), then rebuild the PDFs.

## 1.27.0 held back from live; live has no working backup (2026-12-12)

**Update 2026-12-14:** Denso 1.27.0 is live (`e27f129`, run 49227784443): migrations 034-056 applied, every edge function deployed, apps published, web deployed. Live still has no working backup: step 2 is still open.

`npm run promote` of `946d430` stopped at the live database step (run 48997052991): `scripts/ship-db-guard.mjs` blocks `20261231038_paystack_mpesa.sql` for `DELETE FROM pg_temp.payout_rows;`, which only empties a temporary list. Nothing was applied, deployed or published; live is on 1.26.1. GitHub's `main` branch did move to `946d430`. Owner's choice: stay on 1.26.1 and try it on Denso Test first. The guard is skipped on test, so check with `SUPABASE_TARGET=live node scripts/ship-db-guard.mjs <files>` before promoting.

1. **You:** do the Denso Test steps of the items below (Paystack, renewals, password, theme button).
2. **You:** give the live backup job its settings: `SUPABASE_DB_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` in the `denso-backup-runner` repository (environment `live`), and `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY` in the `denso` repository. Save each in `~/denso-secrets/live/` too. Steps: [BACKUP_AND_RESTORE_RUNBOOK.md](BACKUP_AND_RESTORE_RUNBOOK.md). Then `bash scripts/db-backup.sh now` ends green, and the "Backup second copy" workflow too.
3. [x] Owner approved 2026-12-14 a different fix: `scripts/lib/destructive-sql.mjs` treats `pg_temp.` tables like `_` temp tables, and real deletes are still blocked. (2026-12-14)
4. [x] `npm run ship`, wait for green, then `npm run promote` and type `live`. The run is green and Denso 1.27.0 is published. (2026-12-14)
5. [x] `bash scripts/check-live-grants.sh` says no problems. (2026-12-14)

## Audit Log that says something (2026-12-13)

The log was almost only "Staff changed": migration `20261231028` started logging the `employees` table, so every open app's "I'm online" beat (every 2 minutes) became an entry and pushed real changes out of the 500 the screen loads. Fixed in `20261231041_audit_log_clear.sql` and `src/services/operations.ts`: beats and side effects are not logged (old ones are left out of the list), entries show the details in words, expenses and role permissions are logged, PINs are never written. Branch `audit-log-clear`, on test, not live.

1. [x] On test: run 49036186056 green, migration applied, "access rules: no problems". (2026-12-13)
2. [x] The billing migration was renumbered to `20261231042_clear_billing.sql`. (2026-12-13)
3. **You:** on Denso Test, change a product's price, add an expense, change what a Cashier can do on Roles, then open Audit Log. Each is there with its details, and no "Staff changed" lines from being online.
4. **You:** after this is live, ask staff who changed their PIN since version 1.24 to change it again. The old entries hold those PINs (the app doesn't show them; the log can't be edited).
5. Live: goes with the next `npm run promote`.

## Paystack for businesses: M-Pesa and Airtel prompts, link and QR, fees, payouts, setup guide (2026-12-12)

Built on branch `paystack-momo` (cut from `subscription-renewals`), merged, on test, not live. Migrations `20261231038_paystack_mpesa.sql` and `20261231039_platform_pay_ways.sql`; edge functions `mpesa-payments`, `airtel-payments`, `customer-checkout`, `card-payments`, `card-webhook`, `payment-sweep`, `platform-pay`; app and website screens. Design `docs/superpowers/specs/2026-12-12-paystack-mpesa-and-setup-design.md`. Paystack itself was never called: every check here used a pretend Paystack.

1. ~~Done 2026-12-12~~ Merge `paystack-momo`, then ship to test: `npm run ship`, then `bash scripts/check-live-grants.sh` for test. CI should be green and no grants missing. (Denso Test 1.27.0-238)
2. In the test SQL editor: `select jobname, schedule from cron.job where jobname ilike '%paystack%';`. One row, `30 4 * * *`.
3. **You:** on Denso Test, pick a branch without Daraja keys. Settings > Paystack: follow the six steps with Paystack's **test** secret key (save the key in `~/denso-secrets/test/` too) and paste the address into Test Webhook URL. It should say Connected (test), and Payment updates "Waiting for the first one".
4. **You:** pay one website order and one till sale by M-Pesa, one by Airtel, one by card, and one by **Pay with a link** (Paystack's test page lists the test numbers and cards). Each sale should be saved with the right method.
5. Check Settings > Paystack: Payment updates says "Working, last ...". Payments: the **Paystack (not paid out yet)** balance went up by the amounts less the fees. Finance: "Payment fees" shows under spending.
6. After Paystack's next test payout: Payments > Card payments lists it under **Paid out by Paystack**, and the Paystack balance went down and Bank up by the same sum.
7. **You:** Console > Money > Platform books > Ways to pay: switch Card off. A company's checkout no longer shows Card. Switch it on again.
8. **You:** ask Paystack support: do M-Pesa and Airtel Money need switching on for each business account, and is tax added to the fees?
9. Promote: `npm run promote`, then `bash scripts/check-live-grants.sh` for live.
10. **You:** on live, connect one branch with the live key and make one small real M-Pesa sale before telling shops about it.

## Subscription renewals: saved card, auto-renew, cancel, booked smaller plans (2026-12-12)

Built, on test, not live. Migration `20261231037_subscription_renewals.sql`, edge functions `platform-pay` (new `renew.ts`), `platform-webhook`, `payment-sweep` (shares `settle.ts`), email templates. Spec `docs/superpowers/specs/2026-12-12-subscription-renewals-design.md`.

1. ~~Done 2026-12-12~~ Commit (owner's say-so), then ship to test: `npm run ship`. CI pushes the migration and functions; then `bash scripts/check-live-grants.sh` for test. It should report no missing grants. (Denso Test 1.27.0-238)
2. Check the job is scheduled on test: `select jobname, schedule from cron.job where jobname = 'subscription-renewals';` in the SQL editor. One row, `0 5 * * *`.
3. **You:** on Denso Test, as a company owner on a monthly plan, Plan > Pay now > card, leave **Renew automatically with this card** ticked, pay with Paystack's test card 4084 0840 8408 4081. The plan card should then show "Visa ending 4081" and **Renew automatically** on.
4. In the test SQL editor: `update tenant_subscriptions set current_period_end = now() where tenant_id = '<that company>'; select public.run_subscription_renewals();`. Within a minute the paid-up date should move one month, and a "Paid online" email reach the platform admins.
5. **You:** repeat step 3 with Paystack's failing test card (see Paystack test cards, "declined"), then step 4. A "We couldn't charge your card (1 of 4)" email with **Pay now** should arrive, and the console Companies filter **Card failed** should list the company.
6. **You:** on the plan card, Change plan > remove an add-on > **Book the change**. The card should show the booked plan with **Undo** and a lower next bill; then **Cancel subscription** shows "Cancelled: you can use it until ...".
7. Promote to live after the test passes (`npm run promote`), then `bash scripts/check-live-grants.sh` for live.

## Theme button in the top bar on computers (2026-12-12)

Built, on test, not live. App code only. Types and unit tests pass; not looked at in a browser yet.

1. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green. (Denso Test 1.27.0-238)
2. On Denso Test on a laptop: the moon/sun button is in the top bar beside reload, switches the theme, and is gone from the side menu. On a phone it is still at the top of **More**, not in the top bar.
3. Promote: `npm run promote`.

## Password typed twice when making an account (2026-12-12)

Built, on test, not live. Staff app (New account, and Join a business > I'm new here), website sign-up, and website guest checkout with "Save my details". App and website code only, no migration or function.

1. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green. (Denso Test 1.27.0-238)
2. On Denso Test, New account: type two different passwords. The second box says "Not the same as above." and **Create account** is refused; with the same password twice, the 6-digit code is emailed.
3. On the test website, Account > Create an account, and checkout as a guest with **Save my details for next time**: both show "Type your password again" and refuse a different one.
4. Promote: `npm run promote`. The live sign-up shows the second box.

## Admin console: pages with tabs, search all, one reload (2026-12-12)

Built, on test, not live. App code only, no migration or function. Checked in a headless browser with fake server data, not on a real phone.

1. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green. (Denso Test 1.27.0-235)
2. **You:** on a Denso Test phone, open the console: the bar has Home, Approvals, Companies, Money, More; scroll **About this app** and the bar hides; pull down and "Up to date" shows; the magnifier finds a company by name.
3. On a laptop: the top bar reload button and F5 show "Up to date"; Ctrl+K opens Search all.
4. Promote: `npm run promote`. Live console shows the same.

## Notification tones and screen, platform admin invitations, clean reply addresses (2026-12-12)

Built, on test, not live. Migrations `20261231035_platform_admin_owner_invites.sql` and `20261231036_email_clean_addresses.sql`; edge functions `send-fcm` and `email-drain` (shared email templates) changed; six tones instead of twelve.

1. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green, apply `20261231035` and `20261231036`, and deploy `send-fcm` and `email-drain`. (Denso Test 1.27.0-235)
2. On test, Console > Platform admins: invite a second email address. The invitation email arrives; signing in with it shows **Accept** and **Decline**. After Accept, that person sees no Invite or Remove buttons until the owner switches on **Can invite and remove admins**.
3. **You:** on a Denso Test Android phone: Notifications > More options > Notification tone, pick **Marimba**, close the app, then cause a notification. It should play Marimba. Phone settings > Apps > Denso Test > Notifications lists "Notifications (Marimba)".
4. **You:** on the phone, open a long notification: the text scrolls and the buttons stay above the bottom bar.
5. On a test company with the Business email add-on: Email > Mailboxes shows `orders.<name>@<domain>` with no code; reply to a conversation and check the reply-to of the email received.
6. Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`. Check on live that Console > Platform admins shows **Owner** beside your own name; if it shows beside someone else, say so before anyone is removed.
7. **You:** retake the Notifications screenshot (`documentation/current/images/screens/notifications.jpg` shows the old screen).

## Settings in one place (2026-12-12)

Built, merged into `backup-maintenance-export`, on test, not yet checked there. Settings is four groups (Payments & connections, Documents, Online selling, Data) from one list, `src/features/settings/sections.ts`. M-Pesa (Daraja), Airtel Money, Paystack, KRA eTIMS, Canva and Selling online setup moved in; Payments loses its M-Pesa and Airtel tabs (Cards is now "Card payments"); Receipts loses its KRA tab; Online orders loses "Selling online". Notifications, device permissions, tour and sign out are on Profile. The Settings tab shows only for roles that can change at least one section (Cashier and Rider: none). Design: `docs/superpowers/specs/2026-12-12-settings-one-place-design.md`. No migration, no edge function. Checked here: `npx tsc --noEmit`, `npm run test` (6 new Settings tests). Not checked in a browser (no browser tool in that session).

1. ~~Done 2026-12-12~~ Merge `settings-one-place` into the working branch: `git merge settings-one-place`. `src/features/NotificationsView.tsx` may conflict with the notifications work: keep both, and keep the "Notification settings" button opening Profile.
2. ~~Done 2026-12-12~~ `npx tsc --noEmit` and `npm run test` after the merge: both should pass (221 tests).
3. ~~Done 2026-12-12~~ Ship to test: `npm run ship`. The CI run should be green. (Denso Test 1.27.0-235)
4. **You:** on Denso Test as Owner: Settings shows the four groups; Settings → M-Pesa (Daraja) shows the keys and till; switching branch reloads it. Payments shows Payments, Card payments and Expenses only. Payment Prompts' "Open payment settings" opens Settings → M-Pesa.
5. **You:** on a phone (or a narrow window), search "receipts": Settings → Receipts & printing opens directly, not the list. Receipts' "Connect in Settings", Studio's "Connect Canva in Settings" and Online orders' "Settings" each open their section.
6. **You:** sign in as a Manager: Settings shows Receipts & printing and Invoices (and Canva under Payments & connections with the online store plan). As a Cashier: no Settings tab, and Profile shows Notifications and Device permissions. Payments → Payments shows "M-Pesa setup" and "Airtel Money setup" links for the owner.
7. Older open steps in this file that say "Business > Payments > M-Pesa", "Payments → Airtel Money" or "Receipts & printing > KRA" mean Settings → M-Pesa (Daraja), Settings → Airtel Money and Settings → KRA eTIMS once this is shipped.
8. Promote: `npm run promote`.
9. Docs updated in this change (Markdown + PDFs): `documentation/current/01`, `02`, `03`, generated screens (the generator now reads Settings' permissions from `sections.ts`); `documentation/public/02`, reference screens.

## Continue with Google in the staff app; a taken phone stops a sign-up (2026-12-12)

Built, on test, not live. Staff can sign up and sign in with Google on the web app, Android and desktop (login only). Rules: [adr/0001-google-sign-in-staff-app.md](adr/0001-google-sign-in-staff-app.md); setup: [operations/google-sign-in.md](operations/google-sign-in.md) "staff app". Also: a staff sign-up whose phone another account has is refused with "This phone number is already used by another account." and nothing is saved (before, the phone was quietly dropped). Migration `20261231034_staff_google_sign_in.sql`; new edge function `staff-auth`; `auth-otp` changed (action `phone_check`); new Android plugin (`GoogleSignInPlugin.java`, Credential Manager libraries); new desktop commands (`google_loopback.rs`); CSP in `public/_headers` allows `accounts.google.com/gsi`. Checked here: `deno test supabase/tests/functions/staff_auth_test.ts` (9 pass) and `shop_auth_test.ts` (still pass), `bash supabase/tests/otp/staff_google_test.sh` on the local test DB (27 pass), `npx tsc --noEmit`, `npm test` (211 pass), `cargo test google_loopback` (3 pass). The Android plugin has not been compiled yet: the CI build in step 4 is its first compile. Not tried against real Google yet.

1. **You:** Google Cloud, **test** project first: add the test app's address to the Web client's Authorised JavaScript origins; create an Android client for `com.kaykays.app.test` with the release key's SHA-1; create a "Desktop app" client and fill in `~/denso-secrets/test/google-desktop-client.txt`. (Desktop client done 2026-12-12; the origin and Android client are not confirmed.) Steps: operations/google-sign-in.md, "Setting it up".
2. [x] Done 2026-12-12 (Google accepts the ID and secret as a pair; both are on the test project). Set the test function secrets from that file: `npx supabase secrets set GOOGLE_DESKTOP_CLIENT_ID=... GOOGLE_DESKTOP_CLIENT_SECRET=... --project-ref alydvbkyxylthxmwsibe` (`GOOGLE_CLIENT_ID` is already set for the website). `npx supabase secrets list --project-ref alydvbkyxylthxmwsibe` should show all three.
3. [x] Done 2026-12-12. GitHub → Settings → Variables: `TEST_VITE_GOOGLE_DESKTOP_CLIENT_ID` (and check `TEST_VITE_GOOGLE_CLIENT_ID` is there). Without them the button stays hidden.
4. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green and apply `20261231034`, deploy `staff-auth` and `auth-otp`. (Denso Test 1.27.0-235)
5. On the test web app: Continue with Google with an account that has no Denso login. **Add your phone** should appear; a phone another account has should say "This phone number is already used by another account."; a new one goes on to the start screen. Sign out and in again with Google: same account, no phone step.
6. On test, New account with email and a phone another account has: the same message, and `SELECT count(*) FROM auth.users WHERE email = '<that email>';` should be 0.
7. **You:** on the Denso Test Android app: Continue with Google opens the phone's account sheet and signs in. If it says "Google sign-in failed", the Android client's package or SHA-1 doesn't match.
8. **You:** on the Denso Test desktop app: the browser opens Google; after choosing the account the tab says "You can close this tab" and the app is signed in. Pressing **Cancel** instead brings the button back.
9. **You:** repeat step 1 for **live** (origin `https://app.denso.co.ke`, Android `com.kaykays.app` with the release SHA-1 and the Play signing SHA-1 if the app is on Play, a live Desktop client into `~/denso-secrets/live/google-desktop-client.txt`); set the live secrets with `--project-ref eotlehntswllsvzhtioy`; add GitHub variable `VITE_GOOGLE_DESKTOP_CLIENT_ID`.
10. Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`. Then step 5 on app.denso.co.ke.
11. **You:** `bash ~/denso-secrets/save-locked-copy.sh` and put the new `~/denso-secrets-<date>.tar.age` on Google Drive or email.
12. Docs updated in this change (Markdown + PDFs): `documentation/current/01`, `03`, `04`, generated edge functions; `documentation/public/04`, `06`. Those files also hold another session's unfinished screenshot work (item 7 under "Payments show a cancel at once"): commit them together.

## Test payments only on Denso Test (2026-12-12)

Test-only features are hidden in the live app and refused by the server on live, and keep working on test: M-Pesa sandbox keys and **Send a test payment** (`test_till`), Airtel staging keys, Paystack `sk_test_` keys (shop cards and plan payments), KRA eTIMS sandbox. One check decides: `supabase/functions/shared/system.ts` (server) and `src/config/system.ts` (app), test = project `alydvbkyxylthxmwsibe` or local, everything else = live. Edge functions changed: `mpesa-payments`, `till-callback`, `customer-checkout` (daraja.ts), `ussd` and `payment-sweep` (share daraja.ts), `airtel-payments`, `airtel-callback` (shares settle.ts), `card-payments`, `card-webhook`, `platform-pay`, `platform-webhook`, `kra-etims`. No migration.

1. ~~Done 2026-12-12~~ Ship to test: commit, then `npm run ship`. The CI run should be green and deploy the functions. (Denso Test 1.27.0-235)
2. On Denso Test, open Business > Payments > M-Pesa: the Environment choice (Sandbox/Production) and **Send a test payment** should still be there. Send one: it should arrive in Unclaimed Payments as before.
3. Promote: `npm run promote`, then `bash scripts/check-live-grants.sh`.
4. On live, open Business > Payments > M-Pesa and Airtel Money and Settings > Receipts & printing > KRA: there should be no Sandbox/Test (staging)/KRA test system choice and no **Send a test payment**. The Paystack key box should say `sk_live_…` only.
5. On live, run in the SQL editor: `SELECT 'mpesa' AS what, business_id FROM mpesa_payment_secrets WHERE environment <> 'production' UNION ALL SELECT 'airtel', business_id FROM airtel_payment_settings WHERE environment <> 'production' UNION ALL SELECT 'card', business_id FROM card_payment_settings WHERE environment = 'test' UNION ALL SELECT 'kra', business_id FROM kra_etims_settings WHERE environment <> 'production';` No rows is right. Any row is a company with test keys saved on live: they now count as not connected, so that company must enter its real keys (or disconnect them).
6. Plan payments on live now say "Online payment isn't set up yet" until live holds an `sk_live_` key. **You:** do the steps in "Paystack: test key on test, live key on live" below. Then a plan payment on live should open the real Paystack checkout.

## Payments show a cancel at once; unpaid companies deleted after 7 days (2026-12-11)

Found: a cancelled Paystack M-Pesa prompt (or a closed card page) kept "Check your phone" on the checkout for 15 minutes, because Paystack calls the webhook only when money arrives and `run_payment_sweep` never woke for platform payments. Fixed: the checkout asks Paystack every 5 s (M-Pesa) / 10 s (card) and on return to the tab, shows Paystack's reason, and has **I have paid** (green) and **Cancel** (red) side by side; the sweep wakes for platform payments; `failed_at` + `failure_reason` recorded (`20261231032`). Shop M-Pesa: a status-query "cancelled by user" (1032) or "unreachable" (1037) settles at once instead of after 3 minutes; the till asks Safaricom from 25 s. Unpaid companies: deleted after day 7 (was 30), emails day 2, 5, 7, never a company that started on a trial (`20261231033`). Edge functions changed: `platform-pay`, `platform-webhook`, `payment-sweep`, `mpesa-payments`, `customer-checkout` (shares settle.ts), and the email template for `unpaid_company_deleted`.

Order matters: the migrations before the functions (the functions send `p_reason`, which the old `platform_attempt_failed` does not take). The CI pipeline applies migrations before it deploys functions.

1. [x] 2026-12-11 Shipped to test as test-v1.26.1-233 (run 48850863233 green, test DB + functions deployed).
2. On Denso Test, start a plan payment by M-Pesa and press Cancel on the phone. The checkout should go back to the ways to pay within about 5 s, saying it was cancelled. Then try again and press the red **Cancel** on screen: it goes back the same way.
3. [x] 2026-12-11 Promoted as v1.26.1 (run 48853064657 green; 20261231032 + 033 applied on live, functions deployed); `check-live-grants.sh`: no problems.
4. On live, run `SELECT failed_at, failure_reason FROM platform_checkouts WHERE status = 'failed' ORDER BY created_at DESC LIMIT 5;` after a cancelled payment. `failed_at` should be within seconds of the cancel.
5. Note: the first night after `20261231033` is live, unpaid companies already older than 7 days are deleted (they get the deleted email, not a last-day one).
6. Not covered: a shop M-Pesa prompt on the test project from 2026-12-09 14:25 is still Pending. Check that the `payment-sweep` cron job runs on test (`SELECT * FROM cron.job_run_details WHERE command LIKE '%payment_sweep%' ORDER BY start_time DESC LIMIT 5;`) and that Vault holds `project_url` and `service_role_key`.
7. The PDFs of `documentation/current/01`, `03` and `documentation/public/06` were rebuilt but not committed, because those Markdown files also hold another session's unfinished screenshot work. Rebuild and commit them with that work.

## Paystack: test key on test, live key on live (2026-12-11)

Checked with `npm run check:envs`: **test** holds `sk_test_` (right). **Live** also holds the same `sk_test_` key, so subscription payments on the live app are not real money. `PAYSTACK_LIVE_SECRET_KEY` and `PAYSTACK_LIVE_PUBLIC_KEY` are empty in `.env` and `~/denso-secrets/live/app.env`, so the live key does not exist on this computer yet. No code change is needed: `platform-pay`, `platform-webhook` and `payment-sweep` read `PLATFORM_PAYSTACK_SECRET_KEY` from whichever project they run on.

1. **You:** in the Paystack dashboard, switch the business to Live (finish business verification and the settlement account if it asks), then Settings > API Keys & Webhooks: copy the live secret and public keys.
2. **You:** on that same page set the **Live Webhook URL** to `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/platform-webhook` (the Test Webhook URL stays `https://alydvbkyxylthxmwsibe.supabase.co/functions/v1/platform-webhook`).
3. **You:** write the two live keys into `~/denso-secrets/live/app.env` as `PAYSTACK_LIVE_SECRET_KEY=` and `PAYSTACK_LIVE_PUBLIC_KEY=` (and the same two lines in `.env`). Do not paste them in chat.
4. Put the live secret on the live project only: `npx supabase secrets set PLATFORM_PAYSTACK_SECRET_KEY=<live secret> --project-ref eotlehntswllsvzhtioy` (with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`). Claude can do this once step 3 is done.
5. Run `npm run check:envs`. It should print `live ... Paystack=live` and no longer say the key is the same on both.
6. On the live app, pay a small plan or add-on with a real M-Pesa number. The Console payments list should show it paid, and the company's paid-up date should move. Refund it from the Paystack dashboard if it was only a test.
7. `bash ~/denso-secrets/save-locked-copy.sh`, then put the new `~/denso-secrets-<date>.tar.age` on Google Drive or email.

Update 2026-12-11: live secret set (step 4 done, `check:envs` says `live Paystack=live`, `test Paystack=test`). Apple Pay domain file from Paystack added (uncommitted, not deployed): `public/.well-known/apple-developer-merchantid-domain-association` (app) and `website/public/.well-known/...` (website); `website/worker/hosts.ts` now serves `/.well-known/` as a file (the extensionless name was otherwise a 404 or storefront page).

8. [x] 2026-12-11 Shipped (test-v1.26.0-231, run green) and promoted as v1.26.0 (run 48836994733 green; migrations 20261231030 + 031 applied on live; `check-live-grants.sh`: no problems). This also put the business email add-ons and fair rate limits live.
9. [x] 2026-12-11 Both live addresses and both test addresses return the file. Was: check each address in a browser or `curl`: `https://app.denso.co.ke/.well-known/apple-developer-merchantid-domain-association` and `https://denso.co.ke/.well-known/apple-developer-merchantid-domain-association` should show `{"version":1,"pspId":"4BE8...`.
10. **You:** in Paystack > Settings > Apple Pay, add the domain you chose (`app.denso.co.ke` or `denso.co.ke`) and press Verify.

## Demo shop and video ads (2026-12-11)

Demo shop "Mama Njeri Mini Mart" on **test only**, made by `scripts/seed-demo-shop.mjs` through the app's own functions (login in `~/denso-secrets/test/demo-shop-login.txt`): 14 products with CC0 photos, 8 customers, 62 sales, a credit sale per weekly/monthly customer, website `mama-njeri` published. Books checked: 119 entries, debits = credits, no posting errors; M-Pesa balance = M-Pesa sales, Cash = cash sales + debt payment. Ads, screenshots, voiceover (edge-tts, en-US-AndrewNeural) and Remotion project are outside this repo in `~/Projects/denso-ads/`. The test platform's emergency maintenance window (opened 2026-12-10 for "Can't register new account") was overdue and was ended by setting `ended_at`; its "ended" notice was not sent. `scripts/seed-demo-shop.mjs` is uncommitted.

1. [ ] **You:** the saved test `DATABASE_URL` password no longer works (password authentication failed). Copy the current one from the test project's Database settings into `~/denso-secrets/test/app.env`, then `bash ~/denso-secrets/save-locked-copy.sh` and put the new `.tar.age` off the computer.
2. [ ] **You:** decide the ad's web address. The test platform domain is `interlockingblockbuilders.co.ke`; the ads say "denso.co.ke". If live uses another domain, change `url`/`cta` in `~/Projects/denso-ads/video-studio/src/timeline.json` and `stills.json` and re-render (`npm run render:vertical`, `npm run render:landscape`, `npx remotion still ...`).
3. [ ] **You:** keep the free trial on in the Console (`trial_enabled`) while the ads run, or the "Try it free" line is untrue.
4. [ ] **You:** before a paid campaign, make the final voice with Azure Speech (same voice, `en-US-AndrewNeural`): free tier, key in `~/denso-secrets/shared/azure-speech.txt`. edge-tts output is unofficial and its commercial use is unclear.
5. [ ] Gap under the money rules: there is no record for the owner putting money into the business (capital). The demo shop's opening stock is therefore owed to the supplier ("Nyeri Wholesalers", 14 unpaid bills). Decide whether to add an owner-capital record type (`acc_post_source` source type + `money_assets`).

## Fair rate limits, no false "offline", unconfirmed sign-ups removed (2026-12-11)

Investigation and design: [RATE_LIMITS.md](RATE_LIMITS.md). Limits are now per email or per network, never one bucket for the whole app; each refusal says which limit and how long. The offline check re-checks before blocking. Sign-ups never confirmed are removed after 7 days. Migration `20261231031_fair_rate_limits.sql`. Tests: `fair_limits_test.sh` 15 and `otp_atomic_test.sh` 19 on the local test DB, `deno test shared/cors_test.ts` 6, `npm test` 210, `tsc` clean. Uncommitted, not on test or live, not tried on a device.

1. [x] 2026-12-11 Checked live: "Confirm email" was ON and Supabase's own mailer allowed 2 emails an hour for the whole project (`rate_limit_email_sent: 2`), per-IP sign-in/sign-up 30. **Confirmed cause of whole-app "too many" on sign-up.** Test had the same settings.
2. [x] 2026-12-11 `--apply` on live and test: `mailer_autoconfirm: True`, `rate_limit_otp: 150`, `rate_limit_verify: 150`. Already in effect on live.
3. [x] 2026-12-11 `fair_limits_test.sh` 15 passed; shipped to test as 064e5b5 (run 48736941336, attempt 5: database, functions, release test-v1.26.0-230, test web app and website all succeeded). On the way: `RELEASE_TOKEN` had expired (owner renewed it 2026-12-11), one GitHub runner port clash, one Cloudflare version-switch hiccup (job re-run).
4. [x] 2026-12-11 On test, `delivered@resend.dev`: codes sent until 6 in the hour, then HTTP 429 "You've asked for 6 codes for this email in the last hour ... ask for another in 27 minutes", counting down on each try, no email sent.
5. [x] 2026-12-11 On test, `rate_limits` keys are per real network (`otp:send:ip:196.98.220.11`), none `unknown`. `security_events` had no rows: refusals from the send limits (peek) are not written there, only counted limits are.
6. [x] 2026-12-11 On test, `cron.job` shows `unverified-signup-cleanup` at `40 2 * * *`.
7. [ ] **You:** on a phone with slow mobile data, open sign-in and sign up a new email. No "You're offline" should appear while data works.
8. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh` (with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`) says no problems.

## Business email add-ons: your-name@denso.co.ke and mail on your own domain (2026-12-10)

Two add-ons (modules `business_email` and `own_domain_email`, permissions `email.manage_address` and `email.manage_domain`). Spec `docs/superpowers/specs/2026-12-10-business-email-addons-design.md`, plan `docs/superpowers/plans/2026-12-10-business-email-addons.md`. Built: migration `20261231030_business_email_addons.sql` (handles, receiving routing, receiving status), `fn_email_inbox_receive` tries business addresses first, Reply-To uses the clean address, `website-domain` action `receiving_check`, two cards in Email > Settings. Tests on a local test database: `business_handles_test.sh` 27, `business_receiving_test.sh` 27, `business_domain_test.sh` 13, `inbound_domains_test.sh` 22, `email_inbox_test.sh` 71, `business_from_test.ts` 4, `receiving_check_test.ts` 4, `npm test` 210, `tsc` clean. **Not tried against Resend, a real domain or a real device.** The add-ons have no price yet. Uncommitted, not on test or live.

1. Apply the database change: `npx supabase db push` (or `bash scripts/db-push.sh`), then `bash scripts/check-live-grants.sh`.
2. Deploy the functions: `npx supabase functions deploy website-domain` and `npx supabase functions deploy email-drain`.
3. **You:** in the Resend account of each environment (test first), switch on receiving and copy the MX value Resend shows. Set it as the secret `RESEND_INBOUND_MX` on that environment's Supabase project (`npx supabase secrets set RESEND_INBOUND_MX=<value>`). Without it the Check button says email on your own domain isn't switched on.
4. **You (live only):** set up receiving on denso.co.ke: the MX record, the `email.received` webhook and the secret `RESEND_WEBHOOK_SECRET` (see the email inbox steps lower on this page), and fill the receiving domain in Console > Email > Mailboxes. Until then mail to a business address is lost at the door.
5. **You:** in Console > Pricing maths, set a percentage for "Business email address" and "Email on your own domain". Check what one extra Resend domain costs first: each own domain uses a slot (10 on Pro, 1,000 on Scale).
6. On the test app, give a test company the Business email add-on, open Email > Settings, choose a name. The card should show `name@<test domain>`. Send a mail to it from your phone: it should appear in Email > Inbox under Support, and `orders.name@...` under Orders.
7. On the test app, give a company the own web address and own-domain email add-ons, add its email domain, press Check. A domain with Gmail or Workspace mail should show a warning naming it. After adding the MX record at your domain company, Check should turn to Receiving, and mail to `support@yourdomain` should arrive in the inbox.
8. Run `supabase/tests/permissions/permissions_test.sh` and `supabase/tests/email/email_system_test.sh` on a fresh `rebuild.sh` database. Both should pass (the email system test showed unrelated bounce failures on a reused database).

## Database backups for live AND test, failure emails (2026-12-06, updated 2026-12-10)

Design and every command: [BACKUP_AND_RESTORE_RUNBOOK.md](BACKUP_AND_RESTORE_RUNBOOK.md) (section 0 = live and test). Built: the runner (`backup-runner/`, goes in a public repo), the hourly Worker (`workers/backup-trigger/`, now starts live and test), migrations `20261231010` (backup records, Console > Backups; already on test and live) and `20261231029` (a failed backup or "no backup for 2 h" emails every platform admin, naming Live or Test; not on test or live), `scripts/db-backup.sh` (`--test` first for the test project; it refuses settings that point at the other project) and `backup-second-copy.yml` (live only). Tests: `supabase/tests/website/backups_test.sh` 44/44 and `email_render_test.ts` 14/14 on the local test database. **Nothing has run against R2, GitHub Actions or a real Supabase project yet**, so the first run (step 11) will probably show small things to fix. Until step 21 is done, no automatic backup runs, and the "Backup second copy" job on `main` keeps failing every night (its secrets aren't set).

**Part A: once, shared by both**

1. [x] 2026-12-10: shipped as test-v1.25.0-226 and promoted as v1.25.0 (both CI runs green, `20261231029` applied on test and live); `check-live-grants.sh` (with `SUPABASE_ACCESS_TOKEN=$NEW_SUPABASE_ACCESS_TOKEN`): no problems. Was: ship the code: `npm run ship` (test), check, then `npm run promote` (live). CI applies `20261231029` on each; then `bash scripts/check-live-grants.sh`. On each app, Console > Setup > Backups should open and say the runner is not connected.
2. [~] 2026-12-10: both key pairs made (age v1.2.1 in `~/.local/bin`). The owner has no password manager or USB, so every key and password of the project is now in ONE private folder, `~/denso-secrets/` (700): `live/`, `test/`, `shared/` (backup keys, app signing keys, server secrets, `accounts.txt`), README inside. The backup tool's `~/.config/kaykays-backup/env` and `env.test` link into it. Public keys: owner `age1yvgnqv08xujqcns05scf0gtfphgk6m56p34f260parjz0tgjfcrq4kdn0s`, drill `age1hrd32kkmww0tl4qy5vap6flc8xlp4r9hewm34k964flkywav0g0quqy9z2`. **You, still:** fill in `shared/accounts.txt`, then run `bash ~/denso-secrets/save-locked-copy.sh` (choose a passphrase, write it on paper) and put the file `~/denso-secrets-<date>.tar.age` on Google Drive or email it to yourself. Repeat after every new password.
3. [x] 2026-12-10: https://github.com/KIMGITO/denso-backup-runner (public, main, from `~/denso-backup-runner`; checked for secrets first). Later runner changes: edit `backup-runner/` here, copy them over and push there. Was: make the public runner repo from a copy (not inside this repo): `cp -r backup-runner ~/denso-backup-runner && cd ~/denso-backup-runner && git init -b main && git add . && git commit -m "Backup runner" && gh repo create KIMGITO/denso-backup-runner --public --source . --push`. It holds no secrets.
4. [x] 2026-12-10: all five set (account ID `4569b0ac1c7a17a3e1910c240f95710e`; Telegram token and chat checked with getMe/getChat). Was: shared secrets, once: `gh secret set NAME -R KIMGITO/denso-backup-runner` for `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `CLOUDFLARE_ACCOUNT_ID`, `AGE_RECIPIENTS` (both `age1...` lines), `DRILL_KEY` (the whole `drill.key` file).
5. [x] 2026-12-10: `test` and `live` exist. Was: make the two environments: `gh api -X PUT repos/KIMGITO/denso-backup-runner/environments/test` and `gh api -X PUT repos/KIMGITO/denso-backup-runner/environments/live`. Both should show under the repo's Settings > Environments.

**Part B: test first**

6. [~] 2026-12-10: bucket made; the Read & Write token (runner) is set and checked (reads/writes/deletes this bucket only). **You, still:** an Object READ ONLY token on it, written into `~/denso-secrets/test/backup-setup.txt`. Was: Cloudflare > R2: bucket `denso-db-backups-test` (public access off), plus two tokens on that bucket only: Object Read & Write (runner) and Object Read (your computer).
7. [x] 2026-12-10: `backup_reader` made on test through the Management API (password in `test/backup-setup.txt`); checked through the pooler: reads, writes refused. NOTE: the test ADMIN password in `.env.test` is wrong (refused); **You:** reset it (test project > Database > Settings), write it in `test/backup-setup.txt`, then `.env.test` and `test/backup-tool.env` get fixed (needed for step 15). Was: test project's SQL editor: in a copy of `backup-runner/sql/backup_reader.sql` replace `CHANGE_ME` (twice) with a long password, run it. Copy the **Session pooler** string with user `backup_reader.alydvbkyxylthxmwsibe`.
8. **You:** test project > Project Settings > Storage > S3 Connection: make an access key; note the endpoint and region.
9. [~] 2026-12-10: set: SUPABASE_DB_URL, SUPABASE_URL, SUPABASE_ANON_KEY, R2 keys, APP_STATUS_KEY (+ `set_backup_status_key` on test), variable BACKUP_BUCKET (gh 2.4 has no `gh variable`: use `gh api -X POST repos/KIMGITO/denso-backup-runner/environments/test/variables -f name=BACKUP_BUCKET -f value=...`). Missing: the four SUPABASE_S3_* (step 8). Was: test secrets, each `gh secret set NAME -e test -R KIMGITO/denso-backup-runner`: `SUPABASE_DB_URL` (step 7), `SUPABASE_URL` (`https://alydvbkyxylthxmwsibe.supabase.co`), `SUPABASE_ANON_KEY` (test), `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` (the Read & Write token of step 6), `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_KEY_ID`, `SUPABASE_S3_SECRET`, `SUPABASE_S3_REGION` (step 8), and `APP_STATUS_KEY` = `openssl rand -hex 32`. Then `gh variable set BACKUP_BUCKET -e test -b denso-db-backups-test -R KIMGITO/denso-backup-runner`, and in the test SQL editor `SELECT public.set_backup_status_key('<that same key>');`.
10. [x] 2026-12-10: first run failed (runner used pg_dump 16; fixed: PATH to /usr/lib/postgresql/17/bin), second run green: `isms-db-backup-2026-12-10-1745Z`, 2.0 MB, 271 tables, 57,731 rows, verified, daily. Cleanup then failed silently (a grep with no match under `set -e`; fixed in `cleanup.sh`), cleanup re-run green. Was: run a test backup by hand: `gh workflow run backup.yml -R KIMGITO/denso-backup-runner -f target=test -f job=backup -f daily=true`, then `gh run watch -R KIMGITO/denso-backup-runner`.
11. [~] 2026-12-10: recorded in test `backup_runs` (target test) = Console > Backups; the failure email reached the test admin (`delivered`), the second failure was held by the 6 h cooldown. **You:** check Telegram showed "[TEST] Backup OK" and the test Console > Backups looks right. Was: it should go green, a silent "[TEST] Backup OK" should arrive in Telegram, and the test app's Console > Backups should show "Backed up". If it fails: Telegram rings "[TEST] Backup FAILED at step ..." and every platform admin of test gets a "Test database: The database backup failed" email (this also tests the email). Fix what it shows, run step 10 again until green.
12. **You:** settings for the test project on your computer: `~/.config/kaykays-backup/env.test` (`chmod 600`) with the Read-only token of step 6 (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`), `CLOUDFLARE_ACCOUNT_ID`, `AGE_KEY_FILE=<path of owner.key>`, and `SUPABASE_DB_URL=<test admin Session pooler URL>`. Then `scripts/db-backup.sh --test list` should list the backup of step 10.
13. Open it locally: `scripts/db-backup.sh --test restore latest`. It must end with "Check passed: N tables, N rows". Leave it open for step 14.
14. Bring back one company's records on test: `scripts/db-backup.sh --test restore-company <test company id>` (counts only), then change a product's name in the test app and run it with `products --apply`. It should end "Done. ... is open again", and the product's old name should be back. Then `scripts/db-backup.sh stop`.
15. Roll the whole test database back once: test app > Console > Backups > the backup > **Request restore** (PIN, type the time), then `scripts/db-backup.sh --test restore-production <name>`. It must end "Restore finished"; sign in to the test app, see data as at the backup time, make a sale and delete it.
16. Other jobs on test: `gh workflow run backup.yml -R KIMGITO/denso-backup-runner -f target=test -f job=files`, then `-f target=test -f job=restore-test`. Telegram should show "[TEST] Files copy OK" and "[TEST] Restore test OK".

**Part C: live (same steps, live values)**

17. ✅ 2026-12-14: live set up. R2 tokens, `backup_reader`, status key, S3 key and the ten secrets in the runner's `live` environment; values in `~/denso-secrets/live/backup-setup.txt`.
18. ✅ 2026-12-14: first live backup (run 49346070852) and the smaller hourly kind (49353283198). Both recorded for Console > Backups.
19. ✅ 2026-12-14: `scripts/db-backup.sh restore latest` on live ended "Check passed: 277 tables, 665 rows"; the local copy was deleted. This found and fixed three faults in the restore scripts (they compared one table only, loaded before the database was ready, and with a login that may not switch triggers off). **You:** the live admin `SUPABASE_DB_URL` in `~/denso-secrets/live/backup-tool.env` is still empty; only rolling live back needs it, so fill it in before you need it.
20. ✅ 2026-12-14: files copy (live has no uploaded files yet) and restore test (278 tables, 0 mismatches) pass on live; restore test passes on test (279). The owner keeps `KIMGITO/denso` public for now, so "Backup second copy" is off. Later, if the repo goes private: steps in `.github/workflows/backup-second-copy.yml`.

**Part D: switch on the hourly schedule**

21. ✅ 2026-12-14: Worker `denso-backup-trigger` deployed with the owner's GitHub token (saved in `~/denso-secrets/shared/backup-github-token.txt`). Schedules: hourly :07 (live and test), files 01:30 UTC (live only: test has no Storage S3 key), restore test Monday 02:40 UTC.
22. [~] 2026-12-14: the first automatic backups ran at 19:08 UTC for live and test (runs 49368719754 and 49368714469), both verified and recorded. Left: next Monday (2026-12-21) at 02:40 UTC, both "Restore test OK" in Telegram.
23. Check the email alarm once on test: `SELECT public.set_backup_status_key('wrong-on-purpose-wrong-on-purpose-1234');` in the test SQL editor. Runs still say "[TEST] Backup OK" in Telegram but can't report to the app, so within about 2 hours every test platform admin should get "Test database: The hourly backup failed" by email (once, not hourly). Then put the step 9 key back with `set_backup_status_key`; the next run shows in Console > Backups again.
24. Later (not done): `TERMS.md` / `PRIVACY.md` can say backups are encrypted and kept 10 hours + 7 days once step 22 has run for a week.

## Maintenance windows, full export, bring back records (2026-12-10)

Design: [superpowers/specs/2026-12-10-backup-maintenance-export-design.md](superpowers/specs/2026-12-10-backup-maintenance-export-design.md). Plan: [superpowers/plans/2026-12-10-backup-maintenance-export.md](superpowers/plans/2026-12-10-backup-maintenance-export.md). Branch `backup-maintenance-export`. Migrations `20261231026` (maintenance windows), `20261231027` (exports), `20261231028` (bring back); edge function `export-company`. DB tests: `maintenance/maintenance_test.sh`, `exports/data_exports_test.sh`, `records/bring_back_test.sh`. Not tried in a browser, on a phone, or against real Supabase Storage yet. The live backups themselves still need the steps of "Database backups: new design built" below.

1. [x] 2026-12-10: shipped to test as test-v1.24.0-224 (CI green: migrations, `export-company`, test app and website). Ship to test: `npm run ship` (or merge into `test` and push). CI applies the three migrations and deploys `export-company` on the test project. Console > Setup > **Maintenance** should open.
2. **You:** make the status store for the test website: `npx wrangler kv namespace create denso-status-test`, then add `"kv_namespaces": [{ "binding": "STATUS", "id": "<the id it printed>" }]` to `website/wrangler.test.jsonc` and ship again. `https://interlockingblockbuilders.co.ke/status.json` should answer `{"platform":{"mode":"open"},...}`.
3. **You:** make a key (`openssl rand -hex 32`), then `npx wrangler secret put STATUS_PUSH_KEY -c website/wrangler.test.jsonc` and, in the test project's SQL editor: `select vault.create_secret('<key>', 'status_push_key'); select vault.create_secret('https://interlockingblockbuilders.co.ke/status.json', 'status_push_url');`. Console > Maintenance should then say "Copy for when the database is down: last sent ..." within a minute of any change.
4. Try a window on test: Console > Maintenance > One company > Now (emergency), 10 minutes, a reason. A staff login of that company should see the amber "Read-only until ..." line, a save should say "Read-only until ...", the shop's checkout should say ordering is paused, and the owner and staff should get the "Planned maintenance" email. Press **End maintenance**: the "We're back" email arrives and saving works again.
5. Try the full export on test: Settings > Export data > **Export everything**. Within about 5 minutes the row says Ready and the "Your data is ready" email arrives; the ZIP opens and has `summary.xlsx`, `README.txt`, `csv/` and `files/`.
6. Try undo on test: change a product's price, then Audit Log > open that change > **Undo this change**. The old price is back and the undo is in the log.
7. Try a customer export on test: a customer > More actions > **Export their data** saves a workbook with their sales.
8. One-company restore on test: done as step 14 of "Database backups for live AND test" above.
9. Promote: `npm run promote`. Then repeat steps 2 and 3 for live: `npx wrangler kv namespace create denso-status`, the binding in `website/wrangler.jsonc`, `npx wrangler secret put STATUS_PUSH_KEY -c website/wrangler.jsonc`, and the two Vault secrets on live with `https://denso.co.ke/status.json`. Then `bash scripts/check-live-grants.sh`.

## Email receiving fix, role checkboxes, drafts as you type (2026-12-10)

Why support mail never arrived: the database filed mail for one receiving domain only and silently dropped the rest. Now several domains are accepted and unfileable mail is kept under Email > Mailboxes > Not filed. Also: one role-checkbox component, calmer Logs and Settings, email/campaign/website editors save drafts as you type, and a floating button flips editor and preview on phones. Plan: [superpowers/plans/2026-12-10-email-screens-receiving-autodraft.md](superpowers/plans/2026-12-10-email-screens-receiving-autodraft.md). Committed on branch `landing-page-sell-online`. `tsc` clean, unit tests pass, DB test `supabase/tests/email/inbound_domains_test.sh` 22/22 on the test database. Not tried in a browser or on a phone.

1. Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should print no problems (adds `20261231025`).
2. **You:** Resend > Domains: for every domain people write to (for example `denso.co.ke`) Receiving must be on and its MX record present in Cloudflare (today `denso.co.ke` has an MX to Resend, `mail.denso.co.ke` has none). Resend > Webhooks: the `email-webhook` endpoint has **email.received** ticked, and `RESEND_API_KEY` is a Full access key.
3. **You:** Console > Email > Mailboxes: list every receiving domain (first = main, for example `mail.denso.co.ke`, then `denso.co.ke`) and Save.
4. **You:** send a mail to `support@denso.co.ke`. Within a minute it should appear in Email > Inbox > Support, or under Mailboxes > Not filed with the reason. If it appears in neither, Resend never got it: recheck step 2.
5. Ship an app release so the new screens are in the app.

## POS on a phone: held sales reachable with an empty cart (2026-12-10)

Bug: after **Hold** on a phone, the held sales could not be seen until a new sale was started. Cause: the held list is inside the cart sheet, and the only way to open that sheet (the floating cart button) shows only when the cart has items; holding empties the cart. Now a floating **N on hold** button shows when the cart is empty and sales are held, and opens the sheet with the held list. `tsc` clean. Not tried on a phone. Docs: User guide 2.1 and public user guide updated, PDFs rebuilt. Uncommitted, no database change.

1. [ ] Ship to test (`npm run ship`). On a phone in POS, add an item and tap Hold: a "1 on hold" button shows at the bottom right. Tap it: the sheet opens with the held sale; tap it to resume, or X then "Remove?" to drop it.
2. [ ] Promote to live (`npm run promote`).

## POS on phones: held sales reachable with an empty cart (2026-12-10)

Bug: on a phone, held sales are listed inside the cart sheet, and the only way to open that sheet was the floating cart button, which shows only when the cart has items. Holding a sale empties the cart, so the held sales could not be reached without starting a new sale. Now an empty cart with held sales shows a **N on hold** button in the same spot; it opens the cart sheet with the held list (resume or remove). `src/features/POSView.tsx`. `tsc` clean. Not tried on a phone. Docs: User guide 2.1 and public user guide updated, PDFs rebuilt. Uncommitted, no database change.

1. [ ] Ship to test (`npm run ship`). On a phone (or a narrow browser), add an item in POS, open the cart and tap Hold: the cart button is replaced by "1 on hold". Tap it: the sheet opens with the held sale; tap it to resume, and the cart fills again.
2. [ ] Hold two sales, then remove one with its X (tap again to confirm): the button reads "1 on hold". Hold a sale in Quick Sale, open POS on the phone: "1 on hold" shows.
3. [ ] Promote to live (`npm run promote`).

## Till prompt: customer's number filled in, offer to link the sale (2026-12-10)

Bug found first: choosing a customer in POS did not put their number in the prompt box. Cause: `TillPromptPanel` copied the number only when it first appeared, and POS starts on M-Pesa, so the box usually appeared before the customer was chosen. Quick Sale passed no number at all. Now the chosen customer's number fills the box (a typed number is kept, and it never changes while a prompt is out). After a prompt is sent, a number that belongs to a customer offers **Link sale to ...** / **Not them**, with Undo. Linking only sets the sale's customer; the sale is saved by the normal checkout with its code, so money and books are recorded as before. Linking from a prompt does not switch a weekly/monthly customer to Credit. The match runs on the customers already on the device (no server call). `tsc` clean, `npm test` passes (new `src/test/promptCustomerTests.ts`). Not tried in a browser or with a real prompt. Docs: User guide 2.1 and public user guide updated, PDFs rebuilt. Uncommitted, no database change.

1. [ ] Ship to test (`npm run ship`). In POS on the test app, add an item (M-Pesa is chosen), then choose a customer with a phone: the button reads "Prompt 07..." and opening it shows their number with the send button focused.
2. [ ] With no customer chosen, prompt the number of an existing customer: "This number is ...'s. Link the sale to them?" shows at once. Tap Link: the POS customer card shows them and the method stays M-Pesa (also for a weekly customer). Pay the prompt and finish the sale: Sales Log shows the sale on that customer, and the Payments M-Pesa balance and the books move by the sale total once.
3. [ ] In Quick Sale, prompt a customer's number, link, pay and finish: the sale banner shows the customer's name. Tap Undo on another try: the sale goes back to walk-in.
4. [ ] Promote to live (`npm run promote`).

## Website designs that set the whole site; guest checkout; no phone at sign-up (2026-12-10)

Bug found first: on Website > Design the cards showed only a name, and the fonts were never loaded for them, so a design's font and button colour could not be seen (Original looked like plain text). Cause: no per-card sample and no font sheet for the cards. Also, a design only set type and colour; the header/footer/banner look came from a random seed. Now: each card is drawn in its own fonts, page colour and button; 6 new designs (Boutique, Streetwear, Luxe, Wellness, Heritage, Marketplace, 20 in all) with 7 new fonts; 16 more colour sets (34); each design ships its banner, advert-card and footer look (`PRESET_LOOKS`) and its own home page arrangement; picking a design resets single overrides and (ticked) look, home page and colours, saved to the draft; designs that fit the shop's industry come first. Checkout: Google in one tap, **Continue as guest** with a name only (optional email and password make a saved account), or sign in; sign-up, Google and guests are not asked for a phone number (asked at delivery checkout and on the payment step). `tsc` clean, `npm test` passes (new tests for every design/colour set readability and design looks). Not run against a database or a browser. Docs: User guide (2.4 Website, Part XI) and public user guide updated, PDFs rebuilt. Uncommitted.

1. [ ] Apply the database changes: `bash scripts/db-push.sh` (migrations `20261231023_website_more_designs.sql`, `20261231024_phone_later_guest_checkout.sql`), then `bash scripts/check-live-grants.sh`.
2. [ ] Deploy the shop website (`npm run ship` for test). Open Website > Design on the test app: every card shows its own font, a button and three colour dots; Original shows Poppins and an orange pill button.
3. [ ] On Design, pick Boutique with the first three ticks on, Save to draft, then Preview: wine buttons, Bodoni headings, square corners, the "Big name" light footer and the photo-led home page. Pick Streetwear: different header, footer and home page. Undo changes brings the old look back before saving.
4. [x] 2026-12-13: not needed. Do **not** switch on Anonymous sign-ins; guest logins are now made by `shop-auth` (see "Guest checkout, order tracking" above).
5. [ ] On the test shop website, signed out, add a product and open Checkout: Google button, "Continue as guest" form and a Sign in link show. Continue as guest with only a first name; choose Pickup, place the order, and on the payment step enter a phone number: the M-Pesa prompt asks for it. Delivery asks for a phone at checkout.
6. [ ] Guest with "Save my details" ticked and an email and password: the order works and a confirmation email arrives; after confirming, signing in with that email shows the order. If the confirmation email does not arrive, the guest still ordered but has no saved account (the form says so).
7. [ ] Sign up with email: step 2 asks only for a name. Sign in with Google on a fresh browser: you land in checkout with no "One last step" page. Account > Profile still asks for a phone when you edit it.
8. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Floating Save / Preview / Publish bar for editors (2026-12-10)

The Website workspace and the campaign editor each had their own pinned bar at the top (2 to 3 rows on a phone) and the campaign editor had a second Save button too. Now both use one shared component, `src/components/shared/EditorActionBar.tsx`: a one-row pill floating over the screen that you can drag anywhere. It remembers its spot per editor on the device, and a double-click on the grip puts it back. Tap the status to see the details, problems and less used actions. The campaign editor gained Undo changes. Screens' Undo / Save to draft still come from `SaveActions` (`src/features/website/ui.tsx`). Tested in a headless browser on a stand-alone page at 380 px and 1280 px: one row, panel opens, drag moves it and remembers the spot. `tsc` is clean. Not yet seen inside the signed-in app. User guide (Website and Marketing) and public user guide updated, PDFs rebuilt. Uncommitted, no database change.

1. [ ] Commit, then release to test (`npm run ship`).
2. [ ] On the test app, on a phone (or 390 px wide), open Website > Brand and change a colour. The bar at the bottom should show "Unsaved", Undo, **Save** and a greyed Publish icon on one row above the bottom nav. Save, then Publish shows its words.
3. [ ] Drag the bar by its dotted grip to the top and reload: it stays there. Double-click the grip: it goes back to the bottom middle.
4. [ ] Tap the status chip: the details open with Throw away changes. Press Publish: the note box opens there. Change screens with unsaved edits: "Leave without saving?" opens there.
5. [ ] Marketing > open a campaign: Save changes and Undo appear only after an edit. Copy, Back to draft and End now are in the details.
6. [ ] Promote to live (`npm run promote`).

## Add-on permissions on Roles; plan payments in whole shillings (2026-12-10)

Bug: an add-on's permissions did not show on the Roles screen. The website add-on was guarded by `business.update` (Business & Settings) in its screen and 13 database functions, and the stock report add-on by five core report permissions, so neither could be given to a Cashier on its own. Now `website.manage` and `stock_report.view` belong to those add-ons (migration `20261231021_addon_permissions.sql`); saved roles keep what they had. Bug: platform prices carried cents (the M-Pesa fee rounded up to the cent, add-on %, VAT, upgrades), so Paystack was asked for e.g. KSh 6,091.38. Now every platform price and payment is whole shillings (`20261231022_platform_whole_shillings.sql`). Tests on a local DB: `supabase/tests/saas/addon_permissions_test.sh` (19 pass), `whole_shillings_test.sh` (14 pass), checkout / platform_payments / create_then_pay / website / plans / console / branch_names pass; `npm test` 188 pass; `tsc` clean. Admin, User and Technical guides, public user guide and generated tables updated, PDFs rebuilt. Uncommitted.

1. [ ] Commit, then release to test (`npm run ship`). CI applies both migrations with `scripts/db-push.sh` (it runs the grants check too); the CI log should show both file names and "no problems".
2. [ ] Signed in as Owner on the test app, open Roles > Cashier: a **Website** group with "Change the website…" should be there. Tick it, save, sign in as the cashier: Website opens. Untick: it disappears.
3. [ ] On the test app open a plan checkout: every amount (plan, add-ons, VAT, M-Pesa and card totals) ends in `.00`.
4. [ ] **You:** to see a real M-Pesa prompt arrive, the test project needs a Paystack account with M-Pesa switched on in live mode. With the `sk_test_` key Paystack never sends a prompt to a real phone. Either check the test payment in the Paystack dashboard (Test mode > Transactions) or try one small payment on live after step 5.
5. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh`.

## Home page: 9+ looks and picture spots, batch 1 (2026-12-09)

Opening banner (10 looks), Categories (10), Advert cards (9), Offers, Products and Most reviewed (10 each). Looks with picture spots let the owner pick a product and photo per spot (Website > Home page > Choose the pictures); migration `20261231020_home_picture_picks.sql` lets the database accept `picks`. Code: `website/src/engine/layout.ts`, `website/src/pages/{ProductLooks,CategoryLooks,HeroLooks,spots}.ts*`, `src/components/website/SpotPicks.tsx`. `tsc` passes for app and website, `npm test` passes; never looked at in a browser or on a phone. Also five new sections (occasions, countdown, brands, faq, video; 2 to 5 looks each, `website/src/pages/ExtraSections.tsx`, `src/components/website/SectionContent.tsx`). Aisles, Recently viewed, Story, Customer reviews and Guides also have 9 looks (`ReviewLooks.tsx`, `GuideLooks.tsx`). Not built yet: more looks for Why buy here, Visit us, Contact band, Promo codes and the offer bars; newsletter sign-up; brand logos. User Guide 2.4 updated. Uncommitted.

1. [ ] Apply the database change: `npx supabase db push` (test first), then `bash scripts/check-live-grants.sh`.
2. [ ] Release to test (`npm run ship`). In Website > Home page choose each new look for the banner, Categories, Products: open the test shop at 390 px and 1280 px wide; nothing should overflow, overlap or look empty.
3. [ ] In Home page click "Add a section" for each new section, fill it in (two or more tiles, a deal end in the future, a .mp4 address), save and publish: each shows on the shop and a finished countdown hides itself.
4. [ ] In Home page pick "Big picture and small ones" for Products, choose a product per spot with a different photo for one spot, Save to draft, Publish: the shop shows those products, and clicking a spot opens that product.
5. [ ] Promote to live after the test check (`npm run promote`).

## Website menu folds, Save at the top, link-preview pictures (2026-12-09)

Website workspace: the left menu folds to icons on wide screens (remembered per device). Every Save to draft is in the pinned top bar beside Preview and Publish; on Content the banner, adverts and footer editors no longer have their own buttons down the page, and one Save saves the style with the slides or cards. Link previews: shop pages' og:image now points at `/share-image/<bucket>/<path>` on the shop's address, which serves the stored WebP as a 1200 x 630 JPEG through Cloudflare Image Transformations (`website/worker/shareImage.ts`). denso.co.ke already sends a correct 1200 x 630 PNG (fixed 2026-12-08 21:15, after the 20:23 share in the screenshot). `tsc` passes for app and website; not tried in a browser. User Guide 2.4 and Part XI, PDF rebuilt. Uncommitted.

1. [ ] **You:** Cloudflare dashboard > denso.co.ke > Images > Transformations > Enable for zone; do the same for interlockingblockbuilders.co.ke (test). Free up to 5,000 new pictures a month.
2. [ ] Release to test (`npm run ship`). Open `https://testbistro.interlockingblockbuilders.co.ke/share-image/product-images/0076ed74-e09c-4565-aae8-83538cc1c630/1796756852917_IMG-20261208-WA5334.webp`: it should download as `image/jpeg`, 1200 x 630 (`curl -sI` shows `content-type: image/jpeg`).
3. [ ] Share `https://testbistro.interlockingblockbuilders.co.ke/products/nyama-choma?v=2` in WhatsApp (the `?v=2` skips WhatsApp's saved preview): the nyama choma photo should show. Share `https://denso.co.ke/?v=2`: the Denso picture should show.
4. [ ] Open Website on a wide screen: the arrows beside "Website" fold the menu to icons; Content > Home banner, Adverts and Footer show Save to draft in the top bar only.
5. [ ] Promote to live (`npm run promote`).

## Console works like the main app on phones; email reading (2026-12-09)

Console on phones: More opens the same sheet as the business screens (`src/app/MoreSheet.tsx`, now shared with `MobileNav`). Group pills, bar buttons and rows carry counts: requests, module requests, payments to approve, unread support messages, open problem reports, unread platform email. The bar hides while scrolling down, pull down reloads the screen and counts, and a new screen opens at its top. The old area pills are gone. Email conversation: Done / Back to inbox / Unread / Spam are one row in green / blue / amber / red; emails open formatted with our reading styles; quoted earlier mail is folded behind "..."; contact and mailbox show as tags. Checked in a 390 px phone browser against faked server answers (counts, sheet, scroll hide, pull reload, one-row buttons); `npm test` passes. Docs: Admin Guide section 28, User Guide 9.2, PDFs rebuilt. Uncommitted.

1. [ ] Release to test (`npm run ship`), then open the console on a phone signed in as platform admin: More shows the sheet with counted pills, scrolling down hides the bar, pulling down reloads.
2. [ ] Open a received email on test: it shows formatted, the four buttons sit on one row in colour, "..." shows the quoted earlier mail.
3. [ ] Promote to live after the test check (`npm run promote`).

## Online order notifications don't ring (2026-12-09)

Online orders on test made their notifications (`ring = true`), but the push to phones was refused: `send-fcm` answered 401 at the exact time of each order (`net._http_response`, 14:28 and 14:46). Test's Vault has no `fcm_webhook_secret`, so the trigger `fn_push_new_notification` sends the Vault `service_role_key`, which does not match the function's key. The 5-minute reminder pushes work (200), so Firebase itself is fine. Live's Vault has `fcm_webhook_secret`; whether it matches live's `FCM_WEBHOOK_SECRET` is unchecked. No code change.

1. [ ] Make one new value (`openssl rand -hex 32`), then set it on test as the function secret: `npx supabase secrets set FCM_WEBHOOK_SECRET=<value> --project-ref alydvbkyxylthxmwsibe`.
2. [ ] Put the same value in test's Vault (SQL editor): `select vault.create_secret('<value>', 'fcm_webhook_secret');`
3. [ ] Place a test online order. `select status_code, content from net._http_response order by created desc limit 3;` should show send-fcm 200 with `sent` above 0, and the phone should ring.
4. [ ] Do the same check on live after its first order; if it shows 401, repeat steps 1-2 with `--project-ref eotlehntswllsvzhtioy`.

## Email replies reach the app (2026-12-09)

Replies never reached the app because the test project's `RESEND_WEBHOOK_SECRET` did not match the Resend webhook's signing secret, so every Resend event got 401. Set the right secret on test 2026-12-09; a reply then arrived (1 thread, 1 message on test). No code change.

1. [x] Set the webhook signing secret on test (2026-12-09). A reply to an app email showed under Email > Inbox.
2. [ ] **You:** in the live Resend account, add the receiving domain (MX), a full-access API key and a webhook to `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/email-webhook` with `email.received` ticked.
3. [ ] Set the live secrets: `npx supabase secrets set RESEND_API_KEY=... RESEND_WEBHOOK_SECRET=whsec_... --project-ref eotlehntswllsvzhtioy`. In Resend, the webhook's recent events should show 200, not 401.
4. [ ] **You:** set the inbound domain in Console > Email > Mailboxes on live. Reply to any app email: it should appear under Email > Inbox.
5. [ ] **You:** put `RESEND_TEST_API_KEY` (test) and a valid live `RESEND_API_KEY` in `.env` (the current one is rejected as invalid), then run `npm run check:envs`.

## Console on phones, plans page, team seats, AI wording (2026-12-09)

Platform console on phones: the screen scrolls again (root used `h-full` inside a flex column), More shows the area pills (Today, Companies, Prices, Setup, You) in a row that scrolls sideways, and the open area's screens are pills under them. Public plans page: add-on cards lose the + icon, "Included in ..." is plain text, cards no longer lift on hover. Team seats: everyone registered counts (owner and riders too, Support access excluded), migration `20261231019_team_count_everyone.sql`. Privacy and Terms say the platform sets the AI provider (version numbers not bumped). Uncommitted. Plan limits (`max_staff`) were set when the owner and riders were free: check that each plan's number still fits.

1. [ ] Apply the database change to test: `npm run ship` (or `npx supabase db push` against test), then `bash scripts/check-live-grants.sh`. A company on a 3-person plan with only its owner should show 1 of 3 on Plan > Team; adding a rider should show 2 of 3.
2. [x] Replaced by the item "Console works like the main app on phones" (2026-12-09): the area pills are gone.
3. [ ] Open the plans page on the test website: add-on cards have no + box, no pill, and do not move on hover.
4. [ ] **You:** review each plan's staff limit in Console > Plans and prices, since the owner and riders now take seats.
5. [ ] Promote to live after the test check (`npm run promote`).

## Test and live keys kept apart; Google sign-in on the test website (2026-12-09)

Google sign-in on a new browser: when One Tap stays silent, "Continue with Google" now becomes Google's regular popup button (`website/src/GoogleOneTap.tsx`, `AuthForms.tsx`). Uncommitted; website type check passes, not tried in a browser.

Google sign-in on the test shop website failed because the test project had no `GOOGLE_CLIENT_ID` secret, so `shop-auth` refused every Google token. Set on test 2026-12-09, with `PUBLIC_WEBSITE_URL`, `EMAIL_UNSUB_SECRET`, `FCM_WEBHOOK_SECRET` and an https sign-in Site URL (all test only). New GitHub variable `TEST_VITE_GOOGLE_CLIENT_ID`; the test website build reads it (`release-and-deploy.yml`). Full key list: [ENVIRONMENTS.md](ENVIRONMENTS.md). Check: `npm run check:envs` (`scripts/check-env-split.mjs`). README legal links now point to denso.co.ke. Uncommitted.

Email is no longer shared (owner, 2026-12-09): test and live each get a new Resend account made from scratch (nothing reused from the old one); `check:envs` now looks inside each account (domains, webhooks).

Rule (owner): what exists stays with test, live gets new ones. Click-by-click: [operations/test-live-keys-setup.md](operations/test-live-keys-setup.md).

1. [ ] **You:** Part 2 "Test" of the guide: add the test shop addresses to the existing Google client's origins, then press "Continue with Google" on the test shop website. You should be signed in.
2. [ ] Ship to test (`npm run ship`). The test website build then reads `TEST_VITE_GOOGLE_CLIENT_ID` and has the popup fallback. On a friend's fresh browser, tap Continue with Google: the Google popup should open. The CI run should be green.
3. [ ] **You:** Part 2 "Live": new Google Cloud project `Denso` with its own Web client. Put its ID on live (`GOOGLE_CLIENT_ID` secret, Google provider) and in the GitHub variable `VITE_GOOGLE_CLIENT_ID`. `npm run check:envs` should then show no Google lines.
4. [ ] **You:** Part 3 "Test": add DNS `AAAA customers 100::` (proxied) on `interlockingblockbuilders.co.ke`, set its Fallback Origin to `customers.interlockingblockbuilders.co.ke`, set test `CF_SAAS_ZONE_ID` to that zone (it holds the denso.co.ke zone ID now), and make sure the token covers that zone. The test website's own-domain route (`website/wrangler.test.jsonc`) goes out with step 2.
5. [ ] **You:** Part 3 "Live": new Cloudflare token for `denso.co.ke`; set live `CF_SAAS_API_TOKEN` and `CF_SAAS_ZONE_ID`.
6. [ ] **You:** Part 4 "Step 0" and "Test": delete `denso.co.ke`, `interlockingblockbuilders.co.ke`, the old keys and webhook from the old Resend account; make a new Resend account for test with `interlockingblockbuilders.co.ke`, a full-access key and a webhook to the test project; set test `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SENDER_EMAIL` and `.env` `RESEND_TEST_API_KEY`. A test email from the test app should arrive from `@interlockingblockbuilders.co.ke` and show Delivered.
7. [ ] **You:** Part 4 "Live": new Resend account (another login) with `denso.co.ke`, full-access key and webhook to live; set live `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SENDER_EMAIL` and `.env` `RESEND_API_KEY`. `npm run check:envs` should show no Resend lines; a test email from live should arrive from `@denso.co.ke`.
8. [ ] **You:** Part 5 "Test": in the existing Paystack business (test mode), set the Test Webhook URL to the test project.
9. [ ] **You:** Part 5 "Live": add a new Paystack business, activate it, put its `sk_live_` key on live as `PLATFORM_PAYSTACK_SECRET_KEY` and its Live Webhook URL to live. Live then takes real money.
10. [ ] Promote to live (`npm run promote`) so the live website uses the new Google client.
11. [ ] `npm run check:envs` prints "Test and live are kept apart."

## Link preview picture 8-bit, no "kaykays" shop default (2026-12-08)

`website/public/og-image.png` (the denso.co.ke link preview) and the brand kit social cards are now 8-bit PNGs (were 16-bit, which some apps such as WhatsApp drop); `scripts/denso-icon/generate.py` writes them with `-depth 8`. The website no longer falls back to the old `kaykays` shop when `VITE_WEBSITE_SLUG` is unset (`website/src/api.ts`, `website/scripts/prerender.ts`, both workflows); the prerender skips shop pages when no shop is named. Browser storage keys still start with `kaykays-` (renaming them would empty carts and sign customers out). `tsc` clean. Commit c239735, live with Denso 1.21.0.

1. [x] 2026-12-08 Shipped to test (run 48128172364 green).
2. [x] 2026-12-08 Promoted to live (run 48131028965 green); `https://denso.co.ke/og-image.png` serves the 8-bit DS logo (26 KB).
3. [ ] **You:** share `https://denso.co.ke/?v=3` in WhatsApp; the preview should show the logo, title and description. For Facebook, press "Scrape Again" on developers.facebook.com/tools/debug.

## First name and last name for every person (2026-12-08)

Migration `20261231018_first_last_names.sql`: `users`, `customers`, `customer_accounts`, `employees`, `invitations` and `suppliers` (contact person) get `first_name` (required) + `last_name` (optional); old names split (first word / rest; non-individual customers keep the whole name); `name` kept as "First Last" by `trg_aa_person_names`; name functions take `p_first_name`/`p_last_name`; sign-up reads Google given/family names; `get_team` and `supplier_access_list` return the parts. Two boxes (`PersonNameFields`) on owner sign-up, My Profile, Workers edit/invite, supplier contacts, Console profile, customer add/edit/merge, website sign-up, "One last step", account page; shop-auth and USSD store the parts. Tests: `supabase/tests/names/first_last_names_test.sh` (21 pass), plans 108, email 55, memberships 94, auth codes 31, support 45, website sign-up 14, platform admins (message updated), `npm test` 186, `tsc` and website lint clean, website build and shop-auth/email function tests pass. Docs: getting started, user guide, admin guide, technical doc, public user guide; PDFs rebuilt. Not tried in a browser.

1. [x] 2026-12-08 Shipped to test (run 48128172364 green). Ship to test (`npm run ship`). CI applies `20261231018` before deploying the app, website and functions (the new app sends `p_first_name`/`p_last_name`, which fail on a database without it). Check the CI run's "Database and functions" job is green.
2. [ ] On the test app: add a customer as "Mary Ann" + "Wanjiku". The list should show "Mary Ann Wanjiku", and Edit should show the same two boxes. Change the type to Business: one "Business name" box.
3. [ ] On the test app: Workers → Invite with first and last name; the invitation should show the full name. My Profile should show both boxes filled.
4. [ ] On the test shop website: sign up with first + last name; Account should say "Hello, <first name>".
5. [ ] Later (not blocking): emails queued from the database still split `to_name` for `{{first_name}}`; add `to_first_name` to the SQL enqueue payloads.
6. [x] 2026-12-08 Live with Denso 1.21.0; grants check: no problems. Promote to live with the rest (`npm run promote`), then `bash scripts/check-live-grants.sh` with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`. It should report no problems.

## Amber plan and add-on cards, one-off plan as a plan to choose, Denso in the License (2026-12-08)

Plan cards (`website/worker/planCards.ts`, `PLAN_CSS`) use the brand amber: an amber top edge on every card, the suggested plan filled with a light amber and an amber button, and ticks in dark amber. On hover a card lifts, its background turns light amber and its border amber; an outlined button fills amber, a filled button turns dark. The one-off (perpetual) plan now sits under an "Or pay once" heading with a "Pay once, keep it" tag and a filled button, so it reads as a plan to choose. Add-on cards have an amber left edge, a "+" badge, the price under a dashed line and "Included in <plan>" as a pill; they lift and turn light amber on hover. `LICENSE` and `src-tauri/Cargo.toml` now say "Denso Business Management System" instead of ISMS (`TERMS.md` and `PRIVACY.md` already said Denso). `npm test` passes (186), `tsc` clean. Checked in a headless Chrome render in light and dark. Uncommitted, not on test or live.

1. [ ] Commit, then ship to test with the website deploy. On the test site's `/plans`, hover each plan card: the card should lift and turn light amber, and its button should change colour. The "Or pay once" block should show the Lifetime card with an amber button.
2. [ ] On the test site's `/license`, the second line should read "Denso Business Management System (the "Denso" apps)".
3. [ ] Promote to live with the rest (`npm run promote`).

## denso.co.ke home and plans pages: price first, shop website, plan cards (2026-12-08)

Home page: hero leads with "Plans from <cheapest price> a month", a Zimmerman restaurant receipt, then "Your shop, open online" with real screenshots of the demo grocery website (`website/public/platform/`, made by `website/scripts/capture-store-shots.sh`), "A day with Denso" and 7 broader questions. Plans page: bordered cards (3 across on a laptop, the one-off plan straight below), the Console's suggested plan marked with a filled button, add-on cards "Add one part to any plan", and a tick-and-cross table whose rows start with what every plan has. Prices, trial, add-on prices and the late-payment days all come from `get_public_plans`. Migration `20261231017` (`plans.suggested`, `platform_set_suggested_plan`, grace and read-only days in the public data); Console > Plans and prices has the "Suggested on the plans page" switch. Tests: `supabase/tests/saas/public_plans_suggested_test.sh` (18 pass), console 37, permissions 38, `npm test`, `tsc`, website lint and build pass. Docs: AG and TD updated, their PDFs rebuilt. Committed on branch `landing-page-sell-online`, not on test or live.

1. [ ] Merge `landing-page-sell-online` and ship to test the same way as v1.19.0 (CI applies `20261231017` and deploys the website). Shipped 2026-12-08 (6aec536); the /plans check is still to do once CI finishes. On the test site's `/plans`, Pro should have the amber border, amber fill and the "Suggested" tag.
2. [ ] **You:** in the test Console > Plans and prices, turn "Suggested on the plans page" on for Starter. Within 5 minutes (the Worker's cache), `/plans` and the home page should mark Starter instead. Turn Pro back on.
3. [ ] On the test home page on a phone: the shop picture, the restaurant receipt and the 7 questions should show, and nothing should scroll sideways except the plans table.
4. [ ] Promote to live (`npm run promote`), then `bash scripts/check-live-grants.sh` with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`. It should report no problems.

## Terms of Use 1.3 and Privacy Policy 1.2 in the app, with re-acceptance (2026-12-08)

Rewritten from the Cooley and TermsFeed templates, using only facts the code shows: no automatic card or M-Pesa charges, Google sign-in on business websites only, Telegram receives problem-report summaries, 7-year money and audit records, Kenyan law. `TERMS.md` and `PRIVACY.md` are the source for the app (About → Terms of Use, About → Privacy Policy), the terms gate and the website. The terms gate now asks every device to accept the current Terms version once (`isms_terms_version`, `src/app/TermsGate.tsx`), so existing users see it again. Docs updated (`documentation/current/02-user-guide.md`, `documentation/public/04-security-and-data-integrity.md`), PDFs rebuilt. `tsc` and `npm test` pass (186 checks, exit 0). Committed 6aec536 and shipped to test 2026-12-08 (CI builds the test app and website); not on live, not tried on a device.

1. **You:** have a Kenyan lawyer read `TERMS.md` and `PRIVACY.md` before they are relied on. The templates were not legal advice, and this text has not been checked against Kenyan law.
2. **You:** confirm where the database is hosted. `PRIVACY.md` section 5 says some services store data outside Kenya. The memory notes say the live project is eu-west-1; if so, name it there.
3. Build and deploy the website, so `/terms` and `/privacy` show Terms 1.3 and Privacy 1.2 (`website/src/legalPages.ts` reads the files at build time; deploy as `deploy-web.yml` does).
4. Release the app with this change (the About rows and the gate ship in the app). On a device that accepted Terms 1.2, open the app: it should say "We updated the terms. Please read and accept them again." After accepting, it opens without asking again.
5. In About → Privacy Policy, check that the text opens and shows "Version 1.2, 8 December 2026".
6. Confirm with the developer that a problem report summary sent to Telegram cannot include a customer's details. `PRIVACY.md` tells users not to put them in a report, but the code does not remove them from the summary.
7. Backups: `TERMS.md` and `PRIVACY.md` no longer claim encrypted backups, because the backup job's live status is unconfirmed. Once the backup job is confirmed working on live, add the encryption and retention statement back.

## Create the company first, then pay; checkout follows the database (2026-12-08)

Paid plan: plan → company details → **Create and go to checkout**. The company is created locked (`awaiting_payment`) and the app opens on its checkout (`CompanyCheckoutGate.tsx`), where plan, monthly/yearly and add-ons can still change (server prices each, `start_company_checkout`). Paid → switched on at once (`fn_platform_activate_company`). Payment window 15 min M-Pesa / 30 min card (`fn_platform_attempt_window`); the screen follows `platform_checkouts` through Realtime, with no polling. It does one Paystack check when the window ends, and has an "I have paid" button. `payment-sweep` now settles or closes waiting platform payments every 2 minutes. STK fix: Paystack's M-Pesa `/charge` was cut off by the 15 s outside-call limit; it now gets 60 s, a timeout keeps the payment waiting, and Paystack's own refusal reason is shown. Unpaid companies (same day, later change): kept 30 days, owner emailed day 2, day 15 and the last day (`unpaid_company_reminder`, `unpaid_company_last_day`), then deleted with the owner's unused sign-in (`fn_remove_unused_login`) and emailed (`unpaid_company_deleted`); the checkout screen and Create step say so with the last day. Late renewals: the grace days worked come out of the new month, locked days don't (`fn_platform_rechain`). Migration `20261231016`, new test `supabase/tests/saas/create_then_pay_test.sh` (64 pass). On fresh test DBs, checkout 63, platform payments 59, signup 69, plans 108, company archive 62 and permissions 38 also pass; so do `tsc`, `npm test`, `vite build` and `deno check`. Docs updated (GS 4, AG 9, TD 7, public user guide), PDFs rebuilt. Live 2026-12-08 as v1.19.0 (0969b2f + 32aaa44, through test-v1.19.0-207): migrations and functions applied by CI on test and live, live grants check clean. Not tried in a browser or with a real payment yet. The real cause of the STK failure on test/live is not confirmed: the live/test DB and secrets could not be read from here.

1. [ ] **You:** check the platform Paystack account: `PLATFORM_PAYSTACK_SECRET_KEY` is set on the test project (`npx supabase secrets list` there), M-Pesa (mobile money) is switched on for the Paystack business, and the webhook URL points at `platform-webhook`. A test key only sends prompts to Paystack's test numbers.
2. [x] Apply `20261231013` (if not yet) and `20261231016` to the test project, then run `C=supabase_db_isms-seedtest bash supabase/tests/saas/create_then_pay_test.sh` locally after a rebuild. It should end "64 passed, 0 failed".
3. [x] Deploy to test: `npx supabase functions deploy platform-pay payment-sweep platform-webhook --no-verify-jwt` (payment-sweep needs `PLATFORM_PAYSTACK_SECRET_KEY` too; it reads the same project secret).
4. [ ] On the test app: sign up with a new email → Start a business → Pro → Continue → enter details → Create. The app should open on "Pay to open <name>". Tick an add-on and the total should go up.
5. [ ] Pay by M-Pesa. The prompt should arrive; if Paystack refuses, the red message should now say why. After the PIN, the screen should move to "Payment received" without touching anything, and the business should open.
6. [ ] Close the app while a payment is waiting, reopen: the same checkout should show the waiting payment with the time left.
7. [ ] (Functions deployed by CI) Deploy the email sender to test (`npx supabase functions deploy send-email email-drain email-admin --no-verify-jwt`), then in the Console → Emails preview "Unpaid company reminder", "last day" and "deleted": each should show the business name, amount and last day.
8. [ ] On test, make a company, then in the SQL editor `update tenants set created_at = now() - interval '2 days' where name = '<name>'; select run_unpaid_company_cleanup();`. The "not paid for yet" email should arrive at 08:00 Nairobi (or at once after 08:00).
9. [x] Live: database and functions applied by CI (promote, v1.19.0); `bash scripts/check-live-grants.sh` (with `SUPABASE_ACCESS_TOKEN` = `NEW_SUPABASE_ACCESS_TOKEN`) says no problems.
10. [ ] **You:** on live, repeat steps 4-5 with a small real M-Pesa payment (after step 1 is checked on the live Paystack account).

## Start-up, online detection and code requests (2026-12-08)

Online check now asks our own server (`networkService.ts`); start-up keeps a signed-in person in and can open offline from a saved view (`sessionSnapshot.ts`); sign-up and reset codes are one per 45 s decided in one DB step (`20261231014`), with honest "wait N s" replies; every outside call has a 15 s limit. `tsc`, `npm test`, `deno check` and the new `supabase/tests/otp/otp_atomic_test.sh` (10 pass on the test DB) pass. Not committed, not on test or live, not tried on a device.

1. Apply the database change to the test project, then run `C=supabase_db_isms-seedtest bash supabase/tests/otp/otp_atomic_test.sh`. It should end "10 passed, 0 failed".
2. Deploy the functions: `npx supabase functions deploy auth-otp shop-auth card-payments airtel-payments canva-connect --no-verify-jwt` (the app must ship with them: old apps still work, they just show "New code sent" on a skipped repeat).
3. Push the migration: `npx supabase db push`, then `bash scripts/check-live-grants.sh`.
4. **You:** on a phone or the desktop app, sign in, switch off the internet, close and reopen the app. It should open on your last data with sales going to the queue; switch the internet on and it should refresh within about 30 s.
5. **You:** on the sign-in screen tap "Send a new code" twice quickly. One email should arrive and the second tap should say a code was sent a moment ago.
6. **You:** check in Supabase Auth settings whether "Confirm email" is on. If it is, sign-up also sends a Supabase email next to ours.

## Email outage: failed code sends no longer use the limits (2026-12-08)

Per-email (4 an hour) and daily (3,000) code limits count only emails that went out (`20261231015`); after 3 failed sends in 60 s `auth-otp` answers "Email is slow right now" at once. Codes are never queued, so no backlog of old codes. `shop-auth` still counts every request (not changed). `deno check` passes and `otp_atomic_test.sh` gives 19 passed on the test DB. Not committed, not on test or live.

1. Apply `20261231015` to the test project, then run `C=supabase_db_isms-seedtest bash supabase/tests/otp/otp_atomic_test.sh`. It should end "19 passed, 0 failed".
2. Deploy: `npx supabase functions deploy auth-otp --no-verify-jwt` (it needs the migration first).
3. Push to live: `npx supabase db push`, then `bash scripts/check-live-grants.sh`.
4. On test, set a wrong `RESEND_API_KEY`, ask for a code three times. The first three say "We could not send the email"; the fourth should say "Email is slow right now" at once. Restore the key; within a minute a code should send.

## Checkout before business set-up; one checkout for upgrades (2026-12-07)

Design: `docs/superpowers/specs/2026-12-07-checkout-before-setup-design.md`. Migration `20261231013`, `platform-pay` (wallet + cancel), `src/components/checkout/`, plan pages, Pay us sheet, console problems list, 3 new emails. DB tests: checkout 63, platform payments 59, signup 69, plans 108 pass. `tsc`, `npm test` and email render tests pass. Not committed, not on test or live, not tried in a browser.

1. [ ] Apply on test: `npx supabase db push` (test project), then `bash scripts/check-live-grants.sh`.
2. [ ] Deploy the function: `npx supabase functions deploy platform-pay --no-verify-jwt`.
3. [ ] On the test app: sign up with a new email → choose Pro → Continue to checkout → tick an add-on. The total should go up, and the M-Pesa prompt on your phone should ask for the new total. After paying, the "Set up your business" form should open.
4. [ ] In Business & branches → Change plan → add an add-on. It should charge only for the days left and switch on as soon as you pay.
5. [ ] Tap "Problem with a payment?" and send one. Every admin should get the email, and you should get a copy.
6. [ ] **You:** in the Paystack dashboard, turn on Apple Pay and verify the domain, or Apple Pay won't show on the card page.
7. [ ] Update the user guide (sign-up and plan pages) and the system doc (payments) in `documentation/`, then rebuild the PDFs (documentation rule). Not done in this change.
8. [ ] Live: `bash scripts/db-push.sh`, deploy `platform-pay` to live, then repeat step 3 with a small real payment.

## denso.co.ke pages redesigned, copy checked against the code (2026-12-07)

Home, plans, shops and legal pages (`website/worker/`, `website/src/legalPages.ts`) have no cards or boxes now. There is one amber band with a till receipt, the font is Schibsted Grotesk, and features are listed as a shop's day. A feature that needs a bigger plan names that plan, read from the plan data (`planWith`). Fixed: the page said every shop gets a website, but `fn_website_shop` only opens one on plans with `online_store`. The add-ons heading said "for Pro" although `20261231011` allows add-ons on every plan. Tests and both type checks pass. Not yet committed or deployed.

1. [x] 2026-12-07 Deployed to test with Denso Test 1.18.0-202. Open the test platform address, `/plans` and `/shops` on a phone and a computer, in light and dark mode. Nothing should have a box around it, and no text should run off the screen.
2. [x] 2026-12-07 Live with Denso 1.18.0 (`npm run promote`); `https://denso.co.ke/` serves the new page. It should open on the amber band with the receipt, and the button should read "Try it free for 14 days" (or "Choose a plan" when the trial is off).

## Animated logo on every loading state (2026-12-07)

Every loading state in the app now uses `src/components/shared/Loader.tsx`: the animated DS logo, centred, 96 px for a whole screen, 56 px in a card or sheet, 16 px inside buttons. Type check and `npx vite build` pass. Not yet committed or released.

1. [ ] Run the app (`npm run dev`) and open the console tabs, Accounting, Email, a customer and a sheet that saves (for example Pay debt). The logo should sit centred in each place, in light and in dark mode.
2. **You:** after the next test release, check the same screens on a phone. The small logo in buttons should breathe, and the big one should show three pulsing dots.

## denso.co.ke link picture and search logo (2026-12-07)

The platform pages (`website/worker/platformLayout.ts`) now carry `og:image` (`website/public/og-image.png`, 1200x630 from `assets/brand/png/social/`), a `rel="icon"` favicon and an Organization logo at `/favicon.png`. Before this, the worker answered 404 for every file on the platform address (`website/worker/index.ts`), so even the header logo did not load there.

1. [x] 2026-12-07 Live with Denso 1.18.0; both return 200 image/png. Then open `https://denso.co.ke/og-image.png` and `https://denso.co.ke/favicon.png`; both should show the DS logo.
2. [ ] Check the preview: paste `https://denso.co.ke` into https://www.opengraph.xyz. It should show the DS logo card.
3. **You:** in Facebook's Sharing Debugger (https://developers.facebook.com/tools/debug/) enter `https://denso.co.ke` and press **Scrape Again**, so WhatsApp and Facebook drop the old picture-less preview. A new WhatsApp chat message with the link should show the picture.
4. **You:** in Google Search Console, URL Inspection on `https://denso.co.ke/`, then **Request indexing**. The DS logo replaces the grey globe next to the result once Google re-crawls (days to a few weeks; Google decides).

## Live emails linked to the test address (2026-12-07)

Live (`eotlehntswllsvzhtioy`) was built fresh from migrations, and `20261204007` sets `platform_settings.platform_domain` / `app_url` to the test domain `interlockingblockbuilders.co.ke`. Email links read `app_url` first (`supabase/functions/shared/email/render.ts`, `email-drain`, `email-admin`), then `WEB_APP_URL`. The `PUBLIC_WEBSITE_URL` function secret had also been copied over with the test website. Fixed on live 2026-12-07: `platform_domain = denso.co.ke`, `app_url = https://app.denso.co.ke`, and `PUBLIC_WEBSITE_URL=https://denso.co.ke`. Any future rebuild of live from migrations must repeat this.

1. [x] 2026-12-07 Ran `UPDATE platform_settings` on live. `get_platform_site()->>'appUrl'` now returns `https://app.denso.co.ke`.
2. [x] 2026-12-07 Ran `npx supabase secrets set PUBLIC_WEBSITE_URL=https://denso.co.ke --project-ref eotlehntswllsvzhtioy` (secret hash checked).
3. **You:** from the live app, send yourself an email with a button, such as an invite or a receipt. Its links should open `app.denso.co.ke` or `denso.co.ke`, never `interlockingblockbuilders.co.ke`.
4. **You:** in Supabase (denso project), open Authentication > URL Configuration and remove `https://*app.interlockingblocksbuilders.co.ke*` from Redirect URLs. It is the test domain, and it is misspelled. Add `https://*-app.denso.co.ke/**` if business app addresses need sign-in links. Then sign in on live once to check.
5. **You:** Settings → Platform in the console should now show the platform domain `denso.co.ke`. Shop addresses become `<name>.denso.co.ke`.

## Laptop menus list every screen; Pricing maths, Money and Payments to approve reworked (2026-12-07)

Laptops: the business side menu lists every screen under group headings (the group chips are gone; they stay on the phone's More page), and Recent never takes more than two rows. The console's side list shows all 21 screens, one line each; the five areas with sideways tabs are now phone-only. Console More button is three bars. Pricing maths rebuilt (verdict, one Save, each step up only). Payments to approve has one row of coloured buttons. Money sorts companies behind on paying first, with red/amber edges. Phone-width boxes that sat three across now stack. Changed: `src/app/Sidebar.tsx`, `src/components/shared/SectionNav.tsx` (`compact`), `src/hooks/useMediaQuery.ts` (new), `src/features/PlatformConsoleView.tsx`, `src/features/console/{ConsolePricingMaths,ConsoleMoney,ConsolePaystack,common}.tsx`; docs `documentation/current/02-user-guide.md`, `03-administration-guide.md`, `documentation/public/02-features.md` (PDFs rebuilt). Type-check and `npm test` pass; not yet run in a browser. Uncommitted.

1. Ship to test: `npm run ship`, message `feat: laptop menus list every screen; clearer pricing maths and money screens`.
2. **You:** on Denso Test on a laptop, open the business app. Every screen should show in the side menu under group headings, and Recent should be at most two rows.
3. **You:** open the console on a laptop. The side list should show every screen with no tabs. Then narrow the window under 768 px: it should switch to five areas with tabs, and the bottom bar's More should show three bars.
4. **You:** open Plans and prices > Pricing maths. Change a percentage, press Save, and check that the green or red verdict at the top matches the step cards.
5. **You:** open Payments to approve on a phone. Approve and Reject should sit on one row.
6. Promote: `npm run promote`, type `live`.

## Console: five areas with tabs across the top (2026-12-07)

Shipped to test as 13d34f4. On laptops this is replaced by the entry above (full list, no tabs); the steps below now apply to phones only.

The platform console's list had 21 sections to scroll through. It now shows five areas (Today, Companies and money, Prices and costs, Setup, You and your team). Each area's screens are tabs across the top, and the tab row scrolls sideways when it is too wide. Same screens, same permissions; the phone bottom bar is unchanged. Changed: `src/features/PlatformConsoleView.tsx`; docs `documentation/current/03-administration-guide.md` and `documentation/public/02-features.md` (PDFs rebuilt). Type-check passes; not yet run in a browser or on a phone.

1. **You:** open the console on Denso Test as a platform admin. Check that the list shows five areas, that Companies and money shows four tabs, and that Today's tabs scroll sideways when the window is narrow.
2. On a phone (or a narrow browser window), check the bottom bar: Home, Requests, Companies, Money open their screens, and More returns to the list.
3. Type "backup" in the console search. The Setup area should be the only one listed.
4. Commit: `git add src/features/PlatformConsoleView.tsx documentation/current documentation/public docs/TO_FINISH.md && git commit -m "feat: console areas with tabs"`. No attribution lines.
5. Ship to Denso Test, then live: `npm run promote`, type `live`.

## DS logo in emails, old logo files removed (2026-12-07)

Platform emails (sign-in codes, invitations, subscriptions) show `email-logo.png` (the DS icon, made by `scripts/denso-icon/generate.py`) beside "Denso", loaded from the web app's https address. Old KayKays milk-glass and "D with bars" files removed from `assets/`, `resources/` and `public/`. Live as v1.16.0 (81692a5), 2026-12-07.

1. **You:** send yourself a sign-in code (Denso Test or live). The email header should show the dark DS tile beside "Denso".
2. [x] 2026-12-07 `npm run promote` and type `live`. This also carries the switch to the new live project (93be287), so the live run deploys to `eotlehntswllsvzhtioy`.
3. [x] 2026-12-07 `https://app.denso.co.ke/email-logo.png` loads (200, image/png).

## Full documentation set (2026-12-07), in progress

Written so far in `documentation/public/`: `06-user-guide.md` (screen by screen, 17 screens), and generated references in `documentation/public/reference/` (`database-tables.md`, `database-functions.md`, `permissions.md`, `screens.md`, `edge-functions.md`). Still to write: the other screens (see the "not yet covered" list at the end of the user guide), an administration guide, a developer guide and a glossary. Those reference files are Markdown only; PDFs are not built for them yet because the database tables reference runs to about 7,000 lines.

1. Commit the generated reference and the new guide: `git add documentation/public documentation/tools/generate_db_reference.py documentation/tools/generate_reference.py`.
2. Regenerate the database reference after any migration change: `C=supabase_db_isms-seedtest DB=promo_test python3 documentation/tools/generate_db_reference.py`, after rebuilding `promo_test` with `supabase/tests/promotions/rebuild.sh`.
3. **You:** read the user guide and tell me which screens to cover next, and whether the reference should be turned into PDFs.

## Public documentation pack (2026-12-07)

Shareable pack for GitHub, clients and international readers: `documentation/public/` (README, overview, features, architecture, security, FAQ). Written from the code; no secrets, prices, live URLs or personal phone.

1. **You:** read it once and confirm the contact email (codensons@gmail.com), the "Where it works today" wording, and the integration status table in `02-features.md`.
2. Commit it: `git add documentation/public documentation/tools/build_public_pdf.py documentation/tools/build_current_pdf.py && git commit -m "docs: public documentation pack"`.
3. After any edit to a `.md` file there, rebuild the PDFs: `python3 documentation/tools/build_public_pdf.py`. Six PDFs should appear in `documentation/public/pdf/`.
4. To publish on GitHub, copy `documentation/public/` into the public repository (the ISMS repo is private). Open its `README.md`; the links between the files should work.
5. **You:** before sharing with clients, add screenshots taken on Denso Test (none are included on purpose).

## Add-ons on any plan, Pricing maths, desktop group tabs (2026-12-07)

Any paid plan can buy any module as an add-on. Add-on price = a percentage of the plan that already includes it; Console > Plans > Pricing maths proves upgrading beats piling on add-ons. Desktop side menu shows group tabs with Recent, like the phone More page. Design: [docs/superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md](superpowers/specs/2026-12-07-addon-pricing-maths-nav-tabs-design.md). DB tests pass on a throwaway database; not on test or live.

1. Commit what is still uncommitted: `src/features/console/ConsolePricingMaths.tsx`, `src/stores/planStore.ts`, `src/app/Sidebar.tsx`, `src/components/InteractiveGuide.tsx`, `src/utils/navGroups.ts`, `src/test/navGroupTests.ts`, and the Pricing-maths lines in `src/features/PlatformConsoleView.tsx` (that file also holds the Paystack work).
2. Apply the database change on test: `bash scripts/db-push.sh` (migration `20261231011_addon_percent_pricing.sql`), then `bash scripts/check-live-grants.sh`.
3. Run `C=<container> DB=addon_test bash supabase/tests/promotions/rebuild.sh` then `bash supabase/tests/saas/addon_pricing_test.sh`. It should end "28 passed, 0 failed".
4. **You:** on Denso Test open Console > Plans > Pricing maths. Every plan pair should show green; set a percentage for "Own branch name" (left unpriced on purpose) and tune the others.
5. **You:** on Denso Test, on a computer, check the side menu: group tabs on top, Recent row, opening a screen from search moves the tab, the guided tour still points at each screen.
6. Release to live with `npm run promote`.

Companies pay subscriptions, add-ons and maintenance online (M-Pesa STK push or card), the customer pays Paystack's fee on top, every payment posts to the platform books and waits for an admin to approve it, and admins are emailed at once and every 12 hours until it is decided. Design: [docs/superpowers/specs/2026-12-07-platform-paystack-payments-design.md](superpowers/specs/2026-12-07-platform-paystack-payments-design.md). Built and tested on a throwaway database (59 checks). 2026-12-07: on the test project: test secret key + `PAYSTACK_ALLOWED_IPS` set, migration `20261231012` already applied, `platform-pay` and `platform-webhook` deployed (unsigned POST answers 401 "Invalid signature"). Steps 2-4 done for test, still to do for live. Not on live.

1. **You:** create the platform's own Paystack account (separate from any shop's) and copy its secret key (`sk_test_...` first, `sk_live_...` later) from Settings, API Keys.
2. Set the secret: `npx supabase secrets set PLATFORM_PAYSTACK_SECRET_KEY=sk_test_xxx`. Optionally `PAYSTACK_ALLOWED_IPS` (Paystack's published webhook IPs).
3. Apply the database change: `bash scripts/db-push.sh` (migration `20261231012`), then `bash scripts/check-live-grants.sh`. It should print no problems.
4. Deploy the functions: `npx supabase functions deploy platform-pay` and `npx supabase functions deploy platform-webhook --no-verify-jwt`.
5. **You:** in the Paystack dashboard (Settings, API Keys and Webhooks) set the webhook URL to `https://<project>.supabase.co/functions/v1/platform-webhook`. Use "Test webhook"; it should answer 200.
6. Open the console, Platform books, Fee rates. Check M-Pesa and Card against Paystack's current Kenya pricing (starting values are 1.5% and 3.2%) and save. Customers are charged price plus this fee, so a wrong rate shows up as an extra line in the admin payment email ("Paystack took X but we charged Y for the fee") when they differ by more than KSh 1.00.
7. **You:** with the test key, sign in as a company owner, Business and branches, "Pay us online", pay 1 month by M-Pesa. A prompt should arrive on the phone. Afterwards the console shows it under Payments to approve, both admin and owner get an email, and Platform books balances.
8. Approve it in the console. The company's paid-up date should move by one month and the owner should get the receipt email.
9. Leave one test payment unapproved for 12 hours. Every admin should get a "Still waiting" email with an "Open the payment" button that lands on that payment.
10. **You:** switch to the live key (repeat steps 2 and 5 with `sk_live_`) only after steps 7 to 9 worked.

Not covered here: refunds (return the money from the Paystack dashboard, then Reject the payment so the books reverse), and Airtel Money (manual only).

## Documentation rewritten from the code (2026-12-07)

New set in `documentation/current/` (Markdown masters): Getting Started, User Guide, Administration Guide, Technical Documentation, Glossary, and generated permission, screen and function tables from `documentation/tools/generate_reference.py`. The old PDF/Word set is superseded; its screenshots are removed until retaken.

1. Read the new set once against the app on Denso Test. Note any screen step that is wrong. The User Guide says which screen walk-throughs are still unverified (POS, Payments, Accounting).
2. Retake the screenshots on Denso Test (one per screen, dated, with the version), and add them to the guides.
3. `python3 documentation/tools/generate_reference.py`, then commit `documentation/current/` together with `documentation/tools/generate_reference.py`.
4. **You:** check the plan prices in the Administration Guide (Section 8) against the live `plans` table; they come from the seed and later migrations may have changed them.
5. PDFs are built into `documentation/current/pdf/` by `python3 documentation/tools/build_current_pdf.py` (rebuild after every edit). Decide whether to retire the old PDF and Word folder `documentation/final/`.

## Move live to a new Supabase project (2026-12-07)

New live project: `denso`, ref `eotlehntswllsvzhtioy` (eu-west-1), on its own Supabase account. Done on 2026-12-07 by `scripts/move-supabase-project.sh`: database built from migrations (42, access check clean), 3 vault + 9 function secrets copied (HF_TOKEN_A, HF_TOKEN_B, HUGGING_FACE_TOKEN left behind, no code reads them), 33 functions deployed, GitHub secrets set on KIMGITO/denso, project ref swapped in the repo and `.env`. No data or uploaded files were copied.

1. [x] 2026-12-07 Ref change committed (93be287) and released as v1.16.0; "Database and functions (live)" passed.
2. **You:** copy sign-in settings by hand (the script skipped them: no old-account token). In the old project's Authentication settings, note the Site URL and redirect URLs, Google provider (client ID + secret) and SMTP, then enter them on the new project, with `orhryivuocsjxkwbhfni` changed to `eotlehntswllsvzhtioy` in any URL. Or run `bash scripts/set-auth-smtp.sh` for SMTP. A sign-in code email should arrive from the new app.
3. **You:** add `https://eotlehntswllsvzhtioy.supabase.co/auth/v1/callback` to the Google OAuth client's redirect URIs (Google Cloud console). Google sign-in should work on the new app.
4. **You:** point the outside services at `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/...`: Daraja (M-Pesa C2B/STK callbacks), Airtel, Paystack webhook, Resend webhook (then reset `RESEND_WEBHOOK_SECRET` if Resend gives a new signing secret). A test payment should show up in the app.
5. Rebuild and ship the web app, website and phone/desktop apps so they use the new URL and key (CI does this on the next release). The app's sign-in screen should load with no errors.
6. **You:** sign up first on the new app and claim platform admin, then create the business.
7. **You:** pause the old project once the new one works. Delete `.env.supabase-move` and `.env.before-move` (they hold secrets), and remove `NEW_SUPABASE_ACCESS_TOKEN` from `.env` if you no longer need it.

## Two blocked migrations approved for CI (2026-12-06)

The live release run refused `20261229002_order_codes.sql` (renames) and `20261230003_realtime_users_off.sql` (drops). The owner approved both (live holds seed data only), so `scripts/ship-db-guard.mjs` lists them by name; every other destructive file is still blocked. CI applies migrations as before.

1. Ship to test (done 2026-12-06). The "Database and functions" job should pass on test.
2. `npm run promote`. The live run's "Apply migrations" step should print `APPROVED` for the two files and end with nothing pending.

## New DS logo, splash and loader (2026-12-06)

The Denso mark is now the DS monogram: an amber-gradient D (`#FFC83D` to `#FF7A00`) with a slanted S, black on light screens and white on dark ones. Every picture comes from `python3 scripts/denso-icon/generate.py` (app icons, Android launcher, notification and splash screens, desktop icons, favicon, website logo and loader). The app's opening screen plays the new splash: the D draws itself, the S slides in, "Denso" fills with amber while maths symbols tick through it, then the dashes draw out. The loader is the mark with three dots that light up in turn. Sent to test, not on live. Checked as still frames in Chrome only, not yet on a phone or a desktop build.

1. Open the app (`npm run dev`) and sign out, then back in. The splash should play once (about 2.6 s) and hold. The branch-plan loader should show the white-S mark with dots lighting up.
2. Ship the app the usual way (test first, then `npm run promote`). After the update, the Windows, Linux and Android app icons should show the dark tile with the amber D and white S.
3. **You:** on the phone, check the home-screen icon, the status-bar notification icon (a small white DS) and the start-up screen in light and dark mode.
4. Deploy the website. The browser tab icon and the page loader should show the new mark.

## Console: easier to find, My profile, Platform admins (2026-12-05)

The console list is regrouped (Today, Companies and money, Prices and costs, Setup, You and your team), shows how many Requests and Module requests are waiting, and tapping your name in the header opens **My profile** (works with no business open). **Platform admins** (under You and your team) adds admins by email: a confirmed account becomes an admin at once, anyone else waits as an invite and becomes an admin the first time they sign in with that email confirmed. The last admin can't be removed, nobody removes themselves, and every change shows in Activity. Code and tests done (26 checks in `supabase/tests/website/platform_admins_test.sh`), not on live.

1. Apply the database change: `scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`.
2. Ship the app the usual way (test first, then `npm run promote`).
3. **You:** open the console > You and your team > Platform admins. Add a second admin with an email you control. If the account exists it appears in the list straight away; if not, sign up with that email, confirm it, and sign in: the console entry should appear.
4. **You:** open My profile, change your phone, save, and see the toast "Your details are saved." Open Activity: "Platform admin added" should be listed.

## Per-company shopper logins (Part C, 2026-12-05)

Design: [superpowers/specs/2026-12-05-shopper-logins-per-company-design.md](superpowers/specs/2026-12-05-shopper-logins-per-company-design.md). A shopper's login belongs to one company: the same email can have a different password at each company, and no shop shows that others exist. Email + password and Google only; phone code and Apple are gone from shop websites. Existing shoppers keep their login and are mapped to their company. `20261225002_customer_join_shop.sql` is deleted (it was never on live). Code and tests done, not on live.

1. Apply the database change: `scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. Check: `select count(*) from shopper_logins;` equals the number of shopper accounts.
2. **You:** set the function secrets: `npx supabase secrets set GOOGLE_CLIENT_ID=<the same Web client ID the website uses> ALIAS_DOMAIN=<a domain you own, e.g. shoppers.denso.co.ke>` (the alias address is never mailed).
3. Deploy the functions: `npx supabase functions deploy shop-auth --no-verify-jwt`, then `npx supabase functions deploy send-email`.
4. Deploy the website (the usual website deploy). It must go out after step 3.
5. **You:** sign up on two companies' websites with one email and two different passwords. A 6-digit code should arrive from each shop (in that shop's name), and each sign-in should open only that shop's account. Try "Continue with Google" on one of them.

## denso.co.ke pages, Get found, and email replies (2026-12-05)

Design: [superpowers/specs/2026-12-05-platform-pages-get-found-design.md](superpowers/specs/2026-12-05-platform-pages-get-found-design.md). The platform address now has a trial-led home page, its own `/plans`, restyled `/terms`, `/privacy` and `/license` (with a section list), and `/shops` that always answers. Console > Settings > Get found guides getting denso.co.ke listed on Google and Bing. The shop guide has clearer wording. Branch `platform-pages-get-found`, committed, not live.

**Email replies do not show** because `mail.denso.co.ke` has no MX record, so replies never reach Resend (checked 2026-12-05 against Cloudflare, Google and 1.1.1.1 DNS). Steps 1 and 2 fix that.

1. **You:** Resend > Domains > open `mail.denso.co.ke` > Receiving > turn **Enable Receiving** on, and copy the MX value it shows.
2. **You:** Cloudflare > `denso.co.ke` > DNS > add record: type MX, name `mail`, the value from step 1, priority 10, then in Resend press "I've added the record". It should say **Verified**.
3. **You:** Resend > Webhooks > the `email-webhook` endpoint: tick **email.received**. Resend > API Keys: the key in `RESEND_API_KEY` must be **Full access**.
4. **You:** Console > Email > Mailboxes: the receiving domain should read `mail.denso.co.ke` (if it is empty, enter it and Save; needs the "Email: receiving domain won't save" steps below first).
5. Check: reply to a receipt email from a shop. Within a minute the reply should appear in Resend > Receiving, then in that shop's Email > Inbox.
6. Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should print no problems (adds `20261231002`).
7. Deploy the function: `npx supabase functions deploy website-domain`. Then `curl -s https://<project>.supabase.co/functions/v1/website-domain -X POST -d '{"action":"platform_launch_check"}'` should answer 401 or 403 (not 200) without a login.
8. Deploy the website: `bash scripts/deploy-web.sh`. Open https://denso.co.ke/ (shows "Start free trial"), /plans, /terms, /shops (shows a page, not "Nothing here"), and https://denso.co.ke/legal/terms (goes to /terms). Open https://denso.co.ke/sitemap.xml: it should list `/`, `/plans`, `/terms`, `/privacy`, `/license` (and `/shops` once the directory is on).
9. Ship an app release so the Console has the new tab.
10. **You:** Console > Settings > Get found > **Check live site**. Every line should be green.
11. **You:** open Search Console, add the Domain property `denso.co.ke` (verify with the TXT record; the Google verification TXT is already on the domain, so it may already be verified), then in Sitemaps submit `https://denso.co.ke/sitemap.xml`. In URL inspection press "Request indexing" for the home page and /plans.
12. **You:** in Get found press **Send pages** (Bing and others), and in Bing Webmaster Tools choose "Import from Google Search Console". After a few days, record what Search Console shows with the two pickers. Searching `site:denso.co.ke` on Google shows what is listed.

## One website per company (Part B, 2026-12-05)

A company now has one website address: its main branch's name and own domains. A branch's old address forwards to the company site with that branch picked (`?store=<key>`), only the main branch can hold an own domain (existing branch domains move to the main branch, not primary), the cart re-prices when the shopper switches branch and keeps items that branch doesn't sell under "Not at <branch>", points show per branch plus a total, and a saved delivery area can never belong to another branch. Migration `20261231001_company_website.sql`; tests `supabase/tests/website/company_website_test.sh`, plus `npm test`. Not tested in a browser, not live. Part C (per-company shopper logins) is still to build.

1. Live SQL (read only): `SELECT b.name, d.hostname FROM website_domains d JOIN businesses b ON b.id = d.business_id WHERE NOT b.is_main;` Each row listed is an address that moves to the main branch. Note them down.
2. Push the database change to test: `bash scripts/db-push.sh`, then `npm run ship`. Open an old branch address: the company site should open with that branch already picked.
3. **You:** on Denso Test, put 2 items in the cart, switch branch from the picker, and check the prices and the "Not at ..." list; switch back and check they return. Open the Rewards tab and check the points per branch and the total.
4. Check a branch's website card in the app: it says the branch is part of the company website and gives a copyable branch link.
5. `npm run promote`, then `bash scripts/check-live-grants.sh`.

## Website looks: banner, advert cards and footer styles (2026-12-05)

Each shop can now choose the shape of its home banner (arrows, slide markers, corners, slide change, jump button, width), its advert cards (height, corners, button look, and per card the picture and words place) and its footer (4 layouts, 3 backgrounds, up to 4 link columns with own links, contact lines, social links, own about line), in Website > Content (Home banner, Adverts, and a new Footer part). Slides can also put the picture behind the words. Powered by, copyright, Terms, Privacy and the version stay in a fixed bottom bar no setting can change. Sites with no saved look get a starting style picked from a number made from the business id (`lookSeed`); sites on the original design look exactly as today. The editors' labels and colour chips were tidied so boxes in a row line up. Migration `20261231005_website_looks.sql`; tests `supabase/tests/website/site_look_test.sh` (25 pass), `drafts_test.sh`, `brand_test.sh` (rebuild the test DB between suites); `npm test` and `tsc` pass. Built on branch `website-looks-build` (folder ISMS-looks). Not checked in a browser, not live.

1. Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. No missing grants should be reported.
2. Deploy the website to test: `npm run website:deploy:test`. Open a shop with nothing styled: it shows one of the starting styles, and the footer bottom bar shows Powered by. Open the same shop twice: same style both times.
3. **You:** in Denso Test, Website > Content: change the banner style (arrows, markers, fade) and a slide's picture to "Behind the words"; change card height and one card's picture place; open Footer, set Big name, hide Company, add an own column with two links. Save each, open Preview: the preview shows them. The live site must not change until you press Publish.
4. **You:** look at the preview on a phone and a computer: words on pictures are readable, three cards in a row are the same height, nothing overlaps.
5. **You:** release the app update that has the new editors (`npm run ship`, then `npm run promote` when the test app looks right).

## Company and branch names, Own branch name add-on, several companies (2026-12-05)

Every branch is now "company + place" (Kaykays Westlands); the database sets the name, and a name typed in the app can only be the place. The first branch is the main branch. A branch can carry another name (Zimmerman) only with the paid **Own branch name** add-on, per branch, Pro and Pro Plus; when it lapses the name goes back that night and the own name is kept. The Owner can rename the company twice a year (support any time). An owner can start another company (Business & branches > Start another company); one free trial per person. Existing data: each company's oldest branch becomes main, the company takes the main branch's name, and other branches keep their old name as their place (a branch called "Zimmerman" in company "Kaykays" shows as "Kaykays Zimmerman"). Migration `20261230001_company_branch_names.sql`; tests `supabase/tests/saas/branch_names_test.sh` (76 pass) plus plans, memberships, signup, console, home, website, company archive, tenants and shop access suites pass. `tsc` passes. Not tested in a browser, not live. Part B (website per company) and Part C (per-company shopper logins) are still to build: `docs/superpowers/specs/2026-12-05-companies-branches-website-design.md`.

1. Before shipping, on live in the SQL editor, list branches whose name will change: `select b.name, t.name as company from businesses b join tenants t on t.id = b.tenant_id where b.deleted_at is null and b.name <> t.name and lower(b.name) not like lower(t.name) || ' %';` Each row will show as company + old name.
2. Ship to test: `npm run ship` with a `feat:` message (carries the migration to the test DB).
3. **You:** on Denso Test as Owner, Business & branches: the Company card shows the company name; Rename it, and every branch takes the new name; a third rename in a year is refused with a date.
4. **You:** add a branch: the box shows the company name in front and asks only for the place; the new branch is named company + place.
5. **You:** in the Console, set a monthly price for "Own branch name" (Plans > modules). Then as Owner, Add modules > Own branch name > Request for one branch; in the Console record the payment and approve; type a different name for that branch and save: it keeps it.
6. **You:** Business & branches > Start another company: the plan chooser opens (no trial if you already used one); after the request is approved, the same button starts the company.
7. **You:** `npm run promote`, type `live`, then `bash scripts/check-live-grants.sh` (new tables tenant_branch_addons and tenant_name_changes need SELECT for authenticated).
8. A day later: `select jobname, schedule from cron.job where jobname = 'branch-names-refresh';` shows `10 0 * * *`.

## Log ingestion nearly used up: fewer background requests and cron runs (2026-12-05)

Supabase warned that log ingestion was almost used up. On live: about 10,000 API requests a day, nearly all from timers in an app left open (health check 30 s, ringing alerts 30 s, online-store strip 60 s x2 queries, support status 60 s, clock bar 60 s: ~12,000 a day per open device). On top of that, pg_cron logs every run (~6,700 runs a day, five jobs every minute), and the Sales screen re-read 1,000 audit rows on every list refresh (158,000 times since 5 Nov). Changes: timers pause while the app is hidden (`src/utils/visiblePoll.ts`) and back-off where Realtime already covers it (health 5 min, ringing 2 min, online-store 2 min, support 5 min, clock bar 5 min); Sales reads sale edits on load, new sale or refund only; migration `20261230002_quieter_cron.sql` moves expire-order-holds, email-drain, escalate-unaccepted-alerts and auto-clock-out to every 5 minutes. `tsc` passes. Not committed, not live. Realtime (same day): live publishes 29 tables (not 52; an older migration had already pruned it). The waste was the channels: every screen opened its own, mostly with random names, so each visit was a new join (~54,000 joins), and the app-wide notifications / integration_configurations / businesses channels had no filter, so every shop's notifications were checked against every device. Now one shared channel per table + filter (`src/services/realtimeHub.ts`, kept 60 s after the last screen leaves), the app-wide ones follow only the open shop and switch with it, Dashboard schedules and debt payments use it too (debt payments' fixed channel name used to throw for a second screen), and `20261230003_realtime_users_off.sql` stops publishing `users` (nobody follows it). Tests: `src/test/realtimeHubTests.ts`; `npm test` 149 pass.

1. **You:** in Supabase, Logs & Analytics > Logs Explorer, run each source's count for the last 24 h to see which one fills the logs, e.g. `select count(*) from edge_logs where timestamp > timestamp_sub(current_timestamp(), interval 24 hour)`, then the same for `postgres_logs`, `realtime_logs`, `auth_logs`, `function_logs`. Send the numbers so the biggest one is fixed first.
2. Ship to test: `npm run ship` with a `fix:` message (carries the migration to the test DB).
3. On the test DB: `select jobname, schedule from cron.job order by 1;` The four jobs show `*/5 * * * *`; process-schedule-reminders and platform-pending-actions still `* * * * *`. Also `select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'users';` returns no rows.
4. **You:** on Denso Test, open Sales, make a sale, then refund it: the sale shows its edit history. Open the till on a second device: a sale there appears on the first at once; move between Home, Sales, Expenses and back and the lists still update live. Switch branch: notifications and sales follow the new branch. Leave the app minimised 10 minutes, bring it back: ringing alerts, clock bar and online-store strip refresh at once.
5. **You:** `npm run promote`, type `live`, then `bash scripts/check-live-grants.sh`.
6. A day later, in the SQL editor: `select count(*) from cron.job_run_details where start_time > now() - interval '1 day';` should be about 2,000 (was about 6,700), and the log ingestion figure on the Usage page should be climbing more slowly. Realtime joins: `select calls from extensions.pg_stat_statements where query like 'with candidates as%';` should grow by a few hundred a day, not ~1,800.

## Easier navigation: bottom bar, More page tabs, folding sidebar (2026-12-05)

Owner, Admin, Administrator and Manager phone bar is now Home, Books (Finance & Accounting), Customers, Inventory, More (Sales and Payments & Expenses moved into More). The More page has a sideways strip of group tabs (only groups the person can open; search still covers every group). The desktop sidebar's groups fold, the open screen's group unfolds itself, and a Recent row shows the last 4 screens (saved per device). New helpers in `src/utils/navGroups.ts`; design in `docs/superpowers/specs/2026-12-05-navigation-groups-design.md`. App only, no database change. `npm test` 138 pass, `tsc` passes. Not tested in a browser, not committed, not live.

1. Ship to test: `npm run ship` with a `feat:` message.
2. **You:** on Denso Test as Owner, on a phone (or a narrow window): the bar shows Home, Finance, Customers, Inventory, More. Open More: a strip of group names sits under the search box; tapping one shows only that group's screens; typing in search lists matches from every group.
3. **You:** on a wide window: click a group name in the side menu and it folds and unfolds; open a screen from search and its group opens; a "Recent" row appears at the top after you visit a few screens and survives a reload.
4. **You:** sign in as a Manager without Finance access: the bar shows Home, Customers, Inventory, Payments, More (no empty slot).
5. **You:** `npm run promote`, type `live`.

## Website screens pinned bar, picture card, problem report colours (2026-12-05)

Website workspace: status, Undo changes, Save to draft, Preview, Throw away and Publish sit in one bar pinned to the top while the screen scrolls (`SaveActions` in `src/features/website/ui.tsx`); the marketing campaign editor pins its status and Publish/Pause/End the same way. Pages > a picture: photo and controls now stack unless the card itself is wide enough (they were squeezed on laptops). Search engines: sharing picture stacks on phones with two equal buttons; Description uses the new shared `TextArea` (`src/components/shared/Input.tsx`). Report a problem: "How bad is it?" choices are coloured (red / amber / grey), "What went wrong?" is a multi-line box; reports show coloured severity and status pills. Console > Problems: severity tabs with counts, worst first, coloured edge, coloured status buttons. App only, no database change. `tsc` passes. Not tested in a browser, not committed, not live.

1. Ship to test: `npm run ship` with a `fix:` message.
2. **You:** on Denso Test (laptop), Website > Pages > add a picture: Shape, Size, Place and Zoom sit under the photo, not squeezed beside it. Switch to Split view: same.
3. **You:** Website > Search engines, change the title and scroll down: Undo changes and Save to draft stay in the pinned bar at the top with the status; Save to draft saves. On a phone, the sharing picture's Upload and Remove are two equal buttons with no wrapped words.
4. **You:** About this app > Report a problem: picking "We can't work" turns red; "What went wrong?" takes more than one line. Console > Problems: the report has a red edge and pill, the "We can't work" tab counts it, and "Being looked at" turns blue when picked.
5. **You:** `npm run promote`, type `live`.

## Website order codes: 5 letters and digits (2026-12-05)

Website orders are now numbered with a 5-character code that mixes letters and digits (for example K7M2Q; no 0, 1, O, I or L so it is easy to read out). Migration `20261229002_order_codes.sql` keeps the old running number as `order_seq` (internal), gives every existing order a code, and the column `order_number` is now the code, so emails, notifications, M-Pesa prompts, USSD, receipts and search all show it. The website's "Find order" box takes the code. Tests: `website_test.sh` 53 pass, `marketing_test.sh` 122 pass, `tsc` passes for app and website. Not committed, not live.

1. Ship to test: `npm run ship` with a `feat:` message. CI pushes the migration to the test project.
2. **You:** on the test website place an order. The confirmation, the Orders page and the email show a code like K7M2Q, and "Find order" finds it (lower case works too). Old orders show new codes.
3. **You:** `npm run promote`, type `live`. Then `bash scripts/check-live-grants.sh` should say "no problems".  The website deploys with the same promote.

## Payment Prompts: last-hour list, clears the bottom nav (2026-12-05)

`src/features/PaymentPromptView.tsx`: Recent prompts shows only prompts sent in the last hour (older ones drop off the list by themselves; the records are kept). The screen now leaves room for the phone's bottom nav. App only, no database change. `tsc` passes. Not committed, not live.

1. Ship to test: `npm run ship` with a `fix:` message.
2. **You:** on Denso Test (phone), open Payment Prompts and scroll to the bottom: the last prompt in the list sits above the bottom nav, not behind it. A prompt older than an hour is gone from the list; "Paid today" still counts it.
3. **You:** `npm run promote`, type `live`.

## Restock from supplier, no oversell, La Dicha milk repair (2026-12-05)

Audit: [audits/STOCK_BOOKS_AUDIT_2026-12-05.md](audits/STOCK_BOOKS_AUDIT_2026-12-05.md). Restock through Adjust stock raised the count but never reached the books, so La Dicha's books Stock fell to KSh -23,870.00 while KSh 11,130.00 was on the shelf. Migration `20261229001_restock_from_supplier.sql`: Inventory > Adjust stock > "Restock from supplier" asks who supplied it, the cost of one, and how it was paid or "Not paid yet", and records a purchase, goods received, a supplier bill and the payment (books Stock, We owe suppliers and the Payments balance all move). A plain Restock, damage above the stock and a sale above the stock are now refused. The AI assistant's restock asks the same. Repair script `supabase/repairs/2026-12-05_la_dicha_milk.sql`. Tests: `supabase/tests/buying/restock_from_supplier_test.sh` (41 pass), app `tsc` and `npm test` pass. Not committed, not live.

1. Ship to test: `npm run ship` with a `fix:` message. CI pushes the migration and the `chat` function to the test project.
2. **You:** on Denso Test, open Inventory, pick a product, Adjust stock > Restock from supplier: type a supplier, keep the cost, choose "Not paid yet", save. A toast says "KSh … owed to …". Suppliers > Buying shows the open bill; Finance shows Stock up by the same amount.
3. **You:** on Denso Test, try Damage of more than the stock: it is refused with "Only … in stock".
4. **You:** `npm run promote`, type `live`. Then `bash scripts/check-live-grants.sh` should say "no problems".
5. **You:** in the Supabase SQL editor of the live project, paste and run all of `supabase/repairs/2026-12-05_la_dicha_milk.sql` once. The last result should show `books_stock` = `shelf_value` (KSh 11,130.00 if nothing was sold since) and `debits_minus_credits` = 0.00.
6. **You:** in the app, Suppliers > Buying: a bill from "Milk supplier" for KSh 17,500.00 dated 2 Dec, not paid. Pay it there when you pay the supplier (it then comes off the Payments balance you choose). Rename the supplier if you like.

## Websites not updating after promote (2026-12-04)

Commit 65acd44 was "fix ' - ...'" (no colon), so the release read it as no version: test built 1.14.3-179 and main would have built and deployed nothing. Fixed by adfa8fb (`fix:`, goes live as 1.14.4). `npm run ship` now refuses untyped messages; `npm run promote` warns when nothing would deploy. Also in it: search category dropdown list no longer clipped, Company links in the All categories panel.

1. Wait for the Denso Test build of adfa8fb to pass (GitHub Actions, branch test, tagged `test-v1.14.4-…`). Check the test website shows the Company links in "All categories".
2. **You:** `npm run promote`, type `live`. It should say "Goes live as Denso 1.14.4" with no "NO new version" warning.
3. When the main run's "Deploy web / Deploy website" is green, open the shop site and check the footer says v1.14.4 (hard refresh once).

## Website: cart decimals, no spin arrows/scroll bars, regular-order dropdowns, coloured order cards (2026-12-04)

Cart amount box takes 0.6 etc. (`QtyBox` in CartPage). Number-box arrows and scroll bars hidden site-wide (theme.css). Regular-order Product and "How will you receive it?" use `Dropdown`, not `<select>`. Orders list: more space, coloured left edge and tint per status (`STATUS_CARD` in ui.tsx). Website `tsc` passes. Not committed, not live.

1. Run `cd website && npm run dev`. In the cart type 0.6; it should stay. Number boxes have no arrows, pages scroll with no bar.
2. Open Account → Regular orders → new order: Product and receive choices open the website dropdown list.
3. Open Account → Orders: each card has its status colour on the left (amber waiting, red failed, green paid, blue preparing, indigo on the way, violet ready, grey done/cancelled).
4. Commit and deploy the website.

## Website: Google always on, sign-in sheet, account-load fix, 2-step sign-up, message bubbles (2026-12-04)

Google button no longer waits on a provider check and sits below every form (sign in, sign up, forgot, phone). Anything needing an account opens a bottom sheet with Google first (`askToSignIn`; checkout and idea votes use it). The "couldn't open your account" error for signed-in people came from parallel account loads on each auth event; loads now run one at a time, retry twice, and token refreshes don't reload. Sign-up is 2 steps (email + password, then name + phone) with show-password. Messages grouped by sender and day, times shown once per group, Enter sends on desktop. Website `tsc` and build pass. Not committed, not live.

1. Run the website (`cd website && npm run dev`), sign in with Google, reload several times: the account opens every time, no "couldn't open your account".
2. Signed out, open `/checkout` with something in the cart: the sheet slides up with "Continue with Google".
3. Create an account by email: two short steps, then the confirmation email arrives.
4. Open Account, Messages: bubbles grouped, day labels, time under the last bubble.
5. Shipped to test 2026-12-04 (905b2fa). After steps 1-4 pass on test: `npm run promote`.

## Website: Google below forms, "sign in to continue" prompts, avatar, password reset by emailed code (2026-12-04)

Forgot password on the website now emails a 6-digit code through our own mail (Resend, via the existing `auth-otp` + `send-email` functions) and signs the person in after they set a new password. Before, it used Supabase's built-in mailer, which only reaches team addresses and is rate-limited, so customers never got the link. Website `tsc` and build pass. Not committed, not live. The sign-up confirmation email still uses Supabase's built-in mailer (step 4).

- [ ] 1. Check the functions are live: `npx supabase functions deploy auth-otp --no-verify-jwt` and `npx supabase functions deploy send-email --no-verify-jwt`.
- [ ] 2. Deploy the website: `npm run website:deploy:test`, then `npm run website:deploy` after checking test.
- [ ] 3. On the shop's /account page choose "Forgot your password?", enter a real customer email. A 6-digit code should arrive (check spam); enter it with a new password and you should land signed in.
- [ ] 4. **You:** Supabase > Authentication > Emails > SMTP Settings: turn on custom SMTP (Resend: host `smtp.resend.com`, port 465, user `resend`, password = the Resend API key, sender = an address on the verified domain). Without it, sign-up confirmation emails reach only team addresses.
- [ ] 5. Signed out, open a product with reviews, /ideas and /track: each should show "Continue with Google" and a "Sign in or create an account" button, no error text. Sign in: the header icon should become your Google photo, or your initials for an email account.

## Website and app: product page crash, shop sidebar, dropdowns, round send buttons (2026-12-04)

Product pages crashed on load: the cart count was read from `product` before `product` existed (ProductPage.tsx). Fixed. Also: company links under the Shop categories sidebar, a shared website `Dropdown` replaces the raw selects (header categories, Sort by), the review sign-in box is a centred orange card, and every chat send button is a fixed circle (AI assistant, area advisor, shop messages, website chat). `tsc` and the website build pass. Not committed, not live.

- [ ] 1. Deploy the website: `npm run website:deploy:test`, then open `/products/mala` on a wide screen. The product should show with no error.
- [ ] 2. On /shop (wide screen) check "Company" links under the categories, the header "All categories" list (search box, pick one) and "Sort by".
- [ ] 3. Ship an app release; the AI assistant, advisor and customer-message send buttons should be round at any width.

## Console: company Settings tab, suspend/delete wait 3 minutes (2026-12-04)

Companies > a company > **Settings** now holds Extend trial, Let them back in / Restore (green) and a red Danger zone (Suspend, Delete). Suspend and Delete wait 3 minutes with a countdown and Cancel, kept on the server (`platform_pending_actions`, 1-minute job). Test: `supabase/tests/saas/danger_delay_test.sh` 32/32, company archive 62/62. `tsc` clean. Not committed, not live.

- [ ] 1. Apply the database change: `bash scripts/db-push.sh` (adds 20261228002), then `bash scripts/check-live-grants.sh`.
- [ ] 2. In the SQL editor: `SELECT jobname, schedule FROM cron.job WHERE jobname = 'platform-pending-actions';` should show one row, `* * * * *`.
- [ ] 3. Ship an app release (the Console is in the app).
- [ ] 4. Console > Companies > a test company > Settings > Suspend, give a reason. A countdown from 3:00 should show; press Cancel and the company should still be active.
- [ ] 5. Suspend again and wait. At 0:00 it should say "Company suspended". Then press "Let them back in".

## Email: receiving domain won't save, templates say "Sign in again" (2026-12-04)

- [ ] 1. Apply the fix: `bash scripts/db-push.sh` (adds 20261228001), then `bash scripts/check-live-grants.sh`.
- [ ] 2. Deploy the fixed function: `npx supabase functions deploy email-admin`.
- [ ] 3. Console > Email > Mailboxes: enter `mail.denso.co.ke`, Save. It should say saved, and the "receiving is not switched on" notice should go away.
- [ ] 4. Console > Email > Templates: open any template. The preview should load with no "Sign in again".
- [ ] 5. **You:** in Resend, check that `mail.denso.co.ke` has receiving on and its MX record is Verified, and that the webhook has `email.received` ticked.
- [ ] 6. Reply to a receipt email from a shop. The reply should appear in that shop's Email > Inbox.

## Legal pages: SaaS terms, privacy, licence + one-line buttons (2026-12-03)

Terms 1.2, Privacy 1.1 and the License updated for monthly plans: 14-day free trial, no refunds (cancel anytime), 7-day grace then read-only, closed after 30 more days unpaid, 30 days' notice of price changes, 72-hour breach reporting, disputes = 30 days of talks then Kenyan courts, official address denso.co.ke. The Terms / Privacy / License buttons stay on one line and scroll sideways. `tsc` clean, pages build. Not committed, not deployed.

1. Deploy the website: `bash scripts/deploy-web.sh`. Open https://denso.co.ke/terms on a phone: the three buttons sit on one row and swipe sideways, and the page shows "Version 1.2, 3 December 2026".
2. Ship an app release so the in-app Terms dialog and the installer's LICENSE carry the new text.
3. **You:** check that the app really goes read-only after the 7-day grace, as the new terms say. If it doesn't yet, tell the developer, because the app has to match the terms.
4. **You:** email current owners about the new terms at least 14 days before they apply (Terms section 19).

## Website: product card pictures, footer "Powered by", cookie banner (2026-12-03)

Product cards use one 5:4 frame everywhere and the picture always fills it (no white edges). Footer: "Secure payments" and M-Pesa/Airtel badges removed; a white "Powered by Denso" pill links to the platform site (`platformUrl`, else https://denso.co.ke). Cookie banner: "This website uses cookies for your cart and a better experience", buttons **Accept all** / **Accept necessary** (same consent switch underneath). `tsc` clean. Not committed, not deployed.

1. Check locally: `cd website && npm run dev`, open the shop. Cards should be shorter with pictures edge to edge; the footer pill should open denso.co.ke.
2. Deploy the website: `bash scripts/deploy-web.sh` (or push to test, then `npm run promote`). The live shop should show the new footer and banner.

## Delete a company (14 days archived), owner emails, branch rename fix (2026-12-03)

Platform console > Companies > a company > **Delete company** (reason + type the name): it is suspended at once and kept 14 days with **Restore company**; after that the nightly job `purge-deleted-companies` (02:40) deletes every branch and everything under it. The company name, its owner's name and email, and its payments to the platform are kept; the name is free again. Owners already rename and close branches from the branch list (never the last one, the database refuses it); renaming there no longer wipes the branch's contacts, colours and tax setting. The owner is emailed at every step with the reason the platform admin typed: suspended (`subscription_suspended` now carries the reason), to be deleted on a date (`company_deletion_scheduled`), countdown 7, 3 and 1 days before at 08:00 (`company_deletion_reminder`), kept (`company_restored`), deleted (`company_deleted`). The delete date is the nightly run itself, so the date shown is the real one. Migration `20261227001_company_archive.sql`; tests `supabase/tests/saas/company_archive_test.sh` 62/62 on a filled test DB and `email_render_test.ts` 13/13; `tsc` clean. Not committed, not on test or live.

1. Apply on test: `bash scripts/db-push.sh` (test project), then `bash scripts/check-live-grants.sh`. In the SQL editor `SELECT jobname FROM cron.job WHERE jobname = 'purge-deleted-companies';` should return one row.
2. Deploy the email functions to test (the new templates live there): `npx supabase functions deploy email-admin`, then `npx supabase functions deploy email-drain send-email --no-verify-jwt`. Console > Email should list "Company to be deleted", "Deletion reminder", "Company kept" and "Company deleted" with previews.
3. Ship to test (`ship`). In the test app open the branch list (top bar), edit a branch that has a phone and email, change only its name, save. The phone and email should still be there afterwards.
4. In the test console, delete a throwaway company. It should show "Deletes on <date 14 days ahead>", its staff should get "This business is suspended" on any change, and **Restore company** should bring it back. The owner's inbox should get "will be deleted on <date>" with your reason, then "will not be deleted".
5. Delete the throwaway company again, then in the test SQL editor run `UPDATE tenants SET purge_after = now() - interval '1 minute' WHERE name = '<its name>'; SELECT run_company_purges();`. It should return 1 and the company should leave the console list. After 08:00 the owner should get "has been deleted" with the reason.
6. `npm run promote` to live, then `bash scripts/check-live-grants.sh`.
7. Later, not built: uploaded files (logos, product pictures, business files) of a deleted company stay in storage; a cleanup is a separate change.

## No hosting names for users; "Powered by Denso" always (2026-12-03)

Text that shops and customers see no longer names Supabase, Cloudflare or Resend (email settings, logs, web address, upload and server errors, the website privacy page). Paystack and M-Pesa stay, because shops connect their own accounts. Every business email ends with "Powered by Denso" and every shop website shows it in the footer, whatever the plan. `tsc` (app + website) and `npm test` pass. Not committed, not on test or live.

1. **You:** Supabase dashboard (test, then live) > Authentication > Emails > SMTP Settings: turn on custom SMTP with Resend (host `smtp.resend.com`, port 465, user `resend`, password = the Resend API key, sender `no-reply@denso.co.ke`, name `Denso`). Website sign-up, sign-in link and password-reset emails then come from Denso, not from Supabase.
2. **You:** same place > Email Templates: in Confirm sign up, Magic link, Reset password and Change email, delete any Supabase wording and end each one with "Powered by Denso". Send a password reset to yourself from a shop website: it should show no Supabase name.
3. Deploy the functions: `npx supabase functions deploy website-domain email-admin`, then `npx supabase functions deploy email-drain send-email email-webhook --no-verify-jwt`. Then send any test email from Email > Templates: its footer should say "Powered by Denso".
4. Ship the app and website to test, then `npm run promote`. The shop website footer should show "Powered by Denso".

## Email > Mailboxes: tabs and app roles (2026-12-03)

Mailboxes are scrolling tabs (one mailbox at a time), the header text is one line, and "Who else reads it" offers only the app's roles (Manager, Cashier, Rider) in a 2-column grid (3 on wider screens). The database already enforces it (`fn_email_mailbox_access`, `email_inbox_save_mailbox`), so no database change. Only `src/features/email/MailboxesScreen.tsx`; `tsc` clean. Not committed, not on test or live.

1. Ship to test (`ship`), open Email > Mailboxes on a phone. The tabs should scroll sideways and the boxes should sit in 2 columns.
2. Tick Rider on Orders, Save, sign in as a rider with "Read the email inbox" on in Roles. The Orders mailbox should be the only one they see.
3. `npm run promote` to live.

## Hidable shift bar (2026-12-03)

Swipe the shift bar left or right (or tap its X) to hide it; it comes back by itself after 2 hours. "Still working?" and the auto clock-out notice can't be hidden. Only `src/components/ClockBar.tsx`; `tsc` clean. Not committed, not on test or live.

1. Run `npm run dev`, swipe the green "On shift" bar sideways. It should slide away and stay hidden after a reload.
2. To check that it comes back, run `localStorage.setItem('clockbar.hiddenUntil', Date.now() + 60000)` in the browser console and reload. The bar should reappear within a minute.
3. Ship with the next release to test, then `npm run promote`.

## Denso domain, shop SEO, own domains, branded email (2026-12-03)

Every shop is findable on its own: up to 5 own addresses with one home (others 301 there), old platform domain forwards to `denso.co.ke`, category and running-campaign pages listed, per-page titles, sharing text, verification codes, hide-from-search, opt-in shop directory at `/shops`, launch checks, IndexNow, Search Console steps and statuses, a crawlable "Powered by" link, http to https. Businesses on `own_domain` can send email from their own domain once Resend verifies it. Report with Cloudflare settings, costs and options: [DENSO_DOMAINS_SEO_EMAIL.md](DENSO_DOMAINS_SEO_EMAIL.md). Decisions: [DECISIONS-2026-12-03-denso-seo.md](DECISIONS-2026-12-03-denso-seo.md).

Migration `20261226001_denso_domains_seo_email.sql`. Tests: `domains_seo_test.sh` 69/69, `tenants_test.sh` 124/124, `website_test.sh` 53/53, `npm test` 133 passed, `tsc` and `deno check` clean. Not committed, not on test or live. Untested for real: Cloudflare hostname issuance, Resend domains, IndexNow, the new screens in a browser.

1. **You:** approve the costs in the report, section 7 (Cloudflare for SaaS free to 100 own domains then $0.10 each a month; Resend Pro $20/month for up to 9 branded businesses, Scale $90/month beyond).
2. [x] Done 2026-12-03 (zone Active, Always Use HTTPS on, TLS 1.2, certificate covers `*.denso.co.ke`). **You:** add `denso.co.ke` to Cloudflare and set its nameservers at the .co.ke registrar. Add DNS records AAAA `*` → `100::` (proxied) and AAAA `customers` → `100::` (proxied). SSL/TLS: Always Use HTTPS on, minimum TLS 1.2. The zone should show "Active".
3. [x] Done 2026-12-03 (fallback origin active). **You:** SSL/TLS → Custom Hostnames: enable Cloudflare for SaaS, fallback origin `customers.denso.co.ke`. Create an API token with Zone → SSL and Certificates → Edit on `denso.co.ke` only.
4. Test done 2026-12-03; live still to do. Set function secrets on test, then live: `npx supabase secrets set CF_SAAS_ZONE_ID=<denso zone id> CF_SAAS_API_TOKEN=<token>`. Before that, check for own domains on the old zone: `select hostname, status from website_domains;` (report section 10, step 5).
5. Apply on test: `npm run ship` (test). Then run `bash supabase/tests/website/domains_seo_test.sh` against a rebuilt local DB again if the migration changed.
6. [x] Done 2026-12-03 (v1.13.0 live; test routes re-applied by hand after the live deploy dropped them). Domains split 2026-12-03 (owner): **live = `denso.co.ke`, test = `interlockingblockbuilders.co.ke`**. Live Workers (`wrangler.jsonc`) route only denso.co.ke; test Workers (`wrangler.test.jsonc`) route interlockingblockbuilders.co.ke; app builds pick the domain from `VITE_UPDATE_CHANNEL`. Routes apply on each web deploy (`wrangler triggers deploy`). After `npm run promote`, check in Cloudflare → Workers that `interlockingblockbuilders.co.ke`, `www.`, `app.` and both `*` routes point to the `-test` Workers; if live still holds them, rerun `npx wrangler triggers deploy -c wrangler.test.jsonc` and `-c website/wrangler.test.jsonc`. `https://denso.co.ke` should show the live plans page, `https://interlockingblockbuilders.co.ke` the test one.
7. Deploy the functions (test, then live): `npx supabase functions deploy website-domain email-admin`, then `npx supabase functions deploy email-webhook email-drain send-email --no-verify-jwt` (as in `supabase/config.toml`). `supabase functions list` should show the new versions.
8. **You:** live only, after promote (v1.13.0 is live, so now): Console → Settings → Name & addresses: Platform domain `denso.co.ke`, App address `https://app.denso.co.ke`, Own-domain target `customers.denso.co.ke`, Old platform domains empty (interlockingblockbuilders.co.ke is now test, so it does not forward). Test keeps `interlockingblockbuilders.co.ke` (already set). `https://<a shop>.denso.co.ke` should open that shop.
9. **You:** Supabase → Authentication → URL Configuration: on live add `https://*.denso.co.ke/**` and `https://denso.co.ke/**`; on test keep `https://*.interlockingblockbuilders.co.ke/**` and `https://interlockingblockbuilders.co.ke/**`. Site URL: live `https://denso.co.ke`, test `https://interlockingblockbuilders.co.ke`. Google Cloud → OAuth client: add `https://denso.co.ke` and each shop address as JavaScript origins.
10. On test, Website → Search engines → Get found → Check the live website. All six checks should be green for a published shop. Press Send pages to IndexNow: "N pages sent" should show.
11. On test, Website → Address and publishing → connect a real test domain (e.g. `shop.<a domain you own>`), add the CNAME and TXT records shown, press Check now until "Working". Then Make home: the free address should forward to it, and its `sitemap.xml` should list only that domain.
12. **You:** Resend → API Keys: make sure the key in `RESEND_API_KEY` has full access (domains). Resend → Webhooks: add `domain.updated` and `domain.deleted` to the existing `email-webhook` endpoint.
13. On test, Email → Settings → Email from your own domain: add a test domain, add Resend's records, Check now until "Verified". Send a test email from Email → Templates: it should come from `orders@<that domain>` (or the kind's mailbox).
14. **You:** Google Search Console: add Domain property `denso.co.ke` (TXT record in Cloudflare), submit `https://denso.co.ke/sitemap.xml`; do not use Change of Address on interlockingblockbuilders.co.ke (it is the test domain now); add a `Disallow: /` robots rule or noindex there if Google should not list test shops. Paste the URL-prefix HTML code into Console → Settings → Google verification code if you use that method.
15. **You:** Console → Settings → turn on Shop directory when the first shops have opted in. `https://denso.co.ke/shops` should list only them.
16. Live: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`.

## One login at many shops, Google sign-in, promotion pages, branch switcher (2026-12-03)

Website: a customer of shop A who signs in on shop B is no longer shown shop A's account there (it used to show A's points, orders and messages, and ordering failed). Shop B now offers "Join <shop B>" (a new customer record at B; nothing from A comes along). Orders switch branch and save in one transaction, so another tab can't send an order to the wrong branch. Google buttons only show when the provider is on; Google sign-in comes back to the same page on the same shop address; One Tap signs returning Google users in automatically and is switched off at sign-out. Account → Profile lists "Your other shops". Promotion pages: `/promotions/<address>` (old `/promo/` links still work), found by address whatever the pictures' placements (the "This offer is not running" bug), countdown in the last week, address fixed once published, and running campaigns tag their products with their offer label. App: the workspace sheet shows "Branches of <company>" apart from "Other businesses".

Migrations: `20261225001_shop_access_promo_pages.sql` (safe) and `20261225002_customer_join_shop.sql` (**needs the owner's approval first**). Tests: `supabase/tests/website/shop_access_test.sh` 28/28, `marketing_test.sh` 122/122, `npm test` and both `tsc` pass. Not committed, not on test or live.

1. Done 2026-12-05: `20261225002` is deleted. Per-company shopper logins (Part C, above) replace it; skip this step.
2. **You:** in Supabase → Authentication → URL Configuration, add the redirect URLs `https://*.interlockingblockbuilders.co.ke/**` and each shop's own domain (`https://<domain>/**`), on test and on live. In Authentication → Providers → Google, check it is on with the same Web client ID as `VITE_GOOGLE_CLIENT_ID`. In Google Cloud → Credentials → that client, add each shop address under Authorised JavaScript origins (One Tap needs them).
3. Apply on test: `npm run ship` (test). Then sign in with Google on one test shop, open a second test shop of another company: it should say "Shop at <shop>" with a Join button, not show the first shop's orders. Press Join, place an order, and check it appears only in the second shop's Online Orders.
4. On test, publish a campaign with a page address and only a home banner picture. Open `/promotions/<address>`, refresh it, and open it on a phone: the offer should show, not "This offer is not running". Try changing the address: the app should refuse.
5. Deploy the website: `bash scripts/deploy-web.sh website` (CI does it on release).
6. Live: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`.

## Advisor button, camera fix, problem reports, regular-order pauses (2026-12-03)

Home advisor is now a floating button (hidden by default). Camera works with one laptop webcam and stops cleanly. Report a problem was failing on every report (`service_role` had no rights on `problem_reports`); reports are now saved first, the alert result is kept, and failed alerts can be sent again (About → Your reports, and Console → Problem reports). Regular orders get Pause (date range, number of days, chosen days, until resumed), Resume, editing of the product and how often, a Manage list with filters and bulk pause/resume, and a history of every change. Migrations `20261224001` and `20261224002`; tested on a local DB (`pauses_test.sh` 41/41, `regular_orders_test.sh` same 58/7 as before, the 7 are an outdated refund test).

1. Apply on test first: `npm run ship` (test). Then open Regular Orders → Manage orders in Denso Test, pause a customer from a date to a date, and check that those days show "paused" under By day and that Delivered is not offered.
2. Deploy the function: `npx supabase functions deploy ops-alert --no-verify-jwt` (test, then live).
3. On test, About this app → Report a problem → send one. "Report saved" should appear with a PR- reference, and a Telegram message should arrive. With Telegram secrets missing, the report should show under Your reports as not sent, with Send again.
4. Live: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`.
5. **You:** on a laptop, open any picture uploader → Webcam. The webcam should show with no switch button, and the camera light should go out after a photo or Cancel. On a phone, the back camera should open and the switch button should change to the front camera. Block camera access once and check that the message and the "Upload a photo instead" button appear.
6. **You:** on Home, the advisor shows only as the round button (bottom right) and opens and closes from it, the X, a tap outside or Back.

## Money integrity: offline sales, M-Pesa proof, refunds, reconciliation (2026-12-03)

Audit of every money path, checked on a test database built from the migrations. Fixed:
- **M-Pesa counted twice.** A till confirmation that arrived after the sale carrying its code (an offline sale synced first, or a late callback) stayed "unclaimed", and "Walk-in payment" then added the same money again. It now links itself to that sale, and recording it as a walk-in or customer payment is refused.
- **Removed sales.** Removing (voiding) a sale took it out of the books but left its money on the Payments balance and its goods out of stock. Now money, stock and books all reverse together. Credit sales and refunded sales can't be removed.
- **Refunds.** Cash can no longer be paid back on a credit sale nobody paid. A retried refund is never recorded twice. An M-Pesa, Airtel, bank or card refund counts as paid only with the code of the money sent back; until then it is **To pay** (books: "Refunds to pay"), and it can be paid later from any account or marked failed.
- **Offline sales the server refuses** (wrong or used payment code) are kept on the phone, marked, reported to the business, and can be fixed or dropped with a reason. A sale retried after a lost reply returns the saved sale instead of making a second one.
- **Reconcile** tab on Unclaimed Payments: every difference between Safaricom's records, sales, refunds, balances and the books, with its age and the action that resolves it.
- The unclaimed payments under the sale read **Name : KSh 500.00 — CODE**, with the full date, time and code on hover, or on tap on a phone.

Migration `20261224003_money_integrity.sql`. Tests: `supabase/tests/payments/money_integrity_test.sh` 120/120. The other payment and sales suites pass. `npm test` passes, and so does `tsc`. Not committed, not on test or live. No edge function changed.

1. Commit, then send to test: `npm run ship`. The run should show "Database and functions (test)" green.
2. Check grants on the test project: `SUPABASE_TARGET=test bash scripts/check-live-grants.sh` (with the folder linked to the test project). It should print no problems.
3. In Denso Test, M-Pesa sale saved first: turn the phone's data off, ring up an M-Pesa sale with a real code from a KSh 1 payment to the till, then turn data on. The red bar should say the sale synced. Unclaimed Payments > Till payments should show that code as **Matched**, not Unclaimed.
4. In Denso Test, refused sale: offline, ring up M-Pesa with a code already used, then go back online. The red bar should say "1 sale refused by the server, tap to fix". Tap it, fix the code, and it should sync. Do it again and drop the sale instead: Reconcile should no longer list it.
5. In Denso Test, refunds: refund part of an M-Pesa sale by M-Pesa with no code. The toast should say "Refund to pay". The Sales Log should show "Partly refunded … to pay out". Reconcile > "Refund agreed, not paid out yet" > Pay out: choose Bank, enter a reference, then Paid. The Bank balance on Payments should go down by that amount, and Finance > Books should show "Refund … paid (Bank)".
6. In Denso Test, open Unclaimed Payments > Reconcile. Every item should have an action or an explanation. "Payments balance differs from the books" should not appear for a new test shop.
7. When Denso Test is good: `npm run promote`, type `live`. Then run `bash scripts/check-live-grants.sh`. It should print no problems.
8. **You:** after it is live, open Reconcile on each real shop once. Any "Money received, its code is on a sale but not linked" rows are old double-count risks: tap **Link to sale** on each. Any "Payments balance differs from the books" rows come from sales removed before this fix: count the money and record the count in Finance > Books > Checks.

## Test-first release pipeline, private Denso Test (2026-12-01)

Nothing reaches the shops untested. `npm run ship` sends to test only; `npm run promote` moves `main` to the exact tested commit, which then builds for live under the same version (Denso Test 1.13.0-N goes live as Denso 1.13.0). Denso Test installers are private: R2 bucket `denso-test-builds` behind the `denso-test-downloads` Worker, for test staff only. Details: `docs/RELEASE_PIPELINE.md`.

Already done on GitHub (2026-12-01):
- `ISMS` renamed to `denso` and made private.
- `kaykays-releases` renamed to `denso-release`, with a new README.
- All old releases and tags deleted except `v1.12.0`.
- Test releases and the old update branches deleted.
- `RELEASES_REPO` set to `KIMGITO/denso-release`.

The old links redirect, and 1.12.0 apps still update. GitHub Actions now applies migrations and deploys every edge function too: to the test project on `test`, and to live on `main`, before anything is published. The code change (workflow, Worker, migration `20261223003_test_app_downloads.sql`, `promote`, `verify_jwt` for six functions in `config.toml`) is not committed yet.

1. [x] **You:** Cloudflare dashboard > R2 Object Storage > enable R2. Done 2026-12-01 (run 46647412690 staged installers in R2). The free plan includes 10 GB. Cloudflare asks for a payment method on file.
2. [x] Done 2026-12-01. **You:** Cloudflare > My Profile > API Tokens > edit the token stored in the `CLOUDFLARE_API_TOKEN` secret > add **Account > Workers R2 Storage > Edit** > Save. The token value stays the same, so no GitHub change is needed.
3. **You:** live Supabase account > Account > Access Tokens > generate one named `github-actions`. Then run `gh secret set SUPABASE_ACCESS_TOKEN -R KIMGITO/denso` and paste it. Then run `gh secret set SUPABASE_DB_PASSWORD -R KIMGITO/denso` and paste the live database password (Project Settings > Database).
4. [x] Done 2026-12-01 (run 46663424709 linked and pushed to test). **You:** do the same on the test project's account (a different Supabase login): `gh secret set TEST_SUPABASE_ACCESS_TOKEN -R KIMGITO/denso` and `gh secret set TEST_SUPABASE_DB_PASSWORD -R KIMGITO/denso`. The test password is the one inside `DATABASE_URL` in `.env.test`. 2026-12-01: run 46654129682 failed at "Link the test project" with "Invalid access token format. Must be like `sbp_...`". The `TEST_SUPABASE_ACCESS_TOKEN` saved there is not a personal access token (probably an API key). Set it again with a token that starts with `sbp_`, then run `gh run rerun 46654129682 --failed`. "Link the test project" should turn green. Check that the live `SUPABASE_ACCESS_TOKEN` also starts with `sbp_`.
5. [x] Done 2026-12-01: run 46663424709 applied 20261223003 + 004, deployed 30 functions, published test-v1.13.0-159. Send everything to test: `npm run ship`. The run should show "Database and functions (test)" green, with "30 edge functions deployed to test" in its summary, and end with "Denso Test 1.13.0-N is published and private".
6. [x] Done 2026-12-01 (401, "Sign in to Denso Test to get its updates."). Check it is private: open https://denso-test-downloads.kimanthidennis02.workers.dev/latest.json in a browser. It should say "Sign in to Denso Test to get its updates."
7. **You:** uninstall the old Denso Test on each device. It reads GitHub, which no longer has test builds. Then sign in to the test web app (kaykays-app-test...workers.dev) > About > Updates, and install from the links there. Denso Test then updates itself while you are signed in.
8. Optional, test system invites: `npx supabase secrets set --project-ref alydvbkyxylthxmwsibe APP_MANIFEST_URL=https://denso-test-downloads.kimanthidennis02.workers.dev/latest.json APP_DOWNLOAD_URL=https://kaykays-app-test.kimanthidennis02.workers.dev`. Invites from the test system then send people to the test web app, not to live downloads.
9. When Denso Test is good: `npm run promote` and type `live`. The main run should pass "Only tested commits go live", then "Database and functions (live)", and publish v1.13.0 to `denso-release`. A phone on 1.12.0 should update to 1.13.0 by itself.
10. **You:** watch GitHub > Settings > Billing and plans > Actions minutes for the first month. The private repo gets 2,000 free minutes, about 25 to 30 changes.

## Email inbox: receive and answer emails, mailboxes by role (2026-12-01)

Emails people send to a business arrive in Admin > Email > Inbox, and staff answer from the same address:
- **Routing.** Every business email has a Reply-To like `orders+<business key>@<inbound domain>`, so replies land in that business's Orders mailbox.
- **Mailboxes.** Support, Info, Orders, Payments, Billing, Purchasing, Welcome, Feedback, Offers, Messages and Team, each read by the roles ticked in Email > Mailboxes. Owners and Admins read all of them.
- **Permissions.** Two new ones: `email.inbox` (read) and `email.reply` (answer). Managers and Cashiers get both by default. Cashiers only read Orders.
- **Counter.** Unread conversations show on the Email menu item and on Inbox, updating live.
- **Platform inbox.** Plain `support@<domain>` and similar addresses go to the platform inbox in Console > Email, for platform admins only.
- **Safety.** Spam blocks the sender, more than 30 emails an hour from one sender are dropped, and attachments are kept in the private `email-inbox` bucket.

Docs: `docs/EMAIL_SYSTEM.md` > Inbox. Migration `20261223002_email_inbox.sql` passes on the test DB (inbox test 71/71, email test 55/55, grants check clean, `npm test` and render tests pass). It needs `20261223001` first. It is not on the test project or live, and is not yet committed.

1. Finish steps 1, 2 and 4 of "Email system" below first (migration 20261223001, functions, webhook secret).
2. Apply to the test project: `npx supabase db push` while linked to the test project.
3. Deploy the changed functions to the test project: `npx supabase functions deploy email-drain`, then `npx supabase functions deploy email-webhook --no-verify-jwt`.
4. **You:** choose the domain that receives mail. Recommended: a subdomain such as `mail.kaykays.com`, so any mail you already get at kaykays.com is not affected. Emails still come from `support@kaykays.com`; only the reply address uses the subdomain. Use the root domain only if nothing else receives mail there.
5. **You:** Resend > Domains > add the domain (or open the existing one) > Receiving section > turn **Enable Receiving** on. Add the MX record it shows (copy the value from the dashboard) at your DNS provider with the lowest priority number on that name. Click "I've added the record" and wait until it shows Verified.
6. **You:** Resend > Webhooks > open the `email-webhook` endpoint from step 4 of "Email system" and tick **email.received** as well. Use the same URL and the same secret.
7. **You:** Resend > API Keys: the key in `RESEND_API_KEY` must have **Full access**, because reading received mail needs it. If it is "Sending access", create a full-access key and run `npx supabase secrets set RESEND_API_KEY=re_...`.
8. **You:** Console > Email > Mailboxes > "Domain that receives mail": enter the domain from step 4 and Save. Each business's Email > Mailboxes now shows its addresses.
9. Test: in the test app, open Admin > Email > Mailboxes and copy the Orders address. Send an email to it from your phone. Within a minute it should show in Inbox, and the Email menu should show 1. Reply from the app. The reply should arrive from `orders@...`. Answer it from your phone, and the answer should join the same conversation.
10. Test permissions: sign in as a Cashier. They should see only Inbox, with only Orders. A Rider should not see Email at all.
11. Live: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should print no problems. Then deploy the same 2 functions (the webhook with `--no-verify-jwt`), and repeat steps 6 to 8 for the live project if it uses a different Resend key or webhook.
12. Release the app (Inbox screens, Mailboxes, menu counter). Older apps keep working; they just don't show the inbox.

## Email system: registry, outbox statuses, PDFs, Email screens, invitation downloads (2026-12-01)

One email system for the platform and every business:
- **Registry and design.** 48 email kinds in `email_kinds`, all with one design (white card, amber, 600px, plain-text copy).
- **PDFs.** Made on the server from the saved record, for quotes, invoices, credit notes, receipts, statements, purchase orders and subscription receipts.
- **Statuses.** Waiting, sending, accepted, delivered, opened, bounced, failed and not sent are kept apart, with Resend webhook events moving them.
- **Screens.** Admin > Email (Templates, Automation, Logs, Settings) and Console > Email. Profile has "Work emails I get". Email buttons are on documents.
- **Invitations.** Sent by the database, with Android, Windows (.exe) and Linux downloads.

Docs: `docs/EMAIL_SYSTEM.md` (all 145 emails in the brief and what happened to each) and `docs/DECISIONS-2026-12-01-email.md`.

Migration `20261223001_email_system.sql` passes on the test DB (email test 55/55, permissions 38/38). It is not on the test project or live. Uncommitted.

1. Apply to the test project first: `npx supabase db push` while linked to the test project, then check that Admin > Email opens in `npm run dev`.
2. Deploy the functions to the test project: `for f in email-drain send-email auth-otp email-admin; do npx supabase functions deploy $f; done`, then `npx supabase functions deploy email-webhook --no-verify-jwt`.
3. On the test app, invite yourself to a branch. Within a minute an email should arrive with the code and three download buttons. Email > Logs should show it as "Accepted".
4. **You:** Resend dashboard > Webhooks > Add endpoint: `https://<project>.supabase.co/functions/v1/email-webhook`, with events `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained` and `email.opened`. Copy the signing secret, then run `npx supabase secrets set RESEND_WEBHOOK_SECRET=whsec_...`. Do this once for the test project and once for live. The test invitation in Logs should then move to "Delivered".
5. Optional: `npx supabase secrets set WEB_APP_URL=https://<app address>` (the sign-in link in emails) and `APP_MANIFEST_URL=<latest.json URL>` if the release manifest moves. Without them, the defaults in `shared/email/downloads.ts` are used.
6. Check a document on the test app: open a quote and choose more > Email with PDF, sending it to your own address. The PDF figures should match the quote on screen.
7. Live: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should print no problems.
8. Live: deploy the same 5 functions as in step 2 (the webhook with `--no-verify-jwt`).
9. Release the app. Until then, old apps still call `send-email` for invitations. That call now only says "queued" without sending, so the database trigger sends the one email.
10. **You:** turn on the emails you want in Admin > Email > Automation. Sale receipts, debt reminders, purchase orders and supplier payments are off by default.

## Test environment: test database and the Denso Test app (2026-11-30)

A separate test project (`alydvbkyxylthxmwsibe`, eu-west-1) and a separate app, so new features are tried without touching shops (fixes REL-01, WEB-03). Its keys are in `.env.test` (git-ignored). All migrations and `seed_quick.sql` are loaded (owner on the test DB: `Admin@123`; others in `supabase/SEED_LOGINS.md`).

- `npm run dev` and `npm run website:dev` now use the test DB (`--mode test` reads `.env.test`); `npm run dev:live` / `website:dev:live` for live.
- Push to the `test` branch builds **Denso Test** (Windows, Linux, Android) in `release-and-deploy.yml`: app id `com.isms.app.test` / `com.kaykays.app.test`, blue TEST icons, installs next to Denso. Published as a pre-release `test-vX.Y.Z` in `KIMGITO/kaykays-releases`; Test apps update from the `update-manifest-test` branch only. Web goes to Workers `kaykays-app-test` and `kaykays-website-test` (`wrangler.test.jsonc`, `website/wrangler.test.jsonc`). The run stops if the TEST_ secrets are missing or point at live.
- Made by `scripts/apply-channel.mjs test` in CI; icons from `scripts/make-test-icons.py`.

1. [x] Load migrations and test data into the test DB. Done 2026-11-30.
2. [x] Functions on the test project: all there (checked 2026-12-01). Was: finish the functions on the test project (only 3 of 28 are there): run the deploy loop from the reply of 2026-11-30, logged in to the account that owns the test project. Check: `curl -s -o /dev/null -w "%{http_code}" -X OPTIONS https://alydvbkyxylthxmwsibe.supabase.co/functions/v1/chat` gives 200.
3. [x] Service key in `.env.test`; test DB Vault has `project_url` + `service_role_key`; test function secrets copied from live: FIREBASE_SERVICE_ACCOUNT, RESEND_API_KEY, SMTP_*, VITE_AI_NAME (2026-12-01). Telegram not copied (keep test alerts out of the live chat). Was: copy the **secret** key into `.env.test` after `SUPABASE_SERVICE_ROLE_KEY=`.
4. [x] (set 2026-12-01) add the two GitHub secrets for the Test app (values from `.env.test`): `gh secret set TEST_SUPABASE_URL --body "https://alydvbkyxylthxmwsibe.supabase.co"` and `gh secret set TEST_SUPABASE_ANON_KEY` (paste the publishable key when asked).
5. [x] Commit and push this change to `main` (a normal live release follows; nothing in it changes the live app's behaviour).
6. [x] (test-v1.13.154 built 2026-12-01) Create the test branch: `git checkout -b test && git push -u origin test`. In GitHub Actions, "Release and Deploy" should run on `test` and Telegram should say "Denso Test 1.12.N is ready".
7. **You:** install Denso Test once by hand from the pre-release at https://github.com/KIMGITO/kaykays-releases/releases (the `test-v...` one). Sign in with `admin@kaykays.test` / `Test1234!`; it should show "KayKay's Milk". It updates itself after that.
8. **You:** relink the CLI to live before any live push: `npx supabase login` (live account), then `npx supabase link --project-ref orhryivuocsjxkwbhfni`. Until then `db-push.sh`, `check-live-grants.sh` and `npm run ship` (live) stop with "not linked to the live project".
8b. **You:** test project → Authentication → URL Configuration: add the test web addresses printed by step 6 (`https://kaykays-app-test.<subdomain>.workers.dev` and the website one) to Redirect URLs, so sign-in emails link back to the test site.
9. **You (optional, for push notifications in Denso Test):** Firebase console → the same project → Add app → Android, package `com.kaykays.app.test`. Download the new `google-services.json` (it holds both apps) and run `gh secret set GOOGLE_SERVICES_JSON < google-services.json`. Until then the Test app builds without pushes (the run shows a warning).

## Console AI: any provider, key in the console, Test, caps; console scroll fix (2026-11-30)

Console → AI picks any provider (Gemini, OpenAI, Claude, Hugging Face, DeepSeek, Groq, OpenRouter, Mistral, xAI, Together, or any OpenAI-compatible address), the model and the API key (kept server-side, never readable by the app). Hugging Face key rotation (HF_TOKEN_A..E) and the hidden fallback to other providers are removed: one provider, one key. A Test box really calls the AI. "Use today and limits" lists each company's use against its daily cap; a cap now also cuts off own-key plans. Console header stays put and the page and section list scroll inside the screen. Migration `20261222001_platform_ai_any_provider.sql` (dry-run OK on a test DB), not on live. Uncommitted.

1. [x] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. Done 2026-11-30.
2. [x] Deploy the functions that use the AI: `for f in ai-config chat bi-analyze area-advisor complaints customer-assistant; do npx supabase functions deploy $f --no-verify-jwt; done`. Done 2026-11-30.
3. **You:** Console → AI: choose the provider, type the model (e.g. `gemini-2.5-flash`), paste the key, press **Test**. It should say "Working" with a reply. Then **Save AI settings**.
4. **You:** Ask the assistant something in a business. It should answer, and Console → AI → "Use today and limits" should show 1 more for that company.
5. Optional: remove the old secrets `npx supabase secrets unset HF_TOKEN_A HF_TOKEN_B` once step 3 works.

## Staff menus follow the database's role rules (2026-11-30)

Invited staff (Cashier, Manager, Rider) now get their menus, the phone's More sheet and screen locks from `my_permissions` (the database's own answer: Roles-screen choices, then the DB defaults), the same rule `has_permission` enforces. Before, the app used its built-in list or a copy saved on the device, which could differ from what the database allowed. Also fixed a missing `</div>` in `SupportAccessCard.tsx` that stopped the app building. No database change. Uncommitted. The More-sheet complaint was not reproduced on a device.

1. [x] Commit and release the app (web deploy plus the next Android build). Done 2026-11-30 (v1.11.0).
2. **You:** sign in on a phone as an invited Cashier, tap **More**. The sheet should open listing Customers, Inventory, Payments & Expenses, Petty Cash, My Profile and About.
3. **You:** on Roles, untick Customers for Cashier and save. On the cashier's phone, Customers should disappear from More within a few seconds. Tick it again afterwards.
4. If More still does not open in step 2, send a screen recording and the role name shown under the name at the top of More.

## Kim, the business advisor, at the top of Home (2026-11-30)

Home now opens with Kim (the AI name from `VITE_AI_NAME`): a verdict, the scorecard from the books, **Going well** and **Weak spots**, what to do this week (with why and an Open button), what happened, cash and watch-outs. It runs by itself once Home's figures load and keeps the answer for 6 hours per business and period; the refresh button reads again, the box asks a question. `bi-analyze` now also reads sales per worker, shifts and hours, website orders by status, customer feedback and ratings, website reviews and unmatched mobile money (`supabase/functions/shared/appFacts.ts`, each read with the person's own access). Owners whose plan has no AI see a "Needs AI on your plan" line instead of nothing. Advice amounts now show 2 decimals (`ksh` in `shared/books.ts`, also used by area-advisor). No database change. Uncommitted.

1. [x] Deploy the functions: `npx supabase functions deploy bi-analyze --no-verify-jwt` and `npx supabase functions deploy area-advisor --no-verify-jwt`. Done 2026-11-30.
2. [x] Release the app and deploy the web app. Done 2026-11-30 (v1.11.0).
3. [ ] Test: as owner, open Home. The Kim card should be first, say "Kim is reading the figures…", then show a verdict with Going well and Weak spots. Switch to This week and back: the first period should show at once (kept copy).
4. [ ] Test: ask "Who sold the most?" and press Ask. A "Your question" box should answer with a staff name from the sales.
5. [ ] If the card shows "Kim could not be reached": check Settings → AI is set up for the business and the plan includes AI (Business management → plan).

## Buying approval limits: real roles, approvers told by name (2026-11-30)

Buying → Settings now has limits only for Manager, Cashier and Rider (the roles staff can actually be given). Each row shows how many people have that role and whether it can order or approve. A new **Who approves** list shows each approver and their limit. "Purchase needs approval" and "Transfer needs approval" now go only to the people whose own limit covers the amount, never to the person who placed it. Migration `20261221001_buying_approval_roles.sql` (removes limits saved for other roles). Test: `supabase/tests/buying/approval_limits_test.sh` (24 pass). Uncommitted.

1. [x] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. Done 2026-11-30.
2. [x] Release the app and deploy the web app. Done 2026-11-30 (v1.11.0).
3. [ ] Test: as owner, Buying → Settings. Only Manager, Cashier, Rider should show, each with "N people   ...", and Who approves should list you as "Any amount". Set Manager to 1,000 and save.
4. [ ] Test: as a manager, place a purchase over KSh 1,000. It should say it waits for approval; the owner's phone should get "Purchase needs approval" and the manager should not. The owner approves it in Buying → Approvals.

## Promotion type picker scrolls sideways (2026-11-30)

Promotions → New promotion: the Type cards are one row that scrolls sideways (the chosen card stays in view) instead of a tall grid. Shared `ChoiceGrid` has a new `scroll` option. Uncommitted.

1. [x] Release the app and deploy the web app. Done 2026-11-30 (v1.11.0).
2. [ ] Test on the phone: Promotions → New promotion. The Type cards should be one row; swipe it sideways and tap a card at the end. It should stay selected and in view, and the form below should start higher up.

## Join code download, top bar profile and search pill (2026-11-30)

Join code "Download" now saves the picture straight to a folder (phone: Documents, desktop app: Downloads, browser: its download folder) with no share sheet, then shows "Download complete   Saved to ...". "Share" opens the share sheet only. Top bar: search is a wide pill in the middle (a tappable pill on phones), the bell sits next to a new profile button the same size as the other buttons. New desktop command `save_download` in `src-tauri/src/lib.rs`. Uncommitted.

1. [x] Release the app and deploy the web app (the desktop save needs the new build). Done 2026-11-30 (v1.11.0).
2. [ ] Test on the phone: Workers → Join code → Download. A "Download complete   Saved to Documents/join-code-....png" toast should show, no share sheet, and the file should be in Files → Documents. Tap Share: the share sheet should open.
3. [ ] Test on Windows: Download should show "Saved to C:\Users\...\Downloads\join-code-....png" and the file should be there.

## Workers saved per business, one login in many businesses, switching checked by the server (2026-11-30)

Each business now keeps its own worker record (name, phone, picture, employee number, job title, department, status, schedule, start date, and pay in a private table only `staff.pay` can read). Editing a worker no longer changes their account or their other businesses. Saving is one call (`save_team_member`) with no session reload; a failure keeps the form open with the wrong box marked ("This phone number is already used by Carl on your team."). Accepting an invitation never renames an existing account and never changes the role of someone already in the business. Removing someone closes that business's record only (account and other businesses stay); people can leave a business themselves. The switcher (side menu / top bar, and the start-up chooser) lists every business with the role in each, asks the server (`open_workspace`) before switching, and shows Platform administration as its own entry. Migration `20261220001_worker_profiles_workspaces.sql`; DB test `supabase/tests/saas/memberships_test.sh` (94 pass); all 37 DB suites and `npm test` pass. Uncommitted.

1. [x] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should list no problems. If the push prints "employees_business_phone_excl not made", two current workers of one branch share a phone number on live: the app still refuses new duplicates, but tell the developer so the old pair can be fixed and the rule added. Done 2026-11-30.
2. [x] Release the app and deploy the web app (the switcher, Workers form and join messages are app changes; older apps keep working through `update_team_member`). Done 2026-11-30 (v1.11.0).
3. [ ] Test saving (desktop): Workers → edit a cashier → give them employee number `T-1` and Save. A green "Saved …" toast should show at once (no reload). Edit a second worker, type `t-1`, Save: the form should stay open with everything you typed, and the Employee number box should say it is already given to the first worker.
4. [ ] Test a failed connection: edit a worker, turn Wi-Fi off, Save. The message should say nothing was saved and your changes are still there; turn Wi-Fi on and Save again.
5. [ ] Test pay privacy: as Owner set a worker's pay; sign in as a Cashier: Workers should show no pay for anyone.
6. [ ] Test two businesses with one login: from business A invite an email that already has an account in business B (a different company). They enter the code from My Profile → Join: they should join without a new account, keep their name, and the switcher should list both businesses with a different role in each. Switch on a phone (about 400 px) and on desktop: the team, menu and data should change to the other business with no sign-in.
7. [ ] Test removal: remove that person from A. On their device A should disappear from the switcher within a minute (or at once on reload), B should still open, and their sign-in should still work.

## Pending-activity badges on the menu and phone bar (2026-11-30)

Round count badges (1-9, then "9+", hidden at 0) on POS (held carts), Sales Log (offline sales not yet sent), Unclaimed (till payments to sort out), Transfers (stock to receive + requests asked of this branch) and Notifications (unread). The phone "More" button adds the real counts of the screens inside it. Opening a screen changes no record; a count drops only when the work is done (or, for notifications, when read). No database change. Uncommitted.

1. Run `npm run dev`, open the app at desktop width, then at about 400 px (phone) and 800 px (tablet). Hold two carts on POS: POS shows 2 on the side menu and on the bar/More.
2. On the phone width, put a screen with a count inside More (e.g. Transfers with stock on the way). The More button shows that count, and the row inside More shows it too.
3. Switch branch. Held carts and transfer counts change to the new branch's numbers, with nothing carried over.
4. Later (needs DB work): Deliveries, Online orders and Regular orders have no live count store yet, so they show no badge.

## Mobile money detected from the phone number; prompts at the till (2026-11-30)

M-Pesa or Airtel Money now comes from the number typed (07…, 01…, 254…, +254…), with the logo beside it, on Payment Prompts, at the till (POS and Quick Sale: "Prompt the customer's phone") and at website checkout. A network that isn't connected or switched off shows read-only with "pay manually or use another number". "Number moved network?" handles ported numbers. The servers refuse a number on the other network unless it is marked moved. A paid till prompt fills in the method and code; the sale claims the money (M-Pesa through the till queue; Airtel held, recorded as a walk-in payment after 30 minutes if no sale used it). Migration `20261219002_mobile_money_detection.sql`; DB test `supabase/tests/payments/till_prompt_test.sh` (39 pass). Uncommitted.

1. [x] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should list no problems. Done 2026-11-30.
2. [x] Deploy the functions: `npx supabase functions deploy mpesa-payments airtel-payments customer-checkout payment-sweep`. Payment Prompts should then refuse an Airtel number sent as M-Pesa ("This looks like an Airtel number"). Done 2026-11-30.
3. [ ] Deploy the website (checkout change) and release the app.
4. [ ] Test on a phone, M-Pesa (sandbox is fine): in POS, ring up a sale as M-Pesa, tap "Prompt the customer's phone", type a Safaricom number. The M-Pesa logo should show; pay the prompt. The code should fill in by itself; Complete sale. Payments → Unclaimed should not list that code.
5. [ ] Test: type 0771 123 456 (Telkom). A red read-only notice should say there is no prompt for it, and Ask should stay disabled.
6. [ ] **You:** Airtel Money is built but has never run against Airtel. Get Airtel Money API keys (Airtel Africa developer portal, Kenya, Collections), save them under Payments → Airtel Money, and put the callback URL shown there into the Airtel portal.
7. [ ] Test Airtel end to end after step 6: prompt an Airtel number from POS. The Airtel Money logo should show; pay; the code should fill in; Complete sale. Then send one more till prompt, pay it, and don't finish the sale. After 30 minutes it should appear in Payments as a walk-in Airtel Money payment.
8. [ ] Until step 6 is done, Airtel numbers should show "Airtel Money isn't connected for this business yet … pay manually or use another phone number". Check that once.

## Sign-in, joining and reset codes; mobile auth screens (2026-11-29)

Migration `20261219001_auth_codes.sql`: one-time 8-letter business codes (invitation + join code) in one box, hashed invitation and email codes, join code revoked once its person is answered, "Request already sent", inviting existing accounts. Committed ddb2654 + b612f62; app v1.10.1 released and web deployed 2026-11-29 (before step 1, so new invitations fail until it runs).

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should list no problems.
2. [ ] Deploy the email function: `npx supabase functions deploy send-email`. An invitation from Workers should arrive with the code shown as ABCD-EFGH.
3. [ ] Optional: set `WEB_APP_URL` in the Supabase function secrets (for example `https://<web app address>`), so invitation emails also have a "Join in the browser" link.
4. [ ] Release the app (the old app can't make invitations after step 1). On a phone (360-400px wide), check the following:
   - The Sign in / New account / Join tabs fit, and the buttons sit at the bottom.
   - The Join tab shows 8 boxes; the email code screens show 6.
   - Scan QR code and Use a picture both fill in the code.
5. [ ] Test on a phone: invite a new email from Workers. The person creates their account from the Join tab, confirms the 6-digit code, and is inside the business. Then use the same code again: "That code is wrong, used or expired."
6. [ ] Test on a phone: invite an email that already has an account at another business. They tap Join, choose "I have an account" and sign in. The branch chooser should then show both businesses.
7. [ ] Test on a phone: make a join code in Workers and use it from a second account.
   - Workers hides the QR and shows "used by …".
   - Using the code again from that account says "Request already sent".
   - After "Let in", Workers shows no code.
8. [ ] Test on a phone: run Forgot password through to the end. The new password should sign you in, and other devices should be signed out.

## Website: stock hold, sign-ups in the app, automatic customer emails, redesign (2026-11-29)

Stock: the website could sell stock the shop didn't have. Placing an order now holds its items for 30 minutes; other customers can only buy what is left, and two checkouts at the same moment can't both take the last items. Unpaid orders are cancelled after their hold ends (points and promo codes come back). An order with a payment prompt still open is never cancelled, so its money still becomes a sale. The cart, product page and cards stop at the amount left and show "Only N left" (`20261218001_website_stock_hold.sql`).

Sign-ups: a website sign-up now creates the customer in the database straight away (before the email is confirmed), so it shows in the app's Customers list at once (`20261218002_website_signup_customer.sql`).

Emails: customers get emails for order placed, payment received (receipt), payment failed, being prepared, out for delivery (rider's name), ready for pickup, completed, cancelled, and "How was your order? Rate us" a day after completion. They also get a welcome email after confirming their address. Marketing > a live campaign > Email customers sends it only to customers who agreed to offers, with one-click unsubscribe. Emails queue in `email_outbox` and are sent every minute by the `email-drain` function through Resend, with retries. The Telegram watchdog reports failures (`20261218003_email_outbox.sql`).

Website look: one spacing and width system for every page. Banners are calmer, product cards are even, the account area has a side menu, the footer is a dark band, and no text is smaller than 12px.

1. [ ] Apply the database changes: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should print no problems.
2. [ ] Deploy the website: `npm run website:deploy`. Open a product with little stock: the + button should stop at the amount left, with "Only N left" under it.
3. [ ] **You:** make a free Resend account at resend.com, add your domain (e.g. kaykays.com) under Domains, and add the DNS records it shows (SPF, DKIM, DMARC) at your domain host. Wait until Resend says "Verified".
4. [x] (2026-11-29) Secrets set on live: RESEND_API_KEY (send-only key from .env), SENDER_EMAIL=orders@interlockingblockbuilders.co.ke, PUBLIC_WEBSITE_URL=https://interlockingblockbuilders.co.ke, EMAIL_UNSUB_SECRET (random). Sending works only once step 3 shows the domain "Verified".
5. [x] (2026-11-29) Functions deployed: email-drain, email-unsubscribe, send-email. Each email now comes from the business's name at the mailbox for what it is about (orders@, payments@, feedback@, welcome@, offers@, accounts@, team@, messages@ on the sending domain; `MAILBOX_FOR_KIND` in `supabase/functions/shared/mailer.ts`); replies go to the business's own email.
6. [ ] Check the Vault has `project_url` and `service_role_key` (the payment sweep uses them already), then run `SELECT public.run_email_drain();` in the SQL editor. No warning should appear.
7. [ ] **You:** sign up on the website with a new email, but don't open the confirmation email yet. The customer should already be in the app's Customers list. Confirm the email: a welcome email should arrive within 2 minutes.
8. [ ] **You:** order on the website and pay with M-Pesa. "We got your order" and then "Payment received" emails should arrive. Mark the order Preparing, then Ready or Out for delivery, then Completed, in Online Store: an email should arrive for each step.
9. [ ] **You:** order again and don't pay. After 30 minutes the order should show Cancelled, a "Your order was cancelled" email should arrive, and the items should be back on sale on the website.
10. [ ] **You:** in Marketing, open a live campaign > Email customers > Send, with only your own test customer opted in to offers. The email should arrive with an "Unsubscribe from offers" link. Click it and press Unsubscribe: that customer's offers setting should turn off.
11. [ ] **You:** send Supabase Auth's own emails (website sign-up confirmation, password reset) from accounts@interlockingblockbuilders.co.ke too: `SUPABASE_ACCESS_TOKEN=sbp_... bash scripts/set-auth-smtp.sh` (token from Supabase > Account > Access Tokens). It should print smtp_host: smtp.resend.com and smtp_pass: set. Then sign up with a new email: the confirmation should come from "Denso" accounts@interlockingblockbuilders.co.ke.

## Sandbox payments only from the app's test, join-code picture and QR scan, Unclaimed screen fixes (2026-11-29)

Sandbox payments: Safaricom's sandbox short codes are shared by every Daraja developer, so once our till address was registered, other developers' test payments landed in our till as real money. Now, on a sandbox connection, till-callback keeps only payments the app started: the in-app test, or a "Through Safaricom" test, whose account reference carries a short signed tag (`shared/sandboxTag.ts`, valid 10 to 20 minutes) that is removed before saving. Anything else is acknowledged to Safaricom and dropped (logged as `c2b_callback_ignored`). Live (production) connections are unchanged.

Join code: Workers > Join code has Share picture and Save picture: one image with the business name, the QR and the code. "Join a business" (after sign-in) has Scan the QR code (camera, or choose a picture such as the one shared on WhatsApp). The sign-in invitation form also has Scan a QR code: a 6-character invitation is checked at once; an 8-letter join code is kept and filled in after they sign in.

Unclaimed payments: the screen leaves room for the bottom bar; the payment sheet sits below the phone's status bar and clears its bottom bar; the header list shows top centre on phones. Closing a payment goes to POS; after a confirmed claim that uses the whole payment, it goes to POS when nothing else is waiting, else back to the list.

1. [ ] Deploy the functions: `npx supabase functions deploy till-callback --no-verify-jwt` and `npx supabase functions deploy mpesa-payments`.
2. [ ] Release the app (web deploy and the next version) so phones get the new screens.
3. [ ] **You:** on the sandbox till, wait 15 minutes without testing. No new payment should appear in Unclaimed payments.
4. [ ] **You:** M-Pesa settings > Test till payment, both "In the app" and "Through Safaricom". Each should arrive once in Unclaimed payments; with an account number typed, it shows without the tag.
5. [ ] **You:** Workers > Join code > Share picture, send it to a second phone on WhatsApp. On that phone, sign in, tap Join a business > Scan the QR code > Choose a picture. The code fills in; Ask to join should reach Workers.
6. [ ] **You:** on a phone, tap the inbox icon in the header: the list sits top centre within the screen. Open a payment, give the whole amount to a sale, Confirm. With no other open payment it should land on POS; tapping X on a payment also lands on POS.

## Money first at the till, hold a sale, visitor cookies, Statistics redesign (2026-11-28)

Money first: a till sale used to be saved as paid the moment it was rung up. One tap on M-Pesa, Airtel or Bank (POS, Quick Sale, a quote sold from the Sales Log, a regular order marked delivered) moved the money balance, posted the books, took the stock and printed a "Paid" receipt with no proof the money had arrived. Now those methods need the payment's code (M-Pesa or Airtel code, bank reference) before anything is saved. The database refuses the sale without it (`20261217001_sale_payment_proof.sql`), and a code pays one sale only. An M-Pesa code already in the till queue is matched to the sale and must cover it. Removing the sale gives the payment back to the queue. Cash and Card are unchanged (cash is in hand; a card already needs an approved charge). Online orders are unchanged (they settle only on the provider's callback). Receipts show the code; older sales without one print "Payment code: Not recorded". The after-sale "Send M-Pesa prompt" button is gone from POS and Quick Sale, since the money is now proven before the sale.

Hold: POS has Hold (Alt+H) to park a cart and serve the next customer, and Quick Sale has Hold on the code step. Held carts sit in the cart panel; tap one to resume, and the current cart is held in its place. Nothing is sold or taken from stock while held. Held carts are kept on that device per branch.

Website: visitors are asked about statistics cookies. With "Allow", two random first-party cookies (visitor 13 months, visit 30 minutes) let the shop see unique and returning visitors and each visitor's pages (`20261217002_website_visitor_history.sql`, kept 13 months). "Needed only" keeps the old anonymous counter. The Cookies page explains this. Website > Statistics is redesigned: a visit-to-paid-order strip, money per day, recent visitors. Unsplash search shows a centred loader.

1. [ ] Apply the database changes: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. No missing grants should be reported.
2. [ ] Check on a test DB that the books agree: `C=supabase_db_isms-seedtest bash supabase/tests/sales/payment_proof_test.sh`. It should report "failed 0", including "books balance" and "M-Pesa balance up 100.00".
3. [ ] **You:** in POS, add an item and choose M-Pesa, then press Complete sale without a code. It must say "Record the money first" and save nothing. Type a code such as `QK12AB34CD` and complete. The receipt shows "Payment code QK12AB34CD". Try the same code on a second sale: it must be refused.
4. [ ] **You:** in POS, fill a cart and press Hold. The cart empties and a chip appears under "On hold". Ring up another sale, then tap the chip: the first cart comes back.
5. [ ] **You:** if a phone still has offline M-Pesa sales queued from before this update, sync them before updating. After the update the database refuses an M-Pesa sale with no code.
6. [ ] Deploy the website (the release does this), open it in a private window, and choose Allow statistics. Browse two pages. Website > Statistics should list one new visitor with those pages. Choose "Needed only" on /cookies, and the kk_vid and kk_sid cookies should be gone (browser dev tools > Storage).

## Escape closes sheets, fillable till test payment (2026-11-28)

Escape now closes the top sheet, dialog or menu on every screen (one handler in `src/app/useNativeShell.ts`, the same list the phone's Back button uses; the screen underneath never sees the key). Sheets that weren't on that list were added. Payments > M-Pesa > "Send a test payment" (sandbox only) opens a sheet with amount, account reference, payer name and phone. "In the app" posts Safaricom's C2B callback to the app's own till-callback address, so it is received, matched and booked like a real payment; "Through Safaricom" uses Safaricom's simulator (whole shillings, Safaricom's own name). No database change.

1. [ ] Deploy the function: `npx supabase functions deploy mpesa-payments`.
2. [ ] On a sandbox business, open Payments > M-Pesa > Send a test payment, enter KSh 150.50, name "Jane Wanjiku", account "INV-0012", choose In the app, Send. It should show under Payments with that name, amount and reference, and the Payments balance and books should move by KSh 150.50.
3. [ ] Open any sheet (e.g. a sale's edits, a till payment) and press Escape: only that sheet closes. In Quick Sale, Escape with a sheet open must not clear the cart.
4. [ ] Commit, then release the app.

## App.tsx split into src/app (2026-11-28)

`src/App.tsx` went from 5,385 lines to 455. The screens and pieces are now in `src/app/` (top bar, side menu, phone bar, screen list, toasts, branch list, first-launch screens), the sign-in screens in `src/app/auth/` (one file per screen plus `useAuthFlow.ts`), and App's effects in hooks (`useDataSync`, `useNativeShell`, `useBottomNavBehaviour`, `useAppearance`, `usePlanReady`, `useBranchChooser`). Unused state was removed. Nothing a user sees changed: type check, the 112 unit tests and the build pass, and a browser run of the same 24 steps on the old and new code gave pixel-identical screens, apart from animation frames. No database change.

1. [ ] **You:** on an Android phone, open the app. Check that Back closes an open sheet, then goes back a screen, then asks to exit. A field you tap should stay above the keyboard. Double-tapping an empty spot should hide and show the bottom bar. These only run on a phone.
2. [ ] Commit the split, then release the app.

## App.tsx split, migrations merged into five files (2026-11-28)

`src/App.tsx` lost its tab list, permission constants, tour steps and logo to `src/app/` (navConfig.ts, tour.ts, WorkspaceLogo.tsx). The 68 migrations are now 5: the two earlier squashed files, `20261121001_shop_features.sql`, `20261204006_support_role.sql` (kept alone: it adds an enum value) and `20261204007_platform_payments_website.sql`. A test DB built from the 5 has the same schema as one built from the 68 (`pg_dump -s`, no difference). The old files are in `supabase/migrations_archive/`. Also fixed: `20261214001` failed on a database without pg_cron.

The live database's migration history still lists the old file names, so a plain `db push` will refuse. The app is not in production, so reset live onto the new files:

1. **You:** take a backup of live first (`bash scripts/db-backup.sh`), since a reset wipes the data (including the test seed).
2. Reset live onto the 5 files: `npx supabase db reset --linked`, then `bash scripts/check-live-grants.sh`. The check should report no missing grants.
3. Run `npx supabase migration list --linked`. It should show exactly the 5 versions, local and remote matching.
4. **You:** sign up again as the first user (you become platform admin), create the business, and open Home, POS and Payments to check they load.

## Code and wording review: no fake feedback insights, AI access from the database, strict types (2026-11-28)

Feedback > Insights no longer shows made-up figures when AI is off, and reads the feedback itself. The assistant takes full access from the database instead of the role name. Strict type checks are on. Wording fixes across the app and website. Details: [operations/code-review-2026-11-28.md](operations/code-review-2026-11-28.md). No database change.

1. [ ] Deploy the two changed functions: `npx supabase functions deploy complaints --no-verify-jwt` and `npx supabase functions deploy chat --no-verify-jwt`.
2. [ ] **You:** switch AI off for messages (Settings > AI), then open Feedback > Insights. It should say Kim is not available, with no categories or numbers. Switch AI back on: Insights should list categories from your real feedback.
3. [ ] **You:** sign in as a Cashier and ask the assistant "what can I do?". It should list only the Cashier's permissions. As the Owner it should say you can do everything.
4. [ ] Deploy the website (`npm run website:deploy`) and release the app, so the wording and About-page fixes reach users.

## Customer website: designs per business type, more fonts and colour sets, new home sections (2026-11-28)

Five new designs made for one kind of business (Fresh market, Editorial, Care, Workshop, Bistro), 17 more fonts, 18 one-tap colour sets on Website > Brand, and new home sections in Website > Homepage: big-picture and three-picture openings, tall category cards, "one large, four small" products, customer cards and a one-at-a-time review slider. Sliding rows get a progress bar. Fixed: the contact band at the foot of every page made phones scroll sideways. Shops on the Original design look the same as before. Migration `20261216001_website_more_fonts_designs.sql`. Design test shop: `VITE_DEMO_SHOP=1 npm run website:dev`, then `http://localhost:5180/?demo=fashion` (any industry id; `&preset=workshop` for a design). Reasons: [DECISIONS-2026-11-28-website.md](DECISIONS-2026-11-28-website.md).

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should say no problems.
2. [ ] Deploy the website: `npm run website:deploy`, and release the app (Brand and Design screens changed).
3. [ ] **You:** in the app, Website > Design: choose "Workshop" and Save to draft. The preview headings should turn tall capitals. Then choose the heading font "Abril Fatface"; it should be offered for headings but not for text.
4. [ ] **You:** Website > Brand > Colour sets: tap one. The four colour boxes should fill in, and the preview should change colour.
5. [ ] **You:** Website > Homepage: set Opening banner to "Words over a big picture", Customer reviews to "Customer cards", Publish, and open the shop on your phone. No part of the page should scroll sideways.

## Customer website: SEO fixes, instant first screen, compact list layout (2026-11-28)

Real 404s, canonical/trailing-slash fix, noindex on the fallback page, robots.txt only blocks /search, shop data embedded in each page so the first screen draws at once, bigger tap targets on phones, and a "Compact list" layout for product rows (Website > Homepage). Plan and reasons: [operations/website-seo-fix-plan.md](operations/website-seo-fix-plan.md). Code only; no database change. Tests: `npm test` (Website Worker test extended).

1. [ ] Deploy the website: `npm run website:deploy` (or let CI release it).
2. [ ] `curl -sI https://<a shop>.interlockingblockbuilders.co.ke/no-such-page`. It should say `404`. Then `/cart` should say `200`.
3. [ ] `curl -s https://<a shop>.interlockingblockbuilders.co.ke/robots.txt`. It should show `Disallow: /search` and no other Disallow.
4. [ ] `curl -s https://<a shop>.interlockingblockbuilders.co.ke/ | grep -c storefront-data`. It should print `1`.
5. [ ] **You:** open a shop on your phone with mobile data. The shop should appear without the loading picture first.
6. [ ] **You:** in the app, Website → Homepage → Products → choose "Compact list", Preview. Products should show as rows with picture, price and Add.
7. [ ] **You:** in Google Search Console for a shop, Pages → "Soft 404" should stop growing over the next weeks.

## Pay debt moves the Payments screen balance (2026-11-28)

Found by the M-Pesa reconciliation: Customers > Pay debt posted the books but never moved the Payments screen balance or made a payment row (every method). `process_debt_payment` now records through `process_business_payment`. Live had no affected rows (checked read-only 2026-11-28: Cash and M-Pesa agree with the books), so nothing needs correcting. Migration `20261215002_debt_payment_moves_money.sql`; test `supabase/tests/payments/debt_payment_money_test.sh` (20 pass). Staff with a custom role that has "customers.debts" but no payments permission can no longer record a debt payment.

1. [ ] Apply the database change with the Daraja one below: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. It should say no problems.
2. [ ] **You:** Customers → pick a customer who owes → Pay debt, KSh 1 by Cash. Payments should list the payment, and the Cash balance should go up by KSh 1.00.
3. [ ] In the SQL editor: `select m.business_id, m.method, m.balance, coalesce(sum(l.debit-l.credit),0) books from money_assets m join acc_accounts a on a.business_id=m.business_id and acc_key_method(a.system_key)=m.method left join acc_lines l on l.account_id=a.id group by 1,2,3;`. Each row's two numbers should be equal.

## Daraja audit: callbacks kept before processing, token cache, timeouts (2026-11-28)

Every STK and till callback is now stored (`daraja_callbacks`) before it is processed; failed or too-early ones are retried by `payment-sweep`. OAuth tokens are cached, every Daraja call has a timeout, the callback token survives a disconnect, and online orders get their real receipt after a status-query settle. Report: [operations/daraja-integration-report.md](operations/daraja-integration-report.md). Migration `20261215001_daraja_callback_inbox.sql`; tests `supabase/tests/payments/daraja_callback_inbox_test.sh` (43 pass) and `supabase/functions/customer-checkout/daraja_test.ts` (12 pass).

1. [ ] Apply the database change: `bash scripts/db-push.sh` (after 20261214002), then `bash scripts/check-live-grants.sh`. It should say no problems (`daraja_callbacks` and `mpesa_callback_tokens` are service-role only on purpose).
2. [ ] Deploy the functions, in this order, so no callback hits old code reading a missing table: `npx supabase functions deploy mpesa-webhook --no-verify-jwt`, `npx supabase functions deploy till-callback --no-verify-jwt`, `npx supabase functions deploy payment-sweep --no-verify-jwt`, `npx supabase functions deploy mpesa-payments`, `npx supabase functions deploy customer-checkout`, `npx supabase functions deploy ussd --no-verify-jwt`.
3. [ ] Run `select count(*) from mpesa_callback_tokens;` in the SQL editor. It should equal `select count(*) from mpesa_payment_secrets;`.
4. [ ] **You:** Payments & Expenses → M-Pesa → "Register till with Safaricom". The message should say Safaricom accepted it and "Our payment address answered".
5. [ ] **You:** on sandbox, "Send a test KSh 1 to the till". Within a minute the panel should say "Last till payment received from Safaricom just now", and `select kind, status, result from daraja_callbacks order by received_at desc limit 3;` should show `c2b_confirmation | processed | queued`.
6. [ ] **You:** send a KSh 1 prompt to your own phone from Payment Prompts and pay it. The panel should show "Last prompt result received", and `daraja_callbacks` a row `stk | processed | recorded`.
7. [ ] **You:** send another prompt and cancel it on the phone. The prompt should show Failed and `daraja_callbacks` should show `stk | processed | failed`.
8. [ ] Run `npx supabase functions logs payment-sweep` after 5 minutes. Lines should include `"callbacks"` and no `errors` above 0.
9. [ ] **You (production only):** with live keys, register the till once and pay KSh 1 from a phone straight to the till (no prompt). It should appear under Payments → Paid to the till. If registration is refused, check whether Safaricom wants the store number instead of the till number for your Buy Goods account (see report, "Outstanding").

## Payment messages: only when confirmed, only to the sale maker (2026-11-28)

An M-Pesa sale no longer says "Payment received" when it is saved. "M-Pesa payment received" comes only after the money is confirmed (STK prompt paid, till payment with the receipt number, or staff matching a till payment to the sale, which sent nothing before). Sale and debt money messages (payment received, credit sale, debt payment) go only to the person who made the sale or recorded the payment, never to the Owner or other staff. A prompt not tied to a sale goes only to whoever sent it. Payments nobody started (paid to a customer's account number, or waiting to be assigned) still go to the team. Migration `20261214002_mpesa_received_confirmed_sale_maker.sql`; test `supabase/tests/payments/payment_message_recipient_test.sh` (15 checks pass; the other 4 payment tests still pass).

1. [ ] Apply the database change first (the function below writes the new column): `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`.
2. [ ] Deploy the function: `npx supabase functions deploy mpesa-payments`.
3. [ ] Release the app (web deploy and next app version).
4. [ ] **You:** on sandbox, make an M-Pesa sale with an STK prompt. No "payment received" message should show until you enter the PIN on the phone; after that, only the cashier who made the sale gets it (the Owner's phone gets nothing). Cancel a second prompt: no message at all.
5. [ ] **You:** make a Cash sale and a Credit sale as a cashier. The cashier gets the message; the Owner does not.

## Export data replaces Sheets backup; SMS and WhatsApp connections removed (2026-11-28)

Settings → Export data builds one Excel workbook (Summary, Charts, Daily sales, Sales, Product sales, Items sold, Expenses, Customer payments, Supplier payments, Products and stock, Customers, Profit and loss, Books) for a chosen period (30 days by default). It shows progress, and Retry carries on from the step that failed. The Google Sheets backup, the hourly backup job, and the Twilio SMS and WhatsApp Cloud connections are gone. Bulk messages go by email or WhatsApp by hand. Migration `20261214001_drop_sheets_sms_whatsapp.sql`.

1. [ ] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. `SELECT jobname FROM cron.job;` should no longer list `run-due-backups`.
2. [ ] Delete the old functions on live: `npx supabase functions delete backup-config`, `npx supabase functions delete sms-config`, `npx supabase functions delete whatsapp-config`. `npx supabase functions list` should no longer show them.
3. [ ] In the web app, open Settings → Export data, keep 30 days and press Export. The bar should fill and a `.xlsx` should download. In Excel, the Summary sheet's Profit (books) should match Finance → Profit and loss for the same dates.
4. [ ] **You:** run the same export on the Android phone and the Windows app. The file should save (Documents on Android) and open. Turn on airplane mode halfway through: an error should show, and Retry should finish once you are back online.

## Unclaimed Payments reconciliation (2026-11-28)

Till payments can be split over sales or partly claimed, flagged (under review, disputed, reversed), and every step is kept in an append-only history. Header indicator on every screen. Migration `20261213001_unclaimed_reconciliation.sql`; test `supabase/tests/payments/unclaimed_reconciliation_test.sh` (47 checks pass on the test DB).

1. [ ] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. It should list `mpesa_till_allocations` and `mpesa_till_payment_events` as SELECT for authenticated.
2. [x] (2026-11-28, v1.8.0) Release the app (web deploy and next app version). The Inbox icon should show in the top bar next to the bell for staff with M-Pesa or payment-checking rights.
3. [ ] **You:** on sandbox, pay the till without an account reference. Within seconds the Inbox count should go up by 1 on another open device without reloading.
4. [ ] **You:** open it, give part of it to an M-Pesa sale, then the rest to another. It should show "Partly claimed" after the first and disappear from the count after the second; History lists both with your name.
5. [ ] **You:** check the screen on a phone and a tablet: rows stack, no sideways scrolling, details open full screen.

## M-Pesa results no longer depend on Safaricom's callback (2026-11-26)

Found: prompt callbacks were arriving, but a paid prompt whose callback is lost was never recorded. Till payments stopped after 15:18 because the sandbox short code 600000 is shared by every Daraja developer, and the last one to register gets the callbacks.

1. [ ] Apply the database changes: `bash scripts/db-push.sh` (20261212007 first, then 20261212008: stand-in receipt swap and the `payment-sweep` cron job every 2 min), then `bash scripts/check-live-grants.sh`. It should say "no problems".
2. [ ] Deploy the functions: `npx supabase functions deploy payment-sweep --no-verify-jwt`, `npx supabase functions deploy mpesa-payments`, `npx supabase functions deploy mpesa-webhook --no-verify-jwt`, `npx supabase functions deploy till-callback --no-verify-jwt`.
3. [ ] Run `select jobname, schedule from cron.job where jobname = 'payment-sweep';` in the SQL editor. It should show `*/2 * * * *`. After 5 minutes, `select registered_at from mpesa_settings;` should show a time within the last 5 minutes (sandbox till renewed).
4. [ ] Run `C=supabase_db_isms-seedtest bash supabase/tests/payments/stk_query_settle_test.sh`. It should end `FAIL=0` (22 checks passed on 2026-11-26 against promo_test).
5. [ ] **You:** Payments & Expenses → M-Pesa → "Send a test KSh 1". KSh 1.00 from John Doe should show under Payments → "Paid to the till" within a minute.
6. [ ] **You:** send a KSh 1 prompt to your phone and pay it. "Paid" should show within seconds, or within 4 minutes at most if Safaricom's callback is lost (receipt shows as QRY-... until the callback arrives).
7. [ ] **You:** for real money paid from a phone straight to the till, connect the live (production) Daraja keys and your own till, then "Register till with Safaricom" once. Sandbox code 600000 can't receive real money.

## Mobile checkout bar in POS (2026-11-26)

1. Check the app builds: `npx vite build`, then `npm test`.
2. **You:** on a phone, open POS and add 2 products. A full-width amber bar above the menu should show the item count, payment method, total and "Checkout". The last row of products should stay visible above it.
3. **You:** tap Checkout. The sheet opens with large "Back" and "Complete sale   KSh ..." buttons. Finish an M-Pesa sale.

## M-Pesa prompts linked to the sale before sending (2026-11-26)

1. [ ] Apply the database change: `bash scripts/db-push.sh` (migration 20261212007: `check_sale_prompt`, prompts count toward a sale's M-Pesa proof, paid linked prompt makes no second payment), then `bash scripts/check-live-grants.sh`. It should say "no problems".
2. [ ] Run `C=supabase_db_isms-seedtest bash supabase/tests/payments/stk_sale_link_test.sh` and `.../till_sale_link_test.sh`. Both should end `FAIL=0` (19 and 22 checks passed on 2026-11-26 against promo_test).
3. [ ] Deploy the function: `npx supabase functions deploy mpesa-payments`.
4. [ ] Check the app builds: `npx vite build`, then `npm test` (the type check passed).
5. [ ] **You:** ring up a KSh 1 M-Pesa sale in POS. On the "Sale saved" card tap "Send M-Pesa prompt", enter your number, pay on the phone. The card should say "M-Pesa paid KSh 1.00 for this sale", and Payments should show no new walk-in payment. Do the same once in Quick Sale.

## Unassigned till payments no longer ring (2026-11-26)

1. Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (includes `20261212006_till_payment_no_ring.sql`). It should say no problems.
2. **You:** pay KSh 1 to the till with no prompt. The phone should not ring; the payment should show in Payments > Paid to the till and as a quiet notice in the bell.

## Till payments linked to the sale they paid (2026-11-26)

1. [ ] Apply the database change: `bash scripts/db-push.sh` (migration 20261212005: `sale_id` on till payments, `link_till_payment_to_sale`, `till_payment_sale_candidates`, receipt-number auto link in `record_till_payment`), then `bash scripts/check-live-grants.sh`. It should say "no problems".
2. [ ] Run `C=supabase_db_isms-seedtest bash supabase/tests/payments/till_sale_link_test.sh`. It should end `FAIL=0` (22 checks passed on 2026-11-26 against promo_test).
3. [ ] Check the app builds: `npx vite build`, then `npm test`.
4. [ ] **You:** ring up a KSh 1 M-Pesa sale, then pay KSh 1 to the till from a phone without a prompt. Under Payments → "Paid to the till", tap "Say what it was", choose that sale and confirm. It should move to "Marked as sale or ignored" showing "Sale TXN-...".
5. [ ] **You:** on a paybill, pay with the sale's receipt number (TXN-...) as the account. It should link itself, and staff get "M-Pesa payment received ... for sale TXN-...".

## Prompt results from Safaricom, new Payments tab (2026-11-26)

1. [ ] Check the app builds and tests pass: `npx vite build`, then `npm test` (the build/test run was cut off; the type check passed).
2. [ ] Apply the database change: `bash scripts/db-push.sh` (adds `assign_payment_to_customer`, migration 20261212004), then `bash scripts/check-live-grants.sh`. It should say "no problems".
3. [ ] Deploy the function: `npx supabase functions deploy mpesa-payments`.
4. [ ] On a test DB, open a walk-in payment, tap "Give to a customer" and pick a customer. The old payment shows Voided, a new one shows on the customer, the M-Pesa balance is unchanged and the books balance (debits = credits).
5. [ ] **You:** send a prompt and cancel it on the phone. After Safaricom answers, the screen should say "Cancelled by the customer". Send another one and pay it: the screen should show "Paid" with the name, amount and receipt.
6. [ ] **You:** open Payments on a phone. The list should scroll, with no broken text, and a till payment should show under "Paid to the till".

## M-Pesa prompt and till registration 502 fix (2026-11-26)

1. [ ] Deploy the three functions that share the Daraja client: `npx supabase functions deploy mpesa-payments`, `npx supabase functions deploy customer-checkout`, `npx supabase functions deploy ussd --no-verify-jwt`.
2. [ ] Check: Payments & Expenses → M-Pesa → "Register till with Safaricom" says registered (Safaricom was already accepting it; the app misread its "00000000" success code).
3. [ ] Check: send a KSh 1 prompt to a phone. On sandbox it goes out as a paybill to 174379 (sandbox refuses Buy Goods with "Invalid TransactionType"). A refused prompt now shows Safaricom's reason.

## Payment methods in Settings, Daraja till fields (2026-11-26)

1. [ ] Release the app (commit, push, tag the next version). No database or function change.
2. [ ] Check: Settings → Shop → Payment methods switches methods on and off; Payments & Expenses no longer has a Methods tab.
3. [ ] **You:** Payments & Expenses → M-Pesa → Account type "Till (Buy Goods)". Enter Business Short Code (Store Number), PartyB (Till Number), Consumer Key, Consumer Secret, Passkey from developer.safaricom.co.ke. "M-Pesa connected" should show, then "Register till with Safaricom".
4. [ ] After release, open Marketing → a campaign, an advert, Placements and Studio: every choice box should be the app dropdown with a search box (the 16 raw `<select>` boxes are replaced).

## Console dropdowns, one confirm popup, module prices (2026-11-26)

1. [ ] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. Needs 20261212002 live first.
2. [ ] Check: in the console, Plans → Add-ons, clear one module's price. In a company's Business screen → Add modules, that module says "Price not set yet" and has no Request button.
3. [ ] Check: console → Module requests, the payment picker is the app's searchable dropdown; Approve is greyed while the module has no price.
4. [ ] Check: open a company with an approved, paid module, untick it under Add-ons or Extra modules: the app's popup asks "Switch off ...?" with Keep it on / Switch off. Every console save button now opens that same popup.

## Website Google sign-in, automatic prompt, scrolling pills (2026-11-26)

1. [ ] **You:** create the Google OAuth Web client (origins = every website address; redirect = `https://<project-ref>.supabase.co/auth/v1/callback`) and turn Google on in Supabase with its ID and secret. Click-by-click: [operations/google-sign-in.md](operations/google-sign-in.md).
2. [ ] **You:** add the GitHub Actions variable `VITE_GOOGLE_CLIENT_ID` = that Client ID.
3. [ ] Deploy the website: push to main (Deploy web workflow). The new security headers allow `accounts.google.com/gsi`.
4. [ ] Check: private window signed in to Google, open the website: "Continue as <name>" appears top-right; tap it, you are signed in and asked for name/phone once. Switch branch, sign in with the Google button: Account shows that branch.
5. [ ] Check on a phone: button and pill rows (home buttons, categories, review filters, ideas filters) stay on one line and swipe sideways.

## Console About and updates (2026-11-26)

1. [ ] Ship it with the next release (push a version tag so CI builds the apps; web deploys on push to main).
2. [ ] Check: Console → Setup → About this app shows the version and "Check for updates"; on the desktop/Android app it finds and installs a newer release; on the web it says to reload.

## Console UI rework (2026-11-26)

1. [ ] Apply the storage figure: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. Open Console → Companies → a company → Overview: "Storage: X used / Y available" should show with a bar.
2. [ ] Check in the browser: company opens as a full screen with tabs; Change plan, Save limits, Save add-ons, plan/price saves and Settings save each ask to confirm; Void is a red button; Activity has search and colour filters; Plans show 3 across on wide screens with Perpetual full width below.
3. [ ] Apply `20261212002_module_requests_support_messages.sql` (same push as step 1), then `bash scripts/check-live-grants.sh` and `bash supabase/tests/permissions/permissions_test.sh`.
4. [ ] As an Owner: Business and branches → "Plan, storage and support" → Add modules → Request. In Console → Module requests it should show; Approve stays off until a recorded payment is picked; after Approve the module appears under the company's Limits & modules.
5. [ ] As an Owner send a message on the Messages tab; Console → Messages shows it with a red dot; reply, and the reply shows in the business in blue.

---

## M-Pesa keys obey read-only plans (2026-11-26)

1. [ ] Apply the database change: `bash scripts/db-push.sh` (adds `20261211004_mpesa_secrets_plan_read_only.sql`, after 20261211001), then `bash scripts/check-live-grants.sh`. It should list no "no read-only plan check" line.

## Storage limit covers all files (2026-11-26)

1. Apply the database change: `bash scripts/db-push.sh` (includes `20261211003_storage_quota_all_buckets.sql`), then `bash scripts/check-live-grants.sh`.
2. In the console, give a test company a 1 MB storage limit, then upload a product picture twice. The second upload should fail; set the limit back afterwards.

## Plan gates in the database + M-Pesa per branch (2026-11-26)

1. Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (adds 20261211002).
2. On a Starter company, open Stock Report: it should say "The stock report is not on your plan." Marketing screens should refuse saves.
3. **You:** in each branch, open Business Management > M-Pesa and connect that branch's own keys and till. Switching branch should show that branch's settings.

## M-Pesa per business: each shop connects its own Daraja keys (2026-11-26)

Migration `20261211001_mpesa_per_business.sql` (table `mpesa_payment_secrets`, `record_till_payment(p_raw, p_business_id)` without the single-till fallback). Edge functions `mpesa-payments`, `mpesa-webhook`, `till-callback`, `customer-checkout`, `ussd` now use the business's own keys and callback token. The server secrets `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_TOKEN`, `MPESA_PARTY_B`, `MPESA_TRANSACTION_TYPE` are no longer read.

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. `SELECT count(*) FROM public.mpesa_payment_secrets;` should run (0 rows).
2. [ ] Deploy the functions together, right after step 1: `npx supabase functions deploy mpesa-payments mpesa-webhook till-callback customer-checkout ussd --no-verify-jwt`.
3. [ ] **You:** on developer.safaricom.co.ke, create a sandbox app. In the app, open Payments -> M-Pesa -> Connect M-Pesa, choose Sandbox, and enter the sandbox short code `174379`, the passkey and the consumer key and secret. It should say "M-Pesa connected". Wrong keys should say "Safaricom refused these keys".
4. [ ] Press "Register till with Safaricom". It should say "Till Registered". Then send a prompt to a test phone. The prompt should appear and show as Paid once accepted.
5. [ ] **You:** for each real shop, the owner does Go Live on Daraja for their own till and enters the production keys under Production. A payment made straight to that till should show under that shop only, never another.
6. [ ] Optional clean-up: `npx supabase secrets unset MPESA_CONSUMER_KEY MPESA_CONSUMER_SECRET MPESA_SHORTCODE MPESA_PASSKEY MPESA_CALLBACK_TOKEN MPESA_PARTY_B MPESA_TRANSACTION_TYPE MPESA_ENV MPESA_C2B_SHORTCODE` (only the ones that exist).

## First sign-up becomes platform admin, console edges 2px (2026-11-26)

1. Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`.
2. Run `SELECT public.platform_admin_claimable();` in the SQL editor while signed in as a normal user. It should be false on live (an admin already exists).
3. On a fresh test DB, sign up and verify an email. A "Become the platform admin?" box should appear; "Make me admin" opens the console. A second sign-up should never see the box.
4. Open the console on a phone and desktop. Content should sit 2px from the screen edges.

## Domain interlockingblockbuilders.co.ke, look-alike names blocked, app per business (2026-11-25)

Shops at `<name>.interlockingblockbuilders.co.ke`, the app at `<name>-app.interlockingblockbuilders.co.ke` (opens only that business; one level deep, so the free certificate covers it). Migration `20261209002_platform_domain_unique_names.sql` (website names may not end in `-app`), routes in `wrangler.jsonc` and `website/wrangler.jsonc` (the website Worker forwards `*-app` to the app Worker through the `APP` binding), app lock in `src/utils/tenantHost.ts`, `scripts/deploy-web.sh` now applies routes (`wrangler triggers deploy`).

1. [x] **You:** in Cloudflare DNS for the domain, make sure the wildcard record `*` (CNAME, any target) is **Proxied** (orange cloud). Do not add records for `app`, `www` or the bare domain: the deploy creates them. SSL/TLS -> Edge Certificates should list the free Universal certificate as Active. Done 2026-11-25 (wildcard is proxied: `demo-app.` loads the app).
2. [ ] Check no two existing businesses already clash: `SELECT public.fn_business_name_key(name) k, array_agg(name) FROM public.tenants GROUP BY 1 HAVING count(*) > 1;` (rename any it lists), and none has a website name ending in `-app`: `SELECT name, website_slug FROM public.businesses WHERE website_slug LIKE '%-app';`.
3. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh`. `SELECT platform_domain, app_url FROM platform_settings;` should show the new domain.
4. [x] **You:** the CI deploy (v1.5.2, 2026-11-25) went live but could not add the addresses ("Routes: No access to the specified resource"). In Cloudflare -> My Profile -> API Tokens, edit the token saved as GitHub secret `CLOUDFLARE_API_TOKEN`. Add **Zone -> Workers Routes -> Edit** and **Zone -> DNS -> Edit** for `interlockingblockbuilders.co.ke`. (Checked 2026-11-25: the domain is on the same account as the Workers; `app.` and the bare domain already work as custom domains; only the two wildcard routes `*-app.` and `*.` are missing, so `demo-app.interlockingblockbuilders.co.ke` gives 522.) Then re-run the "Release and Deploy" run's two "Deploy web" jobs (GitHub -> Actions -> Re-run failed jobs, or push). They should finish with no "could not be applied" warning. Done 2026-11-25: new token saved, `CLOUDFLARE_ACCOUNT_ID` restored after it was overwritten, both routes added.
5. [x] Deploy the app first, then the website (the website binds to the app Worker): `bash scripts/deploy-web.sh app`, then `bash scripts/deploy-web.sh website`. Both should end with "Live" and no "could not be applied" warning. `https://app.interlockingblockbuilders.co.ke` shows the sign-in screen. Done 2026-11-25 by CI v1.5.3 (also fixed `app.` being caught by the shops' wildcard route, 17ababd).
6. [ ] **You:** Supabase -> Authentication -> URL Configuration: Site URL `https://app.interlockingblockbuilders.co.ke`, and add the redirect URL `https://*.interlockingblockbuilders.co.ke/**`. Email links (sign-up, reset) should then open on the new address.
7. [ ] Test isolation: give two businesses the website names `testa` and `testb`. Signed in as testa's owner, `https://testb-app.interlockingblockbuilders.co.ke` should show the no-business screen and `https://testa-app...` testa's data; `https://testa.interlockingblockbuilders.co.ke` should show testa's shop only. Website name `foo-app` and business "TestA Ltd" should be refused.
8. [ ] Run `bash supabase/tests/permissions/permissions_test.sh` and `bash supabase/tests/website/tenants_test.sh`; both should pass.

---

## Nobody could add a customer, the Owner too (2026-11-25)

1. [ ] Apply the database change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`.
2. [ ] Signed in as the Owner, open Customers and add one with a phone number. It should save with the phone as `+254...` and an account number.

---

## Website engine phase 8: five-business test and final report (2026-11-25)

Report: [roadmap/website-engine-audit.md](roadmap/website-engine-audit.md), section 9. Run the phase 2 to 7 steps below first.

1. [ ] Rerun the tests on a fresh local build: `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh`, then each of `brand_test.sh`, `drafts_test.sh`, `visits_test.sh` and `tenants_test.sh` in `supabase/tests/website/`. Each should end with 0 failed.
2. [ ] **You:** run `npm run dev` and open Website in the app. Change the brand, the homepage and the menu, use Preview, then Publish and put the earlier version back from History. Each screen should save, and the website should change only after Publish.
3. [ ] **You:** decide when to commit. Nothing from phases 1 to 8 is committed yet.

---

## Marketing and advertising: campaigns, creatives, placements, Canva, statistics (2026-11-25)

Plan and report: [MARKETING_AND_ADVERTISING.md](MARKETING_AND_ADVERTISING.md). New Marketing area (Overview, Campaigns, Creative studio, Placements, Performance): scheduled campaigns in the shop's time zone with several creatives each, eight website placements with their own layouts, a media library for pictures and videos (`website-media` bucket), real statistics (loaded, seen, clicked, orders after a click), preview at three screen sizes and on the real website, Canva by hand today and connected once registered. Migration `20261207001_marketing_campaigns.sql` (after the website engine's `20261206002`), edge function `canva-connect`. `supabase/tests/marketing/marketing_test.sh` 122 passed, app tests 110 passed, website builds; checked in headless Chrome against the test database; not clicked through in the app.

1. [ ] Apply the database change (after the website engine migrations above): `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed). In the SQL editor, `select id, public, file_size_limit from storage.buckets where id = 'website-media';` should return one public row with 52428800, and `select jobname from cron.job where jobname = 'marketing-jobs';` one row.
2. [ ] Deploy the website: `npm run website:deploy`. View source on any shop: the Content-Security-Policy header should include `media-src 'self' data: blob: https:`. Nothing else changes until a campaign is published.
3. [ ] Release the app (`bash release.sh`). As an owner, Marketing should appear under Customers. Create a campaign starting in 5 minutes with a home banner (upload a 1920 x 1080 picture) and an announcement bar, press Schedule: the status shows Scheduled, and after the start time (within a minute) the banner and bar appear on the website; Overview shows Loaded and Seen after you open the website.
4. [ ] On that campaign, press **Open on my website** for a draft copy: the website opens with a "Campaign preview" bar and shows it; Leave preview returns to the live website. Then End the campaign: it disappears from the website within a minute.
5. [ ] Deploy the Canva function (it only answers "not set up" until step 6): `npx supabase functions deploy canva-connect --no-verify-jwt`. Creative studio should show "Design in Canva" with sizes and an upload button.
6. [ ] **You:** at canva.com/developers create a **public** integration (a private one needs a Canva Enterprise team). Scopes: design:content:read, design:content:write, design:meta:read, profile:read. Redirect URL: `https://<project-ref>.supabase.co/functions/v1/canva-connect`. Then set the secrets: `npx supabase secrets set CANVA_CLIENT_ID=... CANVA_CLIENT_SECRET=... CANVA_REDIRECT_URI=https://<project-ref>.supabase.co/functions/v1/canva-connect CANVA_TOKEN_KEY=$(openssl rand -base64 32)`, optionally `CANVA_DONE_URL=<your app address>`. In Creative studio press Connect Canva, allow access, press "I have connected": it should say "Connected as <your Canva name>". Make a design with New design in Canva, then Show my designs, Import: it should appear in the library from Canva.
7. [ ] **You:** submit the Canva integration for review (canva.com/developers, Submit). Until Canva approves it, only your own Canva account can connect; other shops use the by-hand Canva steps.
8. [ ] **You:** decide whether the website's privacy page should mention the anonymous advert counting (no cookies, nothing personal, Do Not Track respected). Wording to add, if you want it: "We count how often our adverts are shown and pressed, per visit, without cookies or personal details."
9. [ ] Website engine (whoever continues it): add `promo` to the reserved page paths in `fn_valid_pages`, and add `trg_zz_plan_read_only` to `website_drafts`, `website_versions`, `website_published` and `website_preview_links` if a fresh build still lists them in `grants_check.sql`.

## Website engine phase 7: private visit counter, own-address recheck, cache review (2026-11-25)

The website now counts visits without cookies. For each page opened it sends only the shop's web name, the kind of page (home, product, cart...) and, for the first page of a visit, the kind of place the visitor came from (typed in, search, social media, another website). The database keeps daily totals per shop (`website_visit_daily`): no IP, no visitor id, no full address, no device. Robots, link previews, preview links and `localhost` are not counted; one IP may count 300 pages per 10 minutes. Unique visitors are not counted (that needs an identifier). Website > Statistics shows visits, pages opened, orders per 100 visits, where visits came from and the most-opened pages; Overview shows visits for 30 days. Days are the shop's own days, the same for orders and visits. Own web addresses are checked every night at 03:20: one that stopped working goes back to waiting, so the shop's subdomain stops sending visitors to a dead address. Cache review: every Worker cache key carries the shop's web name or the address (now a tested helper), drafts are never cached, and a remembered branch is used only if it belongs to the address's own shop. Migration `20261208001_website_visits_domain_recheck.sql`; `supabase/tests/website/visits_test.sh` (27) and app tests (112) pass on a local database.

1. [ ] After phases 4 and 5 step 1, apply this change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed for `record_website_view` or `website_visit_daily`). `select jobname from cron.job where jobname = 'website-domain-recheck';` should return one row.
2. [ ] Deploy the address function: `npx supabase functions deploy website-domain`. Then in the SQL editor `select public.website_domains_recheck();`; after a few seconds, Edge Functions > website-domain > Logs should show one call answered 200 (with no own addresses yet it does nothing).
3. [ ] Deploy the website (`npm run website:deploy`, phases 4 and 5 step 2). Open a shop's website from a phone, then open two more pages. Website > Statistics should show 1 visit and 3 pages opened (Typed in or saved link).
4. [ ] Open the same shop from a Google search result: Where visits came from should add one under "Search engines".

## Website engine phase 6: quality checks and readiness score (2026-11-25)

No database change. Ships with the app release in phases 4 and 5, step 3. Website > Overview now shows a readiness score (0 to 100) and every check: **must fix** (a link to a page the website does not have, leftover placeholder text such as "lorem ipsum" or "TODO", no phone, email or WhatsApp), **should fix** (no web address, no products, most products without a picture, no logo, no short description, a colour that had to be adjusted, a search title longer than 60 letters) and **would help** (tagline, story, opening hours, sharing picture, social links). Publish stays off while a must-fix problem is open. The app enforces this, not the database: the problems are about quality, not safety, and every value is still checked by the database on save. Rules in `website/src/engine/checks.ts`; two app tests cover five fictional shops and check the link rule against the website's routes.

1. [ ] After phases 4 and 5 step 3, open **Website**: Overview shows the score and the list. On a test shop, Menu > add a link to `/abuot` > **Save to draft**. Publish should stay greyed out, with a red line naming the menu link; Overview lists "Links go to real pages" first. Remove the link and save: Publish works again.

## Website engine phases 4 and 5: Website workspace, draft, preview, publish, put back (2026-11-25)

The app has a new **Website** screen (needs "change the business"), with Overview, Brand, Design, Home page, Pages, Content (banner, adverts, guides), Menu, Search engines, Address & publishing, and Statistics. **Online Store** is now **Online orders** (orders, messages, feedback, reviews, product ideas, delivery and products on the website). Every website change goes into a draft; **Publish** puts it live and keeps a numbered version; **Put back** makes any older version live again; **Preview** opens the draft on the shop's own address for two hours. The first publish also keeps how the website looked before. Delivery fee, minimum order, the assistant switch, products and the web address still change straight away. Old app versions can no longer change the banner, adverts or pages (they get "no permission"), so install the new app before staff edit the website. Migration `20261206002_website_drafts_publish.sql`; app tests (95), `supabase/tests/website/drafts_test.sh` (73), `brand_test.sh` (33) and the permissions test pass on a local database, except grant problems from the marketing migration `20261207001` (another piece of work). Website pages for six fictional shops were checked in headless Chrome (`node scripts/website-shots.mjs`); the app's Website screens were not opened in a browser.

1. [ ] Do phase 2 step 1 first (`20261206001`), then apply this change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed for website tables or `get_preview_storefront`).
2. [ ] Deploy the website: `npm run website:deploy`. A shop's home page and menu should look as before.
3. [ ] Release the app (`git push`) and install it. Open **Website**: the top bar should say "Live. Nothing published from here yet."
4. [ ] On a test shop: Brand > change the tagline > **Save to draft**. The top bar turns amber ("Changes not published yet"); the live website is unchanged. **Preview** should open the website with a dark "Preview of unpublished changes" bar and the new tagline.
5. [ ] **Publish** with a note. After about 5 minutes the live website shows the new tagline. Address & publishing > History lists version 1 (before the first publish) and version 2.
6. [ ] **Put back** version 1: after about 5 minutes the old tagline is back, and History shows version 3 "Put back version 1".
7. [ ] **You:** tell staff who edit the website that changes now wait for **Publish**, and that the banner, adverts and pages moved from Online Store to Website.

## Website engine phase 3: home page layouts per kind of business (2026-11-25)

No database change. Ships with the website deploy in phase 2, step 2.

1. After `npm run website:deploy`, open a shop on the original look: the home page should be unchanged except the built-in banner and advert words now fit its industry (no "Fresh every morning" on a non-food shop).
2. In the SQL editor, `select website_brand_save('<test business id>', '{"design_preset":null,"industry":"professional_services","tagline":"Clear advice"}');`. After about 5 minutes the home page should open on a dark banner with "Clear advice", then About us, Our services, reviews, Our office and "Talk to us". Set it back with `'{"design_preset":"original","industry":"<its old industry>"}'`.

## Website engine phase 2: brand profile and design tokens (2026-11-25)

Plan and audit: [roadmap/website-engine-audit.md](roadmap/website-engine-audit.md). Each shop now has a brand profile (`website_brand`: industry, personality, tone, story, mission, audience, fonts from an allow-list, corners, buttons, spacing, picture style, logo variants, favicon, social links, opening hours), saved through `website_brand_save` together with the brand facts already on `businesses` (description, logo, main and second colour), so there is one record per fact. `website/src/engine/` turns a brand into design tokens (colours checked to WCAG AA, fonts, corners, buttons, spacing, picture fit and shape) that the Worker writes into every page head, so pages open in the shop's colours and fonts with no flash. Industry and personality pick one of eight design presets; existing shops are set to "original" and look as before, except the old amber text is a shade deeper (it was 4.4:1, under the 4.5:1 minimum). Structured data now uses the industry's schema.org type, social links, opening hours and tagline. There is no screen to edit the brand yet (phase 4). Migration `20261206001_website_brand.sql`; app tests, `supabase/tests/website/brand_test.sh` (33), `saas/website_test.sh` (53) and permissions (37) pass on a local database.

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed). `select count(*) from website_brand;` should equal the number of businesses.
2. [ ] Deploy the website: `npm run website:deploy`. Open any shop: it should look as before, and View source should show `<style id="brand-tokens">` in the head.
3. [ ] Test a change in the SQL editor on one test shop: `select website_brand_save('<business id>', '{"design_preset":"premium"}');`, wait 5 minutes (edge cache) and reload: serif headings and square outline buttons. Set it back with `'{"design_preset":"original"}'`.

---

## Debian package, console Home and Money, AI switches, delete checks (2026-11-25)

Linux: the .deb installed its program as `/usr/bin/app` with an `app.png` icon (names that clash with other packages) and had no description, licence or release notes, so Software showed nothing and warned "proprietary, may change without oversight". It now installs `/usr/bin/denso` with an AppStream file (`src-tauri/linux/com.isms.app.metainfo.xml`: summary, description, licence link, homepage, this release's notes) and the licence under `/usr/share/doc/denso/copyright`; the release fails if the .deb lacks them. The Windows .exe is now `denso.exe`. Platform console: new Home (money by month, where it comes from, growth, break-even against **Our running costs**, resources in use, busiest companies, activity), new **Money** (record payments; the paid-up date is worked out from the amount and the plan's or agreed price, never typed; payments can only be voided with a reason; approving a paid request needs its payment first; "Free" has no end date), suspend needs a reason, a bottom bar on phones. Stat tiles everywhere use Home's plain figure style. Businesses no longer set an AI provider, key or model: Settings > AI is on/off per use (assistant, insights, website, messages) plus instructions; own-key companies get their key set by the platform admin. Deleting a customer, product, supplier or expense, removing a worker, or closing a branch shows what it affects first, and the database refuses it while money is owed, wallet money or stock remains, orders or deliveries are open, someone is clocked in, or it would remove the owner or the last branch. A branch used to be hard-deleted, which wiped its sales, books and stock records; it is now closed (hidden, records kept) and nobody signed in can hard-delete one. Migrations `20261205001_platform_home_billing_ai.sql` and `20261205002_delete_impact.sql`; all 18 database suites pass; the console was checked in a browser with sample data, not with live data.

1. [ ] Apply the database changes: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed). Existing companies keep their paid-up dates; new payments carry on from them.
2. [ ] Deploy the AI functions: `npx supabase functions deploy ai-config chat complaints customer-assistant bi-analyze area-advisor`. Settings > AI should show only switches and instructions; switching "Shop assistant on your website" off should make the website chat answer without the AI.
3. [ ] **You:** in the console, open **Our running costs** and replace the estimates with your real bills (Supabase, email, domain, your time). Home's break-even uses them.
4. [ ] **You:** check each paying company in Companies: how it pays and any agreed price. Paid-up dates typed before this change are kept (a "by hand" company with a date becomes Monthly; one with no date becomes Free). From now on record each payment under Money; its days start after the kept date.
5. [ ] Release the app (`git push`). Install the new .deb on Debian with `sudo apt install ./Denso-<version>-linux-amd64.deb`: it should install, and Software should show the description, licence link and "What's new". The menu entry should start Denso.
6. [ ] On a phone: the console shows the bottom bar (Home, Requests, Companies, Money, More); swiping a customer with debt and tapping Delete shows "Do this first" with Delete off; removing a worker who is clocked in, or closing a branch that still has stock, shows the same.
7. [ ] **You:** decide whether to buy a Windows code-signing certificate (SmartScreen says "unknown publisher" until the installer is signed) and whether to host an apt repository so Debian updates through Software (needs a signing key). Both are listed under Other devices below.

Other devices (checked 2026-11-25): Windows shows SmartScreen "Windows protected your PC" because the installer is not code-signed; Android warns "install unknown apps" for any APK outside the Play Store; Linux Software always labels paid software "Proprietary". These are expected for direct downloads; only the certificate, the Play Store or an apt repository remove them.

---

## Sign-up screens fit phones, Back works, no code for a taken email (2026-11-24)

Sign-in/Start/plan screens, the Platform console and the supplier portal scroll and stay below the status bar (they used `env()`, 0 on many Android phones, and centred tall forms off the top). Create account has "Already have an account? Sign in"; the Sign in / Create account / Join team bar always shows. Phone Back closes the console and steps back through sign-in, plans and the Start screen. Create account with an email that already has an account now says so (Supabase hid it as a stand-in user) and the old "business already has an owner" block is gone; `auth-otp` sends no sign-up code to an email already verified. Emails show the app mark drawn in HTML instead of the old KayKays logo picture. App tests pass; not tried on a phone.

1. [ ] Deploy the functions: `npx supabase functions deploy auth-otp send-email` (`config.toml` keeps auth-otp open to signed-out visitors). Create account with an email that already has an account: the form should say "This email already has an account" and no code email should arrive.
2. [ ] Create account with a new email. The code email should show an amber square with a dark "D" at the top (drawn in HTML, no picture, so it shows even with images off), not the old KayKays picture.
3. [ ] Release the app (`git push`). On an Android phone: the Start screen and plan list scroll to the top with the logo below the status bar; the Platform console header sits below the status bar; phone Back on the console returns to the app, and on Create account returns to Sign in.

---

## Retention and erasing a customer (2026-11-24)

Owner: keep records as Kenyan law demands. Money records and the audit trail 7 years (Tax Procedures Act 5, Companies Act 7); a nightly job removes notifications after 1 year, website chat after 2, crash reports after 90 days, backup run log after 1 year, audit entries after 7. Customers > profile > **Erase personal details** (`customers.erase`, Data Protection Act s.40), refused while debt or wallet money remains. Website privacy page names EU hosting, Cloudflare, the periods and erasure. Migration `20261203002_retention_and_erasure.sql`; `records/retention_erasure_test.sh` 23 passed; not clicked through in the app.

1. [ ] Apply the database change (with `20261203001` above): `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed).
2. [ ] In the SQL editor: `select jobname, schedule from cron.job where jobname = 'data-retention';` should return one row `30 0 * * *`, and `select public.run_data_retention();` should return counts, not an error.
3. [ ] Deploy the website: `npm run website:deploy`. The privacy page should say "at least seven years" and name Cloudflare.
4. [ ] Release the app (`git push`). As an owner, a customer with no debt and an empty wallet should show **Erase personal details** at the bottom of their profile; erasing a test customer should remove them from Customers while their sales stay in the Sales Log.
5. [ ] **You:** ask a data protection adviser whether the business must register with the ODPC (EXP-06). Registration is your step; the app cannot do it.

---

## Records kept, one receipt number, points in one place, owner named (2026-11-24)

Gaps G-01 to G-08 from `documentation/audit/04-outstanding-gaps-and-clarifications.md`. The audit trail is append-only; sales, stock history and points used can't be deleted (Settings > Old records clears only points earned, backup runs and crash reports); receipts show `TXN-…` everywhere; points settings only on Promotions & Points; Report a problem needs `support.report`; README, LICENSE, TERMS and the three documents name Dennis Kimanthi Gitonga, Codensons. Migration `20261203001_keep_records.sql`. All 9 database suites (incl. the new `records/keep_records_test.sh`) and the app tests pass; not clicked through in the app.

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed).
2. [ ] Check it on live in the SQL editor: `select count(*) from pg_trigger where tgname = 'trg_audit_logs_append_only';` should return 1, and `select count(*) from pg_policies where policyname = 'pol_transactions_delete';` should return 0.
3. [ ] Deploy the function: `npx supabase functions deploy ops-alert --no-verify-jwt`. About this app > Report a problem should still send for an owner (a Telegram message arrives).
4. [ ] Commit and release the app (`bash release.sh`). Settings > Old records should list only three logs, and a printed receipt should show `TXN-…`.
5. [x] **You:** decide how long sales are kept. (2026-11-24: owner decided sales are kept for at least 5 years, the Kenyan tax record period. Nothing is removed today, so nothing to deploy.)
6. [ ] **You:** review the three documents (each folder in `documentation/final/` has .md, .docx and .pdf), then set `status: Approved` in each front matter and rebuild: `python3 documentation/tools/build_docs.py all`.

---

## Documentation set restructured; UI fixes and wording (2026-11-24)

Three new documents in `documentation/` (User Guide ISMS-UG, Technical Documentation ISMS-TD, Administration Guide ISMS-AG), with Markdown, DOCX and PDF, re-captured screenshots, and the audit, migration map, QA report and gaps list in `documentation/audit/`. The app also has the form, receipt-settings, screen-name, wording and "ask the admin" fixes of 24 November (uncommitted).

1. [x] **You:** answer the owner decisions G-01 to G-08 (2026-11-24; G-03 approval still open; sales retention decided: at least 5 years, see the item above).
2. [ ] **You:** document owner named (2026-11-24: Dennis Kimanthi Gitonga, Codensons); still to do: set `status: Approved` and `author:` in each document's front matter and rebuild: `python3 documentation/tools/build_docs.py all`. The cover should show the owner and "Approved".
3. [ ] Deploy the three edge functions whose wording changed: `npx supabase functions deploy chat --no-verify-jwt`, then the same for `bi-analyze` and `area-advisor`. The assistant should say "ask the admin", not "ask the owner".
4. [ ] Commit the app changes and the documentation, then release (`git push`). About this app should show the new version, and the sidebar should show **Customers**, **Roles** and **Workers**.
5. [ ] Optional: a migration changing the two database messages "Ask the owner." (in `20261120001_schema.sql`) to "Ask the admin.", pushed with `bash scripts/db-push.sh`.
6. [ ] Check that every live migration text equals its file: `bash scripts/db-push.sh --check` (no `DIFFERS`), then tick the older steps above that are already live.

---

## Navigation, global search, references, deliveries (2026-11-23)

Regrouped menus, one search across sales/payments/expenses/stock/books/audit/deliveries with exact landing and highlight, EXP/STM/LOG/LDG references, copyable references, product-first deliveries. Migration `20261202001_record_refs_global_search.sql`. Details: [ISMS-TD Ch 11.13](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md). DB suite, 75 app tests and both builds pass; not clicked through in the app.

1. [ ] Apply the database change: `bash scripts/db-push.sh`, then `bash scripts/check-live-grants.sh` (no problems listed).
2. [ ] Check it on live in the SQL editor: `select ref_no from expenses order by created_at desc limit 3;` should show `EXP-2026-…`, and `select jsonb_array_length(global_search('<your business id>', 'TXN'));` should return a number, not an error.
3. [ ] Commit and release the app (`bash release.sh`).
4. [ ] **You:** in the app, search a receipt number, an `EXP-` number and a `JE-` number. Each should open its screen with that row glowing amber (the journal one opens the entry).
5. [ ] **You:** tap a reference chip (e.g. a receipt number in the Sales Log). It should show "Copied", and pasting it elsewhere gives the full number. The row itself should not open.
6. [ ] **You:** as a rider on a phone, open a delivery under Mine. Products should be listed first with quantities. Tick some, press "Mark delivered": it should ask "… items not checked" once.
7. [ ] **You:** look over the new menu groups (sidebar and the phone's More sheet) and say if anything should sit elsewhere.

---

## UI wording cleanup + update bar removed (2026-11-23)

Text-only changes across the app and website, and the top update bar removed (updates show only in About this app). Details: [ISMS-TD Ch 22.5](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md). Type checks, 73 tests and both builds pass.

1. [ ] Commit and release the app (`bash release.sh`, as usual). The new version should appear in About this app → Updates on an installed copy.
2. [ ] **You:** on the desktop app, when an update has downloaded, open About this app and press "Restart and install". The app should reopen on the new version. No bar should appear at the top while it downloads.
3. [ ] **You:** walk the tour once (My Profile → Take the tour again) on a phone and check no step is cut off.
4. [ ] **You:** decide whether to remove the "Switch offline mode" entry from search (see Outstanding in the audit doc).

---

## Quick test data: seed_quick.sql (2026-11-23)

`supabase/seed_quick.sql`: 2 branches, owner + admin, 5 riders, 5 products in both branches, 5 customers. Checked on a scratch copy of the current schema (all counts right; owner is the system creator). Logins: [supabase/SEED_LOGINS.md](../supabase/SEED_LOGINS.md).

1. [x] Loaded on live with `npx supabase db query --linked -f supabase/seed_quick.sql`, keeping the owner's account and business "KayKay's" as Main; added "KayKay's Westlands". Backup from before: `/home/dennis/isms-backups/2026-11-23-before-seed-quick/data.sql` (2026-11-23).
2. [x] `admin@kaykays.test` and `rider1@kaykays.test` sign in on live (password grant OK) (2026-11-23).
3. [ ] **You:** open the app as owner, switch between both branches: 5 products and the customers should show in each; riders should appear when assigning a delivery.
4. [ ] Before real customers use live: wipe the test data (`supabase/dev_wipe.sql`). That also removes your own account and business.

---

## Version numbers start again at 1.0.0 (2026-11-23)

The old v7.x releases and tags are removed from both repos (KIMGITO/ISMS and KIMGITO/kaykays-releases); the tag `v0.0.0` marks the restart, so the next release is exactly **1.0.0**. The website now shows the same version in its footer. Android version codes start at 20100000 (old ones were 107xxxxx), so phones update in place.

1. [x] Remove the old releases, tags and `update-manifest` branches; push the `v0.0.0` tag (2026-11-23).
2. [ ] `git push`. "Release and Deploy" should show `v0.0.0 -> v1.0.0 (major)` and publish v1.0.0 in kaykays-releases; `https://raw.githubusercontent.com/KIMGITO/kaykays-releases/update-manifest/latest.json` should say `"version": "1.0.0"`.
3. [ ] Open the website: the footer should end with `v1.0.0`. In the app, About should show 1.0.0.
4. [ ] **You:** on each Windows/Linux PC with a 7.x app, uninstall it and install 1.0.0 from the releases page (7.x won't auto-update to a lower number). Android phones update over the old app.

---

## Owner sign-up fails + v7.6 release blocked (2026-11-23)

Sign-up: the cause was the password. Live Supabase Auth needs 8+ characters with a capital, a small letter and a number; the app only checked for 6 characters and hid Supabase's message behind "check your connection". The app now checks the same rule on both sign-up forms (`src/utils/passwordRule.ts`) and shows the password message.

1. [x] Find the cause: the browser console showed `AuthWeakPasswordError` (2026-11-23).
2. [ ] Reload the app (sign out or clear the site data first, to drop the old login from before the reset), then register the owner with a password that has 8+ characters, a capital, a small letter and a number. It should go to the 6-digit code screen, and `SELECT count(*) FROM auth.users;` should return 1.
3. [x] Fix the 6 `zip` advisories (RUSTSEC-2026-0367/0368/0369/0429/0545/0548): `tauri-plugin-updater` 2.14.1 uses `zip` 9 (pinned 9.4.2). This needs Tauri 2.12, so `tauri` went 2.11.5 → 2.12.5 and npm `@tauri-apps/api` 2.12.4, `@tauri-apps/cli` 2.12.4, `@tauri-apps/plugin-updater` 2.14.1 (exact pins, every version at least two weeks old). `cargo audit` shows 0 vulnerabilities and `cargo check` + `tsc` pass on Linux (2026-11-23). The Windows build was not tried locally.
4. [ ] Commit `package.json`, `package-lock.json` and `src-tauri/Cargo.lock`, then `git push`. The "Security checks" jobs should pass and "Release and Deploy" should build Windows/Android/Linux, then tag and publish.
5. [ ] **You:** install the new release on Windows over the old one. The in-app update should download, install and restart on the new version (this is the code path that unzips with `zip` 9).

---

## Phase 10: cost, operations, final readiness (2026-11-23)

Reports: [infrastructure/cost-management.md](infrastructure/cost-management.md), [ISMS-AG Ch 13](../documentation/final/ISMS-System-Administration-Guide/ISMS-AG.md), [operations/accounts-and-ownership.md](operations/accounts-and-ownership.md), [ISMS-TD Ch 23](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md) (final status: **Not Ready**, with the list of what lifts it).

1. [ ] Push the database changes together with Phase 8 step 1 (the repair of `20261201005`, then `bash scripts/db-push.sh`). Afterwards in the SQL editor: `SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY 1;` should list 26 tables including `money_assets` and not `audit_logs`; `SELECT check_key, problem FROM ops_watchdog_checks() WHERE check_key = 'storage:size';` should return one row with an empty problem.
2. [ ] Release the app (`git push`, with Phase 7/8). Then open Payments on two devices and make a cash sale on one: the Cash balance on the other should change within a few seconds without a refresh.
3. [ ] **You:** Supabase → Organization → Billing: confirm the plan. Before the first paying business, move to **Pro** with the **spend cap on** (OPS-06). Then in the SQL editor: `UPDATE ops_watchdog_config SET db_size_limit_mb = 8192, storage_limit_mb = 102400;`. Write the plan and the invoice amount in cost-management.md section 1.
4. [ ] **You:** fill in the "Owner to confirm" cells of [accounts-and-ownership.md](operations/accounts-and-ownership.md): 2FA by authenticator app and backup codes for Supabase, Cloudflare, GitHub, Google, Hugging Face, Telegram and DreamHost; the billing card and email for each; the domain's renewal date with auto-renew on.
5. [ ] **You:** name a backup person who can reach the offline copy and the accounts if you can't (OPS-05), and write down how (password manager emergency access or a sealed copy).
6. [ ] **You:** GitHub → Settings → Billing: spending limit $0 (Actions never charge). Cloudflare → Notifications: a usage-based billing alert once R2 is on (OPS-07).
7. [ ] Before ~20 businesses or any bulk customer email: move email off personal Gmail to a sending service on kaykays.com (SPF/DKIM set at the domain), then change the `SMTP_*` function secrets (OPS-04). A sign-in code should then arrive from the new address.
8. [ ] Each month: refresh the numbers with cost-management.md section 8.

## Phase 9: expansion (2026-11-23)

Report: [ISMS-TD Ch 20.4](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md). Nothing to deploy; the other findings are design work for when expansion starts.

1. [ ] **You:** ask a Kenyan data protection adviser two things (EXP-06): does ISMS need to register with the ODPC, and is the privacy policy enough for data stored in the EU (Supabase, Paris) and the processors it uses (Cloudflare, AI providers)? Then update the website's privacy page (`website/src/infoPages.ts` → `privacy`) as advised. The page should name where data is stored and every processor.
2. [x] **You:** choose how long to keep notifications and the audit log (EXP-07). (2026-11-24: owner said "as Kenyan law demands"; built, see Retention and erasure at the top.)

## Phase 8: performance (2026-11-23)

Report: [ISMS-TD Ch 20](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md). The database change and the app change are independent of each other; both are safe with old and new app versions.

1. [x] (2026-11-23: live database reset with `supabase db reset --linked`, all data wiped, every migration re-applied from the files; `db-push.sh --check` reports 30 on live and unchanged, `check-live-grants.sh` reports no problems.) **Live has an earlier draft of `20261201005`** (found in Phase 10: no REVOKE on `fn_perm_cache_gen`, no `prune-cron-history` job; the rest works). The file is safe to run twice (tested), so re-apply it: `npx supabase migration repair --status reverted 20261201005 --linked`, then `bash scripts/db-push.sh`. That push also applies Phase 10's `20261201006` and `20261201007`, and it should end with "Live now has every migration in this folder, unchanged, and its access rules are right." Then `SELECT jobname FROM cron.job WHERE jobname = 'prune-cron-history';` should return one row.
2. [ ] Release the app: `git push` (with the Phase 7 push). After the update, open the app on two devices as a cashier and sell one item on the first. On the second, that product's stock should change within about a second, and the browser's Network tab should show no new `products` request.
3. [ ] A week after step 1, in the SQL editor: `SELECT calls, round(mean_exec_time) ms FROM pg_stat_statements WHERE query LIKE '%transaction_items_1%' ORDER BY calls DESC LIMIT 3;` The sales-list averages should be well under the old 650–1,000 ms. Record the numbers in ISMS-TD Ch 20 section 1.

---

## Phase 7: release safety (2026-11-23)

Report: [deployment/release-safety.md](deployment/release-safety.md). From now on push migrations with `bash scripts/db-push.sh`, not a bare `npx supabase db push`.

1. [ ] Push `main`: `git push`. In **Actions → Release and Deploy**, the jobs *Database checks* and *Security checks* should pass (about 5 minutes for the database one). If *Database checks* fails, its log names the migration or test.
2. [ ] Before the next release is due, open a test pull request (any small change) and check *Database checks*, *Security checks* and *Type check and tests* appear on it and pass.
3. [ ] **You:** GitHub → Settings → Branches → add a rule for `main`: block force pushes and deletion. (Requiring checks too would block direct pushes; only add it if you switch to pull requests.) `git push --force` to `main` should then be refused.
4. [ ] **You (optional):** GitHub → Settings → Environments → `production-app` and `production-website` (they appear after the first deploy): add yourself as a required reviewer if you want to approve each web deploy.
5. [ ] Staging (WEB-03, deferred): when it exists, point `.env` at it (REL-01) and rehearse **Actions → Roll back web** there.

## Phase 6: attack resistance (2026-11-23)

Report: [ISMS-AG Ch 9.5](../documentation/final/ISMS-System-Administration-Guide/ISMS-AG.md). Order matters: the new website understands both the old and the new promo check, the old website only the old one.

1. [x] Deploy the website: `npm run website:deploy`. Applying a wrong promo code in the cart should still say "We don't recognise that promo code." (2026-11-23: the live website's script has the new promo check, found in Phase 10.)
2. [x] Apply the database change: `bash scripts/db-push.sh` (it runs the checks and `check-live-grants.sh` itself). It should end with "Live now has every migration in this folder, unchanged, and its access rules are right." (2026-11-23: `20261201004` found on live, identical to the file; `check-live-grants.sh` clean.)
3. [ ] Deploy the edge functions (2026-11-23 Phase 10: all were redeployed at 11:53 Nairobi time, after the Phase 6 commit; only the `curl` check below is left, and `security_events` was still empty) (all of them share the changed `shared/` code; named one by one so the `shared` folder is never deployed as a function): `npx supabase functions deploy accept-alert ai-config airtel-callback airtel-payments alarm-sync area-advisor auth-otp backup-config bi-analyze card-payments card-webhook chat complaints customer-assistant customer-checkout kra-etims mpesa-payments mpesa-webhook ops-alert send-email send-fcm sms-config sync till-callback ussd whatsapp-config`. `config.toml` keeps the no-login ones open. `curl -s -X POST "https://<project-ref>.supabase.co/functions/v1/mpesa-webhook?token=wrong"` should answer `Forbidden`, and `SELECT kind, source FROM security_events ORDER BY id DESC LIMIT 1;` should show `bad_token | mpesa-webhook`.
4. [ ] Push `main`: `git push`. **Actions → Security checks** should pass (npm audit, cargo audit, gitleaks, guard tests). If `cargo audit` fails, update the crate it names or record why it doesn't apply.
5. [ ] **You:** GitHub → Settings → Code security: turn on *Dependabot alerts* and *Dependabot security updates*. Dependabot PRs should appear under Pull requests within a day.
6. [ ] **You (optional):** set the provider IP lists from Safaricom's and Paystack's current docs: `npx supabase secrets set MPESA_ALLOWED_IPS=... PAYSTACK_ALLOWED_IPS=...`. Then make one test payment of each; it should still complete. If it doesn't, unset the list (`npx supabase secrets unset MPESA_ALLOWED_IPS`).
7. [ ] **You:** arrange an independent penetration test before onboarding larger customers. Give the tester the report above and a staging copy, not production.

## Phase 5: monitoring and alerting (2026-11-23)

Commits `225ac53`, `a54baa2`. Report: [ISMS-AG Ch 10.3](../documentation/final/ISMS-System-Administration-Guide/ISMS-AG.md).

1. [x] Apply the database change. (2026-11-23: `20261201003` found already on live by `db-push.sh --check`, identical to the file.)
2. [ ] Deploy the function: `npx supabase functions deploy ops-alert --no-verify-jwt`.
3. [ ] Run `SELECT public.run_ops_watchdog(true);` in the SQL editor. A "Watchdog test" message should arrive in Telegram.
4. [ ] **You:** create free UptimeRobot or Better Stack monitors for the web app, the website and the health check (`https://<project-ref>.supabase.co/functions/v1/ops-alert`, keyword `"ok":true`), with both Telegram and email as contacts. Then break one on purpose once to see the alert arrive. Steps: [ISMS-TD Ch 15 and 17](../documentation/final/ISMS-Technical-Documentation/ISMS-TD.md) → Uptime monitor.
5. [ ] After a month, write the monthly availability (target 99.9%) in the Phase 5 report.

## FIN-02: one-step sale saving (2026-11-23)

Report: [ISMS-AG Ch 9.5](../documentation/final/ISMS-System-Administration-Guide/ISMS-AG.md).

1. [ ] **You:** test one cash sale in `npm run dev`. It should save, and appear in the Sales Log with the right total.
2. [ ] Push `main`: `git push`. The `fix:` commits release a patch version. A "vX.Y.Z is live" message should arrive in Telegram.
3. [ ] Once every device runs the new build, block direct sale inserts (new migration), then `npx supabase db push` and `bash scripts/check-live-grants.sh`.

## SEC-04 / SEC-05: test password on live

1. [ ] **You:** if you did not edit account `abb89fdf…` on 2026-11-22, reset both live passwords in Supabase → Authentication → Users. Never use the seed password on live.
2. [ ] **You:** sign out all sessions for those accounts (same screen). Signing in again with the old password should fail.

## SEC-02: backups (Phase 3, deferred)

1. [ ] **You:** in GitHub → Settings → Secrets, set `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE` (keep an offline copy), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
2. [ ] Run **Actions → Back up database → Run workflow**. It should pass and the backup should be in R2.
3. [ ] Run **Actions → Restore drill → Run workflow**. It should pass.

## SEC-03 / SEC-07: sign-in settings

1. [ ] **You:** in Supabase → Authentication, turn on TOTP MFA, set the password minimum to 8 with letters and digits, and turn on the leaked-password check if the plan allows it. A 6-character password should then be refused.

## SEC-09: protect main

1. [ ] **You:** in GitHub → Settings → Branches, protect `main`: require the checks to pass, no force push. A `git push --force` to `main` should then be refused.

## Phase 4: domain and sign-in addresses

1. [ ] **You:** in Supabase → Authentication → URL Configuration, check the Site URL and Redirect URLs are the live web app addresses (WEB-07). A sign-in link from an email should open the live app.
2. [ ] **You:** when ready, move kaykays.com DNS to Cloudflare (WEB-05), then add SSL and domain expiry checks in the uptime tool.

---

## Done

(nothing yet)
