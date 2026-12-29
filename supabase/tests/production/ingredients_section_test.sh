#!/bin/bash
# Ingredients section (20261231081-082): kitchen stock linked to a product for sale, moved across
# and back, recipes take ingredients only, ingredients.* permissions.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/production/ingredients_section_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key='$1'"; }
shelf(){ sql "select round(sum(stock*cost),2) from products where business_id='$B1' and deleted_at is null"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
stock(){ sql "select stock from products where id='$1'"; }
product(){ one "insert into products (business_id, name, category, price, cost, stock, unit) values ('$B1', '$1', 'Dairy', ${3:-0}, 0, 0, '$2') returning id"; }
buy(){ as owner "select restock_from_supplier('$1', $2, $3, null, 'Market', 'Cash', null, 'test')" >/dev/null; }
N=0
sale(){ # sale <product> <qty> <price>
  N=$(sql "select gen_random_uuid()")
  local item="[{\"product_id\":\"$1\",\"product_name\":\"x\",\"quantity\":$2,\"unit_price\":$3,\"discount_percentage\":0}]"
  local t; t=$(sql "select round($2*$3,2)")
  as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$t,\"discount\":0,\"tax\":0,\"final_total\":$t,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"ing-$R-$N\"}'::jsonb, '$item'::jsonb)"; }
# Books Stock minus shelf value stays at OFF. rebase moves OFF past a restock at a new price: that
# revalues the shelf without a books entry (a problem older than this change, reported separately).
OFF=0
gap(){ sql "select ($(books inventory)) - ($(shelf))"; }
rebase(){ OFF=$(gap); }
same(){ eq "books Stock = shelf value ($1)" "$(sql "select ($(gap)) = ($OFF)")" "t"; eq "books balance ($1)" "$(balanced)" "t"; }

echo "--- move milk to the kitchen"
MILK=$(product "Milk $R" L 120)
buy $MILK 50 100
same "bought 50 L at 100"
ok "move 10 L" "$(as owner "select move_to_ingredients('$MILK', 10)")"
ING=$(one "select id from products where ingredient_of='$MILK'")
eq "40 L left for sale" "$(stock $MILK)" "40.0"
eq "10 L in the kitchen" "$(stock $ING)" "10.0"
eq "kitchen milk: same name, not sold, Ingredients, cost 100" "$(sql "select name||'|'||sold_to_customers||'|'||category||'|'||cost||'|'||price from products where id='$ING'")" "Milk $R|false|Ingredients|100.00|0.00"
eq "one row on each side, one reference" "$(sql "select count(*)||' '||count(distinct reference_number) from inventory_adjustments where product_id in ('$MILK','$ING') and type in ('Moved to Ingredients','Moved from Product')")" "2 1"
same "after the move"

echo "--- can't move more than is there"
has "move 41 L" "$(as owner "select move_to_ingredients('$MILK', 41)")" "Only 40 L of Milk $R is in stock"
eq "nothing changed" "$(stock $MILK) $(stock $ING)" "40.0 10.0"
has "move 0 L" "$(as owner "select move_to_ingredients('$MILK', 0)")" "more than 0"

echo "--- moving in at another cost keeps the books to the cent"
buy $MILK 10 105
eq "the new price becomes the milk's cost" "$(sql "select stock||' '||cost from products where id='$MILK'")" "50.0 105.00"
rebase
ok "move 3 L" "$(as owner "select move_to_ingredients('$MILK', 3)")"
eq "kitchen cost is the 2-dp average: (1000 + 315) / 13" "$(sql "select cost from products where id='$ING'")" "101.15"
eq "the rounding is on the row: 13 x 101.15 - 1315" "$(sql "select value_rounding from inventory_adjustments where product_id='$ING' order by created_at desc limit 1")" "-0.05"
same "after an uneven move"

echo "--- move back"
ok "move 5 L back" "$(as owner "select move_from_ingredients('$ING', 5)")"
eq "milk gains 5" "$(stock $MILK)" "52.0"
eq "kitchen loses 5" "$(stock $ING)" "8.0"
has "move back more than is there" "$(as owner "select move_from_ingredients('$ING', 9)")" "Only 8 L of Milk $R is in stock in the kitchen"
same "after moving back"

echo "--- recipes take ingredients only"
MALA=$(product "Mala $R" L 200)
BOM=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$MALA','Mala',1,'L') returning id")
has "a product for sale can't be in a recipe" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$MILK',1,'L')")" "Move it to ingredients first"
ok "the kitchen milk can" "$(sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$ING',1,'L') returning id")"
ok "make 8 L of mala" "$(as owner "select fn_create_production_batch('$B1','$BOM','Mala',8,'L','Completed','Olive')")"
eq "kitchen milk used up" "$(stock $ING)" "0.0"
eq "the milk for sale is untouched" "$(stock $MILK)" "52.0"
same "after making mala"

echo "--- the linked ingredient follows its product"
sql "update products set name='Fresh milk $R' where id='$MILK'" >/dev/null
eq "renamed" "$(sql "select name from products where id='$ING'")" "Fresh milk $R"
ok "move 2 L" "$(as owner "select move_to_ingredients('$MILK', 2)")"
has "unit change refused while the kitchen has stock" "$(sql "update products set unit='ml' where id='$MILK'")" "kitchen"
has "delete refused while the kitchen has stock" "$(sql "update products set deleted_at=now() where id='$MILK'")" "Move its kitchen stock back first"
has "an ingredient in a recipe can't be deleted" "$(sql "update products set deleted_at=now() where id='$ING'")" "recipe"
SOUP=$(product "Soup $R" bowl 100); STEW=$(product "Stew $R" plate 100)
sql "update products set made_to_order=true where id='$STEW'" >/dev/null
has "a kitchen link to a made-to-order dish is refused" "$(sql "insert into products (business_id, name, category, unit, sold_to_customers, ingredient_of) values ('$B1','x','x','L',false,'$STEW')")" "counted product for sale"
ok "link soup" "$(as owner "select move_to_ingredients('$SOUP', 0.1)" 2>&1 | grep -q 'Only 0' && sql "select fn_kitchen_row('$SOUP')")"
has "a dish with a kitchen copy can't become made to order" "$(sql "update products set made_to_order=true where id='$SOUP'")" "kitchen"

