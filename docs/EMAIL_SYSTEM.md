# Email system

Last updated 2026-12-07. Migration `20261223001_email_system.sql`. Decisions: `docs/DECISIONS-2026-12-01-email.md`.

## How it works

1. Something is saved in the database: a sale, a confirmed payment, an invitation, a purchase approval.
   A trigger on that table calls `fn_email_queue(kind, ...)`. Nothing is emailed from a button alone
   except staff sending a document (`staff_email_document`) and the "Send me a test" button.
2. `fn_email_queue` checks, in order: the email is on for this business (`email_automations`, or the
   default in `email_kinds`), the cooldown, the address is valid, the address isn't blocked
   (`email_suppressions`), marketing consent, and the staff member's own opt-out. If a check fails,
   the row is saved as `skipped` with the reason, so the log shows why nothing went out.
3. The row goes into `email_outbox` with a dedupe key (`UNIQUE NULLS NOT DISTINCT`), so a retried
   trigger or a double tap never makes a second email.
4. Instant kinds (codes, invitations, payments) wake the `email-drain` function through pg_net right
   after commit. Everything else is picked up by the cron job every minute. The 07:00 Nairobi
   `email-schedules` job makes the digests and reminders.
5. `email-drain` claims a batch (account and security emails first, adverts capped at 80 a day). For
   each row it renders the template, makes the PDF if the kind has one, and sends through Resend
   with the idempotency key `outbox-<id>`. Then `fn_email_finish` records the outcome.
6. Resend reports delivery, bounces, complaints and opens to `email-webhook` (Svix-signed). That
   function calls `fn_email_provider_event`, which moves the status forward only, never back. A
   bounce or complaint blocks the address, and a complaint also turns off marketing for that customer.

## Statuses

| Status | Meaning |
|---|---|
| `queued` | Waiting to be sent (or waiting for its retry time). |
| `sending` | Claimed by the sender just now. |
| `sent` | **Accepted** by Resend. Not proof it arrived. |
| `delivered` | Resend says the receiving server took it. |
| `delayed` | The receiving server is slow; Resend keeps trying. |
| `opened` | The mail app loaded the images. Many apps hide this, so it is often missing. |
| `bounced` | The address doesn't exist or refused it. The address is now blocked. |
| `complained` | Marked as spam. The address is blocked. |
| `failed` | Gave up after 5 tries (2, 4, 8 and 16 minutes apart), or the template or PDF broke. It is never sent half-made. |
| `skipped` | Not sent on purpose: switched off, no consent, blocked address, cooldown, or a replaced invitation. |

## Rules that hold everywhere

- **Money is confirmed first.** Payment emails fire on the confirmed record: the M-Pesa callback
  marking an order paid, a `credit_payments` row, or a platform payment recorded by an admin. An STK
  prompt that was only sent never emails "paid".
- **Email and PDF agree.** Both are built from one payload, made by `fn_email_doc(type, id)` from the
  stored record (an issued account invoice uses its stored document). The PDF is made on the server
  at send time. If the PDF fails, the email fails; it is never sent saying "attached" without the file.
- **Tenant isolation.** `staff_email_document` checks membership and permission on the document's
  own business. Recipients come from the record's own customer or supplier. Logs are filtered by
  business in the database, and they never show the payload.
- **Codes are not stored.** An invitation code is kept in `payload.secret` only until the row
  finishes, then erased. Codes, password and security emails have no attachment and can't be resent
  from the Logs screen.
- **Costs.** No email per stock movement. Low stock and unclaimed payments are one daily digest per
  business. Debt reminders go out weekly on Mondays. Every kind has a cooldown setting.

## Branding

- **Platform emails** (account, security, invitations, subscriptions): the Denso POS DS icon beside the
  platform name, amber accent, the support email from Console > Email > Settings, and no business
  contacts. The icon is `public/email-logo.png` (made by `scripts/denso-icon/generate.py`), loaded from
  the web app's https address (`appUrl`, else `WEB_APP_URL`); `logoUrl` in the platform settings
  overrides it. With no https app address the lettered tile is shown (`shared/email/render.ts`).
- **Business emails**: the business logo (switchable), name, colour (darkened until it passes 4.5:1
  contrast on white), contacts, reply-to and footer line. "Sent with Denso POS" appears in the footer
  when the plan shows it.
