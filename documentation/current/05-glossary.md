# Denso POS Glossary (GL)

Release v1.26.0 · Updated 2026-12-31 · Terms as the app and the other documents use them.

| Term | Meaning |
|---|---|
| Admin | A role with every permission, set by the owner, until the owner limits it on Roles (not in a release yet). See Roles |
| Advisor (Kim) | The AI card on Home that reads the company's figures and suggests what to look at. It changes nothing itself |
| Area advisor | The AI cards on Promotions & Points and on Payments & Expenses |
| Audit log | The append-only record of who changed what and when |
| Books | The double-entry ledger. Every posting has equal debits and credits |
| Branch | A place where stock is kept and sales are made. A company has one or more |
| Business | Another word for a company in some screens |
| Cashier | A role that sells at the till |
| Company (tenant) | The business that holds its own data, plan, staff and branches |
| Credit | A sale not paid now. It goes on the customer's account |
| Customer tier | Bronze, Silver or Gold, earned through points |
| Daraja | Safaricom's API for M-Pesa. Each company uses its own Daraja app |
| Debt | Money a customer owes for credit sales, paid by debt payment |
| Denso POS | The staff app's name for live releases |
| Denso POS Test | The test build of the app, used to try a release before it reaches the shops |
| Delivery mode | How a delivery is paid at the till: On our bill, Pay the rider, or Free |
| DigiTax | A KRA-approved eTIMS integrator. With the KRA eTIMS automatic add-on a shop sends each sale to KRA through it, with its own DigiTax key (not yet in a release) |
| Edge function | Server code run by Supabase (Deno). Used where a secret or an outside callback is involved |
| eTIMS (KRA) | Kenya Revenue Authority's electronic tax system. Sales reach it as they happen only with the KRA eTIMS automatic add-on; every plan has the KRA monthly file instead |
| KRA monthly file | The month's sales, credit notes and corrections as an Excel file for filing on iTax (Finance & Accounting → KRA). A month marked submitted no longer changes |
| Turnover Tax (TOT) | Tax on gross sales for small businesses that are not VAT registered; the monthly file works out what is due at the business's rate |
| Expense | Money spent by the business. Rider pay and petty cash are kinds of spending |
| Lock date | The date up to which the books are locked. Nothing dated on or before it changes |
| Module | A group of features a plan includes, for example buying or online store. A locked module hides its screens |
| Money account | Where money is held (cash, M-Pesa, Airtel, card, bank). Its balance is the sum of its records |
| Outbox | The device's queue of sales waiting to send when the connection is down |
| Owner | The person who created the company. Holds every permission by default |
| Paybill and till | M-Pesa payment numbers. Customers pay the till or paybill; the payment arrives as an unclaimed payment until matched |
| Payment prompt (STK push) | A request sent to a customer's phone to confirm a payment |
| Permission | One named right, such as `pos.refund`. Checked by the screen and enforced by the database |
| Petty cash | Small money taken from the till, recorded with a category |
| Plan | The package a company buys: its limits and modules |
| Points | Reward units earned on purchases and paid debts, used against sales. Never cash |
| Promotion code | A code a customer types at the till or on the website for a discount |
| Purchase | An order to a supplier. Received into stock and posted to the books |
| Receipt number | The sale's number, shown as `TXN-` followed by digits. Unique |
| Referral | A customer refers a friend. Both can be rewarded |
| Regular order | A standing order for fixed days. Becomes one sale when delivered |
| RLS (row-level security) | Database rules that decide which rows each person may read or write |
| Rider | A role that delivers orders and is paid as rider pay |
| Rider pay | What the business owes a rider. Counted as spending on the day it is owed; paying it later is a separate record |
| Role | A named set of permissions (Owner, Admin, Manager, Cashier, Rider, Supplier) |
| Sale | A sale at the till or online. Voided or refunded, never deleted |
| Shift | A period a person is clocked in. Hours are kept from the clock records |
| Source type | The kind of record that posts to the books (sale, expense, supplier_payment, and so on) |
| Stock movement | Any change to stock: a sale, receipt, transfer, adjustment, wastage or count. Recorded in Stock History |
| Stock value (Stock History) | A change in what the stock is worth with no change in the count: the cost changed, or stock was bought or sent back at another price. It goes to the books too (not yet in a release) |
| Supplier bill | A bill from a supplier, matched to what was received and then paid |
| Supplier portal | The sign-in for a supplier, showing only that supplier's orders and statement |
| Suspended | A company that cannot sign in, after its subscription ended or it was suspended by the operator |
| Trial | The one free trial each person gets to try a plan |
| Transfer | Stock moved between two branches of one company. Not a sale. Shows as *on the way* until received |
| Unclaimed payment | A payment that reached the company's M-Pesa till or paybill and is not yet matched |
| VAT | Value-added tax. Shown and charged only when the company is VAT registered (Settings → KRA) |
| Void | Cancels a sale and reverses its money and books. The record stays |
| Wallet | A customer's prepaid balance, topped up and used for purchases and debts, or paid back to the customer |
| Workspace | The company and branch a person has open. Changing it is a full change of context |
