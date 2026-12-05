#!/bin/bash
# Company and branch names (20261230001): branch = company + place, main branch, company rename
# twice a year, the per-branch "Own branch name" add-on, several companies per person.
#   DB=names_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=names_test C=supabase_db_isms-seedtest bash supabase/tests/saas/branch_names_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[fresh]=a6000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
uuid(){ grep -oE "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}" <<<"$1" | head -1; }
nm(){ sql "select name from businesses where id='$1'"; }
col(){ sql "select $2 from businesses where id='$1'"; }

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated'),
 ('${UID_OF[fresh]}','fresh@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = replica;
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[owner]}','owner@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = DEFAULT;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test'),
 ('00000000-0000-0000-0000-0000000000a6','${UID_OF[fresh]}','Fay Fresh','fresh@t.test','fresh@t.test') ON CONFLICT DO NOTHING;
UPDATE public.users SET verified_email = email WHERE auth_user_id IN ('${UID_OF[owner]}','${UID_OF[admin]}','${UID_OF[fresh]}','${UID_OF[mgr]}');
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
-- Another company whose main branch is called 'Acme Karen'.
INSERT INTO public.businesses (id, name) VALUES ('b9000000-0000-0000-0000-000000000000','Acme Karen') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")

echo "--- main branch and names"
eq "the first branch is the main one" "$(col $B1 is_main)" "t"
eq "the second is not" "$(col $B2 is_main)" "f"
eq "main branch is the company name" "$(nm $B1)" "Main"
eq "a branch moved into the company keeps its old name as its place" "$(nm $B2)" "Main Branch Two"
eq "its place" "$(col $B2 place_label)" "Branch Two"
ok "the owner types a place" "$(as owner "update businesses set name='Westlands' where id='$B2'")"
eq "  name is company + place" "$(nm $B2)" "Main Westlands"
ok "the owner types the full name" "$(as owner "update businesses set name='Main Karen' where id='$B2'")"
eq "  the company part is not doubled" "$(nm $B2)" "Main Karen"
eq "  place" "$(col $B2 place_label)" "Karen"
ok "the owner types an unrelated name" "$(as owner "update businesses set name='Zimmerman' where id='$B2'")"
eq "  it can only be a place" "$(nm $B2)" "Main Zimmerman"
as owner "update businesses set place_label='Karen' where id='$B2'" >/dev/null
ok "an own name without the add-on is kept aside" "$(as owner "update businesses set own_name='Zimmerman' where id='$B2'")"
eq "  but not used" "$(nm $B2)" "Main Karen"
has "a non-main branch needs a place" "$(as owner "update businesses set place_label='' where id='$B2'")" "Type the branch's place"
has "two branches can't share a place" "$(as owner "update businesses set place_label='karen' where id='$B1'")" "already has a branch at karen"
has "the app can't change the main branch" "$(as owner "update businesses set is_main=true where id='$B2'")" "Only support"
has "the main branch can't close while others are open" "$(as owner "update businesses set deleted_at=now() where id='$B1'")" "This is the main branch"

echo "--- company rename"
has "a manager can't rename the company" "$(as mgr "select rename_company('$B1','Kaykays')")" "Only the company owner"
R=$(as owner "select rename_company('$B1','Kaykays')")
has "the owner renames the company" "$R" '"renames_left": 1'
eq "  main branch renamed" "$(nm $B1)" "Kaykays"
eq "  other branch renamed" "$(nm $B2)" "Kaykays Karen"
eq "  logged" "$(sql "select count(*) from tenant_name_changes where tenant_id='$T'")" "1"
has "a rename that clashes with another company's branch is refused" "$(as owner "select rename_company('$B1','Acme')")" "already registered"
eq "  nothing renamed" "$(nm $B2)" "Kaykays Karen"
has "second rename" "$(as owner "select rename_company('$B1','Kay Kays')")" '"renames_left": 0'
has "a third rename in a year is refused" "$(as owner "select rename_company('$B1','Kaykays')")" "twice a year"
has "support can rename any time" "$(as admin "select rename_company('$B1','Kaykays')")" '"name": "Kaykays"'
eq "  names follow" "$(nm $B2)" "Kaykays Karen"
has "naming facts for the app" "$(as owner "select get_branch_naming('$B2')")" '"place_label": "Karen"'
has "  the plan may buy the add-on" "$(as owner "select get_branch_naming('$B2')")" '"addon_allowed": true'

