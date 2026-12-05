#!/bin/bash
# Deleting a company (20261227001): a platform admin archives it (suspended, kept 14 days,
# can be restored), then the nightly job deletes every branch and everything under them.
# Owners rename and close branches, never the last one.
# Run the data-heavy suites first for a fuller purge (they fill the same branches):
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/money_integrity_test.sh   (optional)
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/company_archive_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
B3=b3000000-0000-0000-0000-0000000000c3
TX=c0000000-0000-0000-0000-0000000000c1
BX=bc000000-0000-0000-0000-0000000000c1

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
INSERT INTO public.tenants (id, name, owner_user_id) VALUES ('$TX', 'Other Company', (SELECT id FROM public.users WHERE auth_user_id = '${UID_OF[admin]}')) ON CONFLICT DO NOTHING;
INSERT INTO public.businesses (id, name, tenant_id) VALUES ('$BX', 'Other Shop', '$TX') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
OWNER_USER=$(sql "select id from users where auth_user_id='${UID_OF[owner]}'")
NAME=$(sql "select name from tenants where id='$T'")
# Emails about a company to its owner: "kind count reason".
mail() { sql "select count(*) || ' ' || coalesce(max(payload->>'reason'), '-') from email_outbox where ref_id='$2' and kind='$1'"; }

echo "--- branches: rename and close (owner)"
ok "the owner renames a branch" "$(as owner "update businesses set name='Branch 2 Town' where id='$B2' returning name")"
eq "the new name is kept, as company + place (20261230001)" "$(sql "select name from businesses where id='$B2'")" "Main Branch 2 Town"
eq "a cashier can't rename it" "$(as cash "update businesses set name='Hacked' where id='$B2' returning id")" ""
sql "insert into businesses (id, name, tenant_id) values ('$B3', 'Pop-up', '$T');
     insert into business_memberships (business_id, user_id, role, status) values ('$B3', '$OWNER_USER', 'Owner', 'Active')" >/dev/null
ok "the owner closes an empty branch" "$(as owner "select close_branch('$B3')")"
eq "it is closed, its row kept" "$(sql "select deleted_at is not null from businesses where id='$B3'")" "t"
has "a company's only branch can't be closed" "$(sql "select fn_delete_blockers('branch', '$BX')")" "only branch"
has "nor by writing the row" "$(sql "update businesses set deleted_at=now() where id='$BX'")" "only branch"

echo "--- deleting a company: who and how"
has "an owner can't delete a company" "$(as owner "select platform_archive_company('$T','gone','$NAME')")" "Only the platform admin"
has "a reason is needed" "$(as admin "select platform_archive_company('$T','','$NAME')")" "Say why"
has "the name must be typed" "$(as admin "select platform_archive_company('$T','closed down','Wrong')")" "Type the company name"
has "the purge is not open to app users" "$(as admin "select fn_purge_company('$T')")" "permission denied"
has "nor the job" "$(as owner "select run_company_purges()")" "permission denied"

echo "--- archived: suspended, kept 14 days"
R=$(as admin "select platform_archive_company('$T','closed down','  ${NAME,,} ')")
ok "the admin archives it (name in any case)" "$R"
eq "it is deleted at the first nightly run after 14 days" "$(sql "select purge_after - archived_at >= interval '14 days' and purge_after - archived_at < interval '15 days' and to_char(purge_after at time zone 'UTC', 'HH24:MI') = '02:40' from tenants where id='$T'")" "t"
eq "the owner is emailed the date and the reason" "$(mail company_deletion_scheduled $T)" "1 closed down"
eq "the email gives the date and days left" "$(sql "select (payload->>'deleteOn')::timestamptz = t.purge_after and (payload->>'daysLeft')::int between 14 and 15 from email_outbox o join tenants t on t.id = o.ref_id where o.ref_id='$T' and o.kind='company_deletion_scheduled'")" "t"
eq "not a second, plain 'suspended' email" "$(mail subscription_suspended $T)" "0 -"
eq "suspended at once" "$(sql "select status from tenant_subscriptions where tenant_id='$T'")" "suspended"
has "staff can't change anything" "$(as owner "update products set name = name || '' where business_id='$B1'")" "suspended"
has "the console shows the date" "$(as admin "select purge_after is not null from platform_tenants() where tenant_id='$T'")" "t"
has "archiving twice is refused" "$(as admin "select platform_archive_company('$T','again','$NAME')")" "already set to be deleted"
has "no branch can be added" "$(sql "insert into businesses (name, tenant_id) values ('Sneaky', '$T')")" "being deleted"
has "nor moved in" "$(sql "update businesses set tenant_id='$T' where id='$BX'")" "being deleted"
has "'let them back in' needs a restore" "$(as admin "select platform_set_suspended('$T', false, null)")" "Restore it first"
eq "the job leaves it alone before the date" "$(sql "select run_company_purges()")" "0"
eq "everything is still there" "$(sql "select count(*) from businesses where tenant_id='$T'")" "3"

