# Edge function reference (generated)

Generated from `supabase/config.toml`, each function's opening comment and the cron jobs in
`supabase/migrations/`. Do not edit by hand.

**JWT check** means Supabase checks the caller's signed-in session before the function runs.
Functions marked *no* are called by outside services (payment providers, email and phone
gateways, the scheduler) or by signed-out shoppers. Each of those checks its own secret or token.

| Function | JWT check | Purpose |
|---|---|---|
| `accept-alert` | yes | Accepts a ringing alert for the signed-in person, then stops it ringing on every other device it went to. |
| `ai-config` | no | Settings → AI for one business. |
| `airtel-callback` | no | Airtel calls this when a payment prompt finishes. |
| `airtel-payments` | yes | Airtel Money for the shop. |
| `alarm-sync` | no | Copies a reminder to its person's phones, so each phone can ring it as its own alarm, even offline. |
| `area-advisor` | no | The AI helper on two screens: area "rewards": Promotions & Points (points, promotion codes, referrals) area "money":   Payments & Expenses (money in by method, voids, expenses, petty cash) Every figure is read here with the signed-in person's own access (RLS), added up in code and sent back as a scorecard. |
| `auth-otp` | no | Server-only OTP lifecycle for email verification and password recovery. |
| `bi-analyze` | no | Business advice for the Home screen. |
| `canva-connect` | no | Canva Connect (official REST API, https://www.canva.dev/docs/connect/) for the Marketing Creative Studio. |
| `card-payments` | yes | Card payments through Paystack. |
| `card-webhook` | no | Paystack calls this when a payment finishes: a card, a payment link, or an M-Pesa or Airtel prompt sent through Paystack. |
| `chat` | no | AI Chat Assistant — fully aware of catalog, inventory, customers, and staff. |
| `complaints` | no | Customer feedback insights: one AI summary of a business's open feedback (Feedback screen, "Insights"). |
| `customer-assistant` | no | Public shop assistant. |
| `customer-checkout` | yes | Starts a payment prompt for a signed-in customer's own order: M-Pesa (STK push) or Airtel Money (USSD push), with the shop's own Daraja or Airtel keys, or through its Paystack account when it has none (mpesa-payments/paystackPrompt.ts). |
| `email-admin` | yes | The Email screens' preview and test email. |
| `email-drain` | no | Sends the emails waiting in email_outbox (20261218003, 20261223001). |
| `email-unsubscribe` | no | The "Unsubscribe from offers" link in advert emails (and mail apps' one-click unsubscribe). |
| `email-webhook` | no | Resend's delivery reports: delivered, delayed, bounced, marked as spam, opened, clicked; mail received for the inbox (email.received, inbound.ts); and sending-domain changes (domain.updated, domain.deleted: a business's own domain verified or stopped working, 20261226001). |
| `export-company` | no | Builds full company exports (20261231027). |
| `kra-etims` | no | Reports sales and refunds to KRA eTIMS through a KRA-approved provider, for shops with the "KRA eTIMS automatic" add-on (module kra_auto, 20261231062). |
| `kra-month-file` | no | The monthly KRA file (Finance > KRA). |
| `mpesa-payments` | yes | Staff side of M-Pesa (Daraja). |
| `mpesa-webhook` | no | Receives Safaricom's STK callback, for online orders and for prompts sent from the app. |
| `ops-alert` | no | Tells the developer when something goes wrong, in Telegram (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID). |
| `payment-sweep` | no | Called every 2 minutes by run_payment_sweep (pg_cron, 20261212008). |
| `platform-pay` | yes | A company owner pays the platform (subscription, add-on, maintenance) through OUR Paystack account. |
| `platform-webhook` | no | Paystack calls this when a payment to the PLATFORM finishes (subscription, add-on, maintenance). |
| `send-email` | no | Emails that must go straight away, not through the queue: * verification_code / password_reset: from auth-otp only (service key). |
| `send-fcm` | no | (no description in the source) |
| `shop-auth` | yes | Per-company shopper logins (Part C). |
| `staff-auth` | no | Sign in and sign up with Google in the staff app (web, Android, desktop). |
| `sync` | yes | Transaction Sync — replaces GET + POST /api/sync from local server.ts Pushes offline transactions from the app into Supabase's offline_sync_queue table (or retrieves previously synced records) so they survive app restarts and device switches. |
| `till-callback` | no | Receives payments customers send straight to the till (Daraja C2B). |
| `ussd` | no | Dial-code ordering for customers without a smartphone or internet, through Africa's Talking. |
| `website-domain` | yes | A shop's own web addresses (module own_domain, 20261204004; several per shop since 20261226001), through Cloudflare for SaaS, plus its email sending domain (Resend) and the launch checks. |

## Scheduled jobs (pg_cron)

| Job | Schedule (cron) |
|---|---|
| `auto-clock-out` | `* * * * *` |
| `branch-names-refresh` | `10 0 * * *` |
| `buying-nightly` | `15 4 * * *` |
| `cart-reminders` | `*/15 * * * *` |
| `customer-portal-daily` | `0 2 * * *` |
| `data-exports` | `*/5 * * * *` |
| `data-retention` | `30 0 * * *` |
| `email-broadcasts` | `* * * * *` |
| `email-drain` | `* * * * *` |
| `email-schedules` | `5 * * * *` |
| `escalate-unaccepted-alerts` | `* * * * *` |
| `expire-order-holds` | `* * * * *` |
| `expire-promotion-holds` | `*/5 * * * *` |
| `guest-login-cleanup` | `50 2 * * *` |
| `kra-drain` | `* * * * *` |
| `maintenance-jobs` | `* * * * *` |
| `marketing-jobs` | `*/5 * * * *` |
| `ops-watchdog` | `*/10 * * * *` |
| `payment-sweep` | `*/2 * * * *` |
| `paystack-payouts` | `30 4 * * *` |
| `platform-payment-reminders` | `*/15 * * * *` |
| `platform-pending-actions` | `* * * * *` |
| `process-schedule-reminders` | `* * * * *` |
| `prune-cron-history` | `40 0 * * *` |
| `prune-stale-device-tokens` | `17 3 * * *` |
| `purge-deleted-companies` | `40 2 * * *` |
| `purge-security-data` | `20 0 * * *` |
| `referral-and-promotion-jobs` | `*/10 * * * *` |
| `ring-regular-orders` | `*/10 * * * *` |
| `run-due-backups` | `5 * * * *` |
| `subscription-renewals` | `0 5 * * *` |
| `support-cleanup` | `*/10 * * * *` |
| `unpaid-company-cleanup` | `50 2 * * *` |
| `unverified-signup-cleanup` | `40 2 * * *` |
| `website-domain-recheck` | `20 3 * * *` |
| `website-visit-history-cleanup` | `40 3 * * *` |
