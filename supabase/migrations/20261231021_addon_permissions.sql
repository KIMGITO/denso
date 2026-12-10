-- 20261231021_addon_permissions
-- Every add-on can be given to a role on the Roles screen (bug 2026-12-10).
--
-- Found: the Website add-on (module online_store) had no permission of its own. Its screen and
-- every database check used business.update, a core "Business & Settings" permission, so an
-- Owner who bought the add-on could not give the website to a Cashier or Manager without also
-- giving away the business settings. The Stock report add-on (module stock_report) had the
-- same gap: it was opened by five core report permissions.
--
-- Now:
--   * website.manage (module online_store): change the website, its pictures, reviews, guides
--     and shop settings, publish it and see its visitors. Replaces business.update in the 13
--     website functions, the website table rules and the website-media upload rules.
--   * stock_report.view (module stock_report): open the stock report. Replaces the five report
--     permissions in stock_period_report_core.
--   * Nobody loses access: every saved role that had business.update gets website.manage, and
--     every saved role that had one of the five report permissions gets stock_report.view
--     (other saved roles get an explicit "no", so nothing new opens either). Role defaults and
--     platform Support follow the same rule.
--   * Unchanged on purpose: the web address (own_domain add-on: website_domain_*, the website
--     name) stays with the Owner and Admin, and the own branch name add-on stays with the
--     company owner. They are not role permissions.

-- 1. The permissions belong to their add-on modules ---------------------------------------------
INSERT INTO public.module_permissions (pattern, module) VALUES
    ('website.%', 'online_store'),
    ('stock_report.%', 'stock_report')
ON CONFLICT (pattern) DO UPDATE SET module = EXCLUDED.module;

-- 2. Functions: swap the permission inside the live definition ----------------------------------
-- Rewriting from pg_get_functiondef keeps everything else in each body exactly as it is live.
DO $$
DECLARE
    r record;
    v_def text;
    v_new text;
    v_done integer := 0;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname = ANY (ARRAY[
              'fn_website_apply', 'website_brand_save', 'website_draft_discard', 'website_draft_get',
              'website_draft_save', 'website_media_register', 'website_media_remove', 'website_media_update',
              'website_preview_link', 'website_publish', 'website_rollback', 'website_stats',
              'website_visitor_stats'])
    LOOP
        v_def := pg_get_functiondef(r.oid);
        v_new := replace(v_def, '''business.update''', '''website.manage''');
        IF v_new = v_def THEN
            RAISE EXCEPTION 'Website function % has no business.update check to replace', r.proname;
        END IF;
        EXECUTE v_new;
        v_done := v_done + 1;
    END LOOP;
    IF v_done < 13 THEN
        RAISE EXCEPTION 'Expected 13 website functions, found %', v_done;
    END IF;

    SELECT p.oid INTO r FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'stock_period_report_core';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'stock_period_report_core is missing';
    END IF;
    v_def := pg_get_functiondef(r.oid);
    v_new := replace(v_def,
        '''reports.inventory'', ''reports.view'', ''reports.sales'', ''inventory.stock_history'', ''finance.view''',
        '''stock_report.view''');
    IF v_new = v_def THEN
        RAISE EXCEPTION 'stock_period_report_core has no report permission check to replace';
    END IF;
    EXECUTE v_new;
END $$;

-- 3. Website tables and files -------------------------------------------------------------------
DROP POLICY IF EXISTS pol_website_articles_write ON public.website_articles;
CREATE POLICY pol_website_articles_write ON public.website_articles FOR ALL
    USING (public.has_permission(business_id, 'website.manage'))
    WITH CHECK (public.has_permission(business_id, 'website.manage'));

DROP POLICY IF EXISTS pol_website_media_select ON public.website_media;
CREATE POLICY pol_website_media_select ON public.website_media FOR SELECT TO authenticated USING (
    deleted_at IS NULL AND public.has_permission(business_id, 'marketing.view', 'marketing.manage', 'website.manage'));

DROP POLICY IF EXISTS pol_product_ideas_staff_write ON public.website_product_ideas;
CREATE POLICY pol_product_ideas_staff_write ON public.website_product_ideas FOR ALL
    USING (public.has_permission(business_id, 'website.manage'))
    WITH CHECK (public.has_permission(business_id, 'website.manage'));

DROP POLICY IF EXISTS pol_website_reviews_staff_delete ON public.website_reviews;
CREATE POLICY pol_website_reviews_staff_delete ON public.website_reviews FOR DELETE
    USING (public.has_permission(business_id, 'website.manage'));

DROP POLICY IF EXISTS pol_website_reviews_staff_update ON public.website_reviews;
CREATE POLICY pol_website_reviews_staff_update ON public.website_reviews FOR UPDATE
    USING (public.has_permission(business_id, 'website.manage', 'complaints.reply'))
    WITH CHECK (public.has_permission(business_id, 'website.manage', 'complaints.reply'));

DROP POLICY IF EXISTS pol_website_settings_write ON public.website_settings;
CREATE POLICY pol_website_settings_write ON public.website_settings FOR ALL
    USING (public.has_permission(business_id, 'website.manage'))
    WITH CHECK (public.has_permission(business_id, 'website.manage'));

DROP POLICY IF EXISTS pol_website_versions_select ON public.website_versions;
CREATE POLICY pol_website_versions_select ON public.website_versions FOR SELECT TO authenticated
    USING (public.has_permission(business_id, 'website.manage'));

DROP POLICY IF EXISTS pol_website_visit_daily_select ON public.website_visit_daily;
CREATE POLICY pol_website_visit_daily_select ON public.website_visit_daily FOR SELECT TO authenticated
    USING ((SELECT public.has_permission(business_id, 'website.manage')));

