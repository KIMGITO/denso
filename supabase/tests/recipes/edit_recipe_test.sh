#!/bin/bash
# 20261231087: update_bom edits a recipe (header and every ingredient line) in one call.
#   DB=rec_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=rec_test C=supabase_db_isms-seedtest bash supabase/tests/recipes/edit_recipe_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
DB=${DB:-rec_test}
source "$HERE/../promotions/lib.sh"
B=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
BREAD=$(sql "insert into products (business_id, name, category, price, cost, stock, unit) values ('$B','Recipe loaf','bread',60,0,0,'loaf') returning id")
FLOUR=$(sql "insert into products (business_id, name, category, price, cost, stock, unit, sold_to_customers) values ('$B','Recipe flour','raw',0,2,100,'kg',false) returning id")
YEAST=$(sql "insert into products (business_id, name, category, price, cost, stock, unit, sold_to_customers) values ('$B','Recipe yeast','raw',0,5,100,'kg',false) returning id")
OTHER=$(sql "insert into products (business_id, name, category, price, cost, stock, unit, sold_to_customers) values ('$B2','Other shop flour','raw',0,2,100,'kg',false) returning id")
BOM=$(sql "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B','$BREAD','Loaf',10,'loaf') returning id")
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$FLOUR',5,'kg')" >/dev/null
lines(){ sql "select string_agg(p.name || ':' || bi.quantity_required::float8, ',' order by p.name) from bom_ingredients bi join products p on p.id = bi.product_id where bi.bom_id='$BOM'"; }

ok "owner edits name, yield and lines" "$(as owner "select update_bom('$BOM','Big loaf','$BREAD',12,'loaf','[{\"product_id\":\"$FLOUR\",\"quantity_required\":6.25,\"unit\":\"kg\"},{\"product_id\":\"$YEAST\",\"quantity_required\":0.5,\"unit\":\"kg\"}]')")"
eq "header saved" "$(sql "select name || '|' || yield_quantity::numeric(14,0) from bill_of_materials where id='$BOM'")" "Big loaf|12"
eq "lines replaced (amounts to 1 decimal, quantity rule)" "$(lines)" "Recipe flour:6.3,Recipe yeast:0.5"
has "another shop's product refused" "$(as owner "select update_bom('$BOM','Big loaf','$BREAD',12,'loaf','[{\"product_id\":\"$OTHER\",\"quantity_required\":1,\"unit\":\"kg\"}]')")" "not a product of this shop"
eq "a refused save changes nothing" "$(lines)" "Recipe flour:6.3,Recipe yeast:0.5"
has "no lines refused" "$(as owner "select update_bom('$BOM','Big loaf','$BREAD',12,'loaf','[]')")" "at least one ingredient"
has "zero amount refused" "$(as owner "select update_bom('$BOM','Big loaf','$BREAD',12,'loaf','[{\"product_id\":\"$FLOUR\",\"quantity_required\":0,\"unit\":\"kg\"}]')")" "above 0"
has "cashier without bom.update refused" "$(as cash "select update_bom('$BOM','Hack','$BREAD',1,'loaf','[{\"product_id\":\"$FLOUR\",\"quantity_required\":1,\"unit\":\"kg\"}]')")" "ERROR"
eq "name unchanged after refusal" "$(sql "select name from bill_of_materials where id='$BOM'")" "Big loaf"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
