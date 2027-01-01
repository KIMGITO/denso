// src/utils/permissions.ts
// Permission codes, role defaults and the checks screens use. The database enforces the same
// rules (has_permission in RLS and functions), so these checks only decide what is shown.

import { useAuthStore } from "../stores/authStore";
import { useNotificationStore } from "../stores/notificationStore";
import { planAllowsPermission } from "../stores/planStore";

/** Permissions only the Supplier role has, shown on its own in Roles. */
export const SUPPLIER_PORTAL_CATEGORY = 'Supplier portal';

export type PermissionCode =
  // Top-level screens
  | 'home.view'
  | 'dashboard.view'
  | 'complaints.view'
  | 'online_store.view'
  // Add-ons with their own permission (20261231021)
  | 'website.manage'
  | 'stock_report.view'
  // KRA monthly file (20261231061)
  | 'kra.view'
  | 'kra.manage'
  | 'complaints.reply'
  | 'staff.schedule'
  // Business
  | 'business.view'
  | 'business.create'
  | 'business.update'
  | 'business.delete'
  | 'business.switch'
  | 'business.view_all'
  // Settings
  | 'settings.view'
  | 'settings.update'
  | 'settings.theme'
  | 'settings.tax'
  | 'support.report'
  | 'settings.delivery'
  | 'settings.integrations'
  | 'settings.storage'
  | 'settings.security'
  // Users & Staff
  | 'staff.view'
  | 'staff.invite'
  | 'staff.update'
  | 'staff.remove'
  | 'staff.roles'
  | 'staff.pay'
  | 'users.view'
  | 'users.manage'
  | 'invitations.view'
  | 'invitations.create'
  | 'invitations.delete'
  // Products & Categories
  | 'products.view'
  | 'products.create'
  | 'products.update'
  | 'products.delete'
  | 'products.import'
  | 'products.export'
  | 'products.manage_categories'
  | 'products.manage_discounts'
  | 'products.manage_tax'
  | 'products.manage_images'
  // Inventory
  | 'inventory.view'
  | 'inventory.receive_stock'
  | 'inventory.adjust_stock'
  | 'inventory.transfer_stock'
  | 'inventory.request_transfer'
  | 'inventory.stock_count'
  | 'inventory.stock_history'
  | 'inventory.wastage'
  | 'inventory.expiry'
  | 'inventory.import'
  | 'inventory.export'
  | 'inventory.manage'
  // POS & Checkout
  | 'pos.open_shift'
  | 'pos.close_shift'
  | 'pos.create_sale'
  | 'pos.cancel_sale'
  | 'pos.refund'
  | 'pos.discount'
  | 'pos.override_price'
  | 'pos.walkin_customer'
  | 'pos.manage'
  | 'pos.apply_promotion'
  // Promotions & referrals
  | 'promotions.view'
  | 'promotions.manage'
  | 'marketing.view'
  | 'marketing.manage'
  | 'referrals.view'
  | 'referrals.manage'
  // Customers & Loyalty
  | 'customers.view'
  | 'customers.create'
  | 'customers.update'
  | 'customers.delete'
  | 'customers.erase'
  | 'customers.import'
  | 'customers.export'
  | 'customers.debts'
  | 'customers.loyalty'
  | 'customers.schedules'
  | 'customers.manage'
  | 'loyalty.view'
  | 'loyalty.configure'
  | 'loyalty.adjust'
  // Orders & Deliveries
  | 'orders.view'
  | 'orders.create'
  | 'orders.update'
  | 'orders.cancel'
  | 'orders.complete'
  | 'orders.assign_rider'
  | 'orders.manage'
  | 'deliveries.view'
  | 'deliveries.create'
  | 'deliveries.assign'
  | 'deliveries.complete'
  | 'deliveries.cancel'
  | 'deliveries.delivery_price'
  | 'deliveries.delivery_zones'
  | 'deliveries.manage'
  // Suppliers & Purchases
  | 'suppliers.view'
  | 'suppliers.create'
  | 'suppliers.update'
  | 'suppliers.delete'
  | 'suppliers.import'
  | 'suppliers.export'
  | 'suppliers.manage'
  | 'purchases.view'
  | 'purchases.create'
  | 'purchases.update'
  | 'purchases.cancel'
  | 'purchases.approve'
  | 'purchases.export'
  | 'purchases.import'
  | 'purchases.print'
  | 'purchases.manage'
  | 'purchases.request_quote'
  | 'supplier_bills.manage'
  | 'suppliers.portal'
  // What people at a supplier see when they sign in (role Supplier)
  | 'supplier_portal.orders'
  | 'supplier_portal.price_requests'
  | 'supplier_portal.deliveries'
  | 'supplier_portal.statement'
  | 'supplier_portal.update_details'
  | 'supplier_portal.stock'
  | 'supplier_portal.stock_requests'
  // Production & Recipes
  | 'production.view'
  | 'production.create'
  | 'production.update'
  | 'production.delete'
  | 'production.approve'
  | 'production.export'
  | 'production.import'
  | 'production.manage'
  | 'bom.view'
  | 'bom.create'
  | 'bom.update'
  | 'bom.delete'
  | 'bom.manage'
  | 'ingredients.view'
  | 'ingredients.create'
  | 'ingredients.edit'
  | 'ingredients.delete'
  // Expenses & Payments
  | 'expenses.view'
  | 'expenses.create'
  | 'expenses.update'
  | 'expenses.delete'
  | 'expenses.export'
  | 'expenses.manage'
  | 'pettycash.record'
  | 'finance.view'
  | 'accounting.view'
  | 'quotes.view'
  | 'quotes.manage'
  | 'sales_orders.view'
  | 'sales_orders.manage'
  | 'invoices.view'
  | 'invoices.manage'
  | 'refunds.create'
  | 'accounting.manage'
  | 'payments.view'
  | 'payments.verify'
  | 'payments.refund'
  | 'payments.mpesa'
  | 'payments.prompt_debt'
  | 'payments.approve_code'
  | 'payments.cash'
  | 'payments.card'
  | 'payments.airtel'
  | 'payments.configure'
  | 'payments.manage'
  // Reports & AI
  | 'reports.view'
  | 'reports.sales'
  | 'reports.inventory'
  | 'reports.customers'
  | 'reports.profit'
  | 'reports.expenses'
  | 'reports.tax'
  | 'reports.deliveries'
  | 'reports.export'
  | 'reports.manage'
  | 'ai.use'
  | 'ai.configure'
  | 'ai.insights'
  | 'ai.manage'
  // Storage & Logs
  | 'notifications.view'
  | 'notifications.manage'
  | 'notifications.send'
  | 'communication.view'
  | 'communication.send'
  | 'email.inbox'
  | 'email.reply'
  | 'email.send_workers'
  | 'email.manage_address'
  | 'email.manage_domain'
  | 'audit.view'
  | 'audit.manage'
  | 'files.view'
  | 'files.manage'
  | 'assets.view'
  | 'assets.manage'
  | 'import.data'
  | 'export.data'
  | 'google.connect';

