# Selling pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** denso.co.ke gets `/features` and `/download`, selling words on home and the four business pages, "Start free" everywhere, legal pages hidden from Google, a share picture per page, and dated sitemap entries.

**Architecture:** Everything stays in the Worker-rendered platform pages (`website/worker/*Page.ts` on `platformPage()` in `platformLayout.ts`). Share pictures are PNG files made once by a script into `website/public/share/`. The download page reads the release list (`latest.json`) through the Worker's cache.

**Tech Stack:** TypeScript Cloudflare Worker, plain HTML strings, tests in `src/test/platformPagesTests.ts` run by `npm test`, headless Chrome for the pictures.

**Spec:** `docs/superpowers/specs/2026-12-30-selling-pages-design.md`

## Global Constraints

- Claim only what the app does today (owner 2026-12-30). Every feature line carries a `proof` (source file) in code.
- No plan prices outside `/plans` (owner rule 2026-12-16): remove "From KSh ... a month" from home and business descriptions.
- Trial wording comes from `trialLabel(plans)` / `hasTrial(plans)`; never a fixed number of days.
- No U+2014 or U+2013 dashes, no circles behind pictures, no question cards, no AI icons, the dark green footer (`public-pages-style-rules`).
- Money shown with 2 decimals via `formatPrice` (only `/plans` shows money).
- True wording for things that are partly there: closing report "goes to the owners' phones; copy it into WhatsApp" (`src/services/shiftReport.ts`, `src/components/EndShiftModal.tsx`); KRA "monthly iTax file in every plan; sending each sale to eTIMS is coming" (`documentation/public/02-features.md` KRA row: not in a release).

## Review Focus

- Trial switched off: every new and changed page shows "Choose a plan" to `/plans`, never "Try it Free" or "No card needed".
- `latest.json` unreachable or missing a platform: `/download` still answers 200 with the web app button; no empty or broken links.
- WhatsApp preview: each `og:image` is an absolute `https://` PNG of 1200 x 630 under 300 KB that exists in `website/public/share/`.
- Legal pages reached at `/legal/<slug>` on a shop address are noindex too, and stay linked in every footer.
- The test site (`NOINDEX=1`) still sends `Disallow: /`; new routes do not bypass it.

---

### Task 1: Sitemap, noindex legal pages, routes

**Files:**
- Modify: `website/worker/platformLayout.ts`, `website/src/legalPages.ts`, `website/worker/index.ts`
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `PAGE_UPDATED: Record<string, string>` (path -> `YYYY-MM-DD`), `platformSitemap(site: PlatformSite | null): SitemapEntry[]` (from `../src/render`), `PLATFORM_ROUTES: string[]` (every path the Worker draws). `platformPaths(site)` keeps returning `string[]`, now `['/', '/features', '/plans', '/download', '/help', '/online-shop', ...BUSINESS_PAGES, '/contact', ...(directory ? ['/shops'] : [])]` (no legal pages).

- [ ] **Step 1: Write the failing tests** in "Platform sitemap" and "Legal pages" runs:
  - `eq(platformPaths(SITE), ["/", "/features", "/plans", "/download", "/help", "/online-shop", "/dukas", "/milk-bars", "/restaurants", "/chemists", "/contact", "/shops"], ...)` and the same without `/shops` when `directory: false`.
  - `ok(platformSitemap(SITE).every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.lastmod ?? "")), "every sitemap page has a date")`.
  - For each `LEGAL_PAGES` slug: `ok(html.includes('<meta name="robots" content="noindex">'), ...)` and still `aria-label="Legal"` in the footer.
