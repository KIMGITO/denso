#!/bin/bash
# Checkout before set-up (20261231013): the server prices plan + add-ons, re-prices when they
# change, a paid sign-up opens the set-up form, a paid upgrade switches on at once (pro-rata to
# the paid-up date), books balance, and "Problem with a payment?" is kept and emailed.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/checkout_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[neo]=a7000000-0000-0000-0000-000000000000
UID_OF[joe]=a6000000-0000-0000-0000-000000000000
UID_OF[raw]=a8000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated'),
 ('${UID_OF[neo]}','neo@t.test','authenticated','authenticated'),
 ('${UID_OF[joe]}','joe@t.test','authenticated','authenticated'),
 ('${UID_OF[raw]}','raw@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test'),
 ('00000000-0000-0000-0000-0000000000a7','${UID_OF[neo]}','Neo New','neo@t.test','neo@t.test'),
 ('00000000-0000-0000-0000-0000000000a6','${UID_OF[joe]}','Joe Other','joe@t.test','joe@t.test'),
 ('00000000-0000-0000-0000-0000000000a8','${UID_OF[raw]}','Raw Unverified','raw@t.test',NULL) ON CONFLICT DO NOTHING;
UPDATE public.users SET verified_email = email WHERE auth_user_id IN ('${UID_OF[admin]}','${UID_OF[neo]}','${UID_OF[joe]}');
UPDATE public.users SET verified_email = NULL WHERE auth_user_id = '${UID_OF[raw]}';
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from platform_journal_lines"; }
j(){ sql "select ('$1'::jsonb)->>'$2'"; }

echo "--- a new customer's checkout is priced on the server"
has "an unverified email can't check out" "$(as raw "select start_checkout('pro','monthly','{}')")" "Confirm your email"
C1=$(as neo "select start_checkout('pro','monthly','{}')" | tail -1)
eq "Pro, one month" "$(j "$C1" price)" "6000.00"
eq "it is a sign-up charge" "$(j "$C1" kind)" "signup"
has "the lines say what it is" "$C1" '"Pro, 1 month"'
has "M-Pesa total includes the fee" "$C1" '"total": 6092.00'
eq "a checkout request, no business name yet" "$(sql "select status||':'||coalesce(business_name,'none') from signup_requests where auth_user_id='${UID_OF[neo]}'")" "checkout:none"
C1B=$(as neo "select start_checkout('pro','monthly','{}')" | tail -1)
eq "the same choice gives the same charge" "$(j "$C1B" id)" "$(j "$C1" id)"

echo "--- ticking an add-on raises the charge; the old one is cancelled"
C2=$(as neo "select start_checkout('pro','monthly','{online_store}')" | tail -1)
eq "Pro + Online Store" "$(j "$C2" price)" "10200.00"
eq "the first charge is cancelled" "$(sql "select status from platform_charges where id='$(j "$C1" id)'")" "cancelled"
eq "still one checkout request" "$(sql "select count(*) from signup_requests where auth_user_id='${UID_OF[neo]}'")" "1"
eq "the request follows the add-ons" "$(sql "select addons::text from signup_requests where auth_user_id='${UID_OF[neo]}'")" "{online_store}"
has "an add-on already in the plan is refused" "$(as neo "select start_checkout('pro','monthly','{buying}')")" "can't be added"
has "a plan without a price is refused" "$(as neo "select start_checkout('perpetual','monthly','{}')")" "can't be paid for online"
eq "yearly is the yearly price" "$(j "$(as neo "select start_checkout('pro','annual','{}')" | tail -1)" price)" "60000.00"
C2=$(as neo "select start_checkout('pro','monthly','{online_store}')" | tail -1)
CH=$(j "$C2" id)

