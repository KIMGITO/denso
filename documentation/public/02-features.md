# Features

Release v1.33.0 · Updated 2026-12-31 · Screen names are the ones in the app (from `src/utils/screens.ts`).

## Selling

| Screen | What it does |
|---|---|
| POS | Full checkout: customer accounts, discounts, held sales, points, promo codes, delivery |
| Sales Log | Past sales and receipts |
| Payment Prompts | Ask for a debt or a deposit by M-Pesa or Airtel (managers) |
| Online orders | Website orders and messages |
| Website | Brand, design, pages and publishing, with a draft before publishing |

- **Payment methods:** Cash, M-Pesa, Airtel Money, Card, Bank, and Credit for a customer account.
  For M-Pesa, Airtel and bank payments the till requires the transaction code, and a sale's code
  cannot be changed afterwards (migration `20261217001_sale_payment_proof.sql`).
- **Delivery at the till:** charged to the customer, collected by the rider, or free.
- **Offline:** when the connection is down, sales are queued on the device and sent later. Each
  carries a reference, and the database refuses a second sale with the same reference. Credit and
  other money movements are not queued.
- **Receipts:** printed to ESC/POS printers over Bluetooth (Android) or Wi-Fi/LAN (Android and desktop),
  on 58 mm or 80 mm rolls. In the next release the desktop app also prints to receipt printers installed
  on the computer (USB), each printer can have its own roll, and the emailed receipt is the same
  paper-width receipt as the printed one. One layout draws the printed, PDF, emailed and WhatsApp copies.
  Receipts can carry QR codes: an optional second QR can point to your website, a WhatsApp chat,
  a Google review page or a custom link.

## Customers

| Screen | What it does |
|---|---|
| Customers | Customer profiles, debts, wallets, history; statements can be emailed |
| Promotions and Points | Loyalty points, promo codes, referrals |
| Regular Orders | Fixed-day customers. A person with the `customers.manage` permission approves them |
| Marketing | Campaigns and adverts on the website |
| Feedback | Reviews and complaints |

A customer can be erased on request. Their name, phone, email and delivery details are removed and
their sales and ledger stay under "Erased customer". It is refused while the customer owes money or
holds money in a wallet.

## Stock and production

| Screen | What it does |
|---|---|
| Inventory | Products and stock. A product can be a dish made to order that each sale takes from its recipe |
| Stock History | Every change to stock |
| Stock Transfers | Move stock between branches. Shown at cost, and the receiving branch confirms what arrived |
| Ingredients | Things bought only to cook with (rice, flour, potatoes), with a short form and its own permissions. Never on the till or website. Not yet in a release |
| Recipes | Recipes and production batches. A recipe can use ingredients and products you also sell (milk into mala) from the same stock. Completing a batch records how much came out. Not yet in a release |
| Stock Report | Daily and monthly report per product: each branch a transfer went to, what each batch or dish used, batches still being made, and whether each product balances |

## Buying and deliveries

| Screen | What it does |
|---|---|
| Buying | Suppliers, purchases, approvals, supplier bills, returns to suppliers, approval limits per role |
| Deliveries | Riders, trips and areas |
| Supplier portal | A login for suppliers (`SupplierPortalView`) |

## Money

| Screen | What it does |
|---|---|
| Payments and Expenses | Payments, expenses and methods |
| Unclaimed Payments | Till payments waiting to be linked to a sale or a customer's account |
| Petty Cash | Money taken from the till |
| Finance and Accounting | Profit, books, VAT and the KRA monthly file |

## Team and administration

