#!/bin/bash
# Own-domain receiving (20261231030): who may start the check, and that only the server records the result.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/business_domain_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
DELETE FROM business_email_domains; DELETE FROM role_permissions WHERE business_id='$B1' AND permission='email.manage_domain';" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")

echo "--- without the add-ons"
ok "Starter, no add-ons" "$(as admin "select platform_change_plan('$T','starter','manual'); select platform_set_addons('$T', '{}')")"
has "refused: add-on needed" "$(as owner "select business_email_receiving_start('$B1')")" "add-on"
ok "add-ons bought" "$(as admin "select platform_set_addons('$T', array['own_domain','own_domain_email'])")"
has "no sending domain yet" "$(as owner "select business_email_receiving_start('$B1')")" "Add your email domain first"
sql "insert into business_email_domains (business_id, domain, created_by) values ('$B1','kaykays.co.ke',null)" >/dev/null
has "an unverified sending domain can't turn on receiving" "$(as owner "select business_email_receiving_start('$B1')")" "verifying your email domain"
sql "update business_email_domains set status='verified'" >/dev/null
eq "owner may start; gets the domain" "$(as owner "select business_email_receiving_start('$B1')")" "kaykays.co.ke"
has "a cashier without the permission is refused" "$(as cash "select business_email_receiving_start('$B1')")" "ERROR"
eq "new domains start waiting" "$(as owner "select business_email_info('$B1')->>'receiving_status'")" "waiting"
has "a signed-in owner can't write the result" "$(as owner "select business_email_receiving_set('$B1','receiving')")" "ERROR"
sql "select business_email_receiving_set('$B1','receiving')" >/dev/null
eq "the server records receiving" "$(as owner "select business_email_info('$B1')->>'receiving_status'")" "receiving"
eq "with the time" "$(sql "select receiving_verified_at is not null from business_email_domains")" "t"
sql "select business_email_receiving_set('$B1','failing','MX not found')" >/dev/null
eq "failing clears the verified time" "$(sql "select receiving_verified_at is null from business_email_domains")" "t"
has "a made-up status is refused" "$(sql "select business_email_receiving_set('$B1','great')")" "Unknown receiving status"
# Leave the test company as the fixtures have it (Pro Plus), so tests that run after this one see no change.
sql "UPDATE tenant_subscriptions SET plan_code = 'pro_plus', status = 'active', billing_cycle = 'manual', addons = '{}' WHERE tenant_id = '$T'" >/dev/null
echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
