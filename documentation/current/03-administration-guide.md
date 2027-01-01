# Denso POS System Administration Guide (AG)

Release v1.35.0 · Updated 2027-01-01 from the source code · For: business owners and administrators, and the platform operator

> **Important:** Some settings need the owner's own logins (database, hosting, payment providers).
> Those steps are in [docs/operations/owner-setup.md](../../docs/operations/owner-setup.md) and are
> not repeated here. The day-to-day screens are in the [User Guide](02-user-guide.md).

## Part I: Who can do what

<!-- fig -->
![Roles](../images/screens/roles.jpg)

*Figure 1: Roles (demo shop).*

### 1. The roles

Every person in a company has one role. The role decides what they see and what the database lets
them do.

| Role | Who | Starts with |
|---|---|---|
| Owner | The person who created the company | Every permission |
| Admin | Trusted administrator, set by the owner | Every permission, until the Owner limits the Admin role (not in a release yet) |
| Manager | Runs the shop day to day | Most screens and actions, but not roles, the company's payment set-up or ownership changes |
| Cashier | Sells at the till | Selling, customers, cash and M-Pesa receipts, petty cash, the shift. No Home, profit or email inbox (`20261231107`, not yet in a release) |
| Rider | Delivers orders | Own deliveries, delivery zones, the shift |
| Supplier | A supplier of the company | Own orders, price requests, deliveries, statement and stock requests in the supplier portal only |

The exact default permissions for every role are in the
[Permission reference](generated/permissions.md). Each role's count is shown there.

**Owner and Admin** (not in a release yet, migration `20261231083_owner_edits_admin.sql`). The Owner
always has every permission and nobody can change the Owner role. Admin has every permission until the
Owner changes the Admin role on the Roles screen; from then Admin has exactly what is ticked. Only the
Owner changes Admin; **Use standard** gives Admin everything again. Screens whose database rules check
for Owner or Admin by name (`is_owner_or_admin`) still let an Admin in.

### 2. Permissions

A permission is one named right, for example `pos.refund` (give a refund at the till) or
`payments.configure` (switch payment methods on or off). There are about 190 of them, grouped by
area.

Two rules apply to all of them:

- **The screen and the database agree.** A permission hides a screen in the app, and the database
  refuses the same action if the person lacks the permission. Hiding is never the only protection.
- **A plan can lock a module.** A permission is not enough if the company's plan does not include the
  module (for example online store or deliveries). The screen then does not open for anyone.
  Not in a release yet: a locked module stops new work only. **Restock from supplier**, and finishing
  what already exists (paying or voiding a supplier bill, receiving ordered goods and billing them,
  receiving or cancelling stock on the way, completing or cancelling a production batch, stopping a
  regular order, moving a paid online order on, spending points already held), check the role only
  (migrations `20261231045_restock_every_plan.sql` and `20261231055_addons_keep_finishing.sql`).
  Without Promotions no new points are earned. When the Console changes a plan or add-ons, it lists
  what is still open in the modules the company no longer has.

**Add-ons on the Roles screen.** A module bought as an add-on counts like one in the plan: its
permissions appear on the Roles screen once it is on, and the owner decides which roles get them.
Two add-ons have their own permission (migration `20261231021`, released in v1.24.0):

| Add-on | Permission | Gives | Before |
|---|---|---|---|
| Online store (the website) | `website.manage` (group *Website*) | The Website screen: look, pages, pictures, publishing and visitor figures; also guides, reviews and shop settings on Online orders | Came with `business.update`, so the website could not be given without the business settings |
| Stock report | `stock_report.view` (group *Reports & AI*) | The Stock Report screen | Came with any of five report permissions |

Two more add-ons have a permission each (migration `20261231030`, released in v1.26.0):

| Add-on | Permission | Gives |
|---|---|---|
| Business email address | `email.manage_address` | Choose the business's address on the platform domain (Email > Settings) |
| Email on your own domain | `email.manage_domain` | Check and turn on receiving mail on the business's own domain. Needs the own web address add-on too |

Both are unpriced until the platform operator sets their percentage in Console > Plans & pricing > Add-ons. Owner and Admin
always have them while the add-on is on; other roles only when ticked on the Roles screen.

Nobody loses access in the change: a saved role that had `business.update` gets `website.manage`,
and one that had a report permission gets `stock_report.view` (the Manager default includes it).
The web address (own domain add-on) and the own branch name add-on are not role permissions: only
the Owner or an Admin changes the web address, and only the company owner buys a branch name.

### 3. Changing a role

1. Open **Roles** (group *Admin*). Each role is a tab.
2. Tick or untick permissions. The permissions are grouped by area, with a short description each.
3. Save.

Check the change with a test user before you rely on it.

> **Warning:** Giving a role `payments.configure`, `staff.roles` or `business.delete` gives that
> person control over money set-up, who has what access, or the whole company. Give these to the
> owner only, unless you have a reason.

**Two payment permissions to give with care** (not yet in a release; `20261231050_payment_permissions.sql`):

- `payments.approve_code`: approves a cashier's typed M-Pesa or Airtel code when the money hasn't
  arrived, and lets that person save such a code at the till without asking. Give it only to people
  who check the till or statement before they approve. Manager by default.
