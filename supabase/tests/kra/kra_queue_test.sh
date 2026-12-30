#!/bin/bash
# KRA eTIMS queue (20261231059): every sale made while connected is queued for KRA, a credit note on
# Since 20261231062 only through DigiTax, and only with the kra_auto add-on.
# such a sale is queued too and waits for its sale to be signed, and the drain takes work in order.
# For a shop connected through DigiTax (20261231060) its stock is queued too.
# KRA itself is not called here (that needs sandbox keys): the kra-etims function's amounts are
# checked by supabase/tests/functions/kra_etims_test.ts.
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/kra_queue_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":0,\"final_total\":$1,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$2,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
# Sales and credit notes only (a DigiTax shop's stock is claimed too, and checked further down).
claim(){ sql "select string_agg(kind||':'||id, ',' order by kind, id) from fn_kra_claim_batch(25) where kind <> 'stock'"; }
T=$(sql "select tenant_id from businesses where id='$B1'")
# Pro Plus includes every add-on (20261231084): this test needs a plan without KRA automatic.
sql "update tenant_subscriptions set plan_code='pro' where tenant_id='$T'" >/dev/null
addon(){ sql "update tenant_subscriptions set custom_limits = coalesce(custom_limits, '{}'::jsonb) || jsonb_build_object('modules', '$1'::jsonb) where tenant_id='$T'" >/dev/null; }
q(){ sql "select status from kra_etims_receipts where transaction_id='$1'"; }

echo "--- not connected: nothing is queued"
sql "delete from kra_etims_settings where business_id='$B1'" >/dev/null
S0=$(id_of "$(sale 50 1)")
eq "sale before connecting is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S0'")" "0"

echo "--- connected: every new sale is queued"
echo "--- connected without the automatic add-on: nothing goes to the provider"
addon '[]'
eq "a direct KRA connection is refused" "$(sql "insert into kra_etims_settings (business_id, environment, provider, kra_pin, branch_id, device_serial, item_class_code, status) values ('$B1', 'sandbox', 'kra', 'P051234567X', '00', 'KRATEST01', '5020230100', 'connected')" 2>&1 | grep -c provider_check)" "1"
sql "insert into kra_etims_settings (business_id, environment, provider, kra_pin, branch_id, item_class_code, status, connected_at)
     values ('$B1', 'sandbox', 'digitax', 'P051234567X', '00', '50202301', 'connected', now() - interval '1 minute')" >/dev/null
S0B=$(id_of "$(sale 50 1)")
eq "no add-on: the sale is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S0B'")" "0"
eq "no add-on: its tax line is still kept" "$(sql "select count(*) from kra_tax_lines where source_id='$S0B'")" "1"
sql "delete from kra_etims_settings where business_id='$B1'" >/dev/null
addon '["kra_auto"]'

sql "insert into kra_etims_settings (business_id, environment, provider, kra_pin, branch_id, item_class_code, status, connected_at)
     values ('$B1', 'sandbox', 'digitax', 'P051234567X', '00', '50202301', 'connected', now() - interval '1 minute')" >/dev/null
S1=$(id_of "$(sale 100 2)")
eq "the sale is queued" "$(q "$S1")" "queued"
eq "queued for the connected system" "$(sql "select environment from kra_etims_receipts where transaction_id='$S1'")" "sandbox"
OLD=$(sql "insert into transactions (business_id,total,final_total,amount_paid,payment_method,staff_name,\"timestamp\") values ('$B1',50,50,50,'Cash','Carl', now() - interval '2 days') returning id")
eq "an offline sale made before connecting is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$(id_of "$OLD")'")" "0"
eq "staff can't read the queue's settings secrets" "$(as cash "select count(*) from kra_etims_secrets" 2>&1 | grep -c 'permission denied')" "1"
eq "staff see their sale's KRA status" "$(as cash "select status from kra_etims_receipts where transaction_id='$S1'" | tail -1)" "queued"

echo "--- a credit note on a queued sale waits for the sale"
CN=$(id_of "$(refund "$S1")")
eq "the credit note is queued" "$(sql "select status||','||transaction_id from kra_etims_credit_notes where credit_note_id='$CN'")" "queued,$S1"
eq "the drain takes the sale only" "$(claim)" "sale:$S1"
eq "the sale is claimed" "$(q "$S1")" "pending"
eq "a claimed sale is not taken twice" "$(claim)" ""

echo "--- once the sale is signed, the credit note goes"
sql "update kra_etims_receipts set status='signed', invoice_no=1, rcpt_signature='SIG' where transaction_id='$S1'" >/dev/null
eq "the drain now takes the credit note" "$(claim)" "credit_note:$CN"
eq "anyone in the shop sees the credit note's KRA status" "$(as cash "select status from kra_etims_credit_notes where credit_note_id='$CN'" | tail -1)" "pending"

