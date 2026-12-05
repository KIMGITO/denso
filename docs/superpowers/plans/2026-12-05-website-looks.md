# Website Looks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shops choose the banner's controls, the advert cards' shape and layout, and the footer's look and columns in Website > Content, so that sites differ. "Powered by" and the legal bottom bar stay fixed.

**Architecture:** One plain-data module, `website/src/siteLook.ts`, holds the types, options, defaults, starting styles and the make-safe function. Both the website and the app import it. The look is saved as a new `look` part of the website draft and stored in `website_settings.look`, where a DB validator checks it. Per-slide and per-card choices are new optional fields on `HeroSlide`/`AdCard`, which the existing validators are extended to accept.

**Tech Stack:** React + Tailwind (app in `src/`, website in `website/src/`), Postgres/Supabase migrations, tsx test runner (`npm test`), bash DB tests (`supabase/tests/website/*.sh`).

**Spec:** `docs/superpowers/specs/2026-12-05-website-looks-design.md`

## Global Constraints

- "Powered by", the copyright line, Terms, Privacy, the version and Back to top live in the footer's bottom bar. No look value can hide, move or replace them. The DB refuses unknown footer keys.
- Sites with no saved `look` use `startingLook(seed)`. Sites whose brand `designPreset` is `'original'` use `ORIGINAL_LOOK`, which is today's look, pixel for pixel.
- New slide and card fields are optional. Unknown values fall back to the default, as `heroLayout` does.
- Background-picture modes always put a shaded box behind the words (`bg-black/55` or the tone colour at 90%), never bare text.
- Fade and None motion respect `prefers-reduced-motion`, the same way Slide does today.
- Component rule: no raw `<select>`. Use `Field`, `Input`, `Segmented`/`Choice`, `Switch`, `SearchableDropdown` (`src/components/shared/`).
- Saving needs `business.update`, enforced in `fn_website_apply` as today.
- Commits carry no Claude attribution lines (owner rule).
- Don't push to live or deploy. The steps go in `docs/TO_FINISH.md`.
- App wording is plain and short. No tiny caps, no gradients.

## Review Focus

1. **An old saved draft with no `look` key opened in the app.** The editor should show the derived starting style, and the first save should store exactly that. *Test in Task 4.*
2. **A slide set to `side: 'background'` with no picture.** It should render like `right` with no picture, never as an empty dark box. *Test in Task 2 (`heroLayout`).*
3. **Footer with every column hidden and every contact line off.** The bottom bar with Powered by and the legal links still renders. *Test in Task 7.*
4. **A footer own-link `javascript:...` or `http://` address.** The DB refuses it with a clear message, and the website's `safeLook` drops it. *Tests in Tasks 1 and 3.*
5. **Three poster cards in one row with different picture places.** All three must be the same height, because height is per site. *Test in Task 6 (a static check that the height class comes only from `look.cards`).*

---

### Task 1: The shared look module

**Files:**
- Create: `website/src/siteLook.ts`
- Create: `src/test/siteLookTests.ts`
- Modify: `src/test/runTests.ts` (import and run `runSiteLookTests`, next to `runWebsiteEngineTests` at line 88)

