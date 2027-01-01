#!/bin/bash
# Guest orders, their public status link, and moving them to a later account
# (20261231044_guest_orders_tracking.sql).
#   C=supabase_db_isms-seedtest DB=idle_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=idle_test bash supabase/tests/website/guest_tracking_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
P=d6100000-0000-0000-0000-000000000000
UID_OF[gina]=a6100000-0000-0000-0000-000000000000   # guest with an email
UID_OF[noel]=a6100000-0000-0000-0000-000000000001   # guest without one
UID_OF[ann]=a6100000-0000-0000-0000-000000000002    # account holder
UID_OF[eve]=a6100000-0000-0000-0000-000000000003    # another account, same phone as Gina
anon(){ sql "SET role anon; $1"; }
# A visitor on one network (the address PostgREST passes on).
from(){ sql "SET request.headers = '{\"x-forwarded-for\":\"$1, 10.0.0.1\"}'; SET role anon; $2"; }
login(){ # uid email meta app_meta
  sql "insert into auth.users (id, email, aud, role, raw_user_meta_data, email_confirmed_at) values ('$1','$2','authenticated','authenticated','$3'::jsonb, now());
update auth.users set raw_app_meta_data = '$4'::jsonb where id = '$1';"; }   # GoTrue writes app_metadata after the insert
guest(){ login "$1" "shopper-$1@shoppers.invalid" "{\"account_type\":\"customer\",\"shop_slug\":\"mainshop\",\"name\":\"$2\",\"customer_phone\":\"$3\",\"guest_email\":\"$4\"}" '{"guest":true}'; }
member(){ login "$1" "shopper-$1@shoppers.invalid" "{\"account_type\":\"customer\",\"shop_slug\":\"mainshop\",\"name\":\"$2\",\"customer_phone\":\"$3\",\"real_email\":\"$4\"}" '{}'; }
order(){ as "$1" "select place_online_order('[{\"productId\":\"$P\",\"quantity\":1}]'::jsonb, 'delivery', 'Kilimani, Blue Gate flat 4', null)"; }
token(){ sql "select tracking_token from online_orders where id='$1'"; }
number(){ sql "select order_number from online_orders where id='$1'"; }
owner_of(){ sql "select account_id from online_orders where id='$1'"; }

sql "update businesses set website_slug='mainshop' where id='$B1';
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values ('$P','$B1','Eggs tray','Eggs',400,300,100,true)
  on conflict (id) do update set stock = 100, show_on_website = true, deleted_at = null;
-- These orders are delivered; new shops start pickup-only (20261231104).
insert into website_settings (business_id, delivery_enabled) values ('$B1', true)
  on conflict (business_id) do update set delivery_enabled = true;
delete from online_orders where account_id in (select id from customer_accounts where id::text like 'a6100000%');
delete from auth.users where id::text like 'a6100000%'; delete from shopper_logins where email like '%@guest.test';
delete from email_outbox; delete from rate_limits where key like 'track:%';" >/dev/null

guest "${UID_OF[gina]}" "Gina Guest" "0712610000" "gina@guest.test"
guest "${UID_OF[noel]}" "Noel Nomail" "0712610001" ""
member "${UID_OF[ann]}" "Ann Account" "0712610002" "ann@guest.test"
member "${UID_OF[eve]}" "Eve Else" "0712610000" "eve@guest.test"
sql "update customers set notify_service = true where business_id='$B1'" >/dev/null

echo "--- no mail to the placeholder address"
G=$(order gina); ok "a guest can order" "$G"
N=$(order noel); ok "a guest without email can order" "$N"
eq "the guest with an email is told there" "$(sql "select to_email from email_outbox where order_id='$G' and kind='order_placed'")" "gina@guest.test"
eq "nothing is ever addressed to a shoppers.invalid alias for a guest" "$(sql "select count(*) from email_outbox where to_email like '%@shoppers.invalid' and (order_id in ('$G','$N') or account_id in ('${UID_OF[gina]}','${UID_OF[noel]}'))")" "0"
eq "a guest gets no 'welcome, collect points' email" "$(sql "select count(*) from email_outbox where kind='welcome' and account_id in ('${UID_OF[gina]}','${UID_OF[noel]}')")" "0"
eq "a guest's email is not a sign-in" "$(sql "select count(*) from shopper_logins where email='gina@guest.test'")" "0"
eq "the email payload carries the status link" "$(sql "select payload->>'trackingPath' from email_outbox where order_id='$G' and kind='order_placed'")" "/track/$(token $G)"
eq "and says it was a guest" "$(sql "select payload->>'guest' from email_outbox where order_id='$G' and kind='order_placed'")" "true"

echo "--- the public status view"
T=$(token $G)
eq "every order has a long token" "$(sql "select length('$T') >= 40")" "t"
S=$(anon "select order_status_by_token('mainshop','$T')")
has "the link shows the order" "$S" "Eggs tray"
has "with the phone partly hidden" "$S" "*** 000"
eq  "and no address, email or full phone" "$(echo "$S" | grep -ciE 'Kilimani|Blue Gate|guest\.test|712610000|0712 610')" "0"
eq  "a wrong token shows nothing" "$(anon "select order_status_by_token('mainshop','${T}x')")" ""
eq  "another shop's address shows nothing" "$(anon "select order_status_by_token('nosuchshop','$T')")" ""
NUM=$(number $G)
has "number and phone find it" "$(anon "select find_order_status('mainshop','${NUM,,}','+254712610000')")" "Eggs tray"
eq  "but never hands out the link secret (that would let the finder claim the order)" "$(anon "select find_order_status('mainshop','$NUM','0712610000')->>'token'")" ""
eq  "nor does anything inside it" "$(anon "select find_order_status('mainshop','$NUM','0712610000')::text" | grep -c "$T")" "0"
eq  "a wrong phone finds nothing" "$(anon "select find_order_status('mainshop','$NUM','0712999999')")" ""
eq  "another shop finds nothing" "$(anon "select find_order_status('nosuchshop','$NUM','0712610000')")" ""
for i in $(seq 1 10); do from 41.1.1.1 "select find_order_status('mainshop','$NUM','0700000000')" >/dev/null; done
has "guessing from one network is stopped after 10 tries on a number" "$(from 41.1.1.1 "select find_order_status('mainshop','$NUM','0712610000')")" "Too many tries"
has "but the real customer on another network still finds it" "$(from 41.2.2.2 "select find_order_status('mainshop','$NUM','0712610000')")" "Eggs tray"

echo "--- staff support copies a status link"
sql "insert into website_domains (business_id, hostname) select '$B1', 'x.test' where false" >/dev/null 2>&1 || true
eq  "a cashier who sees online orders gets the shop's address" "$(as cash "select coalesce(shop_status_host('$B1'), 'none') <> ''")" "t"
eq  "which is the one order emails use" "$(as owner "select coalesce(shop_status_host('$B1'), '')")" "$(sql "select coalesce(fn_email_shop('$B1')->>'host', '')")"
has "a rider without that permission is refused" "$(as rider "select shop_status_host('$B1')")" "ERROR"
has "a visitor is refused" "$(anon "select shop_status_host('$B1')")" "permission denied"

echo "--- moving guest orders to an account"
claim(){ as "$1" "select claim_guest_orders('mainshop', $2)"; }
has "a guest cannot claim" "$(claim noel "array['$T']")" "ERROR"
has "a visitor cannot claim" "$(anon "select claim_guest_orders('mainshop', array['$T'])")" "permission denied"
eq "the same phone alone links nothing" "$(claim eve "array[]::text[]")" "0"
A=$(order ann)
eq "an account holder's order can't be taken with its link" "$(claim eve "array['$(token $A)']")" "0"
eq "it stays theirs" "$(owner_of $A)" "${UID_OF[ann]}"
eq "the link is proof: the guest order moves" "$(claim ann "array['$T']")" "1"
eq "to that account" "$(owner_of $G)" "${UID_OF[ann]}"
eq "once" "$(claim ann "array['$T']")" "0"
G2=$(order gina)
sql "update auth.users set raw_user_meta_data = raw_user_meta_data || '{\"guest_email\":\"ann@guest.test\"}' where id='${UID_OF[gina]}'" >/dev/null
eq "a guest who changes their saved email to someone else's can't push orders to them" "$(claim ann "array[]::text[]")" "0"
eq "a verified email matching the order is proof too" "$(claim ann "array[]::text[]")" "0"
sql "update shopper_logins set email='gina@guest.test' where auth_user_id='${UID_OF[eve]}'" >/dev/null
eq "eve, whose confirmed email is gina's, gets gina's order" "$(claim eve "array[]::text[]")" "1"
eq "moved by email" "$(owner_of $G2)" "${UID_OF[eve]}"

echo "--- unused guest logins are cleared"
UID_OF[old]=a6100000-0000-0000-0000-000000000004; UID_OF[new]=a6100000-0000-0000-0000-000000000005
guest "${UID_OF[old]}" "Old Unused" "0712610004" ""
guest "${UID_OF[new]}" "New Unused" "0712610005" ""
sql "update auth.users set created_at = now() - interval '2 days' where id in ('${UID_OF[old]}','${UID_OF[noel]}','${UID_OF[ann]}')" >/dev/null
OLDCUST=$(sql "select customer_id from customer_accounts where id='${UID_OF[old]}'")
eq "the nightly clean-up removes one" "$(sql "select run_guest_login_cleanup()")" "1"
eq "a guest with no order, older than a day, is gone" "$(sql "select count(*) from auth.users where id='${UID_OF[old]}'")" "0"
eq "with its empty customer record" "$(sql "select count(*) from customers where id='$OLDCUST'")" "0"
eq "a guest with an order stays" "$(sql "select count(*) from auth.users where id='${UID_OF[noel]}'")" "1"
eq "a guest from today stays" "$(sql "select count(*) from auth.users where id='${UID_OF[new]}'")" "1"
eq "an account holder stays" "$(sql "select count(*) from auth.users where id='${UID_OF[ann]}'")" "1"

echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
