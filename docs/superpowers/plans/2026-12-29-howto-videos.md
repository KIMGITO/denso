# How-to videos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eight how-to videos for shop staff, each at `denso.co.ke/help/videos/<slug>`, playing with Auto (adaptive) quality and a manual 360p-1080p menu.

**Architecture:** Each video's script lives in the repo as `documentation/videos/<slug>.md`; a script turns them into `website/worker/videos.json`. The production tool in `~/Projects/denso-ads/howto/` reads that catalogue, captures the demo shop with Playwright, voices it with edge-tts, renders a 1080p MP4 with Remotion and encodes a four-quality HLS set (fMP4, one file per quality, byte ranges) that it uploads to R2 bucket `denso-videos`. The existing `denso.co.ke` worker serves the media from R2 (with Range support) and renders the list and watch pages; a small self-hosted player script uses hls.js.

**Tech Stack:** Cloudflare Workers + R2, TypeScript (worker, tests via `npm test` = `tsx src/test/runTests.ts`), hls.js 1.7.5 (`hls.light.min.js`, vendored), Playwright 1.49.1, edge-tts 7.4.2, Remotion 4.0.547, ffmpeg.

**Spec:** `docs/superpowers/specs/2026-12-29-howto-videos-design.md`

## Global Constraints

- Only the fictional demo shop (Mama Njeri Mini Mart) on the TEST database is filmed. No prices of plans, live internal URLs, secrets or personal phone numbers on screen or in narration.
- Voice: edge-tts `en-US-AndrewNeural` at `+8%`. Final audio via Azure is an owner step (To finish).
- Qualities: 360p ~800k, 480p ~1400k, 720p ~2800k, 1080p ~5000k video; AAC 128k; HLS segments ~4 s.
- Pages: `/help/videos` (list), `/help/videos/<slug>` (watch), media under `/help/videos/media/<slug>/<file>`.
- CSP allows scripts only from `'self'`: player files live in `website/public/platform/videos/`, no CDN.
- Videos are 1920x1080, 30 fps, one task each, 1 to 3 minutes.
- Project rules: no Claude credit in commits; documentation rule (guides + PDFs + version lines); finishing rule (`docs/TO_FINISH.md`); secrets rule (any new R2 token in `~/denso-secrets/live/`).
- Media are never committed to git.

## Review Focus

- A slug or file name that is not in the catalogue, or tries `..`, `%2e`, or extra slashes: must be a 404, never an R2 read of another key.
- A video still marked `published: false`: no page, no sitemap entry, no list card, media 404.
- Range requests (Safari and hls.js byte-range fetches): `bytes=a-b`, `bytes=a-` and a range past the end must give 206 with a correct `Content-Range`, or 416.
- A slow phone: Auto must start on the lowest quality and play within a few seconds; the menu must still let a viewer force 1080p.
- A browser without hls.js support (old iPhone): native HLS plays, and the menu shows only "Auto".

---

### Task 1: Video scripts and catalogue

**Files:**
- Create: `documentation/videos/README.md` (the format, 10 lines)
- Create: `documentation/videos/make-a-sale.md` (first script; steps written from `documentation/public/06-user-guide.md` "Selling" and checked against `src/` for button names)
- Create: `website/scripts/videoCatalogue.ts`
- Create: `website/worker/videos.json` (generated)
- Create: `src/test/videoTests.ts`; Modify: `src/test/runTests.ts` (import + `runVideoTests(runTest)`)
- Modify: `package.json` (script `"videos:catalogue": "tsx website/scripts/videoCatalogue.ts"`)

**Interfaces:**
- Produces (`website/scripts/videoCatalogue.ts`):
  ```ts
  export interface VideoStep { id: string; shown: string; say: string }
  export interface VideoEntry { slug: string; title: string; description: string; section: string;
    length: string | null; version: number; published: boolean; steps: VideoStep[] }
  export function parseVideoScript(markdown: string): VideoEntry   // throws Error naming the problem
  export function buildCatalogue(dir: string): VideoEntry[]       // sorted by file name
  ```
  CLI writes `website/worker/videos.json` as `JSON.stringify(entries, null, 2) + "\n"`.
- Script format: front matter `slug, title, description, section, length, version, published`; then one block per step:
  ```
  ## Step: open-till
  Shown: The till with an empty cart
  Say: To start a sale, open the Till. Press G then P, or tap Till.
  ```

