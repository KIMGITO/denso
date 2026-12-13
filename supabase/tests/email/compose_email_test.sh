#!/bin/bash
# Emails people write in Compose (20261231046): who may send, who gets them, each person's values,
# one email each, sending later, and the daily limit. Runs on the throwaway test database:
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/compose_email_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
U=00000000-0000-0000-0000-0000000000a
ALL='{"mode":"all"}'
fields(){ jq -nc --arg s "$1" --arg t "$2" --argjson a "${3:-$ALL}" '{subject:$s,blocks:[{t:"text",text:$t}],audience:$a}'; }
save(){ as "$1" "select email_broadcast_save(null, $2, '$3'::jsonb, 'draft')"; }
refused(){ has "$1" "$(as owner "select email_broadcast_send('$(save owner "'$B1'" "$2")')")" "$3"; }
rows(){ sql "select count(*) from email_outbox where ref_type='broadcast' and ref_id='$1' ${2:+and $2}"; }

# A second company whose owner is Ray, a Support and a removed member at B1, nobody is platform admin.
sql "set session_replication_role = replica;
delete from platform_admins; delete from email_outbox where ref_type = 'broadcast';
delete from role_permissions where business_id = '$B1';
insert into users (id, name, first_name, last_name, email) values
 ('${U}5', 'Sam Support', 'Sam', 'Support', 'sam@t.test'), ('${U}6', 'Gone Person', 'Gone', 'Person', 'gone@t.test') on conflict do nothing;
insert into business_memberships (business_id, user_id, role, status) values
 ('$B1', '${U}5', 'Support', 'Active'), ('$B1', '${U}6', 'Cashier', 'Suspended') on conflict do nothing;
update users set phone = '+254700000111' where id = '${U}2';
set session_replication_role = origin;
update platform_settings set email_broadcast_daily_cap = 80;" | grep ERROR
T1=$(sql "select tenant_id from businesses where id='$B1'")

echo "--- who may write"
F=$(fields 'Hi {{first_name}}' 'You are our {{role}} at {{branch}}, {{company}}. {{sender_name}}')
ID=$(save owner "'$B1'" "$F"); ok "the owner writes to workers" "$ID"
has "the cashier can't" "$(save cash "'$B1'" "$F")" "not allowed"
has "nor see the workers' addresses" "$(as cash "select email_broadcast_people('$B1', '$ALL')")" "not allowed"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B1','Cashier','email.send_workers',true)" >/dev/null
ok "a cashier given the permission can" "$(save cash "'$B1'" "$F")"
has "but only at their own branch" "$(save cash "'$B2'" "$F")" "not allowed"
has "a person without it can't open one" "$(as rider "select email_broadcast_get('$ID')")" "not found"
has "a company owner can't write as the platform" "$(save owner null "$F")" "not allowed"
has "the table itself is closed" "$(as owner "select count(*) from email_broadcasts")" "permission denied"
has "the runner is closed" "$(as owner "select run_email_broadcasts()")" "permission denied"

echo "--- who gets it"
people(){ as "$1" "select string_agg(p->>'name', ',' order by p->>'name') from jsonb_array_elements(email_broadcast_people($2, '$3')) p"; }
eq "everyone: active workers, no Support, nobody removed" "$(people owner "'$B1'" "$ALL")" "Carl Cashier,Mary Manager,Olive Owner,Ray Rider"
eq "by role" "$(people owner "'$B1'" '{"mode":"roles","roles":["Cashier","Rider"]}')" "Carl Cashier,Ray Rider"
eq "by name" "$(people owner "'$B1'" "{\"mode\":\"people\",\"ids\":[\"${U}1\",\"${U}6\"]}")" "Mary Manager"
has "an unknown way of choosing is refused" "$(people owner "'$B1'" '{"mode":"x"}')" "Choose who"
V=$(as owner "select p->'values' from jsonb_array_elements(email_broadcast_people('$B1', '$ALL')) p where p->>'name'='Carl Cashier'")
eq "a worker's values" "$(jq -r '[.first_name,.last_name,.full_name,.role,.branch,.phone,.sender_name]|join("|")' <<<"$V")" "Carl|Cashier|Carl Cashier|Cashier|Main|+254700000111|Olive Owner"
eq "exactly the values the app offers" "$(jq -r 'keys|join(",")' <<<"$V")" "branch,company,first_name,full_name,last_name,phone,role,sender_name"

