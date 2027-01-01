#!/bin/bash
# Parallel till sales of one product (20261231106): tills selling the same item at the same moment
# wait their turn instead of deadlocking. 8 sessions x 40 sales (cash and M-Pesa, 1-3 each, product
# with a cost so each sale also posts cost of sales), then: every sale saved, stock down by exactly
# what was sold, books balanced, and no deadlock. Before the fix about 1 sale in 300 failed with 40P01.
#   DB=lock_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=lock_test C=supabase_db_isms-seedtest bash supabase/tests/sales/parallel_sales_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
EMP=e2000000-0000-0000-0000-000000000000; CASH=a0000000-0000-0000-0000-000000000000   # the owner: M-Pesa codes need no approval
W=${W:-8}; N=${N:-40}; R=$$
ERR=$(mktemp -d)

sql "update products set stock = 100000, cost = 30 where id = '$BR'" >/dev/null
S0=$(sql "select stock from products where id = '$BR'")
M0=$(sql "select coalesce(sum(balance), 0) from money_assets where business_id = '$B1'")

worker(){
  local w=$1 out="" i q t m pr
  for i in $(seq 1 $N); do
    q=$((1 + i % 3)); t=$((q * 50))
    if (( (i + w) % 10 < 3 )); then m="M-Pesa"; pr=",\"payment_ref\":\"PAR${R}W${w}N${i}\""; else m="Cash"; pr=""; fi
    out+="SET request.jwt.claims = '{\"sub\":\"$CASH\",\"role\":\"authenticated\"}'; SET role authenticated;
select record_till_sale('{\"business_id\":\"$B1\",\"total\":$t,\"discount\":0,\"tax\":0,\"final_total\":$t,\"payment_method\":\"$m\"$pr,\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"par-$R-$w-$i\"}'::jsonb,
  '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$q,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb);
RESET role;
"
  done
  docker exec -i $C psql -U supabase_admin -d $DB -tAq 2>&1 <<<"$out" | grep -o "ERROR: .*" > "$ERR/$w"
}
for w in $(seq 1 $W); do worker $w & done
wait

ERRS=$(cat "$ERR"/* | sort | uniq -c)
rm -rf "$ERR"
eq "no sale failed" "$ERRS" ""
eq "no deadlock" "$(grep -c deadlock <<<"$ERRS")" "0"
SOLD=$(sql "select coalesce(sum(i.quantity), 0) from transaction_items i join transactions t on t.id = i.transaction_id where t.reference_id like 'par-$R-%'")
eq "every sale saved" "$(sql "select count(*) from transactions where reference_id like 'par-$R-%'")" "$((W * N))"
eq "stock down by exactly what was sold" "$(sql "select $S0 - stock from products where id = '$BR'")" "$SOLD"
eq "money balances up by the sales" "$(sql "select coalesce(sum(balance), 0) - $M0 from money_assets where business_id = '$B1'")" \
   "$(sql "select sum(final_total) from transactions where reference_id like 'par-$R-%'")"
eq "each sale posted to the books once" "$(sql "select count(*) from acc_entries e join transactions t on t.id = e.source_id where t.reference_id like 'par-$R-%' and e.source_type = 'sale' and e.reversed_at is null")" "$((W * N))"
eq "books balanced" "$(sql "select sum(debit) = sum(credit) from acc_lines where business_id = '$B1'")" "t"
has "the lock helper needs a member" "$(sql "SET request.jwt.claims = '{\"sub\":\"a3000000-0000-0000-0000-000000000000\",\"role\":\"authenticated\"}'; SET role authenticated; select fn_lock_sale_products('b2000000-0000-0000-0000-000000000000', '[]'::jsonb)" 2>&1; sql "SET request.jwt.claims = '{\"sub\":\"a2000000-0000-0000-0000-000000000000\",\"role\":\"authenticated\"}'; SET role authenticated; select fn_lock_sale_products('00000000-0000-0000-0000-00000000dead', '[{\"product_id\":\"$BR\"}]'::jsonb)")" "ERROR"

echo "== parallel sales: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
