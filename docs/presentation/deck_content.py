# Content of the Denso walkthrough deck. Built by build_deck.py.
# Kinds: title, section, screen (what/why/parts), part (points), flow (steps).
# Tab and button names are taken from the source files named in each comment.

S = []
def title(t, sub): S.append(dict(kind="title", title=t, sub=sub))
def section(t, sub): S.append(dict(kind="section", title=t, sub=sub))
def screen(t, group, img, what, why, parts=(), nxt=""):
    S.append(dict(kind="screen", title=t, group=group, img=img, what=what, why=why, parts=list(parts), next=nxt))
def part(parent, t, points, img=None, nxt=""):
    S.append(dict(kind="part", parent=parent, title=t, points=points, img=img, next=nxt))
def flow(t, steps, note=""):
    S.append(dict(kind="flow", title=t, steps=steps, note=note))

title("Denso", "One system for the till, the stock, the money, the team and the shop's own website")

flow("How the whole system connects", [
    "Platform admin\napproves companies", "Owner\nsets up the shop", "Staff\nsell and record",
    "Shoppers\nbuy online", "Books and reports\nadd it all up"],
    "Three kinds of people use Denso. One record drives every figure you see.")

S.append(dict(kind="rules"))

# ---------------- Part A ----------------
section("Part A. The platform", "The platform admin runs Denso for every company")

screen("Platform Console", "Platform admin", None,
    "The control room for the whole platform. It sits inside the same app, and only platform admins see it.",
    "One person can look after every company: who signed up, who paid, who needs help.",
    ["Home", "Approvals", "Help desk", "Companies", "Money", "Plans & pricing", "Email", "AI", "System",
     "Platform settings", "Admins & profile"],
    "Approvals, where new work arrives")   # src/features/console/pages.ts

part("Platform Console", "Approvals", [
    "Sign-ups & plans: approve new companies and plan changes",
    "Modules: approve extra parts a company asks for",
    "Payments: green Approve, blue Link to a company, red Reject",
    "Google sign-in: website addresses to add or remove by hand"])
part("Platform Console", "Companies", [
    "Every company with its plan, add-ons, limits and trial",
    "Suspend stops sign-in and can be undone",
    "Delete waits 3 minutes (can be cancelled), then 14 days suspended, then removed",
    "The owner is emailed at every step, with the reason"])
part("Platform Console", "Money and Plans & pricing", [
    "Money: payments received, who owes, platform books, running costs",
    "Behind on paying shows first with a red edge, due in 7 days with amber",
    "Plans & pricing: plans, add-ons, free trial, grace and read-only days",
    "Add-ons are priced as a share of the plan, checked against upgrading"])
part("Platform Console", "Help desk", [
    "Messages: reply to companies",
    "Problem reports: sent by the app itself when something fails",
    "Support access: open a branch only when its owner has allowed it"])
part("Platform Console", "Email, AI and System", [
    "Email > Compose writes to owners by plan, status or company",
    "AI: one provider and model for every company; each company switches its own on or off",
    "System: maintenance windows, backups and restores, what admins changed"])
part("Platform Console", "Platform settings and admins", [
    "Name, domain, addresses and search engines",
    "The first admin is the owner and can't be removed",
    "A new admin is invited by email and must press Accept",
    "Search all (Ctrl+K) finds companies, payments, reports and messages"])

flow("Process: a new company joins", [
    "Owner signs up", "Chooses a plan", "Company created\n(locked)", "Pays at checkout",
    "Payment shows in\nApprovals", "Company opens"])

# ---------------- Part B ----------------
section("Part B. Starting a shop", "A new owner, from sign-up to the first sale")

screen("Sign in and create your account", "Getting started", "sign-in.jpg",
    "The door to the app. Sign in, create an account, or join a business you were invited to.",
    "Every person has one account, checked by email code, so every action is traced to a real person.",
    ["Create your account", "Email code", "Terms of Use", "Start a business", "Join a business"],
    "Choose a plan and create the company")
part("Sign in and create your account", "Create your account", [
    "First name, email, phone and a password",
    "Password: 8 characters or more, a capital, a small letter and a number",
    "A code is sent to your email and checked on the server",
    "A phone number belongs to one account only"], "sign-in.jpg")
part("Sign in and create your account", "Choose a plan and pay", [
    "Free trial: business name, kind, country and currency, then Create my business",
    "Paid plan: What you will pay, then Create and go to checkout",
    "Pay by M-Pesa  or card.",
    "The screen moves on by itself once the payment is recorded"])

