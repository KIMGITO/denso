# Denso POS Documentation (current)

Release v1.26.0 (Denso POS) · Updated 2026-12-30 from the source code in this repository.

Name: the app is called **Denso POS** from 2026-12-29 (owner's decision, so it is not mixed up with
the car-parts maker). The new name, logo words and app label are in the code but not yet in a
release: v1.26.0 and older installs still show "Denso". Web addresses (denso.co.ke) do not change.

This set replaces the earlier PDF and Word set in `documentation/final/`, which is out of date and
kept only for reference. The Markdown files here are the master copies. Nothing in this set depends
on a PDF.

## The documents

| ID | File | Who it is for |
|---|---|---|
| GS | [01-getting-started.md](01-getting-started.md) | Anyone starting from nothing: installing, signing in, setting up a company and its first branch |
| UG | [02-user-guide.md](02-user-guide.md) | Staff: owners, managers, cashiers, riders, suppliers. Every screen, what it is for and how the money moves |
| AG | [03-administration-guide.md](03-administration-guide.md) | Business administrators: roles, branches, payment methods, website, email, backups, day-end checks |
| TD | [04-technical-documentation.md](04-technical-documentation.md) | Developers: architecture, data, money model, security, releases, operations |
| GL | [05-glossary.md](05-glossary.md) | Every term the app and these documents use |
| FG | [guides/promotions-and-points.md](guides/promotions-and-points.md) | Owners and managers: every tab, box and figure on Promotions & Points and what it changes. Styled PDF built by `python3 documentation/tools/build_guide_pdf.py` |

## Generated reference (always current)

These tables are produced from the code by [documentation/tools/generate_reference.py](../tools/generate_reference.py).
Do not edit them by hand. Re-run the script after changing the source they come from.

| File | Source |
|---|---|
| [generated/permissions.md](generated/permissions.md) | `src/utils/permissions.ts`: every permission code, what it allows, and which roles hold it by default |
| [generated/screens.md](generated/screens.md) | `src/utils/screens.ts`: every screen, its group, who can open it, and its plan module |
| [generated/edge-functions.md](generated/edge-functions.md) | `supabase/config.toml`, function headers and `cron.schedule` calls: every server function and scheduled job |

Run: `python3 documentation/tools/generate_reference.py`

## How this set was checked

| Area | Checked against | Status |
|---|---|---|
| Roles and permissions | `permissions.ts` (role defaults, every code) | Verified from code |
| Screens and groups | `screens.ts` | Verified from code |
| Plans and modules | Plan seed in `supabase/migrations/20261121001_shop_features.sql` | Verified from the seed; later migrations may have changed prices or limits. Check the `plans` table on the live database before quoting a price. |
| Payment methods | `src/types.ts` (`MoneyMethod`, `PaymentMethod`) | Verified from code |
| Delivery modes at the till | `src/features/POSView.tsx` | Verified from code |
| Server functions, JWT setting, scheduled jobs | `supabase/config.toml`, migrations | Verified from code (generated) |
| Release and deploy path | `scripts/ship.sh`, `scripts/promote.sh`, `docs/RELEASE_PIPELINE.md` | Verified from code |
| Step-by-step screen behaviour in the User Guide | Screen names, descriptions and permissions | Partly verified. Each screen's steps still need a run-through on Denso POS Test; the guide says where the detail is still to be confirmed. |
| Screenshots | none | Removed. The old screenshots show earlier screens. New ones are to be taken on Denso POS Test and added. |

## Not yet written or verified

These are the gaps this set does not close. They are listed here so nobody mistakes the set for
complete.

1. Step-by-step detail for every screen. The User Guide gives each screen's purpose and access
   rules; the walk-through steps for POS, Payments and Accounting need a run on Denso POS Test.
2. Screenshots for all screens (to retake on Denso POS Test).
3. The database schema reference, column by column. The table list is in the Technical
   Documentation; column detail should be generated from the live schema
   (`npx supabase db dump`) when it is next needed.
4. Customer website for shoppers. The User Guide summarises it in Part XI; a full walk-through of the storefront and checkout is not written.
5. Legal text: [TERMS.md](../../TERMS.md), [PRIVACY.md](../../PRIVACY.md) and [LICENSE](../../LICENSE) are the authority. These documents do not restate them.

## PDF copies

The Markdown files are the masters. PDFs are built from them into [pdf/](pdf/) (one per document, plus
the three generated tables) with:

```bash
python3 documentation/tools/build_current_pdf.py
```

Needs Python 3 with `markdown`, and Google Chrome. Rebuild the PDFs after every edit to a Markdown file.
Links between documents stay as links in the PDF, but they point at the `.md` files.

## Maintaining this set

- The four guides and the glossary are edited by hand. Update the version line at the top of each
  when a release changes the behaviour it describes.
- Every claim that comes from the code should name the file it came from, so a reviewer can check it.
- Do not add screenshots without dating them and naming the version they show.
- Money and number rules quoted here are the owner's rules in [CLAUDE.md](../../CLAUDE.md). If they
  change, change CLAUDE.md first.

Document owner: Dennis Kimanthi Gitonga, Codensons (kimanthidennis02@gmail.com; company: codensons@gmail.com).
