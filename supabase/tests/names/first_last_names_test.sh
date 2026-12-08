#!/bin/bash
# 20261231018: people have a first and last name; `name` is always "First Last".
#   DB=names_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=names_test C=supabase_db_isms-seedtest bash supabase/tests/names/first_last_names_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
DB=${DB:-names_test}
source "$HERE/../promotions/lib.sh"
B=b1000000-0000-0000-0000-000000000000
row(){ sql "select concat_ws('|', first_name, coalesce(last_name,'-'), name) from $1 where id='$2'"; }

echo "--- old records were split"
eq "no user without a first name" "$(sql "select count(*) from users where first_name is null")" "0"
eq "no customer without a first name" "$(sql "select count(*) from customers where first_name is null")" "0"
eq "split matches name everywhere" "$(sql "select count(*) from customers where name <> concat_ws(' ', first_name, last_name)")" "0"

echo "--- customers"
C1=$(sql "insert into customers (business_id,name,phone) values ('$B','  mary   ann wanjiku ','0711000001') returning id")
eq "only name given: first word / rest, capitalised" "$(row customers $C1)" "Mary|Ann Wanjiku|Mary Ann Wanjiku"
C2=$(sql "insert into customers (business_id,name,first_name,last_name,phone) values ('$B','x','mary ann','wanjiku','0711000002') returning id")
eq "parts given: kept as typed, name follows" "$(row customers $C2)" "Mary Ann|Wanjiku|Mary Ann Wanjiku"
C3=$(sql "insert into customers (business_id,name,phone,customer_type) values ('$B','Acme Hardware Ltd','0711000003','business') returning id")
eq "business customer: whole name is the first name" "$(row customers $C3)" "Acme Hardware Ltd|-|Acme Hardware Ltd"
sql "update customers set name='John Otieno' where id='$C2'" >/dev/null
eq "old code renames: split again" "$(row customers $C2)" "John|Otieno|John Otieno"
sql "update customers set first_name='Jane', last_name=null where id='$C2'" >/dev/null
eq "last name optional" "$(row customers $C2)" "Jane|-|Jane"
sql "update customers set first_name='' where id='$C2'" >/dev/null
eq "blank first name is refused (kept)" "$(row customers $C2)" "Jane|-|Jane"
has "cashier without customers.update can't rename by parts" "$(as cash "update customers set first_name='Hacker' where id='$C1'")" "not allow"

echo "--- users / staff"
OWN=00000000-0000-0000-0000-0000000000a0
ok "save_team_member with parts" "$(as owner "select save_team_member('$B','$OWN','{\"first_name\":\"Grace Wairimu\",\"last_name\":\"Kamau\"}')")"
eq "user parts kept" "$(sql "select concat_ws('|', first_name, last_name, name) from users where id='$OWN'")" "Grace Wairimu|Kamau|Grace Wairimu Kamau"
eq "employee record follows" "$(sql "select concat_ws('|', first_name, last_name, name) from employees where business_id='$B' and user_id='$OWN' and deleted_at is null")" "Grace Wairimu|Kamau|Grace Wairimu Kamau"
ok "save_team_member with old name" "$(as owner "select save_team_member('$B','$OWN','{\"name\":\"Peter Mwangi\"}')")"
eq "old name split" "$(sql "select concat_ws('|', first_name, last_name, name) from users where id='$OWN'")" "Peter|Mwangi|Peter Mwangi"
has "first name required" "$(as owner "select save_team_member('$B','$OWN','{\"first_name\":\" \"}')")" "first name"

echo "--- invitations"
R=$(as owner "select create_invitation('$B', '', 'new.worker@example.com', '0711222333', 'Cashier', null, 'Ann', 'Njeri')")
ok "invite with parts" "$R"
eq "invite parts" "$(sql "select concat_ws('|', first_name, last_name, name) from invitations where email='new.worker@example.com'")" "Ann|Njeri|Ann Njeri"

echo "--- sign-up"
sql "insert into auth.users (id, email, aud, role, raw_user_meta_data) values ('a9000000-0000-0000-0000-000000000001','g@example.com','authenticated','authenticated','{\"given_name\":\"Wanjiru\",\"family_name\":\"Otieno\"}')" >/dev/null
eq "Google given/family names" "$(sql "select concat_ws('|', first_name, last_name, name) from users where id='a9000000-0000-0000-0000-000000000001'")" "Wanjiru|Otieno|Wanjiru Otieno"
sql "insert into auth.users (id, email, aud, role, raw_user_meta_data) values ('a9000000-0000-0000-0000-000000000002','o@example.com','authenticated','authenticated','{\"name\":\"Old Style Name\"}')" >/dev/null
eq "old single name split" "$(sql "select concat_ws('|', first_name, last_name, name) from users where id='a9000000-0000-0000-0000-000000000002'")" "Old|Style Name|Old Style Name"

echo "--- suppliers"
S=$(sql "insert into suppliers (business_id, name, first_name, last_name, company, phone, product_supplied) values ('$B','x','Sam','Kariuki','Sam Supplies','0700111444','Flour') returning id")
eq "supplier contact parts" "$(row suppliers $S)" "Sam|Kariuki|Sam Kariuki"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
