# Compose email: to workers, and to company owners

Date: 2026-12-13. Design approved by the owner in chat on 2026-12-13 (blocks editor, full version).

## Why

Owners and admins need to tell their workers things (meetings, policy, rota changes). The platform
admin needs to tell company owners things (new features, prices, renewals). Today the app sends only
automatic emails and inbox replies.

## Goals

- **Compose screen** in Email (workers) and in Console > Email (company owners), one shared screen.
- **Blocks in the brand:** heading, text (with `**bold**`), picture, button, notice; add, remove, reorder.
- **Choose people.** Workers: everyone, by role, by name. Owners: everyone, by plan, by status
  (trial, active, ending within 7 days, suspended), by company.
- **Values** put in with a tap:
  - workers: `first_name last_name full_name role branch company phone sender_name`
  - owners: `first_name last_name full_name company plan renewal_date amount_due days_left`
- **Preview** on desktop and phone with a real chosen person's values; "Send me a test" to oneself only.
- **Drafts** save by themselves. A finished email can be kept as a template and reused.
- **Send now or later.** A scheduled email can be cancelled until it goes.
- **Before sending:** how many people get it, who has no email address, who lacks a value the email uses.
- **Sent list:** per person waiting, delivered, opened, bounced or not sent, with the reason.
- Each person gets their own email. Replies land in the app's Inbox (Team mailbox; Support for the platform).

## Non-goals

Customers (they have Communication and Marketing), attachments, AI writing, SMS, repeating emails,
free fonts and colours.

## Rules

- **Who sends.** New permission `email.send_workers`: Owner and Admin have it; other roles can be given it
  on the Roles screen. Only platform admins email owners. The database checks both on every call.
- **Who receives.** Workers: active members of the open branch, never Support or Supplier logins. Owners: one
  email per company, to `tenants.owner_user_id`. Archived and deleted companies are left out.
- **Missing value.** Somebody who lacks a value the email uses is left out and named before sending;
  an email never goes with a blank or a raw `{{...}}`.
- **Content is data, not HTML.** The server builds the email from blocks and escapes every value. Links and
  pictures must be https. At most 30 blocks, 3000 characters of text each, subject 150.
- **Opt-out.** Worker emails are always sent (work notices). Company owners can turn platform news off in
  Profile > My emails (builder's call: it also covers news that reads like an advert).
- **Daily limit.** The code assumes 100 emails a day (Resend's free plan). Broadcasts use at most
  `platform_settings.email_broadcast_daily_cap` (80) a day across the platform; the rest go on the next days, and the
  sender is told so before sending. NULL means no limit (for a paid plan or Amazon SES).
- No money moves, so there is no books entry. `amount_due` reads `fn_next_bill`, shown as `KSh 1,250.00`.

## Approaches

1. **Blocks through the existing outbox (chosen by the owner).** The new screen writes blocks; `fn_email_queue`, `email-drain`
   and `email-webhook` send and track them as they do every other email. Little new to run, looks right everywhere.
2. **Free editor like Gmail.** More freedom, but HTML has to be cleaned and often breaks in Outlook. Not chosen.
3. **Resend's own broadcast tool.** Would put workers' and owners' addresses in a second system and tie the app to
   Resend, while the `ses-email` branch moves it to Amazon SES. Ruled out.

## Left to the builder

Spacing, icons, empty-state wording, and the split into components, using the app's shared components.
