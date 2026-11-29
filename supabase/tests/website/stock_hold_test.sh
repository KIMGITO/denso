#!/bin/bash
# Website stock hold (20261218001): an order holds its items for 30 minutes, others can only buy
# what is left, two checkouts can't both take the last items, unpaid orders expire.
# Run on the local test build, never the live database.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/stock_hold_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[ann]=a5100000-0000-0000-0000-000000000000
UID_OF[ben]=a5200000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
P=d5100000-0000-0000-0000-000000000000
CA=c5100000-0000-0000-0000-000000000000
order(){ as "$1" "select place_online_order('[{\"productId\":\"$P\",\"quantity\":$2}]'::jsonb, 'pickup', null, null)"; }
avail(){ sql "SET role anon; select get_product_availability('mainshop', array['$P'::uuid])->'$P'->>'$1'"; }
shop(){ sql "SET role anon; select p->>'$1' from jsonb_array_elements(get_public_storefront('mainshop')->'products') p where p->>'id'='$P'"; }

sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('${UID_OF[ann]}','ann@t.test','authenticated','authenticated'),('${UID_OF[ben]}','ben@t.test','authenticated','authenticated') on conflict do nothing;
insert into customers (id, business_id, name, phone, loyalty_points) values ('$CA','$B1','Ann Web','0712510000', 0) on conflict (id) do update set loyalty_points = 0;
insert into customer_accounts (id, business_id, customer_id, name, phone) values ('${UID_OF[ann]}','$B1','$CA','Ann Web','0712510000'),('${UID_OF[ben]}','$B1',null,'Ben Web','0712520000') on conflict do nothing;
delete from online_orders where account_id in ('${UID_OF[ann]}','${UID_OF[ben]}');
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values ('$P','$B1','Eggs tray','Eggs',400,300,5,true)
  on conflict (id) do update set stock = 5, show_on_website = true, deleted_at = null;" >/dev/null

echo "--- holding"
eq "the shop shows all 5 before anyone orders" "$(shop available)" "5"
A=$(order ann 3); ok "Ann orders 3 of 5" "$A"
has "Ben can't order 3: only 2 left" "$(order ben 3)" "Only 2 left of Eggs tray"
B=$(order ben 2); ok "Ben orders the last 2" "$B"
eq "the shop shows none left" "$(shop available)" "0"
eq "and out of stock" "$(shop inStock)" "false"
eq "stock itself is untouched by holds" "$(sql "select stock from products where id='$P'")" "5.0"
has "a third order is told it sold out" "$(order ben 1)" "sold out right now"
eq "availability for the cart (signed out)" "$(avail available)" "0"
has "more than 50 products at once is refused" "$(sql "SET role anon; select get_product_availability('mainshop', array_fill('$P'::uuid, array[51]))")" "Too many"
eq "an unknown shop gives nothing" "$(sql "SET role anon; select get_product_availability('noshop', array['$P'::uuid])")" "{}"
has "the hold function is server-only" "$(as ann "select fn_product_available('$P')")" "permission denied"

echo "--- an ended hold frees the stock at once, before the job runs"
sql "update online_orders set hold_expires_at = now() - interval '1 minute' where id='$A'" >/dev/null
eq "Ann's 3 are back on sale" "$(avail available)" "3"

echo "--- expiry job"
sql "update online_orders set points_used = 10 where id='$A'; update customers set loyalty_points = 0 where id='$CA';
insert into mpesa_transactions (business_id, amount, phone, status, online_order_id, checkout_request_id, merchant_request_id) values ('$B1', 1200, '254712510000', 'Pending', '$A', 'ws_hold_test', 'ws_hold_test');" >/dev/null
eq "an order with a payment prompt waiting is not expired" "$(sql "select fn_expire_order_holds()")" "0"
sql "delete from mpesa_transactions where checkout_request_id='ws_hold_test'; update online_orders set needs_attention = true where id='$A'" >/dev/null
eq "nor one flagged for checking" "$(sql "select fn_expire_order_holds()")" "0"
eq "a flagged order keeps its hold" "$(avail available)" "0"
sql "update online_orders set needs_attention = false where id='$A'" >/dev/null
eq "the ended order is expired" "$(sql "select fn_expire_order_holds()")" "1"
eq "cancelled with the reason" "$(sql "select status||'/'||cancel_reason from online_orders where id='$A'")" "cancelled/hold_expired"
eq "its points went back" "$(sql "select loyalty_points from customers where id='$CA'")" "10"
eq "Ben's live order is left alone" "$(sql "select status from online_orders where id='$B'")" "pending_payment"
has "staff can't run the job" "$(as owner "select fn_expire_order_holds()")" "permission denied"

