# Features

Version 1.15.0 · The screen names below are the ones in the app (taken from `src/utils/screens.ts`).

## Selling

| Screen | What it does |
|---|---|
| Quick Sale | Sell in a few taps |
| POS | Full checkout: customer accounts, discounts, delivery, split payment |
| Sales Log | Past sales and receipts; void or refund (never delete) |
| Payment Prompts | Send M-Pesa or Airtel payment requests to the customer's phone |
| Online orders | Orders and messages from the company website |
| Website | Brand, design, pages, draft and publish |

Sales made while offline are queued on the device and sent when the connection returns. Each carries
a unique reference, so a retry cannot create a second sale. Receipts print on thermal printers and carry a QR code.

## Customers

| Screen | What it does |
|---|---|
| Customers | Profiles, debts, wallets, history, statements |
| Promotions and Points | Loyalty points, promo codes, two-sided referrals |
| Regular Orders | Fixed-day customers: per-weekday amounts, owner approval, one sale per delivery |
| Marketing | Campaigns and adverts on the website |
| Feedback | Reviews and complaints, with an automatic summary |

## Stock and production

| Screen | What it does |
|---|---|
| Inventory | Products, prices, stock levels, low-stock alerts |
| Stock History | Every change to stock, kept permanently |
| Stock Transfers | Move stock between branches at cost; not counted as a sale |
| Production and BOM | Recipes and production batches, stated per batch |
| Stock Report | Daily and monthly report per product |

## Buying and deliveries

| Screen | What it does |
|---|---|
| Buying | Suppliers, purchase orders, approvals, receiving into stock, supplier bills and returns |
| Deliveries | Riders, delivery areas, trips (one pay per round), rider pay |

## Money

| Screen | What it does |
|---|---|
| Payments and Expenses | Account balances per method, expenses, transfers |
| Unclaimed Payments | Till payments that arrived without a matching sale, to be linked |
| Petty Cash | Money taken from the till, by category |
| Finance and Accounting | Profit, double-entry books, VAT, reports |

## Team and administration

| Screen | What it does |
|---|---|
| Shift | Clock in and out; hours; "still working?" prompts |
| Workers | Staff, invitations, schedules, employee records |
| Roles | Choose what each role may see and do |
| Email | Shared inbox, templates, automatic emails, delivery log |
| Audit Log | Who changed what, and when |
| Business Management | Branches, details, logo |
| Settings | Receipts, messages, backups |

## Intelligence

| Feature | What it does |
|---|---|
| Assistant | Ask about your business in plain words. It reads only what the signed-in person may see, and returns drafts as cards to confirm |
| Home advisor | Plain-language strengths and weak spots from figures calculated in code; the AI explains them, it does not invent them |
| Area advisors | Short advice on promotions, payments and finance |

AI use is switchable per company and per use, and capped per day by plan.

## Multi-branch and multi-company

- A company can have several branches. Switching branch changes the whole working context.
- Every company is isolated from every other by the database.
- A person with several shops can choose between them after signing in.

## Platform operator tools

For the party running Denso as a service: company sign-ups and plan approvals, plan and add-on pricing,
suspend and delete with a delay, payment settlement, problem reports, and search-engine tools.

## Integrations and their status

| Integration | Status |
|---|---|
| M-Pesa (Safaricom Daraja): prompts, till payments, callbacks | Built. Each company uses its own Daraja credentials. Confirm against Safaricom's service for each deployment |
| Airtel Money | Built. Needs Airtel credentials and a confirmation run per deployment |
| Card payments (Paystack) | Built. Amounts are confirmed with Paystack, not taken from the request |
| KRA eTIMS (tax) | Built. Needs KRA credentials and a sandbox confirmation per deployment. VAT is hidden until eTIMS is connected |
| Email (Resend) | Built: sending, delivery reports, receiving |
| USSD ordering (Africa's Talking) | Built |
| Canva | Built: each person connects their own account |
| Push and ringing alarms (Android) | Built: native alarms that ring offline |

## Not in this version

- Languages other than English.
- Currencies other than Kenyan shillings. Number formatting is fixed to the Kenyan locale.
- Payroll with statutory deductions is designed but not built.
