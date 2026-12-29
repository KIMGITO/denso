#!/bin/bash
# An add-on controls starting new work; finishing what exists is on every plan (20261231045, 20261231055).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/saas/addons_finishing_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; B2=b2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000; MILK=d1000000-0000-0000-0000-000000000000
CU=c1000000-0000-0000-0000-000000000000
plan(){ sql "update tenant_subscriptions set plan_code='$1' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null; }
one(){ sql "$1" | head -1; }
last(){ tail -1; }
work(){ as ${1:-owner} "select coalesce(string_agg(kind, ',' order by kind), '') from jsonb_to_recordset(addon_open_work('$B1', null, true)) x(kind text)" | last; }
points(){ sql "select loyalty_points from customers where id='$CU'"; }
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"customer_id\":\"$CU\",\"total\":500,\"discount\":0,\"tax\":0,\"final_total\":500,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"e2000000-0000-0000-0000-000000000000\",\"reference_id\":\"$1\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":10,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)"; }

echo "--- open records made while the add-ons are on"
sql "update customers set loyalty_points = 500 where id='$CU'" >/dev/null
BILL=$(as owner "select restock_from_supplier('$BR', 5, 30, null, 'Owed Co', null, null, 'x')->>'billId'" | last)
BILL2=$(as owner "select restock_from_supplier('$BR', 2, 30, null, 'Void Co', null, null, 'x')->>'billId'" | last)
PO=$(one "insert into purchases (business_id, supplier_name, total_amount, status, ordered_at) values ('$B1','Order Co',300,'Ordered',now()) returning id")
sql "insert into purchase_items (purchase_id, name, quantity, unit, price, product_id) values ('$PO','Bread',10,'Unit',30,'$BR')" >/dev/null
TR=$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$BR\",\"quantity\":3}]')->>'id'" | last)
TR2=$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$BR\",\"quantity\":1}]')->>'id'" | last)
BOM=$(one "insert into bill_of_materials (business_id, product_id, name, yield_quantity, yield_unit) values ('$B1','$MILK','Recipe',1,'Litres') returning id")
sql "insert into bom_ingredients (bom_id, product_id, quantity_required, unit) values ('$BOM','$BR',2,'Litres')" >/dev/null
batch(){ as owner "select fn_create_production_batch('$B1','$BOM','Recipe',1,'Litres','In Progress','Olive')" >/dev/null; one "select id from production_batches where business_id='$B1' order by created_at desc limit 1"; }
BA=$(batch); BA2=$(batch)
RO=$(one "insert into regular_orders (business_id, customer_id, product_id, day_qty, status) values ('$B1','$CU','$MILK','{1,1,1,1,1,1,1}','active') returning id")
WO=$(one "insert into online_orders (business_id, customer_name, customer_phone, status, fulfilment, subtotal, total) values ('$B1','Web Wendy','0711000009','paid','pickup',100,100) returning id")

plan starter
eq "open work lists every kind" "$(work)" "batch,batch,bill_open,bill_open,online_order,purchase_receive,regular_order,transfer_in,transfer_in,transfer_out,transfer_out"
eq "a cashier sees only what a cashier may finish" "$(work cash | grep -c bill_open)" "0"

echo "--- new work is still refused"
has "no new transfer" "$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$BR\",\"quantity\":1}]')")" "Your role does not allow this"
has "no new batch" "$(as owner "select fn_create_production_batch('$B1','$BOM','Recipe',1,'Unit','In Progress','Olive')")" "Your role does not allow this"
has "no new regular order" "$(as owner "select save_regular_order('$B1', null, '$CU', '$MILK', '{1,1,1,1,1,1,1}', 'pickup', null, null, current_date, null, 'active')")" "Your role does not allow this"
has "a cashier can't pay a bill" "$(as cash "select record_bill_payment('$BILL', 150, 'Cash')")" "Your role does not allow this"

