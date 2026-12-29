#!/bin/bash
# 20261231079: an owner brings back records from a full export ZIP (Settings > Export data).
# Only the kinds people edit, only their own branches, only the columns the file carries.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/records/restore_from_export_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
P1=d1000000-0000-0000-0000-000000000000
NEW=d1000000-0000-0000-0000-0000000000ee
B9=b9000000-0000-0000-0000-000000000000
rfe(){ as "$1" "select restore_from_export('$B1', '$2', '$3'::jsonb, $4)::text"; }

echo "--- who and what"
has "a cashier can't" "$(rfe cash products '[]' false)" "does not allow"
has "sales are refused" "$(rfe owner transactions '[]' false)" "not restored this way"
has "not a list" "$(rfe owner products '{"id":1}' false)" "list"
has "only for the server" "$(as owner "select backup_restore_company_merge('products', gen_random_uuid(), false)")" "permission denied"

echo "--- a changed product"
PRICE=$(sql "select price from products where id='$P1'"); STOCK=$(sql "select stock from products where id='$P1'"); COST=$(sql "select cost from products where id='$P1'")
AUD=$(sql "select count(*) from audit_logs where table_name='products' and record_id='$P1'")
ROW="[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"name\":\"Soap\",\"price\":\"999\"}]"
has "preview counts it" "$(rfe owner products "$ROW" false)" '"changed": 1'
eq "preview writes nothing" "$(sql "select price from products where id='$P1'")" "$PRICE"
has "applied" "$(rfe owner products "$ROW" true)" '"updated": 1'
eq "price put back" "$(sql "select price from products where id='$P1'")" "999.00"
eq "stock untouched" "$(sql "select stock from products where id='$P1'")" "$STOCK"
eq "a column not in the file is left as it is" "$(sql "select cost from products where id='$P1'")" "$COST"
eq "in the Audit Log" "$(sql "select count(*) - $AUD from audit_logs where table_name='products' and record_id='$P1'")" "1"

echo "--- a removed product"
ROW="[{\"id\":\"$NEW\",\"business_id\":\"$B1\",\"name\":\"Gone soap\",\"category\":\"Home\",\"price\":\"80\",\"stock\":\"7\",\"perishable\":\"TRUE\"}]"
has "added back" "$(rfe owner products "$ROW" true)" '"inserted": 1'
eq "it is back" "$(sql "select name from products where id='$NEW'")" "Gone soap"
eq "TRUE read as yes" "$(sql "select perishable from products where id='$NEW'")" "t"
eq "its stock is not taken from the file" "$(sql "select stock from products where id='$NEW'")" "0.0"
OUT=$(rfe owner products "$ROW" false)
has "again: nothing missing" "$OUT" '"missing": 0'
has "again: nothing changed" "$OUT" '"changed": 0'

echo "--- rows the person may not bring back"
T9=$(sql "insert into tenants (name) values ('Other co') returning id")
sql "insert into businesses (id, name, tenant_id) values ('$B9', 'Other co', '$T9')" >/dev/null
ROW="[{\"id\":\"d9000000-0000-0000-0000-0000000000ee\",\"business_id\":\"$B9\",\"name\":\"Theirs\",\"category\":\"X\",\"price\":\"1\"}]"
has "another company's row is skipped" "$(rfe owner products "$ROW" true)" '"other_branch": 1'
eq "and never written" "$(sql "select count(*) from products where id='d9000000-0000-0000-0000-0000000000ee'")" "0"

echo "--- old or edited files"
ROW="[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"old_column\":\"x\",\"price\":\"999\"}]"
has "an unknown column is named" "$(rfe owner products "$ROW" false)" 'old_column'
ROW="[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"price\":\"abc\"}]"
has "a bad value says which" "$(rfe owner products "$ROW" false)" "price has a value that can't be read"
ROW="[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"price\":\"\"}]"
has "an empty required price is found at Check" "$(rfe owner products "$ROW" false)" 'column "price"'

echo "--- another company's records can't be read by guessing (review C1)"
THEIRS=d9000000-0000-0000-0000-0000000000aa; SUP9=e9000000-0000-0000-0000-0000000000aa
sql "SET session_replication_role = replica;
  insert into products (id, business_id, name, category, price, cost) values ('$THEIRS', '$B9', 'Their soap', 'X', 50, 33);
  insert into suppliers (id, business_id, name, phone, product_supplied) values ('$SUP9', '$B9', 'Their supplier', '0700000099', 'Milk');" >/dev/null
