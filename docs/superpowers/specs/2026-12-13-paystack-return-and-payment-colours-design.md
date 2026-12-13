# Coming back from Paystack, Refresh payment, and payment colours

Date: 2026-12-13. Status: waiting for the owner's approval. Part 1 of 3 (then AI switches, then
the Storage page; each gets its own design).

## Why

A company owner who pays Denso by card is left stranded after Paystack, and can't tell whether the
payment worked. Payment state is also hard to see at a glance across companies.

## Today

- `usePlatformCheckout.ts` opens Paystack with `window.open(url, '_blank')` and sends
  `window.location.href` as the return address.
- Web: the return lands in a second tab with a second copy of Denso. A browser can block that tab,
  because it opens after a server call.
- Phone and Windows: the return address is the app's inside address (`https://localhost`,
  `http://tauri.localhost`), so the browser shows a broken page. Linux and Mac
  (`tauri://localhost`): `safeCallback` refuses it, so there is no return.
- Failures inside the checkout show a small red line above the Pay button.
- `StatusPill` (`src/features/console/common.tsx`) colours five states. "Awaiting payment" and "due
  soon" have no colour, and suspended is red like read-only.

## Goals

1. After paying or cancelling on Paystack, the person is back in Denso without doing anything,
   wherever Paystack and the device allow it.
2. Opening Denso after a Paystack payment always shows a clear result, with Paystack's reason.
3. **Refresh payment** replaces "I have paid".
4. One set of payment colours everywhere a company's state is shown.

## Not in this part

- Customers paying a shop on its website (already returns to the order) and card payments at the till.
- M-Pesa prompts: they never leave Denso. They do get the new result card and Refresh payment.
- Amounts, fees, receipts and how a payment is settled. Only Paystack's answer, read by the server,
  decides paid or failed. The return address never does.

## Approaches

- **A. Return link (chosen by the owner, 2026-12-13).** Same tab on web, return page into the phone
  app, desktop window brought forward.
- **B. Paystack's form inside Denso.** Never leaves the app, but bank approval pages and Google/Apple
  Pay can fail inside app windows, and Denso would load Paystack's script.
- **C. Nothing automatic.** Quickest; the person comes back by hand.

## What changes

### Coming back

`platform-pay` is told where the person is (`web`, `android`, `desktop`) and builds the return address.
The same address goes to Paystack as `callback_url` (paid) and `metadata.cancel_action` (Cancel).

| Where | Going | Coming back |
|---|---|---|
| Web | Paystack opens in the **same tab** | The exact address they left (same site only, as `safeCallback` checks today) |
| Phone | Paystack opens **over the app** in the system's browser sheet | `<app_url>/pay-return`, which opens the Denso app |
| Computer | The normal browser, through `open_url` | `<app_url>/pay-return` says "Done. Go back to Denso", and the app brings its window to the front when the result arrives |

- `<app_url>` is `platform_settings.app_url`, read on the server. The app can't choose another site.
- `/pay-return` needs no sign-in and shows no payment details. It opens the app by its own link
  (`denso://pay`, and `denso-test://pay` for Denso Test, set in `scripts/apply-channel.mjs`) and
  always has a **Back to Denso** button, since a browser may refuse to open an app by itself.
- The phone app also closes the Paystack sheet itself as soon as the result is known.
- The link carries only the payment reference. The app asks `my_platform_attempt` and then
  `platform-pay` `status`, which already refuse a reference that isn't the person's own.

**Limit:** when a card is declined, Paystack keeps its page open to try another card. The person
returns after paying or pressing Cancel there. If they come back by hand, Denso asks Paystack at once.

**Limit:** some computers flash the taskbar icon instead of bringing the window forward.

### The result screen

Before leaving, Denso saves on the device: the reference, the company, and the screen and tab. On
return, or the next time the app opens, it goes back to that screen and shows one result sheet on top.
It is shown once, then the saved note is cleared. Each result also shows as a card in the checkout.

| Result | Colour | Text | Buttons |
|---|---|---|---|
| Paid | green | Payment received, amount, what it covers | Receipt, Done |
| Failed | red | Not paid, Paystack's reason, nothing taken | Try again, Close |
| Cancelled | grey | Cancelled, nothing taken | Try again, Close |
| Waiting | amber | Not in yet, time left | Refresh payment, Cancel payment |
| No internet | grey | Can't check yet | Refresh payment |

- Try again opens the same charge at the ways to pay.
- Opened as a different person or company: nothing is shown, and the note is kept until its owner
  opens the app or 24 hours pass.
- If the payment settled while Denso was closed, the sheet still shows the final result.

### Refresh payment

The green "I have paid" button becomes amber **Refresh payment** (icon: refresh), beside red Cancel,
in every waiting state. It does the same check as today. "If paid, tap..." texts change to match.

### Payment colours

One map used by every pill:

| Colour | States |
|---|---|
| Green | Paid and active |
| Amber | Due soon (active, 7 days or less left), unpaid in the grace days |
| Red | Awaiting payment, read-only |
| Blue | Free trial |
| Grey | Suspended, deleted |

- Shown in Console (Companies, Money, Home), the Business screen, and a small labelled pill in the
  business switcher. The text always says the state, so colour is never the only sign.
- In the switcher only the company's owner sees it: staff have no need to see billing. `my_workspaces`
  returns the state for owners and nothing for others.
- A free (`manual`) company is green with no due date.

## Errors and safety

- If the phone can't open the sheet, or the desktop can't open the browser, "Open the page again"
  stays on the waiting card.
- A second tap on Pay while Paystack is open carries on with the same payment, as today.
- Old app versions send no `web/android/desktop` value and keep today's behaviour.

## How we know it works

- Unit tests: the return address for each place (and refusal of other sites), the saved note
  (right person, shown once, 24 hours), the result for each answer, and the colour for each state.
- Database test: `my_workspaces` gives the payment state to the owner only.
- On Denso Test with Paystack's test cards: pay, decline, cancel, and close the app halfway, on web,
  a real Android phone and a computer. The phone return can only be proven on a real phone.

## Left to the builder

The Android sheet (Capacitor Browser or a small plugin), where the note is stored, the layout of the
result sheet, and whether the migration needs `my_workspaces` or a separate call. The next free
migration number is checked across all branches first.

## Going live

One migration, `platform-pay`, the web app, and new phone and computer releases. Old releases keep
working. The user guide, getting started and public user guide change from "I have paid" to "Refresh
payment" in the same change, and their PDFs are rebuilt.