**Interfaces:**
- Produces:
  ```ts
  export type ArrowStyle = 'round' | 'square' | 'pill' | 'bar' | 'none';
  export type MarkerStyle = 'dots' | 'lines' | 'numbers' | 'none';
  export type MarkerPlace = 'under' | 'inside';
  export type Corners = 'rounded' | 'slight' | 'square';
  export type Motion = 'slide' | 'fade' | 'none';
  export type JumpStyle = 'notch' | 'plain' | 'none';
  export type BannerWidth = 'inset' | 'full';
  export interface BannerLook { arrows: ArrowStyle; markers: MarkerStyle; markerPlace: MarkerPlace; corners: Corners; motion: Motion; jump: JumpStyle; width: BannerWidth }
  export type CardHeight = 'short' | 'standard' | 'tall';
  export type ButtonLook = 'pill' | 'square' | 'link';
  export interface CardLook { height: CardHeight; corners: Corners; button: ButtonLook }
  export type FooterLayout = 'columns' | 'centred' | 'light' | 'bigname';
  export type FooterBackground = 'dark' | 'light' | 'page';
  export type FooterSource = 'shop' | 'care' | 'account' | 'company' | 'own';
  export interface FooterLink { label: string; href: string }
  export interface FooterColumn { source: FooterSource; title?: string; hidden?: boolean; links?: FooterLink[] }
  export interface FooterContact { phone: boolean; whatsapp: boolean; email: boolean; address: boolean; hours: boolean; rating: boolean }
  export interface FooterLook { layout: FooterLayout; background: FooterBackground; columns: FooterColumn[]; contact: FooterContact; social: boolean; about?: string }
  export interface SiteLook { banner: BannerLook; cards: CardLook; footer: FooterLook }
  export const LOOK_LIMITS = { columns: 4, links: 8, linkLabel: 30, columnTitle: 30, about: 200, href: 300 } as const;
  export const LOOK_OPTIONS: { banner: { [K in keyof BannerLook]: { value: BannerLook[K]; label: string }[] }; cards: {...same for CardLook}; footer: { layout: ...; background: ... } };
  export const ORIGINAL_LOOK: SiteLook;
  export const STARTING_LOOKS: readonly SiteLook[]; // 8 entries, [0] equals ORIGINAL_LOOK
  export function startingLook(seed: number): SiteLook;             // STARTING_LOOKS[abs(seed) % length]
  export function safeLook(raw: unknown, fallback: SiteLook): SiteLook;
  export function siteLookFor(saved: unknown, seed: number | undefined, designPreset: string | undefined): SiteLook;
  ```
- Labels (the app words), with the first item of each list as the default:
  - Arrows: Round, Square, Pill, Thin bars, None.
  - Markers: Dots, Lines, Numbers, None.
  - Place: Under the banner, Inside at the bottom.
  - Corners: Rounded, Slightly rounded, Square.
  - Motion: Slide, Fade, None.
  - Jump button: Notch, Plain button, None.
  - Width: Inside margins, Full width.
  - Height: Short, Standard, Tall.
  - Button: Pill, Square, Text link.
  - Layout: Columns on dark band, Centred, Light with dividers, Big name.
  - Background: Dark brand band, Light, Page colour.
- `ORIGINAL_LOOK` is today's look:
  - banner: round, dots, under, rounded, slide, notch, inset.
  - cards: standard, rounded, pill.
  - footer: columns, dark, the four columns shop/care/account/company with no titles, all contact lines on, social on, no about.
- `siteLookFor` rules:
  - If `saved` is an object, return `safeLook(saved, base)`, where base is `ORIGINAL_LOOK` for `designPreset === 'original'`, otherwise `startingLook(seed ?? 0)`.
  - Otherwise return that base.
- `safeLook` rules:
  - Each field takes the raw value only when it is one of the option values; otherwise it takes the fallback's value.
  - Columns:
    - at most 4;
    - each source must be known;
    - titles are trimmed and cut to 30 characters;
    - `own` links: at most 8, the label is trimmed, cut to 30 characters and must not be empty;
    - an `href` must start with `/` (not `//`) or `https://` and be at most 300 characters, otherwise the link is dropped;
    - non-`own` columns drop `links`.
  - `about` is trimmed and cut to 200 characters; an empty `about` is dropped.

