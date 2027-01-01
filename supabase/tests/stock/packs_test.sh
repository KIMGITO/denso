#!/bin/bash
# Packs and pieces (20261231090-091): one product sold as pieces or packs (Tray of 30), stock always
# in pieces, each pack at its own price; the line keeps the pack's name and size, so stock, cost,
# voids and refunds all move quantity x size pieces and old lines (size 1) behave as before.
# A half or quarter litre is a pack of the product counted in ml (Quarter = 250 ml): quantities keep 1 decimal.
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
ok "owner changes a pack's barcode" "$(as owner "update product_packs set barcode='TRAY-30B' where id='$TRAY'")"
has "a changed barcode can't be another product's code" "$(as owner "update product_packs set barcode='EGG-1' where id='$TRAY'")" "ERROR"
sql "update product_packs set barcode='TRAY-30' where id='$TRAY'" >/dev/null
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

echo "--- website (20261231091)"
ANN=a6100000-0000-0000-0000-000000000000; UID_OF[ann]=$ANN
sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('$ANN','ann6@t.test','authenticated','authenticated') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone, email) values ('$ANN','$B1','Ann Packs','0712610000','ann6@t.test') on conflict (id) do update set business_id='$B1';
update products set show_on_website = true where id='$EG';
delete from online_orders where account_id='$ANN';" >/dev/null
setstock $EG 132
TRAY2=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Tray',30,450) returning id")")
order(){ as ann "select place_online_order('$1'::jsonb, 'pickup', null, null)"; }
O1=$(order "[{\"productId\":\"$EG\",\"quantity\":4,\"packId\":\"$TRAY2\"}]")
ok "online order of 4 trays" "$O1"
eq "online line keeps the pack" "$(sql "select pack_name || ',' || trim_scale(pack_size) || ',' || unit_price || ',' || line_total from online_order_items where product_id='$EG' and order_id in (select id from online_orders where account_id='$ANN')")" "Tray,30,450.00,1800.00"
eq "hold in packs counts pieces" "$(sql "select trim_scale(fn_product_available('$EG', null))")" "12"
OID1=$(sql "select id from online_orders where account_id='$ANN' order by created_at desc limit 1")
eq "order status line names the tray" "$(sql "select (x->>'name') || ',' || (x->>'unit') from online_orders o, jsonb_array_elements(fn_order_public(o, false)->'items') x where o.id='$OID1'")" "Eggs, Tray (30),Tray"
eq "order email line names the tray" "$(sql "select (x->>'name') || ',' || (x->>'unit') from jsonb_array_elements(fn_email_order_payload_core('$OID1')->'items') x")" "Eggs, Tray (30),Tray"
eq "availability: tray sold out" "$(sql "select get_product_availability('mainshop', array['$EG']::uuid[])->'$EG'->'packs'->'$TRAY2'->>'inStock'")" "false"
eq "storefront packs" "$(sql "select e->'packs'->0->>'size' || ',' || (e->'packs'->0->>'available') from jsonb_array_elements(fn_public_storefront_data('mainshop')->'products') e where e->>'id'='$EG'")" "30,0"
has "another tray is refused" "$(order "[{\"productId\":\"$EG\",\"quantity\":1,\"packId\":\"$TRAY2\"}]")" "sold out"
ok "but 12 pieces can still be ordered" "$(order "[{\"productId\":\"$EG\",\"quantity\":12}]")"
sql "delete from online_orders where account_id='$ANN'" >/dev/null
has "a tray plus 103 pieces is more than 132" "$(order "[{\"productId\":\"$EG\",\"quantity\":1,\"packId\":\"$TRAY2\"},{\"productId\":\"$EG\",\"quantity\":103}]")" "Only"
sql "delete from online_orders where account_id='$ANN'" >/dev/null
eq "paid orders copy the pack" "$(sql "select count(*) from pg_proc where proname in ('confirm_online_order_payment','fn_settle_online_order_airtel','fn_settle_online_order_card') and prosrc like '%pack_id, pack_name, pack_size%'")" "3"
S6=$(id_of "$(sql "insert into transactions (business_id,total,tax,final_total,amount_paid,payment_method,staff_name) values ('$B1',450,0,450,450,'Cash','Carl') returning id")")
as owner "update product_packs set deleted_at = now() where id='$TRAY2'" >/dev/null
ok "a copied line keeps a removed pack" "$(sql "select set_config('app.copy_line_pack','on',false); insert into transaction_items (transaction_id,product_id,product_name,unit_price,quantity,discount_percentage,line_total,pack_id,pack_name,pack_size) values ('$S6','$EG','Eggs',450,1,0,450,'$TRAY2','Tray',30)")"
eq "and moves 30" "$(stock $EG)" "102"

echo "--- buying in boxes"
TB=d6300000-0000-0000-0000-000000000000   # Tablets: piece 30.00, cost 18.00
sql "insert into products (id, business_id, name, category, price, cost, stock, unit) values ('$TB','$B1','Tablets','Pharmacy',30,18,0,'piece')
  on conflict (id) do update set deleted_at = null; delete from product_packs where product_id='$TB';" >/dev/null
setstock $TB 0
BOX=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$TB','Box',100,2800) returning id")")
PO=$(id_of "$(sql "insert into purchases (business_id, supplier_name, status, total_amount) values ('$B1','Pharma Ltd','Ordered',20000) returning id")")
PI=$(id_of "$(sql "insert into purchase_items (purchase_id, name, quantity, unit, price, product_id, pack_id) values ('$PO','Tablets',10,'piece',2000,'$TB','$BOX') returning id")")
eq "purchase line keeps the box" "$(sql "select pack_name || ',' || trim_scale(pack_size) from purchase_items where id='$PI'")" "Box,100"
ok "receive 10 boxes" "$(as owner "select receive_purchase_lines('$PO', '[{\"itemId\":\"$PI\",\"received\":10}]'::jsonb, null, true)")"
eq "stock +1,000" "$(stock $TB)" "1000"
eq "cost per piece 20.00" "$(sql "select cost from products where id='$TB'")" "20.00"
eq "receipt line keeps the box" "$(sql "select pack_name || ',' || trim_scale(qty_received) from purchase_receipt_lines where purchase_item_id='$PI'")" "Box,10"
ok "supplier return of 50 tablets" "$(as owner "select create_supplier_return('$B1', jsonb_build_object('purchaseId','$PO','supplierName','Pharma Ltd','reason','damaged','lines',jsonb_build_array(jsonb_build_object('productId','$TB','quantity',50))))")"
eq "return takes 50" "$(stock $TB)" "950"
eq "return cost per piece from the box price" "$(sql "select unit_cost from supplier_return_lines where product_id='$TB' order by ctid desc limit 1")" "20.00"

echo "--- receive 1 box of 30 at 1000 (a business of its own: the cost per piece rounds, so its shelf is 0.10 under its books)"
B2=b9600000-0000-0000-0000-000000000000; T2=d6400000-0000-0000-0000-000000000000
sql "insert into businesses (id, name) select '$B2','Packs rounding' where not exists (select 1 from businesses where id='$B2');
insert into business_memberships (business_id, user_id, role, status) values ('$B2','00000000-0000-0000-0000-0000000000a0','Owner','Active') on conflict do nothing;
insert into products (id, business_id, name, category, price, cost, stock, unit) values ('$T2','$B2','Syrup','Pharmacy',40,30,0,'piece') on conflict (id) do update set deleted_at = null; update product_packs set deleted_at = now() where product_id='$T2' and deleted_at is null" >/dev/null
BX2=$(id_of "$(sql "insert into product_packs (business_id, product_id, name, size, price) values ('$B2','$T2','Box',30,1100) returning id")")
PO2=$(id_of "$(sql "insert into purchases (business_id, supplier_name, status, total_amount) values ('$B2','Pharma Ltd','Ordered',1000) returning id")")
PI2=$(id_of "$(sql "insert into purchase_items (purchase_id, name, quantity, unit, price, product_id, pack_id) values ('$PO2','Syrup',1,'piece',1000,'$T2','$BX2') returning id")")
ok "receive it" "$(sql "select receive_purchase_lines('$PO2', '[{\"itemId\":\"$PI2\",\"received\":1}]'::jsonb, null, true)")"
eq "receive 1 box of 30 at 1000: cost 33.33" "$(sql "select cost from products where id='$T2'")" "33.33"
eq "the purchase money stays 1000.00" "$(sql "select trim_scale(quantity * price) from purchase_items where id='$PI2'")" "1000"

echo "--- quotes, orders, deliveries, invoices"
setstock $EG 132
TRAY3=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Crate',60,880) returning id")")
ORD=$(id_of "$(sql "insert into sales_orders (business_id, number, customer_name, order_date) values ('$B1','SO-PK-$RANDOM','Hotel',current_date) returning id")")
sql "insert into sales_order_lines (order_id, business_id, product_id, name, quantity, unit_price, line_net, line_vat, line_total, pack_id) values ('$ORD','$B1','$EG','Eggs',2,880,1760,0,1760,'$TRAY3')" >/dev/null
DN=$(as owner "select deliver_sales_order('$ORD', null, null)")
ok "deliver 2 crates" "$DN"
eq "delivery takes 120" "$(stock $EG)" "12"
eq "delivery line: pack and cost per crate" "$(sql "select pack_name || ',' || trim_scale(pack_size) || ',' || unit_cost from sales_delivery_lines where order_line_id in (select id from sales_order_lines where order_id='$ORD')")" "Crate,60,720.00"
ok "undo the delivery" "$(as owner "select cancel_sales_delivery('$(id_of "$DN")', 'wrong')")"
eq "undo gives back 120" "$(stock $EG)" "132"

echo "--- promotions count pieces"
eq "promo cart counts 60 for 2 trays" "$(sql "select prosrc like '%x.quantity * COALESCE(pk.size, 1)%' from pg_proc where proname='fn_promo_evaluate'")" "t"

echo "--- tax lines keep the pack"
TRAY4=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Tray',30,450) returning id")")
S7=$(id_of "$(sale $EG 1 450 $TRAY4)")
eq "kra line carries pack" "$(sql "select coalesce(pack_name,'-') || ',' || trim_scale(pack_size) from kra_tax_lines where source_id='$S7' and product_id='$EG'")" "Tray,30"
eq "the KRA month file names the tray" "$(sql "select item_name from kra_tax_lines where source_id='$S7' and product_id='$EG'")" "Eggs, Tray (30)"

echo "--- a quote keeps its pack, and so does the order made from it"
QT=$(id_of "$(as owner "select save_quote('$B1', null, '{\"customerName\":\"Ann\",\"lines\":[{\"productId\":\"$EG\",\"name\":\"Eggs\",\"quantity\":2,\"unitPrice\":450,\"packId\":\"$TRAY4\"}]}'::jsonb)")")
eq "quote line has the tray" "$(sql "select pack_name || ',' || trim_scale(pack_size) || ',' || line_total from quote_lines where quote_id='$QT'")" "Tray,30,900.00"
QO=$(id_of "$(as owner "select quote_to_order('$QT')")")
eq "order line has the tray" "$(sql "select pack_name || ',' || trim_scale(pack_size) from sales_order_lines where order_id='$QO'")" "Tray,30"

echo "--- the emailed receipt names the pack"
eq "receipt paper line has the pack" "$(sql "select (x->'pack'->>'name') || ',' || (x->'pack'->>'size') || ',' || trim_scale((x->>'quantity')::numeric) from jsonb_array_elements(fn_receipt_paper('$S7')->'sale'->'items') x")" "Tray,30,1"

echo "--- the saved website cart keeps the pack, and its reminder prices the tray"
sql "delete from website_carts where account_id='$ANN'; delete from email_outbox where kind='cart_reminder' and to_email='ann6@t.test'; delete from online_orders where account_id='$ANN'; delete from email_automations where business_id='$B1' and kind='cart_reminder'" >/dev/null
ok "save a cart with a tray" "$(as ann "select save_my_cart('[{\"productId\":\"$EG\",\"quantity\":2,\"packId\":\"$TRAY4\"},{\"productId\":\"$EG\",\"quantity\":3}]'::jsonb)")"
eq "saved lines keep the pack" "$(sql "select string_agg(coalesce(x->>'packId','-'), ',' order by o) from website_carts, jsonb_array_elements(lines) with ordinality t(x,o) where account_id='$ANN'")" "$TRAY4,-"
sql "update website_carts set updated_at = now() - interval '4 hours' where account_id='$ANN'; select fn_queue_cart_reminders()" >/dev/null
eq "reminder names the tray at its price" "$(sql "select string_agg((x->>'name') || ' ' || (x->>'lineTotal'), '; ' order by o) || ' = ' || (payload->>'total') from email_outbox, jsonb_array_elements(payload->'items') with ordinality t(x,o) where kind='cart_reminder' and to_email='ann6@t.test' group by payload")" "Eggs, Tray (30) 900.00; Eggs 48.00 = 948.00"

echo "--- review fixes (20261231094)"
setstock $EG 132
TRAY5=$(sql "select id from product_packs where product_id='$EG' and deleted_at is null and name='Tray' limit 1")
[ -z "$TRAY5" ] && TRAY5=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Tray',30,450) returning id")")
S8=$(id_of "$(sale $EG 2 450 $TRAY5)")
L8=$(sql "select id from transaction_items where transaction_id='$S8'")
has "half a tray can't be refunded" "$(as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$S8','settlement','refund','method','Cash','reason','test','returnStock',true,'lines',jsonb_build_array(jsonb_build_object('transactionItemId','$L8','quantity',0.5))))")" "whole"
eq "the refund sheet names the tray" "$(as owner "select sale_refund_lines('$S8')->'lines'->0->>'name'")" "Eggs, Tray (30)"
has "a unit change is refused while packs exist" "$(as owner "select change_product_unit('$EG', 'dozen')")" "packs"
eq "the promotion check at commit counts pieces" "$(sql "select prosrc like '%''pack_id'', pack_id%' from pg_proc where proname='fn_sale_promotion_commit'")" "t"
eq "regular order days have no pack trigger" "$(sql "select count(*) from pg_trigger where tgrelid='public.regular_order_days'::regclass and tgname='trg_00_line_pack'")" "0"
# An offline sale rung up before the tray was removed still syncs, taking its pieces.
OFF=$(id_of "$(sql "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$EG','Flat',20,300) returning id")")
sql "update product_packs set deleted_at = now() where id='$OFF'" >/dev/null
S9=$(id_of "$(sql "insert into transactions (business_id,total,tax,final_total,amount_paid,payment_method,staff_name) values ('$B1',300,0,300,300,'Cash','Carl') returning id")")
B9=$(stock $EG)
ok "an offline line with a removed pack syncs" "$(as owner "insert into transaction_items (transaction_id,product_id,product_name,unit_price,quantity,discount_percentage,line_total,pack_id) values ('$S9','$EG','Eggs',300,1,0,300,'$OFF')")"
eq "and takes the flat's 20 pieces" "$(python3 -c "print(float($B9) - float($(stock $EG)))")" "20.0"
has "but a website order with a removed pack is refused" "$(order "[{\"productId\":\"$EG\",\"quantity\":1,\"packId\":\"$OFF\"}]")" "no longer"
sql "delete from online_orders where account_id='$ANN'" >/dev/null
MT=d6500000-0000-0000-0000-000000000000
sql "insert into products (id, business_id, name, category, price, cost, stock, unit) values ('$MT','$B1','Samosa','Food',50,20,0,'piece') on conflict (id) do update set deleted_at = null; update products set made_to_order = true where id='$MT'; update product_packs set deleted_at = now() where product_id='$MT' and deleted_at is null" >/dev/null
BX=$(id_of "$(sql "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$MT','Box',6,280) returning id")")
has "a made-to-order product sells by the piece only" "$(sale $MT 1 280 $BX)" "by the piece"
eq "the website shows a made-to-order product without packs" "$(sql "select coalesce(jsonb_array_length(e->'packs')::text, 'none') from jsonb_array_elements(fn_public_storefront_data('mainshop')->'products') e where e->>'id'='$MT'")" "0"
QT2=$(id_of "$(as owner "select save_quote('$B1', null, '{\"customerName\":\"Ann\",\"lines\":[{\"productId\":\"$EG\",\"name\":\"Eggs\",\"quantity\":1,\"unitPrice\":450,\"packId\":\"$TRAY5\"}]}'::jsonb)")")
eq "quote to order switches the copy setting off again" "$(as owner "with q as materialized (select quote_to_order('$QT2') id) select coalesce(nullif(current_setting('app.copy_line_pack', true), ''), 'off') from q")" "off"

echo "--- a half and a quarter litre: count in ml (quantities keep 1 decimal)"
ML=d6600000-0000-0000-0000-000000000000
sql "insert into products (id, business_id, name, category, price, cost, stock, unit) values ('$ML','$B1','Mala','Dairy',160,100,0,'L') on conflict (id) do update set deleted_at = null, price = 160, cost = 100, unit = 'L'; update product_packs set deleted_at = now() where product_id='$ML' and deleted_at is null" >/dev/null
setstock $ML 10
has "a 0.25 litre pack is refused" "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$ML','Quarter',0.25,50)")" "ERROR"
ok "owner counts Mala in ml" "$(as owner "select change_product_unit('$ML','ml')")"
eq "10 L is 10000 ml at 0.16, cost 0.10" "$(sql "select trim_scale(stock) || ',' || price || ',' || cost from products where id='$ML'")" "10000,0.16,0.10"
LTR=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$ML','1 L',1000,160) returning id")")
HALF=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$ML','Half',500,80) returning id")")
QTR=$(id_of "$(as owner "insert into product_packs (business_id, product_id, name, size, price) values ('$B1','$ML','Quarter',250,50) returning id")")
ok "packs 1 L, Half and Quarter added" "$LTR$HALF$QTR"
S10=$(id_of "$(sale $ML 3 50 $QTR)")
ok "3 quarters sold" "$S10"
eq "stock 9250 ml" "$(stock $ML)" "9250"
eq "line: Quarter 250, cost 25.00, total 150.00" "$(item $S10 "pack_name || ',' || trim_scale(pack_size) || ',' || unit_cost || ',' || line_total")" "Quarter,250,25.00,150.00"
eq "sale books balance" "$(sql "select sum(l.debit)-sum(l.credit) from acc_lines l join acc_entries e on e.id=l.entry_id where e.source_id='$S10'")" "0.00"
S11=$(id_of "$(sale $ML 1 80 $HALF)")
eq "a Half leaves 8750 ml" "$(stock $ML)" "8750"

echo; echo "passed $PASS, failed $FAIL"; [ $FAIL -eq 0 ]
