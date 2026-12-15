#!/bin/bash
# KRA tax status (20261231061): a business is VAT registered (with its KRA PIN) or on Turnover Tax.
# VAT is allowed once it is VAT registered, with or without a KRA connection.
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/kra_tax_profile_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
BR=d3000000-0000-0000-0000-000000000000   # Bread, 50.00

sql "delete from kra_etims_settings where business_id='$B1'; delete from kra_tax_profile where business_id='$B1'" >/dev/null

echo "--- no tax status: no VAT"
eq "VAT not allowed without a tax status" "$(sql "select vat_allowed('$B1')")" "f"

echo "--- VAT registered, no KRA connection"
ok "owner saves VAT registered with a PIN" "$(as owner "select kra_save_tax_profile('$B1', true, 'P051234567X', 1.5)")"
eq "VAT allowed" "$(sql "select vat_allowed('$B1')")" "t"
eq "the business tax switch follows" "$(sql "select is_tax_enabled from businesses where id='$B1'")" "t"
has "VAT registered needs a PIN" "$(as owner "select kra_save_tax_profile('$B1', true, null, 1.5)")" "KRA PIN"
has "a bad PIN is refused" "$(as owner "select kra_save_tax_profile('$B1', false, '12345', 1.5)")" "KRA PIN"
has "a cashier can't change it" "$(as cash "select kra_save_tax_profile('$B1', false, null, 1.5)")" "permission"
S=$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":50,\"discount\":0,\"tax\":8,\"final_total\":58,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":1,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)")
ID=$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$S" | head -1)
eq "a sale keeps its VAT without a KRA connection" "$(sql "select tax from transactions where id='$ID'")" "8.00"

echo "--- back to Turnover Tax"
ok "owner saves Turnover Tax" "$(as owner "select kra_save_tax_profile('$B1', false, null, 1.5)")"
eq "VAT not allowed" "$(sql "select vat_allowed('$B1')")" "f"
eq "the business tax switch follows" "$(sql "select is_tax_enabled from businesses where id='$B1'")" "f"
eq "a manager can see the KRA screen by default" "$(sql "select 'kra.view' = any(permissions) from role_default_permissions where role='Manager'")" "t"

echo "--- buyer PIN on a customer"
has "a bad buyer PIN is refused" "$(sql "update customers set kra_pin='nope' where business_id='$B1'")" "kra_pin"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