export interface RoleConfig {
  name: string;
  description: string;
  permissions: PermissionCode[];
}

export interface PermissionDetails {
  code: PermissionCode;
  category: string;
  description: string;
}

export const ALL_PERMISSIONS: PermissionDetails[] = [
  // Top-level screens
  { code: 'home.view', category: 'Screens', description: 'Open Home and business figures' },
  { code: 'dashboard.view', category: 'Screens', description: 'Open the shifts calendar and own schedule' },
  { code: 'complaints.view', category: 'Screens', description: 'Open customer reviews and complaints' },
  { code: 'online_store.view', category: 'Screens', description: 'Open website orders and customer messages' },
  // Website add-on (module online_store, 20261231021): the website itself, apart from the business settings.
  { code: 'website.manage', category: 'Website', description: 'Edit, publish and track your website' },
  { code: 'complaints.reply', category: 'Screens', description: 'Reply to customer reviews and complaints' },
  { code: 'staff.schedule', category: 'Screens', description: 'Create and edit staff schedules' },

  // Business & Settings
  { code: 'business.view', category: 'Business & Settings', description: 'View company details' },
  { code: 'business.create', category: 'Business & Settings', description: 'Create new business units' },
  { code: 'business.update', category: 'Business & Settings', description: 'Modify active company info' },
  { code: 'business.delete', category: 'Business & Settings', description: 'Delete business workspace' },
  { code: 'business.switch', category: 'Business & Settings', description: 'Switch active branch context' },
  { code: 'business.view_all', category: 'Business & Settings', description: 'Access all business contexts' },
  { code: 'settings.view', category: 'Business & Settings', description: 'Access configuration dashboards' },
  { code: 'settings.update', category: 'Business & Settings', description: 'Edit settings preferences' },
  { code: 'settings.theme', category: 'Business & Settings', description: 'Toggle user themes' },
  { code: 'settings.tax', category: 'Business & Settings', description: 'Configure KRA VAT rules' },
  { code: 'support.report', category: 'Business & Settings', description: 'Report a problem to the app developer' },
  { code: 'settings.delivery', category: 'Business & Settings', description: 'Configure courier parameters' },
  { code: 'settings.integrations', category: 'Business & Settings', description: 'Manage third-party API links' },
  { code: 'settings.storage', category: 'Business & Settings', description: 'Configure upload folders' },
  { code: 'settings.security', category: 'Business & Settings', description: 'Initiate security lockouts' },

  // Products & Inventory
  { code: 'products.view', category: 'Products & Inventory', description: 'Browse and search products catalog' },
  { code: 'products.create', category: 'Products & Inventory', description: 'Add new items to registry' },
  { code: 'products.update', category: 'Products & Inventory', description: 'Modify prices and products info' },
  { code: 'products.delete', category: 'Products & Inventory', description: 'Archive or remove product items' },
  { code: 'products.import', category: 'Products & Inventory', description: 'Bulk load products via CSV' },
  { code: 'products.export', category: 'Products & Inventory', description: 'Export products database' },
  { code: 'products.manage_categories', category: 'Products & Inventory', description: 'Configure product category filters' },
  { code: 'products.manage_discounts', category: 'Products & Inventory', description: 'Apply product-level discount codes' },
  { code: 'products.manage_tax', category: 'Products & Inventory', description: 'Override product tax tiers' },
  { code: 'products.manage_images', category: 'Products & Inventory', description: 'Update catalog covers' },
  { code: 'inventory.view', category: 'Products & Inventory', description: 'View current stock levels' },
  { code: 'inventory.receive_stock', category: 'Products & Inventory', description: 'Accept stock arrivals' },
  { code: 'inventory.adjust_stock', category: 'Products & Inventory', description: 'Log manual adjustments' },
  { code: 'inventory.transfer_stock', category: 'Products & Inventory', description: 'Send stock, answer requests, settle shortages' },
  { code: 'inventory.request_transfer', category: 'Products & Inventory', description: 'Ask another branch for stock' },
  { code: 'inventory.stock_count', category: 'Products & Inventory', description: 'Perform shelf stock audits' },
  { code: 'inventory.stock_history', category: 'Products & Inventory', description: 'View stock logs timeline' },
  { code: 'inventory.wastage', category: 'Products & Inventory', description: 'Record spoiled, damaged or lost stock' },
  { code: 'inventory.expiry', category: 'Products & Inventory', description: 'Track product batch expiry dates' },
  { code: 'inventory.import', category: 'Products & Inventory', description: 'Import stock count logs' },
  { code: 'inventory.export', category: 'Products & Inventory', description: 'Export inventory logs' },
  { code: 'inventory.manage', category: 'Products & Inventory', description: 'General inventory supervisor controls' },

  // POS & Checkout
  { code: 'pos.open_shift', category: 'POS & Checkout', description: 'Open cashier register drawer' },
  { code: 'pos.close_shift', category: 'POS & Checkout', description: 'Reconcile register at close' },
  { code: 'pos.create_sale', category: 'POS & Checkout', description: 'Checkout sales carts' },
  { code: 'pos.cancel_sale', category: 'POS & Checkout', description: 'Void draft checkout carts' },
  { code: 'pos.refund', category: 'POS & Checkout', description: 'Process customer cashbacks' },
  { code: 'refunds.create', category: 'POS & Checkout', description: 'Refund any sale' },
  { code: 'quotes.view', category: 'Quotes & Invoices', description: 'See quotes' },
  { code: 'quotes.manage', category: 'Quotes & Invoices', description: 'Make, send, accept and decline quotes' },
  { code: 'sales_orders.view', category: 'Quotes & Invoices', description: 'See sales orders and deliveries' },
  { code: 'sales_orders.manage', category: 'Quotes & Invoices', description: 'Make, cancel and deliver sales orders' },
  { code: 'invoices.view', category: 'Quotes & Invoices', description: 'See invoices, credit notes and who owes' },
  { code: 'invoices.manage', category: 'Quotes & Invoices', description: 'Invoice orders, record payments, void invoices' },
  { code: 'pos.discount', category: 'POS & Checkout', description: 'Apply cart waivers' },
  { code: 'pos.override_price', category: 'POS & Checkout', description: 'Override default price rules' },
  { code: 'pos.walkin_customer', category: 'POS & Checkout', description: 'Bypass loyalty on quick checkouts' },
  { code: 'pos.manage', category: 'POS & Checkout', description: 'Edit checkout register profiles' },
  { code: 'pos.apply_promotion', category: 'POS & Checkout', description: 'Type a promotion or referral code' },
  { code: 'promotions.view', category: 'Promotions & Referrals', description: 'See promotions, their uses and what they cost' },
  { code: 'promotions.manage', category: 'Promotions & Referrals', description: 'Create, change, switch off and archive promotion codes' },
  { code: 'marketing.view', category: 'Marketing', description: 'See campaigns, adverts and their figures' },
  { code: 'marketing.manage', category: 'Marketing', description: 'Run campaigns; upload pictures and videos; use Canva' },
  { code: 'referrals.view', category: 'Promotions & Referrals', description: 'See referrals, top referrers and what rewards cost' },
  { code: 'referrals.manage', category: 'Promotions & Referrals', description: 'Run the referral programme' },

  // Customers & Loyalty
  { code: 'customers.view', category: 'Customers & Loyalty', description: 'Access profiles registry' },
  { code: 'customers.create', category: 'Customers & Loyalty', description: 'Add new customers' },
  { code: 'customers.update', category: 'Customers & Loyalty', description: 'Edit contact information' },
  { code: 'customers.delete', category: 'Customers & Loyalty', description: 'Revoke customer accounts' },
  { code: 'customers.erase', category: 'Customers & Loyalty', description: 'Erase a customer\'s personal details on request' },
  { code: 'customers.import', category: 'Customers & Loyalty', description: 'Bulk upload customer lists' },
  { code: 'customers.export', category: 'Customers & Loyalty', description: 'Export client list' },
  { code: 'customers.debts', category: 'Customers & Loyalty', description: 'Review credit accounts' },
  { code: 'customers.loyalty', category: 'Customers & Loyalty', description: 'Award membership tiers' },
  { code: 'customers.schedules', category: 'Customers & Loyalty', description: 'Manage regular (fixed-day) orders' },
  { code: 'customers.manage', category: 'Customers & Loyalty', description: 'Configure customer settings' },
  { code: 'loyalty.view', category: 'Customers & Loyalty', description: 'View loyalty setups' },
  { code: 'loyalty.configure', category: 'Customers & Loyalty', description: 'Switch points on or off, set value' },
  { code: 'loyalty.adjust', category: 'Customers & Loyalty', description: 'Manually override points' },

  // Orders & Deliveries
  { code: 'orders.view', category: 'Orders & Deliveries', description: 'Browse pending/synced order logs' },
  { code: 'orders.create', category: 'Orders & Deliveries', description: 'Create draft orders' },
  { code: 'orders.update', category: 'Orders & Deliveries', description: 'Modify pending order parameters' },
  { code: 'orders.cancel', category: 'Orders & Deliveries', description: 'Cancel client orders' },
  { code: 'orders.complete', category: 'Orders & Deliveries', description: 'Mark orders as completed' },
  { code: 'orders.assign_rider', category: 'Orders & Deliveries', description: 'Select rider for order shipment' },
  { code: 'orders.manage', category: 'Orders & Deliveries', description: 'Override order dispatch rules' },
  { code: 'deliveries.view', category: 'Orders & Deliveries', description: 'View courier route maps' },
  { code: 'deliveries.create', category: 'Orders & Deliveries', description: 'Initialize dispatch schedules' },
  { code: 'deliveries.assign', category: 'Orders & Deliveries', description: 'Assign routes to couriers' },
  { code: 'deliveries.complete', category: 'Orders & Deliveries', description: 'Mark deliveries as delivered' },
  { code: 'deliveries.cancel', category: 'Orders & Deliveries', description: 'Flag deliveries as failed' },
  { code: 'deliveries.delivery_price', category: 'Orders & Deliveries', description: 'Change delivery area prices' },
  { code: 'deliveries.delivery_zones', category: 'Orders & Deliveries', description: 'Add and edit delivery areas and their prices' },
  { code: 'deliveries.manage', category: 'Orders & Deliveries', description: 'Access courier fleet manager' },

  // Suppliers & Purchases
  { code: 'suppliers.view', category: 'Suppliers & Purchases', description: 'Access suppliers catalog' },
  { code: 'suppliers.create', category: 'Suppliers & Purchases', description: 'Add suppliers' },
  { code: 'suppliers.update', category: 'Suppliers & Purchases', description: 'Edit supplier profiles' },
  { code: 'suppliers.delete', category: 'Suppliers & Purchases', description: 'Remove supplier listings' },
  { code: 'suppliers.import', category: 'Suppliers & Purchases', description: 'Bulk load supplier contracts' },
  { code: 'suppliers.export', category: 'Suppliers & Purchases', description: 'Download suppliers list' },
  { code: 'suppliers.manage', category: 'Suppliers & Purchases', description: 'Reconcile supplier statements' },
  { code: 'purchases.view', category: 'Suppliers & Purchases', description: 'Browse purchases registry' },
  { code: 'purchases.create', category: 'Suppliers & Purchases', description: 'Create purchase orders' },
  { code: 'purchases.update', category: 'Suppliers & Purchases', description: 'Modify draft purchase orders' },
  { code: 'purchases.cancel', category: 'Suppliers & Purchases', description: 'Cancel purchase orders' },
  { code: 'purchases.approve', category: 'Suppliers & Purchases', description: 'Approve purchases for delivery' },
  { code: 'purchases.export', category: 'Suppliers & Purchases', description: 'Download purchase history' },
  { code: 'purchases.import', category: 'Suppliers & Purchases', description: 'Load incoming supplier invoices' },
  { code: 'purchases.print', category: 'Suppliers & Purchases', description: 'Print purchase dossiers' },
  { code: 'purchases.manage', category: 'Suppliers & Purchases', description: 'Close purchase bills' },
  { code: 'purchases.request_quote', category: 'Suppliers & Purchases', description: 'Ask suppliers for prices and choose' },
  { code: 'supplier_bills.manage', category: 'Suppliers & Purchases', description: 'Enter, check and void supplier bills' },
  { code: 'suppliers.portal', category: 'Suppliers & Purchases', description: "Give a supplier's people their own sign-in" },
  { code: 'supplier_portal.orders', category: SUPPLIER_PORTAL_CATEGORY, description: 'See orders and confirm delivery day' },
  { code: 'supplier_portal.price_requests', category: SUPPLIER_PORTAL_CATEGORY, description: 'See price requests and type prices' },
  { code: 'supplier_portal.deliveries', category: SUPPLIER_PORTAL_CATEGORY, description: 'See what was received and damaged' },
  { code: 'supplier_portal.statement', category: SUPPLIER_PORTAL_CATEGORY, description: 'See bills, payments, returns and balance' },
  { code: 'supplier_portal.update_details', category: SUPPLIER_PORTAL_CATEGORY, description: 'Change their phone, email, KRA PIN, payout' },
  { code: 'supplier_portal.stock', category: SUPPLIER_PORTAL_CATEGORY, description: 'See stock of products they supply' },
  { code: 'supplier_portal.stock_requests', category: SUPPLIER_PORTAL_CATEGORY, description: 'Answer stock requests' },

  // Production & Recipes
  { code: 'production.view', category: 'Production & Recipes', description: 'See production batches' },
  { code: 'production.create', category: 'Production & Recipes', description: 'Log pasteurization run' },
  { code: 'production.update', category: 'Production & Recipes', description: 'Edit processing values' },
  { code: 'production.delete', category: 'Production & Recipes', description: 'Discard production batch logs' },
  { code: 'production.approve', category: 'Production & Recipes', description: 'Approve batch test results' },
  { code: 'production.export', category: 'Production & Recipes', description: 'Download production reports' },
  { code: 'production.import', category: 'Production & Recipes', description: 'Import formula sheets' },
  { code: 'production.manage', category: 'Production & Recipes', description: 'Manage production schedule' },
  { code: 'bom.view', category: 'Production & Recipes', description: 'View recipes database' },
  { code: 'bom.create', category: 'Production & Recipes', description: 'Create product formulas' },
  { code: 'bom.update', category: 'Production & Recipes', description: 'Edit product ingredients list' },
  { code: 'bom.delete', category: 'Production & Recipes', description: 'Archive formula entries' },
  { code: 'bom.manage', category: 'Production & Recipes', description: 'Manage pricing markup rules' },
  { code: 'ingredients.view', category: 'Ingredients', description: 'See ingredients' },
  { code: 'ingredients.create', category: 'Ingredients', description: 'Add ingredients' },
  { code: 'ingredients.edit', category: 'Ingredients', description: 'Edit ingredients and move stock to and from products' },
  { code: 'ingredients.delete', category: 'Ingredients', description: 'Remove ingredients' },

  // Expenses & Payments
  { code: 'expenses.view', category: 'Expenses & Payments', description: 'View expenses entries' },
  { code: 'expenses.create', category: 'Expenses & Payments', description: 'Log diesel, cooling costs' },
  { code: 'expenses.update', category: 'Expenses & Payments', description: 'Edit petty cash details' },
  { code: 'expenses.delete', category: 'Expenses & Payments', description: 'Delete expense logs' },
  { code: 'expenses.export', category: 'Expenses & Payments', description: 'Download expense registers' },
  { code: 'expenses.manage', category: 'Expenses & Payments', description: 'Adjust category budget limits' },
  { code: 'pettycash.record', category: 'Expenses & Payments', description: 'Record money spent from the till (petty cash)' },
  { code: 'finance.view', category: 'Expenses & Payments', description: 'See the Finances page: profit, spending, debts, points' },
  { code: 'accounting.view', category: 'Expenses & Payments', description: 'See the books' },
  { code: 'accounting.manage', category: 'Expenses & Payments', description: 'Change the books' },
  { code: 'payments.view', category: 'Expenses & Payments', description: 'View cash/M-Pesa registers' },
  { code: 'payments.verify', category: 'Expenses & Payments', description: 'Verify payment claims' },
  { code: 'payments.refund', category: 'Expenses & Payments', description: 'Process payment chargebacks' },
  { code: 'payments.mpesa', category: 'Expenses & Payments', description: 'Trigger M-Pesa push API' },
  { code: 'payments.prompt_debt', category: 'Expenses & Payments', description: 'Send payment prompts for debts and deposits' },
  { code: 'payments.approve_code', category: 'Expenses & Payments', description: 'Approve typed M-Pesa and Airtel codes' },
  { code: 'payments.cash', category: 'Expenses & Payments', description: 'Accept physical cash ledger' },
  { code: 'payments.card', category: 'Expenses & Payments', description: 'Charge cards online or on a card reader' },
  { code: 'payments.airtel', category: 'Expenses & Payments', description: 'Send Airtel Money payment prompts' },
  { code: 'payments.configure', category: 'Expenses & Payments', description: 'Turn payment methods on or off' },
  { code: 'payments.manage', category: 'Expenses & Payments', description: 'Audit payment configurations' },

  // Staff & Roles
  { code: 'staff.view', category: 'Staff & Roles', description: 'Access workers profiles' },
  { code: 'staff.invite', category: 'Staff & Roles', description: 'Issue join invitations' },
  { code: 'staff.update', category: 'Staff & Roles', description: 'Update profile permissions' },
  { code: 'staff.remove', category: 'Staff & Roles', description: 'Revoke staff memberships' },
  { code: 'staff.roles', category: 'Staff & Roles', description: 'Access roles assignment matrix' },
  { code: 'staff.pay', category: 'Staff & Roles', description: 'See and change workers\' pay' },
  { code: 'users.view', category: 'Staff & Roles', description: 'Browse system user entries' },
  { code: 'users.manage', category: 'Staff & Roles', description: 'Administer system login blocks' },
  { code: 'invitations.view', category: 'Staff & Roles', description: 'Review active email invitations' },
  { code: 'invitations.create', category: 'Staff & Roles', description: 'Issue invitation tokens' },
  { code: 'invitations.delete', category: 'Staff & Roles', description: 'Revoke invitation tokens' },

  // Notifications & Alerts
  { code: 'notifications.view', category: 'Notifications & Alerts', description: 'Review user notification lists' },
  { code: 'notifications.send', category: 'Notifications & Alerts', description: 'Broadcast message board updates' },
  { code: 'notifications.manage', category: 'Notifications & Alerts', description: 'Modify automated alert thresholds' },
  { code: 'communication.view', category: 'Notifications & Alerts', description: 'View the Customer Communication Center' },
  { code: 'communication.send', category: 'Notifications & Alerts', description: 'Send bulk messages to customers' },
  { code: 'email.inbox', category: 'Notifications & Alerts', description: 'Read the email inbox' },
  { code: 'email.reply', category: 'Notifications & Alerts', description: 'Answer emails from those mailboxes' },
  { code: 'email.send_workers', category: 'Notifications & Alerts', description: 'Write emails to workers' },
  { code: 'email.manage_address', category: 'Notifications & Alerts', description: 'Choose the business email address (add-on)' },
  { code: 'email.manage_domain', category: 'Notifications & Alerts', description: 'Receive email on your own domain (add-on)' },

  // Reports & AI
  { code: 'reports.view', category: 'Reports & AI', description: 'Access dashboard audit ledger' },
  { code: 'reports.sales', category: 'Reports & AI', description: 'View sales trends charts' },
  { code: 'reports.inventory', category: 'Reports & AI', description: 'Analyze weekly velocity counts' },
  // Stock report add-on (module stock_report, 20261231021).
  { code: 'stock_report.view', category: 'Reports & AI', description: 'Open the daily and monthly stock report' },
  // KRA monthly file and tax status (20261231061).
  { code: 'kra.view', category: 'Reports & AI', description: 'See the KRA months and download the monthly KRA file' },
  { code: 'kra.manage', category: 'Reports & AI', description: 'Set the KRA tax status and mark months as submitted' },
  { code: 'reports.customers', category: 'Reports & AI', description: 'Analyze customer cohorts' },
  { code: 'reports.profit', category: 'Reports & AI', description: 'Review gross profitability' },
  { code: 'reports.expenses', category: 'Reports & AI', description: 'Review operational cost categories' },
  { code: 'reports.tax', category: 'Reports & AI', description: 'Extract tax returns data' },
  { code: 'reports.deliveries', category: 'Reports & AI', description: 'Review delivery dispatch times' },
  { code: 'reports.export', category: 'Reports & AI', description: 'Download analytics dossiers' },
  { code: 'reports.manage', category: 'Reports & AI', description: 'Manage scheduled reporting jobs' },
  { code: 'ai.use', category: 'Reports & AI', description: 'Chat with Kim AI Assistant' },
  { code: 'ai.configure', category: 'Reports & AI', description: 'Modify AI system configuration instructions' },
  { code: 'ai.insights', category: 'Reports & AI', description: 'Query AI recommendations' },
  { code: 'ai.manage', category: 'Reports & AI', description: 'Edit the assistant\'s AI keys' },

  // Files & Audit Logs
  { code: 'audit.view', category: 'Files & Audit Logs', description: 'Access system audit logs' },
  { code: 'audit.manage', category: 'Files & Audit Logs', description: 'Flush audit logs database' },
  { code: 'files.view', category: 'Files & Audit Logs', description: 'Browse uploaded cloud folders' },
  { code: 'files.manage', category: 'Files & Audit Logs', description: 'Delete cloud storage records' },
  { code: 'assets.view', category: 'Files & Audit Logs', description: 'Browse business assets registry' },
  { code: 'assets.manage', category: 'Files & Audit Logs', description: 'Modify assets status conditions' },
  { code: 'import.data', category: 'Files & Audit Logs', description: 'Bulk upload backup JSON data' },
  { code: 'export.data', category: 'Files & Audit Logs', description: 'Download all the company data and files (ZIP)' },
  { code: 'google.connect', category: 'Files & Audit Logs', description: 'Link direct spreadsheet pipelines' }
];

