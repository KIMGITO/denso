#!/bin/bash
# Sign-in and joining codes (20261219001): invitations made by the database, stored as
# fingerprints, used once, the same email in two businesses, nothing personal shown before
# sign-in, email codes hashed.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/auth_codes_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[sam]=a7000000-0000-0000-0000-000000000000
UID_OF[eve]=a8000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[sam]}','sam@t.test','authenticated','authenticated'),
 ('${UID_OF[eve]}','eve@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, phone, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a7','${UID_OF[sam]}','Sam Seller','sam@t.test','+254700000777','sam@t.test'),
 ('00000000-0000-0000-0000-0000000000a8','${UID_OF[eve]}','Eve Other','eve@t.test',null,'eve@t.test') ON CONFLICT DO NOTHING;
UPDATE public.users SET verified_email = email, name = 'Sam Seller', phone = '+254700000777' WHERE auth_user_id = '${UID_OF[sam]}';
UPDATE public.users SET verified_email = email, name = 'Eve Other' WHERE auth_user_id = '${UID_OF[eve]}';
DELETE FROM public.rate_limits;" >/dev/null
anon(){ sql "set role anon; $1"; }

echo "--- making invitations"
has "a cashier can't invite" "$(as cash "select create_invitation('$B1','Sam','sam@t.test',null,'Cashier')")" "permission to invite"
has "no second owner" "$(as owner "select create_invitation('$B1','Sam','sam@t.test',null,'Owner')")" "one owner"
has "a bad email is refused" "$(as owner "select create_invitation('$B1','Sam','not-an-email',null,'Cashier')")" "valid email"
has "the old way (writing the table) is closed" "$(as owner "insert into invitations (business_id,name,email,role,invitation_token) values ('$B1','X','x@t.test','Staff','ABCDEFGH')")" "permission denied"
I1=$(as owner "select create_invitation('$B1','Sam','SAM@t.test','0700','Cashier')")
CODE=$(jq -r .code <<<"$I1")
has "the code is 8 letters/numbers" "$CODE" "$(grep -oE '^[A-HJ-NP-Z2-9]{8}$' <<<"$CODE")"
eq "only the fingerprint is stored" "$(sql "select invitation_token = encode(extensions.digest('$CODE','sha256'),'hex') from invitations where id='$(jq -r .id <<<"$I1")'")" "t"
I1B=$(as owner "select create_invitation('$B1','Sam','sam@t.test','0700','Manager')")
CODE1=$(jq -r .code <<<"$I1B")
eq "inviting again replaces the old one" "$(sql "select count(*) from invitations where business_id='$B1' and lower(email)='sam@t.test'")" "1"
has "the old code stops working" "$(anon "select check_code('$CODE')")" "wrong, used or expired"

echo "--- checking a code before sign-in"
CK=$(anon "select check_code('${CODE1:0:4}-${CODE1:4:4}')")
has "it names the business" "$CK" '"business_name": "Main"'
has "and the role" "$CK" '"role": "Manager"'
has "the email is masked" "$CK" '"email_hint": "s***@t.test"'
eq "no full email or phone" "$(grep -c 'sam@t.test\|0700' <<<"$CK")" "0"
has "lower case works too" "$(anon "select check_code(lower('$CODE1'))")" '"kind": "invite"'

echo "--- the same email in two businesses"
I2=$(as owner "select create_invitation('$B2','Sam','sam@t.test',null,'Cashier')")
CODE2=$(jq -r .code <<<"$I2")
ok "an invitation to a second business is allowed" "$I2"
has "eve can't use sam's code" "$(as eve "select use_code('$CODE1')")" "sent to s***@t.test"
U=$(as sam "select use_code('$CODE1')")
has "sam joins the first business" "$U" '"status": "joined"'
has "used once: the code is gone" "$(as sam "select use_code('$CODE1')")" "wrong, used or expired"
has "and can't be checked any more" "$(anon "select check_code('$CODE1')")" "wrong, used or expired"
has "sam joins the second with the same account" "$(as sam "select use_code('$CODE2')")" '"status": "joined"'
eq "one account, two businesses" "$(sql "select string_agg(m.role::text, ',' order by m.business_id) from business_memberships m join users u on u.id=m.user_id where u.auth_user_id='${UID_OF[sam]}' and m.status='Active'")" "Manager,Cashier"
has "a member can't be invited again" "$(as owner "select create_invitation('$B1','Sam','sam@t.test',null,'Staff')")" "already in this business"

echo "--- join code: same details, one request"
JC=$(as owner "select create_join_code('$B2')->>'code'")
sql "update users set phone='+254700000888' where auth_user_id='${UID_OF[eve]}'" >/dev/null
sql "insert into join_requests (business_id, auth_user_id, name, email, phone) values ('$B2','${UID_OF[guess]:-a4000000-0000-0000-0000-000000000000}','Someone','someone@t.test','+254700000888')" >/dev/null
has "a request with the same phone is already waiting" "$(as eve "select use_code('$JC')->>'status'")" "already_sent"
eq "the code was not taken" "$(as owner "select get_join_code('$B2')->>'used'")" "false"

echo "--- email codes"
ok "a code is issued" "$(sql "select otp_issue('eve@t.test','password_reset','123456')")"
eq "only the fingerprint is stored" "$(sql "select code <> '123456' and length(code) = 64 from otps where email='eve@t.test'")" "t"
eq "a wrong code fails" "$(sql "select otp_check('eve@t.test','password_reset','654321', false)")" "f"
eq "the right code works" "$(sql "select otp_check('eve@t.test','password_reset','123456', true)")" "t"
eq "and only once" "$(sql "select otp_check('eve@t.test','password_reset','123456', true)")" "f"
eq "codes last 10 minutes" "$(sql "select otp_issue('sam@t.test','signup','111111'); select (expires_at - created_at) <= interval '10 minutes' from otps where email='sam@t.test'" | tail -1)" "t"
has "the app can't issue codes" "$(as eve "select otp_issue('eve@t.test','signup','1')")" "permission denied"

echo "--- guessing"
sql "delete from rate_limits" >/dev/null
for i in $(seq 1 10); do anon "select check_code('ZZZZZZZZ')" >/dev/null; done
has "wrong guesses are limited" "$(anon "select check_code('$JC')")" "Too many wrong codes"

echo
echo "auth codes: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
