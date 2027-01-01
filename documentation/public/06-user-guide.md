# User guide: screen by screen

Release v1.26.0 · Updated 2027-01-01 from the screen code · For staff

> **Scope of this version.** This guide covers the screens listed below, which were checked against
> their source files. Screens not yet covered are listed in [Screens not yet covered](#screens-not-yet-covered).
> Button and label names are the ones shown in the app. Screenshots are of the demo shop (test data).

## Signing in and joining

**Sign in** (`src/app/auth/LoginScreen.tsx`). Enter the email and password of your account. Continue with
Google is under the form. A wrong
pair shows "That email and password do not match." If your email is not confirmed yet, the app sends a
code to it and asks you to confirm first.

**Signed out after 12 hours unused** (not yet in a release). If nobody taps, clicks, types or scrolls in the
app for 12 hours, that device is signed out and Sign in says "Session expired. Please sign in again." Sales saved offline are kept, and order
alerts stop on that phone until then (`src/services/idleSignOut.ts`).

**Create an account** (`RegisterScreen.tsx`). Two short steps (not yet in a release): first name and email, then
**Continue**; then phone and a password, typed again in **Type it again**. The account is not made until both are
the same. A 6-digit code is sent to the email; enter it to finish. If the phone closes the app while you read the
email, it opens on the code screen again with your email filled in. Then you set up your business or join one. If another
account already has that phone, the app says "This phone number is already used by another account." and
saves nothing.

**Continue with Google** (`GoogleButton.tsx`; not yet in a release). On Sign in, Create an account and Join, under the
email form. While Google works, a full-screen panel says "Opening Google…" and then "Signing you in…".
Google is used for sign-in only. A new email makes an account without an email code, then **Add your phone**
(`AddPhoneScreen.tsx`) asks for a phone number before anything else. An email that already has an account signs
in to that account. When joining by invitation, the Google account must have the invited email.

**Set up your business** (`CreateBusinessScreen.tsx`). Shown to someone in no business yet. Someone who already
works in one starts their own from My Profile → **Start your own company**. Enter:
- the business name (required);
- the business type (required; it can be typed);
- the country: Kenya, Uganda or Tanzania;
- the base operating currency: Ksh, USh or TSh.

**Paid plan: create, then pay** (`CompanyDetailsStep.tsx`, `CompanyCheckoutGate.tsx`; in the app since v1.19.0). After choosing a paid plan you enter the same business details and tap **Create and go to
checkout**. The business is created and opens on its checkout: change the plan, monthly or yearly
and add-ons, see the total, and pay by card (M-Pesa, Google Pay and Apple Pay are offered in the
released version). The screen shows the time left for the payment and moves on by itself when the
money arrives. **Refresh payment** (amber; called "I have paid" up to v1.26.1)
checks again straight away; **Cancel** (red) stops the payment and takes you back to the ways to
pay. If you cancel the prompt on your phone, the screen shows it within a few seconds.

Coming with the next release (`PaymentResultSheet.tsx`): a card is paid on Paystack's page, which brings
you back to Denso POS after you pay or press Cancel there. A sheet then says **Payment received**, **Not
paid** with the reason, or **Payment cancelled**, with **Try again** when nothing was taken. If the page
was closed, the same sheet shows the next time you open Denso POS.

A business
not paid for within 7 days of being created is deleted, and your sign-in with it unless you use it
for another business. You are emailed on day 2, on day 5 and on the last day (day 7), and paying any
time before then keeps it. A business that started on a free trial is not deleted this way. Your paid time starts on the day you pay. If a later
renewal is paid late, the days you kept working in the 7-day grace period count towards the new month.

**The Business screen** (`src/features/business/BusinessScreen.tsx`; not yet in a release) is in tabs:
**Overview** (plan, dates, branches, team and storage used), **Plan**, **Add-ons**, **Payments**,
**Settings** (branches and business details) and **Support**. Plan, Add-ons and Payments show for the
company owner only.

- **Renewing** pays for the plan and each ticked add-on. It opens 30 days before your due date, or 7
  days before when you last paid for a month or less. An unticked add-on stops on the due date.
- **Add-ons** can be ticked together and paid at once. You pay for the days left to your due date; after
  that they renew with the plan.
- **A bigger plan** starts at once and keeps your due date. You pay the new price for the days left, less
  what you have not used of the old plan. A smaller plan starts on the due date; nothing is refunded.
- **Payments** lists every payment with what it was for and the first and last day it covers, and gives
  you the receipt as a PDF. The same receipt is emailed.
- **Renew automatically** charges your saved card on the due date, after an email. Plans are paid by card
  and the card is kept; if you remove it you are warned and can link it again for 30 days (not yet in a
  release). A declined card is
  tried again over the next few days. **Cancel subscription** stops all charges; you keep using the
  company to the last day paid for.

**Join a business** (`JoinTeamScreen.tsx`). Enter the 8-character code from your invitation email or the
shop's QR picture. You must sign in with the email the invitation was sent to. A "Create account and join"
option is shown for new people. Suppliers join "as their supplier".

**Choose a branch** (`BranchChooser.tsx`). If you work at more than one branch, pick the one to open.
Switching branch changes the whole working context: the figures, stock and lists are for that branch.

## Your online shop: guests, tracking and paying

Not yet in a release. These are what your customers see on your shop's website (`website/src/pages`).

- **Guest checkout:** name and phone (email optional), with a warning that no account is made.
- **Status link:** every order gets one, shown after checkout and in order emails. It needs no sign-in and does not
  show the address. **Track an order** also finds an order by its number and phone.
- **Accounts:** before paying, a signed-in customer confirms with Google or their password, unless they signed in
  within the last minute.
- **Support:** in **Online orders**, search by order number, phone or name, and use **Copy status link**.
- **Cart reminder:** a signed-in customer who leaves items in the cart gets one email about them, with today's
  prices (after 3 hours unless you change it on **Emails → Automation**). Not sent after they order.
- **Back in stock:** on a sold-out product a signed-in customer can press **Tell me when it's back** and gets one
  email when you restock it. Both emails follow the customer's *Order updates and reminders* choice, and you turn
  either off on **Emails → Automation**.

## Selling

<!-- fig -->
![POS with items in the cart](../images/screens/pos.jpg)

*Figure 1: POS with items in the cart (demo shop).*

### POS (`POSView.tsx`, screen id `pos`)

The till. (Quick Sale was removed; not yet in a release. An old link to it opens POS.)

- **Customer.** Choose a customer (optional). The screen shows their points, wallet and what they owe.
  A customer who pays weekly or monthly buys on Credit, and the screen picks Credit for them.
- **Scan** (Alt+S; `src/components/products/ScanProductsSheet.tsx`, not yet in a release). Fills the cart from
  product codes: QR codes, bar codes and codes written by hand.
  - *Phone, or **Open camera** on a computer:* the camera fills the screen, slightly darkened, with a clear box.
    QR and bar codes are read anywhere in the picture, many times a second, so passing the phone over a code is
    enough; the code found is lit up where it is. Written codes are read only inside the box, and take a little longer:
    hold them there a moment. The camera keeps focusing by itself where it can. On a phone with a light, the light
    button switches it on for dim shelves. When something is found the picture stands still, what was read is boxed
    and the product shows in the panel at the bottom. **X** or **Type a code** closes the camera and shows the typing
    box and the Added list; the phone's back button does the same.
  - *Box:* **Code or bar code** is a wide strip, for written codes, and is what opens the first time. **QR code** is a
    square and reads no writing. Hold a bar code level: one turned on its side is not read. The app opens on the one
    used last on that device. The switch rests while something found is waiting for **Add** or **Scan again**.
  - **Add** puts the product on the Added list and looks for the next code. **Scan again** drops what was found and looks
    once more. **Done** puts the list in the cart and opens the checkout.
  - *Computer:* a USB or Bluetooth scanner that types like a keyboard adds each product straight to the list.
  - *Quantity:* write it after the code. `TRFR533` is 1, `TRFR53310` is 10, `TRFR533.5` is half. Without a quantity the
    product shows with 1. Change it in the box before or after **Add**.
  - *Written codes:* write in capitals. The writing is compared with your own products' codes. When two products fit, the
    app asks which one it is. Check the quantity: a faint point can be missed, so 1.5 reads as 15.
  Typing a code in the product search box and pressing Enter does the same for one product.
- **Items.** Each cart line has a remove button and a discount toggle (**Toggle Item Discount**).
- **Delivery.** Tick delivery to add a delivery area and a rider's name. **How delivery is paid** has three
  choices:
  - **On our bill**: the delivery fee is added to the sale total and the customer pays it.
  - **Pay the rider**: the rider collects the fee in cash; it is not added to the sale.
  - **Free**: no fee.
  Any rider can accept the delivery, or one can be named.
- **Points.** Enter the points to take off this sale. Points are worth a value set by the business.
- **Promotion or referral code.** The server works out what the code gives. The till only shows the result.
- **Payment.** Choose the method. Credit makes the sale a debt on the customer's account. Bank needs the
  bank reference. An M-Pesa or Airtel sale is saved only with proof the money arrived (a paid prompt, or a
  payment picked from the received list with **Use this payment**), or with a manager's approval: when the
  money hasn't arrived, tap **Ask a manager to approve**; the till waits for the answer. (Not yet in a
  release.)
