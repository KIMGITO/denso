#!/bin/bash
# 20261231101: cash can't go below 0, one customer per phone (staff), and a payment code on M-Pesa,
# Airtel Money and Bank debt payments and wallet top-ups (one code pays one thing).
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/payments/cash_floor_codes_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000
R=$(printf "%06d" $(( $$ % 1000000 )))  # 6 digits: 0711$R is a real-length phone
one(){ sql "$1" | head -1; }
app(){ sql "select coalesce((select balance from money_assets where business_id='$B1' and method='$1'),0)"; }
books(){ sql "select coalesce(sum(l.debit-l.credit),0) from acc_lines l join acc_accounts a on a.id=l.account_id where a.business_id='$B1' and a.code='$1'"; }
balanced(){ sql "select coalesce(sum(debit),0) = coalesce(sum(credit),0) from acc_lines where business_id='$B1'"; }
diff(){ sql "select ($1 - $2)::numeric(14,2)"; }

echo "--- cash floor"
# Start from a known cash balance: 100.00.
sql "select fn_post_money_asset('$B1','Cash', 100 - (select coalesce(balance,0) from money_assets where business_id='$B1' and method='Cash'), 'test reset')" >/dev/null
eq "cash starts at 100.00" "$(app Cash)" "100.00"
L0=$(sql "select count(*) from payment_asset_ledger where business_id='$B1'")
has "taking 150 cash is refused" "$(sql "select fn_post_money_asset('$B1','Cash',-150,'test')")" "Not enough cash: the app has KSh 100.00 in cash, this needs KSh 150.00"
eq "cash unchanged" "$(app Cash)" "100.00"
eq "no ledger row for the refused one" "$(sql "select count(*) from payment_asset_ledger where business_id='$B1'")" "$L0"
ok "taking exactly 100 is fine" "$(sql "select fn_post_money_asset('$B1','Cash',-100,'test')")"
eq "cash at 0.00" "$(app Cash)" "0.00"
has "a cash expense with no cash is refused" "$(as owner "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Floor $R',50,'Other','Cash',now(),'Owner')")" "Not enough cash"
eq "no expense saved" "$(sql "select count(*) from expenses where description='Floor $R'")" "0"
sql "select fn_post_money_asset('$B1','M-Pesa', 500, 'test')" >/dev/null
ok "M-Pesa can still pay it" "$(as owner "insert into expenses (business_id, description, amount, category, payment_method, date, staff_name) values ('$B1','Floor M $R',50,'Other','M-Pesa',now(),'Owner')")"
ok "cash coming in is fine" "$(sql "select fn_post_money_asset('$B1','Cash',40,'test')")"
eq "cash at 40.00" "$(app Cash)" "40.00"
eq "books balance" "$(balanced)" "t"

echo "--- one customer per phone"
A=$(one "insert into customers (business_id, name, phone) values ('$B1','Phone A $R','0711$R') returning id")
has "staff can't add the same number" "$(as owner "insert into customers (business_id, name, phone) values ('$B1','Phone B $R','0711$R')")" "already exists: Phone A $R"
has "nor the same number written +254" "$(as owner "insert into customers (business_id, name, phone) values ('$B1','Phone C $R','+254711$R')")" "already exists"
B=$(one "$(echo "insert into customers (business_id, name, phone) values ('$B1','Phone D $R','0722$R') returning id")")
has "nor change another customer to it" "$(as owner "update customers set phone='0711$R' where id='$B'")" "already exists"
ok "editing the name keeps the phone" "$(as owner "update customers set name='Phone A2 $R' where id='$A'")"
ok "the server (website sign-up) is not blocked" "$(sql "insert into customers (business_id, name, phone) values ('$B1','Web $R','0711$R')")"
sql "update customers set deleted_at=now() where business_id='$B1' and fn_phone_key(phone)=fn_phone_key('0711$R')" >/dev/null
ok "after the old one is removed, the number is free" "$(as owner "insert into customers (business_id, name, phone) values ('$B1','Phone E $R','0711$R')")"

echo "--- payment codes on debt payments and top-ups"
CUST=$(one "insert into customers (business_id, name, phone, debt_balance) values ('$B1','Coder $R','0733$R',400) returning id")
pay(){ as owner "select process_debt_payment('$B1','$CUST',$1,'$2','Owner',null,'$3'${4:+, '$4'})"; }
top(){ as owner "select process_wallet_topup('$B1','$CUST',$1,'Owner',null,'$3','$2'${4:+, '$4'})"; }
has "M-Pesa debt payment needs the code" "$(pay 100 M-Pesa P1-$R)" "enter the M-Pesa code"
has "Bank needs the code" "$(pay 100 Bank P2-$R)" "enter the bank code"
has "Airtel top-up needs the code" "$(top 100 'Airtel Money' P3-$R)" "enter the Airtel Money code"
has "a short code is refused" "$(pay 100 M-Pesa P4-$R abc)" "doesn't look right"
M0=$(app M-Pesa); G0=$(books 1010)
ok "M-Pesa with the code" "$(pay 100 M-Pesa P5-$R " qmx 1$R ")"
eq "the code is the payment's reference (tidied)" "$(sql "select count(*) from payments where business_id='$B1' and reference_code='QMX1$R'")" "1"
eq "M-Pesa balance up 100.00" "$(diff "$(app M-Pesa)" "$M0")" "100.00"
eq "books M-Pesa up 100.00" "$(diff "$(books 1010)" "$G0")" "100.00"
ok "sent twice (same code, same amount) is not doubled" "$(pay 100 M-Pesa P6-$R QMX1$R)"
eq "still owes 300" "$(sql "select debt_balance from customers where id='$CUST'")" "300.00"
has "the same code for another amount is refused" "$(pay 50 M-Pesa P7-$R QMX1$R)" "already recorded on Payments"
has "the same code on a top-up for another amount is refused" "$(top 80 M-Pesa P8-$R QMX1$R)" "already recorded"
sql "insert into transactions (business_id, total, final_total, amount_paid, payment_method, payment_ref, staff_name) values ('$B1',10,10,10,'M-Pesa','QSALE$R','x')" >/dev/null 2>&1
if [ "$(sql "select count(*) from transactions where payment_ref='QSALE$R'")" = 1 ]; then
  has "a code that paid a sale is refused" "$(pay 10 M-Pesa P9-$R QSALE$R)" "already paid a sale"
fi
ok "cash needs no code" "$(pay 50 Cash P10-$R)"
ok "card needs no code" "$(top 20 Card P11-$R)"
eq "books balance" "$(balanced)" "t"

echo "PASS=$PASS FAIL=$FAIL"
[ "$FAIL" = 0 ]
