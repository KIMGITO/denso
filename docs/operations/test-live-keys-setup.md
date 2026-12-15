# Test and live keys: step by step

Version 1.2, 2026-12-15. Rule: **everything that exists today stays with test. Live gets new ones.**
Only Telegram and phone push may be shared. Email is separate: test and live each get a new Resend
account, made from scratch. The full key list is in
[../ENVIRONMENTS.md](../ENVIRONMENTS.md). After each part, run `npm run check:envs`.

Names used below:

| | Test (keeps what exists) | Live (gets new) |
|---|---|---|
| Supabase project | `alydvbkyxylthxmwsibe` | `eotlehntswllsvzhtioy` |
| Domain | `interlockingblockbuilders.co.ke` | `denso.co.ke` |
| Web app | `https://app.interlockingblockbuilders.co.ke` | `https://app.denso.co.ke` |

Supabase secrets are set in the dashboard: open the project → **Edge Functions → Secrets** (or
**Project Settings → Edge Functions**) → **Add new secret**.

---

## Part 1. Sign-in addresses (Supabase)

Already correct on both (fixed on test 2026-12-09). Only check.

1. Test project → **Authentication → URL Configuration**: Site URL `https://app.interlockingblockbuilders.co.ke`; Redirect URLs `https://*.app.interlockingblockbuilders.co.ke*`.
2. Live project → same page: Site URL `https://app.denso.co.ke`; Redirect URLs `https://*.app.denso.co.ke*`.

Done when `npm run check:envs` shows no "sign-in Site URL" line.

---

## Part 2. Google sign-in

**Yes, you can create a separate application on Google.** In Google Cloud, one *project* is one
application with its own name, consent screen and client. The existing project (client ID starting
`179671917901-`) stays with test. Live gets a new project.

### Test: keep the existing Google application

Already wired to test: the test Supabase Google provider, the test secret `GOOGLE_CLIENT_ID` and the
GitHub variable `TEST_VITE_GOOGLE_CLIENT_ID` all name client `179671917901-...`.

1. console.cloud.google.com → pick the existing project → **APIs & Services → Credentials** → open the Web client `179671917901-...`.
2. **Authorized JavaScript origins**: keep or add `https://interlockingblockbuilders.co.ke` and every test shop address you use, e.g. `https://<shop>.interlockingblockbuilders.co.ke` (Google accepts no wildcards). Remove any `denso.co.ke` address from this client.
3. Save. Wait 5 minutes.
4. Check: on the test shop website, press **Continue with Google**. You should be signed in.

### Live: new Google application

