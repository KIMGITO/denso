# Product overview

Release v1.26.0 · Updated 2026-12-29 · For business owners, clients and partners

## The problem

A small shop often runs on four things that never agree: a till or notebook for sales, a phone
full of M-Pesa messages, a spreadsheet for stock, and an accountant's books at month end. Money
goes missing between them, debts are forgotten, and nobody can say what the profit was this week.

## The idea

Denso POS keeps **one record per money movement** and builds everything from it. The same record moves
the account balance, posts a balanced entry to the books, and feeds the figures on Home, Finance and
the shift report. There is no second source for those figures that can drift from the books.

## Who uses it

Roles are set per company and can be changed. The default roles in the app (`src/utils/permissions.ts`) are Admin, Owner,
Manager, Cashier, Supplier and Rider. Shoppers have their own logins on the website.

| Person | What they do in the app |
|---|---|
| Owner | Sees profit, debts, stock and staff; decides what each role may do |
| Manager | Runs a branch: stock, staff, approvals, reports |
| Cashier | Sells at POS, takes payment, records petty cash, clocks in and out |
| Rider | Sees deliveries and trips |
| Admin | A default role in the role list |
| Supplier | Has a supplier portal login |
| Customer | Shops on the company's website |

## A working day

1. **Staff clock in** on the Shift screen.
2. **Selling.** POS is the till: customer accounts, discounts, held sales, points and promo codes, and
   delivery. Once the customer is paying, the sale is locked until it is saved. Payment methods are Cash, M-Pesa, Airtel Money, Card
   and Bank, or credit for a customer account.
3. **Credit.** A credit sale becomes a debt on the customer's account. Repaying it moves money into
   the chosen account and clears the debt.
4. **Delivery.** A delivery is one of three kinds: charged to the customer, collected by the rider,
   or free. Riders have trips and pay is recorded the day it is owed.
5. **Buying.** Purchases, supplier bills and returns, with approvals, go into stock and the books.
6. **Evening.** The shift report and Petty Cash account for the till.
7. **Reports.** The books are posted as money moves. Profit, VAT (for VAT-registered businesses), a monthly KRA file for iTax
   and statements are on Finance and Accounting.

## Plans

Each company has a plan. A plan sets the number of branches and staff, storage, a daily AI cap, and
which of these modules are on: Buying and suppliers, Stock report, Branch transfers, Deliveries and
riders, Promotions and points, Regular orders, Recipes and ingredients, Quotes and orders, Bulk messaging,
Online store, Books and accounting, AI assistant and insights, and Own web address. The plan kinds are
a free trial (one per person), subscriptions, and a perpetual licence. A module a plan does not
include is hidden in the app and refused by the database.

Prices are set in the database by the platform operator and are not in this pack.

## What you get

- Staff apps for Windows, Linux, Android and the web. The desktop app has an update mechanism
  configured.
- A customer website per company, with its own look, pages, products, promo codes and reviews.
- Built-in accounting: books posted automatically, profit, VAT.
- An assistant that answers questions about your own figures.
- An audit trail, database backups and operator alerts.

See [02 Features](02-features.md) for the full list.
