#!/bin/bash
# 20261231001: one website address per company (Part B). Made-up .test names. Local test build only.
#   DB=partb_test bash supabase/tests/promotions/rebuild.sh
#   DB=partb_test bash supabase/tests/website/company_website_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
M=b1000000-0000-0000-0000-000000000000   # main branch
W=b2000000-0000-0000-0000-000000000000   # branch
anon(){ sql "SET role anon; $1"; }
res(){ anon "select resolve_website_host('$1')$2"; }
MIG="$HERE/../../migrations/20261231001_company_website.sql"

sql "
delete from website_domains;
update platform_settings set platform_domain='denso.test', legacy_platform_domains='{}', directory_enabled=true where id;
update businesses set website_slug='acme', website_prefer_subdomain=false where id='$M';
update businesses set website_slug='acme-west', website_prefer_subdomain=false where id='$W';
update tenant_subscriptions set plan_code='pro_plus', status='active' where tenant_id in (select tenant_id from businesses where id='$M');
insert into website_settings (business_id, seo, delivery_enabled) values ('$M','{\"listInDirectory\":true}',true),('$W','{\"listInDirectory\":true}',true)
  on conflict (business_id) do update set seo=excluded.seo, delivery_enabled=true;" >/dev/null

echo "--- branch addresses go to the company, with the branch picked"
eq "a branch's address redirects to the company home with its key" "$(res acme-west.denso.test)" '{"host": "acme.denso.test", "kind": "redirect", "store": "acme-west"}'
eq "the main address serves the shop" "$(res acme.denso.test "->>'slug'")" "acme"
sql "insert into website_domains (business_id, hostname, status) values ('$M','shop.acme.test','active')" >/dev/null
eq "the company home is the main branch's own domain" "$(res acme-west.denso.test)" '{"host": "shop.acme.test", "kind": "redirect", "store": "acme-west"}'
eq "the own domain serves the shop" "$(res shop.acme.test "->>'slug'")" "acme"
eq "the main subdomain forwards without a store" "$(res acme.denso.test)" '{"host": "shop.acme.test", "kind": "redirect"}'

echo "--- only the main branch holds addresses"
has "a branch can't take a domain row" "$(sql "insert into website_domains (business_id, hostname) values ('$W','west.acme.test')")" "Only the main branch holds"
has "website_domain_start refuses a branch" "$(as owner "select website_domain_start('$W','west.acme.test')")" "Only the main branch holds"
has "website_domain_set_primary refuses a branch" "$(as owner "select website_domain_set_primary('$W', null)")" "Only the main branch holds"

echo "--- an old branch address still lands on the company"
sql "update businesses set website_slug='acme-w2' where id='$W'" >/dev/null
eq "the old key redirects with the new key" "$(res acme-west.denso.test)" '{"host": "shop.acme.test", "kind": "redirect", "store": "acme-w2"}'

echo "--- the main branch's shop is off, a branch's is on"
sql "update businesses set website_slug=null where id='$M'" >/dev/null
eq "the company address serves the open branch" "$(res shop.acme.test "->>'slug'")" "acme-w2"
sql "update businesses set website_slug=null where id='$W'" >/dev/null
eq "no branch with a website name: closed" "$(res shop.acme.test "->>'kind'")" "closed"
sql "update businesses set website_slug='acme' where id='$M'; update businesses set website_slug='acme-west' where id='$W'" >/dev/null

echo "--- back-fill moves a branch's domain to the main branch"
sql "ALTER TABLE website_domains DISABLE TRIGGER trg_website_domain_rules; insert into website_domains (business_id, hostname, status, is_primary) values ('$W','old.acme.test','active',true); ALTER TABLE website_domains ENABLE TRIGGER trg_website_domain_rules;" >/dev/null
sql "$(cat "$MIG")" >/dev/null 2>&1
eq "the domain is on the main branch, not primary" "$(sql "select business_id::text||is_primary::text from website_domains where hostname='old.acme.test'")" "${M}false"

echo "--- the branch picker and directory"
eq "two stores, one main" "$(anon "select jsonb_array_length(get_public_storefront('acme')->'stores')||'/'||(select count(*) from jsonb_array_elements(get_public_storefront('acme')->'stores') s where (s->>'isMain')::boolean)")" "2/1"
eq "the branch's storefront lists the same two" "$(anon "select jsonb_array_length(get_public_storefront('acme-west')->'stores')")" "2"
eq "the company is listed once in the directory" "$(anon "select jsonb_array_length(get_public_directory())")" "1"

