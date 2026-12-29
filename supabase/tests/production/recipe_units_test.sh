#!/bin/bash
# Recipes take the right amounts in any unit and keep the books equal to the shelf (20261231074,
# audit docs/audits/RECIPES_RESTAURANTS_AUDIT_2026-12-29.md).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/production/recipe_units_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
last(){ tail -1; }
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key='$1'"; }
shelf(){ sql "select round(sum(stock*cost),2) from products where business_id='$B1' and deleted_at is null"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
stock(){ sql "select stock from products where id='$1'"; }
product(){ one "insert into products (business_id, name, category, price, cost, stock, unit) values ('$B1', '$1', 'Kitchen', ${3:-0}, 0, 0, '$2') returning id"; }
buy(){ as owner "select restock_from_supplier('$1', $2, $3, null, 'Market', 'Cash', null, 'test')" >/dev/null; }

echo "--- units"
eq "Kgs. is kg" "$(sql "select unit_key||' '||kind||' '||factor from fn_unit_info('Kgs.')")" "kg mass 1000"
eq "Litres is L" "$(sql "select unit_key from fn_unit_info('Litres')")" "L"
eq "an empty unit is a piece" "$(sql "select unit_key from fn_unit_info('')")" "piece"
eq "a typed unit is its own kind" "$(sql "select unit_key||' '||kind from fn_unit_info('Debe')")" "Debe unit:debe"
eq "500 g is 0.5 kg" "$(sql "select fn_convert_qty(500, 'g', 'kg')::numeric(10,3)")" "0.500"
eq "2 dozen is 24 pieces" "$(sql "select fn_convert_qty(2, 'dozen', 'pcs')::numeric(10,1)")" "24.0"
has "kg can't become pieces" "$(sql "select fn_convert_qty(1, 'kg', 'piece')")" "can't be turned into"
has "a typed unit only matches itself" "$(sql "select fn_convert_qty(1, 'Debe', 'kg')")" "can't be turned into"

echo "--- ingredients bought into stock, books equal the shelf"
RICE=$(product "Rice $R" kg); OIL=$(product "Oil $R" L 155); SALT=$(product "Salt $R" kg); PLATE=$(product "Pilau $R" plate 200)
buy $RICE 25 100; buy $OIL 5 300; buy $SALT 2 50
# Recipes take ingredients only (20261231082): rice, oil and salt are kept for cooking.
sql "update products set sold_to_customers=false where id in ('$RICE','$OIL','$SALT')" >/dev/null
eq "books Stock = shelf value" "$(books inventory)" "$(shelf)"

echo "--- recipe units must convert"
BOM=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$PLATE','Pilau pot',20,'plates') returning id")
ok "a pot that makes 20 plates" "$BOM"
has "rice can't be measured in pieces" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$RICE',2,'piece')")" "is counted in kg"
has "the pot can't make litres of a plate dish" "$(sql "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$PLATE','x',1,'L')")" "must make plate"
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit, waste_percentage) values ('$BOM','$RICE',2,'kg',10), ('$BOM','$OIL',500,'ml',0)" >/dev/null
SALTLINE=$(one "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$SALT',40,'g') returning id")
batch(){ as owner "select fn_create_production_batch('$B1','$BOM','Pilau',$1,'plate','$2','Olive')"; }

echo "--- an amount that would round away is refused"
has "40 g of salt counted in kg is refused" "$(batch 20 Completed)" "Count Salt $R in a smaller unit"
eq "nothing moved" "$(stock $RICE)" "25.0"
sql "update bom_ingredients set quantity_required = 100 where id='$SALTLINE'" >/dev/null

echo "--- 40 plates = 2 pots (R1), ml of oil from litres (R4), waste as waste (R5)"
L0=$(books stock_loss)
ok "make 40 plates" "$(batch 40 Completed)"
eq "rice: 2 pots x 2 kg + 10% waste = 4.4 kg" "$(stock $RICE)" "20.6"
eq "oil: 2 x 500 ml = 1 L" "$(stock $OIL)" "4.0"
eq "salt: 2 x 100 g = 0.2 kg" "$(stock $SALT)" "1.8"
eq "the waste is its own row" "$(sql "select quantity_adjusted from inventory_adjustments where product_id='$RICE' and type='Production Waste'")" "-0.4"
eq "waste is a stock loss in the books (0.4 kg x 100.00)" "$(sql "select $(books stock_loss) - ($L0)")" "40.00"
eq "40 plates in stock" "$(stock $PLATE)" "40.0"
eq "a plate costs its ingredients: (400 + 300 + 10) / 40" "$(sql "select cost from products where id='$PLATE'")" "17.75"
eq "books Stock still = shelf value" "$(books inventory)" "$(shelf)"
eq "books balance" "$(balanced)" "t"

echo "--- selling plates takes their cost from Stock"
item="[{\"product_id\":\"$PLATE\",\"product_name\":\"Pilau\",\"quantity\":10,\"unit_price\":200,\"discount_percentage\":0}]"
ok "sell 10 plates" "$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":2000,\"discount\":0,\"tax\":0,\"final_total\":2000,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"ru-$R\"}'::jsonb, '$item'::jsonb)")"
eq "30 plates left" "$(stock $PLATE)" "30.0"
eq "books Stock still = shelf value" "$(books inventory)" "$(shelf)"

echo "--- in progress, then completed"
ok "start a pot of 20" "$(batch 20 'In Progress')"
BA=$(one "select id from production_batches where business_id='$B1' and status='In Progress' order by created_at desc limit 1")
eq "the plates wait for the pot" "$(stock $PLATE)" "30.0"
ok "complete it" "$(as owner "select fn_complete_production_batch('$BA','Olive')")"
eq "50 plates" "$(stock $PLATE)" "50.0"
eq "same cost, same ingredients" "$(sql "select cost from products where id='$PLATE'")" "17.75"
eq "books Stock = shelf value after completing" "$(books inventory)" "$(shelf)"
has "can't complete twice" "$(as owner "select fn_complete_production_batch('$BA','Olive')")" "already completed"

echo "--- changing a unit converts everything with it"
ok "rice from kg to g" "$(as owner "select change_product_unit('$RICE', 'grams')")"
eq "18.4 kg is 18400 g" "$(sql "select unit||' '||stock||' '||cost from products where id='$RICE'")" "g 18400.0 0.10"
eq "books Stock still = shelf value" "$(books inventory)" "$(shelf)"
JUICE=$(product "Juice $R" L 155)
has "juice at 155.00 a litre can't be priced per ml to the cent" "$(as owner "select change_product_unit('$JUICE', 'ml')")" "can't be written to the cent"
ok "a unit of another kind only changes the name" "$(as owner "select change_product_unit('$OIL', 'bottle')")"
eq "oil is now bottles, same count" "$(sql "select unit||' '||stock from products where id='$OIL'")" "bottle 3.5"
has "a cashier can't change units" "$(as cash "select change_product_unit('$SALT', 'g')")" "Your role does not allow this"

echo "--- recipes still work after the unit change"
sql "update bom_ingredients set unit='bottle' where product_id='$OIL' and bom_id='$BOM'; update bom_ingredients set quantity_required=0.5 where product_id='$OIL' and bom_id='$BOM'" >/dev/null
ok "a pot of 20 with rice now in g" "$(batch 20 Completed)"
eq "rice: 2 kg + 10% = 2200 g" "$(stock $RICE)" "16200.0"
eq "books Stock = shelf value" "$(books inventory)" "$(shelf)"
eq "books balance" "$(balanced)" "t"

echo; echo "$PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
