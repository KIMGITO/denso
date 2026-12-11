# Rate limits: investigation and design

2026-12-11 · From the source code. What is live depends on the To finish steps in `docs/TO_FINISH.md`.

## What was reported

1. A new person couldn't create an account: "Too many attempts, try again" out of nowhere.
2. Sometimes "no internet" while the internet was working.
3. Are unconfirmed accounts deleted, and when?

## What was found

### A. "Too many attempts" when creating an account

Sign-up does two things, and each has its own limits:

1. `supabase.auth.signUp` (Supabase Auth, `src/stores/authStore.ts` `signUpOwner`)
2. `auth-otp` `send` (our function) emails the 6-digit code.

Any error with "rate limit" in it was shown as "Too many attempts. Please wait a moment"
(`src/utils/userError.ts`), so nobody could tell which limit it was or how long to wait.

| # | Cause | Scope | Evidence |
|---|---|---|---|
| A1 | **Supabase "Confirm email" may be ON on live.** Then every `signUp` also sends Supabase's own confirm email, which counts against Supabase's *project-wide* hourly email allowance (2 an hour on Supabase's own mailer, whatever is set with custom SMTP). Once used up, **every** sign-up in the app fails for the rest of the hour. | Whole app | Live setting not readable from here; `docs/TO_FINISH.md` (2026-12-08, step 6) already flagged it unchecked. `scripts/check-auth-limits.sh` shows it. Local `config.toml` has it off and `email_sent = 2`. |
| A2 | **The IP used for limits could be shared by everyone.** `clientIp` fell back to `x-real-ip` (on hosted Supabase that can be a proxy) and to the literal `"unknown"` when there was no header, so those callers all shared one bucket. | Whole app | `supabase/functions/shared/cors.ts` before this change. |
| A3 | **Per-IP limits were low for Kenya.** Safaricom and Airtel put many phones behind one public IP (carrier NAT). 20 code sends per 10 min per IP was shared by a whole area. | Many users | `auth-otp/index.ts`: `otp:send:ip` 20/600 s, and it counted every request, even repeats that sent nothing. |
| A4 | **4 codes per email per hour, with a wrong message.** After the first code and 3 "Send again" taps, the 5th got "Please wait a moment"; the real wait was up to an hour. | One person | `SEND_PER_EMAIL = 4`. |
| A5 | Supabase Auth's own per-IP sign-up/sign-in limit (30 per 5 min per IP by default) has the same carrier-NAT problem. | Many users | Dashboard setting (`rate_limit_otp`). |

### B. "No internet" while connected

`networkService` pinged `/auth/v1/health` with a **5 s** timeout. One slow or dropped ping switched
the app to offline, and `offlineBlock` then refused sign-in, sign-up and codes **without trying**,
until the next ping 5 s later. The ping also runs after any failed request. On slow mobile data one
5 s miss is common. `isNetworkError` also said "network error" for any error while that saved answer
was "offline", including a 429 or 5xx reply from the server.

### C. Unconfirmed accounts

**They were never deleted.** No scheduled job removed sign-ups whose email was never confirmed. The
only removals were: revoking an invitation (`revoke_invitation`) and an unpaid company being deleted
after 30 days (`fn_remove_unused_login`). An abandoned sign-up kept the email taken forever ("This
email already has an account").

## What changed

| Area | Before | After |
|---|---|---|
| IP used | cf-connecting-ip, else x-real-ip, else first X-Forwarded-For, else `"unknown"` (shared) | cf-connecting-ip, else first X-Forwarded-For. IPv6 is keyed by its /64. Private, proxy or missing address: **no network limit** (per-email limits still apply) |
| Code sends per network | 20 per 10 min, every request counted | 60 per 10 min, only emails that went out |
| Requests per network (flood guard) | none | 300 per 10 min |
| Code sends per email | 4 an hour | 6 an hour, plus one every 45 s (unchanged) |
| Code checks per network | 40 per 10 min | 150 per 10 min |
| Code checks per email | 60 an hour | 60 an hour; each code still allows 5 wrong tries, then a new code is needed |
| Platform cap | 3,000 code emails a day | unchanged (cost guard) |
| Website shopper sign-in per network | 40 per 10 min (`"unknown"` shared) | 150 per 10 min, unknown skipped; per shop + email 15 an hour (unchanged) |
| Refusal reply | 429 "wait a moment" | 429 with `retryIn`, `Retry-After`, and which limit and how long |
| Supabase Auth limits in the app | "Too many attempts" | Separate messages for the project email allowance and for the per-network limit |
| Offline check | one 5 s miss = offline; saved answer blocks actions | 10 s; a second check 2 s later before saying offline; a saved "offline" is re-checked before blocking |
| Unconfirmed sign-ups | kept forever | removed after 7 days by a nightly job (02:40), unless the account has a branch, company, supplier or shop account, admin role, Google sign-in or a claimed invitation |

Files: `supabase/functions/shared/cors.ts`, `supabase/functions/auth-otp/index.ts`,
`supabase/functions/shop-auth/index.ts`, `supabase/functions/email-unsubscribe/index.ts`,
`supabase/migrations/20261231031_fair_rate_limits.sql`, `src/services/networkService.ts`,
`src/services/authOtpService.ts`, `src/stores/authStore.ts`, `src/utils/userError.ts`,
`scripts/check-auth-limits.sh`.

## If someone asks for many codes: what happens

| Tap | What the system does | What the person sees |
|---|---|---|
| 1st "Create account" | code emailed, valid 10 min | "We sent a 6-digit code" |
| "Send again" within 45 s | no email; the same code still works | the seconds left before another can be sent |
| "Send again" after 45 s (2nd to 6th code) | new code emailed; the old code stops working | "We sent a 6-digit code" |
| 7th code within the hour | no email | "You've asked for 6 codes for this email in the last hour. Use the newest code we sent (check spam too), or ask for another in 23 minutes." |
| 5 wrong codes | that code stops working | "Invalid or expired code. Please check it or request a new one." |
| A script asking for 60+ codes from one network in 10 min | no more email from that network | "Many codes have been asked for from this network... try again in N minutes." |
| The email provider fails 3 times in 60 s | stops calling it for a minute | "Email is slow right now. Please wait a minute, then ask for a new code." |
| 3,000 code emails platform-wide in a day | stops | "We're sending a lot of emails right now. Please try again in N." |

## Still to check on live

Whether "Confirm email" (A1) is on, and the Auth limits (A5). Run
`SUPABASE_ACCESS_TOKEN=<live token> bash scripts/check-auth-limits.sh`; `--apply` turns
"Confirm email" off and raises the per-network limits to 150 per 5 min. Which limit actually fired
can be seen afterwards in the database:

```sql
select created_at, detail from security_events
where kind = 'rate_limited' order by created_at desc limit 50;
```

A key ending in `:unknown` or in the same address for many different people proves A2.
