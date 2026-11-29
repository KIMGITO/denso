#!/bin/bash
# Website sign-up makes the customer at once (20261218002), so it appears in the app's Customers
# list without the customer coming back to the website. Local test build only.
#   C=supabase_db_isms-seedtest bash supabase/tests/website/signup_customer_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
U1=a6100000-0000-0000-0000-000000000000; U2=a6200000-0000-0000-0000-000000000000
U3=a6300000-0000-0000-0000-000000000000; U4=a6400000-0000-0000-0000-000000000000
UID_OF[web1]=$U1
signup(){ sql "insert into auth.users (id, email, aud, role, raw_user_meta_data) values ('$1','$2','authenticated','authenticated','$3'::jsonb)"; }
sql "update businesses set website_slug='mainshop' where id='$B1';
delete from customer_accounts where id in ('$U1','$U2','$U3','$U4'); delete from customers where email like '%@signup.test';
delete from public.users where auth_user_id in ('$U1','$U2','$U3','$U4'); delete from auth.users where id in ('$U1','$U2','$U3','$U4');" >/dev/null

echo "--- a website sign-up, before the email is confirmed"
ok "sign-up succeeds" "$(signup $U1 wanjiru@signup.test '{"account_type":"customer","shop_slug":"mainshop","name":"Wanjiru  Kamau","customer_phone":"0712 610 000","offers":true}')"
eq "the customer is in the shop's Customers list" "$(sql "select name||'|'||phone||'|'||email||'|'||description from customers where email='wanjiru@signup.test' and business_id='$B1' and deleted_at is null")" "Wanjiru Kamau|+254712610000|wanjiru@signup.test|Website account"
eq "with a website account linked to it" "$(sql "select count(*) from customer_accounts a join customers c on c.id=a.customer_id where a.id='$U1' and c.email='wanjiru@signup.test'")" "1"
eq "offers ticked at sign-up are saved" "$(sql "select notify_promotions from customers where email='wanjiru@signup.test'")" "t"
eq "staff see it through the app's own rules" "$(as owner "select count(*) from customers where email='wanjiru@signup.test'")" "1"
eq "the website's own call afterwards makes no second customer" "$(as web1 "select create_customer_account('mainshop', 'Wanjiru Kamau', '0712610000')" >/dev/null; sql "select count(*) from customers where email='wanjiru@signup.test'")" "1"

echo "--- problems never block the sign-up"
ok "a bad phone still signs up" "$(signup $U2 badphone@signup.test '{"account_type":"customer","shop_slug":"mainshop","name":"Kip","customer_phone":"12"}')"
eq "but makes no customer (the website asks again)" "$(sql "select count(*) from customer_accounts where id='$U2'")" "0"
ok "an unknown shop still signs up" "$(signup $U3 noshop@signup.test '{"account_type":"customer","shop_slug":"nosuchshop","name":"Amina","customer_phone":"0712630000"}')"
eq "and makes no customer" "$(sql "select count(*) from customer_accounts where id='$U3'")" "0"
ok "staff sign-up (no account type)" "$(signup $U4 staff@signup.test '{"name":"New Staff"}')"
eq "makes no customer" "$(sql "select count(*) from customers where email='staff@signup.test'")" "0"
eq "and still gets its users row" "$(sql "select count(*) from public.users where auth_user_id='$U4'")" "1"
has "the app can't call the trigger function" "$(as owner "select fn_signup_create_customer()")" "ERROR"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
