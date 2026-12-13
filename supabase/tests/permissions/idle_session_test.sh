#!/bin/bash
# Staff sessions unused for 12 hours are refused by the database (20261231043_idle_sessions.sql).
#   C=supabase_db_isms-seedtest DB=idle_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=idle_test bash supabase/tests/permissions/idle_session_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
SID=5e550000-0000-4000-8000-000000000001
OWNER=1d1e0000-0000-4000-8000-000000000001   # a login of its own; the check needs no business
CLAIMS="{\"sub\":\"$OWNER\",\"role\":\"authenticated\",\"session_id\":\"$SID\"}"
# Run SQL as the owner over this session.
me(){ sql "SET request.jwt.claims = '$CLAIMS'; SET role authenticated; $1"; }
live(){ me "select public.session_is_live()"; }
age(){ sql "update public.staff_sessions set last_active_at = now() - interval '$1' where session_id = '$SID'" >/dev/null; }

# The sign-in this session belongs to.
sql "insert into auth.users (id, email, aud, role) values ('$OWNER', 'idle-owner@t.test', 'authenticated', 'authenticated') on conflict do nothing;" >/dev/null
sql "insert into auth.sessions (id, user_id) values ('$SID', '$OWNER') on conflict (id) do nothing;" >/dev/null
sql "delete from public.staff_sessions where session_id = '$SID'" >/dev/null 2>&1

eq  "a session that never reported (shop customer, older app) is live" "$(live)" "t"
ok  "staff report use" "$(me "select public.touch_session()")"
eq  "one row for the session" "$(sql "select count(*) from public.staff_sessions where session_id = '$SID'")" "1"
ok  "reporting again is fine" "$(me "select public.touch_session()")"
eq  "still one row" "$(sql "select count(*) from public.staff_sessions where session_id = '$SID'")" "1"
age "11 hours 59 minutes"; eq "11h59 unused is live" "$(live)" "t"
# The app reports at most every 5 minutes, so the database waits 5 more: the app always signs out
# first and can say why.
age "12 hours 4 minutes";  eq "12h04 is still live (the app has signed out by then)" "$(live)" "t"
age "12 hours 6 minutes";  eq "12h06 unused is refused" "$(live)" "f"
has "every API request is refused" "$(me "select public.check_request_session()")" "session_revoked"
has "so the app cannot revive it over the API (the check runs first)" "$(me "select public.check_request_session(); select public.touch_session();")" "session_revoked"
has "a signed-out visitor cannot report" "$(sql "SET role anon; select public.touch_session()")" "permission denied"
has "staff cannot read the table" "$(me "select * from public.staff_sessions")" "permission denied"
has "staff cannot edit the table" "$(me "update public.staff_sessions set last_active_at = now()")" "permission denied"
sql "delete from auth.sessions where id = '$SID'" >/dev/null
eq  "signing out removes the row" "$(sql "select count(*) from public.staff_sessions where session_id = '$SID'")" "0"

echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
