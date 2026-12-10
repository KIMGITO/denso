#!/bin/bash
# 20261231010: backup records, the runner's key, console screen, restore request, maintenance, watchdog.
# Made-up .test names only. Local test build, never live.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/backups_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
KEY=0123456789abcdef0123456789abcdef0123456789abcdef

sql "
INSERT INTO auth.users (id, email, aud, role, email_confirmed_at) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated', now()),
 ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated', now()) ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
delete from backup_runs; delete from backup_restore_requests; update backup_settings set status_key_hash=null, maintenance=false;" >/dev/null

run() { echo "{\"kind\":\"backup\",\"status\":\"ok\",\"name\":\"$1\",\"taken_at\":\"$2\",\"size_bytes\":1500000,\"verified\":true,\"daily\":false,\"tables\":160,\"rows\":9000}"; }

echo "--- the runner's key"
has "no key set: refused" "$(sql "select record_backup_run('$KEY', '$(run n1 2026-12-03T08:07:00Z)'::jsonb)")" "Not allowed"
has "a short key can't be set" "$(sql "select set_backup_status_key('short')")" "at least 32"
sql "select set_backup_status_key('$KEY')" >/dev/null
has "wrong key refused" "$(sql "select record_backup_run('wrong-wrong-wrong-wrong-wrong-wrong-wrong', '$(run n1 2026-12-03T08:07:00Z)'::jsonb)")" "Not allowed"
ok "right key records a run" "$(sql "select record_backup_run('$KEY', '$(run n1 2026-12-03T08:07:00Z)'::jsonb)")"
ok "same name twice is ignored" "$(sql "select record_backup_run('$KEY', '$(run n1 2026-12-03T08:07:00Z)'::jsonb)")"
eq "one row" "$(sql "select count(*) from backup_runs")" "1"
has "a business user can't read the table" "$(as stranger "select * from backup_runs")" "permission denied"
has "anon can't set the key" "$(sql "set role anon; select set_backup_status_key('$KEY')")" "permission denied"

echo "--- the console"
has "a stranger can't see the overview" "$(as stranger "select platform_backups_overview()")" "Only the platform admin"
has "a stranger can't list" "$(as stranger "select platform_backups_list()")" "Only the platform admin"
eq "old backup is not healthy" "$(as admin "select platform_backups_overview()->>'healthy'")" "false"
sql "select record_backup_run('$KEY', '$(run n2 "$(date -u +%Y-%m-%dT%H:%M:%SZ)")'::jsonb)" >/dev/null
eq "fresh backup is healthy" "$(as admin "select platform_backups_overview()->>'healthy'")" "true"
eq "list shows 2" "$(as admin "select jsonb_array_length(platform_backups_list())")" "2"
sql "select record_backup_run('$KEY', '{\"kind\":\"backup\",\"status\":\"failed\",\"step\":\"dump\"}'::jsonb)" >/dev/null
eq "a failure is counted" "$(as admin "select platform_backups_overview()->>'failures_7d'")" "1"

echo "--- restore request"
has "an unknown backup is refused" "$(as admin "select platform_backup_restore_request('nope', 'x')")" "not listed as verified"
has "preview shows the cost" "$(as admin "select platform_backup_restore_request('n1', null, true)")" "sales_lost"
has "wrong confirmation refused" "$(as admin "select platform_backup_restore_request('n1', '2026-12-03 08:08')")" "Type the backup time"
has "a stranger can't request" "$(as stranger "select platform_backup_restore_request('n1', '2026-12-03 08:07')")" "Only the platform admin"
ok "right confirmation records the request" "$(as admin "select platform_backup_restore_request('n1', '2026-12-03 08:07')")"
has "a second open request is refused" "$(as admin "select platform_backup_restore_request('n1', '2026-12-03 08:07')")" "already open"
has "the tool refuses a backup with no request" "$(sql "select backup_restore_begin('n2')")" "No open restore request"
ok "the tool starts the requested one" "$(sql "select backup_restore_begin('n1')")"
eq "the backup is pinned" "$(sql "select pinned_until > now() from backup_runs where name='n1'")" "t"
eq "cleanup is told to leave it" "$(sql "select backup_pinned_names('$KEY')")" "{n1}"
has "cleanup needs the key" "$(sql "select backup_pinned_names('wrong-wrong-wrong-wrong-wrong-wrong-wrong')")" "Not allowed"
sql "select backup_restore_finish((select id from backup_restore_requests limit 1), true, 'ok')" >/dev/null
eq "request is done" "$(sql "select status from backup_restore_requests limit 1")" "done"
has "a stranger can't call the tool functions" "$(as stranger "select backup_restore_begin('n1')")" "permission denied"

echo "--- maintenance"
eq "off by default" "$(sql "select app_maintenance()")" "f"
sql "select backup_maintenance_set(true)" >/dev/null
eq "on" "$(as stranger "select app_maintenance()")" "t"
has "a new sale is refused (restore = closed)" "$(sql "insert into transactions (id, business_id) select gen_random_uuid(), id from businesses limit 1")" "MAINTENANCE|"
sql "select backup_maintenance_set(false)" >/dev/null
eq "off again" "$(sql "select app_maintenance()")" "f"

echo "--- watchdog"
eq "fresh backup: no problem" "$(sql "select problem is null from ops_watchdog_checks() where check_key='backup:fresh'")" "t"
sql "delete from backup_runs where taken_at > now() - interval '3 hours'" >/dev/null
has "stale backup: problem" "$(sql "select problem from ops_watchdog_checks() where check_key='backup:fresh'")" "No backup for 2 h"
sql "update backup_settings set status_key_hash=null" >/dev/null
eq "runner not set up: no alarm" "$(sql "select problem is null from ops_watchdog_checks() where check_key='backup:fresh'")" "t"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