flow("Process: set up before the first sale", [
    "Business\ndetails, logo", "Settings\npayment methods", "Settings\nreceipts", "Inventory\nproducts",
    "Opening stock", "Workers\ninvite staff", "Roles\ncheck access"],
    "Opening stock and payment methods come before the first sale, so the books start right.")

screen("Home", "Reports", "home.jpg",
    "Your figures at a glance: sales, money, stock and what needs attention, for the branch at the top.",
    "The owner sees how the business is doing without opening ten screens.",
    ["Figures for today and the period", "Kim, the advisor card", "Menu in nine groups", "Branch switch"],
    "Business, the company's details")
part("Home", "Finding your way", [
    "Nine menu groups: Selling, Customers, Stock, Buying & deliveries, Money, Reports, Team, Admin, You & the app",
    "On a phone: busy screens on the bottom bar, the rest under More",
    "On a computer: every screen in the side menu, with Recent on top",
    "A missing screen means your role or plan does not include it"], "phone-home.jpg")

screen("Business", "Admin", "business-management.jpg",
    "The company itself: plan, add-ons, payments to the platform, branches and support.",
    "Receipts and invoices print these details, and the plan decides which screens are switched on.",
    ["Overview", "Plan", "Add-ons", "Payments", "Support", "Settings"],   # src/features/business
    "Settings")
part("Business", "Plan, add-ons and branches", [
    "Plan: what you pay for and when it renews",
    "Add-ons: extra parts any paid plan can buy",
    "Payments: what the company has paid the platform",
    "Branches: a second branch is added here if the plan allows"])

screen("Settings", "Admin", "settings.jpg",
    "How the shop takes money, prints and connects to other services.",
    "The till only offers what is switched on here, and receipts print as set here.",
    ["Payment methods", "M-Pesa (Daraja)", "Airtel Money", "Paystack", "KRA", "AI assistant", "Canva",
     "Receipts & printing", "Invoices", "Selling online", "Export data", "Storage & old records"],  # settings/sections.ts
    "Workers and Roles")
part("Settings", "Money and documents", [
    "Payment methods: switch Cash, M-Pesa, Airtel Money, Card and Bank on or off",
    "M-Pesa (Daraja), Airtel Money, Paystack: connect the shop's own accounts",
    "Receipts & printing: paper size, printer, receipt text",
    "KRA: tax status and the monthly file; Export data: a copy of everything"])

screen("Workers", "Team", "workers.jpg",
    "The people who work in the business, their invitations, records and pay.",
    "Each person sees only what their role allows, and every action carries their name.",
    ["Active staff", "Invitations", "Worker record: job title, department, pay", "Remove from business"],
    "Roles")
part("Workers", "Inviting a person", [
    "Invite by email and choose a role",
    "The invitation works only for that email",
    "Revoke an invitation that was not accepted",
    "One person can work for more than one company and switch between them"])

screen("Roles", "Admin", "roles.jpg",
    "What each role can see and do, permission by permission.",
    "Access is decided in one place, and the database enforces it too, not just the screen.",
    ["Owner", "Manager", "Cashier", "Rider", "Custom changes per permission"],
    "Part C, the working day")

# ---------------- Part C ----------------
section("Part C. Running the shop", "Owner and staff, day to day")

flow("Process: a working day", [
    "Shift\nclock in", "POS\nsell", "Sales Log\nreceipts", "Payments\nmoney in and out",
    "Inventory\nstock moves", "Shift\nclock out", "Home\nowner checks"])

screen("Shift", "Team", "shift.jpg",
    "Clock in and clock out. Shows who is working and the shift's sales and cash.",
    "The cash in the drawer is checked against the shift's own records at the end.",
    ["Clock in", "Clock out", "Hours", "Shift report"], "POS, the till")

screen("POS (the till)", "Selling", "pos.jpg",
    "The till: products, customer, discount, delivery and payment, in one screen.",
    "Every sale saved here moves the stock, the money balance and the books together.",
    ["Products and scan (Alt+S)", "Cart", "Customer", "Discount", "Delivery", "Payment",
     "Hold this sale", "Save as a quote"],   # POSView.tsx
    "Paying at the till")
part("POS (the till)", "Paying", [
    "Cash: to the cash balance at once",
    "M-Pesa / Airtel: a prompt to the customer's phone, or pick the payment received",
    "Card: card machine or Paystack; Bank: needs the bank reference",
    "Credit: goes on the customer's account to pay later"], "pos.jpg")
part("POS (the till)", "Proof and the lock", [
    "Once the customer is paying, the sale is locked so the total can't change",
    "An M-Pesa or Airtel sale needs proof: the money arrived, or a manager approved the code",
    "Ask a manager to approve rings every manager; an approval lasts 10 minutes",
    "Pressing Complete sale twice never records the sale twice"], "pos.jpg")
