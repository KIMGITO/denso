# ADR-0001: Sign up and sign in with Google in the staff app

**Status:** Accepted, option B. Built 2026-12-12, not shipped (steps: docs/TO_FINISH.md)
**Date:** 2026-12-12
**Deciders:** Owner (Dennis Kimanthi Gitonga)

Owner decisions (2026-12-12): build web, Android and desktop together. When an unverified
password account already has the email, Google takes it over and the unproven password is
removed (rule 4). Also (owner, 2026-12-12): a staff sign-up whose phone another account already has
is refused with a clear message and nothing is saved, for email and Google sign-ups alike.

Built as: migration `20261231034_staff_google_sign_in.sql`, edge function `staff-auth`
(`logic.ts` + `index.ts`), `auth-otp` action `phone_check`, `src/services/googleSignIn.ts`,
`src/app/auth/GoogleButton.tsx` + `AddPhoneScreen.tsx`, `GoogleSignInPlugin.java`,
`src-tauri/src/google_loopback.rs`. The function lives in its own `staff-auth`, not `auth-otp`.

## Context

- Shop websites already offer Google: Google Identity Services gives the page an ID token, and
  `supabase/functions/shop-auth` checks it (`verifyGoogleIdToken` in
  `supabase/functions/shared/shopperLogin.ts`: signature, issuer, audience, expiry, nonce,
  `email_verified`). It then signs the shopper into a per-shop alias user through
  `generateLink` + `verifyOtp`.
- The staff app (app.denso.co.ke, Tauri desktop, Capacitor Android `com.kaykays.app`) only
  supports email and password: `signUpOwner` / `loginOnline` in `src/stores/authStore.ts`.
  The email is proven by our own 6-digit code (`auth-otp`), which sets `users.verified_email`.
  Invitations and business access depend on `account_email_verified()`.
- Supabase "Confirm email" is OFF (`mailer_autoconfirm = true`, `scripts/check-auth-limits.sh`).
  Because of that, `auth.users.email_confirmed_at` means nothing. Anyone can create a password
  account for an email they don't own; it just stays unverified in our tables.
- `handle_new_user` (`20261231018_first_last_names.sql`) already reads Google's
  `given_name`/`family_name`. Google gives no phone number.
- Requirement: Google is used **for login only** (scopes `openid email profile`, no Gmail or Drive).
  It must follow the same rules as the current sign-in.

## Decision (proposed)

Add a `google` action to a staff login edge function (new `staff-auth`, or an extra action in
`auth-otp`). It reuses `verifyGoogleIdToken` and the `generateLink` -> `verifyOtp` session
pattern from `shop-auth`. Do **not** turn on Supabase's own Google provider for the staff app.

Server rules, in one database function (`staff_google_login`):

1. Token valid and `email_verified = true`, otherwise refused.
2. **No account for that email:** create it (real email, not an alias) and set `verified_email`.
   No 6-digit code is needed, because Google has already proven the email.
3. **Account exists and is verified:** sign in to that same account. One person, one account,
   whichever way they sign in.
4. **Account exists but is not verified:** an unproven password sign-up could be someone else's.
   Remove its password, drop any invite claims and sessions (the same steps as
   `otp_after_password_reset`), mark the account verified, then sign in.
5. Customer accounts (alias emails, `account_type = customer`) are never matched or created
   here. Shop Google login stays on `shop-auth`.
6. Invitations: unchanged. They are matched by email, so the Google email must equal the
   invited email. `finish_invitation` runs straight away because the account is verified.
7. New Google owners still pass the "Finish your details" step (phone number) before
   creating a business.
8. Email and password stay available for every account. Google users can set a password
   later with Forgot password.
9. Rate limits are per email and per network, as the current limits are (`fair-rate-limits`).

Getting the Google token on each platform:

| Platform | How | Google client |
|---|---|---|
| Web app (app.denso.co.ke) | Google Identity Services button and One Tap, same code as `website/src/GoogleOneTap.tsx` | Existing Web client; add the `app.denso.co.ke` origin |
| Android (Capacitor) | Native Credential Manager plugin (Google blocks sign-in inside WebViews) | New Android client: package + SHA-1 per app (live and Denso Test) |
| Desktop (Tauri) | Open the system browser, OAuth PKCE to a `127.0.0.1` loopback port, swap the code for an ID token | New "Desktop app" client |

The edge function accepts a list of audiences (Web, Android, Desktop client IDs).

## Options considered

### A: Supabase's built-in Google provider (`signInWithOAuth` / `signInWithIdToken`)

| Dimension | Assessment |
|---|---|
| Complexity | Low on web; redirect handling in Tauri and Capacitor is awkward |
| Cost | Free |
| Security | **Weak here.** With Confirm email OFF, Supabase links Google to an existing *unverified* password account. Someone who registered the email first keeps their password (account pre-takeover). `verified_email` is not set, and it goes around our own checks. |
| Fit | Opposite of the shops, which already avoid it |

### B: Own edge function that checks the Google token (recommended)

| Dimension | Assessment |
|---|---|
| Complexity | Medium. The token check and session code already exist and are tested in `shop-auth` |
| Cost | Free (Google sign-in has no charge; Supabase MAU count unchanged per person) |
| Security | Full control: rules 1-9 above, same `verified_email` truth, same rate limits |
| Fit | Same pattern on shops and staff app; one place to audit |

### C: Don't add Google; keep email + code only

No work, but sign-up stays slower (the code email can be late or land in spam), and users
must remember another password.

## Trade-off analysis

B costs about one more day than A but keeps the rule that only the server decides whether an
email is verified. A would bring back the hole fixed on 2026-11-15 (unverified people getting
business access) in a new form. C is safe but leaves the friction the owner wants removed.

## Consequences

- Easier: sign-up without waiting for a code; no password to forget; fewer reset emails.
- Harder: three Google clients to keep (Web, Android, Desktop). The Android SHA-1 must match
  each signing key, and Play App Signing has its own key.
- Revisit: Google Workspace accounts with odd domains are fine (Google still states
  `email_verified`). If Apple sign-in is ever needed, it follows the same server pattern.
- If Google is unreachable, email and password still work.

## Estimate

| Part | Effort |
|---|---|
| Migration `staff_google_login` + edge function + tests (pgTAP/permissions) | 0.5 day |
| Web button / One Tap on Login, Register, Join team screens | 0.25 day |
| Android native plugin + test on phone | 0.5 day |
| Desktop loopback PKCE (Windows, Linux) | 1 day |
| Docs (user guide, admin guide, technical, public security doc) + PDFs | 0.25 day |

## Owner steps (when built)

1. **You:** Google Cloud console: add `https://app.denso.co.ke` (and the test app address) to
   the Web client's JavaScript origins; create Android clients (package + SHA-1 for live, test
   and Play signing) and a Desktop client. Write the client IDs in `~/denso-secrets/shared/`.
2. Set `GOOGLE_CLIENT_IDS` on the test project's edge functions, push, and try all three platforms on test.
3. Promote to live.