- **Sender.** Every email comes from one verified domain (`SENDER_EMAIL`), with a mailbox per kind.
  The From name is the business's sender name, and replies go to the business.

## Screens

- **App > Admin > Email** (`business.update`; the logs also accept `communication.view`) has four parts:
  - Templates: search and filter.
  - Template editor: words only, `{{variables}}` checked as you type, previews for desktop, phone and plain text, and "Send me a test".
  - Automation: on/off, wait, cooldown and roles for each email.
  - Logs: status history and "Send again".
  - Settings: sender name, reply-to, footer, logo, and sending stats.
- **Console > Email**: the same workspace for platform emails, plus the support email, the download links and unblocking an address.
- **Profile > Work emails I get**: each person can turn off the staff notices they don't want.
- **Email buttons on documents:**
  - Quotes: Sales > Quotes > more > Email with PDF.
  - Credit notes: Sales log > more.
  - Account invoices and receipts: the existing Email button in each sheet.
  - Purchase orders: Email order.
  - Statements: Customers > Invoices > Email statement.

## Invitations

These cover staff and suppliers. The invitation email gives:
- the inviter, business and role;
- the expiry and the code (ABCD-EFGH);
- what joining means, and that an existing account can join with the same email;
- download links for Android (.apk), Windows (.exe) and Linux (.AppImage).

The links come from Console settings when they are set. Otherwise they come from the newest release's `latest.json`, with the .exe path derived from the .msi path. If neither can be read, the email links to the releases page. Replacing or revoking an invitation skips the old queued email. The inviter is told when the person joins, and the invitee is told when the invitation is cancelled.

## Inbox (20261223002)

Mail people send to a business, and their answers to its emails, arrive in Email > Inbox. Staff answer from the same mailbox.

- **Addresses.** `<mailbox>+<business key>@<inbound domain>`. The key is `businesses.email_inbox_key`, 10 hex characters. A reply written in the app adds the conversation's token, `orders+<key>.<token>@...`, so the answer joins the right conversation. With no key (`support@<domain>`) it is the platform's inbox. An unknown mailbox name goes to Support; an unknown key is refused.
- **Reply-To on every email.** When the platform has an inbound domain (`platform_settings.email_inbound_domain`, set in Console > Email > Mailboxes), each business email's Reply-To is its mailbox address (`inboxReplyAddress` in `shared/mailer.ts`). A business can switch this off in Mailboxes; replies then go to its reply-to in Settings. For platform emails, a reply-to the admins typed wins.
- **Receiving domains (20261231025).** `platform_settings.email_inbound_domain` is the main domain (addresses we hand out use it); `email_inbound_extra_domains` lists more domains whose mail is filed the same way (set in Console > Email > Mailboxes, `email_inbox_set_domains`). `fn_email_inbox_receive` is now a wrapper that maps every accepted domain to the main one and calls `fn_email_inbox_receive_core`. Mail that cannot be filed (domain not on the list, receiving off, unknown business key) is kept in `email_inbox_unfiled` with the reason and shown under Mailboxes > Not filed (platform admins). Duplicates, spam and flood drops are not listed. Before this, mail to any domain other than the single saved one was dropped without a trace.
- **Receiving.** Resend sends `email.received` to `email-webhook`, and `inbound.ts` reads the body, headers and attachments from Resend's receiving API (needs a full-access key). `fn_email_inbox_receive` files the email. It finds the conversation by token, then by In-Reply-To/References, then by the same sender and subject in that mailbox within 30 days, and otherwise starts a new one. It links the customer or supplier with that address. Attachments, up to 10 MB each and 25 MB per email, go to the private `email-inbox` bucket.
- **Who reads what.** `email_mailboxes` lists the mailboxes and their default roles, and `email_mailbox_settings` holds a business's own choice. `fn_email_mailbox_access` checks it all: Owners, Admins and anyone with `business.update` read every mailbox. Others need `email.inbox` and their role on the mailbox; answering also needs `email.reply`. The same check guards the RLS on `email_threads` (used for the live counter), every inbox function, and file links.
- **Replying.** `email_inbox_reply` queues kind `inbox_reply` (or `platform_inbox_reply`) through `fn_email_queue`, so retries, bounces, delivery reports and Logs all apply. The drain sends it from the conversation's mailbox with In-Reply-To and References.
- **Unread.** `email_thread_reads` is per person. Opening a conversation marks it read. The menu badge counts open conversations with mail newer than the person's last read, in the mailboxes they read.
- **Safety.** Mail is shown as plain text first. "Show formatted" draws the HTML in a sandboxed frame with no scripts and no pictures from the internet until asked. "Spam" blocks the sender (`email_inbox_blocks`), and more than 30 emails an hour from one sender are dropped. Mail keeps arriving when a plan has ended (the service key); staff changes then stop (the read-only trigger).

