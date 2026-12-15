#!/bin/bash
# The kra-month-file function against a throwaway test database: who may download, the file opens
# as a spreadsheet with its five sheets, and a month is submitted once. Storage is not stood in for,
# so the submitted file is not kept here (the function logs that and still answers).
# Needs docker, deno and python3. Not part of CI.
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/kra_month_file_local.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
REST=${C/_db_/_rest_}; STAND=56441; PGREST=56442; FN=56443
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000; BR=d3000000-0000-0000-0000-000000000000
envof(){ docker inspect "$REST" --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n "s/^$1=//p"; }
export JWT_SECRET=$(envof PGRST_JWT_SECRET)
[[ $JWT_SECRET == \{* ]] && JWT_SECRET=$(python3 -c 'import json,os,base64
for k in json.loads(os.environ["JWT_SECRET"])["keys"]:
    if k["kty"]=="oct": print(base64.urlsafe_b64decode(k["k"]+"==").decode())')
URI=$(envof PGRST_DB_URI); NET=$(docker inspect "$REST" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
LOG=$(mktemp -d)
docker run -d --rm --name denso-kra-file-rest --network "$NET" -p 127.0.0.1:$PGREST:3000 -e PGRST_DB_URI="${URI%/*}/$DB" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$(envof PGRST_JWT_SECRET)" "$(docker inspect "$REST" --format '{{.Config.Image}}')" >/dev/null || exit 1
deno run -A "$HERE/digitax_stand.ts" serve $STAND $PGREST > "$LOG/stand" 2>&1 & P1=$!
tok(){ deno run -A "$HERE/digitax_stand.ts" token "$1" "$2"; }
SERVICE=$(tok service_role 00000000-0000-0000-0000-000000000000); OWNER=$(tok authenticated ${UID_OF[owner]}); CASHIER=$(tok authenticated ${UID_OF[cash]})
SUPABASE_URL=http://localhost:$STAND SUPABASE_ANON_KEY=$(tok anon 00000000-0000-0000-0000-000000000000) SUPABASE_SERVICE_ROLE_KEY=$SERVICE \
  DENO_SERVE_ADDRESS=tcp:127.0.0.1:$FN deno run -A "$HERE/../../functions/kra-month-file/index.ts" > "$LOG/fn" 2>&1 & P2=$!
trap 'kill $P1 $P2 2>/dev/null; docker stop denso-kra-file-rest >/dev/null; echo "function log: $LOG/fn"' EXIT
for _ in $(seq 60); do curl -s -o /dev/null "http://127.0.0.1:$FN" && curl -sf -o /dev/null "http://127.0.0.1:$PGREST" && break; sleep 1; done
fn(){ curl -s -m 100 -H "Authorization: Bearer $1" -H 'Content-Type: application/json' --data-binary @- "http://127.0.0.1:$FN" <<<"$2"; }
val(){ python3 -c 'import sys,json; print(json.load(sys.stdin).get(sys.argv[1]))' "$1"; }
for who in owner cash; do
  sql "set session_replication_role=replica; insert into auth.users (id,email,aud,role) values ('${UID_OF[$who]}','$who@example.com','authenticated','authenticated') on conflict do nothing;
       insert into auth.sessions (id,user_id,created_at) values ('${UID_OF[$who]}','${UID_OF[$who]}',now()) on conflict do nothing" >/dev/null
done

as owner "select kra_save_tax_profile('$B1', true, 'P051234567X', 1.5)" >/dev/null
as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":100,\"discount\":0,\"tax\":16,\"final_total\":116,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[{\"product_id\":\"$BR\",\"product_name\":\"Bread\",\"quantity\":2,\"unit_price\":50,\"discount_percentage\":0}]'::jsonb)" >/dev/null
CUR=$(sql "select to_char(now() at time zone 'Africa/Nairobi', 'YYYY-MM')")
PREV=$(sql "select to_char((now() at time zone 'Africa/Nairobi') - interval '1 month', 'YYYY-MM')")

echo "--- downloading"
has "a cashier can't download" "$(fn "$CASHIER" "{\"businessId\":\"$B1\",\"month\":\"$CUR\"}")" "does not allow"
has "a bad month is refused" "$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"2026-13\"}")" "Choose a month"
R=$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"$CUR\"}")
eq "the owner gets this month's file" "$(val success <<<"$R")" "True"
val file <<<"$R" | base64 -d > "$LOG/kra.xlsx"
eq "it is a spreadsheet with five sheets" "$(python3 -c 'import zipfile,sys,re
z=zipfile.ZipFile(sys.argv[1]); print(len([n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n)]))' "$LOG/kra.xlsx")" "5"
has "its name names the month" "$(val name <<<"$R")" "$CUR.xlsx"
if command -v libreoffice >/dev/null; then
  ok "LibreOffice opens it" "$(cd "$LOG" && timeout 120 libreoffice --headless --convert-to csv kra.xlsx >/dev/null 2>&1 && echo opened || echo ERROR)"
fi

echo "--- submitting"
has "this month can't be submitted yet" "$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"$CUR\",\"submit\":true}")" "has not ended"
has "a cashier can't submit" "$(fn "$CASHIER" "{\"businessId\":\"$B1\",\"month\":\"$PREV\",\"submit\":true}")" "does not allow"
R=$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"$PREV\",\"submit\":true}")
eq "the owner submits last month" "$(val success <<<"$R")" "True"
eq "the month is locked, by the owner" "$(sql "select status||','||(submitted_by is not null) from kra_tax_months where business_id='$B1' and tax_month='$PREV-01'")" "submitted,true"
has "it can't be submitted twice" "$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"$PREV\",\"submit\":true}")" "already marked"

echo "--- a month of more than 1,000 lines comes out whole"
sql "insert into kra_tax_lines (business_id, kind, source_id, line_key, doc_number, occurred_at, tax_month, reported_month, item_name, quantity, unit_price, vat_type, taxable, vat, total)
     select '$B1', 'sale', gen_random_uuid(), 'x', 'TXN-L' || g, '$PREV-15 12:00+03', '$PREV-01', '$PREV-01', 'Bread', 1, 58, 'B', 50, 8, 58 from generate_series(1, 1100) g" >/dev/null
R=$(fn "$OWNER" "{\"businessId\":\"$B1\",\"month\":\"$CUR\"}")
val file <<<"$R" | base64 -d > "$LOG/big.xlsx"
eq "all 1,100 late lines are on Corrections" "$(python3 -c 'import zipfile,sys,re
z=zipfile.ZipFile(sys.argv[1]); x=z.read("xl/worksheets/sheet5.xml").decode(); print(len(re.findall(r"<row ", x)) - 1)' "$LOG/big.xlsx")" "1100"

echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" = 0 ]
