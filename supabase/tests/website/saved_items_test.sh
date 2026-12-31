#!/bin/bash
# Saved items and website product groups (20261231089): a signed-in shopper's saved list is kept
# per shop, only products on the website can be saved (in stock or not), at most 100, guests and
# other shops refused, the device list merges on sign-in, hidden products drop off the list and come
# back when shown again, the storefront carries group and option, and the table is closed to clients.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/saved_items_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[ann]=a5400000-0000-0000-0000-000000000000
UID_OF[guest]=a5500000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
P=d5400000-0000-0000-0000-000000000000
P2=d5500000-0000-0000-0000-000000000000
H=d5600000-0000-0000-0000-000000000000
Q=d5700000-0000-0000-0000-000000000000
N=d5800000-0000-0000-0000-000000000000
ANN=${UID_OF[ann]}

sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('$ANN','ann3@t.test','authenticated','authenticated') on conflict do nothing;
insert into auth.users (id, email, aud, role, raw_app_meta_data) values ('${UID_OF[guest]}','g3@t.test','authenticated','authenticated','{\"guest\":true}') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone, email) values ('$ANN','$B1','Ann Saves','0712540000','ann3@t.test') on conflict (id) do update set business_id = '$B1';
insert into customer_accounts (id, business_id, name, phone) values ('${UID_OF[guest]}','$B1','Guest','0712550000') on conflict do nothing;
insert into products (id, business_id, name, category, price, cost, stock, show_on_website) values
 ('$P','$B1','Fresh Milk 1 L','Dairy',120,90,10,true), ('$P2','$B1','Fresh Milk 500 ml','Dairy',65,50,0,true),
 ('$H','$B1','Hidden jam','Pantry',300,200,5,true), ('$Q','$B2','Branch bread','Bakery',60,40,5,true), ('$N','$B1','Old cake','Bakery',50,30,0,true)
  on conflict (id) do update set stock = EXCLUDED.stock, show_on_website = true, sold_to_customers = true, deleted_at = null,
     website_group = null, website_option = null;
delete from website_saved_items;" >/dev/null 2>&1

list(){ as ann "select my_saved_items()::text"; }

echo "--- saving"
ok "save" "$(as ann "select save_item('$P')")"
eq "listed" "$(list)" "{$P}"
ok "save again" "$(as ann "select save_item('$P')")"
eq "still one row" "$(sql "select count(*) from website_saved_items where account_id='$ANN'")" "1"
ok "sold-out product can be saved" "$(as ann "select save_item('$P2')")"
eq "newest first" "$(list)" "{$P2,$P}"
ok "unsave" "$(as ann "select unsave_item('$P2')")"
eq "gone" "$(list)" "{$P}"

echo "--- refusals"
has "guest refused" "$(as guest "select save_item('$P')")" "Sign in"
has "guest can't list" "$(as guest "select my_saved_items()")" "Sign in"
has "other shop refused" "$(as ann "select save_item('$Q')")" "isn't in this shop"
sql "update products set show_on_website=false where id='$H'" >/dev/null
has "hidden product refused" "$(as ann "select save_item('$H')")" "isn't on the website"
sql "update products set show_on_website=true where id='$H'; update products set sold_to_customers=false where id='$N'" >/dev/null
has "not sold to customers refused" "$(as ann "select save_item('$N')")" "isn't on the website"
sql "update products set sold_to_customers=true, show_on_website=true where id='$N'; update products set deleted_at=now() where id='$N'" >/dev/null
has "deleted product refused" "$(as ann "select save_item('$N')")" "isn't on the website"

echo "--- hidden after saving"
ok "save jam" "$(as ann "select save_item('$H')")"
sql "update products set show_on_website=false where id='$H'" >/dev/null
eq "hidden drops off" "$(list)" "{$P}"
sql "update products set show_on_website=true where id='$H'" >/dev/null
eq "shown again comes back" "$(list)" "{$H,$P}"
ok "unsave jam" "$(as ann "select unsave_item('$H')")"

