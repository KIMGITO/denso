#!/bin/bash
# 20261226001: several own addresses per shop with one home, the old platform domain forwarding
# to the new one, SEO settings checks, search status, the opt-in shop directory and the
# business's own email sending domain. Made-up .test names only. Local test build, never live.
#   C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh
#   C=supabase_db_isms-seedtest bash supabase/tests/website/domains_seo_test.sh
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/../promotions/lib.sh"
UID_OF[admin]=a9000000-0000-0000-0000-000000000000
UID_OF[stranger]=a8000000-0000-0000-0000-000000000000
B1=b1000000-0000-0000-0000-000000000000
B2=b2000000-0000-0000-0000-000000000000
anon(){ sql "SET role anon; $1"; }
res(){ anon "select resolve_website_host('$1')$2"; }

sql "
INSERT INTO auth.users (id, email, aud, role) VALUES
 ('${UID_OF[admin]}','admin@t.test','authenticated','authenticated'),
 ('${UID_OF[stranger]}','stranger@t.test','authenticated','authenticated') ON CONFLICT DO NOTHING;
INSERT INTO public.users (id, auth_user_id, name, email) VALUES
 ('00000000-0000-0000-0000-0000000000a9','${UID_OF[admin]}','Pat Platform','admin@t.test') ON CONFLICT DO NOTHING;
INSERT INTO public.platform_admins (auth_user_id, name) VALUES ('${UID_OF[admin]}', 'Pat') ON CONFLICT DO NOTHING;
delete from website_domains; delete from business_email_domains; delete from website_search_status;
update platform_settings set platform_domain='denso.test', legacy_platform_domains='{}', directory_enabled=false where id;
update businesses set website_slug='kitchen', website_prefer_subdomain=false where id='$B1';
update businesses set website_slug='bakery', website_prefer_subdomain=false where id='$B2';
insert into tenants (id, name, owner_user_id) select 'c9000000-0000-0000-0000-000000000009', 'Bakery Co', owner_user_id from tenants where id=(select tenant_id from businesses where id='$B1');
update businesses set tenant_id='c9000000-0000-0000-0000-000000000009', is_main=true where id='$B2';
update tenant_subscriptions set plan_code='pro_plus', status='active' where tenant_id in (select tenant_id from businesses where id in ('$B1','$B2'));" >/dev/null

echo "--- the platform moves to a new domain; old addresses forward"
has "only a platform admin changes the old domains" "$(as owner "select platform_update_settings('{\"legacy_platform_domains\":[\"old.test\"]}')")" "ERROR"
as admin "select platform_update_settings('{\"legacy_platform_domains\":[\"Old.Test\"]}')" >/dev/null
eq "old domains are stored cleaned" "$(sql "select legacy_platform_domains::text from platform_settings")" "{old.test}"
has "the platform domain can't also be an old one" "$(as admin "select platform_update_settings('{\"legacy_platform_domains\":[\"denso.test\"]}')")" "cannot also be an old one"
eq "the old bare domain forwards to the new platform" "$(res old.test)" '{"host": "denso.test", "kind": "redirect"}'
eq "old www forwards too" "$(res www.old.test "->>'host'")" "denso.test"
eq "a shop on the old domain forwards to the same shop on the new" "$(res kitchen.old.test)" '{"host": "kitchen.denso.test", "kind": "redirect"}'
eq "an unknown name on the old domain says nothing" "$(res nobody.old.test "->>'kind'")" "none"
eq "the new subdomain serves the shop" "$(res kitchen.denso.test "->>'slug'")" "kitchen"
has "the shop answer carries its IndexNow key" "$(res kitchen.denso.test "->>'indexnow_key'")" "$(sql "select indexnow_key from businesses where id='$B1'")"
has "a shop can't claim an old platform address" "$(as owner "select website_domain_start('$B1','shop.old.test')")" "belongs to the platform"

echo "--- several own addresses, one home"
as owner "select website_domain_start('$B1','www.kitchen.test')" >/dev/null
as owner "select website_domain_start('$B1','kitchen.test')" >/dev/null
eq "both are kept (adding never replaces)" "$(sql "select string_agg(hostname, ',' order by hostname) from website_domains where business_id='$B1'")" "kitchen.test,www.kitchen.test"
eq "the first one added is the home" "$(sql "select hostname from website_domains where business_id='$B1' and is_primary")" "www.kitchen.test"
eq "while nothing works, the subdomain stays the home" "$(res kitchen.denso.test "->>'kind'")" "shop"
sql "update website_domains set status='active' where business_id='$B1'" >/dev/null
eq "it is marked working from now" "$(sql "select count(*) from website_domains where business_id='$B1' and active_since is not null")" "2"
eq "the home serves the shop" "$(res www.kitchen.test "->>'host'")" "www.kitchen.test"
eq "the other own address forwards to the home (no duplicate site)" "$(res kitchen.test)" '{"host": "www.kitchen.test", "kind": "redirect"}'
eq "the subdomain forwards to the home" "$(res kitchen.denso.test "->>'host'")" "www.kitchen.test"
eq "the old platform address goes straight to the home" "$(res kitchen.old.test "->>'host'")" "www.kitchen.test"

