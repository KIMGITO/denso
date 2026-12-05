# Denso public pages and "Get found" for the platform (2026-12-05)

## Intent
A Kenyan shop owner finds denso.co.ke on Google and should start a free trial. The owner also needs a clear, deliberate guide to getting denso.co.ke itself listed on Google and Bing, from the Console, the way shops already have one.

## Goals
- Every platform page leads to "Start free trial" (sign-up link from `signupLink(app_url, 'trial')`).
- `/` is a real home page; `/plans` is its own full page; `/terms`, `/privacy`, `/license` share one header/footer and are easier to read; `/shops` never 404s.
- Console > Settings > Get found: launch checks, Search Console and Bing steps with copy buttons, IndexNow, and recorded statuses, for the platform site.
- Shop "Get found" explanations made clearer (wording only).

## Non-goals
- No React for these pages. No Search Console API (needs Google OAuth verification). No change to shop sites.
## Anti-goals
- Never claim "listed" unless the owner records it. No invented dates in the sitemap. No trial button when `trial_enabled` is false (show "Choose a plan").

## Approaches (chosen: 1)
1. **Server-built plain HTML in the Worker (chosen).** Fast, readable by Google, one shared layout function. Plan data stays live from `get_public_plans`.
2. React pages: more code, prices frozen at build time. Rejected.

## Design
**Worker (`website/worker/`).** New `platformLayout.ts` (header: logo, Plans, Shops, Sign in, Start free trial; footer: Plans, Shops, Terms, Privacy, Licence, contact; shared CSS, light/dark). New `homePage.ts` (hero, 6 tiles, 3 steps, plans preview, FAQ with FAQPage JSON-LD). `plansPage.ts` moves to `/plans` (monthly/yearly switch, comparison table, add-ons). `directoryPage.ts` uses the layout; `/shops` always answers 200 and says so politely when empty. Legal pages are built at build time from TERMS.md/PRIVACY.md/LICENSE with the same layout plus a section list; `/legal/<slug>` on the platform host 301s to `/<slug>`. Sitemap adds `/plans`, `/shops`, with `lastmod` from the real file/plan update dates only. Canonical per page; `/pricing` 301s to `/plans`.

**Console Get found.** New component `src/features/console/PlatformGetFound.tsx` in Settings, built like `SearchDiscovery.tsx`: (1) launch checks on the live platform site, (2) Google Search Console Domain-property steps with the verification codes already in settings and the sitemap address to copy, (3) Bing + IndexNow, (4) status pickers. Needs: migration adding `platform_settings.indexnow_key` and table `platform_search_status` (engine, status, detail, updated_at; RLS and GRANT limited to `is_platform_admin()`); `website-domain` gains platform actions `platform_launch_check` / `platform_indexnow`, checked with `is_platform_admin()` (no business id). The Worker serves `/<indexnow_key>.txt` on the platform host.

**Shop guide.** Wording only in `SearchDiscovery.tsx`: what each step does, how long Google takes (days to weeks), why "sent" is not "listed".

**Tests.** Worker render tests for each page (trial link present/absent, canonical, escaping, empty directory); DB test for the new table's permissions; `tsc` and `npm test`.

## Left to the builder
Exact copy, tile icons, FAQ wording (plain, Kenya-specific), colours (existing amber palette).

## To finish (owner steps, after build)
Listed in `docs/TO_FINISH.md`: db push, deploy functions, deploy website, then in Search Console add the denso.co.ke Domain property, submit the sitemap; Bing import. Separate item: the email MX record fix above.
