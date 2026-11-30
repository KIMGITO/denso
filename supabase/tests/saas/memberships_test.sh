#!/bin/bash
# One login, many businesses (20261220001): each business keeps its own worker record and role,
# invitations never change an existing account, removal closes one membership only, switching
# is checked on the server, and nothing crosses between businesses.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/memberships_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[zed]=a6000000-0000-0000-0000-000000000000     # owner of Zed Co
UID_OF[pat]=a9000000-0000-0000-0000-000000000000     # platform admin, owner of Yan Co
UID_OF[mo]=a5000000-0000-0000-0000-000000000000      # works in three businesses
UID_OF[nina]=a4000000-0000-0000-0000-000000000000    # never used ISMS before
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000   # Main (Olive), branch 1
B2=b2000000-0000-0000-0000-000000000000   # Main, branch 2
B3=b3000000-0000-0000-0000-000000000000   # Zed Co
B4=b4000000-0000-0000-0000-000000000000   # Yan Co
U_MO=a5000000-0000-0000-0000-000000000000
U_ZED=a6000000-0000-0000-0000-000000000000
U_PAT=a9000000-0000-0000-0000-000000000000
U_CASH=00000000-0000-0000-0000-0000000000a2
U_MGR=00000000-0000-0000-0000-0000000000a1
code_of(){ jq -r .code <<<"$1"; }
asv(){ local who=$1; shift; as "$who" "\\set VERBOSITY verbose
$1"; }

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[zed]}','zed@t.test','authenticated','authenticated'),
 ('${UID_OF[pat]}','pat@t.test','authenticated','authenticated'),
 ('${UID_OF[mo]}','mo@t.test','authenticated','authenticated'),
 ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
-- The sign-up trigger makes each account's profile (id = sign-in id); name them.
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('$U_ZED','${UID_OF[zed]}','x','zed@t.test'), ('$U_PAT','${UID_OF[pat]}','x','pat@t.test'),
 ('$U_MO','${UID_OF[mo]}','x','mo@t.test'), ('${UID_OF[stranger]}','${UID_OF[stranger]}','x','stranger@t.test') ON CONFLICT DO NOTHING;
UPDATE public.users SET name = 'Zed Zulu' WHERE id = '$U_ZED';
UPDATE public.users SET name = 'Pat Platform' WHERE id = '$U_PAT';
UPDATE public.users SET name = 'Mo Multi', phone = '+254700000500' WHERE id = '$U_MO';
UPDATE public.users SET name = 'Sam Stranger' WHERE id = '${UID_OF[stranger]}';
UPDATE public.users SET verified_email = email
 WHERE auth_user_id IN ('${UID_OF[zed]}','${UID_OF[pat]}','${UID_OF[mo]}','${UID_OF[stranger]}','${UID_OF[owner]}');
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[pat]}', 'Pat') ON CONFLICT DO NOTHING;
-- Two more companies, each with its owner (the owner membership makes the company).
INSERT INTO public.businesses (id, name) VALUES ('$B3','Zed Co'), ('$B4','Yan Co') ON CONFLICT DO NOTHING;
INSERT INTO public.business_memberships (business_id, user_id, role, status) VALUES
 ('$B3','$U_ZED','Owner','Active'),
 ('$B4','$U_PAT','Owner','Active') ON CONFLICT DO NOTHING;
UPDATE public.tenant_subscriptions SET plan_code = 'pro_plus', status = 'active', billing_cycle = 'manual', trial_ends_at = NULL, current_period_end = NULL;
UPDATE public.employees SET phone = '+254700000100' WHERE business_id = '$B1' AND user_id = '$U_CASH';
DELETE FROM public.rate_limits;" >/dev/null
eq "three separate companies" "$(sql "select count(distinct tenant_id) from businesses where id in ('$B1','$B3','$B4')")" "3"

