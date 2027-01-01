#!/bin/bash
# Branch stock transfers, petty cash and expenses: each moves stock or money and the books agree.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/stock/transfers_petty_expenses_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
# Hide warnings (no vault on a local database), so they don't end up in the values read.
sql(){ docker exec -i $C psql -U supabase_admin -d $DB -tAq -v ON_ERROR_STOP=1 2>&1 <<<"set client_min_messages = error;
$1"; }
B1=b1000000-0000-0000-0000-000000000000; B2=b2000000-0000-0000-0000-000000000000
MILK1=d1000000-0000-0000-0000-000000000000; MILK2=d4000000-0000-0000-0000-000000000000
R=$$
one(){ sql "$1" | head -1; }
stock(){ sql "select stock from products where id='$1'"; }
money(){ sql "select coalesce((select balance from money_assets where business_id='$1' and method='$2'),0)"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$1'"; }
# Books stock account against the shelf (stock x cost) for one branch.
stockgap(){ sql "select ((select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$1' and a.system_key='inventory') - (select coalesce(round(sum(stock*cost),2),0) from products where business_id='$1' and deleted_at is null))::numeric(14,2)"; }
# Put the opening stock in the books, so the gap starts at 0.
sql "select fn_post_money_asset('$B1','Cash', 5000, 'test float')" >/dev/null
G1=$(stockgap $B1); G2=$(stockgap $B2)

echo "--- transfers"
has "a cashier can't send stock" "$(as cash "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":5}]'::jsonb,null,null)")" "ERROR"
has "nothing to send is refused" "$(as owner "select send_stock_transfer('$B1','$B2','[]'::jsonb,null,null)")" "Add at least one product"
has "0 is refused" "$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":0}]'::jsonb,null,null)")" "Enter how much"
has "below 0 is refused" "$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":-3}]'::jsonb,null,null)")" "ERROR"
has "to the same branch is refused" "$(as owner "select send_stock_transfer('$B1','$B1','[{\"product_id\":\"$MILK1\",\"quantity\":1}]'::jsonb,null,null)")" "ERROR"
has "more than is in stock is refused" "$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":99999}]'::jsonb,null,null)")" "ERROR"
S1=$(stock $MILK1); S2=$(stock $MILK2)
T=$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":5}]'::jsonb,'test','tr-$R')->>'id'")
ok "owner sends 5 Milk 1L" "$T"
T2=$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":5}]'::jsonb,'test','tr-$R')->>'id'")
eq "sending again with the same reference is the same transfer" "$T2" "$T"
eq "sender stock down 5" "$(sql "select ($S1 - $(stock $MILK1))::numeric(14,1)")" "5.0"
eq "receiver stock not up yet" "$(stock $MILK2)" "$S2"
eq "status on the way" "$(sql "select status from stock_transfers where id='$T'")" "in_transit"
eq "sender books stock still agrees" "$(stockgap $B1)" "$G1"
eq "sender books balance" "$(balanced $B1)" "t"
has "the sender's manager can't receive it" "$(as mgr "select receive_stock_transfer('$T','[]'::jsonb,null)")" "ERROR"
I=$(sql "select id from stock_transfer_items where transfer_id='$T'")
has "receiving more than was sent is refused" "$(as owner "select receive_stock_transfer('$T','[{\"item_id\":\"$I\",\"quantity_received\":6}]'::jsonb,null)")" "More"
eq "a cashier may receive by default (20261231103)" "$(as cash "select has_permission('$B2','inventory.receive_stock')")" "t"
sql "insert into role_permissions (business_id, role, permission, granted) values ('$B2','Cashier','inventory.receive_stock',false)
  on conflict (business_id, role, permission) do update set granted = false" >/dev/null
has "a cashier whose role has receiving taken away can't receive" "$(as cash "select receive_stock_transfer('$T','[]'::jsonb,null)")" "ERROR"
sql "delete from role_permissions where business_id='$B2' and role='Cashier' and permission='inventory.receive_stock'" >/dev/null
ok "receiving owner takes in 4 of 5" "$(as owner "select receive_stock_transfer('$T','[{\"item_id\":\"$I\",\"quantity_received\":4}]'::jsonb,'one broke')")"
eq "receiver stock up 4" "$(sql "select ($(stock $MILK2) - $S2)::numeric(14,1)")" "4.0"
eq "status received" "$(sql "select status from stock_transfers where id='$T'")" "received"
has "receiving twice is refused or does nothing" "$(as owner "select receive_stock_transfer('$T','[]'::jsonb,null)")" ""
eq "  ...stock not added twice" "$(sql "select ($(stock $MILK2) - $S2)::numeric(14,1)")" "4.0"
eq "receiver books stock agrees" "$(stockgap $B2)" "$G2"
eq "receiver books balance" "$(balanced $B2)" "t"
eq "sender books balance after the shortage" "$(balanced $B1)" "t"
eq "sender books stock agrees after the shortage" "$(stockgap $B1)" "$G1"
S1=$(stock $MILK1)
T3=$(as owner "select send_stock_transfer('$B1','$B2','[{\"product_id\":\"$MILK1\",\"quantity\":2.5}]'::jsonb,null,'tr2-$R')->>'id'")
ok "sends 2.5" "$T3"
eq "  ...sender down 2.5" "$(sql "select ($S1 - $(stock $MILK1))::numeric(14,1)")" "2.5"
ok "sender cancels it" "$(as owner "select cancel_stock_transfer('$T3','changed mind')")"
eq "  ...stock back" "$(stock $MILK1)" "$S1"
has "  ...and it can't be received" "$(as owner "select receive_stock_transfer('$T3','[]'::jsonb,null)")" "cancelled"
eq "  ...books stock agrees" "$(stockgap $B1)" "$G1"
has "a received transfer can't be cancelled" "$(as owner "select cancel_stock_transfer('$T','late')")" "ERROR"

