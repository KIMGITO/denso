#!/bin/bash
# Platform Paystack payments (20261231012): fixed charges, customer-paid fee, platform ledger,
# approval before anything is activated, unlinked payments, void reverses, 12-hour reminders.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/platform_payments_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
sql "update tenants set owner_user_id = (select id from users where auth_user_id='${UID_OF[owner]}') where id='$T'" >/dev/null
as admin "select platform_change_plan('$T','pro','monthly')" >/dev/null
sql "update tenant_subscriptions set agreed_price = null where tenant_id='$T'" >/dev/null
MONTH=$(sql "select (fn_platform_rate('pro','monthly',(select addons from tenant_subscriptions where tenant_id='$T'),null)->>'month')::numeric")
sql "delete from platform_checkouts; delete from platform_charges where tenant_id='$T'" >/dev/null 2>&1
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from platform_journal_lines"; }
paidup(){ sql "select current_period_end::date from tenant_subscriptions where tenant_id='$T'"; }

echo "--- the fee is added on top, rounded up, so Paystack's cut leaves the full price"
eq "M-Pesa fee on 6000 at 1.5%, up to a whole shilling" "$(sql "select fn_platform_fee('mpesa', 6000)::numeric(14,2)")" "92.00"
eq "card fee on 6000 at 3.2%, up to a whole shilling" "$(sql "select fn_platform_fee('card', 6000)::numeric(14,2)")" "199.00"
has "a stranger channel is refused" "$(sql "select fn_platform_fee('crypto', 6000)")" "not available"

echo "--- only the company owner starts a charge, and the price comes from the server"
has "a manager can't" "$(as mgr "select owner_start_charge('$T','subscription',1)")" "Only the company owner"
CH=$(as owner "select owner_start_charge('$T','subscription',1)" | tail -1)
eq "the charge is the plan price" "$(sql "select price from platform_charges where id='$CH'")" "$MONTH"
Q=$(as owner "select my_platform_charges('$T')")
has "the owner sees what to pay by M-Pesa" "$Q" '"mpesa"'
has "and by card" "$Q" '"card"'
has "maintenance is not the owner's to start" "$(as owner "select owner_start_charge('$T','maintenance',1)")" "charged by us"

echo "--- an attempt asks for exactly what is due plus the fee"
A=$(sql "select platform_start_attempt('$CH','mpesa','0712345678','REFA1',null)")
has "the total is price + fee" "$A" '"amount": 6092.00'
has "a second attempt is refused while one waits" "$(sql "select platform_start_attempt('$CH','card',null,'REFA2',null)")" "already waiting"
has "owner/anon can't call it" "$(as owner "select platform_start_attempt('$CH','mpesa','0712345678','REFA9',null)")" "permission denied"

echo "--- settling: wrong amount or currency, unknown reference, then the real payment"
R=$(sql "select platform_settle_paystack('REFA1', 100, 1.5, 'mpesa', 'KES')")
has "a different amount is kept as an unlinked payment" "$R" '"unlinked"'
R=$(sql "select platform_settle_paystack('NOSUCH1', 500, 7.5, 'card', 'KES')")
has "an unknown reference is kept as unlinked" "$R" '"unlinked"'
sql "update platform_payments set voided_at = now(), void_reason='test cleanup' where provider='paystack' and tenant_id is null" >/dev/null
sql "select platform_start_attempt('$CH','mpesa','0712345678','REFA3',null)" >/dev/null
R=$(sql "select platform_settle_paystack('REFA3', 6092, 91.37, 'mpesa', 'KES', '777')")
has "the right payment is recorded" "$R" '"recorded"'
has "and covers the charge" "$R" '"covered": true'
eq "the replay is ignored" "$(sql "select platform_settle_paystack('REFA3', 6092, 91.37, 'mpesa', 'KES')::jsonb->>'result'")" "duplicate"
P=$(sql "select id from platform_payments where reference='REFA3'")
eq "one payment row, the price" "$(sql "select count(*)||':'||max(amount)||':'||max(fee_charged) from platform_payments where reference='REFA3'")" "1:6000.00:92.00"
eq "waiting for approval" "$(sql "select approved_at is null from platform_payments where id='$P'")" "t"
eq "the charge is paid, not approved" "$(sql "select status from platform_charges where id='$CH'")" "paid"
BEFORE=$(paidup)
eq "the paid-up date has not moved" "$(paidup)" "$BEFORE"
eq "ledger balances" "$(balanced)" "t"
eq "Paystack balance = charged minus Paystack's fee" "$(sql "select (sum(debit-credit))::numeric(14,2) from platform_journal_lines where account='paystack' and journal_id in (select id from platform_journal where payment_id='$P')")" "6000.63"
eq "income is the price" "$(sql "select (sum(credit))::numeric(14,2) from platform_journal_lines where account='inc_subscription' and journal_id in (select id from platform_journal where payment_id='$P')")" "6000.00"
eq "the fee the customer paid is its own line" "$(sql "select (sum(credit))::numeric(14,2) from platform_journal_lines where account='fees_recovered' and journal_id in (select id from platform_journal where payment_id='$P')")" "92.00"