echo "--- failures wait their turn; a send that died is taken again"
S2=$(id_of "$(sale 50 1)")
sql "update kra_etims_receipts set status='failed', next_attempt_at=now() + interval '5 minutes' where transaction_id='$S2'" >/dev/null
eq "a failed sale waits until its time" "$(claim)" ""
sql "update kra_etims_receipts set status='pending', next_attempt_at=now(), updated_at=now() - interval '3 minutes' where transaction_id='$S2'" >/dev/null
eq "a send stuck for over 2 minutes is taken again" "$(claim)" "sale:$S2"

echo "--- the job and the watchdog"
ok "run_kra_drain without Vault secrets does nothing and does not fail" "$(sql "select public.run_kra_drain()")"
sql "update kra_etims_receipts set created_at=now() - interval '3 hours' where transaction_id='$S2'" >/dev/null
has "the watchdog reports a sale waiting over 2 hours" "$(sql "select problem from ops_watchdog_checks() where check_key='kra:reporting'")" "1 sales and 0 credit notes"
eq "staff can't run the drain" "$(as cash "select fn_kra_claim_batch(1)" 2>&1 | grep -c 'permission denied')" "1"

echo "--- through DigiTax: stock goes too"
sql "update kra_etims_receipts set status='signed' where status<>'signed'; update kra_etims_credit_notes set status='signed'" >/dev/null
sql "update kra_etims_settings set provider='digitax', device_serial=null where business_id='$B1'; update products set stock=10 where id='$BR'; update kra_etims_stock set status='synced', synced_at=now(), queued_at=now()" >/dev/null
N=$(sql "select fn_kra_queue_all_stock('$B1')")
eq "connecting queues every product with stock" "$N" "$(sql "select count(*) from products where business_id='$B1' and stock>0 and deleted_at is null")"
sql "delete from kra_etims_stock" >/dev/null
target(){ sql "select target::float||','||move_in||','||move_out||','||busy from fn_kra_stock_target('$BR')"; }
as owner "select restock_from_supplier('$BR', 5, 30, null, 'Bakery', null, null, 'Delivery')" >/dev/null
eq "a restock queues the product, as a purchase" "$(sql "select status from kra_etims_stock where product_id='$BR'"),$(target)" "queued,15,02,16,false"
S4=$(id_of "$(sale 100 2)")
eq "a sale DigiTax has not had yet is still in its stock" "$(target)" "15,02,16,false"
eq "the drain takes the sale, then the stock" "$(sql "select string_agg(kind, ',') from fn_kra_claim_batch(25)")" "sale,stock"
eq "while the sale is being sent, the stock waits" "$(target)" "15,02,16,true"
sql "update kra_etims_receipts set provider='digitax', provider_sale_id='sale_1' where transaction_id='$S4'" >/dev/null
eq "once DigiTax has it, the shop's own stock counts" "$(target)" "13,02,16,false"
as owner "select adjust_stock_manually('$BR','$EMP','Owner','Damage',1,'Squashed')" >/dev/null
eq "a change while being sent goes back in the queue" "$(sql "select status from kra_etims_stock where product_id='$BR'")" "queued"
eq "damage goes as a discard" "$(target)" "12,02,15,false"
eq "staff at the till can't read the stock queue's settings" "$(as cash "select count(*) from kra_etims_secrets" 2>&1 | grep -c 'permission denied')" "1"
sql "update kra_etims_stock set status='failed', last_error='DigiTax: no', queued_at=now() - interval '3 hours' where product_id='$BR'" >/dev/null
has "the watchdog reports stock waiting over 2 hours" "$(sql "select problem from ops_watchdog_checks() where check_key='kra:stock'")" "The stock of 1 products"

echo "--- the server may write what the kra-etims function writes"
eq "settings, keys, items, receipts, credit notes, stock" "$(sql "select bool_and(has_table_privilege('service_role', t, 'select,insert') and has_table_privilege('service_role', t, 'update')) from unnest(array['kra_etims_settings','kra_etims_secrets','kra_etims_items','kra_etims_receipts','kra_etims_credit_notes','kra_etims_stock']) t")" "t"

echo "--- the add-on lapses: new sales stay home, queued ones still go"
sql "update kra_etims_receipts set status='queued', next_attempt_at=now() where transaction_id='$S4'" >/dev/null
addon '[]'
S5=$(id_of "$(sale 50 1)")
eq "a sale after the add-on lapsed is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S5'")" "0"
eq "a sale queued before still goes" "$(claim)" "sale:$S4"
addon '["kra_auto"]'

echo "--- disconnected: new sales are not queued"
sql "update kra_etims_settings set status='disconnected' where business_id='$B1'" >/dev/null
S3=$(id_of "$(sale 50 1)")
eq "sale after disconnecting is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S3'")" "0"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
