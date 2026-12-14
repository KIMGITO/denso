#!/bin/bash
# KRA eTIMS queue (20261231058): every sale made while connected is queued for KRA, a credit note on
# such a sale is queued too and waits for its sale to be signed, and the drain takes work in order.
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
claim(){ sql "select string_agg(kind||':'||id, ',' order by kind, id) from fn_kra_claim_batch(25)"; }
q(){ sql "select status from kra_etims_receipts where transaction_id='$1'"; }

echo "--- not connected: nothing is queued"
sql "delete from kra_etims_settings where business_id='$B1'" >/dev/null
S0=$(id_of "$(sale 50 1)")
eq "sale before connecting is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S0'")" "0"

echo "--- connected: every new sale is queued"
sql "insert into kra_etims_settings (business_id, environment, kra_pin, branch_id, device_serial, item_class_code, status, connected_at)
     values ('$B1', 'sandbox', 'P051234567X', '00', 'KRATEST01', '5020230100', 'connected', now() - interval '1 minute')" >/dev/null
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

echo "--- disconnected: new sales are not queued"
sql "update kra_etims_settings set status='disconnected' where business_id='$B1'" >/dev/null
S3=$(id_of "$(sale 50 1)")
eq "sale after disconnecting is not queued" "$(sql "select count(*) from kra_etims_receipts where transaction_id='$S3'")" "0"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
