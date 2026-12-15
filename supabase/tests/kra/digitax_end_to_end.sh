#!/bin/bash
# The whole DigiTax chain with real calls: a shop in a throwaway database connects with the key of
# our DigiTax TEST business, sells, refunds, restocks and loses goods; the kra-etims function sends
# it all, KRA's test system signs it, and DigiTax ends up holding the shop's stock.
# Needs the internet, docker, deno and DIGITAX_TEST_API_KEY (~/denso-secrets/test/digitax.txt).
# Leaves its sales and products in the DigiTax test business. Not part of CI.
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest DB=kra_test bash supabase/tests/kra/digitax_end_to_end.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
source "${DIGITAX_KEYS:-$HOME/denso-secrets/test/digitax.txt}"
REST=${C/_db_/_rest_}; STAND=56431; PGREST=56432; FN=56433
B1=b1000000-0000-0000-0000-000000000000; EMP=e2000000-0000-0000-0000-000000000000
envof(){ docker inspect "$REST" --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n "s/^$1=//p"; }
export JWT_SECRET=$(envof PGRST_JWT_SECRET)
# PostgREST takes a plain secret or a key set; the key set's shared key is the one that signs here.
[[ $JWT_SECRET == \{* ]] && JWT_SECRET=$(python3 -c 'import json,os,base64
for k in json.loads(os.environ["JWT_SECRET"])["keys"]:
    if k["kty"]=="oct": print(base64.urlsafe_b64decode(k["k"]+"==").decode())')
URI=$(envof PGRST_DB_URI); NET=$(docker inspect "$REST" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')
LOG=$(mktemp -d)
docker run -d --rm --name denso-digitax-rest --network "$NET" -p 127.0.0.1:$PGREST:3000 -e PGRST_DB_URI="${URI%/*}/$DB" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_EXTRA_SEARCH_PATH=public,extensions -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$(envof PGRST_JWT_SECRET)" "$(docker inspect "$REST" --format '{{.Config.Image}}')" >/dev/null || exit 1
deno run -A "$HERE/digitax_stand.ts" serve $STAND $PGREST > "$LOG/stand" 2>&1 & P1=$!
tok(){ deno run -A "$HERE/digitax_stand.ts" token "$1" "$2"; }
SERVICE=$(tok service_role 00000000-0000-0000-0000-000000000000); OWNER=$(tok authenticated ${UID_OF[owner]}); CASHIER=$(tok authenticated ${UID_OF[cash]})
SUPABASE_URL=http://localhost:$STAND SUPABASE_ANON_KEY=$(tok anon 00000000-0000-0000-0000-000000000000) SUPABASE_SERVICE_ROLE_KEY=$SERVICE \
  DENO_SERVE_ADDRESS=tcp:127.0.0.1:$FN deno run -A "$HERE/../../functions/kra-etims/index.ts" > "$LOG/fn" 2>&1 & P2=$!
trap 'kill $P1 $P2 2>/dev/null; docker stop denso-digitax-rest >/dev/null; echo "function log: $LOG/fn"' EXIT
for _ in $(seq 60); do curl -s -o /dev/null "http://127.0.0.1:$FN" && curl -sf -o /dev/null "http://127.0.0.1:$PGREST" && break; sleep 1; done

# The request body goes in on stdin, so the DigiTax key never shows in the process list.
fn(){ curl -s -m 100 -H "Authorization: Bearer $1" -H 'Content-Type: application/json' --data-binary @- "http://127.0.0.1:$FN" <<<"$2"; }
dtx(){ printf 'header = "X-API-Key: %s"\n' "$DIGITAX_TEST_API_KEY" | curl -s -m 60 -K - "https://api.digitax.tech/ke/v2$1"; }
val(){ python3 -c 'import sys,json
v=json.load(sys.stdin)
for k in sys.argv[1].split("."): v=v.get(k) if isinstance(v,dict) else None
print(v)' "$1"; }
id_of(){ grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$1" | head -1; }
product(){ id_of "$(sql "insert into products (business_id,name,category,price,cost,stock,unit,vat_type) values ('$B1','$1','Test',$2,1,$3,'$4','$5') returning id")"; }
line(){ echo "{\"product_id\":\"$1\",\"product_name\":\"$2\",\"quantity\":$3,\"unit_price\":$4,\"discount_percentage\":${5:-0}}"; }
sale(){ id_of "$(as cash "select record_till_sale('{\"business_id\":\"$B1\",\"total\":$1,\"discount\":$2,\"tax\":$3,\"final_total\":$4,\"payment_method\":\"Cash\",\"staff_name\":\"Carl\",\"staff_id\":\"$EMP\"}'::jsonb, '[$5]'::jsonb)")"; }
drain(){ sql "update kra_etims_receipts set next_attempt_at=now() where status<>'signed'; update kra_etims_credit_notes set next_attempt_at=now() where status<>'signed'; update kra_etims_stock set next_attempt_at=now() where status<>'synced'" >/dev/null; fn "$SERVICE" '{"action":"drain"}'; }
waits(){ sql "select (select count(*) from kra_etims_receipts where status<>'signed')+(select count(*) from kra_etims_credit_notes where status<>'signed')+(select count(*) from kra_etims_stock where status<>'synced')"; }
settle(){ for _ in 1 2 3 4 5 6; do drain >>"$LOG/drain"; [ "$(waits)" = 0 ] && return; sleep 4; done; }
held(){ dtx "/items/$(sql "select provider_item_id from kra_etims_items where item_key='$1'")" | val stock_quantity | awk '{print $1+0}'; }
same(){ eq "$1" "$(held "$2")" "$(sql "select stock from products where id='$2'" | awk '{print $1+0}')"; }

# Nothing left over from an earlier run.
sql "delete from kra_etims_credit_notes; delete from kra_etims_receipts; delete from kra_etims_settings; delete from kra_etims_secrets; delete from kra_etims_items; delete from kra_etims_stock" >/dev/null
sql "update products set stock=0" >/dev/null
# The app refuses a signed-out token, so each person gets a session (its id is their user id).
for who in owner cash; do
  sql "set session_replication_role=replica; insert into auth.users (id,email,aud,role) values ('${UID_OF[$who]}','$who@example.com','authenticated','authenticated') on conflict do nothing;
       insert into auth.sessions (id,user_id,created_at) values ('${UID_OF[$who]}','${UID_OF[$who]}',now()) on conflict do nothing" >/dev/null
done
SODA=$(product "Test soda" 100 20 pcs B); MILK=$(product "Test milk" 60 10.5 litres C); VEG=$(product "Test kale" 33.33 8 kg A)

echo "--- connecting"
T=$(sql "select tenant_id from businesses where id='$B1'")
addon(){ sql "update tenant_subscriptions set custom_limits = coalesce(custom_limits, '{}'::jsonb) || jsonb_build_object('modules', '$1'::jsonb) where tenant_id='$T'" >/dev/null; }
addon '[]'
has "without the automatic add-on, connecting is refused" "$(fn "$OWNER" "{\"action\":\"connect\",\"provider\":\"digitax\",\"businessId\":\"$B1\",\"apiKey\":\"$DIGITAX_TEST_API_KEY\"}")" "KRA_ADDON_REQUIRED"
addon '["kra_auto"]'
has "a live key is refused on the test system" "$(fn "$OWNER" "{\"action\":\"connect\",\"provider\":\"digitax\",\"businessId\":\"$B1\",\"apiKey\":\"ABC_LIVE_123\"}")" "only takes the key of a DigiTax test business"
has "a made-up key is refused by DigiTax" "$(fn "$OWNER" "{\"action\":\"connect\",\"provider\":\"digitax\",\"businessId\":\"$B1\",\"apiKey\":\"ABC_TEST_123\"}")" "did not accept this shop"
has "a cashier can't connect" "$(fn "$CASHIER" "{\"action\":\"connect\",\"provider\":\"digitax\",\"businessId\":\"$B1\",\"apiKey\":\"ABC_TEST_123\"}")" "role does not allow"
R=$(fn "$OWNER" "{\"action\":\"connect\",\"provider\":\"digitax\",\"businessId\":\"$B1\",\"apiKey\":\"$DIGITAX_TEST_API_KEY\"}")
eq "the owner connects with the shop's key" "$(val connected <<<"$R")" "True"
[ "$(val connected <<<"$R")" = True ] || { echo "$R"; exit 1; }
eq "the key never comes back to the app" "$(grep -cF "$DIGITAX_TEST_API_KEY" <<<"$R")" "0"
eq "the shop's three stocked products wait to be sent" "$(sql "select count(*) from kra_etims_stock where status='queued'")" "3"

# VAT is on once the business is VAT registered (20261231061).
ok "VAT is switched on" "$(as owner "select kra_save_tax_profile('$B1', true, 'P051234567X', 1.5)")"
ok "at 16%" "$(sql "update businesses set tax_percentage=16 where id='$B1'")"

echo "--- a sale before DigiTax has any stock, signed at the till"
S1=$(sale 293.33 10 14.40 297.73 "$(line $SODA 'Test soda' 1 100 10),$(line $MILK 'Test milk' 1.5 60),$(line $VEG 'Test kale' 1 33.33),$(line $MILK 'Test milk' 0.5 60),$(line $VEG 'Test kale' 1.2 33.33)" )
echo "sale 1: $S1"
R=$(fn "$CASHIER" "{\"action\":\"sign_sale\",\"businessId\":\"$B1\",\"transactionId\":\"$S1\"}")
eq "signed" "$(val receipt.status <<<"$R")" "signed"; [ "$(val success <<<"$R")" = True ] || echo "$R"
has "its QR link opens KRA's test system" "$(val receipt.qr_url <<<"$R")" "https://etims-sbx.kra.go.ke/"
D=$(dtx "/sales/$(val receipt.provider_sale_id <<<"$R")")
eq "DigiTax has what the customer paid" "$(python3 -c 'import sys,json
s=json.load(sys.stdin)["item_list"]; print(round(sum(i["total_amount"]-i["discount_amount"] for i in s),2), round(sum(i["tax_amount"] for i in s),2))' <<<"$D")" "297.73 14.4"
eq "soda 16%, milk zero-rated, kale exempt" "$(python3 -c 'import sys,json
print("".join(sorted(i["tax_type_code"] for i in json.load(sys.stdin)["item_list"])))' <<<"$D")" "ABC"
eq "asking again gives the same signature" "$(fn "$CASHIER" "{\"action\":\"sign_sale\",\"businessId\":\"$B1\",\"transactionId\":\"$S1\"}" | val receipt.rcpt_signature)" "$(val receipt.rcpt_signature <<<"$R")"

echo "--- the queue: a sale nobody opened, then the stock"
S2=$(sale 400 0 64 464 "$(line $SODA 'Test soda' 4 100)")
settle
eq "signed by the queue" "$(sql "select status from kra_etims_receipts where transaction_id='$S2'")" "signed"
eq "nothing is waiting" "$(waits)" "0"
same "DigiTax holds the shop's soda" $SODA; same "... milk" $MILK; same "... kale" $VEG

echo "--- a refund of 1 of the 4, not put back on the shelf"
LINE=$(sql "select id from transaction_items where transaction_id='$S2'")
CN=$(id_of "$(as owner "select create_credit_note('$B1', jsonb_build_object('transactionId','$S2','settlement','refund','method','Cash','reason','Flat','returnStock',false,'lines',jsonb_build_array(jsonb_build_object('transactionItemId','$LINE','quantity',1))))")")
settle; settle
eq "the refund is signed" "$(sql "select status from kra_etims_credit_notes where credit_note_id='$CN'")" "signed"
eq "for the 116.00 given back" "$(dtx "/sales/$(sql "select provider_sale_id from kra_etims_credit_notes where credit_note_id='$CN'")" | python3 -c 'import sys,json
print(sum(i["total_amount"]-i["discount_amount"] for i in json.load(sys.stdin)["item_list"]))')" "$(sql "select (sum(line_total))::float from credit_note_lines where credit_note_id='$CN'" | awk '{print $1}')"
same "DigiTax's soda still matches the shelf" $SODA

echo "--- a restock and breakages"
ok "a crate of soda arrives" "$(as owner "select restock_from_supplier('$SODA', 24, 60, null, 'Soda Co', null, null, 'New crate')")"
as owner "select adjust_stock_manually('$VEG','$EMP','Owner','Damage',2,'Spoiled')" >/dev/null
eq "a restock goes as a purchase, spoilage as a discard" "$(sql "select (select move_in from fn_kra_stock_target('$SODA'))||','||(select move_out from fn_kra_stock_target('$VEG'))")" "02,15"
settle
same "soda after the restock" $SODA; same "kale after the spoilage" $VEG

echo "--- restocked and sold at once, before the queue has told DigiTax"
as owner "select restock_from_supplier('$MILK', 30, 40, null, 'Dairy Co', null, null, 'Morning milk')" >/dev/null
S3=$(sale 1800 0 0 1800 "$(line $MILK 'Test milk' 30 60)")
eq "signed at the till" "$(fn "$CASHIER" "{\"action\":\"sign_sale\",\"businessId\":\"$B1\",\"transactionId\":\"$S3\"}" | val receipt.status)" "signed"
settle
same "and the milk ends equal" $MILK

echo "--- disconnecting"
eq "disconnected" "$(fn "$OWNER" "{\"action\":\"disconnect\",\"businessId\":\"$B1\"}" | val connected)" "False"
sql "update products set stock=stock+1 where id='$SODA'" >/dev/null
eq "stock changes are no longer queued" "$(sql "select count(*) from kra_etims_stock")" "0"
eq "the key is gone" "$(sql "select count(*) from kra_etims_secrets where business_id='$B1'")" "0"
echo; echo "passed $PASS, failed $FAIL"; [ "$FAIL" -eq 0 ]