- `payments.prompt_debt`: sends phone prompts and payment links for debts and deposits (Payment Prompts,
  and **Send a payment prompt** on a customer's debt). Manager by default. Cashiers still prompt for the
  sale they are ringing up with `payments.mpesa` or `payments.airtel`.

### 4. Adding a person

1. **Workers** → Invite. Enter their first name (the last name is optional) and email, choose a role.
2. The person receives an invitation email. It works only for that email. They can accept with a
   password or with Continue with Google (not yet in a release), as long as the Google account has that email.
3. The invitation can be revoked. Revoking removes the invitation, and removes the account if the
   person has not yet signed up with it.

A person is not active until they accept. The plan's staff figures show pending invitations separately.

To let someone already in the team work in other branches of the company, open them in **Workers** and
tick **Branches they can work in** (not yet in a release). They get the same role there, take no extra team
seat, and switch branches from the top bar without signing out. Unticking removes them from that branch
only; their past records there stay. The database checks `staff.update` in every branch changed
(`set_member_branches`, migration `20261231070`).

### 5. Removing a person

Remove them from **Workers**. Their past records (sales, shifts, audit entries) stay, with their name.
They can no longer sign in to the company.

### 6. Owner-only actions

Deleting the business workspace (`business.delete`) is held by the Owner role by default. Plan changes
are requested and approved through the platform operator. The platform operator can also suspend a
company (see Part VIII).

## Part II: Company, branches and plan

<!-- fig -->
![Business](../images/screens/business-management.jpg)

*Figure 2: Business (demo shop, before the tabs).*

### 7. Company and branches

A company has one or more branches. A branch is a place where stock is kept and sales are made.

- The first branch is created with the company.
- Further branches are added from **Business** → Settings, up to the plan's limit.
- A branch's shown name is made of the company name and the branch's place. A branch can have its own
  name only with the *Own branch name* add-on.
- Stock, sales, shifts and money are kept per branch. Totals across branches are shown where a screen says so.
- Changing branch changes everything on screen. Anything that depends on the branch is reloaded.

### 8. Plans and modules

Plans decide the limits (branches, staff, storage, AI use) and which modules are switched on. The seed
plans are below. Prices and limits can be changed by the platform operator, so check the live plans
before quoting them.

| Plan | Purpose | Branches | Staff | Modules at the seed |
|---|---|---|---|---|
| Free trial | One free trial per person | 1 | 2 | Buying, stock report, transfers, deliveries, promotions, regular orders, production, quotes, messaging, online store, accounting, AI |
| Starter | One shop | 1 | 3 | None extra |
| Pro | Several branches | 3 | 10 | Buying, stock report, transfers, deliveries, promotions, regular orders, production, quotes, messaging |
| Pro Plus | Everything | 10 | 30 | Every add-on: all of Pro, plus online store, accounting, AI, own domain, business email, email on your own domain and KRA eTIMS automatic. Own branch name is bought per branch |
| Perpetual licence | Pay once, bring your own AI key and provider accounts | 10 | 30 | As Pro Plus |

A locked module's screens are hidden and its actions are refused by the database.

Not in a release yet (migration `20261231084_pro_plus_all_addons.sql`): Pro Plus holds every add-on
except Own branch name, which is bought per branch, and an add-on added later joins it by itself
(trigger on `plan_modules`). **KRA eTIMS automatic** is priced from Pro Plus, so it can be
bought on any paid plan once the platform operator has set its percentage in Console > Pricing maths.

### 9. Trial and upgrades

- A new account gets one free trial.
- A new company on a paid plan is created first, with the status *awaiting payment*: nothing in it
  can be changed and the app shows only its checkout. Paying (Paystack: M-Pesa, card, Google Pay /
  Apple Pay) switches it on at once, with the paid-up date counted from that day. A company with no
  payment 7 days after it was created (Nairobi date) is deleted by the nightly job
  `run_unpaid_company_cleanup` (02:50 UTC) the night after day 7 (30 days before migration
  `20261231033`, not yet released). A payment still open, any money on the company, or a free trial
  at the start keeps it. The owner is emailed at 08:00 on day 2 and day 5
  (`unpaid_company_reminder`: amount and days left), on day 7 (`unpaid_company_last_day`) and after
  the delete (`unpaid_company_deleted`). The owner's sign-in is deleted too unless it is still used:
  another company or branch, a supplier or shop account, or a platform admin
  (`fn_remove_unused_login`). Migration `20261231016`, released in v1.19.0.
- Paid-up dates (`fn_platform_rechain`): the first payment starts the count on the day it is paid.
  Each later payment carries on from the end of the last paid time. Paid late, the grace days the
  company kept working (`grace_days`, 7) come out of the new period; days it was locked after the
  grace are not charged. Example: due 1 March, paid 4 March, the new month starts 1 March; paid
  11 March, it starts 4 March. Migration `20261231016`, released in v1.19.0.
- Renewals (migration `20261231037`, not yet released). Plan time paid through Paystack (M-Pesa,
  card, Google Pay / Apple Pay) switches on at once, like sign-ups and upgrades; add-on and
  maintenance payments still wait in **Payments to approve**. Admins get the "Paid online" email and
  can still void a payment, which puts the paid-up date back. Plans and add-ons are paid by card
  (`platform-pay` refuses other ways unless cards are switched off) and the card is saved (`platform_saved_cards`, readable only by the
  server) when Paystack says it can be reused. The daily job `run_subscription_renewals` (05:00 UTC,
  08:00 Nairobi) charges saved cards on the paid-up date and 1, 3 and 5 days after it, at most once a
  day and 4 times a period, through `platform-pay` (action `renew`). It also starts any smaller plan
  the owner booked (`owner_schedule_change`) once the paid-up date is reached. An agreed price can't
  be booked by the owner; it still comes to Approvals as a plan-change request. **Companies** has a
  filter (All, Auto-renew, Due today, Card failed, Cancelled) and shows each company's next charge
  or failed tries (`platform_renewals_overview`).
- Payment colours (`src/utils/paymentState.ts`, not yet released). Companies, Money, Home and the
  Business screen use one set: green **Paid** (or **Active** when nothing falls due), amber **Due soon**
  (7 days or less left) and **Unpaid (grace)**, red **Awaiting payment** and **Read-only**, blue
  **Trial**, grey **Suspended** and **Deleted**. In the business switcher only the company's owner sees
  it (`my_workspaces`, migration `20261231053`).
- Coming back from Paystack needs **Platform settings → Name & addresses → app address** to be the web
  app's address: the phone and computer apps return through `<app address>/pay-return`.
- Clear billing (migration `20261231042`, not yet released):
  - Owners can renew from 30 days before the due date (7 when a month or less was paid last);
    `fn_renewal_opens_on`, enforced in `owner_start_renewal`. A payment recorded in the Console is not limited.
  - Every payment keeps what it was for (`platform_payments.lines`, `addons`) and the days it covers;
    they can't be changed afterwards. **Companies → Payments** shows the same lines as the owner sees.
  - An approved module request becomes a billed add-on from the next bill. Modules approved that
    way before this are billed from the next bill too, with nothing charged for the days left. Modules
    the platform gave by hand stay in `custom_limits`, free; the owner sees "Added by us, free".
  - Approving, voiding and linking payments work as before.
- The renewal reminder and "plan ended" emails now count from the paid-up date payments move
  (`current_period_end`); before `20261231037` they read a date frozen at the first payment, so
  companies that paid in the app never got them.
- Ways to pay (migration `20261231039`, not yet released). **Console → Money → Platform books → Ways to pay** switches M-Pesa,
  Card, and Google Pay / Apple Pay on or off for companies paying the platform. At least one stays on. The
  checkout hides what is off and the server refuses it. Cards already saved still renew by themselves.
- Plan payments are in whole shillings, because an M-Pesa prompt can only ask for whole shillings
  (migration `20261231022`, released in v1.24.0). Plan and add-on prices, set-up fees, VAT, the days-left
  price of an upgrade and maintenance amounts are rounded to the nearest shilling, and the payment fee
  (`fn_platform_fee`) is rounded up to the next shilling. Amounts still show with two decimals
  (KSh 6,092.00). The console refuses a typed price with cents, and the database refuses a charge or
  payment attempt with cents (`fn_platform_whole_shillings`).
- A plan change that needs approval goes to the platform operator, and takes effect once approved.
- A company whose subscription has ended goes to *grace*, then *read only*, then *suspended*. In read-only
  mode you can see records but not change them.

## Part III: Money set-up

<!-- fig -->
![Payments & Expenses](../images/screens/payments-expenses.jpg)

*Figure 3: Payments & Expenses (demo shop).*

Money movements are recorded in the app. Before the first sale, switch on only the methods you use.

### 10. Payment methods

**Settings → Payment methods** switches each method on or off: Cash, M-Pesa, Card, Bank, Airtel Money.
A method that is off does not appear at the till. Credit (on account) is always available to a customer
who has credit terms.

### 11. M-Pesa (Safaricom Daraja)

Each company uses its own Daraja app. Under **Settings → M-Pesa (Daraja)** enter the company's
Daraja keys and shortcode, and choose the prompt or till set-up you use.

Two kinds of M-Pesa payment come in:

- **Prompts (STK push)** that the app sends to a customer's phone for a sale. The payment is confirmed
  by Safaricom's callback.
- **Till and paybill payments** that customers send straight to the company's till. These arrive in
  **Unclaimed Payments** until matched to a sale or a customer account.

Till numbers have no account numbers the app can read. Till payments are matched by a person.

> **Note:** Callbacks are stored before they are processed, so a temporary database error does not lose
> a payment. A callback that cannot be matched stays in the inbox for a person to check.

### 12. Airtel Money

Under **Settings → Airtel Money** enter the company's Airtel keys. Copy the callback address shown there
into the Airtel developer portal. The callback carries the company's own token, so it is unique to the company.

### 13. Paystack: cards, M-Pesa and Airtel prompts

Each company connects its own Paystack account under **Settings → Paystack**. The secret key is kept on the server; the app never
shows it. A payment is checked with Paystack before it is recorded, and the amount is taken from
Paystack, not from the request. Keys are per branch.

The rest of this section is migration `20261231038`, not yet released.

The screen walks the owner through six steps:

1. Open a Paystack account for the business. Choose Kenya; have the ID, KRA PIN and bank or M-Pesa details ready.
2. Wait for Paystack to approve the business.
3. In Paystack, open **Settings → API Keys & Webhooks**.
4. Copy the address shown in the app into **Live Webhook URL** and save. The same address serves every
   branch. Leave the Callback URL empty.
5. Copy the **Live Secret Key** and paste it in the app.
6. Press **Check and connect**.

After connecting:

- **Payment updates** says *Waiting for the first one*, then *Working* with the time of the last one. If a
  payment went through but Paystack never told the app, it says to copy the address again. Payments are still
  found without it, because `payment-sweep` asks Paystack every 2 minutes, but later.
- **Card payments online** and **M-Pesa and Airtel prompts** are switched separately. A network with its own
  keys (Daraja, Airtel) always uses those.
- **Paystack pays us into** Bank or M-Pesa: choose what the Paystack account is set to. A daily job
  (`run_paystack_payouts`, 04:30 UTC) reads Paystack's payouts and moves the money out of the Paystack
  balance. Payments the app doesn't know, or from before this change, are left out.
- The fee Paystack took is recorded as the expense **Payment fees**, once per payment.
- A paid till prompt or link that no sale used is recorded as a walk-in payment after 30 minutes, and staff
  are told. When an M-Pesa sale of the same amount was saved about then without a confirmed payment (the
  cashier typed the SMS code), the prompt stays in Unclaimed Payments with a note saying which sale, so the
  money isn't counted twice. Airtel Money has no such check.
- Before disconnecting, let Paystack pay out what it holds. The screen shows the amount and offers **Stop new
  payments**, because payouts are only read while the key is saved.
- Refunds are not sent through Paystack. Return the money from the Paystack dashboard or pay it by hand, and
  record it as before.

> **Note:** Whether M-Pesa and Airtel must be switched on for each Paystack account, and whether tax is
> added to Paystack's fees, can't be shown from code. Ask Paystack.

### 14. KRA: tax status, monthly file and automatic sending

Not yet in a release (migrations `20261231061` and `20261231062`; branch `kra-etims`). Every plan
keeps a KRA record of every sale and gets a monthly file for iTax. Sending each sale to KRA as it
happens is the paid add-on **KRA eTIMS automatic** (module `kra_auto`), through DigiTax only. The
direct KRA (OSCU) connection was removed (`20261231062`).

**Settings → KRA** (`src/features/settings/connections/KraSetup.tsx`; needs `kra.manage` or
`settings.integrations`):

1. **Tax status.** Choose **Turnover Tax** or **VAT registered**. A VAT-registered business must give its
   KRA PIN (it looks like `P051234567X`; the server refuses any other shape, `kra_save_tax_profile`). A
   Turnover Tax business sets its rate (1.50% unless changed). Saving needs `kra.manage`.
2. **VAT follows the tax status.** Sales, quotes and orders charge VAT only while the business is VAT
   registered (`vat_allowed`), at each product's VAT type (16%, 8%, zero-rated, exempt). A KRA
   connection is no longer needed for VAT. Business → Settings shows the result and links here.
3. **Sending sales to KRA.** Without the add-on the screen says how to add it. With it, the DigiTax steps
   and form below appear.

**The monthly file: Finance & Accounting → KRA → KRA monthly file**
(`src/features/finance/KraMonthsTab.tsx`; needs `kra.view`, which Owners, Admins and Managers have by
default):

- Every sale, sales invoice, credit note (refunds, cancelled and fixed sales) and voided invoice writes
  its lines to `kra_tax_lines` when it is saved, offline sales when they sync. Rows are never changed.
- One row per month, this month first, with its sales, credit notes, VAT (or Turnover Tax due) and
  how many late lines it holds. This month updates as sales come in.
- **Download** saves the month's Excel file (`kra-month-file`). It has six sheets: Summary, Sales register
  (every sale and invoice of the month, one row each), Sales to registered buyers (one row per invoice
  to a customer with a KRA PIN), Sales to unregistered buyers (totals per tax type), Credit notes, and
  Corrections. A sheet with nothing for the month says so in a line under its headings
  (`supabase/functions/kra-month-file/workbook.ts`). The Sales register sheet is not yet in a release.
- **Mark as submitted** (needs `kra.manage`; only once the month has ended) keeps that month's file in
  the business's files under `kra/` and freezes its figures. A sale that reaches a submitted month later
  (for example an offline sale) keeps its own date and is listed on the next open month's Corrections
  sheet. **Reopen** needs a reason, which goes in the audit log.
- A customer's **KRA PIN** is optional, on Edit customer. With it, that customer's purchases are listed
  by name in the monthly file.

> **Note:** The column headers of the two sales sheets follow iTax's VAT return as far as the code
> knows (`supabase/functions/kra-month-file/itax_columns.ts`). They have not been checked against the
> current iTax template yet, and the file's Summary sheet says so. Check them before uploading to iTax.

> **Note:** The monthly file helps file the return. It is not an eTIMS invoice. A customer who needs one
> can get it from KRA's eTIMS app, or the business can use the automatic add-on.

**Automatic sending through DigiTax** (add-on **KRA eTIMS automatic**; `DigitaxForm.tsx`):

1. Paste the shop's **DigiTax key**. It is checked with DigiTax and kept on the server; the app never shows
   it again. The KRA PIN and branch come from DigiTax. Without the add-on, connecting is refused
   (`KRA_ADDON_REQUIRED`).
2. **What you mostly sell** sets the classification code sent with products. Exempt and zero-rated products
   get DigiTax's own codes for those when **Goods in general** is chosen.
3. Press **Connect**. The form shows **Connected**, then how many products' stock has been sent.

DigiTax refuses a sale of goods it has no stock for, so Denso POS keeps DigiTax's stock equal to the shop's: every
product with stock is sent on connecting, and every later change (restock, damage, count, transfer,
production) within a minute or two. Every sale is then sent by the server, offline sales when they sync,
website and regular orders too. A credit note on a sale DigiTax has is sent as a KRA credit note after the
sale is signed. Anything not accepted is tried again, waiting longer each time (at most 6 hours), and the
platform's Telegram alert names it once it has waited 2 hours. If the add-on ends, new sales stay in the
monthly file only; sales already queued, and credit notes on sales KRA already has, are still sent.
DigiTax charges the shop for its service; the price is between the shop and DigiTax.

> **Note:** The DigiTax way was run with real calls against DigiTax's test system on 2026-12-14 and again on
> 2026-12-15 with the add-on check (`supabase/tests/kra/digitax_end_to_end.sh`). It has not been used with a
> live key. The add-on's price is not set yet.

> **Note:** Test keys work only on **Denso POS Test** (not yet in a release). On the live Denso POS app the
> M-Pesa sandbox choice, the **Send a test payment** button, Airtel's test (staging) mode, Paystack
> `sk_test_` keys and the keys of DigiTax test businesses are not shown or not taken, and the server refuses them, so a pretend payment
> never becomes real money and no receipt is marked "TEST - NOT VALID". Keys saved earlier in a test mode
> count as not connected on live; enter the real (live) keys. Checked in `supabase/functions/shared/system.ts`
> and `src/config/system.ts`.

### 15. Expenses, petty cash and wages

- **Expenses** are recorded with a category and who was paid. An expense that is paid later is still
  spending on the day it is owed.
- **Petty cash** is money taken from the till. Its categories can be edited by an administrator.
- **Wages** are recorded per person (`staff.pay`).

## Part IV: Website, marketing and email

<!-- fig -->
![Website workspace](../images/screens/website.jpg)

*Figure 4: Website workspace (demo shop).*

<!-- fig -->
![Email](../images/screens/email.jpg)

*Figure 5: Email (demo shop).*

### 16. Customer website

The website is set up from the **Website** screen. A company has a web address (its own slug) and can
connect its own domain when the plan includes it.

Publishing works like this: the draft is saved, previewed, checked (the SEO and content checks are shown),
then published. Only a published version is visible to shoppers. Each publish is kept in version history.

The site publishes a sitemap for search engines. Pages that should not be indexed are marked as such in the page's SEO settings.

**Product ideas votes** (not in a release yet, migration `20261231085_idea_up_down_votes.sql`). On the
website's Vote & suggest page a signed-in shopper votes for or against an idea, one vote each, and can
change or take it back. Shoppers see only the total number of votes (`get_product_ideas`). Staff see
the total with how many were for and against on Online orders > Product ideas
(`src/components/website/ProductIdeasTab.tsx`). The counts follow the votes by trigger and can't be
written directly.

What search engines get on every shop address (built by the server, `website/src/render.ts` and
`website/src/seo.ts`; since v1.33.0):
- each page's own title, description, canonical address and structured data; products carry their
  price, stock, seller and a picture (the shop's logo when the product has no photo);
- the contact page and the business details list every branch's address and phone when the shop has
  more than one branch;
- the feedback form and the product ideas votes are not offered to search engines (they are blank
  until the page's scripts run), so they are not in the sitemap;
- an address with a slash at the end (`/shop/`) forwards to the same address without it, on shop and
  platform addresses alike (`website/worker/index.ts`), so each page has one address.

### 17. Marketing

Campaigns, creatives, placements and schedules. Turn a campaign on, pause it or end it. Advert emails
carry an unsubscribe link, and a customer who unsubscribes is not sent further offers.

### 18. Email

**Email** (group *Admin*) holds:

- **Mailboxes** (for example sales, support, info). Each has a role-based list of who can read it (tick the roles;
  the choices are the roles on the Roles screen). Replies go out from the mailbox's address. A company with its own
  address (Business email, or mail on its own domain) sees and replies with that address; others see one with a
  short code after a `+` (not in a release yet, migration `20261231036`). The platform operator
  lists every domain that receives mail; mail that cannot be placed is kept under **Not filed** with the reason
  (code: `supabase/migrations/20261231025_email_inbound_domains.sql`, released in v1.24.0).
- **Sending domain.** The company's own domain is verified with the mail provider through DNS records.
  The Email screen shows whether it is verified.
- **Compose** (not in a release yet, migration `20261231046`). Owners and Admins write emails to chosen workers of the
  branch. Give another role *Write emails to workers* (`email.send_workers`) on the Roles screen to let it do the same;
  that role then also sees the workers' email addresses. Workers cannot turn these emails off.
- **Templates.** Change the text of automatic emails. The layout is fixed.
- **Automatic emails** and **logs**. A log shows *sent*, *delivered*, *delayed*, *bounced*, *spam* and
  *opened*. Only the provider's reports move an email past *sent*. Nothing is marked delivered without a report.

Invitation and verification emails are sent at once. Other emails are queued and sent within a minute.

## Part V: Stock and buying set-up

### 19. Products and stock

- Set each product's unit, cost, selling price, reorder level and category before the first sale.
- Opening stock is entered as a receipt of stock on the day you start. The opening count is then the
  starting point for Stock History.
- Stock changes only by recorded movements (sales, receipts, transfers, adjustments, wastage, counts).

### 20. Suppliers and purchases

- Add each supplier with the products they supply and their prices.
- Set the approval limits per role in Roles (`purchases.approve`). A purchase above a person's limit needs an
  approver.
- A supplier can be given a portal sign-in. The supplier sees only their own orders and statement.

### 21. Transfers between branches

Transfers move stock at cost and are not sales. Each transfer has a sender, a receiver and a status (on the way, received, cancelled). Shortages are settled by the sending branch.

## Part VI: Records, audit and retention

<!-- fig -->
![Audit Log](../images/screens/audit-log.jpg)

*Figure 6: Audit Log (demo shop).*

### 22. The audit log

Every change to a record that matters is logged with the person, the time and what changed. The log
is append-only: no one can edit or clear it.

Not in a release yet (migration `20261231041`): expenses and the permissions of each role are logged; staff being
online and the side effects of a sale are not; a PIN is never written to the log, only that it changed. Entries
written before this update keep what they hold: between migrations `20261231028` and `20261231041` a changed PIN was
written into the entry. The app never shows it. Change any PIN that was set in that time to be safe.

Not in a release yet (migration `20261231028`): customers, staff, product categories, delivery zones, expense and
petty cash categories and recipes are logged too, and a record removed for good keeps its last version. Someone
who may edit that kind of record can **Undo this change** or **Bring back** a removed record from the Audit Log
(`undo_audit_change`; the database checks the same permission). Money and stock records are never undone this way.

### 23. What is kept, and for how long

| Record | Kept | Notes |
|---|---|---|
| Money records (sales, payments, expenses, books) | 7 years | Kept as the tax and accounting rules require |
| Audit log | 7 years | Same as money |
| Stock history | Kept for good | Nothing removed |
| Points used | Kept for good | |
| Old crash and backup logs | Removed by the owner from Settings → Storage & old records | Only these; not sales or money |
| Deleted customer's personal details | Erased on request (`customers.erase`) | The sales and money records stay, with the name removed |

A daily retention job removes records only when their keeping period has passed and no rule still needs them.

### 24. Exporting your data

**Settings → Export data** downloads your records for a period as a spreadsheet. Keep a copy regularly.

**Everything** (not in a release yet; migration `20261231027`, edge function `export-company`). Someone with
`export.data` asks; the server builds one ZIP: `summary.xlsx`, `README.txt`, one CSV per kind of record (every
table that holds the company's rows, all branches, all time) and the uploaded files (up to 150 MB; the README
says if any were left out). Passwords, PINs, payment provider keys and other secrets are left out. The person who
asked is emailed a link valid 7 days; the last five exports are listed under the button. A company may make 3 a day.

When a platform admin deletes a company, an export is made at once for its owner and kept until the delete day.

**Bring back from a ZIP** (not in a release yet; migration `20261231079`, `src/components/export/RestoreFromZipPanel.tsx`).
Someone with `export.data` picks an **Everything** ZIP on the device and ticks what to bring back: delivery zones,
suppliers, product, expense and petty cash categories, assets, products, customers, staff details and recipes.
**Check** shows, per kind, how many are missing and how many differ from the ZIP, and in which columns (a file
opened and saved in Excel shows up here; such a file is refused when Excel has turned phone numbers or dates
round). Check also tries the writes, so anything Bring back would refuse shows now. **Bring back** adds the missing
ones and puts the changed ones back as they were in the ZIP. Nothing now in the shop is removed. The database
(`restore_from_export`) also needs that kind's edit permission (for example `products.update`) in each branch, and
skips rows of branches the person isn't in or of another company. It never brings back sales, payments,
purchases, stock, books, debts, points, balances, PINs, roles or logins, never merges or removes a customer, never
undoes an erased customer, changes a tier only with `loyalty.adjust`, and changes only the columns the file
carries. Uploaded pictures are not put back. Each change is in the Audit Log and can be undone there. It doesn't
run during a maintenance window.

A customer's own data (Data Protection Act request): on the customer's page, **Export their data**
(`customers.export`, `customer_data_export`). Logged in the audit log.

## Part VII: Daily and periodic checks

<!-- fig -->
![Settings](../images/screens/settings.jpg)

*Figure 7: Settings (demo shop).*

### 25. Day-end

A suggested routine. Each cashier closes the till for the shift. The owner or manager then checks:

1. **Home** and **Stock Report** (daily): the day's sales, money in by method, and stock moved.
2. **Payments**: money in matches the till. Unclaimed payments are matched.
3. **Expenses and petty cash**: each spend has a record.
4. **Deliveries**: each rider's trips are closed.
5. **Alerts**: low stock and overdue items.

### 26. Monthly

1. Check **Finance & Accounting**: the trial balance, and that the books balance.
2. Reconcile the money accounts and the supplier and customer statements.
3. Lock the books up to the month end.
4. Export the month's records and keep a copy.

### 27. Backups

The platform backs up the database regularly and keeps copies off the main server. A restore is requested
through the platform operator; the operator restores from a backup. Whether backups are running on live can't
be shown from the code: see Console → Backups. When a scheduled backup, files copy, cleanup or restore test
fails, or no backup is made for 2 hours, every platform admin gets a "Backup failed" email naming the live or test
database (at most one every 6 hours each; migration `20261231029`, not in a release yet).

Most mistakes don't need a backup: undo them from the Audit Log (section 22). For one company's records the
Audit Log can't cover, the operator brings them back from a backup with `scripts/db-backup.sh restore-company`
(not in a release yet): only that company is closed while it runs, and only products, categories, customers,
suppliers, staff details, assets, zones and recipes are brought back, never sales, money or stock. A link to a
record that is gone (a product's supplier, a staff member's open shift) is left empty instead of stopping the
restore (migration `20261231075`, since v1.33.0). The operator also keeps an offline copy of the backups:
`scripts/db-backup.sh get latest` saves the locked file for Google Drive, and `restore <file>` opens it without R2
(runbook section 6a). A shop's own offline copy is **Settings → Export data → Everything** (section 24); the
records people edit (products, customers, recipes and the like, not sales or money) can be loaded back from it with
**Bring back from a ZIP** (section 24, not in a release yet).

### 27a. Maintenance windows

Not in a release yet (migration `20261231026`, Console → **Maintenance**). The platform operator plans a window
for the whole platform or one company: a start time, how long, and a reason users see.

- **Notice.** A planned window starts at least 24 hours after it is planned. Sooner is an emergency and needs a
  reason (kept in the record). Owners and every active staff member with an email are emailed when it is planned,
  1 hour before, and when it ends (or is cancelled). The app and the online shop show a notice until it ends.
- **Read-only.** During a planned or emergency window, people can look but not save, in the app and the online
  shop. The database refuses every save by a signed-in person or shopper on every business table (a check on
  each table, `fn_guard_maintenance`). Server work keeps running: M-Pesa, Airtel and card payments are recorded,
  scheduled jobs run, emails are sent. Offline sales wait on the phone.
- **Closed.** A restore window (opened by the restore tool) stops every write to that company, server work
  included. M-Pesa callbacks are kept in their inbox and processed after.
- **Platform admins are never blocked**, so the Console keeps working during any window.
- **Overrun.** Past its end time, users see "taking longer than planned" and Telegram rings the operator (watchdog).
  The operator ends it or adds time. Ending is always by hand.
- **Problem message.** For an unplanned problem the operator can show one line to every user, and clear it.
- When the database itself can't be reached, the app and the shops read a copy of the status from the website
  Worker (`/status.json`). This copy needs the owner's set-up first (docs/TO_FINISH.md).

## Part VIII: Platform operator

This part is for the person who runs the platform, not for a business's staff.

### 28. The platform console

The console is inside the app. Platform administrators see the sections below. Other users do not see it.

Related screens share one page and show as tabs on it (not in a release yet; `src/features/console/pages.ts`).
On a computer the list on the left shows the pages under four groups: Today, Business, Setup and You. On a
phone the bottom bar has Home, Approvals, Companies, Money and More, and it slides away while you scroll down
and comes back when you scroll up. **More** opens the same sheet as the business screens. Each page and tab
carries the number waiting there: sign-ups, modules and payments to approve, unread support messages, open
problem reports and unread platform email (it goes down as soon as you open an email). A count that cannot be
read stays hidden.

**Email > Compose** (not in a release yet) writes to company owners: everyone, by plan, by status (trial, active, ending
within 7 days, suspended) or by company. An owner of two companies gets one email about each. Values: first name, last
name, full name, company, plan, renewal date, amount due and days left. Owners can turn these emails off in Profile >
My emails; the check before sending names them. Emails written in Compose, by the platform and all companies together,
stop at 80 a day (`platform_settings.email_broadcast_daily_cap`; empty means no limit) so receipts and codes still fit
in the provider's daily limit; the rest go on the following days.

**Search all** (the magnifier in the top bar, or Ctrl+K) finds screens, companies, requests, payments, problem
reports and support messages; a payment opens its company (`src/features/console/search.ts`). To reload, pull
down from the top on a phone, or press the reload button in the top bar (F5 or Ctrl+R) on a computer. The
screens have no Refresh buttons of their own.

**Payments to approve** shows each payment with one row of buttons: green Approve (or blue Link to a company
when it came in with no company) and red Reject. **Money** lists the companies that pay, with those behind on
paying first (red edge) and those due within 7 days next (amber edge).

| Page | Tabs | Use it to |
|---|---|---|
| Home | | Money, growth, break-even and use |
| Approvals | Sign-ups & plans, Modules, Payments, Google sign-in | Approve sign-ups, plan changes, requested modules and online payments; website addresses to add to or remove from Google sign-in |
| Help desk | Messages, Problem reports, Support access | Reply to companies, resend alerts, open a branch whose owner has allowed it |
| Companies | | Plans, add-ons, limits, trials, suspend or delete |
| Money | Received & owed, Platform books, Our running costs | Payments received, who owes, what the platform costs and the break-even point |
| Plans & pricing | Plans, Add-ons, Free trial & unpaid, Paying, Costs to others | Plan prices, add-on prices, the free trial, grace and read-only days, VAT and how to pay, estimates of charges paid to others (no longer shown on the plan page; not in a release yet) |
| Email | | Platform emails, sending and logs |
| AI | | Provider and model for every company, and use today |
| System | Maintenance, Backups, Activity | Plan read-only windows (not in a release yet), database backups, restores and health, what administrators changed |
| Platform settings | Name & addresses, Get found | Name, domain, addresses, search engines |
| Admins & profile | Platform admins, My profile | Invite or remove platform administrators (see below), your own details |
| About this app | | Version and updates |

**Approvals > Google sign-in** (not in a release yet; `src/features/console/ConsoleSigninAddresses.tsx`,
migration `20261231067_signin_address_tasks.sql`) lists website addresses to update by hand, because Google
gives no way for the app to do it. A task is written by the database when a company's website address is
set or renamed, its own domain is connected, changed or removed, or the company is deleted or brought back
(the platform address `<name>.<platform domain>` and active own domains of the main branch). For **Add**, put
`https://<address>` in Google Cloud > Credentials > the Web client > Authorised JavaScript origins and
`https://<address>/**` in Supabase > Authentication > URL Configuration > Redirect URLs; for **Remove**, take
them out. Then press **Done**. Open tasks are also sent to Telegram by the watchdog (check
`signin:addresses`), again each re-alert period while any is open, with a "fixed" message once all are done.
When the migration is first applied, every company's current addresses appear once as **Add** tasks
("Already live: check it is listed"). While an Add task is open, the shop owner sees on Website >
Publishing: "Google sign-in on <address> will work within 12 hours, once the admin approves the change."

In **Settings > Name and addresses**, **Contact on the public pages** holds a WhatsApp number, a phone
number and a location (migration `20261231073`, since v1.33.0; `src/features/PlatformConsoleView.tsx`).
Numbers take digits, spaces and a leading `+` only. denso.co.ke shows them in the footer, on the contact page
(`/contact`), as **Chat on WhatsApp** on the questions page (`/help`, not yet released) and on any
plan whose price is "Ask us", and as the business's details in the page data search engines read. The
support email (Email settings) shows too. An empty field is simply left out; with no WhatsApp number there
are no WhatsApp buttons. The public pages call the platform **Denso POS** (the platform name with "POS"
added) so searches do not mix it up with the car-parts maker (`brandName`, `website/worker/platformLayout.ts`).

In **Plans**, a switch on each subscription plan, **Suggested on the plans page**, marks the plan denso.co.ke
highlights with the main button; one plan at most, or none (`platform_set_suggested_plan`, migration
`20261231017`, not in a release yet). **Add-ons** sets each add-on as a percentage of the plan that includes it
(one Save for all changes) and checks, for each step up from one plan to the next, that one add-on is cheaper
than upgrading and all of them cost more; pairs that skip a plan show only when they fail (code after release
1.15.0; `src/features/console/ConsolePricingMaths.tsx`). Any paid plan can buy any priced module as an add-on.

**Platform admins** (not in a release yet; migration `20261231035`, `src/features/console/ConsoleTeam.tsx`):

- The first platform admin is the **owner**. Nobody can remove or demote the owner.
- Adding someone sends them an email. They sign in with that email address (creating the account first if they
  have none) and press **Accept** or **Decline**. Nobody becomes an admin without accepting. An invitation lasts
  7 days; inviting again sends a new one.
- Only the owner can invite and remove admins, unless the owner switches on **Can invite and remove admins** for
  another admin. Switching it off also drops the invitations that admin sent. Only the owner can change the switch.

### 29. Deleting or suspending a company

- **Suspend** stops a company from signing in. It can be undone.
- **Delete** suspends the company for 14 days, then purges it. The owner is emailed at each step with
  the reason. The delete waits three minutes before it takes effect and can be cancelled in that time.
- A purge removes the company's data. Money and audit records are kept as Part VI sets out until their period ends.

### 30. Problem reports and alerts

The app sends a problem report to the platform operator when something fails. The operator sees it under
Problem reports. Alerts for the operator's own systems (the database, the web app and the health check)
go to the operator's Telegram chat.

### 31. AI for the platform

The platform sets up the AI provider and model for all companies (**AI** section). A business only switches
its own AI assistant on or off, per use. The AI reads each company's figures with the signed-in person's own access.

## Part IX: Troubleshooting

| Problem | Likely cause | What to do |
|---|---|---|
| A payment method is missing at the till | Switched off, or the company's keys are not set | Settings → Payment methods; Settings → M-Pesa (Daraja) or Airtel Money |
| An M-Pesa payment did not appear | Callback not received, or no matching sale | Unclaimed Payments; then the callback inbox |
| A person cannot see a screen | Role lacks the permission, or the plan lacks the module | Roles; Business → Plan |
| A person cannot change a record | The database refused it, usually a permission or a locked period | Check the role; check whether the books are locked |
| Two screens show different money | Report it. Do not correct by hand | Problem report from the support message |
| Invitation email not received | Spam, or the address was mistyped | Revoke and invite again with the right address |
| VAT not showing | The business is not marked VAT registered | Settings → KRA → Tax status |

For developer-level problems, see Section 14 of the [Technical Documentation](04-technical-documentation.md).
