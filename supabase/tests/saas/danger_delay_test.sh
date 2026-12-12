#!/bin/bash
# Suspend and Delete company wait 3 minutes (20261228002): queued, can be cancelled, then run
# as the admin who started them (by the Console on the dot, or the 1-minute job).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/danger_delay_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
NAME=$(sql "select name from tenants where id='$T'")
status() { sql "select status from tenant_subscriptions where tenant_id='$T'"; }
due() { sql "update platform_pending_actions set run_at = now() - interval '1 second' where tenant_id='$T' and done_at is null and cancelled_at is null"; }
BEFORE=$(status)

echo "--- who and what"
has "an owner can't start it" "$(as owner "select platform_schedule_action('$T','suspend','not paid')")" "Only the platform admin"
has "a reason is needed" "$(as admin "select platform_schedule_action('$T','suspend','')")" "Say why"
has "delete needs the name typed" "$(as admin "select platform_schedule_action('$T','delete','closed','Wrong')")" "Type the company name"
eq "app users can't write the queue" "$(as admin "insert into platform_pending_actions (tenant_id, action, reason, run_at, created_by) values ('$T','suspend','xxx',now(),'${UID_OF[admin]}') returning id" | grep -c 'permission denied')" "1"

echo "--- suspend waits, can be cancelled"
ok "admin starts a suspend" "$(as admin "select platform_schedule_action('$T','suspend','not paid')")"
eq "it runs in 3 minutes" "$(sql "select extract(epoch from run_at - created_at)::int from platform_pending_actions where tenant_id='$T' and done_at is null")" "180"
eq "nothing changed yet" "$(status)" "$BEFORE"
has "only one at a time" "$(as admin "select platform_schedule_action('$T','delete','closed','$NAME')")" "already waiting"
eq "the Console can't run it early" "$(as admin "select platform_run_due_action('$T')->>'ran'")" "false"
eq "nor the job" "$(sql "select run_platform_pending_actions()")" "0"
ok "admin cancels" "$(as admin "select platform_cancel_action('$T')")"
eq "still not suspended" "$(status)" "$BEFORE"
has "cancel twice says so" "$(as admin "select platform_cancel_action('$T')")" "Nothing is waiting"
eq "start and cancel are logged" "$(sql "select count(*) from platform_audit where tenant_id='$T' and action in ('danger_scheduled','danger_cancelled')")" "2"

echo "--- suspend runs when due (Console)"
ok "admin starts again" "$(as admin "select platform_schedule_action('$T','suspend','not paid')")"
due >/dev/null
eq "the Console runs it" "$(as admin "select platform_run_due_action('$T')->>'ran'")" "true"
eq "suspended" "$(status)" "suspended"
eq "logged under the admin" "$(sql "select by_auth_user_id from platform_audit where tenant_id='$T' and action='suspended' order by id desc limit 1")" "${UID_OF[admin]}"
has "can't suspend twice" "$(as admin "select platform_schedule_action('$T','suspend','again')")" "already suspended"
ok "let back in at once" "$(as admin "select platform_set_suspended('$T', false, null)")"

echo "--- delete runs when due (job)"
ok "admin starts a delete" "$(as admin "select platform_schedule_action('$T','delete','closed down','$NAME')")"
eq "not archived yet" "$(sql "select archived_at is null from tenants where id='$T'")" "t"
due >/dev/null
eq "the job runs it" "$(sql "select run_platform_pending_actions()")" "1"
eq "archived, delete date set" "$(sql "select archived_at is not null and purge_after is not null from tenants where id='$T'")" "t"
eq "archived by the admin" "$(sql "select archived_by from tenants where id='$T'")" "${UID_OF[admin]}"
eq "done, no error" "$(sql "select count(*) from platform_pending_actions where tenant_id='$T' and done_at is not null and error is null")" "2"

echo "--- an admin who lost access: it fails, logged"
ok "restore" "$(as admin "select platform_restore_company('$T')")"
ok "admin starts a suspend" "$(as admin "select platform_schedule_action('$T','suspend','not paid')")"
# The owner can't be removed, so the trigger is stepped around to stand in for lost access.
sql "INSERT INTO auth.users (id, email, aud, role) VALUES ('a9100000-0000-0000-0000-000000000000','admin2@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
     INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('a9100000-0000-0000-0000-000000000000', 'Sam') ON CONFLICT DO NOTHING;
     SET session_replication_role = replica; DELETE FROM public.platform_admins WHERE auth_user_id='${UID_OF[admin]}'; SET session_replication_role = origin" >/dev/null
due >/dev/null
eq "the job tries it" "$(sql "select run_platform_pending_actions()")" "1"
has "the error is kept" "$(sql "select error from platform_pending_actions where tenant_id='$T' order by created_at desc limit 1")" "Only the platform admin"
eq "and logged" "$(sql "select count(*) from platform_audit where tenant_id='$T' and action='danger_failed'")" "1"
eq "not suspended" "$(status | grep -c suspended)" "0"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