echo "--- the app card"
eq "branch: not main, points at the company home" "$(as owner "select (website_address_info('$W')->>'is_main')||','||(website_address_info('$W')->>'company_home')||','||(website_address_info('$W')->>'store_key')")" "false,shop.acme.test,acme-west"
eq "main: is main" "$(as owner "select website_address_info('$M')->>'is_main'")" "true"

echo "--- points per branch plus a total"
UID_OF[shopper]=a9000000-0000-0000-0000-000000000000
CM=c9100000-0000-0000-0000-000000000000; CW=c9200000-0000-0000-0000-000000000000; CX=c9300000-0000-0000-0000-000000000000
sql "SET session_replication_role = replica;
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[shopper]}','shopper@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
SET session_replication_role = origin;
delete from customer_account_stores where account_id='${UID_OF[shopper]}'; delete from customer_accounts where id='${UID_OF[shopper]}';
delete from customers where id in ('$CM','$CW','$CX');
insert into customers (id, business_id, name, phone, loyalty_points) values ('$CM','$M','Shopper','0711999999',100),('$CW','$W','Shopper','0711999999',40);
insert into customer_accounts (id, business_id, customer_id, name, phone) values ('${UID_OF[shopper]}','$W','$CW','Shopper','0711999999');
insert into customer_account_stores (account_id, business_id, customer_id) values ('${UID_OF[shopper]}','$M','$CM');" >/dev/null
R=$(as shopper "select get_my_rewards()")
eq "points are this branch's" "$(jq -r .points <<<"$R" 2>/dev/null || echo "$R")" "40"
eq "total adds the branches" "$(jq -r .totalPoints <<<"$R")" "140"
eq "two branches, only the current one flagged" "$(jq -r '[.branches[] | select(.current)] | length' <<<"$R")/$(jq -r '.branches | length' <<<"$R")" "1/2"
eq "the current one is the branch" "$(jq -r '.branches[] | select(.current) | .points' <<<"$R")" "40"
echo "--- delivery places only from the picked branch"
ZM=d9100000-0000-0000-0000-000000000000; ZW=d9200000-0000-0000-0000-000000000000
sql "delete from delivery_zones where id in ('$ZM','$ZW');
insert into delivery_zones (id, business_id, name, fee) values ('$ZM','$M','Main Town',100),('$ZW','$W','West Town',150);
update customer_accounts set business_id='$M', customer_id='$CM', delivery_zone_id='$ZM' where id='${UID_OF[shopper]}';
delete from customer_account_stores where account_id='${UID_OF[shopper]}' and business_id='$W';" >/dev/null
as shopper "select switch_my_store('acme-west')" >/dev/null
eq "after switching, the saved area is not the other branch's" "$(sql "select coalesce(delivery_zone_id::text,'none') from customer_accounts where id='${UID_OF[shopper]}'")" "none"
eq "the branch's list is exactly its own active zones" "$(anon "select string_agg(z->>'name', ',') from jsonb_array_elements(get_public_storefront('acme-west')->'deliveryZones') z")" "West Town"
eq "the main branch's list is its own" "$(anon "select string_agg(z->>'name', ',') from jsonb_array_elements(get_public_storefront('acme')->'deliveryZones') z")" "Main Town"
sql "insert into products (id, business_id, name, price, stock_quantity) values ('d9300000-0000-0000-0000-000000000000','$W','Tea',50,10) on conflict (id) do nothing" >/dev/null
has "another branch's area can't be used for an order" "$(as shopper "select place_online_order_at('acme-west', '[{\"productId\":\"d9300000-0000-0000-0000-000000000000\",\"quantity\":1}]'::jsonb, 'delivery', 'Somewhere 1', '', '$ZM'::uuid, 0, null)")" "choose your delivery area"
has "a saved area from another branch is refused by the database" "$(sql "update customer_accounts set delivery_zone_id='$ZM' where id='${UID_OF[shopper]}'; select coalesce(delivery_zone_id::text,'none') from customer_accounts where id='${UID_OF[shopper]}'")" "none"
has "the same on the per-branch saved area" "$(sql "update customer_account_stores set delivery_zone_id='$ZW' where account_id='${UID_OF[shopper]}' and business_id='$M'; select coalesce(delivery_zone_id::text,'none') from customer_account_stores where account_id='${UID_OF[shopper]}' and business_id='$M'")" "none"
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