- **Paying locks the sale.** Once a prompt is sent, a card is being charged or a manager is asked, the cart,
  discounts and payment can't change, and the sale can't be held. A failed or unanswered payment unlocks it.
  A paid sale leaves only **Complete sale**, and comes back the same after a reload. (Not yet in a release.)
- **Prompt the customer's phone.** The chosen customer's number is filled in. A number
  that belongs to another customer offers **Link sale to** them (or **Not them**). (Not yet in a
  release.)
- **Complete sale** (F9 or Ctrl+Enter).

Other actions in POS:
- **Hold this sale** (Alt+H) parks the cart and serves the next customer, until the customer starts paying. Nothing is sold, paid or taken from
  stock until the held cart is resumed from **Sales on hold** and completed. On a phone, an empty cart shows
  a **N on hold** button that opens the held sales (in the app since v1.12.0). On a phone, when the cart is
  empty, an **On hold** button at the bottom right opens the held sales (in the app since v1.12.0).
- **Save this cart as a quote** (Alt+Q) saves the cart as a quote so the customer can see prices first.
- **Empty the cart** (Ctrl+Delete).
- **Keyboard shortcuts** (? or F1).

### Sales Log (`SalesView.tsx`, screen id `sales`)

Past sales, newest first, grouped by day. A day's total is what was kept: refunds on its sales come off it.

