#!/bin/bash
# The Owner always has everything and alone changes Admin; Admin has everything until then
# (20261231083_owner_edits_admin.sql).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/permissions/owner_edits_admin_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
sql(){ docker exec -i $C psql -U supabase_admin -d $DB -tAq -v ON_ERROR_STOP=1 2>&1 <<<"SET client_min_messages = error;
$1"; }
B=b1000000-0000-0000-0000-000000000000
UID_OF[admin]=a4000000-0000-0000-0000-000000000000
sql "INSERT INTO auth.users (id,email,aud,role) VALUES ('${UID_OF[admin]}','adm2@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id,auth_user_id,name,email) VALUES ('${UID_OF[admin]}','${UID_OF[admin]}','Ada Admin','adm2@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.business_memberships (business_id,user_id,role,status) VALUES ('$B','${UID_OF[admin]}','Admin','Active') ON CONFLICT DO NOTHING;
DELETE FROM public.role_permissions WHERE business_id='$B' AND role IN ('Admin','Owner');" >/dev/null
# The Roles screen's save: every permission for the role, ticked or not.
save_admin(){ as "$1" "DELETE FROM role_permissions WHERE business_id='$B' AND role='Admin';
INSERT INTO role_permissions (business_id, role, permission, granted)
SELECT '$B', 'Admin', p, p <> 'customers.export' FROM unnest(ARRAY['customers.view','customers.export','staff.roles']) p;"; }

echo "-- Admin has everything until the Owner changes it"
eq "admin, nothing saved: full access" "$(as admin "select full_access from my_permissions('$B')")" "t"
eq "admin may export customers" "$(as admin "select has_permission('$B','customers.export')")" "t"

echo "-- only the Owner changes Admin"
has "admin can't change Admin" "$(save_admin admin)" "row-level security"
ok  "owner changes Admin" "$(save_admin owner)"
eq "admin is no longer full" "$(as admin "select full_access from my_permissions('$B')")" "f"
eq "admin lost customers.export" "$(as admin "select has_permission('$B','customers.export')")" "f"
eq "admin keeps customers.view" "$(as admin "select has_permission('$B','customers.view')")" "t"
eq "owner still has everything" "$(as owner "select has_permission('$B','customers.export')")" "t"
has "nobody changes Owner" "$(as owner "INSERT INTO role_permissions (business_id, role, permission, granted) VALUES ('$B','Owner','customers.view',false)")" "row-level security"

echo "-- Admin with staff.roles still changes the roles below it"
ok  "admin changes Cashier" "$(as admin "UPDATE role_permissions SET granted = granted WHERE business_id='$B' AND role='Cashier'")"

echo "-- Use standard: removing Admin's rows gives everything back"
ok  "owner clears Admin" "$(as owner "DELETE FROM role_permissions WHERE business_id='$B' AND role='Admin'")"
eq "admin full again" "$(as admin "select full_access from my_permissions('$B')")" "t"

echo "passed $PASS, failed $FAIL"
[ "$FAIL" -eq 0 ]