echo "--- 2. an existing user joins two more businesses"
I=$(as owner "select create_invitation('$B1','Mo','mo@t.test',null,'Manager')")
has "Mo joins Main as Manager" "$(as mo "select use_code('$(code_of "$I")')")" '"status": "joined"'
I=$(as zed "select create_invitation('$B3','Moses M','mo@t.test','+254700000999','Cashier')")
C3=$(code_of "$I")
has "Mo joins Zed Co as Cashier" "$(as mo "select use_code('$C3')")" '"status": "joined"'
I=$(as pat "select create_invitation('$B4','Mo','mo@t.test',null,'Inventory Manager')")
has "and Yan Co as Inventory Manager" "$(as mo "select use_code('$(code_of "$I")')")" '"status": "joined"'
eq "one account, no copies" "$(sql "select count(*) from users where lower(email)='mo@t.test'")|$(sql "select count(*) from auth.users where lower(email)='mo@t.test'")" "1|1"
eq "the account kept its own name and phone" "$(sql "select name||'|'||phone from users where id='$U_MO'")" "Mo Multi|+254700000500"
eq "a record in each business" "$(sql "select count(*) from employees where user_id='$U_MO' and deleted_at is null")" "3"

echo "--- 12. a used invitation can't be used again"
has "second use of the same code" "$(as mo "select use_code('$C3')")" "wrong, used or expired"