/**
 * Permissions the open branch's plan includes. Screens that list permissions (Roles, My
 * Profile, search) show only these; a locked module's permissions stay saved but hidden.
 */
export function planPermissions(): PermissionDetails[] {
  return ALL_PERMISSIONS.filter((p) => planAllowsPermission(p.code));
}

export const SYSTEM_ROLES: Record<string, RoleConfig> = {
  'Admin': {
    name: 'Admin',
    description: 'Everything, unless the Owner limits it',
    permissions: ALL_PERMISSIONS.map(p => p.code)
  },
  'Owner': {
    name: 'Owner',
    description: 'Owns the business. Can do everything',
    permissions: ALL_PERMISSIONS.map(p => p.code)
  },
  'Manager': {
    name: 'Manager',
    description: 'Runs the shop day to day',
    permissions: [
      'home.view', 'dashboard.view', 'complaints.view', 'complaints.reply', 'online_store.view',
      'staff.view', 'staff.schedule', 'loyalty.adjust',
      'business.view', 'business.switch', 'settings.view', 'settings.update', 'settings.theme', 'settings.tax',
      'products.view', 'products.create', 'products.update', 'products.import', 'products.export', 'products.manage_categories',
      'inventory.view', 'inventory.receive_stock', 'inventory.adjust_stock', 'inventory.transfer_stock', 'inventory.request_transfer', 'inventory.stock_count', 'inventory.stock_history', 'inventory.wastage', 'inventory.expiry',
      'pos.open_shift', 'pos.close_shift', 'pos.create_sale', 'pos.walkin_customer', 'pos.apply_promotion',
      'promotions.view', 'promotions.manage', 'referrals.view', 'referrals.manage', 'marketing.view', 'marketing.manage',
      'customers.view', 'customers.create', 'customers.update', 'customers.debts', 'customers.loyalty', 'customers.schedules', 'customers.manage',
      'orders.view', 'orders.create', 'orders.update', 'orders.complete', 'orders.assign_rider',
      'deliveries.view', 'deliveries.create', 'deliveries.assign', 'deliveries.complete', 'deliveries.cancel',
      'suppliers.view', 'suppliers.create', 'suppliers.update', 'suppliers.import', 'suppliers.export',
      'purchases.view', 'purchases.create', 'purchases.update', 'purchases.approve', 'purchases.export', 'purchases.print',
      'purchases.request_quote', 'supplier_bills.manage',
      'production.view', 'production.create', 'production.update', 'production.approve',
      'bom.view', 'bom.create', 'bom.update',
      'ingredients.view', 'ingredients.create', 'ingredients.edit', 'ingredients.delete',
      'expenses.view', 'expenses.create', 'expenses.update', 'pettycash.record', 'finance.view', 'accounting.view',
      'quotes.view', 'quotes.manage', 'sales_orders.view', 'sales_orders.manage', 'invoices.view', 'invoices.manage', 'refunds.create',
      'payments.view', 'payments.verify', 'payments.cash', 'payments.card', 'payments.prompt_debt', 'payments.approve_code',
      'reports.view', 'reports.sales', 'reports.inventory', 'reports.customers', 'reports.profit', 'reports.deliveries', 'stock_report.view', 'kra.view',
      'notifications.view', 'notifications.send', 'communication.view', 'communication.send', 'email.inbox', 'email.reply',
      'ai.use', 'ai.insights',
      'files.view', 'assets.view'
    ]
  },
  'Cashier': {
    name: 'Cashier',
    description: 'Sells at the till',
    permissions: [
      'dashboard.view', 'complaints.view', 'online_store.view',
      'business.view', 'settings.theme',
      'products.view', 'inventory.view', 'ingredients.view', 'inventory.receive_stock',
      'pos.open_shift', 'pos.close_shift', 'pos.create_sale', 'pos.cancel_sale', 'pos.discount', 'pos.walkin_customer', 'pos.apply_promotion',
      'customers.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.schedules',
      'orders.view', 'orders.create', 'orders.update', 'orders.assign_rider',
      'payments.cash', 'payments.mpesa', 'payments.airtel', 'payments.card', 'payments.verify', 'pettycash.record',
      'notifications.view', 'email.inbox', 'email.reply', 'ai.use'
    ]
  },
  'Supplier': {
    name: 'Supplier',
    description: 'A supplier. Sees only their orders and payments.',
    permissions: [
      'supplier_portal.deliveries', 'supplier_portal.orders', 'supplier_portal.price_requests',
      'supplier_portal.statement', 'supplier_portal.stock_requests', 'supplier_portal.update_details'
    ]
  },
  'Rider': {
    name: 'Rider',
    description: 'Delivers orders',
    permissions: [
      'dashboard.view',
      'business.view', 'settings.theme',
      'deliveries.view', 'deliveries.complete', 'deliveries.cancel',
      'deliveries.delivery_zones', 'deliveries.delivery_price',
      'notifications.view', 'ai.use'
    ]
  }
};

