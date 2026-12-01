#!/bin/bash
# Email system (20261223001): what queues an email, to whom, with what figures, and what never
# does. Runs on the throwaway test database (never live):
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/email/email_system_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
B9=b9000000-0000-0000-0000-000000000000
CA=c1000000-0000-0000-0000-000000000000
SUP=5e900000-0000-0000-0000-000000000000
row(){ sql "select $1 from email_outbox where $2 order by created_at desc limit 1"; }
count(){ sql "select count(*) from email_outbox where $1"; }

sql "delete from invitations where business_id in ('$B1','$B2');
delete from credit_payments where transaction_id::text like '7a100000-%'; delete from transactions where id::text like '7a100000-%';
delete from quote_lines where quote_id::text like '7b%'; delete from quotes where id::text like '7b%';
delete from purchase_items where purchase_id::text like '7c100000-%'; delete from purchases where id::text like '7c100000-%';
delete from debt_payments where recorded_by = 'Carl';" >/dev/null
sql "delete from email_outbox; delete from email_suppressions; delete from email_automations; delete from email_template_overrides;
delete from login_devices; delete from invitations where business_id in ('$B1','$B2');
update customers set email = 'alice@t.test', notify_service = true, notify_promotions = false where id = '$CA';
insert into businesses (id, name) select '$B9', 'Other Company' where not exists (select 1 from businesses where id = '$B9');
set session_replication_role = replica;
insert into auth.users (id, email, aud, role) values ('a1000000-0000-0000-0000-000000000000','mgr@t.test','authenticated','authenticated') on conflict do nothing;
update auth.users set encrypted_password = null where id = 'a1000000-0000-0000-0000-000000000000';
set session_replication_role = origin;
update tenants set owner_user_id = '00000000-0000-0000-0000-0000000000a0'
 where id = (select tenant_id from businesses where id = '$B1');" >/dev/null

echo "--- invitations"
INV=$(as owner "select create_invitation('$B1', 'Nina New', 'nina@t.test', null, 'Cashier', 'Welcome to the team')->>'id'" | tail -1)
ok "owner invites Nina" "$INV"
eq "one invitation email, queued" "$(count "kind='invitation' and to_email='nina@t.test' and status='queued'")" "1"
CODE=$(row "payload->'secret'->>'code'" "kind='invitation' and to_email='nina@t.test'")
eq "the code is in the queued email" "${#CODE}" "8"
eq "the invitation keeps only its fingerprint" "$(sql "select invitation_token = fn_code_hash('$CODE') from invitations where id='$INV'")" "t"
eq "the inviter's note goes in the email" "$(row "payload->>'message'" "kind='invitation' and to_email='nina@t.test'")" "Welcome to the team"
eq "it names the business and role" "$(row "(payload->'shop'->>'name')||' '||(payload->>'role')" "kind='invitation' and to_email='nina@t.test'")" "Main Cashier"
as owner "select create_invitation('$B1', 'Nina New', 'nina@t.test', null, 'Cashier')" >/dev/null
eq "a new code replaces it: a second invitation email, no 'cancelled' email" \
  "$(count "kind='invitation' and to_email='nina@t.test'")/$(count "kind='invitation_revoked'")" "2/0"
eq "the email with the old code is not sent, and its code is erased" "$(sql "select status||' '||(payload ? 'secret') from email_outbox where kind='invitation' and ref_id='$INV'")" "skipped false"
INV2=$(sql "select id from invitations where email='nina@t.test'")
as owner "select revoke_invitation('$INV2')" >/dev/null
eq "removing an open invitation tells Nina" "$(count "kind='invitation_revoked' and to_email='nina@t.test'")" "1"

echo "--- team changes"
sql "update business_memberships set role='Admin' where business_id='$B1' and user_id='00000000-0000-0000-0000-0000000000a1'" >/dev/null
eq "role change tells the member" "$(row "to_email||' '||(payload->>'oldRole')||'>'||(payload->>'newRole')" "kind='role_changed'")" "mgr@t.test Manager>Admin"
sql "update business_memberships set role='Manager' where business_id='$B1' and user_id='00000000-0000-0000-0000-0000000000a1'" >/dev/null
eq "and again when it changes back" "$(count "kind='role_changed'")" "2"

