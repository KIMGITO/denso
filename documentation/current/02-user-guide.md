# Denso POS System User Guide (UG)

Release v1.35.0 · Updated 2027-01-01 from the source code · For: owners, managers, cashiers, riders and suppliers

> **Note:** You see only the screens your role allows. If a screen in this guide is missing from
> your menu, your role does not include it, or your company's plan does not include it. Ask the
> owner. The full list of what each screen needs is in the [Screen reference](generated/screens.md).
> Screens and their groups are shown in the same order as the menu.

## Part I: Before you start

### 1.1 How the menu is arranged

<!-- fig -->
![Home](../images/screens/home.jpg)

*Figure 1: Home (demo shop).*

<!-- fig -->
![Home on a phone](../images/screens/phone-home.jpg)

*Figure 2: Home on a phone (demo shop).*

The menu has nine groups. Everyday work comes first.

| Group | Screens |
|---|---|
| Selling | POS, Sales Log, Online orders, Website, Payment Prompts |
| Customers | Customers, Marketing, Promotions & Points, Regular Orders, Feedback |
| Stock | Inventory, Stock History, Stock Transfers, Ingredients, Recipes |
| Buying & deliveries | Buying, Deliveries |
| Money | Unclaimed Payments, Payments & Expenses, Petty Cash, Finance & Accounting |
| Reports | Home, Stock Report |
| Team | Shift, Workers |
| Admin | Roles, Email, Audit Log, Business, Settings |
| You & the app | Assistant, Notifications, My Profile, About this app |

On a phone, the most-used screens sit on the bottom bar and the rest are under **More**, grouped under tabs.
On a computer there is room, so the side menu lists every screen you can open under its group heading
(no group tabs), with a **Recent** row of the last screens you opened on top. Recent never takes more
than two rows (`src/app/Sidebar.tsx`). This is in the code after release 1.15.0.

The dark or light theme button (moon or sun) is in the top bar on a computer or tablet, beside reload, and at the
top of **More** on a phone (`src/app/TopBar.tsx`, `src/app/MoreSheet.tsx`). Changed 2026-12-12, not yet released.

### 1.2 Three rules the app keeps

1. **Every money movement is recorded.** A sale, a refund, a debt payment, a top-up, a supplier
   payment, a rider's pay, petty cash, an expense or wages all leave a record. Nothing is paid
   outside the app.
2. **The figures agree.** The Payments balances, the books, Home, Finance, shift reports and the
   lists all add up the same records. If two screens show different money, report it. It is a fault.
3. **Records are not deleted.** A sale is voided or refunded, not deleted. Stock history, the
   audit log and points used are kept. Where something is wrong, you correct it by a new record
   that says what happened.

These rules come from the owner. They are written out in CLAUDE.md in the repository and are
enforced by the database as well as the app.

### 1.3 Numbers

- Money always shows two decimal places: `KSh 1,250.50`, `KSh 100.00`.
- Quantities show at most one decimal place: `2`, `1.5`.

### 1.3a Lists stay current

Not in a release yet (`src/services/realtimeHub.ts`). What you save (a product, stock added or
adjusted, a customer, an expense, a category) shows in the list as soon as the save finishes. Changes
made on other devices arrive by themselves. If the phone slept, the app was in the background for 30
seconds or more, or the internet dropped, the open lists load again when it comes back, so nothing
missed stays hidden until you reload.

### 1.4 Finding a screen

Use the search box (or the keyboard shortcut shown on the menu). Search finds screens, and also
sales, customers and products, by name, phone number, receipt number or invoice number.

Keyboard shortcuts use the `G` key followed by the first letter of a screen, in the Gmail style.
`?` lists every shortcut. `F5` reloads.

### 1.5 Where downloads go

Every download (receipts, invoices, quotes, exports, email attachments) is saved to Downloads, and a **Saved**
sheet shows the file's name and where it is. From there:

- **WhatsApp** attaches the file on the phone app. On a computer WhatsApp opens with the message, and you attach
  the file from Downloads yourself.
- **Share**, **Open** and **Show in folder** show only where they work. A browser cannot open folders, so there
  you find the file under Downloads in the browser's menu.

Code: `src/components/shared/SavedFileSheet.tsx`, `src/core/native/FileService.ts`. Not in a release yet.

## Part II: Selling

### 2.1 POS (the till)

<!-- fig -->
![POS with items in the cart](../images/screens/pos.jpg)

*Figure 3: POS with items in the cart (demo shop).*

**POS** is the till: products, customer, discount, delivery and payment. It needs the
`pos.create_sale` permission. Quick Sale was removed so there is one till to secure (not yet in a
release); an old link or shortcut to it opens POS.

A product sold in packs (a tray of eggs) asks **Piece or pack** when tapped, and its pack's own
barcode adds the pack: see 4.1, Packs and pieces (not in a release yet).

Payment methods at the till:

| Method | What happens |
|---|---|
| Cash | Recorded to the cash balance at once |
| M-Pesa | A prompt to the customer's phone, or the payment picked from the list of payments received. A typed code is kept only with proof (below). |
| Airtel Money | As M-Pesa, with Airtel's prompt |
| Card | A card machine in the shop, or a Paystack card payment if the company has connected it |
| Bank | Recorded to the bank balance |
| Credit | Not paid now. The sale goes on the customer's account to be paid later |

Only methods switched on in **Settings → Payment methods** appear.

**Credit terms** on a customer: *Pays on purchase*, *Pays weekly* or *Pays monthly*. A customer with
weekly or monthly terms gets Credit as the payment choice.

**Who sends the prompt** (not yet in a release): the company's own Daraja or Airtel keys when they are
connected, otherwise its Paystack account when **M-Pesa and Airtel prompts** is on in Settings → Paystack.
If Daraja fails, the app shows the error; it never tries Paystack for the same payment. A payment through
Paystack has Paystack's reference as its code, and the app fills it in by itself. Don't type the code from
the customer's SMS for it: hold the sale until the payment shows.

**No prompt? Pay with a link** (not yet in a release) shows after a prompt through Paystack fails or runs
out of time (about 3 minutes). It shows a QR code and a link to Paystack's page, where the customer pays by
M-Pesa or Airtel Money. On Payment Prompts the page also takes cards when **Card payments online** is on.
The app asks Paystack about the old prompt first, so one sale is not paid twice
(`src/components/payments/PayLinkQr.tsx`).

**Prompting a customer's phone** (M-Pesa or Airtel Money, at the till; in the app since v1.24.0):

- The chosen customer's number is already in the phone box, also when the customer is chosen after the
  prompt box opened. A number the cashier typed is kept, and the number never changes while a prompt is out.
- As soon as the number belongs to a customer (before the prompt is sent; not in a release yet) the screen offers **Link sale to** that
  customer (or lists them when several share it), with **Not them** to skip. Linking only chooses the
  sale's customer; the sale is still saved the normal way with its payment code. **Undo** puts back the
  customer the sale had before. Linking from a prompt keeps M-Pesa or Airtel even for a weekly or monthly
  customer. The match uses the customers already loaded on the device, so it does not slow the sale
  (`src/components/payments/TillPromptPanel.tsx`, `promptCustomer.ts`).

**When the customer is paying, the sale is locked** (not yet in a release;
`src/utils/payLock.ts`, `src/features/POSView.tsx`). From the moment a prompt is sent, a card is being
charged, a payment from the received list is used, or a manager is asked to approve a code:

- The cart, discounts, points, promotion code, delivery, customer choice and payment method can't change.
  **Hold**, **Empty the cart**, switching to a held sale and a second prompt are refused.
- Points and a promotion code are reserved at that moment, so the total the customer pays can't move.
- While waiting, the till says what it waits for. A failed prompt, a rejected or expired request, or
  closing the card box without paying unlocks the sale and gives the points and code back. **Stop
  waiting** on a prompt appears only once it has gone unanswered (about 5 minutes, or 3 through Paystack).
- Once the money is confirmed, the only thing left is **Complete sale**. Pressing it again after a
  dropped connection never records the sale twice.
- Ways out: **Cancel** while waiting for a card or a manager; **Not this payment** for a payment picked
  from the received list; **Stop waiting** on a prompt once it goes unanswered or the till is offline. If
  the server refuses to save a paid sale for a reason that won't change, someone with
  `payments.approve_code` can **Release** it on that till. The money is not lost: it waits on Unclaimed
  (or as an unattached card payment) to be matched.
- The lock is kept on the device for that branch. A reload, a closed app, a sign-out or a branch switch
  brings the same locked sale back.

**Proof of an M-Pesa or Airtel payment** (not yet in a release; `20261231051_sale_code_proof.sql`).
A sale is saved only when one of these is true:

| Proof | When |
|---|---|
| The money arrived | A paid prompt, a payment picked from the list of payments received, or a typed code that matches money the till received |
| A manager approved the code | The cashier taps **Ask a manager to approve**. Everyone with `payments.approve_code` gets a ringing alert and an approval card on any screen, and taps **Approve** or **Reject**. An approval is for that code and amount, is used once, and expires after 10 minutes |
| A manager saved it | Someone with `payments.approve_code` typed the code at the till |
| The till was offline | The sale is kept and managers are told when it reaches the server |
| (Regular orders) | A code not yet received needs a manager to record the delivery, or wait for the payment |
| Nothing can be checked | The company's till has sent no confirmations in 60 days (M-Pesa) or has no completed Airtel payment (Airtel), so typed codes are kept as before |

Sales saved without the provider's record show **Not confirmed** in the Sales Log until that record
arrives; the tip says who approved it. Bank sales still need the bank reference, typed as before.

**Delivery on a sale** is paid in one of three ways:

| Choice | Meaning |
|---|---|
| On our bill | The fee is added to the sale and paid to the business. The business pays the rider, who collects nothing. |
| Pay the rider | The customer pays the rider at the door. The business owes the rider this as rider pay. |
| Free | No fee is charged. |

**Hold a sale.** A sale can be held (POS) and finished later. Holds do not move money until they are paid.
A sale can't be held once the customer is paying (above).
On a phone, when the cart is empty and sales are on hold, a **N on hold** button opens the held list to
resume or remove them (`src/features/POSView.tsx`; in the app since v1.12.0).
On a phone, while the cart is empty, a floating **On hold** button (with the number held) opens the cart
sheet, where a held sale is resumed or removed (`src/features/POSView.tsx`; in the app since v1.12.0).

**Quotes** are made in POS and listed in the Sales Log. A quote can be turned into a sale or an
invoice.

**Customer for a walk-in sale.** A walk-in sale has no customer. A customer can be attached to it
later from the Sales Log.

**Changing a sale.** A saved sale's payment method, totals, items and code can't be changed, and the
sale can't be removed, by anyone signed in (not yet in a release; `20261231052_saved_sale_fixed.sql`).
A wrong sale is corrected in the Sales Log with **Edit** or **Refund** (`refunds.create`), which keeps
the books and the money balance in step. The customer and rider of a sale can still be set, and those
changes are logged in the audit log with who made them.

