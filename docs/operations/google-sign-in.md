# Sign in with Google (website)

How Google sign-in works on the customer website, and how to switch it on.

Test and live each have their own Google application (test keeps the existing one, live gets a new one). Follow [test-live-keys-setup.md](test-live-keys-setup.md) Part 2. The project's `GOOGLE_CLIENT_ID` server secret must equal the website's client ID, or `shop-auth` refuses the sign-in.

## What the customer sees

1. **"Continue with Google" button** with the Google logo, on the Sign in and Create account screens (`/account`). Tapping it opens Google's page and comes back signed in.
2. **Automatic prompt (Google One Tap).** A visitor who is already signed in to Google in their browser sees Google's own box in the top-right corner (a bottom sheet on phones): "Sign in to <shop> with google.com" and their account, "Continue as <name>". Nothing happens until they tap it to confirm. If they close it, it stays away for 24 hours on that device. It does not show on the account pages, inside the app's website preview, or for someone already signed in.

Both ways create a customer account on the **branch being browsed** (the one picked in the store picker, or the website's own shop). An existing customer who signs in on another branch's store has their account moved to that branch, like any other branch switch. After a first Google sign-in, the website asks for name and phone once (Google does not give a phone number).

## Setting it up (once)

### 1. Google Cloud

1. Go to console.cloud.google.com and create a project (or use an existing one), for example "Kaykays website".
2. **APIs & Services → OAuth consent screen**: user type **External**; app name (the shop name), support email, logo (optional), and the website address under Authorised domains (for example `kaykays.com`, and `workers.dev` while testing). Scopes: `email`, `profile`, `openid` only. Publish the app (move it from Testing to In production), or only test users can sign in.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**:
   - **Authorised JavaScript origins** (needed for the automatic prompt): every website address, for example `https://kaykays.com`, `https://www.kaykays.com`, the workers.dev address, and `http://localhost:5174` for local testing (both `http://localhost` and `http://localhost:<port>` are needed for One Tap locally).
   - **Authorised redirect URIs** (needed for the button): `https://<project-ref>.supabase.co/auth/v1/callback` (Supabase shows this exact address on its Google provider page).
4. Copy the **Client ID** and **Client secret**.

### 2. Supabase

1. Dashboard → **Authentication → Sign In / Providers → Google**: turn it on, paste the Client ID and Client secret, save.
2. Same page: leave **Skip nonce checks** OFF (the website sends a nonce).
3. **Authentication → URL Configuration**: Site URL = the main website address; add every website address followed by `/account` to **Redirect URLs** (for example `https://kaykays.com/account`, `https://*.workers.dev/account`, `http://localhost:5174/account`).

### 3. Website settings

- GitHub → Settings → Secrets and variables → Actions → **Variables**: add `VITE_GOOGLE_CLIENT_ID` = the Client ID. `VITE_AUTH_PROVIDERS` stays `google` (or unset).
- Local: add `VITE_GOOGLE_CLIENT_ID=...` to `.env`.
- Push to main (or rerun the "Deploy web" workflow) so the website is rebuilt with it.

The website's security headers already allow Google's sign-in script and frame (`accounts.google.com/gsi/...`), in `website/public/_headers` and `website/worker/index.ts`.

## Checking it works

1. Open the website in a private window, signed in to Google: the "Continue as <name>" box appears top-right within a few seconds. Tap it: you are signed in, then asked for name and phone once.
2. Sign out, pick a different branch in the store picker, sign in with the button: Account shows that branch's orders and points.
3. Close the prompt once: it does not come back for a day on that browser.

## When it does not show

- No `VITE_GOOGLE_CLIENT_ID` in the build, or Google turned off in Supabase: the prompt stays hidden; the button explains Google sign-in isn't available yet.
- The site address is missing from Authorised JavaScript origins: the browser console shows "The given origin is not allowed".
- The visitor is not signed in to Google, has third-party sign-in blocked in the browser, or closed it recently: Google decides not to show the One Tap box. The "Continue with Google" button then turns into Google's own sign-in button, which opens the regular Google popup and works in any browser (`signInWithGoogle` / `renderGoogleButton` in `website/src/GoogleOneTap.tsx`).
- "Nonces mismatch" in Supabase: Skip nonce checks must be off and the page must not be cached between prompt and tap; reload and try again.

# Sign in with Google (staff app)

Added 2026-12-12, not yet in a release. Decision record: [docs/adr/0001-google-sign-in-staff-app.md](../adr/0001-google-sign-in-staff-app.md).

The staff app (app.denso.co.ke, the Android app, the Windows/Linux app) shows **Continue with Google** on Sign in, New account and Join. Google is used for login only (`openid email profile`).

## How it works

- Supabase's own Google provider is **not** used for the staff app. The `staff-auth` edge function checks Google's ID token itself (`verifyGoogleIdToken` in `supabase/functions/shared/shopperLogin.ts`: signature, issuer, audience, expiry, nonce, verified email), then opens a normal session.
- New email: a staff account is made with that email and marked verified (no 6-digit code). The app then asks for a phone number (`AddPhoneScreen.tsx`). A phone another account has is refused and nothing is saved.
- Existing verified account: the same account is signed in. Its password keeps working.
- Existing account that was never verified: its password is replaced, invite claims and sessions are dropped (`staff_google_finish` with scrub), then it is signed in. Someone who signed up with an email they don't own loses that account.
- Customer logins are refused in the staff app.
- An invitation still needs the invited email: a Google account with another email is signed out again with a message.
- Database: `20261231034_staff_google_sign_in.sql` (`staff_google_find`, `staff_google_finish`, `staff_phone_taken`, and `handle_new_user` refusing a taken phone).

| Platform | How the token is got | Code |
|---|---|---|
| Web | Google's button (Google Identity Services) | `src/services/googleSignIn.ts` `renderGoogleWebButton` |
| Android | The phone's Google account sheet (Credential Manager) | `android/app/src/main/java/com/kaykays/app/GoogleSignInPlugin.java` |
| Desktop | The browser opens Google, which returns to `http://127.0.0.1:<port>/callback`; the server swaps the code | `src-tauri/src/google_loopback.rs`, `staff-auth` action `google_code` |

## Setting it up (once per project: test, then live)

Use the same Google Cloud project as the website for that environment.

1. **Web client** (the one the website already uses): add `https://app.denso.co.ke` (live) or the test app's address (test) to **Authorised JavaScript origins**. Also add the same address with a slash at the end (`https://app.denso.co.ke/`, or the test app's address plus `/`) to **Authorised redirect URIs**: when Google's script can't load in a browser, the app's own Continue with Google button goes to Google's sign-in page and comes back there (`startGoogleRedirect` in `src/services/googleSignIn.ts`).
2. **Android clients**: Credentials → Create → OAuth client ID → **Android**. One per installed app and signing key:
   - live: package `com.kaykays.app`, SHA-1 of the release signing key (`keytool -list -v -keystore <release keystore>`);
   - test: package `com.kaykays.app.test`, same SHA-1 if it is signed with the same key;
   - if the app is on Google Play with Play App Signing, also the SHA-1 from Play Console → App integrity.
   The app does not use these IDs in code; Google only needs them to exist. The token is issued for the Web client.