echo "--- petty cash"
C0=$(money $B1 Cash)
has "0 is refused" "$(as cash "select record_petty_cash('$B1',0,'Transport','bus',null,'pc0-$R')")" "ERROR"
has "no description is refused" "$(as cash "select record_petty_cash('$B1',50,'Transport','',null,'pc1-$R')")" "ERROR"
has "three decimals are refused or rounded" "$(as cash "select record_petty_cash('$B1',10.555,'Transport','test 3dp $R',null,'pc2-$R'); select amount from expenses where description='test 3dp $R'")" "10.5"
P=$(as cash "select record_petty_cash('$B1',250.50,'Transport','Bus fare $R','RCP1','pc3-$R')")
ok "cashier records KSh 250.50" "$P"
as cash "select record_petty_cash('$B1',250.50,'Transport','Bus fare $R','RCP1','pc3-$R')" >/dev/null
eq "the same reference is saved once" "$(sql "select count(*) from expenses where description='Bus fare $R'")" "1"
PE=$(sql "select id from expenses where description='Bus fare $R'")
eq "cash down 250.50 (and the 3dp one)" "$(sql "select ($C0 - $(money $B1 Cash))::numeric(14,2)")" "$(sql "select (250.50 + coalesce((select amount from expenses where description='test 3dp $R'),0))::numeric(14,2)")"
eq "books entry for it" "$(sql "select count(*) from acc_entries where source_id='$PE' and reversal_of is null")" "1"
eq "books balance" "$(balanced $B1)" "t"
has "a rider can't record petty cash" "$(as rider "select record_petty_cash('$B1',10,'Transport','rider $R',null,'pc4-$R')")" "ERROR"
has "removing needs a reason" "$(as owner "select remove_petty_cash('$PE','')")" "ERROR"
C1=$(money $B1 Cash)
ok "owner removes it" "$(as owner "select remove_petty_cash('$PE','test')")"
eq "  ...cash back 250.50" "$(sql "select ($(money $B1 Cash) - $C1)::numeric(14,2)")" "250.50"
eq "  ...its books entry is gone" "$(sql "select count(*) from acc_entries where source_id='$PE'")" "0"
eq "  ...books balance" "$(balanced $B1)" "t"
as owner "select remove_petty_cash('$PE','again')" >/dev/null
eq "  ...cash not given back twice" "$(sql "select ($(money $B1 Cash) - $C1)::numeric(14,2)")" "250.50"

echo "--- expenses"
M0=$(money $B1 M-Pesa)
sql "select fn_post_money_asset('$B1','M-Pesa', 1000, 'test')" >/dev/null
M0=$(money $B1 M-Pesa)
E=$(as owner "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Rent $R',123.45,'Rent','M-Pesa',now(),'Owner') returning id")
ok "owner records KSh 123.45 rent by M-Pesa" "$E"
eq "M-Pesa down 123.45" "$(sql "select ($M0 - $(money $B1 M-Pesa))::numeric(14,2)")" "123.45"
eq "books entry for it" "$(sql "select count(*) from acc_entries where source_id='$E' and reversal_of is null")" "1"
has "0 is refused" "$(as owner "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Zero $R',0,'Rent','M-Pesa',now(),'Owner')")" "ERROR"
has "below 0 is refused" "$(as owner "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Neg $R',-5,'Rent','M-Pesa',now(),'Owner')")" "ERROR"
has "a rider can't record one" "$(as rider "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Rider $R',5,'Rent','M-Pesa',now(),'Rider')")" "ERROR"
ok "changing the amount is allowed" "$(as owner "update expenses set amount=200 where id='$E'")"
eq "  ...M-Pesa follows (down 200.00)" "$(sql "select ($M0 - $(money $B1 M-Pesa))::numeric(14,2)")" "200.00"
eq "  ...books follow" "$(sql "select sum(l.debit) from acc_entries e join acc_lines l on l.entry_id=e.id where e.source_id='$E'")" "200.00"
C2=$(money $B1 Cash)
ok "changing the method to Cash is allowed" "$(as owner "update expenses set payment_method='Cash' where id='$E'")"
eq "  ...M-Pesa all back" "$(money $B1 M-Pesa)" "$M0"
eq "  ...Cash down 200.00" "$(sql "select ($C2 - $(money $B1 Cash))::numeric(14,2)")" "200.00"
ok "owner removes it" "$(as owner "update expenses set deleted_at=now(), removed_reason='test' where id='$E'")"
eq "  ...Cash back" "$(money $B1 Cash)" "$C2"
eq "  ...its books entry is gone" "$(sql "select count(*) from acc_entries where source_id='$E'")" "0"
eq "books balance" "$(balanced $B1)" "t"
echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" = 0 ]
