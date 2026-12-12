# Paystack for businesses: M-Pesa and Airtel prompts, cards, fees, payouts and a setup guide (design)

Date: 2026-12-12. Status: APPROVED by the owner 2026-12-12, then widened the same day by the
owner's answers (own Paystack balance, Airtel, link and QR, Console switches). The widened parts await a read-through.

## Intent and why
Many shops will never get Daraja keys, so today they can't send M-Pesa prompts or take M-Pesa online.
Paystack gives them both with one account. The owner wants a shop to connect it alone, by following steps.

## What exists today (checked in code)
- `card-payments` / `card-webhook`: each branch saves its own Paystack secret key; cards at the till, by link
  and on the website (`website_accepts_cards`). Only `channels: ["card"]`.
- M-Pesa prompts use Daraja only: `mpesa-payments` (`request`, `check`), `customer-checkout` (`pay`),
  `payment-sweep`. Every prompt is an `mpesa_transactions` row, settled by `confirm_online_order_payment` or
  `confirm_store_payment_request`, found by `checkout_request_id`.
- `platform-pay` already sends an M-Pesa prompt through Paystack (`POST /charge`, `mobile_money`), for our own
  subscriptions.
- `settle_card_payment` records the full amount. Paystack's fee is recorded nowhere, so books and the Card
  balance are higher than what the business receives.
- `PaystackSetup.tsx` has three short lines of instructions and one copyable link.

## Owner decisions (2026-12-12)
- With Daraja connected, M-Pesa prompts go through Daraja. Without it, through Paystack.
- It works on the website **and** at the till (POS, Quick Sale, Payment Prompts).
- Cards show on the online store when the shop takes them (already so).
- Paystack's fee is the business's cost, never added to the customer's price.
- A guide with an Open Paystack link and copyable addresses.
- Money Paystack collects counts in its **own Paystack balance** until Paystack pays it out. Receipts still say
  M-Pesa, Airtel Money or Card. Card machines that are not Paystack's stay in Card.
- Also in this build: Airtel Money prompts through Paystack, a payment link with QR as a backup, and Console
  switches for how companies pay Denso.

## Goals
1. A shop with only Paystack sends M-Pesa prompts everywhere a Daraja shop can.
2. Every Paystack payment records the fee Paystack took, so the books match the money received.
3. An owner with no technical help connects Paystack from the Settings screen.

## Non-goals
- Sending refunds through Paystack. A refund is paid and recorded as today.
- Creating the Paystack account for the shop, or holding shops' money ourselves.
- Any change to how companies pay us, beyond switching ways of paying on or off.

## Anti-goals
- A customer charged twice because two providers were tried for one payment.
- A payment marked paid on the app's or the customer's word.
- A fee shown to, or added for, the shop's customer.

