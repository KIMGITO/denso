#!/bin/bash
# The books, the Payments balances and the shelf agree after every money and stock action
# (20261231099, docs/audits/INTEGRITY_AUDIT_2026-12-31.md). Each step is done the way the app does it
# (its server function, or a direct table write the app's key allows), then four gaps are measured:
#   money   = books money accounts - Payments balances (money_assets)
#   stock   = shelf (count x cost) - books Stock
#   owed    = books "Customers owe us" - customer debts
#   wallets = books "Customer wallet money" - customer wallets
# A step passes when no gap moved. Direct writes that would skip the books must be refused.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/books_agree_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00, cost 30.00
MK=d1000000-0000-0000-0000-000000000000   # Milk 1L, 100.00, cost 60.00
MH=d2000000-0000-0000-0000-000000000000   # Milk 500ml, never sold
CU=c3000000-0000-0000-0000-000000000000   # Carol
R=$$

gaps(){ sql "select
  (select coalesce(sum(coalesce((select sum(l.debit-l.credit) from acc_lines l where l.account_id=a.id),0)
        - coalesce((select balance from money_assets m where m.business_id='$B1' and m.method=acc_key_method(a.system_key)),0)),0)
     from acc_accounts a where a.business_id='$B1' and acc_key_method(a.system_key) is not null)
  ||' '|| round((select coalesce(sum(greatest(stock,0)*coalesce(cost,0)),0) from products where business_id='$B1' and deleted_at is null)
        - (select coalesce(sum(debit-credit),0) from acc_lines where account_id=acc_account('$B1','inventory')), 2)
  ||' '|| ((select coalesce(sum(debit-credit),0) from acc_lines where account_id=acc_account('$B1','receivable'))
        - (select coalesce(sum(debt_balance),0) from customers where business_id='$B1'))
  ||' '|| ((select coalesce(sum(credit-debit),0) from acc_lines where account_id=acc_account('$B1','wallets'))
        - (select coalesce(sum(wallet_balance),0) from customers where business_id='$B1'))"; }
# agree <label> <who> <sql>: the action works and moves no gap.
agree(){
  local before after out; before=$(gaps); out=$(as "$2" "$3" 2>&1 | grep -v WARNING); after=$(gaps)
  if [[ "$out" == *ERROR* ]]; then FAIL=$((FAIL+1)); echo "FAIL  $1 -> $(head -c 300 <<<"$out")"; return; fi
  eq "$1 (money stock owed wallets unchanged)" "$after" "$before"
}
# refused <label> <who> <sql> <expected words>: the write is refused and nothing moves.
refused(){
  local before after out; before=$(gaps); out=$(as "$2" "$3" 2>&1); after=$(gaps)
  has "$1 is refused" "$out" "$4"
  eq "  ... and nothing moved" "$after" "$before"
}
bal(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
sale(){ echo "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":0,\"final_total\":$1,\"amount_paid\":$1,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"TXN-BA$2$R\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$(( $1 / 50 )),\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)"; }

sql "update tenant_subscriptions set plan_code='pro_plus', status='active' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null
# Start from agreement: whatever earlier suites left is the baseline; every step below must keep it.

echo "--- A1. wallet top-up takes a method and moves that money balance"
M0=$(bal M-Pesa); C0=$(bal Cash)
agree "credit sale 100 to Carol" mgr "select process_customer_transaction('$B1','$CU','Carol','$EMP','Carl',100,0,0,100,0,'Credit',now(),'ba',false,0,null,'TXN-BAc$R','[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":2,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb,null,0,null)"
agree "top-up 180 by M-Pesa (100 pays the debt, 80 to the wallet)" mgr "select process_wallet_topup('$B1','$CU',180,'Mary',null,'TU1-$R','M-Pesa','QTU1X$R')"
eq "M-Pesa balance up 180" "$(sql "select $(bal M-Pesa) - $M0")" "180.00"
eq "Cash untouched" "$(sql "select $(bal Cash) - $C0")" "0.00"
eq "Carol owes 0, wallet 80" "$(sql "select debt_balance||'/'||wallet_balance from customers where id='$CU'")" "0.00/80.00"
eq "one payment row" "$(sql "select count(*)||':'||max(method) from payments where reference_code='QTU1X$R'")" "1:M-Pesa"
agree "same top-up sent again does nothing" mgr "select process_wallet_topup('$B1','$CU',180,'Mary',null,'TU1-$R','M-Pesa','QTU1X$R')"
eq "still 180 up" "$(sql "select $(bal M-Pesa) - $M0")" "180.00"
agree "top-up from an older app (no method) is Cash" mgr "select process_wallet_topup('$B1','$CU',20,'Mary',null,'TU2-$R')"
eq "Cash up 20" "$(sql "select $(bal Cash) - $C0")" "20.00"

echo "--- A2. use wallet = money paid back"
agree "pay back 30 from the wallet in cash" mgr "select process_wallet_spend('$B1','$CU',30,'Mary','asked for it','WS1-$R','Cash')"
eq "Cash down 30 (20 in, 30 out)" "$(sql "select $(bal Cash) - $C0")" "-10.00"
eq "wallet 70" "$(sql "select wallet_balance from customers where id='$CU'")" "70.00"
refused "paying back more than the wallet" mgr "select process_wallet_spend('$B1','$CU',500,'Mary',null,'WS2-$R','Cash')" "Not enough money"

echo "--- A5/B8. debt added and reduced by hand"
agree "add 100 debt (wallet 70 pays part at once)" mgr "select adjust_customer_debt('$B1','$CU',100,'add','Mary',null,'DA1-$R')"
eq "owes 30, wallet 0" "$(sql "select debt_balance||'/'||wallet_balance from customers where id='$CU'")" "30.00/0.00"
agree "reduce debt by 10" mgr "select adjust_customer_debt('$B1','$CU',10,'subtract','Mary',null,'DR1-$R')"
eq "owes 20" "$(sql "select debt_balance from customers where id='$CU'")" "20.00"
refused "reducing more than owed" mgr "select adjust_customer_debt('$B1','$CU',99,'subtract','Mary',null,'DR2-$R')" "more than the customer owes"
agree "debt payment 20 by Airtel" mgr "select process_debt_payment('$B1','$CU',20,'Airtel Money','Mary',null,'DP1-$R','QAIR1X$R')"

echo "--- A3/A4. stock value follows the shelf"
agree "cost of Bread 30 -> 40 with stock on hand" mgr "update products set cost=40 where id='$BR'"
eq "a Revaluation row for it" "$(sql "select count(*) from inventory_adjustments where product_id='$BR' and type='Revaluation' and quantity_adjusted=0 and reason like 'Cost changed from KSh 30.00 to KSh 40.00'")" "1"
agree "cost back 40 -> 30" mgr "update products set cost=30 where id='$BR'"
# Cash can't go below 0 (20261231101): the shop has cash for the restocks below.
agree "cash in first: a 2000 cash wallet top-up" mgr "select process_wallet_topup('$B1','$CU',2000,'Mary',null,'FLOAT-$R','Cash')"
agree "restock 10 at 45 with update cost on" mgr "select restock_from_supplier('$BR',10,45,null,'Acme','Cash','RB1$R','ba',true)"
agree "restock 10 at 45 with update cost off (cost stays 60)" mgr "select restock_from_supplier('$MK',10,45,null,'Acme','Cash','RB2$R','ba',false)"
eq "milk cost still 60" "$(sql "select cost from products where id='$MK'")" "60.00"
agree "restock at the same price as the cost" mgr "select restock_from_supplier('$MK',5,60,null,'Acme','Cash','RB3$R','ba',false)"
eq "no Revaluation when price = cost" "$(sql "select count(*) from inventory_adjustments where product_id='$MK' and type='Revaluation' and reference_number=(select number from purchase_receipts order by received_at desc limit 1)")" "0"
agree "send 2 milk back to the supplier at 45" owner "select create_supplier_return('$B1', jsonb_build_object('supplierName','Acme','reason','ba','lines',jsonb_build_array(jsonb_build_object('productId','$MK','quantity',2,'unitCost',45))))"
agree "unit change kg -> g converts with no gap" owner "update products set unit='kg' where id='$MK'; select change_product_unit('$MK','g')"
agree "sell bread for cash" cash "$(sale 100 s)"
agree "damage 1 bread" mgr "select adjust_stock_manually('$BR','$EMP','Mary','Damage',1,'Dropped')"

echo "--- B. direct writes that would skip the books are refused"
X=$(sql "select id from transactions where reference_id='TXN-BAs$R'")
refused "typing a stock count into products" mgr "update products set stock=stock+100 where id='$BR'" "Stock changes go through"
agree "editing a product's name still works" mgr "update products set name='Bread loaf' where id='$BR'"
refused "a manager typing a wallet balance" mgr "update customers set wallet_balance=wallet_balance+500 where id='$CU'" "Balances change through"
refused "an owner typing a debt" owner "update customers set debt_balance=debt_balance+999 where id='$CU'" "Balances change through"
agree "a new customer with a debt starts at 0" owner "insert into customers (business_id,name,phone,debt_balance,wallet_balance) values ('$B1','Opening $R','0712$R',700,50)"
eq "  ... at 0" "$(sql "select debt_balance||'/'||wallet_balance from customers where name='Opening $R'")" "0.00/0.00"
agree "editing a customer's name still works" owner "update customers set description='regular' where id='$CU'"
refused "adding a line to a saved sale" cash "insert into transaction_items (transaction_id, product_id, product_name, unit_price, quantity, discount_percentage, line_total) values ('$X','$BR','Bread',50,2,0,100)" "saved sale"
refused "a ledger row typed in" mgr "insert into customer_ledger (business_id, customer_id, type, amount, recorded_by) values ('$B1','$CU','debt_payment',50,'Mary')" "Customer balances change"
refused "a payment row typed in" mgr "insert into payments (business_id, reference_code, amount, method, status, sender_name) values ('$B1','BAP$R',75,'Cash','Success','X')" "Payments are recorded"
refused "a stock history row typed in" mgr "insert into inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted, previous_stock, new_stock, reason, staff_name) values ('$B1','$BR','Bread','Damage',7,1,0,'ba','Mary')" "Stock history is written"
agree "an expense 120" owner "insert into expenses (business_id, amount, category, description, payment_method, date, staff_name) values ('$B1',120,'Rent','ba$R','Cash',now(),'Owner')"
E=$(sql "select id from expenses where description='ba$R'")
refused "hard-deleting the expense" owner "delete from expenses where id='$E'" "Remove the expense"
agree "removing (soft delete) the expense" owner "update expenses set deleted_at=now() where id='$E'"
refused "hard-deleting a never-sold product with stock" owner "delete from products where id='$MH'" "still in stock"
agree "a new product with no stock" owner "insert into products (business_id,name,category,price,cost,stock) values ('$B1','Gone $R','Food',10,5,0)"
agree "  ... can still be hard-deleted" owner "delete from products where name='Gone $R' and business_id='$B1'"

echo "--- the books balance"
eq "debits = credits" "$(sql "select sum(debit)=sum(credit) from acc_lines where business_id='$B1'")" "t"
eq "no posting errors" "$(sql "select count(*) from acc_post_errors where business_id='$B1'")" "0"
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
