#!/bin/bash
# 20261231027: full company export queue. Who may ask, limits, before-delete export, secrets left out.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/exports/data_exports_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
sql "delete from data_exports; delete from email_outbox where kind='data_export_ready';" >/dev/null
T1=$(sql "select tenant_id from businesses where id='$B1'")

echo "--- asking"
has "a cashier can't" "$(as cash "select request_company_export('$B1')")" "does not allow"
E1=$(as owner "select request_company_export('$B1')")
ok "the owner can" "$E1"
eq "asking again while it builds gives the same one" "$(as owner "select request_company_export('$B1')")" "$E1"
eq "logged" "$(sql "select count(*) from audit_logs where table_name='data_exports' and record_id='$E1'")" "1"
eq "the owner sees it" "$(as owner "select count(*) from data_exports")" "1"
eq "a cashier doesn't" "$(as cash "select count(*) from data_exports")" "0"
has "nobody writes to it directly" "$(as owner "update data_exports set status='ready'")" "permission denied"

echo "--- the function's queue"
eq "claimed" "$(sql "select (data_export_claim()).id")" "$E1"
eq "building" "$(sql "select status from data_exports where id='$E1'")" "building"
eq "nothing else waiting" "$(sql "select (data_export_claim()).id is null")" "t"
sql "select data_export_finish('$E1', true, '$B1/$E1.zip', 12345, 150, 900, 3, 0, 'https://x.test/signed')" >/dev/null
eq "ready" "$(sql "select status from data_exports where id='$E1'")" "ready"
eq "7 days" "$(sql "select expires_at::date - now()::date from data_exports where id='$E1'")" "7"
eq "emailed to the owner" "$(sql "select to_email from email_outbox where kind='data_export_ready' and ref_id='$E1'")" "owner@t.test"
has "the link is in the email" "$(sql "select payload->>'url' from email_outbox where kind='data_export_ready' and ref_id='$E1'")" "https://x.test/signed"
E2=$(as owner "select request_company_export('$B1')"); sql "select data_export_claim()" >/dev/null; sql "select data_export_finish('$E2', true, 'p', 1, 1, 1, 0, 0, 'u')" >/dev/null
E3=$(as owner "select request_company_export('$B1')"); sql "select data_export_claim()" >/dev/null; sql "select data_export_finish('$E3', false, null, null, null, null, null, null, null, 'boom')" >/dev/null
eq "a failed one doesn't count" "$(sql "select status from data_exports where id='$E3'")" "failed"
E4=$(as owner "select request_company_export('$B1')"); sql "select data_export_claim()" >/dev/null; sql "select data_export_finish('$E4', true, 'p', 1, 1, 1, 0, 0, 'u')" >/dev/null
has "3 a day" "$(as owner "select request_company_export('$B1')")" "3 full exports today"
sql "update data_exports set expires_at = now() - interval '1 minute' where id='$E2'" >/dev/null
eq "expired ones are handed back for deleting" "$(sql "select path from data_export_expired()")" "p"

echo "--- what is read"
has "products are exported" "$(sql "select export_company_tables()")" "products"
has "no secret tables" "$(sql "select array_to_string(export_company_tables(), ' ') !~ '(mpesa_payment_secrets|card_payment_secrets|mpesa_callback_tokens|data_exports)'")" "t"
eq "kra pins are kept" "$(sql "select 'kra_pin' ~* export_secret_column_pattern()")" "f"
eq "staff PINs are not" "$(sql "select 'pin' ~* export_secret_column_pattern()")" "t"
has "a user can't read the table list" "$(as owner "select export_company_tables()")" "permission denied"

echo "--- before a company is deleted"
sql "update tenants set archived_at = now(), purge_after = now() + interval '14 days', archive_reason = 'test' where id = '$T1'" >/dev/null
eq "one is queued for the owner" "$(sql "select count(*) from data_exports where tenant_id='$T1' and reason='before_delete' and status='queued'")" "1"
EB=$(sql "select id from data_exports where reason='before_delete'")
sql "select data_export_claim()" >/dev/null; sql "select data_export_finish('$EB', true, 'p', 1, 1, 1, 0, 0, 'u')" >/dev/null
eq "kept until the delete day" "$(sql "select expires_at::date - now()::date from data_exports where id='$EB'")" "14"
eq "it says when it will be deleted" "$(sql "select (payload->>'deleteOn') is not null from email_outbox where ref_id='$EB'")" "t"
sql "update tenants set archived_at = null, purge_after = null where id = '$T1'" >/dev/null

echo "--- one customer's data"
C1=c1000000-0000-0000-0000-000000000000
has "a cashier can't" "$(as cash "select customer_data_export('$C1')")" "does not allow"
OUT=$(as owner "select customer_data_export('$C1')")
has "profile in it" "$OUT" "Alice Old"
has "her sale in it" "$(as owner "select (customer_data_export('$C1')->'records'->'transactions'->0->>'final_total')")" "100"
eq "another customer's sale is not" "$(as owner "select jsonb_array_length(customer_data_export('c2000000-0000-0000-0000-000000000000')->'records'->'transactions')")" ""
eq "logged" "$(sql "select count(*) >= 1 from audit_logs where table_name='customers' and record_id='$C1' and action='EXPORT'")" "t"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