**Fixing a paid sale** (not in a release yet). **Edit sale** in the Sales Log takes the sale back and opens
its items in POS. **Use it for the fixed sale** is chosen: what was paid counts, and POS shows **Already
paid** and **Left to pay**. Example: KSh 10.00 paid by M-Pesa, fixed to KSh 15.00, the prompt asks for
KSh 5.00. The rest can be paid another way, but not on credit. If the fixed sale is smaller, the till says
how much to give back in cash. Choosing **Give money back** instead charges the full new total; money sent
by M-Pesa, Airtel or bank leaves the account when its code is typed, until then it waits in Payments >
Reconcile. If the cart is cleared, the money also waits there as a refund to pay. Fixing needs internet, and
can't start while another sale is being paid in POS. Proof of the money, or a manager's approval, is needed
only for what is left to pay
(`src/components/sales/RefundSheet.tsx`, migration `20261231057`).

### 2.2 Sales Log

<!-- fig -->
![Sales Log](../images/screens/sales-log.jpg)

*Figure 4: Sales Log (demo shop).*

Every sale, with its receipt number (`TXN-` followed by the number), its payment method, status and
who made it. Use it to:

- find a receipt by its number and print or send it again;
- void a sale (a void reverses its money and its books, and stays on record);
- refund a sale or part of it (`refunds.create` or `pos.refund`);
- attach a customer to a walk-in sale;
- see the quotes and invoices made from sales.

### 2.2a Receipts and printing

A sale's receipt opens from the till (after the sale, or Alt+R) or from the Sales Log
(`src/components/receipts/ReceiptSheet.tsx`). One layout draws every copy: the printer, **Save PDF**, the
emailed PDF, WhatsApp and the on-screen preview (`supabase/functions/shared/receipt/`), so they say the
same thing in the same places. Thermal paper has one colour and no italics, so the preview and the PDF
are black on white too; bold and large print show as they print.

**Where it prints from** (Settings → Receipts & printing → Printers):

| Device | Printers it can use |
|---|---|
| Android app | Bluetooth receipt printers (paired or not) and Wi-Fi/LAN printers (port 9100) |
| Desktop app | Wi-Fi/LAN printers, and printers installed on the computer (USB or shared), sent through Windows' print queue or the computer's print system on Linux and Mac (not yet in a release) |
| Web browser | None: use **Save PDF** |