echo "--- sending"
R=$(as owner "select email_broadcast_send('$ID')")
eq "four people get it" "$(jq -r .willGet <<<"$R")" "4"
eq "one email each, their own values" "$(sql "select string_agg(payload->'values'->>'first_name', ',' order by to_email) from email_outbox where ref_id='$ID'")" "Carl,Mary,Olive,Ray"
R=$(as owner "select email_broadcast_send('$ID')")
eq "sent again: nobody gets it twice" "$(jq -r '.already' <<<"$R") $(rows $ID)" "true 4"
has "a sent one can't be changed" "$(as owner "select email_broadcast_save('$ID', '$B1', '$F'::jsonb, 'draft')")" "already sent"
has "or deleted" "$(as owner "select email_broadcast_delete('$ID')")" "already sent"
sql "update email_outbox set status='opened', delivered_at=now(), opened_at=now() where ref_id='$ID' and to_email='cash@t.test'; update email_outbox set status='bounced' where ref_id='$ID' and to_email='rider@t.test'" >/dev/null
eq "the list counts them" "$(as owner "select (x->>'people')||' '||(x->>'delivered')||' '||(x->>'opened')||' '||(x->>'problems') from jsonb_array_elements(email_broadcast_list('$B1')) x where x->>'id'='$ID'")" "4 1 1 1"
eq "each person's result" "$(as owner "select string_agg(x->>'status', ',' order by x->>'email') from jsonb_array_elements(email_broadcast_get('$ID')->'recipients') x")" "opened,queued,queued,bounced"

echo "--- people left out"
sql "update users set name='Ray', first_name='Ray', last_name=null where id='${U}3'; set session_replication_role=replica; update users set email=null, verified_email=null where id='${U}1'; update auth.users set email=null where id='${UID_OF[mgr]}'; set session_replication_role=origin" >/dev/null
L=$(save owner "'$B1'" "$(fields 'Hi' 'Dear {{last_name}}')")
R=$(as owner "select email_broadcast_check('$L')")
eq "named before sending" "$(jq -c '[.willGet,.noEmail,.missing]' <<<"$R")" '[2,["Mary Manager"],[{"name":"Ray","value":"last_name"}]]'
eq "checking sends nothing" "$(rows $L)" "0"
as owner "select email_broadcast_send('$L')" >/dev/null
eq "only the others get it" "$(rows $L)" "2"
eq "and they show as left out" "$(as owner "select jsonb_array_length(email_broadcast_get('$L')->'leftOut')")" "2"
N=$(save owner "'$B1'" "$(fields 'Hi' 'Dear {{first_name}}')")
eq "one name is enough when the last name isn't used" "$(as owner "select email_broadcast_check('$N')->>'willGet'")" "3"
sql "set session_replication_role=replica; update auth.users set email='mgr@t.test' where id='${UID_OF[mgr]}'; update users set email='mgr@t.test' where id='${U}1'; set session_replication_role=origin" >/dev/null

