#!/bin/bash
# 20261231026: maintenance windows. Read-only stops people, not server work; restore = closed;
# platform admins never blocked; company scope; emails; every business table guarded.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/maintenance/maintenance_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
P1=d1000000-0000-0000-0000-000000000000
sql "
INSERT INTO auth.users (id, email, aud, role, email_confirmed_at) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated', now()) ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
INSERT INTO public.tenants (id, name) VALUES ('f0000000-0000-0000-0000-000000000000', 'Other Co') ON CONFLICT DO NOTHING;
INSERT INTO public.businesses (id, name, tenant_id) VALUES ('b9000000-0000-0000-0000-000000000000','Other shop','f0000000-0000-0000-0000-000000000000') ON CONFLICT DO NOTHING;
INSERT INTO public.products (id, business_id, name, category, price, cost, stock) VALUES
 ('d9000000-0000-0000-0000-000000000000','b9000000-0000-0000-0000-000000000000','Tea','Drinks',50,20,10) ON CONFLICT DO NOTHING;
DELETE FROM maintenance_windows; DELETE FROM email_outbox WHERE kind LIKE 'maintenance_%';" >/dev/null
T1=$(sql "select tenant_id from businesses where id='$B1'")
price(){ as owner "update products set price = $1 where id = '$P1' returning price"; }

echo "--- every business table is guarded"
eq "no business table without the guard" "$(sql "select count(*) from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
  where c.table_schema='public' and t.table_type='BASE TABLE' and c.column_name='business_id'
    and c.table_name <> all (fn_maintenance_exempt_tables()) and c.table_name not like 'email\_%' and c.table_name not like 'backup\_%'
    and not exists (select 1 from pg_trigger g where g.tgrelid = format('public.%I', c.table_name)::regclass and g.tgname = 'trg_guard_maintenance')")" "0"
eq "businesses is guarded" "$(sql "select count(*) from pg_trigger where tgrelid='public.businesses'::regclass and tgname='trg_guard_maintenance'")" "1"
eq "nothing running: open" "$(as cash "select maintenance_state('$B1')->>'mode'")" "open"
ok "the owner can save when open" "$(price 101)"

echo "--- scheduling"
has "a non-admin can't schedule" "$(as owner "select platform_maintenance_schedule('platform', null, now() + interval '2 days', 60, 'Database upgrade')")" "Only the platform admin"
has "under 24 h needs an emergency reason" "$(as admin "select platform_maintenance_schedule('platform', null, now() + interval '2 hours', 60, 'Database upgrade')")" "at least 24 hours"
has "a reason is needed" "$(as admin "select platform_maintenance_schedule('platform', null, now() + interval '2 days', 60, '')")" "Say why"
has "max 24 h long" "$(as admin "select platform_maintenance_schedule('platform', null, now() + interval '2 days', 2000, 'Database upgrade')")" "between 5 minutes"
W1=$(as admin "select platform_maintenance_schedule('platform', null, now() + interval '2 days', 90, 'Database upgrade')")
ok "planned 2 days ahead" "$W1"
eq "kind planned" "$(sql "select kind from maintenance_windows where id='$W1'")" "planned"
has "overlapping window refused" "$(as admin "select platform_maintenance_schedule('platform', null, now() + interval '2 days 30 minutes', 30, 'Something else')")" "already planned"
eq "owner and 3 staff emailed (4 people)" "$(sql "select count(*) from email_outbox where kind='maintenance_scheduled' and ref_id='$W1'")" "4"
eq "other company's owner none (no owner)" "$(sql "select count(*) from email_outbox where kind='maintenance_scheduled' and ref_id='$W1' and to_email like 'admin%'")" "0"
eq "upcoming shown" "$(as cash "select maintenance_state('$B1')->'upcoming'->>'mode'")" "read_only"
eq "still open" "$(as cash "select maintenance_state('$B1')->>'mode'")" "open"
ok "cancel before start" "$(as admin "select platform_maintenance_cancel('$W1')")"
eq "cancel email" "$(sql "select count(*) from email_outbox where kind='maintenance_cancelled' and ref_id='$W1'")" "4"
eq "nothing upcoming" "$(as cash "select maintenance_state('$B1')->'upcoming'")" "null"

