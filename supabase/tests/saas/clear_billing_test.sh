#!/bin/bash
# Clear billing (20261231042): renewing opens near the due date only, add-ons cost the days left,
# upgrades the difference, every payment keeps what it was for and its dates, one receipt.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/clear_billing_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
UPDATE platform_settings SET vat_percent = 0, grace_days = 7 WHERE id;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
j(){ sql "select ('$(sed "s/'/''/g" <<<"$1")'::jsonb)->>'$2'"; }
lines(){ sql "select string_agg((l->>'label')||'='||(l->>'amount')::numeric(14,2), '; ' order by n) from jsonb_array_elements(('$(sed "s/'/''/g" <<<"$1")'::jsonb)->'lines') with ordinality x(l,n)"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from platform_journal_lines"; }
today(){ sql "select fn_platform_today() + $1"; }
sub(){ sql "select $1 from tenant_subscriptions where tenant_id='$T'"; }
due(){ sub "(current_period_end at time zone 'Africa/Nairobi')::date"; }
# company <plan> <cycle> <addons> <days left>: nothing else recorded, paid up for that many days.
company(){
  as admin "select platform_change_plan('$T','$1','manual')" >/dev/null
  sql "update platform_payments set voided_at = now(), void_reason = 'test reset' where tenant_id='$T' and voided_at is null;
       update platform_charges set status='cancelled' where tenant_id='$T' and status <> 'cancelled';
       update tenant_subscriptions set billing_cycle='$2', status='active', addons='$3', agreed_price=null, cancelled_at=null, cancel_reason=null,
         next_plan_code=null, next_billing_cycle=null, next_addons=null, next_change_on=null, change_scheduled_at=null, auto_renew=false,
         paid_before = fn_platform_today() + $4, current_period_end = ((fn_platform_today() + $4)::timestamp at time zone 'Africa/Nairobi') where tenant_id='$T'" >/dev/null
}
N=0
# pay <charge json>: M-Pesa, settled. Prints the payment id.
pay(){ N=$((N+1)); local ref="CLR${RANDOM}X$N" a
  a=$(sql "select platform_start_attempt('$(j "$1" id)','mpesa','254712345678','$ref','${UID_OF[owner]}')->>'amount'")
  sql "select platform_settle_paystack('$ref', $a, 1, 'mpesa', 'KES')" >/dev/null
  sql "select id from platform_payments where reference='$ref'"; }
price(){ sql "select round(($1)::numeric)::numeric(14,2)"; }
PRO=$(sql "select monthly_price from plans where code='pro'"); PROY=$(sql "select annual_price from plans where code='pro'")
PLUS=$(sql "select monthly_price from plans where code='pro_plus'")
ACC=$(sql "select addon_monthly_price from plan_modules where key='accounting'"); AI=$(sql "select addon_monthly_price from plan_modules where key='ai'")

echo "--- renewing opens near the due date only"
company pro annual '{}' 365
has "paid for a year: can't pay again" "$(as owner "select owner_start_renewal('$T')")" "You are paid to $(sql "select to_char(fn_platform_today() + 364, 'FMDD Mon YYYY')"). You can renew from $(sql "select to_char(fn_platform_today() + 335, 'FMDD Mon YYYY')")"
has "the older call is refused too" "$(as owner "select owner_start_charge('$T','subscription',1)")" "You can renew from"
company pro annual '{}' 31; has "31 days left: still closed" "$(as owner "select owner_start_renewal('$T')")" "You can renew from"
company pro annual '{}' 30; ok "30 days left: open" "$(as owner "select owner_start_renewal('$T')")"
company pro monthly '{}' 8; has "monthly, 8 days left: closed" "$(as owner "select owner_start_renewal('$T')")" "You can renew from"
company pro monthly '{}' 7; ok "monthly, 7 days left: open" "$(as owner "select owner_start_renewal('$T')")"
C12=$(as owner "select owner_start_renewal('$T', 12)" | tail -1)
eq "12 months cover the 365 days after the due date" "$(j "$C12" covers_from) $(j "$C12" covers_to)" "$(today 7) $(today 371)"
P=$(pay "$C12")
eq "due date moved by 365 days" "$(due)" "$(today 372)"
has "then closed again" "$(as owner "select owner_start_renewal('$T')")" "You can renew from $(sql "select to_char(fn_platform_today() + 342, 'FMDD Mon YYYY')")"
S=$(as owner "select my_subscription('$T')" | tail -1)
eq "the screen gets the last paid day and when renewing opens" "$(j "$S" paid_to) $(j "$S" renew_open) $(j "$S" renew_opens_on)" "$(today 371) false $(today 342)"
has "a manager can't renew" "$(as mgr "select owner_start_renewal('$T')")" "Only the company owner"
has "or see payments" "$(as mgr "select owner_payments('$T')")" "Only the company owner"

