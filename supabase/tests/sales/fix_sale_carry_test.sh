#!/bin/bash
# Fixing a sale in the till (20261231057): the money already paid carries into the fixed sale, the
# customer pays only the difference, and balances and books move by what really moved.
#   C=supabase_db_isms-seedtest DB=fixsale_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=fixsale_test bash supabase/tests/sales/fix_sale_carry_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
R=$$
# sale <method> <total> <qty> [code] [credit note it fixes]
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$2,\"discount\":0,\"tax\":0,\"final_total\":$2,\"payment_method\":\"$1\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"${4:+,\"payment_ref\":\"$4\"}${5:+,\"fixes_credit_note_id\":\"$5\"}}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$3,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)"; }
# take <sale> <method> : take the whole sale back, held for the fixed one
take(){ as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$1','settlement','refund','method','$2','reason','Sale corrected (redone in the till)','returnStock',true,'holdForFix',true,'lines',(select jsonb_agg(jsonb_build_object('transactionItemId',id,'quantity',quantity)) from transaction_items where transaction_id='$1')))" | tail -1; }
money(){ sql "select coalesce(sum(balance),0) from money_assets where business_id='$B1' and method='$1'"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
d(){ python3 -c "print(f'{$1-$2:.2f}')"; }
till(){ sql "insert into mpesa_till_payments (business_id, trans_id, amount, status, trans_time) values ('$B1', '$1', $2, 'unclaimed', now())" >/dev/null; }
status(){ as owner "select sale_payment_status('$B1', array['$1']::uuid[])->'$1'->>'status'" | tail -1; }
agree(){ eq "$1: screen balances agree with the books" "$(as owner "select count(*) from jsonb_array_elements(money_reconciliation('$B1')->'items') x where x->>'kind' in ('balance_differs','books_error')" | tail -1)" "$BAD0"; }
BAD0=$(as owner "select count(*) from jsonb_array_elements(money_reconciliation('$B1')->'items') x where x->>'kind' in ('balance_differs','books_error')" | tail -1)

echo "--- 100 by M-Pesa, fixed to 150: only 50 more is paid"
M0=$(money M-Pesa); till "FA${R}ONE" 100
S1=$(id_of "$(sale M-Pesa 100 2 "FA${R}ONE")"); CN=$(id_of "$(take "$S1" M-Pesa)")
eq "taken back: no money has moved" "$(d "$(money M-Pesa)" "$M0")" "100.00"
eq "refund is owed until the fixed sale is saved" "$(sql "select refund_status||','||held_for_fix from credit_notes where id='$CN'")" "pending,true"
has "a code is still needed for the rest" "$(sale M-Pesa 150 3 '' "$CN")" "Record the money first"
till "FA${R}SML" 40
has "a payment smaller than the rest is refused" "$(sale M-Pesa 150 3 "FA${R}SML" "$CN")" "this sale is KSh 50.00"
has "not on credit" "$(as cash "insert into transactions (business_id,total,final_total,amount_paid,payment_method,staff_name,fixes_credit_note_id) values ('$B1',150,150,0,'Credit_Debt','Carl','$CN')")" "not credit"
till "FA${R}TWO" 50
T=$(sale M-Pesa 150 3 "FA${R}TWO" "$CN"); S2=$(id_of "$T"); ok "fixed sale saved with a 50 payment" "$T"
eq "M-Pesa holds 150 in all" "$(d "$(money M-Pesa)" "$M0")" "150.00"
eq "refund used up" "$(sql "select refund_status||','||refund_method from credit_notes where id='$CN'")" "completed,M-Pesa"
eq "carried amount kept on the sale" "$(sql "select carried_amount from transactions where id='$S2'")" "100.00"
eq "the 50 payment is fully used" "$(sql "select status||','||allocated from mpesa_till_payments where trans_id='FA${R}TWO'")" "matched_sale,50.00"
eq "shown as confirmed" "$(status "$S2")" "confirmed"
agree "more paid"
has "the same money can't pay a second sale" "$(sale Cash 150 3 '' "$CN")" "already given back"
has "can't be removed" "$(sql "update transactions set deleted_at=now() where id='$S2'")" "Refund it instead"
has "carried amount can't be changed" "$(sql "update transactions set carried_amount=1 where id='$S2'")" "can't be changed"

echo "--- the rest has not arrived: a manager approves only what is still to pay (20261231051)"
till "FE${R}ONE" 100
S1=$(id_of "$(sale M-Pesa 100 2 "FE${R}ONE")"); CN=$(id_of "$(take "$S1" M-Pesa)")
sql "insert into mpesa_till_payments (business_id, trans_id, amount, status, trans_time, trans_type) values ('$B1', 'FE${R}FEED', 5, 'unclaimed', now(), 'Customer Merchant Payment')" >/dev/null
has "an unproven code is refused" "$(sale M-Pesa 150 3 "FE${R}NEW" "$CN")" "Ask a manager"
AP=$(id_of "$(as cash "select request_sale_code_approval('$B1','M-Pesa','FE${R}NEW',50)")")
ok "manager approves 50" "$(as owner "select decide_sale_code_approval('$AP', true)")"
T=$(sale M-Pesa 150 3 "FE${R}NEW" "$CN"); ok "saved with the approval of 50" "$T"
eq "marked approved" "$(sql "select code_proof from transactions where id='$(id_of "$T")'")" "approved"
agree "approved rest"

echo "--- Airtel money Paystack collected shows as confirmed"
AT=$(sql "insert into transactions (business_id,total,final_total,amount_paid,payment_method,staff_name) values ('$B1',100,100,100,'Airtel Money','Carl') returning id" | head -1)
eq "not yet" "$(status "$AT")" "awaiting_confirmation"
sql "set session_replication_role=replica; update transactions set paystack_amount=100 where id='$AT'" >/dev/null
eq "confirmed" "$(status "$AT")" "confirmed"
sql "set session_replication_role=replica; delete from transactions where id='$AT'" >/dev/null

echo "--- rest in cash"
M0=$(money M-Pesa); C0=$(money Cash); till "FB${R}ONE" 100
S1=$(id_of "$(sale M-Pesa 100 2 "FB${R}ONE")"); CN=$(id_of "$(take "$S1" M-Pesa)")
ok "saved" "$(sale Cash 150 3 '' "$CN")"
eq "M-Pesa keeps 100" "$(d "$(money M-Pesa)" "$M0")" "100.00"
eq "Cash up 50" "$(d "$(money Cash)" "$C0")" "50.00"
agree "rest in cash"

echo "--- same total: nothing more to pay, no code"
M0=$(money M-Pesa); till "FC${R}ONE" 100
S1=$(id_of "$(sale M-Pesa 100 2 "FC${R}ONE")"); CN=$(id_of "$(take "$S1" M-Pesa)")
T=$(sale M-Pesa 100 2 '' "$CN"); ok "saved without a code" "$T"
eq "M-Pesa holds 100" "$(d "$(money M-Pesa)" "$M0")" "100.00"
eq "shown as confirmed" "$(status "$(id_of "$T")")" "confirmed"
eq "nothing to prove, no mark" "$(sql "select coalesce(code_proof,'none') from transactions where id='$(id_of "$T")'")" "none"

echo "--- smaller total: change in cash"
M0=$(money M-Pesa); C0=$(money Cash); till "FD${R}ONE" 100
S1=$(id_of "$(sale M-Pesa 100 2 "FD${R}ONE")"); CN=$(id_of "$(take "$S1" M-Pesa)")
has "only as cash" "$(sale M-Pesa 50 1 '' "$CN")" "difference back in cash"
ok "saved" "$(sale Cash 50 1 '' "$CN")"
eq "M-Pesa keeps 100" "$(d "$(money M-Pesa)" "$M0")" "100.00"
eq "Cash down 50" "$(d "$(money Cash)" "$C0")" "-50.00"
agree "smaller total"

echo "--- cash sale taken back, then given up: the refund is paid from Reconcile"
C0=$(money Cash); S1=$(id_of "$(sale Cash 100 2)"); CN=$(id_of "$(take "$S1" Cash)")
eq "cash not paid out yet" "$(d "$(money Cash)" "$C0")" "100.00"
ok "paid out" "$(as owner "select complete_refund('$CN','Cash',null,null)")"
eq "cash back to where it was" "$(d "$(money Cash)" "$C0")" "0.00"
has "an ordinary owed refund can't pay a sale" "$(S=$(id_of "$(sale Cash 100 2)"); N=$(id_of "$(as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$S','settlement','refund','method','M-Pesa','reason','x','returnStock',false,'lines',(select jsonb_agg(jsonb_build_object('transactionItemId',id,'quantity',quantity)) from transaction_items where transaction_id='$S')))" | tail -1)"); sale Cash 100 2 '' "$N")" "was not found"

echo "--- every books entry balances"
eq "debits = credits" "$(sql "select coalesce(sum(debit-credit),0) from acc_lines")" "0.00"

echo "--- saved card: unlink, link again"
TN=$(sql "select tenant_id from businesses where id='$B1'")
sql "insert into platform_saved_cards (tenant_id, authorization_code, email, brand, last4, exp_month, exp_year) values ('$TN','AUTH_x','o@example.com','visa','4242',12,2099)" >/dev/null
sql "update tenant_subscriptions set auto_renew=true where tenant_id='$TN'" >/dev/null
sub(){ as owner "select my_subscription('$TN')->$1" | tail -1; }
has "a cashier can't remove it" "$(as cash "select owner_unlink_card('$TN')")" "ERROR"
ok "owner removes the card" "$(as owner "select owner_unlink_card('$TN')")"
eq "auto-renew is off" "$(sub "'auto_renew'")" "false"
eq "offered to link again" "$(sub "'previous_card'->>'last4'")" "4242"
ok "linked again" "$(as owner "select owner_relink_card('$TN')")"
eq "auto-renew is on" "$(sub "'auto_renew'")" "true"
eq "card is back" "$(sub "'card'->>'last4'")" "4242"
sql "update platform_saved_cards set removed_at=now() - interval '31 days', relinkable=true where tenant_id='$TN'" >/dev/null
has "not after 30 days" "$(as owner "select owner_relink_card('$TN')")" "can't be linked again"

echo; echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
