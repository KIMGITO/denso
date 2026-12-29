# Release pipeline: test first, then live

Set up 2026-12-01. Nothing reaches the shops without first being built and tried as Denso POS Test.

## The three places

| Where | Who can see it | What it holds |
|---|---|---|
| GitHub `KIMGITO/denso` (was ISMS) | **public** (owner's choice 2026-12-14, for now) | All source code. Branch `test` is where every change goes; `main` is what the shops run. |
| GitHub `KIMGITO/denso-release` (was kaykays-releases) | public | Live installers, `latest.json` (branch `update-manifest`), README and licence. No code. Live apps update from here. |
| Cloudflare R2 `denso-test-builds` + Worker `denso-test-downloads` | private | Denso POS Test installers. The Worker hands them out only to people signed in to the test system as platform admins or active staff (`public.can_download_test_app()`), with links that expire after 6 hours. |

GitHub redirects the old repo names, so apps on 1.12.0 and older still find their updates. Never
create a new repo called `ISMS` or `kaykays-releases`: that would break the redirect.

## Day to day

1. Work on any branch, then `npm run ship`. It commits, merges into `test` and pushes. It never
   touches live.
2. GitHub Actions, in order: checks and builds **Denso POS Test** version `X.Y.Z-N` (build N of what
   will go live as X.Y.Z, worked out from the commit messages: feat: = minor, fix: = patch);
   applies new migrations to the **test** database and deploys every edge function to the test
   project; uploads the build to the private bucket; deploys the test web app and website.
   Telegram says when it's ready.
3. Try it: Denso POS Test updates itself (signed in), or install it from the test web app >
   About > Updates.
4. When it's good: `npm run promote`. It checks that the commit's test build passed, shows what
   goes live (commits, migrations, functions), asks you to type `live`, and moves `main` to
   exactly that commit. Actions builds it again with the live settings, applies the migrations
   to the **live** database and deploys every edge function to the live project, then tags
   `vX.Y.Z`, publishes to `denso-release` and deploys the live web app.

## Database and edge functions (job "Database and functions")

Runs on every push to `test` (test project) and `main` (live project), after all checks and
builds pass and before anything is published, so apps never arrive ahead of their database.

- Migrations: `scripts/db-push.sh` with `SUPABASE_TARGET=test|live`: the database must hold
  exactly the migration texts in the repo (drift check), destructive migrations are refused
  (`scripts/ship-db-guard.mjs`), then the push and the grants check. DB tests aren't repeated;
  the "Database checks" job already ran them on that commit.
- Edge functions: every folder in `supabase/functions` with an `index.ts`, deployed with
  `--use-api`. Whether a function checks the sign-in at the gateway comes from
  `supabase/config.toml` (`verify_jwt`), so the config is the one place to change it.
- Function secrets (`supabase secrets set`) are not touched; set those by hand per project.
- If this job fails, nothing is published and shops keep the previous version.
- A destructive change (dropping a column, deleting rows) is done by hand after a backup:
  `bash scripts/db-push.sh` from your computer, then promote as usual.

`main` can't take anything else: the release run's first step ("Only tested commits go live")
stops any main commit that has no successful test build. GitHub Free has no branch protection
for private repos, so this check does that job.

Dependabot opens its pull requests against `test`.

## Versions

- Live: `vX.Y.Z` tags in `denso`, releases in `denso-release`. The count continues from v1.12.0
  (all older tags and releases were deleted on 2026-12-01).
- Test: `X.Y.Z-N`, no tags anywhere. 1.13.0 (live) is newer than every 1.13.0-N, so a Test app
  never outranks the release it was a candidate for.

## Why installers go through R2 inside a run

`KIMGITO/denso` is public for now, so these limits don't apply today; they return if it goes private.
Private repos on GitHub Free get 500 MB of Actions artifact storage. One run's installers are about
200 MB, and the repo had to go public on 2026-11-15 because that limit kept blocking releases.
The build jobs now hand installers to the release job through the R2 bucket `denso-ci`
(`scripts/ci-stage.mjs`, 10 GB free), and the run deletes them at the end.

## Costs to watch

Public repos have free Actions minutes. If `KIMGITO/denso` goes private: private repos get 2,000 free Actions minutes a month, and Windows minutes count double. Each
change is built twice (test, then live), at about 30 to 40 billed minutes per build. That is
roughly 25 to 30 changes a month before GitHub charges. See GitHub > Settings > Billing.

## Secrets

The renamed repos kept every secret. Needed by this pipeline:
`CLOUDFLARE_API_TOKEN` (Workers Scripts Edit **and** Workers R2 Storage Edit),
`CLOUDFLARE_ACCOUNT_ID`, `RELEASE_TOKEN` (writes to `denso-release`), `TEST_SUPABASE_URL`,
`TEST_SUPABASE_ANON_KEY`, `SUPABASE_ACCESS_TOKEN` + `SUPABASE_DB_PASSWORD` (live project's
account and database), `TEST_SUPABASE_ACCESS_TOKEN` + `TEST_SUPABASE_DB_PASSWORD` (test
project; it is on a different Supabase account), plus the signing secrets (`TAURI_SIGNING_*`, `ANDROID_*`). The Worker's
`LINK_KEY` is made by CI the first time.
