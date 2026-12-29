# Screen reference (generated)

Generated from `src/utils/screens.ts`. Do not edit by hand.
A permission listed as a constant (for example `MONEY_PERMISSIONS`) is shown by its screen id here.

| Group | Screen | Id | What it is for | Opens for anyone holding | Plan module |
|---|---|---|---|---|---|
| Selling | POS | `pos` | Full checkout | `pos.create_sale` | - |
| Selling | Sales Log | `sales` | Past sales and receipts | `orders.view` | - |
| Selling | Online orders | `online-store` | Website orders and messages | `online_store.view` | online_store |
| Selling | Website | `website` | Brand, design, pages and publishing | `website.manage` | online_store |
| Selling | Payment Prompts | `prompt` | Ask for a debt or deposit | `payments.prompt_debt` | - |
| Customers | Customers | `customers` | Customers, debts and wallets | `customers.view` | - |
| Customers | Marketing | `marketing` | Campaigns and adverts on your website | `marketing.view` or `marketing.manage` | online_store |
| Customers | Promotions & Points | `promotions` | Points, codes and referrals | `promotions.view` or `promotions.manage` or `referrals.view` or `referrals.manage` or `loyalty.view` or `loyalty.configure` or `customers.loyalty` | promotions |
| Customers | Regular Orders | `regular-orders` | Fixed-day customers | `customers.view` or `customers.schedules` or `pos.create_sale` | regular_orders |
| Customers | Feedback | `feedback` | Reviews and complaints | `complaints.view` | - |
| Stock | Inventory | `inventory` | Products and stock | `inventory.view` | - |
| Stock | Stock History | `stock-history` | Every change to stock | `inventory.stock_history` | - |
| Stock | Stock Transfers | `stock-transfers` | Stock between branches | `inventory.transfer_stock` or `inventory.receive_stock` or `inventory.request_transfer` | transfers |
| Stock | Ingredients | `ingredients` | Kitchen stock for recipes | `ingredients.view` | production |
| Stock | Recipes | `production` | Recipes and production batches | `bom.view` | production |
| Buying & deliveries | Buying | `buying` | Suppliers, purchases and bills | `suppliers.view` or `purchases.view` or `purchases.create` or `purchases.approve` or `supplier_bills.manage` | buying |
| Buying & deliveries | Deliveries | `deliveries` | Riders, trips and areas | `deliveries.view` | deliveries |
| Money | Unclaimed Payments | `unclaimed-payments` | Payments waiting for a sale or customer | `payments.verify` or `payments.mpesa` | - |
| Money | Payments & Expenses | `money` | Payments, expenses and methods | `payments.view` or `payments.cash` or `payments.mpesa` or `payments.airtel` or `payments.verify` or `payments.configure` or `expenses.view` or `expenses.create` | - |
| Money | Petty Cash | `petty-cash` | Money taken from the till | `pettycash.record` | - |
| Money | Finance & Accounting | `finance` | Profit, books and VAT | `finance.view` or `accounting.view` | - |
| Reports | Home | `home` | Your figures at a glance | `home.view` | - |
| Reports | Stock Report | `stock-report` | Daily and monthly report per product | `stock_report.view` | stock_report |
| Team | Shift | `dashboard` | Clock in and out | `dashboard.view` | - |
| Team | Workers | `workers` | Staff, invitations and schedules | `staff.view` | - |
| Admin | Roles | `permissions` | What each role can see and do | `staff.roles` | - |
| Admin | Email | `email` | Inbox, templates, automatic emails and delivery logs | `business.update` or `communication.view` or `email.inbox` or `email.send_workers` | - |
| Admin | Audit Log | `audit` | Who changed what | `audit.view` | - |
| Admin | Business | `business-management` | Plan, add-ons, payments, branches and support | `business.update` | - |
| Admin | Settings | `settings` | Payments, connections, documents and data | `payments.configure` or `settings.integrations` or `kra.manage` or `marketing.manage` or `settings.tax` or `website.manage` or `settings.storage` or `export.data` | - |
| You & the app | Assistant | `ai` | Ask about your business | `ai.use` | ai |
| You & the app | Notifications | `notifications` | Alerts and messages | everyone signed in | - |
| You & the app | My Profile | `profile` | Your details, PIN, sign out | everyone signed in | - |
| You & the app | About this app | `about` | Version and updates | everyone signed in | - |