## Compose (20261231046)

Emails people write themselves in Email > Compose: kind `staff_message` (a business to its workers, from `team@`) and `platform_owner_message` (Console, to company owners, from `support@`). Both have category `inbox`, which keeps them off Templates and Automation.

- **What is stored.** One row in `email_broadcasts`: subject, `blocks` (heading, text, image, button, notice), `audience`, status. No HTML. The table has no policies; the app uses the `email_broadcast_*` functions, which check `email.send_workers`, or platform admin when `business_id` is NULL.
- **People and values.** `fn_email_broadcast_people` returns each person with their values. The value names are listed in three places that must match: that function, `templates/broadcast.ts` and `src/services/emailBroadcasts.ts` (the tests check each list).
- **Sending.** `email_broadcast_send` locks the row, checks the words, and queues one email per person through `fn_email_queue` with the key `bcast:<email>:<person>`, so pressing Send twice cannot send twice. Scheduled ones are queued by `run_email_broadcasts` (cron, every minute); the people are worked out then. A suspended company's or closed branch's scheduled email is cancelled. Just before each email goes, `email-drain` calls `fn_email_broadcast_recheck`: somebody who left meanwhile is skipped with the reason, and the values are refreshed.
- **Daily limit.** `fn_email_broadcast_slots` spreads them over days: at most `platform_settings.email_broadcast_daily_cap` (80) a day across the platform, the rest from 08:00 on later days. NULL = no limit. The limit is shared by all companies and the platform, first come first served.
- **Preview and test.** `email-admin` actions `broadcast_preview` and `broadcast_test` use the sender's own renderer. Tests go only to the caller.
- **Pictures** go to the public bucket `email-media` (5 MB, JPEG/PNG/WebP/GIF).

Tests: `supabase/tests/email/compose_email_test.sh`, `supabase/tests/functions/email_render_test.ts`, `src/test/composeEmailTests.ts`.

## Inventory: the 145 emails in the brief

Key:
- **Built**: built in this change. The value is its `kind` in `email_kinds`.
- **Existed**: already sent before this change, now on the same outbox, design and log.
- **Covered by X**: another email carries this.
- **Telegram**: an operations alert that goes to the platform owner's Telegram (D17).
- **Not supported**: the feature it reports on doesn't exist in ISMS, so no email was invented.
- **Not built**: possible, but left out on purpose. The reason is given.

### A. Account and authentication

| # | Email | Status |
|---|---|---|
| 1 | Registration confirmation | Built: `account_created` (when the email is verified) |
| 2 | Email verification | Existed: `verification_code` |
| 3 | OTP verification | Existed: `verification_code` |
| 4 | Login OTP | Existed: `verification_code` |
| 5 | Password reset request | Existed: `password_reset` |
| 6 | Password changed | Built: `password_changed` |
| 7 | Reset link expired | Not built: codes expire on the screen, which says so; an email adds nothing |
| 8 | New device sign-in | Built: `new_device_login` (first sign-in from a new device type) |
| 9 | Email address changed | Built: `email_changed` (sent to the old address) |
| 10 | Security settings changed | Covered by `password_changed` and `email_changed`; these are the only account security settings |
| 11 | Account locked | Not supported: ISMS has no account lockout (only rate limits) |
| 12 | Account reactivated | Not supported: no lockout |
| 13 | Account suspension | Built: `subscription_suspended` (suspension is per business) |
| 14 | Deletion request | Not supported: no self-service account deletion |
| 15 | Deletion confirmation | Not supported: "Erase customer" removes the address itself |
| 16 | Account recovery | Covered by `password_reset` |