- [ ] **Step 1: Write the failing tests** in `src/test/siteLookTests.ts` (export `runSiteLookTests(run: Run)`, with the same `eq` helper as `websiteEngineTests.ts`):
  - `original is today's look`: `siteLookFor(undefined, 12345, 'original')` deep-equals `ORIGINAL_LOOK`.
  - `starting look is stable`: `siteLookFor(undefined, 77, 'modern')` deep-equals itself on a second call, and equals `startingLook(77)`.
  - `starting looks vary`: seeds 0..7 give 8 distinct `JSON.stringify` values. `STARTING_LOOKS.length === 8`, and `STARTING_LOOKS[0]` deep-equals `ORIGINAL_LOOK`.
  - `bad values fall back`: `safeLook({ banner: { arrows: 'star', markers: 'lines' } }, ORIGINAL_LOOK).banner` gives `arrows === 'round'` and `markers === 'lines'`.
  - `footer limits`:
    - 6 columns become 4;
    - an own column with 10 links keeps 8;
    - links `javascript:alert(1)`, `http://x.com` and `//evil.com` are dropped;
    - `/about` and `https://x.com` are kept;
    - an about text of 300 characters becomes 200.
  - `non-own columns carry no links`: `{source:'shop', links:[{label:'a',href:'/a'}]}` comes back without `links`.
  - `no bottom-bar keys survive`: `safeLook({ footer: { poweredBy: false, legal: [] } }, ORIGINAL_LOOK).footer` has no `poweredBy` or `legal` key.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (cannot find module `website/src/siteLook`).
- [ ] **Step 3: Implement `website/src/siteLook.ts`** with the interfaces above. `STARTING_LOOKS` holds 8 hand-picked whole looks, each with a different banner arrows/markers pair and a different footer layout/background pair, so neighbouring seeds differ visibly. Don't use the cross-product of all options.
- [ ] **Step 4: Run `npm test`.** Expected: the site-look tests PASS and the rest stay green.
- [ ] **Step 5: Commit**: `git add website/src/siteLook.ts src/test/siteLookTests.ts src/test/runTests.ts && git commit -m "feat(website): site look options, starting styles and make-safe"`

### Task 2: Per-slide and per-card fields

**Files:**
- Modify: `website/src/heroSlides.ts`
- Modify: `website/src/adCards.ts`
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Produces:
  - `HeroSlide` gets new optional fields:
    - `align?: HeroAlign`, where `HeroAlign = 'left' | 'centre'`;
    - `place?: HeroPlace`, where `HeroPlace = 'top' | 'middle' | 'bottom'` (used only when `side === 'background'`).
  - `HeroSide` becomes `'right' | 'left' | 'background'`. `HERO_SIDES` gets the third entry, labelled "Behind the words".
  - `heroLayout(slide)` also returns `align` and `place`, with defaults `'left'` and `'bottom'`. When `side === 'background'` and the slide has no images, it returns `side: 'right'`.
  - `AdCard` gets new optional fields:
    - `picture?: AdPicture`, where `AdPicture = 'right' | 'left' | 'top' | 'background'`;
    - `textPlace?: AdTextPlace`, where `AdTextPlace = 'top' | 'middle' | 'bottom'`.
  - Also added: `AD_PICTURES` and `AD_TEXT_PLACES` (`{value, label}[]`), and `adLayout(card): { picture: AdPicture; textPlace: AdTextPlace }`. Unknown values fall back to right/top. `background` with no image gives right.

- [ ] **Step 1: Write the failing tests**:
  - `heroLayout falls back`: `heroLayout({id:'a',title:'t',images:[],side:'background'} as HeroSlide).side === 'right'`.
  - With one image, `side` stays `'background'`.
  - `{align:'middle'}` gives `align === 'left'`.
  - `adLayout falls back`: `{picture:'background'}` with no image gives `'right'`. `{textPlace:'side'}` gives `'top'`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the fields and functions above.
- [ ] **Step 4: Run `npm test` and `npx tsc --noEmit -p .`.** Expected: PASS and no type errors. The `HeroSide` widening may need `'background'` handled in `slideClasses` in `website/src/pages/HomePage.tsx`; for now treat it as `right` (Task 5 draws it).
- [ ] **Step 5: Commit**: `feat(website): picture and text place for slides and cards`

