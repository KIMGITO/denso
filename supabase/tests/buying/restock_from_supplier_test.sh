#!/bin/bash
# Stock you bought moves the books and the money (20261229001, audit 2026-12-05).
# Restock records supplier + payment through purchase -> goods received -> bill -> payment; a plain
# Restock, damage above the stock and a sale above the stock are refused; the La Dicha repair script
# brings the books' Stock back to the shelf value.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/buying/restock_from_supplier_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; B2=b2000000-0000-0000-0000-000000000000
EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, cost 30.00
R=$$
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$1' and a.system_key='$2'"; }
shelf(){ sql "select round(sum(stock*cost),2) from products where business_id='$1' and deleted_at is null"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$1'"; }
bal(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
stock(){ sql "select stock from products where id='$1'"; }
restock(){ as $1 "select restock_from_supplier('$2', $3, $4, null, '$5', ${6:-null}, null, 'test')"; }

echo "--- start: books Stock equals the shelf"
eq "B1 books Stock = shelf value" "$(books $B1 inventory)" "$(shelf $B1)"

echo "--- restock, not paid yet"
S0=$(stock $BR); P0=$(books $B1 payable)
R1=$(restock owner $BR 20 30 'Bread Co')
ok "owner restocks 20 bread at 30.00, owed" "$R1"
eq "count up by 20" "$(stock $BR)" "$(sql "select $S0 + 20")"
eq "books Stock still equals the shelf" "$(books $B1 inventory)" "$(shelf $B1)"
eq "we owe the supplier 600.00 more" "$(sql "select $(books $B1 payable) - ($P0)")" "-600.00"
eq "an open bill of 600.00 for Bread Co" "$(sql "select status||':'||balance from supplier_bills where business_id='$B1' and supplier_name='Bread Co'")" "open:600.00"
eq "stock history says where it came from" "$(sql "select reason from inventory_adjustments where product_id='$BR' order by timestamp desc limit 1")" "Received from Bread Co"
eq "books balance" "$(balanced $B1)" "t"

echo "--- restock paid in cash by the manager"
# Cash can't go below 0 (20261231101): put 1000 in through a real cash payment (money and books).
FL=$(sql "insert into customers (business_id, name, phone) values ('$B1','Float $R','0799$R') returning id" | head -1)
ok "cash in first: a 1000 cash wallet top-up" "$(as owner "select process_wallet_topup('$B1','$FL',1000,'Owner',null,'float-$R','Cash')")"
C0=$(bal Cash)
ok "manager restocks 10 bread at 30.00, paid Cash" "$(restock mgr $BR 10 30 'Bread Co' "'Cash'")"
eq "Cash balance down 300.00" "$(sql "select $(bal Cash) - ($C0)")" "-300.00"
eq "books Stock still equals the shelf" "$(books $B1 inventory)" "$(shelf $B1)"
eq "the paid bill is settled" "$(sql "select count(*) from supplier_bills where business_id='$B1' and supplier_name='Bread Co' and balance=0")" "1"
eq "books balance" "$(balanced $B1)" "t"

echo "--- refusals"
has "a cashier can't restock bought stock" "$(restock cash $BR 5 30 'Bread Co')" "Your role does not allow this"
has "no supplier name" "$(restock owner $BR 5 30 '')" "Name the supplier"
has "no cost" "$(restock owner $BR 5 0 'Bread Co')" "Enter what one"
has "unknown method" "$(restock owner $BR 5 30 'Bread Co' "'Cheque'")" "Choose how it was paid"
has "a plain Restock is refused" "$(as owner "select adjust_stock_manually('$BR', null, 'Olive', 'Restock', 5, 'x')")" "Restock from supplier"
has "a plain Restock in bulk is refused" "$(as owner "select adjust_stock_bulk('[{\"product_id\":\"$BR\",\"type\":\"Restock\",\"quantity\":5}]', null, 'Olive')")" "Restock from supplier"
S1=$(stock $BR)
has "damage above the stock is refused" "$(as owner "select adjust_stock_manually('$BR', null, 'Olive', 'Damage', $S1 + 1, 'x')")" "can't be damaged"
ok "damage of 1 is fine" "$(as owner "select adjust_stock_manually('$BR', null, 'Olive', 'Damage', 1, 'spilt')")"
eq "count down by 1" "$(stock $BR)" "$(sql "select $S1 - 1")"
eq "books Stock still equals the shelf" "$(books $B1 inventory)" "$(shelf $B1)"

echo "--- a sale above the stock is refused, a normal one goes through"
sql "update products set stock = 3 where id='$BR'" >/dev/null
item(){ echo "[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$1,\"unit_price\":50,\"discount_percentage\":0}]"; }
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$(( $1 * 50 )),\"discount\":0,\"tax\":0,\"final_total\":$(( $1 * 50 )),\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"rs-$R-$1\"}'::jsonb, '$(item $1)'::jsonb)"; }
has "selling 5 with 3 in stock is refused" "$(sale 5)" "Not enough Bread"
eq "count unchanged" "$(stock $BR)" "3.0"
eq "no sale row left behind" "$(sql "select count(*) from transactions where reference_id='rs-$R-5'")" "0"
ok "selling 3 with 3 in stock works" "$(sale 3)"
eq "count is 0" "$(stock $BR)" "0.0"

echo "--- La Dicha replay on Branch Two, then the repair script"
MILK=$(sql "insert into products (business_id, name, category, price, cost, stock, unit) values ('$B2', 'fresh milk', 'Milk', 100, 70, 250, 'Litres') returning id" | head -1)
ok "milk with 250 L opening stock" "$MILK"
# What the old Adjust stock did: count up, a Restock row, nothing in the books.
bare(){ sql "update products set stock = stock + ($2) where id='$MILK';
  insert into inventory_adjustments (business_id, product_id, product_name, type, quantity_adjusted, previous_stock, new_stock, reason, staff_name, timestamp)
  select '$B2', id, name, '$1', $2, stock - ($2), stock, '$3', 'Dennis', now() - interval '$4' from products where id='$MILK' returning id" | head -1; }
REAL=$(bare Restock 250 'Restock logged by staff' '3 days')
ok "the real delivery entered as a bare Restock" "$REAL"
TIN=$(bare Restock 250 'Milk delivery added' '2 minutes')
TOUT=$(bare Damage -250 'Reversing incorrect direct adjustment' '1 minute')
eq "books Stock short by 17,500.00 + the false loss 17,500.00" "$(sql "select $(shelf $B2) - $(books $B2 inventory)")" "35000.00"
eq "false stock loss booked" "$(books $B2 stock_loss)" "17500.00"
COUNT=$(stock $MILK)
sed -e "s/8251ac9e-6df9-42cc-be39-de5ccfe3c6ec/$B2/g" -e "s/7af491fe-db77-401f-9cf8-6521863def4d/$REAL/" \
    -e "s/1246ecfb-ff54-4637-b4ae-87f87f496ce3/$TIN/" -e "s/15a7d665-1394-4fa3-ae89-1d827cfaaa47/$TOUT/" \
    "$HERE/../../repairs/2026-12-05_la_dicha_milk.sql" > /tmp/repair_$R.sql
OUT=$(docker exec -i $C psql -U postgres -d $DB -tAq -v ON_ERROR_STOP=1 < /tmp/repair_$R.sql 2>&1)
ok "repair script runs" "$OUT"
eq "count unchanged" "$(stock $MILK)" "$COUNT"
eq "false loss reversed" "$(books $B2 stock_loss)" "0"
eq "books Stock equals the shelf" "$(books $B2 inventory)" "$(shelf $B2)"
eq "we owe Milk supplier 17,500.00" "$(sql "select status||':'||balance||':'||bill_date from supplier_bills where business_id='$B2' and supplier_name='Milk supplier'")" "open:17500.00:$(sql "select ((now() - interval '3 days') at time zone 'Africa/Nairobi')::date")"
eq "the stock row points at the goods-received note" "$(sql "select reason||':'||(reference_number like 'GRN%') from inventory_adjustments where id='$REAL'")" "Received from Milk supplier:true"
eq "test rows removed" "$(sql "select count(*) from inventory_adjustments where id in ('$TIN','$TOUT') and deleted_at is not null")" "2"
eq "books balance" "$(balanced $B2)" "t"
has "running it twice is refused" "$(docker exec -i $C psql -U postgres -d $DB -tAq -v ON_ERROR_STOP=1 < /tmp/repair_$R.sql 2>&1)" "already done"
rm -f /tmp/repair_$R.sql

echo "--- a plan without the Buying add-on (20261231045): restock works, paid only"
plan(){ sql "update tenant_subscriptions set plan_code='$1' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null; }
plan starter
eq "Starter has no Buying add-on" "$(sql "select has_module('$B1','buying')")" "f"
S2=$(stock $BR); C1=$(bal Cash); K1=$(books $B1 inventory)
ok "owner restocks 4 bread on Starter, paid Cash" "$(restock owner $BR 4 30 'Bread Co' "'Cash'")"
eq "count up by 4" "$(stock $BR)" "$(sql "select $S2 + 4")"
eq "Cash balance down 120.00" "$(sql "select $(bal Cash) - ($C1)")" "-120.00"
eq "books Stock up by 120.00" "$(sql "select $(books $B1 inventory) - ($K1)")" "120.00"
eq "books balance" "$(balanced $B1)" "t"
ok "manager restocks on Starter too" "$(restock mgr $BR 1 30 'Bread Co' "'Cash'")"
has "a cashier still can't" "$(restock cash $BR 1 30 'Bread Co' "'Cash'")" "Your role does not allow this"
has "not paid yet needs the Buying add-on" "$(restock owner $BR 1 30 'Bread Co')" "Choose how it was paid"
eq "buying stays closed outside restock" "$(as owner "select has_permission('$B1','purchases.create')")" "f"
eq "and closed again after a restock in the same request" "$(as owner "select restock_from_supplier('$BR', 1, 30, null, 'Bread Co', 'Cash', null, 'test') is not null; select has_permission('$B1','purchases.create')" | tail -1)" "f"
plan pro_plus

echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
