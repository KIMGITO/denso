# Marketing: brand words and device pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Brand words for Denso (what it is, taglines, descriptions, selling points), still pictures of the app on a tilted phone, tablet, laptop and all three together, and then the 30-day visit plan with scripts.

**Architecture:** All output lives in the ad workspace `~/Projects/denso-ads` (its own git repo, branch main). Screens are captured from the demo shop "Mama Njeri Mini Mart" on TEST with Playwright (app on :5180, website on :5181 with `VITE_WEBSITE_SLUG=mama-njeri`). Device frames are plain HTML/CSS pages, rendered to PNG by Playwright from a JSON list of pictures. Nothing in the ISMS app changes.

**Tech Stack:** Playwright 1.49.1 (already in `tools/node_modules`), HTML/CSS (3D transforms for the tilt), Node ESM scripts, Markdown.

**Spec:** `docs/superpowers/specs/2026-12-16-marketing-first-10-shops-design.md`

## Global Constraints

- The name stays **Denso**. Domain on pictures: `denso.co.ke`.
- Every feature claim is checked against the ISMS source (name the file in a comment in `copy/brand-words.md`); nothing that is only on a branch, untested on live or unbuilt (e.g. KRA eTIMS via DigiTax is not live).
- Prices and plan names only from the live plans page / `get_public_plans()`, never from the draft commercialisation document.
- Screens only from the demo shop on TEST; no real customer data.
- No videos in this round.
- Style: brand amber `#F59E0B`, ink `#1C1917`, Poppins; no emojis, no sparkles/gradient gimmicks; short lines (owner's short-text rule).
- Money on screen as `KSh 1,250.00` (2 decimals).

## Review Focus

- Text on a picture covers the device screen or is cut at the edge: headline box and frames must not overlap at any of the three sizes.
- A screenshot with a notice, loader, cookie banner or empty list: every capture waits for content and closes notices; a blank or loading capture fails the check.
- Wrong aspect for the frame (desktop shot in a phone frame) gives stretched UI: each frame takes only its own viewport shot (`-mobile`, `-tablet`, `-desktop`).
- A tagline that promises something the app does not do (e.g. "works offline" for everything; only sales queue offline).
- Small text unreadable on a phone in WhatsApp Status: headline at least 64 px on 1080-wide pictures.

---

### Task 1: Brand words

**Files:**
- Create: `~/Projects/denso-ads/copy/brand-words.md`

- [ ] **Step 1:** List the features worth selling with the ISMS file that proves each (till/POS with M-Pesa code, receipts, stock and stock history, customers and debts, Home dashboard, books/finance, online store per shop, branches and transfers, workers and roles, deliveries/riders, phone + tablet + computer apps). Drop any claim not shown by the code or not on live.
- [ ] **Step 2:** Write, in this order: one line "what Denso is"; 8 tagline options with one recommended and why; a 2-3 line description; a one-paragraph description; one line per shop type (dukas, dairy, shops with branches, other trades, kitchens/restaurants); 6 selling points of 3-6 words each; the plans and prices from `get_public_plans()` on live.
- [ ] **Step 3:** Commit in denso-ads: `git add copy/brand-words.md && git commit -m "copy: brand words"`.

### Task 2: Fresh screens at three sizes

**Files:**
- Create: `~/Projects/denso-ads/tools/capture-devices.mjs` (reuses `session.mjs` `demoInit()` and the steps of `capture.mjs`)
- Output: `assets/raw/<screen>-{mobile,tablet,desktop}.png`

**Interfaces:**
- Produces: PNG files named `<screen>-<viewport>.png`, viewports `mobile 390x844@3`, `tablet 820x1180@2`, `desktop 1440x900@2`. Screens: `home`, `pos`, `stock`, `sales`, `receipt`, `finance`, `books`, `website`, `website-product`, `website-cart`, `customers`, `transfers`.

- [ ] **Step 1:** Start the app and website (`npm run dev` in ISMS on :5180; website with `VITE_WEBSITE_SLUG=mama-njeri` on :5181) and check the demo shop still has sales (TEST was reset 2026-12-15; if empty, rerun `scripts/seed-demo-shop.mjs`).
- [ ] **Step 2:** Write `capture-devices.mjs`: for each viewport, open each screen, wait for content, close notices/cookie bar, screenshot. Receipt = open a sale in the Sales Log and show its receipt; books = Finance's books/accounting tab; website product and cart = open a product, add to cart, open cart.
- [ ] **Step 3:** Run `node tools/capture-devices.mjs`. Expected: 36 files saved. Open each PNG and reject any with a loader, notice, empty list or error text; fix and recapture.
- [ ] **Step 4:** Commit the script (screens are output files, commit them too as before).

### Task 3: Device frame renderer

**Files:**
- Create: `~/Projects/denso-ads/tools/mockups/frame.html` (one page, layout chosen by URL query: `phone-tilt`, `phone`, `tablet`, `laptop`, `trio`)
- Create: `~/Projects/denso-ads/tools/mockups/render.mjs`
- Create: `~/Projects/denso-ads/copy/mockups.json`
- Output: `output/images/mockups/<id>-<size>.png`

**Interfaces:**
- `mockups.json`: `[{ "id": string, "layout": "phone-tilt"|"phone"|"tablet"|"laptop"|"trio", "screens": { "mobile"?: string, "tablet"?: string, "desktop"?: string }, "headline": string, "subline": string, "sizes": ("feed"|"status"|"wide")[] }]`
- Sizes: `feed 1080x1350`, `status 1080x1920`, `wide 1200x630`.
- `node tools/mockups/render.mjs [id...]` renders all or the given ids.

- [ ] **Step 1:** Build `frame.html`: CSS-drawn devices (rounded black bezel, notch for phone, laptop lid + base), the screenshot as the screen, soft shadow, warm light background, headline + subline + `denso.co.ke` + small DS logo (`public/denso-mark.svg` from ISMS). Tilt = `perspective` + `rotateY(-18deg) rotateZ(6deg)`; trio = laptop behind, tablet left, phone front right.
- [ ] **Step 2:** Write `render.mjs`: loads each entry, opens `frame.html` at the target size with the entry as query/JSON, waits for images, screenshots to `output/images/mockups/`.
- [ ] **Step 3:** Put one test entry in `mockups.json` (`home`, `trio`, all 3 sizes), run it, open the 3 PNGs and check against Review Focus (no overlap, readable headline, sharp screens).
- [ ] **Step 4:** Commit.

### Task 4: The picture set

**Files:**
- Modify: `~/Projects/denso-ads/copy/mockups.json`

- [ ] **Step 1:** Add the entries, headlines from Task 1's taglines/selling points: hero trio (Home on all three); till on tilted phone; till on tablet; receipt on tilted phone; sales log on laptop; books on laptop; finance on tablet; stock on tilted phone; online store on all three (trio); store product page on tilted phone; store cart on phone; customers and debts on tablet; transfers/branches on laptop. Each in `feed`, `status`, `wide`.
- [ ] **Step 2:** Run `node tools/mockups/render.mjs`. Expected: 39 PNGs. Open every one; fix any that fails a Review Focus line.
- [ ] **Step 3:** Commit, then publish a private gallery page of the pictures for the owner to review (claude-artifacts, guide first) and give the link.

### Task 5: 30-day plan, scripts, set-up checklist

**Files:**
- Create: `~/Projects/denso-ads/copy/30-day-plan.md`, `copy/scripts.md`, `copy/setup-checklist.md`

- [ ] **Step 1:** `30-day-plan.md`: 4 weeks, daily targets (10 visits, demos, trials started, follow-ups, paid), how to pick 1-2 areas, which pictures to send when, a tracking table.
- [ ] **Step 2:** `scripts.md`: 60-second walk-in pitch per shop type; answers to price, "I use a book", no smartphone, internet; WhatsApp messages for day 2, 7, 12 and trial end; referral message (free month per shop brought).
- [ ] **Step 3:** `setup-checklist.md`: first visit and set-up visit steps (create company, load products, opening stock, one worker, first sale, receipt).
- [ ] **Step 4:** Commit; publish as one private document page and give the link.