- Open a sale to see its receipt and print or share it (**Open receipt**).
- **Refund (credit note)** undoes some or all of a sale. The sale stays in the log.
- **Edit sale (redo in the till)** takes the whole sale back, so you can redo it in the till. What was
  already paid counts, and the customer pays only the difference. (Not yet in a release.)
- A sale that was changed after it was made shows "This sale was changed after it was made. See what changed."
  That view lists each change, who made it and when.

Sales are never deleted, and a saved sale's money can't be changed. Refunds and edits leave the record in
place. A mobile money sale saved without the provider's record shows **Not confirmed** until it arrives.
(Not yet in a release.)

### Payment Prompts (`PaymentPromptView.tsx`, screen id `prompt`)

Sends an M-Pesa or Airtel Money prompt to a customer's phone for a debt or a deposit. Only roles allowed
to prompt for debts see this screen (by default the Owner, Admin and Manager; not yet in a release). Sales
are prompted from the till.

1. Enter the phone number to prompt and the amount (KSh, whole shillings). The network is chosen from the
   number, not picked by hand. A walk-in customer can be used with no account.
2. The screen follows the prompt live until it is paid or fails. The result comes from Safaricom or Airtel.
3. A paid prompt is recorded as a payment by itself. It is not a sale. Ring the sale up as M-Pesa or Airtel
   Money at the till.