echo "--- what is refused"
refused "an unknown value" "$(fields 'Hi' 'Dear {{first_nmae}}')" "{{first_nmae}}"
refused "an unknown value in the subject" "$(fields 'Hi {{plan}}' 'x')" "{{plan}}"
refused "an unfinished value" "$(fields 'Hi' 'Dear {{first_name')" "unfinished"
refused "three braces (the sender's app would refuse every copy)" "$(fields 'Hi' 'Dear {{{first_name}}')" "unfinished"
refused "a value in a link" '{"subject":"Hi","blocks":[{"t":"button","label":"Go","url":"https://x.test/?n={{first_name}}"}],"audience":{"mode":"all"}}' "link"
refused "no subject" "$(fields '  ' 'x')" "subject"
refused "no words" "$(fields 'Hi' '  ')" "empty"
refused "nothing at all" '{"subject":"Hi","blocks":[],"audience":{"mode":"all"}}' "Write something"
refused "nobody chosen" "$(fields 'Hi' 'x' '{"mode":"people","ids":[]}')" "Nobody"
refused "a script link" '{"subject":"Hi","blocks":[{"t":"button","label":"Go","url":"javascript:alert(1)"}],"audience":{"mode":"all"}}' "https://"
refused "a picture that isn't https" '{"subject":"Hi","blocks":[{"t":"image","url":"http://x.test/a.png","alt":""}],"audience":{"mode":"all"}}' "https://"
has "more than 30 pieces" "$(save owner "'$B1'" "$(jq -nc '{subject:"Hi",blocks:[range(31)|{t:"text",text:"x"}],audience:{mode:"all"}}')")" "30"
has "a piece we don't know" "$(save owner "'$B1'" '{"subject":"Hi","blocks":[{"t":"html","text":"x"}],"audience":{"mode":"all"}}')" "piece"
has "text over 3000 letters" "$(save owner "'$B1'" "$(fields Hi "$(printf 'x%.0s' $(seq 3001))")")" "too long"

echo "--- sending later"
S=$(save owner "'$B1'" "$(fields 'Later' 'x')")
ok "set for tomorrow" "$(as owner "select email_broadcast_send('$S', now() + interval '1 day')")"
eq "nothing queued yet" "$(sql "select status from email_broadcasts where id='$S'") $(rows $S)" "scheduled 0"
has "a scheduled one can't be changed" "$(as owner "select email_broadcast_save('$S', '$B1', '$F'::jsonb, 'draft')")" "Cancel it first"
sql "select run_email_broadcasts()" >/dev/null; eq "not before its time" "$(rows $S)" "0"
as owner "select email_broadcast_cancel('$S')" >/dev/null
eq "cancelled: a draft again" "$(sql "select status from email_broadcasts where id='$S'")" "draft"
as owner "select email_broadcast_send('$S', now() + interval '1 day')" >/dev/null
sql "set session_replication_role=replica; update business_memberships set status='Suspended' where business_id='$B1' and user_id='${U}3'; set session_replication_role=origin; update email_broadcasts set send_at = now() - interval '1 minute' where id='$S'; select run_email_broadcasts(); select run_email_broadcasts()" >/dev/null
eq "goes once, to who works there then" "$(sql "select string_agg(to_email, ',' order by to_email) from email_outbox where ref_id='$S'")" "cash@t.test,mgr@t.test,owner@t.test"
sql "set session_replication_role=replica; update business_memberships set status='Active' where business_id='$B1' and user_id='${U}3'; set session_replication_role=origin" >/dev/null

echo "--- templates"
P=$(as owner "select email_broadcast_save(null, '$B1', '$(fields 'Hi' 'x' | jq -c '.name="Weekly"')'::jsonb, 'template')")
has "a template isn't sent itself" "$(as owner "select email_broadcast_send('$P')")" "template"
ok "a template can be deleted" "$(as owner "select email_broadcast_delete('$P')")"

