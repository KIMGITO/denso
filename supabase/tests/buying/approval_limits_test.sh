#!/bin/bash
# Approval limits (20261221001): limits only for Manager, Cashier, Rider; an order above the placer's
# limit waits; only someone whose own limit covers it can approve; the request goes by name to
# those people, never to the person who placed it.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/buying/approval_limits_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
OWNER=00000000-0000-0000-0000-0000000000a0; MGR=00000000-0000-0000-0000-0000000000a1; CASH=00000000-0000-0000-0000-0000000000a2
limits(){ as owner "select save_buying_settings('$B1', 2, 3, '$1'::jsonb)"; }
order(){ as $1 "insert into purchases (business_id, supplier_name, total_amount, status) values ('$B1', 'Test Supplier', $2, 'Ordered') returning id" | grep -oE '^[0-9a-f]{8}-[0-9a-f-]{27}$' || echo "ERROR no purchase"; }
status(){ sql "select status from purchases where id='$1'"; }
told(){ sql "select coalesce(string_agg(coalesce(user_id::text,'everyone'), ',' order by user_id::text), '') from notifications where payload->>'purchaseId'='$1' and title='Purchase needs approval'"; }

echo "--- only real roles"
ok "owner sets Manager and Cashier limits" "$(limits '[{"role":"Manager","max":1000},{"role":"Cashier","max":100}]')"
has "a role nobody can hold is refused" "$(limits '[{"role":"Inventory Manager","max":500}]')" "only be set for Manager, Cashier, Rider"
has "Owner can't be given a limit" "$(limits '[{"role":"Owner","max":500}]')" "only be set for"
has "a manager can't change limits" "$(as mgr "select save_buying_settings('$B1', 2, 3, '[]'::jsonb)")" "Only the owner or an admin"
eq "limits kept" "$(sql "select string_agg(role||'='||max_amount, ',' order by role) from purchase_approval_limits where business_id='$B1'")" "Cashier=100.00,Manager=1000.00"

echo "--- under the limit goes straight through"
P=$(order mgr 500); ok "manager orders 500" "$P"
eq "ordered, no approval" "$(status "$P")" "Ordered"

echo "--- above the limit waits; only the owner can approve it"
P=$(order mgr 5000); ok "manager orders 5000" "$P"
eq "waiting for approval" "$(status "$P")" "Awaiting approval"
eq "only the owner is told (not the manager who placed it)" "$(told "$P")" "$OWNER"
has "the manager can't approve their own order above their limit" "$(as mgr "select approve_purchase('$P')")" "above"
ok "the owner approves" "$(as owner "select approve_purchase('$P')")"
eq "now ordered" "$(status "$P")" "Ordered"

echo "--- a cashier allowed to order: the manager (limit covers it) and the owner are told"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B1','Cashier','purchases.create',true),('$B1','Cashier','purchases.view',true)" >/dev/null
P=$(order cash 800); ok "cashier orders 800" "$P"
eq "waiting for approval" "$(status "$P")" "Awaiting approval"
eq "owner and manager told, not the cashier" "$(told "$P")" "$OWNER,$MGR"
ok "the manager approves 800 (within 1000)" "$(as mgr "select approve_purchase('$P')")"
P=$(order cash 3000); ok "cashier orders 3000" "$P"
eq "above the manager's limit: only the owner told" "$(told "$P")" "$OWNER"

echo "--- who approves, shown on the screen"
R=$(as owner "select buying_limit_roles('$B1')")
eq "the three limit roles, in order" "$(sql "select string_agg(x->>'role', ',') from jsonb_array_elements(('$R'::jsonb)->'roles') x")" "Manager,Cashier,Rider"
eq "cashier now can order, can't approve" "$(sql "select (x->>'canOrder')||' '||(x->>'canApprove')||' '||(x->>'people') from jsonb_array_elements(('$R'::jsonb)->'roles') x where x->>'role'='Cashier'")" "true false 1"
eq "rider can't order" "$(sql "select x->>'canOrder' from jsonb_array_elements(('$R'::jsonb)->'roles') x where x->>'role'='Rider'")" "false"
eq "approvers: owner (no limit) then manager" "$(sql "select string_agg((x->>'name')||':'||coalesce(x->>'max','none'), ',') from jsonb_array_elements(('$R'::jsonb)->'approvers') x")" "Olive Owner:none,Mary Manager:1000.00"
has "a rider can't read it" "$(as rider "select buying_limit_roles('$B1')")" "ERROR"

echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
