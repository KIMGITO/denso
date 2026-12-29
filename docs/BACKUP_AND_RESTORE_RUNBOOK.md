# Database Backup and Restore Runbook

**Status: BUILT 2026-12-06, not yet switched on. 2026-12-10: covers both live and test (section 0); keys in the secrets folder. 2026-12-10: maintenance windows, `restore-company` and bring-back from the Audit Log added (not in a release yet).** The code is written and the database part is tested on a test database, but nothing has run against R2, GitHub or the live Supabase yet. Do section 10 first. Until step 5 of section 10 shows a green backup, no automatic backup is running. [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) is the old plan and is kept only for the non-database parts (signing keys, offline copy).

**Where the keys and passwords are (2026-12-10):** one private folder on the owner's computer, `~/denso-secrets/` (`live/`, `test/`, `shared/`; its README lists every file). "The secrets folder" below means that folder. Its only copy off the computer is the locked file made by `bash ~/denso-secrets/save-locked-copy.sh` (passphrase on paper), kept on Google Drive, email or a phone. The backup tool's settings `~/.config/kaykays-backup/env` and `env.test` are links into it.

Who this is for: the owner, and anyone the owner asks to run a restore in an emergency. Follow the steps in order. Do not skip a check.

## 0. Two databases: live and test (2026-12-10)

Both Supabase projects are backed up the same way, kept apart:

| | Live | Test |
|---|---|---|
| Project | `eotlehntswllsvzhtioy` | `alydvbkyxylthxmwsibe` |
| R2 bucket | `denso-db-backups` | `denso-db-backups-test` |
| Runner secrets | GitHub Environment `live` in `denso-backup-runner` | GitHub Environment `test` |
| Telegram messages start with | `[LIVE]` | `[TEST]` |
| Owner's tool | `scripts/db-backup.sh ...` (settings `~/.config/kaykays-backup/env`) | `scripts/db-backup.sh --test ...` (settings `~/.config/kaykays-backup/env.test`) |
| Second copy in GitHub | off while `KIMGITO/denso` is public (2026-12-14) | no (test data can be made again) |

The Worker starts both every hour at :07 (the nightly files copy is live only until test has a Storage S3 key); each has its own lock, so one never waits for the other. The tool refuses to run when the settings file of one points at the other project. Every command below works on test by putting `--test` first. Always try a restore on test before doing it on live.

---

## 1. What is backed up

| What | How often | Kept | Where |
|---|---|---|---|
| Database: roles, schema, data, triggers and policies on `auth` and `storage`, migration history, scheduled jobs | Every hour at :07 UTC | Last 10 hourly copies, plus 1 per day for 7 days (the 00:07 UTC = 03:07 Nairobi copy) | Cloudflare R2 bucket `denso-db-backups`, folder `db/` |
| Second copy of the daily database backup | **Off** since 2026-12-14: the repo is public, so anyone with a GitHub account could download it. The job refuses to run until the repo is private | 7 days | GitHub repo `KIMGITO/denso`, Actions artifacts |
| Uploaded files (logos, product pictures, staff photos, business files, website media) | Once a day at 01:30 UTC | Current files, plus deleted or replaced files for 30 days | R2 bucket `denso-db-backups`, folder `files/` |

Two things are left out to stay inside Supabase Free's 5 GB a month of outbound data: the scheduler's run log (`cron.job_run_details`), always, and the SQL text of old migrations, except in the daily copy (versions and names are always kept; the text is also in git). On 2026-12-14 this took an hourly live backup from 15.2 MB to 3.7 MB, about 2.7 GB a month.

**Not in any backup, kept elsewhere:**

| What | Where to get it back |
|---|---|
| Edge functions | The repository, at the code commit written inside each backup |
| Function secrets, Vault secrets (`project_url`, `service_role_key`) | The secrets folder, `shared/server-secrets.env` (names listed in ISMS-TD Ch 15) |
| Supabase sign-in settings (SMTP, redirect URLs, providers) | `supabase/config.toml` and the secrets folder |
| App and website builds | GitHub releases, or rebuild from the tag |

