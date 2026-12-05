# Platform pages and Get found Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give denso.co.ke a trial-led home page, plans, legal, shops pages and a Console "Get found" guide for getting the platform site indexed.

**Architecture:** Server-built plain HTML in the website Worker, one shared layout function; legal pages stay build-time prerendered but use the same layout. Console panel mirrors the shop `SearchDiscovery.tsx`, backed by new platform-admin-only DB objects and `website-domain` actions.

**Tech Stack:** TypeScript, Cloudflare Worker (`website/worker`), Vite prerender (`website/scripts/prerender.ts`), React (`src/features`), Supabase SQL + edge function `website-domain`, tests via `npm test` (`src/test/*Tests.ts`) and `supabase/tests/website/*_test.sh`.

**Spec:** `docs/superpowers/specs/2026-12-05-platform-pages-get-found-design.md`

## Global Constraints

- Money via `formatPrice`/`formatMoney`, never `toFixed` (CLAUDE.md number rules).
- Raw `<select>` forbidden; use `SearchableDropdown`, `Switch`, `Input` shared components.
- New table with a policy needs `GRANT ... TO authenticated`; permissions enforced in DB (`is_platform_admin()`), edge functions never check role names.
- Pages: no scripts, light/dark CSS, `escapeHtml` on every dynamic value, JSON-LD `<` escaped.
- Trial button only when `trial_enabled`; otherwise "Choose a plan" to `/plans`.
- Sitemap `lastmod` only from real dates. Never claim "listed" unless the owner recorded it.
- No Claude attribution lines in commits (user memory rule overrides the harness reminder).
- Finishing rule: add numbered To finish list to top of `docs/TO_FINISH.md`.

## Review Focus

- `trial_enabled=false`, or `app_url` unset: no trial link, no broken `href`.
- Empty directory / `directory_enabled=false`: `/shops` answers 200 with polite text (never 404), and is out of the sitemap when off.
- `get_public_plans` returns null or throws: page shows 503/"Coming soon", not a crash.
- Plan or platform name containing `<` or `"`: escaped in HTML, meta and JSON-LD.
- A non-admin calling the platform actions or reading `platform_search_status`: refused.

---

### Task 1: Shared layout and trial link

**Files:**
- Create: `website/worker/platformLayout.ts`
- Test: `src/test/platformPagesTests.ts` (register in `src/test/runTests.ts`)

**Interfaces:**
- Produces: `platformPage(opts: { title: string; description: string; path: string; siteUrl: string; site: PlatformSite | null; plans: PublicPlans | null; body: string; extraHead?: string; wide?: boolean }): string` (full document with header, footer, canonical `siteUrl+path`, `platformHead`) and `trialHref(plans: PublicPlans | null): string` (sign-up trial link when `trial_enabled` and `app_url` is https, else `/plans`). `trialLabel(plans)` returns "Start free trial" or "Choose a plan".
- Consumes: `platformHead`, `PlatformSite`, `PublicPlans`, `signupLink` from `website/worker/plansPage.ts`; `escapeHtml` from `website/src/render`.

- [ ] **Step 1: Write failing tests** `layout_has_trial_button`, `layout_without_trial_says_choose_plan`, `layout_escapes_name` (name `a<b>"c`; assert no raw `<b>` in output, canonical equals `https://denso.test/plans`).
- [ ] **Step 2:** Run `npm test`; expect FAIL (module missing).
- [ ] **Step 3:** Implement `platformLayout.ts`: header (logo `/logo.png`, links Plans, Shops (only if `site.directory`), Sign in = `app_url`, trial button), footer (Plans, Shops, Terms, Privacy, Licence, `contact_text`), the amber CSS moved from `plansPage.ts`.
- [ ] **Step 4:** Run `npm test`; expect PASS.
- [ ] **Step 5:** Commit `feat: shared platform page layout`.

### Task 2: Home page and plans page

