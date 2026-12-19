# Automatic WhatsApp sending (optional, shop's own number)

Date: 2026-12-19. Status: approved by the owner, not built. Part 2 of 2, built after
`2026-12-19-quieter-notifications-design.md`.

## Why

Shops send bills, invoices, messages and order/delivery updates to customers. Today WhatsApp
only opens a chat for the sender to press send by hand (`wa.me` links:
`ReceiptShareService.shareTextViaWhatsApp`, `InvoiceShareService.whatsapp`,
`features/customers/sheets/MessageSheet.tsx`; `BulkMessageComposer.tsx` says email is the only
automatic channel). Shops want WhatsApp to go out automatically, the way email already does.

## Decisions by the owner

- **Not an add-on and not sold.** Any shop may connect; Denso charges nothing for it.
- **Shop's own number, shop pays Meta.** Each company connects its own business number; Meta
  bills that company directly. No WhatsApp money passes through Denso. The shop records Meta's
  bill as an ordinary expense (money rule 1 is met by the shop's expense row).
- **Official Meta WhatsApp Business Platform (Cloud API) only.**
- **Connect through Meta's sign-up window** (Embedded Signup). Denso registers once with Meta as
  a Tech Provider (business verification + app review).
- **Until Denso is approved by Meta**, Settings -> WhatsApp shows a "Coming soon" card with no
  Connect button. The Console on/off switch controls this: off = coming soon for everyone.
- **Not connected (or connection broken):** keep the manual WhatsApp button (opens the chat)
  and add a **Copy** button wherever a message or bill can be shared.
- **Email always sends the same copy** when the customer has an email address. No email saved
  -> WhatsApp only.

## Goals

1. **Console (platform owner):** Meta app id/secret and webhook verify token (stored as
   function secrets, written to `~/denso-secrets/` per the secrets rule), the on/off switch,
   list of connected companies with number, status and quality rating, message counts per
   company, and the message wordings (templates) submitted to Meta.
2. **Company Settings -> WhatsApp** (permission `settings.integrations`): Connect (Meta
   window), connected number and status, Disconnect, and on/off per kind of message
   (bills/invoices, order updates, delivery updates, debt reminders).
3. **Sending:**
   - Bills/invoices and Compose/Communication messages: the sender picks **WhatsApp** or
     **Email**; with WhatsApp chosen, the email copy still goes when there is an address.
   - Order confirmed / out for delivery / delivered: automatic by WhatsApp when connected,
     plus the email copy.
   - Bulk/promotional messages: only to customers who agreed to receive them (opt-in kept on
     the customer record); Meta requires it.
4. **One send queue**, shaped like `email_outbox`: every WhatsApp message is a row with status
   (queued, sent, delivered, read, failed) updated from Meta's webhook; failures shown to the
   sender with the manual button as fallback.
5. **Templates:** messages a shop starts outside a customer's 24-hour reply window must use
   Meta-approved templates. First set: bill/invoice (with PDF), order confirmed, out for
   delivery, delivered, debt reminder. Customer replies inside the window may be free text.

## Non-goals

- No unofficial WhatsApp tools (web automation, unofficial gateways).
- No Denso-paid messages, credit balance or resale.
- No WhatsApp chat inbox in this change (customer replies: noted for later; the webhook stores
  them so nothing is lost).
- No SMS.

## Anti-goals

- A shop's message going out from Denso's name or number.
- WhatsApp sent without the email copy when an email exists.
- A connected shop unable to send when Meta fails (fallback to manual must always show).

## Approaches considered

1. **Embedded Signup, shop's own number and Meta billing (chosen).** Easiest for shops, no money
   through Denso; needs Denso's one-time Meta registration.
2. Shop pastes its own token and number id: works without Denso registering, but too hard for
   most shop owners and tokens expire. Rejected.
3. One Denso number for all shops: customers see Denso, Denso pays and must bill back.
   Rejected by the owner.

## Owner steps (go on To finish when built)

- **You:** register Denso with Meta as a Tech Provider (Meta Business verification, app with
  WhatsApp product, Embedded Signup configuration, app review). Start early: can take days to
  weeks.
- **You:** submit the first templates in Meta and wait for approval.
- Turn the Console switch on only after both are approved.

## Left to the builder

Table and function names, webhook function layout (likely a new `whatsapp-webhook` edge
function, `--no-verify-jwt`, signature-checked), where the opt-in field lives, and the exact
template wording (short, plain).
