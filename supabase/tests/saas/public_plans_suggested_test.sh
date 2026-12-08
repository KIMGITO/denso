#!/bin/bash
# The suggested plan and the late-payment days on the public plans data (20261231017):
# Pro starts suggested, at most one plan is, only a platform admin picks it (or clears it),
# and get_public_plans carries the grace and read-only days the plans page quotes.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/public_plans_suggested_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[padmin]=a9100000-0000-0000-0000-000000000000
UID_OF[plain]=a9200000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[padmin]}','padmin@t.test','authenticated','authenticated'),
 ('${UID_OF[plain]}','plain@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('00000000-0000-0000-0000-0000000009a1','${UID_OF[padmin]}','Pia Platform','padmin@t.test'),
 ('00000000-0000-0000-0000-0000000009a2','${UID_OF[plain]}','Pat Plain','plain@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[padmin]}', 'Pia') ON CONFLICT DO NOTHING;" >/dev/null
suggested(){ sql "select coalesce(string_agg(p->>'code', ','), '') from jsonb_array_elements(get_public_plans()->'plans') p where (p->>'suggested')::boolean"; }

echo "--- what the public data says"
eq "pro is suggested at start" "$(suggested)" "pro"
eq "grace days are public" "$(sql "select get_public_plans()->>'grace_days' = (select grace_days::text from platform_settings where id)")" "t"
eq "read-only days are public" "$(sql "select get_public_plans()->>'read_only_days' = (select read_only_days::text from platform_settings where id)")" "t"
has "anon still reads it" "$(sql "SET role anon; select get_public_plans()->'plans'->0->>'suggested'")" "f"

echo "--- who picks it"
has "a plain user can't" "$(as plain "select platform_set_suggested_plan('starter')")" "Only the platform admin"
eq "and nothing changed" "$(suggested)" "pro"
ok "the platform admin picks starter" "$(as padmin "select platform_set_suggested_plan('starter')")"
eq "only starter is suggested" "$(suggested)" "starter"
eq "one row in the table" "$(sql "select count(*) from plans where suggested")" "1"
has "a one-off plan can't be suggested" "$(as padmin "select platform_set_suggested_plan('perpetual')")" "Only a subscription plan can be suggested."
has "nor an unknown plan" "$(as padmin "select platform_set_suggested_plan('nope')")" "Only a subscription plan can be suggested."
eq "starter is still suggested" "$(suggested)" "starter"
has "two at once is refused by the table" "$(sql "update plans set suggested = true where code = 'pro'")" "plans_one_suggested"
ok "the admin clears it" "$(as padmin "select platform_set_suggested_plan(NULL)")"
eq "none suggested" "$(suggested)" ""
eq "the change is logged" "$(sql "select count(*) >= 2 from platform_audit where action = 'plan_suggested'")" "t"
ok "pro back for later suites" "$(as padmin "select platform_set_suggested_plan('pro')")"
eq "pro again" "$(suggested)" "pro"

echo "public plans suggested: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