3. **Desktop client**: Create → OAuth client ID → **Desktop app**. Copy its client ID and secret. Write them in `~/denso-secrets/live/google-desktop-client.txt` (or `test/`), not anywhere else.
4. **Supabase function secrets** (each project): `GOOGLE_CLIENT_ID` (already set for the website), `GOOGLE_DESKTOP_CLIENT_ID`, `GOOGLE_DESKTOP_CLIENT_SECRET`:
   `npx supabase secrets set GOOGLE_DESKTOP_CLIENT_ID=... GOOGLE_DESKTOP_CLIENT_SECRET=... --project-ref <ref>`
5. **GitHub → Settings → Variables** (client IDs are public): `VITE_GOOGLE_CLIENT_ID` and `VITE_GOOGLE_DESKTOP_CLIENT_ID` for live; `TEST_VITE_GOOGLE_CLIENT_ID` and `TEST_VITE_GOOGLE_DESKTOP_CLIENT_ID` for test. Without them the button is hidden.

## Checking it works

1. Web: sign in with a Google account that has no Denso account. You land on **Add your phone**. Enter a phone another account uses: "This phone number is already used by another account." Enter a new one: you go on to the start screen.
2. Sign out, sign in again with Google: same account, no phone step.
3. Android: tap Continue with Google; the phone's account sheet opens; pick the account; you are signed in.
4. Desktop: tap Continue with Google; the browser opens Google; after picking the account the tab says "You can close this tab" and the app is signed in. Press Cancel instead: the button comes back.