### Task 3: Database: store, check and serve the look

**Files:**
- Create: `supabase/migrations/20261231005_website_looks.sql`
- Create: `supabase/tests/website/site_look_test.sh` (pattern: `supabase/tests/website/drafts_test.sh`)

**Interfaces:**
- Produces, all in one migration that can run twice:
  - `website_settings.look jsonb NULL`, with CHECK `fn_valid_site_look(look) AND pg_column_size(look) < 20000` (constraint name `website_settings_look_check`).
  - `fn_valid_site_look(p jsonb) RETURNS boolean`, IMMUTABLE:
    - NULL is valid;
    - otherwise it must be an object with only the keys `banner`, `cards`, `footer`, each an object with only its known keys and known values (the same lists as Task 1);
    - `footer.columns`: an array of at most 4, each with keys only from `source`, `title`, `hidden`, `links`; `source` must be known; `title` at most 30 characters;
    - `links` only on `own`, at most 8, each with exactly `label` (1-30 characters) and `href`, which passes `fn_valid_link(href)`, the existing rule in 20261204007;
    - `contact` holds only the 6 boolean keys; `social` is a boolean; `about` is a string of at most 200 characters.
  - `fn_valid_hero_slides`:
    - copy the current body from `20261120001_schema.sql:8224-8301`;
    - add `align` and `place` to the allowed keys;
    - `side` may be `'background'`;
    - `align` must be in (`left`, `centre`) and `place` in (`top`, `middle`, `bottom`).
  - `fn_valid_ad_cards`:
    - copy the body from `20261120001_schema.sql:8169-8221`;
    - add `picture` (`right`, `left`, `top`, `background`) and `textPlace` (`top`, `middle`, `bottom`).
  - `fn_website_look_seed(p_business_id uuid) RETURNS integer`, IMMUTABLE, body `('x' || left(md5(p_business_id::text), 7))::bit(28)::int`. It is the public seed for the starting style; the business id itself is never sent. GRANT EXECUTE to `authenticated` and `service_role`.
  - `fn_website_live_document`: add `'look', COALESCE(s.look, 'null'::jsonb)` (copy the function from `20261204007:2611`).
  - `fn_website_apply`:
    - add a check before the update: `IF NOT public.fn_valid_site_look(NULLIF(p_doc->'look','null'::jsonb)) THEN RAISE EXCEPTION 'A website look setting is not allowed. Footer links go to a page of this website (starting with /) or a secure web address (https).'`;
    - set `look = NULLIF(p_doc->'look','null'::jsonb)`.
  - `fn_website_check_document`: add `WHEN SQLERRM LIKE '%look%' THEN 'A website look setting is not allowed.'`.
  - `website_draft_get`: the returned object gains `'lookSeed', fn_website_look_seed(p_business_id)`. Copy the latest definition: run `grep -l "FUNCTION public.website_draft_get" supabase/migrations/*.sql | tail -1`.
  - `get_public_storefront`: copy from `20261231001_company_website.sql:399`. Add `'look'` inside the `jsonb_strip_nulls(...)` block (`s.look`), and `'lookSeed', fn_website_look_seed(v_id)` in the outer object.
  - `get_preview_storefront`: copy from `20261204007:~3089`. Add `'look', NULLIF(v_doc->'look','null'::jsonb)` in its strip-nulls block, and `'lookSeed'` likewise.
  - Header comment: what the migration does, plus a `-- Reverse:` line, as other migrations have.

