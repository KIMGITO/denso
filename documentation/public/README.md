# Denso (ISMS): Integrated Shop Management System

One system to run a shop, a dairy, a bakery or a small producer: selling at the till, customers and
their debts, mobile money, stock, buying from suppliers, deliveries, staff, the books, and an online
store. The money screens and the accounts always agree, because they read the same records.

Built by **Codensons**. Version 1.15.0. Commercial software (see [Licence](#licence)).

| | |
|---|---|
| Apps | Windows, Linux, Android, web |
| Customer website | Included. Each company gets its own storefront |
| Built for | Small and medium retail and food businesses with one or several branches |
| Market focus | Kenya first: Kenyan shillings, M-Pesa, Airtel Money, KRA eTIMS. See [Where it works today](05-faq.md#where-does-it-work-today) |
| Language | English |

## Read this pack

| Document | Read it if you are |
|---|---|
| [01 Product overview](01-product-overview.md) | A business owner or client deciding whether this fits |
| [02 Features](02-features.md) | Comparing it with what you use now |
| [03 Architecture](03-architecture.md) | A developer or technical reviewer |
| [04 Security and data integrity](04-security-and-data-integrity.md) | Asking "can I trust it with my money and my customers' data?" |
| [05 FAQ](05-faq.md) | Anyone with a quick question |

## What makes it different

1. **Every money movement is a record.** Sales, refunds, debt payments, wallet top-ups, supplier
   payments, rider pay, petty cash, expenses and wages each leave a row. Nothing is paid "outside"
   the system.
2. **The books and the screens agree.** The same record moves the account balance, posts a balanced
   double-entry journal, and feeds Home, Finance and shift reports. There is no second source that can drift.
3. **Permissions are enforced by the database,** not only hidden in the interface.
4. **Records are kept.** Sales are voided or refunded, never deleted. The audit trail cannot be edited.
5. **Works when the connection drops.** Sales made offline are queued and sent when the network
   returns, without double-counting.
6. **Several companies, one platform.** Each company is isolated from every other.

## Technology at a glance

| Part | Technology |
|---|---|
| Staff app | React 19, TypeScript (strict), Vite, Tailwind CSS 4, Zustand |
| Desktop | Tauri 2 (Windows `.msi`/`.exe`, Linux `.deb`/`.AppImage`) |
| Android | Capacitor 8 |
| Customer website | React, prerendered for search engines |
| Backend | Supabase: PostgreSQL 17 with row-level security, Deno edge functions, scheduled jobs |
| Hosting | Cloudflare Workers with blue-green deploys |
| Payments and tax | M-Pesa (Daraja), Airtel Money, Paystack cards, KRA eTIMS |

## Status, stated plainly

This pack describes what the code does. Some integrations depend on credentials and approvals from
third parties, so each one is marked in [02 Features](02-features.md#integrations-and-their-status)
as built, or built and awaiting confirmation against the provider's live or sandbox service.
Nothing here is a promise of a feature that is not in the code.

## Licence

Commercial. The installers can be downloaded freely, but using the software needs a paid licence.
The software and its source may not be copied or redistributed. This documentation pack may be
shared in full and unmodified to describe the product.

## Contact

Codensons: codensons@gmail.com
