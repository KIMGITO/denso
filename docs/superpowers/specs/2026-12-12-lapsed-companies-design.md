# Companies that stop paying: lock, archive, delete (design)

Date: 2026-12-12. Status: APPROVED by the owner 2026-12-12. Build after `2026-12-12-subscription-renewals-design.md`.

## Intent and why
Cancelling stops automatic charges (renewals design). After that a company is locked but its data stays for
ever. We should not keep people's personal data without a reason, and the owner of the data must get fair
warning, a copy, and time to come back.

## Owner decision (2026-12-12)
Delete for good 12 months after the paid-up date. Archive at day 90.

## What exists today (checked in code)
- `fn_tenant_plan`: grace 7 days, read-only 30, then suspended. Both lengths are platform settings.
- A platform admin can delete a company: `tenants.archived_at` plus 14 days, countdown emails, then
  `fn_purge_company`. The purge keeps the company's name, its payments to us and the audit log.
- Companies created and never paid for are deleted after 7 days (`run_unpaid_company_cleanup`).
- `request_company_export` builds a ZIP of everything.

## The timeline (days after the paid-up date)
| Day | State | What works | Email |
|---|---|---|---|
| 0 to 7 | Payment overdue | Everything | existing |
| 7 to 37 | Read-only | Look, export, pay | existing |
| 37 | Locked | Pay, download the data; online store closed | "Locked. Deleted on {date} unless you pay" |
| 90 | Archived | Same as locked; out of the Console's active list and counts | "Archived, nothing lost" |
| 335, 358, 364 | Archived | Same | "Will be deleted on {date}", with pay and download |
| 365 | Deleted for good | Sign-in only if the person belongs elsewhere | "Deleted" |

Dates shift if the grace or read-only settings change; locked is always when those end.

## Rules
- **Only companies on a monthly or yearly plan that have paid at least once.** Free, one-time and agreed-manual
  plans, companies suspended by an admin, and trials are never touched. (Trials follow the owner's rule of
  2026-12-11: never deleted for not paying.)
- **Not using the app is not a reason.** Paid time is never cut short.
- **Paying brings everything back** at any point before deletion: the payment clears the archive at once and the
  plan starts from the payment date, as late payments do today.
- **No deletion while money is in flight:** an open Paystack attempt or an unapproved payment stops that night.
- **Notice is required.** Deletion needs the 30-day email to have been queued at least 30 days before. If it was
  missed, the date moves; it never deletes silently.
- **First run:** companies already past a date start with the 30-day notice. Nobody is deleted on release night.
- A platform admin can **hold** a company (reason required), for example in a dispute. A hold stops deletion only.
- The owner can **delete earlier** by asking us; that uses the existing admin delete and its 14 days.

## Approaches
- **A. A separate "archived for not paying" date and a nightly job that ends in the existing purge (chosen,
  Claude's call).** `tenants.lapsed_archived_at`, `lapsed_notice_at`, `lapsed_hold_at`, `lapsed_hold_reason`.
- **B. Reuse `archived_at`.** It means "being deleted in 14 days", blocks the owner from paying and sends deletion
  emails. Wrong meaning for nine months of waiting. Rejected.
- **C. Move old companies into a file and delete the rows at day 90.** Saves little space, and coming back would
  need a restore by hand. Rejected.

## Parts
- Nightly `run_lapsed_companies()` before `run_company_purges`; each company in its own try block, logged with
  `fn_platform_log`. Delete sets the archive fields with reason "Not paid for 12 months" and calls
  `fn_purge_company`.
- Length is a platform setting, `lapsed_delete_days` (default 365, not below 180).
- The last notice includes a link that asks the owner to sign in and download. No file is attached: it holds
  customers' personal data.
- A locked owner can always reach the pay and download screens, and nothing else.
- Cancel sheet and cancel email add: "We keep your data until {date}, then delete it."
- Console: an Archived filter, the delete date on the company page, Hold and Release.
- Backups keep a deleted company until they expire; the privacy text must say for how long.

## Legal points (for a lawyer, not settled here)
- The Data Protection Act (s.39) allows keeping personal data only as long as reasonably needed.
- The Tax Procedures Act (s.23) makes each business keep its tax records for 5 years. That is the business's
  duty, so the emails say "download your records, you must keep them for 5 years".
- The Terms and privacy notice must state the 12 months **before** the first deletion.

## Tests
Each day boundary; paid during each state; hold; missed notice; first run; trial, free and admin-suspended
companies untouched; store closed when locked; export works when locked; purge keeps our payment records.

## Documents
Terms and privacy text in the app and website; `documentation/current/02`, `03`, `04`; `documentation/public/05`,
`06`; PDFs; To finish entry.