- [ ] **Step 1: Write the failing DB test** `site_look_test.sh`. It sources `../promotions/lib.sh` and uses B1/B2 and owner/cash as in `drafts_test.sh`. Cases:
  - `migration is repeatable`: running the file twice gives no ERROR.
  - `owner saves a look`: `save owner $B1 '{"look":{"banner":{"arrows":"pill"}}}' <rev>` succeeds.
  - `cashier is refused`: `save cash $B2 ...` contains `permission`.
  - `unknown arrow refused`: `{"look":{"banner":{"arrows":"star"}}}`; publish fails containing `look`.
  - `unsafe footer link refused`: an own column with `href` `javascript:alert(1)` contains `not allowed`.
  - `powered by cannot be set`: `{"look":{"footer":{"poweredBy":false}}}` is refused.
  - `5 columns refused`.
  - `slide background accepted, slide align 'middle' refused`.
  - `card picture top accepted, card picture 'sideways' refused`.
  - `nothing changes before publish`: after a draft save, `live mainshop "->'look'"` is still null. After `website_publish`, it carries `{"banner":{"arrows":"pill"}}`.
  - `seed is stable and not the id`: `lookSeed` on the storefront equals `fn_website_look_seed('$B1')`, and the storefront text does not contain `$B1`.
  - `old data still valid`: all existing rows pass the new checks (`select count(*) from website_settings where not fn_valid_hero_slides(hero_slides) or not fn_valid_ad_cards(ad_cards)` gives 0).
- [ ] **Step 2: Run** `C=supabase_db_isms-seedtest bash supabase/tests/promotions/rebuild.sh && C=supabase_db_isms-seedtest bash supabase/tests/website/site_look_test.sh`. Expected: FAIL (the migration file is missing).
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run the test and `drafts_test.sh` again.** Expected: all PASS. Then run `bash supabase/tests/permissions/permissions_test.sh`. Expected: PASS (grants).
- [ ] **Step 5: Commit**: `feat(db): website look part, checks and look seed`

### Task 4: Draft wiring in the app and website types

**Files:**
- Modify: `src/services/websiteDraft.ts`. Add `look: SiteLook | null` to `WebsiteDocument`, and `lookSeed?: number` to the draft-get result type.
- Modify: `website/src/api.ts`. Add `look?: unknown` and `lookSeed?: number` to `Storefront`.
- Modify: `src/features/website/ContentScreen.tsx`. Pass `look` and `lookSeed` to the editors (used in Tasks 8-10).
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Consumes: `siteLookFor` (Task 1).
- Produces: `editorLook(doc: Pick<WebsiteDocument,'look'|'brand'>, seed: number | undefined): SiteLook`, exported from `src/services/websiteDraft.ts`. It returns `siteLookFor(doc.look, seed, doc.brand?.design_preset ?? undefined)`. Check the brand key name in `WebsiteDocument.brand`; the DB field is `design_preset`.

- [ ] **Step 1: Write the failing test**: `editorLook({look:null, brand:{design_preset:'modern'}}, 5)` deep-equals `startingLook(5)`, and `{look:null, brand:{design_preset:'original'}}` gives `ORIGINAL_LOOK`. This is Review Focus 1.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the types and `editorLook`. Save through the existing `useSaveToDraft` with `save({ look }, 'Site look')`.
- [ ] **Step 4: Run `npm test` and `npx tsc --noEmit -p .`.** Expected: PASS.
- [ ] **Step 5: Commit**: `feat(website): look part in the website draft`

### Task 5: Website banner draws the look

**Files:**
- Modify: `website/src/pages/HomePage.tsx`: the `Hero()` carousel, `slideClasses`, and the arrows, dots and notch.
- Modify: `website/src/pages/HomeShowcase.tsx` (`HeroOverlay`, `HeroCollage`) and `website/src/pages/HomeSections.tsx` (`HeroStatement`): corners and width only.
- Create: `website/src/pages/heroLook.ts`: class maps (pure functions, so they can be tested).
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Consumes: `siteLookFor(site.look, site.lookSeed, site.brand?.designPreset)`, then `look.banner`. Also `heroLayout(slide)` (Task 2).
- Produces: in `heroLook.ts`:
  - `arrowClass(style: ArrowStyle): string | null` (null means no arrows);
  - `cornerClass(c: Corners): string` (`rounded-3xl` / `rounded-lg` / `rounded-none`);
  - `markerText(style, index, total): string | null` (`'2 / 4'` for numbers);
  - `slideTextClasses(layout: ReturnType<typeof heroLayout>): string`.