RIGHT=$(rfe owner products "[{\"id\":\"$THEIRS\",\"business_id\":\"$B1\",\"cost\":\"33\"}]" false)
WRONG=$(rfe owner products "[{\"id\":\"$THEIRS\",\"business_id\":\"$B1\",\"cost\":\"34\"}]" false)
eq "a right and a wrong guess look the same" "$RIGHT" "$WRONG"
has "their record counts as not this branch" "$RIGHT" '"other_branch": 1'
has "nothing changed" "$RIGHT" '"changed": 0'
rfe owner products "[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"preferred_supplier_id\":\"$SUP9\"}]" true >/dev/null
eq "a link to their supplier is emptied" "$(sql "select coalesce(preferred_supplier_id::text,'empty') from products where id='$P1'")" "empty"

echo "--- customer rules the guards keep (review I1, I2)"
C1=c1000000-0000-0000-0000-000000000000; C2=c2000000-0000-0000-0000-000000000000; C3=c3000000-0000-0000-0000-000000000000
ACC=$(sql "select account_number from customers where id='$C1'")
rfe owner customers "[{\"id\":\"$C1\",\"business_id\":\"$B1\",\"merged_into_id\":\"$C3\",\"account_number\":\"X-1\",\"deleted_at\":\"2026-01-01T00:00:00Z\"}]" true >/dev/null
eq "never merged from a file" "$(sql "select coalesce(merged_into_id::text,'none') from customers where id='$C1'")" "none"
eq "account number kept" "$(sql "select account_number from customers where id='$C1'")" "$ACC"
eq "a file can't remove a customer" "$(sql "select deleted_at is null from customers where id='$C1'")" "t"
sql "update customers set erased_at = now(), name = 'Erased customer' where id = '$C2'" >/dev/null
OUT=$(rfe owner customers "[{\"id\":\"$C2\",\"business_id\":\"$B1\",\"name\":\"Bob New\",\"erased_at\":\"\"}]" true)
has "an erased customer is skipped" "$OUT" '"erased": 1'
eq "and stays erased" "$(sql "select name, erased_at is not null from customers where id='$C2'")" "Erased Customer|t"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B1','Manager','export.data',true),('$B1','Manager','customers.update',true),('$B1','Manager','loyalty.adjust',false)
  on conflict (business_id, role, permission) do update set granted = excluded.granted" >/dev/null
as mgr "select restore_from_export('$B1','customers','[{\"id\":\"$C3\",\"business_id\":\"$B1\",\"tier\":\"Gold\"}]'::jsonb, true)" >/dev/null
eq "no tier change without loyalty.adjust" "$(sql "select tier from customers where id='$C3'")" "Bronze"
sql "delete from role_permissions where business_id='$B1' and role='Manager'" >/dev/null

echo "--- Check finds what Bring back would refuse (review I3)"
S1=$(sql "insert into suppliers (business_id, name, phone, product_supplied) values ('$B1', 'Blank supplier', '0700000098', '') returning id")
has "an empty text cell matches an empty value" "$(rfe owner suppliers "[{\"id\":\"$S1\",\"business_id\":\"$B1\",\"name\":\"Blank supplier\",\"product_supplied\":\"\"}]" false)" '"changed": 0'
has "the same record twice is refused" "$(rfe owner products "[{\"id\":\"$P1\",\"business_id\":\"$B1\"},{\"id\":\"$P1\",\"business_id\":\"$B1\"}]" false)" "twice"
has "a record without its id is refused" "$(rfe owner products "[{\"business_id\":\"$B1\",\"name\":\"No id\"}]" false)" "id and business_id"
sql "update products set sku = 'SOAP-1' where id = '$P1'" >/dev/null
has "Check finds a code already in use" "$(rfe owner products "[{\"id\":\"d1000000-0000-0000-0000-0000000000dd\",\"business_id\":\"$B1\",\"name\":\"Copy\",\"category\":\"Home\",\"price\":\"1\",\"sku\":\"SOAP-1\"}]" false)" "clashes"
eq "and Check wrote nothing" "$(sql "select count(*) from products where id='d1000000-0000-0000-0000-0000000000dd'")" "0"

echo "--- a file Excel has changed (review I4)"
has "a phone turned into 2.5E+11 is refused" "$(rfe owner customers "[{\"id\":\"$C3\",\"business_id\":\"$B1\",\"phone\":\"2.54711E+11\"}]" false)" "Excel"
has "a date not written as 2026-01-31 is refused" "$(rfe owner customers "[{\"id\":\"$C3\",\"business_id\":\"$B1\",\"join_date\":\"12/01/2026\"}]" false)" "join_date"
has "Check says which columns change" "$(rfe owner products "[{\"id\":\"$P1\",\"business_id\":\"$B1\",\"price\":\"5\"}]" false)" '"changed_columns": {"price": 1}'

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
