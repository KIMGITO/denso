# How-to videos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** About 40 public YouTube how-to videos, one per staff user-guide topic, linked from the guides.

**Architecture:** Each video's script is `documentation/videos/<slug>.md`; `scripts/videoCatalogue.ts` builds `documentation/videos/catalogue.json`. The production tool in `~/Projects/denso-ads/howto/` reads the catalogue, captures the demo shop with Playwright, voices each step with edge-tts, renders a 1080p MP4 with burned-in captions in Remotion, and writes an upload pack (files named by title + one details file). The owner drag-and-drops into YouTube Studio; the links come back into the scripts and the guides.

**Tech Stack:** TypeScript + `npm test` (`tsx src/test/runTests.ts`), Node ESM + `node --test`, Playwright 1.49.1, edge-tts 7.4.2, Remotion 4.0.547, ffmpeg/ffprobe.

**Spec:** `docs/superpowers/specs/2026-12-29-howto-videos-design.md`

## Global Constraints

- Only the fictional demo shop (Mama Njeri Mini Mart) on the TEST database is filmed; app on :5180 in test mode.
- No plan prices, internal URLs, secrets or personal phone numbers on screen, in narration or in descriptions.
- Voice `en-US-AndrewNeural`, rate `+8%` (edge-tts drafts; final audio decided before upload).
- Output: 1920x1080, 30 fps, H.264 High, ~12 Mbit/s, AAC 192k, `+faststart`. Thumbnail 1280x720 JPEG under 2 MB.
- YouTube limits: title at most 100 characters, description at most 5000; chapters only if at least 3, the first at `0:00`, each at least 10 s.
- The slug list and order are the spec's "The videos" list (41 entries).
- No Claude credit in commits; documentation, finishing and secrets rules apply.

## Review Focus

- A step whose screen fails to load (spinner, notice banner, missing demo data): the capture must stop with the step id, not save a broken picture.
- A script whose button names don't match the app: check each named button with `grep` in `src/` while writing.
- A topic too short for chapters (under 3 chapters or a chapter under 10 s): the description has no chapter list rather than a broken one.
- A title with characters bad in file names (`/`, `:`, `?`, `&`): the upload file name stays readable and valid.
- Re-rendering one video after an app change: only that video's files change, and its number and title stay the same.

---

### Task 1: Video scripts and catalogue

**Files:**
- Create: `documentation/videos/README.md` (the format, short)
- Create: `documentation/videos/03-make-a-sale.md` (first script)
- Create: `scripts/videoCatalogue.ts`; generated `documentation/videos/catalogue.json`
- Create: `src/test/videoTests.ts`; Modify: `src/test/runTests.ts` (import + `runVideoTests(runTest)`)
- Modify: `package.json` (`"videos:catalogue": "tsx scripts/videoCatalogue.ts"`)

**Interfaces:**
- Produces:
  ```ts
  export interface VideoStep { id: string; shown: string; say: string; chapter: string | null }
  export interface VideoEntry { number: number; slug: string; title: string; description: string;
    section: string; youtube: string | null; steps: VideoStep[] }
  export function parseVideoScript(fileName: string, markdown: string): VideoEntry // throws, naming the problem
  export function buildCatalogue(dir: string): VideoEntry[]                        // sorted by number
  ```
- File name `NN-<slug>.md` gives `number` and `slug`. Front matter: `title, description, section, youtube`. Steps:
  ```
  ## Step: open-till
  Chapter: Starting a sale
  Shown: The till with an empty cart
  Say: To start a sale, open the Till. Press G then P, or tap Till.
  ```

- [ ] **Step 1: Failing tests** in `runVideoTests`:
  - `"Video script: parses front matter and steps"`: file `03-make-a-sale.md` gives `number: 3`, `slug: "make-a-sale"`, `youtube: null` when blank, the second step's `say` and `chapter: null` when absent.
  - `"Video script: refuses bad files"`: a name without `NN-`, a title over 100 characters, two `## Step: a`, a step without `Say:`, a `youtube:` value not starting `https://youtu.be/` or `https://www.youtube.com/watch?v=` each throw.
  - `"Video catalogue: catalogue.json is up to date"`: `buildCatalogue("documentation/videos")` deep-equals the committed JSON.
  - Slug and step id rule `/^[a-z0-9]+(-[a-z0-9]+)*$/`.