- Rules:
  - Arrows, markers and motion apply to the carousel only.
  - Corners and width apply to all 5 hero variants.
  - Full width removes the side margins and the corners.
  - Fade swaps opacity instead of `translateX`. None never auto-advances.
  - Background side: the image is `absolute inset-0 object-cover`, and the words sit in a box `bg-black/55 text-white` at the chosen place.
  - Jump `plain` is the round button without the notch cut; `none` removes it.

- [ ] **Step 1: Write the failing tests**:
  - `arrowClass('none') === null`;
  - `markerText('numbers', 1, 4) === '2 / 4'`;
  - `markerText('dots', 0, 4) === null`;
  - `cornerClass('square') === 'rounded-none'`;
  - `slideTextClasses` for a background slide contains `bg-black/55`;
  - `homeHtml` for a store with `look: {banner:{arrows:'none'}}` still renders (no throw).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** `heroLook.ts` and use it in the 4 hero components. With `ORIGINAL_LOOK` the class strings must equal today's; compare with `git diff` on the class names.
- [ ] **Step 4: Run `npm test`, then `npm run website:dev`.** Look at a test shop with arrows pill / markers numbers / fade, and with arrows none, on a phone and on a computer width. Expected: the controls change and nothing overlaps.
- [ ] **Step 5: Commit**: `feat(website): banner arrows, markers, motion, corners and width`

### Task 6: Website advert cards draw the look

**Files:**
- Modify: `website/src/pages/HomePage.tsx` (`AdPoster`, `AdPosters`)
- Create: `website/src/pages/adLook.ts`
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Consumes: `look.cards` (Task 1), `adLayout(card)` (Task 2).
- Produces:
  - `posterFrame(cards: CardLook): string`: height `aspect-[16/9]` / `aspect-[4/3]` / `aspect-[3/4]`, plus corners;
  - `posterParts(layout: {picture, textPlace}): { image: string; text: string }`;
  - `posterButton(b: ButtonLook): string`.
- Rules:
  - Right is today's layout.
  - Left mirrors it.
  - Top puts the image on the upper 55% and the words below.
  - Background fills the card with the image and puts the words in a tone-coloured box at 90%.
  - Text place sets `justify-start` / `justify-center` / `justify-end` on the text column.

- [ ] **Step 1: Write the failing tests**:
  - `posterFrame({height:'standard',corners:'rounded',button:'pill'})` contains `aspect-[4/3]`;
  - `posterParts({picture:'background',textPlace:'bottom'}).text` contains `justify-end`;
  - Review Focus 5: read `website/src/pages/HomePage.tsx` as text and check that the `AdPoster` source has no `aspect-[` literal (the height comes only from `posterFrame`).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** With the original look, the output classes must match today's.
- [ ] **Step 4: Run `npm test`, then check in `website:dev`** a row of 3 posters with right, top and background. Expected: equal heights, and the words are readable.
- [ ] **Step 5: Commit**: `feat(website): advert card height, picture and text place, button look`

### Task 7: Website footer draws the look

**Files:**
- Modify: `website/src/Layout.tsx`: `Footer()`, `FooterLinks` (~1450-1680).
- Create: `website/src/footerLook.ts`
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Consumes: `look.footer` (Task 1). The existing link lists: the shop links, `HELP_LINKS`, the account links, `COMPANY_LINKS`.
- Produces:
  - `footerColumns(f: FooterLook, builtIn: Record<Exclude<FooterSource,'own'>, {title: string; links: FooterLink[]}>): {title: string; links: FooterLink[]}[]`. It skips hidden columns and uses the column title or the built-in title.
  - `footerTheme(f): { band: string; text: string; divider: string }`.