echo "--- an add-on costs the days left, the same due date"
company pro monthly '{}' 12
U=$(as owner "select start_upgrade_checkout('$T','pro','monthly','{accounting,ai}')" | tail -1)
A1=$(price "$ACC*12/365.0*12"); A2=$(price "$AI*12/365.0*12")
eq "each add-on is its own line" "$(lines "$U")" "$(sql "select string_agg(name||' add-on, 12 days='||case key when 'ai' then $A2 else $A1 end, '; ' order by name) from plan_modules where key in ('ai','accounting')")"
eq "covers today to the last paid day" "$(j "$U" covers_from) $(j "$U" covers_to)" "$(today 0) $(today 11)"
P=$(pay "$U")
eq "both are on, the due date stays" "$(sub "addons::text") $(due)" "{accounting,ai} $(today 12)"
eq "the payment keeps add-ons and dates" "$(sql "select kind||' '||addons::text||' '||period_from||' '||period_to from platform_payments where id='$P'")" "addon {accounting,ai} $(today 0) $(today 11)"
has "what was paid for can't be changed later" "$(sql "update platform_payments set lines='[]' where id='$P'")" "can't be changed"

echo "--- renewing bills the plan and its add-ons; unticked ones stop on the due date"
sql "update tenant_subscriptions set current_period_end = ((fn_platform_today() + 5)::timestamp at time zone 'Africa/Nairobi'), paid_before = fn_platform_today() + 5 where tenant_id='$T'" >/dev/null
Q=$(as owner "select owner_quote_renewal('$T', 1)" | tail -1)
eq "all: plan + both add-ons" "$(j "$Q" price)" "$(sql "select $PRO+$ACC+$AI" | sed 's/\.00$//')"
R=$(as owner "select owner_start_renewal('$T', 1, '{accounting}')" | tail -1)
eq "without AI: plan + accounting" "$(j "$R" price)" "$(sql "select ($PRO+$ACC)::numeric(14,2)")"
P=$(pay "$R")
eq "AI works until the due date" "$(sub "addons::text||' next '||next_addons::text")" "{accounting,ai} next {accounting}"
eq "the paid-up date moved a month" "$(due)" "$(today 35)"
S=$(as owner "select my_subscription('$T')" | tail -1)
eq "the list says which add-on stops and when" "$(sql "select string_agg((a->>'key')||' '||(a->>'stops')||' '||(a->>'until'), ', ' order by a->>'key') from jsonb_array_elements('$S'::jsonb->'addon_list') a")" "accounting false $(today 34), ai true $(today 4)"
has "already paid: it can't be rebooked" "$(as owner "select owner_schedule_change('$T','pro','monthly','{}')")" "already paid for"
has "or undone" "$(as owner "select owner_undo_change('$T')")" "already paid for"
eq "buying AI again costs only the days it isn't paid for" "$(as owner "select start_upgrade_checkout('$T','pro','monthly','{accounting,ai}')->>'no_charge'" | tail -1)" "true"
ONL=$(sql "select addon_monthly_price from plan_modules where key='online_store'")
if [[ -n "$ONL" && $(sql "select not ('online_store' = any(modules)) from plans where code='pro'") == t ]]; then
  U=$(as owner "select start_upgrade_checkout('$T','pro','monthly','{accounting,ai,online_store}')" | tail -1)
  eq "another add-on runs to the new last day" "$(j "$U" price) $(j "$U" covers_to)" "$(price "$ONL*12/365.0*35") $(today 34)"
  pay "$U" >/dev/null
  eq "and stays after the change" "$(sub "next_addons::text")" "{accounting,online_store}"
fi
sql "update tenant_subscriptions set next_change_on = now() - interval '1 hour' where tenant_id='$T'; select run_subscription_renewals()" >/dev/null
eq "on the due date AI goes" "$(sub "('ai' = any(addons))::text||':'||(next_plan_code is null)::text||':'||(next_change_on is null)::text")" "false:true:true"

echo "--- upgrade: the difference for the days left, same due date, no set-up fee"
company pro monthly '{}' 20
sql "insert into platform_payments (tenant_id, paid_on, amount, method, received_by, plan_code, billing_cycle, days) values ('$T', fn_platform_today() - 60, 10, 'Cash', 'Pat', 'pro','monthly', 0);
     update plans set setup_fee = 5000 where code='pro_plus'" >/dev/null
U=$(as owner "select start_upgrade_checkout('$T','pro_plus','monthly','{}')" | tail -1)
eq "the difference for 20 days" "$(j "$U" price)" "$(price "($PLUS-$PRO)*12/365.0*20")"
has "the breakdown takes off the unused plan" "$(lines "$U")" "plan not used, 20 days=-"
has "no set-up fee line" "$(lines "$U" | grep -c Set-up)" "0"
P=$(pay "$U")
eq "on Pro Plus, same due date" "$(sub plan_code) $(due)" "pro_plus $(today 20)"
eq "the payment says the days it covers" "$(sql "select period_from||' '||period_to from platform_payments where id='$P'")" "$(today 0) $(today 19)"

echo "--- monthly to yearly: a year from today less the unused days"
company pro monthly '{}' 20
Y=$(as owner "select start_upgrade_checkout('$T','pro','annual','{}')" | tail -1)
eq "price" "$(j "$Y" price)" "$(price "$PROY - $PRO*12/365.0*20")"
P=$(pay "$Y")
eq "due a year from today" "$(due)" "$(today 365)"
eq "covers the year from today" "$(sql "select period_from||' '||period_to from platform_payments where id='$P'")" "$(today 0) $(today 364)"
eq "a smaller plan is booked, not charged" "$(as owner "select start_upgrade_checkout('$T','starter','annual','{}')->>'no_charge'" | tail -1)" "true"