echo "--- restore"
ok "the admin restores it" "$(as admin "select platform_restore_company('$T')")"
eq "working again" "$(sql "select status <> 'suspended' from tenant_subscriptions where tenant_id='$T'")" "t"
eq "no delete date" "$(sql "select archived_at is null and purge_after is null from tenants where id='$T'")" "t"
eq "the owner is told it's kept" "$(mail company_restored $T)" "1 closed down"
eq "and can work again" "$(sql "select payload->>'stillSuspended' from email_outbox where ref_id='$T' and kind='company_restored'")" "false"
eq "not a second, plain 'active again' email" "$(mail subscription_reactivated $T)" "0 -"
has "restoring twice is refused" "$(as admin "select platform_restore_company('$T')")" "not set to be deleted"
ok "a suspended company can be archived" "$(as admin "select platform_set_suspended('$TX', true, 'not paid')")"
eq "a suspension email gives the reason" "$(mail subscription_suspended $TX)" "1 not paid"
ok "archived" "$(as admin "select platform_archive_company('$TX','closed','Other Company')")"
ok "and restored" "$(as admin "select platform_restore_company('$TX')")"
eq "it stays suspended as it was" "$(sql "select status from tenant_subscriptions where tenant_id='$TX'")" "suspended"
eq "the email says access is still suspended" "$(sql "select payload->>'stillSuspended' from email_outbox where ref_id='$TX' and kind='company_restored'")" "true"

echo "--- after 14 days: deleted for good"
IDS="{$B1,$B2,$B3}"
COUNT_SQL=$(sql "select string_agg(format('select %L t, count(*) n from public.%I where %I = any(%L::uuid[])', c.table_name, c.table_name, c.column_name, '$IDS'), ' union all ')
  from information_schema.columns c join information_schema.tables tb on tb.table_schema=c.table_schema and tb.table_name=c.table_name and tb.table_type='BASE TABLE'
  where c.table_schema='public' and c.column_name in ('business_id','for_business_id','from_business_id','to_business_id') and c.table_name <> 'audit_logs'")
BEFORE=$(sql "select coalesce(sum(n),0) from ($COUNT_SQL) x")
echo "      (rows under the company before: $BEFORE)"
AUDIT=$(sql "select count(*) from audit_logs where business_id = any('$IDS'::uuid[])")
ok "archived again" "$(as admin "select platform_archive_company('$T','closed down','$NAME')")"
eq "a new deletion emails again" "$(sql "select count(*) from email_outbox where ref_id='$T' and kind='company_deletion_scheduled'")" "2"
DAYS_FROM_NOW="((now() at time zone 'Africa/Nairobi')::date + %s + time '05:40') at time zone 'Africa/Nairobi'"
sql "update tenants set purge_after = $(printf "$DAYS_FROM_NOW" 5) where id='$T'" >/dev/null
eq "no reminder 5 days before" "$(sql "select run_company_purges()"; mail company_deletion_reminder $T)" "0
0 -"
sql "update tenants set purge_after = $(printf "$DAYS_FROM_NOW" 3) where id='$T'" >/dev/null
eq "the job runs on a reminder day (deletes nothing yet)" "$(sql "select run_company_purges()")" "0"
eq "a reminder 3 days before, with the reason" "$(mail company_deletion_reminder $T)" "1 closed down"
eq "saying 3 days, sent at 08:00 (or now if later)" "$(sql "select (payload->>'daysLeft') || ' ' || (to_char(send_after at time zone 'Africa/Nairobi', 'HH24:MI') = '08:00' or send_after <= created_at + interval '1 minute') from email_outbox where ref_id='$T' and kind='company_deletion_reminder'")" "3 true"
eq "the job runs again" "$(sql "select run_company_purges()")" "0"
eq "only once that day" "$(mail company_deletion_reminder $T)" "1 closed down"
sql "update tenants set purge_after = now() - interval '1 minute' where id='$T'" >/dev/null
eq "the job deletes it" "$(sql "set client_min_messages = error; select run_company_purges()")" "1"
eq "the owner is emailed that it's deleted, with the reason" "$(mail company_deleted $T)" "1 closed down"
eq "no purge failure logged" "$(sql "select count(*) from platform_audit where tenant_id='$T' and action='company_purge_failed'")" "0"
eq "no branch left" "$(sql "select count(*) from businesses where tenant_id='$T'")" "0"
LEFT=$(sql "select coalesce(string_agg(t || '=' || n, ' '), 'none') from ($COUNT_SQL) x where n > 0")
eq "nothing left under its branches" "$LEFT" "none"
eq "audit entries kept, link blanked ($AUDIT)" "$(sql "select count(*) >= $AUDIT from audit_logs where business_id is null")" "t"
eq "the company row is kept, marked deleted" "$(sql "select purged_at is not null and owner_user_id is null from tenants where id='$T'")" "t"
has "with who owned it" "$(sql "select purged_owner from tenants where id='$T'")" '"name"'
eq "no subscription (no bills, no reminders)" "$(sql "select count(*) from tenant_subscriptions where tenant_id='$T'")" "0"
eq "gone from the console list" "$(as admin "select count(*) from platform_tenants() where tenant_id='$T'")" "0"
has "the log says so" "$(sql "select details from platform_audit where tenant_id='$T' and action='company_purged'")" '"branches": 3'
eq "the name is free again" "$(sql "select business_name_available('$NAME')")" "t"
has "it can't be restored" "$(as admin "select platform_restore_company('$T')")" "deleted for good"
eq "the other company is untouched" "$(sql "select count(*) from businesses where tenant_id='$TX'")" "1"
eq "the old owner owns nothing now" "$(as owner "select (my_signup_state()->>'owns_company')")" "false"

echo "company archive: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