echo "--- sale receipts (off until turned on)"
sale(){ sql "begin;
insert into transactions (id, business_id, total, final_total, amount_paid, payment_method, customer_id, customer_name, staff_name)
 values ('$1', '$B1', 300, 300, $2, '$3', '$CA', 'Alice Old', 'Carl');
insert into transaction_items (transaction_id, product_id, product_name, unit_price, quantity, line_total)
 values ('$1', 'd1000000-0000-0000-0000-000000000000', 'Milk 1L', 100, 3, 300);
$4
commit;" >/dev/null; }
T1=7a100000-0000-0000-0000-000000000001
sale $T1 300 Cash ""
eq "no receipt email while the business hasn't turned it on" "$(count "kind='sale_receipt'")" "0"
eq "staff can't turn on a platform email" "$(as owner "select email_admin_save_automation('$B1','role_changed',false)" 2>&1 | grep -c "can't be changed here")" "1"
as owner "select email_admin_save_automation('$B1','sale_receipt',true)" >/dev/null
T2=7a100000-0000-0000-0000-000000000002
sale $T2 100 Credit_Debt ""
eq "a part-paid sale says part paid, with what is still owed" \
  "$(row "(payload->'doc'->>'status')||' '||(payload->'doc'->>'total')||' '||(payload->'doc'->>'paid')||' '||(payload->'doc'->>'balance')" "kind='sale_receipt'")" \
  "part_paid 300.00 100.00 200.00"
eq "the receipt number is the sale's own" "$(row "payload->'doc'->>'number' = fn_receipt_number('$T2')" "kind='sale_receipt'")" "t"
eq "the PDF is named after it" "$(row "payload->'doc'->>'filename' = fn_receipt_number('$T2')||'.pdf'" "kind='sale_receipt'")" "t"

echo "--- debt payment"
sql "insert into debt_payments (business_id, customer_id, amount_paid, remaining_debt, payment_method, recorded_by)
 values ('$B1', '$CA', 150, 50, 'M-Pesa', 'Carl')" >/dev/null
eq "the customer gets what they paid and what is left" "$(row "(payload->>'amount')||'/'||(payload->>'balance')" "kind='debt_payment_received'")" "150.00/50.00"

echo "--- documents staff send"
Q=7b100000-0000-0000-0000-000000000001
sql "insert into quotes (id, business_id, number, customer_id, customer_name, issue_date, valid_until, status, subtotal, vat_total, delivery_fee, total)
 values ('$Q', '$B1', 'Q-0007', '$CA', 'Alice Old', current_date, current_date + 14, 'draft', 500, 0, 50, 550) on conflict (id) do nothing;
insert into quote_lines (quote_id, business_id, position, name, unit, quantity, unit_price, line_net, line_vat, line_total)
 values ('$Q', '$B1', 1, 'Milk 1L', 'L', 5, 100, 500, 0, 500);
insert into quotes (id, business_id, number, customer_name, issue_date, valid_until, status, subtotal, total)
 values ('7b900000-0000-0000-0000-000000000009', '$B9', 'Q-OTHER', 'Not yours', current_date, current_date, 'draft', 1, 1) on conflict (id) do nothing;" >/dev/null
has "a cashier without quotes.manage can't email it" "$(as cash "select staff_email_document('quote', '$Q')" 2>&1)" "ERROR"
R=$(as owner "select staff_email_document('quote', '$Q')->>'status'")
eq "the owner can; it goes to the customer's own email" "$R/$(row "to_email" "kind='quote_sent'")" "queued/alice@t.test"
eq "a second tap in the same minute doesn't send twice" "$(as owner "select staff_email_document('quote', '$Q')->>'status'")" "duplicate"
eq "the email's figures are the quote's own" "$(row "(payload->'doc'->>'number')||' '||(payload->'doc'->>'total')||' '||jsonb_array_length(payload->'doc'->'lines')" "kind='quote_sent'")" "Q-0007 550.00 1"
eq "sending it marks the quote sent" "$(sql "select status from quotes where id='$Q'")" "sent"
has "another company's document can't be emailed" "$(as owner "select staff_email_document('quote', '7b900000-0000-0000-0000-000000000009', 'me@t.test')" 2>&1)" "ERROR"
sql "update customers set notify_service = false where id='$CA'; delete from email_outbox where kind='quote_sent'" >/dev/null
has "a customer who turned emails off is told, not emailed" \
  "$(as owner "select staff_email_document('quote', '$Q', 'alice@t.test')->>'message'")" "turned these emails off"
sql "update customers set notify_service = true where id='$CA'" >/dev/null
eq "statements read the customer's ledger" "$(sql "select (fn_email_doc('statement', '$CA')->'doc'->>'type')")" "statement"

echo "--- templates"
has "an unknown variable is refused" "$(as owner "select email_admin_save_template('$B1','quote_sent','{\"subject\":\"Quote {{nope}}\"}')" 2>&1)" "Unknown variable"
has "HTML is refused" "$(as owner "select email_admin_save_template('$B1','quote_sent','{\"intro\":\"<b>hi</b>\"}')" 2>&1)" "plain text"
ok "known variables are fine" "$(as owner "select email_admin_save_template('$B1','quote_sent','{\"subject\":\"Your quote {{document_number}} from {{business_name}}\"}')" 2>&1)"
eq "the library shows it" "$(as owner "select x->'override'->>'subject' from jsonb_array_elements(email_admin_overview('$B1')) x where x->>'kind'='quote_sent'")" "Your quote {{document_number}} from {{business_name}}"
has "a cashier can't read the email screens" "$(as cash "select email_admin_overview('$B1')" 2>&1)" "ERROR"
has "only platform admins see platform emails" "$(as owner "select email_admin_overview(null)" 2>&1)" "platform admins"
as owner "select email_admin_reset_template('$B1','quote_sent')" >/dev/null
eq "restore default removes it" "$(sql "select count(*) from email_template_overrides where business_id='$B1'")" "0"

echo "--- sending, retries, provider reports"
sql "update email_outbox set send_after = now() - interval '1 minute', next_attempt_at = now() - interval '1 minute' where status='queued'" >/dev/null
N=$(sql "select count(*) from fn_email_claim_batch(100, 80)")
ok "the sender claims what is due ($N)" "$N"
eq "nothing still queued holds a dead code" "$(sql "select count(*) from email_outbox where kind='invitation' and status in ('queued','sending')")" "0"
ID=$(row "id" "kind='debt_payment_received'")
sql "select fn_email_finish('$ID', 'failed', null, 'timeout')" >/dev/null
eq "a failure is retried later, not given up" "$(row "status||' '||(next_attempt_at > now())" "id='$ID'")" "queued true"
sql "update email_outbox set status='sending', attempts=5 where id='$ID'; select fn_email_finish('$ID', 'failed', null, 'timeout')" >/dev/null
eq "after 5 tries it is failed" "$(row "status" "id='$ID'")" "failed"
eq "retry and failure are in its history" "$(sql "select string_agg(event, ',' order by id) from email_events where outbox_id='$ID'")" "queued,retry,failed"
INVROW=$(row "id" "kind='invitation_revoked' and status='sending'")
sql "select fn_email_finish('$INVROW', 'sent', 're_123', null, 'Invitation cancelled')" >/dev/null
eq "accepted by the provider is 'sent', not delivered" "$(row "status||' '||(subject)" "id='$INVROW'")" "sent Invitation cancelled"
sql "select fn_email_provider_event('re_123', 'email.delivered', 'evt1', now(), null)" >/dev/null
eq "only the provider's report makes it delivered" "$(row "status" "id='$INVROW'")" "delivered"
eq "the same report twice is ignored" "$(sql "select fn_email_provider_event('re_123', 'email.delivered', 'evt1', now(), null)")" "duplicate"
sql "select fn_email_provider_event('re_123', 'email.delivery_delayed', 'evt2', now(), null)" >/dev/null
eq "a later 'delayed' doesn't move it back" "$(row "status" "id='$INVROW'")" "delivered"
sql "select fn_email_provider_event('re_123', 'email.bounced', 'evt3', now(), 'mailbox full')" >/dev/null
eq "a bounce is recorded and the address is blocked" "$(row "status" "id='$INVROW'")/$(sql "select reason from email_suppressions")" "bounced/bounced"
as owner "select create_invitation('$B1', 'Nina New', 'nina@t.test', null, 'Cashier')" >/dev/null
eq "nothing more is sent to a bounced address" "$(row "status" "kind='invitation' and to_email='nina@t.test'")" "skipped"

echo "--- logs"
L=$(as owner "select email_admin_logs('$B1')")
has "the business sees its emails" "$L" "quote_sent"
eq "never the payload or codes" "$(echo "$L" | grep -c '"secret"\|"payload"')" "0"
eq "and nothing from other businesses" "$(as owner "select count(*) from jsonb_array_elements(email_admin_logs('$B1')) x where x->>'businessName' <> 'Main'")" "0"

echo "--- buying"
sql "insert into suppliers (id, business_id, name, phone, product_supplied, email) values ('$SUP', '$B1', 'Dairy Co', '0700000000', 'Milk', 'orders@dairy.test') on conflict (id) do update set email='orders@dairy.test';
insert into purchases (id, business_id, supplier_name, supplier_id, total_amount, status, created_by)
 values ('7c100000-0000-0000-0000-000000000001', '$B1', 'Dairy Co', '$SUP', 1000, 'Pending', 'Mary');
insert into purchase_items (purchase_id, name, quantity, unit, price) values ('7c100000-0000-0000-0000-000000000001', 'Milk', 10, 'L', 100);
update purchases set status='Ordered' where id='7c100000-0000-0000-0000-000000000001';" >/dev/null
eq "purchase orders don't email the supplier until turned on" "$(count "kind='purchase_order'")" "0"
as owner "select email_admin_save_automation('$B1','purchase_order',true)" >/dev/null
sql "insert into purchases (id, business_id, supplier_name, supplier_id, total_amount, status, created_by)
 values ('7c100000-0000-0000-0000-000000000002', '$B1', 'Dairy Co', '$SUP', 2000, 'Pending', 'Mary');
insert into purchase_items (purchase_id, name, quantity, unit, price) values ('7c100000-0000-0000-0000-000000000002', 'Milk', 20, 'L', 100);
update purchases set status='Ordered' where id='7c100000-0000-0000-0000-000000000002';" >/dev/null
eq "turned on: the supplier gets the order with its lines" "$(row "to_email||' '||(payload->'doc'->>'total')||' '||jsonb_array_length(payload->'doc'->'lines')" "kind='purchase_order'")" "orders@dairy.test 2000.00 1"

echo "--- daily digests"
sql "update products set min_stock = 20, stock = 5 where id='d3000000-0000-0000-0000-000000000000'" >/dev/null
sql "select run_email_schedules((current_date + time '08:00') at time zone 'Africa/Nairobi')" >/dev/null
# Other suites may leave an Admin in B1 (Admins get it too); what matters is owner + manager, no cashier.
eq "low stock: one list to owner and manager, not the cashier" "$(sql "select string_agg(to_email, ',' order by to_email) from email_outbox where kind='low_stock_digest' and to_email in ('mgr@t.test','owner@t.test','cash@t.test')")" "mgr@t.test,owner@t.test"
DIGESTS=$(count "kind='low_stock_digest'")
sql "select run_email_schedules((current_date + time '09:00') at time zone 'Africa/Nairobi')" >/dev/null
eq "an hour later nothing is sent again" "$(count "kind='low_stock_digest'")" "$DIGESTS"
eq "before 07:00 nothing goes" "$(sql "delete from email_outbox where kind='low_stock_digest'; select run_email_schedules((current_date + time '05:00') at time zone 'Africa/Nairobi')")/$(count "kind='low_stock_digest'")" "0/0"

echo "--- subscription and security"
PPREF=QWE$RANDOM
sql "insert into platform_payments (tenant_id, paid_on, amount, method, reference, plan_code, billing_cycle, period_from, period_to)
 select tenant_id, current_date, 3000, 'M-Pesa', '$PPREF', 'pro_plus', 'monthly', current_date, current_date + 30 from businesses where id='$B1'" >/dev/null
eq "the company owner gets the subscription receipt" "$(row "to_email||' '||(payload->'doc'->>'total')||' '||(payload->'doc'->>'status')" "kind='subscription_payment_received'")" "owner@t.test 3000.00 paid"
sql "update auth.users set encrypted_password = 'x1' where id='a1000000-0000-0000-0000-000000000000'" >/dev/null
sql "update auth.users set encrypted_password = 'x2' where id='a1000000-0000-0000-0000-000000000000'" >/dev/null
eq "a password change is always emailed" "$(count "kind='password_changed' and to_email='mgr@t.test'")" "1"
sql "insert into auth.sessions (id, user_id, user_agent, ip) values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000000', 'Chrome on Windows', '10.0.0.1');
insert into auth.sessions (id, user_id, user_agent, ip) values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000000', 'Chrome on Windows', '10.0.0.1');" >/dev/null
eq "the first device is only remembered" "$(count "kind='new_device_login'")" "0"
sql "insert into auth.sessions (id, user_id, user_agent, ip) values (gen_random_uuid(), 'a1000000-0000-0000-0000-000000000000', 'Safari on iPhone', '10.0.0.2')" >/dev/null
eq "a new one is emailed" "$(count "kind='new_device_login' and to_email='mgr@t.test'")" "1"

echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" -eq 0 ]
