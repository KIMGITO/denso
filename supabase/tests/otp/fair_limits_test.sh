#!/bin/bash
# 20261231031: rate_limit_wait says how long to wait; unverified sign-ups are removed after 7 days.
# Runs on the throwaway test database (never live):
#   C=supabase_db_isms-seedtest bash supabase/tests/otp/fair_limits_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"

for M in 20261231015_email_outage_limits 20261231016_create_company_then_pay 20261231031_fair_rate_limits; do
  docker exec -i "$C" psql -U supabase_admin -d "$DB" -q -v ON_ERROR_STOP=1 \
    < "$HERE/../../migrations/$M.sql" >/dev/null || { echo "migration $M failed"; exit 1; }
done

# ── rate_limit_wait ─────────────────────────────────────────────────────────────────────
K=test:wait:$$
sql "delete from rate_limits where key='$K'" >/dev/null
eq "unknown key: no wait" "$(sql "select rate_limit_wait('$K',2,600)")" "0"
sql "select rate_limit_bump('$K',600)" >/dev/null
eq "under the limit: no wait" "$(sql "select rate_limit_wait('$K',2,600)")" "0"
sql "select rate_limit_bump('$K',600)" >/dev/null
W=$(sql "select rate_limit_wait('$K',2,600)")
eq "at the limit: wait is the rest of the window" "$([ "$W" -ge 590 ] && [ "$W" -le 600 ] && echo yes)" "yes"
sql "update rate_limits set window_start = now() - interval '550 seconds' where key='$K'" >/dev/null
W=$(sql "select rate_limit_wait('$K',2,600)")
eq "later in the window: shorter wait" "$([ "$W" -ge 45 ] && [ "$W" -le 50 ] && echo yes)" "yes"
sql "update rate_limits set window_start = now() - interval '601 seconds' where key='$K'" >/dev/null
eq "window over: no wait" "$(sql "select rate_limit_wait('$K',2,600)")" "0"
eq "wait does not count" "$(sql "select count from rate_limits where key='$K'")" "2"
sql "delete from rate_limits where key='$K'" >/dev/null
eq "anon cannot call wait" "$(sql "select has_function_privilege('anon','rate_limit_wait(text,integer,integer)','execute')")" "f"
eq "service role can call wait" "$(sql "select has_function_privilege('service_role','rate_limit_wait(text,integer,integer)','execute')")" "t"

# ── unverified sign-up cleanup ──────────────────────────────────────────────────────────
OLD=d1000000-0000-0000-0000-0000000000a1   # never verified, 8 days old: removed
NEW=d1000000-0000-0000-0000-0000000000a2   # never verified, 2 days old: kept
VER=d1000000-0000-0000-0000-0000000000a3   # verified, 8 days old: kept
GOO=d1000000-0000-0000-0000-0000000000a4   # Google sign-in, 8 days old: kept
INV=d1000000-0000-0000-0000-0000000000a5   # claimed an invitation, 8 days old: kept
ALL="'$OLD','$NEW','$VER','$GOO','$INV'"
cleanup() {
  sql "delete from invitations where claimed_by in ($ALL);
       delete from public.users where auth_user_id in ($ALL);
       delete from auth.users where id in ($ALL);
       delete from otps where email like 'unv-%@t.test'" >/dev/null
}
cleanup
for pair in "$OLD:8" "$NEW:2" "$VER:8" "$GOO:8" "$INV:8"; do
  id=${pair%%:*}; days=${pair##*:}
  sql "insert into auth.users (id, instance_id, aud, role, email, encrypted_password, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
       values ('$id','00000000-0000-0000-0000-000000000000','authenticated','authenticated','unv-${id: -2}@t.test','x',
               now() - interval '$days days', now(), '{}', '{\"name\":\"Unv\"}')
       on conflict (id) do nothing;
       insert into public.users (auth_user_id, name, email, created_at)
       select '$id','Unv','unv-${id: -2}@t.test', now() - interval '$days days'
       where not exists (select 1 from public.users where auth_user_id='$id');" >/dev/null
done
sql "update public.users set verified_email = email where auth_user_id='$VER'" >/dev/null
sql "insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
     values (gen_random_uuid(), '$GOO', 'google-$GOO', 'google', '{}', now(), now())" >/dev/null
BIZ=$(sql "select id from businesses limit 1")
sql "insert into invitations (business_id, name, email, role, status, claimed_by, claimed_at)
     values ('$BIZ','Unv','unv-a5@t.test','Cashier','Pending','$INV', now())" >/dev/null
sql "insert into otps (email, code, type, expires_at, attempts, created_at)
     values ('unv-a1@t.test','x','signup', now() + interval '10 minutes', 0, now())" >/dev/null

sql "select run_unverified_signup_cleanup()" >/dev/null
eq "8-day unverified sign-up removed" "$(sql "select count(*) from auth.users where id='$OLD'")" "0"
eq "its codes removed" "$(sql "select count(*) from otps where email='unv-a1@t.test'")" "0"
eq "2-day unverified sign-up kept" "$(sql "select count(*) from auth.users where id='$NEW'")" "1"
eq "verified account kept" "$(sql "select count(*) from auth.users where id='$VER'")" "1"
eq "Google sign-in kept" "$(sql "select count(*) from auth.users where id='$GOO'")" "1"
eq "invitation claim kept" "$(sql "select count(*) from auth.users where id='$INV'")" "1"
eq "anon cannot run cleanup" "$(sql "select has_function_privilege('anon','run_unverified_signup_cleanup(interval)','execute')")" "f"
cleanup
echo "$PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]
