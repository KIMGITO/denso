#!/bin/bash
# 20261231008 + 035: the first admin is the owner and stays; others are invited and accept or
# decline; only the owner or an allowed admin invites and removes; and an admin saves their own profile with no business open.
# Made-up .test names only. Local test build, never live.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/platform_admins_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[second]=a9100000-0000-0000-0000-000000000000
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
UID_OF[unconfirmed]=a8100000-0000-0000-0000-000000000000

sql "
delete from platform_admin_invites;
delete from email_outbox where kind = 'platform_admin_invite';
INSERT INTO auth.users (id, email, aud, role, email_confirmed_at) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated', now()),
 ('${UID_OF[second]}','second@t.test','authenticated','authenticated', now()),
 ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated', now()) ON CONFLICT DO NOTHING;
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[unconfirmed]}','unconfirmed@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('00000000-0000-0000-0000-0000000000b9','${UID_OF[admin]}','Pat Platform','admin@t.test'),
 ('00000000-0000-0000-0000-0000000000ba','${UID_OF[second]}','Sam Second','second@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
delete from platform_admins where auth_user_id <> '${UID_OF[admin]}';" >/dev/null

echo "--- who may manage admins"
has "a stranger can't list admins" "$(as stranger "select platform_admins_list()")" "Only the platform admin"
has "a stranger can't add one" "$(as stranger "select platform_admin_add('x@t.test')")" "Only the platform admin"
has "a stranger can't remove one" "$(as stranger "select platform_admin_remove('${UID_OF[admin]}')")" "Only the platform admin"
has "nobody reads the invites table directly" "$(as admin "select * from platform_admin_invites")" "permission denied"

echo "--- the first admin is the owner"
eq "owner flag set" "$(sql "select is_owner from platform_admins where auth_user_id='${UID_OF[admin]}'")" "t"

echo "--- inviting"
has "a bad email is refused" "$(as admin "select platform_admin_add('nope')")" "valid email"
eq "an existing account is invited, not added" "$(as admin "select platform_admin_add('Second@T.test')")" "invited"
eq "not an admin yet" "$(as second "select is_platform_admin()")" "f"
eq "old app builds can't claim it" "$(as second "select platform_admin_claim()")" "f"
eq "the invitation email is queued" "$(sql "select count(*) from email_outbox where kind='platform_admin_invite' and to_email='second@t.test'")" "1"
eq "they see their invitation" "$(as second "select platform_admin_invite_mine()->>'invited_by_name'")" "$(sql "select name from users where auth_user_id='${UID_OF[admin]}'")"
eq "a stranger sees none" "$(as stranger "select coalesce(platform_admin_invite_mine()::text,'none')")" "none"
has "a stranger can't answer one" "$(as stranger "select platform_admin_invite_respond(true)")" "no longer valid"
eq "accepting makes them an admin" "$(as second "select platform_admin_invite_respond(true)")" "t"
eq "now an admin" "$(as second "select is_platform_admin()")" "t"
eq "the invite is used up" "$(sql "select count(*) from platform_admin_invites where email='second@t.test'")" "0"
has "inviting an admin again is refused" "$(as admin "select platform_admin_add('second@t.test')")" "already"

echo "--- declining and expiry"
eq "invite the stranger" "$(as admin "select platform_admin_add('stranger@t.test')")" "invited"
eq "they decline" "$(as stranger "select platform_admin_invite_respond(false)")" "f"
eq "shown as declined" "$(as admin "select platform_admins_list()->'invites'->0->>'status'")" "declined"
has "a declined invite can't be accepted" "$(as stranger "select platform_admin_invite_respond(true)")" "no longer valid"
as admin "select platform_admin_add('stranger@t.test')" >/dev/null
sql "update platform_admin_invites set expires_at = now() - interval '1 minute' where email='stranger@t.test'" >/dev/null
has "an expired invite can't be accepted" "$(as stranger "select platform_admin_invite_respond(true)")" "no longer valid"
eq "an unconfirmed email is invited" "$(as admin "select platform_admin_add('unconfirmed@t.test')")" "invited"
has "but can't accept until confirmed" "$(as unconfirmed "select platform_admin_invite_respond(true)")" "no longer valid"

echo "--- what a second admin may do without the right"
has "can't invite" "$(as second "select platform_admin_add('x@t.test')")" "owner"
has "can't remove the owner" "$(as second "select platform_admin_remove('${UID_OF[admin]}')")" "owner"
has "can't cancel an invite" "$(as second "select platform_admin_invite_cancel('unconfirmed@t.test')")" "owner"
has "can't give themselves the right" "$(as second "select platform_admin_set_manage('${UID_OF[second]}', true)")" "Only the platform owner"

echo "--- with the right"
as admin "select platform_admin_set_manage('${UID_OF[second]}', true)" >/dev/null
eq "can invite" "$(as second "select platform_admin_add('third@t.test')")" "invited"
has "still can't remove the owner" "$(as second "select platform_admin_remove('${UID_OF[admin]}')")" "can't be removed"
has "still can't change rights" "$(as second "select platform_admin_set_manage('${UID_OF[second]}', true)")" "Only the platform owner"
has "not even SQL removes the owner" "$(sql "delete from platform_admins where auth_user_id='${UID_OF[admin]}'" 2>&1)" "owner can't be removed"
has "not even SQL demotes the owner" "$(sql "update platform_admins set is_owner=false where auth_user_id='${UID_OF[admin]}'" 2>&1)" "owner can't be changed"
as admin "select platform_admin_set_manage('${UID_OF[second]}', false)" >/dev/null
eq "taking the right back drops their invites" "$(sql "select count(*) from platform_admin_invites where email='third@t.test'")" "0"

echo "--- cancelling and removing"
as admin "select platform_admin_invite_cancel('unconfirmed@t.test')" >/dev/null
eq "a cancelled invite is gone" "$(sql "select count(*) from platform_admin_invites where email='unconfirmed@t.test'")" "0"
has "the owner can't remove themselves" "$(as admin "select platform_admin_remove('${UID_OF[admin]}')")" "cannot remove yourself"
as admin "select platform_admin_remove('${UID_OF[second]}')" >/dev/null
eq "a removed admin is no longer one" "$(sql "select is_platform_admin('${UID_OF[second]}')")" "f"
eq "still one admin" "$(sql "select count(*) from platform_admins")" "1"

echo "--- the record"
has "it is all in Activity" "$(sql "select string_agg(distinct action, ',' order by action) from platform_audit where action like 'admin_%'")" "admin_added,admin_invite_cancelled,admin_invite_declined,admin_invited,admin_removed,admin_rights_changed"

echo "--- my profile, no business open"
has "a stranger can't save an admin profile" "$(as stranger "select platform_my_profile_save('Eve','0712345678')")" "Only the platform admin"
has "a name is needed" "$(as admin "select platform_my_profile_save(' ','0712345678')")" "enter your first name"
has "a bad phone is refused" "$(as admin "select platform_my_profile_save('Pat','12')")" "valid phone"
as admin "select platform_my_profile_save('  Pat   Platform Two ','0712 345 678','https://x.test/a.png')" >/dev/null
eq "name saved clean" "$(sql "select name from users where auth_user_id='${UID_OF[admin]}'")" "Pat Platform Two"
eq "picture saved" "$(sql "select avatar from users where auth_user_id='${UID_OF[admin]}'")" "https://x.test/a.png"

echo
echo "platform_admins: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