export function getDynamicRoles(): Record<string, RoleConfig> {
  try {
    const saved = localStorage.getItem('kkm_dynamic_roles_v2');
    if (saved) {
      const parsed = JSON.parse(saved);
      const merged = { ...SYSTEM_ROLES };
      for (const roleKey of Object.keys(parsed)) {
        if (merged[roleKey]) {
          const existingPerms = parsed[roleKey].permissions || [];
          const systemPerms = SYSTEM_ROLES[roleKey].permissions || [];
          const uniquePerms = Array.from(new Set([...existingPerms, ...systemPerms]));
          merged[roleKey] = {
            ...SYSTEM_ROLES[roleKey],
            ...parsed[roleKey],
            permissions: uniquePerms
          };
        } else {
          // Only preserve if it matches our strict 5 core active positions
          if (['Owner', 'Admin', 'Manager', 'Cashier', 'Rider', 'Supplier'].includes(roleKey)) {
            merged[roleKey] = parsed[roleKey];
          }
        }
      }
      return merged;
    }
  } catch (err) {
    console.error('Error loading dynamic roles', err);
  }
  return SYSTEM_ROLES;
}

export function saveDynamicRoles(roles: Record<string, RoleConfig>) {
  try {
    // Filter to ensure only our 5 main roles persist to local configuration overrides
    const filteredRoles: Record<string, RoleConfig> = {};
    ['Owner', 'Admin', 'Manager', 'Cashier', 'Rider', 'Supplier'].forEach(rk => {
      if (roles[rk]) filteredRoles[rk] = roles[rk];
    });
    localStorage.setItem('kkm_dynamic_roles_v2', JSON.stringify(filteredRoles));
  } catch (err) {
    console.error('Error saving dynamic roles', err);
  }
}

