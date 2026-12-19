#!/bin/bash
# Branches a worker can work in (20261231070): the owner lets a worker into more branches of the
# company and takes them out again; nobody else can; the person counts as one team seat.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/member_branches_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000   # Main
B2=b2000000-0000-0000-0000-000000000000   # Branch Two (same company)
U_MGR=00000000-0000-0000-0000-0000000000a1
U_OWNER=00000000-0000-0000-0000-0000000000a0
works(){ sql "select count(*) from business_memberships where business_id='$1' and user_id='$2' and status='Active'"; }
seats(){ sql "select fn_tenant_staff_used((select tenant_id from businesses where id='$B1'))"; }

echo "--- setup"
eq "both branches are one company" "$(sql "select count(distinct tenant_id) from businesses where id in ('$B1','$B2')")" "1"
eq "Mary works only in Main" "$(works $B2 $U_MGR)" "0"
SEATS=$(seats)

echo "--- the owner sees and changes branches"
L=$(as owner "select get_member_branches('$B1','$U_MGR')")
has "the list shows Branch Two" "$L" 'Branch Two"'
has "where she doesn't work yet" "$L" '"works_here": false'
has "Branch Two can be changed by the owner" "$L" '"can_change": true'
R=$(as owner "select set_member_branches('$B1','$U_MGR', array['$B2']::uuid[])")
has "adding Branch Two answers with the new list" "$R" '"works_here": true'
eq "Mary now works in Branch Two" "$(works $B2 $U_MGR)" "1"
eq "with the same role" "$(sql "select role from business_memberships where business_id='$B2' and user_id='$U_MGR'")" "Manager"
eq "and a worker record there" "$(sql "select count(*) from employees where business_id='$B2' and user_id='$U_MGR' and deleted_at is null")" "1"
eq "still one seat" "$(seats)" "$SEATS"
ok "saving the same list again changes nothing" "$(as owner "select set_member_branches('$B1','$U_MGR', array['$B2']::uuid[])")"
eq "still in Branch Two once" "$(works $B2 $U_MGR)" "1"

echo "--- only people allowed to manage the team"
has "a cashier can't change branches" "$(as cash "select set_member_branches('$B1','$U_MGR', '{}'::uuid[])")" "permission"
eq "Mary is still in Branch Two" "$(works $B2 $U_MGR)" "1"
has "a cashier can't read them either" "$(as cash "select get_member_branches('$B1','$U_MGR')")" "permission"
has "the owner's own branches aren't changed here" "$(as owner "select set_member_branches('$B1','$U_OWNER', '{}'::uuid[])")" "owner already works"
has "a branch of another company is refused" "$(as owner "select set_member_branches('$B1','$U_MGR', array[gen_random_uuid()])")" "not in this company"

echo "--- removing a branch"
R=$(as owner "select set_member_branches('$B1','$U_MGR', '{}'::uuid[])")
ok "removing Branch Two works" "$R"
eq "Mary is out of Branch Two" "$(works $B2 $U_MGR)" "0"
eq "her worker record there is closed" "$(sql "select count(*) from employees where business_id='$B2' and user_id='$U_MGR' and deleted_at is null")" "0"
eq "she still works in Main" "$(works $B1 $U_MGR)" "1"

echo "--- grants"
eq "no anon access" "$(sql "select count(*) from pg_proc where proname in ('get_member_branches','set_member_branches') and has_function_privilege('anon', oid, 'EXECUTE')")" "0"
eq "signed-in people may call them (the functions check permission)" "$(sql "select count(*) from pg_proc where proname in ('get_member_branches','set_member_branches') and has_function_privilege('authenticated', oid, 'EXECUTE')")" "2"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