## 2. How a backup runs (automatic, nothing to do)

1. A Cloudflare Worker `denso-backup-trigger` fires at :07 every hour and starts the workflow in the public repo `KIMGITO/denso-backup-runner`.
2. The workflow takes a lock. If a backup, cleanup or restore is already running, it waits. It never runs two at once.
3. It connects to Supabase through the session pooler with the read-only login `backup_reader`.
4. It dumps everything in one snapshot, so every file describes the same moment.
5. It checks the dump: every file ends with pg_dump's "dump complete" line, the core tables are present (businesses, transactions, products, customers, employees), and the size is not suspiciously smaller than the last one.
6. It compresses with zstd and locks with age using public keys. The runner cannot open what it made.
7. It uploads to R2 with a SHA-256 checksum, reads the file back and compares the checksum. Only then is the backup marked **verified**.
8. It writes a summary file next to the backup and records the run in the app.
9. It runs cleanup (section 3).
10. It sends a Telegram message (section 4).

File names use UTC: `db/hourly/isms-db-backup-2026-12-03-0807Z.tar.zst.age`, with a `.json` summary and a `.sha256` checksum beside it.

## 3. Cleanup rules

A backup is deleted only when **all** of these are true:

- it is verified;
- it is older than its limit (10 hours for hourly, 7 days for daily);
- at least 3 newer verified backups exist;
- it is not pinned (pinned = being restored, or a safety copy taken before a restore).

Uploads that never finished are removed after 24 hours. R2 lifecycle rules are **not** used to delete backups, because they keep deleting even when new backups have stopped.

If backups fail for many hours, nothing is deleted. The last good backups stay.

## 4. Telegram messages

Every run sends one message to the existing alerts bot.

| Event | Sound | Message |
|---|---|---|
| Backup succeeded | Silent | `Backup OK 2026-12-03 08:07 UTC. 1.4 MB, verified. 10 hourly + 7 daily kept. R2 use 0.3% of 10 GB.` |
| Backup failed | Rings | `Backup FAILED 2026-12-03 08:07 UTC at step <step>: <reason>. Last good backup: 07:07 UTC (1 h ago). Run: <link>` |
| Check failed (file damaged or incomplete) | Rings | `Backup check FAILED: <what>. This copy was not kept. Last good backup: <time>.` |
| No verified backup for 2 hours (sent by the database watchdog, so it still comes if GitHub or Cloudflare is down) | Rings | `No backup for 2 h. Last good backup: <time>.` Repeats every 6 h while it lasts |
| Cleanup failed | Rings | `Backup cleanup FAILED: <reason>. Nothing was deleted.` |
| Storage above 70% of 10 GB | Rings | `Backup storage at 72% of 10 GB.` |
| Daily file copy succeeded / failed | Silent / Rings | `Files copy OK: 12 new, 1 changed, 0 deleted.` / `Files copy FAILED: <reason>.` |
| Restore started / succeeded / failed | Rings | `Restore of 2026-12-03 08:07 UTC into <target>: started / OK, all tables match / FAILED at <step>.` |
| Weekly restore test | Silent if OK, rings if failed | `Restore test OK: 278 tables, every row count matches (NAME).` It fails if any table was not compared. |

Silent messages still appear in the chat; the phone just does not ring.

**Email too (migration `20261231029`):** every failure above (backup, check, files copy, cleanup, restore test) and the "No backup for 2 h" watchdog also email every platform admin a "Backup failed" message that names the database (Live or Test), the step, the reason and the last good backup, with a link to the run. At most one such email per admin every 6 hours; the watchdog's email comes once per quiet spell. The email goes out from the database itself, so it still arrives when GitHub or Cloudflare is down, as long as Supabase and the email service are up.

## 5. Checking that backups are healthy

In the app: **Platform Console > Backups**. It shows the last successful backup, the next run, size, total storage, number kept, last cleanup, failures, and restore history. Green = a verified backup in the last 2 hours.

