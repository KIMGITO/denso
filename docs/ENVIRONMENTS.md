# Test and live: which key belongs where

Version 1.3, 2026-12-15. Check it any time with `npm run check:envs` (`scripts/check-env-split.mjs`).

## The rule (owner, 2026-12-09)

Test and live are two separate systems. Every key belongs to one of them only. **The only keys that
may be the same on both** are Telegram alerts and Firebase push, plus Paystack's published IP list
and the AI's display name, which are not secrets. **Email is not shared** (owner, 2026-12-09): test
and live each have their own new Resend account on its own login (both made from scratch).
A key that works on both systems is a mistake, even if nothing has broken yet.

## The two systems

| | Test | Live |
|---|---|---|
| Supabase project | `alydvbkyxylthxmwsibe` (eu-west-1, test account) | `eotlehntswllsvzhtioy` "denso" (eu-west-1, other account) |
| Management token (test: `.env.test`; live: `~/denso-secrets/live/app.env`) | `TEST_SUPABASE_ACCESS_TOKEN` | `NEW_SUPABASE_ACCESS_TOKEN` |
| Local file for the app | `.env.test` (`npm run dev`) | `.env` (`npm run dev:live`) |
| Platform domain | `interlockingblockbuilders.co.ke` | `denso.co.ke` |
| Web app | `app.interlockingblockbuilders.co.ke` | `app.denso.co.ke` |
| Shops | `<shop>.interlockingblockbuilders.co.ke` | `<shop>.denso.co.ke` |
| Cloudflare Workers | `kaykays-app-test`, `kaykays-website-test` (`wrangler.test.jsonc`) | `kaykays-app`, `kaykays-website` (`wrangler.jsonc`) |
| Built from branch | `test` | `main` (only via `npm run promote`) |
| Installed app | Denso POS Test (`scripts/apply-channel.mjs`) | Denso POS |

## Server secrets (Supabase, Edge Functions)

Each project has its own list. Status as read on 2026-12-09 by `npm run check:envs`.
Both were read again on 2026-12-14: no required secret is missing on either, and none that must differ is shared.