4. **Recent prompts** keeps prompts from the last hour. The records stay in the database after that.

Not yet in a release: a shop without its own M-Pesa or Airtel keys can send prompts through its Paystack
account (Settings, Paystack). If such a prompt fails or runs out of time, **No prompt? Pay with a link** shows
a QR code and a link the customer can pay on. The same button is on the till's prompt box.

If no prompts are available, "No payment prompts available" is shown. Ask the owner which methods are on.

### Online orders and Website (`OnlineStoreView.tsx`, `WebsiteView.tsx`)

- **Online orders** lists orders and messages from the company's website, and customer reviews. A review
  waits here until staff approve it. Only approved reviews show on the website.
- **Website** has the brand, design, pages and menu. Changes are kept as a draft until you publish them.
  To put the website on your own domain, follow [Connect your own web address](07-own-domain-guide.md).
  Picking a design sets the fonts, buttons, header, footer and home page together (twenty designs, thirty-four colour sets,
  in the app since v1.24.0); you can still change any single choice afterwards.
  Opening it needs the website permission (`website.manage`), which the owner gives on the Roles
  screen once the online store is on the plan or bought as an add-on (in the app since v1.24.0).
- While editing the website or a marketing campaign, Save, Undo, Preview and Publish sit in a small
  floating bar that can be dragged anywhere on the screen. Tapping its status shows the details and
  the less used actions (`EditorActionBar.tsx`, in the app since v1.24.0).
- A "was" price can be set on a product for the website. It is saved when you leave the box.
- **Options** (not yet in a release): give products the same **Group** (for example *Fresh milk*) and each an
  **Option name** (*500 ml*, *1 litre*). The website then shows them as one item with a **Choose size** button
  and a button per option on the product page. Each option keeps its own price and stock.
- **Saved items** (not yet in a release): a signed-in customer's saved items follow them to their other devices.

## Customers

<!-- fig -->
![A customer's page](../images/screens/customers.jpg)

*Figure 2: A customer's page (demo shop).*

### Customer list and page (`CustomersView.tsx`, `customers/`, screen id `customers`)

The list on the left (the whole screen on a phone) holds search, **New customer** and **Duplicates**.
A new customer needs a first name and a phone; the last name and everything else can be added later.
A business, institution or other customer that isn't a person has one name box instead (for example
**Business name**).

Open a customer to see a read-only page: who they are, what they owe, their wallet, and their activity
(sales, debt payments, wallet and ledger movements). Four actions open a sheet over the page:

- **Pay debt**: records a debt payment, paid by a chosen method. By M-Pesa, Airtel Money or Bank, enter
  the payment code from the message; a code that already paid something is refused. (Not yet in a release.)
- **Top up**: adds money to the customer's wallet, paid by a chosen method. Any debt is paid first; the
  rest goes to the wallet. (Choosing the method is not yet in a release; before, a top-up was counted as cash.)
- **Pay back** (was Use wallet): gives wallet money back to the customer, by a chosen method. The money leaves
  that Payments balance. (Not yet in a release.)
- **Add debt**: records a debt, with a reason. Money in the wallet pays it at once.

Each records the money at once. A payment method, amount and note are required. The books and balances
change by the same amount.

From the **⋯** menu: **Edit details** (tier, points, groups, notes), **Email statement**, **Delete customer**
and **Erase personal details**. Erasing removes the name, phone, email and delivery details, keeps the sales
and ledger under "Erased customer", and is refused while the customer owes money or has a wallet balance.

Invoices are listed per customer. Open and share an invoice, or archive or delete it.

### Promotions & Points (`PromotionsView.tsx`, screen id `promotions`)

