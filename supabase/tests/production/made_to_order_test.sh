#!/bin/bash
# Ingredients that are not sold, and dishes sold without counting them (20261231078).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/production/made_to_order_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key='$1'"; }
shelf(){ sql "select round(sum(stock*cost),2) from products where business_id='$B1' and deleted_at is null"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
stock(){ sql "select stock from products where id='$1'"; }
product(){ one "insert into products (business_id, name, category, price, cost, stock, unit) values ('$B1', '$1', 'Kitchen', ${3:-0}, 0, 0, '$2') returning id"; }
buy(){ as owner "select restock_from_supplier('$1', $2, $3, null, 'Market', 'Cash', null, 'test')" >/dev/null; }
N=0
sale(){ # sale <product> <qty> <price>
  N=$(sql "select gen_random_uuid()")
  local item="[{\"product_id\":\"$1\",\"product_name\":\"x\",\"quantity\":$2,\"unit_price\":$3,\"discount_percentage\":0}]"
  local t; t=$(sql "select round($2*$3,2)")
  as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$t,\"discount\":0,\"tax\":0,\"final_total\":$t,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"mto-$R-$N\"}'::jsonb, '$item'::jsonb)"; }
same(){ eq "books Stock = shelf value ($1)" "$(books inventory)" "$(shelf)"; eq "books balance ($1)" "$(balanced)" "t"; }

echo "--- ingredients and a dish"
RICE=$(product "Rice $R" g); OIL=$(product "Oil $R" ml); MILK=$(product "Milk $R" L 70)
PILAU=$(product "Pilau $R" plate 200)
buy $RICE 25000 0.10; buy $OIL 5000 0.30; buy $MILK 50 50
sql "update products set sold_to_customers=false where id in ('$RICE','$OIL')" >/dev/null
eq "an ingredient is off the website" "$(sql "select show_on_website from products where id='$RICE'")" "f"
has "an ingredient can't be sold" "$(sale $RICE 1 100)" "is not sold to customers"
ok "milk is sold as it is" "$(sale $MILK 2 70)"
eq "48 L milk left" "$(stock $MILK)" "48.0"

BOM=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$PILAU','Pilau pot',20,'plate') returning id")
# Rice is counted in g: 0.11 kg a plate can't be counted to 1 decimal in kg (20261231100).
KGRICE=$(product "Kg rice $R" kg); sql "update products set sold_to_customers=false where id='$KGRICE'" >/dev/null
sql "update products set made_to_order=true where id='$PILAU'" >/dev/null
has "0.11 kg a plate, counted in kg, is refused for a dish" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit, waste_percentage) values ('$BOM','$KGRICE',2,'kg',10)")" "Count Kg rice $R in a smaller unit"
sql "update products set made_to_order=false where id='$PILAU'" >/dev/null
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit, waste_percentage) values ('$BOM','$RICE',2,'kg',10), ('$BOM','$OIL',500,'ml',0)" >/dev/null

echo "--- made to order"
has "a counted dish sells only what is in stock" "$(sale $PILAU 1 200)" "Not enough"
ok "turn on made to order" "$(sql "update products set made_to_order=true, min_stock=5 where id='$PILAU' returning id")"
eq "a dish has no low-stock level" "$(sql "select min_stock from products where id='$PILAU'")" "0.0"
has "a dish can't be made in batches" "$(as owner "select fn_create_production_batch('$B1','$BOM','Pilau',20,'plate','Completed','Olive')")" "made to order"
same "before"
ok "sell 10 plates with 0 counted" "$(sale $PILAU 10 200)"
TX=$(one "select transaction_id from transaction_items where product_id='$PILAU' order by created_at desc limit 1")
eq "rice: 10 of 20 plates = 1000 g + 10% waste" "$(stock $RICE)" "23900.0"
eq "oil: 250 ml" "$(stock $OIL)" "4750.0"
eq "the dish stays at 0" "$(stock $PILAU)" "0.0"
eq "no 'Sold' row for the dish" "$(sql "select count(*) from inventory_adjustments where product_id='$PILAU'")" "0"
eq "ingredient rows name the dish" "$(sql "select count(*) from inventory_adjustments where for_product_id='$PILAU' and type='Production Consumption'")" "2"
eq "a plate costs its ingredients: (110 + 75) / 10" "$(sql "select unit_cost from transaction_items where transaction_id='$TX'")" "18.50"
same "after a dish sale"
sql "update transaction_items set unit_cost=0, made_to_order=false where transaction_id='$TX'" >/dev/null
eq "the line keeps its cost" "$(sql "select unit_cost::text||' '||made_to_order from transaction_items where transaction_id='$TX'")" "18.50 true"

