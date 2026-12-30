# Denso walkthrough: presentation plan

Version 1.0, 2026-12-16. Plan for a slide deck that walks through the whole system, from the
platform admin to a shop to the shop's website. One slide per screen or step, in the order a
person meets them.

Sources: `src/utils/screens.ts` (screen list), `documentation/current/01-getting-started.md`,
`02-user-guide.md`, `03-administration-guide.md` (Part VIII, console). Screenshots are in
`documentation/images/screens/`.

## How to read this plan

Each slide has four parts:

- **Screen**: what to show, and the screenshot file if one exists.
- **Say**: the words for the slide (speaker notes). Short and plain, so a new person can follow.
- **Point to**: the buttons or parts of the screen to circle on the slide.
- **Next**: which slide follows, and why. This is how the screens connect.

The deck has four parts:

| Part | Who it is for | Slides |
|---|---|---|
| A. The platform | The platform admin, who runs Denso for all companies | 1 to 9 |
| B. Starting a shop | A new owner, from sign-up to the first sale | 10 to 17 |
| C. Running the shop | Owner and staff, day to day | 18 to 44 |
| D. Selling online | Owner, then the shopper, then back to staff | 45 to 53 |
| End | One sale traced through every screen | 54 to 56 |

## The flow on one page (slide 2 and slide 54)

```
PLATFORM ADMIN (Console)
  approves sign-ups, plans, payments  ──►  COMPANY is open
                                              │
OWNER: sign up ► plan ► create ► pay ► Home   │
  ► Business ► Settings (payments, receipts)  │
  ► Inventory (products, opening stock)       │
  ► Workers + Roles (invite staff)            │
                                              ▼
STAFF DAY: Shift (clock in) ► POS (sell) ► Sales Log
  money ► Payments & Expenses / Petty Cash / Unclaimed ► Finance & Accounting
  stock ► Inventory ► Stock History ► Buying ► Stock Report
  customers ► Customers ► Promotions & Points ► Regular Orders ► Feedback
  deliveries ► Deliveries (riders, trips)
  end of day ► Shift (clock out) ► Home
                                              │
ONLINE: Website (design, publish) ► Marketing (adverts)
  SHOPPER: browse ► basket ► pay ► track order
  ► Online orders (staff accept, deliver) ► becomes a sale ► Sales Log ► books
```

---

## Part A. The platform (platform admin)

### Slide 1. Title: Denso, one system for the shop, the till and the website
- **Screen:** logo and the sign-in screen (`sign-in.jpg`).
- **Say:** "Denso runs a business from one app: the till, stock, money, staff, customers and
  the shop's own website. Today we follow it from the top: the platform admin, then a shop,
  then the shop's customers online."
- **Next:** slide 2, the map of the whole system.

### Slide 2. The map
- **Screen:** the flow diagram above.
- **Say:** "There are three kinds of people. The platform admin looks after every company.
  Owners and staff run one company. Shoppers buy from the company's website. Each part
  passes work to the next, and one record drives every figure you see."
- **Next:** slide 3, where the platform admin starts.

### Slide 3. The Console: who sees it
- **Screen:** Console Home (screenshot needed).
- **Say:** "The Console is inside the same app. Only platform admins see it. On a computer
  the pages are listed on the left under Today, Business, Setup and You. On a phone the
  bottom bar has Home, Approvals, Companies, Money and More."
- **Point to:** the left list, the numbers beside each page (things waiting).
- **Next:** slide 4. The numbers show what needs doing first: approvals.

### Slide 4. Approvals
- **Screen:** Console > Approvals (screenshot needed).
- **Say:** "Sign-ups, plan changes, modules a company asks for and online payments wait here.
  Each payment has one row of buttons: green Approve, or blue Link to a company when it came
  in with no company, and red Reject."
- **Point to:** the tabs Sign-ups & plans, Modules, Payments, Google sign-in.
- **Next:** slide 5. An approved company appears in Companies.