as owner "select website_domain_set_primary('$B1','kitchen.test')" >/dev/null
eq "changing the home: the new one serves" "$(res kitchen.test "->>'kind'")" "shop"
eq "and the old home now forwards to it" "$(res www.kitchen.test)" '{"host": "kitchen.test", "kind": "redirect"}'
eq "the storefront's host (canonical links, sitemaps) follows" "$(anon "select get_public_storefront('kitchen')->'site'->>'host'")" "kitchen.test"
as owner "select website_domain_set_primary('$B1', null)" >/dev/null
eq "choosing the free subdomain as home" "$(res kitchen.denso.test "->>'kind'")" "shop"
eq "own addresses then forward to the subdomain" "$(res kitchen.test "->>'host'")" "kitchen.denso.test"
as owner "select website_domain_start('$B1','shop.kitchen.test')" >/dev/null
eq "a new address doesn't take over a chosen subdomain home" "$(sql "select count(*) from website_domains where business_id='$B1' and is_primary")" "0"
as owner "select website_domain_set_primary('$B1','kitchen.test')" >/dev/null
has "a cashier can't change the home" "$(as cash "select website_domain_set_primary('$B1', null)")" "Only the owner or an admin"
has "the home must be the shop's own address" "$(as owner "select website_domain_set_primary('$B1','elsewhere.test')")" "no such address"
for h in a b; do as owner "select website_domain_start('$B1','$h.kitchen.test')" >/dev/null; done
has "five addresses at most" "$(as owner "select website_domain_start('$B1','c.kitchen.test')")" "up to 5"
has "removing needs to say which when there are several" "$(as owner "select website_domain_remove('$B1')")" "Say which"
as owner "select website_domain_remove('$B1','a.kitchen.test')" >/dev/null
eq "one address removed, the others stay" "$(sql "select count(*) from website_domains where business_id='$B1'")" "4"
eq "the address screen lists every address" "$(as owner "select jsonb_array_length(website_address_info('$B1')->'domains')")" "4"
eq "and still gives older apps the home in 'domain'" "$(as owner "select website_address_info('$B1')->'domain'->>'hostname'")" "kitchen.test"

echo "--- nobody can hold someone else's domain"
has "another shop can't add a working address" "$(as owner "select website_domain_start('$B2','kitchen.test')")" "already in use"
has "nor one added in the last 14 days" "$(as owner "select website_domain_start('$B2','shop.kitchen.test')")" "already in use"
sql "update website_domains set created_at = now() - interval '15 days', cf_hostname_id='cf-stale' where hostname='shop.kitchen.test'" >/dev/null
R=$(as owner "select website_domain_start('$B2','shop.kitchen.test')")
has "a claim never made to work is released after 14 days" "$R" '"old_cf_id": "cf-stale"'
eq "and now belongs to the shop that can prove it" "$(sql "select business_id from website_domains where hostname='shop.kitchen.test'")" "$B2"
eq "a pending address still serves nothing" "$(res shop.kitchen.test "->>'kind'")" "none"
eq "a stranger reads no addresses" "$(as stranger "select count(*) from website_domains")" "0"
has "a stranger can't see the address screen" "$(as stranger "select website_address_info('$B1')")" "Only the owner or an admin"

echo "--- search engine settings"
seo(){ sql "update website_settings set seo='$1'::jsonb where business_id='$B1'" 2>&1; }
sql "insert into website_settings (business_id) values ('$B1') on conflict do nothing" >/dev/null
ok "full SEO settings are accepted" "$(seo '{"title":"Kitchen","socialTitle":"Kitchen deals","keywords":"pots, pans","hideFromSearch":false,"listInDirectory":true,"googleVerification":"abcDEF123_-xyz","bingVerification":"0123456789ABCDEF0123456789ABCDEF","pages":{"/about":{"title":"About Kitchen"},"/products/sugar-1kg":{"description":"Sugar"}}}')"
has "an unknown key is refused" "$(seo '{"canonical":"https://evil.test"}')" "seo_check"
has "a Google code with markup is refused" "$(seo '{"googleVerification":"\"><script>"}')" "seo_check"
has "a Bing code must be 32 hex" "$(seo '{"bingVerification":"nothex"}')" "seo_check"
has "a page key must be a path on the shop" "$(seo '{"pages":{"https://evil.test/":{"title":"x"}}}')" "seo_check"
has "a page title over 70 letters is refused" "$(seo "{\"pages\":{\"/about\":{\"title\":\"$(printf 'x%.0s' {1..71})\"}}}")" "seo_check"