echo "--- website and reports"
eq "a dish shows in stock on the website" "$(sql "select fn_product_available('$PILAU')")" "100"

echo "--- removing the sale gives the ingredients back"
ok "remove the sale (as the server does)" "$(sql "update transactions set deleted_at=now(), last_modified_by='Owner' where id='$TX' returning id")"
eq "rice back to 25000 g" "$(stock $RICE)" "25000.0"
eq "oil back to 5000" "$(stock $OIL)" "5000.0"
eq "the dish is still 0" "$(stock $PILAU)" "0.0"
same "after removing"

echo "--- a refund back to stock puts no food back"
ok "sell 4 plates" "$(sale $PILAU 4 200)"
TX2=$(one "select transaction_id from transaction_items where product_id='$PILAU' order by created_at desc limit 1")
ok "refund them, back to stock" "$(as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$TX2','settlement','refund','method','Cash','reason','cold','returnStock',true,'lines',(select jsonb_agg(jsonb_build_object('transactionItemId',id,'quantity',quantity)) from transaction_items where transaction_id='$TX2')))")"
eq "the dish is still 0" "$(stock $PILAU)" "0.0"
eq "rice stays used: 4 plates = 440 g, exactly" "$(stock $RICE)" "24560.0"
same "after the refund"

echo "--- short ingredients don't stop the sale"
sql "update products set stock=500 where id='$RICE'" >/dev/null
sql "update products set cost=0.10 where id='$RICE'" >/dev/null
L0=$(shelf); B0=$(books inventory)
ok "sell 10 plates with only 500 g rice" "$(sale $PILAU 10 200)"
eq "rice ends at 0" "$(stock $RICE)" "0.0"
has "the row says it was short" "$(sql "select notes from inventory_adjustments where product_id='$RICE' order by created_at desc limit 1")" "Short: needed 1100 g, only 500 g"
eq "the books took what the shelf lost" "$(sql "select ($B0) - $(books inventory)")" "$(sql "select ($L0) - $(shelf)")"

echo "--- a quote/order delivery of a dish takes its recipe, undoing gives it back"
buy $RICE 10000 0.10
ORD=$(one "insert into sales_orders (business_id, number, customer_name, order_date) values ('$B1', 'SO-$R', 'Hotel', current_date) returning id")
sql "insert into sales_order_lines (order_id, business_id, product_id, name, quantity, unit_price, line_net, line_vat, line_total) values ('$ORD','$B1','$PILAU','Pilau',5,200,1000,0,1000)" >/dev/null
L0=$(shelf); B0=$(books inventory)
DN=$(as owner "select deliver_sales_order('$ORD', null, null)")
ok "deliver 5 plates" "$DN"
eq "rice: 5 plates = 550 g" "$(stock $RICE)" "9450.0"
eq "the delivery line is a dish at its ingredients' cost: (55 + 37.50) / 5" "$(sql "select made_to_order::text||' '||unit_cost from sales_delivery_lines where delivery_id='$DN'")" "true 18.50"
eq "the books took what the shelf lost" "$(sql "select ($B0) - $(books inventory)")" "$(sql "select ($L0) - $(shelf)")"
ok "undo the delivery" "$(as owner "select cancel_sales_delivery('$DN', 'wrong order')")"
eq "rice back to 10000 g" "$(stock $RICE)" "10000.0"
eq "the dish is still 0" "$(stock $PILAU)" "0.0"
eq "books back where they were" "$(books inventory)" "$B0"

echo "--- turning on needs stock 0"
FRIES=$(product "Chips $R" plate 150); sql "update products set stock=3, cost=0 where id='$FRIES'" >/dev/null
has "a counted dish with stock can't switch" "$(sql "update products set made_to_order=true where id='$FRIES'")" "Count it to 0 first"
has "made to order is always sold" "$(sql "update products set sold_to_customers=false where id='$PILAU' returning made_to_order")" "f"

echo; echo "$PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