**Files:**
- Create: `website/worker/homePage.ts`
- Modify: `website/worker/plansPage.ts` (use layout; cycle switch; comparison table), `website/worker/index.ts:93-135` (route `/` to home, `/plans` to plans, `/pricing` 301 to `/plans`)
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string`; `plansPageHtml(...)` keeps its signature, now canonical `/plans`.
- Consumes: Task 1 layout.

- [ ] **Step 1: Tests** `home_has_hero_tiles_steps_faq`, `home_emits_faq_jsonld`, `plans_canonical_is_plans`, `plans_annual_switch`, `plans_without_app_url_has_no_link`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement `homePageHtml`: hero (H1 "Run your shop: sales, stock, M-Pesa, customers, KRA receipts", "14 days free" from `trial_days`), 6 tiles, 3 steps, 3-card plans preview linking `/plans`, FAQ (6 Kenya-specific Q&As) with FAQPage JSON-LD. Re-skin `plansPageHtml` on the layout and add a feature comparison table.
- [ ] **Step 4:** Run; expect PASS. Also `cd website && npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: platform home and plans pages`.

### Task 3: Directory, legal pages, sitemap

**Files:**
- Modify: `website/worker/directoryPage.ts`, `website/src/legalPages.ts` (`buildLegalPage` uses a section list and shared header/footer), `website/scripts/prerender.ts`, `website/worker/index.ts` (`/shops` always 200; `/legal/<slug>` on platform host 301 to `/<slug>`; sitemap `['/', '/plans', '/shops' if directory, legal]`)
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `directoryPageHtml(site, shops, siteUrl)` unchanged signature; empty list renders "No shops are listed yet." with a trial button.

- [ ] **Step 1: Tests** `directory_empty_is_polite`, `legal_page_has_section_list`, `sitemap_includes_plans_and_shops_when_enabled`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. `/shops` when `directory` off: 200 page saying the directory is not open yet, `noindex`, and omitted from sitemap.
- [ ] **Step 4:** Run `npm test` and `cd website && npm run build`; expect PASS and `dist/legal/*/index.html` written.
- [ ] **Step 5:** Commit `feat: directory, legal pages and sitemap on the shared layout`.

### Task 4: Database for platform Get found

**Files:**
- Create: `supabase/migrations/20261231002_platform_get_found.sql`, `supabase/tests/website/platform_get_found_test.sh`

**Interfaces:**
- Produces: `platform_settings.indexnow_key text NOT NULL DEFAULT encode(gen_random_bytes(16),'hex')`; table `platform_search_status(engine text, status text, detail text, urls int, updated_at timestamptz, PRIMARY KEY(engine))` with RLS select/insert/update only `is_platform_admin()` plus GRANT to `authenticated`; RPC `platform_search_status_set(p_engine text, p_status text, p_detail text)` (admin only; status in the same set as shops); `get_platform_site()` gains `indexnowKey`.

- [ ] **Step 1:** Write the shell test (model on `domains_seo_test.sh`): admin can set and read; stranger gets refused on RPC and sees 0 rows; bad status refused.
- [ ] **Step 2:** Run `C=supabase_db_isms-seedtest bash supabase/tests/website/platform_get_found_test.sh`; expect FAIL.
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** Rebuild test DB and rerun; expect all pass. Run `bash scripts/check-live-grants.sh` equivalent on test.
- [ ] **Step 5:** Commit `feat: platform search status table`.

### Task 5: Edge actions and Worker key file

**Files:**
- Modify: `supabase/functions/website-domain/index.ts` (actions `platform_launch_check`, `platform_indexnow`, authorised by `is_platform_admin()` via the caller's JWT, not role name), `website/worker/index.ts` (serve `/<indexnowKey>.txt` on platform host)
- Test: `src/test/platformPagesTests.ts` (key file route), manual check for the function

**Interfaces:**
- Consumes: Task 4 RPCs. Produces the same `{ checks: Check[] }` and `{ detail }` shapes as the shop actions, run against `https://<platform_domain>`.

- [ ] **Step 1: Test** `platform_indexnow_key_file_served` and `wrong_key_is_404`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Reuse the shop launch-check and IndexNow helpers with the platform host and `platform_search_status`; refuse non-admins with 403.
- [ ] **Step 4:** Run `npm test`; `npx tsc --noEmit` in `supabase/functions` if configured.
- [ ] **Step 5:** Commit `feat: platform launch check and IndexNow`.

### Task 6: Console Get found panel and shop wording

**Files:**
- Create: `src/features/console/PlatformGetFound.tsx`
- Modify: `src/features/PlatformConsoleView.tsx` (new Settings tab "Get found", `tab` union at ~line 1109), `src/features/website/SearchDiscovery.tsx` (clearer copy: days to weeks, "Sent is not listed", what to click)

**Interfaces:**
- Consumes: Task 4/5 RPCs and actions; shared `SearchableDropdown`, `cardClass`.

- [ ] **Step 1:** Implement the four steps (launch checks, Search Console Domain property with TXT record and copy-able sitemap `https://<domain>/sitemap.xml`, Bing import + IndexNow, status pickers), reusing the status words from `SearchDiscovery.tsx`.
- [ ] **Step 2:** Run `npx tsc --noEmit` and `npm test`; expect clean.
- [ ] **Step 3:** Commit `feat: Console Get found for the platform`.

### Task 7: Finish list and verification

**Files:** Modify `docs/TO_FINISH.md` (top), add MX fix item.

- [ ] **Step 1:** Add numbered To finish: `bash scripts/db-push.sh` then `bash scripts/check-live-grants.sh`; `npx supabase functions deploy website-domain`; `bash scripts/deploy-web.sh`, then `https://denso.co.ke/` shows "Start free trial" and `/shops` is 200; ship app release; **You:** Console > Settings > Get found, Check live site, add Search Console Domain property, submit sitemap; **You:** Resend/Cloudflare MX for `mail.denso.co.ke` (a reply to a receipt shows in Inbox).
- [ ] **Step 2:** Run full `npm test`, `tsc`, website build; report results honestly.
- [ ] **Step 3:** Commit `docs: to finish for platform pages`.
