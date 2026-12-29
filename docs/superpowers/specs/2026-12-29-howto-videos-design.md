# How-to videos: design

Date: 2026-12-29. Status: awaiting owner approval.

## Intent

Shop owners and staff learn Denso tasks by watching short videos instead of reading the user guide.
Each video has its own link (sent on WhatsApp, linked from the documents). Click it and it plays. The
picture quality follows the viewer's internet automatically up to 1080p, and the viewer can also pick
a quality by hand.

## Decided by the owner

- Audience: shop staff and owners already using Denso (not prospective buyers).
- Format: screen videos of the app with voice and captions (not narrated slides).
- Hosting: our own streaming on Cloudflare, links on `denso.co.ke` (not YouTube, not Cloudflare Stream).
- First batch, 8 videos:
  1. Signing in and joining a shop
  2. Making a sale
  3. Quick sale and payment methods
  4. A customer pays their debt
  5. Adding and receiving stock
  6. Recording an expense and petty cash
  7. The end-of-shift report
  8. Notifications and reminders

## Goals

- One task per video, 1 to 3 minutes, made from `documentation/public/06-user-guide.md` (detail checked
  against `documentation/current/02-user-guide.md` and the app source).
- Watch page per video at `https://denso.co.ke/help/videos/<slug>` and a list page at `/help/videos`.
- Player: **Auto** (adaptive) plus a menu of 1080p, 720p, 480p, 360p. Auto starts low so playback starts
  fast on slow mobile data, then climbs. The menu shows what Auto is playing ("Auto (720p)").
- Captions on by default, can be switched off.
- Link previews: each page has a title, description and poster picture, so a WhatsApp share shows a card.
- Each document section that has a video gets a "Watch how" link to it.

## Non-goals

- No sign-in to watch; no view counts or analytics in this round.
- No uploading of videos by shops; no Swahili versions yet.
- No videos for buyers (sales tours) in this round.

## Anti-goals (failure even if it works)

- Real customer or shop data on screen. Only the fictional demo shop on the TEST database is filmed.
- Prices, live internal URLs, secrets or personal phone numbers in a video (public documents rule).
- A video that shows old behaviour after a screen changes and nobody notices.
- Long buffering on slow phones.

## Approaches considered

1. **Own streaming on Cloudflare (chosen).** HLS in four qualities stored in R2, served by the existing
   `denso.co.ke` worker, played by our own page. Free to run (R2 has no egress charge), no outside
   branding, Denso links. Costs about a day of building the player page.
2. YouTube unlisted. Free, quickest, built-in quality switching; but YouTube branding, suggested videos,
   possible ads, links leave Denso.
3. Cloudflare Stream. Ready player and encoding; monthly bill per minutes stored and watched, one more
   service to manage.

## How it is made

### Production (outside the repo, beside the ad pipeline)

- Lives in `~/Projects/denso-ads/howto/` and reuses that pipeline: Playwright capture
  (`tools/capture.mjs` pattern, app on :5180 against TEST with the Mama Njeri demo shop), Remotion
  (`video-studio`), edge-tts voice **en-US-AndrewNeural**.
- Each video is a list of steps. Each step: a screenshot at 1920x1080, where the click happens, and the
  narration line. Remotion animates a cursor to the spot, a click ring, and a gentle zoom on the area
  that matters; captions come from the edge-tts subtitle timings.
- Narration scripts are committed in the repo at `documentation/videos/<slug>.md` (title, steps,
  narration text, the guide section it comes from), so the documentation rule keeps them in step with
  the app. Rendered media are never committed.
- One command per video builds, encodes and uploads it: e.g. `node howto/build.mjs make-a-sale`.

### Encoding

- ffmpeg, H.264 + AAC 128k, HLS with ~4 s segments, one master playlist and four renditions:
  360p ~0.8 Mbit/s, 480p ~1.4, 720p ~2.8, 1080p ~5. Plus `poster.jpg` and `captions.vtt`.
- Layout in storage: `videos/<slug>/master.m3u8`, `videos/<slug>/<height>p/...`, `poster.jpg`,
  `captions.vtt`.

### Hosting

- New R2 bucket `denso-videos`, bound read-only in `website/wrangler.jsonc` (and the test config).
- The website worker serves `/help/videos/media/<slug>/...` from the bucket with the right content
  types (`application/vnd.apple.mpegurl`, `video/mp2t` or fMP4, `text/vtt`, `image/jpeg`) and long cache
  headers for segments, short for playlists.
- `/help/videos` and `/help/videos/<slug>` are server-rendered in a new `website/worker/videosPage.ts`
  using `platformLayout.ts` (same look as the plans and contact pages). The list of videos (slug, title,
  description, length, guide section) is one JSON file the worker imports.
- Pages added to the sitemap.

### Player

- hls.js, self-hosted (no CDN), loaded only on the watch page. Safari and iPhone use hls.js through
  Managed Media Source where available, otherwise native HLS (on old iPhones the quality menu then
  shows Auto only; this is a known limit).
- Controls: play/pause, seek, captions on/off, quality menu (Auto + the four), full screen. Keyboard and
  screen-reader friendly. Light look matching the platform pages.

### Links

- `documentation/public/06-user-guide.md` and `documentation/current/02-user-guide.md`: a "Watch how"
  line under each section with a video; PDFs rebuilt.
- A "Videos" link on the `denso.co.ke` footer.

## Constraints from the project rules

- Documentation rule: guide edits, version lines, PDF rebuilds in the same change.
- Finishing rule: unfinished live steps (bucket creation, first upload, deploy) go in `docs/TO_FINISH.md`.
- Secrets rule: if uploading needs a new R2 token, it is saved in `~/denso-secrets/live/`.
- Money shown in the demo follows the 2-decimal rule (the app already does this).
- The edge-tts voice is a grey area for commercial use; Azure Speech free tier (same voice) is the
  suggested final audio, an owner step before the videos are promoted publicly.
- No Claude credit in commits.

## Left to the builder

- Exact Remotion composition and timings; whether segments are TS or fMP4.
- Exact bitrates within the ranges above.
- Whether the app gets an in-app "Watch how" link this round (only if a help area exists to put it in).
