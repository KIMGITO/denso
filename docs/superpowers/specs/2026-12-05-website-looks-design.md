# Website looks: banner, advert card and footer styles

Date: 2026-12-05. Status: approved by the owner 2026-12-05, built (branch website-looks-build). Plan: docs/superpowers/plans/2026-12-05-website-looks.md.

## Why

Every shop website on the platform opens with the same-looking banner, advert cards and footer.
Today Website > Content only lets a shop change colours, pictures and words. The owner wants each
company's site to look like its own, by letting shops choose the shape of things too: the
banner's arrows and dots, the advert cards' height, picture and text position, and the footer's
layout and sections. "Powered by" stays on every site.

The editors for these parts also have misaligned fields (a label that wraps to two lines pushes
its box down, so side-by-side boxes don't line up). That is fixed in the same change.

## Goals

- More visible variety between sites, chosen in Website > Content.
- Choices stay safe: whatever a shop picks, the page still looks finished on phones and computers.
- Sites nobody has styled already differ from each other.
- The editors are tidy: boxes in a row line up, colour choices sit on an even grid.

## Non-goals

- Free-form design (any font size, any pixel spacing, custom CSS).
- Changing the other home sections (categories, products, offers). Their variants already exist
  in the Homepage builder.
- New colour sets. The 6 existing colours stay as they are.

## Anti-goals (a failure even if it works)

- A choice that can make the page look broken (cards in one row with different heights, text on
  top of a picture with no contrast, a footer with no way to reach the shop).
- Removing or hiding "Powered by", Terms, Privacy or the copyright line, by any setting.
- A shop's live site changing look without the owner publishing. The one exception is the starting
  style for unstyled sites (see below), which ships with the website release.

## Approaches considered

- **A. One style per site.** Banner, card and footer style are picked once; every slide and card
  follows it. Consistent and simple, but every card on a site looks alike.
- **B. Every slide and card has its own choices.** Most freedom, but makes messy pages easy (three
  cards in a row with different heights) and is the biggest editor change.
- **C. Mix (chosen by the owner).** Things that must match across the page are set once per site;
  things that depend on the content are set per slide or card; legal and platform parts are fixed.

## The design

### What is set once per site ("Site look")

A new part of the website draft, `look`, saved and published like the banner and adverts.

**Banner style** (top of the Home banner editor):

| Choice | Options (first = default) |
|---|---|
| Arrows | Round, Square, Pill, Thin bar at the sides, None (swipe and dots only) |
| Slide markers | Dots, Lines, Numbers ("2 / 4"), None |
| Marker place | Under the banner, Inside at the bottom |
| Corners | Rounded, Slightly rounded, Square |
| Motion | Slide, Fade, None |
| Jump button | Notch with round button (today's look), Plain button, None |
| Width | Inside the page margins, Full width |

**Advert card style** (top of the Adverts editor):

| Choice | Options |
|---|---|
| Card height | Short, Standard (today, 4:3), Tall |
| Corners | Rounded, Slightly rounded, Square |
| Button look | Pill (today), Square button, Text link with arrow |

**Footer** (a new "Footer" part in Content, between Adverts and Guides):

| Choice | Options |
|---|---|
| Layout | Columns on dark band (today), Centred and simple, Light with dividers, Big name |
| Background | Dark brand band (today), Light, Page colour |
| Columns | Up to 4. Each one can be renamed, moved, hidden, or set to the shop's own links (up to 8 links, label + safe address) |
| Contact lines | Show or hide each: phone, WhatsApp, email, address, opening hours, rating |
| Social icons | On or off (links come from Brand) |
| About text | The shop's description, or their own short line (up to 200 characters) |

Fixed on every footer whatever is chosen: the copyright line, Terms and Privacy links, the website
version, the back-to-top button and "Powered by". They sit in the bottom bar, outside anything the
shop can edit. The database refuses a saved footer that tries to add or replace them.

The built-in columns (Shop, Customer care, My account, Company) stay as the defaults. A shop that
hides every column still gets the bottom bar and its contact lines.

### What is set per slide or card

**Banner slide** (added to each slide's existing Layout choices):
- Picture place on wide screens: Right (today), Left, Background (photo fills the slide, words on
  top with a shaded box behind them so they stay readable).
- Text place: Left-aligned (today) or Centred. With a background picture, also Top, Middle or
  Bottom.

**Advert card** (poster cards):
- Picture place: Right (today), Left, Top (picture above the words), Background (photo fills the
  card, words on a shaded box).
- Text place: Top (today), Middle, Bottom.

Offer bars (strip cards) are one thin line and stay as they are.

### Starting style for unstyled sites

When a site has no saved `look`, the website derives one from the business id: the same shop
always gets the same style, and two shops get different ones. Only combinations that are known to
look good are used (a short hand-picked list, not every combination). Sites on the "original"
design keep today's exact look. The editor shows the derived style as the starting point, so the
first save keeps what the owner already sees.

### Editor tidy-up (Home banner and Adverts)

- Every field uses the shared `Field` (`src/components/shared/Input.tsx`): a one-line label above,
  "optional" and other hints below the box. Boxes in a two-column row then always line up.
- Colour choices sit on an even grid (3 across on phones, 6 on wider screens), the same size each.
- Choices for the new style options use `Segmented`/`Choice` with small drawings, like the existing
  phone/side layout picks; no raw `<select>`.
- The live preview on each card and slide draws the chosen style, so owners see what they get.

### Data and safety

- `look` is a new jsonb part of the website document (draft and published), next to `heroSlides`
  and `adCards`. One TypeScript module in `website/src/` holds the types, the option lists with
  their app words, the defaults, the derived starting style and the "make safe" function. The app
  and the website both import it, as they do `heroSlides.ts` and `adCards.ts`.
- New per-slide and per-card fields are optional, so old saved slides and cards keep working.
  Unknown values fall back to the default, as `heroLayout` does today.
- The database checks the new values on save and on publish: `fn_valid_hero_slides` and
  `fn_valid_ad_cards` learn the new fields, and a new `fn_valid_site_look` checks `look` (known
  option names only, footer links through the same safe-address rule, length limits). Only staff
  with `business.update` may save, as today.
- No money moves; the money rules don't apply.

## Calls made by Claude (owner can correct)

- The option lists in the tables above, and the footer limits (4 columns, 8 links each, 200
  characters of about text).
- Fade and None motion respect "reduce motion" the same way Slide does today.
- Background-picture modes always get a shaded box behind the words, never bare text on a photo.
- Footer gets its own spot in Content rather than going into Brand.
- The starting style is derived from the business id, not random, so it never changes between visits.

## Left to the builder

- Exact class names and sizes for each option, matching the existing design tokens.
- How the derived-style list is chosen (6 to 10 combinations).
- The migration number and wiring into `website_draft_*` functions.
- Tests: the "make safe" function, the derived style (stable, varied), the DB validators (good and
  bad values, Powered by not removable), and the editor fields lining up.
