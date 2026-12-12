#!/bin/bash
# Create the company first, then pay (20261231016): the company is made locked
# ('awaiting_payment'), its checkout is priced on the server and re-priced by add-ons, the
# payment window is 15 min (M-Pesa) / 30 min (card), the owner can read (and Realtime can send)
# their own attempts, the payment switches the company on with a paid-up date, the books
# balance, companies never paid for are emailed on day 2, 15 and 30 and deleted after 30 days
# with the owner's unused sign-in, and a late renewal is charged the grace days worked.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/create_then_pay_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[kim]=a5100000-0000-0000-0000-000000000000
UID_OF[lee]=a5200000-0000-0000-0000-000000000000
UID_OF[unv]=a5300000-0000-0000-0000-000000000000
UID_OF[tia]=a5400000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[kim]}','kim@t.test','authenticated','authenticated'),
 ('${UID_OF[lee]}','lee@t.test','authenticated','authenticated'),
 ('${UID_OF[unv]}','unv@t.test','authenticated','authenticated'),
 ('${UID_OF[tia]}','tia@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000005a1','${UID_OF[kim]}','Kim Create','kim@t.test','kim@t.test'),
 ('00000000-0000-0000-0000-0000000005a2','${UID_OF[lee]}','Lee Late','lee@t.test','lee@t.test'),
 ('00000000-0000-0000-0000-0000000005a3','${UID_OF[unv]}','Un Verified','unv@t.test',NULL),
 ('00000000-0000-0000-0000-0000000005a4','${UID_OF[tia]}','Tia Trial','tia@t.test','tia@t.test') ON CONFLICT DO NOTHING;
UPDATE public.users SET verified_email = email WHERE auth_user_id IN ('${UID_OF[kim]}','${UID_OF[lee]}','${UID_OF[tia]}');
UPDATE public.users SET verified_email = NULL WHERE auth_user_id = '${UID_OF[unv]}';
UPDATE public.platform_settings SET trial_enabled = false;" >/dev/null
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from platform_journal_lines"; }
j(){ sql "select ('$1'::jsonb)->>'$2'"; }
mk(){ as "$1" "select create_company_for_checkout('$2','monthly','{}','$3','Shop','Kenya','Ksh')" | tail -1; }

echo "--- Create makes the company at once, locked"
has "an unverified email can't create" "$(as unv "select create_company_for_checkout('pro','monthly','{}','Unv Shop','Shop','Kenya','Ksh')")" "verify your email"
has "a plan that can't be bought online is refused" "$(as kim "select create_company_for_checkout('perpetual','monthly','{}','Kim Perpetual','Shop','Kenya','Ksh')")" "can't be paid for online"
eq "and nothing was made" "$(sql "select count(*) from tenants t join users u on u.id=t.owner_user_id where u.auth_user_id='${UID_OF[kim]}'")" "0"
R=$(mk kim pro 'Kim Hardware')
T=$(j "$R" tenant_id); B=$(j "$R" business_id)
eq "a new company" "$(j "$R" existing)" "false"
eq "waiting for payment, on the chosen plan" "$(sql "select status||':'||plan_code||':'||billing_cycle from tenant_subscriptions where tenant_id='$T'")" "awaiting_payment:pro:monthly"
eq "the business and main branch exist" "$(sql "select count(*) from branches where business_id='$B'")" "1"
eq "Kim is its Owner" "$(sql "select role from business_memberships m join users u on u.id=m.user_id where m.business_id='$B' and u.auth_user_id='${UID_OF[kim]}'")" "Owner"
eq "the app sees 'awaiting_payment', not writable" "$(as kim "select (get_plan_usage('$B')->>'status')||':'||(get_plan_usage('$B')->>'writable')")" "awaiting_payment:false"
has "nothing can be changed until paid" "$(as kim "insert into branches (business_id, name, address) values ('$B','Second','x')")" "Pay for your plan"
eq "no trial was used" "$(sql "select count(*) from trial_claims where auth_user_id='${UID_OF[kim]}'")" "0"
R2=$(mk kim pro 'Kim Other Name')
eq "Create again gives back the company already waiting" "$(j "$R2" tenant_id):$(j "$R2" existing)" "$T:true"

