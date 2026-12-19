#!/bin/bash
# Notification levels (ring / sound / quiet / off) for 20261231072_notification_levels.sql.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/notifications/levels_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B=b1000000-0000-0000-0000-000000000000
OWNER=00000000-0000-0000-0000-0000000000a0; MGR=00000000-0000-0000-0000-0000000000a1
RIDER=00000000-0000-0000-0000-0000000000a3
lvl(){ sql "select fn_notification_level('$B', '$1', '$2', '$3', $4)"; }

sql "delete from notification_type_levels where business_id='$B'; delete from notification_preferences where business_id='$B'; delete from notifications where business_id='$B'" >/dev/null

echo "== defaults"
eq "payment received is quiet" "$(sql "select fn_notification_default_level('Payment Received')")" "quiet"
eq "out of stock sounds" "$(sql "select fn_notification_default_level('Out Of Stock')")" "sound"
eq "unknown type sounds" "$(sql "select fn_notification_default_level('Something New')")" "sound"
eq "owner: payment received quiet" "$(lvl $OWNER 'Payment Received' 'Paid' false)" "quiet"
eq "owner: new online order rings" "$(lvl $OWNER 'Online Store' 'New online order' false)" "ring"

echo "== business level"
as owner "select set_business_notification_level('$B','Payment Received','sound')" >/dev/null
eq "owner made it sound" "$(lvl $OWNER 'Payment Received' 'Paid' false)" "sound"
has "cashier can't set business level" "$(as cash "select set_business_notification_level('$B','Payment Received','quiet')")" "does not allow"
has "ringing type can't be changed" "$(as owner "select set_business_notification_level('$B','Online Store','quiet')")" "rings"
eq "online order still rings" "$(lvl $OWNER 'Online Store' 'New online order' false)" "ring"

echo "== person level"
sql "insert into notification_preferences (business_id,user_id,category,enabled) values ('$B','$MGR','stock',false)" >/dev/null
eq "old switch-off stays off" "$(lvl $MGR 'Out Of Stock' 'Out of stock' false)" "off"
as mgr "select set_my_notification_level('$B','stock','quiet')" >/dev/null
eq "manager chose quiet" "$(lvl $MGR 'Out Of Stock' 'Out of stock' false)" "quiet"
as mgr "select set_my_notification_level('$B','stock','sound')" >/dev/null
as owner "select set_business_notification_level('$B','Out Of Stock','quiet')" >/dev/null
eq "person can't go above business" "$(lvl $MGR 'Out Of Stock' 'Out of stock' false)" "quiet"
has "account can't be off" "$(as mgr "select set_my_notification_level('$B','account','off')")" "can't"
sql "insert into notification_preferences (business_id,user_id,category,enabled,level) values ('$B','$RIDER','deliveries',false,'off')" >/dev/null
eq "rider's own delivery follows deliveries" "$(lvl $RIDER 'Online Store' 'Order update' true)" "off"

echo "== push plan"
N1=$(sql "set client_min_messages = error; insert into notifications (business_id, role, title, message, type, created_at) values ('$B','Owner','Out','x','Supplier Bill Due', now() - interval '30 seconds') returning id" | head -1)
N2=$(sql "set client_min_messages = error; insert into notifications (business_id, role, title, message, type) values ('$B','Owner','Out','x','Supplier Bill Due') returning id" | head -1)
eq "second within 2 min counts the first" "$(sql "select recent_same_type from fn_notification_push_plan('$N2') where user_id='$OWNER'")" "1"
eq "first counts nothing" "$(sql "select recent_same_type from fn_notification_push_plan('$N1') where user_id='$OWNER'")" "0"
N3=$(sql "set client_min_messages = error; insert into notifications (business_id, role, title, message, type, created_at) values ('$B','Owner','Out','x','Supplier Bill Due', now() + interval '3 minutes') returning id" | head -1)
eq "3 minutes later counts nothing" "$(sql "select recent_same_type from fn_notification_push_plan('$N3') where user_id='$OWNER'")" "0"
eq "plan carries the level" "$(sql "select level from fn_notification_push_plan('$N2') where user_id='$OWNER'")" "sound"

echo "== review fixes"
sql "set client_min_messages = error; insert into notifications (business_id, role, title, message, type) select '$B','Owner','Shift closed','x','Debt Due Reminder' from generate_series(1,3)" >/dev/null
eq "same moment: exactly one sounds" "$(sql "select count(*) from notifications n, fn_notification_push_plan(n.id) p where n.business_id='$B' and n.type='Debt Due Reminder' and p.user_id='$OWNER' and p.recent_same_type=0")" "1"
sql "insert into notification_preferences (business_id,user_id,category,enabled) values ('$B','$MGR','all',false)" >/dev/null
eq "paused still gets account alerts with sound" "$(lvl $MGR 'Role Invitation' 'Invitation' false)" "sound"
eq "paused: other alerts off" "$(lvl $MGR 'Debt Due Reminder' 'Due' false)" "off"
sql "delete from notification_preferences where business_id='$B' and user_id='$MGR' and category='all'" >/dev/null

echo "== reading"
ok "cashier can read business levels" "$(as cash "select count(*) from notification_type_levels")"
has "owner can set business levels" "$(as owner "select get_my_notification_settings('$B')")" '"canSetBusiness": true'
has "online store listed as ringing" "$(as owner "select get_my_notification_settings('$B')->'businessLevels'")" '{"type": "Online Store", "level": "sound", "rings": true}'
has "cashier can't set business levels" "$(as cash "select get_my_notification_settings('$B')")" '"canSetBusiness": false'
has "manager's stock level shown" "$(as mgr "select get_my_notification_settings('$B')->'categories'")" '"level": "sound"'

echo "PASS=$PASS FAIL=$FAIL"
[ $FAIL -eq 0 ]