A USB printer must first be installed on the computer (its driver, or the system's printer settings). In
the printer list, a computer printer whose name doesn't look like a receipt printer says so and is never
chosen for you: an office printer would print pages of symbols.

**Paper.** *Paper roll width* (58 mm or 80 mm) and *Characters per line* are set once for the business and
used by the PDF and preview. A till with a different roll gives its printer its own roll in the Printers list
(not yet in a release). *Characters per line* also picks the printer's letters: 58 mm prints 32 (standard)
or 42 (small letters); 80 mm prints 48 (standard), 42 (for 512-dot printers) or 64 (small letters). Change
it only when the test page's number line wraps or stops short.

**Test print** prints the shop name, the paper and characters per line, a number line that should fill
exactly one line, large print and a QR code that should scan.

**Cutting and the cash drawer.** With *Cut the paper after printing* on, the printer feeds to its cutter
once and cuts; off, it feeds past the tear bar. *Open the cash drawer on cash sales* opens the drawer only
when the till's new cash sale is printed, on the first copy, once per sale (not yet in a release). A reprint
from the Sales Log, or a second print of the same sale, never opens it.

**Sending it.** *Send on WhatsApp* sends the receipt as text (about 32 characters wide, so it fits a
phone) with its QR links after it. *Email* sends a saved sale from the server with the receipt attached as a
PDF at your roll width, with your header, footer, returns policy, thank-you, points, REFUNDED stamp and
KRA block (not yet in a release; before, the attachment was an A4 summary). An unsaved or offline sale
opens the device's mail app instead. *Save PDF* saves the same PDF.

Letters a receipt printer doesn't have are changed the same way on every copy: accents are dropped
(é → e), curly quotes become straight ones, and anything else, such as an emoji, becomes "?".

### 2.3 Online orders

<!-- fig -->
![Online orders](../images/screens/online-orders.jpg)

*Figure 5: Online orders (demo shop).*

Orders placed on the company's customer website. Each order shows what was bought, how it was
paid (the payment is confirmed by the payment provider before the order is shown as paid), the
delivery, and the customer's messages.

Accept, prepare, deliver or cancel an order here. A delivered order becomes a sale.

Customer messages from the website arrive here too.

### 2.4 Website

<!-- fig -->
![Website workspace](../images/screens/website.jpg)

*Figure 6: Website workspace (demo shop).*

Brand, design, pages and publishing for the company's customer website. Only people with
`website.manage` can open it (the owner gives it on the Roles screen; before migration `20261231021`
(released in v1.24.0), it came with `business.update`).

Typical work:

1. Set the brand: logo, colours, fonts. Brand > Colour sets has 34 ready colour sets, the ones for your kind of
   business first (`website/src/engine/palettes.ts`). Under **Opening hours and contact**, **Location on
   Google Maps** takes the link from Google Maps > Share; the website's "Open in maps" buttons then go to
   that exact place instead of searching by address (`website/src/mapLink.ts`). With several branches,
   each branch's button still searches its own address. **Find your shop on Google Maps** helps find the
   link; **Not on Google Maps yet? Add it** opens Google Business Profile, where the owner adds the shop
   to Google Maps (done on Google's site, not in Denso POS). Saved to the draft, live on Publish.
2. Choose the look. On **Design**, pick one of 20 design approaches (the ones that fit your industry are marked
   "Fits your shop"). Each card shows its own fonts, button shape and colours. Picking one sets fonts, shapes,
   spacing, picture style, header/footer/banner look (`PRESET_LOOKS` in `website/src/siteLook.ts`) and the home page
   arrangement; four ticks above the cards say which of your own choices it replaces (single font/shape changes,
   footer and banner, home sections, brand colours). Nothing is live until Save to draft and Publish, and
   Undo changes brings back the earlier look. Every single choice below the cards can still be changed.
3. Edit pages, the menu, adverts and banners.
4. Check the preview and the SEO checks.
5. Publish. Publishing puts a saved draft live. Until then, customers see the last published version.

**Your own domain** (Website > Publishing > Web addresses, `src/components/website/WebAddressCard.tsx`): type
the address, press **Connect domain**, add the records shown at the domain company, press **Check now**,
then **Make home**. Each record's name also shows its short form ("or just `www`"), which most domain
companies want. A bare domain gets a **Use www.<domain>** button, because many domain companies can't
point a bare domain with a CNAME. These three screen changes are not in a release yet. The full
walk-through with problems and fixes is [Connect your own web address](../public/07-own-domain-guide.md).

After the website's address is set or changed (Website > Publishing > Website name, or your own domain),
Google sign-in on that address waits for the platform admin to approve it. Website > Publishing says
"Google sign-in on <address> will work within 12 hours, once the admin approves the change" until then;
customers can sign in with email meanwhile (not in a release yet).

Every Website screen has a small floating bar that holds **Save to draft** (with Undo changes),
Preview and Publish, so saving stays in reach while the screen scrolls. Most screens also save to
the draft by themselves a moment after typing stops (`src/features/website/ui.tsx`). A box that is
not finished yet, such as a half-typed WhatsApp number, is not saved and shows no error: the bar
says **Not saved yet** with the reason, and it saves once the box is right. Only pressing
**Save to draft** shows an error message. Drag it by its grip (the
dotted handle on its left) to anywhere on the screen; the spot is remembered on that device, and a
double-click on the grip puts it back at the bottom middle. On a phone only the button you can
press now (Save, or Publish once everything is saved) shows its words; the others show their
icon. Tap the status (the coloured dot with "Unsaved", "Not published" or "Live") to open the
details: who saved last, what must be fixed before publishing, **Throw away changes**, and the
note you can add when you publish (`src/components/shared/EditorActionBar.tsx`). On Content, one
Save to draft saves the banner or card style together with the slides or cards
(`src/features/website/ui.tsx`, `SaveActions`). Brand, Design, Home, Menu, Pages and Search engine
screens also save to the draft by themselves about 1.5 seconds after you stop typing (the bar says
"Saving draft..." then "Saved"); Publish is still the only step that changes the live website. On a
phone, Brand and Design show the words or the preview one at a time; a floating round button switches
between them (`src/components/shared/PreviewSwitcher.tsx`). On a wide screen the arrows beside "Website" fold
the left menu to icons for more room; the choice is remembered on that device
(`src/features/website/WebsiteView.tsx`). This is in the code after release 1.15.0.

Website > Home page: each section's look is chosen from a list. The opening banner, Categories,
Advert cards, Offers, Products and Most reviewed each have 10 or 9 looks (`SECTION_VARIANTS` in
`website/src/engine/layout.ts`), drawn in one column or a swipe on phones and opened out on tablets
and wide screens. Looks with named picture spots (for example "Big picture" and "Small 1" to
"Small 4") show **Choose the pictures** under the section: for every spot pick one of this
company's products, and if wanted another of its photos instead of that product's own. A spot
left on "Website chooses" is filled from the usual products; clicking a picked spot on the
website opens that product. For Categories each spot is a category, and the picked product's
photo becomes that category's picture. Advert cards keep choosing their pictures in
Content > Adverts. Picks are saved with the home page (`picks`, checked by `fn_valid_home`,
migration `20261231020_home_picture_picks.sql`). Not in a release yet; not checked on a
phone or in a browser. Five more sections can be added with "Add a section", each filled in on
its own card (`src/components/website/SectionContent.tsx`): **Shop by need or occasion** (tiles
with a name, a line and a product whose picture and page the tile uses; 5 looks), **Countdown
deal** (a product and an end time; the clock runs in the visitor's time and the section
disappears when the time passes; 3 looks), **Brands and suppliers** (names, up to 8; 3 looks;
no logos yet), **Questions and answers** (3 looks) and **Video** (an https address; a .mp4 or
.webm plays on the page, a YouTube or Facebook address opens in its own tab because the site
does not embed other sites; 2 looks). These new sections have fewer than 9 looks. Also with 9 looks each: A row per category,
Recently viewed, Your story (words and picture, words on colour, big quote, over a picture and
more), Customer reviews (grid, big quote, score with quotes, swipe and more) and Guides (list,
one large, tiles, swipe, compact and more). Why buy here, Visit us, Contact band, Promo codes and
the offer bars still have one look, and a newsletter sign-up is not built (it needs a sign-up
list and a consent rule first).

The site also has visitor statistics and a guides section.

### 2.5 Payment Prompts

<!-- fig -->
![Payment Prompts](../images/screens/payment-prompts.jpg)

*Figure 7: Payment Prompts (demo shop).*

For money that isn't a sale: a debt or a deposit. Sending these needs `payments.prompt_debt`, which
the Owner, Admin and Manager have by default (not yet in a release); the server refuses it to anyone else.
Cashiers prompt only from the till, for the sale being rung up. The **Prompt** button in the top bar was
removed. The phone prompt is an M-Pesa STK push or an Airtel Money prompt for an amount the customer
agrees to, recorded against the customer. When the customer confirms, the payment
arrives as a record and the balances update. A prompt that is not confirmed is not money received.

## Part III: Customers

### 3.1 Customers

<!-- fig -->
![A customer's page](../images/screens/customers.jpg)

*Figure 8: A customer's page (demo shop).*

The customer list: contact details, what they owe, their wallet, points and tier. A customer needs
a first name and a phone number; the last name is optional. A customer that isn't a person
(business, institution or other) has one name box instead, such as **Business name**
(`src/components/CustomerDetailsFields.tsx`). The phone is used for prompts and receipts.
Two customers can't share a phone: adding or changing a customer to a number another customer already
has is refused with that customer's name (written as 07..., 7... or +254... counts as the same number;
`trg_customer_phone_once`, migration `20261231101`, not yet in a release). Website sign-ups are not
refused; staff are told about them to merge.

Customer tasks:

- **Pay a debt** (`customers.debts`). Taking money against a debt is a debt payment. It moves the
  money balance and posts to the books, the same as any other payment.
  Paid by M-Pesa, Airtel Money or Bank, the sheet asks for the payment code from the message, as the
  till does; a code already used on a sale or another payment is refused (`fn_customer_payment_code`,
  migration `20261231101`, not yet in a release). The same applies to **Top up**.
- **Top up a wallet** (`customers.debts` and a payment permission, as for a debt payment). Choose how the
  money came in (Cash, M-Pesa, Airtel Money, Card or Bank). It is recorded as a payment: any debt is
  paid first, the rest goes to the wallet, and the money balance of that method and the books move
  together (`process_wallet_topup` calls `process_business_payment`, migration `20261231099`, not yet in a
  release; before it, a top-up was booked as cash and the Payments balance did not move).
- **Pay back from a wallet** (Pay sheet, **Pay back**; was **Use wallet**). Wallet money handed back to the
  customer, by a chosen method: the wallet goes down and the money leaves that Payments balance and the
  books' money account (`process_wallet_spend`, `20261231099`, not yet in a release). Before, it was booked
  as the wallet paying a debt, even with no debt.
- **Add debt** (`customers.debts`): one server function, `adjust_customer_debt`, changes the balance,
  writes the ledger row and posts the books together (`20261231099`, not yet in a release). Money in the
  wallet pays the new debt at once. A balance can't be typed into a customer any more: every role is
  refused, and a new customer starts at 0.
- **Message customers** (`communication.send`): send a message to groups of customers. The message
  can use variables such as the customer's name. A draft can be written with the AI assistant.
- **Erase a customer's details** on request (`customers.erase`). The name, phone and address are
  removed. The sales and money records stay, as the law requires them to.

### 3.2 Marketing

<!-- fig -->
![Marketing](../images/screens/marketing.jpg)

*Figure 9: Marketing (demo shop).*

Campaigns and adverts shown on the customer website and sent by email. A campaign has creatives
(pictures or video), placements (where it shows) and a schedule. The figures show impressions,
clicks and conversions.

A campaign open for editing has the same floating bar as the Website screens: Save changes (with
Undo changes), Open on my website, and Publish (or Pause or Resume, by the campaign's status).
Copy, Back to draft, End now, Archive and Restore are in the details that open when you tap the
status. Publishing and the other status changes wait until the changes are saved
(`src/features/marketing/CampaignEditor.tsx`). This is in the code after release 1.15.0.

The campaign form is in steps (not in a release yet): **Details**, **When**, **Button and offer**,
**Products** and **Creatives**, with Back and Next under each. Tap a step to jump to it. A new
campaign is made with **Create campaign** on the last step; Creatives opens once it exists
(`src/components/shared/Steps.tsx`).

Canva can be connected per person (the person's own Canva account) to make creatives at the right size.
Connecting and disconnecting is in Settings → Canva (not in a release yet); Studio keeps the designing.

### 3.3 Promotions & Points

<!-- fig -->
![Promotions & Points](../images/screens/promotions.jpg)

*Figure 10: Promotions & Points (demo shop).*

- **Promotion codes**: a code a customer types at the till or on the website. A code has a value,
  a start and end, the products or categories it applies to, and a limit on uses. Codes are
  switched off or archived, not deleted. The New promotion form is in four steps (not in a release
  yet): **Type and code**, **Discount**, **Who and what**, **When and rules**; Save is on the last
  step (on every step when changing an existing code). A promotion code's discount is posted to the
  books on its own line, Promotion discounts (`acc_post_source`, source `sale`).
- **Referrals**: a customer refers a friend. Both sides can be rewarded, and what the rewards cost is
  shown in the books (source `referral_reward`). The programme form is in four steps (not in a release
  yet): **Rewards**, **First purchase**, **Timing**, **Limits**.
- **Points**: earned on purchases and paid debts, and used against sales. Points are never cash.
  Without the Promotions add-on (not in a release yet), sales earn no new points, but points a
  customer already has can still be used at the till (migration `20261231055_addons_keep_finishing.sql`).
  Points are switched on or off, and their value (in KSh per point) is set here (`loyalty.configure`).

Every box and figure on this screen, and what each one changes, is explained in the field guide
[Promotions & Points](guides/promotions-and-points.md) (PDF: `pdf/guides/promotions-and-points.pdf`).

The advisor card on this screen reads these figures and suggests what to change. It shows its
reasons, and it does not change anything itself.

### 3.4 Regular Orders

<!-- fig -->
![Regular Orders](../images/screens/regular-orders.jpg)

*Figure 11: Regular Orders (demo shop).*

Customers who order on fixed days. One scheduler handles every standing order:

- each weekday can have its own amount;
- a customer's request for a regular order must be approved by the owner;
- when a regular order is delivered, it becomes one sale;
- if it is not done on its day, the staff are alerted;
- orders can be paused and resumed, with the history kept.

### 3.5 Feedback

<!-- fig -->
![Feedback](../images/screens/feedback.jpg)

*Figure 12: Feedback (demo shop).*

Customer reviews and complaints from the website and the till. Reply to them (`complaints.reply`).
The Insights button gives one AI summary of the open feedback. Feedback can be archived, and it
is never deleted.

## Part IV: Stock

### 4.1 Inventory

<!-- fig -->
![Inventory](../images/screens/inventory.jpg)

*Figure 13: Inventory (demo shop).*

<!-- fig -->
![Inventory on a phone](../images/screens/phone-inventory.jpg)

*Figure 14: Inventory on a phone (demo shop).*

Products, categories, prices and stock levels per branch. Add a product, set its unit, cost and
selling price, and its reorder level.

Not in a release yet (`src/features/InventoryView.tsx`): a new product starts with empty boxes, so
every figure is typed. The boxes are named for what they mean: **Selling price** (what the customer
pays), **Buying cost** (what you paid for one; empty counts as 0) and **Low-stock warning at** (1 or more,
unless made to order). There is no stock box: a new product starts at 0, and stock is added after saving with
**Adjust stock**, then **Restock**, which records what it cost (not in a release yet). Each product in the list shows
**Sells at** its price and **In stock** with its warning level. Low-stock alerts appear here and can be sent to a supplier as
a stock request.

**Restock from supplier** (Adjust stock on a product) adds stock you bought: the supplier, the cost
of one and how it was paid. It records the purchase, the goods received, the supplier's bill and the
payment, so the books and the Payments balance move with the count. It is on **every plan** (not in a
release yet) and needs a role that may adjust stock and record purchases. **Not paid yet** (owed to
the supplier) is offered only with the Buying add-on, because the bill is paid on the Buying screen
(`src/features/InventoryView.tsx`, migration `20261231045_restock_every_plan.sql`).

Stock changes only through a recorded movement: a sale, a receipt of stock, a transfer, an
adjustment, a wastage, or a stock count. Each one appears in Stock History with who made it. The
database refuses a stock number written straight into a product (`fn_guard_direct_books_write`,
`20261231099`, not yet in a release).

**Stock value follows the cost** (`20261231099`, not yet in a release). Stock on the shelf is worth
count x cost, and the books' Stock account matches it:

- Changing a product's **Buying cost** while it has stock posts the difference (stock x change in cost).
- **Restock from supplier** or receiving a purchase at a price other than the cost, and sending stock back
  to a supplier at another price, post the difference between the price and the cost.
- A supplier bill that comes in higher or lower than what was received posts the difference to **Stock
  losses & count differences**, not to Stock.

Each of these is a **Stock value** line in Stock History (quantity 0, the amount in the books) and
an entry Stock / Stock losses & count differences.

Products can be imported and exported as spreadsheets (`products.import`, `products.export`).

**Categories** (button above the list; needs `products.manage_categories`). Add a category,
rename it (its products move with it) or delete it. Each row says how many products it has. A
category can be deleted only when no product is in it: move those products to another category
first. The database refuses it too (not in a release yet: migration
`20261231086_category_delete_in_use.sql`; `src/features/InventoryView.tsx`).

**Codes** lists every product's code; its **Stickers** tab prints product stickers on plain A4 to cut
out. Type how many stickers of each product (up to 999), pick a size (Small 40 a page, Medium 24,
Large 10), what each sticker carries (QR + bar code, QR code or bar code) and whether it shows the
price. **Download stickers** saves one PDF with grey cut lines; print at actual size. Both marks hold
the product code the till scanner reads (`src/components/products/ProductCodesSheet.tsx`,
`src/services/productStickers.ts`). Not in a release yet.

Label printers (not in a release yet): choose **Label printer** instead of **A4 sheet**, then **Bar code
50 x 25 mm** or **QR code 25 x 25 mm**. The PDF has one sticker per page at the label's own size, with
no cut lines. The QR label has the code under the QR code and no price.

#### Packs and pieces (not in a release yet)

One product can be sold, bought and counted both as single pieces and in packs: eggs by the egg
or by the **Tray (30)**, tablets by the tablet or by the **Box (100)**. Stock is always kept in
pieces; a pack moves its number of pieces. Each pack has its **own price**. A single piece always
sells at the product's selling price (`src/components/products/PacksEditor.tsx`, migrations
`20261231090` to `20261231094` and `20261231097`).

- **Set up:** Inventory, edit the product, **Packs** (shown for products sold to customers that are
  not made to order, and needs `products.update`). Type the name (up to 30 letters), how many pieces
  are in it (2 or more, whole), its price and, if it has one, its own barcode, then **Add pack**. A
  warning shows when the pack costs more than its pieces one by one; it can still be saved.
- **Half and quarter litres (or kilos):** count the product in the smaller unit first. Change its unit
  from L to ml (or kg to g) in the product's **Unit** box; stock, cost and price change with it
  (10 L at KSh 160.00 becomes 10,000 ml at KSh 0.16). Then add packs **1 L** (1000) at KSh 160.00,
  **Half** (500) at KSh 80.00 and **Quarter** (250) at KSh 50.00. Quantities keep 1 decimal, so a pack
  of 0.25 L is refused. The Packs box says this for a product counted in L or kg that has no packs yet
  (`smallerUnit` in `src/components/products/PacksEditor.tsx`). The change is refused when the cost or
  price of one ml would need more than 2 decimals (change the price first). A saved
pack's barcode can be changed or cleared in its own box; the database still refuses a barcode another
product or pack already has. Only a
  product counted in pieces, or by weight or volume, can have packs; for any other unit the box says
  to change the unit to piece first. Removing a pack leaves old sales as they were. While a product
  has packs its unit can't be changed (remove the packs first), and a made-to-order product sells by
  the piece only.
- **Stock** shows in the biggest pack that fits, then loose pieces: **4 Tray + 12 egg (132)**, in the
  product list, on the product and in the Stock Report (opening and closing).
- **Till:** tapping a product with packs asks **Piece or pack** (`src/components/products/PackPicker.tsx`);
  for a product counted by weight or volume the first choice names the unit (**1 ml**, **1 kg**), not Piece.
  Scanning a pack's own barcode adds one pack, in the search box and in **Scan products** (with a
  scanner or the camera), where a tray and loose eggs are listed apart. A tray and loose eggs are two
  lines, each at its own price, and together never more than the shelf holds; a held cart brought back
  is cut to fit the same way. Packs sell whole: a pack line's quantity box takes whole numbers only.
  The till refuses a tray when
  fewer eggs are left than it holds. Receipts, the emailed receipt, quotes, orders and invoices name
  the line **Eggs, Tray (30)**. A refund of 1 of 2 trays gives back 30 eggs and 1 tray's price; packs
  are refunded whole. **Sell in POS** on a quote keeps its trays at the quoted price. A sale rung up
  offline still saves if its pack was removed before it synced.
- **Adjust stock**, **Stock Transfers** and **Recipes** have a **Count in** choice: type 3 trays and 90
  eggs are saved. A recipe keeps only the pieces, nothing about the pack.
- **Buying:** a purchase line can be **Bought as** a pack (a box of 100). The line counts boxes at a
  price per box; receiving it adds the pieces at a cost of box price divided by its size.
- **Promotions** count pieces: a "buy 12 eggs" offer counts a tray as 30.
- **KRA eTIMS** is sent pieces: 2 trays of 30 at KSh 450.00 go as 60 eggs, for the same money. The
  KRA monthly file names the line **Eggs, Tray (30)** (`kra_tax_lines.item_name`).
- **Online shop:** see Part XI.

Not done in packs: the regular order day editor still counts pieces. Not yet tried in a browser on
the test project.

### 4.2 Stock History

<!-- fig -->
![Stock History](../images/screens/stock-history.jpg)

*Figure 15: Stock History (demo shop).*

The timeline of every change to stock: what changed, by how much, why, and who. Use it to check a
number. Records here are never deleted. Each row shows the product's name as it is now, so a renamed
product shows its new name on its old rows too (on the test app, not yet in a release). Sales Log
does the same for the name and unit of each line; the price and cost charged stay as sold.

### 4.3 Stock Transfers

<!-- fig -->
![Stock Transfers](../images/screens/stock-transfers.jpg)

*Figure 16: Stock Transfers (demo shop).*

Moving stock between branches of one company:

1. The sending branch records a transfer out at cost. Stock leaves that branch.
2. The receiving branch records it received. Stock arrives.
3. Until it is received, the stock is *on the way*.
4. A shortage is recorded against the transfer and settled by the sending branch.

A transfer is not a sale. It is not counted as sales or profit. A branch that only needs stock can
ask for it (`inventory.request_transfer`) without sending any.

Who can receive: anyone with Accept stock arrivals (`inventory.receive_stock`). Since migration
`20261231103` (not yet in a release) a Cashier has it by default, so the till can confirm what
arrived; an owner can take it away on the Roles screen. A Cashier still can't restock from a
supplier, which also needs `purchases.create`.

### 4.4 Ingredients and Recipes

<!-- fig -->
![Recipes](../images/screens/production.jpg)

*Figure 17: Recipes (demo shop). Picture taken before the screen was renamed from "Recipes & ingredients".*

**Ingredients screen** (Stock group, below Recipes; since v1.34.0: migrations
`20261231081`-`082`; on phones and tablets it is in the menu's Stock tab only from the next release,
it was in the computer sidebar alone before (`MOBILE_TABS` in `src/app/navConfig.ts`); shown when the plan has
Recipes and ingredients and the person has See ingredients; `src/features/InventoryView.tsx` with `kind="ingredients"`,
`src/components/ingredients/`). Things you buy to cook with, such as rice, beans, flour and cooking
oil, live here and not on the Products list. They never show on the till, Quick Sale, regular
orders or the website, and a sale of one is refused.

- **Add ingredient** asks only for: name, unit, cost, low-stock level, reorder amount and main
  supplier. There is no price, picture, category, barcode, VAT or website setting. A new ingredient
  starts at 0 stock (`src/components/ingredients/IngredientSheet.tsx`); add its stock afterwards with
  **Adjust stock → Restock**, which records what it cost and goes into the books.
- Ingredients still get restocking, stock counts, wastage, low-stock alerts, reorder suggestions and
  supplier orders, the same as products. In Buying their category shows as "Ingredients".
- **A product you also cook with (milk):** it stays one product, on Products, with one stock (not yet
  in a release: migration `20261231100`). A recipe takes it straight from the milk the till sells,
  so there is nothing to order or move separately. Making 20 L of mala takes 20 L off fresh milk the
  moment the batch starts; the till can't sell that milk any more. Until this change a separate
  "kitchen" copy had to be filled with **Move to ingredients** first, and the stock report showed the
  milk moved there as short. Every kitchen copy is folded back into its product by the migration
  (its stock returned at its cost, its recipe lines pointed at the product), and the move buttons are
  gone.
- Example: 250 L of milk at KSh 55.00. A mala batch of 20 L takes 20 L (KSh 1,100.00) off the milk;
  completing it adds the mala at KSh 1,100.00. The till sells the other 230 L as milk. (A case in
  `supabase/tests/production/one_shared_stock_test.sh`.)
- An ingredient's cost and unit can be typed only while its stock is 0. After that, restocking sets
  the cost, so the books never disagree with the shelf.
- **Permissions:** `ingredients.view`, `ingredients.create`, `ingredients.edit` and
  `ingredients.delete`. Someone with only Ingredients access sees ingredients but never
  a product for sale or its selling price (the database checks this too). Manager has all four.
  Cashier, and any role that could see stock or recipes, has `ingredients.view`.

**Recipes** (bill of materials): what goes into a product, per batch. A recipe line can use any
counted product: an ingredient (potatoes) or a product you also sell (milk). It can't use a
made-to-order dish, which has no stock, or the product the recipe makes (not yet in a release:
`fn_bom_line_rules`, migration `20261231100`; the picker shows "for sale" or "ingredient" under each
name). A production batch uses the ingredients and adds the finished product to stock. (Since v1.33.0: migration
`20261231074`, `src/utils/recipes.ts`.)

- **Edit** (not in a release yet; needs `bom.update`): on a recipe, or in its menu in the list. It
  opens the same form filled in; **Save changes** replaces the name, product, batch size and every
  ingredient line at once (`update_bom`, migration `20261231087_edit_recipe.sql`). Batches already
  made keep what they used; later batches use the new lines.
- **One batch makes**: the recipe is for one batch, for example one pot that makes 20 plates. Making
  40 plates takes every ingredient twice.
- **Units**: each line can use any unit that converts with how the ingredient is counted. "500 g" of
  flour counted in kg takes 0.5 kg; ml and L convert the same way. A unit that doesn't convert (kg
  of flour as "pieces") is refused when the recipe is saved.
- **Small amounts**: quantities have one decimal. If an amount can't be taken to one decimal (40 g of
  salt counted in kg is 0.04 kg), the batch is refused and the screen says to count that ingredient
  in g or ml (change its unit on the Inventory screen).