echo "--- while a prompt is waiting, the choice can't change"
A=$(sql "select platform_start_attempt('$CH','mpesa','254712345678','SIGNUP01','${UID_OF[neo]}')")
has "the prompt asks for the new total" "$A" '"amount": 10356.00'
has "changing add-ons is refused while it waits" "$(as neo "select start_checkout('pro','monthly','{}')")" "still waiting"
has "the waiting payment shows on the charge" "$(as neo "select (my_signup_state()->'checkout'->'charge'->'pending')::text")" "SIGNUP01"
eq "the owner reads its status" "$(as neo "select my_platform_attempt('SIGNUP01')->>'status'")" "pending"
has "someone else can't" "$(as joe "select my_platform_attempt('SIGNUP01')")" "Unknown payment"

echo "--- paid: approved at once, and the set-up form opens"
eq "with trials on, a trial is still allowed" "$(as neo "select can_create_business()")" "t"
sql "update platform_settings set trial_enabled = false" >/dev/null
eq "(no trial) can't create a business before paying" "$(as neo "select can_create_business()")" "f"
R=$(sql "select platform_settle_paystack('SIGNUP01', 10356, 155.33, 'mpesa', 'KES', '901')")
has "recorded" "$R" '"recorded"'
has "and switched on" "$R" '"switched_on": true'
P=$(sql "select id from platform_payments where reference='SIGNUP01'")
eq "the payment is approved on arrival" "$(sql "select approved_at is not null from platform_payments where id='$P'")" "t"
eq "it belongs to the request until the company exists" "$(sql "select (tenant_id is null)::text||':'||(request_id is not null)::text from platform_payments where id='$P'")" "true:true"
eq "the request is approved" "$(sql "select status from signup_requests where auth_user_id='${UID_OF[neo]}'")" "approved"
eq "the charge is approved" "$(sql "select status from platform_charges where id='$CH'")" "approved"
eq "now the set-up form is allowed" "$(as neo "select can_create_business()")" "t"
has "checking out again says set up instead" "$(as neo "select start_checkout('pro','monthly','{}')")" "already paid"
eq "admins get 'switched on', not 'to approve'" "$(sql "select count(*) filter (where kind='platform_payment_auto')||':'||count(*) filter (where kind='platform_payment_admin') from email_outbox where ref_id='$P'")" "1:0"
eq "the books balance" "$(balanced)" "t"
eq "income is the price, not the holding account" "$(sql "select (sum(credit))::numeric(14,2) from platform_journal_lines where account='inc_subscription' and journal_id in (select id from platform_journal where payment_id='$P')")" "10200.00"

echo "--- the business details come after paying"
B=$(as neo "select create_business_with_owner('Neo Shop','Retail','Kenya','Ksh','','','')" | tail -1)
T=$(sql "select tenant_id from businesses where name like 'Neo Shop%' limit 1")
has "the company is made" "$T" "-"
eq "on the paid plan with the add-on" "$(sql "select plan_code||':'||billing_cycle||':'||addons::text from tenant_subscriptions where tenant_id='$T'")" "pro:monthly:{online_store}"
eq "the payment moved to the company" "$(sql "select tenant_id from platform_payments where id='$P'")" "$T"
eq "paid up for 30 days from today" "$(sql "select (current_period_end at time zone 'Africa/Nairobi')::date - fn_platform_today() from tenant_subscriptions where tenant_id='$T'")" "30"
eq "the receipt email is queued once the company exists" "$(sql "select count(*) from email_outbox where kind='subscription_payment_received' and ref_id='$P'")" "1"
eq "books still balance" "$(balanced)" "t"
sql "update platform_settings set trial_enabled = true" >/dev/null