From the computer:

```bash
scripts/db-backup.sh list            # every backup, newest first, with size and status
scripts/db-backup.sh list daily      # only the daily copies
```

## 6. Restore: look at an old copy without touching live (most common)

Use this when records were deleted or changed by mistake, or to see what the data looked like at a time. Live keeps running.

**Needs:** Docker, `age`, `zstd`, the R2 read key in `~/.config/kaykays-backup/env`, and `AGE_KEY_FILE` pointing at `owner.key` fetched from the secrets folder. `psql` is not needed: without it the tool uses the one in the `postgres:17` Docker image (2026-12-29).

1. Find the backup from **before** the problem: `scripts/db-backup.sh list`
2. Load it into a private local copy:
   ```bash
   scripts/db-backup.sh restore isms-db-backup-2026-12-03-0807Z
   ```
   Or open an offline copy saved with `get` (section 6a): `scripts/db-backup.sh restore ~/denso-offline/live/isms-db-backup-....tar.zst.age`. R2 is not needed then; the `.sha256` next to it is checked.
   It asks for the private key, checks the checksum, opens the file, loads it into a local Supabase, removes scheduled jobs and Vault keys from the copy (so it cannot touch live services), and checks every table's row count. The local copy's scheduler is off from the start. The first run downloads a 1.2 GB database image (the tool shows the download; another image is used with `RESTORE_PG_IMAGE=...`). On a laptop the first start can take 4 minutes and loading 10 more (2026-12-29); the tool waits up to 10 minutes for the start. A few load errors about things that "already exist" are normal (8 on 2026-12-14).
3. Check: the last line must say `Check passed: N tables, N rows, all match the backup.` If not, stop and try the backup before it.
4. Look at the data: `scripts/db-backup.sh psql` (or any SQL tool on 127.0.0.1:55422, user `postgres`, password `restore`).
5. Copy back only what is needed:
   - **Small mistakes first:** most changes to products, customers, suppliers, categories and staff details can be undone by the business itself from **Audit Log → Undo this change / Bring back**, with no backup (migration `20261231028`).
   - **One company's records** (products, categories, customers, suppliers, staff details, assets, delivery zones, expense and petty cash categories, recipes):
     ```bash
     scripts/db-backup.sh restore-company <company id>                 # counts only: what is missing or different
     scripts/db-backup.sh restore-company <company id> products --apply  # bring back one kind
     scripts/db-backup.sh restore-company <company id> --apply           # bring back all those kinds
     ```
     The company id is in Console > Companies. The backup must be at the same migration as live (the tool checks). With `--apply` it takes a safety backup of live, **closes only that company** (a restore window: its people see "Under maintenance", everyone else keeps working, the owner and staff are emailed), brings back missing records and puts changed ones back as they were in the backup, in one transaction, then opens the company again. Kinds are brought back in a fixed order whatever order you type them (zones and suppliers before customers and products). A link to a record that is gone from live and not brought back (for example a product's supplier, or a staff member's open shift) is left empty instead of stopping the restore; the result line says how many (migration `20261231075`). Tested 2026-12-29 against the live backup's schema in a local copy, not yet on live or test. Stock, balances, points, PINs and roles are never taken from the backup, and sales, payments, stock and books are never touched: those are corrected by removing and recording again. If anything fails, live is left as it was and the company is opened again.
   - **Anything else:** an SQL script you review before running it on live.
6. Finish: `scripts/db-backup.sh stop`, then delete the opened files in `~/kaykays-backups`.

## 6a. Offline copy (keep one off R2)

A backup file is locked with `age`; only `owner.key` opens it, so the file itself can be kept anywhere. Once a month (and before any big change), save the newest one:

```bash
scripts/db-backup.sh get latest                  # saves ~/denso-offline/live/<name>.tar.zst.age and <name>.sha256, checks them
scripts/db-backup.sh --test get latest           # the same for test, into ~/denso-offline/test/
scripts/db-backup.sh get <name> <folder>         # a particular backup, into a folder you choose
```

