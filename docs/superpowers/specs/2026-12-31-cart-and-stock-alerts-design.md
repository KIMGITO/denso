# Cart reminder and back-in-stock alerts (online stores, job 1 of 4)

Date: 2026-12-31. Status: approved design, not built.

## Why
Win back sales the shop loses today: customers who filled a cart and left, and customers who wanted
something that was out of stock (a dead end on the store now).

## What the customer sees
- **Cart reminder.** A signed-in customer adds items and does not order. About 3 hours after their
  last cart change they get one email listing the items at today's prices, with a button back to
  their cart. One email per cart. None if they ordered since, or every item is now out of stock.
- **Back in stock.** An out-of-stock product shows "Tell me when it's back" (signed-in customers;
  guests see "Sign in to get an alert"). When the product's stock goes from 0 to above 0 at that
  branch, everyone waiting gets one email and their request ends. Requests lapse after 60 days.
  The customer can cancel the request on the same button.

## Rules (decided with the owner)
- Both emails follow the customer's **"Order updates and reminders"** switch (email purpose
  `service`), not "Offers and news".
- Back-in-stock requests are **signed-in only**: the email is already verified, so it can't be used
  to mail strangers.
- Email only: the project has no SMS service.
- Each shop has an on/off switch for each alert, on by default. These are the existing per-email
  switches on Emails → Automation (`email_kinds` + `fn_email_automation`), not new ones in website
  settings: found while planning, the app already has one switch, delay and cooldown per email kind.
  The cart reminder's "delay" there is how long a cart sits before the reminder (default 180 min).

## Approaches
- **A. All in the database (chosen).** Signed-in carts saved to a table; a pg_cron job every 15 min
  queues reminders; stock watched by a trigger on `products.stock` so any way stock returns
  (Restock, transfer received, cancelled sale, stock count) fires the alert. Reuses
  `email_outbox` + `email-drain`, with dedupe keys.
- B. Fire the alert from Restock only: smaller, but misses stock that returns any other way.
- C. A timer outside the database (edge function or Worker cron): same result, one more thing to run.

## Constraints
- The cart lives only in the browser today (`website/src/store.ts`, localStorage). Signed-in carts
  must also be saved to the server; guests keep today's behaviour.
- New email kinds (`cart_reminder`, `back_in_stock`) go into the `email_outbox.kind` check and the
  email registry, with templates in the shared email code.
- New tables need RLS, `has_permission`-style checks for staff reads, and GRANTs to `authenticated`
  (permission rule); `supabase/tests/permissions/permissions_test.sh` must pass.
- No money moves, so no books entry. Prices in the email are formatted with 2 decimals (number rule).
- The website-settings switches use the shared `Switch` component.
- Documentation rule: update the user guide (website settings, customer emails) and technical
  documentation, rebuild PDFs.

## Left to the builder
- Table and column names, how often the cart is saved (debounced on change), the email wording.
- Whether the staff app shows a count of waiting back-in-stock requests on the product (nice to have,
  not required).

## Not in this job
Saved items, product options, app install, delivery info, WhatsApp, big catalogues: jobs 2 to 4.