### Slide 5. Companies
- **Screen:** Console > Companies (screenshot needed).
- **Say:** "Every company on the platform: its plan, add-ons, limits and trial. From here a
  company can be suspended, which can be undone, or deleted. A delete waits three minutes
  so it can be cancelled, then the company is suspended for 14 days before it is removed.
  The owner gets an email at each step."
- **Next:** slide 6. Companies pay, so we look at Money.

### Slide 6. Money and Plans & pricing
- **Screen:** Console > Money, then Plans & pricing (screenshots needed).
- **Say:** "Money shows payments received and who owes. Companies behind on paying are first,
  with a red edge; those due within 7 days come next, with an amber edge. Plans & pricing
  sets the plans, add-ons, the free trial and the grace days."
- **Point to:** red and amber edges. Do not show prices on a public slide.
- **Next:** slide 7. When a company needs help, it comes to the Help desk.

### Slide 7. Help desk
- **Screen:** Console > Help desk (screenshot needed).
- **Say:** "Messages from companies, problem reports the app sends by itself when something
  fails, and support access. Support access opens a branch only if its owner has allowed it."
- **Next:** slide 8.

### Slide 8. Email, AI and System
- **Screen:** Console > Email, AI, System (screenshots needed).
- **Say:** "Email writes to company owners, by plan, status or company. AI picks the provider
  and model for every company; each company only switches its own assistant on or off. System
  holds maintenance windows, backups and a record of what admins changed."
- **Next:** slide 9.

### Slide 9. Platform settings and admins
- **Screen:** Console > Platform settings, Admins & profile (screenshots needed).
- **Say:** "The platform's name, addresses and search engine settings. The first admin is the
  owner and can't be removed. A new admin is invited by email and must press Accept."
- **Point to:** Search all (magnifier, or Ctrl+K) finds companies, payments and messages.
- **Next:** slide 10. Now we change seats: we are a shop owner joining the platform.

---

## Part B. Starting a shop (owner)

### Slide 10. Install or open the app
- **Screen:** sign-in screen (`sign-in.jpg`).
- **Say:** "The same app runs on Windows, Linux, Android and the web. Sign-in screens are
  always light."
- **Next:** slide 11.

### Slide 11. Create your account
- **Screen:** Create your account (screenshot needed).
- **Say:** "First name, email, phone and a password of at least 8 characters with a capital,
  a small letter and a number. A code goes to your email. Then you accept the Terms of Use.
  A phone number belongs to one account only."
- **Next:** slide 12.

### Slide 12. Choose a plan and create the company
- **Screen:** plan page and company details (screenshots needed).
- **Say:** "Choose Start a business, then a plan. A free trial asks for the business name,
  kind, country and currency, and opens at once. A paid plan shows what you will pay,
  creates the company and goes to checkout."
- **Point to:** What you will pay. No prices on a public slide.
- **Next:** slide 13 for a paid plan; slide 14 for a trial.

### Slide 13. Checkout
- **Screen:** checkout (screenshot needed).
- **Say:** "Pay by M-Pesa, card, or Google Pay / Apple Pay. M-Pesa waits 15 minutes, card 30,
  with the time left shown. When the payment is recorded the screen moves on by itself and
  the company opens. Refresh payment checks at once; Cancel goes back."
- **Next:** slide 14. The payment also shows in the admin's Approvals (slide 4).

### Slide 14. Home: the first screen
- **Screen:** Home (`home.jpg`, phone: `phone-home.jpg`).
- **Say:** "Home shows your figures at a glance and the branch name at the top. The menu has
  nine groups: Selling, Customers, Stock, Buying & deliveries, Money, Reports, Team, Admin,
  and You & the app. On a phone the most used screens are on the bottom bar, the rest under
  More."
- **Next:** slide 15. Before the first sale, set up in this order.

### Slide 15. Set up in order (the checklist slide)
- **Screen:** a numbered list.
- **Say:** "1 Business: details, tax number, logo. 2 Settings: payment methods. 3 Settings:
  receipts and printing. 4 Inventory: products and prices. 5 Opening stock. 6 Workers: invite
  staff. 7 Roles: check what each role can do. 8 M-Pesa and Airtel keys, only if you use them.
  Set opening stock and payment methods before the first sale, so the books start right."
