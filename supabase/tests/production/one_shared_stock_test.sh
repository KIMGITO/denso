#!/bin/bash
# One shared stock (20261231100): recipes take a product for sale (milk into mala) straight from its
# stock, kitchen copies fold back, dish rules, "how much came out" and the stock report adding up.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/production/one_shared_stock_test.sh
HERE=$(cd "$(dirname "$0")" && pwd); M=$(cd "$HERE/../../migrations" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; B2=b2000000-0000-0000-0000-000000000000
EMP=e2000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key='$1'"; }
shelf(){ sql "select round(sum(stock*cost),2) from products where business_id='$B1' and deleted_at is null"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
stock(){ sql "select stock from products where id='$1'"; }
product(){ one "insert into products (business_id, name, category, price, cost, stock, unit${4:+, sold_to_customers}) values ('$B1', '$1', 'Dairy', ${3:-0}, 0, 0, '$2'${4:+, $4}) returning id"; }
buy(){ as owner "select restock_from_supplier('$1', $2, $3, null, 'Market', 'Cash', null, 'test')" >/dev/null; }
N=0
sale(){ # sale <product> <qty> <price> [pack id] [pack size]
  N=$(sql "select gen_random_uuid()")
  local t; t=$(sql "select round($2*$3,2)")
  as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$t,\"discount\":0,\"tax\":0,\"final_total\":$t,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"oss-$R-$N\"}'::jsonb, '[{\"product_id\":\"$1\",\"product_name\":\"x\",\"quantity\":$2,\"unit_price\":$3,\"discount_percentage\":0${4:+,\"pack_id\":\"$4\"}${5:+,\"pack_size\":$5}}]'::jsonb)"; }
OFF=0
gap(){ sql "select ($(books inventory)) - ($(shelf))"; }
rebase(){ OFF=$(gap); }
same(){ eq "books Stock = shelf value ($1)" "$(sql "select ($(gap)) = ($OFF)")" "t"; eq "books balance ($1)" "$(balanced)" "t"; }
FROM=$(sql "select now() - interval '1 minute'")
# The core function is for server use only; the screen calls stock_period_report (plan check).
report(){ sql "SET request.jwt.claims = '{\"sub\":\"${UID_OF[owner]}\",\"role\":\"authenticated\"}'; select stock_period_report_core('$B1', '$FROM', now() + interval '1 minute')"; }
# A batch costs what it is made of to the cent; the 2-dp unit cost can leave a few cents (older than this change).
near(){ eq "books Stock = shelf value to within KSh 0.50 ($1)" "$(sql "select abs(($(gap)) - ($OFF)) < 0.5")" "t"; eq "books balance ($1)" "$(balanced)" "t"; }
prow(){ report | python3 -c "import json,sys; d=json.load(sys.stdin); print(json.dumps(next(p for p in d['products'] if p['id']=='$1')['$2']))"; }

echo "--- milk for sale goes into mala, from the same stock"
MILK=$(product "Milk $R" L 100)
buy $MILK 250 55
rebase
MALA=$(product "Mala $R" L 160)
BOM=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$MALA','Mala',20,'L') returning id")
ok "a product for sale can be in a recipe" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$MILK',20,'L') returning id")"
has "a recipe can't use what it makes" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$MALA',1,'L')")" "can't use the product it makes"
has "no new kitchen copies" "$(as owner "select move_to_ingredients('$MILK', 5)")" "no longer needed"
BATCH=$(id_of "$(as owner "select fn_create_production_batch('$B1','$BOM','Mala',20,'L','In Progress','Olive')->>'id'")")
ok "start a 20 L batch" "$BATCH"
eq "20 L leaves the milk for sale" "$(stock $MILK)" "230.0"
eq "books balance (batch started: its milk is work in progress until completed)" "$(balanced)" "t"

echo "--- complete with what came out"
has "0 came out is refused" "$(as owner "select fn_complete_production_batch('$BATCH','Olive',0)")" "more than 0"
ok "19 L came out" "$(as owner "select fn_complete_production_batch('$BATCH','Olive',19)")"
eq "19 L of mala, cost spread over 19 L (1100 / 19)" "$(sql "select stock||' '||cost from products where id='$MALA'")" "19.0 57.89"
eq "the batch keeps what was planned" "$(sql "select quantity_produced||' '||planned_quantity from production_batches where id='$BATCH'")" "19.0 20.0"
has "the output row says what was planned" "$(sql "select notes from inventory_adjustments where batch_id='$BATCH' and type='Production Output'")" "(planned 20 L)"
near "19 L came out"
rebase
ok "the 2-argument form still completes" "$(as owner "select fn_complete_production_batch((fn_create_production_batch('$B1','$BOM','Mala',20,'L','In Progress','Olive')->>'id')::uuid,'Olive')")"
eq "another 20 L each way" "$(stock $MILK) $(stock $MALA)" "210.0 39.0"
near "two batches"

echo "--- a dish made from potatoes and oil"
POT=$(product "Potatoes $R" kg 0 false)
OIL=$(product "Oil $R" ml 0 false)
SUGAR=$(product "Sugar $R" kg 0 false)
buy $POT 20 60
buy $OIL 5000 0.3
buy $SUGAR 10 150
rebase
CHIPS=$(one "insert into products (business_id, name, category, price, cost, stock, unit, made_to_order) values ('$B1','Chips $R','Food',150,0,0,'plate',true) returning id")
DISH=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$CHIPS','Chips',1,'plate') returning id")
ok "0.3 kg potatoes per plate" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$DISH','$POT',0.3,'kg') returning id")"
ok "50 ml oil per plate" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$DISH','$OIL',50,'ml') returning id")"
has "10 g of sugar counted in kg is refused" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$DISH','$SUGAR',10,'g')")" "Count Sugar $R in a smaller unit"
has "a made-to-order item can't be an ingredient" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$CHIPS',1,'plate')")" "made to order"
eq "an ingredient never becomes made to order" "$(sql "update products set made_to_order=true where id='$POT'; select made_to_order from products where id='$POT'")" "f"
CREAM=$(product "Cream $R" L 300)
CAKE=$(product "Cake $R" piece 500)
CB=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$CAKE','Cake',1,'piece') returning id")
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$CB','$CREAM',0.5,'L')" >/dev/null
has "a product in a recipe can't become made to order" "$(sql "update products set made_to_order=true where id='$CREAM'")" "used in the recipe for Cake $R"
ok "sell 10 plates" "$(sale $CHIPS 10 150)"
eq "3 kg of potatoes and 500 ml of oil taken" "$(stock $POT) $(stock $OIL)" "17.0 4500.0"
same "10 plates sold"
short(){ as cash "select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(dish_shortages('$B1')) x where x->>'dishId'='$CHIPS'"; }
eq "nothing short yet" "$(short)" "[]"
ok "count potatoes: 0.2 kg left" "$(as owner "select adjust_stock_manually('$POT', null, 'Owner', 'Reconciliation', 0.2, 'Stock count')")"
eq "0.2 kg counted" "$(stock $POT)" "0.2"
has "the till is told chips are short of potatoes" "$(short)" "\"ingredient\": \"Potatoes $R\""
ok "a short dish still sells" "$(sale $CHIPS 1 150)"
eq "it took what was there" "$(stock $POT)" "0.0"

echo "--- packs, transfers and the report"
EGG=$(product "Eggs $R" piece 25)
buy $EGG 60 18
TRAY=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EGG','Tray',30,750) returning id")")
ok "sell 1 tray" "$(sale $EGG 1 750 $TRAY 30)"
eq "30 eggs left" "$(stock $EGG)" "30.0"
ok "send 20 L to Branch Two" "$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK\",\"quantity\":20}]')")"
eq "the tray counts as 30 eggs" "$(report | python3 -c "import json,sys; d=json.load(sys.stdin); print(sum(s['qty'] for s in d['sales'] if s['productId']=='$EGG'))")" "30.0"
has "milk: used per batch" "$(prow $MILK usedLines)" "{\"qty\": 40.0, \"label\": \"Mala $R batch\"}"
has "milk: sent to Branch Two by name" "$(prow $MILK toBranchLines)" "{\"qty\": 20.0, \"label\": \"Main Branch Two\"}"
has "potatoes: used for chips" "$(prow $POT usedLines)" "\"label\": \"Chips $R\""
eq "potatoes: one short dish sale" "$(prow $POT dishShort)" "1"
has "the branch is named" "$(report | python3 -c "import json,sys; print(json.dumps(json.load(sys.stdin)['branch']))")" "\"name\": \"Main\""
B3=$(id_of "$(as owner "select fn_create_production_batch('$B1','$BOM','Mala',20,'L','In Progress','Olive')->>'id'")")
has "a batch still setting is listed as being made" "$(report | python3 -c "import json,sys; print(json.dumps(json.load(sys.stdin)['beingMade']))")" "\"name\": \"Mala $R\""

echo "--- an old kitchen copy folds back into its product"
OLDMILK=$(product "Old milk $R" L 100)
buy $OLDMILK 30 50
rebase
sql "alter table products disable trigger trg_0_product_switches;
insert into products (business_id, name, category, price, cost, stock, unit, sold_to_customers, ingredient_of)
values ('$B1','Old milk $R','Ingredients',0,50,0,'L',false,'$OLDMILK');
alter table products enable trigger trg_0_product_switches;" >/dev/null
KIT=$(one "select id from products where ingredient_of='$OLDMILK'")
sql "select fn_move_kitchen_stock('$OLDMILK','$KIT',8,true)" >/dev/null
YOG=$(product "Yoghurt $R" L 200)
YB=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$YOG','Yoghurt',1,'L') returning id")
sql "alter table bom_ingredients disable trigger trg_bom_line_rules;
insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$YB','$KIT',1,'L');
alter table bom_ingredients enable trigger trg_bom_line_rules;" >/dev/null
eq "before: 22 for sale, 8 in the kitchen" "$(stock $OLDMILK) $(stock $KIT)" "22.0 8.0"
FOLD=$(awk '/^-- Fold every kitchen copy/{f=1;next} /^-- 2\. Dishes/{f=0} f' "$M/20261231100_one_shared_stock.sql")
ok "fold runs" "$(sql "$FOLD")"
eq "after: all 30 back on the product" "$(stock $OLDMILK)" "30.0"
eq "the kitchen copy is removed" "$(sql "select deleted_at is not null from products where id='$KIT'")" "t"
eq "the yoghurt recipe now takes the product" "$(sql "select product_id from bom_ingredients where bom_id='$YB'")" "$OLDMILK"
same "after folding"

echo
echo "passed $PASS, failed $FAIL"
[ $FAIL -eq 0 ]