Put both files on Google Drive (or email them to yourself). They are useless without `owner.key`, which lives only in the secrets folder and its locked copy (`bash ~/denso-secrets/save-locked-copy.sh`). Keep the two apart: never put `owner.key` in the same place as the backups.

To use one later, with or without R2: `scripts/db-backup.sh restore <path of the .tar.zst.age>`; then `restore-company`, `restore-project` and the rest work as above. The files copy (pictures and documents) is not part of this file: it stays in R2 (`files/current`).

For one shop, its owner can also keep their own copy: **Settings → Export data → Everything** (a ZIP of Excel and CSV files and their pictures; Administration Guide section 24). That copy is for reading; it is not loaded back into the app.

## 7. Restore: roll back the live database

**This rolls back every business on the platform.** Sales made after the backup are lost, except sales still waiting on phones in offline mode, which sync again afterwards. Use only when live is broken beyond repair. Try section 6 first.

1. **Request in the app.** Platform Console > Backups > pick the backup > **Request restore**. The screen shows the backup time, its size, its check status, how many hours of sales will be lost, and which businesses had activity since. Enter your PIN and type the backup time to confirm. The request is logged and a Telegram message is sent.
2. **Tell the businesses.** If there is time, plan a window in Console > Maintenance first (24 hours' notice, or an emergency with a reason): everyone is emailed and sees a notice. Otherwise step 3.3 emails them when the restore starts.
3. **Run the restore** from the computer:
   ```bash
   scripts/db-backup.sh restore-production isms-db-backup-2026-12-03-0807Z
   ```
   The tool does these steps itself and stops at the first problem:
   1. Checks there is an approved request for this backup in the app.
   2. Takes a **safety backup of live as it is now** and pins it for 30 days. If this fails, nothing else happens.
   3. Opens a **restore window** for the whole platform (Console > Maintenance shows it): every company is closed, the app shows "Under maintenance", every write is refused (only platform admins and the tool pass), and owners and staff are emailed. M-Pesa callbacks wait in their inbox and are processed after.
   4. Loads the chosen backup into a local copy and checks it (as in section 6).
   5. Checks the backup's migration matches live's. If live's schema is newer, it stops and explains what to do.
   6. Replaces live data in **one transaction**. If anything fails, live is left exactly as it was before this step.
   7. Checks live's row counts match the backup.
   8. Turns scheduled jobs and the app back on.
   9. Records the result in the app and sends it to Telegram.
4. **Check by hand:** sign in to the app, open a business, see the last sales are from before the backup time, make a test sale and delete it.
5. **If the result is wrong:** restore the safety backup from step 3.2 the same way. It is listed as `pinned` in `scripts/db-backup.sh list`.
6. **If the tool stopped halfway:** maintenance mode stays on so nothing new is written. Run `scripts/db-backup.sh restore-production --resume`, or turn it off with `scripts/db-backup.sh maintenance off` after checking live is unchanged.

## 8. Restore into a new Supabase project (old project lost or unusable)

1. Create a Supabase project in the same region (eu-west-1), Postgres 17. Save its database password in the secrets folder.
2. Load the backup:
   ```bash
   scripts/db-backup.sh restore-project isms-db-backup-2026-12-03-0807Z --db-url "<new session pooler URL>"
   ```
   It loads roles, schema, `auth` and `storage` triggers and policies, data, and migration history, then checks row counts. Scheduled jobs are left off.
3. Upload files: `scripts/db-backup.sh files-restore --project-url <new URL> --service-key <new service role key>`.
4. Vault: in the new project's SQL editor, add `project_url` and `service_role_key` (ISMS-TD Ch 15).
5. Deploy functions from the code commit written in the backup:
   ```bash
   git checkout <commit from the backup's summary>
   npx supabase link --project-ref <new ref>
   npx supabase functions deploy --use-api
   ```
   Set the function secrets from the secrets folder (`npx supabase secrets set ...`).
6. Sign-in settings: SMTP, redirect URLs and providers, from `supabase/config.toml` and the secrets folder.
7. Turn the scheduled jobs on: `scripts/db-backup.sh cron-restore --db-url "<new URL>"`, then check `SELECT jobname FROM cron.job;`.
8. Point the apps at the new project: update `SUPABASE_URL` and `SUPABASE_ANON_KEY` in GitHub secrets, release a new version of the apps, and redeploy the website and web app. Phones and desktops need that update before they connect.
9. Tell users: passwords still work, but everyone must sign in again.
10. Update the backup runner's `SUPABASE_DB_URL` secret so backups follow the new project.

## 9. Build stages (to be ticked off in docs/TO_FINISH.md)

1. Runner repo `denso-backup-runner`: backup script, checks, lock, cleanup, Telegram messages.
2. Worker `denso-backup-trigger` with the hourly trigger; bucket `denso-db-backups`.
3. Database migration: backup status tables, platform-only permissions `platform.backups.view` / `platform.backups.restore`, watchdog "no backup for 2 h" check; Platform Console > Backups screen.
4. `scripts/db-backup.sh` new commands: `restore` (new format), `restore-production`, `restore-project`, `files-restore`, `cron-restore`, `maintenance`.
5. Daily files copy; daily second copy (off while the repo is public); weekly restore test.
6. Retire the old hourly `backup-database.yml` schedule; this runbook replaces BACKUP_AND_RECOVERY.md.
7. One company's records: `scripts/db-backup.sh restore-company` (built 2026-12-10, migration `20261231028`; 2026-12-29 run against the live backup in a local copy, fixed: kinds in link order, links to gone records left empty (`20261231075`), works without `psql`). Offline copy: `get` and `restore <file>` (2026-12-29). Maintenance windows replaced the single maintenance switch (`20261231026`).

## 10. One-time setup the owner does (after the build)

Do this once for **test** first, then again for **live** (the exact order is in `docs/TO_FINISH.md`, "Database backups"). The age keys, Telegram and the runner repo are shared; the bucket, R2 tokens, `backup_reader` login, Supabase S3 keys and `APP_STATUS_KEY` are made separately for each project, and their secrets go in the GitHub Environment of the same name (`test` or `live`).

1. Make the two age key pairs on your own computer: `age-keygen -o owner.key` and `age-keygen -o drill.key`. Put `owner.key` in the secrets folder and on the USB, then delete it from the computer. Keep only the public lines (`age1...`).
2. Cloudflare: approve creating bucket `denso-db-backups` (public access off). Make an R2 token with Object Read & Write on that bucket only for the runner, and one with Object Read only for your computer.
3. Supabase SQL editor: run the `backup_reader` script from the build to create the read-only login. Copy its session pooler URL.
4. GitHub, repo `denso-backup-runner` > Settings > Secrets: `SUPABASE_DB_URL`, `AGE_RECIPIENTS` (both public keys, one per line), `DRILL_KEY` (the contents of `drill.key`, for the weekly restore test), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `APP_STATUS_KEY` (a long random key: `openssl rand -hex 32`; then in the SQL editor `SELECT public.set_backup_status_key('<the same key>');`), and for the daily files copy `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_KEY_ID`, `SUPABASE_S3_SECRET`, `SUPABASE_S3_REGION` (Supabase > Project Settings > Storage > S3 Connection).
5. Run the workflow once by hand. A silent `Backup OK` message should arrive in Telegram, and Platform Console > Backups should show it.
6. Run section 6 once with that backup. It must end with `Check passed`.

## 11. Costs

KSh 0 while the database is small: Cloudflare Worker trigger and R2 under 10 GB are free, public repo Actions minutes are free. The one limit to watch is Supabase Free's 5 GB a month of outbound data: each backup reads the whole database, and the 70% alert warns before it runs out. When moving to Supabase Pro, the runner moves to a Cloudflare Container (Workers Paid, $5 a month) and Supabase's own daily backups come on.
