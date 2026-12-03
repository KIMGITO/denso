#!/bin/bash
# One login at several shops (20261225001 + 20261225002): a shop A customer on shop B's website is
# told they are not a customer there (never shown shop A's account), can't order into shop A from
# shop B, joins shop B only by pressing Join (a NEW customer record, nothing copied), and each
# shop's staff still see only their own record. Also: campaign page addresses are fixed once
# published, and two shops may use the same address.
#   C=supabase_db_isms-seedtest bash supabase/tests/marketing/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/marketing/marketing_test.sh   (optional, run it first)
#   C=supabase_db_isms-seedtest bash supabase/tests/website/shop_access_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
export DB=${DB:-mkt_test}
source "$HERE/../promotions/lib.sh"
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
UID_OF[shopper]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
B3=b3000000-0000-0000-0000-000000000000
P1=d1000000-0000-0000-0000-000000000000
first(){ grep -v '^WARNING' <<<"$1" | head -n1; }

sql "SET session_replication_role = replica;
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated'),
  ('${UID_OF[shopper]}','shopper@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = origin;
insert into public.users (id, auth_user_id, name, email) select '00000000-0000-0000-0000-0000000000a8','${UID_OF[stranger]}','Stranger','stranger@t.test'
  where not exists (select 1 from public.users where auth_user_id='${UID_OF[stranger]}');
insert into businesses (id, name) select '$B3', 'Other Company' where not exists (select 1 from businesses where id='$B3');
insert into business_memberships (business_id, user_id, role, status) select '$B3', id, 'Owner', 'Active' from public.users where auth_user_id='${UID_OF[stranger]}' on conflict do nothing;
update businesses set website_slug='mainshop' where id='$B1'; update businesses set website_slug='branchtwo' where id='$B2'; update businesses set website_slug='othershop' where id='$B3';
delete from customer_account_stores where account_id='${UID_OF[shopper]}';
delete from customer_accounts where id='${UID_OF[shopper]}';
delete from customers where business_id='$B3' and name='Shopper';
insert into customers (id, business_id, name, phone) values ('c9000000-0000-0000-0000-000000000000', '$B1', 'Shopper', '0711999999') on conflict (id) do nothing;
insert into customer_accounts (id, business_id, customer_id, name, phone) values ('${UID_OF[shopper]}', '$B1', 'c9000000-0000-0000-0000-000000000000', 'Shopper', '0711999999');
delete from marketing_campaigns where landing_slug = 'xmas';" >/dev/null
# Shop B: its own company (made by the business trigger) with an open plan for this test.
T3=$(sql "select tenant_id from businesses where id='$B3'")
ADDED_PLAN=$(sql "select not exists (select 1 from tenant_subscriptions where tenant_id='$T3')")
sql "insert into tenant_subscriptions select (jsonb_populate_record(null::tenant_subscriptions, to_jsonb(s) || jsonb_build_object('tenant_id','$T3'))).*
  from tenant_subscriptions s where s.tenant_id = (select tenant_id from businesses where id='$B1') on conflict do nothing" >/dev/null
OLD_STATUS=$(sql "select status from tenant_subscriptions where tenant_id='$T3'")

echo "--- which shop the account is at"
has "at its own shop: here" "$(as shopper "select my_shop_access('mainshop')")" '"state": "here"'
has "a branch of the same owner: branch" "$(as shopper "select my_shop_access('branchtwo')")" '"state": "branch"'
has "another company: other" "$(as shopper "select my_shop_access('othershop')")" '"state": "other"'
has "names only the customer's own shop" "$(as shopper "select my_shop_access('othershop')")" '"homeShop": "Main"'
has "visitors can't ask" "$(sql "SET role anon; select my_shop_access('mainshop')")" "permission denied"

echo "--- shop B can't use shop A's account"
has "switching to another company is refused" "$(as shopper "select switch_my_store('othershop')")" "Join this shop first"
has "ordering at another company is refused" "$(as shopper "select place_online_order_at('othershop', '[{\"productId\":\"$P1\",\"quantity\":1}]', 'pickup', '', '')")" "Join this shop first"
eq "account stays at shop A" "$(sql "select business_id from customer_accounts where id='${UID_OF[shopper]}'")" "$B1"
eq "shop B got no customer" "$(sql "select count(*) from customers where business_id='$B3' and name='Shopper'")" "0"

echo "--- joining shop B"
eq "join returns the shop" "$(first "$(as shopper "select join_shop('othershop')")")" "othershop"
eq "account is now at shop B" "$(sql "select business_id from customer_accounts where id='${UID_OF[shopper]}'")" "$B3"
eq "shop B has its own new customer" "$(sql "select count(*) from customers where business_id='$B3' and name='Shopper'")" "1"
eq "shop A's customer is untouched" "$(sql "select business_id||'|'||coalesce(deleted_at::text,'') from customers where id='c9000000-0000-0000-0000-000000000000'")" "$B1|"
eq "not the same customer record" "$(sql "select customer_id <> 'c9000000-0000-0000-0000-000000000000' from customer_accounts where id='${UID_OF[shopper]}'")" "t"
eq "joining twice adds nothing" "$(first "$(as shopper "select join_shop('othershop'); select count(*) from customers where business_id='$B3' and name='Shopper'")" | tail -1)" "othershop"
eq "still one customer at shop B" "$(sql "select count(*) from customers where business_id='$B3' and name='Shopper'")" "1"
has "shop A now counts as joined" "$(as shopper "select my_shop_access('mainshop')")" '"state": "joined"'
eq "back to shop A" "$(first "$(as shopper "select switch_my_store('mainshop')")")" "mainshop"
eq "shop A's record again" "$(sql "select customer_id from customer_accounts where id='${UID_OF[shopper]}'")" "c9000000-0000-0000-0000-000000000000"
eq "my shops lists both" "$(as shopper "select jsonb_array_length(my_shops())")" "2"

echo "--- each shop's staff see only their own record"
eq "shop B's owner can't see shop A's customer" "$(as stranger "select count(*) from customers where id='c9000000-0000-0000-0000-000000000000'")" "0"
eq "shop A's owner can't see shop B's customer" "$(as owner "select count(*) from customers where business_id='$B3'")" "0"

echo "--- shop closed online: can't join"
sql "update tenant_subscriptions set status = 'suspended' where tenant_id = '$T3'; delete from customer_account_stores where account_id='${UID_OF[shopper]}' and business_id='$B3'" >/dev/null
has "a closed shop refuses" "$(as shopper "select join_shop('othershop')")" "not taking new customers"
sql "update tenant_subscriptions set status = '$OLD_STATUS' where tenant_id = '$T3'" >/dev/null

echo "--- campaign page addresses"
sql "insert into marketing_campaigns (business_id, name, landing_slug, starts_at) values ('$B1', 'Xmas A', 'xmas', now()), ('$B3', 'Xmas B', 'xmas', now())" >/dev/null
eq "two shops may use the same address" "$(sql "select count(*) from marketing_campaigns where landing_slug='xmas'")" "2"
ok "a draft's address can change" "$(sql "update marketing_campaigns set landing_slug='xmas-2' where business_id='$B1' and name='Xmas A'")"
sql "update marketing_campaigns set published_at = now() where business_id='$B1' and name='Xmas A'" >/dev/null
has "a published address can't change" "$(sql "update marketing_campaigns set landing_slug='xmas-3' where business_id='$B1' and name='Xmas A'")" "can't change"
ok "other fields still change" "$(sql "update marketing_campaigns set name='Xmas A2' where business_id='$B1' and name='Xmas A'")"
has "an address is unique within a shop" "$(sql "insert into marketing_campaigns (business_id, name, landing_slug, starts_at) values ('$B3', 'Again', 'xmas', now())")" "duplicate key"
sql "delete from marketing_campaigns where landing_slug like 'xmas%'" >/dev/null

# Leave the shared test database as the other suites expect it.
sql "delete from customer_account_stores where account_id='${UID_OF[shopper]}';
update customer_accounts set business_id='$B1', customer_id=null where id='${UID_OF[shopper]}';
delete from customers where business_id='$B3' and name='Shopper';
delete from tenant_subscriptions where tenant_id='$T3' and $ADDED_PLAN;
update businesses set website_slug='mainshop' where id='$B1'; update businesses set website_slug=null where id='$B2'; update businesses set website_slug='othershop' where id='$B3';" >/dev/null

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