- **Waste %**: the extra taken for waste is recorded as waste, so it shows as a stock loss in the books.
- **How much came out** (not yet in a release): **Complete Batch** asks how much really came out,
  filled in with what was planned. 20 L of milk may make 19 L of mala: type 19 and 19 L are added.
  The ingredients still cost the same, so each litre costs more (KSh 1,100.00 / 19 = KSh 57.89). The
  batch keeps what was planned, and the stock history row says "(planned 20 L)". If nothing came
  out, cancel the batch instead. The **Complete** button on Unfinished work adds what was planned.
- **Cost**: when a batch is completed, the cost of what was made becomes the average of what was on
  the shelf and what the batch's ingredients cost. A sale then takes that cost, so the books' Stock
  keeps matching the shelf. While a batch is In progress, its ingredients are off the shelf but still
  counted in the books' Stock until it is completed or cancelled.

**Dishes made to order** (Inventory, product form; since v1.33.0: migration `20261231078`,
`src/components/products/ProductSaleSwitches.tsx`). In v1.33.0 the product form also had a "Sold to
customers" switch. On the test app (not yet in a release) it is gone: ingredients are added on the
Ingredients screen instead.

- **Made to order**. For a dish you don't count, such as a plate of pilau. The till
  never says it is out of stock. Each sale takes the dish's recipe off its ingredients (the latest
  recipe for that dish, per batch, with its waste %), and the dish costs what those ingredients cost,
  so profit per plate is real. Removing the sale gives the ingredients back. A refund "back to stock"
  puts nothing back, because cooked food can't be sold again. A dish with no recipe sells and takes
  nothing.
- If an ingredient runs short, the sale still goes through: it takes what is left down to 0 and the
  stock history row says how much was missing.
- To switch on Made to order, the product's stock must be 0 first (count it to 0), so its value
  leaves the books. A made-to-order dish has no low-stock level and can't be made in batches.
- A made-to-order dish can't take stock: Restock, goods received or a transfer into it is refused
  with "... is made to order". To stock it, switch Made to order off first (on the test app, not yet
  in a release).
- A product for sale that also goes into a dish (milk into tea) is taken from the same stock the till
  sells (not yet in a release; between v1.34.0 and this change it had to be moved to the kitchen
  first).
- Ingredients are taken to one decimal per sale. A dish recipe whose amount for one item can't be
  counted that way is refused when it is saved, and when Made to order is switched on: 10 g of sugar
  counted in kg is 0.01 kg, and the message says to count sugar in g. Count small amounts in g or ml
  (oil in ml, not L). Not yet in a release (`fn_dish_line_problem`, migration `20261231100`).
- Example: a plate of chips takes 0.3 kg of potatoes and 50 ml of oil. Ten plates take 3 kg and
  500 ml.
- A made-to-order item can't go into a recipe, and a product that is in a recipe can't be switched
  to Made to order.
