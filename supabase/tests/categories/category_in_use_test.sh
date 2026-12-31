#!/bin/bash
# 20261231086: a product or expense category can be deleted (an expense category also renamed)
# only while nothing uses it; deleting the whole company still removes them.
#   DB=cat_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=cat_test C=supabase_db_isms-seedtest bash supabase/tests/categories/category_in_use_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
DB=${DB:-cat_test}
source "$HERE/../promotions/lib.sh"
B=b1000000-0000-0000-0000-000000000000

echo "--- product categories"
sql "insert into product_categories (business_id, name, created_by) values ('$B','empty shelf','t') on conflict do nothing" >/dev/null
P=$(sql "insert into products (business_id, name, category, price, cost, stock) values ('$B','Test loaf','test bread',50,30,0) returning id")
eq "a product's category is saved" "$(sql "select count(*) from product_categories where business_id='$B' and name='test bread'")" "1"
has "in use: delete refused with how many" "$(as owner "delete from product_categories where business_id='$B' and name='test bread'")" "1 product is still in this category"
eq "still there" "$(sql "select count(*) from product_categories where business_id='$B' and name='test bread'")" "1"
ok "unused: owner deletes it" "$(as owner "delete from product_categories where business_id='$B' and name='empty shelf'")"
eq "gone" "$(sql "select count(*) from product_categories where business_id='$B' and name='empty shelf'")" "0"
sql "update products set deleted_at=now() where id='$P'" >/dev/null
ok "only a deleted product left: delete allowed" "$(as owner "delete from product_categories where business_id='$B' and name='test bread'")"
sql "insert into product_categories (business_id, name, created_by) values ('$B','cashier try','t')" >/dev/null
as cash "delete from product_categories where business_id='$B' and name='cashier try'" >/dev/null
eq "cashier without manage_categories deletes nothing (row rules)" "$(sql "select count(*) from product_categories where business_id='$B' and name='cashier try'")" "1"

echo "--- expense categories"
EC=$(sql "insert into expense_categories (business_id, name, status, is_custom) values ('$B','Test fuel','Enabled',true) returning id")
EU=$(sql "insert into expense_categories (business_id, name, status, is_custom) values ('$B','Test unused','Enabled',true) returning id")
ok "unused: renamed" "$(as owner "update expense_categories set name='Test spare' where id='$EU'")"
eq "new name kept" "$(sql "select name from expense_categories where id='$EU'")" "Test spare"
EM=$(sql "insert into expense_categories (business_id, name, status, is_custom) values ('$B','Test perm','Enabled',true) returning id")
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B','Cashier','expenses.view',true),('$B','Cashier','expenses.update',true),('$B','Cashier','expenses.delete',false) on conflict do nothing" >/dev/null
has "soft delete needs expenses.delete, not only update" "$(as cash "update expense_categories set deleted_at=now() where id='$EM'")" "can't delete expense categories"
ok "unused: deleted" "$(as owner "update expense_categories set deleted_at=now() where id='$EU'")"
X=$(sql "insert into expenses (business_id, amount, category, category_id, description, date, staff_name, payment_method) values ('$B',100,'Test fuel','$EC','t',now(),'t','Cash') returning id")
has "used by an expense: rename refused" "$(as owner "update expense_categories set name='Petrol' where id='$EC'")" "can't be renamed"
has "used by an expense: delete refused" "$(as owner "update expense_categories set deleted_at=now() where id='$EC'")" "can't be deleted"
has "used by an expense: hard delete refused too" "$(sql "delete from expense_categories where id='$EC'")" "can't be deleted"
ok "status change on a used one still works" "$(as owner "update expense_categories set status='Disabled' where id='$EC'")"
E2=$(sql "insert into expense_categories (business_id, name, status, is_custom) values ('$B','Test rent','Enabled',true) returning id")
sql "insert into expenses (business_id, amount, category, description, date, staff_name, payment_method) values ('$B',100,'test rent','t',now(),'t','Cash')" >/dev/null
has "used by name only (old expense, no category id): refused" "$(as owner "update expense_categories set deleted_at=now() where id='$E2'")" "can't be deleted"

echo "--- deleting the whole company still works"
B9=b9000000-0000-0000-0000-000000000000
sql "insert into businesses (id, name) values ('$B9','Purge test')" >/dev/null
sql "insert into products (business_id, name, category, price, cost, stock) values ('$B9','x','kept cat',1,1,1)" >/dev/null
E9=$(sql "insert into expense_categories (business_id, name, status, is_custom) values ('$B9','Purge fuel','Enabled',true) returning id")
sql "insert into expenses (business_id, amount, category, category_id, description, date, staff_name, payment_method) values ('$B9',10,'Purge fuel','$E9','t',now(),'t','Cash')" >/dev/null
ok "company delete cascades past both guards" "$(sql "set session_replication_role = origin; delete from businesses where id='$B9'")"
eq "its categories went with it" "$(sql "select (select count(*) from product_categories where business_id='$B9') + (select count(*) from expense_categories where business_id='$B9')")" "0"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
