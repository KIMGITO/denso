# Security and data integrity

Version 1.15.0 · This is an overview. It describes the design, not a certification.

## Principles

| Principle | How it is applied |
|---|---|
| The server decides | Every permission the app checks is also enforced by the database or the server function |
| Least privilege | Roles are editable per company; a plan can lock whole modules, and locked modules are refused server-side |
| Nothing secret on devices | Provider keys and tokens live in server secrets; the apps never hold one |
| Records are kept | Sales are voided or refunded, not deleted. Stock history and the audit trail are append-only |
| Money is traceable | Every movement has a record; the person paid is named even without an account |

## Access control

- Sign-in with email and password; two-step sign-in is available.
- Verification and reset codes are produced and checked on the server only and are never sent back to the browser.
- Signing out revokes the session on the server, so a stolen signed-out token is refused.
- Invitations can be accepted only by the invited, verified email address.
- Customers of a shop sign in per shop. One email can have separate accounts at different shops, and no shop sees another's customers.
- Staff PIN for quick actions at a shared till.

## Tenant isolation

Each company's data is separated by row-level security. Automated tests build five companies and
check that none can read another's records. A new table without a policy and a grant fails the checks.

## Money integrity

- A single function posts every money record to the books as a balanced entry (debits equal credits).
- The account balance, the books and the on-screen figures read the same record.
- A money record is never edited in a way that would break its links. It is voided, which reverses balance and books, and recorded again.
- Mobile-money callbacks are stored before processing, matched to avoid double counting, and re-checked on a schedule.
- Offline sales carry a unique reference so a retry cannot duplicate them.
- Payments by M-Pesa, Airtel or bank require the transaction code at the till.

## Audit

A database trigger writes changes to protected records into an audit trail that cannot be edited or
deleted. Financial and audit records are kept for seven years, then removed by a retention job.
A customer can be erased on request without breaking the books.

## Operations

| Control | What it is |
|---|---|
| Secret scanning | Runs on every change |
| Migration safety | Destructive database changes are refused unless reviewed |
| Access checks | A script confirms that live table grants match what the code expects, after every database change |
| Health monitoring | A watchdog runs on a schedule and alerts the operator; external uptime monitors use a health endpoint |
| Backups | Encrypted, off-server, with scheduled restore drills |
| Danger delay | Suspending or deleting a company waits several minutes and can be cancelled |
| Company deletion | A deleted company is suspended for 14 days before it is purged, and the owner is told at each step |

## Privacy

- Personal data is collected to run the business: names, phone numbers, delivery locations, purchase history.
- AI features read only what the signed-in person may already see, and AI can be switched off per company.
- Legal texts (Terms of Use, Privacy Policy, Licence Agreement) are provided with the product and are the authority; this document does not restate them.

## Reporting a vulnerability

Email codensons@gmail.com with the subject "Security". Please give details and wait for a reply before
making anything public.

## Honest limits

- This is a design description, not an audit report. No third-party penetration test is claimed.
- Integrations with payment and tax providers depend on the credentials and approvals of each deployment.