- **Short at the till** (not yet in a release): when a dish's ingredients can't make one more, its
  card on the till shows "Short: Potatoes" and adding it says how much is needed and left. It still
  sells (`dish_shortages`, `src/services/dishShortages.ts`).

**Units of measure** (Inventory, *Sold by*): pick a unit from the list, or type one that isn't
there ("debe", "sachet"). kg and g, L and ml, metre and cm, and dozen and piece convert by
themselves; any other unit only matches itself. Changing a product from kg to g (or L to ml) also
turns its stock, minimum stock, reorder levels, cost and prices into the new unit
(`change_product_unit`). It is refused when a price or cost can't be written to the cent in the new
unit (KSh 155.00 a litre is KSh 0.155 a ml). Changing to a unit of another kind (Litres to piece, to
fix a wrong unit) only changes the name.

## Part V: Buying and deliveries

### 5.1 Buying

<!-- fig -->
![Buying](../images/screens/buying.jpg)

*Figure 18: Buying (demo shop).*

Suppliers, purchases and supplier bills.

- **Suppliers**: details, the products they supply, prices, and their statement.
- **Purchases**: a purchase is made, sent for approval if the company's rules ask for it, then
  received. Receiving puts stock into the branch and posts the purchase to the books.
- **Suggested purchases**: low stock with a suggested quantity and supplier. A purchase is raised from them.
- **Supplier bills**: the bill a supplier sends, matched to what was received, then paid. A payment
  to a supplier is a money movement and is recorded in Payments.
- **Returns to supplier**: stock sent back is posted to the books as a return.

A purchase above the approval limit for a role needs an approver. Limits are set per role in Roles.

Suppliers can sign in to the **supplier portal** (role Supplier). They see only their own orders,
price requests, deliveries, statement and the stock requests sent to them. They do not see any other
supplier, nor the company's money.

### 5.2 Deliveries

<!-- fig -->
![Deliveries](../images/screens/deliveries.jpg)

*Figure 19: Deliveries (demo shop).*

The rider and delivery screen: open deliveries, assigned riders, delivery zones and trips.

- A delivery can be assigned to a rider and completed by the rider.
- A trip can carry several deliveries. A rider is paid once per round, not once per delivery.
- Each trip, and each group before it is made, shows what the customers paid for delivery, what the
  rider gets and the difference: "Customers paid KSh 400.00 for delivery, rider gets KSh 200.00. Shop
  keeps KSh 200.00." The difference is already in the books: each delivery fee is sales income and the
  trip pay is rider pay spending, so nothing else needs recording (`src/components/DeliveryTripsBoard.tsx`).
- A delivery the rider was already paid for can't join a trip, and a trip the rider was paid for can't
  be undone or have its pay changed; its card says so. To change it, remove the payment on Riders to
  pay, change the trip, then pay again. The database refuses it too (migration
  `20261231110_trips_after_rider_paid.sql`, not yet in a release).
- Rider pay is an expense on the day it is owed, and is paid later through Payments → Rider bills.
  Paying a rider later is one record that clears the debt.