### B. Invitations and team

| # | Email | Status |
|---|---|---|
| 17 | Invitation to join ISMS | Built: `invitation` (with app downloads) |
| 18 | Invitation to an existing business | Built: `invitation` (explains joining with an existing account) |
| 19 | Invitation reminder | Not built: one invitation, then "Send a new code" in Workers; avoids nagging |
| 20 | Invitation accepted | Built: `invitation_accepted` (to the inviter) |
| 21 | Invitation declined | Not supported: there is no decline action |
| 22 | Invitation expired | Not built: Workers shows expired invitations; nobody needs an email |
| 23 | Invitation revoked | Built: `invitation_revoked` |
| 24 | Role or permission changed | Built: `role_changed` |
| 25 | Removed from a business | Built: `member_removed` |
| 26 | Administrator appointed | Covered by `role_changed` |
| 27 | Ownership transferred | Not supported: no ownership transfer |
| 28 | New member joined | Built: `member_joined` |

### C. Business and subscription

| # | Email | Status |
|---|---|---|
| 29 | Business created | Built: `business_created` (with downloads) |
| 30 | Business details changed | Not built: kept in the audit log; low value as an email |
| 31 | Subscription activated | Covered by `subscription_payment_received` and `subscription_reactivated` |
| 32 | Trial started | Covered by `business_created` |
| 33 | Trial ending | Built: `trial_ending` (3 days before) |
| 34 | Renewal reminder | Built: `subscription_renewal_reminder` (7 and 1 days before) |
| 35 | Subscription renewed | Covered by `subscription_payment_received` |
| 36 | Subscription payment successful | Built: `subscription_payment_received` (PDF receipt: what was paid for, dates covered, fee, total; `20261231042`) |
| 37 | Subscription payment failed | Not supported: payments are recorded once confirmed; no failed event exists |
| 38 | Past due | Covered by `subscription_expired` |
| 39 | Suspended | Built: `subscription_suspended` (with the reason the platform admin gave, 20261227001) |
| 40 | Reactivated | Built: `subscription_reactivated` |
| 41 | Cancellation confirmation | Not supported: no cancel flow |
| 42 | Expiry reminder | Covered by `subscription_renewal_reminder` |
| 43 | Expired | Built: `subscription_expired` (the day after) |
| 44 | Plan upgraded | Built: `subscription_plan_changed` |
| 45 | Plan downgraded | Built: `subscription_plan_changed` |
| 46 | Subscription invoice generated | Not supported: the platform issues receipts, not invoices |
| 47 | Subscription invoice overdue | Covered by `subscription_expired` |
| 48 | Refund or credit | Not supported: no subscription refunds |
| 48a | Company to be deleted | Built: `company_deletion_scheduled` (reason, delete date, days left; 20261227001) |
| 48b | Deletion countdown | Built: `company_deletion_reminder` (7, 3 and 1 days before, 08:00 Nairobi) |
| 48c | Company kept | Built: `company_restored` (says whether access is back or still suspended) |
| 48d | Company deleted | Built: `company_deleted` (reason and date, after the nightly purge) |
| 48e | Unpaid company reminder | Built: `unpaid_company_reminder` (day 2 and 15 after Create, amount and days left; 20261231016) |
| 48f | Unpaid company, last day | Built: `unpaid_company_last_day` (day 30, 08:00 Nairobi) |
| 48g | Unpaid company deleted | Built: `unpaid_company_deleted` (says whether the sign-in was deleted too) |

### D. Sales and POS

