#!/bin/bash
# Website looks (20261231002): the look part, its checks, the new slide and card choices, the
# starting-style seed, and that nothing a visitor sees changes before Publish.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/site_look_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
M=$(cd "$HERE/../../migrations" && pwd)
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
rev(){ as owner "select (website_draft_get('$1')->>'revision')"; }
save(){ as "$1" "select website_draft_save('$2', '$3'::jsonb, $4)"; }
live(){ sql "SET role anon; select get_public_storefront('$1')$2"; }

sql "update businesses set website_slug='mainshop' where id='$B1'; update businesses set website_slug='branchtwo' where id='$B2';
update tenant_subscriptions set plan_code='pro_plus', status='active' where tenant_id in (select tenant_id from businesses where id in ('$B1','$B2'));
insert into website_settings (business_id, hero_slides) values ('$B1', '[]') on conflict do nothing;
delete from website_published where business_id in ('$B1','$B2'); delete from website_versions where business_id in ('$B1','$B2');
delete from website_drafts where business_id in ('$B1','$B2'); delete from website_preview_links;
update website_settings set look=null, home=null, hero_slides='[]', ad_cards='[]' where business_id in ('$B1','$B2');" >/dev/null

echo "--- the migration runs twice"
out=$(docker exec -i $C psql -U postgres -q -d $DB -v ON_ERROR_STOP=1 -1 < "$M/20261231002_website_looks.sql" 2>&1 | grep ERROR || true)
eq "migration is repeatable" "$out" ""

echo "--- saving a look"
ok "owner saves a look" "$(save owner $B1 '{"look":{"banner":{"arrows":"pill"}}}' 0)"
has "cashier is refused" "$(save cash $B2 '{"look":{"banner":{"arrows":"pill"}}}' 0)" "permission"
has "unknown arrow refused" "$(save owner $B1 '{"look":{"banner":{"arrows":"star"}}}' 1)" "look"
echo "--- footer rules"
bad(){ has "$1" "$(save owner $B1 "$2" $(rev $B1))" "not allowed"; }
bad "unsafe footer link refused" '{"look":{"footer":{"columns":[{"source":"own","links":[{"label":"x","href":"javascript:alert(1)"}]}]}}}'
bad "http footer link refused" '{"look":{"footer":{"columns":[{"source":"own","links":[{"label":"x","href":"http://x.com"}]}]}}}'
bad "powered by cannot be set" '{"look":{"footer":{"poweredBy":false}}}'
bad "legal links cannot be set" '{"look":{"footer":{"legal":[]}}}'
bad "5 columns refused" '{"look":{"footer":{"columns":[{"source":"shop"},{"source":"care"},{"source":"account"},{"source":"company"},{"source":"own"}]}}}'
bad "links only on own columns" '{"look":{"footer":{"columns":[{"source":"shop","links":[{"label":"a","href":"/a"}]}]}}}'
bad "about over 200 characters" "{\"look\":{\"footer\":{\"about\":\"$(printf 'x%.0s' {1..201})\"}}}"
ok "a good footer is accepted" "$(save owner $B1 '{"look":{"footer":{"layout":"bigname","columns":[{"source":"own","title":"Help","links":[{"label":"About","href":"/about"},{"label":"Blog","href":"https://x.com/b"}]},{"source":"shop","hidden":true}],"contact":{"phone":false},"social":true,"about":"Hello"}}}' $(rev $B1))"

echo "--- slide and card choices"
SL='{"id":"a","title":"T","images":["https://x.com/p.png"]'
ok "slide background accepted" "$(save owner $B1 "{\"heroSlides\":[$SL,\"side\":\"background\",\"align\":\"centre\",\"place\":\"top\"}]}" $(rev $B1))"
has "slide align 'middle' refused" "$(save owner $B1 "{\"heroSlides\":[$SL,\"align\":\"middle\"}]}" $(rev $B1))" "banner slide"
CD='{"kind":"poster","title":"T"'
ok "card picture top accepted" "$(save owner $B1 "{\"adCards\":[$CD,\"picture\":\"top\",\"textPlace\":\"bottom\"}]}" $(rev $B1))"
has "card picture 'sideways' refused" "$(save owner $B1 "{\"adCards\":[$CD,\"picture\":\"sideways\"}]}" $(rev $B1))" "advert"

echo "--- publish and seed"
ok "look saved" "$(save owner $B1 '{"look":{"banner":{"arrows":"pill"}}}' $(rev $B1))"
eq "nothing changes before publish" "$(live mainshop "->'look'")" ""
ok "owner publishes" "$(as owner "select website_publish('$B1', $(rev $B1))")"
eq "live look after publish" "$(live mainshop "->'look'->'banner'->>'arrows'")" "pill"
SEED=$(sql "select fn_website_look_seed('$B1')")
eq "seed is on the storefront" "$(live mainshop "->>'lookSeed'")" "$SEED"
eq "seed differs between shops" "$([ "$SEED" != "$(sql "select fn_website_look_seed('$B2')")" ] && echo yes)" "yes"
eq "the business id is not on the storefront" "$(sql "SET role anon; select position('$B1' in get_public_storefront('mainshop')::text)")" "0"
has "the draft reply carries the seed" "$(as owner "select website_draft_get('$B1')")" "\"lookSeed\": $SEED"

echo "--- old data"
eq "existing rows pass the new checks" "$(sql "select count(*) from website_settings where not fn_valid_hero_slides(hero_slides) or not fn_valid_ad_cards(ad_cards)")" "0"

echo
echo "passed $PASS, failed $FAIL"
[ "$FAIL" -eq 0 ]