echo "--- the daily limit"
sql "delete from email_outbox where ref_type='broadcast'; update platform_settings set email_broadcast_daily_cap = 2" >/dev/null
D=$(save owner "'$B1'" "$(fields 'Big' 'x')")
eq "four people at two a day: two days" "$(as owner "select email_broadcast_check('$D')->>'days'")" "2"
as owner "select email_broadcast_send('$D')" >/dev/null
eq "two now, two tomorrow" "$(rows $D "send_after <= now()") $(rows $D "send_after > now()")" "2 2"
D2=$(save owner "'$B1'" "$(fields 'Next' 'x' '{"mode":"roles","roles":["Rider"]}')")
day_of(){ sql "select ('$1'::timestamptz at time zone 'Africa/Nairobi')::date - (now() at time zone 'Africa/Nairobi')::date"; }
R=$(as owner "select email_broadcast_check('$D2')")
eq "the sender is told before sending that it goes in two days" "$(jq -r .days <<<"$R") $(day_of "$(jq -r .first <<<"$R")") $(day_of "$(jq -r .last <<<"$R")")" "1 2 2"
R=$(as owner "select email_broadcast_check('$D2', now() + interval '5 days')")
eq "asked for a later day with room, it goes then" "$(day_of "$(jq -r .first <<<"$R")")" "5"
as owner "select email_broadcast_send('$D2')" >/dev/null
eq "another email waits for a free day" "$(sql "select (send_after at time zone 'Africa/Nairobi')::date - (now() at time zone 'Africa/Nairobi')::date from email_outbox where ref_id='$D2'")" "2"
as owner "select email_broadcast_cancel('$D')" >/dev/null
eq "cancelling stops the rest" "$(rows $D "status='skipped'")" "4"
sql "update platform_settings set email_broadcast_daily_cap = null; delete from email_outbox where ref_type='broadcast'" >/dev/null
eq "no limit: one day" "$(as owner "select email_broadcast_check('$(save owner "'$B1'" "$(fields 'Big' 'x')")')->>'days'")" "1"

echo "--- looked at again just before each one goes"
sql "delete from email_outbox where ref_type='broadcast'" >/dev/null
K=$(save owner "'$B1'" "$(fields 'Held' 'Hi {{first_name}}')"); as owner "select email_broadcast_send('$K')" >/dev/null
one(){ sql "select fn_email_broadcast_recheck((select id from email_outbox where ref_id='$1' and to_email='$2'))"; }
eq "still works there: goes" "$(one $K cash@t.test | jq -r '.skip, .values.first_name' | paste -sd' ')" "null Carl"
sql "update users set first_name='Carlos', name='Carlos Cashier' where id='${U}2'" >/dev/null
eq "with today's values, kept on the email" "$(one $K cash@t.test | jq -r .values.first_name) $(sql "select payload->'values'->>'first_name' from email_outbox where ref_id='$K' and to_email='cash@t.test'")" "Carlos Carlos"
sql "set session_replication_role=replica; update business_memberships set status='Suspended' where business_id='$B1' and user_id='${U}2'" >/dev/null
has "a worker who left meanwhile: not sent" "$(one $K cash@t.test)" "no longer"
sql "set session_replication_role=replica; update business_memberships set status='Active' where business_id='$B1' and user_id='${U}2'; update businesses set deleted_at=now() where id='$B1'" >/dev/null
has "a closed branch: not sent" "$(one $K cash@t.test)" "branch was closed"
eq "and nobody is found there" "$(sql "select count(*) from fn_email_broadcast_people('$B1', '$ALL', null)")" "0"
sql "set session_replication_role=replica; update businesses set deleted_at=null where id='$B1'; insert into email_suppressions (email, reason) values ('cash@t.test','bounced') on conflict do nothing" >/dev/null
has "an address that bounced meanwhile: not sent" "$(one $K cash@t.test)" "bounced"
sql "delete from email_suppressions where email='cash@t.test'" >/dev/null
has "the app can't call it" "$(as owner "select fn_email_broadcast_recheck('$K')")" "permission denied"

echo "--- the platform writes to company owners"
sql "set session_replication_role=replica; insert into platform_admins (auth_user_id) values ('${UID_OF[mgr]}') on conflict do nothing;
update tenant_subscriptions set plan_code='pro', billing_cycle='monthly', status='active', current_period_end=now() + interval '5 days' where tenant_id='$T1';
insert into tenants (id, name, owner_user_id) values ('7e000000-0000-0000-0000-000000000002','Ray Shop','${U}3'), ('7e000000-0000-0000-0000-000000000003','Old Shop','${U}3') on conflict do nothing;
insert into tenant_subscriptions (tenant_id, plan_code, status, billing_cycle, trial_ends_at) values
 ('7e000000-0000-0000-0000-000000000002','trial','trial','trial', now() + interval '20 days'), ('7e000000-0000-0000-0000-000000000003','trial','trial','trial', now()) on conflict do nothing;