echo "--- deleting a product with an empty kitchen copy unlinks it"
SUGAR=$(product "Sugar $R" kg 150); buy $SUGAR 5 100
ok "move 1 kg" "$(as owner "select move_to_ingredients('$SUGAR', 1)")"
SK=$(one "select id from products where ingredient_of='$SUGAR'")
ok "move it back" "$(as owner "select move_from_ingredients('$SK', 1)")"
sql "update products set stock=0 where id='$SUGAR'" >/dev/null   # as a count to 0 would
ok "delete sugar (kitchen empty)" "$(sql "update products set deleted_at=now() where id='$SUGAR' returning id")"
eq "the kitchen copy is now a plain ingredient" "$(sql "select ingredient_of is null from products where id='$SK'")" "t"
rebase
buy $SK 2 60
rebase
has "nothing can be moved into the deleted product" "$(as owner "select move_from_ingredients('$SK', 1)")" "isn't linked"
same "after refusing a move into a deleted product"

echo "--- permissions"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B1','Rider','ingredients.view',true) on conflict (business_id, role, permission) do update set granted=true" >/dev/null
eq "kitchen staff see the ingredient" "$(as rider "select count(*) from products where id='$ING'")" "1"
eq "kitchen staff don't see the milk for sale" "$(as rider "select count(*) from products where id='$MILK'")" "0"
has "kitchen staff can't add without ingredients.create" "$(as rider "insert into products (business_id, name, category, unit, sold_to_customers) values ('$B1','Rice $R','x','kg',false)")" "row-level security"
has "kitchen staff can't move without ingredients.edit" "$(as rider "select move_to_ingredients('$MILK', 1)")" "ERROR"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B1','Rider','ingredients.create',true) on conflict (business_id, role, permission) do update set granted=true" >/dev/null
eq "with ingredients.create they add rice, made an ingredient" "$(as rider "insert into products (business_id, name, category, price, unit, sold_to_customers, show_on_website) values ('$B1','Rice $R','Food',50,'kg',false,true) returning category||'|'||price||'|'||show_on_website")" "Ingredients|0.00|false"
rebase
ok "kitchen staff add beans with 5 kg opening stock at 120" "$(as rider "insert into products (business_id, name, category, cost, stock, unit, sold_to_customers) values ('$B1','Beans $R','x',120,5,'kg',false) returning id")"
eq "it is recorded as opening stock" "$(sql "select type||' '||reason||' '||quantity_adjusted from inventory_adjustments where product_name='Beans $R'")" "Restock Opening stock 5.0"
same "after an ingredient's opening stock"
has "but not a product for sale" "$(as rider "insert into products (business_id, name, category, unit) values ('$B1','Soda $R','x','pc')")" "row-level security"
eq "the cashier doesn't get ingredients.create" "$(as cash "select has_permission('$B1','ingredients.create')")" "f"
eq "the manager has ingredients.edit" "$(as mgr "select has_permission('$B1','ingredients.edit')")" "t"

echo "--- backfill: a recipe line on a product for sale gets its kitchen copy"
YOG=$(product "Yoghurt $R" L 150); CREAM=$(product "Cream $R" L 300)
B2=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$YOG','Yog',1,'L') returning id")
sql "alter table bom_ingredients disable trigger trg_bom_ingredients_only; insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$B2','$CREAM',1,'L'); alter table bom_ingredients enable trigger trg_bom_ingredients_only" >/dev/null
ok "run the backfill" "$(sql "select fn_link_recipe_ingredients()")"
eq "the line names the kitchen cream" "$(sql "select p.ingredient_of = '$CREAM' and p.stock = 0 from bom_ingredients b join products p on p.id=b.product_id where b.bom_id='$B2'")" "t"

echo "--- the owner's example: 50 L at 100, 10 L to mala sold at 200"
M2=$(product "Cow milk $R" L 120); MALA2=$(product "Mala2 $R" L 200)
buy $M2 50 100
rebase
ok "move 10 L" "$(as owner "select move_to_ingredients('$M2', 10)")"
I2=$(one "select id from products where ingredient_of='$M2'")
eq "milk left: 40 L worth 4,000.00" "$(sql "select stock||' '||round(stock*cost,2) from products where id='$M2'")" "40.0 4000.00"
B3=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$MALA2','Mala2',1,'L') returning id")
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$B3','$I2',1,'L')" >/dev/null
ok "make 10 L of mala" "$(as owner "select fn_create_production_batch('$B1','$B3','Mala2',10,'L','Completed','Olive')")"
eq "mala costs 1,000.00" "$(sql "select round(stock*cost,2) from products where id='$MALA2'")" "1000.00"
same "after making"
SALES0=$(books sales); COGS0=$(books cogs)
ok "sell 10 L at 200" "$(sale $MALA2 10 200)"
eq "sales 2,000.00" "$(sql "select ($SALES0) - $(books sales)")" "2000.00"
eq "cost of goods 1,000.00" "$(sql "select $(books cogs) - ($COGS0)")" "1000.00"
same "after selling mala"

echo; echo "$PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
