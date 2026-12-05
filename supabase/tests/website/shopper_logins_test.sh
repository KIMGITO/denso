#!/bin/bash
# 20261231003: one shopper login per company (Part C). Made-up .test names. Local test build only.
#   DB=partc_test bash supabase/tests/promotions/rebuild.sh
#   DB=partc_test bash supabase/tests/website/shopper_logins_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
M=b1000000-0000-0000-0000-000000000000
W=b2000000-0000-0000-0000-000000000000
T1=c1000000-0000-0000-0000-0000000000a1
T2=c2000000-0000-0000-0000-0000000000a2
U1=c1000000-0000-0000-0000-0000000000f1; U2=c1000000-0000-0000-0000-0000000000f2; U3=c1000000-0000-0000-0000-0000000000f3
svc(){ sql "SET role service_role; $1"; }

sql "update businesses set website_slug='acme' where id='$M'; update businesses set website_slug='acme-west' where id='$W';
insert into businesses (id, name, website_slug) values ('$T2','Other Co','other') on conflict do nothing;
SET session_replication_role = replica;
insert into auth.users (id, email, aud, role) values ('$U1','a@x.test','authenticated','authenticated'),('$U2','alias2@alias.test','authenticated','authenticated'),('$U3','alias3@alias.test','authenticated','authenticated') on conflict do nothing;
SET session_replication_role = origin;" >/dev/null

echo "--- the map"
has "a login is added for a company" "$(svc "select shopper_login_add('acme',' A@X.test ','$U1')")" ""
eq "found by shop key and email, any case or spaces" "$(svc "select shopper_login_find('acme','  a@X.TEST')")" "$U1"
eq "a branch key finds the same company" "$(svc "select shopper_login_find('acme-west','a@x.test')")" "$U1"
has "the same email twice at one company is refused" "$(svc "select shopper_login_add('acme','a@x.test','$U2')")" "duplicate key"
has "the same email at another company is allowed" "$(svc "select shopper_login_add('other','a@x.test','$U2')")" ""
eq "the other company has its own login" "$(svc "select shopper_login_find('other','a@x.test')")" "$U2"
eq "unknown email finds nothing" "$(svc "select shopper_login_find('acme','nobody@x.test')")" ""
eq "google sub is per company" "$(svc "select shopper_login_add('acme','g@x.test','$U3','sub-1'); select shopper_login_find_google('acme','sub-1')" | tail -1)" "$U3"
eq "google sub at another company finds nothing" "$(svc "select shopper_login_find_google('other','sub-1')")" ""

echo "--- no client access"
for who in anon authenticated; do
  has "$who cannot call find" "$(sql "SET role $who; select shopper_login_find('acme','a@x.test')")" "permission denied"
  has "$who cannot call add" "$(sql "SET role $who; select shopper_login_add('acme','z@x.test','$U1')")" "permission denied"
  has "$who cannot read the table" "$(sql "SET role $who; select * from shopper_logins")" "permission denied"
done

echo "--- sign-up trigger makes the account, customer and map row"
sql "delete from auth.users where id='c1000000-0000-0000-0000-0000000000f9'" >/dev/null
sql "insert into auth.users (id,email,aud,role,raw_user_meta_data) values ('c1000000-0000-0000-0000-0000000000f9','shopper-f9@alias.test','authenticated','authenticated',
 '{\"account_type\":\"customer\",\"shop_slug\":\"acme\",\"name\":\"Wanjiru\",\"customer_phone\":\"0712345678\",\"real_email\":\"New@X.test\"}')" >/dev/null
eq "map row made with the real email" "$(svc "select shopper_login_find('acme','new@x.test')")" "c1000000-0000-0000-0000-0000000000f9"
eq "account shows the real email" "$(sql "select email from customer_accounts where id='c1000000-0000-0000-0000-0000000000f9'")" "new@x.test"
eq "customer shows the real email" "$(sql "select c.email from customers c join customer_accounts a on a.customer_id=c.id where a.id='c1000000-0000-0000-0000-0000000000f9'")" "new@x.test"

echo "--- back-fill keeps existing accounts"
sql "delete from shopper_logins; insert into customer_accounts (id,business_id,customer_id,name,phone,email)
  select 'c1000000-0000-0000-0000-0000000000f1','$M',(select id from customers where business_id='$M' limit 1),'Old','0712000000','a@x.test'
  where not exists (select 1 from customer_accounts where id='c1000000-0000-0000-0000-0000000000f1');" >/dev/null
sql "$(sed -n '/^-- Existing shoppers keep/,$p' "$HERE/../../migrations/20261231003_shopper_logins.sql")" >/dev/null
eq "an existing account is mapped to its company" "$(svc "select shopper_login_find('acme','a@x.test')")" "$U1"
eq "staff are never mapped" "$(sql "select count(*) from shopper_logins s join public.users u on u.auth_user_id=s.auth_user_id join business_memberships m on m.user_id=u.id")" "0"
echo "PASS=$PASS FAIL=$FAIL"