- [ ] **Step 1: Write failing tests** in `src/test/videoTests.ts`, `runVideoTests(runTest)`:
  - `"Video script: parses front matter and steps"`: a two-step script gives `slug`, `published: false`, `version: 1`, `length: null` when blank, and `steps[1].say` exact.
  - `"Video script: refuses bad slugs, duplicate step ids and steps without Say"`: `slug: ../x`, two `## Step: a`, a step missing `Say:` each throw.
  - `"Video catalogue: videos.json is up to date"`: `buildCatalogue("documentation/videos")` deep-equals `JSON.parse(readFileSync("website/worker/videos.json"))`.
  - Slug rule: `/^[a-z0-9]+(-[a-z0-9]+)*$/`, max 60 chars; step id same rule.
- [ ] **Step 2:** `npm test 2>&1 | grep -i video` → the three fail (module missing).
- [ ] **Step 3:** Implement `videoCatalogue.ts`, write `make-a-sale.md` (`published: false`), run `npm run videos:catalogue`.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit: `git commit -m "feat: how-to video scripts and catalogue" -- documentation/videos website/scripts/videoCatalogue.ts website/worker/videos.json src/test/videoTests.ts src/test/runTests.ts package.json`

### Task 2: Serve video media from R2

**Files:**
- Create: `website/worker/videoMedia.ts`
- Modify: `website/worker/index.ts` (`Env.VIDEOS?: R2Bucket`-like minimal type; route in `platformPage` before the `isFilePath` line)
- Modify: `website/wrangler.jsonc`, `website/wrangler.test.jsonc` (`"r2_buckets": [{ "binding": "VIDEOS", "bucket_name": "denso-videos" }]`)
- Test: `src/test/videoTests.ts`

**Interfaces:**
- Consumes: `VideoEntry` from Task 1 (via `import VIDEOS from './videos.json'`).
- Produces:
  ```ts
  export interface VideoBucket { get(key: string, opts?: { range?: { offset: number; length?: number } }):
    Promise<{ body: ReadableStream | string; size: number; httpEtag: string } | null> }
  export function mediaKey(pathname: string, catalogue: VideoEntry[]): string | null
    // "/help/videos/media/<slug>/<file>" -> "videos/<slug>/<file>" for a published slug, else null
  export function parseRange(header: string | null, size: number): { offset: number; length: number } | 'invalid' | null
  export async function serveVideoMedia(bucket: VideoBucket | undefined, pathname: string, range: string | null,
    catalogue: VideoEntry[]): Promise<Response>
  ```
- Allowed files: `master.m3u8`, `poster.jpg`, `captions.vtt`, `(360|480|720|1080)p.(m3u8|mp4)`. Content types: `application/vnd.apple.mpegurl`, `image/jpeg`, `text/vtt; charset=utf-8`, `video/mp4`. Cache: playlists `public, max-age=60`; others `public, max-age=86400`. Always `Accept-Ranges: bytes`.

- [ ] **Step 1: Failing tests** (fake bucket = in-memory map that honours `range`):
  - `"Video media: only catalogue files of published videos"`: `mediaKey` gives the key for `make-a-sale/720p.mp4` once the test catalogue marks it published; `null` for unpublished, unknown slug, `../`, `%2e%2e`, `a//b`, `1440p.mp4`, `x.m3u8`.
  - `"Video media: ranges"`: on a 1000-byte object, `bytes=0-99` → 206, `Content-Range: bytes 0-99/1000`, length 100; `bytes=900-` → 206 `900-999/1000`; `bytes=2000-` → 416 with `Content-Range: bytes */1000`; no header → 200 full.
  - `"Video media: types and caching"`: `master.m3u8` → `application/vnd.apple.mpegurl` + `max-age=60`; missing object → 404; no bucket bound → 503.
- [ ] **Step 2:** `npm test` → these fail.
- [ ] **Step 3:** Implement; route: `if (url.pathname.startsWith('/help/videos/media/')) return withHeaders(await serveVideoMedia(env.VIDEOS, url.pathname, request.headers.get('Range'), VIDEOS))` (thread `request` into `platformPage` if not already available).
- [ ] **Step 4:** `npm test` and `npm run website:lint` → pass.
- [ ] **Step 5:** Commit (paths above), message `feat: serve how-to video media from R2 with ranges`.

