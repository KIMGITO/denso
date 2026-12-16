#!/bin/bash
# Profit on Finance counts stock lost or found (counts, damage) exactly as the books do, so the
# Summary and Books > Profit & loss always agree (money rule 2).
#   C=supabase_db_isms-seedtest DB=stockloss_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=stockloss_test bash supabase/tests/sales/profit_stock_loss_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, price 50.00, cost 30.00
WIN="now() - interval '1 day', now() + interval '1 day'"
rep(){ as owner "select get_finance_report('$B1', $WIN)->'profit'->>'$1'" | tail -1; }
books_loss(){ sql "select to_char(coalesce(sum(l.debit - l.credit),0),'FM999999990.00') from acc_lines l join acc_accounts a on a.id = l.account_id
  where a.business_id='$B1' and a.system_key='stock_loss' and l.entry_date = (now() at time zone 'Africa/Nairobi')::date"; }
count(){ as owner "select adjust_stock_manually('$BR', null, 'Owner', 'Reconciliation', $1, 'Stock count')" >/dev/null; }
d(){ python3 -c "print(f'{$1-($2):.2f}')"; }
STOCK=$(sql "select stock from products where id='$BR'")

echo "--- a count that finds 4 loaves missing lowers profit by their cost"
N0=$(rep net); L0=$(books_loss)
count "$(d $STOCK 4)"
eq "books: stock lost grew by 4 x 30.00" "$(d $(books_loss) $L0)" "120.00"
eq "report: stockLost matches the books" "$(python3 -c "print(f'{float(\"$(rep stockLost)\"):.2f}')")" "$(books_loss)"
eq "report: net profit fell by 120.00" "$(d $N0 $(rep net))" "120.00"

echo "--- a later count that finds 1 loaf back raises it again"
N1=$(rep net)
count "$(d $STOCK 3)"
eq "report: net profit rose by 30.00" "$(d $(rep net) $N1)" "30.00"
eq "report: stockLost still matches the books" "$(python3 -c "print(f'{float(\"$(rep stockLost)\"):.2f}')")" "$(books_loss)"

echo "--- the day's profit line agrees with the total"
DAY=$(as owner "select (select sum((x->>'profit')::numeric) from jsonb_array_elements(get_finance_report('$B1', $WIN)->'daily') x)" | tail -1)
eq "daily profits add up to net" "$(python3 -c "print(f'{float(\"$DAY\"):.2f}')")" "$(python3 -c "print(f'{float(\"$(rep net)\"):.2f}')")"

echo "--- Home reads the same stock losses (get_stock_losses)"
HOME_SUM=$(as owner "select coalesce(sum((x->>'value')::numeric),0) from jsonb_array_elements(get_stock_losses('$B1')) x where (x->>'at')::timestamptz::date >= current_date - 1" | tail -1)
eq "home stock losses match the books" "$(python3 -c "print(f'{float(\"$HOME_SUM\"):.2f}')")" "$(books_loss)"
has "a cashier without Home access is refused" "$(as cash "select get_stock_losses('$B1')")" "ERROR"

sql "update products set stock=$STOCK where id='$BR'" >/dev/null
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