echo "--- read-only (emergency now)"
W2=$(as admin "select platform_maintenance_schedule('platform', null, null, 30, 'Fixing a fault', 'Payments are failing')")
ok "emergency now" "$W2"
eq "running" "$(as cash "select maintenance_state('$B1')->>'mode'")" "read_only"
has "an owner's save is refused" "$(price 102)" "MAINTENANCE|"
has "the reason is in the refusal" "$(price 102)" "Fixing a fault"
has "an RPC acting for a user is refused too" "$(as cash "select set_config('x.y','1',true); insert into customers (business_id, name, phone) values ('$B1','Zed','0711999999')")" "MAINTENANCE|"
has "a shopper (anon) is refused" "$(sql "SET request.jwt.claims = '{\"role\":\"anon\"}'; insert into customers (business_id, name, phone) values ('$B1','Web','0711999998')")" "MAINTENANCE|"
ok "server work (no user) still saves" "$(sql "update products set price = 103 where id = '$P1'")"
ok "service role (payment callback) still saves" "$(sql "SET request.jwt.claims = '{\"role\":\"service_role\"}'; update products set price = 104 where id = '$P1'")"
ok "a platform admin still saves" "$(as admin "update products set price = 105 where id = '$P1'")"
ok "reading still works" "$(as cash "select count(*) from products where business_id = '$B1'")"
eq "the admin is told they're exempt" "$(as admin "select maintenance_state('$B1')->>'admin'")" "true"
eq "status copy says read_only" "$(sql "select maintenance_status_json()->'platform'->>'mode'")" "read_only"
ok "extend" "$(as admin "select platform_maintenance_extend('$W2', 15)")"
eq "45 min in total" "$(sql "select minutes from maintenance_windows where id='$W2'")" "45"
has "a running window can't be cancelled" "$(as admin "select platform_maintenance_cancel('$W2')")" "End it instead"
sql "update maintenance_windows set expected_end_at = now() - interval '1 minute' where id='$W2'" >/dev/null
has "overrun rings the watchdog" "$(sql "select problem from ops_watchdog_checks() where check_key='maintenance:overrun'")" "past its end time"
ok "end" "$(as admin "select platform_maintenance_end('$W2')")"
eq "ended email to 4" "$(sql "select count(*) from email_outbox where kind='maintenance_ended' and ref_id='$W2'")" "4"
eq "open again" "$(as cash "select maintenance_state('$B1')->>'mode'")" "open"
has "'we're back' for an hour" "$(as cash "select maintenance_state('$B1')->>'ended_at'")" "20"
ok "the owner can save again" "$(price 106)"
eq "no overrun after the end" "$(sql "select problem is null from ops_watchdog_checks() where check_key='maintenance:overrun'")" "t"

echo "--- one company, restore = closed"
sql "select backup_company_maintenance_set('$T1', true, 'Bringing back products')" >/dev/null
eq "that company closed" "$(as cash "select maintenance_state('$B1')->>'mode'")" "closed"
eq "other company open" "$(sql "select maintenance_state('b9000000-0000-0000-0000-000000000000')->>'mode'")" "open"
has "server work refused when closed" "$(sql "update products set price = 107 where id = '$P1'")" "MAINTENANCE|"
ok "other company's server work fine" "$(sql "update products set price = 51 where id = 'd9000000-0000-0000-0000-000000000000'")"
ok "the restore tool's bypass writes" "$(sql "set isms.maintenance_bypass = on; update products set price = 108 where id = '$P1'")"
ok "a platform admin writes when closed" "$(as admin "update products set price = 109 where id = '$P1'")"
ok "payment inbox still takes callbacks" "$(sql "insert into daraja_callbacks (business_id, kind, dedupe_key, payload) values ('$B1', 'c2b_confirmation', 'mt-' || gen_random_uuid(), '{}'::jsonb)")"
eq "status copy lists the company" "$(sql "select maintenance_status_json()->'companies'->'$T1'->>'mode'")" "closed"
sql "select backup_company_maintenance_set('$T1', false)" >/dev/null
eq "open after the tool" "$(as cash "select maintenance_state('$B1')->>'mode'")" "open"

echo "--- the platform restore tool's calls"
sql "select backup_maintenance_set(true)" >/dev/null
eq "app_maintenance on" "$(sql "select app_maintenance()")" "t"
eq "closed for everyone" "$(as cash "select maintenance_state('$B1')->>'mode'")" "closed"
sql "select backup_maintenance_set(false)" >/dev/null
eq "app_maintenance off" "$(sql "select app_maintenance()")" "f"

echo "--- jobs"
W3=$(as admin "select platform_maintenance_schedule('company', '$T1', now() + interval '25 hours', 30, 'Moving servers')")
sql "update maintenance_windows set starts_at = now() + interval '30 minutes' where id='$W3'" >/dev/null
sql "select run_maintenance_jobs()" >/dev/null
eq "1 h reminder sent" "$(sql "select count(*) from email_outbox where kind='maintenance_reminder' and ref_id='$W3'")" "4"
sql "select run_maintenance_jobs()" >/dev/null
eq "reminder only once" "$(sql "select count(*) from email_outbox where kind='maintenance_reminder' and ref_id='$W3'")" "4"
sql "update maintenance_windows set starts_at = now() - interval '1 minute' where id='$W3'" >/dev/null
sql "select run_maintenance_jobs()" >/dev/null
eq "started on time" "$(as cash "select maintenance_state('$B1')->>'mode'")" "read_only"
as admin "select platform_maintenance_end('$W3')" >/dev/null

echo "--- the shop website"
sql "update businesses set website_slug='mainshop' where id='$B1'" >/dev/null
W4=$(as admin "select platform_maintenance_schedule('company', '$T1', null, 20, 'Stock count', 'Owner asked for it now')")
eq "the shop sees the pause by its address" "$(sql "set role anon; select shop_maintenance_state('mainshop')->>'mode'")" "read_only"
eq "it does not say who is an admin" "$(sql "set role anon; select shop_maintenance_state('mainshop') ? 'admin'")" "f"
eq "an unknown address is open" "$(sql "set role anon; select shop_maintenance_state('nope')->>'mode'")" "open"
as admin "select platform_maintenance_end('$W4')" >/dev/null

echo "--- incident message"
has "non-admin can't set" "$(as owner "select platform_status_incident_set('Down')")" "Only the platform admin"
as admin "select platform_status_incident_set('Payments are slow, we are on it')" >/dev/null
has "everyone sees it" "$(as cash "select maintenance_state('$B1')->>'incident'")" "Payments are slow"
as admin "select platform_status_incident_set('')" >/dev/null
eq "cleared" "$(as cash "select maintenance_state('$B1')->>'incident'")" ""
has "a business user can't read windows directly" "$(as owner "select * from maintenance_windows")" "permission denied"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