- [ ] **Step 2:** `npm test` fails on these.
- [ ] **Step 3:** Implement. `PAGE_UPDATED` dates: `2026-12-31` for `/`, `/features`, `/download` and the four business pages; `2026-12-30` for the rest. `legalPageHtml` passes `noindex: true`. In `index.ts` the platform sitemap uses `platformSitemap(site)` and the 404 check uses `PLATFORM_ROUTES` (today's routes; Tasks 3 and 4 add `/features` and `/download` to it with their dispatch lines). All tasks ship together, so the sitemap never lists a missing page live.
- [ ] **Step 4:** `npm test` passes; `npx tsc --noEmit -p website` (or the repo's `npm run lint`) clean.
- [ ] **Step 5:** Commit `fix: legal pages out of search, dated platform sitemap`.

### Task 2: A share picture per page

**Files:**
- Create: `scripts/platform-share-images.mjs`, `website/public/share/*.png`
- Modify: `website/worker/platformLayout.ts` (option `share?: string`, default from path), `website/src/legalPages.ts` (legal pages keep `/og-image.png`)
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `SHARE_PICTURES: Record<string, { file: string; words: string }>` in `platformLayout.ts` (path -> `share/<name>.png`, picture words); `platformPage` sets `og:image` to `${siteUrl}/${file}`, `og:image:alt` to `words`.

- [ ] **Step 1: Write the failing test** "Share pictures": for every `platformPaths(SITE)` path, the page's `og:image` is `https://denso.test/share/<name>.png`, the file exists in `website/public/share/`, is a PNG of 1200 x 630 (read the IHDR bytes 16 to 24) and under 300 KB.
- [ ] **Step 2:** fails.
- [ ] **Step 3:** The script draws one 1200 x 630 card per entry of `SHARE_PICTURES`: cream background `#fdf6ec`, page words in dark green `#0f2418` (Inter, 64 px, at most 3 lines), the DS mark (`website/public/logo.png`) and "Denso POS" bottom left, and the page's existing hero picture on the right (from `website/public/platform/`). Headless Chrome screenshot (as `scripts/website-shots.mjs` starts Chrome); `--only <name>` re-makes one. Words per page: `/` "Your shop, in your pocket", `/features` "Everything your shop needs", `/download` "Start in 5 minutes", `/plans` "Plans for Kenyan shops", `/help` "Questions, answered", `/online-shop` "Your own online shop", `/dukas` "POS for dukas", `/milk-bars` "POS for milk bars", `/restaurants` "POS for restaurants", `/chemists` "POS for chemists", `/contact` "Talk to us", `/shops` "Shops on Denso POS".
- [ ] **Step 4:** run `node scripts/platform-share-images.mjs`, look at three of the PNGs, `npm test` passes.
- [ ] **Step 5:** Commit `feat: a share picture for every public page`.

### Task 3: `/features`

**Files:**
- Create: `website/worker/featuresPage.ts`
- Modify: `website/worker/platformLayout.ts` (`FEATURE_PAGES` first entry `{ path: '/features', label: 'All features' }`; tablet nav and `WHITE_HEADER`/business headers' "Features" go to `/features`), `website/worker/index.ts`
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `featuresPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string`; `FEATURES: { title: string; text: string; spot: SpotName; proof: string }[]`.

- [ ] **Step 1: Write the failing test** "Features page": title `Denso POS Features: Till, Stock, M-Pesa and Debts`, h1 "Everything your shop needs. Nothing confusing.", one `<li>` per `FEATURES` entry, `closingBand` present, no `KSh`, `trialLabel` text present, and with the trial off "Choose a plan" and no "Try it Free". Add `/features` to the "no long dashes ... dark green footer" page list.
- [ ] **Step 2:** fails.
- [ ] **Step 3:** Implement on `platformPage` + `closingBand(plans, 'Start selling today', ...)`. Before writing each line, open its `proof` file and confirm. Lines (drop or reword any whose proof fails):
  - Fast checkout: scan a bar code or search, then tap to sell (`src/components/sales`, product codes).
  - Stock: what came in, what sold, what is left, low-stock alerts (`low-stock alerts`, inventory).
  - Cash, M-Pesa, Airtel Money, card and bank, with the M-Pesa code checked (`20261217001` payment code trigger).
  - Customer debts: who owes you and who paid, invoices and wallets (customer ledger).
  - Staff: each sale names who made it; shifts and closing report (`src/services/shiftReport.ts`).
  - Works offline: sales wait on the device and send when the internet is back (offline outbox).
  - Online shop: your products and prices on your own website, paid by M-Pesa or card (`/online-shop`).
  - Closing report: goes to the owners' phones; copy it into WhatsApp in one tap (`EndShiftModal.tsx`).
  - KRA: a monthly iTax file in every plan (`documentation/public/02-features.md` KRA row).
  Page sections reuse `spot()` pictures and the existing `.close-band` CSS; layout is the builder's call within the style rules.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Commit `feat: features page`.

### Task 4: `/download`

**Files:**
- Create: `website/worker/downloadPage.ts`
- Modify: `website/worker/index.ts` (fetch `https://github.com/KIMGITO/denso-release/releases/latest/download/latest.json` through the Worker cache for 300 s; on any error pass `null`)
- Test: `src/test/platformPagesTests.ts`

**Interfaces:**
- Produces: `interface Downloads { android: string | null; windows: string | null; linux: string | null; version: string | null }`, `downloadsFrom(manifest: unknown): Downloads` (android from `manifest.android.url`, windows from `platforms['windows-x86_64-msi'].url`, linux from `platforms['linux-x86_64-deb'].url`; only `https://github.com/KIMGITO/denso-release/` addresses accepted, else null), `downloadPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null, d: Downloads): string`.

- [ ] **Step 1: Write the failing tests** "Download page": `downloadsFrom` on a fixture shaped like the live `latest.json` (version 1.35.0) gives the three URLs; `downloadsFrom(null)`, `downloadsFrom({})` and a manifest with `https://evil.test/x.apk` give all-null. Page with all three: three buttons with those hrefs plus "Open in your browser" to `plans.app_url`; page with all-null: no `.apk`/`.msi` link, still the browser button and steps "1. Get the app", "2. Add your first 10 products", "3. Sell your first item". Trial-off case as in Task 3. Add `/download` to the dashes/footer list.
- [ ] **Step 2:** fails.
- [ ] **Step 3:** Implement. h1 "Start in 5 minutes." Title `Download Denso POS for Android, Windows and Web`. The version shows as "Version 1.35.0" when known. No promise of a WhatsApp summary.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Commit `feat: download page`.

### Task 5: Selling words on home and the business pages

**Files:**
- Modify: `website/worker/homePage.ts`, `website/worker/businessPages.ts`
- Test: `src/test/platformPagesTests.ts` (update the old-text assertions at lines ~76-115)

- [ ] **Step 1: Update the tests first:** home h1 contains "Your shop, in your pocket." and "Sell faster. Know your stock. Know your money."; description is `Sell in seconds, even offline. Track stock, cash, M-Pesa, debts and profit. Closing report on your phone every day.` plus ` Try it free for ${days} days.` only when `hasTrial`; no `KSh` in any home or business `<meta name="description">`; home links `/features` ("See how it works") and `/download`. Business: duka lead "Stop guessing stock. Know what sold, what is left, and who owes you."; milk bar lead "Litres sold, milk left, cash, M-Pesa and debts, in one closing report."; chemist lead "Bar codes, shelf life, staff sales and profit per product."; restaurant keeps its lead; every business description has no `KSh`.
- [ ] **Step 2:** fails.
- [ ] **Step 3:** Change only the words, the description builders and the second button (home: `/features` "See how it works"); keep the mock-up layouts and CSS. Check "profit per product" against the product report before keeping it; if the app has no per-product profit view, use "profit at closing" instead.
- [ ] **Step 4:** `npm test` passes, then `npm run website:dev` and look at `/`, `/dukas` and `/chemists` at phone and computer width.
- [ ] **Step 5:** Commit `feat: selling words on home and business pages`.

### Task 6: Docs, To finish, ship to test

**Files:** `documentation/current/04-technical-documentation.md` (platform pages row: new pages, share pictures, noindex legal, sitemap dates), `documentation/public/02-features.md` only if a line there changes meaning, `docs/TO_FINISH.md`.

- [ ] **Step 1:** Write the docs rows from the code; rebuild PDFs (`python3 documentation/tools/build_current_pdf.py`, and `build_public_pdf.py` if public changed).
- [ ] **Step 2:** Add the To finish item (newest at top): look at the test site pages; paste `/features` into WhatsApp to see its picture; promote; `npm run seo:google:submit`; **You:** Request indexing for `/`, `/features`, `/download` and the business pages; **You:** Google Business Profile.
- [ ] **Step 3:** `npm test`, `npm run lint`, then `npm run ship` with message `feat: selling pages: features, download, share pictures, legal pages out of search`. Then `curl -s https://interlockingblockbuilders.co.ke/sitemap.xml` lists `/features` and `/download` with `<lastmod>`, and `/license` carries `noindex`.