echo "--- finishing works"
ok "pay a supplier bill" "$(as owner "select record_bill_payment('$BILL', 150, 'Cash')")"
eq "bill paid" "$(sql "select status from supplier_bills where id='$BILL'")" "paid"
ok "void a supplier bill" "$(as owner "select void_supplier_bill('$BILL2', 'wrong')")"
# The lines come from addon_open_work, as on the Home card (purchase_items is closed without Buying).
LINES=$(as owner "select x->'lines' from jsonb_array_elements(addon_open_work('$B1', null, true)) x where x->>'id'='$PO'" | last)
ok "receive an ordered purchase" "$(as owner "select receive_purchase_lines('$PO', '$LINES', null, false)")"
eq "it and the voided one wait for a bill" "$(work | tr ',' '\n' | grep -c purchase_bill)" "2"
ok "record its bill" "$(as owner "select create_supplier_bill('$B1', '{\"purchaseId\":\"$PO\",\"subtotal\":300}')")"
ok "pay it" "$(as owner "select record_bill_payment('$(sql "select id from supplier_bills where purchase_id='$PO' and status<>'void'")', 300, 'Cash')")"
VP=$(sql "select purchase_id from supplier_bills where id='$BILL2'")
eq "the voided bill's goods wait for a new bill" "$(work | tr ',' '\n' | grep -c purchase_bill)" "1"
ok "record the right bill" "$(as owner "select create_supplier_bill('$B1', '{\"purchaseId\":\"$VP\",\"subtotal\":60}')")"
ok "pay it too" "$(as owner "select record_bill_payment('$(sql "select id from supplier_bills where purchase_id='$VP' and status<>'void'")', 60, 'Cash')")"
ok "receive stock on the way" "$(as owner "select receive_stock_transfer('$TR', '[]', null)")"
ok "cancel stock on the way" "$(as owner "select cancel_stock_transfer('$TR2', 'no')")"
ok "complete a batch" "$(as owner "select fn_complete_production_batch('$BA', 'Olive')")"
ok "cancel a batch" "$(as owner "select fn_cancel_production_batch('$BA2', 'Olive', (select (x->'return_items') from jsonb_array_elements(addon_open_work('$B1', null, true)) x where x->>'id'='$BA2'))")"
ok "stop a regular order" "$(as owner "select remove_regular_order('$B1', '$RO')")"
ok "move a paid online order on" "$(as owner "select staff_update_online_order('$WO', 'preparing')")"
ok "ready for pickup" "$(as owner "select staff_update_online_order('$WO', 'ready_for_pickup')")"
ok "completed" "$(as owner "select staff_update_online_order('$WO', 'completed')")"
eq "nothing left open" "$(work)" ""
eq "books balance" "$(sql "select coalesce(sum(debit),0)=coalesce(sum(credit),0) from acc_lines where business_id='$B1'")" "t"

echo "--- points: none earned without Promotions, old ones still spendable"
P0=$(points)
ok "a sale with a customer" "$(sale fin-1)"
eq "no new points" "$(points)" "$P0"
ok "points can still be spent" "$(as cash "select spend_points_at_till('$CU'::uuid, 200, 'Carl')")"
eq "200 points gone" "$(points)" "$((P0 - 200))"
plan pro_plus
ok "with Promotions, a sale" "$(sale fin-2)"
eq "earns again" "$(sql "select $(points) > $P0 - 200")" "t"

echo "--- warning before removal"
as owner "select restock_from_supplier('$BR', 1, 30, null, 'Warn Co', null, null, 'x')" >/dev/null
eq "asked for by module while still on" "$(as owner "select count(*) from jsonb_array_elements(addon_open_work('$B1', array['buying'], true))" | last)" "1"
has "the console is warned too" "$(sql "select array_to_string(fn_addon_open_warnings((select tenant_id from businesses where id='$B1'), array['buying']), ' ')")" "supplier bill"

TEN=$(sql "select tenant_id from businesses where id='$B1'")
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
sql "INSERT INTO auth.users (id, email, aud, role) VALUES ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email, verified_email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;" >/dev/null
has "moving to Starter in the Console warns" "$(as admin "select platform_change_plan('$TEN', 'starter', 'manual', null, null)->'warnings'" | last)" "unpaid supplier bill"
plan pro_plus

echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
