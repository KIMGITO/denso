#!/bin/bash
# 20261231034: Google sign-in for staff (staff_google_find / staff_google_finish) and the rule that
# a taken phone stops a staff sign-up with nothing saved.
# Runs on the throwaway test database (never live):
#   C=supabase_db_isms-seedtest bash supabase/tests/otp/staff_google_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"

docker exec -i "$C" psql -U supabase_admin -d "$DB" -q -v ON_ERROR_STOP=1 \
  < "$HERE/../../migrations/20261231034_staff_google_sign_in.sql" >/dev/null || { echo "migration failed"; exit 1; }

T=$$
NEWU(){ # NEWU <email> <meta json>: makes an auth user (handle_new_user runs), prints its id
  sql "insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
       values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '$1', 'x', '$2'::jsonb, '{}'::jsonb, now(), now())
       returning id" | head -1
}
cleanup(){ sql "delete from auth.users where email like '%-$T@g.test'" >/dev/null; }
cleanup

# ── find ────────────────────────────────────────────────────────────────────────────
eq "no account: null" "$(sql "select staff_google_find('none-$T@g.test') is null")" "t"
A=$(NEWU "a-$T@g.test" '{"first_name":"Ann"}')
eq "found, not verified" "$(sql "select staff_google_find('A-$T@G.test ')->>'verified'")" "false"
C1=$(NEWU "c-$T@g.test" '{"account_type":"customer"}')
eq "customer login is marked" "$(sql "select staff_google_find('c-$T@g.test')->>'customer'")" "true"

# ── finish without scrub: verified + google_sub ──────────────────────────────────────
sql "select staff_google_finish('$A', 'sub-a', false)" >/dev/null
eq "email now verified" "$(sql "select account_email_verified('$A')")" "t"
eq "google_sub kept server-side" "$(sql "select raw_app_meta_data->>'google_sub' from auth.users where id='$A'")" "sub-a"
eq "find says verified" "$(sql "select staff_google_find('a-$T@g.test')->>'verified'")" "true"

# ── finish with scrub: claims dropped, sessions ended, verified ──────────────────────
B=$(NEWU "b-$T@g.test" '{}')
BIZ=$(sql "select id from businesses limit 1")
if [ -n "$BIZ" ]; then
  INV=$(sql "insert into invitations (business_id, name, email, role, status, claimed_by, claimed_at, invitation_token)
             values ('$BIZ', 'Bee', 'b-$T@g.test', 'Cashier', 'Pending', '$B', now(), 'tok-$T') returning id" 2>&1 | head -1)
fi
sql "insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), '$B', now(), now())" >/dev/null
sql "select staff_google_finish('$B', 'sub-b', true)" >/dev/null
eq "scrub: verified" "$(sql "select account_email_verified('$B')")" "t"
eq "scrub: sessions ended" "$(sql "select count(*) from auth.sessions where user_id='$B'")" "0"
if [[ "$INV" =~ ^[0-9a-f-]{36}$ ]]; then
  eq "scrub: invite claim dropped" "$(sql "select claimed_by is null from invitations where id='$INV'")" "t"
  sql "delete from invitations where id='$INV'" >/dev/null
else
  echo "skip  invite claim (no business or invitation shape differs here: $INV)"
fi
has "finish refuses an empty sub" "$(sql "select staff_google_finish('$B', '', false)")" "Google sign-in failed"

# ── who may call ────────────────────────────────────────────────────────────────────
for f in "staff_google_find(text)" "staff_google_finish(uuid,text,boolean)" "staff_phone_taken(text)"; do
  eq "anon cannot call $f" "$(sql "select has_function_privilege('anon','$f','execute')")" "f"
  eq "signed-in cannot call $f" "$(sql "select has_function_privilege('authenticated','$f','execute')")" "f"
  eq "service role can call $f" "$(sql "select has_function_privilege('service_role','$f','execute')")" "t"
done

# ── a taken phone stops a staff sign-up, nothing saved ───────────────────────────────
P="+2547$(printf '%08d' $((T % 100000000)))"
P1=$(NEWU "p1-$T@g.test" "{\"first_name\":\"Pat\",\"phone\":\"$P\"}")
eq "first sign-up keeps its phone" "$(sql "select phone from users where auth_user_id='$P1'")" "$P"
eq "phone now taken" "$(sql "select staff_phone_taken('$P')")" "t"
eq "other phone free" "$(sql "select staff_phone_taken('+254700000001$T')")" "f"
eq "empty phone is not taken" "$(sql "select staff_phone_taken('  ')")" "f"
OUT=$(NEWU "p2-$T@g.test" "{\"first_name\":\"Sam\",\"phone\":\"$P\"}")
has "second staff sign-up with that phone is refused" "$OUT" "This phone number is already used by another account."
eq "nothing saved for the refused sign-up" "$(sql "select count(*) from auth.users where email='p2-$T@g.test'")" "0"
eq "no profile saved either" "$(sql "select count(*) from users where email='p2-$T@g.test'")" "0"
CU=$(NEWU "p3-$T@g.test" "{\"account_type\":\"customer\",\"phone\":\"$P\"}")
eq "customer login with that phone still made (phone left off)" "$(sql "select coalesce(phone,'none') from users where auth_user_id='$CU'")" "none"

cleanup
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