### Task 3: List and watch pages, sitemap, footer link

**Files:**
- Create: `website/worker/videosPage.ts`
- Modify: `website/worker/index.ts` (routes `/help/videos`, `/help/videos/<slug>`, trailing slash tolerated)
- Modify: `website/worker/platformLayout.ts` (`platformPaths(site, videos: VideoEntry[] = VIDEOS)` adds `/help/videos` + each published `/help/videos/<slug>`, so tests pass their own catalogue; footer nav adds `Videos` → `/help/videos`; `PlatformPageOptions.ogImage?: string` overriding `/og-image.png`)
- Test: `src/test/videoTests.ts`, and update the two `platformPaths` expectations in `src/test/platformPagesTests.ts`

**Interfaces:**
- Consumes: `VideoEntry` (Task 1), `platformPage` options.
- Produces:
  ```ts
  export function videoListHtml(videos: VideoEntry[], siteUrl: string, site: PlatformSite | null, plans: PublicPlans | null): string
  export function videoWatchHtml(video: VideoEntry, siteUrl: string, site: PlatformSite | null, plans: PublicPlans | null): string
  ```
- Watch page markup the player (Task 4) relies on:
  ```html
  <div class="vp" data-src="/help/videos/media/<slug>/master.m3u8?v=<version>">
    <video controls playsinline preload="metadata" poster="/help/videos/media/<slug>/poster.jpg?v=<version>">
      <track kind="captions" src="/help/videos/media/<slug>/captions.vtt?v=<version>" srclang="en" label="English" default>
    </video>
    <button type="button" class="vp-q" aria-haspopup="menu" aria-expanded="false">Quality: Auto</button>
    <ul class="vp-menu" role="menu" hidden></ul>
  </div>
  <script src="/platform/videos/hls.light.min.js" defer></script><script src="/platform/videos/player.js" defer></script>
  ```
  Below it: title (h1), description, "Steps" ordered list of each step's `say`, link back to all videos.
- `og:image` = poster URL; `og:type` stays `website`. Title `"<title>: how-to video | <brand>"`.

- [ ] **Step 1: Failing tests:** `"Video pages: list shows only published videos, polite when none"` (zero published → text "Videos are on the way"); `"Video pages: watch page has player, captions, steps and poster preview"` (asserts the `data-src` with `?v=1`, `<track ... default>`, both script tags, each step text escaped, `og:image` ending `poster.jpg?v=1`); `"Video pages: sitemap and footer"` (published slug in `platformPaths`, unpublished not; footer contains `href="/help/videos"`).
- [ ] **Step 2:** `npm test` → fail.
- [ ] **Step 3:** Implement; unknown or unpublished slug → existing `plainPage('Nothing here', 'This page does not exist.', 404)`. Cache `public, max-age=300`.
- [ ] **Step 4:** `npm test`, `npm run website:lint` → pass.
- [ ] **Step 5:** Commit, message `feat: how-to video list and watch pages on denso.co.ke`.

### Task 4: The player

**Files:**
- Create: `website/public/platform/videos/hls.light.min.js` (from `npm pack hls.js@1.7.5`, `dist/hls.light.min.js`), `website/public/platform/videos/HLS-LICENSE.txt` (Apache-2.0 text from the package)
- Create: `website/public/platform/videos/player.js` (plain ES2017, no build step)
- Modify: `website/worker/videosPage.ts` (player CSS)

**Behaviour (`player.js`):**
- For each `.vp`: if `window.Hls && Hls.isSupported()`: `new Hls({ startLevel: 0, capLevelToPlayerSize: false, abrEwmaDefaultEstimate: 500000 })`, `loadSource(data-src)`, `attachMedia(video)`. On `MANIFEST_PARSED` build the menu: `Auto`, then levels highest first labelled `<height>p`. Choosing a level sets `hls.currentLevel = i`; `Auto` sets `-1`. On `LEVEL_SWITCHED` while Auto, the button reads `Quality: Auto (<height>p)`; while manual, `Quality: <height>p`. On fatal `NETWORK_ERROR` call `hls.startLoad()` once, then show "The video could not load. Check your internet and try again."
- Else if `video.canPlayType('application/vnd.apple.mpegurl')`: `video.src = data-src`; menu has `Auto` only.
- Else: show the same could-not-load text.
- Menu: opens on click, closes on Escape or outside click, arrow keys move, Enter picks; `aria-checked` on the chosen item.

