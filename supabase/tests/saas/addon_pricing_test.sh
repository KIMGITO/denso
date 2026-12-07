#!/bin/bash
# Add-ons on any plan, priced by percentage (20261231011): prices follow the base plan, the
# upgrade check, the percentage setter and the rules around it.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/addon_pricing_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = replica;
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[owner]}','owner@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = DEFAULT;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
price(){ sql "select addon_monthly_price from plan_modules where key='$1'"; }

echo "--- prices follow the percentage of the including plan"
eq "a growth module is 10% of Pro" "$(price buying)" "600.00"
eq "an advanced module is 35% of Pro Plus" "$(price accounting)" "4200.00"
eq "yearly follows the same percentage" "$(sql "select addon_annual_price from plan_modules where key='accounting'")" "42000.00"
as admin "select platform_update_plan_prices('pro', 7000, 70000, null, 0)" >/dev/null
eq "a new Pro price moves the add-on price" "$(price buying)" "700.00"
as admin "select platform_update_plan_prices('pro', 6000, 60000, null, 0)" >/dev/null
eq "and back" "$(price buying)" "600.00"
has "typed add-on prices are refused" "$(as admin "select platform_update_addon_prices('buying', 1, 1)")" "come from the percentage"

echo "--- any paid plan can buy any module"
ok "Starter buys accounting" "$(as admin "select platform_change_plan('$T','starter','manual'); select platform_set_addons('$T', array['accounting','buying'])")"
eq "Starter holds both" "$(sql "select array_to_string(addons, ',') from tenant_subscriptions where tenant_id='$T'")" "accounting,buying"
eq "Starter price = plan + both add-ons" "$(sql "select fn_platform_rate('starter','monthly',array['accounting','buying'],null)->>'list_month'")" "7800.00"
as admin "select platform_change_plan('$T','pro','manual')" >/dev/null
eq "Pro price: buying is included, accounting is charged once" "$(sql "select fn_platform_rate('pro','monthly',array['accounting','buying'],null)->>'list_month'")" "10200.00"
ok "Pro Plus holds an add-on without error" "$(as admin "select platform_change_plan('$T','pro_plus','manual'); select platform_set_addons('$T', array['accounting'])")"
eq "an included module is never held" "$(sql "select coalesce(array_to_string(addons, ','), '') from tenant_subscriptions where tenant_id='$T'")" ""
has "the trial buys nothing" "$(as admin "select platform_change_plan('$T','trial','trial'); select platform_set_addons('$T', array['accounting'])")" "paid plan"
as admin "select platform_change_plan('$T','pro','manual')" >/dev/null

echo "--- the upgrade check"
eq "Pro to Pro Plus: two advanced add-ons pass the upgrade price" "$(as admin "select e->>'break_even' from jsonb_array_elements(fn_pricing_check()) e where e->>'from'='pro' and e->>'to'='pro_plus'")" "2"
eq "Starter to Pro: five growth add-ons" "$(as admin "select e->>'break_even' from jsonb_array_elements(fn_pricing_check()) e where e->>'from'='starter' and e->>'to'='pro'")" "5"
eq "the starting prices break no rule" "$(as admin "select count(*) from jsonb_array_elements(fn_pricing_check()) e where not (e->>'single_ok')::boolean or not (e->>'lot_ok')::boolean")" "0"

echo "--- setting a percentage"
has "below zero is refused" "$(as admin "select platform_set_addon_pct('buying', -1)")" "between 0 and 100"
has "above 100 is refused" "$(as admin "select platform_set_addon_pct('buying', 101)")" "between 0 and 100"
has "empty is refused" "$(as admin "select platform_set_addon_pct('buying', null)")" "between 0 and 100"
eq "nothing was saved by the refusals" "$(price buying)" "600.00"
has "a breaking percentage needs a reason" "$(as admin "select platform_set_addon_pct('accounting', 100)")" "breaks the upgrade rule"
eq "and is not saved" "$(price accounting)" "4200.00"
ok "with a reason it saves" "$(as admin "select platform_set_addon_pct('accounting', 100, 'launch offer test')")"
eq "price is now the whole Pro Plus price" "$(price accounting)" "12000.00"
eq "the override and its reason are in the log" "$(sql "select count(*) from platform_audit where action='addon_pct' and details->>'reason'='launch offer test'")" "1"
ok "back to 35 saves with no reason" "$(as admin "select platform_set_addon_pct('accounting', 35)")"
eq "price is back" "$(price accounting)" "4200.00"
has "an owner can't set it" "$(as owner "select platform_set_addon_pct('buying', 10)")" "Only the platform admin"

echo "--- $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
