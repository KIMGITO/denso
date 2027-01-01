#!/bin/bash
# 20261231102: no expense of 0, petty cash and removals record the person's own name (the owner has no
# employees row in a branch), and removing an expense needs a reason (remove_expense).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/expense_rules_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
app(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
exp(){ as $1 "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','$2',$3,'Other','M-Pesa',now(),'x') returning id"; }
sql "select fn_post_money_asset('$B1','Cash', 1000, 'test float'), fn_post_money_asset('$B1','M-Pesa', 1000, 'test float')" >/dev/null

echo "--- no expense of 0"
has "an expense of 0 is refused" "$(exp owner "Zero $R" 0)" "expenses_amount_check"
ok "an expense of 0.01 is fine" "$(exp owner "Cent $R" 0.01)"

echo "--- petty cash records who, even for an owner with no employees row"
sql "update employees set deleted_at=now() where business_id='$B1' and user_id='00000000-0000-0000-0000-0000000000a0'" >/dev/null
ok "owner takes petty cash" "$(as owner "select record_petty_cash('$B1', 20, 'Transport', 'Boda $R', null, 'pc-$R')")"
eq "saved under the owner's own name" "$(sql "select staff_name from expenses where description='Boda $R'")" "Olive Owner"
PC=$(one "select id from expenses where description='Boda $R'")
ok "owner removes it with a reason" "$(as owner "select remove_petty_cash('$PC','typed twice')")"
eq "removed by the owner's own name" "$(sql "select removed_by||' / '||removed_reason from expenses where id='$PC'")" "Olive Owner / typed twice"

echo "--- removing an expense says why"
E=$(exp owner "Fuel $R" 150 | grep -oE '[0-9a-f-]{36}' | head -1)
M0=$(app M-Pesa)
has "no reason is refused" "$(as owner "select remove_expense('$E','  ')")" "Say why"
has "a cashier can't remove it" "$(as cash "select remove_expense('$E','x')")" "ERROR"
ok "owner removes it with a reason" "$(as owner "select remove_expense('$E','recorded twice')")"
eq "reason and who kept" "$(sql "select (deleted_at is not null)::text||' '||removed_by||' / '||removed_reason from expenses where id='$E'")" "true Olive Owner / recorded twice"
eq "M-Pesa balance back up 150.00" "$(sql "select ($(app M-Pesa) - $M0)::numeric(14,2)")" "150.00"
ok "removing again does nothing" "$(as owner "select remove_expense('$E','again')")"
eq "books balance" "$(balanced)" "t"

echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = 0 ]