- [ ] **Step 1: Local test media:** `ffmpeg -f lavfi -i testsrc2=s=1920x1080:r=30 -f lavfi -i sine -t 30 ...` encoded with the Task 5 ladder command into `/tmp/.../make-a-sale/`, then `npx wrangler r2 object put denso-videos/videos/make-a-sale/<file> --file <file> --local -c website/wrangler.test.jsonc` for each file; mark `make-a-sale` published only in a local uncommitted catalogue edit.
- [ ] **Step 2:** `npm run website:build && npx wrangler dev -c website/wrangler.test.jsonc --local`; open the platform host's `/help/videos/make-a-sale`. Check: plays; the menu lists Auto, 1080p, 720p, 480p, 360p; picking 360p changes the picture within a few seconds; in DevTools with throttling "Slow 4G", Auto starts at 360p and the button shows `Auto (360p)`; captions toggle; no CSP errors in the console.
- [ ] **Step 3:** Revert the local catalogue edit. Commit player files + CSS, message `feat: how-to video player with Auto and quality menu`.

### Task 5: Production tool (in `~/Projects/denso-ads`, its own git repo)

**Files (all under `~/Projects/denso-ads/`):**
- Create: `howto/lib.mjs`, `howto/lib.test.mjs` (node:test)
- Create: `howto/capture.mjs` (runner), `howto/capture/<slug>.mjs` (one per video)
- Create: `howto/build.mjs` (voice → render → encode → optional upload)
- Create: `video-studio/src/HowTo.tsx`; Modify: `video-studio/src/Root.tsx` (composition `HowTo`, 1920x1080, 30 fps, duration from `calculateMetadata` = sum of step seconds × fps)

**Interfaces:**
- Consumes: `/home/dennis/Projects/ISMS/website/worker/videos.json` (`VideoEntry`, Task 1); `tools/session.mjs` `demoInit()`.
- `howto/capture/<slug>.mjs` exports `export const steps = { [stepId]: async (page) => locator | null }`: the function puts the screen in that step's state and returns the element to point at (or null).
- `howto/lib.mjs`:
  ```js
  export function stepSeconds(audioSeconds)            // audio + 0.8, rounded up to 1/30 s
  export function toVtt(cues /* {start,end,text}[] */) // "WEBVTT\n\n" + "HH:MM:SS.mmm --> ..." cues
  export function ladderArgs(input, outDir)            // ffmpeg argv for the 4-quality fMP4 HLS set
  export function lengthLabel(totalSeconds)            // 132.4 -> "2:13"
  ```
  `ladderArgs`: `-c:v libx264 -preset slow -profile:v high -g 120 -keyint_min 120 -sc_threshold 0`, per stream scale + `-b:v`/`-maxrate` (1.07×)/`-bufsize` (1.5×) from the Global Constraints, `-c:a aac -b:a 128k`, `-f hls -hls_time 4 -hls_playlist_type vod -hls_segment_type fmp4 -hls_flags single_file -master_pl_name master.m3u8 -var_stream_map "v:0,a:0,name:360p v:1,a:1,name:480p v:2,a:2,name:720p v:3,a:3,name:1080p" <outDir>/%v.m3u8`.
- Capture output per slug: `video-studio/public/howto/<slug>/<stepId>.png` (1920x1080, deviceScaleFactor 1) and `howto/out/<slug>/boxes.json` (`{ [stepId]: {x,y,w,h} | null }`).
- `build.mjs <slug> [--upload]`: per step `edge-tts --voice en-US-AndrewNeural --rate=+8% --text <say> --write-media <stepId>.mp3 --write-subtitles <stepId>.srt`; durations by `ffprobe`; writes `howto/out/<slug>/timeline.json` (`{ fps, steps: [{ id, image, audio, seconds, box, cues }] }`); `npx remotion render HowTo howto/out/<slug>/master.mp4 --props=<timeline>`; `ffmpeg` with `ladderArgs`; poster = frame at 2 s, 1280 wide; `captions.vtt` from cues offset by step start; prints the length label and writes it into the script's `length:` line in `documentation/videos/<slug>.md`. `--upload` puts every file to `denso-videos/videos/<slug>/` with `npx wrangler r2 object put ... --remote`.
- `HowTo.tsx`: each step shows its screenshot full frame; when `box` is set, a cursor glides from the last spot to the box centre in the first 0.6 s, a click ring at 0.7 s, and the frame eases to 1.25× zoom centred on the box, back to 1× at the step's end; the step's audio plays; a short cross-fade between steps. Design values in a JSON file (the typescript-patterns hook rejects magic numbers).