echo "--- starting a payment"
sql "update online_orders set hold_expires_at = now() + interval '1 minute' where id='$B'" >/dev/null
eq "starting a payment gives the total" "$(sql "select begin_order_payment('$B','${UID_OF[ben]}')->>'total'")" "800.00"
eq "a live hold gets at least 10 more minutes" "$(sql "select hold_expires_at > now() + interval '9 minutes' from online_orders where id='$B'")" "t"
sql "update online_orders set hold_expires_at = now() - interval '1 minute' where id='$B'" >/dev/null
eq "an ended hold with stock still there starts again" "$(sql "select begin_order_payment('$B','${UID_OF[ben]}') is not null; select hold_expires_at > now() + interval '29 minutes' from online_orders where id='$B'" | tail -1)" "t"
O3=$(order ann 3); ok "Ann orders the other 3" "$O3"
sql "update online_orders set hold_expires_at = now() - interval '1 minute' where id='$B'; update products set stock = 3 where id='$P'" >/dev/null
has "an ended hold whose stock was sold can't be paid" "$(sql "select begin_order_payment('$B','${UID_OF[ben]}')")" "sold out since"
eq "and the expiry job cancels it" "$(sql "select fn_expire_order_holds() >= 1; select status||'/'||cancel_reason from online_orders where id='$B'" | tail -1)" "cancelled/hold_expired"

echo "--- who cancelled"
as ann "select cancel_my_order('$O3')" >/dev/null
eq "the customer" "$(sql "select cancel_reason from online_orders where id='$O3'")" "customer"
D=$(order ann 1)
as owner "select staff_update_online_order('$D', 'cancelled')" >/dev/null
eq "staff" "$(sql "select cancel_reason from online_orders where id='$D'")" "staff"

echo "--- two checkouts at the same moment for the last items"
sql "update products set stock = 2 where id='$P'; delete from online_orders where account_id in ('${UID_OF[ann]}','${UID_OF[ben]}')" >/dev/null
claims(){ echo "SET request.jwt.claims = '{\"sub\":\"${UID_OF[$1]}\",\"role\":\"authenticated\"}'; SET role authenticated;"; }
( docker exec -i $C psql -U supabase_admin -d $DB -tAq 2>&1 <<<"$(claims ann) BEGIN; select place_online_order('[{\"productId\":\"$P\",\"quantity\":2}]'::jsonb, 'pickup', null, null); select pg_sleep(2); COMMIT;" > /tmp/hold_a.$$ ) &
sleep 0.7
r2=$(docker exec -i $C psql -U supabase_admin -d $DB -tAq 2>&1 <<<"$(claims ben) select place_online_order('[{\"productId\":\"$P\",\"quantity\":2}]'::jsonb, 'pickup', null, null);")
wait
has "the second waits for the first and is told it sold out" "$r2" "sold out right now"
eq "only one order holds the last 2" "$(sql "select count(*) from online_orders where account_id in ('${UID_OF[ann]}','${UID_OF[ben]}') and status='pending_payment'")" "1"
rm -f /tmp/hold_a.$$

echo "--- the migration runs twice"
out=$(docker exec -i $C psql -U postgres -q -d $DB -v ON_ERROR_STOP=1 -1 < "$HERE/../../migrations/20261218001_website_stock_hold.sql" 2>&1 | grep ERROR || true)
eq "second run" "$out" ""

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
