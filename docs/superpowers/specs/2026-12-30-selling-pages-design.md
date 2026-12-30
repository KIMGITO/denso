# Selling pages for denso.co.ke: design

Date: 2026-12-30. Status: awaiting owner approval.

## Why

Google shows "License Agreement | Denso POS" for denso.co.ke searches. The site is weeks old with
almost no outside links, so Google picks a page at random; the home page and /plans are indexed
(Search Console API, 2026-12-30) but not chosen. The owner wants a shop owner who searches to land on
a page that sells and starts a trial, and wants shared links to look good.

## Goals

- Two new pages: `/features` and `/download`.
- Home, `/dukas`, `/milk-bars`, `/restaurants`, `/chemists` rewritten in the owner's selling style
  (short, outcome first: "Sell faster. Know your stock. Know your money.").
- A "Start free" button on every public page, showing the real trial length from the plans setting
  (today 4 days), or "Choose a plan" when the trial is off (the existing `trialHref` logic).
- `/license`, `/terms`, `/privacy` marked `noindex` and kept out of the sitemap; still linked in the footer.
- Each public page has its own 1200 x 630 PNG share picture (title + till picture + DS mark),
  replacing the one plain logo `og-image.png`.
- Sitemap lists the new pages and gets a `<lastmod>` per page.

## Non-goals

- No new app features (WhatsApp summary sent by itself, debt reminders, medicine batches).
- No `/for-shops` page: the four business pages already are that; the home page links to them.
- No editing of public pages in the Console.

## Anti-goals (a failure even if it works)

- Any claim the app can't back today. Owner's choice 2026-12-30: "only what's true now".
  Each feature line is checked against the code before it goes in, and the check is written in
  Technical Documentation.
- Plan prices in the selling words (owner rule 2026-12-16). Only `/plans` shows prices, read live.
- A fixed trial length in words ("14 days"): it is read from the setting.
- Breaking the style rules: no long dashes, no circles behind pictures, no question cards, no AI
  icons, dark green footer, green and cream look.

## Approaches

- **A. Add to the existing server pages, ready-made share pictures (picked by the owner).** Same code
  as `/dukas` and `/plans` (`website/worker/*Page.ts`, `platformLayout.ts`). Pictures made once by a
  script into `website/public/share/<page>.png`; re-run when a title changes.
- B. Pictures drawn live per link in the Worker: always in step with titles, but a large drawing
  library near Cloudflare's free size limit and a slower first preview.
- C. Public pages editable in the Console: several times the work, no check on promises.

## What each page says (true today)

- **Home `/`**: title "Denso POS: M-Pesa & eTIMS Till for Kenyan Shops" (kept). Hero "Your shop, in
  your pocket. Sell faster. Know your stock. Know your money." Works on phone, tablet and computer,
  keeps selling without internet. Buttons "Start free" and "See how it works" (to `/features`).
  Links to the four business pages and `/download`. Description: sell in seconds even offline;
  stock, cash, M-Pesa, debts and profit; closing report to WhatsApp in one tap; start free.
- **`/features`**: "Everything your shop needs. Nothing confusing." One short line each, only those
  the code backs: fast checkout (bar code, search), stock with low-stock alerts, cash, M-Pesa, card
  and bank in a sale, KRA eTIMS (as the add-on it is), customer debts, staff and who sold what,
  selling offline, online shop, closing report to WhatsApp. Lines that the check fails are cut or
  reworded, not kept.
- **`/download`**: "Start in 5 minutes." 1. Get the app (Android, Windows, or open in a browser),
  2. add your first 10 products, 3. sell your first item. Android and Windows links come from the
  live release list, so they are never out of date; a missing file hides its button.
- **Business pages**: the owner's lines, made true: Duka "Stop guessing stock. Know what sold, what
  is left, and who owes you." Milk bar "Litres sold, milk left, cash, M-Pesa and debts, in one closing
  report." Chemist: bar code, shelf life, staff sales, profit per product (no batches).
  Restaurant keeps its honest "no table numbers or kitchen tickets" line.

## Left to the builder

- Exact layout of the two new pages, reusing the existing sections and pictures.
- How the share pictures are drawn (script with headless Chrome, as `scripts/website-shots.mjs` does).
- Which existing tests to extend (`src/test/platformPagesTests.ts`, website SEO tests).
- Docs: Technical Documentation, public Features if wording changes; PDFs rebuilt; To finish list.

## Owner steps after release

- Search Console URL Inspection > Request indexing for `/`, `/features`, `/download` and the four
  business pages (`npm run seo:google` shows progress).
- Google Business Profile, and links from Kenyan directories and the Facebook page: new pages alone
  will not rank "POS Kenya" without outside links.
