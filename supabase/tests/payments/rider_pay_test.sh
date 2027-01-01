#!/bin/bash
# Rider pay (20261130004) paid by the owner: the money balance and the books move together, Cash
# can't go below 0 (20261231101), the payment records the owner's own name (20261231105), and
# M-Pesa/Airtel/Bank rider pay needs the code of the money sent, one code per payment (20261231107).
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
has "M-Pesa with no code: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-n-$R')")" "enter the M-Pesa code"
has "M-Pesa with a short code: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-n-$R',null,'QK1')")" "doesn't look right"
has "Bank with no reference: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','Bank',null,'rp-n-$R')")" "enter the bank code"
ok "the owner pays by M-Pesa with the code" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa','week pay','rp-m-$R',null,'qrp $R ab')")"
eq "M-Pesa down by 150" "$(sql "select ($M0 - $(app M-Pesa))::numeric(14,2)")" "150.00"
eq "books no longer owe the rider" "$(sql "select ($(owed) - $O0)::numeric(14,2)")" "0.00"
eq "recorded under the owner's own name" "$(sql "select staff_name from expenses where business_id='$B1' and reference_id='rp-m-$R'")" "Olive Owner"
eq "code kept, tidied" "$(sql "select payment_code from expenses where business_id='$B1' and reference_id='rp-m-$R'")" "QRP${R}AB"
has "code named in the description" "$(sql "select description from expenses where business_id='$B1' and reference_id='rp-m-$R'")" "QRP${R}AB"
eq "books balanced" "$(balanced)" "t"
eq "paying again finds nothing" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-m2-$R',null,'QRZ${R}XY')" | grep -o 'Nothing to pay')" "Nothing to pay"

echo "--- removing the payment"
E=$(sql "select id from expenses where business_id='$B1' and reference_id='rp-m-$R'")
ok "the owner removes it with a reason" "$(as owner "select remove_rider_payment('$B1','$E','paid twice')")"
eq "removed by the owner's own name" "$(sql "select removed_by from expenses where id='$E'")" "Olive Owner"
eq "M-Pesa back" "$(app M-Pesa)" "$M0"
eq "books owe the rider again" "$(sql "select ($(owed) - $O0)::numeric(14,2)")" "150.00"
eq "books balanced" "$(balanced)" "t"

echo "--- one code, one payment"
ok "the removed payment's code can pay again" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-m3-$R',null,'QRP${R}AB')")"
TX2=$(sql "insert into transactions (business_id, total, final_total, amount_paid, payment_method, staff_name, is_delivery, delivery_fee, delivery_mode, rider_name, rider_pay, delivery_status, delivered_at)
  values ('$B1',80,80,80,'Cash','x',true,80,'charged','$RIDER',80,'delivered',now()) returning id" | head -1)
has "a code already used by a rider payment: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-m4-$R',null,'QRP${R}AB')")" "already paid something"
SC=$(sql "select payment_ref from transactions where business_id='$B1' and payment_ref is not null and deleted_at is null limit 1")
if [ -n "$SC" ]; then
  has "a sale's code: refused" "$(as owner "select pay_rider('$B1','$KEY',null,'account','M-Pesa',null,'rp-m5-$R',null,'$SC')")" "sale's code"
fi
ok "Card needs no code" "$(as owner "select pay_rider('$B1','$KEY',null,'account','Card',null,'rp-k-$R')")"
eq "books balanced" "$(balanced)" "t"

echo "--- a Cashier sees no profit and no business inbox (20261231107)"
for P in home.view reports.profit email.inbox email.reply; do
  eq "Cashier default lacks $P" "$(sql "select not ('$P' = any(permissions)) from role_default_permissions where role='Cashier'")" "t"
done
eq "Cashier keeps the Shift screen" "$(sql "select 'dashboard.view' = any(permissions) from role_default_permissions where role='Cashier'")" "t"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
