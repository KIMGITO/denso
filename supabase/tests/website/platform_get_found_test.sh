#!/bin/bash
# 20261231002: the platform's own "Get found" (Console > Settings): what Google and Bing show for
# the platform address, recorded by a platform admin only, and the platform's IndexNow key.
# Made-up .test names only. Local test build, never live.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/platform_get_found_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
anon(){ sql "SET role anon; $1"; }

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated'),
 ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
delete from platform_search_status;" >/dev/null

echo "--- the platform's IndexNow key"
eq "the platform has a 32-letter key" "$(sql "select length(indexnow_key) from platform_settings where id")" "32"
eq "the public site answer carries it (it is served at /<key>.txt anyway)" "$(anon "select get_platform_site()->>'indexnowKey'")" "$(sql "select indexnow_key from platform_settings where id")"

echo "--- recording what Google shows"
has "a stranger can't record a status" "$(as stranger "select platform_search_status_set('google','indexed',null)")" "Only a platform admin"
has "a made-up status is refused" "$(as admin "select platform_search_status_set('google','listed',null)")" "ERROR"
has "IndexNow can't be typed in by hand" "$(as admin "select platform_search_status_set('indexnow','submitted',null)")" "Choose Google or Bing"
as admin "select platform_search_status_set('google','submitted','sitemap sent')" >/dev/null
as admin "select platform_search_status_set('google','indexed',null)" >/dev/null
eq "the latest status replaces the earlier one" "$(sql "select string_agg(engine||':'||status, ',') from platform_search_status")" "google:indexed"
eq "a platform admin reads it" "$(as admin "select count(*) from platform_search_status")" "1"
eq "a stranger reads nothing" "$(as stranger "select count(*) from platform_search_status")" "0"
eq "anonymous reads nothing" "$(anon "select count(*) from platform_search_status" 2>&1 | grep -c 'permission denied')" "1"
has "nobody writes the table directly" "$(as admin "update platform_search_status set status='error' returning 1")" "permission denied"

echo
echo "platform_get_found: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
