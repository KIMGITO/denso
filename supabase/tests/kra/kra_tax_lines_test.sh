#!/bin/bash
# KRA tax lines and months (20261231061): every sale, invoice and credit note writes its tax lines
# when it is saved; a submitted month never changes; a late line is filed in the next open month.
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/kra_tax_lines_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
till(){ as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":0,\"tax\":$2,\"final_total\":$3,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":$4,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)"; }
# An offline-style sale: header and items saved in two separate requests, dated $1.
offline(){ local t; t=$(id_of "$(sql "insert into transactions (business_id,total,tax,final_total,amount_paid,payment_method,staff_name,\"timestamp\") values ('$B1',50,0,50,50,'Cash','Carl','$1') returning id")")
  sql "insert into transaction_items (transaction_id,product_id,product_name,unit_price,quantity,discount_percentage,line_total) values ('$t','$BR','Bread',50,1,0,50)" >/dev/null; echo "$t"; }
line(){ sql "select $2 from kra_tax_lines where source_id='$1' order by line_key limit 1"; }
CUR=$(sql "select date_trunc('month', now() at time zone 'Africa/Nairobi')::date")
PREV=$(sql "select (date_trunc('month', now() at time zone 'Africa/Nairobi') - interval '1 month')::date")
PREV2=$(sql "select (date_trunc('month', now() at time zone 'Africa/Nairobi') - interval '2 month')::date")

sql "delete from kra_etims_settings where business_id='$B1'; delete from kra_tax_months where business_id='$B1'" >/dev/null
as owner "select kra_save_tax_profile('$B1', true, 'P051234567X', 1.5)" >/dev/null

echo "--- a VAT sale"
S1=$(id_of "$(till 100 16 116 2)")
eq "one line" "$(sql "select count(*) from kra_tax_lines where source_id='$S1'")" "1"
eq "amounts: total, VAT, taxable, type" "$(line "$S1" "total||','||vat||','||taxable||','||vat_type")" "116.00,16.00,100.00,B"
eq "the receipt number" "$(line "$S1" "doc_number")" "$(sql "select fn_receipt_number('$S1')")"
eq "this month" "$(line "$S1" "tax_month||','||reported_month||','||late")" "$CUR,$CUR,false"

echo "--- not VAT registered"
as owner "select kra_save_tax_profile('$B1', false, null, 1.5)" >/dev/null
S2=$(id_of "$(till 100 0 100 2)")
eq "no VAT, type D" "$(line "$S2" "total||','||vat||','||vat_type")" "100.00,0.00,D"
as owner "select kra_save_tax_profile('$B1', true, 'P051234567X', 1.5)" >/dev/null

echo "--- month edges are Kenya time"
A=$(offline "$PREV 00:00:00+03")
eq "a sale at 00:00 Kenya time on the 1st is in that month" "$(line "$A" "tax_month")" "$PREV"
B=$(offline "$(sql "select ('$PREV'::date - 1)") 23:30:00+03")
eq "a sale at 23:30 Kenya time on the last day stays in that month" "$(line "$B" "tax_month")" "$PREV2"
eq "the items saved later still made the line" "$(line "$A" "total")" "50.00"

echo "--- the type a line was sold with is kept"
sql "update products set vat_type='A' where id='$BR'" >/dev/null
eq "the earlier line still says B" "$(line "$S1" "vat_type")" "B"
sql "update products set vat_type='B' where id='$BR'" >/dev/null

echo "--- a credit note in a later month than its sale"
C1=$(id_of "$(refund "$A")")
eq "negative, this month" "$(line "$C1" "kind||','||total||','||tax_month")" "credit_note,-50.00,$CUR"
eq "names the sale and its date" "$(line "$C1" "orig_doc_number||','||orig_date")" "$(sql "select fn_receipt_number('$A')"),$PREV"

echo "--- a submitted month never changes"
has "the current month can't be submitted" "$(as owner "select kra_submit_month('$B1', '$CUR', 'kra/x.xlsx')")" "has not ended"
has "a cashier can't submit" "$(as cash "select kra_submit_month('$B1', '$PREV', 'kra/x.xlsx')")" "permission"
ok "the owner submits last month" "$(as owner "select kra_submit_month('$B1', '$PREV', '$B1/kra/prev.xlsx')")"
T0=$(sql "select totals->>'net_total' from kra_tax_months where business_id='$B1' and tax_month='$PREV'")
L=$(offline "$PREV 12:00:00+03")
eq "a late sale is flagged and filed this month" "$(line "$L" "late||','||tax_month||','||reported_month")" "true,$PREV,$CUR"
eq "last month's saved totals are unchanged" "$(sql "select totals->>'net_total' from kra_tax_months where business_id='$B1' and tax_month='$PREV'")" "$T0"
eq "last month's live totals are unchanged" "$(as owner "select kra_month_totals('$B1', '$PREV')->>'net_total'")" "$T0"
eq "this month counts the late line" "$(as owner "select kra_month_totals('$B1', '$CUR')->>'late_count'")" "1"
has "reopening needs a reason" "$(as owner "select kra_reopen_month('$B1', '$PREV', 'x')")" "reason"
ok "the owner reopens with a reason" "$(as owner "select kra_reopen_month('$B1', '$PREV', 'Filed the wrong file')")"
eq "reopening is in the audit log" "$(sql "select count(*) from audit_logs where business_id='$B1' and action='kra_month_reopened'")" "1"

echo "--- the same line amounts the DigiTax sender uses (kra_etims_cases.json)"
CASES="$HERE/../functions/kra_etims_cases.json"
jq_(){ python3 -c 'import json,sys; c=json.load(open(sys.argv[1])); v=c
for k in sys.argv[2].split("."): v=v[int(k)] if k.isdigit() else v[k]
print(json.dumps(v) if isinstance(v,(list,dict)) else v)' "$CASES" "$1"; }
prod(){ id_of "$(sql "insert into products (business_id,name,category,price,cost,stock,unit,vat_type) values ('$B1','$1','Test',$2,1,100,'pcs','$3') returning id")"; }
# A sale saved as the till does: header, then its items. sale_of <total> <discount> <tax> <final> <delivery fee> <items json: [[product,price,qty],...]>
sale_of(){ local t; t=$(id_of "$(sql "insert into transactions (business_id,total,discount,tax,final_total,amount_paid,payment_method,staff_name,is_delivery,delivery_fee) values ('$B1',$1,$2,$3,$4,$4,'Cash','Carl',$5 > 0,$5) returning id")")
  python3 -c 'import json,sys
for p,price,q in json.loads(sys.argv[2]): print(f"insert into transaction_items (transaction_id,product_id,product_name,unit_price,quantity,discount_percentage,line_total) values (\x27{sys.argv[1]}\x27,\x27{p}\x27,\x27x\x27,{price},{q},0,{round(price*q,2)});")' "$t" "$6" | docker exec -i $C psql -U supabase_admin -d $DB -q -1 -v ON_ERROR_STOP=1 >/dev/null
  echo "$t"; }
totals_of(){ sql "select string_agg(vat_type||':'||total||':'||vat, ',' order by vat_type, total) from kra_tax_lines where source_id='$1' and kind='sale'"; }
SODA=$(prod 'Soda' 100 B); MILK=$(prod 'Milk' 65 C); VEG=$(prod 'Veg' 50 A); P33=$(prod 'Thirty' 33.33 B)
M=$(sale_of 215 0 16 231 0 "[[\"$SODA\",100,1],[\"$MILK\",65,1],[\"$VEG\",50,1]]")
eq "a mixed basket, as the sender" "$(totals_of "$M")" "A:50.00:0.00,B:116.00:16.00,C:65.00:0.00"
CD=$(sale_of 99.99 10 0 89.99 0 "[[\"$P33\",33.33,1],[\"$P33\",33.33,1],[\"$P33\",33.33,1]]")
eq "a cart discount, last line by id takes the rounding, as the sender" "$(sql "select string_agg(total::float::text, ',' order by line_key) from kra_tax_lines where source_id='$CD'")" "$(jq_ cartDiscount.lineTotals | tr -d '[] ' )"
DL=$(sale_of 100 0 16 266 150 "[[\"$BR\",50,2]]")
eq "delivery is a no-VAT line, as the sender" "$(totals_of "$DL")" "B:116.00:16.00,D:150.00:0.00"

echo "--- a refund of one item of a mixed sale keeps that item's type"
CM=$(id_of "$(refund "$M" "$MILK")")
eq "the milk refund is zero-rated, no VAT" "$(sql "select vat_type||':'||total||':'||vat from kra_tax_lines where source_id='$CM'")" "C:-65.00:0.00"
eq "it matches the credit note's total" "$(sql "select sum(total) = (select -total from credit_notes where id='$CM') from kra_tax_lines where source_id='$CM'")" "t"

echo "--- a stored file must be this business's own"
has "another business's folder is refused" "$(as owner "select kra_submit_month('$B1', '$PREV2', 'b2000000-0000-0000-0000-000000000000/kra/x.xlsx')")" "own folder"

echo "--- a sales invoice, then voided"
INV=c9000000-0000-0000-0000-000000000001
sql "begin;
  insert into sales_invoices (id, business_id, number, customer_name, issue_date, due_date, subtotal, vat_total, total, status)
    values ('c9000000-0000-0000-0000-000000000001', '$B1', 'INV-T1', 'Acme', current_date, current_date, 100, 16, 116, 'unpaid');
  insert into sales_invoice_lines (invoice_id, business_id, position, product_id, name, quantity, unit_price, discount_pct, vat_rate, line_net, line_vat, line_total)
    values ('c9000000-0000-0000-0000-000000000001', '$B1', 1, '$BR', 'Bread', 2, 50, 0, 16, 100, 16, 116);
  commit;" >/dev/null
eq "the invoice line" "$(sql "select kind||','||doc_number||','||total||','||vat||','||vat_type from kra_tax_lines where source_id='$INV' and kind='invoice'")" "invoice,INV-T1,116.00,16.00,B"
sql "update sales_invoices set voided_at=now(), status='void' where id='$INV'" >/dev/null
eq "voiding takes it back" "$(sql "select kind||','||total from kra_tax_lines where source_id='$INV' and kind='void'")" "void,-116.00"
eq "naming the invoice's own date" "$(sql "select orig_date = (select issue_date from sales_invoices where id='$INV') from kra_tax_lines where source_id='$INV' and kind='void'")" "t"
INV2=c9000000-0000-0000-0000-000000000002
sql "begin;
  insert into sales_invoices (id, business_id, number, customer_name, issue_date, due_date, subtotal, vat_total, total, status)
    values ('$INV2', '$B1', 'INV-T2', 'Acme', current_date, current_date, 65, 0, 65, 'unpaid');
  insert into sales_invoice_lines (invoice_id, business_id, position, product_id, name, quantity, unit_price, discount_pct, vat_rate, line_net, line_vat, line_total)
    values ('$INV2', '$B1', 1, '$MILK', 'Milk', 1, 65, 0, 0, 65, 0, 65);
  commit;" >/dev/null
eq "a zero-rated invoice line stays zero-rated" "$(sql "select vat_type from kra_tax_lines where source_id='$INV2'")" "C"

echo "--- who can see, and nobody can change"
eq "a cashier sees no tax lines" "$(as cash "select count(*) from kra_tax_lines" | tail -1)" "0"
has "a cashier can't read month totals" "$(as cash "select kra_month_totals('$B1', '$CUR')")" "permission"
has "tax lines can't be changed" "$(as owner "update kra_tax_lines set total=0")" "permission denied"

echo "--- the KRA totals match the sales and refunds"
NET=$(sql "select (select coalesce(sum(final_total),0) from transactions where business_id='$B1' and deleted_at is null
              and date_trunc('month', \"timestamp\" at time zone 'Africa/Nairobi')::date = '$PREV2')
          - (select coalesce(sum(total),0) from credit_notes where business_id='$B1'
              and date_trunc('month', created_at at time zone 'Africa/Nairobi')::date = '$PREV2')")
eq "a month's net equals sales minus credit notes" "$(as owner "select kra_month_totals('$B1', '$PREV2')->>'net_total'")" "$NET"
eq "by type adds up to net" "$(as owner "select (select sum((v->>'total')::numeric) from jsonb_each(kra_month_totals('$B1', '$CUR')->'by_type') e(k, v)) = (kra_month_totals('$B1', '$CUR')->>'net_total')::numeric")" "t"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