part("POS (the till)", "Delivery, hold and quotes", [
    "Delivery: On our bill, Pay the rider, or Free",
    "Hold this sale and finish it later; held sales don't move money",
    "Save this cart as a quote; a quote later becomes a sale or an invoice",
    "No internet? The sale is kept on the device and sent later"], "pos.jpg")

flow("Process: one cash sale", [
    "Pick products", "Choose customer\n(optional)", "Choose Cash", "Complete sale",
    "Receipt", "Stock down,\ncash up, books posted"])

screen("Sales Log", "Selling", "sales-log.jpg",
    "Every sale and quote, with its receipt number (TXN-), method, status and who made it.",
    "Sales are never deleted. A mistake is fixed by a new record that keeps the books right.",
    ["Sales", "Quotes", "Open receipt (print or share)", "Refund (credit note)", "Edit sale (redo in the till)",
     "Void", "Attach a customer"],   # SalesView.tsx
    "Receipts and refunds")
part("Sales Log", "Receipts", [
    "Find a receipt by its number, today, yesterday or any date",
    "Open receipt to print it again or share it",
    "Attach a customer to a walk-in sale"], "sales-log.jpg")
part("Sales Log", "Refund, void and edit", [
    "Refund (credit note): all or part of a sale; money and books move back",
    "Void: cancels a sale and reverses its money and books; it stays on record",
    "Edit sale: takes the sale back into the till; what was paid still counts",
    "Example: KSh 10.00 paid, fixed to KSh 15.00, the prompt asks for KSh 5.00"], "phone-sales-log.jpg")

screen("Payment Prompts", "Selling", "payment-prompts.jpg",
    "Ask a customer to pay a debt or a deposit with a prompt on their phone.",
    "Debts get paid without the customer coming to the shop, and the payment is recorded by itself.",
    ["Choose customer", "Amount", "M-Pesa or Airtel prompt", "Pay with a link (QR)"], "Unclaimed Payments")

screen("Unclaimed Payments", "Money", "unclaimed-payments.jpg",
    "Money that reached the till with no sale or customer attached yet.",
    "No money is lost: every payment in waits here until someone matches it.",
    ["Till payments", "Reconcile", "Match to a Sale", "Put on an Account", "Flag", "History"],  # UnclaimedPaymentsView.tsx
    "Customers")

screen("Customers", "Customers", "customers.jpg",
    "Every customer with their details, sales, payments, debt, wallet, points and invoices.",
    "Knowing who owes what, and who buys most, is how a shop gets paid and keeps customers.",
    ["Details", "Activity: Sales, Payments, Wallet, Points", "Invoices", "Pay debt", "Add debt", "Top up",
     "Make invoice", "Email statement"],   # src/features/customers
    "Inside a customer")
part("Customers", "Details and history", [
    "Details: full name, phone, delivery place, credit terms",
    "Credit terms: pays on purchase, weekly or monthly",
    "Activity: every sale, payment, wallet move and point, newest first",
    "Notes kept with the customer"], "customers.jpg")
part("Customers", "Debt and wallet", [
    "Pay debt: records the payment, moves the money balance and the books",
    "Add debt: something owed from before",
    "Top up: money paid in ahead; Use wallet: pay from it",
    "What they owe, item by item"], "customers.jpg")
part("Customers", "Invoices and messages", [
    "Make invoice for what they owe; Open and share it",
    "Email statement of the account",
    "Payment reminder and Thank you messages",
    "Export their data or Erase personal details when they ask"], "customers.jpg")

screen("Promotions & Points", "Customers", "promotions.jpg",
    "Points customers earn, promotion codes for the till and website, and referrals.",
    "Rewards bring customers back, and every discount is recorded so the books still agree.",
    ["Overview", "Codes", "Referrals", "Points"],   # PromotionsView.tsx
    "Codes and points")
part("Promotions & Points", "Codes, referrals and points", [
    "Codes: KSh off, % off, wallet credit or a free item; Live, Ended & off, Archived",
    "Referrals: the person who invites and the new customer both get a reward",
    "Points: earned on what is paid; never paid out as cash",
    "Overview: what each promotion brought in"])

screen("Regular Orders", "Customers", "regular-orders.jpg",
    "Customers who get the same order on fixed days, shown By day.",
    "Nobody forgets a standing order; a delivered regular order becomes one sale.",
    ["By day", "Pauses and resume", "History", "Rings if not done"], "Feedback")

