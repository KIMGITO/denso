# AWS SES as the only email provider (replace Resend)

Status: PLAN, nothing built. Branch `ses-email`, worktree `../ISMS-ses` (kept apart from the
main work). Prices and AWS limits below are from memory and must be checked on AWS's pages.
Drafted 2026-12-12.

## What Resend does for us today (from the code)

| # | Job | Where |
|---|-----|-------|
| 1 | Send mail (attachments, reply-to, headers, idempotency key) | supabase/functions/shared/mailer.ts |
| 2 | Add / verify / delete a business's own sending domain, show DNS records | supabase/functions/website-domain/resend.ts |
| 3 | Push "domain verified / failed / deleted" | email-webhook/index.ts (domain.*) |
| 4 | Delivery reports: delivered, delayed, bounced, spam, opened, clicked; signed webhook | email-webhook/index.ts |
| 5 | Receive mail (MX, parsed body, headers, attachment download) | email-webhook/inbound.ts, website-domain/receiving.ts |
| 6 | Auth emails (sign-up, reset) through SMTP | scripts/set-auth-smtp.sh |
| 7 | Free-plan pacing (100/day, 2 requests/s) | email-drain/index.ts |
| 8 | UI wording and DB columns that say Resend | EmailDomainCard, MailboxesScreen, business_email_domains.resend_id |

## What SES can do, and how

| Job | SES | Verdict |
|-----|-----|---------|
| 1 Send | SESv2 SendEmail (HTML, text, attachments, reply-to, headers; raw MIME as fallback), signed requests | CAN |
| 1 Idempotency key | None. Our outbox claims each row before sending; a crash between send and record could duplicate once | CANNOT, covered by outbox |
| 2 Own domain | CreateEmailIdentity with Easy DKIM (3 CNAME), custom MAIL FROM (MX + TXT), SPF/DMARC text we show; Get / Delete identity | CAN |
| 2 "Verify now" button | No verify call; SES checks DNS by itself. We poll GetEmailIdentity on demand and nightly | CAN, by polling |
| 3 Domain pushed events | No webhook for identity status | CANNOT, poll instead |
| 4 Delivery reports | Configuration set -> SNS -> our email-webhook (signature checked, subscription confirmed). Send, Delivery, DeliveryDelay, Bounce, Complaint, Open, Click | CAN |
| 4 Open/click | Needs tracking turned on per configuration set (rewrites links) | CAN |
| 5 Receive mail | MX to SES inbound (eu-west-1), receipt rule: raw mail to S3 + SNS notice; our function reads the file and parses it (MIME parser). Attachments come from the same file | CAN, we build the parser |
| 5 Receiving check | Existing DNS-over-HTTPS MX check, comparing to the SES inbound host | CAN |
| 6 Auth SMTP | SES SMTP endpoint with credentials derived from an IAM key | CAN |
| 7 Pacing | SES limits are account-based (per second, per day); start low after sandbox and rise with good bounce rates | CAN, new constants |
| Per-business protection | One configuration set per business; pause only that business if its bounce rate is bad | CAN |
| Resend dashboard (logs, one-click DNS) | AWS console only; our own email log screen stays | CANNOT |

Account rules to plan for: leave the SES sandbox (AWS approval), keep bounces under about 5%
and complaints under about 0.1%, set a billing alarm and a daily send cap, one active receipt
rule set per region (limits on recipients are far above our size).

## Build order (all on test project first)

1. Provider interface: send, domain add/check/remove, inbound read. Resend and SES behind one switch (`EMAIL_PROVIDER`).
2. SES sender (mailer) and SES SMTP for auth mail.
3. Domain functions on SES + DNS records shown in the app (wording says "email provider", not a brand).
4. SNS webhook: confirm subscription, verify AWS signature, map events to fn_email_provider_event.
5. Inbound: receipt rule, S3 read, MIME parse, attachments to the email-inbox bucket, routing unchanged.
6. Per-business configuration sets and pause.
7. Tests: extend email_system_test.sh and email_inbound_test.ts, plus real sends on test. Docs and PDFs.
8. Cutover on live, watch a week, then delete Resend code and rename `resend_id`.

Estimate: 4 to 6 working days of build; 3 to 7 calendar days of waiting for AWS and DNS.

## To finish (owner steps, in order)

1. **You:** open an AWS account (card needed); create an IAM user limited to SES, S3 and SNS; save its keys in `~/denso-secrets/shared/` and add a line to its README.txt.
2. **You:** create a billing alarm (a few dollars) in AWS Billing.
3. **You:** in SES (eu-west-1), verify the platform domain, then request production access; wait for approval.
4. Build and test on the test project (steps above).
5. **You:** add the DNS records the app shows (DKIM, MAIL FROM, MX for receiving) for the platform domain and one test business domain.
6. Real check: send a receipt, see "delivered"; reply to it, see it in the inbox; add a business domain, see it go "verified".
7. Run `bash ~/denso-secrets/save-locked-copy.sh` and keep the new archive off the computer.
8. Cutover on live, then discard Resend only when step 6 passes on live too.

## Test AWS resources (eu-west-1, account created 2026-12-12)

- S3 bucket `denso-ses-mail-279477181230` (private, raw inbound mail deleted after 30 days; SES may write)
- SNS topic `denso-ses-events` (SES may publish)
- SES configuration set `denso-default` -> SNS (send, delivery, bounce, complaint, reject, delay)
- Identity `interlockingblockbuilders.co.ke` uses that set by default
- Not yet done: SNS subscription to the webhook function, inbound receipt rule, production access request