echo "--- own branch name add-on"
has "no price yet: it can't be requested" "$(as owner "select request_module('$B2','own_branch_name','Zimmerman')")" "no price yet"
sql "update plan_modules set addon_monthly_price = 500 where key='own_branch_name'" >/dev/null
Q=$(as owner "select request_module('$B2','own_branch_name','Zimmerman')")
ok "the owner asks for it for one branch" "$Q"
has "  only once per branch while waiting" "$(as owner "select request_module('$B2','own_branch_name')")" "already requested"
ok "  another branch may ask too" "$(as owner "select request_module('$B1','own_branch_name')")"
has "approval needs a payment" "$(as admin "select platform_decide_module_request('$Q', true)")" "Record their payment"
as admin "select platform_change_plan('$T','pro_plus','monthly')" >/dev/null
P=$(as admin "select (platform_record_payment('{\"tenant_id\":\"$T\",\"amount\":500,\"method\":\"Cash\",\"received_by\":\"Pat\"}')->>'id')")
ok "the admin approves with the payment" "$(as admin "select platform_decide_module_request('$Q', true, '$P')")"
eq "  the branch shows its own name" "$(nm $B2)" "Zimmerman"
eq "  the other branch is unchanged" "$(nm $B1)" "Kaykays"
eq "  paid a month" "$(sql "select (active_until::date - now()::date) between 28 and 31 from tenant_branch_addons where business_id='$B2'")" "t"
eq "  the company-wide modules are not touched" "$(sql "select coalesce(custom_limits->'modules','[]') ? 'own_branch_name' from tenant_subscriptions where tenant_id='$T'")" "f"
ok "with the add-on, typing a name sets the own name" "$(as owner "update businesses set name='Zimmerman Hub' where id='$B2'")"
eq "  name" "$(nm $B2)" "Zimmerman Hub"
eq "  place kept" "$(col $B2 place_label)" "Karen"
has "the owner can't give themselves the add-on" "$(as owner "insert into tenant_branch_addons (business_id, addon, tenant_id, active_until) values ('$B1','own_branch_name','$T', now() + interval '1 year')")" "permission denied"
has "nor can they set it through the console function" "$(as owner "select platform_set_branch_addon('$B1', now() + interval '1 year')")" "Only the platform admin"
sql "update tenant_branch_addons set active_until = now() - interval '1 day' where business_id='$B2'" >/dev/null
eq "the nightly refresh renames a lapsed branch" "$(sql "select fn_refresh_branch_names()")" "1"
eq "  back to company + place" "$(nm $B2)" "Kaykays Karen"
eq "  own name kept for later" "$(col $B2 own_name)" "Zimmerman Hub"
ok "support renews it by hand" "$(as admin "select platform_set_branch_addon('$B2', now() + interval '1 month')")"
eq "  the own name is back" "$(nm $B2)" "Zimmerman Hub"
ok "with the add-on, typing the plain name turns the own name off" "$(as owner "update businesses set name='Kaykays Karen' where id='$B2'")"
eq "  own name off" "$(col $B2 own_name)" ""
ok "support removes it" "$(as admin "select platform_set_branch_addon('$B2', null)")"
eq "  plain name again" "$(nm $B2)" "Kaykays Karen"
as admin "select platform_change_plan('$T','starter','manual')" >/dev/null
has "Starter can't ask for it" "$(as owner "select request_module('$B1','own_branch_name')")" "Pro and Pro Plus"
as admin "select platform_change_plan('$T','pro_plus','manual')" >/dev/null

echo "--- several companies per person"
mk(){ as "$1" "select create_business_with_owner('$2','Retail','Kenya','Ksh','','','', null, $3, ${4:-null})"; }
Z=$(uuid "$(mk owner Zebra true)")
ok "the owner starts a second company on the free trial" "$Z"
ZT=$(sql "select tenant_id from businesses where id='$Z'")
eq "  it is its own company" "$([ -n "$ZT" ] && [ "$ZT" != "$T" ] && echo yes)" "yes"
eq "  named as typed" "$(sql "select name from tenants where id='$ZT'")" "Zebra"
eq "  its first branch is main and carries the company name" "$(sql "select is_main||' '||name from businesses where id='$Z'")" "true Zebra"
eq "  on the trial" "$(sql "select plan_code from tenant_subscriptions where tenant_id='$ZT'")" "trial"
eq "  the trial is claimed" "$(sql "select count(*) from trial_claims where auth_user_id='${UID_OF[owner]}'")" "1"
eq "  the first company is untouched" "$(nm $B1)" "Kaykays"
has "no second trial: a third company needs a plan" "$(mk owner Yak true)" "Choose a plan"
RQ=$(uuid "$(as owner "select request_business_signup('pro','monthly','Yak','0711',null,'{}','MPESA9')")")
ok "the owner asks for Pro for a third company" "$RQ"
ok "support records the payment" "$(as admin "select platform_record_payment('{\"request_id\":\"$RQ\",\"amount\":6000,\"method\":\"Cash\",\"received_by\":\"Pat\"}')")"
ok "support approves it" "$(as admin "select platform_decide_signup('$RQ', true)")"
Y=$(uuid "$(mk owner Yak true)")
YT=$(sql "select tenant_id from businesses where id='$Y'")
eq "  a third company on Pro" "$(sql "select plan_code from tenant_subscriptions where tenant_id='$YT'")" "pro"
ok "the owner adds a branch to the third company" "$(mk owner Mall false "'$YT'")"
eq "  named company + place" "$(sql "select count(*) from businesses where tenant_id='$YT' and name='Yak Mall'")" "1"
has "someone else can't add a branch to the company" "$(mk fresh Gigiri false "'$YT'")" "Only the company owner"
ok "with no company named, the branch goes to the first company" "$(mk owner Gigiri false)"
eq "  there" "$(sql "select count(*) from businesses where tenant_id='$T' and name='Kaykays Gigiri'")" "1"
has "the start screen knows the companies" "$(as owner "select my_signup_state()")" '"companies": 3'
G=$(uuid "$(mk fresh 'Fresh Foods' true)")
ok "a new person starts on the trial" "$G"
has "  and can't take a second trial" "$(mk fresh 'Fresh Two' true)" "Choose a plan"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
