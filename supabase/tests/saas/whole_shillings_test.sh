#!/bin/bash
# Plans and platform payments are in whole shillings (20261231022): the fee, add-on prices,
# VAT, upgrades and the amount sent to M-Pesa or a card page never carry cents.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/whole_shillings_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
T=$(sql "select tenant_id from businesses where id='$B1'")
whole(){ sql "select ($1) = trunc($1)"; }

echo "--- the payment fee is a whole shilling"
eq "M-Pesa fee on 6,000" "$(sql "select fn_platform_fee('mpesa', 6000)")" "92"
eq "card fee on 10,200 is whole" "$(whole "fn_platform_fee('card', 10200)")" "t"

echo "--- plan and add-on prices"
has "a typed price with cents is refused" "$(as admin "select platform_update_plan_prices('pro', 6000.50, 60000, null, 0)")" "whole shillings"
ok "a price whose add-on % has cents" "$(as admin "select platform_update_plan_prices('pro', 6005, 60055, null, 0)")"
eq "10% of 6,005 is rounded to a whole shilling" "$(sql "select addon_monthly_price from plan_modules where key='buying'")" "601.00"
eq "every add-on price is whole" "$(sql "select bool_and(addon_monthly_price = trunc(addon_monthly_price) and addon_annual_price = trunc(addon_annual_price)) from plan_modules where addon_monthly_price is not null")" "t"
as admin "select platform_update_plan_prices('pro', 6000, 60000, null, 0)" >/dev/null

echo "--- checkout lines and VAT"
sql "update platform_settings set vat_percent = 16 where id" >/dev/null
P=$(sql "select fn_checkout_price('pro','monthly',array['accounting'],true)")
eq "the total with 16% VAT is whole" "$(whole "('$P'::jsonb->>'price')::numeric")" "t"
eq "every line is whole" "$(sql "select bool_and((l->>'amount')::numeric = trunc((l->>'amount')::numeric)) from jsonb_array_elements('$P'::jsonb->'lines') l")" "t"
sql "update platform_settings set vat_percent = 0 where id" >/dev/null

echo "--- what M-Pesa is asked for"
ok "Pro, monthly, paid up for 10 more days" "$(as admin "select platform_change_plan('$T','pro','manual'); select platform_set_addons('$T', '{}')")"
sql "update tenant_subscriptions set billing_cycle='monthly', status='active', current_period_end = now() + interval '10 days', agreed_price = null where tenant_id='$T'" >/dev/null
U=$(as owner "select start_upgrade_checkout('$T','pro','monthly',array['accounting'])" | tail -1)
CH=$(sql "select ('$U'::jsonb)->>'id'")
eq "the part-period upgrade is whole" "$(whole "(select price from platform_charges where id='$CH')")" "t"
A=$(sql "select platform_start_attempt('$CH','mpesa','254712345678','WHOLE01','${UID_OF[owner]}')")
eq "the M-Pesa amount is whole" "$(whole "('$A'::jsonb->>'amount')::numeric")" "t"
sql "update platform_checkouts set status='failed' where reference='WHOLE01'" >/dev/null

echo "--- the tables refuse cents"
has "a charge with cents is refused" "$(sql "insert into platform_charges (tenant_id, kind, price, note) values ('$T','maintenance', 100.50, 'test')")" "whole shillings"
has "a maintenance amount with cents is refused" "$(as admin "select platform_set_maintenance_due('$T', 100.50, 'Some work')")" "whole shillings"
ok "a whole maintenance amount is fine" "$(as admin "select platform_set_maintenance_due('$T', 100, 'Some work')")"

echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
