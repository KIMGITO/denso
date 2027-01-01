-- Owner decision (2027-01-01): a Cashier can receive stock sent from another branch
-- (receive_stock_transfer checks inventory.receive_stock). Restocking from a supplier still needs
-- purchases.create as well, which a Cashier does not have.
-- 1. New businesses: the Cashier default gains inventory.receive_stock
--    (src/utils/permissions.ts SYSTEM_ROLES holds the same list).
INSERT INTO public.role_default_permissions (role, permissions) VALUES
('Cashier', ARRAY['ai.use', 'business.view', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.schedules', 'customers.view', 'dashboard.view', 'email.inbox', 'email.reply', 'ingredients.view', 'inventory.receive_stock', 'inventory.view', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.create', 'orders.update', 'orders.view', 'payments.airtel', 'payments.card', 'payments.cash', 'payments.mpesa', 'payments.verify', 'pettycash.record', 'pos.apply_promotion', 'pos.cancel_sale', 'pos.close_shift', 'pos.create_sale', 'pos.discount', 'pos.open_shift', 'pos.walkin_customer', 'products.view', 'settings.theme'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;

-- 2. Existing businesses: their Cashier role gets it, unless the owner already set it either way.
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT DISTINCT rp.business_id, rp.role, 'inventory.receive_stock', true
FROM public.role_permissions rp
WHERE rp.role = 'Cashier'
ON CONFLICT (business_id, role, permission) DO NOTHING;
