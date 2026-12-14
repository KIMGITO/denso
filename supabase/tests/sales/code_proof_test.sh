#!/bin/bash
# Proof of a mobile money sale (20261231051): a typed code counts only if the money arrived, a
# manager approved it, a manager typed it, or the till was offline. A shop whose provider sends no
# confirmations keeps typed codes, marked unverifiable.
#   DB=salelock_test C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   DB=salelock_test C=supabase_db_isms-seedtest bash supabase/tests/sales/code_proof_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; B2=b2000000-0000-0000-0000-000000000000
EMP=e2000000-0000-0000-0000-000000000000; BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
MGR_EMP=e1000000-0000-0000-0000-000000000000
R=$$
item(){ echo "{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$1,\"unit_price\":50,\"discount_percentage\":0}"; }
# sale <who> <final> <code> [extra json, leading comma] [method]
sale(){ local n; n=$(($2/50)); as $1 "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$2,\"discount\":0,\"tax\":0,\"final_total\":$2,\"payment_method\":\"${5:-M-Pesa}\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\",\"payment_ref\":\"$3\"$4}'::jsonb, '[$(item $n)]'::jsonb)"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
proof(){ sql "select coalesce(code_proof,'-')||' '||coalesce(code_approved_by,'-') from transactions where id='$1'"; }
stock(){ sql "select stock from products where id='$BR'"; }
money(){ sql "select coalesce(sum(balance),0) from money_assets where business_id='$B1' and method='M-Pesa'"; }
sales(){ sql "select count(*) from transactions where business_id='$B1' and deleted_at is null"; }
ask(){ as $1 "select request_sale_code_approval('$B1','${4:-M-Pesa}','$2',$3)"; }
decide(){ as $1 "select decide_sale_code_approval('$2',$3)"; }
state(){ sql "select status from sale_code_approvals where id='$1'"; }
sql "delete from mpesa_till_payments where business_id='$B1'; delete from sale_code_approvals where business_id='$B1'; delete from role_permissions where business_id='$B1'; update products set stock=1000 where id='$BR'" >/dev/null

echo "--- no confirmations from the provider yet: typed codes are kept, marked"
T=$(sale cash 50 "NF${R}AA"); ok "saved" "$T"
eq "marked unverifiable" "$(proof $(id_of "$T"))" "unverifiable -"

# From here the shop's till does send confirmations.
sql "insert into mpesa_till_payments (business_id, trans_id, amount, status, trans_type) values ('$B1','FEED${R}',1,'unclaimed','Pay Bill')" >/dev/null
eq "feed row in place" "$(sql "select count(*) from mpesa_till_payments where trans_id='FEED${R}'")" "1"

echo "--- an invented code is refused and nothing moves"
S0=$(stock); M0=$(money); N0=$(sales)
has "refused" "$(sale cash 50 "FAKE${R}X")" "Ask a manager"
eq "stock unchanged" "$(stock)" "$S0"; eq "money unchanged" "$(money)" "$M0"; eq "no sale" "$(sales)" "$N0"

echo "--- money that arrived needs nobody"
sql "insert into mpesa_till_payments (business_id, trans_id, amount, status) values ('$B1','GOT${R}AA',100,'unclaimed')" >/dev/null
T=$(sale cash 100 "got${R}aa"); ok "saved" "$T"
eq "matched" "$(proof $(id_of "$T"))" "matched -"

echo "--- a manager approves from their phone"
A=$(id_of "$(ask cash "apr ${R}b" 100)")
eq "pending" "$(state $A)" "pending"
eq "asking again gives the same request" "$(id_of "$(ask cash "APR${R}B" 100)")" "$A"
eq "managers and owner rung once each" "$(sql "select count(*) from notifications where ring and payload->>'approvalId'='$A'")" "2"
has "not approved yet: refused" "$(sale cash 100 "APR${R}B")" "Ask a manager"
has "a cashier can't approve" "$(decide cash $A true)" "permission"
eq "approved" "$(decide mgr $A true | tail -1)" "approved"
has "not for a bigger total" "$(sale cash 150 "APR${R}B")" "Ask a manager"
has "not for another code" "$(sale cash 100 "APR${R}Z")" "Ask a manager"
S0=$(stock); M0=$(money)
T=$(sale cash 100 "APR${R}B"); ID=$(id_of "$T"); ok "saved with the approval" "$T"
eq "records who approved" "$(proof $ID)" "approved Mary Manager"
eq "approval used once" "$(state $A)" "used"
eq "stock down 2" "$(python3 -c "print($S0-$(stock))")" "2.0"
eq "M-Pesa up 100.00" "$(python3 -c "print(f'{$(money)-$M0:.2f}')")" "100.00"
eq "books balance" "$(sql "select sum(l.debit)-sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$ID'")" "0.00"
has "a decided request can't be decided again" "$(decide mgr $A false)" "already"

echo "--- rejected and expired requests don't pay"
A=$(id_of "$(ask cash "REJ${R}AA" 50)"); decide mgr $A false >/dev/null
has "rejected" "$(sale cash 50 "REJ${R}AA")" "Ask a manager"
A=$(id_of "$(ask cash "OLD${R}AA" 50)"); sql "update sale_code_approvals set expires_at = now() - interval '1 minute' where id='$A'" >/dev/null
has "expired can't be approved" "$(decide mgr $A true)" "expired"
has "expired doesn't pay" "$(sale cash 50 "OLD${R}AA")" "Ask a manager"
A=$(id_of "$(ask cash "CAN${R}AA" 50)"); ok "requester cancels" "$(as cash "select cancel_sale_code_approval('$A')")"
eq "cancelled" "$(state $A)" "cancelled"
has "nobody writes approvals directly" "$(as cash "update sale_code_approvals set status='approved' where id='$A'")" "permission denied"
has "another branch can't see them" "$(as rider "select count(*) from sale_code_approvals")" "0"

echo "--- a manager at the till, and an offline sale"
T=$(sale mgr 50 "MGR${R}AA"); ok "manager saves" "$T"
eq "recorded as the manager's" "$(proof $(id_of "$T"))" "manager Mary Manager"
T=$(sale cash 50 "OFF${R}AA" ',"offline":true'); ID=$(id_of "$T"); ok "offline sale saved" "$T"
eq "marked offline" "$(proof $ID)" "offline -"
eq "managers told" "$(sql "select count(*) > 0 from notifications where payload->>'saleId'='$ID' and title='Offline sale not confirmed'")" "t"
eq "a client can't choose its own proof" "$(proof $(id_of "$(sale cash 50 "OFF${R}BB" ',"offline":true,"code_proof":"matched"')"))" "offline -"

echo "--- repeats and status"
REF="ref-$R"
sql "insert into mpesa_till_payments (business_id, trans_id, amount, status) values ('$B1','REP${R}AA',50,'unclaimed')" >/dev/null
T1=$(sale cash 50 "REP${R}AA" ",\"reference_id\":\"$REF\""); T2=$(sale cash 50 "REP${R}AA" ",\"reference_id\":\"$REF\"")
eq "same reference gives the same sale" "$(id_of "$T2")" "$(id_of "$T1")"
eq "one sale" "$(sql "select count(*) from transactions where reference_id='$REF'")" "1"
has "status shows who approved" "$(as cash "select sale_payment_status('$B1', array(select id from transactions where payment_ref='APR${R}B'))")" "Mary Manager"

echo "--- Airtel follows the same rule"
T=$(sale cash 50 "AIR${R}AA" '' 'Airtel Money'); ok "no Airtel confirmations here: kept" "$T"
eq "unverifiable" "$(proof $(id_of "$T"))" "unverifiable -"
sql "insert into airtel_transactions (business_id, reference, phone, amount, status, airtel_money_id, for_till) values ('$B1','aref$R','254730000000',1,'Completed','AFEED$R',false)" >/dev/null
has "once Airtel confirms, an invented code is refused" "$(sale cash 50 "AIR${R}BB" '' 'Airtel Money')" "Ask a manager"
sql "insert into airtel_transactions (business_id, reference, phone, amount, status, airtel_money_id, for_till) values ('$B1','aref2$R','254730000000',50,'Completed','APAID${R}',true)" >/dev/null
T=$(sale cash 50 "APAID${R}" '' 'Airtel Money'); ok "a paid Airtel prompt pays" "$T"
eq "matched" "$(proof $(id_of "$T"))" "matched -"
echo "--- review fixes"
ALICE=c1000000-0000-0000-0000-000000000000
ITEMS="[$(item 1)]"
has "the credit-sale function can't skip the proof (M-Pesa, no code)" "$(as cash "select process_customer_transaction('$B1','$ALICE','Alice','$EMP','Carl',50,0,0,50,50,'M-Pesa'::payment_method,now(),'',false,0,'','pct$R','$ITEMS'::jsonb)")" "Use the till"
ok "a credit sale through it still works" "$(as cash "select process_customer_transaction('$B1','$ALICE','Alice','$EMP','Carl',50,0,0,50,0,'Credit_Debt'::payment_method,now(),'',false,0,'','pcc$R','$ITEMS'::jsonb)")"
sql "insert into mpesa_transactions (business_id, checkout_request_id, phone, amount, status, receipt_number, for_till) values ('$B1','ck$R','254711000001',50,'Completed','DEBT${R}A',false)" >/dev/null
has "a debt prompt's receipt doesn't pay a sale" "$(sale cash 50 "DEBT${R}A")" "Ask a manager"
sql "insert into card_payments (business_id, purpose, channel, status, amount, amount_paid, reference, paid_method) values ('$B1','payment','online','success',50,50,'CPAY${R}A','M-Pesa')" >/dev/null
has "a deposit paid on a link doesn't pay a sale" "$(sale cash 50 "CPAY${R}A")" "Ask a manager"
# A second cashier takes over the till mid-request (shift change).
sql "insert into auth.users (id,email,aud,role) values ('a5000000-0000-0000-0000-000000000000','c2@t.test','authenticated','authenticated') on conflict do nothing;
insert into public.users (id,auth_user_id,name,email) values ('00000000-0000-0000-0000-0000000000a5','a5000000-0000-0000-0000-000000000000','Cleo Cashier','c2@t.test') on conflict do nothing;
-- The sign-up trigger may already have made the users row (with the login's id): use whichever exists.
insert into public.business_memberships (business_id,user_id,role,status)
select '$B1', id, 'Cashier', 'Active' from public.users where auth_user_id='a5000000-0000-0000-0000-000000000000'
on conflict do nothing" >/dev/null
eq "the next cashier works here" "$(sql "select count(*) from business_memberships m join users u on u.id=m.user_id where u.auth_user_id='a5000000-0000-0000-0000-000000000000' and m.business_id='$B1'")" "1"
UID_OF[cash2]=a5000000-0000-0000-0000-000000000000
A=$(id_of "$(ask cash "SHF${R}AA" 50)")
eq "the next cashier sees the request" "$(as cash2 "select count(*) from sale_code_approvals where id='$A'")" "1"
ok "and can cancel it" "$(as cash2 "select cancel_sale_code_approval('$A')")"
eq "cancelled" "$(state $A)" "cancelled"
sql "create or replace function public.t_server_sale(p_b uuid, p_code text) returns text language plpgsql security definer set search_path=public as \$f\$
begin perform set_config('isms.need_payment_ref','on',true);
insert into transactions (business_id,total,final_total,amount_paid,payment_method,staff_name,payment_ref) values (p_b,50,50,50,'M-Pesa','Carl',p_code);
return 'ok'; end \$f\$; grant execute on function public.t_server_sale(uuid,text) to authenticated" >/dev/null
has "a screen with no ask button says a manager must record it" "$(as cash "select t_server_sale('$B1','SRV${R}AA')")" "A manager must record"
sql "drop function public.t_server_sale(uuid,text)" >/dev/null
# Leave no confirmations behind: other suites on this database expect a till that sends none.
eq "test confirmations aged out" "$(sql "update mpesa_till_payments set created_at = now() - interval '90 days' where business_id='$B1' and trans_id like '%${R}%';
  update airtel_transactions set created_at = now() - interval '90 days' where business_id='$B1' and reference like 'aref%$R';
  select count(*) from mpesa_till_payments where business_id='$B1' and created_at > now() - interval '60 days'")" "0"
echo "$PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]
