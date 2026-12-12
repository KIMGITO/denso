#!/bin/bash
# Subscription renewals (20261231037): saved cards, auto-renew, cancel, scheduled smaller plans,
# the daily renewal job, retries and the reminder emails.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/renewals_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
UPDATE platform_settings SET vat_percent = 0 WHERE id;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")

# Pro, monthly, one add-on, paid up for 10 more days, no agreed price.
reset_sub(){
  as admin "select platform_change_plan('$T','pro','manual'); select platform_set_addons('$T', array['accounting'])" >/dev/null
  sql "delete from platform_saved_cards where tenant_id='$T';
       update tenant_subscriptions set billing_cycle='monthly', status='active', current_period_end = now() + interval '10 days',
         agreed_price = null, auto_renew = false, cancelled_at = null, cancel_reason = null, next_plan_code = null,
         next_billing_cycle = null, next_addons = null, renewal_failures = 0, card_save_note = null where tenant_id='$T'" >/dev/null
}
add_card(){ sql "insert into platform_saved_cards (tenant_id, authorization_code, email, brand, last4, exp_month, exp_year)
                 values ('$T','AUTH_test1','owner@t.test','visa','4242',${1:-8},${2:-2030})" >/dev/null; }
j(){ sql "select ($1)"; }

echo "=== Task 1: my subscription, auto-renew, cancel, card"
reset_sub
S=$(as owner "select my_subscription('$T')" | tail -1)
RATE=$(sql "select round((fn_platform_rate('pro','monthly',array['accounting'],null)->>'month')::numeric)")
FEE=$(sql "select fn_platform_fee('card', $RATE)")
eq "next bill price is one month of plan + add-on" "$(j "('$S'::jsonb->>'price')::numeric")" "$(sql "select $RATE::numeric")"
eq "card fee is on top" "$(j "('$S'::jsonb->>'card_fee')::numeric")" "$(sql "select $FEE::numeric")"
eq "total = price + card fee" "$(j "('$S'::jsonb->>'total')::numeric")" "$(sql "select ($RATE + $FEE)::numeric")"
eq "due on the paid-up date" "$(j "('$S'::jsonb->>'due_on')::date = (select (current_period_end at time zone 'Africa/Nairobi')::date from tenant_subscriptions where tenant_id='$T')")" "t"
eq "no card yet" "$(j "'$S'::jsonb->'card' = 'null'::jsonb")" "t"
has "auto-renew needs a card" "$(as owner "select owner_set_auto_renew('$T', true)")" "Add a card first"
has "staff can't see the subscription" "$(as mgr "select my_subscription('$T')")" "ERROR"
has "saved cards are server-only" "$(as owner "select count(*) from platform_saved_cards")" "permission denied"
add_card
ok "auto-renew on with a card" "$(as owner "select owner_set_auto_renew('$T', true)")"
S=$(as owner "select my_subscription('$T')" | tail -1)
eq "card shows last 4" "$(j "'$S'::jsonb->'card'->>'last4'")" "4242"
eq "auto-renew is on" "$(j "'$S'::jsonb->>'auto_renew'")" "true"
has "staff can't switch auto-renew" "$(as mgr "select owner_set_auto_renew('$T', false)")" "ERROR"
ok "owner cancels" "$(as owner "select owner_cancel_subscription('$T', 'Too dear')")"
eq "cancel turns auto-renew off" "$(sql "select auto_renew::text || ',' || (cancelled_at is not null)::text || ',' || cancel_reason from tenant_subscriptions where tenant_id='$T'")" "false,true,Too dear"
S=$(as owner "select my_subscription('$T')" | tail -1)
eq "a cancelled company has no next bill" "$(j "'$S'::jsonb->>'total'")" ""
ok "auto-renew back on undoes the cancel" "$(as owner "select owner_set_auto_renew('$T', true)")"
eq "cancel cleared" "$(sql "select (cancelled_at is null)::text from tenant_subscriptions where tenant_id='$T'")" "true"
CODE=$(as owner "select owner_remove_card('$T')" | tail -1)
eq "remove card gives the code to deactivate" "$CODE" "AUTH_test1"
eq "card removed and auto-renew off" "$(sql "select (select count(*) from platform_saved_cards where tenant_id='$T' and removed_at is null) || ',' || auto_renew from tenant_subscriptions where tenant_id='$T'")" "0,false"


echo "=== Task 2: a smaller plan or fewer add-ons from the paid-up date"
reset_sub
S=$(as owner "select owner_schedule_change('$T','pro','monthly','{}')" | tail -1)
eq "fewer add-ons is booked" "$(j "'$S'::jsonb->'scheduled'->>'plan_code'")" "pro"
eq "the next bill is the smaller price" "$(j "('$S'::jsonb->>'price')::numeric")" "$(sql "select round((fn_platform_rate('pro','monthly','{}',null)->>'month')::numeric)")"
eq "the plan now is unchanged" "$(sql "select array_to_string(addons, ',') from tenant_subscriptions where tenant_id='$T'")" "accounting"
eq "the owner is told" "$(sql "select count(*) from email_outbox where kind='plan_change_scheduled'")" "1"
has "a bigger plan is an upgrade, not a booking" "$(as owner "select owner_schedule_change('$T','pro','monthly',array['accounting','ai'])")" "Upgrade"
has "staff can't book a change" "$(as mgr "select owner_schedule_change('$T','pro','monthly','{}')")" "ERROR"
S=$(as owner "select owner_undo_change('$T')" | tail -1)
eq "undo clears it" "$(j "'$S'::jsonb->'scheduled' = 'null'::jsonb")" "t"
NB=$(sql "select count(*) from businesses where tenant_id='$T' and deleted_at is null")
LIM=$(sql "select max_branches || ',' || max_staff from plans where code='starter'")
sql "update plans set max_branches = 1 where code='starter'" >/dev/null
if [ "$NB" -gt 1 ]; then
  has "over the branch limit is refused, with the counts" "$(as owner "select owner_schedule_change('$T','starter','monthly','{}')")" "You have $NB branches"
else
  sql "update plans set max_staff = 0 where code='starter'" >/dev/null
  has "over the team limit is refused, with the counts" "$(as owner "select owner_schedule_change('$T','starter','monthly','{}')")" "team members"
fi
sql "update plans set max_branches = ${LIM%,*}, max_staff = ${LIM#*,} where code='starter'" >/dev/null
sql "update tenant_subscriptions set agreed_price = 1000 where tenant_id='$T'" >/dev/null
has "an agreed price is refused" "$(as owner "select owner_schedule_change('$T','pro','monthly','{}')")" "agreed"
sql "update tenant_subscriptions set agreed_price = null where tenant_id='$T'" >/dev/null
as owner "select owner_schedule_change('$T','pro','monthly','{}')" >/dev/null
eq "before the date nothing changes" "$(sql "select fn_apply_scheduled_change('$T')")" "f"
sql "update tenant_subscriptions set current_period_end = now() - interval '1 hour' where tenant_id='$T'" >/dev/null
eq "at the date it applies" "$(sql "select fn_apply_scheduled_change('$T')")" "t"
eq "now on fewer add-ons, nothing booked" "$(sql "select coalesce(array_to_string(addons, ','),'') || '|' || (next_plan_code is null) from tenant_subscriptions where tenant_id='$T'")" "|true"
reset_sub
as owner "select owner_schedule_change('$T','pro','monthly','{}')" >/dev/null
U=$(as owner "select start_upgrade_checkout('$T','pro','monthly',array['accounting','ai'])" | tail -1)
UCH=$(sql "select ('$U'::jsonb)->>'id'")
A=$(sql "select platform_start_attempt('$UCH','card',null,'UPG001','${UID_OF[owner]}')")
sql "select platform_settle_paystack('UPG001', ('$A'::jsonb->>'amount')::numeric, 10, 'card', 'KES', 'p1')" >/dev/null
eq "a new add-on joins the booked change (20261231040)" "$(sql "select next_plan_code || '|' || array_to_string(next_addons, ',') || '|' || array_to_string(addons, ',') from tenant_subscriptions where tenant_id='$T'")" "pro|ai|accounting,ai"

echo "=== Task 3: the daily renewal job"
# The paid-up date was N days ago (an open renewal charge keeps belonging to that period).
today_end(){ sql "update tenant_subscriptions set current_period_end = ((fn_platform_today() - ${1:-0})::timestamp at time zone 'Africa/Nairobi') where tenant_id='$T';
  update platform_charges set renewal_period_start = fn_platform_today() - ${1:-0} where tenant_id='$T' and renewal_period_start is not null and status = 'open'" >/dev/null; }
renewals(){ sql "select count(*) from platform_charges where tenant_id='$T' and renewal_period_start is not null and status <> 'cancelled'"; }
sent(){ sql "select count(*) from platform_audit where tenant_id='$T' and action='renewal_sent'"; }
paidup(){ sql "select (current_period_end at time zone 'Africa/Nairobi')::date from tenant_subscriptions where tenant_id='$T'"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from platform_journal_lines"; }
reset_sub; add_card; sql "update tenant_subscriptions set auto_renew = true where tenant_id='$T'; delete from platform_audit where tenant_id='$T' and action='renewal_sent'" >/dev/null
sql "update tenant_subscriptions set current_period_end = now() + interval '40 days' where tenant_id='$T'" >/dev/null
sql "select run_subscription_renewals()" >/dev/null
eq "paid 40 days ahead: nothing" "$(renewals)|$(sent)" "0|0"
sql "update tenant_subscriptions set auto_renew = false where tenant_id='$T'" >/dev/null; today_end 0
sql "select run_subscription_renewals()" >/dev/null
eq "auto-renew off: nothing" "$(renewals)|$(sent)" "0|0"
sql "update tenant_subscriptions set auto_renew = true where tenant_id='$T'" >/dev/null
R=$(sql "select run_subscription_renewals()")
eq "due today: one charge, one call" "$(renewals)|$(sent)" "1|1"
sql "select run_subscription_renewals()" >/dev/null
eq "second run the same day: nothing new" "$(renewals)|$(sent)" "1|1"
RC=$(sql "select id from platform_charges where tenant_id='$T' and renewal_period_start is not null and status='open'")
eq "the charge is the next bill's price" "$(sql "select price from platform_charges where id='$RC'")" "$(sql "select (fn_next_bill('$T')->>'price')::numeric(14,2)")"
eq "the renew call finds the card" "$(sql "select platform_renewal_card('$RC')->>'authorization_code'")" "AUTH_test1"
# What platform-pay renew does: an automatic attempt, then Paystack says it failed.
sql "select platform_start_attempt('$RC','card',null,'REN001',null,true,false)" >/dev/null
sql "select platform_attempt_failed('REN001','Insufficient funds')" >/dev/null
eq "one failure counted" "$(sql "select renewal_failures from tenant_subscriptions where tenant_id='$T'")" "1"
eq "the owner gets 'card charge failed'" "$(sql "select count(*) from email_outbox where kind='renewal_failed'")" "1"
sql "select platform_attempt_failed('REN001','again')" >/dev/null
eq "a repeated failure for the same try is not counted twice" "$(sql "select renewal_failures from tenant_subscriptions where tenant_id='$T'")" "1"
# Day 1: the next try.
sql "update tenant_subscriptions set last_renewal_attempt_at = now() - interval '1 day' where tenant_id='$T'" >/dev/null; today_end 1
sql "select run_subscription_renewals()" >/dev/null
eq "day 1 tries again on the same charge" "$(renewals)|$(sent)" "1|2"
today_end 2; sql "update tenant_subscriptions set last_renewal_attempt_at = now() - interval '1 day' where tenant_id='$T'" >/dev/null
sql "select run_subscription_renewals()" >/dev/null
eq "day 2 is not a try day" "$(sent)" "2"
BEFORE=$(paidup)
A=$(sql "select platform_start_attempt('$RC','card',null,'REN002',null,true,false)")
AMT=$(sql "select ('$A'::jsonb->>'amount')::numeric")
R=$(sql "select platform_settle_paystack('REN002', $AMT, 50, 'card', 'KES', 'ps2')")
has "paid: switched on without us" "$R" '"switched_on": true'
P=$(sql "select id from platform_payments where reference='REN002'")
eq "the payment is approved" "$(sql "select approved_at is not null from platform_payments where id='$P'")" "t"
eq "the charge is approved" "$(sql "select status from platform_charges where id='$RC'")" "approved"
AFTER=$(paidup)
eq "failures reset" "$(sql "select renewal_failures from tenant_subscriptions where tenant_id='$T'")" "0"
eq "ledger balances" "$(balanced)" "t"
eq "Paystack balance moved by the amount less Paystack's fee" "$(sql "select (sum(debit-credit))::numeric(14,2) from platform_journal_lines where account='paystack' and journal_id in (select id from platform_journal where payment_id='$P')")" "$(sql "select ($AMT - 50)::numeric(14,2)")"
eq "the admins are told it was paid online" "$(sql "select count(*) > 0 from email_outbox where kind='platform_payment_auto' and ref_id='$P'")" "t"
eq "a replayed webhook is ignored" "$(sql "select platform_settle_paystack('REN002', $AMT, 50, 'card', 'KES')::jsonb->>'result'")" "duplicate"
sql "select run_subscription_renewals()" >/dev/null
eq "after paying, the job does nothing" "$(sent)" "2"
ok "the admin can still void it" "$(as admin "select platform_void_payment('$P','Test void')")"
VOIDED=$(paidup)
eq "the payment bought one month (30 days): paid-up date with it minus without it" "$(sql "select '$AFTER'::date - '$VOIDED'::date")" "30"
eq "a void puts the date back to where the other payments leave it" "$VOIDED" "$(sql "select fn_platform_rechain('$T'); select (current_period_end at time zone 'Africa/Nairobi')::date from tenant_subscriptions where tenant_id='$T'" | tail -1)"
eq "ledger still balances" "$(balanced)" "t"
# Four failures, then no more calls.
reset_sub; add_card; sql "update tenant_subscriptions set auto_renew = true, renewal_failures = 4 where tenant_id='$T'; delete from platform_audit where tenant_id='$T' and action='renewal_sent'; update platform_charges set status='cancelled' where tenant_id='$T' and status='open'" >/dev/null
today_end 5
sql "insert into platform_charges (tenant_id, kind, plan_code, billing_cycle, units, price, renewal_period_start) select '$T','subscription','pro','monthly',1,(fn_next_bill('$T')->>'price')::numeric, fn_platform_today() - 5" >/dev/null
sql "select run_subscription_renewals()" >/dev/null
eq "after four failures, no more calls" "$(sent)" "0"
# Paying by hand during the grace days: the job stops.
reset_sub; add_card; sql "update tenant_subscriptions set auto_renew = true where tenant_id='$T'; delete from platform_audit where tenant_id='$T' and action='renewal_sent'; update platform_charges set status='cancelled' where tenant_id='$T' and status='open'" >/dev/null
today_end 1
MC=$(as owner "select owner_start_charge('$T','subscription',1)" | tail -1)
A=$(sql "select platform_start_attempt('$MC','mpesa','254712345678','HAND01','${UID_OF[owner]}')")
sql "select platform_settle_paystack('HAND01', ('$A'::jsonb->>'amount')::numeric, 20, 'mpesa', 'KES', 'h1')" >/dev/null
eq "an M-Pesa renewal switches on at once" "$(sql "select approved_at is not null from platform_payments where reference='HAND01'")" "t"
sql "select run_subscription_renewals()" >/dev/null
eq "paid by hand in the grace days: no card charge" "$(sent)" "0"
# Saving a card (5 days before the due date: renewing is open in the last 7).
reset_sub; sql "update tenant_subscriptions set current_period_end = now() + interval '5 days' where tenant_id='$T'" >/dev/null
UC=$(as owner "select owner_start_charge('$T','subscription',1)" | tail -1)
A=$(sql "select platform_start_attempt('$UC','card',null,'SAVE01','${UID_OF[owner]}',false,true)")
sql "select platform_settle_paystack('SAVE01', ('$A'::jsonb->>'amount')::numeric, 20, 'card', 'KES', 's1')" >/dev/null
eq "a card that can't be reused is not kept" "$(sql "select platform_save_card('SAVE01', '{\"reusable\":false,\"authorization_code\":\"AUTH_x\"}', 'o@t.test')")" "not_reusable"
eq "and the owner is told" "$(as owner "select my_subscription('$T')->>'card_save_note'" | tail -1)" "card_not_reusable"
eq "a reusable card is kept" "$(sql "select platform_save_card('SAVE01', '{\"reusable\":true,\"authorization_code\":\"AUTH_y\",\"last4\":\"4081\",\"exp_month\":\"12\",\"exp_year\":\"2030\",\"card_type\":\"visa \"}', 'o@t.test')")" "saved"
eq "auto-renew is on with that card" "$(as owner "select (my_subscription('$T')->>'auto_renew') || '|' || (my_subscription('$T')->'card'->>'last4')" | tail -1)" "true|4081"
eq "a checkout that didn't ask saves nothing" "$(sql "select platform_save_card('HAND01', '{\"reusable\":true,\"authorization_code\":\"AUTH_z\"}', 'o@t.test')")" "not_asked"

echo "=== Task 4: reminder emails"
mails(){ sql "select count(*) from email_outbox where kind='$1' and ref_id='$T'"; }
at8(){ echo "(fn_platform_today()::timestamp + interval '8 hours') at time zone 'Africa/Nairobi'"; }
reset_sub; sql "delete from email_outbox where ref_id='$T'; update tenant_subscriptions set current_period_end = ((fn_platform_today() + 7)::timestamp at time zone 'Africa/Nairobi') where tenant_id='$T'" >/dev/null
sql "select run_email_schedules($(at8))" >/dev/null
eq "paying by hand: a reminder 7 days before (from current_period_end)" "$(mails subscription_renewal_reminder)" "1"
sql "select run_email_schedules($(at8))" >/dev/null
eq "only once" "$(mails subscription_renewal_reminder)" "1"
add_card 1 2020; sql "update tenant_subscriptions set auto_renew = true, current_period_end = ((fn_platform_today() + 3)::timestamp at time zone 'Africa/Nairobi') where tenant_id='$T'" >/dev/null
sql "select run_email_schedules($(at8))" >/dev/null
eq "auto-renew, monthly: 'card will be charged' 3 days before" "$(mails auto_renew_upcoming)" "1"
eq "with the total" "$(sql "select (payload->>'total')::numeric = (fn_next_bill('$T')->>'total')::numeric from email_outbox where kind='auto_renew_upcoming' and ref_id='$T'")" "t"
eq "no 'pay now' reminder for auto-renew" "$(mails subscription_renewal_reminder)" "1"
eq "a card that runs out before the date is flagged" "$(mails card_expiring)" "1"
sql "update tenant_subscriptions set auto_renew = false, current_period_end = ((fn_platform_today() - 1)::timestamp at time zone 'Africa/Nairobi') where tenant_id='$T'" >/dev/null
sql "select run_email_schedules($(at8))" >/dev/null
eq "not renewed: 'ended' the day after" "$(mails subscription_expired)" "1"


echo "=== Task 8: console renewals view"
reset_sub; add_card; sql "update tenant_subscriptions set auto_renew = true, renewal_failures = 2 where tenant_id='$T'" >/dev/null
has "only platform admins see renewals" "$(as owner "select platform_renewals_overview()")" "ERROR"
O=$(as admin "select platform_renewals_overview()" | tail -1)
eq "the admin sees the company with its failed tries and card" "$(sql "select e->>'renewal_failures' || '|' || (e->>'card_last4') from jsonb_array_elements('$O'::jsonb) e where e->>'tenant_id' = '$T'")" "2|4242"

echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