echo "--- the checkout for that company is priced on the server"
has "someone else can't open its checkout" "$(as lee "select start_company_checkout('$T','pro','monthly','{}')")" "Only the company owner"
C1=$(as kim "select start_company_checkout('$T','pro','monthly','{}')" | tail -1)
eq "Pro, one month (with set-up)" "$(j "$C1" price)" "6000.00"
eq "a sign-up charge on the company" "$(sql "select kind||':'||(tenant_id='$T')::text from platform_charges where id='$(j "$C1" id)'")" "signup:true"
eq "the same choice gives the same charge" "$(j "$(as kim "select start_company_checkout('$T','pro','monthly','{}')" | tail -1)" id)" "$(j "$C1" id)"
C2=$(as kim "select start_company_checkout('$T','pro','monthly','{online_store}')" | tail -1)
eq "ticking an add-on raises it" "$(j "$C2" price)" "10200.00"
eq "the first charge is cancelled" "$(sql "select status from platform_charges where id='$(j "$C1" id)'")" "cancelled"
eq "the choice is kept on the company" "$(sql "select addons::text from tenant_subscriptions where tenant_id='$T'")" "{online_store}"
CH=$(j "$C2" id)

echo "--- one payment stays open 15 min (M-Pesa) or 30 min (card)"
eq "M-Pesa window" "$(sql "select fn_platform_attempt_window('mpesa')")" "00:15:00"
eq "card window" "$(sql "select fn_platform_attempt_window('card')")" "00:30:00"
sql "select platform_start_attempt('$CH','card','','CTP0CARD1','${UID_OF[kim]}')" >/dev/null
sql "update platform_checkouts set created_at = now() - interval '20 minutes' where reference='CTP0CARD1'" >/dev/null
has "a 20-minute-old card payment is still open" "$(as kim "select start_company_checkout('$T','pro','monthly','{}')")" "still waiting"
eq "and still shows as waiting" "$(sql "select fn_platform_charge_view('$CH')->'pending'->>'reference'")" "CTP0CARD1"
has "it says when it ends" "$(as kim "select my_platform_attempt('CTP0CARD1')::text")" "expires_at"
sql "update platform_checkouts set created_at = now() - interval '31 minutes' where reference='CTP0CARD1'" >/dev/null
A=$(sql "select platform_start_attempt('$CH','mpesa','254712345678','CTP0MPESA1','${UID_OF[kim]}')")
has "after 30 minutes a new M-Pesa prompt may start" "$A" '"amount"'
eq "the old card payment is closed" "$(sql "select status from platform_checkouts where reference='CTP0CARD1'")" "failed"

echo "--- the owner reads their own attempt (what Realtime sends)"
eq "Kim sees her attempt" "$(as kim "select status from platform_checkouts where reference='CTP0MPESA1'")" "pending"
eq "Lee does not" "$(as lee "select count(*) from platform_checkouts where reference='CTP0MPESA1'")" "0"
eq "the table is sent by Realtime" "$(sql "select count(*) from pg_publication_tables where pubname='supabase_realtime' and tablename='platform_checkouts'")" "$(sql "select count(*) from pg_publication where pubname='supabase_realtime'")"

