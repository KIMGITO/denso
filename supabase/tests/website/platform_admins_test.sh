#!/bin/bash
# 20261231008: platform admins add and remove each other, invites wait for a confirmed sign-in,
# the last admin stays, and an admin saves their own profile with no business open.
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

echo "--- adding"
has "a bad email is refused" "$(as admin "select platform_admin_add('nope')")" "valid email"
eq "an existing confirmed account becomes an admin at once" "$(as admin "select platform_admin_add('Second@T.test')")" "added"
eq "now an admin" "$(as second "select is_platform_admin()")" "t"
has "adding the same person twice is refused" "$(as admin "select platform_admin_add('second@t.test')")" "already"
eq "an unknown email waits as an invite" "$(as admin "select platform_admin_add('new@t.test')")" "invited"
eq "an unconfirmed account also waits" "$(as admin "select platform_admin_add('unconfirmed@t.test')")" "invited"
eq "the list shows 2 admins and 2 invites" "$(as admin "select jsonb_array_length(platform_admins_list()->'admins')||','||jsonb_array_length(platform_admins_list()->'invites')")" "2,2"

echo "--- claiming"
eq "a stranger with no invite gets nothing" "$(as stranger "select platform_admin_claim()")" "f"
eq "an unconfirmed email can't claim" "$(as unconfirmed "select platform_admin_claim()")" "f"
sql "INSERT INTO public.platform_admin_invites (email, invited_by) VALUES ('stranger@t.test', '${UID_OF[admin]}')" >/dev/null
eq "a confirmed email with an invite becomes admin" "$(as stranger "select platform_admin_claim()")" "t"
eq "the invite is used up" "$(sql "select count(*) from platform_admin_invites where email='stranger@t.test'")" "0"

echo "--- cancelling and removing"
as admin "select platform_admin_invite_cancel('new@t.test')" >/dev/null
eq "a cancelled invite is gone" "$(sql "select count(*) from platform_admin_invites where email='new@t.test'")" "0"
has "you can't remove yourself" "$(as admin "select platform_admin_remove('${UID_OF[admin]}')")" "cannot remove yourself"
as admin "select platform_admin_remove('${UID_OF[stranger]}')" >/dev/null
eq "a removed admin is no longer one" "$(sql "select is_platform_admin('${UID_OF[stranger]}')")" "f"
as admin "select platform_admin_remove('${UID_OF[second]}')" >/dev/null
has "the last admin can't be removed" "$(as admin "select platform_admin_remove('${UID_OF[second]}')")" "last platform admin"
eq "still one admin" "$(sql "select count(*) from platform_admins")" "1"

echo "--- the record"
has "adds, invites and removals are in Activity" "$(sql "select string_agg(distinct action, ',' order by action) from platform_audit where action like 'admin_%'")" "admin_added,admin_invite_cancelled,admin_invited,admin_removed"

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