echo "--- upgrades: pro-rata to the paid-up date, switched on at once"
has "a stranger can't" "$(as joe "select start_upgrade_checkout('$T','pro','monthly','{online_store,accounting}')")" "Only the company owner"
U=$(as neo "select start_upgrade_checkout('$T','pro','monthly','{online_store,accounting}')" | tail -1)
DAYS=$(sql "select ceil(extract(epoch from current_period_end - now())/86400)::int from tenant_subscriptions where tenant_id='$T'")
WANT=$(sql "select round(4200*12/365.0*$DAYS)::numeric(14,2)")  # whole shillings (20261231022)
eq "the new add-on for the days left" "$(j "$U" price)" "$WANT"
eq "it buys no extra days" "$(j "$U" days)" "0"
has "the line says how many days" "$U" "add-on, $DAYS days"
END_BEFORE=$(sql "select current_period_end from tenant_subscriptions where tenant_id='$T'")
UA=$(j "$(sql "select platform_start_attempt('$(j "$U" id)','card',null,'UPGRADE01','${UID_OF[neo]}')")" amount)
has "settled" "$(sql "select platform_settle_paystack('UPGRADE01', $UA, 1, 'card', 'KES')")" '"switched_on": true'
eq "the add-on is on" "$(sql "select addons::text from tenant_subscriptions where tenant_id='$T'")" "{accounting,online_store}"
eq "the paid-up date did not move" "$(sql "select current_period_end from tenant_subscriptions where tenant_id='$T'")" "$END_BEFORE"
eq "an add-on payment, approved" "$(sql "select kind||':'||(approved_at is not null)::text from platform_payments where reference='UPGRADE01'")" "addon:true"
eq "books balance" "$(balanced)" "t"
eq "nothing is charged for a cheaper choice" "$(as neo "select start_upgrade_checkout('$T','starter','monthly','{}')->>'no_charge'")" "true"
eq "Pro Plus costs less than Pro with two add-ons: not charged" "$(as neo "select start_upgrade_checkout('$T','pro_plus','monthly','{}')->>'no_charge'")" "true"
M=$(as neo "select start_upgrade_checkout('$T','pro','monthly','{online_store,accounting,ai}')" | tail -1)
has "a third add-on is charged for the days left" "$M" "AI assistant and insights add-on"
Y=$(as neo "select start_upgrade_checkout('$T','pro','annual','{online_store,accounting}')" | tail -1)
# Another cycle starts a new count today, less what is left of the old one (20261231042).
eq "switching to yearly is a full year less the unused days" "$(j "$Y" price)" "$(sql "select (144000 - round(14400*12/365.0*$DAYS))::numeric(14,2)")"
eq "and ends a year from today" "$(sql "select ('$(j "$Y" covers_to)'::date - fn_platform_today() + 1) || ':' || ($(j "$Y" days) + $DAYS)")" "365:365"
eq "the earlier upgrade charge was replaced" "$(sql "select status from platform_charges where id='$(j "$M" id)'")" "cancelled"

echo "--- Problem with a payment?"
has "a message is needed" "$(as neo "select report_payment_problem('', 'SIGNUP01')")" "what went wrong"
PR=$(as neo "select report_payment_problem('The prompt took money twice', 'signup01', 'QK12ABC Confirmed. Ksh10,356.00 sent to PAYSTACK')" | tail -1)
eq "kept, linked to their payment" "$(sql "select (checkout_id is not null)::text||':'||tenant_id from platform_payment_problems where id='$PR'")" "true:$T"
eq "every admin is emailed" "$(sql "select count(*) from email_outbox where kind='platform_payment_problem' and ref_id='$PR'")" "1"
eq "the sender gets a copy" "$(sql "select to_email from email_outbox where kind='payment_problem_received' and ref_id='$PR'")" "neo@t.test"
PJ=$(as joe "select report_payment_problem('Not mine but trying', 'SIGNUP01')" | tail -1)
eq "someone else's reference is not linked" "$(sql "select (checkout_id is null)::text from platform_payment_problems where id='$PJ'")" "true"
has "the admin email doesn't show it to them either" "$(sql "select payload->>'status' from email_outbox where kind='platform_payment_problem' and ref_id='$PJ'")" "not found"
for i in 1 2 3 4; do as joe "select report_payment_problem('Again number $i')" >/dev/null; done
has "five an hour at most" "$(as joe "select report_payment_problem('One too many')")" "several already"
has "admins can list them" "$(as admin "select platform_payment_problems_list()")" "took money twice"
has "owners can't" "$(as neo "select platform_payment_problems_list()")" "Only the platform admin"
eq "nobody reads the table directly but admins" "$(as neo "select count(*) from platform_payment_problems")" "0"

echo "checkout: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
