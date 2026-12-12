#!/bin/bash
# Business email add-ons, handles (20261231030): a business with the "Business email" add-on picks
# one handle (kaykays@denso.co.ke). Rules: letters/digits/hyphen, 3-30 characters, not reserved,
# one per business, the old handle is held for 60 days, only roles given email.manage_address.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/business_handles_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
DELETE FROM public.business_email_handles;
DELETE FROM public.role_permissions WHERE business_id = '$B1' AND role = 'Cashier' AND permission = 'email.manage_address';
UPDATE platform_settings SET email_inbound_domain = 'denso.co.ke';" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
valid(){ sql "select coalesce(fn_email_handle_valid('$1'), 'ok')"; }

echo "--- the add-ons are modules with their own permissions"
eq "email.manage_address is the Business email add-on" "$(sql "select fn_permission_module('email.manage_address')")" "business_email"
eq "email.manage_domain is the own-domain email add-on" "$(sql "select fn_permission_module('email.manage_domain')")" "own_domain_email"

echo "--- what a handle may be"
has "capitals and spaces: only letters, digits, hyphens" "$(valid 'Kay Kays')" "letters, digits"
has "a dot is refused" "$(valid 'kay.kays')" "letters, digits"
has "too short" "$(valid 'ab')" "at least 3"
has "too long" "$(valid 'abcdefghijklmnopqrstuvwxyz12345')" "at most 30"
has "starting with a hyphen" "$(valid '-kay')" "hyphen"
has "reserved platform word" "$(valid 'support')" "reserved"
has "reserved mailbox name" "$(valid 'orders')" "reserved"
eq "a good one" "$(valid 'Kaykays')" "ok"

echo "--- Starter, no add-on: refused"
ok "Starter, no add-ons" "$(as admin "select platform_change_plan('$T','starter','manual'); select platform_set_addons('$T', '{}')")"
has "owner without the add-on" "$(as owner "select business_email_set_handle('$B1','kaykays')")" "add-on"
eq "info says the add-on is off" "$(as owner "select (business_email_info('$B1')->>'has_module')")" "false"

echo "--- add-on bought"
ok "add-on added" "$(as admin "select platform_set_addons('$T', array['business_email'])")"
eq "owner saves a handle (lower-cased)" "$(as owner "select business_email_set_handle('$B1','Kaykays')")" "kaykays"
eq "info shows the address" "$(as owner "select business_email_info('$B1')->>'address'")" "kaykays@denso.co.ke"
eq "available says no for the taken one" "$(as owner "select business_email_handle_available('kaykays')")" "f"
has "another business can't take it" "$(as owner "select business_email_set_handle('$B2','kaykays')")" "taken"
has "a cashier without the permission is refused" "$(as cash "select business_email_set_handle('$B1','cashier-try')")" "ERROR"
sql "INSERT INTO role_permissions (business_id, role, permission, granted) VALUES ('$B1','Cashier','email.manage_address',true)
     ON CONFLICT (business_id, role, permission) DO UPDATE SET granted = true" >/dev/null
eq "a cashier given the permission may change it" "$(as cash "select business_email_set_handle('$B1','kk-shop')")" "kk-shop"
eq "the old handle is held" "$(sql "select previous_handle from business_email_handles where business_id='$B1'")" "kaykays"
eq "for about 60 days" "$(sql "select (previous_until::date - now()::date) from business_email_handles where business_id='$B1'")" "60"
eq "the held handle is not available to others" "$(as owner "select business_email_handle_available('kaykays')")" "f"
has "another business can't take the held one" "$(as owner "select business_email_set_handle('$B2','kaykays')")" "taken"
eq "saving the same handle again changes nothing" "$(as owner "select business_email_set_handle('$B1','kk-shop')")" "kk-shop"
eq "the held handle stays" "$(sql "select previous_handle from business_email_handles where business_id='$B1'")" "kaykays"
eq "a reserved name is refused" "$(as owner "select business_email_set_handle('$B1','support')" | grep -c reserved)" "1"
echo "--- the address people see and answer has no code in it"
eq "Mailboxes shows orders.<handle>" "$(as owner "select m->>'address' from jsonb_array_elements(email_inbox_overview('$B1')->'mailboxes') m where m->>'mailbox'='orders'")" "orders.kk-shop@denso.co.ke"
eq "Support is the bare handle" "$(as owner "select m->>'address' from jsonb_array_elements(email_inbox_overview('$B1')->'mailboxes') m where m->>'mailbox'='support'")" "kk-shop@denso.co.ke"
sql "DELETE FROM email_threads WHERE business_id='$B1';
     INSERT INTO email_threads (id, business_id, mailbox, contact_email, subject, subject_key)
     VALUES ('7a000000-0000-0000-0000-000000000001', '$B1', 'orders', 'buyer@t.test', 'My order', 'my order')" >/dev/null
ok "a reply from the inbox" "$(as owner "select email_inbox_reply('7a000000-0000-0000-0000-000000000001', 'On its way')")"
eq "carries the clean reply address" "$(sql "select payload->'inbox'->>'replyTo' from email_outbox where ref_type='email_message' order by created_at desc limit 1")" "orders.kk-shop@denso.co.ke"

sql "SELECT fn_email_inbox_receive(jsonb_build_object('providerId','clean-1','from','buyer@t.test','to',jsonb_build_array('orders.kk-shop@denso.co.ke'),'subject','Re: My order','text','Thanks'))" >/dev/null
eq "the customer's answer lands in the same conversation" "$(sql "select count(*)||','||count(*) filter (where m.thread_id='7a000000-0000-0000-0000-000000000001') from email_messages m where m.business_id='$B1' and m.direction='in' and m.body_text='Thanks'")" "1,1"

# Leave the test company as the fixtures have it (Pro Plus), so tests that run after this one see no change.
sql "UPDATE tenant_subscriptions SET plan_code = 'pro_plus', status = 'active', billing_cycle = 'manual', addons = '{}' WHERE tenant_id = '$T'" >/dev/null
echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