- [ ] **Step 1: Failing tests** `howto/lib.test.mjs`: `stepSeconds(2.0) === 2.8`; `toVtt([{start:0,end:1.5,text:"Hi"}])` equals `"WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHi\n"`; `ladderArgs` includes `"single_file"`, `"5000k"` and `"name:1080p"`; `lengthLabel(132.4) === "2:13"`.
- [ ] **Step 2:** `node --test howto/` → fail.
- [ ] **Step 3:** Implement `lib.mjs`; `node --test howto/` → pass.
- [ ] **Step 4:** Implement `capture.mjs`, `build.mjs`, `HowTo.tsx`, `capture/make-a-sale.mjs`.
- [ ] **Step 5: First video:** start the app on :5180 against TEST, `node howto/capture.mjs make-a-sale`, `node howto/build.mjs make-a-sale`. Check: `master.mp4` is 1920x1080, 1-3 min; `ffprobe` on `1080p.mp4` and `360p.mp4` shows the right heights; captions line up with the voice.
- [ ] **Step 6:** Commit in `~/Projects/denso-ads` (no Claude credit). In ISMS commit the updated `length:` and regenerated `videos.json`.
- [ ] **Step 7: Owner check:** send the owner the local `master.mp4` path and stop until they approve the look and voice. Their changes go into `HowTo.tsx`/the JSON look file before the other videos.

### Task 6: The other seven videos

**Files:** `documentation/videos/<slug>.md` + `howto/capture/<slug>.mjs` for:
`signing-in-and-joining`, `quick-sale-and-payments`, `customer-pays-debt`, `adding-and-receiving-stock`, `expense-and-petty-cash`, `end-of-shift-report`, `notifications-and-reminders`.

- [ ] **Step 1:** For each: write the script from the matching user-guide section (button and screen names checked in `src/`), `npm run videos:catalogue`, capture, build, watch it through once.
- [ ] **Step 2:** `npm test` (catalogue up to date) → pass.
- [ ] **Step 3:** Commit both repos per video, message `feat: how-to video <slug>`.

### Task 7: Documents, going live list

**Files:**
- Modify: `documentation/public/06-user-guide.md`, `documentation/current/02-user-guide.md`: a line `Watch how: https://denso.co.ke/help/videos/<slug>` under each section with a video; version line + date.
- Modify: `documentation/public/02-features.md` (one line: how-to videos at `/help/videos`), `documentation/current/04-technical-documentation.md` (R2 bucket `denso-videos`, media route, catalogue script, production tool location).
- Modify: `docs/TO_FINISH.md` (newest at top).

- [ ] **Step 1:** Edit the documents; `python3 documentation/tools/build_public_pdf.py` and `python3 documentation/tools/build_current_pdf.py` → both finish without errors.
- [ ] **Step 2:** Add the To finish list:
  1. **You:** create the bucket: `npx wrangler r2 bucket create denso-videos`. `npx wrangler r2 bucket list` should show it.
  2. Upload each video: `node howto/build.mjs <slug> --upload` (in `~/Projects/denso-ads`). `npx wrangler r2 object list denso-videos --prefix videos/` should list its files.
  3. Set `published: true` in each uploaded script, `npm run videos:catalogue`, commit.
  4. Deploy the test website (`npm run website:deploy:test`), open its `/help/videos`, play one video, try the quality menu.
  5. Promote and deploy live (`npm run promote`, then `npm run website:deploy`). `https://denso.co.ke/help/videos/make-a-sale` should play, and a WhatsApp share should show the poster card.
  6. **You:** before promoting the videos publicly, set up the Azure Speech free tier (key in `~/denso-secrets/shared/azure-speech.txt`) and rebuild the audio with the same voice.
- [ ] **Step 3:** Commit, message `docs: how-to videos in the user guides; going-live steps`.