DROP POLICY IF EXISTS pol_website_visit_history_select ON public.website_visit_history;
CREATE POLICY pol_website_visit_history_select ON public.website_visit_history FOR SELECT TO authenticated
    USING ((SELECT public.has_permission(business_id, 'website.manage')));

DROP POLICY IF EXISTS "website-media upload" ON storage.objects;
CREATE POLICY "website-media upload" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'website-media'
        AND public.fn_storage_folder_permission(split_part(name, '/', 1), VARIADIC ARRAY['marketing.manage', 'website.manage']));
DROP POLICY IF EXISTS "website-media delete" ON storage.objects;
CREATE POLICY "website-media delete" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated
    USING (bucket_id = 'website-media'
        AND public.fn_storage_folder_permission(split_part(name, '/', 1), VARIADIC ARRAY['marketing.manage', 'website.manage']));

-- 4. Nobody loses access: saved roles -----------------------------------------------------------
-- One row per (branch, role) that has saved permissions: yes when it could do this before.
INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT rp.business_id, rp.role, 'website.manage',
       bool_or(rp.permission = 'business.update' AND rp.granted)
FROM public.role_permissions rp
GROUP BY rp.business_id, rp.role
ON CONFLICT (business_id, role, permission) DO NOTHING;

INSERT INTO public.role_permissions (business_id, role, permission, granted)
SELECT rp.business_id, rp.role, 'stock_report.view',
       bool_or(rp.permission IN ('reports.inventory', 'reports.view', 'reports.sales', 'inventory.stock_history', 'finance.view')
               AND rp.granted)
FROM public.role_permissions rp
GROUP BY rp.business_id, rp.role
ON CONFLICT (business_id, role, permission) DO NOTHING;

-- Role defaults (roles never saved on the Roles screen): same rule. Manager: as 20261223002,
-- plus stock_report.view (src/utils/permissions.ts SYSTEM_ROLES holds the same list; npm test
-- compares them). No default role has business.update, so none gets website.manage.
INSERT INTO public.role_default_permissions (role, permissions) VALUES
    ('Manager', ARRAY['accounting.view', 'ai.insights', 'ai.use', 'assets.view', 'bom.create', 'bom.update', 'bom.view', 'business.switch', 'business.view', 'communication.send', 'communication.view', 'complaints.reply', 'complaints.view', 'customers.create', 'customers.debts', 'customers.loyalty', 'customers.manage', 'customers.schedules', 'customers.update', 'customers.view', 'dashboard.view', 'deliveries.assign', 'deliveries.cancel', 'deliveries.complete', 'deliveries.create', 'deliveries.view', 'email.inbox', 'email.reply', 'expenses.create', 'expenses.update', 'expenses.view', 'files.view', 'finance.view', 'home.view', 'inventory.adjust_stock', 'inventory.expiry', 'inventory.receive_stock', 'inventory.request_transfer', 'inventory.stock_count', 'inventory.stock_history', 'inventory.transfer_stock', 'inventory.view', 'inventory.wastage', 'invoices.manage', 'invoices.view', 'loyalty.adjust', 'marketing.manage', 'marketing.view', 'notifications.send', 'notifications.view', 'online_store.view', 'orders.assign_rider', 'orders.complete', 'orders.create', 'orders.update', 'orders.view', 'payments.card', 'payments.cash', 'payments.verify', 'payments.view', 'pettycash.record', 'pos.apply_promotion', 'pos.close_shift', 'pos.create_sale', 'pos.open_shift', 'pos.walkin_customer', 'production.approve', 'production.create', 'production.update', 'production.view', 'products.create', 'products.export', 'products.import', 'products.manage_categories', 'products.update', 'products.view', 'promotions.manage', 'promotions.view', 'purchases.approve', 'purchases.create', 'purchases.export', 'purchases.print', 'purchases.request_quote', 'purchases.update', 'purchases.view', 'quotes.manage', 'quotes.view', 'referrals.manage', 'referrals.view', 'refunds.create', 'reports.customers', 'reports.deliveries', 'reports.inventory', 'reports.profit', 'reports.sales', 'reports.view', 'sales_orders.manage', 'sales_orders.view', 'settings.tax', 'settings.theme', 'settings.update', 'settings.view', 'staff.schedule', 'staff.view', 'stock_report.view', 'supplier_bills.manage', 'suppliers.create', 'suppliers.export', 'suppliers.import', 'suppliers.update', 'suppliers.view'])
ON CONFLICT (role) DO UPDATE SET permissions = EXCLUDED.permissions;

-- Any other default row (none today) follows the same rule.
UPDATE public.role_default_permissions
SET permissions = permissions || ARRAY['website.manage']
WHERE 'business.update' = ANY (permissions) AND NOT ('website.manage' = ANY (permissions));

UPDATE public.role_default_permissions
SET permissions = permissions || ARRAY['stock_report.view']
WHERE permissions && ARRAY['reports.inventory', 'reports.view', 'reports.sales', 'inventory.stock_history', 'finance.view']
  AND NOT ('stock_report.view' = ANY (permissions));

-- 5. Platform Support: as 20261204007, plus website.manage and stock_report.view -----------------
-- (src/utils/permissions.ts SUPPORT_PERMISSIONS holds the same list; npm test compares them.)
CREATE OR REPLACE FUNCTION public.fn_support_permissions()
RETURNS text[]
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
    SELECT ARRAY[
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
        'reports.view', 'reports.inventory', 'stock_report.view'
    ]::text[];
$$;
REVOKE ALL ON FUNCTION public.fn_support_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_support_permissions() TO authenticated, service_role;