echo "--- what search engines were told"
as owner "select website_search_status_set('$B1','kitchen.test','google','submitted','Sitemap sent in Search Console')" >/dev/null
eq "the owner records Google's status for their address" "$(as owner "select status from website_search_status where business_id='$B1'")" "submitted"
has "only real statuses" "$(as owner "select website_search_status_set('$B1','kitchen.test','google','ranked-first')")" "check"
has "only the shop's own addresses" "$(as owner "select website_search_status_set('$B1','bakery.denso.test','google','indexed')")" "not one of this shop"
has "IndexNow is only set by the platform" "$(as owner "select website_search_status_set('$B1','kitchen.test','indexnow','indexed')")" "Google or Bing"
eq "another shop's owner-free stranger reads none" "$(as stranger "select count(*) from website_search_status")" "0"

echo "--- the shop directory: only shops that said yes"
eq "directory off: nothing listed" "$(anon "select jsonb_array_length(get_public_directory())")" "0"
sql "update platform_settings set directory_enabled=true where id" >/dev/null
sql "insert into website_settings (business_id, seo) values ('$B2', '{\"listInDirectory\":false}') on conflict (business_id) do update set seo=excluded.seo" >/dev/null
D=$(anon "select get_public_directory()")
has "a shop that said yes is listed at its home" "$D" '"url": "https://kitchen.test"'
eq "a shop that said no is not" "$(grep -c bakery <<<"$D")" "0"
seo '{"listInDirectory":true,"hideFromSearch":true}' >/dev/null
eq "a shop hidden from search is never listed" "$(anon "select jsonb_array_length(get_public_directory())")" "0"
seo '{"listInDirectory":true}' >/dev/null
sql "update tenant_subscriptions set status='suspended' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null
eq "a closed shop is not listed" "$(anon "select jsonb_array_length(get_public_directory())")" "0"
sql "update tenant_subscriptions set status='active' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null
has "the platform page learns the directory is on" "$(anon "select get_platform_site()")" '"directory": true'

echo "--- branded email: the business's own sending domain"
has "a cashier can't set it" "$(as cash "select email_domain_start('$B1','kitchen.test')")" "Only the owner or an admin"
has "the platform's domain is refused" "$(as owner "select email_domain_start('$B1','mail.denso.test')")" "belongs to the platform"
as owner "select email_domain_start('$B1','Kitchen.test')" >/dev/null
sql "update business_email_domains set resend_id='re-1' where business_id='$B1'" >/dev/null
eq "not verified: emails don't use it" "$(sql "select fn_email_shop('$B1')->>'sendingDomain'")" ""
has "another business can't take it" "$(as owner "select email_domain_start('$B2','kitchen.test')")" "already used by another business"
eq "Resend's report marks it verified" "$(sql "select fn_email_domain_event('re-1','verified','[]')")" "t"
eq "verified: the business's emails come from it" "$(sql "select fn_email_shop('$B1')->>'sendingDomain'")" "kitchen.test"
eq "another business never gets it" "$(sql "select coalesce(fn_email_shop('$B2')->>'sendingDomain','none')")" "none"
eq "the address screen shows it" "$(as owner "select website_address_info('$B1')->'email_domain'->>'status'")" "verified"
sql "update tenant_subscriptions set plan_code='pro', status='active' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null
eq "without the plan's own-domain module it is not used" "$(sql "select coalesce(fn_email_shop('$B1')->>'sendingDomain','none')")" "none"
sql "update tenant_subscriptions set plan_code='pro_plus' where tenant_id=(select tenant_id from businesses where id='$B1')" >/dev/null
sql "select fn_email_domain_event('re-1','failed','[]')" >/dev/null
eq "when Resend says it stopped working, emails stop using it" "$(sql "select coalesce(fn_email_shop('$B1')->>'sendingDomain','none')")" "none"
R=$(as owner "select email_domain_start('$B1','mail.kitchen.test')")
has "changing it hands back the old Resend id to remove" "$R" '"old_resend_ids": ["re-1"]'
eq "a stranger reads no sending domains" "$(as stranger "select count(*) from business_email_domains")" "0"
has "an owner can't write one directly" "$(as owner "update business_email_domains set status='verified' where business_id='$B1' returning 1")" "permission denied"
eq "the removal hands back nothing until registered" "$(as owner "select coalesce(email_domain_remove('$B1'),'none')")" "none"

echo
echo "domains_seo: $PASS passed, $FAIL failed"
[ $FAIL -eq 0 ]