echo "--- paid: the company switches on"
AMT=$(j "$A" amount)
R=$(sql "select platform_settle_paystack('CTP0MPESA1', $AMT, 150, 'mpesa', 'KES', '777')")
has "recorded and switched on" "$R" '"switched_on": true'
eq "active, Pro monthly" "$(sql "select status||':'||plan_code||':'||billing_cycle from tenant_subscriptions where tenant_id='$T'")" "active:pro:monthly"
eq "the add-on is on" "$(sql "select addons::text from tenant_subscriptions where tenant_id='$T'")" "{online_store}"
eq "paid up for 30 days" "$(sql "select ((current_period_end at time zone 'Africa/Nairobi')::date - (now() at time zone 'Africa/Nairobi')::date) from tenant_subscriptions where tenant_id='$T'")" "30"
eq "the app sees it writable" "$(as kim "select get_plan_usage('$B')->>'writable'")" "true"
eq "the attempt shows paid (Realtime sends this row)" "$(as kim "select status from platform_checkouts where reference='CTP0MPESA1'")" "paid"
eq "the charge is approved" "$(sql "select status from platform_charges where id='$CH'")" "approved"
eq "the payment is on the company, approved" "$(sql "select (tenant_id='$T')::text||':'||(approved_at is not null)::text||':'||kind from platform_payments where reference='CTP0MPESA1'")" "true:true:subscription"
has "checking out again says it is paid" "$(as kim "select start_company_checkout('$T','pro','monthly','{}')")" "already paid"
ok "now a change saves" "$(as kim "update branches set address='Moi Avenue' where business_id='$B'")"
eq "the books balance" "$(balanced)" "t"
eq "income is the price" "$(sql "select (sum(credit))::numeric(14,2) from platform_journal_lines where account='inc_subscription' and journal_id in (select id from platform_journal where payment_id=(select id from platform_payments where reference='CTP0MPESA1'))")" "10200.00"
eq "the owner gets a receipt" "$(sql "select count(*) from email_outbox where kind='subscription_payment_received' and ref_id=(select id from platform_payments where reference='CTP0MPESA1')")" "1"

echo "--- never paid for: emails on day 2, 5 and 7, deleted after day 7 (20261231033)"
RL=$(mk lee pro 'Lee Late Shop'); TL=$(j "$RL" tenant_id)
age(){ sql "update tenants set created_at = now() - interval '$2 days' where id='$1'" >/dev/null; }
mails(){ sql "select count(*) from email_outbox where kind='$1' and ref_id='$2'"; }
age "$TL" 1
eq "day 1: kept, no email" "$(sql "select run_unpaid_company_cleanup()")|$(mails unpaid_company_reminder "$TL")" "0|0"
eq "the plan says the last day to pay" "$(as lee "select (get_plan_usage('$(j "$RL" business_id)')->>'unpaid_delete_on') = ((now() at time zone 'Africa/Nairobi')::date + 6)::text")" "t"
age "$TL" 2
sql "select run_unpaid_company_cleanup()" >/dev/null; sql "select run_unpaid_company_cleanup()" >/dev/null
eq "day 2: one reminder, even run twice" "$(mails unpaid_company_reminder "$TL")" "1"
eq "it says the amount and days left" "$(sql "select (payload->>'amount')::numeric > 0 and (payload->>'daysLeft')::int = 5 and payload->>'company' = 'Lee Late Shop' from email_outbox where kind='unpaid_company_reminder' and ref_id='$TL'")" "t"
age "$TL" 5
sql "select run_unpaid_company_cleanup()" >/dev/null
eq "day 5: a second reminder" "$(mails unpaid_company_reminder "$TL")" "2"
age "$TL" 7
eq "day 7: still kept" "$(sql "select run_unpaid_company_cleanup()")" "0"
eq "day 7: the last-day email" "$(mails unpaid_company_last_day "$TL")" "1"
age "$TL" 8
eq "day 8: deleted" "$(sql "select run_unpaid_company_cleanup()" | tail -1)" "1"
eq "Lee's company is gone" "$(sql "select purged_at is not null from tenants where id='$TL'")" "t"
eq "the deleted email says the sign-in went" "$(sql "select payload->>'loginDeleted' from email_outbox where kind='unpaid_company_deleted' and ref_id='$TL'")" "true"
eq "no second, plain deleted email" "$(mails company_deleted "$TL")" "0"
eq "Lee's sign-in is deleted" "$(sql "select count(*) from auth.users where id='${UID_OF[lee]}'")|$(sql "select count(*) from users where auth_user_id='${UID_OF[lee]}'")" "0|0"
eq "Kim's paid company is kept" "$(sql "select archived_at is null from tenants where id='$T'")" "t"
RT=$(mk tia pro 'Tia Trial Shop'); TT=$(j "$RT" tenant_id)
sql "update tenant_subscriptions set trial_ends_at = now() - interval '1 day' where tenant_id='$TT'" >/dev/null
age "$TT" 20
sql "select run_unpaid_company_cleanup()" >/dev/null
eq "a company that started on a free trial is never deleted for not paying" "$(sql "select archived_at is null from tenants where id='$TT'")" "t"