echo "--- paying again ends a cancel"
company pro monthly '{}' 3
as owner "select owner_cancel_subscription('$T','test')" >/dev/null
pay "$(as owner "select owner_start_renewal('$T')" | tail -1)" >/dev/null
eq "not cancelled any more" "$(sub "(cancelled_at is null)::text")" "true"

echo "--- history, receipt and email say the same"
P=$(sql "select id from platform_payments where tenant_id='$T' and voided_at is null and days = 30 order by created_at desc limit 1")
H=$(as owner "select h from jsonb_array_elements(owner_payments('$T')) h where h->>'id' = '$P'" | tail -1)
eq "history: what, dates, status" "$(j "$H" title)|$(j "$H" period_from)|$(j "$H" period_to)|$(j "$H" status)" "Pro plan, 1 month|$(today 3)|$(today 32)|paid"
eq "voided payments stay listed" "$(as owner "select count(*) > 0 from jsonb_array_elements(owner_payments('$T')) h where h->>'status'='void'" | tail -1)" "t"
M=$(sql "select payload->'doc' from email_outbox where kind='subscription_payment_received' and ref_id='$P'")
eq "one receipt email" "$(sql "select count(*) from email_outbox where kind='subscription_payment_received' and ref_id='$P'")" "1"
eq "with its dates" "$(j "$M" periodFrom) $(j "$M" periodEnd)" "$(today 3) $(today 32)"
eq "the total is the price plus the fee" "$(j "$M" total)" "$(sql "select amount+fee_charged from platform_payments where id='$P'")"
eq "history total = receipt total" "$(j "$H" total)" "$(j "$M" total)"
eq "the lines add up to the price" "$(sql "select sum((l->>'total')::numeric) = (select amount from platform_payments where id='$P') from jsonb_array_elements('$M'::jsonb->'lines') l")" "t"
ok "the owner can download it" "$(as owner "select owner_payment_receipt('$P')")"
has "a manager can't" "$(as mgr "select owner_payment_receipt('$P')")" "no receipt"

echo "--- payments we record by hand keep it too"
company pro monthly '{accounting}' 3
as admin "select platform_record_payment('{\"tenant_id\":\"$T\",\"amount\":$(sql "select ($PRO+$ACC)*2"),\"method\":\"Cash\",\"received_by\":\"Pat\"}')" >/dev/null
has "two whole months are listed by line" "$(sql "select lines::text from platform_payments where tenant_id='$T' and voided_at is null and method='Cash' order by created_at desc limit 1")" "Pro plan, 2 months"
eq "the Console can record early" "$(due)" "$(sql "select fn_platform_today() + 3 + floor(730/12.0)::int")"

echo "--- an approved module request is billed from the next bill"
company pro monthly '{}' 10
RQ=$(as owner "select request_module('$B1','accounting','ABC')" | tail -1)
PAYID=$(sql "select id from platform_payments where tenant_id='$T' and voided_at is null limit 1")
[ -z "$PAYID" ] && PAYID=$(sql "insert into platform_payments (tenant_id, paid_on, amount, method, received_by, kind) values ('$T', fn_platform_today(), 100, 'Cash','Pat','maintenance') returning id")
ok "approved" "$(as admin "select platform_decide_module_request('$RQ', true, '$PAYID')")"
eq "it is a billed add-on" "$(sub "addons::text")" "{accounting}"

echo "--- modules approved before this change start being billed"
MIG="$HERE/../../migrations/20261231042_clear_billing.sql"
company pro monthly '{}' 10
sql "update tenant_subscriptions set custom_limits='{\"max_staff\": 12, \"modules\": [\"accounting\", \"ai\"]}' where tenant_id='$T'" >/dev/null
BILLS=$(sql "$(sed -n '/^-- begin: bill requested/,/^-- end: bill requested/p' "$MIG")")
ok "the change runs" "$BILLS"
eq "the requested one is an add-on, one we gave by hand stays free" "$(sub "addons::text||' '||(custom_limits->'modules')::text||' '||(custom_limits->>'max_staff')")" '{accounting} ["ai"] 12'
eq "the company keeps both, and the due date" "$(sql "select (fn_tenant_plan('$T')->'modules' @> '[\"accounting\",\"ai\"]')::text") $(due)" "true $(today 10)"
eq "the next bill includes it" "$(sql "select (fn_next_bill('$T')->>'price')::numeric(14,2)")" "$(sql "select ($PRO+$ACC)::numeric(14,2)")"
sql "$(sed -n '/^-- begin: bill requested/,/^-- end: bill requested/p' "$MIG")" >/dev/null
eq "running it again changes nothing" "$(sub "addons::text||' '||(custom_limits->'modules')::text")" '{accounting} ["ai"]'

eq "books balance" "$(balanced)" "t"
echo "clear billing: $PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