/**
 * What platform support may do while an Owner allows it (20261204007 fn_support_permissions;
 * npm test checks the two lists match). Setting up only: never selling, payments, expenses,
 * the plan or staff. The Roles screen can't change it.
 */
export const SUPPORT_PERMISSIONS: readonly PermissionCode[] = [
  'home.view', 'dashboard.view', 'notifications.view',
  'business.view', 'business.update',
  'settings.view', 'settings.update', 'settings.theme', 'settings.tax', 'settings.delivery',
  'products.view', 'products.create', 'products.update', 'products.import', 'products.export',
  'products.manage_categories', 'products.manage_tax', 'products.manage_images',
  'inventory.view', 'inventory.receive_stock', 'inventory.adjust_stock', 'inventory.stock_count',
  'inventory.stock_history', 'inventory.expiry', 'inventory.import', 'inventory.export',
  'customers.view', 'customers.create', 'customers.update', 'customers.import', 'customers.export',
  'suppliers.view', 'suppliers.create', 'suppliers.update', 'suppliers.import', 'suppliers.export',
  'deliveries.view', 'deliveries.delivery_zones', 'deliveries.delivery_price',
  'bom.view', 'bom.create', 'bom.update',
  'production.view',
  'online_store.view', 'website.manage',
  'reports.view', 'reports.inventory', 'stock_report.view',
];

