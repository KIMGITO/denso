#!/bin/bash
# Paystack for a business without its own Daraja or Airtel keys (20261231038): who sends the prompt,
# the separate Paystack balance, the fee, and that the books always agree. Mocked Paystack answers.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/paystack_mpesa_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
CU=c2000000-0000-0000-0000-000000000000   # Bob
R=$$
item(){ echo "[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$1,\"unit_price\":50,\"discount_percentage\":0}]"; }
sale(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":0,\"final_total\":$1,\"payment_method\":\"$3\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"reference_id\":\"$2\"${4:+,\"payment_ref\":\"$4\"}}'::jsonb, '$(item $(( $1 / 50 )))'::jsonb)"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
bal(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
gl(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.system_key=acc_money_key('$1')"; }
METHODS=(Cash M-Pesa "Airtel Money" Card Bank Paystack)
mark(){ for m in "${METHODS[@]}"; do B0[$m]=$(bal "$m"); G0[$m]=$(gl "$m"); done; }
# moved <what> <Paystack> [M-Pesa] [Airtel Money] [Card] [Bank] [Cash]: every balance AND its books account
# moved by exactly this much since mark (others 0), and the books balance.
moved(){ local what=$1 ps=$2 mp=${3:-0} am=${4:-0} cd=${5:-0} bk=${6:-0} cs=${7:-0} m want; local -A W=([Paystack]=$ps [M-Pesa]=$mp [Airtel Money]=$am [Card]=$cd [Bank]=$bk [Cash]=$cs)
  for m in "${METHODS[@]}"; do want=$(sql "select ${W[$m]}::numeric(14,2)")
    eq "$what: $m balance ${W[$m]}" "$(sql "select ($(bal "$m") - ${B0[$m]})::numeric(14,2)")" "$want"
    eq "$what: $m books ${W[$m]}" "$(sql "select ($(gl "$m") - ${G0[$m]})::numeric(14,2)")" "$want"; done
  eq "$what: debits = credits" "$(sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'")" "t"; }
declare -A B0 G0
# mp <reference> <amount> [extra columns] [extra values]
mp(){ sql "insert into mpesa_transactions (business_id, provider, checkout_request_id, merchant_request_id, phone, amount, requested_by ${3:+,$3}) values ('$B1','paystack','$1','$1','254712345678',$2,'Carl' ${4:+,$4})"; }
am(){ sql "insert into airtel_transactions (business_id, provider, reference, phone, amount, requested_by ${3:+,$3}) values ('$B1','paystack','$1','254733123456',$2,'Carl' ${4:+,$4})"; }
cp(){ sql "insert into card_payments (business_id, purpose, channel, amount, reference, requested_by ${4:+,$4}) values ('$B1','$3','online',$2,'$1','Carl' ${5:+,$5})"; }
paid(){ sql "select settle_paystack_prompt('$1', true, $2, $3, '{}'::jsonb)" | grep -v WARNING; }
cpaid(){ sql "select settle_paystack_card('$1', true, $2, $3, 'P$1', 'visa', '4081', $4, null, '{}'::jsonb)" | grep -v WARNING; }
pay(){ sql "select $2 from payments where business_id='$B1' and coalesce(reference_id, reference_code)='$1'"; }
fees(){ sql "select count(*)||':'||coalesce(sum(amount),0) from expenses where business_id='$B1' and provider_fee and reference_id='paystack-fee-$1' and deleted_at is null"; }
order(){ sql "insert into online_orders (id, business_id, customer_name, customer_phone, fulfilment, subtotal, total, status) values ('$1','$B1','Web Wanja','0712345678','pickup',$2,$2,'pending_payment');
  insert into online_order_items (order_id, product_id, product_name, unit_price, quantity, line_total) values ('$1','$BR','Bread',50,$2/50,$2)"; }
sql "update products set stock = 10000 where id = '$BR'" >/dev/null

echo "--- who sends the prompt"
M='{Cash,M-Pesa,Airtel Money,Card,Bank}'
prov(){ sql "select coalesce(fn_prompt_provider('$B1','$1'),'nobody')"; }
web(){ sql "select website_accepts_$1((select website_slug from businesses where id='$B1'))"; }
sql "update businesses set website_slug = coalesce(website_slug,'main-t') where id='$B1'; delete from mpesa_payment_secrets where business_id='$B1'; delete from airtel_payment_secrets where business_id='$B1'; delete from card_payment_secrets where business_id='$B1'; delete from card_payment_settings where business_id='$B1'" >/dev/null
for pair in "M-Pesa:mpesa" "Airtel Money:airtel"; do m=${pair%%:*}; w=${pair##*:}
  expect(){ eq "$m, $1" "$(prov "$m")" "$2"; eq "$m on the website, $1" "$(web $w)" "$3"; }
  sql "update businesses set default_payment_methods='$M' where id='$B1'" >/dev/null
  expect "nothing connected" nobody f
  sql "insert into card_payment_secrets (business_id, secret_key) values ('$B1','sk_test_x'); insert into card_payment_settings (business_id) values ('$B1')" >/dev/null
  expect "only Paystack" paystack t
  sql "update card_payment_settings set prompts_enabled=false where business_id='$B1'" >/dev/null
  expect "Paystack prompts switched off" nobody f
  sql "update card_payment_settings set prompts_enabled=true where business_id='$B1'" >/dev/null
  if [ $w = mpesa ]; then sql "insert into mpesa_payment_secrets (business_id, consumer_key, consumer_secret, passkey, shortcode) values ('$B1',repeat('k',24),repeat('s',24),repeat('p',64),'174379')" >/dev/null
  else sql "insert into airtel_payment_secrets (business_id, client_id, client_secret, callback_token) values ('$B1','k','s','t'); insert into airtel_payment_settings (business_id, status) values ('$B1','connected') on conflict (business_id) do update set status='connected'" >/dev/null; fi
  expect "own keys and Paystack" own t
  sql "delete from card_payment_secrets where business_id='$B1'; delete from card_payment_settings where business_id='$B1'" >/dev/null
  expect "own keys only" own t
  sql "update businesses set default_payment_methods='{Cash}' where id='$B1'" >/dev/null
  expect "method switched off" nobody f
  sql "delete from mpesa_payment_secrets where business_id='$B1'; delete from airtel_payment_secrets where business_id='$B1'" >/dev/null
done
sql "update businesses set default_payment_methods='$M' where id='$B1'" >/dev/null
has "the app can't ask who sends" "$(as owner "select fn_prompt_provider('$B1','M-Pesa')")" "permission denied"

echo "--- walk-in M-Pesa prompt"
mark; mp KKA$R 1000 >/dev/null
eq "recorded" "$(paid KKA$R 1000 15)" "recorded"
moved "walk-in" 985
eq "the payment still says M-Pesa" "$(pay KKA$R "method||':'||amount||':'||collected_by")" "M-Pesa:1000.00:paystack"
eq "one fee" "$(fees KKA$R)" "1:15.00"
eq "the fee is a Payment fees expense from Paystack" "$(sql "select category||':'||payment_method from expenses where reference_id='paystack-fee-KKA$R'")" "Payment fees:Paystack"
eq "the same message again" "$(paid KKA$R 1000 15)" "duplicate"
eq "still one payment" "$(pay KKA$R "count(*)")" "1"
eq "still one fee" "$(fees KKA$R)" "1:15.00"
moved "after the repeat" 985

echo "--- customer pays a debt by prompt, then it is voided"
sql "update customers set debt_balance=600, wallet_balance=0 where id='$CU'" >/dev/null
mark; mp KKB$R 1000 customer_id "'$CU'" >/dev/null
eq "recorded" "$(paid KKB$R 1000 15)" "recorded"
eq "debt paid, rest in the wallet" "$(sql "select debt_balance||':'||wallet_balance from customers where id='$CU'")" "0.00:400.00"
moved "debt and wallet" 985
ok "voided" "$(as owner "select void_business_payment('$(pay KKB$R id)','test','Olive')")"
moved "voided, the fee stays" -15

echo "--- till prompt"
mark; mp KKC$R 100 for_till true >/dev/null
eq "waits for its sale" "$(paid KKC$R 100 1.5)" "till_queued"
S=$(id_of "$(sale 100 TXN-PA$R M-Pesa KKC$R)"); ok "sale saved with the code" "$S"
moved "till sale" 98.5
eq "the sale says M-Pesa" "$(sql "select payment_method||':'||paystack_amount from transactions where id='$S'")" "M-Pesa:100.00"
as owner "update transactions set paystack_amount = 5 where id='$S'" >/dev/null
eq "the app can't change where it counts" "$(sql "select paystack_amount from transactions where id='$S'")" "100.00"
has "nobody signed in removes a sale (20261231052)" "$(as owner "update transactions set deleted_at = now() where id='$S'")" "can't be changed"
ok "sale removed" "$(sql "update transactions set deleted_at = now() where id='$S'")"
eq "it is removed" "$(sql "select deleted_at is not null from transactions where id='$S'")" "t"
moved "sale removed, the fee stays" -1.5

echo "--- the code was typed before Paystack answered"
mark; mp KKD$R 100 for_till true >/dev/null
S=$(id_of "$(sale 100 TXN-PB$R M-Pesa KKD$R)"); ok "sale saved first" "$S"
moved "not proven yet" 0 100
eq "then paid" "$(paid KKD$R 100 1.5)" "till_queued"
moved "moved to Paystack" 98.5

echo "--- a sale only partly paid through Paystack"
mark; mp KKE$R 90 for_till true >/dev/null; paid KKE$R 90 0 >/dev/null
S=$(id_of "$(sale 300 TXN-PC$R M-Pesa SMS1$R)")
ok "its Paystack part is linked" "$(as owner "select allocate_till_payment((select id from mpesa_till_payments where trans_id='KKE$R'),'$S',90,'Olive')")"
moved "90 of 300" 90 210
ok "sent back to the queue" "$(as owner "select handle_till_payment((select id from mpesa_till_payments where trans_id='KKE$R'),'reopen',null,null,'Olive')")"
moved "unlinked again" 0 300

echo "--- a till payment no sale used"
eq "too early" "$(sql "select fn_paystack_till_sweep(30)")" "0"
mark; sql "update mpesa_till_payments set created_at = now() - interval '40 minutes', handled_at = null where trans_id='KKE$R'" >/dev/null
eq "recorded after 30 minutes" "$(sql "select fn_paystack_till_sweep(30)" | grep -v WARNING)" "1"
moved "walk-in" 90
ok "voided" "$(as owner "select void_business_payment('$(pay KKE$R id)','test','Olive')")"
sql "select fn_paystack_till_sweep(0)" >/dev/null; eq "a voided one is not recorded again" "$(pay KKE$R "count(*)")" "1"

echo "--- website order by prompt"
O1=$(sql "select gen_random_uuid()"); order $O1 100 >/dev/null; mark
mp KKF$R 100 online_order_id "'$O1'" >/dev/null
eq "paid" "$(paid KKF$R 100 1.5)" "paid"
moved "website order" 98.5
eq "one sale" "$(sql "select count(*) from transactions where reference_id='online-$O1'")" "1"
mark; mp KKG$R 100 online_order_id "'$O1'" >/dev/null
eq "a second payment for it is flagged" "$(paid KKG$R 100 1.5)" "flagged"
moved "and its money is recorded" 98.5
eq "as a payment to match" "$(pay KKG$R "status||':'||payment_type")" "Success:walk-in"
eq "repeat" "$(paid KKG$R 100 1.5)" "duplicate"
moved "once" 98.5

echo "--- Airtel Money through Paystack"
mark; am KKH$R 200 >/dev/null
eq "recorded" "$(paid KKH$R 200 3)" "recorded"
moved "Airtel walk-in" 197
eq "says Airtel Money" "$(pay KKH$R method)" "Airtel Money"
am KKI$R 100 for_till true >/dev/null; eq "till prompt held" "$(paid KKI$R 100 1.5)" "till_held"
S=$(id_of "$(sale 100 TXN-PD$R 'Airtel Money' KKI$R)"); ok "sale saved with it" "$S"
moved "Airtel till sale" 295.5
O2=$(sql "select gen_random_uuid()"); order $O2 100 >/dev/null; am KKJ$R 100 online_order_id "'$O2'" >/dev/null
eq "website order paid" "$(paid KKJ$R 100 1.5)" "paid"
moved "Airtel website order" 394

echo "--- cards through Paystack"
mark; cp KKK$R 2000 payment >/dev/null
eq "recorded" "$(cpaid KKK$R 2000 58 "'Card'")" "paid"
moved "card payment" 1942
eq "repeat" "$(cpaid KKK$R 2000 58 "'Card'")" "duplicate"
moved "card repeat" 1942
mark; cp KKL$R 100 sale >/dev/null; cpaid KKL$R 100 3 "'Card'" >/dev/null
S=$(id_of "$(sale 100 TXN-PE$R Card)")
ok "attached to its sale" "$(as cash "select attach_card_payment_to_sale((select id from card_payments where reference='KKL$R'),'$S')")"
moved "card sale" 97
mark; cp KKM$R 300 payment >/dev/null; cpaid KKM$R 300 4.5 "'M-Pesa'" >/dev/null
eq "a link paid by M-Pesa says M-Pesa" "$(pay KKM$R method)" "M-Pesa"
moved "link by M-Pesa" 295.5
O3=$(sql "select gen_random_uuid()"); order $O3 100 >/dev/null; mark
cp KKN$R 100 online_order online_order_id "'$O3'" >/dev/null
eq "website order by link" "$(cpaid KKN$R 100 1.5 "'Airtel Money'")" "paid"
eq "the sale and order say Airtel Money" "$(sql "select t.payment_method||':'||o.payment_method from online_orders o join transactions t on t.id=o.transaction_id where o.id='$O3'")" "Airtel Money:Airtel Money"
moved "link website order" 98.5

mark; cp KKW$R 100 sale >/dev/null; cpaid KKW$R 100 1.5 "'M-Pesa'" >/dev/null
has "a sale of another amount can't use it" "$(sale 150 TXN-PG$R M-Pesa KKW$R)" "is KSh 100.00"
S=$(id_of "$(sale 100 TXN-PH$R M-Pesa KKW$R)"); ok "till sale paid by link" "$S"
eq "linked by its code" "$(sql "select transaction_id='$S' from card_payments where reference='KKW$R'")" "t"
moved "till sale by link" 98.5
eq "shown as confirmed" "$(as cash "select sale_payment_status('$B1', array['$S']::uuid[])->'$S'->>'status'")" "confirmed"

echo "--- a sale paid by link, removed and saved again; a link no sale used"
mark; cp KLA$R 100 sale >/dev/null; cpaid KLA$R 100 1.5 "'M-Pesa'" >/dev/null
S=$(id_of "$(sale 100 TXN-LA$R M-Pesa KLA$R)"); sql "update transactions set deleted_at=now() where id='$S'" >/dev/null
eq "a removed sale frees the link" "$(sql "select transaction_id is null from card_payments where reference='KLA$R'")" "t"
moved "only the fee while it waits" -1.5
S=$(id_of "$(sale 100 TXN-LB$R M-Pesa KLA$R)"); ok "the same code pays the corrected sale" "$S"
moved "counted once" 98.5
cp KLB$R 100 sale >/dev/null; cpaid KLB$R 100 1.5 "'Airtel Money'" >/dev/null; cp KLC$R 200 sale >/dev/null; cpaid KLC$R 200 6 "'Card'" >/dev/null
eq "links wait 30 minutes for their sale" "$(sql "select fn_paystack_till_sweep(30)")" "0"
sql "update card_payments set paid_at=now()-interval '40 minutes', updated_at=now()-interval '40 minutes' where reference in ('KLB$R','KLC$R')" >/dev/null
eq "then both are walk-in payments" "$(sql "select fn_paystack_till_sweep(30)" | grep -v WARNING)" "2"
eq "with what they used" "$(pay KLB$R method):$(pay KLC$R method)" "Airtel Money:Card"
moved "recorded with their money" 391
eq "only once" "$(sql "select fn_paystack_till_sweep(0)" | grep -v WARNING)" "0"
has "a late sale can't count it again" "$(sale 100 TXN-LC$R 'Airtel Money' KLB$R)" "already recorded as a walk-in"
eq "and they are paid out" "$(sql "select record_paystack_payout('$B1','STL$R', current_date, array['KLB$R','KLC$R'])" | grep -v WARNING)" "292.50"

echo "--- the cashier typed the SMS code for a prompt"
mp KLD$R 850 for_till true >/dev/null; paid KLD$R 850 12 >/dev/null
S=$(id_of "$(sale 850 TXN-LD$R M-Pesa SMSCODE$R)"); ok "saved with the SMS code" "$S"; mark
sql "update mpesa_till_payments set created_at=now()-interval '40 minutes' where trans_id='KLD$R'; update transactions set created_at=now()-interval '41 minutes' where id='$S'" >/dev/null
eq "not recorded a second time" "$(sql "select fn_paystack_till_sweep(30)" | grep -v WARNING)" "0"
sql "select fn_paystack_till_sweep(30)" >/dev/null; moved "nothing moved" 0
eq "staff are told once" "$(sql "select count(*) > 0 and count(*) = count(distinct (user_id, role)) from notifications where title='Is this payment for a sale?' and message like '%KLD$R%'")" "t"
has "Unclaimed says which sale" "$(sql "select note from mpesa_till_payments where trans_id='KLD$R'")" "Looks like sale"
ok "staff link it" "$(as owner "select allocate_till_payment((select id from mpesa_till_payments where trans_id='KLD$R'),'$S',850,'Olive')")"
moved "the sale's money is Paystack's" 850 -850

echo "--- Paystack pays out"
payout(){ sql "select record_paystack_payout('$B1','$1', current_date, array[$2])" | grep -v WARNING; }
mark; mp KKQ$R 1000 >/dev/null; paid KKQ$R 1000 15 >/dev/null; cp KKR$R 2000 payment >/dev/null; cpaid KKR$R 2000 58 "'Card'" >/dev/null
mp KKS$R 500 >/dev/null
eq "two of ours, one unknown, one not paid yet" "$(payout ST1$R "'KKQ$R','KKR$R','OTHER$R','KKS$R'")" "2927.00"
moved "paid out to the bank" 0 0 0 0 2927
eq "one payout row" "$(sql "select amount||':'||paid_to||':'||payments_count from paystack_payouts where settlement_id='ST1$R'")" "2927.00:Bank:2"
eq "read again" "$(payout ST1$R "'KKQ$R','KKR$R','OTHER$R','KKS$R'")" "0"
eq "the same payment in another payout" "$(payout ST2$R "'KKQ$R'")" "0"
moved "once only" 0 0 0 0 2927
paid KKS$R 500 7.5 >/dev/null; eq "recorded later, added to its payout" "$(payout ST1$R "'KKQ$R','KKS$R'")" "492.50"
moved "the late one too" 0 0 0 0 3419.5
eq "one row still" "$(sql "select count(*)||':'||sum(amount) from paystack_payouts where settlement_id='ST1$R'")" "1:3419.50"
sql "insert into card_payments (business_id,purpose,channel,amount,amount_paid,reference,status) values ('$B1','payment','online',700,700,'OLD$R','success')" >/dev/null
eq "a card payment from before this change" "$(payout ST3$R "'OLD$R'")" "0"
B2=b2000000-0000-0000-0000-000000000000
sql "insert into mpesa_transactions (business_id, provider, checkout_request_id, merchant_request_id, phone, amount) values ('$B2','paystack','KKT$R','KKT$R','254712345678',300)" >/dev/null; paid KKT$R 300 4.5 >/dev/null
mp KKU$R 100 >/dev/null; paid KKU$R 100 1.5 >/dev/null
eq "two branches share an account: this one's" "$(payout ST4$R "'KKT$R','KKU$R'")" "98.50"
eq "and the other's" "$(sql "select record_paystack_payout('$B2','ST4$R', current_date, array['KKT$R','KKU$R'])")" "295.50"
sql "insert into card_payment_settings (business_id, payout_to) values ('$B1','M-Pesa') on conflict (business_id) do update set payout_to='M-Pesa'" >/dev/null
mark; mp KKV$R 100 >/dev/null; paid KKV$R 100 1.5 >/dev/null; payout ST5$R "'KKV$R'" >/dev/null
moved "paid out to M-Pesa" 0 98.5
has "staff can read payouts" "$(as owner "select count(*) from paystack_payouts where business_id='$B1'")" "4"
has "and not write them" "$(as owner "insert into paystack_payouts (business_id, settlement_id, amount, paid_to) values ('$B1','X',1,'Bank')")" "ERROR"
has "or record one" "$(as owner "select record_paystack_payout('$B1','X',current_date,array['Y'])")" "permission denied"
P0=$(gl Paystack)
K=$(as owner "select acc_rebuild_start('$B1')->'kinds'")
has "a books rebuild includes payouts" "$K" "paystack_payout"
for k in $(sed 's/[][",]/ /g' <<<"$K"); do as owner "select acc_rebuild_chunk('$B1','$k',0,100000)" >/dev/null; done
eq "rebuilt books say the same" "$(gl Paystack)" "$P0"

echo "--- nothing else changed"
mark; id_of "$(sale 100 TXN-PF$R Card)" >/dev/null; moved "another bank's card machine" 0 0 0 100
mark; sql "insert into mpesa_transactions (business_id, checkout_request_id, merchant_request_id, phone, amount) values ('$B1','D1$R','D1$R','254712345678',100)" >/dev/null
sql "select confirm_store_payment_request('D1$R',0,100,'SAF$R','{}'::jsonb)" >/dev/null; moved "a Daraja prompt" 0 100
has "a Daraja prompt can't be settled as Paystack" "$(sql "select settle_paystack_prompt('D1$R',true,100,1,'{}'::jsonb)")" "ERROR"
eq "unknown reference" "$(sql "select settle_paystack_prompt('NOPE$R',true,100,1,'{}'::jsonb)")" "unknown"

echo "--- not paid, and no fee given"
mark; mp KKO$R 100 >/dev/null
eq "failed" "$(sql "select settle_paystack_prompt('KKO$R',false,null,null,'{\"reason\":\"Request cancelled by user\"}'::jsonb)")" "failed"
moved "failed" 0; eq "no fee" "$(fees KKO$R)" "0:0"
mp KKP$R 100 >/dev/null; paid KKP$R 100 null >/dev/null; moved "no fee told" 100; eq "no fee row" "$(fees KKP$R)" "0:0"

echo "--- the fee can't be touched"
F=$(sql "select id from expenses where reference_id='paystack-fee-KKA$R'")
for s in "update expenses set amount=1 where id='$F'" "update expenses set payment_method='Cash' where id='$F'" "update expenses set category='x' where id='$F'" "update expenses set deleted_at=now() where id='$F'" "delete from expenses where id='$F'"; do
  has "refused: ${s:0:40}" "$(as owner "$s")" "Paystack's fee"; done
has "can't invent one" "$(as owner "insert into expenses (business_id, category, amount, staff_name, provider_fee) values ('$B1','x',1,'O',true)")" "Paystack's fee"
has "can't spend the Paystack balance" "$(as owner "insert into expenses (business_id, category, amount, staff_name, payment_method) values ('$B1','x',1,'O','Paystack')")" "until Paystack pays it out"
ok "an ordinary expense still works" "$(as owner "insert into expenses (business_id, category, amount, staff_name, payment_method) values ('$B1','Fuel',1,'O','Cash')")"
eq "no books errors" "$(sql "select count(*) from acc_post_errors where business_id='$B1'")" "0"
eq "reconciliation agrees for every balance touched here" "$(as owner "select count(*) from jsonb_array_elements(money_reconciliation('$B1')->'items') i where i->>'kind'='balance_differs' and i->>'method'='Paystack'")" "0"

echo "--- rebuilding the books changes nothing, and a company can still be deleted"
T=$(sql "select tenant_id from businesses where id='$B1'")
eq "purged with fees in it" "$(sql "begin; update tenants set archived_at=now(), purge_after=now()-interval '1 minute' where id='$T'; select (fn_purge_company('$T')->>'branches')::int > 0; rollback;" | grep -v WARNING)" "t"
echo; echo "PASS $PASS  FAIL $FAIL"; [ $FAIL = 0 ]
