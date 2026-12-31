#!/bin/bash
# Packs and pieces (20261231090-091): one product sold as pieces or packs (Tray of 30), stock always
# in pieces, each pack at its own price; the line keeps the pack's name and size, so stock, cost,
# voids and refunds all move quantity x size pieces and old lines (size 1) behave as before.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/stock/packs_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
EG=d6100000-0000-0000-0000-000000000000   # Eggs: piece 16.00, cost 12.00
OT=d6200000-0000-0000-0000-000000000000   # Another product
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
stock(){ sql "select trim_scale(stock) from products where id='$1'"; }
# A till sale of one line: sale <product> <quantity> <unit price> [pack id]
sale(){ local total; total=$(python3 -c "print(round($2*$3,2))")
  as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$total,\"discount\":0,\"tax\":0,\"final_total\":$total,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$1\",\"product_name\":\"Eggs\",\"quantity\":$2,\"unit_price\":$3,\"discount_percentage\":0${4:+,\"pack_id\":\"$4\"}${5:+,\"pack_size\":$5}}]'::jsonb)"; }
item(){ sql "select $2 from transaction_items where transaction_id='$1' limit 1"; }
# Stock is set by a stock count, so the books follow it (other tests compare books and shelf value).
setstock(){ as owner "select adjust_stock_manually('$1', null, 'Owner', 'Reconciliation', $2, 'Stock count')" >/dev/null; }

sql "delete from kra_etims_settings where business_id='$B1';
insert into products (id, business_id, name, category, price, cost, stock, unit, sku) values
 ('$EG','$B1','Eggs','Eggs',16,12,0,'piece','EGG-1'), ('$OT','$B1','Milk','Dairy',65,50,0,'piece',null)
 on conflict (id) do update set price = EXCLUDED.price, cost = EXCLUDED.cost, deleted_at = null, unit = 'piece', sku = EXCLUDED.sku;
delete from product_packs where product_id in ('$EG','$OT');" >/dev/null 2>&1
setstock $EG 132

echo "--- packs on a product"
TRAY=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price, barcode) values ('$B1','$EG','Tray',30,450,'TRAY-30') returning id")")
ok "owner adds a pack" "$TRAY"
has "cashier can't add a pack" "$(as cash "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Crate',360,5200)")" "ERROR"
has "size 1 refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','One',1,16)")" "ERROR"
has "size 2.5 refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Half',2.5,40)")" "ERROR"
has "duplicate name refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','tray ',12,190)")" "ERROR"
has "price 0 refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Free',12,0)")" "ERROR"
has "barcode used by another product refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price, barcode) values ('$B1','$OT','Crate',12,700,'EGG-1')")" "ERROR"
has "barcode used by another pack refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price, barcode) values ('$B1','$OT','Crate',12,700,'tray-30')")" "ERROR"
eq "cashier sees packs" "$(as cash "select count(*) from product_packs where product_id='$EG'")" "1"
eq "plan check trigger" "$(sql "select count(*) from pg_trigger where tgrelid='public.product_packs'::regclass and tgname='trg_zz_plan_read_only'")" "1"

echo "--- selling 2 trays"
S1=$(id_of "$(sale $EG 2 450 $TRAY)")
ok "sale saved" "$S1"
eq "stock 72" "$(stock $EG)" "72"
eq "line pack size 30" "$(item $S1 "trim_scale(pack_size)")" "30"
eq "line pack name Tray" "$(item $S1 pack_name)" "Tray"
eq "line unit cost 360.00" "$(item $S1 unit_cost)" "360.00"
eq "line total 900.00" "$(item $S1 line_total)" "900.00"
eq "sale books balance" "$(sql "select sum(l.debit)-sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$S1'")" "0.00"
eq "cost of goods 720.00 in the books" "$(sql "select count(*) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$S1' and l.debit = 720")" "1"
eq "stock log says -60" "$(sql "select trim_scale(quantity_adjusted) from inventory_adjustments where product_id='$EG' and reference_number=fn_receipt_number('$S1')")" "-60"

S2=$(id_of "$(sale $EG 1 450 $TRAY 1)")
eq "size from the pack, not the client" "$(item $S2 "trim_scale(pack_size)")" "30"
eq "stock 42" "$(stock $EG)" "42"

echo "--- refusals"
setstock $EG 29
has "tray refused with 29 left" "$(sale $EG 1 450 $TRAY)" "Not enough"
setstock $EG 132
has "half a tray refused" "$(sale $EG 1.5 450 $TRAY)" "Packs are sold whole"
OTP=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$OT','Crate',12,700) returning id")")
has "another product's pack refused" "$(sale $EG 1 700 $OTP)" "ERROR"
eq "stock still 132" "$(stock $EG)" "132"

echo "--- void and refund"
S3=$(id_of "$(sale $EG 2 450 $TRAY)")
eq "sold 60" "$(stock $EG)" "72"
sql "update transactions set deleted_at = now() where id='$S3'" >/dev/null
eq "void gives back 60" "$(stock $EG)" "132"
S4=$(id_of "$(sale $EG 2 450 $TRAY)")
eq "sold 60 again" "$(stock $EG)" "72"
L4=$(item $S4 id)
CN=$(as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$S4','settlement','refund','method','Cash','reason','test','returnStock',true,'lines',jsonb_build_array(jsonb_build_object('transactionItemId','$L4','quantity',1))))")
ok "refund 1 of 2 trays" "$CN"
eq "refund gives back 30" "$(stock $EG)" "102"
eq "credit line keeps the pack" "$(sql "select pack_name || ',' || trim_scale(pack_size) from credit_note_lines where transaction_item_id='$L4'")" "Tray,30"
eq "refund money 450.00" "$(sql "select total from credit_notes c join credit_note_lines l on l.credit_note_id=c.id where l.transaction_item_id='$L4'")" "450.00"
eq "refund books balance" "$(sql "select sum(l.debit)-sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id in (select credit_note_id from credit_note_lines where transaction_item_id='$L4')")" "0.00"

echo "--- pack edited after the sale"
as owner "update product_packs set size = 24, price = 400 where id='$TRAY'" >/dev/null
eq "old line still 30 at 450" "$(item $S4 "trim_scale(pack_size) || ',' || unit_price")" "30,450.00"
as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$S4','settlement','refund','method','Cash','reason','test','returnStock',true,'lines',jsonb_build_array(jsonb_build_object('transactionItemId','$L4','quantity',1))))" >/dev/null
eq "second tray gives back 30" "$(stock $EG)" "132"
as owner "update product_packs set deleted_at = now() where id='$TRAY'" >/dev/null
has "removed pack can't be sold" "$(sale $EG 1 400 $TRAY)" "ERROR"

echo "--- a piece line is unchanged"
S5=$(id_of "$(sale $EG 3 16)")
eq "piece line takes 3" "$(stock $EG)" "129"
eq "piece line size 1, no pack" "$(item $S5 "trim_scale(pack_size) || ',' || coalesce(pack_name, '-') || ',' || unit_cost")" "1,-,12.00"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
