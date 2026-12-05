# Per-company shopper logins (Part C)

Date: 2026-12-05. Follows Part B (one website per company). Spec section 6 of
`2026-12-05-companies-branches-website-design.md` and memory "separate-customer-accounts-per-shop".

## Intent
A shopper registers at a company's website with their real email and a password that belongs to
that company only. The same email can register at another company with a different password.
Changing one never touches the other. No shop ever shows that other shops exist.

## Decided by the owner
- Sign-in methods on shop websites: **email + password, and Google**. Phone code and Apple are
  removed from shop websites (2026-12-05).
- Existing shopper accounts stay where they are, mapped to their current company.
- Confirm and reset emails go out in the company's name through Resend.
- Delete `20261225002_customer_join_shop.sql` (not on live) and the "customer at X" text.

## Non-goals
- Phone or Apple sign-in per company. Staff and app logins (unchanged, real email).
- Merging shopper records across companies.

## Approaches
1. **Alias login (picked).** Every (company, real email) gets its own Supabase auth user with an
   internal alias email. A map table links them. A new edge function `shop-auth` does sign-up,
   sign-in, reset and Google, then hands the browser a normal session. All existing RLS and
   `auth.uid()` rules keep working untouched. Cost: each shop account counts as one Supabase user.
2. Own password table and own session tokens, bypassing Supabase auth. Rejected: every RLS rule
   and edge function reads `auth.uid()`, so this means rewriting the whole security model.
3. One login, shop-specific passwords stored beside it. Rejected: one login still has one
   password, and a shared email identity is exactly what must not show.

## Design (approach 1)
- **Table `shopper_logins`**: `auth_user_id` (PK, the alias user), `tenant_id`, `email` (real,
  lowercase), `google_sub` (nullable), unique `(tenant_id, email)` and unique
  `(tenant_id, google_sub)`. No client grants; read only through definer functions.
- **Alias email**: `shopper-<uuid>@<platform mail domain>`, never shown, never mailed. The real
  email is stored on the shopper's `customer_accounts` row as today.
- **Edge function `shop-auth`** (service role, no JWT, rate limited like `auth-otp`):
  - `signup {shop, name, phone, email, password, offers}`: resolve company from the shop slug or
    host; refuse silently-same-words if the email exists there (send a sign-in notice email
    instead); create the alias user with `shop_slug` metadata so the existing sign-up trigger
    makes the account and customer; send a confirm email in the company's name; the login
    works only after the link is opened.
  - `signin {shop, email, password}`: find the alias, sign in server-side, return the session
    (browser calls `setSession`). Wrong email and wrong password give the same message.
  - `reset_send` / `reset {shop, email, code, password}`: reuse the `auth-otp` code mechanism,
    keyed by alias, mail in the company's name.
  - `google {shop, credential}`: verify the Google ID token (signature, audience, expiry, nonce)
    against Google's keys; find or create the (company, google email) login; return a session
    (admin generate magic link, then verifyOtp).
- **Website**: `AuthForms.tsx` calls `shop-auth` instead of `supabase.auth.*`; `GoogleOneTap.tsx`
  posts the credential to `shop-auth`; remove phone and Apple buttons, `joinShop`, `JoinShopForm`
  "customer at X" text. Redirect Google sign-in (button flow) is replaced by the One Tap /
  ID-token flow only, since that is what can be mapped per company.
- **Existing accounts**: migration back-fills `shopper_logins` for every current
  `customer_accounts` row (tenant from its business, email from the account) and keeps the
  existing auth user as the alias owner, so no one is logged out and no password changes.
  Sign-in by email then resolves through the map. Staff users are never mapped.
- **Mail**: confirm and reset emails use the company's brand name and no Denso wording
  (the "Powered by Denso" footer stays, owner's choice).

## Constraints
- Rules from CLAUDE.md: DB enforces access, new tables need grants only where read, shared
  components, `scripts/db-push.sh` then `check-live-grants.sh`. Nothing is deployed or pushed
  live without approval.
- Test DB `partb_test` style rebuild; tests extend `supabase/tests/website/shop_access_test.sh`.

## Tests (each must fail first)
Same email at two companies gets two accounts and two passwords; changing one password leaves
the other working; sign-up at a company where the email exists reveals nothing and creates no
second row; wrong password and unknown email give identical answers; Google token with wrong
audience, expired, or wrong nonce is refused; Google login at company B never reaches company
A's account; back-filled accounts still sign in; a shopper session cannot read another
company's data (existing cross-tenant gate unchanged).

## Left to the builder
Alias domain, exact wording of messages, rate limits, how the confirm link is shaped.

## To finish (owner, after build)
Apply migration with `scripts/db-push.sh`, run `bash scripts/check-live-grants.sh`, deploy
`npx supabase functions deploy shop-auth --no-verify-jwt`, then **You:** confirm Google client
ID is the same for all shop domains and sign up once at two companies with one email.
