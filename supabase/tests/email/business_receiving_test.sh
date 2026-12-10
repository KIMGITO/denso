#!/bin/bash
# Business email add-ons, receiving (20261231030): mail to kaykays@denso.co.ke, orders.kaykays@denso.co.ke
# or support@<own domain> is filed in that business's inbox and mailbox; an address that can't receive
# is kept in email_inbox_unfiled with the reason; platform mail and the old support+<key> route are unchanged.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/business_receiving_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
n=0
receive(){ n=$((n+1)); sql "select fn_email_inbox_receive(jsonb_build_object('providerId','br$n','from','Bob@x.test','to',jsonb_build_array('$1'),'subject','$2','text','hi'))" >/dev/null; }
where(){ sql "select coalesce(business_id::text,'platform')||'/'||mailbox from email_threads where subject='$1'"; }
unfiled(){ sql "select coalesce(max(reason),'none') from email_inbox_unfiled where subject='$1'"; }

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
DELETE FROM email_threads; DELETE FROM email_inbox_unfiled; DELETE FROM business_email_handles; DELETE FROM business_email_domains;
UPDATE platform_settings SET email_inbound_domain = 'denso.co.ke', email_inbound_extra_domains = '{}';" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
ok "Starter with the Business email add-on" "$(as admin "select platform_change_plan('$T','starter','manual'); select platform_set_addons('$T', array['business_email'])")"
ok "owner picks a handle" "$(as owner "select business_email_set_handle('$B1','kaykays')")"

echo "--- on the platform domain"
receive 'kaykays@denso.co.ke' 'A1';             eq "the handle files into Support" "$(where A1)" "$B1/support"
receive 'orders.kaykays@denso.co.ke' 'A2';      eq "mailbox.handle files into that mailbox" "$(where A2)" "$B1/orders"
receive 'Orders.Kaykays@Denso.co.ke' 'A3';      eq "capitals don't matter" "$(where A3)" "$B1/orders"
receive 'junk.kaykays@denso.co.ke' 'A4';        eq "an unknown mailbox goes to Support" "$(where A4)" "$B1/support"
receive 'support@denso.co.ke' 'A5';             eq "platform support stays the platform's" "$(where A5)" "platform/support"
receive 'nobody@denso.co.ke' 'A6';              eq "an unknown handle goes to platform Support" "$(where A6)" "platform/support"
KEY=$(sql "select email_inbox_key from businesses where id='$B1'")
receive "orders+$KEY@denso.co.ke" 'A7';         eq "the old support+key route still works" "$(where A7)" "$B1/orders"

echo "--- after a handle change"
ok "owner changes the handle" "$(as owner "select business_email_set_handle('$B1','kk-shop')")"
receive 'kaykays@denso.co.ke' 'B1x';            eq "the old handle still files while held" "$(where B1x)" "$B1/support"
sql "update business_email_handles set previous_until = now() - interval '1 day'" >/dev/null
receive 'kaykays@denso.co.ke' 'B2x';            eq "after the hold it is no longer the business's" "$(where B2x)" "platform/support"

echo "--- the add-on is off"
ok "add-on removed" "$(as admin "select platform_set_addons('$T', '{}')")"
receive 'kk-shop@denso.co.ke' 'C1';             has "kept as not filed with the reason" "$(unfiled C1)" "add-on is off"
eq "and not filed into the business" "$(where C1)" ""

echo "--- own domain"
ok "add-ons: own web address, own-domain email, business email" "$(as admin "select platform_set_addons('$T', array['own_domain','own_domain_email','business_email'])")"
sql "insert into business_email_domains (business_id, domain, created_by) values ('$B1','kaykays.co.ke', null)" >/dev/null
receive 'support@kaykays.co.ke' 'D0';           has "sending not verified: kept with the reason" "$(unfiled D0)" "not verified yet"
sql "update business_email_domains set status='verified'" >/dev/null
receive 'support@kaykays.co.ke' 'D1';           has "domain still waiting: kept with the reason" "$(unfiled D1)" "not receiving yet"
sql "update business_email_domains set receiving_status='receiving'" >/dev/null
receive 'support@kaykays.co.ke' 'D2';           eq "receiving: files into Support" "$(where D2)" "$B1/support"
receive 'orders@kaykays.co.ke' 'D3';            eq "orders@ files into Orders" "$(where D3)" "$B1/orders"
receive 'zzz@kaykays.co.ke' 'D4';               eq "an unknown name goes to Support" "$(where D4)" "$B1/support"
receive 'support@other.test' 'D5';              has "another domain is still not ours" "$(unfiled D5)" "not a receiving domain"
echo "--- what the email look-up says about the address"
sql "update business_email_domains set status='verified'" >/dev/null
eq "own receiving domain is offered for replies" "$(sql "select fn_email_shop('$B1')->>'receivingDomain'")" "kaykays.co.ke"
eq "and the handle" "$(sql "select fn_email_shop('$B1')->>'emailHandle'")" "kk-shop"
sql "update business_email_domains set status='pending'" >/dev/null
eq "an unverified domain is not offered" "$(sql "select coalesce(fn_email_shop('$B1')->>'receivingDomain','none')")" "none"
sql "update business_email_domains set status='verified'" >/dev/null
ok "the own web address add-on removed" "$(as admin "select platform_set_addons('$T', array['own_domain_email'])")"
receive 'support@kaykays.co.ke' 'D6';           has "without own_domain the mail is kept, not filed" "$(unfiled D6)" "add-on is off"
# Leave the test company as the fixtures have it (Pro Plus), so tests that run after this one see no change.
sql "UPDATE tenant_subscriptions SET plan_code = 'pro_plus', status = 'active', billing_cycle = 'manual', addons = '{}' WHERE tenant_id = '$T'" >/dev/null
echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