- [ ] **Step 2:** `npm test 2>&1 | grep -i video` → fail.
- [ ] **Step 3:** Implement; write `03-make-a-sale.md` from guide 2.1 (button names checked in `src/`); `npm run videos:catalogue`.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** `git commit -m "feat: how-to video scripts and catalogue" -- documentation/videos scripts/videoCatalogue.ts src/test/videoTests.ts src/test/runTests.ts package.json`

### Task 2: Production tool and the first video (in `~/Projects/denso-ads`, its own git repo)

**Files (under `~/Projects/denso-ads/`):**
- Create: `howto/lib.mjs`, `howto/lib.test.mjs`
- Create: `howto/capture.mjs` (runner), `howto/capture/make-a-sale.mjs`
- Create: `howto/build.mjs`
- Create: `video-studio/src/HowTo.tsx`, `video-studio/src/howtoLook.json`; Modify: `video-studio/src/Root.tsx` (composition `HowTo`, 1920x1080, 30 fps, `calculateMetadata` duration = sum of step seconds × fps)

**Interfaces:**
- Consumes: `/home/dennis/Projects/ISMS/documentation/videos/catalogue.json` (`VideoEntry`, Task 1); `tools/session.mjs` `demoInit()`.
- `howto/capture/<slug>.mjs`: `export const steps = { [stepId]: async (page) => Locator | null }`: puts the screen in the step's state, returns the element to point at.
- `howto/lib.mjs`:
  ```js
  export function stepSeconds(audioSeconds)        // audio + 0.8, rounded up to 1/30 s
  export function chapters(steps /* {chapter, start, seconds}[] */) // [{at:"0:00", name}] or [] when YouTube rules fail
  export function uploadName(number, title)        // (3, "Make a sale") -> "03 Make a sale"; drops / : ? & * " < > | \
  export function clock(seconds)                   // 75.2 -> "1:15"
  export function detailsBlock(entry, chaps, lengthSeconds) // markdown block for youtube-details.md
  ```
- Capture: viewport 1920x1080, deviceScaleFactor 1; after each step wait for network idle and check no `role=progressbar`/loader and no notice banner, else throw `step <id>: screen not ready`. Output `video-studio/public/howto/<slug>/<stepId>.png` and `howto/out/<slug>/boxes.json`.
- `build.mjs <slug>`: per step `edge-tts --voice en-US-AndrewNeural --rate=+8% --text <say> --write-media .. --write-subtitles ..`; durations by `ffprobe`; `howto/out/<slug>/timeline.json` (`{ fps, steps: [{ id, image, audio, seconds, box, cues }] }`); `npx remotion render HowTo ... --props=<timeline> --codec h264 --video-bitrate 12M --audio-bitrate 192k`; thumbnail = Remotion still of the title card at 1280x720; copies to `howto/upload/<uploadName>.mp4|.jpg`; rewrites this video's block in `howto/upload/youtube-details.md` (blocks in number order).
- `HowTo.tsx`: 2.5 s title card (title + "Denso how-to"); each step full-frame screenshot; with a box, cursor glides to its centre in 0.6 s, click ring at 0.7 s, ease to 1.25× zoom on the box and back by the step's end; captions burned in at the bottom (cue text from the edge-tts subtitles, max 2 lines); 0.3 s cross-fade; 2 s end card ("More videos: Denso how-to playlist"). Values in `howtoLook.json`.
- `detailsBlock` content: title; description = entry description + blank line + chapter list (if any) + blank line + "Made with the Denso demo shop. All names and figures are made up." + "Get Denso: https://denso.co.ke"; tags line; playlist name.