- **Next:** slides 16 and 17 show the two that matter most.

### Slide 16. Business and Settings
- **Screen:** Business (`business-management.jpg`), Settings (`settings.jpg`).
- **Say:** "Business holds the plan, add-ons, payments, branches and support. Settings holds
  payment methods, connections, receipts, documents and data. The till only offers the
  payment methods switched on here."
- **Next:** slide 17.

### Slide 17. Workers and Roles
- **Screen:** Workers (`workers.jpg`), Roles (`roles.jpg`).
- **Say:** "Invite each person by email with a role. The invitation works only for that email.
  The role decides which screens they see; a screen that is missing means the role or the
  plan does not include it."
- **Next:** slide 18. A worker accepts and starts their day.

---

## Part C. Running the shop (day to day)

### Slide 18. Shift: clock in
- **Screen:** Shift (`shift.jpg`).
- **Say:** "Staff clock in when they arrive and out when they leave. The shift report adds up
  the cash and sales of the shift."
- **Next:** slide 19, the till.

### Slide 19. POS: build the sale
- **Screen:** POS (`pos.jpg`).
- **Say:** "POS is the till. Pick products, choose the customer if there is one, add a
  discount or delivery, then choose how they pay."
- **Point to:** product list, cart, customer box, payment methods.
- **Next:** slide 20.

### Slide 20. POS: payment methods
- **Screen:** POS payment step (`pos.jpg`).
- **Say:** "Cash goes to the cash balance at once. M-Pesa and Airtel Money send a prompt to the
  customer's phone, or you pick the payment from the list received. Card uses the card machine
  or Paystack. Bank needs the bank reference. Credit puts the sale on the customer's account.
  Once the customer is paying, the sale is locked, so the total can't change."
- **Next:** slide 21.

### Slide 21. POS: proof, delivery, hold, quotes
- **Screen:** POS (`pos.jpg`).
- **Say:** "An M-Pesa or Airtel sale is saved only with proof: the money arrived, or a manager
  approved the code. Delivery is On our bill, Pay the rider, or Free. A sale can be held and
  finished later. Quotes are made here too."
- **Next:** slide 22. Every saved sale lands in the Sales Log.

### Slide 22. Sales Log
- **Screen:** Sales Log (`sales-log.jpg`, phone: `phone-sales-log.jpg`).
- **Say:** "Every sale with its receipt number, TXN- and a number. Print or send a receipt
  again, void, refund, or attach a customer to a walk-in sale. Sales are never deleted: a
  mistake is fixed with a void or a refund, which keeps the books right."
- **Next:** slide 23 for money owed by customers.

### Slide 23. Payment Prompts
- **Screen:** Payment Prompts (`payment-prompts.jpg`).
- **Say:** "Ask a customer to pay a debt or a deposit by a prompt on their phone."
- **Next:** slide 24. A payment that comes in with no sale goes to Unclaimed.

### Slide 24. Unclaimed Payments
- **Screen:** Unclaimed Payments (`unclaimed-payments.jpg`).
- **Say:** "Money that reached the till with no sale or customer waits here until someone
  matches it. Nothing is lost."
- **Next:** slide 25, the customers themselves.

### Slide 25. Customers
- **Screen:** Customers (`customers.jpg`).
- **Say:** "Customers, their debts and wallets. Credit terms are set here: pays on purchase,
  weekly or monthly."
- **Next:** slide 26.

### Slide 26. Promotions & Points
- **Screen:** Promotions & Points (`promotions.jpg`).
- **Say:** "Points customers earn, promotion codes for the till and the website, and referrals."
- **Next:** slide 27.

### Slide 27. Regular Orders
- **Screen:** Regular Orders (`regular-orders.jpg`).
- **Say:** "Customers who get the same order on fixed days. A delivered regular order becomes
  one sale."
- **Next:** slide 28.

### Slide 28. Feedback
- **Screen:** Feedback (`feedback.jpg`).
- **Say:** "Reviews and complaints from customers, in one place."
- **Next:** slide 29. Now the stock side.

