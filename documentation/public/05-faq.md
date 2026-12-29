# FAQ

Release v1.26.0 · Updated 2026-12-29

## What is it?

Denso POS is a shop management system: selling, customers, mobile money, stock, buying, deliveries,
staff, accounting and an online store in one product. "ISMS" is the project name and "Denso POS" is the app name.

## Who is it for?

Small and medium retail and food businesses with one or several branches.

## Where does it work today?

It is built Kenya-first. When a business is set up it chooses its country (Kenya, Uganda or Tanzania)
and its currency (Kenyan, Ugandan or Tanzanian shilling). The interface is English only. The payment
and tax integrations are M-Pesa, Airtel Money and KRA eTIMS, which are Kenyan services. Paystack cards are in the code; M-Pesa and Airtel Money prompts through Paystack are in the code but not yet in a release. Other currencies, languages and local payment providers
would need localisation work and are not in this version. The core design (several companies, double-entry
books, permissions in the database) is not tied to Kenya.

## Does it work offline?

Selling does. Sales are queued on the device and sent when the connection returns. Credit sales and other
money movements need the connection.

## Is the source code open?

No. It is commercial software. The installers can be downloaded for free, but using it needs a paid licence,
and the code may not be copied or redistributed.

## Can I try it?

The plan kinds include a free trial, one per person. Contact codensons@gmail.com.

## What does it cost?

Plans set branches, staff, storage, AI use and modules. Prices are set in the database by the platform
operator and are not published in this pack. There is also a perpetual (one-time) licence kind.

## Which devices?

Windows, Linux, Android and a web browser.

## How do I know the books are right?

Every money movement is one record that posts a balanced entry to the books and moves the account
balance. The project's database tests check that debits equal credits and that the balance moved by
the same amount. See [Security and data integrity](04-security-and-data-integrity.md).

## Can staff delete a sale to hide something?

Sales are voided or refunded, not deleted, and the audit trail rejects edits and deletes.

## Is the AI safe to use with my data?

It reads data with the signed-in person's own access. Figures on Home are worked out in code and the AI
explains them. A company can switch AI on or off per use.

## Does it do payroll?

No. There is no payroll or payslip code in this version.

## Is two-step sign-in available?

Not at present. It is switched off in the project configuration.

## Can I use my own website domain?

"Own web address" is a plan module, so it depends on the plan.

## How do I report a bug or a security problem?

Bugs: use the problem report in the app, or email codensons@gmail.com. Security: see
[Security and data integrity](04-security-and-data-integrity.md#reporting-a-vulnerability).

## Who builds it?

Codensons (Dennis Kimanthi Gitonga).