- Rules:
  - The bottom bar (©, `LEGAL_LINKS`, version, Powered by, Back to top) is rendered outside anything driven by `look`. Its JSX does not read `look` at all.
  - `render.ts` (server footer) keeps Powered by as today.
  - The layouts:
    - `centred` puts the logo, name and about in the centre with the columns in one inline row;
    - `light` uses a light band with `border-t` dividers between columns;
    - `bigname` shows the shop name at `text-5xl` or larger above the columns.
  - Contact lines and the rating show only where their flag is on. Social icons come from the brand `social_links` when `social` is on.

- [ ] **Step 1: Write the failing tests**:
  - `footerColumns` with 4 hidden columns returns `[]`;
  - an own column returns its links;
  - a column with `title:'Help'` and `source:'care'` returns the title `Help`;
  - Review Focus 3: the source text of the bottom-bar JSX block in `Layout.tsx` (between the markers `{/* bottom bar: fixed */}` and `{/* end bottom bar */}`, which you add) contains `Powered by` and does not contain `look`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** With the original look, the footer matches today's.
- [ ] **Step 4: Run `npm test`, then check in `website:dev`** each of the 4 layouts × 3 backgrounds on a phone width. Expected: Powered by shows every time, and the text is readable on light backgrounds.
- [ ] **Step 5: Commit**: `feat(website): footer layouts, backgrounds, columns and contact lines`

### Task 8: Editor tidy-up (alignment fix)

**Files:**
- Modify: `src/components/website/AdCardsEditor.tsx` (fields grid ~190, colour radiogroup ~162)
- Modify: `src/components/website/HeroSlidesEditor.tsx` (fields ~582, colour choices)
- Test: `src/test/siteLookTests.ts`

**Interfaces:**
- Consumes: `Field` from `src/components/shared/Input.tsx` (`label`, `hint`, `group`).
- Rules:
  - Every text box is wrapped in `<Field label=... hint=...>`.
  - Labels are short, single words or short phrases: "Small line on top", "Headline", "Words", "Button text", "Card opens", "Link".
  - Hints move to `hint` (e.g. "Optional", "Leave empty for no button").
  - The fields grid is `grid gap-3 sm:grid-cols-2 items-start`.
  - Colour chips are `grid grid-cols-3 sm:grid-cols-6 gap-2`, each chip `h-9 w-full`.
  - A raw `<select>` found in these files is replaced by `SearchableDropdown` or `Segmented`.

- [ ] **Step 1: Write the failing test** `editor labels are one line`. For both files, read the source text and assert:
  - no `<label className="block text-sm`;
  - no `(optional)` or `(empty` inside a `label=` string;
  - no `<select`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test`, then `npm run dev` and open Website > Content > Adverts** at 1280 px and 400 px wide. Expected: the boxes in each row line up, and the colour chips form an even grid.
- [ ] **Step 5: Commit**: `fix(app): advert and banner editor fields line up`

### Task 9: Banner and card style controls in the editors

**Files:**
- Create: `src/components/website/LookChoices.tsx`: a generic `<LookChoice>`, which is a `Field group` plus a `Segmented` over a `LOOK_OPTIONS` list, with a small drawing per option where one helps (arrows, markers, card height, picture place).
- Modify: `HeroSlidesEditor.tsx`:
  - a "Banner style" card at the top: arrows, markers, place, corners, motion, jump, width;
  - in `LayoutChoices` (~445): the Background side, plus align and place (place only while side is background).
  - `DevicePreview` draws the chosen arrows, markers and background box.
- Modify: `AdCardsEditor.tsx`:
  - a "Card style" card at the top: height, corners, button;
  - in `CardEditor`, for posters only: picture and text place;
  - `CardPreview` uses `posterFrame` / `posterParts` / `posterButton` (Task 6).
- Modify: `ContentScreen.tsx`: the banner and advert editors get `look` and `onLook(next: SiteLook)`, which calls `save({ look: next }, 'Site look')`.

**Interfaces:**
- Consumes: `LOOK_OPTIONS`, `editorLook`, `HERO_SIDES`, `AD_PICTURES`, `AD_TEXT_PLACES`, `posterFrame`, `posterParts`, `posterButton`, `arrowClass`, `markerText`.
- Produces: `LookChoice<T extends string>({ label, value, options, onChange, draw? }: { label: string; value: T; options: {value: T; label: string}[]; onChange: (v: T) => void; draw?: (v: T) => React.ReactNode })`.

- [ ] **Step 1: Write the failing test**: a source check that both editors import `LookChoice` and that `HeroSlidesEditor.tsx` references `'background'`. Plus a unit test: saving the editor's starting look unchanged produces the same `look` as `editorLook` (Review Focus 1, end to end through the `onLook` value built by the editor's pure helper `withBanner(look, patch)`, exported from `LookChoices.tsx`).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test` and `npx tsc --noEmit -p .`, then in `npm run dev`** change the arrows, save, and open Preview. Expected: the preview site shows the new arrows, and the live site does not until Publish.
- [ ] **Step 5: Commit**: `feat(app): banner and card style choices`