echo "--- branches"
sql "update customer_accounts set business_id='$B2' where id='$ANN'" >/dev/null
eq "other branch: empty" "$(list)" "{}"
ok "save there" "$(as ann "select save_item('$Q')")"
eq "that branch's list" "$(list)" "{$Q}"
sql "update customer_accounts set business_id='$B1' where id='$ANN'" >/dev/null
eq "back: first list" "$(list)" "{$P}"

echo "--- merge on sign-in"
sql "delete from website_saved_items where account_id='$ANN'" >/dev/null
ok "save P" "$(as ann "select save_item('$P')")"
sql "update products set show_on_website=false where id='$H'" >/dev/null
eq "merge skips bad ids, keeps new first" "$(as ann "select merge_saved_items(array['$P','$Q','$H','$P2']::uuid[])::text")" "{$P2,$P}"
sql "update products set show_on_website=true where id='$H'" >/dev/null
eq "merge of nothing" "$(as ann "select merge_saved_items(array[]::uuid[])::text")" "{$P2,$P}"
eq "merge of null" "$(as ann "select merge_saved_items(null)::text")" "{$P2,$P}"

echo "--- limit of 100"
sql "delete from website_saved_items where account_id='$ANN';
insert into products (id, business_id, name, category, price, cost, stock, show_on_website)
  select ('d59' || lpad(g::text, 5, '0') || '-0000-0000-0000-000000000000')::uuid, '$B1', 'Filler ' || g, 'Filler', 10, 5, 1, true
  from generate_series(1, 100) g on conflict (id) do nothing;
insert into website_saved_items (account_id, business_id, product_id)
  select '$ANN', '$B1', ('d59' || lpad(g::text, 5, '0') || '-0000-0000-0000-000000000000')::uuid from generate_series(1, 100) g;" >/dev/null
has "101st refused" "$(as ann "select save_item('$P')")" "up to 100"
eq "merge stops at 100" "$(as ann "select cardinality(merge_saved_items(array['$P']::uuid[]))")" "100"
eq "and did not add" "$(sql "select count(*) from website_saved_items where account_id='$ANN' and product_id='$P'")" "0"
sql "delete from website_saved_items where account_id='$ANN'; delete from products where category='Filler'" >/dev/null

echo "--- product groups"
sql "update products set website_group='  Fresh Milk ', website_option=' 1 L' where id='$P'" >/dev/null
eq "group trimmed" "$(sql "select website_group || '|' || website_option from products where id='$P'")" "Fresh Milk|1 L"
sql "update products set website_group='', website_option='  ' where id='$P2'" >/dev/null
eq "empty is null" "$(sql "select website_group is null and website_option is null from products where id='$P2'")" "t"
has "61 characters refused" "$(sql "update products set website_group=repeat('x', 61) where id='$P2'")" "ERROR"
ok "60 characters fine" "$(sql "update products set website_group=repeat('x', 60) where id='$P2'")"
sql "update products set website_group=null where id='$P2'" >/dev/null
eq "storefront group" "$(sql "select e->>'group' from jsonb_array_elements(fn_public_storefront_data('mainshop')->'products') e where e->>'id'='$P'")" "Fresh Milk"
eq "storefront option" "$(sql "select e->>'option' from jsonb_array_elements(fn_public_storefront_data('mainshop')->'products') e where e->>'id'='$P'")" "1 L"
eq "ungrouped: null" "$(sql "select (e->'group') = 'null'::jsonb from jsonb_array_elements(fn_public_storefront_data('mainshop')->'products') e where e->>'id'='$P2'")" "t"
sql "update products set website_group=null, website_option=null where id='$P'" >/dev/null

echo "--- closed to clients"
has "no direct read" "$(as ann "select * from website_saved_items")" "permission denied"
has "no direct write" "$(as ann "insert into website_saved_items (account_id, business_id, product_id) values ('$ANN','$B1','$P')")" "permission denied"
has "anon can't call" "$(sql "set role anon; select my_saved_items()")" "permission denied"
eq "plan check trigger" "$(sql "select count(*) from pg_trigger where tgrelid='public.website_saved_items'::regclass and tgname='trg_zz_plan_read_only'")" "1"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