### Slide 29. Inventory
- **Screen:** Inventory (`inventory.jpg`, phone: `phone-inventory.jpg`).
- **Say:** "Products, prices, categories and stock. Nothing can be sold until a product
  exists. A wrong count is fixed with an adjustment and a reason."
- **Next:** slide 30.

### Slide 30. Stock History
- **Screen:** Stock History (`stock-history.jpg`).
- **Say:** "Every change to stock: sales, deliveries in, transfers, adjustments, with who and
  when. It is kept, never deleted."
- **Next:** slide 31.

### Slide 31. Stock Transfers
- **Screen:** Stock Transfers (`stock-transfers.jpg`).
- **Say:** "Send stock from one branch to another. The other branch receives it. A transfer is
  at cost and is not a sale."
- **Next:** slide 32.

### Slide 32. Production & BOM
- **Screen:** Production & BOM (`production.jpg`).
- **Say:** "Recipes and production batches. A recipe states amounts per batch; making a batch
  uses the ingredients and adds the product."
- **Next:** slide 33. When stock runs low, you buy.

### Slide 33. Buying
- **Screen:** Buying (`buying.jpg`).
- **Say:** "Suppliers, purchases and bills. Receiving a purchase adds the stock; paying the
  supplier is recorded here too."
- **Next:** slide 34.

### Slide 34. Deliveries
- **Screen:** Deliveries (`deliveries.jpg`).
- **Say:** "Riders, trips and areas. Rider pay is counted on the day it is owed and paid later
  from here."
- **Next:** slide 35. All this money comes together under Money.

### Slide 35. Payments & Expenses
- **Screen:** Payments & Expenses (`payments-expenses.jpg`).
- **Say:** "The balance of each way money is held, payments in, and expenses out. Every
  payment and expense is a record, so these balances agree with the books."
- **Next:** slide 36.

### Slide 36. Petty Cash
- **Screen:** Petty Cash (`petty-cash.jpg`).
- **Say:** "Money taken from the till for small costs, each with a reason."
- **Next:** slide 37.

### Slide 37. Finance & Accounting
- **Screen:** Finance & Accounting (`finance.jpg`).
- **Say:** "Profit, the books and VAT. Every sale, payment and expense posts here by itself.
  If two screens ever show different money, report it: it is a fault."
- **Next:** slide 38.

### Slide 38. Reports: Home and Stock Report
- **Screen:** Home (`home.jpg`), Stock Report (`stock-report.jpg`).
- **Say:** "Home gives the figures at a glance. Stock Report gives the daily and monthly
  report per product."
- **Next:** slide 39, the admin screens.

### Slide 39. Email
- **Screen:** Email (`email.jpg`).
- **Say:** "The inbox, templates, automatic emails and delivery logs."
- **Next:** slide 40.

### Slide 40. Audit Log
- **Screen:** Audit Log (`audit-log.jpg`).
- **Say:** "Who changed what, and when. It can't be edited."
- **Next:** slide 41.

### Slide 41. Assistant
- **Screen:** Assistant (`assistant.jpg`).
- **Say:** "Ask about your business in plain words. It reads only what your role allows."
- **Next:** slide 42.

### Slide 42. Notifications, My Profile, About
- **Screen:** `notifications.jpg`, `my-profile.jpg`, `about.jpg`.
- **Say:** "Notifications are alerts and messages. My Profile holds your details, PIN and
  sign out. About shows the version and updates."
- **Next:** slide 43.

### Slide 43. Working offline
- **Screen:** POS with the waiting-to-send sign (screenshot needed).
- **Say:** "If the internet drops, sales are kept on the device and sent when it returns.
  Credit sales and money matters wait for a connection. A waiting sale is not yet in the
  books."
- **Next:** slide 44.

### Slide 44. End of the day
- **Screen:** Shift (`shift.jpg`), then Home.
- **Say:** "Clock out. Check the shift report against the cash. The owner checks Home and
  Finance."
- **Next:** slide 45. Now the same shop sells online.

---

## Part D. Selling online

