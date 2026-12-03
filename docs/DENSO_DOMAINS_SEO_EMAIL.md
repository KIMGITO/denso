# Denso domains, shop SEO and branded email

2026-12-03. Migration `20261226001_denso_domains_seo_email.sql`. Not committed, not on test or live.
Steps to make it live: [TO_FINISH.md](TO_FINISH.md), first item. Decisions taken: [DECISIONS-2026-12-03-denso-seo.md](DECISIONS-2026-12-03-denso-seo.md).

Prices and limits below were read from the providers' pages on 2026-12-03:
[Cloudflare for SaaS plans](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/),
[Resend pricing](https://resend.com/pricing). Check them again before paying.

## 1. What existed before this change

| Area | Found | State |
|---|---|---|
| Tenant routing | One website Worker (`website/worker/index.ts`) serves every shop. It asks the database `resolve_website_host(host)` which shop an address is; never a business id from the URL. Cached 60 s per host (`rpcCacheKey`). | Sound. Kept. |
| Free subdomains | `<website_slug>.<platform_domain>`, reserved names (`fn_reserved_website_slug`), 3 to 40 letters, two changes a year, old names forward 90 days. | Sound. Kept. |
| Own domains | Cloudflare for SaaS custom hostnames through `website-domain` edge function. **One per shop.** Only `active` (DNS + certificate) addresses are served. | Extended to 5 per shop with a chosen home. |
| Platform domain | `platform_settings.platform_domain`, set in Console. Worker routes are on `interlockingblockbuilders.co.ke`. | Moving to `denso.co.ke` needs the steps in section 10. |
| Custom-hostname traffic | `website/wrangler.jsonc` routes only `*.interlockingblockbuilders.co.ke/*`. **No route catches a shop's own domain**, so a custom hostname reaches no Worker. | Fixed by the route in section 2. Not deployed. |
| Rendering | The Worker writes each page's head (title, description, canonical, Open Graph, JSON-LD) and readable HTML content on the server, then the React app takes over. 404 status for missing pages. Previews `noindex`. | Sound for crawlers. Extended. |
| Canonical | Always the shop's home address (`answer.host`); every other address 301s to it. | Sound. Kept. |
| Sitemap / robots | Per shop, generated per request from the published storefront. No categories, no campaigns, no dates, no split for big shops. | Extended. |
| Structured data | LocalBusiness subtype by industry, Product + Offer, real customer reviews, BreadcrumbList, Article. A business-level AggregateRating on /reviews (Google ignores self-reviews on a business's own site). | WebSite added, self-rating removed. |
| SEO settings | Home title, description, share picture only. | Extended. |
| Powered by | Footer link to `https://<platform_domain>`, words from `platform_settings.platform_name`, shown by plan (`plans.show_powered_by`). Drawn only by React, so crawlers that skip scripts missed it. | Now also in the server HTML. |
| Email | Resend, one sending domain from `SENDER_EMAIL`, business name as sender, reply-to the business. SMTP fallback. | Business's own verified domain added. |

## 2. Cloudflare configuration (for approval before any change)

Everything here is done by the owner in the Cloudflare dashboard, or by the deploy after it. Nothing was changed.

**Zone.** Add `denso.co.ke` to the Cloudflare account; at the `.co.ke` registrar, set the two nameservers Cloudflare gives. Keep `interlockingblockbuilders.co.ke` in the account until search engines have moved (at least 6 months): its addresses now forward (301) to the same ones on `denso.co.ke`.

**DNS records on `denso.co.ke`**

| Type | Name | Content | Proxy | Why |
|---|---|---|---|---|
| (made by deploy) | `denso.co.ke`, `www` | Worker custom domain | on | Platform page. `www` forwards to the bare domain. |
| (made by deploy) | `app` | Worker custom domain (`kaykays-app`) | on | Staff app. |
| AAAA | `*` | `100::` | on | Every shop subdomain reaches the website Worker route. |
| AAAA | `customers` | `100::` | on | The target shops point their own domain to (CNAME). Also the fallback origin. |
| TXT | `@` | `google-site-verification=...` | - | Search Console Domain property for the platform (optional; the HTML tag in Console settings also works). |
| MX/TXT | as Resend shows | | - | Platform sending domain (e.g. `send.denso.co.ke`) if mail moves to Denso. |

**SSL/TLS.** Edge certificates: Always Use HTTPS on; minimum TLS 1.2; Universal SSL covers `denso.co.ke` and `*.denso.co.ke` (one level, so `kitchen.denso.co.ke` and `kitchen-app.denso.co.ke` are covered; nothing deeper is used). The Worker also sends every `http://` request to `https://` (needed for own domains). HSTS is already sent by the Worker (`max-age=63072000`).

**Cloudflare for SaaS (own domains).** SSL/TLS > Custom Hostnames: enable (needs a payment method on file; free up to 100 hostnames). Fallback origin: `customers.denso.co.ke`. Certificate validation: HTTP (the function asks for it; TXT pre-validation records are shown to the shop when Cloudflare gives them). Platform setting "Own-domain target" in Console: `customers.denso.co.ke`.

**Worker routes** (replace the `routes` block in `website/wrangler.jsonc` once the zone exists; a route on a zone that isn't in the account makes the deploy fail):

```jsonc
"routes": [
  { "pattern": "denso.co.ke", "custom_domain": true },
  { "pattern": "www.denso.co.ke", "custom_domain": true },
  { "pattern": "*.denso.co.ke/*", "zone_name": "denso.co.ke" },
  // Every own domain (Cloudflare for SaaS custom hostnames) arrives on the zone with its own
  // Host header; this catch-all sends it to the Worker. Custom domains above still win.
  { "pattern": "*/*", "zone_name": "denso.co.ke" },
  // The old platform domain: kept so its addresses can forward to denso.co.ke.
  { "pattern": "interlockingblockbuilders.co.ke", "custom_domain": true },
  { "pattern": "www.interlockingblockbuilders.co.ke", "custom_domain": true },
  { "pattern": "*.interlockingblockbuilders.co.ke/*", "zone_name": "interlockingblockbuilders.co.ke" }
]
```

and in the root `wrangler.jsonc` (staff app) add `{ "pattern": "app.denso.co.ke", "custom_domain": true }` and `{ "pattern": "*-app.denso.co.ke/*", "zone_name": "denso.co.ke" }`.

**API token** for the `website-domain` function: Cloudflare > My Profile > API Tokens > Create: permission *Zone > SSL and Certificates > Edit*, zone `denso.co.ke` only. Set as Supabase function secrets `CF_SAAS_API_TOKEN` and `CF_SAAS_ZONE_ID` (the zone's id). Never in the repository.

**Paid Cloudflare features**

| Feature | Needed? | Cost |
|---|---|---|
| Cloudflare for SaaS custom hostnames | Yes, for own domains | 100 free, then **$0.10 per hostname per month** (Free/Pro/Business). |
| Apex proxying (A records for bare domains) | No. Bare domains work only where the shop's DNS host offers CNAME flattening/ALIAS/ANAME; the app says so. | Enterprise add-on only. |
| Wildcard custom hostnames | No | Enterprise only. |
| Advanced certificates | No (one-level wildcard is covered by Universal SSL) | $10/month if ever needed. |
| Workers | Already used | Free plan: 100,000 requests/day. Workers Paid $5/month when traffic passes that. |

## 3. Domain routing

```
request host ──> website Worker
   localhost, *.workers.dev, SINGLE_SHOP_HOSTS ──> build's own prerendered shop (unchanged)
   http:// ──> 301 https://
   app.<d>, <x>-app.<d> ──> staff app Worker
   /legal/<page> ──> platform legal pages
   resolve_website_host(host)  (database, cached 60 s)
     platform (denso.co.ke; www 301s to it) ──> plans page, /shops directory, sitemap
     old platform domain ──> 301 to the same address on denso.co.ke
     <slug>.denso.co.ke ──> shop, or 301 to its home
     own domain, status active ──> shop, or 301 to its home
     own domain not active / unknown ──> "Nothing here" 404, names no business
     shop closed by plan ──> 404 "not open online"
```

Isolation rules, each enforced in the database and tested (`supabase/tests/website/domains_seo_test.sh`):
- Which shop an address is comes only from `resolve_website_host`; a hostname is unique across all shops (`website_domains.hostname UNIQUE`).
- An own address is served only when Cloudflare reports both the hostname and the certificate active. Proving DNS control is what makes it active, so a hostname typed by the wrong shop never serves anything.
- A hostname another shop added but never made work is released after 14 days (stops domain squatting); a working one never is.
- Platform addresses (new and old) can't be claimed as an own domain or an email domain.
- The home: `website_domains.is_primary` (one per shop, unique index) when that address works and the plan has `own_domain`; else the free subdomain. `website_domain_set_primary` changes it; `NULL` chooses the subdomain. Every other address of the shop answers 301 to the home within a minute (cache).

## 4. SEO architecture

- **Server HTML.** Every public page is built by the Worker with its own `<title>`, description, canonical (home address), robots, Open Graph, JSON-LD and readable content with plain links, before any script. Googlebot reads the first 2 MB; shop data embedded after it is capped at 600 KB.
- **New pages.** `/categories/<name>` per product category (all internal category links now point there; `/shop?category=` still works and canonicalises to `/shop`). `/promotions/<address>` is listed while its campaign runs and answers 404 once it ends; if the campaign lookup fails the page loads unlisted, never a wrong 404.
- **Shop settings** (Website > Search engines, saved in the draft, checked by `fn_valid_seo`): home title and description, sharing picture, separate sharing title and words, keywords as a writer's note (never sent as a tag; search engines don't use it), per-page title and description for any public page (product, category, guide, info page), "Show on Google" switch, directory consent, Google and Bing verification codes.
- **Hide from search.** Every page says `noindex` (meta and `X-Robots-Tag`), the sitemap is empty, and robots.txt stays open so the noindex is read.
- **Sitemap.** Home, shop, categories, products, guides (with their real publish date as `lastmod`; no invented dates), info pages, reviews, ideas, contact, site map page, running campaign pages. No private, draft, search or account pages, no duplicates. Above 45,000 addresses `sitemap.xml` becomes an index of `sitemap-1.xml`, `sitemap-2.xml`, ...
- **robots.txt.** Allows everything except `/search`, names the shop's own sitemap. Never blocks scripts, styles or pictures. Account and cart stay crawlable on purpose so their `noindex` is read.
- **Structured data.** WebSite and the LocalBusiness subtype on the home page, Product + Offer (real price, stock), Article, BreadcrumbList, real product reviews. Removed the business rating on /reviews. Nothing is made up: missing facts are left out.
- **Powered by.** In the server HTML footer as a plain link. Words and address come from the platform's settings; a shop can't change where it points, and only `https://` addresses are written. Shown or hidden by plan, as before.
- **Platform site.** `denso.co.ke`: plans page with Organization, WebSite and SoftwareApplication data, the platform's verification codes, a "website for every shop" section, `/shops` directory (only shops that opted in and are open, each linking to its own home), sitemap, robots. `www` forwards to the bare domain.

## 5. Search Console and indexing workflow

Website > Search engines > **Get found** (live website, not the draft):
1. **Launch checks** (`website-domain` action `launch_check`): fetches the live home page, robots.txt, sitemap.xml and `http://` address and reports https, http→https, canonical, indexable, robots and sitemap, each with what was seen.
2. **Google Search Console.** Own domain: Domain property with the DNS TXT record Google gives. Free subdomain: URL-prefix property with the HTML-tag method; the shop pastes the tag in Verification codes and publishes. Then submit the sitemap (address shown with a copy button), use URL Inspection on the home page and a product. The shop records what the Pages report shows: Not sent, Sitemap sent, Discovered, Read not listed, Listed, Left out, Problem.
3. **Bing and others.** "Send pages to IndexNow" posts every sitemap address to `api.indexnow.org` with the shop's key served at `/<key>.txt`; the answer is stored as *Sent* or *Problem*, never as listed. Bing Webmaster Tools can import from Search Console.

Not built, and why: Search Console API (sitemap submit, URL Inspection, indexing status) needs each shop owner to sign in with Google and grant the `webmasters` scope; Google must first verify the OAuth app for that scope. Google's Indexing API only accepts job postings and livestream pages, so it does not apply. The platform's own Domain property on `denso.co.ke` covers all subdomains for the platform owner but would show every shop's data, so it is not shared with shops. Recommended next step once there are paying shops: Google OAuth with `webmasters.readonly` + `siteverification`, to fill the status automatically.

## 6. Branded email (Resend)

- `business_email_domains`: one sending domain per business, unique across businesses, registered through `website-domain` (`email_add`, `email_check`, `email_remove`) with Resend's Domains API (`POST /domains`, region `eu-west-1`). Resend's DNS records (SPF on the return path, DKIM, optional MX) are shown with copy buttons.
- Status comes only from Resend: the webhook `domain.updated`/`domain.deleted` and the nightly recheck. `fn_email_shop.sendingDomain` is set **only while Resend says verified** and the plan has `own_domain`.
- Sending: `email-drain`, `send-email` and `email-admin` pass that domain; the mailer sends `orders@<domain>`, `payments@<domain>`, ... (same mailbox per kind as before) with the business name, footer and reply-to. Such mail is never retried over SMTP (that would send from the platform account under the business's name). Platform emails never use a business domain.
- Without a verified domain, mail comes from the platform's verified domain with the business's name and reply-to (option C below). The app states which applies; it never switches silently.
- Bounces and spam reports: unchanged (block the address). DMARC: Resend doesn't publish one; the app tells the business to keep or add its own `_dmarc` record.

**Options and costs**

| | A. Business's own domain | B. Denso-managed subdomain (`orders@kitchen.denso.co.ke`) | C. Platform address, business name |
|---|---|---|---|
| Branding | Best | Good | Name only |
| Deliverability | Each domain builds its own reputation; needs the business's DNS | Shares `denso.co.ke` reputation; one bad shop affects others | Shared reputation; well-warmed |
| Resend domains | 1 per business | 1 per business (Resend counts subdomains as domains) | 1 in total |
| Setup | Business adds 3-4 DNS records | Platform adds them automatically (Cloudflare DNS API); not built | None |
| Isolation | Full | Good | Reply-to only |

Resend plans (2026-12-03): Free 3,000 emails/month, 100/day, **3 domains**; Pro $20/month 50,000 emails, **10 domains**; Scale from $90/month 100,000 emails, **1,000 domains**; "Additional domains" add-on $20/month on Pro and Scale. So A on Pro covers the platform plus 9 businesses; from about 10 branded businesses, Scale ($90/month) is needed. Recommendation: A as an `own_domain` (Pro Plus) feature, C for everyone else; build B only if many shops want branding without a domain, after Scale.

## 7. Added costs and limits

| Item | Now | When it grows |
|---|---|---|
| `denso.co.ke` domain | already owned | renewal (KeNIC registrar price) |
| Cloudflare zone + Universal SSL | $0 | $0 |
| Custom hostnames | $0 up to 100 | $0.10 each per month after 100 |
| Workers | $0 up to 100k requests/day | $5/month Workers Paid |
| Resend | current plan | Pro $20/month (10 domains) for the first 9 branded shops; Scale $90/month (1,000 domains) after |
| IndexNow, Search Console, Bing | $0 | $0 |

## 8. Database changes (`20261226001`)

- `platform_settings`: `legacy_platform_domains text[]`, `google_site_verification`, `bing_site_verification`, `directory_enabled`; `platform_update_settings` accepts them; `get_platform_site()` (public values).
- `businesses`: `website_prefer_subdomain`, `indexnow_key`.
- `website_domains`: new `id` primary key (was `business_id`), `is_primary` (one per shop), `hostname_status`, `ssl_status`, `active_since`; trigger `fn_website_domain_rules` (max 5, first is home unless the subdomain was chosen). Existing rows keep working: each becomes its shop's home.
- Functions: `website_domain_start` (adds, never replaces; releases stale claims), `website_domain_remove(uuid, text default null)`, `website_domain_set_primary`, `fn_website_home_host`, `resolve_website_host` (old platform domains, IndexNow key), `website_address_info` (`domains`, `email_domain`, ...; `domain` kept for older apps), `fn_is_platform_host`.
- `fn_valid_seo`: the new settings.
- `website_search_status` + `website_search_status_set`.
- `get_public_directory()`.
- `business_email_domains`, `email_domain_start`, `email_domain_remove`, `fn_email_domain_event`, `fn_email_shop.sendingDomain`, `website_domains_recheck` (also email domains).

## 9. Code changed

- Worker: `website/worker/index.ts`, `hosts.ts`, `plansPage.ts`, new `directoryPage.ts`.
- Website: `src/seo.ts`, `src/render.ts`, `src/paths.ts` (new), `src/api.ts`, `src/usePageMeta.ts`, `src/App.tsx`, `src/pages/ShopPage.tsx`, category links in `Layout.tsx`, `HomePage.tsx`, `HomeSections.tsx`, `HomeShowcase.tsx`, `ProductPage.tsx`, `ExtraPages.tsx`, `ads/rules.ts`, `engine/checks.ts`.
- Edge functions: `website-domain/` (split into `index.ts`, `cloudflare.ts`, `resend.ts`, `launch.ts`, `shared.ts`), `email-webhook`, `email-drain`, `send-email`, `email-admin`, `shared/mailer.ts`, `shared/email/types.ts`.
- App: `components/website/WebAddressCard.tsx` (several addresses, home, DNS/SSL status, apex warning), new `EmailDomainCard.tsx` (Website > Address and publishing, and Email > Settings), `features/website/SeoScreen.tsx`, new `SearchDiscovery.tsx`, `features/PlatformConsoleView.tsx` (old domains, codes, directory), `services/websiteDraft.ts`, new `utils/domains.ts`.

## 10. Migration plan

1. Owner adds the `denso.co.ke` zone and DNS records (section 2). Old domain stays.
2. Apply `20261226001` on test, then live (`scripts/db-push.sh`). Existing own domains become their shop's home; nothing else changes until step 4.
3. Deploy the functions (`website-domain`, `email-webhook`, `email-drain`, `send-email`, `email-admin`), then the website Worker with the new routes.
4. In Console > Settings: Platform domain `denso.co.ke`, Own-domain target `customers.denso.co.ke`, Old platform domains `interlockingblockbuilders.co.ke`. From then on every shop's home is `<slug>.denso.co.ke`; old addresses answer 301 to it, canonical links and sitemaps name it, and links in already-sent emails and campaigns keep working through the 301.
5. Shops with an own domain: custom hostnames belong to one Cloudflare zone. Check first (`select hostname, status from website_domains`). If any exist on the old zone, either keep `CF_SAAS_ZONE_ID` on the old zone for now, or, after switching it to `denso.co.ke`, ask each shop to change its CNAME to `customers.denso.co.ke` and press Remove then Connect domain again (the address is down between the two).
6. Supabase Auth redirect URLs and Google OAuth origins: add `https://*.denso.co.ke/**` and `https://denso.co.ke`.
7. Search Console: add `denso.co.ke` as a Domain property, submit `https://denso.co.ke/sitemap.xml`, and use the Change of Address tool from the old domain's property.

## 11. Tests and results

| Test | Result |
|---|---|
| `supabase/tests/website/domains_seo_test.sh` (new): old domain forwarding, several addresses, home switching, 301s, canonical host, 5-address cap, squatting release, cross-tenant reads, SEO validation (unknown keys, injected codes, foreign page paths), search status rules, directory consent/hidden/closed, email domain verified-only, cross-business, plan gate, Resend id hand-back | 69 passed, 0 failed |
| `supabase/tests/website/tenants_test.sh` (5 tenants, existing) | 124 passed, 0 failed |
| `supabase/tests/saas/website_test.sh` (existing) | 53 passed, 0 failed |
| `supabase/tests/permissions/grants_check.sql` | No new problems (2 existing ones from `20261224002`) |
| `npm test` (new: categories, campaign pages, page overrides, sitemap index, robots, footer link, verification tags, hidden shop, https redirect, www forward, platform page data, domain helpers; Worker tests updated) | 133 passed, 0 failed |
| `tsc` app and website; `deno check` on the edge functions | Clean |
| Not tested: real Cloudflare custom hostname issuance, real Resend domain creation and webhook, IndexNow live call, Googlebot rendering of the deployed site, the new screens in a browser | Steps in TO_FINISH.md |
