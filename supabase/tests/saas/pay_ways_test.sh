#!/bin/bash
# Console switches for how companies pay Denso POS (20261231039).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/pay_ways_test.sh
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
ways(){ as owner "select platform_pay_ways()" | tail -1; }
# A fresh charge each time, so an earlier attempt is never in the way.
charge(){ sql "update platform_charges set status='cancelled' where tenant_id='$T' and status='open'" >/dev/null
  as admin "select platform_set_maintenance_due('$T', 500, 'Pay ways test')" >/dev/null
  sql "select id from platform_charges where tenant_id='$T' and status='open' order by created_at desc limit 1"; }

eq "everything is on to start" "$(sql "select '$(ways)'::jsonb = '{\"mpesa\":true,\"card\":true,\"wallet\":true}'::jsonb")" "t"
has "an owner can't set them" "$(as owner "select platform_set_pay_ways(true,false,false)")" "ERROR"
has "all off is refused" "$(as admin "select platform_set_pay_ways(false,false,false)")" "Keep at least one way to pay."
has "empty counts as off" "$(as admin "select platform_set_pay_ways(null,null,null)")" "Keep at least one way to pay."

ok "admin keeps only M-Pesa" "$(as admin "select platform_set_pay_ways(true,false,false)")"
eq "companies see it" "$(sql "select '$(ways)'::jsonb = '{\"mpesa\":true,\"card\":false,\"wallet\":false}'::jsonb")" "t"
CH=$(charge)
has "card is refused" "$(sql "select platform_start_attempt('$CH','card',null,'PW0001',null)")" "That way of paying is switched off."
ok "a saved card still renews" "$(sql "select platform_start_attempt('$CH','card',null,'PW0002',null,true,false)")"
CH=$(charge)
ok "M-Pesa still works" "$(sql "select platform_start_attempt('$CH','mpesa','254712345678','PW0003',null)")"

ok "admin switches M-Pesa off, Google and Apple Pay on" "$(as admin "select platform_set_pay_ways(false,false,true)")"
CH=$(charge)
has "M-Pesa is refused" "$(sql "select platform_start_attempt('$CH','mpesa','254712345678','PW0004',null)")" "That way of paying is switched off."
ok "Google and Apple Pay start (stored as card)" "$(sql "select platform_start_attempt('$CH','card',null,'PW0005',null)")"
has "visitors can't read them" "$(sql "set role anon; select platform_pay_ways()")" "permission denied"
as admin "select platform_set_pay_ways(true,true,true)" >/dev/null

echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