### Slide 45. Website: the workspace
- **Screen:** Website (`website.jpg`).
- **Say:** "The shop's own website is built here: brand, design, pages and publishing. Only
  people with the website permission open it."
- **Next:** slide 46.

### Slide 46. Brand and Design
- **Screen:** Website > Brand, Website > Design (screenshots needed).
- **Say:** "Set the logo, colours and fonts, and the shop's place on Google Maps. On Design,
  pick a look; the ones that fit your kind of shop are marked."
- **Next:** slide 47.

### Slide 47. Home page, pages and Publish
- **Screen:** Website > Home page and the save bar (screenshot needed).
- **Say:** "Each home page section has its own look. Changes save to a draft. Customers see
  nothing new until you press Publish."
- **Point to:** Save to draft, Preview, Publish.
- **Next:** slide 48.

### Slide 48. Marketing
- **Screen:** Marketing (`marketing.jpg`).
- **Say:** "Campaigns and adverts that show on your website."
- **Next:** slide 49. Now we change seats again: we are a shopper.

### Slide 49. The shopper: browse and basket
- **Screen:** the shop website home and a product page (screenshots needed).
- **Say:** "The shopper sees products and prices, with sale prices next to the old price, and
  adds to the basket. Stock is held for 30 minutes at checkout."
- **Next:** slide 50.

### Slide 50. The shopper: sign in or guest, then pay
- **Screen:** website checkout (screenshot needed).
- **Say:** "Sign in with Google or email, or check out as a guest with a name and phone. Pay
  by M-Pesa, Airtel Money or card. A customer account belongs to that shop only."
- **Next:** slide 51.

### Slide 51. The shopper: follow the order
- **Screen:** order status page (screenshot needed).
- **Say:** "Every order has a status link to copy or share on WhatsApp. Track an order finds it
  with the order number and phone."
- **Next:** slide 52. The order now reaches the staff.

### Slide 52. Online orders (staff)
- **Screen:** Online orders (`online-orders.jpg`).
- **Say:** "The order shows what was bought, how it was paid, delivery and messages. It shows
  as paid only after the payment provider confirms it. Accept, prepare, deliver or cancel."
- **Next:** slide 53.

### Slide 53. Delivered becomes a sale
- **Screen:** Deliveries, then Sales Log.
- **Say:** "A delivered order becomes a sale, so it appears in the Sales Log, the stock and the
  books like any till sale."
- **Next:** slide 54.

---

## End

### Slide 54. One sale through every screen
- **Screen:** the flow diagram, one sale highlighted.
- **Say:** "One sale: POS or the website, then Sales Log, then stock down in Inventory and
  Stock History, money up in Payments, posted in Finance, counted on Home and in the shift
  report. One record, every screen."
- **Next:** slide 55.

### Slide 55. The three rules
- **Say:** "Every money movement is recorded. The figures agree everywhere. Records are not
  deleted; a mistake is corrected by a new record."
- **Next:** slide 56.

### Slide 56. If something looks wrong
- **Screen:** the table from User Guide Part XII.
- **Say:** "Two screens disagree: report it. A sale is wrong: void or refund it. Stock is
  wrong: adjust it with a reason. A payment is missing: look in Unclaimed. A screen is
  missing: ask the owner about your role."

---

## Before building the slides

1. **Screenshots to take** (none exist yet): Console Home, Approvals, Companies, Money,
   Plans & pricing, Help desk, Email, AI, System, Platform settings, Admins; Create your
   account; plan page; checkout; Website Brand, Design, Home page; the shop website home,
   product page, checkout and order status page; POS waiting to send. Take them on the test
   system's demo shop, never live customer data.
2. **Do not use** `quick-sale.jpg` or `phone-quick-sale.jpg`: Quick Sale was removed.
3. **Check the build you present.** Some things on these slides are in the code but not in a
   release yet (marked "not in a release" in the guides): Console tabs and Search all, the
   sale lock and code proof at the till, guest checkout and order status links, Google
   sign-in. Present from a build that has them, or leave them out.
4. **Public audience:** no plan prices, live addresses or phone numbers on the slides.