screen("Feedback", "Customers", "feedback.jpg",
    "Reviews and complaints from customers in one place.",
    "Unhappy customers are seen and answered before they leave for good.",
    ["Reviews", "My reminders", "By stars and mood: Happy, Neutral, Unhappy", "Newest, Best, Worst rated"],
    "Stock")

flow("Process: stock in and out", [
    "Buying\norder from supplier", "Receive\nstock goes up", "POS / website\nsale, stock down",
    "Transfer\nto another branch", "Adjust\nwith a reason", "Stock History\nevery change kept"])

screen("Inventory", "Stock", "inventory.jpg",
    "Products, prices, categories and how many are in stock.",
    "Nothing can be sold until a product exists, and stock is only as right as its counts.",
    ["Products", "Edit product", "Adjust stock", "Manage product categories", "Product code / scan"],
    "Products and counts")
part("Inventory", "Products and counts", [
    "Add a product with price, cost, category and code",
    "Adjust stock with a reason; the history keeps both figures",
    "Manage product categories for the till and website",
    "Same screen on a phone"], "phone-inventory.jpg")

screen("Stock History", "Stock", "stock-history.jpg",
    "Every change to stock: sales, receiving, transfers, adjustments, with who and when.",
    "Missing stock can always be traced. Records are kept, never deleted.",
    ["Filter by product", "By type of change", "Who and when"], "Stock Transfers")

screen("Stock Transfers", "Stock", "stock-transfers.jpg",
    "Stock sent from one branch to another, and received there.",
    "Branches share stock at cost without it looking like a sale.",
    ["Send", "Receive", "Request", "By product", "Found here / Arrived late"], "Production & BOM")

screen("Production & BOM", "Stock", "production.jpg",
    "Recipes (bill of materials) and production batches.",
    "Making a product uses up its ingredients, so the stock of both stays right.",
    ["Recipes per batch", "Batches", "Mark completed", "Return all ingredients", "Cancel batch"], "Buying")

screen("Buying", "Buying & deliveries", "buying.jpg",
    "Suppliers, purchase orders and supplier bills.",
    "Stock comes in at the real cost, and what the shop owes suppliers is always known.",
    ["Suppliers", "Orders", "Bills", "Settings", "Buy"],   # BuyingView.tsx
    "Inside Buying")
part("Buying", "From order to paid bill", [
    "Orders: ask a supplier; large orders wait for approval",
    "Receive the order: stock goes up at its cost",
    "Bills: what we owe each supplier; paying one moves money and books",
    "Suppliers can be invited to see their own orders"])

screen("Deliveries", "Buying & deliveries", "deliveries.jpg",
    "Riders, delivery requests, trips and delivery areas with prices.",
    "Every delivery is tracked and every rider is paid for exactly what they did.",
    ["Requests", "Trips", "Mine", "History", "Areas & prices"],   # RiderDeliveriesView.tsx
    "Rider pay")
part("Deliveries", "Riders and rider pay", [
    "Requests: open deliveries a rider can take",
    "Trips: one round, one pay, however many stops",
    "Rider pay counts as spending on the day it is owed",
    "Paying the rider later clears the debt, not counted twice"])

flow("Process: money in, money out", [
    "Sale or payment\nrecorded", "Money balance\nmoves", "Books\nposted", "Expenses\nand petty cash",
    "Finance\nprofit", "Same figure\non every screen"])

screen("Payments & Expenses", "Money", "payments-expenses.jpg",
    "Money in by method, the balance of each money account, and spending.",
    "Every balance is the sum of the records behind it. Nothing is kept by hand.",
    ["Payments", "Card payments", "Expenses", "Voids and refunds"], "Petty Cash")
part("Payments & Expenses", "Payments and expenses", [
    "Payments: money in by Cash, M-Pesa, Airtel, Card, Bank",
    "Card payments: what Paystack took and paid out",
    "Expenses: category, amount and who it was paid to",
    "Voids and refunds: the money that moved back"])

screen("Petty Cash", "Money", "petty-cash.jpg",
    "Small amounts taken from the till for small costs, each with a reason.",
    "The till's cash still adds up at the end of the shift.",
    ["Today", "7 days", "30 days", "Categories"], "Finance & Accounting")

screen("Finance & Accounting", "Money", "finance.jpg",
    "Profit, the books, who owes, VAT and KRA.",
    "Every sale, payment and expense posts to the books by itself, so the figures agree everywhere.",
    ["Summary", "Books", "Who owes", "KRA", "Checks", "VAT"],   # AccountingView.tsx
    "The books")