Three tabs: **Overview** (how codes did), **Codes** (list and edit promotion codes, for the till and the
website) and **Referrals** (the referral programme and its review queue). Points settings live here too.
Every figure and rule is worked out by the database.

### Regular Orders (`RegularOrdersView.tsx`, screen id `regular-orders`)

Customers supplied on fixed days.

- Pick a day: today by default, or tomorrow to plan ahead.
- Customers still to serve come first. Mark one **Delivered** (one sale on their account or paid now), or
  **Change** / **Skip**, which can send them a message.
- A stock panel shows today's stock less regular orders and usual sales, day by day, and warns when stock
  runs short and how much to order.
- Customer requests wait for the owner or a manager to approve. Only people with the customer-management
  permission can approve.
- If today's orders are not all done by the ring time, everyone's phone rings.

### Feedback (`CustomerFeedbackView.tsx`, screen id `feedback`)

Three tabs: **Reviews** (what customers said), **Communication** (messages sent to customers) and
**My reminders** (your own shift reminders).

- Filter by stars, mood and branch; sort newest, best or worst rated.
- Reply with **Post reply**. The assistant can draft a reply; a draft goes into the reply box and nothing
  is sent until a person presses Send.
- **Hide** and **Delete** remove a review from view. A delete asks for confirmation.

## Stock

<!-- fig -->
![Inventory](../images/screens/inventory.jpg)

*Figure 3: Inventory (demo shop).*

### Inventory (`InventoryView.tsx`, screen id `inventory`)

Products and stock levels. Search by name or SKU.

- **Add Product**, then **Edit product** or **Delete product**. The app makes the product's code; it can't
  be typed. It is two letters of the company's name (Kay Kays = `KK`, Test Bistro = `TB`), two letters of the
  category and a three-digit number, with nothing between them: `TRFR533`. Changing the category makes a new code; any
  other edit keeps it, unless it is still an old, longer code. (These short codes are not yet in a release.)
- **Codes** lists every product's name and code, by category or search. **Make codes** gives a short code to
  products that have none or still have an old, longer one; print the sheet again afterwards. **Download picture** saves 30 products a
  picture, **PDF** saves them all, each with a QR code and a bar code. The **Saved** sheet then shows where the file
  is and offers WhatsApp, Share and Open. (Not yet in a release.)
- **Codes**, then **Stickers**, makes product stickers to print on plain A4 paper and cut out. Type how many
  stickers you need next to each product (up to 999 each; the numbers stay while you search for other products).
  Choose a size (**Small** 40 a page, **Medium** 24, **Large** 10), what each sticker carries (**QR + bar code**,
  **QR code** or **Bar code**) and whether to **Show price**. Every sticker has the product name and code.
  **Download stickers** saves one PDF with thin grey cut lines; print it at actual size (100%, not "fit to page").
  The till scanner reads the QR code and the bar code as the product code (`src/services/productStickers.ts`).
- For a label printer (not in a release yet), choose **Label printer**, then **Bar code 50 x 25 mm** or
  **QR code 25 x 25 mm**: one sticker per page at the label's size.
  (Not yet in a release.)
- **Adjust stock** changes the count and is logged in Stock History. Stock is never changed from the product
  form, so a stale number cannot undo sales made since the form opened. The database refuses a count typed
  straight into a product too (not yet in a release).
- **Changing a product's cost** while it has stock changes what that stock is worth. The difference is
  recorded in Stock History as **Stock value** and in the books (not yet in a release).
- **Restock from supplier (+)** records a purchase: the supplier (or a named one), and whether it is paid now or
  later. Restocking needs buying permission too.
- **Categories** adds, renames and deletes product categories, and shows how many products each has. A
  category can be deleted only when no product is in it; the database refuses it too. (Delete not yet in a release.)