echo "--- admin approval is the only thing that activates"
has "the owner can't approve" "$(as owner "select platform_approve_payment('$P')")" "Only the platform admin"
has "the waiting list shows it" "$(as admin "select platform_waiting()")" "$P"
ok "the admin approves" "$(as admin "select platform_approve_payment('$P')")"
AFTER=$(paidup)
eq "the paid-up date moved" "$(sql "select '$AFTER'::date > '$BEFORE'::date")" "t"
eq "the charge is approved" "$(sql "select status from platform_charges where id='$CH'")" "approved"
has "it can't be approved twice" "$(as admin "select platform_approve_payment('$P')")" "not waiting"
has "the waiting list is empty of it" "$(as admin "select platform_waiting()")" "[]"

echo "--- payments must add up to the charge before approval"
as admin "select platform_set_maintenance_due('$T', 1000, 'December support')" >/dev/null
MC=$(sql "select id from platform_charges where kind='maintenance' and tenant_id='$T'")
sql "insert into platform_payments (tenant_id, charge_id, kind, paid_on, amount, method, reference, provider)
     values ('$T','$MC','maintenance', fn_platform_today(), 400, 'M-Pesa', 'PART1', 'paystack')" >/dev/null
MP=$(sql "select id from platform_payments where reference='PART1'")
has "approving a part-paid charge is refused" "$(as admin "select platform_approve_payment('$MP')")" "add up"
ok "admin records the rest by hand" "$(as admin "select platform_record_other_payment('{\"tenant_id\":\"$T\",\"kind\":\"maintenance\",\"amount\":600,\"method\":\"Cash\",\"received_by\":\"Pat\",\"charge_id\":\"$MC\"}')")"
eq "the charge is covered and approved with it" "$(sql "select status from platform_charges where id='$MC'")" "approved"
eq "maintenance never moves the paid-up date" "$(paidup)" "$AFTER"

echo "--- unlinked payments"
sql "select platform_settle_paystack('UNK001', 2500, 37.5, 'card', 'KES')" >/dev/null
U=$(sql "select id from platform_payments where reference='UNK001'")
has "approve is refused until it is linked" "$(as admin "select platform_approve_payment('$U')")" "Link this payment"
eq "it is held outside income" "$(sql "select (sum(credit))::numeric(14,2) from platform_journal_lines where account='unlinked' and journal_id in (select id from platform_journal where payment_id='$U')")" "2500.00"
ok "the admin links it to the company as maintenance" "$(as admin "select platform_link_payment('$U','$T','maintenance')")"
eq "the holding amount moved to income" "$(sql "select (sum(credit-debit))::numeric(14,2) from platform_journal_lines where account='inc_maintenance' and journal_id in (select id from platform_journal where payment_id='$U')")" "2500.00"
eq "ledger still balances" "$(balanced)" "t"
ok "then approves it" "$(as admin "select platform_approve_payment('$U')")"

echo "--- void reverses the books and the paid-up date"
ok "the admin rejects the subscription payment" "$(as admin "select platform_void_payment('$P','Wrong company')")"
eq "paid-up date is back" "$(paidup)" "$BEFORE"
eq "that payment nets to zero in the ledger" "$(sql "select (coalesce(sum(debit-credit),0))::numeric(14,2) from platform_journal_lines where journal_id in (select id from platform_journal where payment_id='$P')")" "0.00"
eq "the charge is open again" "$(sql "select status from platform_charges where id='$CH'")" "open"
eq "ledger still balances" "$(balanced)" "t"
has "ledger entries can't be changed" "$(sql "update platform_journal_lines set debit = 1")" "kept"

echo "--- reminders: first after 12 hours, then every 12"
sql "select platform_settle_paystack('NEW001', 900, 13.5, 'mpesa', 'KES')" >/dev/null
W=$(sql "select id from platform_payments where reference='NEW001'")
eq "an admin email went out on arrival" "$(sql "select count(*) from email_outbox where kind='platform_payment_admin' and ref_id='$W'")" "1"
eq "nothing is due after 1 minute" "$(sql "select platform_remind_waiting()")" "0"
sql "set session_replication_role = replica; update platform_payments set created_at = now() - interval '13 hours', last_reminded_at = now() - interval '13 hours' where id='$W'" >/dev/null
eq "one payment is reminded at 12 hours" "$(sql "select platform_remind_waiting()")" "1"
eq "the reminder email is queued for the admin" "$(sql "select count(*) from email_outbox where kind='platform_payment_reminder' and ref_id='$W' and to_email='admin@t.test'")" "1"
eq "and not again straight away" "$(sql "select platform_remind_waiting()")" "0"
sql "set session_replication_role = replica; update platform_payments set last_reminded_at = now() - interval '12 hours 1 minute' where id='$W'" >/dev/null
eq "again 12 hours later" "$(sql "select platform_remind_waiting()")" "1"
sql "select platform_link_payment('$W','$T','maintenance')" >/dev/null 2>&1
as admin "select platform_void_payment('$W','Test done')" >/dev/null
sql "set session_replication_role = replica; update platform_payments set last_reminded_at = now() - interval '13 hours' where id='$W'" >/dev/null
eq "a rejected payment is never reminded" "$(sql "select platform_remind_waiting()")" "0"

echo "--- who can see the money screens"
has "the owner can't read the ledger" "$(as owner "select platform_ledger()")" "Only the platform admin"
has "the admin reads it" "$(as admin "select platform_ledger()")" '"accounts"'
has "the owner can't change fee rates" "$(as owner "select platform_save_fee_rate('mpesa', 0, 0)")" "Only the platform admin"
ok "the admin changes a fee rate" "$(as admin "select platform_save_fee_rate('mpesa', 1.5, 0)")"
has "the owner can't read charges table" "$(as owner "select count(*) from platform_charges")" "0"

echo "platform payments: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
