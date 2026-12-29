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
has "an empty cell is empty, not an error" "$(rfe owner products "$ROW" false)" '"table"'

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