- [ ] **Step 1: Failing tests** `howto/lib.test.mjs`: `stepSeconds(2.0) === 2.8`; `uploadName(3, "Stock: in & out?") === "03 Stock in and out"`; `chapters` returns `[]` for 2 chapters and for a chapter of 8 s, and starts at `"0:00"` otherwise; `clock(75.2) === "1:15"`; `detailsBlock` output under 5000 characters for a 40-step entry and contains no `KSh` text from plan prices.
- [ ] **Step 2:** `node --test howto/` → fail.
- [ ] **Step 3:** Implement `lib.mjs` → `node --test howto/` passes.
- [ ] **Step 4:** Implement capture, build, `HowTo.tsx`, `capture/make-a-sale.mjs`; run `node howto/capture.mjs make-a-sale && node howto/build.mjs make-a-sale`.
- [ ] **Step 5: Check:** `ffprobe` shows 1920x1080, 30 fps, h264, length 1-3 min; watch it through: captions match the voice, the cursor lands on the right buttons, no real data.
- [ ] **Step 6:** Commit in `~/Projects/denso-ads` (no Claude credit).
- [ ] **Step 7: Owner check:** give the owner the full path of `howto/upload/03 Make a sale.mp4` and stop until they approve the look and voice; their changes go into `howtoLook.json`/`HowTo.tsx` first.

### Task 3: The other 40 videos

**Files:** `documentation/videos/NN-<slug>.md` and `howto/capture/<slug>.mjs` for every other entry of the spec's list, numbers as listed.

- [ ] **Step 1:** In guide order, per video: write the script from its guide section (button names checked in `src/`), `npm run videos:catalogue`, capture, build, watch once. Demo data missing for a topic (e.g. no transfers, no unclaimed payments): add it to the TEST demo shop with `tools/` scripts first, never film an empty screen.
- [ ] **Step 2:** `npm test` (catalogue up to date) and `node --test howto/` → pass.
- [ ] **Step 3:** Commit both repos every few videos, message `feat: how-to videos <first>-<last>`.

### Task 4: Links, audit request, documents

**Files:**
- Modify: each `documentation/videos/NN-<slug>.md` (`youtube:` from the links the owner sends), regenerate catalogue.
- Modify: `documentation/current/02-user-guide.md` and `documentation/public/06-user-guide.md`: `Watch how: <link>` under each topic with a video; version line + date. `documentation/public/02-features.md`: one line on the how-to playlist.
- Create: `docs/operations/youtube-api-audit.md`: Google Cloud project, YouTube Data API v3, OAuth consent screen (external, scope `youtube.upload`), desktop OAuth client, the audit form answers (one channel, own videos only, about 5 uploads a month), where the files go (`~/denso-secrets/shared/youtube-oauth-client.json`, `youtube-refresh-token.txt`).
- Modify: `docs/TO_FINISH.md` (newest at top).

- [ ] **Step 1:** Write `youtube-api-audit.md` and add the To finish list:
  1. **You:** decide the voice: keep edge-tts or set up Azure Speech free tier (key in `~/denso-secrets/shared/azure-speech.txt`); if Azure, the videos are rebuilt with the same voice before upload.
  2. **You:** in YouTube Studio, verify the channel by phone (allows custom thumbnails and videos over 15 minutes) and create the playlist "Denso how-to videos".
  3. **You:** drag the files in `~/Projects/denso-ads/howto/upload/` into Studio, up to 15 at a time; paste each title, description, chapters and tags from `youtube-details.md`; thumbnail from the matching `.jpg`; visibility Public; add to the playlist. Each video should play at 1080p with the quality menu once YouTube finishes processing.
  4. **You:** send the list of links (or the playlist link). They then go into the scripts and guides.
  5. **You:** follow `docs/operations/youtube-api-audit.md` to apply for the audit, so later updates upload by computer.
- [ ] **Step 2:** After the links arrive: fill `youtube:`, `npm run videos:catalogue`, add the "Watch how" lines, `python3 documentation/tools/build_current_pdf.py` and `python3 documentation/tools/build_public_pdf.py` → both finish without errors; `npm test` → pass.
- [ ] **Step 3:** Commit, message `docs: how-to video links in the user guides`.
