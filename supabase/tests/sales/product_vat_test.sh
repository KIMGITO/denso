#!/bin/bash
# VAT per product (20261231058): each product has a KRA tax type, a sale line keeps the type it was
# sold with, and regular orders charge VAT per product like the till.
#   C=supabase_db_isms-seedtest DB=vat_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=vat_test bash supabase/tests/sales/product_vat_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }

echo "--- product types"
eq "existing products default to VAT 16%" "$(sql "select vat_type from products where id='$BR'")" "B"
has "an unknown type is refused" "$(sql "update products set vat_type='X' where id='$BR'")" "products_vat_type_check"
eq "rates: B 16, E 8, C 0, A 0" "$(sql "select string_agg(fn_vat_rate(t)::int::text, ',' order by n) from unnest(array['B','E','C','A']) with ordinality u(t,n)")" "16,8,0,0"
ok "the owner can mark bread zero-rated" "$(as owner "update products set vat_type='C' where id='$BR'")"

echo "--- a sale line keeps the type it was sold with"
T=$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":50,\"discount\":0,\"tax\":0,\"final_total\":50,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":1,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)")
S=$(id_of "$T")
eq "line type copied from the product" "$(sql "select vat_type from transaction_items where transaction_id='$S'")" "C"
sql "update products set vat_type='B' where id='$BR'" >/dev/null
eq "changing the product later leaves the sale alone" "$(sql "select vat_type from transaction_items where transaction_id='$S'")" "C"

echo "--- regular orders charge VAT per product"
has "deliver_regular_orders works VAT out per product" "$(sql "select pg_get_functiondef('public.deliver_regular_orders(uuid, uuid, date, jsonb, text, text, numeric, text, text, text)'::regprocedure)")" "fn_vat_rate(p.vat_type)"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