## Approaches
- **A. Same records, second sender (chosen, Claude's call).** A Paystack prompt is an `mpesa_transactions` row
  with `provider = 'paystack'` and our Paystack reference in `checkout_request_id`. The existing confirm
  functions, till queue, sale proof, Payment Prompts list and website order flow work as they are.
- **B. Store them as card payments.** Less server work, but an M-Pesa payment would show as Card in sales,
  reports and balances, and the till's M-Pesa flow would need a second copy. Rejected.
- **C. Paystack's hosted page for both.** Customers leave the shop's site and cashiers can't use it. Rejected
  for M-Pesa; cards stay on that page.

## Design
### Which provider sends the prompt
One server function decides for a branch, and every caller uses it:

| M-Pesa on | Daraja keys saved | Paystack key saved and its M-Pesa switch on | Prompt goes by |
|---|---|---|---|
| no | any | any | nobody |
| yes | yes | any | Daraja |
| yes | no | yes | Paystack |
| yes | no | no | nobody; staff type the code as now |

- If Daraja fails, the error is shown. It never falls through to Paystack.
- The provider is saved on the prompt. Connecting Daraja later does not affect prompts already sent.
- `mpesa_transactions.provider text NOT NULL DEFAULT 'daraja' CHECK (provider IN ('daraja','paystack'))`.

**Airtel Money** follows the same table with its own keys first: the branch's Airtel keys, else Paystack
(`provider: "atl"`). It uses `airtel_transactions.provider` and `confirm_airtel_payment`, and one Paystack switch
covers both networks. `website_accepts_airtel` includes it.

### Sending and settling
- `mpesa-payments` `request`/`check`/`status` and `customer-checkout` `pay`/`check` branch on the provider.
  Same permissions, limits, phone rules and whole-shilling rule.
- The row is saved **before** Paystack is called, so a fast answer finds it.
- Paystack needs an email: the customer's, else the branch's, else the owner's.
- No answer from Paystack in time leaves the prompt waiting ("Check the phone before trying again").
- `card-webhook` also looks in `mpesa_transactions`, checks the signature with that branch's key, asks Paystack
  to verify, then calls the existing confirm functions with Paystack's amount and reference. A currency other
  than KES is never accepted.
- `payment-sweep` settles Paystack prompts from verify and must not send them to Daraja. Paystack's window is
  180 seconds; a prompt is closed as failed only when Paystack says so.
- Paystack's documents do not show an M-Pesa receipt number, so the payment code is the Paystack reference. The
  till fills it in by itself.

### Website
- New `website_accepts_mpesa(p_slug)`: true when the table above gives a sender. M-Pesa is offered only then.
- Cards keep today's rule. The customer sees "M-Pesa" and "Card", never the provider, until the card page opens.

### Where the money counts
- `collected_by` (`'paystack'` or empty) on `transactions` and `payments`. The payment method does not change, so
  receipts, reports by method and the payment-code rule stay as they are.
- One function, `fn_money_place(method, collected_by)`, answers Paystack or the method. Both the balance
  (`fn_post_money_asset`) and the books (`acc_money_key`) use it for a sale, a payment, a debt payment, a top-up
  and every undo of those, so they can't disagree.
- New balance **Paystack** and books account "Paystack (not yet paid out)". The server sets `collected_by` from the
  proven payment; the app can't send it.
- A sale saved before its proof arrives moves from M-Pesa to Paystack when the proof links to it.

### The fee
- Taken from Paystack's `fees` on the verified payment, never worked out by us.
- One `expenses` row per payment: category "Payment fees", out of the Paystack balance, with a unique key so a
  repeated webhook adds nothing. It posts to the books as any expense (money rules 1 to 3).
- It can't be edited or deleted by hand. A refund leaves it.
- It shows in Finance as one "Payment fees" category. Payments from before this change are not back-filled.

### Payouts
- Paystack pays out about two working days later. A daily job reads its paid settlements and the payments inside
  each one, and matches them to ours by reference.
- Each branch gets one `paystack_payouts` row per settlement, for its own matched payments: amounts less fees. The
  Paystack balance goes down and Bank or M-Pesa goes up by that sum. This also works when several branches share one
  Paystack account.
- Payments we don't know, or from before this change, are left out: they were never in the Paystack balance.
- The setup screen asks where Paystack pays out: Bank or M-Pesa wallet.
- Reading the list twice changes nothing. New source type `paystack_payout` in `acc_post_source`.

### Payment link and QR
- Offered after a prompt fails or its 180 seconds pass: "No prompt? Pay with a link". The till shows the QR code and
  link it already has for cards; the website opens the same Paystack page.
- The page offers M-Pesa and Airtel Money, and cards when cards are on.
- What the customer used comes from Paystack's answer (`card_payments.paid_method`), and the sale and receipt say
  that.
- The waiting prompt is checked with Paystack once more before the link is made. If both are still paid, the second
  is flagged for a refund, as extra online payments are today.

### Console switches (how companies pay Denso)
- Console → Money: M-Pesa, Card, Google Pay / Apple Pay, each on or off. At least one stays on.
- The checkout hides what is off and the server refuses it. Cards already saved for auto-renew still renew.

### Setup screen (Settings → Paystack)
```
Paystack   Cards and M-Pesa prompts                        Not connected
Fees are taken from what you receive. Customers pay your normal price.

1  Open a Paystack account for the business     [Open Paystack]
   Choose Kenya. Have your ID, KRA PIN and bank or M-Pesa details ready.
2  Wait for Paystack to approve the business. Until then only test keys work.
3  In Paystack: Settings > API Keys & Webhooks  [Open that page]
4  Copy this into "Live Webhook URL", then save [https://…/card-webhook] [Copy]
5  Copy the Live Secret Key and paste it here   [sk_live_…            ]
6  [Check and connect]

After connecting:
 Key                 Accepted
 Payment updates     Waiting for the first one  /  Working, last 12 Dec 14:02
 [on] Card payments online
 [on] M-Pesa and Airtel prompts   "Your own Daraja is connected, so M-Pesa prompts use it."
 Paystack pays us into   (Bank) (M-Pesa)
```
- There is **one** address to paste, the same for every branch. Each payment sends its own return address, so
  the Callback URL box can stay empty; the guide says so.
- "Payment updates" comes from a new `card_payment_settings.last_webhook_at`, set only after a good signature.
  If a payment was settled by the sweep and no update ever arrived, the line says the address is missing or
  wrong in Paystack, with the copy button.
- A public key (`pk_…`) or a test key on live is refused with what to copy instead.
- "Connect Paystack" links appear where a shop without prompts looks for them: Settings → M-Pesa, Payment
  Prompts and Online orders settings.
- Shared components only (Component rule).

## Tests
- Database: the provider table above; fee recorded once on a repeated webhook; debits = credits; the Paystack
  balance moves by amount minus fee and every other balance stays still; a payout moves it out once; voiding a sale
  puts both back; linked fee can't be edited; `website_accepts_mpesa`.
- Functions (Paystack mocked): sent, refused, no answer, verify paid / failed / wrong currency, bad signature,
  a Paystack prompt never sent to Daraja by the sweep.
- On Denso Test with test keys: one website order and one till sale by M-Pesa, one by card,
  one by link, and one Airtel prompt.

## To check with Paystack before live
Whether M-Pesa and Airtel must be switched on for each account, and whether tax is added to fees. Whether the answer
to a paid link names the network (M-Pesa or Airtel).

## Documents
`documentation/current/02`, `03`, `04`; `documentation/public/02`, `05`, `06` (no prices); generated tables; PDFs;
To finish entry.

## Calls Claude made (owner to check)
1. Daraja failing never switches to Paystack for that payment.
2. Payouts are recorded by themselves from Paystack's list; nobody types them.
3. Old card payments get no fee added.
4. Connecting is per branch, as now.
5. One switch turns on both M-Pesa and Airtel prompts through Paystack.
6. Switching cards off in the Console does not stop auto-renew on saved cards.
