#!/bin/bash
# 20261231041: the Audit Log holds what people changed, in words: no heartbeats, no PINs, no sale side effects;
# expenses and role permissions are in it.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/records/audit_log_clear_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
CARL=e2000000-0000-0000-0000-000000000000
BOB=c2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000
n(){ sql "select count(*) from audit_logs where business_id='$B1' and $1"; }
last(){ sql "select $2 from audit_logs where business_id='$B1' and table_name='$1' order by timestamp desc, created_at desc limit 1"; }

echo "--- being online or clocked in is not a change"
N=$(n "table_name='employees'")
as cash "select touch_my_presence('$B1')" >/dev/null
ok "the beat still lands" "$(sql "select 1/(count(*))::int from employees where id='$CARL' and last_seen_at is not null")"
sql "update employees set active_shift_id = null, last_seen_at = now() where id='$CARL'" >/dev/null
eq "nothing logged" "$(n "table_name='employees'")" "$N"

echo "--- staff details, PIN and role"
sql "update employees set job_title='Head cashier', last_seen_at = now() where id='$CARL'" >/dev/null
eq "a real change is logged, without the beat" "$(last employees "(select string_agg(k,',') from jsonb_object_keys(details->'changes') k)")" "job_title"
N=$(n "table_name='employees'")
sql "update employees set pin='4821' where id='$CARL'" >/dev/null
eq "a new PIN is one entry" "$(n "table_name='employees'")" "$((N+1))"
eq "called a PIN change" "$(last employees action)" "UPDATE_PIN"
eq "the PIN is nowhere in the log" "$(sql "select count(*) from audit_logs where details::text like '%4821%'")" "0"
sql "insert into employees (id, business_id, name, role, pin) values ('e9000000-0000-0000-0000-000000000000','$B1','Tess Temp','Cashier','7319'); delete from employees where id='e9000000-0000-0000-0000-000000000000'" >/dev/null
eq "a removed worker's PIN isn't kept either" "$(sql "select count(*) from audit_logs where details::text like '%7319%'")" "0"
has "but the rest of the record is" "$(sql "select details->'before'->>'name' from audit_logs where record_id='e9000000-0000-0000-0000-000000000000' and action='DELETE'")" "Tess Temp"

echo "--- a sale doesn't log its customer"
N=$(n "table_name='customers'")
ok "a cash sale to Bob" "$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"customer_id\":\"$BOB\",\"total\":50,\"discount\":0,\"tax\":0,\"final_total\":50,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$CARL\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":1,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)")"
eq "Bob's points and count moved, nothing logged" "$(n "table_name='customers'")" "$N"
sql "update customers set loyalty_points = loyalty_points + 500 where id='$BOB'" >/dev/null
eq "points changed by hand are logged" "$(n "table_name='customers'")" "$((N+1))"

echo "--- added records say what was added"
sql "insert into products (business_id, name, category, price, cost, stock) values ('$B1','Candles','Home',30,20,0)" >/dev/null
eq "price and cost" "$(last products "(details->'facts'->>'price')||' '||(details->'facts'->>'cost')")" "30.00 20.00"
eq "a category made by its product isn't a second entry" "$(n "table_name='product_categories' and details->>'label'='Home'")" "0"

echo "--- expenses"
EX=$(sql "insert into expenses (business_id, category, amount, description, staff_name, payment_method) values ('$B1','Transport',120,'Boda to town','Olive','Cash') returning id")
eq "added" "$(last expenses "action||' '||(details->>'label')||' '||(details->'facts'->>'amount')")" "CREATE Transport 120.00"
sql "update expenses set deleted_at = now(), removed_by='Olive', removed_reason='Wrong amount' where id='$EX'" >/dev/null
eq "removed, with the amount and reason" "$(last expenses "action||' '||(details->'facts'->>'amount')||' '||(details->'changes'->'removed_reason'->>'to')")" "DELETE 120.00 Wrong amount"
sql "insert into expenses (business_id, category, amount, description, staff_name, payment_method, employee_id) values ('$B1','Wages',43210,'Pay 43210','Olive','Cash','$CARL')" >/dev/null
eq "wages logged" "$(last expenses "action||' '||(details->>'label')")" "CREATE Wages"
eq "never how much a worker is paid" "$(sql "select count(*) from audit_logs where details::text like '%43210%'")" "0"

echo "--- role permissions"
save(){ as owner "delete from role_permissions where business_id='$B1' and role='Cashier'" >/dev/null
  as owner "insert into role_permissions (business_id, role, permission, granted) select '$B1','Cashier', p, p = any(array[$1]) from unnest(array['pos.view','sales.view','expenses.manage']) p"; }
ok "first save" "$(save "'pos.view','sales.view'")"
eq "one entry, not one per permission" "$(n "table_name='role_permissions'")" "1"
ok "second save" "$(save "'pos.view','expenses.manage'")"
eq "says what was given" "$(last role_permissions "details->'added'")" '["expenses.manage"]'
eq "and taken away" "$(last role_permissions "details->'removed'")" '["sales.view"]'
eq "for which role, by whom" "$(last role_permissions "(details->>'label')||' '||(details->>'by')")" "Cashier Olive Owner"
save "'pos.view','expenses.manage'" >/dev/null
eq "saving without a change logs nothing" "$(n "table_name='role_permissions'")" "2"

echo "--- refunds have a name"
T=$(sql "select id from transactions where customer_id='$BOB' limit 1")
ok "refund" "$(refund "$T")"
has "the credit note's number" "$(last credit_notes "details->>'label'")" "$(sql "select number from credit_notes where transaction_id='$T'")"

echo "--- search leaves out the beats logged before this"
sql "insert into audit_logs (business_id, action, table_name, record_id, details) values ('$B1','UPDATE','employees','$CARL','{\"label\":\"Zed Online\",\"changes\":{\"last_seen_at\":{\"from\":null,\"to\":\"x\"}}}'),
     ('$B1','UPDATE','employees','$CARL','{\"label\":\"Zed Phone\",\"changes\":{\"phone\":{\"from\":null,\"to\":\"x\"}}}')" >/dev/null
R=$(as owner "select string_agg(x->>'title', ',') from jsonb_array_elements(to_jsonb(global_search('$B1','Zed'))) x where x->>'kind'='audit'")
eq "only the real change" "$R" "Zed Phone"

echo "--- $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
