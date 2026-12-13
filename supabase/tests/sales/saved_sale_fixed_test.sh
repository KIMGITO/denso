#!/bin/bash
# A saved sale's money can't be changed or the sale removed by anyone signed in (20261231052).
# Corrections go through Sales Log: Edit or Refund (credit notes). Customer and rider still change.
#   DB=salelock4_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=salelock4_test C=supabase_db_isms-seedtest bash supabase/tests/sales/saved_sale_fixed_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000; ALICE=c1000000-0000-0000-0000-000000000000
MSG="can't be changed. Use Edit or Refund"
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
T=$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":100,\"discount\":0,\"tax\":0,\"final_total\":100,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb,
  '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":2,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)")
ID=$(id_of "$T"); ok "a cash sale saved" "$T"
money(){ sql "select coalesce(sum(balance),0) from money_assets where business_id='$B1' and method='Cash'"; }

echo "--- the money of a saved sale is fixed, for a cashier and a manager"
for who in cash mgr; do
  for change in "payment_method='M-Pesa'" "total=90" "discount=10" "tax=1" "final_total=90" "amount_paid=90" "wallet_applied=5" "code_proof='matched'" "deleted_at=now()"; do
    has "$who can't set $change" "$(as $who "update transactions set $change where id='$ID'")" "$MSG"
  done
  has "$who can't change a line" "$(as $who "update transaction_items set quantity=1 where transaction_id='$ID'")" "$MSG"
  eq "$who can't remove a line" "$(as $who "delete from transaction_items where transaction_id='$ID' returning id")" ""
done
eq "sale untouched" "$(sql "select payment_method||' '||final_total||' '||(deleted_at is null) from transactions where id='$ID'")" "Cash 100.00 true"
eq "lines untouched" "$(sql "select sum(quantity) from transaction_items where transaction_id='$ID'")" "2.0"

echo "--- what still works"
ok "the same value again is not a change" "$(as mgr "update transactions set final_total=100 where id='$ID'")"
eq "a rider can be named" "$(as mgr "update transactions set rider_name='Ray' where id='$ID' returning rider_name")" "Ray"
ok "a walk-in sale gets its customer" "$(as cash "select attach_sale_to_customer('$ID','$ALICE')")"
eq "customer set" "$(sql "select customer_id from transactions where id='$ID'")" "$ALICE"
M0=$(money)
ok "a refund is a credit note" "$(refund $ID)"
eq "cash down by the refund" "$(python3 -c "print(f'{$M0-$(money):.2f}')")" "100.00"
eq "books balance" "$(sql "select sum(l.debit)-sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id in (select id from credit_notes where transaction_id='$ID')")" "0.00"
echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
