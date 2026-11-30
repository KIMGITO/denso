#!/bin/bash
# Till prompts (20261219002): M-Pesa / Airtel Money prompts sent from POS before the sale is
# saved, with mocked provider results. Checks no money is recorded twice, books balance, and
# money is never lost when the sale is cancelled or removed.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/till_prompt_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
R=$$
item(){ echo "[{\"product_id\":\"$BR\",\"product_name\":\"x\",\"quantity\":$1,\"unit_price\":50,\"discount_percentage\":0}]"; }
# sale <total> <receipt no> <method> <payment code>
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":0,\"final_total\":$1,\"payment_method\":\"$3\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"$2\",\"payment_ref\":\"$4\"}'::jsonb, '$(item $(( $1 / 50 )))'::jsonb)"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
cash(){ sql "select coalesce(sum(balance),0) from money_assets where business_id='$B1'"; }
pays(){ sql "select count(*) from payments where business_id='$B1'"; }
books(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines l join acc_entries e on e.id=l.entry_id where e.business_id='$B1'"; }
# What mpesa-payments does for a till prompt (for_till, Safaricom number).
mprompt(){ sql "insert into mpesa_transactions (business_id, checkout_request_id, merchant_request_id, phone, amount, requested_by, for_till, network_hint)
                values ('$B1', '$1', 'm-$1', '254712345678', $2, 'Carl', true, 'safaricom')" >/dev/null; }
mpaid(){ sql "select confirm_store_payment_request('$1', 0, $2, '$3', '{}'::jsonb)"; }
# What airtel-payments does for a till prompt.
aprompt(){ sql "insert into airtel_transactions (business_id, reference, phone, amount, requested_by, for_till, network_hint)
                values ('$B1', '$1', '254733123456', $2, 'Carl', true, 'airtel')" >/dev/null; }
apaid(){ sql "select confirm_airtel_payment('$1', true, '$2', 'TS', 'ok', '{}'::jsonb)"; }
afailed(){ sql "select confirm_airtel_payment('$1', false, null, 'TF', 'cancelled', '{}'::jsonb)"; }

M0=$(cash); P0=$(pays)

echo "--- M-Pesa till prompt: paid money waits in the till queue, the sale claims it"
mprompt CKT1-$R 100
eq "paid prompt queued, not recorded" "$(mpaid CKT1-$R 100 TPM1$R)" "till_queued"
eq "in the till queue, unclaimed" "$(sql "select status||':'||amount from mpesa_till_payments where trans_id='TPM1$R'")" "unclaimed:100.00"
eq "no payment row" "$(pays)" "$P0"
eq "money balance unchanged" "$(cash)" "$M0"
eq "duplicate callback ignored" "$(mpaid CKT1-$R 100 TPM1$R)" "duplicate"
S1=$(id_of "$(sale 100 TXN-T1$R M-Pesa TPM1$R)")
ok "sale saved with the prompt's code" "$S1"
eq "queue row matched to the sale" "$(sql "select status||':'||(sale_id='$S1') from mpesa_till_payments where trans_id='TPM1$R'")" "matched_sale:true"
eq "money up by the sale only" "$(sql "select $(cash) - $M0")" "100.00"
has "code can't pay a second sale" "$(sale 100 TXN-T2$R M-Pesa TPM1$R)" "already paid another sale"

echo "--- M-Pesa: stand-in receipt from the status query waits for the real code"
mprompt CKT2-$R 50
eq "query says paid" "$(mpaid CKT2-$R 50 QRY-CKT2$R)" "till_queued"
eq "nothing queued under QRY-" "$(sql "select count(*) from mpesa_till_payments where trans_id='QRY-CKT2$R'")" "0"
eq "real receipt arrives late" "$(mpaid CKT2-$R 50 TPM2$R)" "receipt_added"
eq "queued with the real code" "$(sql "select status from mpesa_till_payments where trans_id='TPM2$R'")" "unclaimed"

echo "--- M-Pesa: code typed from the SMS before the late real code arrives"
mprompt CKT4-$R 50
mpaid CKT4-$R 50 QRY-CKT4$R >/dev/null
S6=$(id_of "$(sale 50 TXN-T6$R M-Pesa TPM4$R)")
ok "sale saved with the typed code" "$S6"
eq "real receipt arrives late" "$(mpaid CKT4-$R 50 TPM4$R)" "receipt_added"
eq "not queued again (the sale has it)" "$(sql "select count(*) from mpesa_till_payments where trans_id='TPM4$R'")" "0"

echo "--- M-Pesa: till confirmation already queued the same payment"
mprompt CKT3-$R 50
sql "insert into mpesa_till_payments (business_id, trans_id, amount, msisdn) values ('$B1', 'TPM3$R', 50, '254712345678')" >/dev/null
eq "prompt paid" "$(mpaid CKT3-$R 50 TPM3$R)" "till_queued"
eq "one queue row for one payment" "$(sql "select count(*) from mpesa_till_payments where trans_id='TPM3$R'")" "1"

M1=$(cash); P1=$(pays)
echo "--- Airtel till prompt: held for the sale, the sale claims it"
aprompt KKA1$R 100
eq "paid prompt held" "$(apaid KKA1$R AM1$R)" "till_held"
eq "no payment row" "$(pays)" "$P1"
eq "money balance unchanged" "$(cash)" "$M1"
eq "duplicate callback ignored" "$(apaid KKA1$R AM1$R)" "duplicate"
has "wrong amount refused" "$(sale 150 TXN-A0$R 'Airtel Money' AM1$R)" "is KSh 100.00, but this sale is KSh 150.00"
S2=$(id_of "$(sale 100 TXN-A1$R 'Airtel Money' AM1$R)")
ok "sale saved with the Airtel code" "$S2"
eq "prompt linked to the sale" "$(sql "select sale_id='$S2' from airtel_transactions where reference='KKA1$R'")" "t"
eq "money up by the sale only" "$(sql "select $(cash) - $M1")" "100.00"
eq "one sale, no payment row" "$(pays)" "$P1"
eq "sweep leaves a claimed prompt" "$(sql "update airtel_transactions set paid_at = now() - interval '2 hours' where reference='KKA1$R'; select fn_airtel_till_sweep(30)")" "0"

echo "--- Airtel: failed prompt"
aprompt KKA2$R 50
eq "customer cancels" "$(afailed KKA2$R)" "failed"
eq "still failed after a late success-less retry" "$(afailed KKA2$R)" "duplicate"

echo "--- Airtel: sale cancelled, money still recorded after 30 minutes"
M2=$(cash); P2=$(pays)
aprompt KKA3$R 50
eq "paid" "$(apaid KKA3$R AM3$R)" "till_held"
eq "not swept before 30 minutes" "$(sql "select fn_airtel_till_sweep(30)")" "0"
sql "update airtel_transactions set paid_at = now() - interval '31 minutes' where reference='KKA3$R'" >/dev/null
eq "swept" "$(sql "select fn_airtel_till_sweep(30)" | tail -1)" "1"
eq "recorded as a walk-in payment" "$(pays)" "$((P2+1))"
eq "money up by 50" "$(sql "select $(cash) - $M2")" "50.00"
has "code can't then pay a sale" "$(sale 50 TXN-A3$R 'Airtel Money' AM3$R)" "already used"

echo "--- Airtel: sale removed frees the payment again"
aprompt KKA4$R 50
apaid KKA4$R AM4$R >/dev/null
S4=$(id_of "$(sale 50 TXN-A4$R 'Airtel Money' AM4$R)")
sql "update transactions set deleted_at = now() where id='$S4'" >/dev/null
eq "unlinked from the removed sale" "$(sql "select coalesce(sale_id::text,'none')||':'||(till_released_at is not null) from airtel_transactions where reference='KKA4$R'")" "none:true"
S5=$(id_of "$(sale 50 TXN-A5$R 'Airtel Money' AM4$R)")
ok "sale recorded again with the same code" "$S5"

eq "books balance" "$(books)" "t"
echo "PASS=$PASS FAIL=$FAIL"