### Task 10: Footer part in Content

**Files:**
- Create: `src/components/website/FooterEditor.tsx`
- Modify: `src/features/website/ContentScreen.tsx`: add the part `footer`, labelled "Footer", to the Segmented between Adverts and Guides.

**Interfaces:**
- Consumes: `FooterLook`, `LOOK_LIMITS`, `safeLook`, `LookChoice`, `footerColumns` (Task 7, for the preview).
- Produces: `FooterEditor({ look, onSave }: { look: SiteLook; onSave: (next: SiteLook) => Promise<void> })`.
- Contents:
  - layout and background choices;
  - a column list (up to 4), each with a title `Input`, a source `Segmented`, up/down buttons, a hide `Switch`, and for `own`: up to 8 link rows (label `Input` + link `Input`, with an inline error from the same rule as `safeLook`);
  - 6 contact `Switch`es and a social `Switch`;
  - about: a `Segmented` "Shop description / Own words" plus an `Input` (200);
  - a fixed note under the preview: "The bottom line (copyright, Terms, Privacy, Powered by) is the same on every site."
  - "Add column" is disabled at 4 and "Add link" at 8.

- [ ] **Step 1: Write the failing test** (a pure helper exported from `FooterEditor.tsx`): `footerProblem(f: FooterLook): string | null`.
  - It returns `'A link needs a name and an address starting with / or https://'` for an own link `http://x.com`.
  - It returns null for the `ORIGINAL_LOOK` footer.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Save is blocked while `footerProblem` returns text.
- [ ] **Step 4: Run `npm test`, then in `npm run dev`** set the layout to Big name, hide Company, add an own column with 2 links, save, and Preview. Expected: the preview footer matches, and Powered by is present.
- [ ] **Step 5: Commit**: `feat(app): footer editor in Website > Content`

### Task 11: Finish list and notes

**Files:**
- Modify: `docs/TO_FINISH.md` (new entry at the top)
- Modify: `docs/superpowers/specs/2026-12-05-website-looks-design.md` (Status: approved 2026-12-05, built)

- [ ] **Step 1: Add the To finish steps**:
  1. Apply the DB change: `bash scripts/db-push.sh` (or `npx supabase db push`), then `bash scripts/check-live-grants.sh`. Expected: no missing grants.
  2. Deploy the website: `npm run website:deploy:test`. On the test site, check that a shop with no saved look shows its starting style and that Powered by is in the footer.
  3. **You:** in Website > Content, change a banner style and the footer, then Publish. The live site should change only after Publish.
  4. **You:** release the app update that has the new editors.
- [ ] **Step 2: Run the full check**: `npm test && npx tsc --noEmit -p .`, plus `site_look_test.sh` and `drafts_test.sh`. Expected: all green.
- [ ] **Step 3: Commit**: `docs: website looks to-finish steps`
