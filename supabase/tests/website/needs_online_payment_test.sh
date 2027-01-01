#!/bin/bash
# A website order needs a way to pay online; new shops start with pickup only
# (20261231104_store_needs_online_payment.sql).
#   C=supabase_db_isms-seedtest DB=store_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=store_test bash supabase/tests/website/needs_online_payment_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
P=d7100000-0000-0000-0000-000000000000
UID_OF[ann]=a7100000-0000-0000-0000-000000000000
order(){ as ann "select place_online_order_at('payshop', '[{\"productId\":\"$P\",\"quantity\":1}]'::jsonb, 'pickup', null, null)"; }
pays(){ sql "SET role anon; select website_pays_online('$1')"; }
orders(){ sql "select count(*) from online_orders where account_id='${UID_OF[ann]}'"; }

sql "update businesses set website_slug='payshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('${UID_OF[ann]}','ann-pay@t.test','authenticated','authenticated') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone) values ('${UID_OF[ann]}','$B1','Ann Pay','0712710000') on conflict do nothing;
delete from online_orders where account_id='${UID_OF[ann]}';
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values ('$P','$B1','Pay test tea','Tea',100,60,50,true)
  on conflict (id) do update set stock = 50, show_on_website = true, deleted_at = null;" >/dev/null

echo "--- a shop that takes M-Pesa online takes orders"
eq "the website is told it pays online" "$(pays payshop)" "t"
ok "Ann orders" "$(order)"
eq "the order is saved" "$(orders)" "1"

echo "--- no way to pay online: the order is refused"
sql "update businesses set default_payment_methods='{Cash}' where id='$B1'" >/dev/null
eq "the website is told it doesn't" "$(pays payshop)" "f"
has "Ann's order is refused with a reason" "$(order)" "isn't taking online orders yet"
eq "no order was saved" "$(orders)" "1"
has "calling the inner function is refused too" "$(as ann "select place_online_order('[{\"productId\":\"$P\",\"quantity\":1}]'::jsonb, 'pickup', null, null)")" "isn't taking online orders yet"
eq "stock is untouched" "$(sql "select stock from products where id='$P'")" "50.0"

echo "--- a card alone counts"
sql "update businesses set default_payment_methods='{Cash,Card}' where id='$B1';
insert into card_payment_secrets (business_id, secret_key) values ('$B1','sk_test_x') on conflict (business_id) do nothing;
insert into card_payment_settings (business_id, online_enabled) values ('$B1', true) on conflict (business_id) do update set online_enabled = true;" >/dev/null
eq "card online counts as paying online" "$(pays payshop)" "t"
ok "Ann can order again" "$(order)"
sql "update card_payment_settings set online_enabled = false where business_id='$B1'" >/dev/null
eq "card switched off online: not any more" "$(pays payshop)" "f"

echo "--- the helper is server-only, the website question is public"
has "the app can't call the helper" "$(as ann "select fn_business_pays_online('$B1')")" "permission denied"
eq "an unknown shop doesn't pay online" "$(pays no-such-shop)" "f"
sql "update businesses set default_payment_methods='{Cash,M-Pesa,Airtel Money,Card,Bank}' where id='$B1'" >/dev/null

echo "--- new shops start with pickup only"
NB=b7100000-0000-0000-0000-000000000000
sql "delete from businesses where id='$NB'; insert into businesses (id, name) values ('$NB','Brand New Shop')" >/dev/null
eq "a new shop gets a settings row" "$(sql "select count(*) from website_settings where business_id='$NB'")" "1"
eq "with delivery off" "$(sql "select delivery_enabled from website_settings where business_id='$NB'")" "f"
sql "update businesses set website_slug='brandnew' where id='$NB'" >/dev/null
eq "its website says pickup only" "$(sql "SET role anon; select get_public_storefront('brandnew')->'settings'->>'deliveryEnabled'")" "false"
ok "turning delivery on still saves (Online Store > Settings)" "$(sql "update website_settings set delivery_enabled = true, delivery_fee = 100 where business_id='$NB'")"
eq "and the website follows" "$(sql "SET role anon; select get_public_storefront('brandnew')->'settings'->>'deliveryEnabled'")" "true"
sql "delete from businesses where id='$NB'" >/dev/null

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