echo "--- 3/4. three businesses, a different role in each"
W=$(as mo "select my_workspaces()")
eq "three workspaces" "$(jq '.workspaces|length' <<<"$W")" "3"
eq "roles per business" "$(jq -r '[.workspaces[]|.company+":"+.role]|sort|join(",")' <<<"$W")" "Main:Manager,Yan Co:Inventory Manager,Zed Co:Cashier"
eq "not a platform admin" "$(jq .platform_admin <<<"$W")" "false"
P=$(sql "select permission from unnest((select permissions from role_default_permissions where role='Manager')) permission
         except select unnest((select permissions from role_default_permissions where role='Cashier')) limit 1")
eq "manager right ($P) in Main" "$(as mo "select has_permission('$B1','$P')")" "t"
eq "not carried into Zed Co, where Mo is a cashier" "$(as mo "select has_permission('$B3','$P')")" "f"
eq "Zed Co's owner can manage Zed Co" "$(as zed "select has_permission('$B3','staff.update')")" "t"
eq "but nothing in Main" "$(as zed "select has_permission('$B1','customers.view')")" "f"

echo "--- 5. platform admin who also owns a business"
eq "Pat is a platform admin" "$(as pat "select (my_workspaces()->>'platform_admin')")" "true"
eq "and owns Yan Co" "$(as pat "select my_workspaces()->'workspaces'->0->>'role'")" "Owner"
eq "platform admin sees no other business's data" "$(as pat "select count(*) from employees where business_id='$B1'")" "0"
eq "and has no permission there" "$(as pat "select has_permission('$B1','customers.view')")" "f"
eq "a business owner is not a platform admin" "$(as owner "select is_platform_admin()")" "f"
has "an owner can't use console functions" "$(as owner "select platform_overview()")" "Only the platform admin"

echo "--- 6/10/11. switching is checked on the server"
has "Mo opens Zed Co as Cashier" "$(as mo "select open_workspace('$B3')")" '"role": "Cashier"'
has "Zed can't open Main" "$(as zed "select open_workspace('$B1')")" "not a member"
has "a stranger can't open anything" "$(as stranger "select open_workspace('$B1')")" "not a member"
eq "a stranger reads no workers" "$(as stranger "select count(*) from employees")" "0"
has "a stranger can't read a team" "$(as stranger "select get_team('$B1')")" "not in this business"
has "Zed can't edit Main's cashier by changing the id" "$(as zed "select save_team_member('$B1','$U_CASH','{\"name\":\"Hacked\"}')")" "not in this business"
eq "Zed's direct update of Main's workers changes nothing" "$(as zed "update employees set name='Hacked' where business_id='$B1' returning id" | grep -c .)" "0"
has "Zed can't add himself to Main" "$(as zed "insert into business_memberships (business_id,user_id,role,status) values ('$B1','$U_ZED','Cashier','Active')")" "row-level security"
has "Zed can't invite into Main" "$(as zed "select create_invitation('$B1','x','x@t.test',null,'Cashier')")" "permission to invite"
eq "a cashier in Zed Co (Mo) can't see Zed Co's pay" "$(as mo "select count(*) from employee_pay where business_id='$B3'")" "0"

echo "--- 15/16/17. saving a worker"
R=$(as owner "select save_team_member('$B1','$U_MO','{\"name\":\"Mo (Main)\",\"employee_number\":\"M-001\",\"job_title\":\"Shift lead\",\"department\":\"Front\",\"employment_status\":\"Active\",\"work_schedule\":\"Mon-Fri 8-5\",\"started_on\":\"2026-11-01\",\"salary\":\"25000.5\",\"pay_period\":\"Monthly\"}')")
has "saved, the answer is the saved worker" "$R" '"employee_number": "M-001"'
has "pay rounded to the cent" "$R" '"salary": 25000.50'
eq "Main's rename stays in Main (Zed Co shows the account name)" "$(sql "select name from employees where user_id='$U_MO' and business_id='$B3'")|$(sql "select name from users where id='$U_MO'")" "Mo Multi|Mo Multi"
has "an empty name is refused, on the name box" "$(as owner "select save_team_member('$B1','$U_MO','{\"name\":\"  \"}')")" "HINT:  field:name"
has "a bad phone is refused, on the phone box" "$(as owner "select save_team_member('$B1','$U_MO','{\"phone\":\"0712\"}')")" "HINT:  field:phone"
D=$(asv owner "select save_team_member('$B1','$U_MO','{\"phone\":\"+254700000100\"}')")
has "14. a phone used by a co-worker is a duplicate (23505)" "$D" "23505"
has "named in words" "$D" "already used by Carl Cashier"
has "on the phone box" "$D" "field:phone"
ok "14. the same phone at another company is fine" "$(as zed "select save_team_member('$B3','$U_MO','{\"phone\":\"+254700000100\"}')")"
ok "a second branch number for Carl" "$(as owner "select save_team_member('$B1','$U_CASH','{\"employee_number\":\"C-1\"}')")"
has "17. employee number taken (any case)" "$(as owner "select save_team_member('$B1','$U_MGR','{\"employee_number\":\"m-001\"}')")" "already given to Mo (Main)"
has "also across the company's branches" "$(as owner "select save_team_member('$B2','$U_CASH','{\"employee_number\":\"M-001\"}')")" "field:employee_number"
has "a direct table write can't share a number either" "$(as owner "update employees set employee_number='m-001' where business_id='$B1' and user_id='$U_MGR'")" "employees_business_employee_number_excl"
ok "another company may use the same number" "$(as zed "select save_team_member('$B3','$U_MO','{\"employee_number\":\"M-001\"}')")"
has "a bad status" "$(as owner "select save_team_member('$B1','$U_MO','{\"employment_status\":\"Left\"}')")" "remove them from the branch"
has "a bad date" "$(as owner "select save_team_member('$B1','$U_MO','{\"started_on\":\"soon\"}')")" "field:started_on"
has "negative pay" "$(as owner "select save_team_member('$B1','$U_MO','{\"salary\":-5}')")" "field:salary"
has "a failed save changes nothing" "$(sql "select job_title from employees where user_id='$U_MO' and business_id='$B1'")" "Shift lead"
has "a cashier can't edit others" "$(as cash "select save_team_member('$B1','$U_MO','{\"name\":\"X\"}')")" "permission to change other workers"
has "or their own employment details" "$(as cash "select save_team_member('$B1','$U_CASH','{\"job_title\":\"Boss\"}')")" "changed by the business"
has "nobody changes their own role" "$(as owner "select save_team_member('$B1','00000000-0000-0000-0000-0000000000a0','{\"role\":\"Cashier\"}')")" "field:role"
has "the owner's role stays" "$(as owner "select save_team_member('$B1','$U_MO','{\"role\":\"Owner\"}')")" "owner's role"
eq "a cashier can't read pay" "$(as cash "select count(*) from employee_pay")|$(as cash "select get_team('$B1')->0->'pay'")" "0|null"
eq "the owner can" "$(as owner "select salary from employee_pay p join employees e on e.id=p.employee_id where e.user_id='$U_MO' and e.business_id='$B1'")" "25000.50"
eq "the audit trail says pay changed, without the amount" "$(sql "select count(*) from audit_logs where action='UPDATE_PAY' and details::text not like '%25000%'")" "1"
has "nobody writes pay directly" "$(as owner "update employee_pay set salary = 1")" "permission denied"
ok "a cashier changes their own name" "$(as cash "select save_team_member('$B1','$U_CASH','{\"name\":\"Carl C\"}')")"
eq "their account follows, and branch 2 too (it had the old name)" "$(sql "select name from users where id='$U_CASH'")|$(sql "select name from employees where user_id='$U_CASH' and business_id='$B2' and deleted_at is null group by name")" "Carl C|Carl C"
ok "Mo renames his account" "$(as mo "update users set name='Mo M' where id='$U_MO'")"
eq "businesses that wrote their own name keep it" "$(sql "select string_agg(name, ',' order by name) from employees where user_id='$U_MO' and deleted_at is null")" "Mo (Main),Mo M,Mo M"
ok "the old call (older apps) still saves" "$(as owner "select update_team_member('$B1','$U_MO','Mo (Main)','+254700000501',null,null)")"
eq "only in this business" "$(sql "select phone from users where id='$U_MO'")" "+254700000500"
T=$(as owner "select get_team('$B1')")
has "the team list carries the record" "$T" '"job_title": "Shift lead"'
eq "and no support visitors or removed people" "$(jq 'length' <<<"$T")" "$(sql "select count(*) from business_memberships where business_id='$B1' and status='Active' and role::text<>'Support'")"

echo "--- C. already in the business"
has "inviting a member again is refused" "$(as owner "select create_invitation('$B1','Mo','mo@t.test',null,'Cashier')")" "already in this business"
# A stale invitation (made before they joined another way) must not change their role.
sql "INSERT INTO invitations (business_id, name, email, role, invitation_token, status, expires_at)
     VALUES ('$B1','Mo','mo@t.test','Cashier', fn_code_hash('STALEAAA'), 'Pending', now() + interval '1 day')" >/dev/null
has "a stale invitation says they're already in" "$(as mo "select use_code('STALEAAA')")" '"status": "already_member"'
eq "and their role is unchanged" "$(sql "select role from business_memberships where business_id='$B1' and user_id='$U_MO'")" "Manager"
eq "the stale invitation is used up" "$(sql "select count(*) from invitations where business_id='$B1' and email='mo@t.test'")" "0"

echo "--- 13. expired invitations"
I=$(as owner "select create_invitation('$B1','Late','late@t.test',null,'Cashier')")
sql "update invitations set expires_at = now() - interval '1 minute' where id='$(jq -r .id <<<"$I")'" >/dev/null
has "an expired code is refused" "$(sql "set role anon; select check_code('$(code_of "$I")')")" "wrong, used or expired"

echo "--- 1. a new person joins (first sign-up)"
I=$(as owner "select create_invitation('$B1','Nina N','nina@t.test','+254700000777','Cashier')")
sql "INSERT INTO auth.users (id, email, aud, role, raw_user_meta_data) VALUES
     ('${UID_OF[nina]}','nina@t.test','authenticated','authenticated','{\"name\":\"Nina New\"}') ON CONFLICT DO NOTHING;
     INSERT INTO public.users (id, auth_user_id, name, email) VALUES ('${UID_OF[nina]}','${UID_OF[nina]}','Nina New','nina@t.test') ON CONFLICT DO NOTHING;
     UPDATE public.users SET verified_email = email WHERE auth_user_id='${UID_OF[nina]}'" >/dev/null
has "she accepts at sign-up" "$(as nina "select accept_invitation_with_token('$(code_of "$I")','${UID_OF[nina]}','Nina New','+254700000777')")" "t"
eq "member as Cashier" "$(as nina "select my_workspaces()->'workspaces'->0->>'role'")" "Cashier"
eq "with a worker record carrying the inviter's phone" "$(sql "select name||'|'||phone from employees where business_id='$B1' and user_id=(select id from users where auth_user_id='${UID_OF[nina]}')")" "Nina New|+254700000777"
has "someone else can't take her invitation" "$(as stranger "select accept_invitation_with_token('$(code_of "$(as owner "select create_invitation('$B1','Nina2','nina2@t.test',null,'Cashier')")")','${UID_OF[stranger]}','x',null)")" "another email"

echo "--- 8. removed from one business"
ok "Zed removes Mo" "$(as zed "delete from business_memberships where business_id='$B3' and user_id='$U_MO'")"
eq "Mo is out of Zed Co at once" "$(as mo "select has_permission('$B3','pos.create_sale')")|$(as mo "select count(*) from employees where business_id='$B3'")" "f|0"
has "and can't open it" "$(as mo "select open_workspace('$B3')")" "not a member"
eq "the other two remain, roles intact" "$(as mo "select string_agg(w->>'role', ',' order by w->>'role') from jsonb_array_elements(my_workspaces()->'workspaces') w")" "Inventory Manager,Manager"
eq "Zed Co's record is kept, closed" "$(sql "select employment_status||'|'||(deleted_at is not null) from employees where user_id='$U_MO' and business_id='$B3'")" "Left|true"
eq "the account stays" "$(sql "select count(*) from users where id='$U_MO'")" "1"
has "Zed's team no longer lists Mo" "$(as zed "select get_team('$B3')")" "Zed Zulu"
eq "nor does it" "$(as zed "select get_team('$B3')::text like '%Mo M%'")" "f"
I=$(as zed "select create_invitation('$B3','Mo','mo@t.test',null,'Rider')")
has "invited back" "$(as mo "select use_code('$(code_of "$I")')")" '"status": "joined"'
eq "the same record reopens with the new role" "$(sql "select count(*)||'|'||max(role::text)||'|'||max(employment_status) from employees where user_id='$U_MO' and business_id='$B3' and deleted_at is null")" "1|Rider|Active"

echo "--- 9. leaving every business"
has "the owner can't leave" "$(as owner "select leave_business('$B1')")" "owner can't leave"
for b in $B1 $B3 $B4; do ok "Mo leaves $b" "$(as mo "select leave_business('$b')")"; done
eq "no workspaces left" "$(as mo "select jsonb_array_length(my_workspaces()->'workspaces')")" "0"
eq "the sign-in account is kept" "$(sql "select count(*) from auth.users where id='${UID_OF[mo]}'")|$(sql "select count(*) from users where id='$U_MO'")" "1|1"
eq "every record kept for the books" "$(sql "select count(*) from employees where user_id='$U_MO'")" "3"
has "leaving twice" "$(as mo "select leave_business('$B1')")" "not a member"

echo "--- grants"
eq "no anon access to the new functions" "$(sql "select count(*) from pg_proc where proname in ('save_team_member','get_team','my_workspaces','open_workspace','leave_business') and has_function_privilege('anon', oid, 'EXECUTE')")" "0"
eq "internal helpers are not callable from the app" "$(sql "select count(*) from pg_proc where proname in ('fn_field_error','fn_team_member_json','fn_sync_employee','finish_invitation') and has_function_privilege('authenticated', oid, 'EXECUTE')")" "0"

echo
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
