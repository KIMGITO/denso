# How-to videos: design

Date: 2026-12-29 (revised the same day: YouTube instead of own streaming, all user-guide topics).
Status: awaiting owner approval.

## Intent

Shop owners and staff learn Denso tasks by watching short videos instead of reading the user guide.
Each video has its own link (sent on WhatsApp, linked from the documents). Click it and it plays. The
picture quality follows the viewer's internet automatically up to 1080p, and the viewer can pick a
quality by hand. YouTube's player does both for a 1080p upload.

## Decided by the owner

- Audience: shop staff and owners already using Denso.
- Format: screen videos of the app with voice (not narrated slides).
- Hosting: **YouTube, public** videos (revised from own streaming on Cloudflare).
- Scope: **every topic of the staff user guide** (`documentation/current/02-user-guide.md`), about 40
  videos (list below).
- Upload: **by drag-and-drop in YouTube Studio now.** Each file is named with its title; one details
  file holds every title, description and chapter list to paste. Uploading by computer comes later,
  after Google's YouTube API audit (computer uploads from an unaudited project are locked private). The
  audit request is prepared in this work.
- Links: a "Watch how" link under each topic in the user guides and their PDFs.

## The videos (slug: guide section)

1. `getting-around`: 1.1-1.5 (menu, the three rules, numbers, finding a screen, downloads)
2. `signing-in-and-joining`: public guide "Signing in and joining"
3. `make-a-sale`: 2.1 POS
4. `payment-methods`: 2.1 POS (cash, M-Pesa, Airtel, card, bank, credit, payment code)
5. `sales-log`: 2.2
6. `receipts-and-printing`: 2.2a
7. `online-orders`: 2.3
8. `shop-website`: 2.4
9. `payment-prompts`: 2.5
10. `customers`: 3.1
11. `customer-pays-debt`: 3.1 (debts and wallet)
12. `marketing`: 3.2
13. `promotions-and-points`: 3.3
14. `regular-orders`: 3.4
15. `feedback`: 3.5
16. `adding-products`: 4.1
17. `receiving-stock`: 4.1 (restock, counts)
18. `stock-history`: 4.2
19. `stock-transfers`: 4.3
20. `recipes`: 4.4
21. `buying`: 5.1
22. `deliveries`: 5.2
23. `payments-and-expenses`: 6.1
24. `unclaimed-payments`: 6.2
25. `petty-cash`: 6.3
26. `finance-and-accounting`: 6.4
27. `home`: 7.1
28. `stock-report`: 7.2
29. `shift`: 8.1 (clock in, end-of-shift report)
30. `workers`: 8.2
31. `roles`: 9.1
32. `email`: 9.2
33. `audit-log`: 9.3 and 9.3a
34. `business`: 9.4
35. `settings`: 9.5
36. `maintenance-notices`: 9.6
37. `assistant`: 10.1
38. `notifications`: 10.2
39. `my-profile`: 10.3 and 10.4
40. `customer-website`: Part XI (what shoppers see)
41. `something-looks-wrong`: Part XII

## Goals

- One task per video, 1 to 3 minutes, 1920x1080, 30 fps, written from the guide and checked against
  the app source for button and screen names.
- Captions burned into the picture (my call: shop staff often watch with the sound off, and it saves
  uploading 40 caption files by hand).
- YouTube chapters in each description where the video has at least 3 parts of 10 s or more.
- A thumbnail per video (1280x720) for when the channel allows custom thumbnails.
- One playlist "Denso how-to videos", in guide order.

## Non-goals

- No own streaming, player or video pages on `denso.co.ke` this round.
- No uploading by computer until the audit passes; no Swahili versions; no buyer tours.

## Anti-goals

- Real customer or shop data on screen: only the fictional demo shop on the TEST database is filmed.
- Plan prices, internal URLs, secrets or personal phone numbers in a video or its description.
- A video that shows old behaviour after a screen changes and nobody notices: each script names its
  guide section, so the documentation rule catches it.

## Approaches considered

1. Own streaming on Cloudflare (first choice, dropped): free to run, own branding, but a player and
   pages to build and keep.
2. **YouTube (chosen):** free, quality switching built in, people already know the player, public
   videos can bring new shops; YouTube branding and suggested videos are accepted.
3. Cloudflare Stream: ready player, monthly bill.

Upload routes: drag-and-drop (chosen now), computer upload (after the audit), computer upload kept
private (rejected: nobody could watch).

## How it is made

- Scripts in the repo: `documentation/videos/<slug>.md` (title, description, guide section, steps:
  what is shown, what is said, optional chapter name; and `youtube:` once uploaded). A small script
  builds `documentation/videos/catalogue.json` from them.
- Production in `~/Projects/denso-ads/howto/`, reusing the ad pipeline: Playwright capture of the demo
  shop, edge-tts voice `en-US-AndrewNeural`, Remotion render (cursor glide, click ring, gentle zoom,
  captions), ffmpeg check of the output.
- Upload pack: `~/Projects/denso-ads/howto/upload/` with `NN Title.mp4`, `NN Title.jpg` and
  `youtube-details.md`.
- Links back: the owner pastes the YouTube links; they go into each script's `youtube:` line and the
  "Watch how" lines in both user guides.

## Constraints

- Documentation rule (guides, version lines, PDFs), finishing rule (`docs/TO_FINISH.md`), secrets rule
  (Google Cloud OAuth files later in `~/denso-secrets/shared/`), no Claude credit in commits.
- **Voice licence:** edge-tts is a grey area for commercial use, and public YouTube videos for a paid
  product are commercial. Azure Speech free tier gives the same voice under a clear licence; it needs an
  Azure account (owner step). Decide before the upload.

## Left to the builder

- Exact Remotion look and timings (after the owner checks the first video).
- How long topics are split into steps.