/** anyPlan: check the role only, for work every plan has that uses an add-on's permission (restock). */
export function hasRolePermission(role: string, permission: PermissionCode, anyPlan = false): boolean {
  const normRole = role || 'Guest';
  // A module the plan doesn't include is closed to everyone, the Owner too (like the database).
  if (!anyPlan && !planAllowsPermission(permission)) return false;
  if (normRole === 'Support') return SUPPORT_PERMISSIONS.includes(permission);
  // The Owner always has everything. Admin has everything until the Owner changes the Admin role.
  if (normRole === 'Owner') return true;
  const isAdmin = normRole === 'Admin' || normRole === 'Administrator';
  
  // 1. The signed-in member's own role: exactly what the database enforces (my_permissions),
  //    so menus, the More sheet and screen guards never disagree with has_permission.
  try {
    const mine = useAuthStore.getState().myPermissions;
    if (mine && mine.role === normRole) {
      return mine.fullAccess || mine.codes.includes(permission);
    }
  } catch {
    /* not loaded yet: fall through */
  }

  // 2. Other roles (Roles screen, team lists): saved overrides first
  try {
    const dbPerms = useAuthStore.getState().dbPermissions;
    if (dbPerms && dbPerms.length > 0) {
      const record = dbPerms.find(p => p.role === normRole && p.permission === permission);
      if (record) {
        return record.granted;
      }
    }
  } catch (err) {
    console.warn("Could not read database permissions, falling back to local files", err);
  }

  if (isAdmin) return true;

  // 3. Fall back to local dynamic/system roles
  const dynamicRoles = getDynamicRoles();
  const roleConfig = dynamicRoles[normRole];
  if (!roleConfig) return false;
  return roleConfig.permissions.includes(permission);
}

export function checkPermissionGate(permission: PermissionCode): boolean {
  const currentEmployee = useAuthStore.getState().currentEmployee;
  if (!currentEmployee) {
    useNotificationStore.getState().showToast(
      "Access denied",
      "No active session or employee profile loaded.",
      undefined,
      "error",
      "security"
    );
    return false;
  }
  const allowed = hasRolePermission(currentEmployee.role, permission);
  if (!allowed) {
    useNotificationStore.getState().showToast(
      "Permission denied",
      `You do not have the required permission (${permission}) to perform this action.`,
      undefined,
      "error",
      "security"
    );
    return false;
  }
  return true;
}