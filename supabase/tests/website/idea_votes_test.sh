#!/bin/bash
# Product ideas: shoppers vote for or against (20261231085). Shoppers see the total only; staff
# see how many were for and against; nobody writes the counts directly.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/idea_votes_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[ann]=a5200000-0000-0000-0000-000000000000
UID_OF[ben]=a5300000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
I=e5200000-0000-0000-0000-000000000000
sql "update businesses set website_slug='mainshop' where id='$B1';
insert into auth.users (id, email, aud, role) values ('${UID_OF[ann]}','ann.v@t.test','authenticated','authenticated'), ('${UID_OF[ben]}','ben.v@t.test','authenticated','authenticated') on conflict do nothing;
insert into customer_accounts (id, business_id, name, phone) values ('${UID_OF[ann]}','$B1','Ann Vote','0712520000'), ('${UID_OF[ben]}','$B1','Ben Vote','0712530000') on conflict do nothing;
delete from website_product_ideas where id='$I';
insert into website_product_ideas (id, business_id, kind, title, status) values ('$I','$B1','upcoming','Brown bread','open');" >/dev/null
counts(){ sql "select vote_count||' '||up_count||' '||down_count from website_product_ideas where id='$I'"; }

eq "ann votes for" "$(as ann "select (vote_product_idea_value('$I', 1))->>'votes'")" "1"
eq "ben votes against: total counts both" "$(as ben "select (vote_product_idea_value('$I', -1))->>'votes'")" "2"
eq "staff counts: total, for, against" "$(counts)" "2 1 1"
eq "ann changes her mind" "$(as ann "select (vote_product_idea_value('$I', -1))->>'myVote'")" "-1"
eq "one vote per person" "$(counts)" "2 0 2"
eq "ben takes his back" "$(as ben "select (vote_product_idea_value('$I', 0))->>'votes'")" "1"
eq "the old for-only call still works" "$(as ben "select (vote_product_idea('$I', true))->>'votes'")" "2"
eq "after it" "$(counts)" "2 1 1"

idea=$(as ann "select x from jsonb_array_elements(get_product_ideas('mainshop')) x where x->>'id'='$I'")
has "shoppers see the total" "$idea" '"votes": 2'
has "and their own vote" "$idea" '"myVote": -1'
eq "never the split" "$(grep -c 'up_count\|down_count' <<<"$idea")" "0"
has "shoppers can't read the table" "$(as ann "select count(*) from website_product_ideas")" "0"
sql "update website_product_ideas set up_count = 99, vote_count = 99 where id='$I'" >/dev/null
eq "counts can't be written directly" "$(counts)" "2 1 1"
has "a vote is for or against" "$(as ann "select vote_product_idea_value('$I', 5)")" "for or against"

echo "passed $PASS, failed $FAIL"
[ "$FAIL" -eq 0 ]
