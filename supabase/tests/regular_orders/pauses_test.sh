#!/bin/bash
# Pause / resume / history tests for 20261224002_regular_order_pauses.sql.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/regular_orders/pauses_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
sql(){ docker exec -i $C psql -U supabase_admin -d $DB -tAq -v ON_ERROR_STOP=1 2>&1 <<<"SET client_min_messages = error;
$1"; }
B=b1000000-0000-0000-0000-000000000000
MILK=d1000000-0000-0000-0000-000000000000; BREAD=d3000000-0000-0000-0000-000000000000
ALICE=c1000000-0000-0000-0000-000000000000; BOB=c2000000-0000-0000-0000-000000000000
T=$(sql "select fn_nairobi_today()")
WEEK="array[5,5,5,5,5,5,5]::numeric[]"
lines(){ sql "select count(*) from fn_regular_order_lines('$B', '$1'::date, '$2'::date) where order_id='$3' and state in ('due','changed') and quantity>0"; }
state(){ sql "select state from fn_regular_order_lines('$B', '$2'::date, '$2'::date) where order_id='$1'"; }
SALES(){ sql "select count(*) from transactions where business_id='$B' and deleted_at is null"; }

echo "== set up (a school: milk every day)"
R=$(as cash "select save_regular_order('$B', null, '$BOB', '$MILK', $WEEK, 'delivery', 'School gate', null, null, null, 'active')"); ok "order made" "$R"
R2=$(as cash "select save_regular_order('$B', null, '$ALICE', '$BREAD', $WEEK, 'delivery', 'Shop', null, null, null, 'active')"); ok "second order" "$R2"
eq "history: created" "$(sql "select action from regular_order_history where regular_order_id='$R'")" "created"

echo "== holiday range pause"
as cash "select pause_regular_orders('$B', array['$R']::uuid[], 'range', '$T'::date + 2, '$T'::date + 22, null, null, 'School holiday', null)" >/dev/null
eq "21 holiday days not due" "$(lines $(sql "select '$T'::date+2") $(sql "select '$T'::date+22") $R)" "0"
eq "day before holiday due" "$(state $R $(sql "select '$T'::date+1"))" "due"
eq "holiday day is paused" "$(state $R $(sql "select '$T'::date+5"))" "paused"
eq "resumes by itself after" "$(state $R $(sql "select '$T'::date+23"))" "due"
eq "other order untouched" "$(state $R2 $(sql "select '$T'::date+5"))" "due"
has "history has reason + dates" "$(sql "select action||'|'||reason||'|'||pause_from||'|'||auto_resume from regular_order_history where regular_order_id='$R' and action='paused'")" "paused|School holiday|"
eq "order still active, untouched" "$(sql "select status from regular_orders where id='$R'")" "active"

echo "== overlapping pause + selected dates"
as cash "select pause_regular_orders('$B', array['$R']::uuid[], 'range', '$T'::date + 20, '$T'::date + 25, null, null, 'Overlap', null)" >/dev/null
eq "overlap extends to day 25" "$(state $R $(sql "select '$T'::date+25"))" "paused"
eq "resume day after overlap" "$(sql "select (get_regular_orders('$B','$T','$T')->'orders') @> '[{\"resumesOn\":null}]'")" "f"
as cash "select pause_regular_orders('$B', array['$R2']::uuid[], 'dates', null, null, array['$T'::date+3, '$T'::date+5]::date[], null, 'Stock count', null)" >/dev/null
eq "chosen date paused" "$(state $R2 $(sql "select '$T'::date+3"))" "paused"
eq "day between not paused" "$(state $R2 $(sql "select '$T'::date+4"))" "due"

echo "== pause today: no sale possible, no ringing"
S0=$(SALES)
as cash "select pause_regular_orders('$B', array['$R2']::uuid[], 'indefinite', null, null, null, null, 'Closed', null)" >/dev/null
eq "today paused" "$(state $R2 $T)" "paused"
has "delivering a paused day refused" "$(as cash "select deliver_regular_orders('$B', '$ALICE', '$T', jsonb_build_array(jsonb_build_object('orderId','$R2','quantity',5)), 'Credit_Debt', null, 0, 'p-1', null)")" "paused on that day"
eq "no sale made" "$(SALES)" "$S0"
has "day change refused while paused" "$(as cash "select set_regular_order_day('$B', array['$R2']::uuid[], '$T', 'change', 3, null)")" "paused that day"
sql "insert into regular_order_settings (business_id, ring_at) values ('$B','00:00') on conflict (business_id) do update set ring_at='00:00'" >/dev/null
sql "update notifications set deleted_at=now() where business_id='$B' and type='Regular Order'" >/dev/null
sql "select ring_regular_orders()" >/dev/null
has "ring names only unpaused customers" "$(sql "select coalesce(string_agg(message,''),'none') from notifications where business_id='$B' and type='Regular Order' and ring and deleted_at is null")" "Bob"
eq "Alice not rung" "$(sql "select count(*) from notifications where business_id='$B' and type='Regular Order' and ring and deleted_at is null and message like '%Alice%'")" "0"
has "double indefinite counted as already" "$(as cash "select pause_regular_orders('$B', array['$R2']::uuid[], 'indefinite', null, null, null, null, null, null)")" "\"alreadyPaused\": 1"

echo "== resume"
OUT=$(as cash "select resume_regular_orders('$B', array['$R2']::uuid[], null, 'Back open')"); has "resumed" "$OUT" "\"resumed\": 1"
eq "today due again" "$(state $R2 $T)" "due"
eq "chosen dates cancelled by resume" "$(state $R2 $(sql "select '$T'::date+3"))" "due"
TX=$(as cash "select deliver_regular_orders('$B', '$ALICE', '$T', jsonb_build_array(jsonb_build_object('orderId','$R2','quantity',5)), 'Cash', null, 0, 'p-2', null)"); ok "deliver after resume" "$TX"
eq "one sale" "$(SALES)" "$((S0+1))"
eq "repeat gives same sale (no duplicate)" "$(as cash "select deliver_regular_orders('$B', '$ALICE', '$T', jsonb_build_array(jsonb_build_object('orderId','$R2','quantity',5)), 'Cash', null, 0, 'p-2', null)")" "$TX"
has "second sale same day refused" "$(as cash "select deliver_regular_orders('$B', '$ALICE', '$T', jsonb_build_array(jsonb_build_object('orderId','$R2','quantity',5)), 'Cash', null, 0, 'p-3', null)")" "Already marked delivered"

echo "== pausing over a delivered day keeps it"
OUT=$(as cash "select pause_regular_orders('$B', array['$R2']::uuid[], 'days', null, null, null, 3, 'Trip', null)"); has "delivered inside reported" "$OUT" "\"deliveredInside\": 1"
eq "delivered day stays delivered" "$(state $R2 $T)" "delivered"
eq "sale untouched" "$(sql "select count(*) from transactions where id='$TX' and deleted_at is null")" "1"

echo "== change order (product, every 2 weeks) + history"
as cash "select save_regular_order('$B', '$R', '$BOB', '$BREAD', array[0,4,4,4,4,4,0]::numeric[], 'delivery', 'New gate', 'Ring bell', null, null, 'active', 2)" >/dev/null
has "history: changed product/qty/every" "$(sql "select changes::text from regular_order_history where regular_order_id='$R' and action='changed'")" "everyWeeks"
eq "pause kept after edit" "$(sql "select count(*) from regular_order_pauses where regular_order_id='$R' and cancelled_at is null")" "2"
as cash "select save_regular_order('$B', '$R', '$BOB', '$BREAD', array[0,4,4,4,4,4,0]::numeric[], 'delivery', 'x', null, null, null, 'paused')" >/dev/null
eq "old app 'paused' becomes a pause" "$(sql "select count(*) from regular_order_pauses where regular_order_id='$R' and kind='indefinite' and cancelled_at is null")" "1"
eq "status stays active" "$(sql "select status from regular_orders where id='$R'")" "active"

echo "== rules"
has "rider can't pause" "$(as rider "select pause_regular_orders('$B', array['$R']::uuid[], 'indefinite', null, null, null, null, null, null)")" "does not allow"
has "past start refused" "$(as cash "select pause_regular_orders('$B', array['$R2']::uuid[], 'range', '$T'::date - 1, '$T'::date + 1, null, null, null, null)")" "earliest"
has "history can't be edited" "$(sql "update regular_order_history set reason='x' where regular_order_id='$R'")" "can't be changed"
has "pause can't be deleted" "$(sql "delete from regular_order_pauses where regular_order_id='$R'")" "can't be deleted"
eq "no direct table access" "$(as cash "select count(*) from regular_order_pauses" | grep -c 'permission denied')" "1"
eq "books balanced" "$(sql "select coalesce(sum(debit),0)-coalesce(sum(credit),0) from acc_lines where business_id='$B'")" "0.00"
echo; echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