- Paying a rider by M-Pesa, Airtel Money or Bank needs the code of the money sent (the M-Pesa or Airtel
  code, or the bank reference). **Pay** stays off until it is typed; the code shows on the payment, and
  one code pays one thing (not a second payment, not a sale's code). Cash, petty cash and Card need no
  code. Migration `20261231107_rider_pay_code_cashier_view.sql` (not yet in a release).

Riders see only their own deliveries and zones.

## Part VI: Money

### 6.1 Payments & Expenses

<!-- fig -->
![Payments & Expenses](../images/screens/payments-expenses.jpg)

*Figure 20: Payments & Expenses (demo shop).*

The money screen. Its tabs depend on your permissions:

| Tab | What it shows |
|---|---|
| Payments | Money in, by method, and the balance of each money account |
| Card payments | Card and link payments taken through Paystack, any paid one whose sale was not saved, and what Paystack has paid out (payouts not yet in a release) |
| Expenses | Spending. Add an expense with its category, amount, and who it was paid to |
| Voids and refunds | Sales voided or refunded, and the money that moved |

A method is switched on or off in Settings → Payment methods. A switched-off method does not appear at the till.
Connecting M-Pesa (Daraja), Airtel Money and Paystack is done in Settings (not in a release yet; before
that change these were the M-Pesa, Airtel Money and Cards tabs here). Till money still shows on the
Payments tab and on Unclaimed; prompts are sent from Payment Prompts.

Every balance on this screen is the sum of the records behind it. There is no separate
balance kept by hand.

**Expense categories** (Expenses, **Categories**; not in a release yet,
`src/components/payments/ExpenseCategoriesSheet.tsx`). Add a category, switch one off to hide it from
**Record expense**, rename it or delete it. Rename needs `expenses.update`; delete also needs
`expenses.delete`. A category that any expense uses can't be renamed or deleted, because each category
is its own account in the books and its expenses keep its name; switch it off instead. Each row says
how many expenses use it. The database refuses it too (migration `20261231086_category_delete_in_use.sql`).

**Paystack balance** (not yet in a release). Money Paystack collects (cards, links and prompts) counts as
**Paystack (not paid out yet)** until Paystack pays it out. Then it moves to Bank or M-Pesa by itself, as
chosen in Settings → Paystack. Paystack's fee on each payment is recorded by itself as an expense in the
category **Payment fees**. It is the business's cost, never added to the customer's price, and it can't be
edited or deleted. The sale and the receipt still say M-Pesa, Airtel Money or Card. Payments from before this
change keep counting in Card and have no fee recorded.

### 6.2 Unclaimed Payments

<!-- fig -->
![Unclaimed Payments](../images/screens/unclaimed-payments.jpg)

*Figure 21: Unclaimed Payments (demo shop).*

Money that reached the company's M-Pesa till or paybill but is not yet matched to a sale or a
customer account. Each one must be matched (`payments.verify`) to a sale, a customer's account, or
treated as a payment received. Until matched, it shows as unclaimed.

### 6.3 Petty Cash

<!-- fig -->
![Petty Cash](../images/screens/petty-cash.jpg)

*Figure 22: Petty Cash (demo shop).*

Money taken from the till for small spending. Each withdrawal is a record with its category and
who took it. Categories can be edited by an administrator. Petty cash is counted in the cash balance.

Cash can't go below 0: petty cash, a cash expense, a cash supplier payment or a cash refund that needs more
cash than the app has recorded is refused with "Not enough cash: the app has KSh X in cash, this needs KSh Y".
Record the cash coming in first, count the drawer on Payments > Reconcile, or pay another way
(`fn_post_money_asset`, migration `20261231101`, not yet in a release). An expense must be more than 0, and
removing an expense on Payments & Expenses asks why, as Petty Cash does; the reason and who removed it stay
on the record (`remove_expense`, migration `20261231102`, not yet in a release). The owner's entries are saved
under their own name, not "Staff". Expense descriptions are kept as typed.

### 6.4 Finance & Accounting

<!-- fig -->
![Finance & Accounting](../images/screens/finance.jpg)

*Figure 23: Finance & Accounting (demo shop).*

Profit and loss, cash, who owes the company, what the company owes, VAT, and the books.

- **Profit** is what you sold minus what those goods cost you. Nothing else is taken off it.
  Expenses, points customers used and stock lost are taken off next, on a line of their own:
  **After spending** (`src/features/FinanceView.tsx`; not yet in a release). The daily table shows
  Sales, Cost, Profit, Expenses and After spending for each day.

- **Books** are double-entry. Every posting has equal debits and credits. Postings are made
  automatically from the record that caused them (sale, refund, expense, purchase, payment, and so on).
- **Trial balance, balance sheet and chart of accounts** are shown here.
- **Lock the books**: after a month is closed or VAT is filed, lock it up to a date. Nothing dated on or before the lock date can change; later corrections are booked after it.
- **Reconcile** compares the books with the money accounts and the supplier and customer statements.

- **Stock lost or found.** When a stock count finds less than expected (or goods are written off as
  damaged), the cost of the missing goods comes off what is left after spending as **Stock lost**. A count that finds more
  adds it back as **Stock found**. Home, the Finance summary and Profit & loss all count it the same
  way (migration `20261231069`, not yet in a release).

Figures in Finance are read from the same records as the rest of the app. If the figures on Home
and Finance differ, report it.

VAT figures appear only when the company is VAT registered (Settings → KRA → Tax status). A company on
Turnover Tax charges and shows no VAT. Before `20261231061` (not yet in a release) VAT needed a KRA
eTIMS connection instead.

**KRA monthly file** (not yet in a release, migrations `20261231061` and `20261231062`). Finance &
Accounting → **KRA** → **KRA monthly file** (needs `kra.view`) lists the last 12 months. Every sale, sales
invoice and refund is added the moment it is saved, offline sales when they sync. Each month shows its
sales, credit notes, and the VAT (or Turnover Tax due), and updates while the month runs. **Download**
saves the month's Excel file for filing on iTax: a summary, sales to buyers with a KRA PIN one by one,
the rest as totals per tax type, credit notes, and corrections from earlier months. Once a month has
ended, someone with `kra.manage` can **Mark as submitted**: its file is kept and its figures stop
changing; a sale that arrives later for it is filed in the next month's Corrections. Add a customer's
**KRA PIN** on Edit customer to have their purchases listed by name. The file is not an eTIMS invoice.
Its column headers have not yet been checked against the current iTax template; the file says so.

**VAT per product** (not yet in a release, migration `20261231058`). Add product and Edit product have
a **VAT** choice: VAT 16%, VAT 8%, Zero-rated or Exempt (`src/components/inventory/ProductVatFields.tsx`).
Products that existed before default to VAT 16%. The till works VAT out line by line at each product's
rate, so a basket of soda (KSh 100.00 + 16% VAT), plain milk (zero-rated, KSh 65.00) and vegetables
(exempt, KSh 50.00) comes to KSh 231.00 with KSh 16.00 VAT. Cart discounts, points and promo codes
lower each line's VAT in proportion (`cartVat` in `src/services/kra/vat.ts`). A price is saved as
typed. Leave **The price I typed includes VAT** off and VAT is added on top. Switch it on for a shelf
price: the customer pays exactly that price (not yet in a release, migration `20261231080`). With VAT
on, the till splits it into price before VAT plus VAT: KSh 230.00 at VAT 8% is 212.96 + 17.04, and two
are 425.92 + 34.08 = 460.00 (`cartForSale` in `src/services/kra/vat.ts`). With no VAT (not VAT
registered, or **No VAT** at the till) the customer pays KSh 230.00. The form shows both. Quotes
from the cart and regular orders work the same way. Each sale line keeps the VAT type it was sold with.

**Add product** starts with a stock of 0. Type the stock you really have, or add it later with Adjust stock.

## Part VII: Reports

### 7.1 Home

Your figures at a glance: sales, profit, cash, who owes, stock, and the trend. It also shows the
advisor card (Kim), which reads the company's figures and suggests what to look at. It explains its
reasons and changes nothing by itself.

Each figure is worked out from the records in the books, so Home and Finance agree.

**Profit** on Home is what you sold minus what it cost you. Below it, **After spending** shows what is
left once expenses, points used and stock lost are taken off (`src/features/home/metrics.ts`,
`afterSpending`; not yet in a release). The health colour and the advice read the after-spending figure.

**Still open** (not in a release yet) appears at the top of Home only when work started under an
add-on the branch no longer has is still open, and only the items your role may finish. Each line has
its button (`src/components/plan/UnfinishedWork.tsx`, migration `20261231055_addons_keep_finishing.sql`):

| Item | Buttons |
|---|---|
| Unpaid supplier bill | **Pay** (amount and how), **Void** (with a reason) |
| Goods ordered, not all received | **Receive all** |
| Goods received, no bill yet | **Record bill** |
| Stock on the way to this branch | **Receive** |
| Stock on the way from this branch | **Cancel** (the stock comes back) |
| Production batch in progress | **Complete** (adds what was planned), **Cancel** (the ingredients come back) |
| Regular order | **Stop** |
| Paid online order | The next step: preparing, then ready or out for delivery, then completed |

An add-on decides what can be **started**. Finishing, paying, cancelling and stopping what already
exists works on every plan.

### 7.2 Stock Report

<!-- fig -->
![Stock Report](../images/screens/stock-report.jpg)

*Figure 24: Stock Report (demo shop).*

A daily and monthly report per product: opening stock, received, sold, transferred, wasted, and
closing stock, with the money. The report can be sent to the owner (for example as a WhatsApp
message).

What it shows (not yet in a release: migration `20261231100`, `src/services/stockReport.ts`):

- **The branch** at the top, for example "Kaykays - Main branch" for a main branch with no place name.
- **Each branch a transfer went to or came from**, by name: "To Kaykays Zimmer: 50".
- **What was used, per batch or dish**: "Mala batch: 20", "Plate of chips: 3", instead of one
  "Used in production" line.
- **Items, not packs**: a tray of 30 eggs counts as 30 sold. Before, it counted as 1, so eggs showed
  29 short.
- **Status: Balanced**, or Expected, Closing and "Short: 0.5 kg" when the count is different.
- **Dishes made to order**: only how many were sold and what was paid; a dish has no stock.
- **Ingredients** are tagged, and "Short for dishes" says how many dish sales found one short.
- **Being made**: batches started but not completed by the end of the day, with how much and when
  they started. Their ingredients are already off the shelf.
- Moves to and from an old kitchen copy (before this change) have their own line, so those days
  still add up.

The text sent by WhatsApp uses WhatsApp's own marks (`src/utils/whatsappText.ts`): bold titles,
each part's figures in a fixed-width box so the amounts line up, and the date and branch, Balanced,
Short or Over and (in the shift report) Needs attention as quotes. Money keeps 2 decimals
(KSh 1,000.00). Every line in a box is at most 26 characters (`WA_WIDTH`), what fits the narrowest
common phone (360 dp), so WhatsApp never wraps a line and breaks the columns. A label too long to
share a line with its amount goes on its own line, with the amount under it, lined up with the
other amounts; a very long label wraps at a space. "Paid:" and "Not paid:" are headings, with each
method or customer on its own line under them. Each part starts with a full-width underline (26
fixed-width underscores) with a blank line above it and none below. The
end-of-shift report sent from the app uses the same layout (`shiftReportText` in
`src/services/shiftReport.ts`); the one the server sends on an automatic clock-out still uses the
older bullet layout. Not yet in a release.
Opening it needs `stock_report.view` and the Stock report module (migration `20261231021`, not
yet released; before, any of five report permissions opened it).

## Part VIII: Team

### 8.1 Shift

<!-- fig -->
![Shift](../images/screens/shift.jpg)

*Figure 25: Shift (demo shop).*

Clock in and out here, at the top of the Shift screen (`ClockBar` in `src/features/DashboardView.tsx`; until the
next release it was a bar on every screen). The app keeps your hours from the clock records. Other screens show
only *Still working?* and the notice that a shift was closed for you.

- The app asks *Still working?* after 15 hours. If nothing is answered it closes the shift after three
  minutes, and the hours are kept.
- Shifts appear on the shifts calendar with the staff schedule (`staff.schedule`).
- Reminders ring as alarms on the phone, even offline.

### 8.2 Workers

<!-- fig -->
![Workers](../images/screens/workers.jpg)

*Figure 26: Workers (demo shop).*

Staff: invite people by email with a role, change a role, remove someone, and see their working hours
and pay (`staff.pay`). A removed person keeps their past records.

**Branches they can work in** (not yet in a release; `src/components/staff/MemberBranches.tsx`, migration
`20261231070`). On a worker's record, when the company has more than one branch, tick each branch they may
work in. Each tick saves at once. The worker gets the same role there and switches branches from the top
bar without signing out. Needs `staff.update` in each branch changed; the owner's own branches are not
changed here.

## Part IX: Admin

### 9.1 Roles

<!-- fig -->
![Roles](../images/screens/roles.jpg)

*Figure 27: Roles (demo shop).*

What each role can see and do, as a grid of permissions. Changing a role changes what everyone with
that role can do. The database enforces the same rules.

Not in a release yet (`src/features/PermissionsView.tsx`): every switch saves by itself half a second
after the last tap; there is no Save button. Switching between roles is instant and a change still
waiting is saved for the role it was made on. **Use standard** puts a role back to its defaults. The
Owner always has everything; Admin has everything until the Owner changes the Admin role, and only
the Owner can (migration `20261231083_owner_edits_admin.sql`).

A Cashier sees no profit and no business email: Home (where profit is) and the email inbox are not in
the Cashier role, and since migration `20261231107` (not yet in a release) every business's Cashier role
has them switched off. An owner can still switch them on in Roles. Read Part I of the [Administration Guide](03-administration-guide.md) before changing a role.

### 9.2 Email

<!-- fig -->
![Email](../images/screens/email.jpg)

*Figure 28: Email (demo shop).*

Your company's mailboxes and emails:

- **Inbox**: messages sent to the company's addresses, and replies. Each person sees only the
  mailboxes their role allows (`email.inbox`). An email opens formatted, as the sender wrote it, with the
  earlier messages quoted under a reply folded behind a **...** button. Pictures from the internet load only
  when you tap Show pictures. The buttons on a conversation sit on one row in their own colours: green
  Done, blue Back to inbox, amber Unread, red Spam (`src/features/email/ThreadView.tsx`; not in a release yet).
  Opening an email marks it read for you at once, and the number on Inbox and on the menu goes down.
  Tap Unread to put it back.
- **Compose** (not in a release yet; needs `email.send_workers`, which Owner and Admin have): write an email to the
  people who work at the open branch. Choose everyone, roles or names; support and supplier logins never get it.
  Build the email from pieces (heading, text, picture, button, notice), move them up and down, and tap a value
  (first name, last name, full name, role, branch, company, phone, your name) to put it where the cursor is. The
  preview shows the email as the person you pick will see it. What you type saves to a draft by itself.
  **Send me a test** goes only to you. **Send** first shows how many people get it and who is left out: no email
  address, the address bounced, or no value for something the email uses (for example no last name). Send now or
  choose a time; a scheduled email can be cancelled, and its people are worked out when it goes. Each person gets
  their own email and does not see the others. **Sent** shows who got it, opened it, or whose address bounced.
  Save an email as a template to use it again. Answers arrive in the Team mailbox
  (`src/features/email/ComposeScreen.tsx`).
- **Settings, business address** (Business email add-on, not in a release yet): choose one name
  (3 to 30 letters, digits or hyphens; the app checks it is free and not reserved) and mail to
  `name@<platform domain>` reaches your inbox. `orders.name@...` goes to the Orders mailbox, and so on. After a
  change the old name keeps working for 60 days. Replies to your automatic emails then ask people to answer to
  this address, and so do replies you write in the inbox; **Mailboxes** shows the same addresses, each one tap
  to copy. Needs `email.manage_address` (`src/components/website/BusinessEmailAddressCard.tsx`).
- **Settings, mail on your own domain** (own-domain email add-on, needs the own web address and a sending domain
  added first; not in a release yet): press **Check**. The app looks up your domain's MX records and says what
  your domain does with mail today. If it already receives mail somewhere (for example Google), it warns you
  and suggests a sub-domain instead of changing it. Once the MX record points to our receiving address the
  status turns to *Receiving* and mail to `support@your domain`, `orders@your domain` and the other mailboxes
  arrives in the inbox. Needs `email.manage_domain` (`src/components/website/EmailReceivingCard.tsx`).
- **Mailboxes**: each address and which roles read it (tick the roles). On the platform side it also holds the
  domains that receive mail and a **Not filed** list of mail that arrived but could not be placed.
- **Templates**: the text of automatic emails (receipts, invoices, reminders). You can change the text;
  the layout and the sender details are fixed. What you type saves to a draft by itself (a chip shows
  *Saved to draft*) and new emails use it only when you press **Use these words**. On a phone a floating
  round button switches between the words and the preview; tap it again to come back (drag it out of the way).
  The buttons (back, **Restore default**, **Send me a test**, **Use these words**) sit in one row on top; on a phone
  the first three show as icons.
- **Automation**: which emails go out on their own, and when. Each group of emails (for example *Team and
  invitations*) has its own tab. A tab shows how many of its emails are changed and not saved; **Save** saves
  the changes from every tab, **Undo** drops them. Leaving the Automation screen without saving loses them
  (`src/features/email/AutomationScreen.tsx`). Not in a release yet.
- **Logs**: whether each email was sent, delivered, bounced or marked as spam. The icons beside the status
  filters open the search (address, name, subject, document number or kind of email) and refresh the list.
  Not in a release yet.

### 9.3 Audit Log

<!-- fig -->
![Audit Log](../images/screens/audit-log.jpg)

*Figure 29: Audit Log (demo shop).*

Who changed what, and when. The log cannot be edited or cleared. Each entry names what happened, the record, the
details (old value → new value), the time and the person. Press an entry to see all its details. Choose the period,
or press the filter button to see one kind of record.

**What is in it** (entries read this way from the version after v1.26.1, not in a release yet;
`src/services/operations.ts`, migration `20261231041`):

- products, categories, customers, suppliers, purchases, assets, files, delivery zones, recipes and expense
  categories added, changed or removed, with facts such as price, cost and phone for what was added;
- changes to a sale after it was made, and refunds by their credit note number;
- expenses added, changed or removed, with the amount. A worker's pay is never shown;
- staff details, roles, and that a PIN or pay changed (never the PIN or the pay);
- what a role can do: which permissions were given and which were taken away. The first save of a role after the
  update says only "Permissions saved".

**What is not:** being online, clocking in, a normal sale, or the points and balances a sale moves. Those have their
own records (Sales Log, Shift, the customer's page). Older entries that only said someone was online are left out of
the list.

**Undo this change** (not in a release yet; `src/features/AuditLogView.tsx`, migration `20261231028`). Open a
change to a product, category, customer, supplier, staff member's details, asset, delivery zone, expense or petty
cash category, or recipe, and press **Undo this change**: the fields it changed go back to what they were. A
record removed for good shows **Bring back**. You need the permission that edits that kind of record. Sales,
payments, purchases and stock are never undone here: remove the record and record it again. Stock, balances,
points, PINs and roles are never put back.

### 9.3a A customer's own data

On a customer's page, **More actions → Export their data** (needs `customers.export`, not in a release yet;
`src/services/customerExport.ts`) saves one Excel workbook of everything held about that customer: the profile,
and a sheet for each kind of record that names them (sales and their items, payments, debts, invoices, points,
messages). Use it when a customer asks what you hold about them. The export is logged.

### 9.4 Business

<!-- fig -->
![Business](../images/screens/business-management.jpg)

*Figure 30: Business (demo shop, before the tabs).*

The screen is in tabs (`src/features/business/BusinessScreen.tsx`; migration `20261231042`, not yet
released; the picture shows the older single page). The tab row scrolls sideways on a phone.
**Plan**, **Add-ons** and **Payments** show for the company owner only.

| Tab | What it shows |
|---|---|
| **Overview** | Company, plan and status; paid to, next bill, auto-renew and add-ons; bars for branches, team and storage used |
| **Plan** | The plan and its dates, the next bill line by line, **Renew**, **Change plan**, **Renew automatically**, **Cancel subscription**, what the plan includes |
| **Add-ons** | The add-ons the company has, the price and last day of each, **Stop** or **Keep**; then **Not in your plan**, where several can be ticked and paid together. **Stop** first lists what the add-on still has open in any branch (not in a release yet); those stay finishable from Home |
| **Payments** | Anything to pay, then every payment made. Each opens to its breakdown, the first and last day it covers, and **Download receipt** (PDF) |
| **Settings** | Branches, the branch's name and details, contacts, VAT, logo, cover and colours |
| **Support** | Messages with platform support, and letting support into this branch |

**Paying by card or Google Pay / Apple Pay** (not yet released; `PaymentResultSheet.tsx`). **Pay** opens
Paystack's page: in the same tab on the web, over the app on the phone, in the browser on the computer.
After you pay, or press Cancel there, you are back in Denso POS on the tab you left, with the result:

| Result | What it shows |
|---|---|
| **Payment received** (green) | The amount and the dates covered; **See receipt** opens Payments |
| **Not paid** (red) | Paystack's reason; **Try again** opens the ways to pay |
| **Payment cancelled** (grey) | Nothing was taken; **Try again** |
| Waiting (amber) | The time left, **Refresh payment** and **Cancel** |
| **Can't check yet** (grey) | No internet; **Refresh payment** |

When a card is refused, Paystack keeps its page open so you can try another card. If you close the page
instead, the result shows the next time you open Denso POS (kept for 24 hours). On some computers the Denso POS
icon flashes instead of the window coming forward.

The colour beside the plan says where the company stands: green paid, amber due within 7 days or in the
grace days, red not paid or view only, blue trial, grey suspended.

**What is paid, and when**

| You | You pay | It runs |
|---|---|---|
| Renew | The plan and every ticked add-on, in full | From the due date, for the time you chose |
| Untick an add-on when renewing, or press **Stop** | Nothing for it | Until the due date |
| Buy an add-on | Its price for the days left | Today to the last paid day; then it renews with the plan |
| Move to a bigger plan | The new price for the days left, less what is not used of the old one | From today; the due date stays |
| Change monthly to yearly | A full year, less what is not used | A year from today |
| Move to a smaller plan | Nothing now, nothing refunded | From the due date; **Undo** until then |

- **Renew** opens 30 days before the due date, or 7 days before when a month or less was paid last.
  Until then the Plan tab shows the date it opens. After the due date it is always open.
- The set-up fee is charged once per company, never on an upgrade.
- A renewal paid early with fewer add-ons can't be changed again until it starts.
- **Renew automatically**: the saved card is charged on the due date, after an email 7 and 1 days
  before (yearly) or 3 and 1 days before (monthly). Plans and add-ons are paid
  by card and the card is kept, so a subscription always has one (not in a release yet; M-Pesa shows
  only while cards are switched off in the Console). A failed charge is tried again 1, 3 and 5 days after the date.
- **Remove card** warns first that the automatic renewal will fail. With no card, the Plan tab keeps a
  warning with **Link ... again** (the removed card, for 30 days) and **Connect a new card**, which opens
  the renewal. A new card is connected by paying with it, so it waits until renewing is open (not in a
  release yet).
- A smaller plan is refused while the company has more branches or team members than it allows.
- **Cancel subscription**: nothing more is charged or refunded; the company works in full to the last
  paid day. Paying again undoes it.
- Payments made before this version may say "Add-ons not recorded".

### 9.5 Settings

<!-- fig -->
![Settings](../images/screens/settings.jpg)

*Figure 31: Settings (demo shop).*

Settings is in four groups (`src/features/settings/sections.ts`; the four-group layout is not in a
release yet). You see only the sections your role can change. A role that can change none of them does
not see Settings at all. Other screens have a **Settings** link that opens the right section.

| Group | Section | What it is for | Needs |
|---|---|---|---|
| Payments & connections | Payment methods | Switch Cash, M-Pesa, Card, Bank or Airtel Money on or off | `payments.configure` |
| Payments & connections | M-Pesa (Daraja) | Daraja keys, till number, registering the till with Safaricom | `settings.integrations` |
| Payments & connections | Airtel Money | Airtel Africa developer keys | `settings.integrations` |
| Payments & connections | Paystack (cards and mobile money) | Connect a Paystack account in six steps; cards online, M-Pesa and Airtel prompts without your own Daraja, where Paystack pays you, card reader | `settings.integrations` |
| Payments & connections | KRA | Tax status (VAT registered with KRA PIN, or Turnover Tax and its rate), which decides VAT; with the KRA eTIMS automatic add-on, sending each sale to KRA through DigiTax (not yet in a release) | `kra.manage` or `settings.integrations` |
| Payments & connections | AI assistant | Whether the business uses AI, and for what (on or off per use) | `settings.integrations`, AI in the plan |
| Payments & connections | Canva | Connect or disconnect Canva for advert designs | `marketing.manage`, online store in the plan |
| Documents | Receipts & printing | Paper, shop details, messages, codes and printers | `settings.tax` |
| Documents | Invoices | Layout, texts, payment details and the stamp | `settings.tax` |
| Online selling | Selling online | Delivery, delivery fee, minimum order, website assistant and website prices | `website.manage`, online store in the plan |
| Data | Export data | Download your records for a period as a spreadsheet. **Everything** (needs `export.data`, not in a release yet) builds one ZIP of every record of every branch from the first day, plus uploaded files; you are emailed a link that works for 7 days, at most 3 a day. **Bring back from a ZIP** (not in a release yet) loads such a ZIP back: tick products, customers, suppliers, staff details, recipes, categories, zones or assets, press **Check** to see what is missing or changed, then **Bring back**. Nothing is removed; sales, payments, stock, debts and points are never brought back; each change can be undone in the Audit Log | `settings.storage` or `export.data` (Bring back also needs the kind's edit permission) |
| Data | Storage & old records | Storage used against the plan. Clear old crash and backup logs. Sales and money records are never cleared. | Owner or admin |

Notifications, device permissions (camera, location, Bluetooth), the guided tour and signing out are on
**Profile**, because they belong to you and this device, not to the business.

### 9.6 Maintenance notices

Not in a release yet (`src/components/maintenance/MaintenanceBanner.tsx`, migration `20261231026`). When the
platform plans maintenance, a line at the top of every screen says when, at least 24 hours ahead, and every
owner and staff member with an email is emailed (again 1 hour before). You can hide the line until the last
hour. During the window the app is **read-only**: you can look at everything, but nothing can be saved, and a
save says "Read-only until 23:30: <reason>". Sales waiting on a phone without a connection stay waiting until it
ends. Payments that come in (M-Pesa, Airtel, card) are still recorded. Your online shop shows its products but
says ordering is paused. When it ends you get an email and a "Maintenance is over" line for an hour. A short
restore can close the app completely for its minutes; the screen then says until when.
| Sign out | End your session on this device |

A device left unused for 12 hours signs itself out (not yet in a release): sign in again to carry on. Unsent
offline sales are kept. Order alerts stop on that phone until you sign in.

## Part X: You and the app

### 10.1 Assistant

<!-- fig -->
![Assistant](../images/screens/assistant.jpg)

*Figure 32: Assistant (demo shop).*

Ask questions about the business in plain language. It reads the company's figures with your own
access, so it can show you only what you may see. It can draft messages, quotes and promotions.
A draft appears as a card in the chat; nothing is sent or changed until you confirm it.

The assistant is on or off per use in Settings → AI assistant. The company does not choose the AI
provider; the platform sets it up.

### 10.2 Notifications

<!-- fig -->
![Notifications](../images/screens/notifications.jpg)

*Figure 33: Notifications (demo shop).*

Alerts and messages for you: low stock, a delivery not done, a payment received, a reminder, an
invitation. Accept an alert to stop it ringing on your other devices.

Not in a release yet (`src/features/NotificationsView.tsx`, `src/components/notifications/NotificationDetail.tsx`):

- The list shows two lines of each notification; an orange dot marks an unread one.
- Tap one to open it. The full text scrolls, and the buttons stay at the bottom: **Ask supplier** and **Open**
  where they apply, then **Archive**, **Mark read** or **Mark unread**, and **Delete**.
- Tapping a pop-up opens that notification. Swipe a row for quick actions; hold it to select several.
- **More options > Notification tone** has six tones: Default, Chime, Ding, Bell, Alert and Marimba. The choice
  is for this device. On an Android phone it also applies to notifications that arrive while the app is closed.

How loud each notification is (not in a release yet, migration `20261231072`,
`src/components/NotificationSettingsPanel.tsx`):

- Every kind of notification is **Ring**, **Sound** or **Quiet**. Ring is loud until someone accepts it:
  shift reminders, a rider's new delivery, a new online order, an online payment to check and a delivery not
  done. Sound is a normal alert. Quiet goes in the list without a sound.
- Quiet from the start: payment received, delivery completed, stock transfers, reorder ideas, sales reports,
  AI tips, account activity and system updates. Everything else makes a sound.
- **For me** sets Sound, Quiet or Off for each group. You can make a group quieter than the business, not
  louder. Account and security can't be Off.
- **For everyone here** (people allowed to change settings) sets Sound or Quiet for each kind for the
  whole business. Kinds that ring show "Rings until accepted" and can't be changed.
- A second alert of the same kind within 2 minutes arrives without a sound and replaces the first one on the
  phone, titled "(+1 more)". A phone makes at most one sound every 30 seconds; others arrive silently
  (`supabase/functions/send-fcm/pushPlan.ts`). Silent arrival on Android needs the newest app; older ones still sound.
- One sale that leaves several products low makes one alert, for example "3 products running low".
  Not tried on a phone yet.

### 10.3 My Profile

<!-- fig -->
![My Profile](../images/screens/my-profile.jpg)

*Figure 34: My Profile (demo shop).*

Your first and last name, phone, picture and PIN, your password, and sign out. The last name is optional.

Not in a release yet (`src/features/ProfileView.tsx`): the screen has three tabs. **Profile** holds your
details, the guided tour and your emails; **Notifications** your alert settings and this device's
permissions; **Clearances** everything your role may do. The settings button on Notifications opens
the Notifications tab.

### 10.4 About this app

<!-- fig -->
![About this app](../images/screens/about.jpg)

*Figure 35: About this app (demo shop).*

The version you are running and whether an update is ready. On Windows and Linux the app updates
itself from the release site. On Android the update is installed from inside the app.

Background update checks stay quiet (not yet in a release; `src/core/native/UpdateService.ts`): no error
and no phone notification when the check fails, for example when nothing new is published or you are not
signed in. When a newer version was found but not downloaded, this screen shows **Update available
(version)** with **Download and install**. An error is shown only after you tap **Check for updates**.

Under Legal, the **Terms of Use** and **Privacy Policy** open in the app with their version and
date. When the Terms change, the app asks each device to read and accept the new version before
you continue (`src/app/TermsGate.tsx`). The same text is on the public website. The documents are
`TERMS.md` and `PRIVACY.md` in the repository root (`src/components/legal/TermsDialog.tsx`).

## Part XI: Customer website (for shoppers)

Shoppers use the company's own website, separate from the staff app. They can:

- browse products and prices (sale prices are shown with the price they replace);
- add products to a basket. Stock is held for 30 minutes at checkout;
- pay by M-Pesa, Airtel Money or card;
- see their orders, their points and their messages;
- leave a review.

Shoppers sign in with Google or their email. Signing up with an email asks for the password twice (not yet in a
release). No phone number is asked at sign-up. The account belongs to that company: the same email can have a
different password at each company.

**Guest checkout** (not yet in a release; `GuestCheckoutForm` in `website/src/pages/AuthForms.tsx`). A guest gives a
first name and phone number, and optionally a last name and email. The form warns that no account is made: no order
history, points or saved details. It needs no setting in Supabase: `shop-auth` makes the guest's login. A guest login
with no order is removed after a day (`run_guest_login_cleanup`). **Create an account** on a guest's order opens sign-up
filled in with their name, phone and email.

**Following an order** (not yet in a release). Every order has a status link, shown after checkout with **Copy link**
and **Share to WhatsApp**, and carried by the order and delivery emails. It shows status, items, total, first name and
a partly hidden phone, not the address or email. **Track an order** (`/track`) finds it with the order number and phone
number; repeated wrong tries from one network are blocked for a few minutes, without blocking the customer elsewhere. In the app, **Online orders** can be searched by order
number, phone or name, and **Copy status link** copies an order's link for a customer who asks.

**Guest orders and later accounts.** They move to a new account made on the device that placed them, or when the
account's confirmed email matches the guest's. Opening a status link does not count. A matching phone number alone never moves them; staff can merge the
customer records under Customers > Duplicates.

**Confirm before paying** (not yet in a release). An account holder who signed in more than 60 seconds ago confirms
with **Continue with Google** or their password when they press **Pay** (M-Pesa, Airtel Money, card or payment link),
and the payment then starts. Confirming with a different Google account is refused and makes no new account. Guests
are not asked. Paystack is given the shopper's own email, or the shop's when they gave none.

A customer can unsubscribe from offers at any time with the link in an advert email.

**Cart reminder and back-in-stock emails** (migration `20261231088`, not yet in a release; not yet tried on
the test shop). These go only to signed-in shoppers, not guests, and only while the shopper's *Order
updates and reminders* switch is on. Each shop turns them on or off on **Emails → Automation**, where both
are on to start.

- **Cart reminder.** A signed-in shopper's cart is also kept on the server (`website/src/store.ts`), so it
  follows them to another device. If the cart is left alone for the reminder's delay (180 minutes unless the
  shop changes it on Automation), they get one email listing the items at today's prices, with a button back
  to the cart. There is one reminder per cart. A cart counts again only after it changes. No reminder goes if
  they placed an online order after the last change, or nothing in the cart is still for sale and in stock.
  A cart is checked every 15 minutes and is forgotten after 30 days without changes.
- **Back in stock.** A sold-out product shows **Tell me when it's back** (`website/src/pages/StockAlertButton.tsx`).
  Signed-out shoppers and guests see **Sign in to get an alert**. When the product's stock goes above 0
  again, whether by Restock, a branch transfer, a cancelled sale or a stock count, everyone waiting gets one
  email and their request ends. A product hidden from the website or removed sends nothing until it is back
  in the shop. Requests lapse after 60 days. **Cancel** under the button stops a request.

**Product options and saved items** (migration `20261231089`, not yet in a release; looked at only in the
developer demo shop, not yet on the test shop).

- **Options.** In **Online Store → Settings**, under *Products on the website*, each product has a **Group**
  choice (pick one or type a new name) and, once grouped, an **Option name** (`src/features/OnlineStoreView.tsx`).
  Products with the same group (capitals and outer spaces ignored) show on the website as one item with a
  button per option, for example *Fresh milk* with *500 ml* and *1 litre*. Each option stays its own product:
  its own price, stock, picture, page and stock alert; the till, stock and books don't change.
- **On the website** (`website/src/productGroups.ts`): the card shows the cheapest option that can be bought,
  with "from" when the prices differ, and is sold out only when every option is. Its button says
  **Choose size** and opens a small window with the option buttons, the amount and **Add to cart**
  (`website/src/pages/OptionPicker.tsx`). The product page shows the option buttons under the price, and
  picking one opens that option's page. An offer badge shows only when the option on the card has its own
  "was" price. Search finds a group by any option's name. The Saved items page and the cart name the exact option.
- **Saved items.** The heart on cards and product pages already kept a list on the device. Signed in (not as a
  guest), the list is now kept on the account too, so it follows the shopper to other devices
  (`website/src/store.ts`). On a device's first sign-in its list is added to the account's; after that the
  account's list wins. Each branch has its own list, on the device and on the account. At most 100 items; a
  product the shop hides drops off the list and comes back if it is shown again.

**Packs** (migrations `20261231091`, `20261231093` and `20261231097`, not yet in a release; looked at only in the
developer demo shop). A product sold in packs (see 4.1, Packs and pieces) shows **Choose** on its card
instead of Add. The window and the product page have one button per way it is sold, each with its price:
*Single sachet KSh 60.00*, *Box (10) KSh 550.00*; a pack with too few pieces left is greyed. A box and
loose sachets are two cart lines, each at its own price, and together never more than the shop has left;
the order is checked again when it is placed. A cart line whose pack has none left says *No Box left.
Remove it to order.* and Checkout waits until it is removed; loose sachets of the same product can
still be ordered. A made-to-order product shows no packs on the website (it sells by the piece only).
The saved cart keeps the pack, the cart reminder email prices
it at the pack's price, and the order page, order emails and the staff's Online Store list name the line
*Oral rehydration salts, Box (10)*. Reordering from **My orders** puts the same packs back in the cart
(`website/src/cartRules.ts`, `website/src/pages/OptionPicker.tsx`).

**Cart, checkout and payment wording** (not yet in a release; checked on the test shop in a desktop browser
at phone widths, not on a phone).

- Prices always read *KSh*, however the shop's currency was saved ("KES", "Ksh"); other currencies are shown
  as saved (`website/src/numbers.ts`). Wallet and amount owed on **Rewards** have two decimal places.
- In the cart panel the **+** button stops at what is left and the line says *Only 4 left* or *Sold out*,
  as on the cart page (`website/src/Layout.tsx`).
- **Apply** (or Enter) in the promo code box on the checkout page checks the code. Before, it reloaded the
  checkout page and the code was not used (`website/src/pages/CartPage.tsx`).
- A guest sees no points box at checkout (guests collect no points).
- Button words stay on one line on phones down to 320 px wide: the shop name in the header shortens with
  "…" instead of pushing the cart off the screen, and **Continue with Google** tightens its spacing
  (`website/src/theme.css`).

**Online orders need an online payment** (migration `20261231104`, not yet in a release). A website order is
accepted only when the shop takes M-Pesa, Airtel Money or card online: M-Pesa or Airtel Money switched on with
its own keys or through Paystack, or cards switched on for the website with Paystack (`fn_business_pays_online`).
Without one, customers can still browse and fill a cart, but the cart and checkout say *<Shop> isn't taking
online orders yet. Call <phone> or visit the shop to order.* and Checkout is off; the database refuses the
order too (`trg_online_order_needs_payment`). Pages never offer **Pay now** or promise M-Pesa at such a shop
(`website/src/pages/usePaysOnline.ts`). In the app, **Website > Overview** shows *Customers can pay online* as
something to fix, with a button to **Settings** (Payments & connections: M-Pesa (Daraja), Airtel Money or Paystack).

**New shops start with pickup only** (migration `20261231104`, not yet in a release). Delivery is off until the
owner turns it on in **Online Store > Settings** and sets a fee or areas; before, a new shop's website offered
free delivery. Shops that had never saved these settings also start with delivery off, except those that have
already taken a delivery order online, which keep delivery on.

When a shop page is shared (WhatsApp, Facebook, X), the preview shows the page's picture: the
product photo on a product page, else the shop's logo, else a product photo. Stored pictures are
WebP, which WhatsApp does not show, so the link points at a 1200 x 630 JPEG copy the website makes
(`website/worker/shareImage.ts`). The JPEG copy needs Cloudflare Image Transformations switched on.
It was found off for denso.co.ke and switched on on 2026-12-24; the zone now turns pictures into
JPEG. A shop's own product photo has not yet been tried through it, as no live shop had one. This is in the code after release 1.15.0.

The staff app's address (app.denso.co.ke and each business's own app address) also shows a preview
when shared: the title "Denso POS", a one-line description and the Denso POS picture. The tags are in the
app's `index.html`, not yet in a release.

## Part XII: If something looks wrong

| You see | Do this |
|---|---|
| Two screens show different money | Note both screens and the time. Report it from the support message. Do not correct it by hand. |
| A sale is wrong | Void or refund it from the Sales Log, then sell it again. Do not edit the amounts. |
| A stock figure is wrong | Make a stock adjustment with a reason. The history keeps both. |
| A payment is missing | Look in Unclaimed Payments (M-Pesa till) and in Payments. |
| A sale is waiting to send | Check the connection. It sends by itself. |
| A screen is missing | Your role or the plan does not include it. Ask the owner. |

The [Glossary](05-glossary.md) explains the words used in this guide.