| Screen | What it does |
|---|---|
| Shift | Clock in and out |
| Workers | Staff, invitations and schedules |
| Roles | What each role can see and do |
| Email | Inbox, templates, automatic emails and delivery logs; write styled emails to chosen workers (not in a release yet) |
| Audit Log | Who changed what; undo a change to a product, customer, supplier or category, or bring back a removed one (not in a release yet) |
| Business | Plan, add-ons, payments, branches and support |
| Settings | Payment methods and connections (M-Pesa Daraja, Airtel Money, Paystack, KRA tax status and eTIMS, AI, Canva), receipts and invoices, selling online, and exports: a period as a spreadsheet, or everything as one ZIP of every record and file. The four-group layout and the ZIP are not in a release yet; people see only the sections their role can change |

## Assistant

| Feature | What it does |
|---|---|
| Assistant | Ask about your business. The AI name defaults to "Kim" and can be changed in the build settings |
| Home advisor | Advice on Home. Every figure is worked out in code from the books, and the AI explains and recommends; it does not produce the numbers |
| Area advisors | Short advice on Promotions and Points, and Payments and Expenses |

A company can switch AI on or off per use. The platform operator sets the provider and model. A daily
cap comes from the plan.

## Companies and branches

- A company can have several branches, up to its plan's limit.
- Companies are separated by row-level security.
- Shoppers sign in per company. One email can have a different password at each company, and no
  company can see the others' shoppers (`shop-auth` function).

## Platform operator console

For the party running Denso POS as a service. Related screens share one page, as tabs. A search box finds
screens, companies, requests, payments, problem reports and messages (tabs and search: not in a release
yet). Pages in the console:

| Group | Pages (tabs) |
|---|---|
| Today | Home; Approvals (sign-ups and plans, modules, payments); Help desk (messages, problem reports, support access) |
| Business | Companies; Money (received and owed, platform books, running costs); Plans and pricing (plans, add-ons, free trial and unpaid, paying, costs to others) |
| Setup | Email; AI; System (maintenance with planned read-only windows, not in a release yet; backups; activity); Platform settings (name and addresses, get found) |
| You | Admins and profile; About this app |

Companies can be suspended or deleted. A deleted company is suspended and kept for 14 days before a
nightly job purges it. Dangerous actions wait 3 minutes and can be cancelled.

**Not in release v1.15.0 (in the code after it):** business email add-ons (a short address such as
`yourshop@<platform domain>`, and receiving mail on your own domain, both read and answered in the app);
add-on pricing as a percentage of the plan that
already includes the module, with a "Pricing maths" screen; and platform charges paid by M-Pesa or
card, with a platform ledger and admin approval.

## Integrations

| Integration | What is in the code | Confirmed against the provider? |
|---|---|---|
| M-Pesa (Daraja) | Prompts, till payments, callbacks, a scheduled check of stuck prompts | Not provable from code. Confirm per deployment |
| Airtel Money | Prompts and callbacks | Not provable from code. Confirm per deployment |
| Paystack | Cards, payment links with QR and, not yet in a release, M-Pesa and Airtel Money prompts for a shop without its own keys. The amount is confirmed with Paystack; its fees and payouts are recorded by themselves | Not provable from code. Confirm per deployment |
| KRA | Every plan: tax status (VAT registered or Turnover Tax) and a monthly Excel file for iTax, built from every sale and refund as it happens. Add-on: each sale sent to KRA eTIMS as it happens through DigiTax, a KRA-approved integrator (not in a release yet). The file's columns are not yet checked against the current iTax template | Monthly file: built and tested in code. DigiTax: run against its test system only |
| Email (Resend) | Sending, delivery reports, inbound mail for the inbox | Not provable from code |
| USSD ordering (Africa's Talking) | Dial-code ordering for customers without a smartphone | Not provable from code |
| Canva | Each person connects their own account | Not provable from code |
| Android reminders | Native alarms (`AlarmManager`) and push messages | Not provable from code |

## Not in this version

- Languages other than English.
- Full support for Ugandan and Tanzanian shillings beyond the currency choice at set-up. Money is shown with the currency code the business chose, and the payment and tax integrations are Kenyan.
- Payroll and payslips. There is no payroll code. It is on the roadmap.
