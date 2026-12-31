#!/bin/bash
# 20261231075: one company's records from a backup when what they link to is gone.
# Runs inside one transaction that is rolled back, on any database with the schema, e.g.
#   PSQL="docker exec -i -e PGPASSWORD=restore denso-restore psql -h 127.0.0.1 -U supabase_admin -d fakelive" \
#     bash supabase/tests/records/restore_company_links_test.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/records/restore_company_links_test.sh
set -u
# The runner (scripts/run-db-tests.sh) sets DB to the database built from the migrations.
PSQL="${PSQL:-docker exec -i ${C:-supabase_db_isms-seedtest} psql -U postgres -d ${DB:-postgres}}"
OUT=$($PSQL -At -v ON_ERROR_STOP=1 2>&1 <<'SQL'
BEGIN;
SET session_replication_role = replica;  -- seed rows without the app's triggers
INSERT INTO public.tenants (id, name) VALUES ('ee000000-0000-0000-0000-000000000001', 'Links test co');
INSERT INTO public.businesses (id, name, tenant_id) VALUES ('ee000000-0000-0000-0000-000000000002', 'Links test', 'ee000000-0000-0000-0000-000000000001');
SET session_replication_role = origin;
-- Backup rows: a product whose supplier is gone, a staff member whose shift is gone, a product whose
-- supplier comes back in the same restore.
CREATE TEMP TABLE restore_in (LIKE public.suppliers INCLUDING DEFAULTS);
INSERT INTO restore_in (id, business_id, name, phone, product_supplied)
VALUES ('ee000000-0000-0000-0000-000000000010', 'ee000000-0000-0000-0000-000000000002', 'Back supplier', '0700000010', 'Milk');
SELECT 'S ' || public.backup_restore_company_merge('suppliers', 'ee000000-0000-0000-0000-000000000001', true)::text;
DROP TABLE restore_in;
CREATE TEMP TABLE restore_in (LIKE public.products INCLUDING DEFAULTS);
INSERT INTO restore_in (id, business_id, name, category, price, preferred_supplier_id) VALUES
  ('ee000000-0000-0000-0000-000000000020', 'ee000000-0000-0000-0000-000000000002', 'Gone supplier milk', 'Dairy', 60, 'ee000000-0000-0000-0000-0000000000ff'),
  ('ee000000-0000-0000-0000-000000000021', 'ee000000-0000-0000-0000-000000000002', 'Kept supplier milk', 'Dairy', 60, 'ee000000-0000-0000-0000-000000000010');
SELECT 'P ' || public.backup_restore_company_merge('products', 'ee000000-0000-0000-0000-000000000001', true)::text;
DROP TABLE restore_in;
CREATE TEMP TABLE restore_in (LIKE public.employees INCLUDING DEFAULTS);
INSERT INTO restore_in (id, business_id, name, active_shift_id)
VALUES ('ee000000-0000-0000-0000-000000000030', 'ee000000-0000-0000-0000-000000000002', 'Gone shift', 'ee000000-0000-0000-0000-0000000000fe');
SELECT 'E ' || public.backup_restore_company_merge('employees', 'ee000000-0000-0000-0000-000000000001', true)::text;
SELECT 'gone=' || coalesce((SELECT preferred_supplier_id::text FROM public.products WHERE id = 'ee000000-0000-0000-0000-000000000020'), 'empty')
    || ' kept=' || coalesce((SELECT preferred_supplier_id::text FROM public.products WHERE id = 'ee000000-0000-0000-0000-000000000021'), 'empty')
    || ' shift=' || coalesce((SELECT active_shift_id::text FROM public.employees WHERE id = 'ee000000-0000-0000-0000-000000000030'), 'empty');
ROLLBACK;
SQL
)
PASS=0; FAIL=0
check() { if grep -q -- "$2" <<<"$OUT"; then echo "PASS $1"; PASS=$((PASS+1)); else echo "FAIL $1 (wanted: $2)"; FAIL=$((FAIL+1)); fi; }
check "no error" "^gone="
check "supplier brought back" '^S .*"inserted": 1'
check "both products brought back" '^P .*"inserted": 2'
check "one product link emptied" '^P .*"links_cleared": 1'
check "staff brought back" '^E .*"inserted": 1'
check "link to a gone supplier is empty" "gone=empty"
check "link to a supplier brought back is kept" "kept=ee000000-0000-0000-0000-000000000010"
check "link to a gone shift is empty" "shift=empty"
[ "$FAIL" -eq 0 ] || echo "$OUT"
echo "$PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