| Secret | Read by | Test value | Live value | Shared allowed? | Status |
|---|---|---|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | every function | set by Supabase | set by Supabase | no | apart |
| `GOOGLE_CLIENT_ID` | `shop-auth` (Google sign-in on shop websites must match this client) | test Google client | live Google client | **no** | set on both (live 2026-12-09) |
| `GOOGLE_DESKTOP_CLIENT_ID`, `GOOGLE_DESKTOP_CLIENT_SECRET` | `staff-auth` (Google sign-in in the desktop app) | test Desktop client | live Desktop client | **no** | test set 2026-12-12; live set 2026-12-14 |
| `PLATFORM_PAYSTACK_SECRET_KEY` | `platform-pay`, `platform-webhook`, `payment-sweep` | `sk_test_...` | `sk_live_...` | **no** | live changed 2026-12-11 and is no longer the test key in the live keys file; **not confirmed to be `sk_live_`**. Live refuses `sk_test_` (shared/system.ts) |
| `PAYSTACK_ALLOWED_IPS` | Paystack webhooks | Paystack's list | Paystack's list | yes (not a secret) | set on both |
| `CF_SAAS_API_TOKEN`, `CF_SAAS_ZONE_ID` | `website-domain` (shops' own domains) | interlockingblockbuilders.co.ke zone | denso.co.ke zone | **no** | live set 2026-12-09; test and live hold different values (2026-12-14) |
| `EMAIL_UNSUB_SECRET` | unsubscribe links in emails | own random value | own random value | **no** | test set 2026-12-09, live set |
| `FCM_WEBHOOK_SECRET` | `alarm-sync` (falls back to the service role key) | own value | own value | **no** | test set 2026-12-09, live set |
| `RESEND_WEBHOOK_SECRET` | `email-webhook` (delivery reports, received mail) | from the webhook in the test Resend account | from the webhook in the live Resend account | **no** (one per webhook) | **test missing**; live's belongs to a webhook that points at the old project (`orhryivuocsjxkwbhfni..supabase.co`, broken) |
| `RESEND_INBOUND_MX` | `website-domain` (own-domain email: the MX value mail must point to) | the receiving MX shown in the test Resend account | the receiving MX shown in the live Resend account | **no** | **not set on either** (own-domain email add-on, migration `20261231030`; the Check button says it is not switched on until set) |
| `PUBLIC_WEBSITE_URL` | `email-drain` (links when a shop has no address) | `https://interlockingblockbuilders.co.ke` | `https://denso.co.ke` | no | test set 2026-12-09, live set |
| `WEB_APP_URL` | email links, only when `platform_settings.app_url` is empty | not needed | not needed | no | unset on both (settings used) |
| `RESEND_API_KEY` | email sending, shops' own sending domains (`website-domain`), reading received mail | full-access key from the new **test** Resend account | full-access key from the new **live** Resend account | **no** | different keys today, but **both from the same old account**; both to be replaced |
| `SENDER_EMAIL` | the address mail comes from | e.g. `orders@interlockingblockbuilders.co.ke` | e.g. `orders@denso.co.ke` | **no** | **test missing**, live set |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | email fallback when Resend fails | Gmail login | none | **no** | test only (fine) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | `ops-alert` | | | yes (messaging) | live only (left off test on purpose) |
| `FIREBASE_SERVICE_ACCOUNT` | push to phones | | | yes (messaging) | set on both |
| `VITE_AI_NAME` | `chat`, `bi-analyze`, `customer-assistant` | | | yes (a name) | test only |
| `MPESA_*`, `USSD_*`, `KRA_ETIMS_*` | M-Pesa, USSD, eTIMS | sandbox | production | no | unset on both (per-shop settings used) |

## Sign-in settings (Supabase → Authentication)

| Setting | Test | Live |
|---|---|---|
| Site URL | `https://app.interlockingblockbuilders.co.ke` (was `http://`, fixed 2026-12-09) | `https://app.denso.co.ke` |
| Redirect URLs | `https://*.app.interlockingblockbuilders.co.ke*` (was `http://`, fixed 2026-12-09) | `https://*.app.denso.co.ke*` |
| Google provider | on, test Google client | **off** |

## Build keys (GitHub Actions)

The `test` branch builds with the `TEST_` names; `main` builds with the plain names
(`.github/workflows/release-and-deploy.yml`, `deploy-web.yml`).

| Live | Test | Used for |
|---|---|---|
| secret `VITE_SUPABASE_URL` / `SUPABASE_URL` | secret `TEST_SUPABASE_URL` | which database the apps and websites talk to (CI stops if test points at live) |
| secret `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY` | secret `TEST_SUPABASE_ANON_KEY` | same |
| secret `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` | secret `TEST_SUPABASE_ACCESS_TOKEN`, `TEST_SUPABASE_DB_PASSWORD` | the "Database and functions" job |
| variable `VITE_GOOGLE_CLIENT_ID` (live client since 2026-12-14) | variable `TEST_VITE_GOOGLE_CLIENT_ID` (added 2026-12-09) | Google sign-in button on shop websites |
| variable `VITE_GOOGLE_DESKTOP_CLIENT_ID` (added 2026-12-14) | variable `TEST_VITE_GOOGLE_DESKTOP_CLIENT_ID` (added 2026-12-12) | Google sign-in button in the desktop app |
| Android id `com.kaykays.app`, desktop id `com.isms.app` | `com.kaykays.app.test`, `com.isms.app.test` | the two apps install side by side |

## Email (Resend)

| | Test | Live |
|---|---|---|
| Resend account | new, own login | new, own login |
| Sending domain | `interlockingblockbuilders.co.ke` | `denso.co.ke` |
| Webhook | `https://alydvbkyxylthxmwsibe.supabase.co/functions/v1/email-webhook` | `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/email-webhook` |
| Key file for `npm run check:envs` (test: `.env.test`; live: `~/denso-secrets/live/app.env`) | `RESEND_TEST_API_KEY` | `RESEND_API_KEY` |
| Shops' own email domains | added to the test account by test's key | added to the live account by live's key |

`npm run check:envs` matches each saved key to its project, then asks each Resend account for its
domains and webhooks. It flags a domain or webhook of the other system, or both keys opening one account.
A Resend domain can sit in one account only, so both Denso POS domains are deleted from the old account
before they are added to the new ones (their DKIM records in Cloudflare are edited to the new values).

Shared on purpose (one each, not per system): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`RELEASE_TOKEN`, Android and Tauri signing keys, `GOOGLE_SERVICES_JSON` (one Firebase project with a
client for each app id), `TELEGRAM_*`. These sign or publish; they do not hold either system's data.

**Not yet apart:** `VITE_GOOGLE_CLIENT_ID` and `TEST_VITE_GOOGLE_CLIENT_ID` hold the same Google
client. The existing client stays with test; live gets a new Google project and client.

**What exists stays with test, live gets new ones** (owner, 2026-12-09). Click-by-click:
[operations/test-live-keys-setup.md](operations/test-live-keys-setup.md).

## Google sign-in: what has to match

A shop customer's "Continue with Google" works only when all of these name the **same** client:

1. The website build variable (`TEST_VITE_GOOGLE_CLIENT_ID` on test, `VITE_GOOGLE_CLIENT_ID` on live).
2. The project's `GOOGLE_CLIENT_ID` secret (`shop-auth` refuses any other client).
3. In Google Cloud → Credentials → that Web client → **Authorized JavaScript origins**: every address
   the button is used on (e.g. `https://interlockingblockbuilders.co.ke` and each shop's
   `https://<shop>.interlockingblockbuilders.co.ke`). Google does not accept wildcards here; if the
   address is missing, the button says "Google sign-in isn't available right now".

## Known traps

- Migration `20261204007` seeds `platform_settings` with the **test** domain. After rebuilding live
  from migrations, set `platform_domain = 'denso.co.ke'` and `app_url = 'https://app.denso.co.ke'`.
- There is no project `.env` (removed 2026-12-15). Live keys live only in `~/denso-secrets/live/app.env`
  (override with `DENSO_LIVE_ENV`); `.env.test` is the test file. `npm run dev` uses test.
  `npm run dev:live`, `npm run build` and the Tauri build take the live `VITE_*` values from that file
  through `scripts/with-live-env.sh`; a value already set (CI's GitHub variables) wins, and without the
  file (CI) nothing changes.
- `PAYSTACK_TEST_*` and `PAYSTACK_LIVE_*` both sit in the live keys file; only the `TEST` key may go on the test project.
- The live keys file's `RESEND_API_KEY` is the live key; the test key is `RESEND_TEST_API_KEY` in `.env.test`.
  No function reads these files; they are there only so `npm run check:envs` can look inside each Resend account.