update tenants set archived_at=now(), purge_after=now() + interval '14 days' where id='7e000000-0000-0000-0000-000000000003';
set session_replication_role=origin" | grep ERROR
own(){ as mgr "select string_agg(p->>'detail', ',' order by p->>'detail') from jsonb_array_elements(email_broadcast_people(null, '$1')) p"; }
eq "everyone: one per company, none archived" "$(own "$ALL")" "Main,Ray Shop"
eq "by plan" "$(own '{"mode":"plans","plans":["pro"]}')" "Main"
eq "on trial" "$(own '{"mode":"status","status":["trial"]}')" "Ray Shop"
eq "ending within 7 days" "$(own '{"mode":"status","status":["ending"]}')" "Main"
eq "suspended" "$(own '{"mode":"status","status":["suspended"]}')" ""
eq "by company" "$(own '{"mode":"people","ids":["7e000000-0000-0000-0000-000000000002"]}')" "Ray Shop"
V=$(as mgr "select p->'values' from jsonb_array_elements(email_broadcast_people(null, '{\"mode\":\"plans\",\"plans\":[\"pro\"]}')) p")
eq "exactly the owner values the app offers" "$(jq -r 'keys|join(",")' <<<"$V")" "amount_due,company,days_left,first_name,full_name,last_name,plan,renewal_date"
eq "the amount is the next bill's, with 2 decimals" "$(jq -r .amount_due <<<"$V")" "$(sql "select 'KSh ' || to_char((fn_next_bill('$T1')->>'price')::numeric, 'FM999,999,990.00')")"
has "a readable date" "$(jq -r .renewal_date <<<"$V")" "$(TZ=Africa/Nairobi date -d '+5 days' '+%b %Y')"
eq "days left" "$(jq -r .days_left <<<"$V")" "5"
O=$(save mgr null "$(fields 'News' 'Hello {{first_name}} of {{company}}')")
has "a company owner can't open it" "$(as owner "select email_broadcast_get('$O')")" "not found"
sql "insert into email_user_optouts (user_id, kind) values ('${U}3','platform_owner_message') on conflict do nothing" >/dev/null
eq "who turned platform news off is named" "$(as mgr "select email_broadcast_check('$O')->'off'")" '["Ray (Ray Shop)"]'
as mgr "select email_broadcast_send('$O')" >/dev/null
eq "only the other owner gets it, from the platform" "$(sql "select string_agg(to_email||' '||coalesce(business_id::text,'platform')||' '||kind, ',') from email_outbox where ref_id='$O'")" "owner@t.test platform platform_owner_message"

echo "--- pictures"
# Files need a live sign-in.
for who in owner mgr cash rider; do
  sql "set session_replication_role=replica; insert into auth.sessions (id, user_id) values ('${UID_OF[$who]}', '${UID_OF[$who]}') on conflict do nothing" | grep ERROR
done
put(){ sql "SET request.jwt.claims = '{\"sub\":\"${UID_OF[$1]}\",\"role\":\"authenticated\",\"session_id\":\"${UID_OF[$1]}\"}'; SET role authenticated; insert into storage.objects (bucket_id, name) values ('email-media', '$2/$RANDOM$RANDOM.png') returning 'kept'"; }
has "someone who may write adds a picture for their branch" "$(put cash "$B1")" "kept"
has "not for another branch" "$(put cash "$B2")" "row-level security"
has "nobody else can" "$(put rider "$B1")" "row-level security"
has "a platform admin can" "$(put mgr "${U}1")" "kept"

echo "--- a suspended company"
Z=$(save owner "'$B1'" "$(fields 'Later' 'x')"); as owner "select email_broadcast_send('$Z', now() + interval '1 day')" >/dev/null
sql "set session_replication_role=replica; update tenant_subscriptions set status='suspended' where tenant_id='$T1'; set session_replication_role=origin; select fn_perm_cache_gen(); update email_broadcasts set send_at=now() where id='$Z'" >/dev/null
sql "select run_email_broadcasts()" >/dev/null
eq "its scheduled email is not sent" "$(sql "select status from email_broadcasts where id='$Z'") $(rows $Z)" "cancelled 0"

echo; echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
