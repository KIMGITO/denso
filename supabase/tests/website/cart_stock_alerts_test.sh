#!/bin/bash
# Cart reminders and back-in-stock alerts (20261231088): one reminder per left cart, none after an
# order or when nothing is left to buy, the shop's switch and the customer's "Order updates" switch
# are kept; one back-in-stock email per request, only for live products shown on the website,
# requests lapse after 60 days, guests can't ask, and the tables are closed to clients.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/cart_stock_alerts_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[ann]=a5200000-0000-0000-0000-000000000000
UID_OF[guest]=a5300000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
P=d5200000-0000-0000-0000-000000000000
P2=d5300000-0000-0000-0000-000000000000
CA=c5200000-0000-0000-0000-000000000000
ANN=${UID_OF[ann]}

sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('$ANN','ann2@t.test','authenticated','authenticated') on conflict do nothing;
insert into auth.users (id, email, aud, role, raw_app_meta_data) values ('${UID_OF[guest]}','g@t.test','authenticated','authenticated','{\"guest\":true}') on conflict do nothing;
insert into customers (id, business_id, name, phone, email, notify_service, notify_promotions) values ('$CA','$B1','Ann Cart','0712520000','ann2@t.test',true,false) on conflict (id) do update set notify_service = true;
insert into customer_accounts (id, business_id, customer_id, name, phone, email) values ('$ANN','$B1','$CA','Ann Cart','0712520000','ann2@t.test') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone) values ('${UID_OF[guest]}','$B1','Guest','0712530000') on conflict do nothing;
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values
 ('$P','$B1','Eggs tray','Eggs',400,300,100,true), ('$P2','$B1','Milk 500ml','Dairy',65,50,0,true)
  on conflict (id) do update set stock = EXCLUDED.stock, show_on_website = true, deleted_at = null, price = EXCLUDED.price;
delete from email_automations where business_id='$B1' and kind in ('cart_reminder','back_in_stock');
delete from online_orders where account_id='$ANN'; delete from email_outbox where kind in ('cart_reminder','back_in_stock');
delete from website_carts; delete from stock_alert_requests;" >/dev/null 2>&1

cart(){ as ann "select save_my_cart('[{\"productId\":\"$P\",\"quantity\":2}]'::jsonb)"; }
idle(){ sql "update website_carts set updated_at = now() - interval '$1' where account_id='$ANN'"; }
run(){ sql "select fn_queue_cart_reminders()"; }
mails(){ sql "select count(*) from email_outbox where kind='$1' and to_email='ann2@t.test'"; }
reset_cart(){ sql "delete from website_carts; delete from email_outbox where kind='cart_reminder'" >/dev/null; }

echo "--- cart reminder"
ok "save the cart" "$(cart)"
eq "my_cart gives it back" "$(as ann "select my_cart()->'lines'->0->>'productId'")" "$P"
eq "with when it changed" "$(as ann "select (my_cart()->>'updatedAt') is not null")" "t"
idle '1 hour' >/dev/null
eq "idle 1 hour: not yet" "$(run)" "0"
idle '4 hours' >/dev/null
eq "idle 4 hours: one reminder" "$(run)" "1"
eq "item named" "$(sql "select payload->'items'->0->>'name' from email_outbox where kind='cart_reminder'")" "Eggs tray"
eq "total at today's price" "$(sql "select payload->>'total' from email_outbox where kind='cart_reminder'")" "800.00"
eq "queued for sending" "$(sql "select status from email_outbox where kind='cart_reminder'")" "queued"
eq "run again: none (one per cart)" "$(run)" "0"
eq "saving the same lines doesn't reset it" "$(cart >/dev/null; idle '4 hours' >/dev/null; run)" "0"

reset_cart; cart >/dev/null; idle '4 hours' >/dev/null
ok "Ann orders" "$(as ann "select place_online_order('[{\"productId\":\"$P\",\"quantity\":1}]'::jsonb, 'pickup', null, null)")"
eq "ordered after the cart change: none" "$(run)" "0"
sql "delete from online_orders where account_id='$ANN'" >/dev/null

reset_cart; cart >/dev/null; idle '4 hours' >/dev/null
sql "update products set stock = 0 where id='$P'" >/dev/null
eq "nothing left in stock: none" "$(run)" "0"
sql "update products set stock = 100 where id='$P'" >/dev/null

reset_cart; cart >/dev/null; idle '4 hours' >/dev/null
sql "update products set show_on_website = false where id='$P'" >/dev/null
eq "product taken off the website since: none" "$(run)" "0"
sql "update products set show_on_website = true where id='$P'" >/dev/null

reset_cart; cart >/dev/null; idle '4 hours' >/dev/null
sql "insert into email_automations (business_id, kind, enabled) values ('$B1','cart_reminder',false)" >/dev/null
eq "shop turned it off: none" "$(run)$(mails cart_reminder)" "00"
sql "delete from email_automations where business_id='$B1' and kind='cart_reminder'" >/dev/null

