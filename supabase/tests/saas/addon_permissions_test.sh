#!/bin/bash
# Add-ons have their own permissions on the Roles screen (20261231021): the Website add-on is
# website.manage (not business.update), the Stock report add-on is stock_report.view, and both
# follow the plan: refused without the add-on, allowed once it is added.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/addon_permissions_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
DELETE FROM public.role_permissions WHERE business_id = '$B1' AND role = 'Cashier'
  AND permission IN ('website.manage', 'business.update', 'stock_report.view', 'reports.inventory');" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
grant(){ sql "INSERT INTO role_permissions (business_id, role, permission, granted) VALUES ('$B1','Cashier','$1',$2)
              ON CONFLICT (business_id, role, permission) DO UPDATE SET granted = EXCLUDED.granted" >/dev/null; }
website(){ as cash "select website_draft_get('$B1') is not null"; }
stock(){ as cash "select stock_period_report('$B1', now() - interval '1 day', now()) is not null"; }

echo "--- each add-on permission belongs to its add-on"
eq "website.manage is the Website (online store) add-on" "$(sql "select fn_permission_module('website.manage')")" "online_store"
eq "stock_report.view is the Stock report add-on" "$(sql "select fn_permission_module('stock_report.view')")" "stock_report"

echo "--- Starter without add-ons: the website is refused, even to a role that has it"
ok "Starter, no add-ons" "$(as admin "select platform_change_plan('$T','starter','manual'); select platform_set_addons('$T', '{}')")"
grant website.manage true
has "Cashier with website.manage, no add-on: refused" "$(website)" "ERROR"

echo "--- the Website add-on is bought: the Owner decides who gets it"
ok "Website add-on added" "$(as admin "select platform_set_addons('$T', array['online_store'])")"
grant website.manage false
has "Cashier without website.manage: refused" "$(website)" "ERROR"
grant business.update true
has "business settings alone no longer open the website" "$(website)" "ERROR"
grant business.update false
grant website.manage true
eq "Cashier given website.manage: allowed" "$(website)" "t"
eq "the Owner always may" "$(as owner "select website_draft_get('$B1') is not null")" "t"
has "Cashier can't change the web address (Owner and Admin only)" "$(as cash "select website_domain_start('$B1', 'shop.example.co.ke')")" "Only the owner or an admin"

echo "--- the Stock report add-on works the same way"
ok "Stock report add-on added" "$(as admin "select platform_set_addons('$T', array['online_store','stock_report'])")"
grant stock_report.view false
grant reports.inventory true
has "a report permission alone no longer opens the stock report" "$(stock)" "ERROR"
grant stock_report.view true
eq "Cashier given stock_report.view: allowed" "$(stock)" "t"
ok "Stock report add-on removed" "$(as admin "select platform_set_addons('$T', array['online_store'])")"
eq "starter really lacks the stock report" "$(sql "select 'stock_report' = any(modules) from plans where code='starter'")" "f"
has "without the add-on it is refused, whatever the role" "$(stock)" "ERROR"

echo "--- defaults: nobody who could open these before loses them"
eq "Manager's default has the stock report" "$(sql "select 'stock_report.view' = any(permissions) from role_default_permissions where role='Manager'")" "t"
eq "platform Support may set up the website" "$(sql "select 'website.manage' = any(fn_support_permissions())")" "t"

sql "DELETE FROM public.role_permissions WHERE business_id = '$B1' AND role = 'Cashier'
  AND permission IN ('website.manage', 'business.update', 'stock_report.view', 'reports.inventory')" >/dev/null
echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