echo "--- a sign-in still in use is kept"
RK=$(mk kim pro 'Kim Second Shop'); TK=$(j "$RK" tenant_id)
eq "Kim's second company waits for payment" "$(j "$RK" existing)" "false"
age "$TK" 31
eq "unpaid, deleted" "$(sql "select run_unpaid_company_cleanup()" | tail -1)" "1"
eq "Kim's sign-in stays (Kim owns a paid company)" "$(sql "select count(*) from auth.users where id='${UID_OF[kim]}'")" "1"
eq "the email says so" "$(sql "select payload->>'loginDeleted' from email_outbox where kind='unpaid_company_deleted' and ref_id='$TK'")" "false"
eq "a pending payment keeps an old one" "$(RP=$(mk kim pro 'Kim Third Shop'); TP=$(j "$RP" tenant_id); age "$TP" 40; CP=$(as kim "select start_company_checkout('$TP','pro','monthly','{}')->>'id'" | tail -1); sql "insert into platform_checkouts (charge_id, reference, channel, price_part, fee, amount, status) values ('$CP','CTP0PEND1','mpesa',1,0,1,'pending')" >/dev/null; sql "select run_unpaid_company_cleanup()" | tail -1)" "0"
sql "insert into auth.users (id, email, aud, role) values ('${UID_OF[lee]}','lee@t.test','authenticated','authenticated');
     insert into public.users (id, auth_user_id, name, email) values ('00000000-0000-0000-0000-0000000005a2','${UID_OF[lee]}','Lee Late','lee@t.test') on conflict do nothing;
     update public.users set verified_email = email where auth_user_id = '${UID_OF[lee]}'" >/dev/null
RL2=$(mk lee pro 'Lee Late Shop')
eq "Lee signs up again; the name is free" "$(j "$RL2" existing)" "false"

echo "--- paying late: the grace days worked come out of the new month"
P1=$(sql "select id from platform_payments where reference='CTP0MPESA1'")
sql "update tenants set created_at = now() - interval '90 days' where id='$T';
     set session_replication_role = replica;  -- test set-up only: payments are kept records
     update platform_payments set paid_on = current_date - 40, days = 30 where id='$P1'" >/dev/null
renew(){ sql "insert into platform_payments (tenant_id, paid_on, amount, method, reference, plan_code, billing_cycle, days, kind, approved_at)
              values ('$T', current_date - $1, 10200, 'M-Pesa', '$2', 'pro', 'monthly', 30, 'subscription', now());
              select public.fn_platform_rechain('$T')" >/dev/null; }
from(){ sql "select period_from - (current_date - 10) from platform_payments where reference='$1'"; }
renew 7 CTPLATE1
eq "paid 3 days late (in grace): starts on the due date" "$(from CTPLATE1)" "0"
sql "set session_replication_role = replica; update platform_payments set voided_at = now(), void_reason = 'test' where reference='CTPLATE1'" >/dev/null
renew 0 CTPLATE2
eq "paid 10 days late: the 7 grace days are charged, the 3 locked days are not" "$(from CTPLATE2)" "3"
eq "the paid-up date follows" "$(sql "select (current_period_end at time zone 'Africa/Nairobi')::date - current_date from tenant_subscriptions where tenant_id='$T'")" "23"
eq "the first payment still starts on its day" "$(sql "select period_from = current_date - 40 from platform_payments where id='$P1'")" "t"

sql "update platform_settings set trial_enabled = true" >/dev/null  # later suites expect trials on
echo "create then pay: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
