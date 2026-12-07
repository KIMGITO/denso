# FAQ

Version 1.15.0

## What is it?

Denso is a shop management system: selling, customers, mobile money, stock, buying, deliveries,
staff, accounting and an online store, in one product. "ISMS" is the project name; "Denso" is the app name.

## Who is it for?

Small and medium retail and food businesses with one or several branches: supermarkets, dairies,
bakeries, small producers and similar.

## Where does it work today?

It is built Kenya-first: amounts are in Kenyan shillings, number and date formats follow Kenyan
conventions, the interface is in English, and the payment and tax integrations are M-Pesa, Airtel
Money and KRA eTIMS. Card payments through Paystack are available where Paystack operates.
Other currencies, languages and local payment providers would need localisation work and are not
included in this version. The core design (multi-company, double-entry books, permissions) is not tied to Kenya.

## Does it work offline?

Selling does. Sales are queued on the device and sent when the connection returns. Credit sales and
other money movements need the connection.

## Is the source code open?

No. It is commercial software. The installers can be downloaded for free, but use requires a paid
licence, and the code may not be copied or redistributed.

## Can I try it?

Yes. There is a free trial plan, one per person. Contact codensons@gmail.com.

## What does it cost?

Plans set branches, staff and modules, and are agreed with Codensons. There is also a one-time licence
for those who bring their own provider accounts and AI key.

## Which devices?

Windows, Linux, Android and any modern browser. Apps update themselves.

## Do I need technical skill to run it?

No. Staff use it like any app. Payment providers and tax connection need account setup, which the
administration guide covers and Codensons can assist with.

## How do I know the books are right?

Every money movement is one record that posts a balanced entry to the books and moves the account
balance in the same step. Database tests check that debits equal credits and that the balance moved by
the same amount. See [Security and data integrity](04-security-and-data-integrity.md).

## Can staff delete a sale to hide something?

No. Sales are voided or refunded, which reverses the money and keeps the record. The audit trail
cannot be edited.

## Is the AI safe to use with my data?

It can read only what the signed-in person may already see, figures are calculated in code, and
drafts are cards that a person confirms. Owners can switch AI off per use.

## Can I use my own website domain?

Yes, on plans that include it.

## How do I report a bug or a security problem?

Bugs: use Problem report inside the app, or email codensons@gmail.com. Security: see
[Security and data integrity](04-security-and-data-integrity.md#reporting-a-vulnerability).

## Who builds it?

Codensons (Dennis Kimanthi Gitonga).
