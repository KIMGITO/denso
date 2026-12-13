# Idle sign-out, and confirm before paying online

Date: 2026-12-13. Status: waiting for the owner's approval. Nothing is built.

Two separate changes. Either can ship without the other.

---

## 1. Staff are signed out after 12 hours unused

**Why:** a phone or computer left signed in should not stay open to whoever picks it up.

**Who:** everyone who signs in to the Denso app (web, desktop, Android), including owners, riders,
suppliers and the Console. Shop-website customers are not affected.

### Behaviour

- "Used" means a tap, click, key press or scroll in the app. Background refreshes, the online
  heartbeat and notifications do not count.
- The app checks on opening, on coming back to the front and once a minute. Past 12 hours it signs
  out this device only, and the sign-in screen says: "Signed out after 12 hours unused."
- The database also refuses that session, so a copied login stops working too.
- Tabs of the same browser share the last-used time.
- Sales saved offline and not yet sent stay on the device and go after the next sign-in.
- The signed-out phone gets no order alerts until someone signs in again. This is the existing
  sign-out behaviour (`logout` in `src/stores/authStore.ts`), and it applies once the app next runs.
- A device updating to this version counts from that moment.

### Approaches

| Approach | Trade-off |
|---|---|
| In the app only | No database change. A copied token is not cut off. |
| **App and database (chosen by the owner)** | Cuts off copied tokens; needs a migration and activity tracking. |
| Supabase Auth inactivity timeout | Paid plan, and an app that refreshes its token by itself never counts as inactive. |

### How

- App: keep the last-used time in local storage; on a stale time, call `logout()`. On a restored
  session, check this **before** reporting any activity.
- Database: a table of staff sessions with `last_active_at`; a `touch_session()` function the app
  calls after real use, at most once every 5 minutes; `session_is_live()`
  (`20261121001_shop_features.sql`) also refuses a session whose row is older than 12 hours.
  A session with no row is allowed, so customers and older app versions are unaffected.
- Server functions that act for a staff member apply the same check.

### Limits

- Someone holding a stolen token who also calls `touch_session()` can keep it alive. The check stops
  forgotten and idle sessions, not a deliberate attacker.
- A device offline for more than 12 hours, even if in use, has to sign in again when it reconnects.

---

## 2. Online shops: better guest checkout, order tracking, confirm before paying

**Why:** buying stays quick without an account, every buyer can follow their order, and a signed-in
account can't be used to pay by someone who just picked up the phone.

### Guest checkout (kept and improved)

- Asks first name, last name (optional), **phone (required)** and email (optional, for updates).
- Warning on the form, before they continue: "Guest checkout doesn't create an account. You won't
  have order history, points or saved details. To follow this order, keep its tracking link, or give
  the order number and your phone number on the Track page or to customer support."
- A guest pays with no confirmation step.
- A returning guest using the same phone is never blocked. Duplicate customer records are merged by
  staff (Customers > Duplicates), as today.

### Order tracking (every order, guest or account)

- A private status link per order (long random token, no sign-in). Shown after checkout and on the
  order-placed page with **Copy link** and **Share to WhatsApp**.
- The same link goes in every order and delivery email (placed, paid, failed, preparing, out for
  delivery, ready, completed, cancelled) and in any order message the shop sends the customer.
- A public **Track order** page: order number and phone number. Wrong details give one general
  answer, and attempts are rate limited, because order numbers can be guessed.
- Both show the status, items, total, pickup or delivery, and the shop's contact. No full address,
  no email, phone partly hidden. View only.
- Customer support can find the order by order number, phone or name in the staff app.

### Creating an account later

- "Create an account" is offered on the order-placed and tracking pages, filled in with their details.
- Guest orders move to the new account only with proof they are theirs:
  - created in the same browser that placed the order (amended 2026-12-13 after review: opening a tracking link is not proof, since links are shared); or
  - the account's email is verified and matches the email on the order.
- **A matching phone number alone does not link them.** Phones are not verified (no SMS provider),
  so anyone could type someone else's number and get their orders and address. Staff can merge the
  customer records after checking. (Agreed rule, 2026-11-05; needs the owner's yes or no here.)

### Confirm before paying (account holders only)

- On **Pay**, an account holder confirms with **Continue with Google** or their **password**, then
  the payment starts by itself. No sheet within 60 seconds of signing in or confirming.
- Covers M-Pesa, Airtel, card and the payment link offered when a prompt does not arrive.
- It must be the same account; otherwise the order stays unpaid.
- The payment functions (`customer-checkout` `pay`, `card-payments` `order_start`) refuse an account
  holder whose sign-in time in the verified token (`amr`) is over 60 seconds old.

### Privacy and terms

Say in the Privacy Policy (`PRIVACY.md`), the shop website's own privacy and terms pages and the
public user guide: what a guest gives and why, how long it is kept, that the tracking link and the
order number with phone show the order, that whoever has the link can see it, and that a guest has
no account.

### How (builder's call unless noted)

- Guest logins are made by `shop-auth` (a new `guest` action, alias email, rate limited), the same
  way shop accounts are. Anonymous sign-ins stay **off** in Supabase. Today guest checkout fails
  because they are off.
- Creating an account later goes through `shop-auth` with the emailed code, so the login is findable
  at the next sign-in (the current "Save my details" path appears to skip this).

### Approaches

| Approach | Trade-off |
|---|---|
| Switch anonymous sign-ins on (what was built) | Least work, but it applies to the whole project, including the staff app's server, and saved details still need fixing. |
| **Guest login made by `shop-auth` (proposed)** | Stays inside the shop sign-in; needs a new action and tests. |
| No login for guests; a server function places the order | Cleanest for tracking, but a second copy of ordering and payment to keep in step. |

---

## For both

Update the user guide and system document (and rebuild their PDFs) in the same change, and add the
`db push`, function deploy and Supabase setting steps to `docs/TO_FINISH.md`.