1. console.cloud.google.com → project picker (top bar) → **New project** → name `Denso` → **Create**. Switch to it.
2. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding): app name `Denso`, user support email, developer contact email. Audience: **External**. Authorized domain: `denso.co.ke`. Scopes (Data access): `openid`, `email`, `profile` only.
3. **Audience → Publish app** (move from Testing to In production). With only these three scopes Google does not ask for a review. Until you publish, only listed test users can sign in.
4. **Credentials → Create credentials → OAuth client ID** → type **Web application**, name `Denso live website`.
   - Authorized JavaScript origins: `https://denso.co.ke` and every live shop address (`https://<shop>.denso.co.ke`, and each shop's own domain).
   - Authorized redirect URIs: `https://eotlehntswllsvzhtioy.supabase.co/auth/v1/callback`.
5. **Create**. Copy the **Client ID** and **Client secret** now (Google may hide the secret later; if so, use **Add secret** on the client page).
6. Live Supabase → **Authentication → Sign In / Providers → Google**: switch on, paste the Client ID and secret, leave **Skip nonce checks** off, **Save**. (The website shows the Google button only when this is on.)
7. Live Supabase → Edge Functions → Secrets: `GOOGLE_CLIENT_ID` = the new Client ID. (`shop-auth` accepts only this client.)
8. GitHub → `KIMGITO/denso` → **Settings → Secrets and variables → Actions → Variables** → edit `VITE_GOOGLE_CLIENT_ID` = the new Client ID. (It still holds the test client today.)
9. The live website picks this up on the next promote (`npm run promote`).
10. Check: `npm run check:envs` shows no Google lines. On a live shop website, **Continue with Google** signs you in.

---

## Part 3. Shops' own domains (Cloudflare)

**What this is.** A shop can use its own address (say `mamaskitchen.co.ke`) instead of
`<shop>.denso.co.ke`. The shop owner points their domain at `customers.<platform domain>`, and
Cloudflare makes a certificate for it. Each such address is a **custom hostname**.

**You never fill in "Add Custom Hostname".** The app adds one for each shop that connects its domain
(app: Website → Domain, server: `website-domain` function). If you are on that form, press **Back**.
Your job is the one-time setup on each domain: a `customers` address, the fallback origin, and a key
that lets the app add hostnames.

A Cloudflare zone belongs to its domain, so test uses the `interlockingblockbuilders.co.ke` zone and live
the `denso.co.ke` zone. State on 2026-12-09: live has the `customers` record and an active fallback
origin; test has neither, and the test project holds the **denso.co.ke** zone ID.

### Test (interlockingblockbuilders.co.ke)

1. dash.cloudflare.com → `interlockingblockbuilders.co.ke` → **DNS → Records → Add record**:
   Type `AAAA`, Name `customers`, IPv6 address `100::`, Proxy status **Proxied** (orange cloud) → **Save**.
   (`100::` is a placeholder; the website Worker answers it. Live has the same record.)
2. **SSL/TLS → Custom Hostnames**. If Cloudflare asks you to enable Cloudflare for SaaS, do it
   (it needs a payment method on file; the first 100 hostnames are free).
3. On that page, find the **Fallback Origin** box (above the hostname list, not the "Add Custom
   Hostname" button). Type `customers.interlockingblockbuilders.co.ke` → **Add Fallback Origin**.
   Wait until its status says **Active** (a few minutes; refresh).
4. Still in the zone → **Overview** → right column → copy the **Zone ID**.
5. **My Profile** (top right) → **API Tokens**. Find the token whose value is test's `CF_SAAS_API_TOKEN`
   (if you can't tell which, create one: **Create token → Custom token**, name `Denso test custom
   domains`, permission **Zone → SSL and Certificates → Edit**, zone **Include → Specific zone →
   interlockingblockbuilders.co.ke** → create → copy).
6. Test Supabase → Edge Functions → Secrets: `CF_SAAS_ZONE_ID` = the Zone ID from step 4; if you made a
   new token in step 5, `CF_SAAS_API_TOKEN` = it.
7. Ship to test (`npm run ship`) so the test website gets the route that receives own domains
   (`website/wrangler.test.jsonc`, added 2026-12-09).
8. Check: test app → Website → Domain → add a domain you own. The app should show the DNS record to
   add (a CNAME to `customers.interlockingblockbuilders.co.ke`). Add it at your domain's registrar;
   within an hour the domain should show Active and open the test shop.

### Live (denso.co.ke)

1. dash.cloudflare.com → `denso.co.ke` → **SSL/TLS → Custom Hostnames**. Check the **Fallback Origin**
   reads `customers.denso.co.ke` and **Active** (set up 2026-12-03). Nothing to add here.
2. **Overview** → copy the **Zone ID**.
3. **My Profile → API Tokens → Create token → Custom token**: name `Denso live custom domains`,
   permission **Zone → SSL and Certificates → Edit**, zone **Include → Specific zone → denso.co.ke**
   → **Continue to summary → Create token** → copy it (shown once).
4. Live Supabase → Edge Functions → Secrets: `CF_SAAS_API_TOKEN` = the new token, `CF_SAAS_ZONE_ID` =
   the Zone ID from step 2.
5. Check: `npm run check:envs` shows no `CF_SAAS` lines. Live app → Website → Domain → add a domain:
   the app shows a CNAME to `customers.denso.co.ke`.

---

## Part 4. Email (Resend)

Both sides start from scratch (owner, 2026-12-09): **one new Resend account for test, one new
Resend account for live**, each on its own login. Nothing from the old account is reused: no key,
no webhook, no domain.

The old account (2026-12-09) holds `denso.co.ke`, `interlockingblockbuilders.co.ke` and
`thefluencytalks.com`, and a webhook to the retired project. A domain can sit in one Resend account
only, so the two Denso domains must leave it first. `thefluencytalks.com` is another project; leave it.

### Step 0: free the two domains from the old account

1. resend.com (old login) → **Domains** → `denso.co.ke` → **Delete**. Same for `interlockingblockbuilders.co.ke`.
2. **API Keys**: delete `denso` and `test api`. **Webhooks**: delete the `orhryivuocsjxkwbhfni..supabase.co` endpoint.
3. Email on test and live stops here until the steps below are done.

### Test: new account

1. Sign out of Resend → **Sign up** with the email you want for test, team name `Denso Test`.
2. **Domains → Add domain**: `interlockingblockbuilders.co.ke`, region **Ireland (eu-west-1)**.
3. Cloudflare → `interlockingblockbuilders.co.ke` → **DNS**: add every record Resend shows. Where a
   record with the same name already exists (`resend._domainkey`, `send`), **edit** it to the new value,
   don't add a second. Back in Resend → **Verify DNS records**; wait for **Verified**.
4. Optional, for replies reaching the app: only once the domain shows **Verified**, **Domains** → click the
   domain name → scroll below the DNS records to the **Receiving** section → turn on **Enable Receiving**.
   Copy the MX record the pop-up shows, add it in Cloudflare (lowest priority number on that name),
   then click **I've added the record** and wait for it to show Verified.
5. **API Keys → Create API key**: name `test`, permission **Full access** (the app adds shops' own
   domains and reads received mail with it) → copy (shown once).
6. **Webhooks → Add endpoint**: `https://alydvbkyxylthxmwsibe.supabase.co/functions/v1/email-webhook`,
   events: all `email.*` plus `domain.updated` and `domain.deleted` → open it → copy the **Signing secret**.
7. Test Supabase → Edge Functions → Secrets: `RESEND_API_KEY` = the key, `RESEND_WEBHOOK_SECRET` =
   the signing secret, `SENDER_EMAIL` = `orders@interlockingblockbuilders.co.ke`.
8. `.env.test`: `RESEND_TEST_API_KEY=` the key (only for `npm run check:envs`).
9. Check: test app → Email → Templates → send yourself a test. It should arrive from
   `@interlockingblockbuilders.co.ke` and its status should move to Delivered.

### Live: new account

1. Sign out → **Sign up** with a different email (e.g. `codensons@gmail.com`), team name `Denso`.
2. **Domains → Add domain**: `denso.co.ke`, region **Ireland (eu-west-1)**.
3. Cloudflare → `denso.co.ke` → **DNS**: add or edit the records as in Test step 3; wait for **Verified**.
4. Optional: same as Test step 4 (domain Verified first, then the **Receiving** section on the domain page).
5. **API Keys → Create API key**: name `live`, **Full access** → copy.
6. **Webhooks → Add endpoint**: `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/email-webhook`,
   same events → copy the signing secret.
7. Live Supabase → Secrets: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `SENDER_EMAIL` = `orders@denso.co.ke`.
8. `~/denso-secrets/live/app.env`: `RESEND_API_KEY=` the live key.
9. Check: `npm run check:envs` shows no Resend or email lines. A test email from the live app arrives
   from `@denso.co.ke` and shows Delivered.

---

## Part 5. Paystack (platform payments)

One Paystack login can hold several **businesses**. The existing business stays with test (its
**test mode** keys). Live gets a new business with **live mode** keys. Today live holds the
existing business's `sk_test_` key, so no real money moves.

### Test: keep the existing business, test mode

1. dashboard.paystack.com → the existing business → switch the top toggle to **Test Mode** → **Settings → API Keys & Webhooks**.
2. **Test Webhook URL**: `https://alydvbkyxylthxmwsibe.supabase.co/functions/v1/platform-webhook`. Save.
3. Test Supabase already holds this business's `sk_test_` key as `PLATFORM_PAYSTACK_SECRET_KEY`. Nothing to change.
4. Check: test app → pay for a plan with Paystack's test card or test M-Pesa number. The plan should show paid.

### Live: new business, live mode

1. dashboard.paystack.com → business name (top left) → **Add a business** → name `Denso` (or your registered business name), country Kenya.
2. **Activate** the business: Paystack asks for business type, registration documents, ID and a payout bank or M-Pesa account. Live keys only take money after Paystack approves this.
3. In the new business, switch to **Live Mode** → **Settings → API Keys & Webhooks**: copy the **Live Secret Key** (`sk_live_...`). Set **Live Webhook URL** to `https://eotlehntswllsvzhtioy.supabase.co/functions/v1/platform-webhook`. Save.
4. Live Supabase → Secrets: `PLATFORM_PAYSTACK_SECRET_KEY` = the `sk_live_` key. **From this moment platform payments on live take real money.**
5. Update `~/denso-secrets/live/app.env`: `PAYSTACK_LIVE_SECRET_KEY` / `PAYSTACK_LIVE_PUBLIC_KEY` = the new business's live keys (so `npm run check:envs` can tell the modes apart).
6. Check: `npm run check:envs` shows `live ... Paystack=live` and no Paystack lines. Pay for the smallest plan on live with a real M-Pesa number; it should show paid, and the payment should appear in the new Paystack business.

---

## Finished

`npm run check:envs` prints **"Test and live are kept apart."**
