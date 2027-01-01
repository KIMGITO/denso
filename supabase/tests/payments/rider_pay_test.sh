#!/bin/bash
# Rider pay (20261130004) paid by the owner: the money balance and the books move together, Cash
# can't go below 0 (20261231101), and the payment records the owner's own name (20261231105).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/rider_pay_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
R=$$
app(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
owed(){ sql "select coalesce(sum(l.credit - l.debit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.name='We owe riders'"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
sql "select fn_post_money_asset('$B1','M-Pesa', 1000, 'test float')" >/dev/null

echo "--- a delivered sale owes the rider"
RIDER="Rita Rider $R"
O0=$(owed)
TX=$(sql "insert into transactions (business_id, total, final_total, amount_paid, payment_method, staff_name, is_delivery, delivery_fee, delivery_mode, rider_name, rider_pay, delivery_status, delivered_at)
  values ('$B1',150,150,150,'M-Pesa','x',true,150,'charged','$RIDER',150,'delivered',now()) returning id" | head -1)
ok "delivery sale saved" "$TX"
eq "books owe the rider 150 more" "$(sql "select ($(owed) - $O0)::numeric(14,2)")" "150.00"
KEY=$(sql "select rider_key from fn_rider_pay_items('$B1') where rider_name='$RIDER' and balance > 0 limit 1")
ok "the rider is on the list to pay" "${KEY:-ERROR none}"

echo "--- paying"
sql "select fn_post_money_asset('$B1','Cash', -(select balance from money_assets where business_id='$B1' and method='Cash'), 'empty the drawer')" >/dev/null
has "from Cash with an empty drawer: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','Cash',null,'rp-c-$R')")" "Not enough cash"
M0=$(app M-Pesa)
ok "the owner pays by M-Pesa" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa','QRP$R','rp-m-$R')")"
eq "M-Pesa down by 150" "$(sql "select ($M0 - $(app M-Pesa))::numeric(14,2)")" "150.00"
eq "books no longer owe the rider" "$(sql "select ($(owed) - $O0)::numeric(14,2)")" "0.00"
eq "recorded under the owner's own name" "$(sql "select staff_name from expenses where business_id='$B1' and reference_id='rp-m-$R'")" "Olive Owner"
eq "books balanced" "$(balanced)" "t"
eq "paying again finds nothing" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-m2-$R')" | grep -o 'Nothing to pay')" "Nothing to pay"

echo "--- removing the payment"
E=$(sql "select id from expenses where business_id='$B1' and reference_id='rp-m-$R'")
ok "the owner removes it with a reason" "$(as owner "select remove_rider_payment('$B1','$E','paid twice')")"
eq "removed by the owner's own name" "$(sql "select removed_by from expenses where id='$E'")" "Olive Owner"
eq "M-Pesa back" "$(app M-Pesa)" "$M0"
eq "books owe the rider again" "$(sql "select ($(owed) - $O0)::numeric(14,2)")" "150.00"
eq "books balanced" "$(balanced)" "t"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