part("Finance & Accounting", "The books", [
    "Profit & loss: what was earned and spent",
    "Balance sheet and Trial balance: debits always equal credits",
    "Journal and Accounts: every entry, line by line",
    "Who owes: customers owe us, we owe suppliers"])
part("Finance & Accounting", "Checks, VAT and KRA", [
    "Checks: count money and stock against the records",
    "VAT: only when KRA eTIMS is connected",
    "KRA monthly file for the tax return"])

screen("Stock Report", "Reports", "stock-report.jpg",
    "A daily and monthly report per product: opening, in, sold, closing.",
    "The owner sees which products move and which go missing.",
    ["Day", "Month", "Dates", "Buyers by name", "Buyers by type"], "Admin screens")

screen("Email", "Admin", "email.jpg",
    "The shop's inbox, templates, automatic emails and delivery logs.",
    "Customers and staff are written to from the business, with a record of what was sent.",
    ["Inbox", "Compose", "Templates", "Automation", "Logs", "Mailboxes"], "Audit Log")

screen("Audit Log", "Admin", "audit-log.jpg",
    "Who changed what, and when.",
    "Any change can be traced to a person. The log can't be edited.",
    ["Today", "7 days", "30 days", "90 days", "Undo a change"], "Assistant")

screen("Assistant", "You & the app", "assistant.jpg",
    "Ask about your business in plain words and get answers from your own figures.",
    "Quick answers without building a report. It reads only what your role allows.",
    ["Ask a question", "Draft cards", "Follow-up questions"], "Notifications and profile")

screen("Notifications, My Profile, About", "You & the app", "notifications.jpg",
    "Alerts and messages; your details, PIN and sign out; the version and updates.",
    "Each person keeps their own access safe and knows when something needs them.",
    ["Notifications", "My Profile", "Join another business", "About this app"], "Part D, selling online")

# ---------------- Part D ----------------
section("Part D. Selling online", "The owner builds the website, the shopper buys, staff deliver")

flow("Process: an online order", [
    "Shopper browses", "Basket\n(stock held 30 min)", "Pays: M-Pesa,\nAirtel, card", "Online orders\nstaff accept",
    "Deliver", "Becomes a sale\nin the books"])

screen("Website", "Selling", "website.jpg",
    "The shop's own website: brand, design, pages and publishing, all in the app.",
    "Customers can order any time, and online orders land in the same stock and books.",
    ["Overview", "Brand", "Design", "Home page", "Pages", "Content", "Menu", "Search engines",
     "Address & publishing", "Statistics"],   # src/features/website/WebsiteView.tsx
    "Building the website")
part("Website", "Brand and Design", [
    "Brand: logo, colours (34 ready sets), fonts, opening hours, Google Maps place",
    "Design: 20 looks; those that fit your shop are marked",
    "Each choice can still be changed one by one"], "website.jpg")
part("Website", "Pages and publishing", [
    "Home page: each section has its own look",
    "Pages, Content, Menu: banners, adverts, footer, guides",
    "Changes save to a draft by themselves",
    "Customers see nothing new until you press Publish"], "website.jpg")

screen("Marketing", "Customers", "marketing.jpg",
    "Campaigns and adverts shown on your own website.",
    "Offers reach shoppers where they buy, and you see what each advert brought in.",
    ["Overview", "Campaigns", "Creative studio", "Placements", "Performance"], "The shopper")

part("The shopper", "Browse, basket, pay", [
    "Products and prices; sale prices next to the old price",
    "Basket holds the stock for 30 minutes at checkout",
    "Sign in with Google or email, or check out as a guest",
    "Pay by M-Pesa, Airtel Money or card"])
part("The shopper", "Follow the order", [
    "Every order has a status link: Copy link or Share to WhatsApp",
    "Track an order with the order number and phone",
    "See past orders, points and messages; leave a review",
    "A customer account belongs to that shop only"])

screen("Online orders", "Selling", "online-orders.jpg",
    "Orders from the website, with what was bought, payment, delivery and messages.",
    "Staff see online orders beside till sales; an order shows paid only when the provider confirms it.",
    ["Orders", "Messages", "Feedback", "Reviews", "Product ideas"],   # OnlineStoreView.tsx
    "The end: one sale through every screen")

# ---------------- End ----------------
section("Bringing it together", "One record, every screen")

flow("One sale through every screen", [
    "POS or website", "Sales Log", "Inventory and\nStock History", "Payments\nbalance",
    "Finance\nbooks", "Home and\nshift report"],
    "The same record moves every one of these. That is why the figures always agree.")

S.append(dict(kind="trouble"))
title("Thank you", "Questions?")