| # | Email | Status |
|---|---|---|
| 49 | Sales receipt | Built: `sale_receipt` (PDF; off until a business turns it on; Email button on receipts) |
| 50 | Sales invoice | Built: `sales_invoice_sent` (server only; no list screen yet, D20) |
| 51 | Order confirmation | Existed: `order_placed` (website); built: `sales_order_sent` (server only) |
| 52 | Order payment confirmation | Existed: `payment_received` (confirmed callback only) |
| 53 | Order awaiting payment | Covered by `order_placed` (shows the payment status) |
| 54 | Order partially paid | Covered by `sale_receipt` (shows paid and still owed) |
| 55 | Order completed | Existed: `order_completed` |
| 56 | Order cancelled | Existed: `order_cancelled` |
| 57 | Order refunded | Covered by `credit_note_sent` |
| 58 | Return confirmation | Covered by `credit_note_sent` |
| 59 | Credit note | Built: `credit_note_sent` (PDF) |
| 60 | Credit sale notification | Covered by `sale_receipt` (shows on account and the balance) |
| 61 | Outstanding balance reminder | Built: `debt_reminder` (Mondays, off by default) |
| 62 | Payment received | Built: `debt_payment_received` (PDF receipt) |
| 63 | Payment allocation | Covered by `debt_payment_received` |
| 64 | Account statement | Built: `customer_statement` (90 days, PDF) |
| 65 | Quotation | Built: `quote_sent` (PDF; marks the quote sent) |
| 66 | Quote expiry reminder | Not built: staff follow up; avoids automatic nagging |
| 67 | Quote accepted | Not built: staff record it themselves; nobody else needs telling |
| 68 | Quote rejected | Not built: same as 67 |
| 69 | Delivery confirmation | Existed: `out_for_delivery`, `ready_for_pickup`, `order_completed` |

### E. Payments and finance

| # | Email | Status |
|---|---|---|
| 70 | STK payment confirmation | Existed: `payment_received` (after the confirmed callback, never on the prompt) |
| 71 | C2B payment received | Built: `unclaimed_payments_digest` (staff, daily); receipt once matched to a sale |
| 72 | Manual payment recorded | Covered by `debt_payment_received` |
| 73 | Unallocated payment (to staff) | Built: `unclaimed_payments_digest` |
| 74 | Payment allocated | Covered by `debt_payment_received` and `sale_receipt` |
| 75 | Allocation reversed | Not built: rare, staff-side correction |
| 76 | Payment failed | Existed: `payment_failed` (website orders) |
| 77 | Payment reversed | Not supported: Daraja reversals are not processed by ISMS |
| 78 | Payment refunded | Covered by `credit_note_sent` |
| 79 | Payment pending a long time | Not built: the Payment Prompts screen shows it |
| 80 | Expense recorded | Not built: internal; costs mail for no reader |
| 81 | Supplier payment | Built: `supplier_payment_sent` (off by default) |
| 82 | Supplier balance reminder | Not built: the business owes the supplier; a reminder to itself is in-app |
| 83 | Supplier statement | Not built: no supplier statement document exists yet |
| 84 | Financial statement | Not built: reports are in Finance; not sent by email |

### F. Purchasing and suppliers

| # | Email | Status |
|---|---|---|
| 85 | Purchase order generated | Built: `purchase_order` (PDF; off by default; "Email order" button) |
| 86 | Purchase order sent | Built: `purchase_order` |
| 87 | Purchase order amended | Covered: "Email order" sends the current version |
| 88 | Purchase order cancelled | Not built: the supplier portal shows it |
| 89 | Approval requested | Built: `purchase_approval_requested` |
| 90 | Approved | Built: `purchase_approved` |
| 91 | Rejected | Built: `purchase_rejected` (with the reason) |
| 92 | Goods received | Not built: internal; in-app |
| 93 | Supplier invoice recorded | Not built: internal; in-app |
| 94 | Supplier invoice due | Not built: bills screen shows what's due |
| 95 | Supplier payment completed | Built: `supplier_payment_sent` |
| 96 | Supplier credit or debit note | Not supported |

### G. Stock

| # | Email | Status |
|---|---|---|
| 97 | Low stock | Built: `low_stock_digest` (one a day per business) |
| 98 | Out of stock | Covered by `low_stock_digest` |
| 99 | Replenishment reminder | Covered by `low_stock_digest` |
| 100 | Stock adjustment | Not built: in-app notifications; the brief says no email per movement |
| 101 | Transfer completed | Not built: in-app notifications |
| 102 | Transfer approval requested | Not built: in-app (Buying > Approvals) |
| 103 | Transfer rejected | Not built: in-app |
| 104 | Batch expiry approaching | Not supported: no batch expiry dates |
| 105 | Batch expired | Not supported |
| 106 | Stocktake completed | Not supported: no stocktake workflow |
| 107 | Stock discrepancy | Not built: in-app |
| 108 | Stock report | Not built: Stock report screen |

