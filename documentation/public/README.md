# Denso POS (ISMS): Integrated Shop Management System

One system to run a shop, a dairy, a bakery or a small producer: selling at the till, customers and
their debts, mobile money, stock, buying from suppliers, deliveries, staff, the books, and an online
store. The money screens and the accounts read the same records, so they agree.

Built by **Codensons**. Latest release: **v1.15.0**. Commercial software (see [Licence](#licence)).

| | |
|---|---|
| Apps | Windows, Linux, Android, web (product name "Denso POS") |
| Customer website | Included. Each company gets its own storefront |
| Built for | Small and medium retail and food businesses with one or several branches |
| Market focus | Kenya first. Businesses choose Kenya, Uganda or Tanzania at set-up; the payment and tax integrations are Kenyan (M-Pesa, Airtel Money, KRA eTIMS). See [Where does it work today](05-faq.md#where-does-it-work-today) |
| Language | English only |

## Read this pack

| Document | Read it if you are |
|---|---|
| [01 Product overview](01-product-overview.md) | A business owner or client deciding whether this fits |
| [02 Features](02-features.md) | Comparing it with what you use now |
| [03 Architecture](03-architecture.md) | A developer or technical reviewer |
| [04 Security and data integrity](04-security-and-data-integrity.md) | Asking whether you can trust it with money and customer data |
| [05 FAQ](05-faq.md) | Anyone with a quick question |
| [06 User guide](06-user-guide.md) | Staff using the screens |
| [07 Connect your own web address](07-own-domain-guide.md) | An owner putting the shop website on their own domain |

Each document is in this folder as Markdown and as PDF (`pdf/`).

## What makes it different

1. **Every money movement is a record.** Sales, refunds, debt payments, wallet top-ups, supplier
   payments, rider pay, petty cash and expenses each leave a row.
2. **The books and the screens agree.** One function posts each record to a balanced double-entry
   journal, and the same record moves the account balance and feeds the reports.
3. **Permissions are enforced by the database,** not only hidden in the interface.
4. **Sales are not deleted.** They are voided or refunded. The audit trail cannot be edited.
5. **Sales survive a dropped connection.** Offline sales are queued and sent later, and a unique
   reference stops the server counting one twice.
6. **Several companies, one platform.** Each company's data is separated by row-level security.

## Technology at a glance

Taken from `package.json`, `supabase/config.toml` and the project folders.

| Part | Technology |
|---|---|
| Staff app | React 19, TypeScript 5.8 (strict), Vite 6, Tailwind CSS 4, Zustand 5 |
| Desktop | Tauri 2: Windows and Linux installers |
| Android | Capacitor 8 |
| Customer website | React, prerendered for search engines |
| Backend | Supabase: PostgreSQL 17 with row-level security, Deno edge functions, `pg_cron` jobs |
| Hosting | Cloudflare Workers, with a rollback workflow |
| Payments and tax | M-Pesa (Daraja), Airtel Money, Paystack cards, KRA eTIMS |

## How this pack was checked

Every statement was checked against the source code on 2026-12-07 (branch `platform-pages-get-found`,
four commits after the v1.15.0 tag). Where a statement could not be proven from code, it is
listed here and not stated as fact.

| Area | Checked against |
|---|---|
| Screens and who can open them | `src/utils/screens.ts` |
| Payment methods, delivery modes | `src/types.ts`, `src/features/POSView.tsx` |
| Offline queue | `src/services/offline/salesOutbox.ts` |
| Receipt printing and QR | `src/services/printer/PrinterService.ts`, `src/services/receipt/` |
| Sign-in, sign-out, passwords | `supabase/config.toml`, `supabase/functions/shop-auth`, `check_request_session` in the migrations |
| Retention, audit, customer erase | `run_data_retention`, `fn_audit_logs_append_only`, `erase_customer` in the migrations |
| Plans, modules, trial | Plan and module seed in `supabase/migrations/20261121001_shop_features.sql` |
| Edge functions, tests | `supabase/functions/` (33 functions), `supabase/tests/` |
| Platform console | `src/features/PlatformConsoleView.tsx` |

**Cannot be proven from code, so not claimed:**

- Whether a given release is live right now, or which migrations are applied to the live database.
- That M-Pesa, Airtel Money, Paystack and KRA eTIMS work end to end against the providers' live
  services. The code exists. Each deployment must be confirmed with the provider.
- That backups are running and restore drills have passed today. The tooling and workflows exist.
- Plan prices. They are set in the database and are not in this pack.

**In the code but not in release v1.15.0** (committed afterwards, or still uncommitted): add-on
percentage pricing on any paid plan, and platform charges paid by M-Pesa or card to the platform
with a platform ledger and admin approval. They are marked where they appear.

## Licence

Commercial. The installers can be downloaded freely, but using the software needs a paid licence.
The software and its source may not be copied or redistributed. See the product's `LICENSE` file.

## Contact

Codensons: codensons@gmail.com
