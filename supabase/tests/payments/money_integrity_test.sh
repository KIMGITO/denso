#!/bin/bash
# Money integrity (20261224003): sales, M-Pesa proof, offline sync, refunds, reconciliation.
# Every check reads the database rows: money balances (money_assets), the books (acc_lines),
# stock, till payments, allocations and credit notes. Mocked Daraja bodies; no network.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/money_integrity_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00, cost 30.00
CU=c2000000-0000-0000-0000-000000000000
R=$$
item(){ echo "[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$1,\"unit_price\":50,\"discount_percentage\":0}]"; }
# sale <total> <reference> <method> [payment code] [timestamp]
# Recorded by a manager: many of these codes are typed before the money arrives, which a cashier
# can't do without approval since 20261231051 (that rule is tested in sales/code_proof_test.sh).
sale(){ as mgr "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":0,\"final_total\":$1,\"payment_method\":\"$3\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"$2\"${4:+,\"payment_ref\":\"$4\"}${5:+,\"timestamp\":\"$5\"}}'::jsonb, '$(item $(( $1 / 50 )))'::jsonb)"; }
c2b(){ sql "select record_till_payment('{\"TransID\":\"$1\",\"TransAmount\":\"$2\",\"BusinessShortCode\":\"600000\",\"BillRefNumber\":\"\",\"MSISDN\":\"2547110$R\",\"FirstName\":\"Jane\",\"LastName\":\"Wanjiku\",\"TransTime\":\"$(TZ=Africa/Nairobi date +%Y%m%d%H%M%S)\"}'::jsonb, '$B1')" | grep -v WARNING; }
mprompt(){ sql "insert into mpesa_transactions (business_id, checkout_request_id, merchant_request_id, phone, amount, requested_by, for_till, network_hint)
                values ('$B1', '$1', 'm-$1', '254712345678', $2, 'Carl', true, 'safaricom')" >/dev/null; }
mpaid(){ sql "select confirm_store_payment_request('$1', 0, $2, '$3', '{}'::jsonb)" | grep -v WARNING; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
bal(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
# The books' balance of a money account (Cash, M-Pesa, Bank ...).
gl(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key=acc_money_key('$1')"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
stock(){ sql "select stock from products where id='$BR'"; }
tp(){ sql "select id from mpesa_till_payments where trans_id='$1'"; }
st(){ sql "select status||':'||allocated from mpesa_till_payments where trans_id='$1'"; }
lines(){ sql "select jsonb_agg(jsonb_build_object('transactionItemId',id,'quantity',$2)) from transaction_items where transaction_id='$1'"; }
# refund <sale> <qty> <settlement> <method> [code] [clientRef]
refund(){ as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$1','settlement','$3','method','$4','reason','Returned','returnStock',true,'reference','${5}','clientRef','${6}','lines','$(lines $1 $2)'::jsonb))"; }
recon(){ as owner "select money_reconciliation('$B1')::text"; }
# How many reconciliation items match a condition on the item i (jsonb).
rk(){ as owner "select count(*) from jsonb_array_elements(money_reconciliation('$B1')->'items') i where $1"; }

# Other suites sell Bread too: start with plenty, so stock checks are exact.
sql "update products set stock = 10000 where id = '$BR'" >/dev/null
# Money balance and books move together for every account, from here to the end.
for m in Cash M-Pesa Bank Card; do eval "A0_${m//-/}=$(bal $m); G0_${m//-/}=$(gl $m)"; done
S0=$(stock)

echo "--- 1. online cash sale"
X1=$(id_of "$(sale 100 TXN-MI1$R Cash)")
ok "saved" "$X1"
eq "cash up 100" "$(sql "select $(bal Cash) - $A0_Cash")" "100.00"
eq "books: cash up 100" "$(sql "select $(gl Cash) - $G0_Cash")" "100.00"
eq "one books entry for the sale" "$(sql "select count(*) from acc_entries where source_type='sale' and source_id='$X1'")" "1"
eq "stock down 2" "$(sql "select $S0 - $(stock)")" "2.0"

echo "--- 2/4. online M-Pesa: C2B arrives first, the sale claims it by code"
M0=$(bal M-Pesa)
has "C2B queued" "$(c2b QA$R 150)" "queued"
X2=$(id_of "$(sale 150 TXN-MI2$R M-Pesa QA$R)")
eq "matched to the sale" "$(st QA$R)" "matched_sale:150.00"
eq "M-Pesa up once" "$(sql "select $(bal M-Pesa) - $M0")" "150.00"
eq "confirmed" "$(as cash "select sale_payment_status('$B1', array['$X2']::uuid[])->'$X2'->>'status'")" "confirmed"

echo "--- 5. payment made while the till was offline: the sale syncs BEFORE the C2B"
M0=$(bal M-Pesa)
X5=$(id_of "$(sale 100 TXN-MI5$R M-Pesa QB$R "$(date -d '-20 min' -Is)")")
ok "offline sale synced with its code" "$X5"
eq "awaiting confirmation" "$(as cash "select sale_payment_status('$B1', array['$X5']::uuid[])->'$X5'->>'status'")" "awaiting_confirmation"
eq "late C2B links itself to that sale" "$(c2b QB$R 100)" "matched_sale"
eq "one allocation, full amount" "$(sql "select count(*)||':'||sum(amount) from mpesa_till_allocations where sale_id='$X5' and reversed_at is null")" "1:100.00"
eq "now confirmed" "$(as cash "select sale_payment_status('$B1', array['$X5']::uuid[])->'$X5'->>'status'")" "confirmed"
eq "M-Pesa up once (the sale), not twice" "$(sql "select $(bal M-Pesa) - $M0")" "100.00"
eq "no payment row for the C2B" "$(sql "select count(*) from payments where reference_code='QB$R'")" "0"

echo "--- 5b. late C2B for less than the sale: linked, shortfall stays visible"
X5B=$(id_of "$(sale 200 TXN-MI5B$R M-Pesa QC$R "$(date -d '-20 min' -Is)")")
eq "linked for what arrived" "$(c2b QC$R 150)" "matched_sale"
eq "partly confirmed" "$(as cash "select sale_payment_status('$B1', array['$X5B']::uuid[])->'$X5B'->>'status'")" "partly_confirmed"
eq "reconciliation shows the 50 short" "$(rk "i->>'kind'='amount_short' and i->>'saleId'='$X5B' and (i->>'amount')::numeric=50")" "1"

echo "--- 5c. late C2B for more than the sale: the rest waits to be assigned"
X5C=$(id_of "$(sale 100 TXN-MI5C$R M-Pesa QD$R)")
eq "partly given" "$(c2b QD$R 130)" "partial"
eq "100 given, 30 left" "$(st QD$R)" "partial:100.00"

echo "--- 3/6. STK prompt; till goes offline right after sending; the money is not lost"
mprompt CK1-$R 100
eq "callback while the till is offline: queued" "$(mpaid CK1-$R 100 QE$R)" "till_queued"
eq "waits unclaimed" "$(st QE$R)" "unclaimed:0.00"
eq "shows in reconciliation as waiting" "$(rk "i->>'kind'='unassigned' and i->>'code'='QE$R'")" "1"
X6=$(id_of "$(sale 100 TXN-MI6$R M-Pesa QE$R)")
eq "back online: the sale claims it" "$(st QE$R)" "matched_sale:100.00"
eq "duplicate Safaricom till confirmation of the same money" "$(c2b QE$R 100)" "duplicate"

echo "--- 3b. code typed from the SMS before the prompt's real receipt"
mprompt CK2-$R 50
mpaid CK2-$R 50 QRY-CK2$R >/dev/null
X3B=$(id_of "$(sale 50 TXN-MI3B$R M-Pesa QF$R)")
eq "real receipt arrives" "$(mpaid CK2-$R 50 QF$R)" "receipt_added"
eq "prompt now proves the sale" "$(as cash "select sale_payment_status('$B1', array['$X3B']::uuid[])->'$X3B'->>'status'")" "confirmed"
eq "till confirmation of the same money: not a second payment" "$(c2b QF$R 50)" "duplicate_of_prompt"
eq "kept as ignored, with why" "$(sql "select status from mpesa_till_payments where trans_id='QF$R'")" "ignored"

echo "--- 7/8/9. sale saved but the reply was lost; sync retried three times"
M0=$(bal M-Pesa); C0=$(bal Cash); SB=$(stock)
X7=$(id_of "$(sale 100 TXN-MI7$R Cash)")
eq "retry 1 returns the same sale" "$(id_of "$(sale 100 TXN-MI7$R Cash)")" "$X7"
eq "retry 2 returns the same sale" "$(id_of "$(sale 100 TXN-MI7$R Cash)")" "$X7"
eq "one sale" "$(sql "select count(*) from transactions where reference_id='TXN-MI7$R'")" "1"
eq "cash up once" "$(sql "select $(bal Cash) - $C0")" "100.00"
eq "stock down once" "$(sql "select $SB - $(stock)")" "2.0"
eq "one books entry" "$(sql "select count(*) from acc_entries where source_type='sale' and source_id='$X7'")" "1"

echo "--- 10. duplicate Safaricom callbacks"
c2b QG$R 70 >/dev/null; M0=$(bal M-Pesa)
eq "second delivery ignored" "$(c2b QG$R 70)" "duplicate"
eq "third delivery ignored" "$(c2b QG$R 70)" "duplicate"
eq "one row" "$(sql "select count(*) from mpesa_till_payments where trans_id='QG$R'")" "1"
eq "no money moved" "$(bal M-Pesa)" "$M0"

echo "--- 18. money received, not linked to any sale"
eq "unassigned in reconciliation" "$(rk "i->>'kind'='unassigned' and i->>'code'='QG$R' and i->>'payer'='Jane Wanjiku' and (i->>'amount')::numeric=70")" "1"

echo "--- older rows: code on a sale but left unclaimed (before this fix)"
X8=$(id_of "$(sale 100 TXN-MI8$R M-Pesa QH$R)")
sql "insert into mpesa_till_payments (business_id, trans_id, trans_type, amount, msisdn, payer_name, trans_time)
     values ('$B1','QH$R','Pay Bill',100,'254700','Old Row',now())" >/dev/null
eq "left unclaimed" "$(st QH$R)" "unclaimed:0.00"
eq "reconciliation: code not linked" "$(rk "i->>'kind'='code_not_linked' and i->>'code'='QH$R'")" "1"
has "walk-in refused (would count it twice)" "$(as cash "select handle_till_payment('$(tp QH$R)', 'walk_in', null, null, 'Carl')")" "already counted this money"
has "customer payment refused" "$(as cash "select handle_till_payment('$(tp QH$R)', 'customer', '$CU', null, 'Carl')")" "already counted this money"
has "another sale refused" "$(as cash "select allocate_till_payment('$(tp QH$R)', '$X5B', 50, 'Carl')")" "was typed on sale TXN-MI8$R"
has "linking to its own sale works" "$(as cash "select allocate_till_payment('$(tp QH$R)', '$X8', 100, 'Carl')")" "matched_sale"

echo "--- 16/17. assigning waiting money, and splitting it"
X16A=$(id_of "$(sale 50 TXN-MI16A$R M-Pesa QI1$R)"); X16B=$(id_of "$(sale 100 TXN-MI16B$R M-Pesa QI2$R)")
c2b QJ$R 120 >/dev/null; M0=$(bal M-Pesa)
has "part to one sale" "$(as cash "select allocate_till_payment('$(tp QJ$R)', '$X16B', 100, 'Carl')")" "\"left\": 20.00"
eq "partial" "$(st QJ$R)" "partial:100.00"
has "rest over a sale's balance refused" "$(as cash "select allocate_till_payment('$(tp QJ$R)', '$X16A', 30, 'Carl')")" "Only KSh 20.00"
has "rest to another sale" "$(as cash "select allocate_till_payment('$(tp QJ$R)', '$X16A', 20, 'Carl')")" "matched_sale"
eq "allocations move no money" "$(bal M-Pesa)" "$M0"
eq "history of both allocations" "$(sql "select count(*) from mpesa_till_payment_events where trans_id='QJ$R' and action='allocated'")" "2"

echo "--- 11. partial refund (cash), stock back"
C0=$(bal Cash); SB=$(stock)
X11=$(id_of "$(sale 150 TXN-MI11$R Cash)")
C1=$(bal Cash); SB1=$(stock)
CN1=$(id_of "$(refund $X11 1 refund Cash '' cr-$R-1)")
ok "partial refund" "$CN1"
eq "completed at once (cash at the counter)" "$(sql "select refund_status from credit_notes where id='$CN1'")" "completed"
eq "cash down 50" "$(sql "select $C1 - $(bal Cash)")" "50.00"
eq "books: cash down 50" "$(sql "select count(*) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$CN1' and l.credit=50 and l.account_id=acc_account('$B1','cash')")" "1"
eq "stock back 1" "$(sql "select $(stock) - $SB1")" "1.0"
eq "sale partly refunded" "$(as owner "select sale_refund_lines('$X11')->>'refundState'")" "partly_refunded"
eq "net sale left (150 - 50)" "$(as owner "select (sale_refund_lines('$X11')->>'moneyBackLeft')")" "100.00"

echo "--- 15. the same refund request twice, and over-refunds"
eq "same clientRef returns the same refund" "$(id_of "$(refund $X11 1 refund Cash '' cr-$R-1)")" "$CN1"
eq "one credit note" "$(sql "select count(*) from credit_notes where transaction_id='$X11'")" "1"
eq "cash moved once" "$(sql "select $C1 - $(bal Cash)")" "50.00"
has "more than was sold refused" "$(refund $X11 3 refund Cash '' cr-$R-x)" "left to refund"

echo "--- 12. full refund of the rest"
CN2=$(id_of "$(refund $X11 2 refund Cash '' cr-$R-2)")
ok "rest refunded" "$CN2"
eq "sale refunded" "$(as owner "select sale_refund_lines('$X11')->>'refundState'")" "refunded"
eq "cash back where it started" "$(bal Cash)" "$C0"
eq "stock back where it started" "$(stock)" "$SB"
has "nothing left to refund" "$(refund $X11 1 refund Cash '' cr-$R-3)" "left to refund"

echo "--- 13/14. M-Pesa sale refunded later from the bank; a failed attempt in between"
X13=$(id_of "$(sale 100 TXN-MI13$R M-Pesa QK$R)")
M1=$(bal M-Pesa); BK1=$(bal Bank)
CN3=$(id_of "$(refund $X13 2 refund M-Pesa '' cr-$R-4)")
eq "no code yet: owed, not paid" "$(sql "select refund_status||':'||refund_due from credit_notes where id='$CN3'")" "pending:true"
eq "no money moved yet" "$(sql "select $(bal M-Pesa) - $M1")" "0.00"
eq "books: owed to the customer" "$(sql "select sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$CN3' and e.source_type='credit_note' and l.account_id=acc_refunds_due('$B1')")" "100.00"
eq "shows as owed in reconciliation" "$(rk "i->>'kind'='refund_owed' and i->>'creditNoteId'='$CN3'")" "1"
has "failure needs a reason" "$(as owner "select fail_refund('$CN3', '')")" "Say what went wrong"
ok "payout failed" "$(as owner "select fail_refund('$CN3', 'Number not registered')")"
eq "failed, still no money moved" "$(sql "select refund_status from credit_notes where id='$CN3'")::$(sql "select $(bal M-Pesa) - $M1")" "failed::0.00"
eq "reconciliation: failed refund" "$(rk "i->>'kind'='refund_failed' and i->>'creditNoteId'='$CN3'")" "1"
has "non-cash payout needs its code" "$(as owner "select complete_refund('$CN3', 'Bank', '', null)")" "Enter the code"
has "paid from the bank" "$(as owner "select complete_refund('$CN3', 'Bank', 'BNK-REF-$R', 'Paid by transfer')")" "\"status\": \"completed\""
eq "bank down 100" "$(sql "select $BK1 - $(bal Bank)")" "100.00"
eq "M-Pesa untouched" "$(sql "select $(bal M-Pesa) - $M1")" "0.00"
eq "books: payout entry clears what is owed" "$(sql "select count(*) from acc_entries where source_type='refund_payout' and source_id='$CN3'")" "1"
eq "owed account back to zero for it" "$(sql "select sum(l.debit-l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$CN3' and l.account_id=acc_refunds_due('$B1')")" "0.00"
has "paying it again with the same code: no second payout" "$(as owner "select complete_refund('$CN3', 'Bank', 'BNK-REF-$R', null)")" "\"already\": true"
has "paying it again with another code refused" "$(as owner "select complete_refund('$CN3', 'Bank', 'OTHER-$R', null)")" "already paid"
eq "bank moved once" "$(sql "select $BK1 - $(bal Bank)")" "100.00"
has "a paid refund can't be edited" "$(sql "update credit_notes set refund_method='Cash' where id='$CN3'")" "can't be changed"
has "a refund code is used once" "$(refund $X2 1 refund M-Pesa BNK-REF-$R cr-$R-5)" "already on another refund"

echo "--- 13b. refund through another account at once (code known)"
X13B=$(id_of "$(sale 100 TXN-MI13B$R M-Pesa QL$R)"); C1=$(bal Cash); M1=$(bal M-Pesa)
CN4=$(id_of "$(refund $X13B 2 refund Cash '' cr-$R-6)")
eq "M-Pesa sale refunded in cash: completed" "$(sql "select refund_status||':'||refund_method from credit_notes where id='$CN4'")" "completed:Cash"
eq "cash down 100, M-Pesa unchanged" "$(sql "select ($C1 - $(bal Cash))||':'||($(bal M-Pesa) - $M1)")" "100.00:0.00"

echo "--- credit sales: unpaid money never goes back as cash"
CU=$(sql "insert into customers (business_id, name, phone) values ('$B1', 'Fresh $R', '07$R') returning id" | head -1)
CS=$(as cash "select process_customer_transaction('$B1','$CU','Bob','$EMP','Carl',100,0,0,100,0,'Credit','$(date -Is)',null,false,0,null,'CR-MI$R','$(item 2)'::jsonb)")
has "cash refund of an unpaid sale refused" "$(refund $CS 1 refund Cash '' cr-$R-7)" "Only 0.00 of this sale was paid"
has "wallet refund of an unpaid sale refused" "$(refund $CS 1 wallet Cash '' cr-$R-8)" "Only 0.00 of this sale was paid"
ok "taken off the debt instead" "$(refund $CS 1 debt Cash '' cr-$R-9)"
as cash "select process_debt_payment('$B1','$CU',50,'Cash','Carl',null,'dp-MI$R')" >/dev/null
has "after 50 was paid: 50 back is allowed" "$(refund $CS 1 refund Cash '' cr-$R-10)" "-"

echo "--- 19. offline sale refused by the server: visible, then resolved"
has "device reports it" "$(as cash "select report_sale_sync_issue('$B1', 'TXN-MI19$R', '{\"finalTotal\":100,\"paymentMethod\":\"M-Pesa\",\"paymentRef\":\"qz$R\"}'::jsonb, 'The M-Pesa payment QZ$R is KSh 50.00, but this sale is KSh 100.00.')")" "open"
has "reported again: one row, attempts counted" "$(as cash "select report_sale_sync_issue('$B1', 'TXN-MI19$R', '{\"finalTotal\":100}'::jsonb, 'same')")" "open"
eq "attempts" "$(sql "select attempts from sale_sync_issues where reference_id='TXN-MI19$R'")" "2"
eq "reconciliation lists it" "$(rk "i->>'kind'='sync_refused' and i->>'ref'='TXN-MI19$R'")" "1"
sale 100 TXN-MI19$R Cash >/dev/null
eq "the sale arriving closes it" "$(sql "select status from sale_sync_issues where reference_id='TXN-MI19$R'")" "synced"
as cash "select report_sale_sync_issue('$B1', 'TXN-MI19B$R', '{\"finalTotal\":60}'::jsonb, 'refused')" >/dev/null
has "dropping needs a reason" "$(as cash "select discard_sale_sync_issue('$B1', 'TXN-MI19B$R', '')")" "Say why"
ok "dropped with a reason" "$(as cash "select discard_sale_sync_issue('$B1', 'TXN-MI19B$R', 'Customer took the goods back')")"
eq "kept as discarded, with who" "$(sql "select status||':'||(resolved_by is not null) from sale_sync_issues where reference_id='TXN-MI19B$R'")" "discarded:true"
has "a saved sale can't be dropped" "$(as cash "select discard_sale_sync_issue('$B1', 'TXN-MI7$R', 'x')")" "already saved"
eq "riders can't read the issues" "$(as rider "select count(*) from sale_sync_issues")" "0"

echo "--- removing a sale reverses money, stock and books together"
M0=$(bal M-Pesa); SB=$(stock)
XV=$(id_of "$(sale 100 TXN-MIV$R M-Pesa QV$R)")
c2b QV$R 100 >/dev/null
has "nobody signed in removes a sale (20261231052)" "$(as owner "update transactions set deleted_at=now() where id='$XV'")" "can't be changed"
# The server can still remove one; what that reverses is checked here.
ok "removed" "$(sql "update transactions set deleted_at=now(), last_modified_by='Olive' where id='$XV'")"
eq "M-Pesa back where it was" "$(bal M-Pesa)" "$M0"
eq "stock back where it was" "$(stock)" "$SB"
eq "no live books entry" "$(sql "select count(*) from acc_entries where source_type='sale' and source_id='$XV' and reversed_at is null")" "0"
eq "its till payment goes back to waiting" "$(st QV$R)" "unclaimed:0.00"
has "can't come back" "$(sql "update transactions set deleted_at=null where id='$XV'")" "can't come back"
has "a refunded sale can't be removed" "$(sql "update transactions set deleted_at=now() where id='$X13'")" "has refunds"
has "a credit sale can't be removed" "$(sql "update transactions set deleted_at=now() where id='$CS'")" "credit sale"

echo "--- 20. money balances and books agree after everything above"
for m in Cash M-Pesa Bank Card; do
  k=${m//-/}; a0=A0_$k; g0=G0_$k
  eq "$m: money balance moved as much as the books" "$(sql "select ($(bal $m) - ${!a0}) = ($(gl $m) - ${!g0})")" "t"
done
eq "debits = credits" "$(balanced)" "t"
eq "no books errors" "$(sql "select count(*) from acc_post_errors where business_id='$B1'")" "0"
has "reconciliation is read-only and answers" "$(recon)" "\"tillFeed\": true"
has "a rider can't run it" "$(as rider "select money_reconciliation('$B1')")" "ERROR"

echo "PASS $PASS  FAIL $FAIL"
[ "$FAIL" -eq 0 ]