- **Packs** (edit a product; not yet in a release) sells one product as pieces and in packs: eggs by the egg or by
  the tray of 30, tablets by the tablet or the box. Give each pack a name, how many pieces it holds (2 or more), its
  own price and, if it has one, its own barcode. To sell half and quarter litres, first count the product in ml
  (stock, cost and price change with it), then add packs of 1000, 500 and 250 ml. Stock stays counted in pieces and shows as "4 Tray + 12 egg (132)".
  The till asks **Piece or pack** for such a product, and scanning a pack's barcode (search box or Scan products)
  adds the pack; receipts read "Eggs, Tray (30)". A pack's barcode can be changed later. Adjust stock, transfers,
  recipes and buying can be typed in packs and are saved in pieces (`src/components/products/PacksEditor.tsx`).

### Stock History (`StockHistoryView.tsx`, screen id `stock-history`)

Every change to stock: stock in, stock out, restocks, damage, counts, production and transfers. Filter by
type or search by product, reason, person or reference. Tap a change to see it as a receipt (**Stock
receipt**), with the stock before and after.

Stock logs are not deleted. **Hide on this device** only hides a change on that device. Owners and admins can
**Delete for everyone**, which is limited to logs older than 3 days; damage, waste, counts and opening stock
stay in the books.

## Money

<!-- fig -->
![Payments & Expenses](../images/screens/payments-expenses.jpg)

*Figure 4: Payments & Expenses (demo shop).*

On the Expenses tab, **Categories** adds expense categories, switches one off (hidden from new expenses),
renames or deletes it. A category any expense uses can't be renamed or deleted, because its expenses keep their
category in the books; switch it off instead. (Not yet in a release.)

### Petty Cash (`PettyCashView.tsx`, screen id `petty-cash`)

The cashier's book of money taken from the till to spend, such as boda fare or tea. Each entry is saved as a
cash expense, so it comes off the cash balance and shows on the Finance screen. Staff see their own entries;
managers see everyone's.

Cash can't go below 0: a cash payment out that needs more cash than the app has recorded is refused. Record the
cash coming in first, count the drawer, or pay another way. Removing an expense asks why. (Not yet in a release.)

### Unclaimed Payments (`UnclaimedPaymentsView.tsx`, screen id `unclaimed-payments`)

Money that reached the till (a customer's M-Pesa payment to the till) and still needs to be tied to a sale or a
customer. It also lists paid M-Pesa prompts that did not match a sale.

- Choose the sale or customer the payment belongs to. A payment can be shared across sales, up to the amount of
  the payment and the sale's balance; the database refuses anything over either.
- Every step is written to a history that cannot be edited.
- On desktop the list sits beside a details drawer; on a phone each payment opens full screen.

## Notifications

Not in a release yet. Checked against `src/features/NotificationsView.tsx` and
`src/components/notifications/NotificationDetail.tsx`.

- The list shows each notification's title and two lines of text; an orange dot marks an unread one.
- Tap one to open it. The full text scrolls and the buttons stay at the bottom: **Open** (where there is
  something to open), **Archive**, **Mark read** or **Mark unread**, and **Delete**.
- Swipe a row for quick actions, or hold it to select several.
- **More options > Notification tone** offers six tones for this device.
- Each kind of notification rings (until someone accepts it), makes a sound, or is quiet (in the list, no
  sound). In the notification settings, **For me** sets Sound, Quiet or Off for each group; owners also
  set Sound or Quiet for everyone under **For everyone here**. Alerts that ring can't be changed.
- Repeats of the same alert within 2 minutes, and alerts within 30 seconds of the last sound, arrive
  without a sound. One sale that leaves several products low makes one alert.

## Screens not yet covered

These screens exist in the app and are listed in the [Screen reference](reference/screens.md), but their steps have not
yet been read and written here: Home, Shift, Workers, Roles, Deliveries, Buying, Stock Transfers, Recipes and ingredients,
Payments and Expenses, Finance and Accounting, Stock Report, Marketing, Email, Audit Log, Business,
Settings, Assistant, Notifications, My Profile, About this app, and the platform console.