reset_cart; cart >/dev/null; idle '4 hours' >/dev/null
sql "update customers set notify_service = false where id='$CA'" >/dev/null
run >/dev/null
eq "customer turned order updates off: skipped" "$(sql "select status from email_outbox where kind='cart_reminder'")" "skipped"
sql "update customers set notify_service = true where id='$CA'" >/dev/null

has "guest can't save a cart" "$(as guest "select save_my_cart('[]'::jsonb)")" "Sign in"
has "more than 50 lines refused" "$(as ann "select save_my_cart((select jsonb_agg(jsonb_build_object('productId','$P','quantity',1)) from generate_series(1,51)))")" "ERROR"

echo "--- review fixes"
reset_cart
as ann "select save_my_cart('[{\"productId\":\"000000000000000000000000000000000000\",\"quantity\":1}]'::jsonb)" >/dev/null
eq "a made-up product id is dropped" "$(as ann "select jsonb_array_length(my_cart()->'lines')")" "0"
UID_OF[bob]=a5400000-0000-0000-0000-000000000000
sql "insert into auth.users (id, email, aud, role) values ('${UID_OF[bob]}','bob@t.test','authenticated','authenticated') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone, email) values ('${UID_OF[bob]}','$B1','Bob','0712540000','bob@t.test') on conflict do nothing;
insert into website_carts (account_id, business_id, lines, updated_at) values ('${UID_OF[bob]}','$B1','[{\"productId\":\"------------------------------------\",\"quantity\":1}]', now() - interval '5 hours')
  on conflict (account_id) do update set lines = EXCLUDED.lines, updated_at = EXCLUDED.updated_at, reminded_at = null" >/dev/null
cart >/dev/null; idle '4 hours' >/dev/null
eq "one broken cart doesn't stop the others" "$(run | tail -1)" "1"
reset_cart; cart >/dev/null
sql "update customer_accounts set business_id='b2000000-0000-0000-0000-000000000000' where id='$ANN'" >/dev/null
eq "switching branch moves the saved cart" "$(sql "select business_id from website_carts where account_id='$ANN'")" "b2000000-0000-0000-0000-000000000000"
sql "update customer_accounts set business_id='$B1' where id='$ANN'; delete from website_carts" >/dev/null

echo "--- back in stock"
ok "ask for an alert" "$(as ann "select request_stock_alert('$P2')")"
ok "asking twice is fine" "$(as ann "select request_stock_alert('$P2')")"
eq "listed as mine" "$(as ann "select array_length(my_stock_alerts(), 1)")" "1"
sql "update products set stock = 5 where id='$P2'" >/dev/null
eq "restock: one email" "$(mails back_in_stock)" "1"
eq "names the product" "$(sql "select payload->>'productName' from email_outbox where kind='back_in_stock'")" "Milk 500ml"
eq "request done" "$(sql "select notified_at is not null from stock_alert_requests where product_id='$P2'")" "t"
sql "update products set stock = 0 where id='$P2'; update products set stock = 3 where id='$P2'" >/dev/null
eq "sold out and back again: still one" "$(mails back_in_stock)" "1"

sql "update products set stock = 0, show_on_website = false where id='$P2'" >/dev/null
has "hidden product: can't ask" "$(as ann "select request_stock_alert('$P2')")" "ERROR"
sql "update products set show_on_website = true where id='$P2'" >/dev/null
as ann "select request_stock_alert('$P2')" >/dev/null
sql "update products set show_on_website = false where id='$P2'; update products set stock = 4 where id='$P2'" >/dev/null
eq "restocked while hidden: no email" "$(mails back_in_stock)" "1"
eq "request still waiting" "$(sql "select count(*) from stock_alert_requests where product_id='$P2' and notified_at is null and cancelled_at is null")" "1"
sql "update products set stock = 0, show_on_website = true where id='$P2'; update stock_alert_requests set created_at = now() - interval '61 days' where notified_at is null" >/dev/null
sql "update products set stock = 2 where id='$P2'" >/dev/null
eq "request older than 60 days: no email" "$(mails back_in_stock)" "1"

sql "update products set stock = 0 where id='$P2'; delete from stock_alert_requests" >/dev/null
as ann "select request_stock_alert('$P2')" >/dev/null
ok "cancel" "$(as ann "select cancel_stock_alert('$P2')")"
eq "not listed after cancel" "$(as ann "select coalesce(array_length(my_stock_alerts(), 1), 0)")" "0"
sql "update products set stock = 6 where id='$P2'" >/dev/null
eq "cancelled: no email" "$(mails back_in_stock)" "1"

has "guest can't ask" "$(as guest "select request_stock_alert('$P')")" "Sign in"
has "tables closed to clients (carts)" "$(as ann "select count(*) from website_carts")" "ERROR"
has "tables closed to clients (requests)" "$(as ann "select count(*) from stock_alert_requests")" "ERROR"

sql "delete from website_carts; delete from stock_alert_requests; delete from email_outbox where kind in ('cart_reminder','back_in_stock')" >/dev/null
echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
