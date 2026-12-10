#!/bin/bash
# 20261231028: undo a change from the history, bring back a removed record; money and stock never.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/records/bring_back_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
P1=d1000000-0000-0000-0000-000000000000
C2=c2000000-0000-0000-0000-000000000000
last(){ sql "select id from audit_logs where table_name='$1' and record_id='$2' order by timestamp desc, created_at desc limit 1"; }

echo "--- undo a product change"
PRICE=$(sql "select price from products where id='$P1'"); NAME=$(sql "select name from products where id='$P1'")
as owner "update products set price = 150, name = 'Milk 1 litre' where id = '$P1'" >/dev/null
A=$(last products $P1)
has "preview names the fields" "$(as owner "select undo_audit_preview('$A')")" '"price"'
has "a cashier can't undo" "$(as cash "select undo_audit_change('$A')")" "can't edit this kind"
ok "the owner undoes it" "$(as owner "select undo_audit_change('$A')")"
eq "price back" "$(sql "select price from products where id='$P1'")" "$PRICE"
eq "name back" "$(sql "select name from products where id='$P1'")" "$NAME"
has "the undo is itself logged" "$(sql "select details->>'undo_of' from audit_logs where table_name='products' and record_id='$P1' order by timestamp desc limit 1")" "$A"
STOCK=$(sql "select stock from products where id='$P1'")
sql "select set_config('x','1',false)" >/dev/null

echo "--- customers are now in the history"
as owner "update customers set phone = '0799000000' where id = '$C2'" >/dev/null
A2=$(last customers $C2)
ok "logged" "$A2"
ok "undo" "$(as owner "select undo_audit_change('$A2')")"
has "phone back" "$(sql "select phone from customers where id='$C2'")" "711000002"

echo "--- bring back a record removed for good"
sql "insert into product_categories (id, business_id, name) values ('aa000000-0000-0000-0000-000000000001', '$B1', 'Snacks') on conflict do nothing" >/dev/null 2>&1
if [ "$(sql "select count(*) from product_categories where id='aa000000-0000-0000-0000-000000000001'")" = "1" ]; then
  as owner "delete from product_categories where id='aa000000-0000-0000-0000-000000000001'" >/dev/null
  sql "delete from product_categories where id='aa000000-0000-0000-0000-000000000001'" >/dev/null
  A3=$(last product_categories aa000000-0000-0000-0000-000000000001)
  has "last version kept" "$(sql "select details->'before'->>'name' from audit_logs where id='$A3'")" "Snacks"
  ok "brought back" "$(as owner "select undo_audit_change('$A3')")"
  eq "it's back" "$(sql "select name from product_categories where id='aa000000-0000-0000-0000-000000000001'")" "Snacks"
  has "twice is refused" "$(as owner "select undo_audit_change('$A3')")" "already back"
fi

echo "--- never money or stock"
TX=$(sql "select id from transactions where business_id='$B1' limit 1")
sql "insert into audit_logs (business_id, action, table_name, record_id, details) values ('$B1','UPDATE','transactions','$TX','{\"changes\":{\"final_total\":{\"from\":50,\"to\":100}}}')" >/dev/null
A4=$(last transactions $TX)
has "a sale can't be undone" "$(as owner "select undo_audit_change('$A4')")" "Remove the record and record it again"
has "preview says so" "$(as owner "select undo_audit_preview('$A4')->>'why'")" "Remove the record"
sql "insert into audit_logs (business_id, action, table_name, record_id, details) values ('$B1','UPDATE','products','$P1','{\"changes\":{\"stock\":{\"from\":1,\"to\":5}}}')" >/dev/null
A5=$(last products $P1)
has "stock alone can't be put back" "$(as owner "select undo_audit_change('$A5')")" "Nothing in this change"
eq "stock untouched" "$(sql "select stock from products where id='$P1'")" "$STOCK"

echo "--- one company's rows from a backup (the restore tool's merge)"
T1=$(sql "select tenant_id from businesses where id='$B1'")
OUT=$(sql "create temp table restore_in (like public.products including defaults);
  insert into restore_in select * from products where business_id = '$B1';
  update restore_in set price = 999 where id = '$P1';
  insert into restore_in (id, business_id, name, category, price, cost, stock) values ('d1000000-0000-0000-0000-0000000000ff', '$B1', 'Gone soap', 'Home', 80, 50, 7);
  insert into restore_in (id, business_id, name, category, price, cost, stock) values ('d9000000-0000-0000-0000-0000000000ff', 'b9000000-0000-0000-0000-000000000000', 'Other co', 'X', 1, 1, 1);
  select backup_restore_company_merge('products', '$T1', false)::text;
  select backup_restore_company_merge('products', '$T1', true)::text;")
has "dry run counts the missing one" "$OUT" '"missing": 1'
has "and the changed one" "$OUT" '"changed": 1'
has "applied" "$OUT" '"inserted": 1'
eq "price put back from the backup" "$(sql "select price from products where id='$P1'")" "999.00"
eq "the removed product is back" "$(sql "select name from products where id='d1000000-0000-0000-0000-0000000000ff'")" "Gone soap"
eq "its stock is not taken from the backup" "$(sql "select stock from products where id='d1000000-0000-0000-0000-0000000000ff'")" "0.0"
eq "another company's row is never touched" "$(sql "select count(*) from products where id='d9000000-0000-0000-0000-0000000000ff'")" "0"
has "sales are refused" "$(sql "create temp table restore_in (like public.transactions); select backup_restore_company_merge('transactions', '$T1', true)")" "not restored this way"
has "a user can't call it" "$(as owner "select backup_restore_company_merge('products', '$T1', true)")" "permission denied"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
