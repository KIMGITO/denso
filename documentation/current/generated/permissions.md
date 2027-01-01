# Permission reference (generated)

Generated from `src/utils/permissions.ts` by `documentation/tools/generate_reference.py`.
Do not edit by hand. The database enforces the same codes through `has_permission`.

## Roles and what they start with

| Role | Description | Permissions at default |
|---|---|---|
| Owner | Owns the business. Can do everything | 200 of 200 |
| Admin | Everything, unless the Owner limits it | 200 of 200 |
| Manager | Runs the shop day to day | 118 of 200 |
| Cashier | Sells at the till | 35 of 200 |
| Rider | Delivers orders | 10 of 200 |
| Supplier | A supplier. Sees only their orders and payments. | 6 of 200 |

## Every permission

| Code | Category | What it allows | Roles with it by default |
|---|---|---|---|
| `home.view` | Screens | Open Home and business figures | Owner, Admin, Manager |
| `dashboard.view` | Screens | Open the shifts calendar and own schedule | Owner, Admin, Manager, Cashier, Rider |
| `complaints.view` | Screens | Open customer reviews and complaints | Owner, Admin, Manager, Cashier |
| `online_store.view` | Screens | Open website orders and customer messages | Owner, Admin, Manager, Cashier |
| `website.manage` | Website | Edit, publish and track your website | Owner, Admin |
| `complaints.reply` | Screens | Reply to customer reviews and complaints | Owner, Admin, Manager |
| `staff.schedule` | Screens | Create and edit staff schedules | Owner, Admin, Manager |
| `business.view` | Business & Settings | View company details | Owner, Admin, Manager, Cashier, Rider |
| `business.create` | Business & Settings | Create new business units | Owner, Admin |
| `business.update` | Business & Settings | Modify active company info | Owner, Admin |
| `business.delete` | Business & Settings | Delete business workspace | Owner, Admin |
| `business.switch` | Business & Settings | Switch active branch context | Owner, Admin, Manager |
| `business.view_all` | Business & Settings | Access all business contexts | Owner, Admin |
| `settings.view` | Business & Settings | Access configuration dashboards | Owner, Admin, Manager |
| `settings.update` | Business & Settings | Edit settings preferences | Owner, Admin, Manager |
| `settings.theme` | Business & Settings | Toggle user themes | Owner, Admin, Manager, Cashier, Rider |
| `settings.tax` | Business & Settings | Configure KRA VAT rules | Owner, Admin, Manager |
| `support.report` | Business & Settings | Report a problem to the app developer | Owner, Admin |
| `settings.delivery` | Business & Settings | Configure courier parameters | Owner, Admin |
| `settings.integrations` | Business & Settings | Manage third-party API links | Owner, Admin |
| `settings.storage` | Business & Settings | Configure upload folders | Owner, Admin |
| `settings.security` | Business & Settings | Initiate security lockouts | Owner, Admin |
| `products.view` | Products & Inventory | Browse and search products catalog | Owner, Admin, Manager, Cashier |
| `products.create` | Products & Inventory | Add new items to registry | Owner, Admin, Manager |
| `products.update` | Products & Inventory | Modify prices and products info | Owner, Admin, Manager |
| `products.delete` | Products & Inventory | Archive or remove product items | Owner, Admin |
| `products.import` | Products & Inventory | Bulk load products via CSV | Owner, Admin, Manager |
| `products.export` | Products & Inventory | Export products database | Owner, Admin, Manager |
| `products.manage_categories` | Products & Inventory | Configure product category filters | Owner, Admin, Manager |
| `products.manage_discounts` | Products & Inventory | Apply product-level discount codes | Owner, Admin |
| `products.manage_tax` | Products & Inventory | Override product tax tiers | Owner, Admin |
| `products.manage_images` | Products & Inventory | Update catalog covers | Owner, Admin |
| `inventory.view` | Products & Inventory | View current stock levels | Owner, Admin, Manager, Cashier |
| `inventory.receive_stock` | Products & Inventory | Accept stock arrivals | Owner, Admin, Manager, Cashier |
| `inventory.adjust_stock` | Products & Inventory | Log manual adjustments | Owner, Admin, Manager |
| `inventory.transfer_stock` | Products & Inventory | Send stock, answer requests, settle shortages | Owner, Admin, Manager |
| `inventory.request_transfer` | Products & Inventory | Ask another branch for stock | Owner, Admin, Manager |
| `inventory.stock_count` | Products & Inventory | Perform shelf stock audits | Owner, Admin, Manager |
| `inventory.stock_history` | Products & Inventory | View stock logs timeline | Owner, Admin, Manager |
| `inventory.wastage` | Products & Inventory | Record spoiled, damaged or lost stock | Owner, Admin, Manager |
| `inventory.expiry` | Products & Inventory | Track product batch expiry dates | Owner, Admin, Manager |
| `inventory.import` | Products & Inventory | Import stock count logs | Owner, Admin |
| `inventory.export` | Products & Inventory | Export inventory logs | Owner, Admin |
| `inventory.manage` | Products & Inventory | General inventory supervisor controls | Owner, Admin |
| `pos.open_shift` | POS & Checkout | Open cashier register drawer | Owner, Admin, Manager, Cashier |
| `pos.close_shift` | POS & Checkout | Reconcile register at close | Owner, Admin, Manager, Cashier |
| `pos.create_sale` | POS & Checkout | Checkout sales carts | Owner, Admin, Manager, Cashier |
| `pos.cancel_sale` | POS & Checkout | Void draft checkout carts | Owner, Admin, Cashier |
| `pos.refund` | POS & Checkout | Process customer cashbacks | Owner, Admin |
| `refunds.create` | POS & Checkout | Refund any sale | Owner, Admin, Manager |
| `quotes.view` | Quotes & Invoices | See quotes | Owner, Admin, Manager |
| `quotes.manage` | Quotes & Invoices | Make, send, accept and decline quotes | Owner, Admin, Manager |
| `sales_orders.view` | Quotes & Invoices | See sales orders and deliveries | Owner, Admin, Manager |
| `sales_orders.manage` | Quotes & Invoices | Make, cancel and deliver sales orders | Owner, Admin, Manager |
| `invoices.view` | Quotes & Invoices | See invoices, credit notes and who owes | Owner, Admin, Manager |
| `invoices.manage` | Quotes & Invoices | Invoice orders, record payments, void invoices | Owner, Admin, Manager |
| `pos.discount` | POS & Checkout | Apply cart waivers | Owner, Admin, Cashier |
| `pos.override_price` | POS & Checkout | Override default price rules | Owner, Admin |
| `pos.walkin_customer` | POS & Checkout | Bypass loyalty on quick checkouts | Owner, Admin, Manager, Cashier |
| `pos.manage` | POS & Checkout | Edit checkout register profiles | Owner, Admin |
| `pos.apply_promotion` | POS & Checkout | Type a promotion or referral code | Owner, Admin, Manager, Cashier |
| `promotions.view` | Promotions & Referrals | See promotions, their uses and what they cost | Owner, Admin, Manager |
| `promotions.manage` | Promotions & Referrals | Create, change, switch off and archive promotion codes | Owner, Admin, Manager |
| `marketing.view` | Marketing | See campaigns, adverts and their figures | Owner, Admin, Manager |
| `marketing.manage` | Marketing | Run campaigns; upload pictures and videos; use Canva | Owner, Admin, Manager |
| `referrals.view` | Promotions & Referrals | See referrals, top referrers and what rewards cost | Owner, Admin, Manager |
| `referrals.manage` | Promotions & Referrals | Run the referral programme | Owner, Admin, Manager |
| `customers.view` | Customers & Loyalty | Access profiles registry | Owner, Admin, Manager, Cashier |
| `customers.create` | Customers & Loyalty | Add new customers | Owner, Admin, Manager, Cashier |
| `customers.update` | Customers & Loyalty | Edit contact information | Owner, Admin, Manager |
| `customers.delete` | Customers & Loyalty | Revoke customer accounts | Owner, Admin |
| `customers.erase` | Customers & Loyalty | Erase a customer's personal details on request | Owner, Admin |
| `customers.import` | Customers & Loyalty | Bulk upload customer lists | Owner, Admin |
| `customers.export` | Customers & Loyalty | Export client list | Owner, Admin |
| `customers.debts` | Customers & Loyalty | Review credit accounts | Owner, Admin, Manager, Cashier |
| `customers.loyalty` | Customers & Loyalty | Award membership tiers | Owner, Admin, Manager, Cashier |
| `customers.schedules` | Customers & Loyalty | Manage regular (fixed-day) orders | Owner, Admin, Manager, Cashier |
| `customers.manage` | Customers & Loyalty | Configure customer settings | Owner, Admin, Manager |
| `loyalty.view` | Customers & Loyalty | View loyalty setups | Owner, Admin |
| `loyalty.configure` | Customers & Loyalty | Switch points on or off, set value | Owner, Admin |
| `loyalty.adjust` | Customers & Loyalty | Manually override points | Owner, Admin, Manager |
| `orders.view` | Orders & Deliveries | Browse pending/synced order logs | Owner, Admin, Manager, Cashier |
| `orders.create` | Orders & Deliveries | Create draft orders | Owner, Admin, Manager, Cashier |
| `orders.update` | Orders & Deliveries | Modify pending order parameters | Owner, Admin, Manager, Cashier |
| `orders.cancel` | Orders & Deliveries | Cancel client orders | Owner, Admin |
| `orders.complete` | Orders & Deliveries | Mark orders as completed | Owner, Admin, Manager |
| `orders.assign_rider` | Orders & Deliveries | Select rider for order shipment | Owner, Admin, Manager, Cashier |
| `orders.manage` | Orders & Deliveries | Override order dispatch rules | Owner, Admin |
| `deliveries.view` | Orders & Deliveries | View courier route maps | Owner, Admin, Manager, Rider |
| `deliveries.create` | Orders & Deliveries | Initialize dispatch schedules | Owner, Admin, Manager |
| `deliveries.assign` | Orders & Deliveries | Assign routes to couriers | Owner, Admin, Manager |
| `deliveries.complete` | Orders & Deliveries | Mark deliveries as delivered | Owner, Admin, Manager, Rider |
| `deliveries.cancel` | Orders & Deliveries | Flag deliveries as failed | Owner, Admin, Manager, Rider |
| `deliveries.delivery_price` | Orders & Deliveries | Change delivery area prices | Owner, Admin, Rider |
| `deliveries.delivery_zones` | Orders & Deliveries | Add and edit delivery areas and their prices | Owner, Admin, Rider |
| `deliveries.manage` | Orders & Deliveries | Access courier fleet manager | Owner, Admin |
| `suppliers.view` | Suppliers & Purchases | Access suppliers catalog | Owner, Admin, Manager |
| `suppliers.create` | Suppliers & Purchases | Add suppliers | Owner, Admin, Manager |
| `suppliers.update` | Suppliers & Purchases | Edit supplier profiles | Owner, Admin, Manager |
| `suppliers.delete` | Suppliers & Purchases | Remove supplier listings | Owner, Admin |
| `suppliers.import` | Suppliers & Purchases | Bulk load supplier contracts | Owner, Admin, Manager |
| `suppliers.export` | Suppliers & Purchases | Download suppliers list | Owner, Admin, Manager |
| `suppliers.manage` | Suppliers & Purchases | Reconcile supplier statements | Owner, Admin |
| `purchases.view` | Suppliers & Purchases | Browse purchases registry | Owner, Admin, Manager |
| `purchases.create` | Suppliers & Purchases | Create purchase orders | Owner, Admin, Manager |
| `purchases.update` | Suppliers & Purchases | Modify draft purchase orders | Owner, Admin, Manager |
| `purchases.cancel` | Suppliers & Purchases | Cancel purchase orders | Owner, Admin |
| `purchases.approve` | Suppliers & Purchases | Approve purchases for delivery | Owner, Admin, Manager |
| `purchases.export` | Suppliers & Purchases | Download purchase history | Owner, Admin, Manager |
| `purchases.import` | Suppliers & Purchases | Load incoming supplier invoices | Owner, Admin |
| `purchases.print` | Suppliers & Purchases | Print purchase dossiers | Owner, Admin, Manager |
| `purchases.manage` | Suppliers & Purchases | Close purchase bills | Owner, Admin |
| `purchases.request_quote` | Suppliers & Purchases | Ask suppliers for prices and choose | Owner, Admin, Manager |
| `supplier_bills.manage` | Suppliers & Purchases | Enter, check and void supplier bills | Owner, Admin, Manager |
| `suppliers.portal` | Suppliers & Purchases | Give a supplier's people their own sign-in | Owner, Admin |
| `production.view` | Production & Recipes | See production batches | Owner, Admin, Manager |
| `production.create` | Production & Recipes | Log pasteurization run | Owner, Admin, Manager |
| `production.update` | Production & Recipes | Edit processing values | Owner, Admin, Manager |
| `production.delete` | Production & Recipes | Discard production batch logs | Owner, Admin |
| `production.approve` | Production & Recipes | Approve batch test results | Owner, Admin, Manager |
| `production.export` | Production & Recipes | Download production reports | Owner, Admin |
| `production.import` | Production & Recipes | Import formula sheets | Owner, Admin |
| `production.manage` | Production & Recipes | Manage production schedule | Owner, Admin |
| `bom.view` | Production & Recipes | View recipes database | Owner, Admin, Manager |
| `bom.create` | Production & Recipes | Create product formulas | Owner, Admin, Manager |
| `bom.update` | Production & Recipes | Edit product ingredients list | Owner, Admin, Manager |
| `bom.delete` | Production & Recipes | Archive formula entries | Owner, Admin |
| `bom.manage` | Production & Recipes | Manage pricing markup rules | Owner, Admin |
| `ingredients.view` | Ingredients | See ingredients | Owner, Admin, Manager, Cashier |
| `ingredients.create` | Ingredients | Add ingredients | Owner, Admin, Manager |
| `ingredients.edit` | Ingredients | Edit ingredients and move stock to and from products | Owner, Admin, Manager |
| `ingredients.delete` | Ingredients | Remove ingredients | Owner, Admin, Manager |
| `expenses.view` | Expenses & Payments | View expenses entries | Owner, Admin, Manager |
| `expenses.create` | Expenses & Payments | Log diesel, cooling costs | Owner, Admin, Manager |
| `expenses.update` | Expenses & Payments | Edit petty cash details | Owner, Admin, Manager |
| `expenses.delete` | Expenses & Payments | Delete expense logs | Owner, Admin |
| `expenses.export` | Expenses & Payments | Download expense registers | Owner, Admin |
| `expenses.manage` | Expenses & Payments | Adjust category budget limits | Owner, Admin |
| `pettycash.record` | Expenses & Payments | Record money spent from the till (petty cash) | Owner, Admin, Manager, Cashier |
| `finance.view` | Expenses & Payments | See the Finances page: profit, spending, debts, points | Owner, Admin, Manager |
| `accounting.view` | Expenses & Payments | See the books | Owner, Admin, Manager |
| `accounting.manage` | Expenses & Payments | Change the books | Owner, Admin |
| `payments.view` | Expenses & Payments | View cash/M-Pesa registers | Owner, Admin, Manager |
| `payments.verify` | Expenses & Payments | Verify payment claims | Owner, Admin, Manager, Cashier |
| `payments.refund` | Expenses & Payments | Process payment chargebacks | Owner, Admin |
| `payments.mpesa` | Expenses & Payments | Trigger M-Pesa push API | Owner, Admin, Cashier |
| `payments.prompt_debt` | Expenses & Payments | Send payment prompts for debts and deposits | Owner, Admin, Manager |
| `payments.approve_code` | Expenses & Payments | Approve typed M-Pesa and Airtel codes | Owner, Admin, Manager |
| `payments.cash` | Expenses & Payments | Accept physical cash ledger | Owner, Admin, Manager, Cashier |
| `payments.card` | Expenses & Payments | Charge cards online or on a card reader | Owner, Admin, Manager, Cashier |
| `payments.airtel` | Expenses & Payments | Send Airtel Money payment prompts | Owner, Admin, Cashier |
| `payments.configure` | Expenses & Payments | Turn payment methods on or off | Owner, Admin |
| `payments.manage` | Expenses & Payments | Audit payment configurations | Owner, Admin |
| `staff.view` | Staff & Roles | Access workers profiles | Owner, Admin, Manager |
| `staff.invite` | Staff & Roles | Issue join invitations | Owner, Admin |
| `staff.update` | Staff & Roles | Update profile permissions | Owner, Admin |
| `staff.remove` | Staff & Roles | Revoke staff memberships | Owner, Admin |
| `staff.roles` | Staff & Roles | Access roles assignment matrix | Owner, Admin |
| `staff.pay` | Staff & Roles | See and change workers' pay | Owner, Admin |
| `users.view` | Staff & Roles | Browse system user entries | Owner, Admin |
| `users.manage` | Staff & Roles | Administer system login blocks | Owner, Admin |
| `invitations.view` | Staff & Roles | Review active email invitations | Owner, Admin |
| `invitations.create` | Staff & Roles | Issue invitation tokens | Owner, Admin |
| `invitations.delete` | Staff & Roles | Revoke invitation tokens | Owner, Admin |
| `notifications.view` | Notifications & Alerts | Review user notification lists | Owner, Admin, Manager, Cashier, Rider |
| `notifications.send` | Notifications & Alerts | Broadcast message board updates | Owner, Admin, Manager |
| `notifications.manage` | Notifications & Alerts | Modify automated alert thresholds | Owner, Admin |
| `communication.view` | Notifications & Alerts | View the Customer Communication Center | Owner, Admin, Manager |
| `communication.send` | Notifications & Alerts | Send bulk messages to customers | Owner, Admin, Manager |
| `email.inbox` | Notifications & Alerts | Read the email inbox | Owner, Admin, Manager, Cashier |
| `email.reply` | Notifications & Alerts | Answer emails from those mailboxes | Owner, Admin, Manager, Cashier |
| `email.send_workers` | Notifications & Alerts | Write emails to workers | Owner, Admin |
| `email.manage_address` | Notifications & Alerts | Choose the business email address (add-on) | Owner, Admin |
| `email.manage_domain` | Notifications & Alerts | Receive email on your own domain (add-on) | Owner, Admin |
| `reports.view` | Reports & AI | Access dashboard audit ledger | Owner, Admin, Manager |
| `reports.sales` | Reports & AI | View sales trends charts | Owner, Admin, Manager |
| `reports.inventory` | Reports & AI | Analyze weekly velocity counts | Owner, Admin, Manager |
| `stock_report.view` | Reports & AI | Open the daily and monthly stock report | Owner, Admin, Manager |
| `kra.view` | Reports & AI | See the KRA months and download the monthly KRA file | Owner, Admin, Manager |
| `kra.manage` | Reports & AI | Set the KRA tax status and mark months as submitted | Owner, Admin |
| `reports.customers` | Reports & AI | Analyze customer cohorts | Owner, Admin, Manager |
| `reports.profit` | Reports & AI | Review gross profitability | Owner, Admin, Manager |
| `reports.expenses` | Reports & AI | Review operational cost categories | Owner, Admin |
| `reports.tax` | Reports & AI | Extract tax returns data | Owner, Admin |
| `reports.deliveries` | Reports & AI | Review delivery dispatch times | Owner, Admin, Manager |
| `reports.export` | Reports & AI | Download analytics dossiers | Owner, Admin |
| `reports.manage` | Reports & AI | Manage scheduled reporting jobs | Owner, Admin |
| `ai.use` | Reports & AI | Chat with Kim AI Assistant | Owner, Admin, Manager, Cashier, Rider |
| `ai.configure` | Reports & AI | Modify AI system configuration instructions | Owner, Admin |
| `ai.insights` | Reports & AI | Query AI recommendations | Owner, Admin, Manager |
| `ai.manage` | Reports & AI | Edit the assistant's AI keys | Owner, Admin |
| `audit.view` | Files & Audit Logs | Access system audit logs | Owner, Admin |
| `audit.manage` | Files & Audit Logs | Flush audit logs database | Owner, Admin |
| `files.view` | Files & Audit Logs | Browse uploaded cloud folders | Owner, Admin, Manager |
| `files.manage` | Files & Audit Logs | Delete cloud storage records | Owner, Admin |
| `assets.view` | Files & Audit Logs | Browse business assets registry | Owner, Admin, Manager |
| `assets.manage` | Files & Audit Logs | Modify assets status conditions | Owner, Admin |
| `import.data` | Files & Audit Logs | Bulk upload backup JSON data | Owner, Admin |
| `export.data` | Files & Audit Logs | Download all the company data and files (ZIP) | Owner, Admin |
| `google.connect` | Files & Audit Logs | Link direct spreadsheet pipelines | Owner, Admin |
