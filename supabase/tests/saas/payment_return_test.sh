#!/bin/bash
# Coming back from Paystack (20261231053): the attempt carries its charge, for its owner only;
# my_workspaces says how a company stands with paying, to its owner only.
#   DB=payret_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=payret_test C=supabase_db_isms-seedtest bash supabase/tests/saas/payment_return_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")

as admin "select platform_set_maintenance_due('$T', 500, 'Return test')" >/dev/null
CH=$(sql "select id from platform_charges where tenant_id='$T' and status='open' order by created_at desc limit 1")
sql "select platform_start_attempt('$CH','card',null,'RET0001','${UID_OF[owner]}')" >/dev/null
attempt(){ as "$1" "select my_platform_attempt('RET0001')$2" | tail -1; }
eq "the owner's attempt carries its charge" "$(attempt owner "->'charge'->>'id'")" "$CH"
eq "with what is left to pay" "$(attempt owner "->'charge'->>'remaining'")" "500.00"
eq "what it said before is still there" "$(attempt owner "->>'status'")" "pending"
has "a cashier is refused" "$(as cash "select my_platform_attempt('RET0001')")" "Unknown payment."
has "a platform admin who doesn't own it is refused" "$(as admin "select my_platform_attempt('RET0001')")" "Unknown payment."
has "visitors can't call it" "$(sql "set role anon; select my_platform_attempt('RET0001')")" "permission denied"
sql "select platform_attempt_failed('RET0001','Declined')" >/dev/null
eq "after it failed, the charge can be paid again" "$(attempt owner "->'charge'->>'status'")" "open"

sql "update tenant_subscriptions set status='active', billing_cycle='monthly', current_period_end = now() + interval '3 days' where tenant_id='$T'" >/dev/null
billing(){ as "$1" "select w->'billing'$2 from jsonb_array_elements(my_workspaces()->'workspaces') w where w->>'business_id'='$B1'" | tail -1; }
eq "the owner sees the state" "$(billing owner "->>'status'")" "active"
eq "and the due date" "$(sql "select '$(billing owner "->>'period_end'")'::timestamptz::date = (now() + interval '3 days')::date")" "t"
eq "a cashier sees the branch but no billing" "$(billing cash "")" "null"
eq "a manager sees no billing" "$(billing mgr "")" "null"
sql "update tenant_subscriptions set status='awaiting_payment' where tenant_id='$T'" >/dev/null
eq "waiting for the first payment" "$(billing owner "->>'status'")" "awaiting_payment"

sql "update tenant_subscriptions set status='active' where tenant_id='$T'" >/dev/null
eq "Console Home knows the date of a busy company" "$(as admin "select (b->>'period_end') is not null from jsonb_array_elements(platform_home_stats()->'busiest') b where b->>'tenant_id'='$T'" | tail -1)" "t"

echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
