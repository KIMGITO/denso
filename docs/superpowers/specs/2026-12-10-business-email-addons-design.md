# Business email add-ons: design (2026-12-10)

Status: draft for owner approval. Nothing built.

## Intent and why
A business wants a real address it can print on its website and cards, and to receive and answer that mail in the app without setting up a mail host. Two paid add-ons, bought on any paid plan:

1. **Business email on denso.co.ke** (working name): `kaykays@denso.co.ke`.
2. **Business email on your own domain** (working name): `support@kaykays.co.ke`.

## Goals
- A business picks one handle and gets that address. Optional mailboxes sit under it (`orders.kaykays@denso.co.ke`), routed to roles using the existing mailbox access (`fn_email_mailbox_access`).
- With add-on 2, mail to any mailbox on their verified domain (`support@`, `orders@`) lands in the same inbox.
- Replies go out as the address the customer wrote to.
- Works on test and live with separate Resend accounts, webhooks and domains (`docs/ENVIRONMENTS.md`).
- Customers never see the random number.

## Non-goals
- No IMAP, POP or Gmail login. Staff read and reply in the app; an optional forward to their own mailbox is a later item.
- No per-address pricing. One price per add-on.
- No several free-named addresses per handle.

## Anti-goals (failure even if it works)
- Mail dropped silently. Anything that cannot be filed goes to `email_inbox_unfiled` with the reason (exists since 20261231025).
- A business breaking its existing company mail by changing MX without warning.
- A handle that impersonates the platform (support, admin, info, welcome, postmaster, billing).

## Decisions (owner)
- Add-on 2 is **layered**: it requires the existing `own_domain` add-on (web address and sending) and adds receiving.
- Add-on 1 gives **one handle, many mailboxes**.
- Routing is **approach A, lookup tables**.

## Approaches considered
- **A. Lookup tables (chosen).** A handle table for denso.co.ke, a verified-domain table for own domains. Both feed the existing receive function. Existing threads and random-key Reply-To keep working.
- **B. Replace the random key with the handle.** Fewer fields, but old reply threads break and own domains still need a table.
- **C. Sub-domain per business.** No clashes, but not the short address requested.

## Design
**Data**
- `business_email_handles(business_id, handle unique, active, created_at)`: lower-case, 3 to 30 characters of letters, digits and hyphen, reserved words refused, one per business. The old handle forwards for 60 days after a change (my call; the builder confirms the period).
- `business_email_domains`: records the business's own receiving domain: domain, Resend id, MX status, `receiving_verified_at`. Domain sending data stays where `own_domain` keeps it today.

**Receiving**
- The wrapper `fn_email_inbox_receive` first tries the random-key route. If that does not match, it looks up the domain part: the platform domain means the local part is `<mailbox>.<handle>` or `<handle>`; a known own domain means the local part is the mailbox. Unknown names go to `email_inbox_unfiled`.
- Mailbox names stay in the two lists that already exist (`email_mailboxes` in SQL, `INBOX_MAILBOXES` in `shared/mailer.ts`).

**Sending**
- Replies use From `<Business> <handle@denso.co.ke>` for add-on 1, and the own-domain address for add-on 2 once Resend reports the domain verified. Until then they send from the platform address with the business's name, as branded email does today.

**Gating and pricing**
- Two new add-ons with their own permissions (follow `20261231021`), priced as a percentage of the plan (`20261231011`). Add-on 2 needs `own_domain`.
- Each own domain uses one Resend domain slot (10 on Pro, 1,000 on Scale). The price must cover that; check before setting it.

**Screens**
- Website → Email: handle box with live availability, mailbox list, and the visible address to copy. For add-on 2, a receiving card next to `EmailDomainCard`: the MX record, the status (waiting, receiving, failing), and a warning before changing MX when the domain already receives mail somewhere else, with the sub-domain option offered.
- All pickers use `SearchableDropdown`, `Input`, `Switch` (component rule).

**Money and books**
- No money moves except the add-on's price, which uses the existing platform payment record.

## Constraints
- Live receiving is not set up (MX, `email.received` webhook, secret); owner steps in `docs/TO_FINISH.md`.
- Permissions enforced in the database and edge functions (CLAUDE.md permission rule).
- Docs, generated tables and PDFs updated in the same change (documentation rule).
- Test DB check: a mail to each address form is filed in the right business and mailbox; unknown ones land in unfiled.

## Left to the builder
- Exact reserved-word list, handle length, the forward period, add-on names and prices.
- How to verify own-domain receiving with Resend (API or DNS lookup).
- A "To finish" list covering migration push, function deploys, the Resend receiving setup on live, and a real test mail to each address form.
