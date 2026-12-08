#!/bin/bash
# 20261231014: one code per email per 45 s, even when many requests arrive at the same moment.
# Runs on the throwaway test database (never live):
#   C=supabase_db_isms-seedtest bash supabase/tests/otp/otp_atomic_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
E=race@t.test

sql "delete from otps where email = '$E'" >/dev/null
MIG=$(ls "$HERE"/../../migrations/20261231014_otp_atomic_issue.sql)
docker exec -i "$C" psql -U supabase_admin -d "$DB" -q -v ON_ERROR_STOP=1 < "$MIG" >/dev/null || { echo "migration failed"; exit 1; }

# 20 requests at once: exactly one may send.
for i in $(seq 1 20); do
  ( sql "select otp_issue_wait('$E','signup','code$i')" > "/tmp/otp_race_$i" ) &
done
wait
WON=$(cat /tmp/otp_race_* | grep -c '^0$'); rm -f /tmp/otp_race_*
eq "20 simultaneous requests: exactly one sends" "$WON" "1"
eq "one code row" "$(sql "select count(*) from otps where email='$E'")" "1"

WAIT=$(sql "select otp_issue_wait('$E','signup','later')")
eq "a repeat inside 45 s is told how long to wait" "$([ "$WAIT" -ge 1 ] && [ "$WAIT" -le 45 ] && echo yes)" "yes"
eq "yes/no wrapper says no inside the wait" "$(sql "select otp_issue('$E','signup','again')")" "f"
eq "password reset is separate from sign-up" "$(sql "select otp_issue_wait('$E','password_reset','r1')")" "0"

sql "update otps set created_at = now() - interval '46 seconds' where email='$E' and type='signup'" >/dev/null
eq "after the wait a new code is allowed" "$(sql "select otp_issue_wait('$E','signup','fresh')")" "0"
eq "the new code replaces the old one" "$(sql "select otp_check('$E','signup','fresh', false)")" "t"
eq "the old code no longer works" "$(sql "select otp_check('$E','signup','code1', false)")" "f"

sql "select otp_release('$E','signup','fresh')" >/dev/null
eq "an unsent code can be released" "$(sql "select count(*) from otps where email='$E' and type='signup'")" "0"
eq "then another can be asked for at once" "$(sql "select otp_issue_wait('$E','signup','retry')")" "0"
sql "delete from otps where email = '$E'" >/dev/null

# 20261231015: limits that count only real sends, and the breaker.
MIG2=$(ls "$HERE"/../../migrations/20261231015_email_outage_limits.sql)
docker exec -i "$C" psql -U supabase_admin -d "$DB" -q -v ON_ERROR_STOP=1 < "$MIG2" >/dev/null || { echo "migration 15 failed"; exit 1; }
K=test:peek:$$
sql "delete from rate_limits where key='$K'" >/dev/null
eq "peek: empty key has room" "$(sql "select rate_limit_peek('$K',2,60)")" "t"
sql "select rate_limit_peek('$K',2,60), rate_limit_peek('$K',2,60), rate_limit_peek('$K',2,60)" >/dev/null
eq "peek does not count" "$(sql "select count(*) from rate_limits where key='$K'")" "0"
sql "select rate_limit_bump('$K',60)" >/dev/null
eq "one bump: still room for 2" "$(sql "select rate_limit_peek('$K',2,60)")" "t"
sql "select rate_limit_bump('$K',60)" >/dev/null
eq "two bumps: full" "$(sql "select rate_limit_peek('$K',2,60)")" "f"
sql "update rate_limits set window_start = now() - interval '61 seconds' where key='$K'" >/dev/null
eq "an old window has room again" "$(sql "select rate_limit_peek('$K',2,60)")" "t"
eq "a bump after the window starts at 1" "$(sql "select rate_limit_bump('$K',60)")" "1"
sql "select rate_limit_clear('$K')" >/dev/null
eq "clear forgets the key" "$(sql "select count(*) from rate_limits where key='$K'")" "0"
eq "anon cannot call peek" "$(sql "select has_function_privilege('anon','rate_limit_peek(text,integer,integer)','execute')")" "f"
eq "service role can call bump" "$(sql "select has_function_privilege('service_role','rate_limit_bump(text,integer)','execute')")" "t"
echo "$PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]