### H. Workforce

| # | Email | Status |
|---|---|---|
| 109 | Employee invitation | Built: `invitation` |
| 110 | Employee account activated | Built: `account_created`, `member_joined` |
| 111 | Role changed | Built: `role_changed` |
| 112 | Account deactivated | Built: `member_removed` |
| 113 | Access revoked | Built: `member_removed` |
| 114 | Shift assignment | Not supported: no shift scheduling |
| 115 | Attendance exception | Not built: clock-in has in-app "Still working?" |
| 116 | Leave submitted | Not supported: no leave |
| 117 | Leave approved | Not supported |
| 118 | Leave rejected | Not supported |
| 119 | Payslip | Not supported: no payroll |

### I. Customers and marketing

| # | Email | Status |
|---|---|---|
| 120 | Customer welcome | Existed: `welcome` (website sign-up) |
| 121 | Loyalty account created | Covered by `welcome` |
| 122 | Points earned | Not built: shown on every receipt; an email per sale costs too much |
| 123 | Points redeemed | Not built: same reason |
| 124 | Reward available | Not built |
| 125 | Birthday | Not supported: birthdays aren't stored |
| 126 | Milestone | Not built |
| 127 | Abandoned cart | Not built: carts aren't tied to a known email before checkout |
| 128 | Promotional campaign | Existed: `promotion` (consent, unsubscribe link, cap) |
| 129 | New product | Covered by `promotion` |
| 130 | Special offer | Covered by `promotion` |
| 131 | Feedback request | Existed: `review_request` |
| 132 | Review request | Existed: `review_request` |
| 133 | Inactive customer | Covered by `customer_message` (Customers > Message by groups) |
| 134 | Loyalty programme update | Covered by `customer_message` |

### J. Operations

| # | Email | Status |
|---|---|---|
| 135 | Maintenance notice | Covered by `customer_message`/Console messages; not automatic |
| 136 | Service disruption | Telegram (health check, UptimeRobot) |
| 137 | Service restored | Telegram |
| 138 | Backup completed | Telegram |
| 139 | Backup failed | Telegram |
| 140 | Integration failure | Telegram (watchdog) |
| 141 | Daraja callback failure | Telegram (watchdog, callback inbox) |
| 142 | Email delivery failures | Telegram (watchdog counts failed, bounced and stuck emails); Email > Logs |
| 143 | Security incident | Telegram |
| 144 | Suspicious activity | Built for users: `new_device_login`; platform: Telegram |
| 145 | Audit/admin action | Not built: Console > Activity and the audit log |

## Tests

Inbox: `supabase/tests/email/email_inbox_test.sh` (71 checks: routing, threading, roles, unread, replies, spam, files, flood), `supabase/tests/functions/email_inbound_test.ts`, and two inbox cases in `email_render_test.ts`.

- `bash supabase/tests/email/email_system_test.sh`: 55 database checks, including invitations, documents, isolation, consent, templates, retries, provider events and digests.
- `cd supabase/functions && deno test -A ../tests/functions/email_render_test.ts ../tests/functions/customer_emails_test.ts`: rendering, variables and PDFs.
- `npm test`, `npm run lint`: the app.

## Editors, drafts and roles (2026-12-10)

- **Template drafts.** The template editor saves what is typed into `email_template_drafts` after a short pause (`email_admin_save_template_draft`); nothing that is sent changes. **Use these words** (`email_admin_save_template`) makes new emails use it and clears the draft (trigger on `email_template_overrides`). Restore default clears it too.
- **Who gets it / who reads it** use one component, `src/components/shared/RoleCheckboxes.tsx`, fed by the app's roles (`getDynamicRoles`), so the lists cannot drift from the Roles screen.
- Shared editor pieces: `useAutoDraft` and `DraftStatus` (save as you type, show the state), `PreviewSwitcher` (side by side on wide screens, one floating button to flip between editor and preview on phones). Used by the email template editor, the campaign editor (drafts only: a live or scheduled campaign still needs Save changes) and the Website Brand and Design screens; the Website screens' Save to draft now also runs by itself 1.5 s after typing stops.
