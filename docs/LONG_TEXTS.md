# Long texts in the app (more than 8 words)

Read from the source code on 2026-12-13, branch `business-screen-billing`. 2274 texts.

> Snapshot from before the 2026-12-13 shortening pass. About 960 of the 1,080 on-screen explanations were cut to 8 words or fewer; this list is not regenerated.

- The number before each text is its word count. Click the line number to open it.
- `{…}` is a value filled in by the app (a name, an amount). `[a / b]` means one or the other shows; `[a]` shows only sometimes.
- A label with its own small explanation is listed as one text.

| Area | Explanations on screen | Pop-ups, errors, confirmations |
|---|---:|---:|
| Sign in, sign up, join | 31 | 32 |
| Guided tour | 21 | 0 |
| Plan, add-ons and paying for Denso | 40 | 19 |
| Settings, receipts, printers, export, About | 93 | 29 |
| POS, Quick sale, Sales log, shifts | 24 | 35 |
| Payments, prompts, petty cash, reconcile | 78 | 19 |
| Finance and books | 32 | 10 |
| Suppliers, buying, supplier portal | 45 | 16 |
| Stock, transfers, production | 20 | 10 |
| Customers, promotions, invoices, regular orders, messages | 54 | 14 |
| Deliveries and riders | 2 | 4 |
| Marketing | 43 | 16 |
| Email | 47 | 5 |
| Workers, roles, profile, audit log | 40 | 16 |
| Home, reminders, notifications, search, assistant | 25 | 23 |
| Business, branches, support | 24 | 8 |
| Shared parts used on many screens | 18 | 44 |
| Platform console | 136 | 9 |
| Website builder and Online orders | 170 | 21 |
| Customer shop website | 94 | 59 |
| Denso public site (home, plans, shops list) | 43 | 8 |
| **Total** | **1080** | **397** |

Also: 130 in help, guide and legal pages, and 16 ready-made messages to customers and suppliers. Part 5 has 651 messages that come from the server: refusals, notifications and the website assistant's fixed answers. Email wording, search-engine descriptions and read-aloud labels are not listed.


## Part 1. Explanations on screens, cards and tabs (1080)

### Sign in, sign up, join (31)

**[DbConnectScreen.tsx](../src/app/DbConnectScreen.tsx)**

- 15: Configure your cloud Supabase database URL and anonymous API keys to synchronize local offline transactions. ([60](../src/app/DbConnectScreen.tsx#L60))

**[TermsGate.tsx](../src/app/TermsGate.tsx)**

- 10: We updated the terms. Please read and accept them again. ([71](../src/app/TermsGate.tsx#L71))
- 22: Only invited staff may use the app. Keep your password and sign-in codes to yourself. Every change is recorded with your name. ([81](../src/app/TermsGate.tsx#L81))
- 15: Customer details are used for sales, receipts and points. They are never sold or shared. ([90](../src/app/TermsGate.tsx#L90))
- 9: Check items and the total before finishing a sale. ([99](../src/app/TermsGate.tsx#L99))
- 13: Offline sales send when the internet is back. Check before ending your shift. ([108](../src/app/TermsGate.tsx#L108))
- 11: The assistant can make mistakes. Check figures before relying on them. ([117](../src/app/TermsGate.tsx#L117))

**[AddPhoneScreen.tsx](../src/app/auth/AddPhoneScreen.tsx)**

- 15: [Signed in as {…}. ]Your team and the business use this number to reach you. ([33](../src/app/auth/AddPhoneScreen.tsx#L33))

**[AuthPortal.tsx](../src/app/auth/AuthPortal.tsx)**

- 9: Your account is not allowed to open this business. ([88](../src/app/auth/AuthPortal.tsx#L88))

**[BranchChooser.tsx](../src/app/auth/BranchChooser.tsx)**

- 20: You work in more than one place. Your role is shown for each; you can switch later without signing out. ([27](../src/app/auth/BranchChooser.tsx#L27))

**[JoinTeamScreen.tsx](../src/app/auth/JoinTeamScreen.tsx)**

- 9: A manager lets you in and chooses your role. ([32](../src/app/auth/JoinTeamScreen.tsx#L32))
- 13: Enter the 8-character code from your invitation email or the shop's QR picture. ([68](../src/app/auth/JoinTeamScreen.tsx#L68))
- 9: Sign in to add this business to your account. ([170](../src/app/auth/JoinTeamScreen.tsx#L170))

**[LoginScreen.tsx](../src/app/auth/LoginScreen.tsx)**

- 13: Sign in with Google, or with the email you used for your account. ([79](../src/app/auth/LoginScreen.tsx#L79))

**[PasswordResetScreens.tsx](../src/app/auth/PasswordResetScreens.tsx)**

- 11: We email you a 6-digit code to choose a new password. ([45](../src/app/auth/PasswordResetScreens.tsx#L45))
- 10: We sent it to {…}. It works for 10 minutes. ([93](../src/app/auth/PasswordResetScreens.tsx#L93))
- 10: Other devices signed in to this account are signed out. ([173](../src/app/auth/PasswordResetScreens.tsx#L173))

**[RegisterScreen.tsx](../src/app/auth/RegisterScreen.tsx)**

- 12: Next you set up your business, or join one with a code. ([147](../src/app/auth/RegisterScreen.tsx#L147))

**[VerifyEmailScreen.tsx](../src/app/auth/VerifyEmailScreen.tsx)**

- 9: We send a new code to the new address. ([59](../src/app/auth/VerifyEmailScreen.tsx#L59))
- 13: Enter the 6-digit code we sent to {…}. It works for 10 minutes. ([79](../src/app/auth/VerifyEmailScreen.tsx#L79))

**[ClaimPlatformAdminPrompt.tsx](../src/components/ClaimPlatformAdminPrompt.tsx)**

- 32: You are the first person here. The platform admin runs the console: businesses, plans and payments. You become its owner: nobody can remove you, and only you decide who else manages admins. ([45](../src/components/ClaimPlatformAdminPrompt.tsx#L45))

**[CompanyDetailsStep.tsx](../src/components/signup/CompanyDetailsStep.tsx)**

- 9: {…}, paid [yearly / monthly]. You pay on the next screen. ([72](../src/components/signup/CompanyDetailsStep.tsx#L72))
- 51: Your business is created now and opens as soon as you pay. Add-ons can still be added at checkout. If it is not paid for within 30 days, the business and your sign-in are deleted (the sign-in stays if you use it for another business). We email you reminders before that. ([103](../src/components/signup/CompanyDetailsStep.tsx#L103))

**[JoinWithCode.tsx](../src/components/signup/JoinWithCode.tsx)**

- 22: Enter the 8-character code from your invitation email or the shop's QR picture. Your name, email and phone go with the request. ([58](../src/components/signup/JoinWithCode.tsx#L58), [62](../src/components/signup/JoinWithCode.tsx#L62))

**[StartScreen.tsx](../src/components/signup/StartScreen.tsx)**

- 10: Start your own business, or join one you work for. ([158](../src/components/signup/StartScreen.tsx#L158))
- 16: Waiting for {…} They will let you in and choose your role. Then tap Check again. ([269](../src/components/signup/StartScreen.tsx#L269))
- 13: {…} did not let you in. Ask them if this is a mistake. ([285](../src/components/signup/StartScreen.tsx#L285))
- 18: {…} on {…} [, payment code {…}]. We will approve it soon; then you set up your business here. ([292](../src/components/signup/StartScreen.tsx#L292))
- 10: Your payment is in. Now tell us about your business. ([311](../src/components/signup/StartScreen.tsx#L311))
- 14: Your request for {…} was not approved. {…} You can choose a plan again. ([321](../src/components/signup/StartScreen.tsx#L321))
- 10: Join a business With the code the business gave you. ([344](../src/components/signup/StartScreen.tsx#L344))

### Guided tour (21)

**[tour.ts](../src/app/tour.ts)**

- 9: A quick tour of the screens you can use. ([10](../src/app/tour.ts#L10))
- 23: The branch you are working in. Switch here if you work at more than one; screens, cart and figures change to that branch. ([16](../src/app/tour.ts#L16))
- 16: Clock in when you start and out when you finish. Clocking out sends the shift report. ([22](../src/app/tour.ts#L22))
- 10: Your shift so far: time on shift, sales and deliveries. ([35](../src/app/tour.ts#L35))
- 10: The full checkout, with a cart, discounts, customers and credit. ([49](../src/app/tour.ts#L49))
- 11: Products, stock levels and categories. Record restocks, wastage and counts here. ([56](../src/app/tour.ts#L56))
- 14: Every restock, wastage, count, transfer and production change to stock, with who did it. ([63](../src/app/tour.ts#L63))
- 24: Send stock to another branch, ask one for stock, and confirm what arrived. A transfer is not a sale, so profit does not change. ([70](../src/app/tour.ts#L70))
- 15: Suppliers, orders, deliveries and bills. See what is running low and how much to order. ([77](../src/app/tour.ts#L77))
- 24: Every sale and its receipt. Reprint or share a receipt from here, or refund it: the sale stays and a credit note is made. ([84](../src/app/tour.ts#L84))
- 23: Switch points on or off, set what a point is worth, and see the points report. Promo codes and referrals are here too. ([98](../src/app/tour.ts#L98))
- 11: Record payments and expenses, and match M-Pesa till payments to customers. ([106](../src/app/tour.ts#L106))
- 17: Send an M-Pesa or Airtel Money prompt to a customer's phone and see when it is paid. ([113](../src/app/tour.ts#L113))
- 14: Record money taken from the till to spend, and what it was spent on. ([122](../src/app/tour.ts#L122))
- 14: Who changed what: product prices, suppliers, purchases, assets, files, and staff PINs and roles. ([129](../src/app/tour.ts#L129))
- 17: Profit, money in and out, debts and VAT. The books update from every sale, expense and payment. ([136](../src/app/tour.ts#L136))
- 15: Brand, design, home page, pages and menu. Changes stay in a draft until you publish. ([157](../src/app/tour.ts#L157))
- 16: Campaigns with banners, cards, videos and pop-ups on your website, on a schedule, with real figures. ([165](../src/app/tour.ts#L165))
- 11: Screens that don't fit on the bar, including Settings and About. ([236](../src/app/tour.ts#L236))
- 29: Ctrl+K searches, ? shows the shortcuts for this screen, and G then a letter opens a screen (G then P for POS). The full list is in About this app. ([247](../src/app/tour.ts#L247))
- 9: Low stock, M-Pesa payments, shift reports and other alerts. ([254](../src/app/tour.ts#L254))

### Plan, add-ons and paying for Denso (40)

**[CheckoutPanel.tsx](../src/components/checkout/CheckoutPanel.tsx)**

- 9: A prompt comes to your phone. Enter your PIN. ([30](../src/components/checkout/CheckoutPanel.tsx#L30))
- 9: Use a card saved on your phone or browser. ([32](../src/components/checkout/CheckoutPanel.tsx#L32))
- 11: Thank you. A receipt is on its way to your email. ([163](../src/components/checkout/CheckoutPanel.tsx#L163))
- 23: We charge this card for the next period on your paid-up date, after an email reminder. Turn it off any time on Plan. ([235](../src/components/checkout/CheckoutPanel.tsx#L235))
- 16: Secured by Paystack. The amount is set by us and can't be changed on the way. ([260](../src/components/checkout/CheckoutPanel.tsx#L260))
- 11: . This screen moves on by itself the moment the money arrives. ([375](../src/components/checkout/CheckoutPanel.tsx#L375))
- 16: on the page that opened. This screen moves on by itself the moment the money arrives. ([383](../src/components/checkout/CheckoutPanel.tsx#L383))
- 10: No prompt, or want to pay another way? Tap Cancel. ([399](../src/components/checkout/CheckoutPanel.tsx#L399))

**[CheckoutStep.tsx](../src/components/checkout/CheckoutStep.tsx)**

- 44: This costs less than what you pay now, so there is nothing to pay today. It starts on your paid-up date, and the next bill is the new price. Nothing is refunded for time already paid; you can undo it on Plan until then. ([147](../src/components/checkout/CheckoutStep.tsx#L147))

**[CompanyCheckoutGate.tsx](../src/components/checkout/CompanyCheckoutGate.tsx)**

- 16: Your sign-in is deleted too, unless you use it for another business. Pay to keep it. ([27](../src/components/checkout/CompanyCheckoutGate.tsx#L27))
- 14: A business not paid for within 7 days of being created is deleted. {…} ([28](../src/components/checkout/CompanyCheckoutGate.tsx#L28))
- 11: Not paid yet: this business is deleted after {…} ({…}). {…} ([33](../src/components/checkout/CompanyCheckoutGate.tsx#L33))
- 11: Your business is created. It opens the moment the payment arrives. ([77](../src/components/checkout/CompanyCheckoutGate.tsx#L77))
- 10: This business opens when its owner pays for the plan. ([83](../src/components/checkout/CompanyCheckoutGate.tsx#L83))

**[PaymentProblemSheet.tsx](../src/components/checkout/PaymentProblemSheet.tsx)**

- 29: We emailed you a copy and will answer by email. If money left your account and the payment does not show, we sort it out from the payment record. ([57](../src/components/checkout/PaymentProblemSheet.tsx#L57))
- 10: About payment {…}. We see its amount and status ourselves. ([79](../src/components/checkout/PaymentProblemSheet.tsx#L79))
- 16: e.g. I entered my PIN and money left my M-Pesa, but the app still says waiting. ([87](../src/components/checkout/PaymentProblemSheet.tsx#L87))
- 15: Paste the SMS from M-Pesa if you have it. It helps us find the money. ([90](../src/components/checkout/PaymentProblemSheet.tsx#L90))

**[CancelSubscriptionSheet.tsx](../src/components/plan/CancelSubscriptionSheet.tsx)**

- 37: Nothing more will be charged and nothing is refunded. [ You can keep using everything until {…}.] After that the company becomes read-only; your records stay safe. You can turn auto-renew back on, or pay, at any time. ([59](../src/components/plan/CancelSubscriptionSheet.tsx#L59))

**[PayPlatformSheet.tsx](../src/components/plan/PayPlatformSheet.tsx)**

- 21: {…} paid. We are checking it and will email you when it is approved. Nothing changes on your account until then. ([43](../src/components/plan/PayPlatformSheet.tsx#L43))
- 13: Paid and switched on. A receipt is on its way to your email. ([63](../src/components/plan/PayPlatformSheet.tsx#L63))
- 12: We check it and email you a receipt once it is approved. ([64](../src/components/plan/PayPlatformSheet.tsx#L64))
- 56: Pay by M-Pesa, card, Google Pay or Apple Pay. The amount is set by us, and Paystack's processing fee is shown before you pay. Plan time switches on as soon as it is paid, and you get a receipt by email. Pay by card and tick "Renew automatically" to have the next bill charged for you. ([111](../src/components/plan/PayPlatformSheet.tsx#L111))
- 10: Nothing is due. Start a payment for your plan below. ([115](../src/components/plan/PayPlatformSheet.tsx#L115))
- 14: Your plan is paid another way. Ask us if you want to pay online. ([129](../src/components/plan/PayPlatformSheet.tsx#L129))

**[PlanChooser.tsx](../src/components/plan/PlanChooser.tsx)**

- 21: Everything, for one branch and two staff. No payment. When it ends you choose a plan; until then nothing is lost. ([176](../src/components/plan/PlanChooser.tsx#L176))
- 30: Pay once instead of every month. Still runs on our servers, with a fixed storage allowance and paid top-ups. You bring your own AI key. Ask us for a price. ([261](../src/components/plan/PlanChooser.tsx#L261))
- 22: These companies bill you directly, not through us, and set their own prices. Check with them before you rely on these figures. ([505](../src/components/plan/PlanChooser.tsx#L505))

**[PlanUsageCard.tsx](../src/components/plan/PlanUsageCard.tsx)**

- 12: [{…} invited, not joined yet. ]Everyone counts, the owner and riders included. ([163](../src/components/plan/PlanUsageCard.tsx#L163))
- 11: AI assistant: your own AI key, no daily limit from us. ([174](../src/components/plan/PlanUsageCard.tsx#L174))
- 12: AI assistant: up to {…} questions a day for the whole business. ([175](../src/components/plan/PlanUsageCard.tsx#L175))
- 12: [Payment code {…}. ] The new plan starts when we approve it. {…} ([261](../src/components/plan/PlanUsageCard.tsx#L261))
- 10: Only the owner of the company can change its plan. ([321](../src/components/plan/PlanUsageCard.tsx#L321))
- 20: Nothing is deleted when a plan changes: locked screens come back as they were when the module is added again. ([325](../src/components/plan/PlanUsageCard.tsx#L325))

**[SubscriptionSection.tsx](../src/components/plan/SubscriptionSection.tsx)**

- 14: Includes the add-ons and the card fee. Paying by M-Pesa has its own fee. ([75](../src/components/plan/SubscriptionSection.tsx#L75))
- 15: The last card charge failed ({…} of 4 tries). Pay now to keep full access. ([81](../src/components/plan/SubscriptionSection.tsx#L81))
- 11: Charges the saved card on the paid-up date, after an email. ([90](../src/components/plan/SubscriptionSection.tsx#L90))
- 15: Add a card first: pay once by card and tick "Renew automatically with this card". ([90](../src/components/plan/SubscriptionSection.tsx#L90))
- 17: That card can't be saved for automatic renewal. Try another card, or pay by M-Pesa when reminded. ([100](../src/components/plan/SubscriptionSection.tsx#L100))

**[subscription.ts](../src/utils/subscription.ts)**

- 9: {…} due on {…} (pay by M-Pesa or card) ([75](../src/utils/subscription.ts#L75))

### Settings, receipts, printers, export, About (93)

**[DevicePermissionsPanel.tsx](../src/components/DevicePermissionsPanel.tsx)**

- 23: 1. Click the lock or Tune settings icon in your browser's address bar (top left of the screen, next to the web URL). ([239](../src/components/DevicePermissionsPanel.tsx#L239))
- 13: 2. Locate the blocked permission and change its dropdown status toggle to Allow. ([247](../src/components/DevicePermissionsPanel.tsx#L247))

**[LogCleanupPanel.tsx](../src/components/LogCleanupPanel.tsx)**

- 17: Deleting these logs frees space. Sales, stock history, points used and the audit trail are always kept. ([82](../src/components/LogCleanupPanel.tsx#L82))

**[NotificationSettingsPanel.tsx](../src/components/NotificationSettingsPanel.tsx)**

- 9: [Notifications paused / Notifications on] [You only get account and security alerts. / Turn this off to pause everything below.] ([94](../src/components/NotificationSettingsPanel.tsx#L94))

**[ShortcutTable.tsx](../src/components/ShortcutTable.tsx)**

- 10: Shortcuts don't work while typing, except F-keys, Ctrl+K and Esc. ([109](../src/components/ShortcutTable.tsx#L109))

**[DataExportPanel.tsx](../src/components/export/DataExportPanel.tsx)**

- 22: Summary, Charts, Daily sales, Sales, Product sales, Items sold, Expenses, Customer payments, Supplier payments, Products and stock, Customers, Profit and loss, Books ([27](../src/components/export/DataExportPanel.tsx#L27))
- 15: One Excel workbook with a summary, charts and a sheet for each kind of record. ([84](../src/components/export/DataExportPanel.tsx#L84))

**[FullExportPanel.tsx](../src/components/export/FullExportPanel.tsx)**

- 39: One ZIP file with every record of every branch from the first day (a spreadsheet file for each kind), a summary, and your uploaded pictures and files. Passwords and payment keys are left out. We email you the link. ([76](../src/components/export/FullExportPanel.tsx#L76))
- 11: {…} {…}[, made before deleting the company] [, {…}, until {…}] {…} ([89](../src/components/export/FullExportPanel.tsx#L89))

**[PrinterPicker.tsx](../src/components/receipts/PrinterPicker.tsx)**

- 14: No printers found. Switch the printer on[, keep it close to this phone] {…}. ([227](../src/components/receipts/PrinterPicker.tsx#L227))
- 9: , and make sure it is on the same Wi-Fi ([228](../src/components/receipts/PrinterPicker.tsx#L228))

**[ReceiptSettingsPanel.tsx](../src/components/receipts/ReceiptSettingsPanel.tsx)**

- 12: From the old receipt settings until it is set in Business settings. ([68](../src/components/receipts/ReceiptSettingsPanel.tsx#L68))
- 9: Used for the printer, the PDF and the preview. ([182](../src/components/receipts/ReceiptSettingsPanel.tsx#L182))
- 11: Change only if lines wrap or stop short on your printer. ([192](../src/components/receipts/ReceiptSettingsPanel.tsx#L192))
- 20: TXN- and the sale's code, for example TXN-D6EB287C. The same number shows in the Sales Log, search and the books. ([209](../src/components/receipts/ReceiptSettingsPanel.tsx#L209))
- 9: The last line, in green (black on thermal paper). ([280](../src/components/receipts/ReceiptSettingsPanel.tsx#L280))
- 14: A Code 128 barcode of the receipt ID, for looking the sale up later. ([292](../src/components/receipts/ReceiptSettingsPanel.tsx#L292))
- 12: The KRA QR code is added automatically to sales KRA has signed. ([294](../src/components/receipts/ReceiptSettingsPanel.tsx#L294))
- 27: None yet. Switch the printer on and search; [Bluetooth printers nearby and ]Wi-Fi printers on this network are found automatically. A printer is remembered after it prints. ([374](../src/components/receipts/ReceiptSettingsPanel.tsx#L374))
- 9: You still confirm the printer every time you print. ([455](../src/components/receipts/ReceiptSettingsPanel.tsx#L455))
- 11: These two apply to every till in the business (save below): ([466](../src/components/receipts/ReceiptSettingsPanel.tsx#L466))
- 14: Opens the receipt and the printer choice as soon as a sale is saved. ([471](../src/components/receipts/ReceiptSettingsPanel.tsx#L471))
- 11: Connected to KRA [test system (receipts are marked as not valid) / eTIMS] ([564](../src/components/receipts/ReceiptSettingsPanel.tsx#L564))
- 21: Receipts do not show a KRA section or KRA QR code until this business is connected and KRA signs each sale. ([581](../src/components/receipts/ReceiptSettingsPanel.tsx#L581))
- 14: Register for eTIMS (OSCU) on the KRA portal to get a device serial number. ([589](../src/components/receipts/ReceiptSettingsPanel.tsx#L589))
- 12: KRA's code for what you sell (from the eTIMS item classification list). ([641](../src/components/receipts/ReceiptSettingsPanel.tsx#L641))
- 12: Used when the business tax setting is off, and for delivery fees. ([656](../src/components/receipts/ReceiptSettingsPanel.tsx#L656))
- 10: Only staff who manage integrations can change the KRA connection. ([672](../src/components/receipts/ReceiptSettingsPanel.tsx#L672))
- 12: Payment methods and details, such as your M-Pesa till or bank account. ([798](../src/components/receipts/ReceiptSettingsPanel.tsx#L798))
- 10: A stamp with your business name and the invoice date. ([803](../src/components/receipts/ReceiptSettingsPanel.tsx#L803))
- 10: Make an invoice from a customer's page in Customers → Invoices. ([847](../src/components/receipts/ReceiptSettingsPanel.tsx#L847))

**[ReceiptSheet.tsx](../src/components/receipts/ReceiptSheet.tsx)**

- 10: PDF saved. Attach it to the email that just opened. ([187](../src/components/receipts/ReceiptSheet.tsx#L187))
- 11: Signed by the KRA test system (not a valid tax invoice). ([335](../src/components/receipts/ReceiptSheet.tsx#L335))
- 12: This sale is not saved online yet, so KRA cannot sign it. ([339](../src/components/receipts/ReceiptSheet.tsx#L339))
- 10: Not signed by KRA. The receipt has no KRA section. ([343](../src/components/receipts/ReceiptSheet.tsx#L343))
- 10: 0712 345 678 (or leave empty to pick a chat) ([413](../src/components/receipts/ReceiptSheet.tsx#L413))

**[AboutView.tsx](../src/features/AboutView.tsx)**

- 13: For licences and legal questions. For help using the app, contact your manager. ([206](../src/features/AboutView.tsx#L206))
- 20: © 2026 Denso. All rights reserved. Licensed software: use needs a paid licence. Copying or sharing the app is not allowed. ([294](../src/features/AboutView.tsx#L294))

**[TestAppDownloads.tsx](../src/features/TestAppDownloads.tsx)**

- 19: Version {…}. It installs next to Denso and uses the test database only. These links work for 6 hours. ([64](../src/features/TestAppDownloads.tsx#L64))

**[AiSettings.tsx](../src/features/settings/AiSettings.tsx)**

- 16: The AI is set up and kept running for you. Choose where your business uses it. ([57](../src/features/settings/AiSettings.tsx#L57))
- 9: Facts and tone for your business, e.g. opening hours. ([89](../src/features/settings/AiSettings.tsx#L89))
- 13: e.g. Answer briefly and in simple English. Our shop opens at 7 am. ([95](../src/features/settings/AiSettings.tsx#L95))

**[CanvaSetup.tsx](../src/features/settings/connections/CanvaSetup.tsx)**

- 21: Canva can't be connected on this system yet. You can still design in Canva and upload the file in Marketing → Studio. ([34](../src/features/settings/connections/CanvaSetup.tsx#L34))
- 10: Connected[ as {…}]. Create and import designs in Marketing → Studio. ([38](../src/features/settings/connections/CanvaSetup.tsx#L38))
- 15: Connect to create designs at an advert's exact size and import them into your library. ([44](../src/features/settings/connections/CanvaSetup.tsx#L44))

**[AirtelSetup.tsx](../src/features/settings/payments/AirtelSetup.tsx)**

- 12: Callback URL (paste it into your app on the Airtel developer portal) ([168](../src/features/settings/payments/AirtelSetup.tsx#L168))
- 10: Keep this private: it identifies your business to the app. ([189](../src/features/settings/payments/AirtelSetup.tsx#L189))
- 11: Send a prompt: the customer enters their PIN on their phone. ([346](../src/features/settings/payments/AirtelSetup.tsx#L346))
- 17: They paid on their own [ to {…}]: record it on the Payments tab with the transaction ID. ([353](../src/features/settings/payments/AirtelSetup.tsx#L353))

**[MpesaSetup.tsx](../src/features/settings/payments/MpesaSetup.tsx)**

- 19: M-Pesa prompts go through Paystack now. Connect your own Daraja app to send them to your own till instead. ([108](../src/features/settings/payments/MpesaSetup.tsx#L108))
- 15: Connect this business's own Daraja app so payments go to its own till. No Daraja? ([109](../src/features/settings/payments/MpesaSetup.tsx#L109))
- 45: From developer.safaricom.co.ke: Consumer Key and Secret are on your app; the Passkey comes by email after Go Live. For a till, Safaricom needs two numbers: the Store Number (Business Short Code) and the Till Number customers pay (PartyB). Empty secret boxes keep the saved ones. ([117](../src/features/settings/payments/MpesaSetup.tsx#L117))
- 11: Not registered: payments sent straight to the till won’t appear yet. ([256](../src/features/settings/payments/MpesaSetup.tsx#L256))
- 10: Last till payment received: {…}. Last prompt result received: {…}. ([260](../src/features/settings/payments/MpesaSetup.tsx#L260))
- 21: Type the amount, name and account reference. Sandbox till numbers are shared with other developers, so "Through Safaricom" registers again first. ([272](../src/features/settings/payments/MpesaSetup.tsx#L272))
- 15: Money paid straight to the till shows on the Payments tab to be sorted. {…} ([287](../src/features/settings/payments/MpesaSetup.tsx#L287))

**[PaystackSetup.tsx](../src/features/settings/payments/PaystackSetup.tsx)**

- 13: Paystack's fees are taken from what you receive. Customers pay your normal price. ([189](../src/features/settings/payments/PaystackSetup.tsx#L189))
- 20: Open a Paystack account for the business. Choose Kenya. Have your ID, KRA PIN and bank or M-Pesa details ready. ([215](../src/features/settings/payments/PaystackSetup.tsx#L215))
- 14: Wait for Paystack to approve the business. Until then it only takes test payments. ([219](../src/features/settings/payments/PaystackSetup.tsx#L219))
- 9: In Paystack, go to Settings, then API Keys & Webhooks. ([222](../src/features/settings/payments/PaystackSetup.tsx#L222))
- 16: Copy this address into {…} Webhook URL, then save in Paystack. Leave the Callback URL empty. ([226](../src/features/settings/payments/PaystackSetup.tsx#L226))
- 13: On the same page, copy the {…} Secret Key and paste it here. ([230](../src/features/settings/payments/PaystackSetup.tsx#L230))
- 9: Check the key with Paystack and switch it on. ([234](../src/features/settings/payments/PaystackSetup.tsx#L234))
- 10: Your own Daraja is connected, so M-Pesa prompts use it. ([290](../src/features/settings/payments/PaystackSetup.tsx#L290))
- 10: At the till, on Payment Prompts and on the website. ([291](../src/features/settings/payments/PaystackSetup.tsx#L291))
- 17: Choose the same as in your Paystack account. Money counts as Paystack until it is paid out. ([296](../src/features/settings/payments/PaystackSetup.tsx#L296))
- 32: A new key of the same Paystack account is fine at any time. For another account, wait until the Paystack balance on Payments is paid out, or those payouts won't be recorded. ([323](../src/features/settings/payments/PaystackSetup.tsx#L323))
- 13: Disconnect Paystack? Cards online stop[, and M-Pesa prompts too]. Past payments stay recorded. ([332](../src/features/settings/payments/PaystackSetup.tsx#L332))
- 25: Paystack still holds {…}. If you disconnect now, its payout won't be recorded here. Stop new payments instead, and disconnect once it is paid out. ([335](../src/features/settings/payments/PaystackSetup.tsx#L335))

**[sections.ts](../src/features/settings/sections.ts)**

- 10: Switch Cash, M-Pesa, Card, Bank or Airtel on or off ([32](../src/features/settings/sections.ts#L32))
- 9: Cards, M-Pesa and Airtel prompts without your own Daraja ([35](../src/features/settings/sections.ts#L35))
- 11: Download your records as a spreadsheet, or everything as a ZIP ([42](../src/features/settings/sections.ts#L42))

**[dataExport.ts](../src/services/dataExport.ts)**

- 15: Each sheet is one kind of record. Income, spending and profit come from the books. ([284](../src/services/dataExport.ts#L284))

**[devicePermissionService.ts](../src/services/devicePermissionService.ts)**

- 10: Used to scan barcodes and take product and profile photos. ([32](../src/services/devicePermissionService.ts#L32))
- 9: Used to pick logos and photos from your gallery. ([39](../src/services/devicePermissionService.ts#L39))
- 13: Used to keep products, customers and unsent sales on this device while offline. ([46](../src/services/devicePermissionService.ts#L46))
- 9: Used to search and ask the assistant by voice. ([53](../src/services/devicePermissionService.ts#L53))
- 10: Used for low stock alerts, payments, reminders and shift reports. ([67](../src/services/devicePermissionService.ts#L67))
- 9: Used to find and print to Bluetooth receipt printers. ([74](../src/services/devicePermissionService.ts#L74))
- 9: Used to call riders and customers from the app. ([95](../src/services/devicePermissionService.ts#L95))

**[logCleanup.ts](../src/services/logCleanup.ts)**

- 10: Points customers earned. Their balances stay; the Earned totals drop. ([12](../src/services/logCleanup.ts#L12))
- 10: The list of past backup runs (not the backups themselves). ([13](../src/services/logCleanup.ts#L13))

**[shortcuts.ts](../src/utils/shortcuts.ts)**

- 9: Reload: fetch the latest data (Ctrl+Shift+R restarts the app) ([86](../src/utils/shortcuts.ts#L86))
- 11: Add a customer to the last sale (they get the points) ([110](../src/utils/shortcuts.ts#L110))
- 19: Invite a supplier / new purchase / draft purchases from the ticked suggestions / enter a bill / return goods (on that tab) ([167](../src/utils/shortcuts.ts#L167))
- 9: Invoice a customer for what they owe, by period ([217](../src/utils/shortcuts.ts#L217))
- 11: Sell on credit; it is added to what the customer owes ([218](../src/utils/shortcuts.ts#L218))
- 9: Turn points on or off and set their value ([220](../src/utils/shortcuts.ts#L220))
- 12: 2 points per KSh 1 paid. Silver from 20,000, Gold from 60,000 ([221](../src/utils/shortcuts.ts#L221))
- 11: Swipe an invoice to delete it, or hold it to archive ([224](../src/utils/shortcuts.ts#L224))
- 9: Send an M-Pesa or Airtel prompt (G then M) ([229](../src/utils/shortcuts.ts#L229))
- 9: Sales Log → tap a sale → Edit sale or Refund ([254](../src/utils/shortcuts.ts#L254))
- 11: Swipe a notification to delete it, or hold it for more ([268](../src/utils/shortcuts.ts#L268))

### POS, Quick sale, Sales log, shifts (24)

**[ClockBar.tsx](../src/components/ClockBar.tsx)**

- 13: You were clocked out automatically At {…} after {…}. Nobody answered "Still working?". ([215](../src/components/ClockBar.tsx#L215))
- 9: Time is up. You are being clocked out automatically. ([307](../src/components/ClockBar.tsx#L307))
- 17: If you don't answer in {…}, you'll be clocked out automatically and the owners will be told. ([308](../src/components/ClockBar.tsx#L308))
- 9: Still clocked in after {…}. Forgot to clock out? ([334](../src/components/ClockBar.tsx#L334))

**[EndShiftModal.tsx](../src/components/EndShiftModal.tsx)**

- 9: No sales, payments or expenses were recorded this shift. ([318](../src/components/EndShiftModal.tsx#L318))

**[SaleCustomerPicker.tsx](../src/components/SaleCustomerPicker.tsx)**

- 9: Who bought this? They get the points for it. ([91](../src/components/SaleCustomerPicker.tsx#L91))

**[QuoteFromCartSheet.tsx](../src/components/sales/QuoteFromCartSheet.tsx)**

- 9: To sell later: Sales Log → Quotes → Sell in POS. ([119](../src/components/sales/QuoteFromCartSheet.tsx#L119))

**[RefundSheet.tsx](../src/components/sales/RefundSheet.tsx)**

- 10: {…} {…}[ {…} refunded before][ {…} still to pay out] ([153](../src/components/sales/RefundSheet.tsx#L153))
- 13: You can refund only today's sales. Ask a manager to refund this one. ([174](../src/components/sales/RefundSheet.tsx#L174))
- 34: The whole sale comes back (a credit note is made and stock returns), then its items open in the till so you fix them and charge again. Anything already in the till is replaced. ([178](../src/components/sales/RefundSheet.tsx#L178))
- 24: Not sent yet? Leave it empty: the refund is saved as "To pay" and no money leaves the account until you add the code. ([243](../src/components/sales/RefundSheet.tsx#L243))
- 15: Up to {…} can go back as money: what this sale was paid, less refunds. ([248](../src/components/sales/RefundSheet.tsx#L248))
- 16: Put the items back in stock Leave it off for spoilt goods that are thrown away. ([256](../src/components/sales/RefundSheet.tsx#L256))

**[POSView.tsx](../src/features/POSView.tsx)**

- 20: The fee goes on their account with the goods; they pay it later. We pay the rider, who collects nothing. ([69](../src/features/POSView.tsx#L69))
- 18: The fee is added to the bill and paid to us. We pay the rider, who collects nothing. ([70](../src/features/POSView.tsx#L70))
- 18: Not on our bill. The customer pays the rider the fee in cash and the rider keeps it. ([75](../src/features/POSView.tsx#L75))
- 12: The customer isn't charged. We pay the rider from our own money. ([80](../src/features/POSView.tsx#L80))
- 9: Hold this sale and serve the next customer (Alt+H) ([793](../src/features/POSView.tsx#L793))
- 9: {…} comes from the wallet [, {…} goes on credit. / . Nothing goes on credit.] ([987](../src/features/POSView.tsx#L987))
- 9: Referred by {…}. They get {…} after this sale. ([1415](../src/features/POSView.tsx#L1415))
- 11: [Delivery: free (we pay the rider {…}) / Delivery: customer pays the rider {…} in cash] not on bill ([1494](../src/features/POSView.tsx#L1494))
- 12: Saved on this device. It goes online when the internet is back. ([1715](../src/features/POSView.tsx#L1715))

**[SalesView.tsx](../src/features/SalesView.tsx)**

- 11: This sale was changed after it was made. See what changed. ([282](../src/features/SalesView.tsx#L282))
- 10: Logged by the system; nobody can change or remove them. ([447](../src/features/SalesView.tsx#L447))

### Payments, prompts, petty cash, reconcile (78)

**[RidersToPay.tsx](../src/components/RidersToPay.tsx)**

- 14: {…} Profit doesn't change: rider pay was counted on the day of each delivery. ([374](../src/components/RidersToPay.tsx#L374))
- 23: Taken from the till. It shows in the petty cashbook and comes off the cash you count at the end of the shift. ([375](../src/components/RidersToPay.tsx#L375))
- 12: The {…} balance on the Payments screen goes down by this amount. ([376](../src/components/RidersToPay.tsx#L376))

**[CardChargeSheet.tsx](../src/components/payments/CardChargeSheet.tsx)**

- 11: Charge {…} on your card machine. Then type the approval code. ([259](../src/components/payments/CardChargeSheet.tsx#L259))
- 11: Open the card page here, or let them scan the code. ([285](../src/components/payments/CardChargeSheet.tsx#L285))
- 12: Email for the receipt [(optional, the shop email is used if empty)] ([288](../src/components/payments/CardChargeSheet.tsx#L288))
- 12: Sends {…} to {…}. The customer then taps or inserts their card. ([300](../src/components/payments/CardChargeSheet.tsx#L300))
- 10: Waiting for the customer to tap or insert their card… ([313](../src/components/payments/CardChargeSheet.tsx#L313))

**[CardPaymentsPanel.tsx](../src/components/payments/CardPaymentsPanel.tsx)**

- 35: Paid by M-Pesa or Airtel Money: make the sale again with that method and this reference as its code. Otherwise it is recorded as a walk-in payment by itself, 30 minutes after it was paid. ([117](../src/components/payments/CardPaymentsPanel.tsx#L117))
- 10: Moves from the Paystack balance by itself, after Paystack's fees. ([208](../src/components/payments/CardPaymentsPanel.tsx#L208))

**[ExpensesPanel.tsx](../src/components/payments/ExpensesPanel.tsx)**

- 15: No expenses yet. Record rent, wages, transport and other costs here so profit is right. ([249](../src/components/payments/ExpensesPanel.tsx#L249))

**[MobileMoneyPhoneField.tsx](../src/components/payments/MobileMoneyPhoneField.tsx)**

- 20: Take the payment manually (the customer pays to the till and you type the code) or use another phone number. ([22](../src/components/payments/MobileMoneyPhoneField.tsx#L22))
- 15: This is [a {…} / an unknown] number, and there is no mobile money prompt for it here. ([47](../src/components/payments/MobileMoneyPhoneField.tsx#L47))
- 14: That isn't a Kenyan mobile number. Type it as 07…, 01…, 254… or +254…. ([128](../src/components/payments/MobileMoneyPhoneField.tsx#L128))

**[OfflineSalesSheet.tsx](../src/components/payments/OfflineSalesSheet.tsx)**

- 16: A sale here counts once the server saves it. Sending one again never records it twice. ([87](../src/components/payments/OfflineSalesSheet.tsx#L87))

**[PayLinkQr.tsx](../src/components/payments/PayLinkQr.tsx)**

- 10: Scan with the phone camera to pay on that phone ([45](../src/components/payments/PayLinkQr.tsx#L45))

**[PaymentCodeField.tsx](../src/components/payments/PaymentCodeField.tsx)**

- 15: Paid to the till, not given to a sale yet. Tap the customer's: {…} {…} ([159](../src/components/payments/PaymentCodeField.tsx#L159))
- 11: {…}. This sale uses {…} [; {…} stays waiting for another sale. / .] ([193](../src/components/payments/PaymentCodeField.tsx#L193))
- 14: {…} smaller payment[s] waiting can't pay this sale alone. Split them in Payments > Unclaimed. ([208](../src/components/payments/PaymentCodeField.tsx#L208))

**[PaymentsList.tsx](../src/components/payments/PaymentsList.tsx)**

- 19: This walk-in payment becomes the customer's payment. It pays their debt first, then the rest goes to their wallet. ([548](../src/components/payments/PaymentsList.tsx#L548))
- 10: Pays {…} of their {…} debt [, {…} to their wallet] . ([573](../src/components/payments/PaymentsList.tsx#L573))
- 16: Voiding takes {…} back out of the {…} balance {…} {…} . The record stays, marked Voided. ([589](../src/components/payments/PaymentsList.tsx#L589))
- 15: Is this someone's payment? Use Give to a customer to put it on their account. ([636](../src/components/payments/PaymentsList.tsx#L636))

**[ReconcilePanel.tsx](../src/components/payments/ReconcilePanel.tsx)**

- 12: {…} [{…} repeat Safaricom messages ignored (each counted once). ] {…} Checked {…}. ([199](../src/components/payments/ReconcilePanel.tsx#L199))
- 14: Safaricom is not sending this till's confirmations, so M-Pesa codes can't be checked here. ([204](../src/components/payments/ReconcilePanel.tsx#L204))
- 17: Everything agrees: every payment is linked, no refund is owed, and the Payments balances match the books. ([214](../src/components/payments/ReconcilePanel.tsx#L214))

**[TestTillPaymentSheet.tsx](../src/components/payments/TestTillPaymentSheet.tsx)**

- 15: Sends the same callback Safaricom sends, so it is recorded like a real till payment. ([88](../src/components/payments/TestTillPaymentSheet.tsx#L88))
- 15: Also checks that Safaricom can reach the app. Safaricom sets the payer name and number. ([89](../src/components/payments/TestTillPaymentSheet.tsx#L89))
- 17: What the customer typed as the account, e.g. an invoice or phone number. Leave empty for none. ([94](../src/components/payments/TestTillPaymentSheet.tsx#L94))

**[TillInbox.tsx](../src/components/payments/TillInbox.tsx)**

- 11: Money sent straight to the till. Say what each one was. ([70](../src/components/payments/TillInbox.tsx#L70))
- 10: A customer's payment (pays their debt first, then their wallet) ([120](../src/components/payments/TillInbox.tsx#L120))

**[TillPromptPanel.tsx](../src/components/payments/TillPromptPanel.tsx)**

- 25: Offline. Not a failure: hold the sale. If the customer pays, it shows here when you're back. Don't use their SMS code for this one. ([50](../src/components/payments/TillPromptPanel.tsx#L50))
- 26: Offline. Not a failure: if the customer pays, the money is kept and shows here when you're back. Or type the code from their {…} SMS. ([51](../src/components/payments/TillPromptPanel.tsx#L51))
- 30: No answer yet. If they say they paid, hold the sale: it shows here by itself. Don't use their SMS code for this one. If they didn't, send a link. ([52](../src/components/payments/TillPromptPanel.tsx#L52))
- 14: No code yet. If they paid, type the code from their {…} SMS above. ([53](../src/components/payments/TillPromptPanel.tsx#L53))
- 12: Prompt sent for {…}. Waiting for the customer to enter their PIN. ([54](../src/components/payments/TillPromptPanel.tsx#L54))
- 10: This number is {…}'s. Link the sale to them? ([235](../src/components/payments/TillPromptPanel.tsx#L235))
- 10: This number belongs to {…} customers. Which one is paying? ([236](../src/components/payments/TillPromptPanel.tsx#L236))
- 17: Prompts take whole shillings and this sale has cents. Take the payment manually and type its code. ([311](../src/components/payments/TillPromptPanel.tsx#L311))
- 12: Paystack is slow to answer. Check the customer's phone for the prompt. ([321](../src/components/payments/TillPromptPanel.tsx#L321))
- 14: The total changed after the prompt was sent. Send a new prompt for {…}. ([324](../src/components/payments/TillPromptPanel.tsx#L324))
- 9: Try again, use another number or send a link. ([346](../src/components/payments/TillPromptPanel.tsx#L346))

**[TillSaleLink.tsx](../src/components/payments/TillSaleLink.tsx)**

- 9: Paid for a sale already rung up as M-Pesa ([76](../src/components/payments/TillSaleLink.tsx#L76))
- 13: {…} sales need exactly this amount. Check the receipt number with the customer. ([105](../src/components/payments/TillSaleLink.tsx#L105))

**[PaymentPromptView.tsx](../src/features/PaymentPromptView.tsx)**

- 12: Paid at the till: the sale saved with this code takes it. ([198](../src/features/PaymentPromptView.tsx#L198))
- 9: Recorded on {…}'s account (debt first, then wallet). ([199](../src/features/PaymentPromptView.tsx#L199))
- 13: They should see the request on their phone. Waiting for {…} to confirm. ([206](../src/features/PaymentPromptView.tsx#L206))
- 17: Still no result from {…}. It can take a few minutes; the result updates here by itself. ([207](../src/features/PaymentPromptView.tsx#L207))
- 15: M-Pesa and Airtel Money are switched off for this business, or not set up yet. ([378](../src/features/PaymentPromptView.tsx#L378))
- 18: Your role can't send payment prompts. Ask the admin to allow M-Pesa or Airtel Money prompts under Roles. ([379](../src/features/PaymentPromptView.tsx#L379))
- 28: Recorded as a payment once they approve: a customer's pays their debt first, then tops up their wallet. It isn't a sale; ring sales up at the till. ([475](../src/features/PaymentPromptView.tsx#L475))

**[PettyCashView.tsx](../src/features/PettyCashView.tsx)**

- 13: It's deducted from the cash you count at the end of the shift. ([258](../src/features/PettyCashView.tsx#L258))

**[UnclaimedPaymentsView.tsx](../src/features/UnclaimedPaymentsView.tsx)**

- 16: Money paid to the till that is not yet tied to a sale or a customer. ([301](../src/features/UnclaimedPaymentsView.tsx#L301))
- 14: Nothing to sort out. Every till payment is tied to a sale or customer. ([367](../src/features/UnclaimedPaymentsView.tsx#L367))
- 12: [Search results / Suggested M-Pesa sales near this time] . Nothing is linked until you confirm. ([766](../src/features/UnclaimedPaymentsView.tsx#L766))
- 18: No M-Pesa sale with a balance found. Search by receipt number, or record it on a customer's account. ([775](../src/features/UnclaimedPaymentsView.tsx#L775))
- 13: Confirm: {…} of {…} pays sale {…}. [ {…} stays unclaimed. / The payment will be fully claimed.] ([854](../src/features/UnclaimedPaymentsView.tsx#L854))
- 23: Records the {…} left as the customer's payment: pays their debt first, then their wallet. This moves money and posts to the books. ([901](../src/features/UnclaimedPaymentsView.tsx#L901))
- 10: Pays {…} of their {…} debt[, {…} to their wallet]. ([919](../src/features/UnclaimedPaymentsView.tsx#L919))
- 20: Recorded on a customer's account. To change it, void that payment on the Payments screen; this one then returns here. ([1082](../src/features/UnclaimedPaymentsView.tsx#L1082))
- 9: No prompt exceptions. Every paid prompt reached its sale. ([1180](../src/features/UnclaimedPaymentsView.tsx#L1180))
- 35: These prompts were paid, but their sale was removed or already covered. The money was recorded as a walk-in or customer payment, so nothing is lost. Check each one and say how it was sorted. ([1188](../src/features/UnclaimedPaymentsView.tsx#L1188))

**[reconciliation.ts](../src/services/reconciliation.ts)**

- 11: Money received, its code is on a sale but not linked ([76](../src/services/reconciliation.ts#L76))
- 13: Link it to that sale. No money moves: the sale already counted it. ([76](../src/services/reconciliation.ts#L76))
- 9: Money received, not given to a sale or customer ([77](../src/services/reconciliation.ts#L77))
- 13: Open it and give it to the sale or customer it is for. ([77](../src/services/reconciliation.ts#L77))
- 22: Check the M-Pesa statement for the code. It links by itself when Safaricom's record arrives. Not there: the sale was not paid. ([78](../src/services/reconciliation.ts#L78))
- 18: Find the rest on the statement and give it to the sale, or collect it from the customer. ([79](../src/services/reconciliation.ts#L79))
- 14: Money given to a different sale than the one its code was typed on ([80](../src/services/reconciliation.ts#L80))
- 9: Move it to the sale that carries the code. ([80](../src/services/reconciliation.ts#L80))
- 9: Paid prompt could not be matched to its sale ([81](../src/services/reconciliation.ts#L81))
- 14: Pay it, then record the account and the code of the money sent back. ([82](../src/services/reconciliation.ts#L82))
- 14: Pay it again (any account) and record the code. It stays owed until then. ([83](../src/services/reconciliation.ts#L83))
- 21: On the device that made it, open the red bar: fix the payment code or drop the sale with a reason. ([84](../src/services/reconciliation.ts#L84))
- 14: Compare with the M-Pesa statement; record the money by hand if it is real. ([87](../src/services/reconciliation.ts#L87))
- 9: A record could not be posted to the books ([88](../src/services/reconciliation.ts#L88))
- 10: Retry the books. If it fails again, report the problem. ([88](../src/services/reconciliation.ts#L88))
- 11: Count the money and record the count in Finance > Books > Checks. ([89](../src/services/reconciliation.ts#L89))

### Finance and books (32)

**[AccountingView.tsx](../src/features/AccountingView.tsx)**

- 10: {…} record[s] could not be posted to the books. {…} ([299](../src/features/AccountingView.tsx#L299))
- 12: {…} to {…}. Tap a line to see what is in it. ([345](../src/features/AccountingView.tsx#L345))
- 9: Off by {…}. Rebuild the books from Lock & rebuild. ([385](../src/features/AccountingView.tsx#L385))
- 10: Debits and credits differ. Rebuild the books from Lock & rebuild. ([416](../src/features/AccountingView.tsx#L416))
- 15: {…} entr[y / ies]. Search by JE number, what it was for, or a customer or supplier. ([573](../src/features/AccountingView.tsx#L573))
- 15: The app made this entry. To change it, change the {…} itself; the books follow. ([663](../src/features/AccountingView.tsx#L663))
- 9: For stock, use Count money & stock → Match stock instead. ([866](../src/features/AccountingView.tsx#L866))
- 11: Debit: money in or an expense. Credit: where it came from. ([898](../src/features/AccountingView.tsx#L898))
- 15: The app posts to this account: you can rename it, but not change its kind. ([951](../src/features/AccountingView.tsx#L951))
- 13: Codes usually start 1 (own), 2 (owe), 3 (owner), 4 (income), 5–6 (expenses). ([964](../src/features/AccountingView.tsx#L964))
- 11: {…} customer['s / s'] balance differs from the customer screen. Check Lock & rebuild. ([1008](../src/features/AccountingView.tsx#L1008))
- 13: {…} {…} Billed {…}[ returned {…}] paid {…}[ {…} received, not billed yet] ([1086](../src/features/AccountingView.tsx#L1086))
- 9: {…} was paid on account, not against one purchase. ([1109](../src/features/AccountingView.tsx#L1109))
- 12: The {…} balance on the Payments screen goes down by this amount. ([1191](../src/features/AccountingView.tsx#L1191))
- 10: The stock account against stock on hand × each product's cost ([1269](../src/features/AccountingView.tsx#L1269))
- 21: [More / Less] than the books by {…}. This is booked as cash short or over, and the Payments screen balance becomes {…}. ([1343](../src/features/AccountingView.tsx#L1343))
- 28: VAT charged on sales each month, VAT on supplier bills (claimed back), and what was paid to KRA. File the return on iTax; this gives you the figures. ([1373](../src/features/AccountingView.tsx#L1373))
- 26: "With VAT" is sales that charged VAT; the rest were zero-rated or VAT was off. "Owed to KRA now" is VAT charged less VAT on purchases. ([1413](../src/features/AccountingView.tsx#L1413))
- 26: After you close a month (or file VAT), lock it. Nothing dated on or before the lock date can change; later corrections are booked after it. ([1481](../src/features/AccountingView.tsx#L1481))
- 18: A sale or payment is never held up by the books; if posting fails it is listed here. ([1491](../src/features/AccountingView.tsx#L1491))
- 10: Redo all automatic entries. Use if the books look wrong. ([1509](../src/features/AccountingView.tsx#L1509))

**[FinanceView.tsx](../src/features/FinanceView.tsx)**

- 9: includes {…} invoiced[, {…} of it not paid yet] ([359](../src/features/FinanceView.tsx#L359))
- 17: {…} of {…} items sold before costs were recorded on sales; their cost uses today's product cost. ([371](../src/features/FinanceView.tsx#L371))
- 9: Bars below the line are days that lost money ([375](../src/features/FinanceView.tsx#L375))
- 9: Also {…} in payments not linked to a customer. ([421](../src/features/FinanceView.tsx#L421))
- 9: Wallet money pays first; only the rest is owed ([426](../src/features/FinanceView.tsx#L426))
- 12: Points are never cash; they come off a price or a debt ([483](../src/features/FinanceView.tsx#L483))
- 13: {…} came off sale prices, so sales above are already lower by that. ([489](../src/features/FinanceView.tsx#L489))
- 9: {…} paid off debt and is taken off profit. ([490](../src/features/FinanceView.tsx#L490))

**[accounting.ts](../src/services/accounting.ts)**

- 10: Value used up on equipment this period (no money moves) ([561](../src/services/accounting.ts#L561))
- 10: Money in that is not a sale: rent received, commission ([562](../src/services/accounting.ts#L562))
- 9: What an account held when you started these books ([563](../src/services/accounting.ts#L563))

### Suppliers, buying, supplier portal (45)

**[AskSupplierSheet.tsx](../src/components/buying/AskSupplierSheet.tsx)**

- 26: It is ringing on [their phone / {…} phones] until they accept it. You will get a notification when they see it, and again when they accept or decline. ([110](../src/components/buying/AskSupplierSheet.tsx#L110))
- 22: Nobody at {…} has the app yet, so it can't ring for them. The request is saved; send them the words below. ([116](../src/components/buying/AskSupplierSheet.tsx#L116))
- 13: they don't have the app, so you'll send it by WhatsApp or SMS ([149](../src/components/buying/AskSupplierSheet.tsx#L149))
- 12: Only this supplier gets the request, even if others sell it too. ([160](../src/components/buying/AskSupplierSheet.tsx#L160))
- 9: e.g. We need 200 pieces tomorrow, before 8 am ([203](../src/components/buying/AskSupplierSheet.tsx#L203))

**[BuyingSheets.tsx](../src/components/buying/BuyingSheets.tsx)**

- 17: Ordered {…} {…} [ {…} already in] [ {…} came damaged] {…} to come {…} each {…} [ for {…}] ([148](../src/components/buying/BuyingSheets.tsx#L148))
- 10: not linked to a product, so not added to stock ([151](../src/components/buying/BuyingSheets.tsx#L151))
- 17: Set each product's cost to the price paid here Profit on later sales uses the new cost. ([179](../src/components/buying/BuyingSheets.tsx#L179))
- 9: Claimed back from KRA; shown on the VAT page ([270](../src/components/buying/BuyingSheets.tsx#L270))
- 10: The bill is {…} [more / less] than the goods received. {…} ([282](../src/components/buying/BuyingSheets.tsx#L282))
- 22: That is above the {…}% allowed, so someone who approves purchases has to check it before it counts or can be paid. ([284](../src/components/buying/BuyingSheets.tsx#L284))
- 13: That is within what is allowed; stock value is adjusted by the difference. ([285](../src/components/buying/BuyingSheets.tsx#L285))
- 12: The {…} balance on the Payments screen goes down by this amount. ([342](../src/components/buying/BuyingSheets.tsx#L342))

**[SupplierAccessSheet.tsx](../src/components/buying/SupplierAccessSheet.tsx)**

- 11: Only the owner or an admin can give suppliers app access. ([114](../src/components/buying/SupplierAccessSheet.tsx#L114))

**[SuppliersTeamCard.tsx](../src/components/buying/SuppliersTeamCard.tsx)**

- 13: No suppliers yet. Choose the Supplier role in the form to add one. ([72](../src/components/buying/SuppliersTeamCard.tsx#L72))

**[BuyingView.tsx](../src/features/BuyingView.tsx)**

- 10: {…} without a reorder level. Tick All to set them. ([323](../src/features/BuyingView.tsx#L323))
- 14: {…} {…} in stock [ level {…} / no level] [ sells {…}/day] [ {…} on order] [ {…} coming] ([342](../src/features/BuyingView.tsx#L342))
- 12: {…} {…} in stock sold {…} in 30 days[ low-stock level {…}] ([455](../src/features/BuyingView.tsx#L455))
- 9: Above the limit of the person who placed them. ([519](../src/features/BuyingView.tsx#L519))
- 12: Stock to other branches above the sender's limit. Nothing has left yet. ([548](../src/features/BuyingView.tsx#L548))
- 10: Bill {…} before VAT goods received {…} [more / less] by {…} ([585](../src/features/BuyingView.tsx#L585))
- 13: Say why the difference is right. The price difference goes to stock value. ([604](../src/features/BuyingView.tsx#L604))
- 15: It goes back to a draft and the person who placed it is told why. ([605](../src/features/BuyingView.tsx#L605))
- 18: Goods that arrived. Enter the bill when it comes; until then they sit in Goods received, not billed. ([658](../src/features/BuyingView.tsx#L658))
- 19: Deliveries the shop pays the rider for. Riders without an account show by the name typed at the sale. ([716](../src/features/BuyingView.tsx#L716))
- 13: Stock goes down and you owe the supplier less, at what you paid. ([778](../src/features/BuyingView.tsx#L778))
- 19: Orders and stock transfers above a role's limit wait for approval. Empty: no limit. Owners and admins have none. ([865](../src/features/BuyingView.tsx#L865))
- 22: They are told when an order waits, if its amount is within their limit. The person who placed it can't approve it. ([876](../src/features/BuyingView.tsx#L876))
- 9: Only the owner or an admin can change these. ([904](../src/features/BuyingView.tsx#L904))

**[SupplierPortalView.tsx](../src/features/SupplierPortalView.tsx)**

- 12: Your supplier access was removed. Ask the business to invite you again. ([139](../src/features/SupplierPortalView.tsx#L139))
- 25: Requests: when {…} runs low, they ask you here and your phone rings. Accept with the day you will deliver, or Decline and say why. ([186](../src/features/SupplierPortalView.tsx#L186))
- 15: Orders: what {…} ordered from you. Tap Confirm and pick the day you will deliver. ([187](../src/features/SupplierPortalView.tsx#L187))
- 18: Prices: requests for your prices. Type a price for each item (untick what you can't supply) and send. ([188](../src/features/SupplierPortalView.tsx#L188))
- 9: Received: what arrived at their shop, and anything damaged. ([189](../src/features/SupplierPortalView.tsx#L189))
- 12: Statement: your bills, what they paid and what they still owe you. ([190](../src/features/SupplierPortalView.tsx#L190))
- 14: My details: your phone, email, KRA PIN and how you want to be paid. ([191](../src/features/SupplierPortalView.tsx#L191))
- 16: You only see your own business with them. Keys: / search, [ ] change part, R refresh, ? this help. ([193](../src/features/SupplierPortalView.tsx#L193))
- 11: No bills yet. Once they enter your invoice it shows here. ([517](../src/features/SupplierPortalView.tsx#L517))
- 11: Kept by you; {…} uses them to reach and pay you. ([587](../src/features/SupplierPortalView.tsx#L587))

**[SuppliersView.tsx](../src/features/SuppliersView.tsx)**

- 12: Link each item to a product so receiving it adds to stock. ([660](../src/features/SuppliersView.tsx#L660))
- 12: {…} {…}[ by {…}][ approved by {…}][ last received {…} by {…}] ([772](../src/features/SuppliersView.tsx#L772))
- 22: {…} is above the limit of the person who placed it. It is ordered once someone allowed that amount approves it. {…} ([821](../src/features/SuppliersView.tsx#L821))
- 14: Not approved by {…}: {…}. Change it and place it again, or cancel it. ([827](../src/features/SuppliersView.tsx#L827))
- 14: Edit it to add what was ordered; receiving adds only listed items to stock. ([851](../src/features/SuppliersView.tsx#L851))
- 9: Not linked to a product: not added to stock ([859](../src/features/SuppliersView.tsx#L859))

### Stock, transfers, production (20)

**[InventoryView.tsx](../src/features/InventoryView.tsx)**

- 10: Restocking records a purchase; ask someone who can buy stock ([758](../src/features/InventoryView.tsx#L758))
- 10: Changed only through Adjust stock, so every change is logged. ([1489](../src/features/InventoryView.tsx#L1489))

**[ProductionBOMView.tsx](../src/features/ProductionBOMView.tsx)**

- 11: Immediate Stock Deduction: Ingredients come off stock when the batch starts. ([823](../src/features/ProductionBOMView.tsx#L823))

**[StockReportView.tsx](../src/features/StockReportView.tsx)**

- 9: [{…}{…} short / {…}{…} more] than the {…} the records expect ([512](../src/features/StockReportView.tsx#L512))

**[StockTransfersView.tsx](../src/features/StockTransfersView.tsx)**

- 16: There is no other branch. Branches must have the same owner; add one under Business Management. ([581](../src/features/StockTransfersView.tsx#L581))
- 10: {…} {…} at {…} new here, added when it arrives ([609](../src/features/StockTransfersView.tsx#L609))
- 20: {…} [product / products] {…} at cost. Comes off {…}'s stock now;[ added to {…} / added at the other branch] when they confirm what arrived. ([689](../src/features/StockTransfersView.tsx#L689))
- 11: {…} [product / products]. {…} sends what it can; you confirm what arrives. ([690](../src/features/StockTransfersView.tsx#L690))
- 19: Count what actually arrived. Only that is added to {…}'s stock; anything missing is reported back to {…}. ([940](../src/features/StockTransfersView.tsx#L940))
- 10: {…} asked for this. Change an amount to send less. ([945](../src/features/StockTransfersView.tsx#L945))
- 17: [Drafted when a purchase for {…} arrived here. ]Check the amounts, then send. Nothing has left yet. ([950](../src/features/StockTransfersView.tsx#L950))
- 13: Worth {…} at cost, above {…}'s limit. Nothing has left yet. {…} ([955](../src/features/StockTransfersView.tsx#L955))
- 10: Someone who can approve this amount has to send it. ([956](../src/features/StockTransfersView.tsx#L956))
- 29: Part of this didn't reach {…}. If it never left, say it was found here; if it was lost on the way, write it off as a stock loss. ([962](../src/features/StockTransfersView.tsx#L962))
- 18: Part of this didn't arrive. If it came later, record it here so it is added to stock. ([963](../src/features/StockTransfersView.tsx#L963))
- 10: New here: it will be added to this branch's products. ([1003](../src/features/StockTransfersView.tsx#L1003))
- 15: Cost here goes from {…} to {…} (average of what you have and what came) ([1006](../src/features/StockTransfersView.tsx#L1006))
- 9: The stock goes back into {…}. {…} is told. ([1069](../src/features/StockTransfersView.tsx#L1069))
- 9: Ask a manager to confirm this when it arrives. ([1141](../src/features/StockTransfersView.tsx#L1141))
- 9: Someone who can send stock has to answer this. ([1142](../src/features/StockTransfersView.tsx#L1142))

### Customers, promotions, invoices, regular orders, messages (54)

**[DuplicateCustomers.tsx](../src/components/DuplicateCustomers.tsx)**

- 12: The kept record's customer type, payment terms, delivery schedule and notes stay. ([152](../src/components/DuplicateCustomers.tsx#L152))
- 11: All sales, payments and online logins move to the kept record. ([195](../src/components/DuplicateCustomers.tsx#L195))
- 9: {…}'s record will close. This can't be undone. ([206](../src/components/DuplicateCustomers.tsx#L206))
- 9: Check that they are the same person before merging. ([302](../src/components/DuplicateCustomers.tsx#L302))
- 11: For someone who signed up with a different number or email. ([391](../src/components/DuplicateCustomers.tsx#L391))

**[InvoiceLookControls.tsx](../src/components/invoices/InvoiceLookControls.tsx)**

- 10: The receipt has no closing texts yet (Settings → Receipts → Messages). ([53](../src/components/invoices/InvoiceLookControls.tsx#L53))
- 10: No QR code is chosen for receipts (Settings → Receipts → Codes). ([60](../src/components/invoices/InvoiceLookControls.tsx#L60))
- 10: Drag the stamp on the preview to move it. {…} ([64](../src/components/invoices/InvoiceLookControls.tsx#L64))

**[InvoicePaper.tsx](../src/components/invoices/InvoicePaper.tsx)**

- 11: Stamp: {…}. Drag, or use the arrow keys, to move it. ([255](../src/components/invoices/InvoicePaper.tsx#L255))

**[InvoiceSheet.tsx](../src/components/invoices/InvoiceSheet.tsx)**

- 10: This customer owes nothing, so there is nothing to invoice. ([388](../src/components/invoices/InvoiceSheet.tsx#L388))
- 9: This invoice: {…} . Owed on the whole account: {…} . ([549](../src/components/invoices/InvoiceSheet.tsx#L549))
- 10: Amounts come from the sales and cannot be changed here. ([714](../src/components/invoices/InvoiceSheet.tsx#L714))
- 9: Your stamp with the invoice date, beside the totals. ([787](../src/components/invoices/InvoiceSheet.tsx#L787))
- 11: The receipt's is used while "Close like the receipt" is on. ([795](../src/components/invoices/InvoiceSheet.tsx#L795))
- 10: Labels, stamp wording and other defaults are in Settings → Invoices. ([846](../src/components/invoices/InvoiceSheet.tsx#L846))

**[CustomerReferralCard.tsx](../src/components/loyalty/CustomerReferralCard.tsx)**

- 27: A new customer who gives this code gets {…}; You, {…} gets {…} after their first purchase of at least {…} Ksh by the end of {…}. ([57](../src/components/loyalty/CustomerReferralCard.tsx#L57))

**[PointsSettings.tsx](../src/components/loyalty/PointsSettings.tsx)**

- 15: 2 pts per KSh 1 paid, 1 pt per KSh 1 of debt paid off ([109](../src/components/loyalty/PointsSettings.tsx#L109))
- 9: Silver from 20,000, Gold from 60,000. Never goes down. ([110](../src/components/loyalty/PointsSettings.tsx#L110))

**[BulkMessageComposer.tsx](../src/components/messaging/BulkMessageComposer.tsx)**

- 11: {…} is not a known detail; it goes out as written. ([579](../src/components/messaging/BulkMessageComposer.tsx#L579))
- 10: {…} of {…} left out: [they haven't agreed to offers / they turned messages off]. ([597](../src/components/messaging/BulkMessageComposer.tsx#L597))

**[GroupPicker.tsx](../src/components/messaging/GroupPicker.tsx)**

- 10: Same heading: any of them. Different headings: all of them. ([114](../src/components/messaging/GroupPicker.tsx#L114))

**[CustomerRegularOrders.tsx](../src/components/regular/CustomerRegularOrders.tsx)**

- 10: None. Add one if we supply them on fixed days. ([63](../src/components/regular/CustomerRegularOrders.tsx#L63))

**[RegularOrderManage.tsx](../src/components/regular/RegularOrderManage.tsx)**

- 12: Paused. These customers have no app account, so send the message yourself. ([78](../src/components/regular/RegularOrderManage.tsx#L78))
- 15: The order stays. Deliveries in the pause are skipped: no sale, debt or rider job. ([92](../src/components/regular/RegularOrderManage.tsx#L92))
- 17: Goes to their account if they have one; otherwise you can send it by WhatsApp or SMS. ([126](../src/components/regular/RegularOrderManage.tsx#L126))
- 10: e.g. Milk paused for the holiday, back on 6 Jan ([127](../src/components/regular/RegularOrderManage.tsx#L127))
- 9: This pauses {…} orders: {…}. Tap again to confirm. ([129](../src/components/regular/RegularOrderManage.tsx#L129))
- 14: The usual week carries on from this day. Nothing already recorded is made again. ([161](../src/components/regular/RegularOrderManage.tsx#L161))

**[RegularOrderSheets.tsx](../src/components/regular/RegularOrderSheets.tsx)**

- 12: The customer asked for this. The owner or a manager confirms it. ([168](../src/components/regular/RegularOrderSheets.tsx#L168))
- 11: Their wallet ({…}) pays first; the rest goes on their debt. ([277](../src/components/regular/RegularOrderSheets.tsx#L277))
- 11: Saved. They have no app account, so send the message yourself. ([334](../src/components/regular/RegularOrderSheets.tsx#L334))
- 9: This day only. The usual week stays the same. ([348](../src/components/regular/RegularOrderSheets.tsx#L348))
- 17: Goes to their account if they have one; otherwise you can send it by WhatsApp or SMS. ([369](../src/components/regular/RegularOrderSheets.tsx#L369))

**[CommunicationCenterView.tsx](../src/features/CommunicationCenterView.tsx)**

- 11: Your role can't message customers. Ask an admin to allow it. ([75](../src/features/CommunicationCenterView.tsx#L75))
- 10: When you're given a shift, a reminder shows up here. ([252](../src/features/CommunicationCenterView.tsx#L252))

**[CustomerFeedbackView.tsx](../src/features/CustomerFeedbackView.tsx)**

- 9: Reviews customers leave on the website show up here. ([676](../src/features/CustomerFeedbackView.tsx#L676))
- 13: Swipe a review left to archive or delete it. Hold it for more. ([691](../src/features/CustomerFeedbackView.tsx#L691))

**[PromotionsView.tsx](../src/features/PromotionsView.tsx)**

- 11: Loyalty points are off. Ask a manager to switch them on. ([329](../src/features/PromotionsView.tsx#L329))
- 13: Sales that used a code, not extra sales it caused. Refunds left out. ([516](../src/features/PromotionsView.tsx#L516))
- 11: No promotions yet. Make a code and give it to customers. ([582](../src/features/PromotionsView.tsx#L582))
- 11: Add it to the cart; the code takes its price off. ([920](../src/features/PromotionsView.tsx#L920))
- 9: Only % or KSh off, for anyone, on all products. ([966](../src/features/PromotionsView.tsx#L966))
- 16: No referral programme. Customers share a code; both sides get a reward after the first purchase. ([1133](../src/features/PromotionsView.tsx#L1133))
- 10: Both sides get their rewards now. Recorded with your name. ([1251](../src/features/PromotionsView.tsx#L1251))
- 15: Neither side gets a reward. A welcome discount already taken stays. Recorded with your name. ([1251](../src/features/PromotionsView.tsx#L1251))
- 9: For good. A new code can be given later. ([1274](../src/features/PromotionsView.tsx#L1274))

**[RegularOrdersView.tsx](../src/features/RegularOrdersView.tsx)**

- 12: {…} in stock regular orders {…} usual sales about {…} a day ([167](../src/features/RegularOrdersView.tsx#L167))
- 13: Add one with the Add button, or from the customer’s page in Customers. ([188](../src/features/RegularOrdersView.tsx#L188))
- 18: From {…}, everyone's phone rings while today's orders are not all delivered or skipped, then every 2 hours. ([297](../src/features/RegularOrdersView.tsx#L297))

**[InvoicesSection.tsx](../src/features/customers/InvoicesSection.tsx)**

- 12: Swipe an invoice left to archive or delete, or hold for more. ([167](../src/features/customers/InvoicesSection.tsx#L167))

**[messageVariables.ts](../src/services/messaging/messageVariables.ts)**

- 10: money in the customer's wallet with the shop, with currency ([69](../src/services/messaging/messageVariables.ts#L69))
- 12: what the customer's points take off a purchase, with currency (not cash) ([75](../src/services/messaging/messageVariables.ts#L75))
- 12: Use 2 to 30 small letters, numbers or \_, starting with a letter. ([162](../src/services/messaging/messageVariables.ts#L162))

**[regularOrders.ts](../src/services/regularOrders.ts)**

- 9: Enough, but little left for walk-in sales. Consider ordering. ([493](../src/services/regularOrders.ts#L493))

### Deliveries and riders (2)

**[RiderDeliveriesView.tsx](../src/features/RiderDeliveriesView.tsx)**

- 10: Delivery requests are not available right now. Try again later. ([412](../src/features/RiderDeliveriesView.tsx#L412))
- 10: {…} of {…} items not checked. Did {…} get everything? ([495](../src/features/RiderDeliveriesView.tsx#L495))

### Marketing (43)

**[AdPreview.tsx](../src/features/marketing/AdPreview.tsx)**

- 15: The campaign page shows its banner, words, products, video and other pictures in that order. ([245](../src/features/marketing/AdPreview.tsx#L245))

**[CampaignEditor.tsx](../src/features/marketing/CampaignEditor.tsx)**

- 16: It is on your website now (visitors may need up to a minute to see it). ([164](../src/features/marketing/CampaignEditor.tsx#L164))
- 9: It will start by itself at its start time. ([164](../src/features/marketing/CampaignEditor.tsx#L164))
- 11: Not saved yet. Nothing shows on your website until you publish. ([259](../src/features/marketing/CampaignEditor.tsx#L259))
- 17: Name it, set its dates, then add its creatives. Nothing shows on your website until you publish. ([301](../src/features/marketing/CampaignEditor.tsx#L301))
- 14: Description For your team, and the campaign page if it has no other words. ([326](../src/features/marketing/CampaignEditor.tsx#L326))
- 9: Ends Leave empty to run until you end it ([347](../src/features/marketing/CampaignEditor.tsx#L347))
- 12: Priority 1 to 100. Higher shows first when campaigns share a space. ([352](../src/features/marketing/CampaignEditor.tsx#L352))
- 16: Page or address A page of your website such as /shop, or an address starting https:// ([376](../src/features/marketing/CampaignEditor.tsx#L376))
- 11: Offer label Shown as a badge, e.g. "Up to 40% off" ([391](../src/features/marketing/CampaignEditor.tsx#L391))
- 11: Promotion code From Promotions & Points; the discount itself is set there ([394](../src/features/marketing/CampaignEditor.tsx#L394))
- 18: Fixed: it has been public, and shared links must keep working. Copy the campaign for a new address. ([399](../src/features/marketing/CampaignEditor.tsx#L399))
- 10: Optional. Gives the campaign its own page. Fixed once published. ([400](../src/features/marketing/CampaignEditor.tsx#L400))
- 10: Used by product promotions, category banners and the campaign page. ([409](../src/features/marketing/CampaignEditor.tsx#L409))
- 13: No creatives yet. Add a banner, cards, a video or a message bar. ([423](../src/features/marketing/CampaignEditor.tsx#L423))
- 12: No figures yet. They start when the campaign shows on your website. ([464](../src/features/marketing/CampaignEditor.tsx#L464))

**[CampaignEmailCard.tsx](../src/features/marketing/CampaignEmailCard.tsx)**

- 11: Send this campaign to {…}? Each email has an unsubscribe link. ([51](../src/features/marketing/CampaignEmailCard.tsx#L51))

**[CampaignsScreen.tsx](../src/features/marketing/CampaignsScreen.tsx)**

- 12: No campaigns yet. Start one for your next offer, launch or season. ([60](../src/features/marketing/CampaignsScreen.tsx#L60))

**[CreativeForm.tsx](../src/features/marketing/CreativeForm.tsx)**

- 16: [Video / Picture] {…}, ideally {…} px wide or more[, MP4, up to 50 MB and 3 minutes] ([122](../src/features/marketing/CreativeForm.tsx#L122))
- 15: Phone version Optional. Without one, phones show the same [video / picture], cropped around its focal point. ([138](../src/features/marketing/CreativeForm.tsx#L138))
- 18: Play by itself, muted, when on screen Never for visitors who ask for less motion or save data ([160](../src/features/marketing/CreativeForm.tsx#L160))
- 9: Optional; leave empty when the picture already has words ([167](../src/features/marketing/CreativeForm.tsx#L167))
- 19: Picture description Read aloud to people who can't see it. Say what it shows and any words on it. ([184](../src/features/marketing/CreativeForm.tsx#L184))
- 11: Hide this creative Keeps it and its figures without showing it ([191](../src/features/marketing/CreativeForm.tsx#L191))

**[DashboardScreen.tsx](../src/features/marketing/DashboardScreen.tsx)**

- 9: Your campaigns and how they do. Times in {…}. ([65](../src/features/marketing/DashboardScreen.tsx#L65))
- 17: No adverts have been shown yet. Figures appear here once a published campaign is on your website. ([83](../src/features/marketing/DashboardScreen.tsx#L83))

**[MediaPicker.tsx](../src/features/marketing/MediaPicker.tsx)**

- 15: Nothing here yet. Upload a file, or make one in Canva from the Creative studio. ([108](../src/features/marketing/MediaPicker.tsx#L108))
- 17: Click the part that must stay in view when the picture is cropped (arrow keys move it). ([176](../src/features/marketing/MediaPicker.tsx#L176))

**[PerformanceScreen.tsx](../src/features/marketing/PerformanceScreen.tsx)**

- 11: How often your adverts were seen, clicked and led to orders. ([48](../src/features/marketing/PerformanceScreen.tsx#L48))

**[PlacementsScreen.tsx](../src/features/marketing/PlacementsScreen.tsx)**

- 13: Time zone for campaign dates Campaigns start and end by this clock. {…} ([50](../src/features/marketing/PlacementsScreen.tsx#L50))
- 18: Seconds per advert Moves on only when there are several, never for visitors who ask for less motion ([87](../src/features/marketing/PlacementsScreen.tsx#L87))
- 21: One pop-up per visit at most. Never on the cart, checkout or account pages. Closes with Esc or a tap outside. ([101](../src/features/marketing/PlacementsScreen.tsx#L101))

**[StudioScreen.tsx](../src/features/marketing/StudioScreen.tsx)**

- 13: Pictures up to 10 MB, videos up to 50 MB and 3 minutes. ([53](../src/features/marketing/StudioScreen.tsx#L53))
- 13: The library is empty. Upload pictures or videos, or make them in Canva. ([70](../src/features/marketing/StudioScreen.tsx#L70))
- 19: Description What it shows, for people who can't see it. Used when a creative has none of its own. ([139](../src/features/marketing/StudioScreen.tsx#L139))
- 15: Made in Canva. To change it, edit the design in Canva and import it again. ([148](../src/features/marketing/StudioScreen.tsx#L148))
- 10: Optional. Any design tool works; upload the finished file here. ([187](../src/features/marketing/StudioScreen.tsx#L187))
- 12: In Canva, choose Create a design, then Custom size: {…} × {…} px. ([197](../src/features/marketing/StudioScreen.tsx#L197))
- 15: Design the advert. Keep important words away from the edges: phones may crop a little. ([198](../src/features/marketing/StudioScreen.tsx#L198))
- 11: Upload the downloaded file here, then add it to a campaign. ([200](../src/features/marketing/StudioScreen.tsx#L200))
- 15: Connected[ as {…}]. Designs stay in your Canva account; imports are copied into this library. ([218](../src/features/marketing/StudioScreen.tsx#L218))
- 10: Canva exports it and it is copied into your library. ([252](../src/features/marketing/StudioScreen.tsx#L252))
- 28: Pictures come in as JPG at {…} px wide; videos as MP4 at 1080p with a cover picture. Paid Canva elements you haven't bought can stop the export. ([264](../src/features/marketing/StudioScreen.tsx#L264))

### Email (47)

**[EmailDocumentSheet.tsx](../src/components/EmailDocumentSheet.tsx)**

- 9: The PDF is attached, made from the saved record. ([52](../src/components/EmailDocumentSheet.tsx#L52))

**[AutomationScreen.tsx](../src/features/email/AutomationScreen.tsx)**

- 14: {…} Always sent: people need it to sign in or keep their account safe. ([56](../src/features/email/AutomationScreen.tsx#L56))
- 14: Hours. The same email to the same person isn't repeated sooner. 0 = no limit. ([64](../src/features/email/AutomationScreen.tsx#L64))
- 42: Choose which emails go by themselves. Each one is sent only after the event is saved (a sale, a payment confirmed by M-Pesa, an invitation), never from a button alone. A failed email is tried 5 times over about half an hour. ([94](../src/features/email/AutomationScreen.tsx#L94))

**[InboxScreen.tsx](../src/features/email/InboxScreen.tsx)**

- 9: Nothing waiting. New emails show here as they arrive. ([138](../src/features/email/InboxScreen.tsx#L138))
- 19: Emails sent to [your business / the platform] and answers to its emails. Reply here and it goes from the same address. ([159](../src/features/email/InboxScreen.tsx#L159))
- 12: Receiving email isn't switched on yet, so nothing new arrives here. {…} ([165](../src/features/email/InboxScreen.tsx#L165))

**[LogsScreen.tsx](../src/features/email/LogsScreen.tsx)**

- 12: Every email, newest first. Tap one to see what happened to it. ([160](../src/features/email/LogsScreen.tsx#L160))
- 12: No emails here yet. They appear as soon as one is queued. ([177](../src/features/email/LogsScreen.tsx#L177))

**[MailboxesScreen.tsx](../src/features/email/MailboxesScreen.tsx)**

- 37: Each domain's MX record must point to Resend (Resend > Domains > Receiving). The first is the main one: addresses we give out use it. Mail to the others is filed the same way. Leave empty to stop receiving. ([112](../src/features/email/MailboxesScreen.tsx#L112))
- 14: Nothing is being dropped. Mail that can't be filed shows here with the reason. ([143](../src/features/email/MailboxesScreen.tsx#L143))
- 20: Receiving email isn't switched on for the platform yet. Until it is, replies go to your own reply-to address (Settings). ([193](../src/features/email/MailboxesScreen.tsx#L193))
- 25: When a customer replies to a receipt, invoice or order email, it arrives in this inbox. Off: replies go to the reply-to address in Settings. ([203](../src/features/email/MailboxesScreen.tsx#L203))

**[SettingsScreen.tsx](../src/features/email/SettingsScreen.tsx)**

- 10: How platform emails look and where people can reach you. ([79](../src/features/email/SettingsScreen.tsx#L79))
- 9: How your business's emails look and where replies go. ([79](../src/features/email/SettingsScreen.tsx#L79))
- 9: Shown as who your emails are from. Empty: "{…}". ([84](../src/features/email/SettingsScreen.tsx#L84))
- 13: One short line under every email, e.g. opening hours or your KRA PIN. ([90](../src/features/email/SettingsScreen.tsx#L90))
- 11: Your logo from Business settings, at the top of every email. ([95](../src/features/email/SettingsScreen.tsx#L95))
- 13: Add a logo in Business settings first; until then emails show your initial. ([95](../src/features/email/SettingsScreen.tsx#L95))
- 12: Invitation download links. Empty: the newest release's own files, read from latest.json. ([102](../src/features/email/SettingsScreen.tsx#L102))
- 12: Addresses that bounced or reported spam. Nothing more is sent to them. ([118](../src/features/email/SettingsScreen.tsx#L118))
- 18: Emails are sent from the platform's verified domain, with a backup route if the main one is down. ([122](../src/features/email/SettingsScreen.tsx#L122))
- 14: Each kind of email has its own mailbox on that domain (orders@, payments@, team@ ...). ([123](../src/features/email/SettingsScreen.tsx#L123))
- 27: Your emails carry your name and replies go to you. They come from your own domain once it is verified below; until then from the platform domain. ([123](../src/features/email/SettingsScreen.tsx#L123))
- 18: Adverts stop at 80 a day so order, payment and account emails always fit in the daily allowance. ([124](../src/features/email/SettingsScreen.tsx#L124))
- 12: An address that bounces or reports spam is blocked from then on. ([125](../src/features/email/SettingsScreen.tsx#L125))
- 19: The domain's SPF, DKIM and DMARC are checked in the email provider's dashboard (Domains); the app can't read them. ([126](../src/features/email/SettingsScreen.tsx#L126))

**[TemplateEditor.tsx](../src/features/email/TemplateEditor.tsx)**

- 12: Continuing your draft from {…}. New emails still use the earlier words. ([184](../src/features/email/TemplateEditor.tsx#L184))
- 12: This email doesn't know {…}. Pick a value from the list instead. ([243](../src/features/email/TemplateEditor.tsx#L243))
- 14: {…} With your real records this email would not be sent; change the words. ([245](../src/features/email/TemplateEditor.tsx#L245))

**[TemplatesScreen.tsx](../src/features/email/TemplatesScreen.tsx)**

- 14: Emails people get from the platform itself: sign-in codes, security notices, invitations and subscription. ([35](../src/features/email/TemplatesScreen.tsx#L35))
- 18: Every email your business sends. Change the words; the amounts, items and dates always come from the record. ([36](../src/features/email/TemplatesScreen.tsx#L36))
- 12: No email matches "{…}". Try a word like invoice, receipt or invitation. ([50](../src/features/email/TemplatesScreen.tsx#L50))
- 12: {…} To: {…}. [ Changed {…}.] [ {…} sent in 30 days.] [ {…} failed.] ([66](../src/features/email/TemplatesScreen.tsx#L66))

**[ThreadView.tsx](../src/features/email/ThreadView.tsx)**

- 10: Show pictures (the sender may see that you opened it) ([107](../src/features/email/ThreadView.tsx#L107))
- 10: Goes from the {…} address; their answer comes back here. ([295](../src/features/email/ThreadView.tsx#L295))
- 10: You can read this mailbox but not answer from it. ([417](../src/features/email/ThreadView.tsx#L417))

**[labels.ts](../src/features/email/labels.ts)**

- 13: In the queue; it goes within a minute or at its set time. ([19](../src/features/email/labels.ts#L19))
- 10: The email service accepted it. Not yet reported as delivered. ([21](../src/features/email/labels.ts#L21))
- 12: The receiving mail server hasn't taken it yet; the service keeps trying. ([22](../src/features/email/labels.ts#L22))
- 13: Opened, as far as the mail app reported it (many apps block this). ([24](../src/features/email/labels.ts#L24))
- 11: The address doesn't accept mail. Nothing more is sent to it. ([25](../src/features/email/labels.ts#L25))
- 12: The recipient marked it as spam. Nothing more is sent to them. ([26](../src/features/email/labels.ts#L26))
- 9: Not sent after its tries. The reason is below. ([27](../src/features/email/labels.ts#L27))
- 12: Not sent on purpose (turned off, no address, or a bounced address). ([28](../src/features/email/labels.ts#L28))
- 11: Leave a blank line between paragraphs. \*\*Two stars\*\* make text bold. ([52](../src/features/email/labels.ts#L52))
- 10: Shown only when the email has somewhere to link to. ([53](../src/features/email/labels.ts#L53))

### Workers, roles, profile, audit log (40)

**[SecurityGuard.tsx](../src/components/SecurityGuard.tsx)**

- 9: Your role {…} is not allowed to use this. ([45](../src/components/SecurityGuard.tsx#L45))
- 12: Ask the admin to allow this for your role in Workers → Roles. ([61](../src/components/SecurityGuard.tsx#L61))

**[WorkedHoursPanel.tsx](../src/components/WorkedHoursPanel.tsx)**

- 10: Could not load hours. Check the connection and try again. ([175](../src/components/WorkedHoursPanel.tsx#L175))

**[JoinCodePanel.tsx](../src/components/staff/JoinCodePanel.tsx)**

- 20: One code lets one person ask to join. You let them in and choose their role; then the code stops. ([172](../src/components/staff/JoinCodePanel.tsx#L172))
- 23: Code {…} was used by {…}. Nobody else can use it. Answer their request below; make a new code for the next person. ([179](../src/components/staff/JoinCodePanel.tsx#L179))
- 9: Revoking this code prevents anyone from using it again. ([300](../src/components/staff/JoinCodePanel.tsx#L300))

**[PermissionsView.tsx](../src/features/PermissionsView.tsx)**

- 12: This role always has every permission, so it can't be changed here. ([226](../src/features/PermissionsView.tsx#L226))
- 14: This is your own role. Only the Owner or an Admin can change it. ([231](../src/features/PermissionsView.tsx#L231))

**[ProfileView.tsx](../src/features/ProfileView.tsx)**

- 9: You are not signed in. Please sign in first. ([62](../src/features/ProfileView.tsx#L62))

**[WorkersView.tsx](../src/features/WorkersView.tsx)**

- 13: Invite people to work with you and choose what each person can do. ([456](../src/features/WorkersView.tsx#L456))
- 9: Only they can change it, from their own account. ([498](../src/features/WorkersView.tsx#L498))
- 10: Email (to sign in; leave empty to only add them) ([503](../src/features/WorkersView.tsx#L503))
- 11: Someone who already uses the app joins with the same account. ([505](../src/features/WorkersView.tsx#L505))
- 13: Work details for {…} only. Other businesses they work for keep their own. ([561](../src/features/WorkersView.tsx#L561))
- 22: With an email they get a code to sign in and see only their own orders, price requests, deliveries and payments. {…} ([683](../src/features/WorkersView.tsx#L683))
- 15: Only the owner or an admin can send the invitation; you can add the supplier. ([684](../src/features/WorkersView.tsx#L684))
- 16: As {…} you can see the team. Ask the admin to invite people or change roles. ([767](../src/features/WorkersView.tsx#L767))
- 9: No invitations yet. Use "Send invitation" to invite someone. ([982](../src/features/WorkersView.tsx#L982))
- 9: The code was emailed to them and works once. ([1075](../src/features/WorkersView.tsx#L1075))

**[permissions.ts](../src/utils/permissions.ts)**

- 16: Change the website (look, pages, pictures, reviews, guides, shop settings), publish it and see its visitors ([248](../src/utils/permissions.ts#L248))
- 10: Send stock to other branches, answer their requests, settle shortages ([283](../src/utils/permissions.ts#L283))
- 11: Ask another branch for stock (without being able to send any) ([284](../src/utils/permissions.ts#L284))
- 10: Make and cancel sales orders, deliver them (stock goes out) ([303](../src/utils/permissions.ts#L303))
- 9: See invoices, credit notes and who owes on them ([304](../src/utils/permissions.ts#L304))
- 9: Invoice orders, record payments, make credit notes, void invoices ([305](../src/utils/permissions.ts#L305))
- 9: Type a promotion or referral code at the till ([310](../src/utils/permissions.ts#L310))
- 12: Create, schedule, publish and end campaigns; upload pictures and videos; use Canva ([314](../src/utils/permissions.ts#L314))
- 12: Switch points on or off and set what a point is worth ([331](../src/utils/permissions.ts#L331))
- 11: Ask suppliers for prices on a draft and choose the best ([368](../src/utils/permissions.ts#L368))
- 12: Give people at a supplier their own sign-in, or take it away ([370](../src/utils/permissions.ts#L370))
- 12: See orders placed with them and confirm the day they will deliver ([371](../src/utils/permissions.ts#L371))
- 11: See price requests sent to them and type their own prices ([372](../src/utils/permissions.ts#L372))
- 10: See what was received from them, and what was damaged ([373](../src/utils/permissions.ts#L373))
- 11: See their bills, payments, returns and what is owed to them ([374](../src/utils/permissions.ts#L374))
- 12: Change their own phone, email, KRA PIN and how they get paid ([375](../src/utils/permissions.ts#L375))
- 11: See your stock of the products they supply (to plan deliveries) ([376](../src/utils/permissions.ts#L376))
- 11: Read the email inbox (only the mailboxes their role is given) ([434](../src/utils/permissions.ts#L434))
- 12: Choose the business email address on the platform domain (Business email add-on) ([436](../src/utils/permissions.ts#L436))
- 12: Turn on receiving email on the business's own domain (own-domain email add-on) ([437](../src/utils/permissions.ts#L437))
- 9: A supplier. Sees only their own orders and payments ([532](../src/utils/permissions.ts#L532))

### Home, reminders, notifications, search, assistant (25)

**[GlobalSearch.tsx](../src/components/GlobalSearch.tsx)**

- 10: Issued {…} Balance due {…} Opens on the customer's invoices ([226](../src/components/GlobalSearch.tsx#L226))
- 9: Send SMS, WhatsApp or email to groups of customers ([984](../src/components/GlobalSearch.tsx#L984))

**[AiUsagePanel.tsx](../src/components/assistant/AiUsagePanel.tsx)**

- 28: Your own AI key Your plan uses your own AI provider, so there is no daily limit from us. Your provider bills you for what you use. {…} ([37](../src/components/assistant/AiUsagePanel.tsx#L37))
- 33: The assistant is run for you and included in your plan, with a fair limit of {…} questions a day for the whole business. [ Today's are used up. / ] It starts again at midnight. ([57](../src/components/assistant/AiUsagePanel.tsx#L57))

**[AreaAdvisor.tsx](../src/components/assistant/AreaAdvisor.tsx)**

- 9: Ask about money in, voids and where spending goes. ([45](../src/components/assistant/AreaAdvisor.tsx#L45))

**[DashboardView.tsx](../src/features/DashboardView.tsx)**

- 11: You are offline. Changes will be synced when connection is restored. ([664](../src/features/DashboardView.tsx#L664))
- 9: Press New (or N) to set a reminder for: ([1201](../src/features/DashboardView.tsx#L1201))

**[NotificationsView.tsx](../src/features/NotificationsView.tsx)**

- 17: Swipe a notification for actions hold to select Drag a notification sideways or right-click it for actions ([625](../src/features/NotificationsView.tsx#L625))
- 14: ["{…}" will be removed for good. / They will be removed for good.] Archive instead if you may need [it / them] later. ([902](../src/features/NotificationsView.tsx#L902))
- 10: Swipe a notification and tap Archive to keep it here. ([1291](../src/features/NotificationsView.tsx#L1291))

**[WorkspaceAssistantView.tsx](../src/features/WorkspaceAssistantView.tsx)**

- 9: How do I change what a role can do? ([58](../src/features/WorkspaceAssistantView.tsx#L58))
- 9: How do I add a customer to a sale? ([63](../src/features/WorkspaceAssistantView.tsx#L63))
- 9: Here it is. Check the details and tap Confirm. ([273](../src/features/WorkspaceAssistantView.tsx#L273))
- 13: Sorry, I couldn't answer that just now. Please try again in a minute. ([297](../src/features/WorkspaceAssistantView.tsx#L297))
- 15: You're offline, so I can't answer right now. I'll be here when you're back online. ([298](../src/features/WorkspaceAssistantView.tsx#L298))
- 13: Ask anything, or ask {…} to do a task. You confirm every change. ([338](../src/features/WorkspaceAssistantView.tsx#L338))

**[AiAdvisory.tsx](../src/features/home/AiAdvisory.tsx)**

- 11: Your business advisor: strengths, weak spots and what to do next. ([214](../src/features/home/AiAdvisory.tsx#L214))
- 10: Your business advisor. Reads sales, money, stock, staff and customers. ([285](../src/features/home/AiAdvisory.tsx#L285))
- 14: {…} could not be reached. This summary is from the figures on this screen. ([302](../src/features/home/AiAdvisory.tsx#L302))

**[HomeDashboard.tsx](../src/features/home/HomeDashboard.tsx)**

- 10: Open another branch in Business Management to compare them here. ([274](../src/features/home/HomeDashboard.tsx#L274))
- 11: Estimate: sales minus product cost, expenses and debt paid with points ([385](../src/features/home/HomeDashboard.tsx#L385))
- 10: {…}: sales of {…} from {…} order[s], estimated profit {…}. ([447](../src/features/home/HomeDashboard.tsx#L447))
- 9: Profit is only right when every cost is in. ([456](../src/features/home/HomeDashboard.tsx#L456))
- 10: All clear: stock is above minimum and nobody owes money. ([575](../src/features/home/HomeDashboard.tsx#L575))

**[uiStore.ts](../src/stores/uiStore.ts)**

- 11: Hi, I'm {…}. Ask me about your sales, stock or customers. ([79](../src/stores/uiStore.ts#L79))

### Business, branches, support (24)

**[BranchesModal.tsx](../src/app/BranchesModal.tsx)**

- 10: Switch without signing out. Your role is shown for each. ([83](../src/app/BranchesModal.tsx#L83))

**[ModulesSupportCard.tsx](../src/components/support/ModulesSupportCard.tsx)**

- 15: Pay first, then request. Platform support turns the module on once your payment is recorded. ([64](../src/components/support/ModulesSupportCard.tsx#L64))
- 17: For this branch only: it can carry a name other than the company name. Any paid plan. ([83](../src/components/support/ModulesSupportCard.tsx#L83))
- 9: Platform support checks your payment, then turns it on. ([112](../src/components/support/ModulesSupportCard.tsx#L112))

**[SupportAccessCard.tsx](../src/components/support/SupportAccessCard.tsx)**

- 36: Let our support team into this branch to help you set up products, stock, customers and settings. They can't sell, take payments, or change your plan or staff. Everything they change is in the activity log. ([51](../src/components/support/SupportAccessCard.tsx#L51))
- 9: Allowed until {…} [. Support is in this branch now. / . Support hasn't opened it yet.] ([60](../src/components/support/SupportAccessCard.tsx#L60))

**[SupportBanner.tsx](../src/components/support/SupportBanner.tsx)**

- 19: You are in this branch as platform support until {…}. You can set up, not sell or take payments. ([46](../src/components/support/SupportBanner.tsx#L46))

**[WorkspaceSwitcher.tsx](../src/components/workspace/WorkspaceSwitcher.tsx)**

- 10: None. Another business can invite you; it then shows here. ([183](../src/components/workspace/WorkspaceSwitcher.tsx#L183))
- 21: You only work here for now. When another business invites you, it shows here and you can switch without signing out. ([186](../src/components/workspace/WorkspaceSwitcher.tsx#L186))

**[BusinessManagementView.tsx](../src/features/BusinessManagementView.tsx)**

- 10: Choose the customer from the list, or switch to Walk-in. ([238](../src/features/BusinessManagementView.tsx#L238))
- 18: {…} was already recorded on {…} for {…}[ from {…}]. Void that one first if it was wrong. ([245](../src/features/BusinessManagementView.tsx#L245))
- 11: Record money coming in and going out, and handle M-Pesa payments. ([529](../src/features/BusinessManagementView.tsx#L529))
- 15: A different name for this branch needs the Own branch name add-on (Add modules below). ([937](../src/features/BusinessManagementView.tsx#L937))
- 14: Own branch name add-on, paid until {…}. Type {…} to use the plain name. ([954](../src/features/BusinessManagementView.tsx#L954))
- 11: Cash, M-Pesa till, card or bank, from a customer or walk-in ([1363](../src/features/BusinessManagementView.tsx#L1363))
- 11: Card machine: type the approval code. Or charge the card now. ([1544](../src/features/BusinessManagementView.tsx#L1544))
- 11: Pick a branch from the list or add a new one. ([1791](../src/features/BusinessManagementView.tsx#L1791))

**[CompanyNameCard.tsx](../src/features/business/CompanyNameCard.tsx)**

- 10: Every branch takes the new name, e.g. New name Westlands. ([73](../src/features/business/CompanyNameCard.tsx#L73))
- 9: You can rename the company [once more / twice] this year. ([84](../src/features/business/CompanyNameCard.tsx#L84))
- 11: You can rename it again on {…}. Support can help sooner. ([85](../src/features/business/CompanyNameCard.tsx#L85))

**[StartCompanySheet.tsx](../src/features/business/StartCompanySheet.tsx)**

- 11: A separate business with its own name, plan, branches and website. ([83](../src/features/business/StartCompanySheet.tsx#L83))
- 14: Your request for {…} is being checked. Come back here once it is approved. ([96](../src/features/business/StartCompanySheet.tsx#L96))
- 11: You have already used your free trial, so choose a plan. ([116](../src/features/business/StartCompanySheet.tsx#L116))
- 11: Its first branch is the main branch and carries this name. ([123](../src/features/business/StartCompanySheet.tsx#L123))

### Shared parts used on many screens (18)

**[TopBar.tsx](../src/app/TopBar.tsx)**

- 15: [Not synced / Offline] {…} sale[s] refused by the server, tap to fix {…} on this phone ([20](../src/app/TopBar.tsx#L20))
- 9: {…} {…} sale[s] waiting to sync tap to see ([25](../src/app/TopBar.tsx#L25))
- 11: {…} sales save on this phone and sync when you're back ([28](../src/app/TopBar.tsx#L28))

**[ErrorBoundary.tsx](../src/components/ErrorBoundary.tsx)**

- 14: Your data is safe. Please try again, and contact support if this keeps happening. ([55](../src/components/ErrorBoundary.tsx#L55))

**[ReportProblemForm.tsx](../src/components/ReportProblemForm.tsx)**

- 15: The developer has been told. Problems that stop work are looked at the same day. ([77](../src/components/ReportProblemForm.tsx#L77))
- 19: It is saved, but the alert to the developer didn't go through yet. Use Send again under Your reports. ([78](../src/components/ReportProblemForm.tsx#L78))

**[TrackedReports.tsx](../src/components/TrackedReports.tsx)**

- 14: Pick a customer, product or group to see its sales for the selected dates. ([163](../src/components/TrackedReports.tsx#L163))

**[QrScanner.tsx](../src/components/shared/QrScanner.tsx)**

- 12: Point the camera at the code, or choose a picture of it. ([113](../src/components/shared/QrScanner.tsx#L113))

**[UnifiedUploader.tsx](../src/components/shared/UnifiedUploader.tsx)**

- 9: Drag to move Pinch or scroll wheel to zoom ([999](../src/components/shared/UnifiedUploader.tsx#L999))
- 14: The whole picture is kept. Switch on cropping below to cut part of it. ([999](../src/components/shared/UnifiedUploader.tsx#L999))
- 14: Profile pictures are always shown as a [square / fixed shape], so this one is cropped. ([1079](../src/components/shared/UnifiedUploader.tsx#L1079))
- 9: Off: the whole picture is saved as it is. ([1087](../src/components/shared/UnifiedUploader.tsx#L1087))
- 9: Done. The product now sits on a clear background. ([1126](../src/components/shared/UnifiedUploader.tsx#L1126))
- 11: Cuts the product out of its photo. Free, on this device. ([1128](../src/components/shared/UnifiedUploader.tsx#L1128))
- 15: Free, on this device. First use downloads it once (about 45 MB on a computer). ([1129](../src/components/shared/UnifiedUploader.tsx#L1129))
- 11: Saved on this device. It uploads when you are back online. ([1241](../src/components/shared/UnifiedUploader.tsx#L1241))
- 15: Drag & Drop files here [PNG, JPG or WebP photos / PNG, JPG, PDF, CSV, Excel or Word] up to {…}MB ([1346](../src/components/shared/UnifiedUploader.tsx#L1346))

**[screens.ts](../src/utils/screens.ts)**

- 13: Till payments waiting to be linked to a sale or a customer's account ([48](../src/utils/screens.ts#L48))

### Platform console (136)

**[PlatformAdminInvitePrompt.tsx](../src/components/PlatformAdminInvitePrompt.tsx)**

- 18: {…} invited you to help run the platform: businesses, plans and payments. Accept only if you expected this. ([52](../src/components/PlatformAdminInvitePrompt.tsx#L52))

**[PlatformConsoleView.tsx](../src/features/PlatformConsoleView.tsx)**

- 28: Check the money arrived, record it, then approve. The days they get come from the payment. Turning a request down voids its payment on record, for a refund. ([177](../src/features/PlatformConsoleView.tsx#L177))
- 16: {…}[ {…}] {…}/{…} branches {…}/{…} staff [ trial ends {…}] [ paid to {…}] {…} {…} ([304](../src/features/PlatformConsoleView.tsx#L304))
- 25: Deleted on {…}[ ({…})]. Suspended until {…}, then every branch, sale, customer and record is deleted for good. Restore it before then to keep it. ([505](../src/features/PlatformConsoleView.tsx#L505))
- 17: Changing the plan changes what this company can use. Pick, check the price, then save and confirm. ([521](../src/features/PlatformConsoleView.tsx#L521))
- 13: Only when you negotiated it. Their days are worked out from this price. ([557](../src/features/PlatformConsoleView.tsx#L557))
- 15: Free: no payments, no end date. Use it for your own test companies or partners. ([575](../src/features/PlatformConsoleView.tsx#L575))
- 9: {…}{…}. Modules and limits follow the new plan. ([583](../src/features/PlatformConsoleView.tsx#L583))
- 9: These replace the plan's limits for this company only. ([654](../src/features/PlatformConsoleView.tsx#L654))
- 10: {…} staff {…} sales in 30 days last sale {…} ([665](../src/features/PlatformConsoleView.tsx#L665))
- 12: AI: {…} questions today[ ({…} over the cap)], {…} in 30 days. ([675](../src/features/PlatformConsoleView.tsx#L675))
- 13: It runs 3 minutes after you press Delete. You can cancel until then. ([700](../src/features/PlatformConsoleView.tsx#L700))
- 15: It is suspended: all {…} [branch stops / branches stop] and {…} staff can't sell or change anything. ([702](../src/features/PlatformConsoleView.tsx#L702))
- 26: The owner is emailed the reason and the delete date, with reminders 7, 3 and 1 days before, and again when it is deleted or restored. ([703](../src/features/PlatformConsoleView.tsx#L703))
- 12: It is kept for 14 days. You can restore it until then. ([704](../src/features/PlatformConsoleView.tsx#L704))
- 27: After 14 days every branch is deleted for good, with its sales ({…} in the last 30 days), stock, customers, books and website. This can't be undone. ([705](../src/features/PlatformConsoleView.tsx#L705))
- 16: Kept after that: the company name, who owned it, and the payments they made to you. ([706](../src/features/PlatformConsoleView.tsx#L706))
- 13: It runs 3 minutes after you press Suspend. You can cancel until then. ([725](../src/features/PlatformConsoleView.tsx#L725))
- 13: All {…} [branch stops / branches stop] at once: {…} staff can't sell or change anything. ([727](../src/features/PlatformConsoleView.tsx#L727))
- 9: Their [online shop closes / records stay as they are]; nothing is deleted. ([728](../src/features/PlatformConsoleView.tsx#L728))
- 9: {…} sales were made in the last 30 days. ([729](../src/features/PlatformConsoleView.tsx#L729))
- 10: Letting them back in later does not add paid days. ([730](../src/features/PlatformConsoleView.tsx#L730))
- 11: Set to be deleted on {…}. Restore it to keep everything. ([806](../src/features/PlatformConsoleView.tsx#L806))
- 10: Their staff can work again. No paid days are added. ([807](../src/features/PlatformConsoleView.tsx#L807), [814](../src/features/PlatformConsoleView.tsx#L814))
- 18: It won't be deleted. If it was suspended before, it stays suspended; otherwise their staff can work again. ([812](../src/features/PlatformConsoleView.tsx#L812))
- 12: These wait 3 minutes after you confirm. You can cancel until then. ([823](../src/features/PlatformConsoleView.tsx#L823))
- 13: Every branch stops at once and the online shop closes. Nothing is deleted. ([841](../src/features/PlatformConsoleView.tsx#L841))
- 14: Suspended and kept 14 days, then every branch and record is deleted for good. ([849](../src/features/PlatformConsoleView.tsx#L849))
- 13: The plans page and the in-app plan chooser read these. Empty = "ask us". ([963](../src/features/PlatformConsoleView.tsx#L963))
- 11: Marked on denso.co.ke with the main button. One plan at most. ([994](../src/features/PlatformConsoleView.tsx#L994))
- 16: New prices show on the plans page at once. Companies already paying keep their agreed price. ([998](../src/features/PlatformConsoleView.tsx#L998))
- 26: What a business pays others (Safaricom, card company, SMS, domain). Shown as estimates on the plan page. Set "checked on" when you have checked a figure. ([1054](../src/features/PlatformConsoleView.tsx#L1054))
- 12: Shops are at name.\<domain>; the plans page is at the domain itself ([1168](../src/features/PlatformConsoleView.tsx#L1168))
- 9: Where the plans page sends people to sign up ([1169](../src/features/PlatformConsoleView.tsx#L1169))
- 29: Comma list. Every address on them forwards (301) to the same one on the platform domain, e.g. kitchen.\<old> to kitchen.\<domain>. Keep them in Cloudflare until search engines have moved. ([1172](../src/features/PlatformConsoleView.tsx#L1172))
- 14: Search Console, HTML tag method: the content value only. On the platform's own pages. ([1180](../src/features/PlatformConsoleView.tsx#L1180))
- 18: Lists only shops that said yes in Website > Search engines, with a link to each one's own website. ([1187](../src/features/PlatformConsoleView.tsx#L1187))
- 12: Off: new companies must pay, or ask and wait for your approval. ([1199](../src/features/PlatformConsoleView.tsx#L1199))
- 10: Shown when someone picks a plan, e.g. the till number ([1211](../src/features/PlatformConsoleView.tsx#L1211))
- 11: These apply to every company and the plans page at once. ([1227](../src/features/PlatformConsoleView.tsx#L1227))
- 50: You can open a branch only while its owner allows it (Business and branches, Platform support). Inside, you can set up products, stock, customers, suppliers and settings. You can't sell, take payments, or change the plan or staff, and everything you change shows in their activity log as platform support. ([1269](../src/features/PlatformConsoleView.tsx#L1269))

**[ConsoleAi.tsx](../src/features/console/ConsoleAi.tsx)**

- 11: A key ending {…} is saved; leave empty to keep it ([154](../src/features/console/ConsoleAi.tsx#L154))
- 17: Sends one real question with what is on screen (saved or not). Not counted against any company. ([191](../src/features/console/ConsoleAi.tsx#L191))
- 10: Off stops the assistant and insights everywhere (own-key plans too). ([311](../src/features/console/ConsoleAi.tsx#L311))
- 23: One provider, one key, one model: nothing else is tried behind it. The key is kept on the server and never shown again. ([319](../src/features/console/ConsoleAi.tsx#L319))
- 9: Applies to every company not on its own key. ([321](../src/features/console/ConsoleAi.tsx#L321))
- 28: A company is cut off automatically when it reaches its daily cap (set per plan, or per company under Companies, Limits). It starts again at midnight, Nairobi time. ([327](../src/features/console/ConsoleAi.tsx#L327))
- 31: This plan uses the company's own AI account. You set it up here; the company only switches uses on or off. A daily cap set under Limits still cuts them off. ([402](../src/features/console/ConsoleAi.tsx#L402))

**[ConsoleBackups.tsx](../src/features/console/ConsoleBackups.tsx)**

- 22: The backup runner is not connected yet. Finish the setup in the runbook (section 10): until then no automatic backup is running. ([93](../src/features/console/ConsoleBackups.tsx#L93))
- 22: A restore window is open: every company is closed (see Maintenance). It ends when the restore finishes, or with the restore tool. ([96](../src/features/console/ConsoleBackups.tsx#L96))
- 40: Rolls every business back to a backup. Try the "look at an old copy" restore first (runbook, section 6): it does not touch live. This only records the request; nothing changes until you run the restore tool on your computer. ([120](../src/features/console/ConsoleBackups.tsx#L120))
- 13: About {…} hours of work would be lost: {…} sales in {…} businesses. ([134](../src/features/console/ConsoleBackups.tsx#L134))
- 21: This records the request and sends a message to Telegram. Live data is not changed until the restore tool is run. ([144](../src/features/console/ConsoleBackups.tsx#L144))

**[ConsoleHome.tsx](../src/features/console/ConsoleHome.tsx)**

- 13: The figures could not be loaded. Has the latest database change been applied? ([149](../src/features/console/ConsoleHome.tsx#L149))
- 13: Bars: payments recorded. Line: what paying companies owe a month at their prices. ([209](../src/features/console/ConsoleHome.tsx#L209))
- 11: Each month, by plan and add-on, at the prices companies pay. ([225](../src/features/console/ConsoleHome.tsx#L225))
- 12: {…} on an agreed price: {…} a month below the list prices. ([230](../src/features/console/ConsoleHome.tsx#L230))
- 10: {…} on {…} (paid once, not in the monthly figure). ([233](../src/features/console/ConsoleHome.tsx#L233))
- 9: Companies and branches at the end of each month. ([239](../src/features/console/ConsoleHome.tsx#L239))
- 9: Our running costs against what paying companies bring in. ([256](../src/features/console/ConsoleHome.tsx#L256))
- 18: Each company costs more than it brings in at today's prices, so no number of companies breaks even. ([271](../src/features/console/ConsoleHome.tsx#L271))
- 10: {…} more paying companies to break even at today's average. ([272](../src/features/console/ConsoleHome.tsx#L272))
- 10: Nearest to a plan limit (branches, staff or today's AI). ([288](../src/features/console/ConsoleHome.tsx#L288))
- 11: Sales recorded and AI questions asked across all companies, by month. ([307](../src/features/console/ConsoleHome.tsx#L307))

**[ConsoleInbox.tsx](../src/features/console/ConsoleInbox.tsx)**

- 14: Approve only once their payment is recorded (Companies → company → Payments). Pick that payment below. ([43](../src/features/console/ConsoleInbox.tsx#L43))
- 9: not set (set it in Plans & pricing → Add-ons first) ([50](../src/features/console/ConsoleInbox.tsx#L50))

**[ConsoleMaintenance.tsx](../src/features/console/ConsoleMaintenance.tsx)**

- 15: Past its end time. Users see "taking longer than planned". End it, or add time. ([104](../src/features/console/ConsoleMaintenance.tsx#L104))
- 16: You can still work everywhere. Everyone else can look but not save[ (closed: not even look)]. ([106](../src/features/console/ConsoleMaintenance.tsx#L106))
- 14: Everything works again at once, and everyone affected is emailed that it is over. ([112](../src/features/console/ConsoleMaintenance.tsx#L112))
- 40: Owners and staff are emailed when you plan it and 1 hour before. The app and the shops show a notice from now until it ends. During it, people can look but not save; payments and scheduled jobs keep running. ([121](../src/features/console/ConsoleMaintenance.tsx#L121))
- 16: Less than 24 hours' notice is an emergency. Kept in the record, not shown to users. ([146](../src/features/console/ConsoleMaintenance.tsx#L146))
- 16: [Every company / This company] will be read-only[ from now][ until about {…}]. Owners and staff are emailed now. ([153](../src/features/console/ConsoleMaintenance.tsx#L153))
- 10: Everyone who was told is emailed that it won't happen. ([168](../src/features/console/ConsoleMaintenance.tsx#L168))
- 23: For an unplanned problem: one line every user sees at the top of the app. It changes nothing else. Clear it when fixed. ([178](../src/features/console/ConsoleMaintenance.tsx#L178))
- 10: not sent yet (set up the status store, see docs/TO\_FINISH.md) ([192](../src/features/console/ConsoleMaintenance.tsx#L192))

**[ConsoleMoney.tsx](../src/features/console/ConsoleMoney.tsx)**

- 9: Part of the licence. {…} still owed after this. ([116](../src/features/console/ConsoleMoney.tsx#L116))
- 18: It stays on record, marked void, with your reason. It can't be undone; record it again if needed. ([287](../src/features/console/ConsoleMoney.tsx#L287))
- 21: The {…} days it bought are taken off; later payments move earlier, and the company's paid-up date is worked out again. ([289](../src/features/console/ConsoleMoney.tsx#L289))
- 10: The licence counts as paid only by the payments left. ([291](../src/features/console/ConsoleMoney.tsx#L291))
- 15: {…} {…}[ {…}][ taken by {…}] {…} [ {…} days] [ ({…} to {…})] [ waiting for approval] ([313](../src/features/console/ConsoleMoney.tsx#L313))
- 18: No company pays monthly, yearly or once yet. Set a company's plan and how it pays under Companies. ([445](../src/features/console/ConsoleMoney.tsx#L445))
- 11: No paying company matches. A request's payment is recorded from Requests. ([492](../src/features/console/ConsoleMoney.tsx#L492))
- 26: What running the platform costs us. The starting figures are estimates from the financial model; replace them with the real bills. Home uses them for break-even. ([552](../src/features/console/ConsoleMoney.tsx#L552))
- 24: Break-even on Home will no longer count [{…}% of money received / {…} a month]. To stop counting it for now but keep it, switch off "Counted" instead. ([607](../src/features/console/ConsoleMoney.tsx#L607))

**[ConsolePaystack.tsx](../src/features/console/ConsolePaystack.tsx)**

- 30: It stays on record, marked void, with your reason, and its entry in the books is reversed. If the money was taken on Paystack, return it from the Paystack dashboard. ([104](../src/features/console/ConsolePaystack.tsx#L104))
- 18: After linking you still approve it. A subscription payment must fit the company's current monthly or yearly price. ([139](../src/features/console/ConsolePaystack.tsx#L139))
- 83: Money that arrived through Paystack for renewals and maintenance. It is already in the books, but nothing is switched on for the company until you approve it here. We email every admin about each one, and again every 12 hours until it is approved or rejected. Sign-ups and plan changes paid online switch on by themselves and do not wait here; you get a "Paid online" email for each, and can void one from the books if the money is not on Paystack. ([255](../src/features/console/ConsolePaystack.tsx#L255))
- 13: Record an add-on or maintenance payment taken in cash, bank or mobile money ([258](../src/features/console/ConsolePaystack.tsx#L258))
- 10: Set an amount a company owes for maintenance or development ([261](../src/features/console/ConsolePaystack.tsx#L261))
- 17: Not enough yet: {…} of {…} is still to pay. You can approve once it adds up. ([285](../src/features/console/ConsolePaystack.tsx#L285))
- 22: This switches on what they paid for: the paid-up date moves, or the add-on turns on. They get their receipt by email. ([300](../src/features/console/ConsolePaystack.tsx#L300))
- 13: Answer them by email. Check the payment on Paystack before you promise anything. ([343](../src/features/console/ConsolePaystack.tsx#L343))
- 13: What companies can choose when they pay us. At least one stays on. ([422](../src/features/console/ConsolePaystack.tsx#L422))
- 44: The customer pays Paystack's fee on top of the price. Set each channel to what Paystack really takes: percent, plus any flat amount. Every payment is checked against Paystack's actual fee, and we email the admins when they differ by more than KSh 1.00. ([503](../src/features/console/ConsolePaystack.tsx#L503))

**[ConsolePricingMaths.tsx](../src/features/console/ConsolePricingMaths.tsx)**

- 14: Only one paid plan has a price, so there is nothing to compare yet. ([31](../src/features/console/ConsolePricingMaths.tsx#L31))
- 16: Prices are fair: one add-on is always cheaper than upgrading, and buying them all costs more. ([32](../src/features/console/ConsolePricingMaths.tsx#L32))
- 15: {…} plan [pair breaks / pairs break] the rule. Change a percentage below until every step says Fair. ([35](../src/features/console/ConsolePricingMaths.tsx#L35))
- 9: {…} adds nothing that is sold on its own. ([57](../src/features/console/ConsolePricingMaths.tsx#L57))
- 11: Even all {…} add-ons cost less than upgrading. Upgrading never pays. ([58](../src/features/console/ConsolePricingMaths.tsx#L58))
- 12: Upgrading is the better deal once a company would buy {…} [add-on / add-ons]. ([59](../src/features/console/ConsolePricingMaths.tsx#L59))
- 9: One add-on instead: {…}[ to {…}] a month. {…} ([74](../src/features/console/ConsolePricingMaths.tsx#L74))
- 9: Too dear: one add-on should cost less than upgrading. ([75](../src/features/console/ConsolePricingMaths.tsx#L75))
- 10: Too cheap: buying them all should cost more than upgrading. ([79](../src/features/console/ConsolePricingMaths.tsx#L79))
- 20: Each add-on costs a share of the first plan that includes it. Change a plan price and its add-ons follow. ([153](../src/features/console/ConsolePricingMaths.tsx#L153))
- 11: Reason to save although a pair fails (kept in the log) ([184](../src/features/console/ConsolePricingMaths.tsx#L184))
- 17: New add-on prices show on the plans page at once. Companies already paying keep their agreed price. ([198](../src/features/console/ConsolePricingMaths.tsx#L198))
- 18: For each step up: one add-on should cost less than upgrading, and all of them should cost more. ([210](../src/features/console/ConsolePricingMaths.tsx#L210))
- 21: Buying every add-on must cost at least this much more than the higher plan, so upgrading is clearly the better deal. ([224](../src/features/console/ConsolePricingMaths.tsx#L224))

**[ConsoleSearch.tsx](../src/features/console/ConsoleSearch.tsx)**

- 16: Some records couldn't be loaded, so results may be missing. Check the connection and search again. ([63](../src/features/console/ConsoleSearch.tsx#L63))
- 9: Searches screens, companies, requests, payments, problem reports and messages. ([65](../src/features/console/ConsoleSearch.tsx#L65))

**[ConsoleTeam.tsx](../src/features/console/ConsoleTeam.tsx)**

- 9: This is your sign-in and can't be changed here. ([83](../src/features/console/ConsoleTeam.tsx#L83))
- 18: The platform owner decides who else may invite or remove admins. Business roles are set inside each business. ([90](../src/features/console/ConsoleTeam.tsx#L90))
- 14: Only the platform owner, or an admin they allowed, can invite or remove admins. ([130](../src/features/console/ConsoleTeam.tsx#L130))
- 20: They can see and change everything in this console. Inviting or removing admins is a separate right the owner gives. ([135](../src/features/console/ConsoleTeam.tsx#L135))
- 16: We email them. They sign in with this address and accept or decline within 7 days. ([140](../src/features/console/ConsoleTeam.tsx#L140))
- 11: If they accept, they get full access to the platform console. ([147](../src/features/console/ConsoleTeam.tsx#L147))
- 16: They keep their account and any business they own, but can no longer open this console. ([173](../src/features/console/ConsoleTeam.tsx#L173))
- 20: You are the only admin. Invite a second person so the platform is never locked if you lose your sign-in. ([189](../src/features/console/ConsoleTeam.tsx#L189))

**[PlatformGetFound.tsx](../src/features/console/PlatformGetFound.tsx)**

- 15: Set the platform domain first (Name & addresses). Then this shows how search engines see it. ([80](../src/features/console/PlatformGetFound.tsx#L80))
- 51: This is the page people reach when they search for the platform: the home page, the plans, the shop list and the terms. Search engines decide when, and whether, to list a page. Sending the sitemap only tells them where to look; the steps below make sure they can read everything. ([95](../src/features/console/PlatformGetFound.tsx#L95))
- 26: Days to weeks. A new site is usually read within days and listed within a few weeks. Pressing the buttons again does not make it faster. ([98](../src/features/console/PlatformGetFound.tsx#L98))
- 17: Check what Google lists by searching site:{…} on Google. No results means nothing is listed yet. ([99](../src/features/console/PlatformGetFound.tsx#L99))
- 20: Each shop is separate. Shops have their own Get found under Website > Search engines. This one is only for {…}. ([100](../src/features/console/PlatformGetFound.tsx#L100))
- 25: Reads the live home page, robots.txt, the sitemap and the http address, the way a search engine does. Fix anything red before the next steps. ([109](../src/features/console/PlatformGetFound.tsx#L109))
- 20: Common causes: the platform domain's DNS is not on Cloudflare yet, or the Worker route for the domain is missing. ([120](../src/features/console/PlatformGetFound.tsx#L120))
- 30: Search Console is Google's free tool that shows whether your pages are read and listed. You need it to send the sitemap and to ask Google to read a page. ([126](../src/features/console/PlatformGetFound.tsx#L126))
- 27: Google shows a TXT record. Add it in Cloudflare under DNS for {…} (name @), then press Verify. If Search Console already lists {…} as verified, skip this. ([129](../src/features/console/PlatformGetFound.tsx#L129))
- 9: Open Sitemaps, paste the address below and press Submit. ([130](../src/features/console/PlatformGetFound.tsx#L130))
- 20: Open URL inspection, paste each page below one at a time, and press Request indexing. Start with the home page. ([131](../src/features/console/PlatformGetFound.tsx#L131))
- 24: Come back in a few days. Under Pages, Search Console shows what is listed and why anything is not. Pick what it says below. ([132](../src/features/console/PlatformGetFound.tsx#L132))
- 22: IndexNow tells Bing, Yandex and other search engines about every page in the sitemap at once. Google does not use it. In ([148](../src/features/console/PlatformGetFound.tsx#L148))
- 14: choose Import from Google Search Console to add the site without a second verification. ([148](../src/features/console/PlatformGetFound.tsx#L148))
- 17: Discovered, not read yet: Google knows the page and has not visited. Wait; ask for indexing once. ([156](../src/features/console/PlatformGetFound.tsx#L156))
- 33: Read, not listed: Google visited and chose not to list it yet. Pages with little text, or that repeat another page, wait the longest. Add useful words, then ask again after a week. ([157](../src/features/console/PlatformGetFound.tsx#L157))
- 16: Noindex: the page tells Google not to list it. The launch check shows this in red. ([158](../src/features/console/PlatformGetFound.tsx#L158))
- 15: Shop list (/shops): only appears while the shop directory is switched on in Name & addresses. ([159](../src/features/console/PlatformGetFound.tsx#L159))

### Website builder and Online orders (170)

**[AdCardsEditor.tsx](../src/components/website/AdCardsEditor.tsx)**

- 25: Posters show three in a row under the categories (customers swipe them on phones). A strip is a thin offer bar across the page. {…} ([401](../src/components/website/AdCardsEditor.tsx#L401))
- 20: The website is showing the built-in cards for your kind of business. Change them and save to use your own. ([402](../src/components/website/AdCardsEditor.tsx#L402))

**[BusinessEmailAddressCard.tsx](../src/components/website/BusinessEmailAddressCard.tsx)**

- 27: A short address such as kaykays@{…} that you can print on your website and cards. Add the Business email add-on to your plan to use it. ([86](../src/components/website/BusinessEmailAddressCard.tsx#L86))
- 20: Put this address on your website. Mail sent to it arrives in your Email Inbox, and you answer from there. ([90](../src/components/website/BusinessEmailAddressCard.tsx#L90))
- 22: For one kind of mail, use its own address. Each goes to the people given that mailbox. Tap one to copy it. ([100](../src/components/website/BusinessEmailAddressCard.tsx#L100))

**[EmailDomainCard.tsx](../src/components/website/EmailDomainCard.tsx)**

- 13: Receipts, invoices and order emails come from your domain, for example orders@{…}. ([82](../src/components/website/EmailDomainCard.tsx#L82))
- 20: Until your domain is verified, emails come from the platform's address with your shop's name, and replies come to you. ([83](../src/components/website/EmailDomainCard.tsx#L83))
- 13: Comes with your own web address (Pro Plus, or an add-on to Pro). ([86](../src/components/website/EmailDomainCard.tsx#L86))
- 46: Add these at the company you bought the domain from. They let mail servers trust email from your domain (SPF and DKIM). They don't change your website or your own mailboxes. If your domain has no DMARC record yet, also add TXT \_dmarc with v=DMARC1; p=none; ([98](../src/components/website/EmailDomainCard.tsx#L98))

**[EmailReceivingCard.tsx](../src/components/website/EmailReceivingCard.tsx)**

- 16: Add your email domain in the box above first. Then you can turn on receiving here. ([70](../src/components/website/EmailReceivingCard.tsx#L70))
- 15: Mail to support@{…}, orders@{…} and the other mailboxes arrives in your Email Inbox. ([79](../src/components/website/EmailReceivingCard.tsx#L79))
- 24: Press Check first. We tell you what your domain does with mail today, and the one record to add if it is safe to. ([80](../src/components/website/EmailReceivingCard.tsx#L80))
- 14: Record to add at your domain company: type MX, name @, value {…}, priority {…}. ([85](../src/components/website/EmailReceivingCard.tsx#L85))

**[FooterEditor.tsx](../src/components/website/FooterEditor.tsx)**

- 11: The block at the bottom of every page of your website. ([119](../src/components/website/FooterEditor.tsx#L119))
- 14: The bottom line (copyright, Terms, Privacy, Powered by) is the same on every site. ([122](../src/components/website/FooterEditor.tsx#L122))
- 13: No columns. The footer shows your contact lines and the bottom line only. ([131](../src/components/website/FooterEditor.tsx#L131))

**[HeroSlidesEditor.tsx](../src/components/website/HeroSlidesEditor.tsx)**

- 12: {…} has a picture that isn't stored securely (https). Upload it again. ([68](../src/components/website/HeroSlidesEditor.tsx#L68))
- 19: {…}: the button link must be a page on the site (starting with /) or an address starting with https://. ([70](../src/components/website/HeroSlidesEditor.tsx#L70))
- 10: Drag to move a picture. Pinch or use + / - to resize. ([667](../src/components/website/HeroSlidesEditor.tsx#L667))
- 10: Slides at the top of the website's home page. {…} ([816](../src/components/website/HeroSlidesEditor.tsx#L816))
- 21: The website is showing the built-in slides for your kind of business. Change anything below and save to use your own. ([817](../src/components/website/HeroSlidesEditor.tsx#L817))
- 9: No slides. Saving now brings back the built-in slides. ([846](../src/components/website/HeroSlidesEditor.tsx#L846))

**[ImageControls.tsx](../src/components/website/ImageControls.tsx)**

- 9: Drag the photo to choose what stays in view. ([140](../src/components/website/ImageControls.tsx#L140))
- 10: Pick a shape or zoom in to crop the photo. ([140](../src/components/website/ImageControls.tsx#L140))
- 12: Describe the photo Read aloud to blind customers and used by Google. ([222](../src/components/website/ImageControls.tsx#L222))

**[LookChoices.tsx](../src/components/website/LookChoices.tsx)**

- 16: How the banner looks on your whole site. Each slide still has its own layout below. ([72](../src/components/website/LookChoices.tsx#L72))
- 13: The same for every card, so a row of cards always lines up. ([108](../src/components/website/LookChoices.tsx#L108))

**[OwnProductPictures.tsx](../src/components/website/OwnProductPictures.tsx)**

- 19: None of your products has a photo yet. Add photos to products in Stock, or upload a picture here. ([18](../src/components/website/OwnProductPictures.tsx#L18))

**[PageEditor.tsx](../src/components/website/PageEditor.tsx)**

- 13: Customers see the standard text below. Write in the editor to replace it. ([862](../src/components/website/PageEditor.tsx#L862))
- 9: Place here, on the {…} with text beside it ([900](../src/components/website/PageEditor.tsx#L900))
- 9: Type, or press the + menu to add a photo ([916](../src/components/website/PageEditor.tsx#L916))
- 28: Tips: type ## and a space for a heading, - for a list, > for a quote. Ctrl+B bold, Ctrl+I italic. Paste a photo straight into the text to upload it. ([1017](../src/components/website/PageEditor.tsx#L1017))

**[ProductIdeasTab.tsx](../src/components/website/ProductIdeasTab.tsx)**

- 10: No suggestions waiting. New ones from the website appear here. ([31](../src/components/website/ProductIdeasTab.tsx#L31))
- 14: Nothing open for voting. Add a product that is coming, or approve a suggestion. ([32](../src/components/website/ProductIdeasTab.tsx#L32))
- 18: Customers vote and suggest products on the website's Vote & suggest page. Suggestions wait here until you approve them. ([163](../src/components/website/ProductIdeasTab.tsx#L163))
- 12: It goes straight onto the website so customers can vote for it. ([383](../src/components/website/ProductIdeasTab.tsx#L383))

**[SectionContent.tsx](../src/components/website/SectionContent.tsx)**

- 15: The clock counts down to this time. When it passes, the section disappears by itself. ([38](../src/components/website/SectionContent.tsx#L38))
- 12: With no product chosen the website uses your first product on offer. ([42](../src/components/website/SectionContent.tsx#L42))
- 23: An https address. A video file (.mp4 or .webm) plays on the page; a YouTube or Facebook address opens in its own tab. ([50](../src/components/website/SectionContent.tsx#L50))
- 17: A tile opens its product's page. Two or more tiles are needed for the section to show. ([87](../src/components/website/SectionContent.tsx#L87))

**[SpotPicks.tsx](../src/components/website/SpotPicks.tsx)**

- 13: Add products in Stock to choose which one goes in each picture spot. ([42](../src/components/website/SpotPicks.tsx#L42))

**[WebAddressCard.tsx](../src/components/website/WebAddressCard.tsx)**

- 13: The CNAME record now points somewhere else. Point it back, then check again. ([108](../src/components/website/WebAddressCard.tsx#L108))
- 15: The address is found; the certificate (https) is being made. This takes a few minutes. ([110](../src/components/website/WebAddressCard.tsx#L110))
- 16: Add the records below at the company you bought the domain from, then press Check now. ([111](../src/components/website/WebAddressCard.tsx#L111))
- 15: It becomes the home once it works. Until then visitors stay on your current address. ([180](../src/components/website/WebAddressCard.tsx#L180))
- 20: Add these at the company you bought the domain from. It can take up to a day to start working. ([189](../src/components/website/WebAddressCard.tsx#L189))
- 44: {…} is a bare domain. Many domain companies can't add a CNAME record for it. Use one that offers "CNAME flattening", ALIAS or ANAME (many DNS providers do), or use www.{…} as your home and forward {…} to it at your domain company. ([192](../src/components/website/WebAddressCard.tsx#L192))
- 25: This branch is part of your company's website{…}. Shoppers pick it in the branch picker. Your own domains are set on the main branch. ([276](../src/components/website/WebAddressCard.tsx#L276))
- 25: Your plan doesn't include the online store, so the website is closed. It opens again on Pro Plus, or Pro with the Online store add-on. ([294](../src/components/website/WebAddressCard.tsx#L294))
- 12: The website shows, but takes no orders until the plan is paid. ([298](../src/components/website/WebAddressCard.tsx#L298))
- 14: Search engines, shared links and emails use it. Every other address sends visitors there. ([308](../src/components/website/WebAddressCard.tsx#L308))
- 12: Set a website name above. The shop will be at name.{…} ([313](../src/components/website/WebAddressCard.tsx#L313))
- 18: The website name can be changed [once more / twice] this year. The old address forwards visitors for 90 days. ([331](../src/components/website/WebAddressCard.tsx#L331))
- 9: The website name can't be changed again until {…}. ([332](../src/components/website/WebAddressCard.tsx#L332))
- 10: Comes with Pro Plus, or as an add-on to Pro. ([342](../src/components/website/WebAddressCard.tsx#L342))
- 22: Tip: a bare domain like {…} needs a domain company with CNAME flattening, ALIAS or ANAME. www.{…} works with any company. ([385](../src/components/website/WebAddressCard.tsx#L385))
- 10: After this, add {…} too, so both reach your shop. ([389](../src/components/website/WebAddressCard.tsx#L389))
- 16: You have {…} own addresses, the most a shop can have. Remove one to add another. ([393](../src/components/website/WebAddressCard.tsx#L393))
- 17: You'll point it to {…} with a CNAME record. A subdomain such as www.yourshop.co.ke is the easiest. ([397](../src/components/website/WebAddressCard.tsx#L397))

**[OnlineStoreView.tsx](../src/features/OnlineStoreView.tsx)**

- 11: No guides yet. Add the starter guides, check them, then publish. ([646](../src/features/OnlineStoreView.tsx#L646))
- 13: These change straight away. The web address is in Website, under Address & publishing. ([772](../src/features/OnlineStoreView.tsx#L772))
- 11: Customers can't pay by M-Pesa on the website yet. No Daraja? ([775](../src/features/OnlineStoreView.tsx#L775))
- 25: For an offer, type the old price under "Was". The website shows it crossed out with a "% Off" ribbon, and lists the product under Offers. ([806](../src/features/OnlineStoreView.tsx#L806))
- 10: No reviews waiting. New reviews from the website appear here. ([914](../src/features/OnlineStoreView.tsx#L914))
- 9: Thank the customer, or explain what you will do ([941](../src/features/OnlineStoreView.tsx#L941))
- 15: Website orders, customer messages, reviews and product ideas. The website itself is built in Website. ([993](../src/features/OnlineStoreView.tsx#L993))

**[BrandScreen.tsx](../src/features/website/BrandScreen.tsx)**

- 15: Colour sets Pick one to fill the four colours below, then change any of them. ([59](../src/features/website/BrandScreen.tsx#L59))
- 24: For branches of one company. Copies the published brand: everything except the shop description and opening hours. Nothing is saved until you press Save. ([211](../src/features/website/BrandScreen.tsx#L211))
- 19: What your business is and how it speaks. The industry and personality choose the starting design, layout and words. ([250](../src/features/website/BrandScreen.tsx#L250))
- 10: Industry Sets the home page layout, menu and built-in words. ([264](../src/features/website/BrandScreen.tsx#L264))
- 12: Tone of voice For your own writing and the assistant's drafts. {…} ([290](../src/features/website/BrandScreen.tsx#L290))
- 11: One line under your name, e.g. on the home page opening. ([294](../src/features/website/BrandScreen.tsx#L294))
- 9: Used by search engines and link previews. Two sentences. ([295](../src/features/website/BrandScreen.tsx#L295))
- 9: Why the business exists, in one or two sentences. ([300](../src/features/website/BrandScreen.tsx#L300))
- 16: How you started and what you care about. Shown on the home page and About us. ([301](../src/features/website/BrandScreen.tsx#L301))
- 13: Private: never shown on the website. They guide your team and the assistant. ([306](../src/features/website/BrandScreen.tsx#L306))
- 12: Words to use or avoid, how to write prices, and so on. ([309](../src/features/website/BrandScreen.tsx#L309))
- 11: A square symbol, used where the full logo is too wide. ([316](../src/features/website/BrandScreen.tsx#L316))
- 11: Square, simple. Without one, the small mark or logo is used. ([317](../src/features/website/BrandScreen.tsx#L317))
- 11: Shown on the home page, contact page and to search engines. ([356](../src/features/website/BrandScreen.tsx#L356))
- 19: Extra note on opening hours Optional, e.g. "Closed on public holidays". Without set hours above, this is shown instead. ([359](../src/features/website/BrandScreen.tsx#L359))

**[ContentScreen.tsx](../src/features/website/ContentScreen.tsx)**

- 14: Guides go live on their own: switch Published on a guide to show it. ([29](../src/features/website/ContentScreen.tsx#L29))
- 17: The banner, adverts and footer are saved to the draft. Publish to show them on the website. ([30](../src/features/website/ContentScreen.tsx#L30))

**[DesignScreen.tsx](../src/features/website/DesignScreen.tsx)**

- 9: Fresh arrivals {…} and {…} Add to cart {…} ([58](../src/features/website/DesignScreen.tsx#L58))
- 30: Pick a design and the whole website follows it: fonts, buttons, header, footer and home page. Then change single details if you want. Colour sets are on the Brand screen. ([162](../src/features/website/DesignScreen.tsx#L162))

**[HomeScreen.tsx](../src/features/website/HomeScreen.tsx)**

- 20: Your home page follows the layout suggested for your industry and design. Change anything below to make it your own. ([73](../src/features/website/HomeScreen.tsx#L73))
- 20: Your own layout. Sections with nothing to show (no reviews or guides yet) stay hidden on the website by themselves. ([74](../src/features/website/HomeScreen.tsx#L74))

**[MenuScreen.tsx](../src/features/website/MenuScreen.tsx)**

- 13: Use a page of this website (starting with /) or a full https:// address. ([53](../src/features/website/MenuScreen.tsx#L53))
- 23: The links across the top of your website, as suggested for your industry. Offers shows only while a product has an offer price. ([93](../src/features/website/MenuScreen.tsx#L93))
- 19: Your own menu, up to {…} links. On phones the same links show as buttons on the home page. ([94](../src/features/website/MenuScreen.tsx#L94))
- 9: No links. Saving now brings back the suggested menu. ([111](../src/features/website/MenuScreen.tsx#L111))

**[OverviewScreen.tsx](../src/features/website/OverviewScreen.tsx)**

- 12: Checks of the draft: what the website will look like after Publish. ([65](../src/features/website/OverviewScreen.tsx#L65))
- 19: Could not read the shop's details, so the checks are not shown. Check the connection and open Overview again. ([69](../src/features/website/OverviewScreen.tsx#L69))
- 10: {…} [thing / things] left to improve. The website works without [it / them]. ([80](../src/features/website/OverviewScreen.tsx#L80))

**[PagesScreen.tsx](../src/features/website/PagesScreen.tsx)**

- 20: Every page starts with standard text that stays up to date by itself. Write your own where you want to. ([52](../src/features/website/PagesScreen.tsx#L52))
- 13: Your text is shown. Clear it to go back to the standard text. ([77](../src/features/website/PagesScreen.tsx#L77))
- 20: On the website, each heading on this page becomes a question customers tap to open, with a search box above. ([97](../src/features/website/PagesScreen.tsx#L97))
- 19: On the website, pages with more than three headings also get an "On this page" list of the headings. ([98](../src/features/website/PagesScreen.tsx#L98))
- 9: Legal pages: have a lawyer check them before launch. ([101](../src/features/website/PagesScreen.tsx#L101))

**[PublishingScreen.tsx](../src/features/website/PublishingScreen.tsx)**

- 19: Name in the address The website stays hidden until this is set. Letters, numbers and dashes. Saved straight away. ([51](../src/features/website/PublishingScreen.tsx#L51))
- 19: Saving uses one of the two name changes allowed a year. The old address forwards visitors for 90 days. ([55](../src/features/website/PublishingScreen.tsx#L55))
- 19: Every publish is kept. Putting an older one back publishes it again as a new version; nothing is deleted. ([89](../src/features/website/PublishingScreen.tsx#L89))
- 16: Nothing published from here yet. The first publish also keeps how the website looked before it. ([97](../src/features/website/PublishingScreen.tsx#L97))
- 22: Where your website lives, and every version you have published. The preview link works for two hours, only on your own address. ([193](../src/features/website/PublishingScreen.tsx#L193))

**[SearchDiscovery.tsx](../src/features/website/SearchDiscovery.tsx)**

- 10: The sitemap has not been given to this search engine ([45](../src/features/website/SearchDiscovery.tsx#L45))
- 9: The search engine chose not to list some pages ([50](../src/features/website/SearchDiscovery.tsx#L50))
- 18: Set a website name in Address and publishing first. Then this shows how search engines see the website. ([112](../src/features/website/SearchDiscovery.tsx#L112))
- 24: For the live website at {…}. Search engines decide when, and whether, to list pages; sending the sitemap only tells them where to look. ([127](../src/features/website/SearchDiscovery.tsx#L127))
- 26: Days to weeks. A new website is usually read within days and listed within a few weeks. Pressing the buttons again does not make it faster. ([130](../src/features/website/SearchDiscovery.tsx#L130))
- 17: Check what is listed by searching site:{…} on Google. No results means nothing is listed yet. ([131](../src/features/website/SearchDiscovery.tsx#L131))
- 18: Sent is not listed. This page only says "Listed" after you choose it from what Search Console shows. ([132](../src/features/website/SearchDiscovery.tsx#L132))
- 20: Search engines are asked not to list this website (Who can find it, above). Turn that off and publish first. ([134](../src/features/website/SearchDiscovery.tsx#L134))
- 11: Reads the live home page, robots.txt, sitemap and the http address. ([142](../src/features/website/SearchDiscovery.tsx#L142))
- 21: Fix the red ones before sending the sitemap. A new own address can take a few minutes to get its certificate. ([153](../src/features/website/SearchDiscovery.tsx#L153))
- 27: Search Console is Google's free tool. It shows whether Google has read your pages, and lets you send the sitemap and ask Google to read a page. ([161](../src/features/website/SearchDiscovery.tsx#L161))
- 40: Own domain: choose "Domain" and add the TXT record Google shows at your domain company. Free address: choose "URL prefix" with {…}/ and the "HTML tag" method; paste the code above under Verification codes, save and publish, then press Verify. ([164](../src/features/website/SearchDiscovery.tsx#L164))
- 16: Use "URL inspection" on your home page and one product, and press "Request indexing" for each. ([166](../src/features/website/SearchDiscovery.tsx#L166))
- 13: Come back in a few days and note what the Pages report says. ([167](../src/features/website/SearchDiscovery.tsx#L167))
- 17: IndexNow tells Bing, Yandex and other search engines about every page in your sitemap at once. In ([184](../src/features/website/SearchDiscovery.tsx#L184))
- 10: you can also import your site from Google Search Console. ([184](../src/features/website/SearchDiscovery.tsx#L184))

**[SeoScreen.tsx](../src/features/website/SeoScreen.tsx)**

- 27: How your website appears on Google and when its link is shared. Every page gets a title and description from its name; change any of them here. ([144](../src/features/website/SeoScreen.tsx#L144))
- 21: Name the business and what it offers. Empty uses "{…}". {…} of {…} letters[; search results may cut the end off]. ([151](../src/features/website/SeoScreen.tsx#L151))
- 17: One or two sentences: what you sell, where, and why order from you. {…} of {…} letters. ([154](../src/features/website/SeoScreen.tsx#L154))
- 11: Shown when the link is shared on WhatsApp or social media. ([164](../src/features/website/SeoScreen.tsx#L164))
- 12: Used when the link is shared, if different from the search title. ([171](../src/features/website/SeoScreen.tsx#L171))
- 22: For whoever writes your page text: use these words in titles, descriptions and product text. Search engines don't read a keyword list. ([177](../src/features/website/SeoScreen.tsx#L177))
- 22: Off: every page asks search engines not to list it, and the sitemap is empty. Customers with the link can still order. ([195](../src/features/website/SeoScreen.tsx#L195))
- 23: Your name, what you sell and your town, with a link to your website. Your website is found on its own either way. ([201](../src/features/website/SeoScreen.tsx#L201))
- 26: From Google Search Console or Bing Webmaster Tools, choose the "HTML tag" method and paste the tag or just its code. Publish, then press Verify there. ([207](../src/features/website/SeoScreen.tsx#L207))
- 10: A Bing code is 32 letters and numbers (0-9, A-F). ([211](../src/features/website/SeoScreen.tsx#L211))
- 24: Pages not listed here use their names, e.g. "Fresh Milk \| {…}". Give a page its own words when the automatic ones don't say enough. ([220](../src/features/website/SeoScreen.tsx#L220))

**[StatsScreen.tsx](../src/features/website/StatsScreen.tsx)**

- 13: From the first visit to a paid order. Money counts paid orders only. ([71](../src/features/website/StatsScreen.tsx#L71))
- 17: Visits are not counted on this system yet. They start once the next database update is in. ([93](../src/features/website/StatsScreen.tsx#L93))
- 10: Money per day; the best day was {…} with {…} ([175](../src/features/website/StatsScreen.tsx#L175))
- 14: Only visitors who allowed statistics cookies. Shown by a random number, never a name. ([206](../src/features/website/StatsScreen.tsx#L206))
- 10: Visit history starts once the next database update is in. ([208](../src/features/website/StatsScreen.tsx#L208))
- 10: No visitor has allowed statistics cookies in this period yet. ([210](../src/features/website/StatsScreen.tsx#L210))
- 10: Every visit, with or without cookies. Robots are left out. ([251](../src/features/website/StatsScreen.tsx#L251))

**[WebsiteView.tsx](../src/features/website/WebsiteView.tsx)**

- 15: This screen has edits that are not saved to the draft. Leave without saving them? ([116](../src/features/website/WebsiteView.tsx#L116))
- 12: Throw away every unpublished change? The live website stays as it is. ([135](../src/features/website/WebsiteView.tsx#L135))
- 14: Someone else saved the website after you opened it. Reload to see their changes. ([149](../src/features/website/WebsiteView.tsx#L149))

**[ui.tsx](../src/features/website/ui.tsx)**

- 9: Your products appear here once they have a price. ([238](../src/features/website/ui.tsx#L238))

**[brand.ts](../website/src/engine/brand.ts)**

- 9: Bright greens, round cards, made for quick daily shopping ([83](../website/src/engine/brand.ts#L83))
- 10: Clear, calm and easy to read, for health and wellbeing ([85](../website/src/engine/brand.ts#L85))
- 9: Tall condensed headings, black and red, sharp and loud ([89](../website/src/engine/brand.ts#L89))
- 10: Old-style serif, burgundy, for firms that earn trust over years ([92](../website/src/engine/brand.ts#L92))
- 10: Dense, orange deals, built for browsing a lot of products ([93](../website/src/engine/brand.ts#L93))

**[checks.ts](../website/src/engine/checks.ts)**

- 14: These point to a page the website does not have: {…}[ and {…} more]. ([102](../website/src/engine/checks.ts#L102))
- 9: Every menu, banner and advert link opens a page. ([102](../website/src/engine/checks.ts#L102))
- 11: Placeholder words such as "lorem ipsum" or "TODO" are in: {…}. ([115](../website/src/engine/checks.ts#L115))
- 10: A phone number, email or WhatsApp is on the website. ([120](../website/src/engine/checks.ts#L120))
- 14: Add a phone number, email or WhatsApp number so customers can ask about orders. ([120](../website/src/engine/checks.ts#L120))
- 14: Choose a name for the web address; until then nobody can open the website. ([125](../website/src/engine/checks.ts#L125))
- 15: No products are shown yet. Choose them in Online orders, with a price above zero. ([127](../website/src/engine/checks.ts#L127))
- 10: Products without one show a plain tile and sell less. ([131](../website/src/engine/checks.ts#L131))
- 10: Without a logo the header shows your name in text. ([134](../website/src/engine/checks.ts#L134))
- 12: Search engines and shared links show it. Write one or two sentences. ([136](../website/src/engine/checks.ts#L136))
- 10: {…} letters; search results cut it off after about {…}. ([141](../website/src/engine/checks.ts#L141))
- 9: One line under your name on the home page. ([144](../website/src/engine/checks.ts#L144))
- 11: Gives the home page and About us something real to say. ([146](../website/src/engine/checks.ts#L146))
- 11: Shown on the home and contact pages, and to search engines. ([148](../website/src/engine/checks.ts#L148))
- 9: Link your Facebook, Instagram or TikTok in the footer. ([152](../website/src/engine/checks.ts#L152))

**[layout.ts](../website/src/engine/layout.ts)**

- 16: Tiles such as "Braai night" or "Back to school", each with a picture and a link. ([68](../website/src/engine/layout.ts#L68))
- 12: One product with a running clock to the end of the deal. ([69](../website/src/engine/layout.ts#L69))
- 9: A row of the brands or suppliers you stock. ([70](../website/src/engine/layout.ts#L70))

**[tokens.ts](../website/src/engine/tokens.ts)**

- 21: Your main colour {…} is too light to read on the page, so buttons and links use a deeper shade ({…}). ([125](../website/src/engine/tokens.ts#L125))
- 21: Your main colour {…} is too light to read on the page, so a deeper shade ({…}) is used for text. ([129](../website/src/engine/tokens.ts#L129))
- 18: White text is hard to read on your second colour {…}, so banners use a deeper shade ({…}). ([137](../website/src/engine/tokens.ts#L137))
- 17: Text on your accent colour {…} may be hard to read; choose a deeper or lighter shade. ([144](../website/src/engine/tokens.ts#L144))
- 12: Small grey text is close to the readability limit on this background. ([201](../website/src/engine/tokens.ts#L201))

### Customer shop website (94)

**[App.tsx](../website/src/App.tsx)**

- 9: Our website isn't open yet. Please check back shortly. ([156](../website/src/App.tsx#L156))

**[Assistant.tsx](../website/src/Assistant.tsx)**

- 11: You seem to be offline. Check your connection and try again. ([65](../website/src/Assistant.tsx#L65))

**[Layout.tsx](../website/src/Layout.tsx)**

- 13: Each branch has its own prices and stock. Your order is prepared there. ([813](../website/src/Layout.tsx#L813))
- 9: {…} [Hello, {…} / Sign in or create an account] {…} {…} ([987](../website/src/Layout.tsx#L987))
- 10: Delivery, if any, and points are worked out at checkout. ([1235](../website/src/Layout.tsx#L1235))
- 14: This website uses cookies for your cart and a better experience. Learn more {…} ([1425](../website/src/Layout.tsx#L1425))
- 14: Preview of unpublished changes. Visitors do not see this yet, and orders are off. ([1747](../website/src/Layout.tsx#L1747))

**[AdSlots.tsx](../website/src/ads/AdSlots.tsx)**

- 16: Campaign preview: visitors don't see this campaign until it is published and running. Nothing is counted. ([232](../website/src/ads/AdSlots.tsx#L232))

**[rules.ts](../website/src/ads/rules.ts)**

- 9: Top of the home page, before your own banner ([57](../website/src/ads/rules.ts#L57))
- 9: On the pages of the chosen products or category ([60](../website/src/ads/rules.ts#L60))
- 12: Once per visitor, after a delay; never on cart, checkout or account ([62](../website/src/ads/rules.ts#L62))
- 10: Top of the shop page (all products or one category) ([63](../website/src/ads/rules.ts#L63))

**[heroSlides.ts](../website/src/heroSlides.ts)**

- 10: Small pictures next to the words. Keeps the banner short. ([39](../website/src/heroSlides.ts#L39))
- 10: Simple guides to get the most from what you buy. ([102](../website/src/heroSlides.ts#L102))
- 9: Tell us what you need and we will advise. ([124](../website/src/heroSlides.ts#L124))

**[AccountPage.tsx](../website/src/pages/AccountPage.tsx)**

- 11: Same login. Each shop keeps its own orders, points and balance. ([154](../website/src/pages/AccountPage.tsx#L154))

**[ArticlesPage.tsx](../website/src/pages/ArticlesPage.tsx)**

- 9: Tips to get the most from what you buy. ([58](../website/src/pages/ArticlesPage.tsx#L58))

**[AuthForms.tsx](../website/src/pages/AuthForms.tsx)**

- 11: Order from {…}, follow your deliveries, and set up regular orders. ([160](../website/src/pages/AuthForms.tsx#L160))
- 13: Your cart is saved. No account is needed, and no phone number yet. ([246](../website/src/pages/AuthForms.tsx#L246))
- 9: Step 1 of 2: your email and a password. ([354](../website/src/pages/AuthForms.tsx#L354))
- 13: We emailed a 6-digit code to {…}. Enter it with your new password. ([355](../website/src/pages/AuthForms.tsx#L355))
- 9: Enter your email and we'll send you a code. ([355](../website/src/pages/AuthForms.tsx#L355))
- 15: We emailed a 6-digit code to {…}. Enter it here and your account is ready. ([356](../website/src/pages/AuthForms.tsx#L356))
- 12: Check your spam folder too. The code works for a few minutes. ([379](../website/src/pages/AuthForms.tsx#L379), [397](../website/src/pages/AuthForms.tsx#L397))
- 14: {…} is also a staff login. To shop with it, enter your own name. ([526](../website/src/pages/AuthForms.tsx#L526))

**[CartPage.tsx](../website/src/pages/CartPage.tsx)**

- 13: Add something from our shop, or ask our assistant what we have today. ([181](../website/src/pages/CartPage.tsx#L181))
- 9: We lowered [one item / {…} items] to what we have left. ([199](../website/src/pages/CartPage.tsx#L199))
- 17: These stay in your cart if you switch back, but they are left out of this order. ([247](../website/src/pages/CartPage.tsx#L247))
- 10: Add {…} more to reach the minimum order of {…}. ([272](../website/src/pages/CartPage.tsx#L272))
- 10: Your cart is empty. Add something from our shop first. ([342](../website/src/pages/CartPage.tsx#L342))
- 11: [You pay on the next step. / This shop isn't taking payments online right now.] How it works ([489](../website/src/pages/CartPage.tsx#L489))
- 14: This shop isn't taking online orders right now. Please call or visit the shop. ([535](../website/src/pages/CartPage.tsx#L535))
- 19: By placing an order you agree to our terms and refund policy. Unpaid orders are cancelled after 48 hours. ([544](../website/src/pages/CartPage.tsx#L544))
- 15: This order is too small to use them; add a little more to your cart. ([584](../website/src/pages/CartPage.tsx#L584))
- 10: Use my points {…} points, worth {…} {…} points = {…} ([596](../website/src/pages/CartPage.tsx#L596))
- 9: Choose between {…} and {…} points. We'll use {…}. ([624](../website/src/pages/CartPage.tsx#L624))
- 12: {…} points take {…} off. At least {…} is left to pay. ([625](../website/src/pages/CartPage.tsx#L625))

**[ContactPage.tsx](../website/src/pages/ContactPage.tsx)**

- 14: We will get back to you on the phone number or email you gave. ([77](../website/src/pages/ContactPage.tsx#L77))
- 10: Signed in as {…}. We reply in your account messages. ([87](../website/src/pages/ContactPage.tsx#L87))
- 9: Include your order number if it's about an order. ([102](../website/src/pages/ContactPage.tsx#L102))
- 19: For a quick answer about stock or prices, use the Ask us assistant at the bottom of any page. ([144](../website/src/pages/ContactPage.tsx#L144))

**[ExtraPages.tsx](../website/src/pages/ExtraPages.tsx)**

- 10: Tap the heart on any product to keep it here. ([39](../website/src/pages/ExtraPages.tsx#L39))
- 10: See where your order is, from payment to your door. ([74](../website/src/pages/ExtraPages.tsx#L74))
- 23: Your orders are kept safely in your account. Sign in with the email you ordered with to see every order and its status. ([84](../website/src/pages/ExtraPages.tsx#L84))
- 9: We couldn't find that order number in your account. ([104](../website/src/pages/ExtraPages.tsx#L104))
- 9: You have no orders in progress. See all orders ([111](../website/src/pages/ExtraPages.tsx#L111))
- 12: It may have moved. Try searching, or start from one of these. ([195](../website/src/pages/ExtraPages.tsx#L195))
- 15: A rider brings it to you; we message you when it is on the way ([243](../website/src/pages/ExtraPages.tsx#L243))
- 13: Check your order when it arrives and tell us if anything is wrong ([243](../website/src/pages/ExtraPages.tsx#L243))
- 9: We message you when it is ready to collect ([244](../website/src/pages/ExtraPages.tsx#L244))
- 9: [Delivering to {…}. / Pickup from {…}.] Follow every step in your order. ([277](../website/src/pages/ExtraPages.tsx#L277))
- 10: This order earns you reward points. See them under Rewards. ([298](../website/src/pages/ExtraPages.tsx#L298))

**[FeedbackPage.tsx](../website/src/pages/FeedbackPage.tsx)**

- 9: Phone or email (optional, if you'd like a reply) ([140](../website/src/pages/FeedbackPage.tsx#L140))

**[HomePage.tsx](../website/src/pages/HomePage.tsx)**

- 9: Tips to get the most from what you buy. ([465](../website/src/pages/HomePage.tsx#L465))

**[IdeasPage.tsx](../website/src/pages/IdeasPage.tsx)**

- 10: Voting opens soon. Please check back in a few days. ([235](../website/src/pages/IdeasPage.tsx#L235))
- 11: No ideas here yet. Be the first to suggest a product. ([249](../website/src/pages/IdeasPage.tsx#L249))

**[InfoPage.tsx](../website/src/pages/InfoPage.tsx)**

- 10: No questions match. Try another word, or message us below. ([76](../website/src/pages/InfoPage.tsx#L76))

**[MessagesTab.tsx](../website/src/pages/MessagesTab.tsx)**

- 10: Send us a message and our team will reply here. ([63](../website/src/pages/MessagesTab.tsx#L63))

**[OrdersTab.tsx](../website/src/pages/OrdersTab.tsx)**

- 9: This takes a few seconds. Please don't pay again. ([211](../website/src/pages/OrdersTab.tsx#L211))
- 16: Enter your [Airtel Money / M-Pesa] PIN on {…} to pay {…}. This page will update by itself. ([222](../website/src/pages/OrdersTab.tsx#L222))
- 12: This shop isn't taking payments online right now. Please contact the shop. ([231](../website/src/pages/OrdersTab.tsx#L231))
- 14: That isn't a Kenyan mobile number. Type it as 07…, 01…, 254… or +254…. ([253](../website/src/pages/OrdersTab.tsx#L253))
- 14: {…} {…} Use another phone number[, pay by card], or pay the shop directly. ([260](../website/src/pages/OrdersTab.tsx#L260))
- 13: Not confirmed yet. If you paid, wait a few minutes before paying again. ([280](../website/src/pages/OrdersTab.tsx#L280))
- 19: No prompt on your phone? Pay on Paystack's secure page instead. If you already paid, wait a few minutes. ([285](../website/src/pages/OrdersTab.tsx#L285))
- 12: You enter your card on Paystack's secure page, then come back here. ([325](../website/src/pages/OrdersTab.tsx#L325))
- 9: An Airtel Money prompt will appear on this phone. ([336](../website/src/pages/OrdersTab.tsx#L336))
- 10: Enjoyed your order? Leave a review to help other customers. ([397](../website/src/pages/OrdersTab.tsx#L397))

**[PageEnd.tsx](../website/src/pages/PageEnd.tsx)**

- 10: Order here, or message us and we'll put it together. ([21](../website/src/pages/PageEnd.tsx#L21))

**[ProductPage.tsx](../website/src/pages/ProductPage.tsx)**

- 13: We are not delivering right now. Order online and pick up from us. ([161](../website/src/pages/ProductPage.tsx#L161))
- 11: We deliver to {…} [area / areas], from {…}. Choose yours at checkout. ([163](../website/src/pages/ProductPage.tsx#L163))
- 10: Delivery is {…} per order, or pick up for free. ([165](../website/src/pages/ProductPage.tsx#L165))
- 15: Save it to find it quickly later, or ask us when it will be back. ([230](../website/src/pages/ProductPage.tsx#L230))
- 20: Pay with M-Pesa. After you order we send a prompt to your phone. Enter your PIN and you're done.{…} ([258](../website/src/pages/ProductPage.tsx#L258))
- 24: Check your order when it arrives. If anything is wrong with your order, tell us within 24 hours and we'll replace or refund it. ([262](../website/src/pages/ProductPage.tsx#L262))
- 17: Need this every week? Set up a regular order and we'll prepare it on your chosen days. ([266](../website/src/pages/ProductPage.tsx#L266))

**[ReferralPanel.tsx](../website/src/pages/ReferralPanel.tsx)**

- 17: Your friend gets {…} {…}. You get {…} once they've bought. Share as often as you like. ([47](../website/src/pages/ReferralPanel.tsx#L47))
- 11: Referrals are paused at the moment. Rewards you've earned stay yours. ([53](../website/src/pages/ReferralPanel.tsx#L53))

**[Reviews.tsx](../website/src/pages/Reviews.tsx)**

- 9: Thank you! It shows once we have checked it. ([191](../website/src/pages/Reviews.tsx#L191))
- 10: Your review isn't shown. You can edit and resend it. ([202](../website/src/pages/Reviews.tsx#L202))
- 11: No reviews yet. Be the first to share what you think. ([270](../website/src/pages/Reviews.tsx#L270))
- 9: {…} out of 5 from {…} [review / reviews] See all ([295](../website/src/pages/Reviews.tsx#L295))

**[RewardsTab.tsx](../website/src/pages/RewardsTab.tsx)**

- 11: Points can be used at the branch where you earned them. ([77](../website/src/pages/RewardsTab.tsx#L77))
- 11: Points are paused for now. Your points stay in your account. ([83](../website/src/pages/RewardsTab.tsx#L83))
- 41: {…}: {…} points = Ksh 1 off. You can use points from {…} points, in your cart to take money off an order, or here to pay off what you owe us. Points can't be exchanged for cash, M-Pesa or wallet money. ([89](../website/src/pages/RewardsTab.tsx#L89))
- 21: Points to pay off what you owe Clearing all of it takes {…} points. We never use more than it needs. ([96](../website/src/pages/RewardsTab.tsx#L96))

**[SchedulesTab.tsx](../website/src/pages/SchedulesTab.tsx)**

- 11: Leave a day at 0 if you don't need it then. ([96](../website/src/pages/SchedulesTab.tsx#L96))
- 14: {…} Deliveries go on your account; you pay from your wallet or your balance. ([137](../website/src/pages/SchedulesTab.tsx#L137))
- 9: The shop confirms your order before the first delivery. ([137](../website/src/pages/SchedulesTab.tsx#L137))
- 12: The shop confirms the change. Until then your current amounts keep coming. ([137](../website/src/pages/SchedulesTab.tsx#L137))
- 23: Get the same products on fixed days, with a different amount each day if you like. The shop confirms each order and change. ([208](../website/src/pages/SchedulesTab.tsx#L208))

**[ShopPage.tsx](../website/src/pages/ShopPage.tsx)**

- 10: Order online, pay with M-Pesa, and choose delivery or pickup. ([106](../website/src/pages/ShopPage.tsx#L106))
- 9: Please contact us to ask what is available today. ([224](../website/src/pages/ShopPage.tsx#L224))
- 11: Check the spelling, try a shorter word, or ask our assistant. ([225](../website/src/pages/ShopPage.tsx#L225))

### Denso public site (home, plans, shops list) (43)

**[directoryPage.ts](../website/worker/directoryPage.ts)**

- 15: The list of shops is not open yet. Ask a shop for its website address. ([35](../website/worker/directoryPage.ts#L35))
- 16: No shops are listed yet. A shop appears here when its owner chooses to be listed. ([36](../website/worker/directoryPage.ts#L36))
- 17: Shops that run on {…} and chose to be listed. Each name opens that shop's own website. ([37](../website/worker/directoryPage.ts#L37))

**[homePage.ts](../website/worker/homePage.ts)**

- 23: Staff clock in on their own phones. Low-stock alerts show what to reorder, and stock can be moved between branches at cost.{…} ([23](../website/worker/homePage.ts#L23))
- 48: Scan a barcode or search, hold a cart while the next customer pays, and take cash, M-Pesa, Airtel Money, card or bank. A mobile money sale needs its transaction code, so every payment can be matched to the statement. Regular customers can buy on credit and pay later. ([24](../website/worker/homePage.ts#L24))
- 31: Cash and mobile money sales are kept on the device and sent when the connection is back. Credit sales wait for the connection, so a customer's debt is never counted twice. ([25](../website/worker/homePage.ts#L25))
- 27: Give an order to a rider by name. What the rider is owed is recorded that day and paid later from petty cash or an account.{…} ([26](../website/worker/homePage.ts#L26))
- 25: End the shift and count the cash. The shift report shows what came in by each way of paying, next to expenses and petty cash. ([27](../website/worker/homePage.ts#L27))
- 30: Profit, spending and what customers owe come straight from the sales, payments and expenses, which are also posted to double-entry books as they happen. Nobody types them in twice.{…} ([28](../website/worker/homePage.ts#L28))
- 10: Plans start at {…} a month[, or {…} a year]. ([37](../website/worker/homePage.ts#L37))
- 11: How much does it cost, and can I try it first? ([40](../website/worker/homePage.ts#L40))
- 18: You can try every part of the app free for {…} days and pay nothing during the trial. ([40](../website/worker/homePage.ts#L40))
- 22: Shops, mini-marts, restaurants, salons, pharmacies, hardware stores and other businesses that sell over a counter[, from one branch up to {…} branches]. ([41](../website/worker/homePage.ts#L41))
- 43: Cash, M-Pesa, Airtel Money, card and bank, and you can switch off any you don't use. M-Pesa and Airtel Money sales need the transaction code, so each payment can be matched to the statement. Regular customers can buy on credit and pay later. ([42](../website/worker/homePage.ts#L42))
- 9: Does it work without internet, and on which devices? ([43](../website/worker/homePage.ts#L43))
- 45: Cash and mobile money sales are kept on the device and sent when the connection is back; credit sales wait for it. It runs on Android phones and tablets, Windows and Linux computers and any web browser, and prints to Bluetooth and network receipt printers. ([43](../website/worker/homePage.ts#L43))
- 28: The app sends receipts to KRA eTIMS once your business connects eTIMS in Settings, under Receipts and printing. Until then the app adds no VAT to any sale. ([44](../website/worker/homePage.ts#L44))
- 22: Only your business. Each staff member sees only what their role allows, and the database enforces this as well as the app. ([45](../website/worker/homePage.ts#L45))
- 10: {…} Moving to a smaller plan never deletes your records. ([46](../website/worker/homePage.ts#L46))
- 10: [Any other plan / Any plan] can add it for {…} a month. ([64](../website/worker/homePage.ts#L64))
- 11: Your own address, such as yourshop.co.ke, is included in {…}{…}. ([65](../website/worker/homePage.ts#L65))
- 9: , or added to any plan for {…} a month ([65](../website/worker/homePage.ts#L65))
- 11: {…}: till, stock, books and an online shop for Kenyan businesses ([96](../website/worker/homePage.ts#L96))
- 10: Sell at the counter and online. The books keep themselves. ([98](../website/worker/homePage.ts#L98))
- 24: {…} gives your business a till, stock records, money records and its own website. It runs on Android, Windows, Linux and in any browser. ([98](../website/worker/homePage.ts#L98))
- 29: Every product and price in the till shows on your own website[ at yourshop.{…}]. Customers pay by M-Pesa prompt or card, and the order arrives in the app. ([98](../website/worker/homePage.ts#L98))
- 17: Stock is held for a customer while they pay, so two people can't buy the last one. ([98](../website/worker/homePage.ts#L98))
- 21: It comes ready for groceries, restaurants, salons, fashion, pharmacies, hardware and more, and you can change the look in the app. ([98](../website/worker/homePage.ts#L98))
- 13: What the app does on its own, from opening time to month end. ([98](../website/worker/homePage.ts#L98))
- 17: {…} days free with every part of the app switched on. You pay nothing during the trial. ([105](../website/worker/homePage.ts#L105))
- 21: Every plan has the till, stock, customers, payments and staff. Choose by size, and add single parts when you need them. ([124](../website/worker/homePage.ts#L124))

**[homePictures.ts](../website/worker/homePictures.ts)**

- 15: This sale has already updated the stock count and posted the money to the books. ([23](../website/worker/homePictures.ts#L23))

**[planCards.ts](../website/worker/planCards.ts)**

- 29: If a payment is late, the app keeps working for {…} days, then is read-only for {…} more days, and is switched off after that until it is paid. ([55](../website/worker/planCards.ts#L55))
- 20: If a payment is late, the app keeps working for a few days, then becomes read-only until it is paid. ([56](../website/worker/planCards.ts#L56))
- 11: Till, stock, customers and debts, payments and expenses, staff and shifts ([65](../website/worker/planCards.ts#L65))
- 12: No monthly bill. One payment and the app is yours to use. ([99](../website/worker/planCards.ts#L99))
- 9: Pay for one part without moving up a plan. ([119](../website/worker/planCards.ts#L119))

**[plansPage.ts](../website/worker/plansPage.ts)**

- 27: Every plan has the till, stock, customers, payments and staff, with M-Pesa and KRA eTIMS ready. Bigger plans add branches, staff and more parts of the app. ([30](../website/worker/plansPage.ts#L30))
- 22: [Prices are before VAT ({…}%). / Prices include everything we charge.] M-Pesa, card and SMS companies charge their own fees; the app shows an estimate before you choose. ([30](../website/worker/plansPage.ts#L30))
- 10: Moving to a smaller plan never deletes your records. {…} ([30](../website/worker/plansPage.ts#L30))
- 15: Not sure yet? Try everything free for {…} days. You pay nothing during the trial. ([35](../website/worker/plansPage.ts#L35))
- 27: On {…}, the shop gets its own website[ at yourshop.{…}], with the same products and prices as the till, and orders arrive in the app.{…} ([40](../website/worker/plansPage.ts#L40))
- 17: [It can also use / On {…} it can use] the shop's own domain, such as yourshop.co.ke, and send email from it. ([42](../website/worker/plansPage.ts#L42))

## Part 2. Pop-ups, errors and confirmations (397)

### Sign in, sign up, join (32)

**[DbConnectScreen.tsx](../src/app/DbConnectScreen.tsx)**

- 9: Could not connect. Check the project URL and key. ([32](../src/app/DbConnectScreen.tsx#L32))

**[GoogleButton.tsx](../src/app/auth/GoogleButton.tsx)**

- 18: This Google account is {…}. The invitation was sent to {…}: choose that Google account, or use email. ([82](../src/app/auth/GoogleButton.tsx#L82))

**[JoinTeamScreen.tsx](../src/app/auth/JoinTeamScreen.tsx)**

- 11: Sign in with the email the invitation was sent to ({…}). ([138](../src/app/auth/JoinTeamScreen.tsx#L138))
- 10: Confirm your email first. We sent a code to {…}. ([163](../src/app/auth/JoinTeamScreen.tsx#L163))

**[LoginScreen.tsx](../src/app/auth/LoginScreen.tsx)**

- 12: Your email is not confirmed yet. We sent a code to {…}. ([73](../src/app/auth/LoginScreen.tsx#L73))

**[PasswordResetScreens.tsx](../src/app/auth/PasswordResetScreens.tsx)**

- 12: If {…} has an account, a 6-digit code is on its way. ([42](../src/app/auth/PasswordResetScreens.tsx#L42))
- 15: A code was sent a moment ago. Use that one, or wait for the timer. ([107](../src/app/auth/PasswordResetScreens.tsx#L107))

**[RegisterScreen.tsx](../src/app/auth/RegisterScreen.tsx)**

- 9: Fill in your first name, email, phone and password. ([56](../src/app/auth/RegisterScreen.tsx#L56))
- 9: Use the email the invitation was sent to ({…}). ([60](../src/app/auth/RegisterScreen.tsx#L60))

**[useAuthFlow.ts](../src/app/auth/useAuthFlow.ts)**

- 15: A code was sent a moment ago. Use that one, or wait for the timer. ([217](../src/app/auth/useAuthFlow.ts#L217))

**[OtpInput.tsx](../src/components/OtpInput.tsx)**

- 11: Could not read what you copied. Long-press a box to paste. ([135](../src/components/OtpInput.tsx#L135))

**[CodeEntry.tsx](../src/components/signup/CodeEntry.tsx)**

- 11: No QR code found in that picture. Try a clearer one. ([35](../src/components/signup/CodeEntry.tsx#L35))

**[StartScreen.tsx](../src/components/signup/StartScreen.tsx)**

- 11: Could not load your account. Check your connection and try again. ([87](../src/components/signup/StartScreen.tsx#L87))
- 11: Request sent. We will let you know when it is approved. ([201](../src/components/signup/StartScreen.tsx#L201))

**[googleSignIn.ts](../src/services/googleSignIn.ts)**

- 12: Google sign-in failed. Please try again, or use your email and password. ([27](../src/services/googleSignIn.ts#L27))
- 11: Google sign-in isn't available right now. Please use your email instead. ([143](../src/services/googleSignIn.ts#L143))

**[joinCodes.ts](../src/services/joinCodes.ts)**

- 11: Could not check the code. Check your connection and try again. ([105](../src/services/joinCodes.ts#L105))
- 9: You're already in {…}[ as {…}]. Nothing was changed. ([121](../src/services/joinCodes.ts#L121))
- 14: Request sent to {…}. You can open it once a manager lets you in. ([122](../src/services/joinCodes.ts#L122))

**[authStore.ts](../src/stores/authStore.ts)**

- 19: This phone number is already used by another account. Use a different number, or sign in to that account. ([125](../src/stores/authStore.ts#L125))
- 10: The connection timed out. Check your internet and try again. ([349](../src/stores/authStore.ts#L349), [354](../src/stores/authStore.ts#L354))
- 12: This email already has an account. Sign in or use another email. ([970](../src/stores/authStore.ts#L970))
- 12: This email already has an account. Sign in, or use Forgot password. ([985](../src/stores/authStore.ts#L985))
- 11: Could not create the account. Check your connection and try again. ([1004](../src/stores/authStore.ts#L1004))
- 11: Could not create the business. Check your connection and try again. ([1072](../src/stores/authStore.ts#L1072))
- 12: This is a customer account. Sign in on the shop's website instead. ([1109](../src/stores/authStore.ts#L1109), [1145](../src/stores/authStore.ts#L1145))
- 9: Code {…}-{…} is on its way to {…}. ([1233](../src/stores/authStore.ts#L1233))
- 10: Saved, but the team couldn't be reloaded. Pull to refresh. ([1410](../src/stores/authStore.ts#L1410))
- 12: PINs are no longer used. Sign in with your email and password. ([1607](../src/stores/authStore.ts#L1607))
- 9: You must be logged in to update your email. ([1658](../src/stores/authStore.ts#L1658))

**[passwordRule.ts](../src/utils/passwordRule.ts)**

- 11: 8+ characters, with a capital, a small letter and a number ([6](../src/utils/passwordRule.ts#L6))
- 11: Password needs a capital letter, a small letter and a number. ([12](../src/utils/passwordRule.ts#L12))

### Plan, add-ons and paying for Denso (19)

**[PlanBanner.tsx](../src/components/PlanBanner.tsx)**

- 12: Your free trial ends today. Choose a plan to keep making changes. ([24](../src/components/PlanBanner.tsx#L24))
- 14: Your free trial ends in {…} days. Choose a plan to keep making changes. ([25](../src/components/PlanBanner.tsx#L25))
- 12: Payment for your plan is overdue. Pay soon to keep making changes. ([29](../src/components/PlanBanner.tsx#L29))
- 17: Your plan has ended. You can see everything, but nothing can be changed until it is renewed. ([31](../src/components/PlanBanner.tsx#L31))
- 10: This business is suspended. Contact us to open it again. ([33](../src/components/PlanBanner.tsx#L33))

**[CheckoutStep.tsx](../src/components/checkout/CheckoutStep.tsx)**

- 16: Your plan and add-ons are switched on. A receipt is on its way to your email. ([26](../src/components/checkout/CheckoutStep.tsx#L26))
- 13: Your business is open. A receipt is on its way to your email. ([27](../src/components/checkout/CheckoutStep.tsx#L27))
- 12: Could not work out the price. Check your connection and try again. ([80](../src/components/checkout/CheckoutStep.tsx#L80))

**[PaymentProblemSheet.tsx](../src/components/checkout/PaymentProblemSheet.tsx)**

- 10: Could not send it. Check your connection and try again. ([44](../src/components/checkout/PaymentProblemSheet.tsx#L44))

**[usePlatformCheckout.ts](../src/components/checkout/usePlatformCheckout.ts)**

- 12: The payment was not completed. Nothing was taken. You can try again. ([79](../src/components/checkout/usePlatformCheckout.ts#L79))
- 12: Payment cancelled. Nothing was taken. Choose how to pay to try again. ([80](../src/components/checkout/usePlatformCheckout.ts#L80))
- 9: Cancelled ({…}). Nothing was taken. You can try again. ([89](../src/components/checkout/usePlatformCheckout.ts#L89))
- 10: Not paid: {…}. Nothing was taken. You can try again. ([90](../src/components/checkout/usePlatformCheckout.ts#L90))
- 25: The time for this payment is up and we have not seen the money. If you paid, tap "I have paid"; if not, try again. ([92](../src/components/checkout/usePlatformCheckout.ts#L92))
- 10: Not in yet. It shows here the moment it arrives. ([245](../src/components/checkout/usePlatformCheckout.ts#L245))

**[PlanChooser.tsx](../src/components/plan/PlanChooser.tsx)**

- 12: We send you a price, then you set up your business here. ([101](../src/components/plan/PlanChooser.tsx#L101))
- 23: Next you tell us about your business, then pay by M-Pesa, card, Google Pay or Apple Pay. It opens the moment you pay. ([102](../src/components/plan/PlanChooser.tsx#L102))
- 17: Pay for the change and it switches on straight away. Nothing is deleted when a plan changes. ([103](../src/components/plan/PlanChooser.tsx#L103))
- 11: Could not send the request. Check your connection and try again. ([401](../src/components/plan/PlanChooser.tsx#L401))

### Settings, receipts, printers, export, About (29)

**[LogCleanupPanel.tsx](../src/components/LogCleanupPanel.tsx)**

- 9: Could not load the record sizes. Check your connection. ([40](../src/components/LogCleanupPanel.tsx#L40))

**[FullExportPanel.tsx](../src/components/export/FullExportPanel.tsx)**

- 10: We will email you the link when it is ready. ([56](../src/components/export/FullExportPanel.tsx#L56))

**[PrinterPicker.tsx](../src/components/receipts/PrinterPicker.tsx)**

- 13: The printer did not print. Check that it is on and has paper. ([80](../src/components/receipts/PrinterPicker.tsx#L80))

**[ReceiptSettingsPanel.tsx](../src/components/receipts/ReceiptSettingsPanel.tsx)**

- 12: It is taken off this device. Search again to add it back. ([343](../src/components/receipts/ReceiptSettingsPanel.tsx#L343))
- 13: Test page sent to {…}. Check that the number line fills the paper. ([353](../src/components/receipts/ReceiptSettingsPanel.tsx#L353))
- 16: Connected. New sales will be sent to KRA and their receipts will carry the KRA section. ([519](../src/components/receipts/ReceiptSettingsPanel.tsx#L519))

**[updateErrors.ts](../src/core/native/updateErrors.ts)**

- 9: You're offline. Connect to the internet and try again. ([27](../src/core/native/updateErrors.ts#L27))
- 15: The update server isn't responding right now. The app will try again on its own. ([28](../src/core/native/updateErrors.ts#L28))
- 11: Couldn't reach the update server. Check the connection and try again. ([29](../src/core/native/updateErrors.ts#L29))
- 14: The update details couldn't be read. The app will try again on its own. ([30](../src/core/native/updateErrors.ts#L30))
- 9: The download stopped before it finished. Tap Try again. ([31](../src/core/native/updateErrors.ts#L31))
- 9: This update couldn't be verified, so it wasn't installed. ([33](../src/core/native/updateErrors.ts#L33))
- 30: This update was signed with a different key than the installed app, so it can't install over it. Uninstall Denso and install the latest version from the releases page once. ([35](../src/core/native/updateErrors.ts#L35))
- 9: Allow Denso to install updates, then tap Install again. ([38](../src/core/native/updateErrors.ts#L38))
- 14: Sign in with an account on the test system to get Denso Test updates. ([42](../src/core/native/updateErrors.ts#L42))

**[CanvaSetup.tsx](../src/features/settings/connections/CanvaSetup.tsx)**

- 14: Allow access in the Canva tab, then come back and press "I have connected". ([49](../src/features/settings/connections/CanvaSetup.tsx#L49))

**[AirtelSetup.tsx](../src/features/settings/payments/AirtelSetup.tsx)**

- 12: Airtel accepted the keys. Paste the callback URL into your Airtel app. ([70](../src/features/settings/payments/AirtelSetup.tsx#L70))
- 9: Prompts are off until it is set up again. ([84](../src/features/settings/payments/AirtelSetup.tsx#L84))

**[MpesaSetup.tsx](../src/features/settings/payments/MpesaSetup.tsx)**

- 15: Safaricom accepted it and the app's address answered. A payment to the till confirms delivery. ([245](../src/features/settings/payments/MpesaSetup.tsx#L245))
- 15: Safaricom accepted it, but the app's address didn't answer the check. Payments may not arrive. ([246](../src/features/settings/payments/MpesaSetup.tsx#L246))

**[PaystackSetup.tsx](../src/features/settings/payments/PaystackSetup.tsx)**

- 10: No new payments go through Paystack. Payouts are still recorded. ([113](../src/features/settings/payments/PaystackSetup.tsx#L113))

**[paystackGuide.ts](../src/features/settings/payments/paystackGuide.ts)**

- 14: That is the public key. Copy the Live Secret Key, which starts with sk\_live\_. ([12](../src/features/settings/payments/paystackGuide.ts#L12))
- 15: That is a test key. Switch Paystack to Live, then copy the Live Secret Key. ([15](../src/features/settings/payments/paystackGuide.ts#L15))
- 10: That isn't a Paystack secret key. It starts with sk\_live\_. ([17](../src/features/settings/payments/paystackGuide.ts#L17))
- 12: Paystack isn't sending updates. Copy the address again into Live Webhook URL. ([26](../src/features/settings/payments/paystackGuide.ts#L26))

**[kraService.ts](../src/services/kra/kraService.ts)**

- 9: KRA did not return a signature for this sale. ([127](../src/services/kra/kraService.ts#L127))

**[PrinterService.ts](../src/services/printer/PrinterService.ts)**

- 13: Receipt printers work in the Android and desktop apps. Download the PDF instead. ([40](../src/services/printer/PrinterService.ts#L40))
- 10: Bluetooth is off. Turn it on to find Bluetooth printers. ([160](../src/services/printer/PrinterService.ts#L160))
- 15: Nothing answered at {…}:{…}. Check the IP address and that the printer is on. ([207](../src/services/printer/PrinterService.ts#L207))

### POS, Quick sale, Sales log, shifts (35)

**[EndShiftModal.tsx](../src/components/EndShiftModal.tsx)**

- 12: Your shift could not be closed. Check your connection and try again. ([137](../src/components/EndShiftModal.tsx#L137))

**[QuotesPanel.tsx](../src/components/sales/QuotesPanel.tsx)**

- 9: None of the quoted items are in stock here. ([80](../src/components/sales/QuotesPanel.tsx#L80))

**[RefundSheet.tsx](../src/components/sales/RefundSheet.tsx)**

- 10: Choose at least one item and how many came back. ([86](../src/components/sales/RefundSheet.tsx#L86))
- 18: Only {…} is still owed on this sale. Give the rest back as money or into the wallet. ([89](../src/components/sales/RefundSheet.tsx#L89))
- 18: Nothing was paid on this sale yet, so no money goes back. Take it off their debt instead. ([93](../src/components/sales/RefundSheet.tsx#L93))
- 12: Only {…} of this sale was paid and not yet given back. ([94](../src/components/sales/RefundSheet.tsx#L94))
- 16: {…} {…} by {…}. Not paid out yet: finish it in Payments > Reconcile with the code. ([106](../src/components/sales/RefundSheet.tsx#L106))
- 21: The connection dropped, so the refund may or may not be saved. Tap Refund again: it will not be recorded twice. ([112](../src/components/sales/RefundSheet.tsx#L112))
- 11: Fix it in the till and charge again. Not found: {…} ([137](../src/components/sales/RefundSheet.tsx#L137))

**[POSView.tsx](../src/features/POSView.tsx)**

- 17: {…} The card is already paid ({…}); press Complete sale again and it won't be charged twice. ([421](../src/features/POSView.tsx#L421))
- 12: A card has already been paid for it. Complete the sale first. ([462](../src/features/POSView.tsx#L462))
- 20: {…} is waiting. Resume it from the held list in the cart.[ Enter the promotion code again when you resume.] ([470](../src/features/POSView.tsx#L470))
- 13: A card has already been paid for this cart. Complete the sale first. ([476](../src/features/POSView.tsx#L476))
- 14: None of its items are in stock now. Restock, or remove the held sale. ([483](../src/features/POSView.tsx#L483))
- 9: {…} [line was / lines were] changed to today's price or stock. ([499](../src/features/POSView.tsx#L499))
- 13: The code {…} can't be used: {…} Remove it, or change the cart. ([509](../src/features/POSView.tsx#L509))
- 16: Codes need an internet connection. Remove the code, or try again when you are back online. ([513](../src/features/POSView.tsx#L513))
- 28: The card paid {…} (ref {…}) but the sale is now {…}. Put the cart back to that amount, or refund the card in Paystack and start again. ([535](../src/features/POSView.tsx#L535))
- 14: The code now takes off {…}, not {…}. Check the total and press again. ([570](../src/features/POSView.tsx#L570))

**[QuickSaleView.tsx](../src/features/QuickSaleView.tsx)**

- 9: The sale could not be saved. Please try again. ([289](../src/features/QuickSaleView.tsx#L289), [293](../src/features/QuickSaleView.tsx#L293))
- 12: Resume it from the held list in POS when the money arrives. ([546](../src/features/QuickSaleView.tsx#L546))

**[saleCustomer.ts](../src/services/saleCustomer.ts)**

- 9: Credit sales get their customer when they are made. ([15](../src/services/saleCustomer.ts#L15))
- 17: This sale is syncing or has just synced. Add the customer from Sales history in a moment. ([34](../src/services/saleCustomer.ts#L34))

**[salesDocs.ts](../src/services/salesDocs.ts)**

- 10: The discount on {…} must be between 0 and 100%. ([272](../src/services/salesDocs.ts#L272))
- 9: VAT on {…} must be 0%, 8% or 16%. ([273](../src/services/salesDocs.ts#L273))

**[shiftReport.ts](../src/services/shiftReport.ts)**

- 9: Copy the report and send it on WhatsApp instead. ([393](../src/services/shiftReport.ts#L393))

**[cartStore.ts](../src/stores/cartStore.ts)**

- 18: Credit sales need an internet connection. Take cash, card or M-Pesa, or try again when you're back online. ([243](../src/stores/cartStore.ts#L243))
- 18: Promotion and referral codes need an internet connection. Remove the code, or try again when you're back online. ([251](../src/stores/cartStore.ts#L251))
- 12: Choose a customer to pay a debt. Walk-in customers have no debt. ([262](../src/stores/cartStore.ts#L262))
- 9: {…} by {…}. It syncs when you're back online. ([373](../src/stores/cartStore.ts#L373))
- 19: {…} hasn't arrived from Safaricom yet. It links itself when it does; until then it shows in Payments > Reconcile. ([504](../src/stores/cartStore.ts#L504))
- 31: The connection dropped while saving, so this sale may already be saved. Keep the cart as it is and charge again when you're back online: it will not be recorded twice. ([550](../src/stores/cartStore.ts#L550))
- 12: The sale could not be saved. Check your connection and try again. ([553](../src/stores/cartStore.ts#L553))

**[transactionStore.ts](../src/stores/transactionStore.ts)**

- 22: The server refused it. It is kept on this phone: open the red bar at the top to fix or drop it. ([93](../src/stores/transactionStore.ts#L93))
- 14: {…} mobile money payment[ is / s are] not confirmed by the provider yet: see Payments > Reconcile. ([114](../src/stores/transactionStore.ts#L114))

### Payments, prompts, petty cash, reconcile (19)

**[RidersToPay.tsx](../src/components/RidersToPay.tsx)**

- 15: The money goes back to where it came from and these deliveries are owed again. ([254](../src/components/RidersToPay.tsx#L254))

**[CardChargeSheet.tsx](../src/components/payments/CardChargeSheet.tsx)**

- 15: No answer from Paystack for 15 minutes. Check the card payments list before charging again. ([133](../src/components/payments/CardChargeSheet.tsx#L133))
- 16: Type the approval code printed on the card machine slip (4 to 12 letters or digits). ([177](../src/components/payments/CardChargeSheet.tsx#L177))
- 11: The last 4 digits are four numbers, or leave them empty. ([181](../src/components/payments/CardChargeSheet.tsx#L181))

**[OfflineSalesSheet.tsx](../src/components/payments/OfflineSalesSheet.tsx)**

- 10: It is syncing right now. Try again in a moment. ([53](../src/components/payments/OfflineSalesSheet.tsx#L53))
- 13: It never counted: no money, books or stock moved. The reason is kept. ([62](../src/components/payments/OfflineSalesSheet.tsx#L62))
- 14: Dropping a sale needs the connection, so the reason is kept on the server. ([65](../src/components/payments/OfflineSalesSheet.tsx#L65))

**[TestTillPaymentSheet.tsx](../src/components/payments/TestTillPaymentSheet.tsx)**

- 9: {…} should show under Payments in a few seconds. ([49](../src/components/payments/TestTillPaymentSheet.tsx#L49))

**[TillPromptPanel.tsx](../src/components/payments/TillPromptPanel.tsx)**

- 31: The connection dropped, so we can't tell if the prompt reached the phone. Ask the customer before sending again. If they paid, the payment shows under the code box: tap it. ([170](../src/components/payments/TillPromptPanel.tsx#L170))

**[PaymentPromptView.tsx](../src/features/PaymentPromptView.tsx)**

- 12: Safaricom says it is paid. The receipt will show in a moment. ([144](../src/features/PaymentPromptView.tsx#L144))
- 9: Check their phone for the prompt before sending another. ([336](../src/features/PaymentPromptView.tsx#L336))

**[PettyCashView.tsx](../src/features/PettyCashView.tsx)**

- 10: It stops showing as a choice. Past entries keep it. ([131](../src/features/PettyCashView.tsx#L131))
- 9: Could not save. Check your connection and try again. ([216](../src/features/PettyCashView.tsx#L216))

**[usePromptReadiness.ts](../src/hooks/usePromptReadiness.ts)**

- 13: {…} is switched off for this business, so this number can't be prompted. ([78](../src/hooks/usePromptReadiness.ts#L78))
- 12: Your role can't send {…} prompts, so this number can't be prompted. ([81](../src/hooks/usePromptReadiness.ts#L81))
- 10: Couldn't check whether {…} is connected. Check the internet connection. ([86](../src/hooks/usePromptReadiness.ts#L86))
- 13: {…} isn't connected for this business yet, so this number can't be prompted. ([89](../src/hooks/usePromptReadiness.ts#L89))

**[paymentProof.ts](../src/utils/paymentProof.ts)**

- 17: Record the money first: enter the {…} from the payment message. Not paid yet? Hold the sale. ([36](../src/utils/paymentProof.ts#L36))
- 16: That {…} doesn't look right. Check it against the message (letters and numbers, at least {…}). ([38](../src/utils/paymentProof.ts#L38))

### Finance and books (10)

**[AccountingView.tsx](../src/features/AccountingView.tsx)**

- 10: The payment is recorded and the money balance is lower. ([525](../src/features/AccountingView.tsx#L525))
- 15: The books were off by {…}; that is now booked as cash short or over. ([530](../src/features/AccountingView.tsx#L530))
- 12: A new entry dated today undoes it. Both stay in the journal. ([632](../src/features/AccountingView.tsx#L632))
- 13: The entry is removed from the books. Money balances it moved go back. ([633](../src/features/AccountingView.tsx#L633))
- 9: Only an account with no entries can be removed. ([938](../src/features/AccountingView.tsx#L938))
- 14: The money goes back to its account and the supplier is owed it again. ([1055](../src/features/AccountingView.tsx#L1055))
- 10: On hand {…}, books {…}. The difference is booked today. ([1217](../src/features/AccountingView.tsx#L1217))
- 31: Every entry the app made[ after {…}] is worked out again from the sales, expenses, payments and purchases. Entries you typed stay. This can take a minute on a big business. ([1450](../src/features/AccountingView.tsx#L1450))

**[accounting.ts](../src/services/accounting.ts)**

- 9: Choose an account for every line with an amount. ([593](../src/services/accounting.ts#L593))
- 10: A line is a debit or a credit, not both. ([594](../src/services/accounting.ts#L594))

### Suppliers, buying, supplier portal (16)

**[AskSupplierSheet.tsx](../src/components/buying/AskSupplierSheet.tsx)**

- 11: Could not send the request. Check your connection and try again. ([83](../src/components/buying/AskSupplierSheet.tsx#L83))

**[BuyingSheets.tsx](../src/components/buying/BuyingSheets.tsx)**

- 9: Could not save. Check your connection and try again. ([52](../src/components/buying/BuyingSheets.tsx#L52))
- 9: Could not receive. Check your connection and try again. ([121](../src/components/buying/BuyingSheets.tsx#L121))

**[SupplierAccessSheet.tsx](../src/components/buying/SupplierAccessSheet.tsx)**

- 17: They can no longer sign in to see your orders, prices or payments. Their past orders stay. ([38](../src/components/buying/SupplierAccessSheet.tsx#L38))

**[BuyingView.tsx](../src/features/BuyingView.tsx)**

- 11: {…}: the other [branch is / branches are] told. Follow it on Stock Transfers. ([282](../src/features/BuyingView.tsx#L282))
- 13: Its deliveries go back to waiting for a bill. The books undo it. ([755](../src/features/BuyingView.tsx#L755))

**[SupplierPortalView.tsx](../src/features/SupplierPortalView.tsx)**

- 10: Say why you can't, so they can find it elsewhere. ([320](../src/features/SupplierPortalView.tsx#L320))

**[SuppliersView.tsx](../src/features/SuppliersView.tsx)**

- 9: Could not load suppliers and purchases. Check your connection. ([136](../src/features/SuppliersView.tsx#L136))
- 13: {…} {…} is above your limit. It is ordered once someone approves it. ([303](../src/features/SuppliersView.tsx#L303))
- 12: Nothing is added to stock. It stays in the list as cancelled. ([321](../src/features/SuppliersView.tsx#L321))
- 13: {…} is above your limit. Someone who can approve {…} has been told. ([334](../src/features/SuppliersView.tsx#L334))
- 10: {…} is above your limit; it is ordered once approved. ([390](../src/features/SuppliersView.tsx#L390))
- 11: {…}: {…} into stock[, {…} damaged].[ The rest stays open.]{…} ([958](../src/features/SuppliersView.tsx#L958))
- 9: {…} transfer[s] to other branches drafted on Stock Transfers. ([958](../src/features/SuppliersView.tsx#L958))
- 14: {…} differs from the goods received; someone who approves purchases checks it on Buying. ([981](../src/features/SuppliersView.tsx#L981))
- 15: Send each of the {…} the request below, then enter their prices when they reply. ([1040](../src/features/SuppliersView.tsx#L1040))

### Stock, transfers, production (10)

**[ProductionBOMView.tsx](../src/features/ProductionBOMView.tsx)**

- 10: Batch cancelled. Stock is back and any waste is logged. ([236](../src/features/ProductionBOMView.tsx#L236))

**[StockTransfersView.tsx](../src/features/StockTransfersView.tsx)**

- 15: {…} is above your limit. Nothing has left yet; it goes once someone approves it. ([545](../src/features/StockTransfersView.tsx#L545))
- 14: {…} is on the way to {…}. It is off this branch's stock now. ([547](../src/features/StockTransfersView.tsx#L547), [791](../src/features/StockTransfersView.tsx#L791))
- 12: {…}: {…} is told. You'll see it here when they send it. ([551](../src/features/StockTransfersView.tsx#L551))
- 9: Could not send. Check your connection and try again. ([555](../src/features/StockTransfersView.tsx#L555), [793](../src/features/StockTransfersView.tsx#L793), [802](../src/features/StockTransfersView.tsx#L802))
- 9: Could not ask. Check your connection and try again. ([555](../src/features/StockTransfersView.tsx#L555))
- 11: {…} is above your limit. It goes once someone approves it. ([790](../src/features/StockTransfersView.tsx#L790), [800](../src/features/StockTransfersView.tsx#L800))
- 9: Could not approve. Check your connection and try again. ([808](../src/features/StockTransfersView.tsx#L808))
- 9: Could not save. Check your connection and try again. ([825](../src/features/StockTransfersView.tsx#L825), [841](../src/features/StockTransfersView.tsx#L841), [856](../src/features/StockTransfersView.tsx#L856))
- 10: {…}: both branches' books now show where the stock went. ([840](../src/features/StockTransfersView.tsx#L840))

### Customers, promotions, invoices, regular orders, messages (14)

**[InvoiceSheet.tsx](../src/components/invoices/InvoiceSheet.tsx)**

- 11: The PDF was saved. Attach it to the email that opened. ([236](../src/components/invoices/InvoiceSheet.tsx#L236))

**[PointsSettings.tsx](../src/components/loyalty/PointsSettings.tsx)**

- 16: Customers keep their points but can't earn or use them until you switch this back on. ([77](../src/components/loyalty/PointsSettings.tsx#L77))

**[BulkMessageComposer.tsx](../src/components/messaging/BulkMessageComposer.tsx)**

- 11: The message is in the box below. Change anything you like. ([171](../src/components/messaging/BulkMessageComposer.tsx#L171))
- 10: {…} could not be reached. Try again in a moment. ([177](../src/components/messaging/BulkMessageComposer.tsx#L177))
- 10: Messages that still use it will show it as written. ([208](../src/components/messaging/BulkMessageComposer.tsx#L208))
- 13: Sent {…}. {…} could not be reached and are listed to send yourself. ([282](../src/components/messaging/BulkMessageComposer.tsx#L282))

**[RegularOrderManage.tsx](../src/components/regular/RegularOrderManage.tsx)**

- 12: {…} paused[, {…} already paused][. {…} day(s) already delivered stay as sales]. ([67](../src/components/regular/RegularOrderManage.tsx#L67))

**[RegularOrderSheets.tsx](../src/components/regular/RegularOrderSheets.tsx)**

- 9: Enter what was delivered, or skip the day instead. ([222](../src/components/regular/RegularOrderSheets.tsx#L222))
- 9: Could not record. Check your connection and try again. ([239](../src/components/regular/RegularOrderSheets.tsx#L239))

**[CustomerFeedbackView.tsx](../src/features/CustomerFeedbackView.tsx)**

- 11: {…} could not answer right now. Try again in a moment. ([146](../src/features/CustomerFeedbackView.tsx#L146))

**[CustomersView.tsx](../src/features/CustomersView.tsx)**

- 28: Their name, phone, email, delivery details and website account are removed for good. Their sales stay, as tax law requires, under "Erased customer". Settle debt and wallet first. ([154](../src/features/CustomersView.tsx#L154))

**[RegularOrdersView.tsx](../src/features/RegularOrdersView.tsx)**

- 9: Rings at {…} if today's orders are not done. ([285](../src/features/RegularOrdersView.tsx#L285))

**[complaintService.ts](../src/services/complaintService.ts)**

- 10: Archiving feedback is not available right now. Try again later. ([87](../src/services/complaintService.ts#L87))

**[invoiceData.ts](../src/services/invoice/invoiceData.ts)**

- 9: Invoices are not available right now. Try again later. ([87](../src/services/invoice/invoiceData.ts#L87))

### Deliveries and riders (4)

**[DeliveryTripsBoard.tsx](../src/components/DeliveryTripsBoard.tsx)**

- 11: {…} deliveries are one trip. The rider gets {…} for it. ([131](../src/components/DeliveryTripsBoard.tsx#L131))
- 10: Trip undone. Each delivery is paid on its own again. ([284](../src/components/DeliveryTripsBoard.tsx#L284))

**[DeliveryZonesEditor.tsx](../src/components/DeliveryZonesEditor.tsx)**

- 13: Only the person who added this area, or an owner, can delete it. ([135](../src/components/DeliveryZonesEditor.tsx#L135))

**[RiderDeliveriesView.tsx](../src/features/RiderDeliveriesView.tsx)**

- 10: {…}'s delivery is yours. You'll find it under Mine. ([170](../src/features/RiderDeliveriesView.tsx#L170))

### Marketing (16)

**[CampaignEditor.tsx](../src/features/marketing/CampaignEditor.tsx)**

- 11: Draft saved. It is not on your website until you publish. ([143](../src/features/marketing/CampaignEditor.tsx#L143))
- 9: Campaign created as a draft. Now add its creatives. ([149](../src/features/marketing/CampaignEditor.tsx#L149))
- 9: Take it off the website and back to draft? ([215](../src/features/marketing/CampaignEditor.tsx#L215))
- 16: End the campaign now? It leaves the website and cannot run again (you can copy it). ([216](../src/features/marketing/CampaignEditor.tsx#L216))

**[CampaignEmailCard.tsx](../src/features/marketing/CampaignEmailCard.tsx)**

- 12: {…} on the way. They go out over the next few minutes. ([22](../src/features/marketing/CampaignEmailCard.tsx#L22))

**[MediaPicker.tsx](../src/features/marketing/MediaPicker.tsx)**

- 13: A different shape: it will be cropped around its focal point, never stretched ([16](../src/features/marketing/MediaPicker.tsx#L16))
- 9: Smaller than recommended: may look soft on large screens ([17](../src/features/marketing/MediaPicker.tsx#L17))

**[PlacementsScreen.tsx](../src/features/marketing/PlacementsScreen.tsx)**

- 10: Now {…}. Dates already set keep their moment in time. ([57](../src/features/marketing/PlacementsScreen.tsx#L57))

**[StudioScreen.tsx](../src/features/marketing/StudioScreen.tsx)**

- 10: Imported into the library. Add a description before using it. ([257](../src/features/marketing/StudioScreen.tsx#L257))

**[marketing.ts](../src/services/marketing.ts)**

- 19: Use a JPG, PNG, WebP, AVIF or GIF picture, an MP4 or WebM video, or a .vtt captions file. ([281](../src/services/marketing.ts#L281))
- 9: That picture is over 30 MB. Export it smaller. ([282](../src/services/marketing.ts#L282))
- 13: Videos can be up to 50 MB. Export it at 1080p or lower. ([283](../src/services/marketing.ts#L283))
- 13: This video cannot be read. Export it as MP4 (H.264) and try again. ([305](../src/services/marketing.ts#L305))
- 11: This picture could not be prepared. Try a JPG or PNG. ([340](../src/services/marketing.ts#L340))
- 12: This is not a WebVTT captions file (it must start with WEBVTT). ([381](../src/services/marketing.ts#L381))
- 12: That picture is still over 10 MB after shrinking. Export it smaller. ([386](../src/services/marketing.ts#L386))

### Email (5)

**[TemplateEditor.tsx](../src/features/email/TemplateEditor.tsx)**

- 12: Draft discarded. The words are back to what new emails use now. ([104](../src/features/email/TemplateEditor.tsx#L104))
- 9: "{…}" is live. New emails use these words now. ([146](../src/features/email/TemplateEditor.tsx#L146))
- 11: Test sent to {…}. It can take a minute to arrive. ([158](../src/features/email/TemplateEditor.tsx#L158))

**[ThreadView.tsx](../src/features/email/ThreadView.tsx)**

- 10: Marked as spam. Mail from {…} is no longer kept. ([392](../src/features/email/ThreadView.tsx#L392))

**[businessEmail.ts](../src/utils/businessEmail.ts)**

- 33: This domain already receives mail through {…}. Adding our record would stop that mail. Use a sub-domain instead (for example mail.yourdomain.co.ke), or keep using your current mail and forward what you want here. ([36](../src/utils/businessEmail.ts#L36))

### Workers, roles, profile, audit log (16)

**[JoinCodePanel.tsx](../src/components/staff/JoinCodePanel.tsx)**

- 19: Stop this join code? Anyone using it will no longer be able to join. This action cannot be undone. ([281](../src/components/staff/JoinCodePanel.tsx#L281))

**[AuditLogView.tsx](../src/features/AuditLogView.tsx)**

- 9: Could not load the audit log. Check your connection. ([76](../src/features/AuditLogView.tsx#L76))
- 10: It comes back as it was when it was removed. ([120](../src/features/AuditLogView.tsx#L120))
- 18: These go back to what they were before: {…}. Anything changed since on the same fields is replaced. ([121](../src/features/AuditLogView.tsx#L121))

**[PermissionsView.tsx](../src/features/PermissionsView.tsx)**

- 13: The Owner and Admin roles always have every permission. They can't be changed. ([31](../src/features/PermissionsView.tsx#L31))
- 10: Ask the admin to change what your role can do. ([35](../src/features/PermissionsView.tsx#L35))
- 10: {…} can now do everything. Tap Save to keep it. ([109](../src/features/PermissionsView.tsx#L109))
- 11: {…} can no longer do anything. Tap Save to keep it. ([115](../src/features/PermissionsView.tsx#L115))
- 12: {…} can now only look, not change. Tap Save to keep it. ([122](../src/features/PermissionsView.tsx#L122))
- 12: {…} is back to the standard permissions. Tap Save to keep it. ([178](../src/features/PermissionsView.tsx#L178))

**[ProfileView.tsx](../src/features/ProfileView.tsx)**

- 10: Please enter a valid phone number (e.g. +254712345678 or 0712345678). ([81](../src/features/ProfileView.tsx#L81))

**[WorkersView.tsx](../src/features/WorkersView.tsx)**

- 10: The invitation and any sign-up made with it are deleted. ([206](../src/features/WorkersView.tsx#L206))
- 9: Fill in the first name, email and phone number. ([334](../src/features/WorkersView.tsx#L334))
- 17: Invitation sent to {…} (code {…}, works once). They will see only {…}'s orders and payments. ([366](../src/features/WorkersView.tsx#L366))
- 14: {…} added to your suppliers. Add an email later to let them sign in. ([368](../src/features/WorkersView.tsx#L368))

**[permissions.ts](../src/utils/permissions.ts)**

- 12: You do not have the required permission ({…}) to perform this action. ([671](../src/utils/permissions.ts#L671))

### Home, reminders, notifications, search, assistant (23)

**[RingingAlerts.tsx](../src/components/RingingAlerts.tsx)**

- 11: Could not accept the alert. Check your connection and try again. ([84](../src/components/RingingAlerts.tsx#L84))

**[AreaAdvisor.tsx](../src/components/assistant/AreaAdvisor.tsx)**

- 12: The advisor is not available right now. Try again in a moment. ([104](../src/components/assistant/AreaAdvisor.tsx#L104))

**[DashboardView.tsx](../src/features/DashboardView.tsx)**

- 9: {…} reminder[s] set for you today, first at {…}. ([211](../src/features/DashboardView.tsx#L211))
- 10: Give the reminder a name, for example "Open the shop". ([331](../src/features/DashboardView.tsx#L331))
- 12: {…} {…} has already passed. Pick a later time or a repeat. ([335](../src/features/DashboardView.tsx#L335))
- 16: As a {…}, you can't set this for {…} unless the name contains the word "reminder". ([353](../src/features/DashboardView.tsx#L353))
- 15: [Saved for {…}, but not / Not saved] for {…}. Check your connection and press Set reminder again. ([408](../src/features/DashboardView.tsx#L408))
- 11: The reminder was not saved. Check your connection and try again. ([426](../src/features/DashboardView.tsx#L426))
- 11: The reminder was not removed. Check your connection and try again. ([446](../src/features/DashboardView.tsx#L446))

**[notificationRepository.ts](../src/services/notifications/notificationRepository.ts)**

- 10: That change didn't save. Check your connection and try again. ([201](../src/services/notifications/notificationRepository.ts#L201))

**[notificationTemplates.ts](../src/services/notifications/notificationTemplates.ts)**

- 11: {customerName} took KSh {amount} on credit. They now owe KSh {debtBalance}. ([73](../src/services/notifications/notificationTemplates.ts#L73))

**[notificationText.ts](../src/services/notifications/notificationText.ts)**

- 11: {…} sold on credit. It was added to the customer's debt. ([52](../src/services/notifications/notificationText.ts#L52))
- 10: A sale on credit was added to the customer's debt. ([52](../src/services/notifications/notificationText.ts#L52))

**[pendingActionStore.ts](../src/stores/pendingActionStore.ts)**

- 13: The assistant can't do this yet. Please do it from its own screen. ([157](../src/stores/pendingActionStore.ts#L157), [556](../src/stores/pendingActionStore.ts#L556))
- 14: Your role ({…}) isn't allowed to {…}. Ask the admin if you need this. ([159](../src/stores/pendingActionStore.ts#L159))
- 9: Only {…} {…} in stock (sale asks for {…}). ([172](../src/stores/pendingActionStore.ts#L172))
- 9: Couldn't find the customer "{…}". Use their full name. ([210](../src/stores/pendingActionStore.ts#L210))
- 13: The items are in the cart. Take the payment to finish the sale. ([333](../src/stores/pendingActionStore.ts#L333))
- 10: Nothing to change. Say the new name, phone or email. ([363](../src/stores/pendingActionStore.ts#L363))
- 11: Nothing to change. Say the new price, cost or other detail. ([417](../src/stores/pendingActionStore.ts#L417))
- 10: Couldn't find the branch "{…}". Pick it from the list. ([464](../src/stores/pendingActionStore.ts#L464))
- 14: {…} is above your limit, so it waits for approval. Nothing has left yet. ([479](../src/stores/pendingActionStore.ts#L479))
- 14: {…} is on the way to {…}. It is off this branch's stock now. ([480](../src/stores/pendingActionStore.ts#L480))

### Business, branches, support (8)

**[BranchesModal.tsx](../src/app/BranchesModal.tsx)**

- 10: Enter the phone number with the country code, e.g. +254712345678. ([199](../src/app/BranchesModal.tsx#L199))

**[WorkspaceSwitcher.tsx](../src/components/workspace/WorkspaceSwitcher.tsx)**

- 24: You lose access to it at once. Your account and your other businesses stay as they are. Its records of your work are kept. ([91](../src/components/workspace/WorkspaceSwitcher.tsx#L91))

**[BusinessManagementView.tsx](../src/features/BusinessManagementView.tsx)**

- 10: Your plan ({…}) allows {…} branch[es]. Upgrade to add more. ([149](../src/features/BusinessManagementView.tsx#L149))
- 10: This reference was already recorded for {…}. Nothing was added. ([284](../src/features/BusinessManagementView.tsx#L284))
- 10: {…} cleared their debt and {…} went to their wallet. ([294](../src/features/BusinessManagementView.tsx#L294))
- 11: The money balance and the customer's account have been put back. ([449](../src/features/BusinessManagementView.tsx#L449))
- 10: It is now {…}'s payment: debt first, then wallet. ([461](../src/features/BusinessManagementView.tsx#L461))

**[StartCompanySheet.tsx](../src/features/business/StartCompanySheet.tsx)**

- 14: We will let you know when it is approved. Then start the company here. ([109](../src/features/business/StartCompanySheet.tsx#L109))

### Shared parts used on many screens (44)

**[QrScanner.tsx](../src/components/shared/QrScanner.tsx)**

- 11: No QR code found in that picture. Try a clearer one. ([144](../src/components/shared/QrScanner.tsx#L144))

**[UnifiedUploader.tsx](../src/components/shared/UnifiedUploader.tsx)**

- 15: The photo couldn't be taken. Try again, or upload a photo from the device instead. ([479](../src/components/shared/UnifiedUploader.tsx#L479))
- 11: File is too large ({…}MB). Max size is {…}MB. ([521](../src/components/shared/UnifiedUploader.tsx#L521))
- 15: Could not remove the background on this device. Try again, or use a smaller photo. ([774](../src/components/shared/UnifiedUploader.tsx#L774))

**[backgroundRemoval.ts](../src/services/backgroundRemoval.ts)**

- 14: The background remover stopped unexpectedly. The photo may be too large for this device. ([94](../src/services/backgroundRemoval.ts#L94))
- 12: Could not download the background remover. Check your internet and try again. ([245](../src/services/backgroundRemoval.ts#L245))
- 20: Removing the background took too long on this device, so it was stopped. Try again, or use a smaller photo. ([325](../src/services/backgroundRemoval.ts#L325))
- 23: No product was found in this photo, so nothing was cut out. Try a photo where the product stands out from the background. ([432](../src/services/backgroundRemoval.ts#L432))

**[networkService.ts](../src/services/networkService.ts)**

- 15: You're offline, so you can't {…} right now. Connect to the internet and try again. ([148](../src/services/networkService.ts#L148))

**[operations.ts](../src/services/operations.ts)**

- 10: {…} is {…}. Files can be up to 20 MB. ([392](../src/services/operations.ts#L392))
- 16: {…} can't be stored. Use a photo, PDF, Word, Excel, PowerPoint, text, CSV or zip file. ([394](../src/services/operations.ts#L394))
- 15: This file was listed before files were stored online, so there is nothing to open. ([424](../src/services/operations.ts#L424))

**[problemReportService.ts](../src/services/problemReportService.ts)**

- 11: The report couldn't be sent. Please try again in a minute. ([61](../src/services/problemReportService.ts#L61))

**[repositories.ts](../src/services/repositories.ts)**

- 10: Their phone couldn't be reached or the prompt timed out ([1655](../src/services/repositories.ts#L1655))
- 9: Another M-Pesa payment was in progress on that phone ([1658](../src/services/repositories.ts#L1658))

**[systemHealthService.ts](../src/services/systemHealthService.ts)**

- 9: No internet connection. Check your Wi-Fi or mobile data. ([152](../src/services/systemHealthService.ts#L152))

**[SupabaseUploadClient.ts](../src/services/upload/infrastructure/SupabaseUploadClient.ts)**

- 13: SVG images are not accepted. Please choose a JPG, PNG or WebP photo. ([95](../src/services/upload/infrastructure/SupabaseUploadClient.ts#L95))
- 9: The file uploaded but can't be opened. Try again. ([119](../src/services/upload/infrastructure/SupabaseUploadClient.ts#L119))
- 21: That kind of file is not accepted here. Please choose a JPG, PNG or WebP photo (or a PDF for receipts). ([131](../src/services/upload/infrastructure/SupabaseUploadClient.ts#L131))
- 18: That file is too large. Photos can be up to 10 MB and receipts up to 20 MB. ([133](../src/services/upload/infrastructure/SupabaseUploadClient.ts#L133))
- 11: Could not upload the file. Check your connection and try again. ([140](../src/services/upload/infrastructure/SupabaseUploadClient.ts#L140))

**[camera.ts](../src/utils/camera.ts)**

- 16: This device or browser can't use a camera here. Upload a photo from the device instead. ([26](../src/utils/camera.ts#L26))
- 21: Camera access is blocked. Allow the camera for this app in the browser or phone settings, or upload a photo instead. ([27](../src/utils/camera.ts#L27))
- 14: No camera was found on this device. Upload a photo from the device instead. ([28](../src/utils/camera.ts#L28))
- 23: The camera is being used by another app (for example a video call). Close it and try again, or upload a photo instead. ([29](../src/utils/camera.ts#L29))
- 14: The camera couldn't start. Try again, or upload a photo from the device instead. ([30](../src/utils/camera.ts#L30))

**[fieldErrors.ts](../src/utils/fieldErrors.ts)**

- 11: This phone number is already used by someone on your team. ([25](../src/utils/fieldErrors.ts#L25))
- 9: That employee number is already given to someone else. ([28](../src/utils/fieldErrors.ts#L28))
- 9: That invitation already exists. Send a new code instead. ([34](../src/utils/fieldErrors.ts#L34))
- 17: No connection, so nothing was saved. Your changes are still here: try again when you're back online. ([48](../src/utils/fieldErrors.ts#L48))
- 12: Something here is already in use. Check the details and try again. ([49](../src/utils/fieldErrors.ts#L49))

**[maintenance.ts](../src/utils/maintenance.ts)**

- 10: Read-only[ until {…} / for maintenance]: {…}. Nothing can be saved until it ends. ([61](../src/utils/maintenance.ts#L61))
- 15: Maintenance is on{…}. You can still work; everyone else is [locked out / read-only][ until {…}]. ([113](../src/utils/maintenance.ts#L113))
- 11: Maintenance is taking longer than planned{…}. Please check back soon. ([116](../src/utils/maintenance.ts#L116))
- 18: Maintenance is taking longer than planned{…}. You can look at everything, but nothing can be saved yet. ([119](../src/utils/maintenance.ts#L119))
- 14: Read-only[ until {…}]{…}. You can look at everything, but nothing can be saved. ([120](../src/utils/maintenance.ts#L120))
- 11: Planned maintenance {…}[ to {…}]: the app will be {…}. {…} ([129](../src/utils/maintenance.ts#L129))

**[userError.ts](../src/utils/userError.ts)**

- 9: This email already has an account. Sign in instead. ([21](../src/utils/userError.ts#L21))
- 14: Password needs 8+ characters, with a capital letter, a small letter and a number. ([22](../src/utils/userError.ts#L22))
- 10: Too many attempts. Please wait a moment and try again. ([23](../src/utils/userError.ts#L23))
- 12: We couldn't reach the server. Please check your connection and try again. ([24](../src/utils/userError.ts#L24))
- 22: Sign-ups are busy right now: too many sign-up emails went out in the last hour. Please try again in a few minutes. ([36](../src/utils/userError.ts#L36))
- 20: Too many sign-ins or sign-ups from this network in the last few minutes. Please wait 5 minutes and try again. ([38](../src/utils/userError.ts#L38))
- 11: This record is linked to other data and can't be changed. ([54](../src/utils/userError.ts#L54))

### Platform console (9)

**[PlatformConsoleView.tsx](../src/features/PlatformConsoleView.tsx)**

- 9: Suspends in 3 minutes. You can cancel until then. ([414](../src/features/PlatformConsoleView.tsx#L414))
- 9: Deletes in 3 minutes. You can cancel until then. ([437](../src/features/PlatformConsoleView.tsx#L437))
- 20: {…} paid for this module. Switch it off only if the payment was refunded or the paid time is over. ([463](../src/features/PlatformConsoleView.tsx#L463))

**[ConsoleAi.tsx](../src/features/console/ConsoleAi.tsx)**

- 10: The provider did not list its models; type the name. ([79](../src/features/console/ConsoleAi.tsx#L79))

**[ConsoleBackups.tsx](../src/features/console/ConsoleBackups.tsx)**

- 14: Restore requested. Run the restore tool on your computer (see the runbook, section 7). ([82](../src/features/console/ConsoleBackups.tsx#L82))

**[ConsolePaystack.tsx](../src/features/console/ConsolePaystack.tsx)**

- 12: Amount due set. The owner can pay it from their plan screen. ([153](../src/features/console/ConsolePaystack.tsx#L153))
- 14: On Paystack's page. Cards already saved still renew by themselves when this is off. ([397](../src/features/console/ConsolePaystack.tsx#L397))

**[ConsoleProblems.tsx](../src/features/console/ConsoleProblems.tsx)**

- 11: Telegram did not take it. See the reason on the report. ([75](../src/features/console/ConsoleProblems.tsx#L75))

**[ConsoleTeam.tsx](../src/features/console/ConsoleTeam.tsx)**

- 9: Invitation emailed. They become an admin when they accept. ([123](../src/features/console/ConsoleTeam.tsx#L123))

### Website builder and Online orders (21)

**[AdCardsEditor.tsx](../src/components/website/AdCardsEditor.tsx)**

- 17: Every card is hidden, so the website would show the built-in cards. Show at least one card. ([372](../src/components/website/AdCardsEditor.tsx#L372))

**[FooterEditor.tsx](../src/components/website/FooterEditor.tsx)**

- 12: A link needs a name and an address starting with / or https:// ([24](../src/components/website/FooterEditor.tsx#L24))

**[HeroSlidesEditor.tsx](../src/components/website/HeroSlidesEditor.tsx)**

- 17: Every slide is hidden. Show at least one, or delete them all to use the built-in slides. ([794](../src/components/website/HeroSlidesEditor.tsx#L794))

**[PageEditor.tsx](../src/components/website/PageEditor.tsx)**

- 12: Tap into the text first, select some words, then choose the formatting. ([446](../src/components/website/PageEditor.tsx#L446))
- 18: Type a website page like /delivery, a full link like https://…, a phone number or an email address. ([465](../src/components/website/PageEditor.tsx#L465))

**[ProductIdeasTab.tsx](../src/components/website/ProductIdeasTab.tsx)**

- 10: Product ideas are not available right now. Try again later. ([89](../src/components/website/ProductIdeasTab.tsx#L89))
- 11: Could not load product ideas. Check your connection and try again. ([90](../src/components/website/ProductIdeasTab.tsx#L90))
- 12: Could not update "{…}". Only owners and admins can change product ideas. ([111](../src/components/website/ProductIdeasTab.tsx#L111))
- 10: Give the product a name of 3 to 80 characters. ([135](../src/components/website/ProductIdeasTab.tsx#L135))
- 13: Could not add the product. Only owners and admins can add product ideas. ([150](../src/components/website/ProductIdeasTab.tsx#L150))
- 10: "{…}" is on the website for customers to vote on. ([154](../src/components/website/ProductIdeasTab.tsx#L154))
- 9: "{…}" now links to the product in the shop. ([292](../src/components/website/ProductIdeasTab.tsx#L292))

**[WebAddressCard.tsx](../src/components/website/WebAddressCard.tsx)**

- 16: Home address changed. Other addresses now forward there, and search engines are given the new one. ([252](../src/components/website/WebAddressCard.tsx#L252))

**[pageImages.ts](../src/components/website/pageImages.ts)**

- 10: That photo is too large. Choose one under 8 MB. ([32](../src/components/website/pageImages.ts#L32))
- 17: The photo was saved but its address is not secure (https), so the website cannot show it. ([41](../src/components/website/pageImages.ts#L41))

**[OnlineStoreView.tsx](../src/features/OnlineStoreView.tsx)**

- 15: The "was" price for {…} must be higher than its price ({…}). It was cleared. ([753](../src/features/OnlineStoreView.tsx#L753))

**[PublishingScreen.tsx](../src/features/website/PublishingScreen.tsx)**

- 11: Set the website name first, so the preview has an address. ([172](../src/features/website/PublishingScreen.tsx#L172))

**[WebsiteView.tsx](../src/features/website/WebsiteView.tsx)**

- 11: Published as version {…}. Visitors see it within about 5 minutes. ([90](../src/features/website/WebsiteView.tsx#L90))
- 10: Draft thrown away. The editor shows the live website again. ([96](../src/features/website/WebsiteView.tsx#L96))

**[ui.tsx](../src/features/website/ui.tsx)**

- 12: {…} saved to the draft. Publish to show it on the website. ([126](../src/features/website/ui.tsx#L126))

**[useWebsiteDraft.ts](../src/features/website/useWebsiteDraft.ts)**

- 11: Could not open the website. Check your connection and try again. ([77](../src/features/website/useWebsiteDraft.ts#L77))

### Customer shop website (59)

**[Assistant.tsx](../website/src/Assistant.tsx)**

- 11: Hi! Ask me about our products, prices, delivery or your order. ([33](../website/src/Assistant.tsx#L33))
- 12: Sorry, I can't answer right now. Please try again, or contact us. ([66](../website/src/Assistant.tsx#L66))

**[GoogleOneTap.tsx](../website/src/GoogleOneTap.tsx)**

- 11: Google sign-in isn't available right now. Please use your email instead. ([138](../website/src/GoogleOneTap.tsx#L138), [172](../website/src/GoogleOneTap.tsx#L172))

**[Layout.tsx](../website/src/Layout.tsx)**

- 18: Now at {…}. {…} [item isn't / items aren't] sold here. They stay in your cart in case you switch back. ([781](../website/src/Layout.tsx#L781))

**[adCards.ts](../website/src/adCards.ts)**

- 12: {…} has a picture that isn't stored securely (https). Upload it again. ([109](../website/src/adCards.ts#L109))
- 18: {…}: the link must be a page on the site (starting with /) or an address starting with https://. ([111](../website/src/adCards.ts#L111))

**[api.ts](../website/src/api.ts)**

- 13: That didn't work. Please try again, or contact us if it keeps happening. ([378](../website/src/api.ts#L378))
- 18: Online ordering is paused for a short maintenance. Please try again a little later. Your cart is kept. ([383](../website/src/api.ts#L383))
- 13: You seem to be offline. Please check your internet connection and try again. ([388](../website/src/api.ts#L388))
- 13: We couldn't reach our server. Please check your internet connection and try again. ([391](../website/src/api.ts#L391))
- 14: Our server took too long to answer. Please wait a moment and try again. ([394](../website/src/api.ts#L394))
- 12: Your sign-in has expired. Please sign out, sign in again and retry. ([397](../website/src/api.ts#L397))
- 12: This part of the website is being updated. Please try again later. ([400](../website/src/api.ts#L400))
- 15: Too many tries in a short time. Please wait a few minutes and try again. ([403](../website/src/api.ts#L403))
- 16: An account with this email already exists. Please sign in instead, or use "Forgot your password?". ([415](../website/src/api.ts#L415))
- 19: Please confirm your email first. Open the link we emailed you (check the spam folder too), then sign in. ([418](../website/src/api.ts#L418))
- 16: That email or password is not right. Check for typing mistakes, or use "Forgot your password?". ([421](../website/src/api.ts#L421))
- 12: That email address doesn't look right. Please check it, for example jane@gmail.com. ([424](../website/src/api.ts#L424))
- 14: That password is too weak. Use at least 8 characters with letters and numbers. ([427](../website/src/api.ts#L427))
- 10: Your new password must be different from your old one. ([429](../website/src/api.ts#L429))
- 17: We've sent too many emails in the last hour. Please wait a little while and try again. ([431](../website/src/api.ts#L431))
- 16: We've sent too many codes to this number. Please wait a few minutes and try again. ([434](../website/src/api.ts#L434))
- 15: New accounts are switched off at the moment. Please call or message us to order. ([437](../website/src/api.ts#L437))
- 13: That code is not right, or it has expired. Request a new one. ([440](../website/src/api.ts#L440))
- 10: That link has expired. Please ask for a new one. ([440](../website/src/api.ts#L440))
- 11: Email sign-in is switched off at the moment. Please contact us. ([442](../website/src/api.ts#L442))
- 13: We couldn't send a text message right now. Please use your email instead. ([443](../website/src/api.ts#L443))
- 17: We couldn't send the confirmation email. Please check the address, or try again in a few minutes. ([445](../website/src/api.ts#L445))
- 9: We couldn't send the reset link. Please try again. ([452](../website/src/api.ts#L452))
- 9: We couldn't save your new password. Please try again. ([453](../website/src/api.ts#L453))
- 9: We couldn't send the code. Please try again shortly. ([454](../website/src/api.ts#L454))
- 14: Guest checkout is not available right now. Please sign in or create an account. ([521](../website/src/api.ts#L521))
- 14: Your details are saved for this order, but we couldn't create the account: {…} ([525](../website/src/api.ts#L525))

**[customerProfile.ts](../website/src/customerProfile.ts)**

- 10: Please enter a valid phone number, like 0712 345 678. ([27](../website/src/customerProfile.ts#L27))

**[AuthForms.tsx](../website/src/pages/AuthForms.tsx)**

- 10: Sign in to finish your order. Your cart is saved. ([254](../website/src/pages/AuthForms.tsx#L254))
- 11: That sign-in didn't finish. Please try again, or use your email. ([282](../website/src/pages/AuthForms.tsx#L282))
- 13: Your account was created, but we couldn't open it. Please refresh the page. ([513](../website/src/pages/AuthForms.tsx#L513))

**[CartPage.tsx](../website/src/pages/CartPage.tsx)**

- 11: Please add a phone number so the rider can reach you. ([385](../website/src/pages/CartPage.tsx#L385))

**[ContactPage.tsx](../website/src/pages/ContactPage.tsx)**

- 11: We couldn't send your message. Please try again or call us. ([64](../website/src/pages/ContactPage.tsx#L64))

**[FeedbackPage.tsx](../website/src/pages/FeedbackPage.tsx)**

- 12: We couldn't send your message. Please try again, or call us instead. ([59](../website/src/pages/FeedbackPage.tsx#L59))

**[IdeasPage.tsx](../website/src/pages/IdeasPage.tsx)**

- 12: Please name the product you would like, in at least 3 letters. ([39](../website/src/pages/IdeasPage.tsx#L39))
- 10: Thanks! We'll check "{…}", then others can vote for it. ([45](../website/src/pages/IdeasPage.tsx#L45))
- 11: Sign in to vote. Each customer gets one vote per idea. ([118](../website/src/pages/IdeasPage.tsx#L118), [177](../website/src/pages/IdeasPage.tsx#L177))
- 9: We couldn't load the ideas. Please refresh the page. ([199](../website/src/pages/IdeasPage.tsx#L199))

**[OrdersTab.tsx](../website/src/pages/OrdersTab.tsx)**

- 18: The {…} payment wasn't completed (cancelled, wrong PIN, not enough money or no answer). You can try again. ([97](../website/src/pages/OrdersTab.tsx#L97))
- 13: The payment didn't go through. You can try again[, or pay with {…}]. ([133](../website/src/pages/OrdersTab.tsx#L133))
- 21: We haven't had confirmation from Paystack yet. If you paid, please refresh this page in a few minutes before paying again. ([141](../website/src/pages/OrdersTab.tsx#L141))
- 10: Enter a phone number that can get a payment prompt. ([163](../website/src/pages/OrdersTab.tsx#L163))
- 9: We couldn't start the {…} payment. Please try again. ([173](../website/src/pages/OrdersTab.tsx#L173))
- 9: We couldn't open the payment page. Please try again. ([187](../website/src/pages/OrdersTab.tsx#L187))
- 14: This is [a {…} / an unknown] number, and this shop can't send it a payment prompt. ([256](../website/src/pages/OrdersTab.tsx#L256))
- 16: This shop isn't taking {…} online right now, so this number can't get a payment prompt. ([257](../website/src/pages/OrdersTab.tsx#L257))

**[RewardsTab.tsx](../website/src/pages/RewardsTab.tsx)**

- 10: Your points were used to pay off what you owe. ([48](../website/src/pages/RewardsTab.tsx#L48))

**[SchedulesTab.tsx](../website/src/pages/SchedulesTab.tsx)**

- 9: Please enter an amount for at least one day. ([63](../website/src/pages/SchedulesTab.tsx#L63))

**[shopPause.ts](../website/src/shopPause.ts)**

- 14: Online ordering is paused[ until {…}] while we do maintenance. You can still browse. ([44](../website/src/shopPause.ts#L44))
- 9: Online ordering will pause {…} to {…} for maintenance. ([47](../website/src/shopPause.ts#L47))

**[store.ts](../website/src/store.ts)**

- 12: We couldn't open your account. Please refresh the page and try again. ([156](../website/src/store.ts#L156))
- 18: This login can't be used on this website. Please sign in with your email, or create an account. ([177](../website/src/store.ts#L177))

**[stores.ts](../website/src/stores.ts)**

- 11: That branch isn't taking online orders right now. Please pick another. ([21](../website/src/stores.ts#L21))

### Denso public site (home, plans, shops list) (8)

**[index.ts](../website/worker/index.ts)**

- 10: The list of shops could not be loaded just now. ([138](../website/worker/index.ts#L138))
- 14: The plans could not be loaded just now. Please try again in a moment. ([157](../website/worker/index.ts#L157))
- 14: The shop could not be reached just now. Please try again in a moment. ([225](../website/worker/index.ts#L225), [256](../website/worker/index.ts#L256))

**[planCards.ts](../website/worker/planCards.ts)**

- 9: A daily and monthly stock report for the owner. ([17](../website/worker/planCards.ts#L17))
- 10: Give orders to riders and track what each is owed. ([19](../website/worker/planCards.ts#L19))
- 10: Your own website with your products, prices and online orders. ([25](../website/worker/planCards.ts#L25))
- 9: The books screen: ledgers, profit and loss, balance sheet. ([26](../website/worker/planCards.ts#L26))
- 10: Ask questions about your sales and stock in plain words. ([27](../website/worker/planCards.ts#L27))

## Part 3. Help, guide and legal pages (130)

### Website builder and Online orders (7)

**[onlineStoreStarterGuides.ts](../src/features/onlineStoreStarterGuides.ts)**

- 9: From choosing products to paying, in a few steps. ([15](../src/features/onlineStoreStarterGuides.ts#L15))
- 86: ## Choose what you want Browse the shop or search by name. Pick how many you want and add it to your cart. ## Check your cart Open the cart to change amounts or remove items. The total is shown before you pay. ## Delivery or pickup Choose delivery and give your location, or choose to collect from our shop. ## Pay Pay with your phone: a prompt arrives, and you enter your PIN to confirm. We message you once the order is on its way or ready to collect. ([16](../src/features/onlineStoreStarterGuides.ts#L16))
- 9: What to look at when your order reaches you. ([32](../src/features/onlineStoreStarterGuides.ts#L32))
- 52: ## Before the rider leaves - Count the items against your order. - Look for damaged, open or leaking packs. - Check the dates on anything that has one. ## If something is wrong Tell us as soon as you can, with your order number and a photo if possible. We will replace it or refund you. ([33](../src/features/onlineStoreStarterGuides.ts#L33))
- 13: Set it up once and we prepare it on the days you choose. ([45](../src/features/onlineStoreStarterGuides.ts#L45))
- 57: ## Set it up Sign in, open your account and choose Regular orders. Pick the products, how many, and the days you want them. ## Changing it You can change the amounts or the days, or pause it, from your account at any time. ## Paying Each order is prepared on its day and you pay for it as usual. ([46](../src/features/onlineStoreStarterGuides.ts#L46))
- 51: ## Follow the pack Most packs say how to store them. Follow that first. ## Keep it cool and dry Unless the pack says otherwise, keep products away from direct sun, heat and damp. ## Check the date Use the oldest first. Don't use anything past its date, or that looks or smells wrong. ([60](../src/features/onlineStoreStarterGuides.ts#L60))

### Customer shop website (123)

**[infoPages.ts](../website/src/infoPages.ts)**

- 12: Who we are, how we work and what we promise every customer. ([34](../website/src/infoPages.ts#L34))
- 11: Answers to common questions about ordering, paying, delivery and your account. ([35](../website/src/infoPages.ts#L35))
- 12: Where we deliver, what it costs, and how to collect your order. ([36](../website/src/infoPages.ts#L36))
- 9: How payment works on our website, step by step. ([37](../website/src/infoPages.ts#L37))
- 14: What to do if something is wrong with your order, and how refunds work. ([38](../website/src/infoPages.ts#L38))
- 13: The terms that apply when you use our website and place an order. ([39](../website/src/infoPages.ts#L39))
- 11: What personal information we collect, why, and the choices you have. ([40](../website/src/infoPages.ts#L40))
- 9: What this website saves on your device and why. ([41](../website/src/infoPages.ts#L41))
- 22: Reward points are paused at the moment, so orders don't earn or use points. Points you already have stay in your account. ([55](../website/src/infoPages.ts#L55))
- 18: You earn \*\*{…} points for every {…} 1\*\* you pay for products. Delivery fees do not earn points. ([63](../website/src/infoPages.ts#L63))
- 19: Bought on credit? Points come when you pay: \*\*1 point for every {…} 1\*\* of debt you pay off. ([64](../website/src/infoPages.ts#L64))
- 21: Your tier goes up as your points grow: \*\*Silver\*\* from 20,000 points and \*\*Gold\*\* from 60,000. Your tier never goes down. ([65](../website/src/infoPages.ts#L65))
- 19: What points take off: \*\*Bronze {…} points\*\*, \*\*Silver {…} points\*\* and \*\*Gold {…} points\*\* each equal {…} 1 off. ([66](../website/src/infoPages.ts#L66))
- 40: You can use points once you have at least \*\*{…} points\*\*, to take money off an order or to pay off what you owe us. Points are a discount only. They can't be exchanged for cash, M-Pesa or wallet money. ([67](../website/src/infoPages.ts#L67))
- 17: We are not delivering at the moment. You can still order online and pick up from us. ([73](../website/src/infoPages.ts#L73))
- 19: We deliver to the areas below. Choose your area at checkout and the fee is added to your total. ([76](../website/src/infoPages.ts#L76))
- 19: If your area is not listed, [message us](/contact) and we will let you know if we can reach you. ([78](../website/src/infoPages.ts#L78))
- 11: Delivery costs \*\*{…}\*\* per order, shown at checkout before you pay. ([82](../website/src/infoPages.ts#L82))
- 15: Delivery is currently \*\*free\*\*. Any fee will always be shown at checkout before you pay. ([83](../website/src/infoPages.ts#L83))
- 18: Choose \*\*Pickup\*\* at checkout and collect your order from us. We will message you when it is ready. ([91](../website/src/infoPages.ts#L91))
- 15: {…} brings what you need to homes and businesses, with ordering that takes a minute. ([117](../website/src/infoPages.ts#L117))
- 14: - The shop shows our live stock, so you can only order what we have. ([119](../website/src/infoPages.ts#L119))
- 17: - The price you see is the price you pay. Any delivery fee is shown before you pay. ([120](../website/src/infoPages.ts#L120))
- 11: - You order online, pay [with {…} / online], and [choose delivery or pickup / pick up from us]. ([121](../website/src/infoPages.ts#L121))
- 10: - Our staff read every message and every piece of feedback. ([122](../website/src/infoPages.ts#L122))
- 10: 2. Pay with {…} when the prompt reaches your phone. ([125](../website/src/infoPages.ts#L125))
- 10: We deliver to you, or you pick up from us. ([126](../website/src/infoPages.ts#L126))
- 19: Want the same order every week? Set up [regular orders](/account/schedules) and we will prepare it on your chosen days. ([127](../website/src/infoPages.ts#L127))
- 31: Add products to your cart from the [shop](/shop), open your [cart](/cart), choose delivery or pickup, and select \*\*Place order\*\*. You need a free account so we can send your order updates. ([136](../website/src/infoPages.ts#L136))
- 25: Yes. Your account keeps your orders, regular orders, messages and reward points in one place. [Create one or sign in](/account) with your email or Google. ([138](../website/src/infoPages.ts#L138))
- 32: With {…}, or by card where offered. After you place your order, we send a payment prompt to your phone. Enter your PIN and the order is confirmed. [Read more about payments](/payments). ([141](../website/src/infoPages.ts#L141))
- 17: By card where offered, on the payment screen after you place your order. [Read more about payments](/payments). ([142](../website/src/infoPages.ts#L142))
- 42: Check that your phone is on and unlocked, then open the order in [My orders](/account/orders) and pay again. If \*\*Pay with a link\*\* shows there, you can use that instead. The number to pay from can be different from your account phone. ([146](../website/src/infoPages.ts#L146))
- 30: Open [My orders](/account/orders). Each order shows its status: waiting for payment, paid, being prepared, on the way or ready for pickup, and completed. We also message you as it changes. ([154](../website/src/infoPages.ts#L154))
- 32: You can cancel an order yourself while it is still waiting for payment. Once it is paid, please [message us](/account/messages) and we will help. Unpaid orders are cancelled automatically after 48 hours. ([156](../website/src/infoPages.ts#L156))
- 10: ## Something was wrong with my order. What do I do? ([157](../website/src/infoPages.ts#L157))
- 18: Tell us as soon as you can. See our [returns and refunds policy](/returns) for what we do. {…} ([158](../website/src/infoPages.ts#L158))
- 25: Yes. Set up a [regular order](/account/schedules): choose the products and the days. We prepare it on those days and send you a message to pay. ([160](../website/src/infoPages.ts#L160))
- 15: Yes. Prices on the website come straight from our shop system, and stock updates live. ([165](../website/src/infoPages.ts#L165))
- 10: ## How do I change my phone number or delivery location? ([166](../website/src/infoPages.ts#L166))
- 19: Go to [My account > Profile](/account/profile) and save your new details. Checkout can also save a new location for you. ([167](../website/src/infoPages.ts#L167))
- 44: We start preparing your order as soon as payment is confirmed. A rider brings it to the location you give at checkout, so please include your estate, street, house number or a landmark. Add a note if the rider should call when they arrive. ([175](../website/src/infoPages.ts#L175))
- 21: We will message you when your order is on the way. You can follow its status any time in [My orders](/account/orders). ([176](../website/src/infoPages.ts#L176))
- 25: Set up a [regular order](/account/schedules) to have the same products prepared on chosen days each week. We message you each time so you can pay. ([180](../website/src/infoPages.ts#L180))
- 19: We take payment with \*\*M-Pesa\*\*. You never share your PIN with us: you type it on your own phone. ([188](../website/src/infoPages.ts#L188))
- 11: You pay on the payment screen, after you place your order. ([189](../website/src/infoPages.ts#L189))
- 14: 2. Check the M-Pesa number on the payment screen and select \*\*Pay with M-Pesa\*\*. ([194](../website/src/infoPages.ts#L194))
- 11: 3. A payment prompt appears on your phone with the amount. ([195](../website/src/infoPages.ts#L195))
- 15: 4. Enter your M-Pesa PIN. The order page updates by itself once payment is confirmed. ([196](../website/src/infoPages.ts#L196))
- 14: 5. You receive an M-Pesa message, and the order shows that it is paid. ([197](../website/src/infoPages.ts#L197))
- 43: When Airtel Money is available, the payment screen offers \*\*Airtel Money\*\*. Choose it, check your Airtel number, and select \*\*Pay with Airtel Money\*\*. A prompt from Airtel appears on your phone; enter your Airtel Money PIN and the order page updates by itself. ([203](../website/src/infoPages.ts#L203))
- 37: When card payment is available, the payment screen offers \*\*Card (Visa, Mastercard)\*\*. You go to Paystack's secure page to enter your card, then come straight back to your order. We never see or keep your card number. ([207](../website/src/infoPages.ts#L207))
- 14: - Totals are rounded \*\*down\*\* to whole shillings, because mobile money does not accept cents. ([209](../website/src/infoPages.ts#L209))
- 23: - An order is only marked paid when the payment is confirmed to us. Nobody can mark it paid by hand on the website. ([210](../website/src/infoPages.ts#L210))
- 20: - If you pay twice by mistake, or pay the wrong amount, our staff see a warning and will contact you. ([211](../website/src/infoPages.ts#L211))
- 10: - Orders that stay unpaid for 48 hours are cancelled automatically. ([212](../website/src/infoPages.ts#L212))
- 21: If money left your phone but the order still shows \*\*Waiting for payment\*\* after a few minutes, don't pay again. {…} ([216](../website/src/infoPages.ts#L216))
- 27: We sell fresh, perishable food, so we can't take back products that are fine but no longer wanted. If something is wrong, we will put it right. ([221](../website/src/infoPages.ts#L221))
- 9: - You received the wrong product or the wrong amount. ([224](../website/src/infoPages.ts#L224))
- 11: - A product was spoiled, leaking or damaged when you received it. ([225](../website/src/infoPages.ts#L225))
- 22: 1. Contact us \*\*within 24 hours\*\* of receiving your order. The sooner you tell us, the sooner we can put it right. ([228](../website/src/infoPages.ts#L228))
- 14: 2. Give your order number and tell us what went wrong. A photo helps. ([229](../website/src/infoPages.ts#L229))
- 14: 3. Keep the product until we reply, in case we need to collect it. ([230](../website/src/infoPages.ts#L230))
- 44: Depending on what you prefer, we will replace the product with your next delivery or pickup, or refund the amount to the M-Pesa number that paid for the order. Refunds are made by our staff, usually within 3 working days of agreeing the refund. ([233](../website/src/infoPages.ts#L233))
- 33: You can cancel an order yourself while it is waiting for payment. After payment, [message us](/account/messages) as soon as possible. If we have not started preparing it, we will cancel and refund it. ([235](../website/src/infoPages.ts#L235))
- 12: This policy does not affect your rights under Kenyan consumer protection law. ([237](../website/src/infoPages.ts#L237))
- 36: These terms apply when you use the {…} website and place an order with us. By creating an account or placing an order you agree to them. Please also read our [privacy policy](/privacy) and [returns policy](/returns). ([242](../website/src/infoPages.ts#L242))
- 9: This website is run by {…}[, {…}], Kenya. {…} ([244](../website/src/infoPages.ts#L244))
- 13: - You must give your real full name and a phone number you use. ([246](../website/src/infoPages.ts#L246))
- 13: - Keep your password private. You are responsible for orders placed through your account. ([247](../website/src/infoPages.ts#L247))
- 20: - We may suspend an account that is used for fraud, abuse of staff or other customers, or repeated unpaid orders. ([248](../website/src/infoPages.ts#L248))
- 22: - Prices are in {…} and include any taxes that apply. The price charged is the one shown when you place the order. ([250](../website/src/infoPages.ts#L250))
- 10: - Photos are for illustration and products may look slightly different. ([251](../website/src/infoPages.ts#L251))
- 29: - Stock is shown live, but an item can sell out between your order and its preparation. If that happens we will tell you and refund or replace that item. ([252](../website/src/infoPages.ts#L252))
- 16: - An order is confirmed only when your payment is confirmed to us. See [how payment works](/payments). ([254](../website/src/infoPages.ts#L254))
- 17: - Delivery is available in the areas and at the fees shown at checkout. See [delivery and pickup](/delivery). ([259](../website/src/infoPages.ts#L259))
- 31: - Please make sure someone can receive the order at the location you give. If a rider cannot reach you after trying to contact you, we will keep your order for pickup. ([260](../website/src/infoPages.ts#L260))
- 11: - Fresh products should be refrigerated as soon as you receive them. ([261](../website/src/infoPages.ts#L261))
- 45: A regular order creates a new order on each chosen day and asks you to pay for it. You can pause, change or delete a regular order at any time in [your account](/account/schedules). Unpaid regular orders are cancelled after 48 hours like any other order. ([263](../website/src/infoPages.ts#L263))
- 23: - We may change how points are earned or valued in future, with notice on this website. Points already earned stay in your account. ([266](../website/src/infoPages.ts#L266))
- 13: Our [returns and refunds policy](/returns) explains what to do if something is wrong. ([268](../website/src/infoPages.ts#L268))
- 39: The website assistant answers questions about our products and orders. Stock and price answers come from our live system, but general advice from the assistant is for information only. Do not share passwords or your M-Pesa PIN with it. ([271](../website/src/infoPages.ts#L271))
- 19: We may offer an assistant on the website to answer product questions. Its general advice is for information only. ([272](../website/src/infoPages.ts#L272))
- 28: Please do not misuse the website, for example by trying to get into other accounts, sending spam through messages or feedback, or interfering with how the site works. ([274](../website/src/infoPages.ts#L274))
- 34: We take care to keep the website accurate and available, but we cannot promise it will always be free of errors or interruptions. Nothing in these terms limits rights you have under Kenyan law. ([276](../website/src/infoPages.ts#L276))
- 18: We may update these terms. The version on this page applies to orders placed after it is published. ([278](../website/src/infoPages.ts#L278))
- 9: These terms are governed by the laws of Kenya. ([280](../website/src/infoPages.ts#L280))
- 29: {…} respects your privacy and handles personal data in line with the Kenya Data Protection Act, 2019. This policy explains what we collect, why, and the choices you have. ([285](../website/src/infoPages.ts#L285))
- 10: - \*\*Account details:\*\* your full name, phone number and email address. ([287](../website/src/infoPages.ts#L287))
- 12: - \*\*Delivery details:\*\* your delivery area, estate or street, building, landmark and instructions. ([288](../website/src/infoPages.ts#L288))
- 14: - \*\*Orders:\*\* what you ordered, when, how much you paid and your M-Pesa receipt number. ([289](../website/src/infoPages.ts#L289))
- 9: - \*\*Messages and feedback\*\* you send us through the website. ([290](../website/src/infoPages.ts#L290))
- 9: - \*\*Assistant questions:\*\* what you type into the website assistant. ([291](../website/src/infoPages.ts#L291))
- 9: - To prepare, deliver and take payment for your orders. ([294](../website/src/infoPages.ts#L294))
- 10: - To send you updates about your orders and regular orders. ([295](../website/src/infoPages.ts#L295))
- 11: - To keep accurate business and tax records, as the law requires. ([298](../website/src/infoPages.ts#L298))
- 16: - To send you offers, only if you agree. You can change this any time under [Profile](/account/profile). ([299](../website/src/infoPages.ts#L299))
- 12: We never sell your data. We share only what is needed with: ([301](../website/src/infoPages.ts#L301))
- 12: - \*\*Payment companies\*\* (Safaricom for M-Pesa, Airtel, and Paystack), to take your payment. ([302](../website/src/infoPages.ts#L302))
- 15: - \*\*Our riders\*\*, who see your name, phone number and delivery location for orders they deliver. ([303](../website/src/infoPages.ts#L303))
- 22: - \*\*Our hosting providers\*\*, which store our data and run sign-in and this website securely. The data is stored in the European Union. ([304](../website/src/infoPages.ts#L304))
- 10: - \*\*Google\*\*, only if you choose to sign in with Google. ([305](../website/src/infoPages.ts#L305))
- 26: - \*\*An AI language service\*\*, which receives the text you type into the assistant to write general answers. It never receives your account, order or payment details. ([306](../website/src/infoPages.ts#L306))
- 12: - \*\*The Kenya Revenue Authority\*\* and other authorities, where the law requires it. ([307](../website/src/infoPages.ts#L307))
- 43: We keep order, payment and business records for at least seven years, as Kenyan tax and company law require. Account and delivery details are kept while your account is open. Messages to us are deleted after two years, and notifications after one year. ([309](../website/src/infoPages.ts#L309))
- 75: You can ask to see the data we hold about you, correct it, or have it erased. You can correct most details yourself under [Profile](/account/profile). When we erase your data, we remove your name, phone number, email, delivery details, website account and messages. Records of your past purchases are kept, because the law requires us to keep them for at least seven years. For anything else, contact us and we will reply within 7 days. ([311](../website/src/infoPages.ts#L311))
- 21: If you are unhappy with how we handle your data you may complain to the Office of the Data Protection Commissioner. ([313](../website/src/infoPages.ts#L313))
- 29: Your password is handled by our sign-in provider and we never see it. Only staff who need your details can see them. We never ask for your M-Pesa PIN. ([315](../website/src/infoPages.ts#L315))
- 12: See [cookies and storage](/cookies) for what this website saves on your device. ([317](../website/src/infoPages.ts#L317))
- 11: We will post any changes to this policy on this page. ([319](../website/src/infoPages.ts#L319))
- 38: This website does not use advertising cookies. It saves a few things on your device so the shop works for you, and, only if you allow it, statistics cookies that show the shop how visitors use the website. ([324](../website/src/infoPages.ts#L324))
- 11: - \*\*Your cart\*\*, so it is still there when you come back. ([326](../website/src/infoPages.ts#L326))
- 13: - \*\*Saved items and recently viewed products\*\*, shown only to you on this device. ([327](../website/src/infoPages.ts#L327))
- 11: - \*\*Your sign-in\*\*, so you stay signed in. Signing out removes it. ([328](../website/src/infoPages.ts#L328))
- 11: - \*\*Your cookie choice\*\* (kk\_consent, 6 months), so we don't ask again. ([329](../website/src/infoPages.ts#L329))
- 34: These are needed for the site to work, so they don't need consent. You can clear them any time in your browser settings; you will then be signed out and your cart will empty. ([330](../website/src/infoPages.ts#L330))
- 20: - \*\*kk\_vid\*\* (13 months): a random number for this browser, so a second visit is known to be the same visitor. ([332](../website/src/infoPages.ts#L332))
- 9: - \*\*kk\_sid\*\* (30 minutes): a random number for this visit. ([333](../website/src/infoPages.ts#L333))
- 85: With them we keep which pages of this website you opened and when, and where the visit came from (a search engine, social media, another website or typed in). We keep no name, phone number, IP address or device details with them; if you are signed in, the visit is linked to your account here. The shop uses this to see how many people visit, how many come back and which pages help. It is kept 13 months and never sold or used for adverts. ([334](../website/src/infoPages.ts#L334))
- 20: Choose "Needed only" in the box on this page to stop them; the numbers already set are removed straight away. ([335](../website/src/infoPages.ts#L335))
- 41: Our fonts are loaded from Google Fonts and some photos from Unsplash. Your browser connects to those services to fetch them, which shares your IP address with them, as with any website. They do not receive your account or order details. ([337](../website/src/infoPages.ts#L337))

**[legalPages.ts](../website/src/legalPages.ts)**

- 10: How the Denso apps collect, use and protect personal data. ([17](../website/src/legalPages.ts#L17))
- 33: \<div class="legal"> {…} \<article class="doc"> \<nav class="pills" aria-label="Legal">{…}\</nav> \<h1>{…}\</h1> [\<p class="version">{…}\</p>] {…} \<p class="owner">Dennis Kimanthi Gitonga, trading as Codensons, Kenya. {…}, +254 743 952 173.\</p> \</article> \</div> ([227](../website/src/legalPages.ts#L227))

## Part 4. Ready-made messages to customers and suppliers (16)

### Suppliers, buying, supplier portal (3)

**[SupplierAccessSheet.tsx](../src/components/buying/SupplierAccessSheet.tsx)**

- 26: {…} invites you to see your orders and payments in the Denso app. Open the app, tap Join and enter the code {…}. It works once. ([48](../src/components/buying/SupplierAccessSheet.tsx#L48))

**[buying.ts](../src/services/buying.ts)**

- 9: Hello[ {…}], {…} would like your prices for ({…}): ([332](../src/services/buying.ts#L332))
- 16: Please reply with your price per unit for each, and when you can deliver. Thank you. ([335](../src/services/buying.ts#L335))

### Customers, promotions, invoices, regular orders, messages (11)

**[BulkMessageComposer.tsx](../src/components/messaging/BulkMessageComposer.tsx)**

- 24: Hello {first\_name}, this is a friendly reminder from {store\_name} that your balance is {debt}. You can pay by M-Pesa using account {account\_no}. Thank you! ([43](../src/components/messaging/BulkMessageComposer.tsx#L43))
- 17: Hi {first\_name}, you have {points} points at {store\_name}, worth {points\_value} off your next purchase. See you soon! ([48](../src/components/messaging/BulkMessageComposer.tsx#L48))
- 22: Hi {first\_name}, we have not seen you at {store\_name} since {last\_purchase}. Pass by this week, we would love to serve you again! ([53](../src/components/messaging/BulkMessageComposer.tsx#L53))

**[RegularOrderSheets.tsx](../src/components/regular/RegularOrderSheets.tsx)**

- 18: Hello {…}, sorry, we can't deliver your {…} {…}. We'll be back on the next day as usual. ([300](../src/components/regular/RegularOrderSheets.tsx#L300))

**[messageTemplates.ts](../src/features/customers/sheets/messageTemplates.ts)**

- 13: This is a friendly statement regarding your outstanding balance of \*{…}\* at {…}. ([29](../src/features/customers/sheets/messageTemplates.ts#L29))
- 10: Please settle this balance at your earliest convenience. Thank you! ([33](../src/features/customers/sheets/messageTemplates.ts#L33))
- 20: Hi {…}, this is a reminder that your balance at {…} is {…}. Please pay when you can. Thank you! ([44](../src/features/customers/sheets/messageTemplates.ts#L44))
- 11: Hi {…}, thank you for shopping at {…}. We appreciate you! ([47](../src/features/customers/sheets/messageTemplates.ts#L47))
- 9: Hi {…}, you have {…} loyalty points at {…}. ([48](../src/features/customers/sheets/messageTemplates.ts#L48))
- 9: Hi {…}, your wallet balance at {…} is {…}. ([49](../src/features/customers/sheets/messageTemplates.ts#L49))

**[promotions.ts](../src/services/promotions.ts)**

- 15: Shop at {…} and give my code {…} at the counter: you get {…}{…}. ([299](../src/services/promotions.ts#L299))

### Workers, roles, profile, audit log (1)

**[JoinCodePanel.tsx](../src/components/staff/JoinCodePanel.tsx)**

- 20: Join {…}: open the app, tap Join and scan this picture or type {…}. The code works for one person. ([147](../src/components/staff/JoinCodePanel.tsx#L147))

### Customer shop website (1)

**[ReferralPanel.tsx](../website/src/pages/ReferralPanel.tsx)**

- 15: Shop at {…} and give my code {…} at the counter: you get {…}{…}. ([21](../website/src/pages/ReferralPanel.tsx#L21))

## Part 5. Messages that come from the server (651)

### From the database (515)

Some are pieces that are joined with a name or an amount. Each is named by its database function.

- 10: Entry for {…} {…} does not balance (off by {…}) ([acc\_apply](../supabase/migrations/20261120001_schema.sql#L342))
- 11: The app posts to this account, so it cannot be removed. ([acc\_delete\_account](../supabase/migrations/20261120001_schema.sql#L554))
- 13: This entry comes from a sale, expense or payment. Remove that record instead. ([acc\_delete\_entry](../supabase/migrations/20261120001_schema.sql#L580))
- 10: This entry is in a locked period. Reverse it instead. ([acc\_delete\_entry](../supabase/migrations/20261120001_schema.sql#L584))
- 9: Card payments not yet paid out to the bank ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L127))
- 18: Money Paystack collected for us and has not sent to the bank or M-Pesa yet, after its fees ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L128))
- 12: Stock sent to another branch and not yet received there, at cost ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L131))
- 9: VAT paid on supplier bills, claimed back from KRA ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L132))
- 9: Value used up on fixed assets (shown as minus) ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L134))
- 11: Goods that arrived before the supplier's bill, at the order price ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L136))
- 10: Walk-in payments received before a sale or customer is known ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L138))
- 9: VAT charged on sales, less VAT paid to KRA ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L139))
- 17: Stock moved between branches of the same owner, at cost. Adds up to zero across all branches ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L144))
- 11: Damage, production waste, stock count differences and stock lost between branches ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L150))
- 14: Discounts given with promotion and referral codes at the till. A minus against sales ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L170))
- 9: Wallet credit given to customers for bringing new customers ([acc\_ensure\_accounts](../supabase/migrations/20261231038_paystack_mpesa.sql#L171))
- 10: Choose a money account (cash, M-Pesa, Airtel, bank or card). ([acc\_reconcile\_money](../supabase/migrations/20261120001_schema.sql#L1331))
- 9: Refunds agreed with customers and not yet paid out ([acc\_refunds\_due](../supabase/migrations/20261224003_money_integrity.sql#L98))
- 13: This entry comes from a sale, expense or payment. Change that record instead. ([acc\_reverse\_entry](../supabase/migrations/20261120001_schema.sql#L1462))
- 11: The books are locked up to {…}. Choose a later date. ([acc\_reverse\_entry](../supabase/migrations/20261120001_schema.sql#L1470))
- 11: The app posts to this account, so its kind cannot change. ([acc\_save\_account](../supabase/migrations/20261120001_schema.sql#L1605))
- 10: The app posts to this account, so it stays on. ([acc\_save\_account](../supabase/migrations/20261120001_schema.sql#L1608))
- 13: A line is either money in (debit) or money out (credit), not both. ([acc\_save\_entry](../supabase/migrations/20261120001_schema.sql#L1651))
- 11: Too many wrong codes. Please wait 15 minutes and try again. ([accept\_invitation\_with\_token](../supabase/migrations/20261219001_auth_codes.sql#L259))
- 10: This invitation was sent to another email. Use that email. ([accept\_invitation\_with\_token](../supabase/migrations/20261219001_auth_codes.sql#L281))
- 12: That invitation has expired or was cancelled. Ask for a new one. ([accept\_my\_invitation](../supabase/migrations/20261121001_shop_features.sql#L13131))
- 14: {…} isn't a product here. Set its quantity to 0 to send the rest. ([accept\_transfer\_request](../supabase/migrations/20261120001_schema.sql#L2132))
- 15: {…} is counted in {…} here but in {…} there. Make the units match first. ([accept\_transfer\_request](../supabase/migrations/20261120001_schema.sql#L2135))
- 10: Only KSh {…} of this payment is left to give. ([allocate\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1235))
- 18: Only a sale paid by M-Pesa can take a till payment. Record it on the customer's account instead. ([allocate\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1243))
- 14: The code {…} was typed on sale {…}. Give it to that sale first. ([allocate\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1251))
- 11: This sale is already covered by till payments. Choose another sale. ([allocate\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1257))
- 9: Ksh {…} for sale {…} ({…}), matched by {…}. ([allocate\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1277))
- 12: This amount is above what your role can approve. Ask the owner. ([approve\_purchase](../supabase/migrations/20261120001_schema.sql#L2318))
- 11: Say why the difference is right (e.g. the price went up). ([approve\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L2392))
- 10: The day you need it can't be in the past. ([ask\_supplier\_for\_stock](../supabase/migrations/20261121001_shop_features.sql#L288))
- 10: Ask for prices on a draft, before it is ordered. ([ask\_supplier\_prices](../supabase/migrations/20261120001_schema.sql#L2420))
- 9: You do not have supplier access to this business. ([assert\_supplier](../supabase/migrations/20261120001_schema.sql#L2489))
- 10: Only a received payment can be given to a customer. ([assign\_payment\_to\_customer](../supabase/migrations/20261204007_platform_payments_website.sql#L5497))
- 16: This payment already belongs to a customer. Void it and record it again to change it. ([assign\_payment\_to\_customer](../supabase/migrations/20261204007_platform_payments_website.sql#L5500))
- 11: Only a paid card sale can be linked to a sale. ([attach\_card\_payment\_to\_sale](../supabase/migrations/20261231038_paystack_mpesa.sql#L669))
- 14: The payment {…} was already recorded as a walk-in payment. Void that payment first. ([attach\_card\_payment\_to\_sale](../supabase/migrations/20261231038_paystack_mpesa.sql#L672))
- 9: Credit sales get their customer when they are made. ([attach\_sale\_to\_customer](../supabase/migrations/20261120001_schema.sql#L2554))
- 13: You can only add a customer to your own sales. Ask a manager. ([attach\_sale\_to\_customer](../supabase/migrations/20261120001_schema.sql#L2560))
- 15: This sale is more than a day old. Ask a manager to add the customer. ([attach\_sale\_to\_customer](../supabase/migrations/20261120001_schema.sql#L2563))
- 11: Sales older than 30 days cannot be moved to a customer. ([attach\_sale\_to\_customer](../supabase/migrations/20261120001_schema.sql#L2566))
- 12: did not answer "Still working?", so the shift was closed automatically after ([auto\_clock\_out\_long\_shifts](../supabase/migrations/20261121001_shop_features.sql#L5490))
- 10: Nobody answered "Still working?", so your shift was closed at ([auto\_clock\_out\_long\_shifts](../supabase/migrations/20261121001_shop_features.sql#L5499))
- 16: . Open the app and tap "Still working" within 3 minutes, or you will be clocked out. ([auto\_clock\_out\_long\_shifts](../supabase/migrations/20261121001_shop_features.sql#L5523))
- 17: No open restore request for {…} (it expires after 24 hours). Request it in the console first. ([backup\_restore\_begin](../supabase/migrations/20261231010_database_backups.sql#L296))
- 14: {…} is not restored this way (money, stock or not a record people edit). ([backup\_restore\_company\_merge](../supabase/migrations/20261231028_bring_back.sql#L265))
- 16: We held your items for 30 minutes and {…} has sold out since. Please order again. ([begin\_order\_payment](../supabase/migrations/20261218001_website_stock_hold.sql#L312))
- 15: We no longer have enough {…} for this order. Please cancel it and order again. ([begin\_order\_payment](../supabase/migrations/20261218001_website_stock_hold.sql#L314))
- 14: Add the own-domain email add-on (and the own web address) to your plan first. ([business\_email\_receiving\_start](../supabase/migrations/20261231030_business_email_addons.sql#L359))
- 11: Add your email domain first (Website > Email), then turn on receiving. ([business\_email\_receiving\_start](../supabase/migrations/20261231030_business_email_addons.sql#L366))
- 15: Finish verifying your email domain (the SPF and DKIM records) first, then turn on receiving. ([business\_email\_receiving\_start](../supabase/migrations/20261231030_business_email_addons.sql#L371))
- 9: Add the Business email add-on to your plan first. ([business\_email\_set\_handle](../supabase/migrations/20261231030_business_email_addons.sql#L108))
- 10: at or below the reorder level and not on order: ([buying\_nightly](../supabase/migrations/20261120001_schema.sql#L2666))
- 11: This order can no longer be cancelled here. Please message us. ([cancel\_my\_order](../supabase/migrations/20261120001_schema.sql#L2812))
- 14: Undo its deliveries and void its invoices first; then the order can be cancelled. ([cancel\_sales\_order](../supabase/migrations/20261120001_schema.sql#L2882))
- 18: This transfer was already received, so it can't be cancelled. Send the stock back with a new transfer. ([cancel\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L2915))
- 10: Too many wrong codes. Wait 15 minutes and try again. ([check\_code](../supabase/migrations/20261219001_auth_codes.sql#L351))
- 12: That code is wrong, used or expired. Ask for a new one. ([check\_code](../supabase/migrations/20261219001_auth_codes.sql#L378))
- 12: Only a sale paid by M-Pesa can be paid with a prompt. ([check\_sale\_prompt](../supabase/migrations/20261204007_platform_payments_website.sql#L5848))
- 10: This sale is already paid or has a prompt waiting. ([check\_sale\_prompt](../supabase/migrations/20261204007_platform_payments_website.sql#L5852))
- 11: The prompt is more than the sale still needs (KSh {…}). ([check\_sale\_prompt](../supabase/migrations/20261204007_platform_payments_website.sql#L5855))
- 14: Choose how the money was given back: Cash, M-Pesa, Airtel Money, Card or Bank. ([complete\_refund](../supabase/migrations/20261224003_money_integrity.sql#L840))
- 12: Enter the code of the money sent back, from the {…} message. ([complete\_refund](../supabase/migrations/20261224003_money_integrity.sql#L843))
- 11: That code doesn't look right (letters and numbers, at least 6). ([complete\_refund](../supabase/migrations/20261224003_money_integrity.sql#L846))
- 11: M-Pesa receipt {…} paid {…} but the order total is {…}. ([confirm\_online\_order\_payment](../supabase/migrations/20261120001_schema.sql#L3242))
- 19: Extra M-Pesa payment {…} of {…} arrived on an order that was already {…}. It may need a refund. ([confirm\_online\_order\_payment](../supabase/migrations/20261120001_schema.sql#L3244))
- 13: This shift has already ended. Clock in again to start a new one. ([confirm\_still\_on\_shift](../supabase/migrations/20261121001_shop_features.sql#L5441))
- 9: A successful M-Pesa result arrived without a receipt number. ([confirm\_store\_payment\_request](../supabase/migrations/20261219002_mobile_money_detection.sql#L290))
- 10: Only the company owner can add a branch to it. ([create\_business\_with\_owner](../supabase/migrations/20261230001_company_branch_names.sql#L568))
- 14: Choose how the money is given back: Cash, M-Pesa, Airtel Money, Card or Bank. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L591))
- 19: That code doesn't look right. Use the code of the money sent back (letters and numbers, at least 6). ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L598))
- 11: An invoice is credited as less owed or as money back. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L617))
- 12: You can refund only today's sales. Ask a manager for older ones. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L629))
- 16: A till sale is refunded as money back, into the wallet, or off the customer's debt. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L633))
- 10: This sale has no customer. Give the money back instead. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L636))
- 10: Tick at least one item with a quantity to credit. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L722))
- 11: Only {…} is still owed. Credit the rest as money back. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L728))
- 18: Only {…} was paid on this invoice and not yet given back. Credit the rest as less owed. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L730))
- 9: Only {…} of this sale is left to refund. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L737))
- 19: Only {…} of this sale was paid and not yet given back. Take the rest off the customer's debt. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L751))
- 18: Only {…} is still owed on this sale. Give the rest back as money or into the wallet. ([create\_credit\_note](../supabase/migrations/20261224003_money_integrity.sql#L774))
- 9: A join code can last 1 to 30 days. ([create\_join\_code](../supabase/migrations/20261121001_shop_features.sql#L12946))
- 9: The due date can't be before the bill date. ([create\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L3801))
- 12: The books are locked up to {…}. Use a later bill date. ([create\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L3804))
- 13: Nothing on this purchase is waiting for a bill. Receive the goods first. ([create\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L3813))
- 16: One of those deliveries is already billed or not on this purchase. Refresh and try again. ([create\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L3817))
- 9: before VAT, but the goods received are worth KSh ([create\_supplier\_bill](../supabase/migrations/20261120001_schema.sql#L3841))
- 11: One of the products is not in this branch any more. ([create\_supplier\_return](../supabase/migrations/20261120001_schema.sql#L3899))
- 14: Only a referral waiting for its rewards can be decided (this one is {…}). ([decide\_referral](../supabase/migrations/20261121001_shop_features.sql#L3545))
- 10: We can't make the change to your regular order for ([decide\_regular\_order](../supabase/migrations/20261121001_shop_features.sql#L7569))
- 9: There is nothing waiting for approval on this order. ([decide\_regular\_order](../supabase/migrations/20261121001_shop_features.sql#L7573))
- 10: Say why, so the branch knows what to do instead. ([decline\_transfer\_request](../supabase/migrations/20261120001_schema.sql#L3971))
- 15: Their {…} {…} stay in the records and reports under their name (last on {…}). ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1831))
- 11: {…} open {…} for them will no longer show a customer. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1842))
- 18: They can't be picked at the till or messaged any more. Their website account (if any) stops working. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1844))
- 11: Sold in {…} {…}; those stay in the records and reports. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1847))
- 12: It is an ingredient in {…} production {…}, which will miss it. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1851))
- 12: You can't order from them any more; their supplier login stops working. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1866))
- 12: The {…} {…} they made stay in the records under their name. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1871))
- 16: We still owe them {…} rider pay. You can still pay it after they are removed. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1875))
- 17: They can't sign in to this branch any more, but keep their place at {…} other {…}. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1881))
- 9: They can't sign in to this business any more. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1882))
- 13: Its {…} {…} and its books are kept, not deleted (last sale {…}). ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1885))
- 10: It has no sales. Its records are kept, not deleted. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1886))
- 14: Its accounts still show {…} ({…}). If that money moves, record it before closing. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1890))
- 16: {…} {…} owe it {…}. You can't collect that in the app once it is closed. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1894))
- 16: {…} {…} lose access to it. Nobody can sell from it or sign in to it. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1904))
- 14: The books for that day are closed, so a reversing entry is made today. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1909))
- 12: It was rider pay, so the rider is owed that money again. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1912))
- 9: It stops counting in spending, profit and shift reports. ([delete\_impact](../supabase/migrations/20261204007_platform_payments_website.sql#L1914))
- 16: This record is kept for the books and the audit trail, so it can't be deleted. ([delete\_log\_entries](../supabase/migrations/20261121001_shop_features.sql#L10539))
- 10: An accepted quote has an order and can't be deleted. ([delete\_quote](../supabase/migrations/20261120001_schema.sql#L4137))
- 10: You can only mark today or an earlier day delivered. ([deliver\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L879))
- 12: That day is too long ago. Record it as a normal sale. ([deliver\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L880))
- 13: Enter the {…} code of the payment first. Not paid yet? Choose Credit. ([deliver\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L892))
- 20: This regular order is paused on that day, so nothing is due. Resume it first, or record a normal sale. ([deliver\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L919))
- 9: Only {…} {…} of {…} is left to deliver. ([deliver\_sales\_order](../supabase/migrations/20261120001_schema.sql#L4187))
- 14: This sale is already saved. Refund or remove it from the Sales Log instead. ([discard\_sale\_sync\_issue](../supabase/migrations/20261224003_money_integrity.sql#L1359))
- 14: Codes aren't kept. Send a new invitation or ask for a new code instead. ([email\_admin\_retry](../supabase/migrations/20261223001_email_system.sql#L1625))
- 15: "{…}" always goes: people need it to sign in or to keep their account safe. ([email\_admin\_save\_automation](../supabase/migrations/20261223001_email_system.sql#L1552))
- 12: This email goes to one person; there are no roles to choose. ([email\_admin\_save\_automation](../supabase/migrations/20261223001_email_system.sql#L1556))
- 11: Only the owner or an admin can change the email domain. ([email\_domain\_start](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L661))
- 19: Sending email from your own domain comes with your own web address (Pro Plus, or an add-on to Pro). ([email\_domain\_start](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L664))
- 9: That is not a domain. Type it like example.co.ke ([email\_domain\_start](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L668))
- 10: That domain belongs to the platform. Use your own domain. ([email\_domain\_start](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L671))
- 9: The reply is too long (10,000 characters at most). ([email\_inbox\_reply](../supabase/migrations/20261231036_email_clean_addresses.sql#L91))
- 13: This conversation is marked as spam. Move it back to the inbox first. ([email\_inbox\_reply](../supabase/migrations/20261231036_email_clean_addresses.sql#L94))
- 15: Receiving email isn't set up yet, so replies can't come back. Ask the platform admin. ([email\_inbox\_reply](../supabase/migrations/20261231036_email_clean_addresses.sql#L97))
- 12: This customer owes KSh {…}. Settle the debt before erasing their details. ([erase\_customer](../supabase/migrations/20261121001_shop_features.sql#L10759))
- 18: This customer has KSh {…} in their wallet. Pay it back or use it before erasing their details. ([erase\_customer](../supabase/migrations/20261121001_shop_features.sql#L10763))
- 11: Only a refund that is still owed can be marked failed. ([fail\_refund](../supabase/migrations/20261224003_money_integrity.sql#L876))
- 9: ) but its confirmation never arrived. Check the M-Pesa statement. ([flag\_order\_payment\_unconfirmed](../supabase/migrations/20261120001_schema.sql#L4519))
- 13: This payment is already settled. Void its payment on the Payments screen first. ([flag\_till\_payment](../supabase/migrations/20261204007_platform_payments_website.sql#L6390))
- 10: Only a payment under review or disputed can be cleared. ([flag\_till\_payment](../supabase/migrations/20261204007_platform_payments_website.sql#L6393))
- 23: Ksh {…} from {…} ({…}) was paid at the till but no sale used it, so it was recorded as a walk-in payment. ([fn\_airtel\_till\_sweep](../supabase/migrations/20261219002_mobile_money_detection.sql#L232))
- 12: This customer was merged into another record. Please refresh and try again. ([fn\_block\_merged\_customer\_balances](../supabase/migrations/20261120001_schema.sql#L4726))
- 10: Only support can change which branch is the main one. ([fn\_branch\_name](../supabase/migrations/20261230001_company_branch_names.sql#L199))
- 10: This is the main branch. Close the other branches first. ([fn\_branch\_name](../supabase/migrations/20261230001_company_branch_names.sql#L226))
- 16: This regular order is for a shop you no longer use. Please set it up again. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L122))
- 9: Delivery is not available right now. Please choose pickup. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L147))
- 9: A product in your cart is no longer available. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L206))
- 12: {…} is sold out right now. Please remove it from your cart. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L215))
- 12: Only {…} left of {…}. Please lower the amount in your cart. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L217))
- 10: Your order total is too small to pay by M-Pesa. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L235))
- 15: Points can cover all but the last shilling of an order. Please use fewer points. ([fn\_build\_online\_order](../supabase/migrations/20261218001_website_stock_hold.sql#L259))
- 11: That website name is too like another shop's. Please choose another. ([fn\_business\_name\_unique](../supabase/migrations/20261204007_platform_payments_website.sql#L4901))
- 10: Your plan ({…}) allows {…} {…}. Upgrade to add more. ([fn\_check\_branch\_limit](../supabase/migrations/20261121001_shop_features.sql#L11631))
- 10: This email already has an open invitation to this business. ([fn\_check\_invitation\_email](../supabase/migrations/20261219001_auth_codes.sql#L101))
- 20: Each item needs a quantity above 0, a price of 0 or more and a discount from 0 to 100%. ([fn\_check\_sale\_totals](../supabase/migrations/20261121001_shop_features.sql#L8906))
- 9: This sale is missing its total. Please try again. ([fn\_check\_sale\_totals](../supabase/migrations/20261121001_shop_features.sql#L8909))
- 19: The sale total (KSh {…}) does not match its items (KSh {…}). Please check the cart and try again. ([fn\_check\_sale\_totals](../supabase/migrations/20261121001_shop_features.sql#L8913))
- 23: The amount to pay (KSh {…}) does not match the items, discount and VAT (KSh {…}). Please check the cart and try again. ([fn\_check\_sale\_totals](../supabase/migrations/20261121001_shop_features.sql#L8921))
- 9: That plan can't be paid for online. Ask us. ([fn\_checkout\_price](../supabase/migrations/20261231022_platform_whole_shillings.sql#L100))
- 10: This plan has no price for that yet. Ask us. ([fn\_checkout\_price](../supabase/migrations/20261231022_platform_whole_shillings.sql#L107))
- 10: One of those add-ons can't be added to this plan. ([fn\_checkout\_price](../supabase/migrations/20261231022_platform_whole_shillings.sql#L114))
- 9: The {…} add-on has no price yet. Ask us. ([fn\_checkout\_price](../supabase/migrations/20261231022_platform_whole_shillings.sql#L123))
- 10: The code {…} is a customer's referral code. Choose another. ([fn\_code\_not\_taken](../supabase/migrations/20261121001_shop_features.sql#L2812))
- 10: Please enter a valid phone number, like 0712 345 678. ([fn\_create\_customer\_account](../supabase/migrations/20261231024_phone_later_guest_checkout.sql#L44))
- 12: Bill of Materials with ID "{…}" does not exist for business "{…}". ([fn\_create\_production\_batch](../supabase/migrations/20261120001_schema.sql#L5555))
- 18: A paid refund can't be changed. Record a new sale for the customer if the refund was wrong. ([fn\_credit\_note\_refund\_guard](../supabase/migrations/20261224003_money_integrity.sql#L65))
- 13: A refund owed to the customer can only be paid or marked failed. ([fn\_credit\_note\_refund\_guard](../supabase/migrations/20261224003_money_integrity.sql#L69))
- 12: Has {…} in their wallet. Pay it back or use it first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1693))
- 9: {…} {…} not finished (delivered and paid, or cancelled). ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1701))
- 20: {…} {…} still in stock, worth {…} at cost. Sell it, or count it to 0 with a reason, first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1706))
- 11: {…} regular {…} still deliver it. End or change {…} first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1712))
- 12: We still owe them {…} on {…} {…}. Pay or settle first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1718))
- 11: {…} {…} to them still open. Receive or cancel {…} first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1723))
- 9: They own the business. The owner can't be removed. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1731))
- 13: {…} {…} with them. Give {…} to another rider or finish {…} first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1745))
- 11: It is your only branch. A business needs at least one. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1752))
- 10: {…} {…} still clocked in there. Clock {…} out first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1756))
- 23: {…} {…} still {…} stock, worth {…} at cost. Send it to another branch, or count it to 0 with a reason, first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1761))
- 9: {…} {…} not finished. Deliver, or cancel, {…} first. ([fn\_delete\_blockers](../supabase/migrations/20261204007_platform_payments_website.sql#L1772))
- 10: Use only letters, digits and hyphens (no spaces or dots). ([fn\_email\_handle\_valid](../supabase/migrations/20261231030_business_email_addons.sql#L70))
- 9: Receiving is off (no receiving domain set in Mailboxes). ([fn\_email\_inbox\_receive](../supabase/migrations/20261231030_business_email_addons.sql#L278))
- 10: Sent to a domain that is not a receiving domain: ([fn\_email\_inbox\_receive](../supabase/migrations/20261231030_business_email_addons.sql#L305))
- 10: The invitation was replaced or removed before this was sent. ([fn\_email\_invitation\_gone](../supabase/migrations/20261223001_email_system.sql#L798))
- 9: The business email add-on is off for this address: ([fn\_email\_resolve\_recipient](../supabase/migrations/20261231030_business_email_addons.sql#L225))
- 9: The own-domain email add-on is off for this address: ([fn\_email\_resolve\_recipient](../supabase/migrations/20261231030_business_email_addons.sql#L237))
- 9: This is Paystack's fee. It is recorded by itself. ([fn\_expense\_fee\_guard](../supabase/migrations/20261231038_paystack_mpesa.sql#L725))
- 11: Money with Paystack can't be spent until Paystack pays it out. ([fn\_expense\_fee\_guard](../supabase/migrations/20261231038_paystack_mpesa.sql#L734))
- 14: signed up with a phone number already on a customer record. Check Customers > Duplicates. ([fn\_flag\_duplicate\_signup](../supabase/migrations/20261120001_schema.sql#L5930))
- 15: This company is being deleted, so no branch can be added to it. Contact support. ([fn\_guard\_company\_open](../supabase/migrations/20261227001_company_archive.sql#L144))
- 9: Customers can only be merged from the duplicates screen. ([fn\_guard\_customer\_balances](../supabase/migrations/20261120001_schema.sql#L5964))
- 9: Your role does not allow changing points or tiers. ([fn\_guard\_customer\_balances](../supabase/migrations/20261120001_schema.sql#L5968))
- 12: The system is under maintenance. Nothing can be saved until it ends. ([fn\_guard\_maintenance](../supabase/migrations/20261231026_maintenance_windows.sql#L141))
- 16: This is a rider payment. Remove it and pay the rider again to change the amount. ([fn\_guard\_rider\_payment](../supabase/migrations/20261121001_shop_features.sql#L6159))
- 10: Platform support access is given from Business settings, not here. ([fn\_guard\_support\_role](../supabase/migrations/20261204007_platform_payments_website.sql#L301))
- 10: Only the Owner or an Admin can invite an Admin. ([fn\_invitation\_not\_owner](../supabase/migrations/20261121001_shop_features.sql#L8302))
- 17: Stock you bought goes in with Restock from supplier, so the books and the money record it. ([fn\_manual\_adjust\_one](../supabase/migrations/20261229001_restock_from_supplier.sql#L119))
- 12: Only {…} {…} of {…} in stock, so {…} can't be damaged. ([fn\_manual\_adjust\_one](../supabase/migrations/20261229001_restock_from_supplier.sql#L123))
- 10: Only the Owner or an Admin can remove an Admin. ([fn\_membership\_top\_role\_guard](../supabase/migrations/20261121001_shop_features.sql#L8279))
- 11: Only the Owner or an Admin can make someone an Admin. ([fn\_membership\_top\_role\_guard](../supabase/migrations/20261121001_shop_features.sql#L8283))
- 11: Add at least one creative (a banner, card, video or message). ([fn\_mkt\_campaign\_problems](../supabase/migrations/20261204007_platform_payments_website.sql#L3583))
- 13: A product promotion needs the products or the category it is shown on. ([fn\_mkt\_campaign\_problems](../supabase/migrations/20261204007_platform_payments_website.sql#L3600))
- 20: Another campaign has a pop-up at the same time with the same priority. Change the priority of one of them. ([fn\_mkt\_campaign\_problems](../supabase/migrations/20261204007_platform_payments_website.sql#L3612))
- 9: The {…} is not in this shop's media library ([fn\_mkt\_check\_media](../supabase/migrations/20261204007_platform_payments_website.sql#L3633))
- 17: The {…} is too small for this format ({…} px wide; at least {…} px, ideally {…}) ([fn\_mkt\_check\_media](../supabase/migrations/20261204007_platform_payments_website.sql#L3651))
- 21: This campaign's page has been public at /promotions/{…}, so its address can't change. Copy the campaign to use a new address. ([fn\_mkt\_lock\_landing\_slug](../supabase/migrations/20261225001_shop_access_promo_pages.sql#L103))
- 9: This shop is not taking online orders right now. ([fn\_online\_order\_needs\_store](../supabase/migrations/20261121001_shop_features.sql#L13653))
- 10: : extra or different payment, check if it needs a refund ([fn\_paystack\_extra\_money](../supabase/migrations/20261231038_paystack_mpesa.sql#L975))
- 10: . Link it there, or mark it as a walk-in payment. ([fn\_paystack\_till\_sweep](../supabase/migrations/20261231038_paystack_mpesa.sql#L1036))
- 24: Ksh {…} ({…}) was paid by prompt, and sale {…} has the same amount with no confirmed payment. Open Unclaimed Payments and link them. ([fn\_paystack\_till\_sweep](../supabase/migrations/20261231038_paystack_mpesa.sql#L1039))
- 12: Paid by link or card at the till; no sale used it ([fn\_paystack\_till\_sweep](../supabase/migrations/20261231038_paystack_mpesa.sql#L1065))
- 23: Ksh {…} by {…} ({…}) was paid at the till but no sale used it, so it was recorded as a walk-in payment. ([fn\_paystack\_till\_sweep](../supabase/migrations/20261231038_paystack_mpesa.sql#L1068))
- 20: This business is read-only until a plan is chosen. Your records are safe and can still be viewed and exported. ([fn\_plan\_read\_only\_message](../supabase/migrations/20261231016_create_company_then_pay.sql#L41))
- 10: This company pays by another arrangement. Record it by hand. ([fn\_platform\_days\_for](../supabase/migrations/20261231012_platform_paystack_payments.sql#L272))
- 9: Ledger entries are kept. Post a reversing entry instead. ([fn\_platform\_journal\_check](../supabase/migrations/20261231012_platform_paystack_payments.sql#L134))
- 9: Ledger entry does not balance (debits must equal credits). ([fn\_platform\_journal\_check](../supabase/migrations/20261231012_platform_paystack_payments.sql#L138))
- 11: Link this payment to the company that paid, then approve it. ([fn\_platform\_payment\_admin\_mail](../supabase/migrations/20261231012_platform_paystack_payments.sql#L976))
- 17: The charge is not fully paid yet. Wait for the rest, or record the balance by hand. ([fn\_platform\_payment\_admin\_mail](../supabase/migrations/20261231012_platform_paystack_payments.sql#L978))
- 14: Check the money on Paystack, then approve it. Nothing is activated until you do. ([fn\_platform\_payment\_admin\_mail](../supabase/migrations/20261231012_platform_paystack_payments.sql#L980))
- 9: Approving also switches the add-on on for the branch. ([fn\_platform\_payment\_admin\_mail](../supabase/migrations/20261231012_platform_paystack_payments.sql#L981))
- 10: for the fee. Check the fee rates under Platform books. ([fn\_platform\_payment\_admin\_mail](../supabase/migrations/20261231012_platform_paystack_payments.sql#L988))
- 12: A recorded payment can't be changed. Void it and record it again. ([fn\_platform\_payments\_keep](../supabase/migrations/20261204007_platform_payments_website.sql#L970))
- 12: Not enough {…}: only {…} {…} in stock, the sale has {…}. ([fn\_process\_transaction\_item](../supabase/migrations/20261229001_restock_from_supplier.sql#L192))
- 9: This referral was already {…} . Apply the code again. ([fn\_promo\_after\_redeem](../supabase/migrations/20261121001_shop_features.sql#L3265))
- 10: This code is for particular customers. Choose the customer first. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1570))
- 13: This code is for a new customer's first purchase. Choose the customer first. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1571))
- 13: A referral code needs the new customer. Choose or add the customer first. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1572))
- 12: This code can be used once per customer. Choose the customer first. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1573))
- 10: can't use this code: it was given to other customers. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1577))
- 11: An item in the cart has a wrong quantity or price. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1614))
- 12: None of the items in the cart are part of this promotion. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1630))
- 11: Remove the other discount (item {…}, cart discount or points) first. ([fn\_promo\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L1636))
- 9: This promotion has been fully used ({…} of {…}). ([fn\_promo\_redemption\_guard](../supabase/migrations/20261121001_shop_features.sql#L1821))
- 9: That code can only be used in our shop. ([fn\_promo\_value](../supabase/migrations/20261121001_shop_features.sql#L2038))
- 11: That code needs an order of at least {…} in products. ([fn\_promo\_value](../supabase/migrations/20261121001_shop_features.sql#L2044))
- 10: Save a new purchase as a draft or as ordered. ([fn\_purchase\_guard](../supabase/migrations/20261120001_schema.sql#L6913))
- 19: Goods have arrived on this purchase, so it can't be changed. Close it, or return goods to the supplier. ([fn\_purchase\_guard](../supabase/migrations/20261120001_schema.sql#L6930))
- 11: Receive the goods with Receive, so stock and the books follow. ([fn\_purchase\_guard](../supabase/migrations/20261120001_schema.sql#L6950))
- 9: A purchase can't go from {…} to {…} here. ([fn\_purchase\_guard](../supabase/migrations/20261120001_schema.sql#L6952))
- 12: Goods have arrived on this purchase, so its items can't be changed. ([fn\_purchase\_item\_guard](../supabase/migrations/20261227001_company_archive.sql#L114))
- 10: You can only buy for another branch of this business. ([fn\_purchase\_item\_guard](../supabase/migrations/20261227001_company_archive.sql#L125))
- 11: Ksh {…} from {…} ({…}). Finish the sale with this code. ([fn\_queue\_till\_prompt](../supabase/migrations/20261224003_money_integrity.sql#L1612))
- 13: Nothing is owed. Points can come off a purchase at the till instead. ([fn\_redeem\_points](../supabase/migrations/20261120001_schema.sql#L7212))
- 9: Could not make a free referral code. Try again. ([fn\_referral\_code\_for](../supabase/migrations/20261121001_shop_features.sql#L2867))
- 9: This referral code is on hold. Ask a manager. ([fn\_referral\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L2905))
- 10: This referral code belongs to a customer who was removed. ([fn\_referral\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L2915))
- 15: A referral code is for a new customer. Choose or add the new customer first. ([fn\_referral\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L2918))
- 12: has the same phone or email as the person who referred them. ([fn\_referral\_evaluate](../supabase/migrations/20261121001_shop_features.sql#L2930))
- 9: Under maintenance. Please try again in a few minutes. ([fn\_refuse\_when\_maintenance](../supabase/migrations/20261231010_database_backups.sql#L367))
- 13: A pause can't be deleted. Resume the order or remove the pause instead. ([fn\_regular\_order\_pause\_keep](../supabase/migrations/20261224002_regular_order_pauses.sql#L133))
- 14: A payment is still waiting. Finish it on your phone, or cancel it first. ([fn\_replace\_open\_charges](../supabase/migrations/20261231016_create_company_then_pay.sql#L232))
- 15: Only the platform owner, or an admin they allowed, can change who the admins are. ([fn\_require\_admin\_manager](../supabase/migrations/20261231035_platform_admin_owner_invites.sql#L69))
- 9: Only the owner of this business can do this. ([fn\_require\_owner](../supabase/migrations/20261204007_platform_payments_website.sql#L468))
- 12: The Airtel Money payment {…} was already used. Check the message again. ([fn\_sale\_claim\_airtel\_prompt](../supabase/migrations/20261219002_mobile_money_detection.sql#L180))
- 14: The Airtel Money payment {…} is KSh {…}, but this sale is KSh {…}. ([fn\_sale\_claim\_airtel\_prompt](../supabase/migrations/20261219002_mobile_money_detection.sql#L183))
- 10: The payment {…} was already used. Check the code again. ([fn\_sale\_claim\_paystack\_link](../supabase/migrations/20261231038_paystack_mpesa.sql#L625))
- 18: The payment {…} was already recorded as a walk-in payment. Void that payment first, then save the sale. ([fn\_sale\_claim\_paystack\_link](../supabase/migrations/20261231038_paystack_mpesa.sql#L628))
- 12: The payment {…} is KSh {…}, but this sale is KSh {…}. ([fn\_sale\_claim\_paystack\_link](../supabase/migrations/20261231038_paystack_mpesa.sql#L631))
- 12: The M-Pesa payment {…} was already used ({…}). Check the message again. ([fn\_sale\_match\_till\_payment](../supabase/migrations/20261217001_sale_payment_proof.sql#L100))
- 18: The M-Pesa payment {…} is KSh {…}, but this sale is KSh {…}. Take the rest another way. ([fn\_sale\_match\_till\_payment](../supabase/migrations/20261217001_sale_payment_proof.sql#L106))
- 17: Record the money first: enter the {…} code of this payment. Not paid yet? Hold the sale. ([fn\_sale\_needs\_payment\_ref](../supabase/migrations/20261217001_sale_payment_proof.sql#L47))
- 17: That payment code doesn't look right. Check it against the message (letters and numbers, at least 6). ([fn\_sale\_needs\_payment\_ref](../supabase/migrations/20261217001_sale_payment_proof.sql#L51))
- 11: The code {…} already paid another sale. Check the message again. ([fn\_sale\_needs\_payment\_ref](../supabase/migrations/20261217001_sale_payment_proof.sql#L58))
- 14: A sale's payment code can't be changed. Remove the sale and record it again. ([fn\_sale\_payment\_ref\_fixed](../supabase/migrations/20261217001_sale_payment_proof.sql#L72))
- 10: The promotion hold was given back. Apply the code again. ([fn\_sale\_promotion\_commit](../supabase/migrations/20261121001_shop_features.sql#L1903))
- 17: The cart changed after {…} was applied (it now gives {…}, not {…}). Apply the code again. ([fn\_sale\_promotion\_commit](../supabase/migrations/20261121001_shop_features.sql#L1922))
- 14: A sale's promotion can't be changed after the sale. Refund it and sell again. ([fn\_sale\_promotion\_stamp](../supabase/migrations/20261121001_shop_features.sql#L1851))
- 12: That promotion hold is not for this branch. Apply the code again. ([fn\_sale\_promotion\_stamp](../supabase/migrations/20261121001_shop_features.sql#L1862))
- 10: The sale's discount ({…}) is less than the promotion's ({…}). ([fn\_sale\_promotion\_stamp](../supabase/migrations/20261121001_shop_features.sql#L1867))
- 9: A removed sale can't come back. Record it again. ([fn\_sale\_void\_guard](../supabase/migrations/20261224003_money_integrity.sql#L1628))
- 14: A credit sale can't be removed: refund it, taking it off the customer's debt. ([fn\_sale\_void\_guard](../supabase/migrations/20261224003_money_integrity.sql#L1632))
- 11: This sale has refunds. Refund the rest instead of removing it. ([fn\_sale\_void\_guard](../supabase/migrations/20261224003_money_integrity.sql#L1635))
- 9: {…} paid {…} but the order total is {…}. ([fn\_settle\_online\_order\_airtel](../supabase/migrations/20261120001_schema.sql#L7602))
- 20: Extra Airtel Money payment {…} of {…} arrived on an order that was already {…}. It may need a refund. ([fn\_settle\_online\_order\_airtel](../supabase/migrations/20261120001_schema.sql#L7604))
- 18: Extra payment {…} of {…} arrived on an order that was already {…}. It may need a refund. ([fn\_settle\_online\_order\_card](../supabase/migrations/20261231038_paystack_mpesa.sql#L858))
- 19: Your plan ({…}) allows {…} people on the team, the owner and riders included. Upgrade or remove someone first. ([fn\_staff\_limit\_message](../supabase/migrations/20261231019_team_count_everyone.sql#L49))
- 17: A business with this name (or one very like it) is already registered. Please choose another name. ([fn\_tenant\_name\_unique](../supabase/migrations/20261227001_company_archive.sql#L517))
- 11: A received payment's code, amount, time and phone cannot be changed. ([fn\_till\_payment\_immutable](../supabase/migrations/20261204007_platform_payments_website.sql#L6135))
- 11: Received payments are never deleted. Mark them disputed or reversed instead. ([fn\_till\_payment\_no\_delete](../supabase/migrations/20261204007_platform_payments_website.sql#L6149))
- 13: {…} is not in this branch any more. Remove it from the transfer. ([fn\_transfer\_dispatch](../supabase/migrations/20261120001_schema.sql#L7950))
- 11: Only {…} {…} of {…} left here. You can't send {…}. ([fn\_transfer\_dispatch](../supabase/migrations/20261120001_schema.sql#L7953))
- 9: ). Check it when it arrives and confirm what came. ([fn\_transfer\_dispatch](../supabase/migrations/20261120001_schema.sql#L7986))
- 9: You do not have permission to change the website. ([fn\_website\_apply](../supabase/migrations/20261231005_website_looks.sql#L283))
- 12: The home page arrangement has a section the website does not know. ([fn\_website\_apply](../supabase/migrations/20261231005_website_looks.sql#L287))
- 35: A menu link is not allowed. Links go to a page of this website (starting with /) or a secure web address (https), with a name of up to 30 letters, and at most 8 links. ([fn\_website\_apply](../supabase/migrations/20261231005_website_looks.sql#L290))
- 24: Search engine text is too long: up to 70 letters for the title and 170 for the description. The sharing picture must be uploaded. ([fn\_website\_apply](../supabase/migrations/20261231005_website_looks.sql#L293))
- 24: A website look setting is not allowed. Footer links go to a page of this website (starting with /) or a secure web address (https). ([fn\_website\_apply](../supabase/migrations/20261231005_website_looks.sql#L300))
- 15: A banner slide has a value the website cannot show. Check its link and picture. ([fn\_website\_check\_document](../supabase/migrations/20261231005_website_looks.sql#L334))
- 14: An advert has a value the website cannot show. Check its link and picture. ([fn\_website\_check\_document](../supabase/migrations/20261231005_website_looks.sql#L335))
- 18: The WhatsApp number may hold digits, spaces and a leading + only, and opening hours up to 500 letters. ([fn\_website\_check\_document](../supabase/migrations/20261231005_website_looks.sql#L337))
- 10: That font is not on the website's list of fonts. ([fn\_website\_check\_document](../supabase/migrations/20261231005_website_looks.sql#L338))
- 16: A website setting has a value that is not allowed. Check the colours, fonts and pictures. ([fn\_website\_check\_document](../supabase/migrations/20261231005_website_looks.sql#L339))
- 10: Contact details hold opening hours and a WhatsApp number only. ([fn\_website\_clean\_document](../supabase/migrations/20261204007_platform_payments_website.sql#L2681))
- 12: A shop can have up to 5 own addresses. Remove one first. ([fn\_website\_domain\_rules](../supabase/migrations/20261231001_company_website.sql#L103))
- 11: A website name has 3 to 40 letters, numbers or dashes. ([fn\_website\_slug\_guard](../supabase/migrations/20261121001_shop_features.sql#L13357))
- 11: That website name is kept for the platform. Please choose another. ([fn\_website\_slug\_guard](../supabase/migrations/20261121001_shop_features.sql#L13360))
- 10: Another shop used that website name recently. Please choose another. ([fn\_website\_slug\_guard](../supabase/migrations/20261121001_shop_features.sql#L13364))
- 16: The website name can be changed twice a year. The next change is possible from {…}. ([fn\_website\_slug\_guard](../supabase/migrations/20261121001_shop_features.sql#L13374))
- 11: One of those deliveries was not found. Refresh and try again. ([group\_deliveries](../supabase/migrations/20261121001_shop_features.sql#L5161))
- 10: A delivery that was not delivered can't join a trip. ([group\_deliveries](../supabase/migrations/20261121001_shop_features.sql#L5166))
- 12: A delivery the customer pays the rider for can't join a trip. ([group\_deliveries](../supabase/migrations/20261121001_shop_features.sql#L5170))
- 13: One of those deliveries is already in a trip. Undo that trip first. ([group\_deliveries](../supabase/migrations/20261121001_shop_features.sql#L5174))
- 19: A trip is one rider's round. Pick deliveries of the same rider, or ones still waiting for a rider. ([group\_deliveries](../supabase/migrations/20261121001_shop_features.sql#L5179))
- 9: This phone number is already used by another account. ([handle\_new\_user](../supabase/migrations/20261231034_staff_google_sign_in.sql#L100))
- 19: Only payments linked to a sale, ignored or flagged can go back to the queue. Void the payment instead. ([handle\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1136))
- 19: The code {…} is on sale {…}, which already counted this money. Give the payment to that sale instead. ([handle\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1155))
- 17: Part of this payment is already given to a sale. Send it back to the queue first. ([handle\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1187))
- 9: Enter the email address they will sign in with. ([invite\_supplier\_user](../supabase/migrations/20261231018_first_last_names.sql#L606))
- 13: That email belongs to someone on your team. Use the supplier's own email. ([invite\_supplier\_user](../supabase/migrations/20261231018_first_last_names.sql#L612))
- 9: Only {…} {…} of {…} is left to invoice. ([invoice\_sales\_order](../supabase/migrations/20261120001_schema.sql#L9575))
- 10: This shop is not taking new customers online right now. ([join\_shop](../supabase/migrations/20261225002_customer_join_shop.sql#L114))
- 9: KRA eTIMS is not set up for this business. ([kra\_next\_invoice\_no](../supabase/migrations/20261120001_schema.sql#L9706))
- 13: Only a published campaign that has not finished can go back to draft ([marketing\_campaign\_action](../supabase/migrations/20261204007_platform_payments_website.sql#L3909))
- 9: Only a running or scheduled campaign can be paused ([marketing\_campaign\_action](../supabase/migrations/20261204007_platform_payments_website.sql#L3914))
- 15: The button link must be a page of your website (/shop) or an https:// address ([marketing\_campaign\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L3819))
- 9: Choose a product of this shop for the button ([marketing\_campaign\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L3823))
- 12: Someone else saved this campaign. Reload it and make your change again. ([marketing\_campaign\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L3848))
- 13: A published campaign needs at least one creative. Pause or end it instead. ([marketing\_creative\_remove](../supabase/migrations/20261204007_platform_payments_website.sql#L4112))
- 9: The {…} placement does not take the {…} format ([marketing\_creative\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L4022))
- 10: The {…} placement has no phone version in that format ([marketing\_creative\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L4036))
- 10: A video needs a cover picture, shown until it plays ([marketing\_creative\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L4042))
- 11: Describe the picture for people who cannot see it (picture description) ([marketing\_creative\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L4054))
- 9: Only one pop-up is ever shown at a time ([marketing\_placement\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L4131))
- 10: Give the shop a web address first (Website > Address & publishing) ([marketing\_preview\_link](../supabase/migrations/20261204007_platform_payments_website.sql#L4414))
- 19: No backup has been made for 2 hours. The runner may not be starting (Worker, GitHub or its secrets). ([ops\_watchdog\_checks](../supabase/migrations/20261231029_backup_failure_emails.sql#L159))
- 11: Only monthly and yearly plans can be changed here. Ask us. ([owner\_schedule\_change](../supabase/migrations/20261231037_subscription_renewals.sql#L274))
- 13: That costs more than you pay now. Use Upgrade: it starts at once. ([owner\_schedule\_change](../supabase/migrations/20261231037_subscription_renewals.sql#L288))
- 10: You have {…} branches; {…} allows {…}. Close {…} first. ([owner\_schedule\_change](../supabase/migrations/20261231037_subscription_renewals.sql#L294))
- 11: You have {…} team members; {…} allows {…}. Remove {…} first. ([owner\_schedule\_change](../supabase/migrations/20261231037_subscription_renewals.sql#L297))
- 15: Add a card first: pay once by card and tick "Renew automatically with this card". ([owner\_set\_auto\_renew](../supabase/migrations/20261231037_subscription_renewals.sql#L179))
- 9: Only the company owner can pay for the company. ([owner\_start\_charge](../supabase/migrations/20261231037_subscription_renewals.sql#L576))
- 17: This company has no monthly or yearly plan to pay for. Ask us to set it up. ([owner\_start\_charge](../supabase/migrations/20261231037_subscription_renewals.sql#L586))
- 10: This plan has no price for that way of paying. ([owner\_start\_charge](../supabase/migrations/20261231037_subscription_renewals.sql#L591))
- 10: This module has no price yet and cannot be bought. ([owner\_start\_charge](../supabase/migrations/20261231037_subscription_renewals.sql#L605))
- 14: Maintenance is charged by us. It shows here once we set an amount due. ([owner\_start\_charge](../supabase/migrations/20261231037_subscription_renewals.sql#L625))
- 9: Enter a number of days from 1 to 366. ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L507))
- 14: Choose at most 90 days. For longer, pause from a day to a day. ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L512))
- 10: A day you chose has passed. Pause today or later. ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L513))
- 15: A pause can start today at the earliest. Days already gone are skipped or delivered. ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L520))
- 12: A pause can be at most a year. Pause until resumed instead. ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L523))
- 9: Only running orders can be paused ({…} is {…}). ([pause\_regular\_orders](../supabase/migrations/20261224002_regular_order_pauses.sql#L530))
- 9: Choose petty cash or an account to pay from. ([pay\_rider](../supabase/migrations/20261121001_shop_features.sql#L6063))
- 13: That amount is too large for petty cash. Pay it from an account. ([pay\_rider](../supabase/migrations/20261121001_shop_features.sql#L6091))
- 11: You have several unpaid orders. Please pay or cancel one first. ([place\_online\_order](../supabase/migrations/20261120001_schema.sql#L10319))
- 16: With that code and your points the total is under 1 shilling. Please use fewer points. ([place\_online\_order](../supabase/migrations/20261120001_schema.sql#L10338))
- 11: Your account is not at this shop. Please refresh the page. ([place\_online\_order\_at](../supabase/migrations/20261225001_shop_access_promo_pages.sql#L89))
- 9: Only a draft can be placed as an order. ([place\_purchase\_order](../supabase/migrations/20261120001_schema.sql#L10371))
- 11: That invitation is no longer valid. Ask for a new one. ([platform\_admin\_invite\_respond](../supabase/migrations/20261231035_platform_admin_owner_invites.sql#L199))
- 11: Only the platform owner can change what an admin may do. ([platform\_admin\_set\_manage](../supabase/migrations/20261231035_platform_admin_owner_invites.sql#L230))
- 13: Not enough has been paid yet: the payments must add up to {…}. ([platform\_approve\_payment](../supabase/migrations/20261231012_platform_paystack_payments.sql#L701))
- 10: This company is already set to be deleted on {…}. ([platform\_archive\_company](../supabase/migrations/20261227001_company_archive.sql#L280))
- 10: Type the backup time exactly as shown (UTC) to confirm. ([platform\_backup\_restore\_request](../supabase/migrations/20261231010_database_backups.sql#L219))
- 11: A restore request is already open. Finish or cancel it first. ([platform\_backup\_restore\_request](../supabase/migrations/20261231010_database_backups.sql#L222))
- 14: sales since then would be lost). Nothing happens until the restore tool is run. ([platform\_backup\_restore\_request](../supabase/migrations/20261231010_database_backups.sql#L230))
- 13: Nothing is waiting to run on this company. It may have run already. ([platform\_cancel\_action](../supabase/migrations/20261228002_platform_danger_delay.sql#L105))
- 12: This plan has no list price for that. Enter the agreed price. ([platform\_change\_plan](../supabase/migrations/20261204007_platform_payments_website.sql#L1310))
- 10: Record their payment first. The paid days come from it. ([platform\_decide\_signup](../supabase/migrations/20261204007_platform_payments_website.sql#L1400))
- 13: Only a window that has not started can be cancelled. End it instead. ([platform\_maintenance\_cancel](../supabase/migrations/20261231026_maintenance_windows.sql#L530))
- 10: Say why, in a few words. Users see this reason. ([platform\_maintenance\_schedule](../supabase/migrations/20261231026_maintenance_windows.sql#L431))
- 10: The window must be between 5 minutes and 24 hours. ([platform\_maintenance\_schedule](../supabase/migrations/20261231026_maintenance_windows.sql#L434))
- 17: Maintenance must be announced at least 24 hours ahead. For an emergency, say why it can't wait. ([platform\_maintenance\_schedule](../supabase/migrations/20261231026_maintenance_windows.sql#L441))
- 14: This company has no paid plan. Choose its plan and how it pays first. ([platform\_payment\_preview](../supabase/migrations/20261204007_platform_payments_website.sql#L1118))
- 14: This plan has no price for that way of paying. Set an agreed price. ([platform\_payment\_preview](../supabase/migrations/20261204007_platform_payments_website.sql#L1129))
- 12: This company was already deleted for good. It can't be brought back. ([platform\_restore\_company](../supabase/migrations/20261227001_company_archive.sql#L327))
- 12: Something is already waiting to run on this company. Cancel it first. ([platform\_schedule\_action](../supabase/migrations/20261228002_platform_danger_delay.sql#L79))
- 12: This breaks the upgrade rule. Give a reason to save it anyway. ([platform\_set\_addon\_pct](../supabase/migrations/20261231011_addon_percent_pricing.sql#L246))
- 9: Add-ons can only be added to a paid plan. ([platform\_set\_addons](../supabase/migrations/20261231011_addon_percent_pricing.sql#L160))
- 10: {…} must be a whole number of at least {…}. ([platform\_set\_custom\_limits](../supabase/migrations/20261121001_shop_features.sql#L12205))
- 10: This company is set to be deleted. Restore it first. ([platform\_set\_suspended](../supabase/migrations/20261227001_company_archive.sql#L364))
- 9: The charge was already closed when this payment arrived. ([platform\_settle\_paystack](../supabase/migrations/20261231037_subscription_renewals.sql#L481))
- 14: A payment is already waiting for this charge. Finish it, or cancel it first. ([platform\_start\_attempt](../supabase/migrations/20261231037_subscription_renewals.sql#L387))
- 18: The amount left to pay has cents ({…}). Ask us to correct it; payments are in whole shillings. ([platform\_start\_attempt](../supabase/migrations/20261231037_subscription_renewals.sql#L395))
- 13: The owner hasn't allowed support for this branch, or the time is up. ([platform\_support\_open](../supabase/migrations/20261204007_platform_payments_website.sql#L611))
- 13: Your account has no profile yet. Sign in to the app once first. ([platform\_support\_open](../supabase/migrations/20261204007_platform_payments_website.sql#L615))
- 9: Add-on prices come from the percentage. Use Pricing maths. ([platform\_update\_addon\_prices](../supabase/migrations/20261231011_addon_percent_pricing.sql#L95))
- 9: That key has spaces in it. Paste it again. ([platform\_update\_ai\_settings](../supabase/migrations/20261222001_platform_ai_any_provider.sql#L74))
- 9: An old platform domain is not a web address. ([platform\_update\_settings](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L60))
- 9: The platform domain cannot also be an old one. ([platform\_update\_settings](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L66))
- 10: This quote was declined. Put it back to draft first. ([quote\_to\_order](../supabase/migrations/20261120001_schema.sql#L11087))
- 15: This purchase is above your limit. Place the order so it can be approved first. ([receive\_purchase\_lines](../supabase/migrations/20261120001_schema.sql#L11177))
- 15: Only {…} {…} of {…} is still to come. Receive that, then restock the extra. ([receive\_purchase\_lines](../supabase/migrations/20261120001_schema.sql#L11207))
- 14: For {…}, good plus damaged is more than the {…} {…} still to come. ([receive\_purchase\_lines](../supabase/migrations/20261120001_schema.sql#L11211))
- 9: Enter how much of at least one item arrived. ([receive\_purchase\_lines](../supabase/migrations/20261120001_schema.sql#L11278))
- 11: . Their transfers are drafted on Stock Transfers; check and send them. ([receive\_purchase\_lines](../supabase/migrations/20261120001_schema.sql#L11295))
- 13: This transfer was cancelled by the sender, so there is nothing to receive. ([receive\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L11337))
- 16: More {…} came than was sent ({…} {…}). Receive what was sent, then restock the extra. ([receive\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L11356))
- 16: {…} is counted in {…} here but in {…} at {…}. Make the units match first. ([receive\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L11377))
- 11: Check this bill first: its amount differs from the goods received. ([record\_bill\_payment](../supabase/migrations/20261120001_schema.sql#L11471))
- 10: Only KSh {…} is left to pay on this bill. ([record\_bill\_payment](../supabase/migrations/20261120001_schema.sql#L11476))
- 10: Payment {…} already went to a customer's debt or wallet. ([record\_invoice\_payment](../supabase/migrations/20261120001_schema.sql#L11544))
- 17: That amount is too large for petty cash. Ask a manager to record it as an expense. ([record\_petty\_cash](../supabase/migrations/20261120001_schema.sql#L11615))
- 10: Till payment {…} for short code {…} matches no business ([record\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1014))
- 17: Ksh {…} for sale {…} ({…}). The sale is Ksh {…}: Ksh {…} is not proven yet. ([record\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1041))
- 11: Ksh {…} from {…} ({…}). Open Payments > M-Pesa to assign it. ([record\_till\_payment](../supabase/migrations/20261224003_money_integrity.sql#L1103))
- 14: This entry is more than a day old. Ask a manager to remove it. ([remove\_petty\_cash](../supabase/migrations/20261120001_schema.sql#L12038))
- 16: A company name can be changed twice a year. You can change it again on {…}. ([rename\_company](../supabase/migrations/20261230001_company_branch_names.sql#L331))
- 11: You have sent several already. We will answer by email soon. ([report\_payment\_problem](../supabase/migrations/20261231013_checkout_before_setup.sql#L675))
- 9: Choose how you want to pay for this plan. ([request\_business\_signup](../supabase/migrations/20261121001_shop_features.sql#L12734))
- 9: Add-ons can only be added to the Pro plan. ([request\_business\_signup](../supabase/migrations/20261121001_shop_features.sql#L12738))
- 14: You already have a request waiting. Cancel it first to make a new one. ([request\_business\_signup](../supabase/migrations/20261121001_shop_features.sql#L12741))
- 9: Your role does not allow exporting all the data. ([request\_company\_export](../supabase/migrations/20261231027_data_exports.sql#L114))
- 18: Your company has made 3 full exports today. The links in your email still work; try again tomorrow. ([request\_company\_export](../supabase/migrations/20261231027_data_exports.sql#L127))
- 13: The Own branch name add-on is for the Pro and Pro Plus plans. ([request\_module](../supabase/migrations/20261230001_company_branch_names.sql#L397))
- 10: This module has no price yet and cannot be requested ([request\_module](../supabase/migrations/20261230001_company_branch_names.sql#L400))
- 10: Only the owner of the company can change its plan. ([request\_plan\_change](../supabase/migrations/20261121001_shop_features.sql#L12774))
- 10: Please enter an amount (0 to 1000) for each day. ([request\_regular\_order](../supabase/migrations/20261121001_shop_features.sql#L7846))
- 9: Please enter an amount for at least one day. ([request\_regular\_order](../supabase/migrations/20261121001_shop_features.sql#L7862))
- 13: You already have a regular order for this product. Change that one instead. ([request\_regular\_order](../supabase/migrations/20261121001_shop_features.sql#L7905))
- 9: You can only ask another branch of this business. ([request\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L12250))
- 9: Ask for at most 200 products at a time. ([request\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L12256))
- 9: Those products were not found. Refresh and try again. ([request\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L12297))
- 15: Choose how it was paid: Cash, M-Pesa, Airtel Money, Card, Bank, or not paid yet. ([restock\_from\_supplier](../supabase/migrations/20261229001_restock_from_supplier.sql#L57))
- 16: KSh {…} is above your buying limit. Order it through Buying so it can be approved. ([restock\_from\_supplier](../supabase/migrations/20261229001_restock_from_supplier.sql#L65))
- 10: Only the owner or an admin can set approval limits. ([save\_buying\_settings](../supabase/migrations/20261221001_buying_approval_roles.sql#L57))
- 9: Referral codes and rewards are managed in Promotions → Referrals. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2147))
- 11: Referral codes belong to customers: set them up in Promotions → Referrals. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2153))
- 12: Choose what the promotion gives: a percentage, an amount or free items. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2167))
- 16: A code is 3 to 24 letters, numbers or dashes, starting with a letter or number. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2177))
- 15: The number of uses must be at least 1, or left empty for no limit. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2190))
- 14: The online shop takes only percentage or amount codes for everyone on all products. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2193))
- 11: Choose where the code works: at the till, online, or both. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2195))
- 9: The code {…} is already used here. Choose another. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2203))
- 17: The code {…} is already used at one of the chosen branches, or a branch isn't yours. ([save\_promotion](../supabase/migrations/20261121001_shop_features.sql#L2212))
- 12: Choose the free product and how many for the person who refers. ([save\_referral\_campaign](../supabase/migrations/20261121001_shop_features.sql#L3410))
- 11: Choose the free product and how many for the new customer. ([save\_referral\_campaign](../supabase/migrations/20261121001_shop_features.sql#L3412))
- 12: Loyalty points are switched off. Switch them on, or choose another reward. ([save\_referral\_campaign](../supabase/migrations/20261121001_shop_features.sql#L3416))
- 9: Enter a quantity (0 or more) for each day. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L694))
- 10: Choose every week, or every 2, 3 or 4 weeks. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L705))
- 14: This customer already has a regular order for this product. Change that one instead. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L730))
- 17: The customer of a regular order can't change. End it and add one for the other customer. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L742))
- 14: The customer asked for this. It needs approval by the owner or a manager. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L747))
- 14: This customer already has a regular order for that product. Change that one instead. ([save\_regular\_order](../supabase/migrations/20261224002_regular_order_pauses.sql#L764))
- 14: Part of this order was delivered or invoiced, so its items can't be changed. ([save\_sales\_order](../supabase/migrations/20261120001_schema.sql#L13078))
- 13: One of the items is not on this purchase. Refresh and try again. ([save\_supplier\_quote](../supabase/migrations/20261120001_schema.sql#L13123))
- 11: That team member was not found. They may have been removed. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L711))
- 9: The name is too long (120 letters at most). ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L739))
- 10: Enter the phone number with its country code, e.g. +254712345678. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L754))
- 11: This phone number is already used by {…} on your team. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L762))
- 10: The employee number is too long (30 characters at most). ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L775))
- 10: The job title is too long (80 letters at most). ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L790))
- 9: The department is too long (80 letters at most). ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L794))
- 10: The work schedule is too long (500 letters at most). ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L798))
- 10: To mark someone as left, remove them from the branch. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L804))
- 9: That employee number is already given to someone else. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L897))
- 11: This phone number is already used by someone on your team. ([save\_team\_member](../supabase/migrations/20261231018_first_last_names.sql#L899))
- 11: This payment pays invoice {…}. Take it off the invoice first. ([sd\_guard\_payment\_void](../supabase/migrations/20261120001_schema.sql#L13236))
- 9: Item {…} is not a product of this branch. ([sd\_norm\_lines](../supabase/migrations/20261121001_shop_features.sql#L788))
- 10: The discount on {…} must be between 0 and 100%. ([sd\_norm\_lines](../supabase/migrations/20261121001_shop_features.sql#L808))
- 9: VAT on {…} must be 0%, 8% or 16%. ([sd\_norm\_lines](../supabase/migrations/20261121001_shop_features.sql#L810))
- 9: Please write a message of up to 1000 characters. ([send\_customer\_message](../supabase/migrations/20261120001_schema.sql#L13478))
- 12: You have sent many messages. Please wait a little before sending more. ([send\_customer\_message](../supabase/migrations/20261120001_schema.sql#L13485))
- 9: Only a draft transfer can be sent this way. ([send\_draft\_transfer](../supabase/migrations/20261120001_schema.sql#L13513))
- 11: You can only send stock to another branch of this business. ([send\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L13559))
- 15: One of the products is not in this branch any more. Refresh and try again. ([send\_stock\_transfer](../supabase/migrations/20261120001_schema.sql#L13572))
- 12: The key must be at least 32 characters (openssl rand -hex 32). ([set\_backup\_status\_key](../supabase/migrations/20261231010_database_backups.sql#L85))
- 14: {…} isn't a payment method. Choose from Cash, M-Pesa, Airtel Money, Card and Bank. ([set\_payment\_methods](../supabase/migrations/20261120001_schema.sql#L13706))
- 12: This quote was accepted and is now order-based; change the order instead. ([set\_quote\_status](../supabase/migrations/20261120001_schema.sql#L13738))
- 11: A quote can be sent, declined or put back to draft. ([set\_quote\_status](../supabase/migrations/20261120001_schema.sql#L13747))
- 12: A revoked code stays revoked. The customer can get a new one. ([set\_referral\_code\_status](../supabase/migrations/20261121001_shop_features.sql#L3524))
- 10: That day has passed. Skip it or mark it delivered. ([set\_regular\_order\_day](../supabase/migrations/20261224002_regular_order_pauses.sql#L801))
- 13: Already delivered that day. To undo, refund the sale in the Sales Log. ([set\_regular\_order\_day](../supabase/migrations/20261224002_regular_order_pauses.sql#L812))
- 10: This order is paused that day. Remove the pause first. ([set\_regular\_order\_day](../supabase/migrations/20261224002_regular_order_pauses.sql#L815))
- 10: Card payment {…} was for {…} but {…} was paid. ([settle\_card\_payment](../supabase/migrations/20261231038_paystack_mpesa.sql#L824))
- 9: Only a received transfer can have its shortage settled. ([settle\_transfer\_shortage](../supabase/migrations/20261120001_schema.sql#L13937))
- 9: One of the lines is not on this transfer. ([settle\_transfer\_shortage](../supabase/migrations/20261120001_schema.sql#L13944))
- 10: Only paid delivery orders can be given to a rider. ([staff\_assign\_rider](../supabase/migrations/20261120001_schema.sql#L14061))
- 10: Only a live campaign can be emailed. Publish it first. ([staff\_queue\_campaign\_email](../supabase/migrations/20261218003_email_outbox.sql#L307))
- 10: Your plan is already paid. Set up your business now. ([start\_checkout](../supabase/migrations/20261231013_checkout_before_setup.sql#L194))
- 14: You already have a request waiting for us. Cancel it first to pay online. ([start\_checkout](../supabase/migrations/20261231013_checkout_before_setup.sql#L197))
- 12: Your price was agreed with us. Ask us to change your plan. ([start\_upgrade\_checkout](../supabase/migrations/20261231022_platform_whole_shillings.sql#L173))
- 10: Your plan is paid once. Ask us to change it. ([start\_upgrade\_checkout](../supabase/migrations/20261231022_platform_whole_shillings.sql#L176))
- 12: The stock report is not on your plan. Upgrade to use it. ([stock\_period\_report](../supabase/migrations/20261204007_platform_payments_website.sql#L5158))
- 11: You have sent several reviews just now. Please try again later. ([submit\_my\_review](../supabase/migrations/20261120001_schema.sql#L14240))
- 12: Please name the product you would like, in at least 3 letters. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14358))
- 14: Please keep the product name under 80 characters. Put the details in the description. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14361))
- 11: "{…}" is already on the list. Vote for it there instead. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14372))
- 18: Someone has already suggested "{…}". We will add it to the list once we have looked at it. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14376))
- 13: You can suggest up to 3 products a day. Please try again tomorrow. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14382))
- 13: {…} suggested "{…}" on the website. Approve it in Online Store → Product ideas. ([suggest\_product\_idea](../supabase/migrations/20261120001_schema.sql#L14398))
- 10: Say why you can't, so they can find it elsewhere. ([supplier\_portal\_answer\_stock\_request](../supabase/migrations/20261121001_shop_features.sql#L462))
- 9: Choose the day you will deliver (today or later). ([supplier\_portal\_confirm](../supabase/migrations/20261120001_schema.sql#L14503))
- 10: This price request is closed: the business has already chosen. ([supplier\_portal\_price](../supabase/migrations/20261120001_schema.sql#L14652))
- 9: Days to deliver must be between 0 and 365. ([supplier\_portal\_price](../supabase/migrations/20261120001_schema.sql#L14655))
- 13: One of the items is not on this request. Refresh and try again. ([supplier\_portal\_price](../supabase/migrations/20261120001_schema.sql#L14659))
- 10: Keep a phone number the business can reach you on. ([supplier\_portal\_update\_details](../supabase/migrations/20261120001_schema.sql#L14702))
- 14: changed their contacts or how they get paid. Check them before the next payment. ([supplier\_portal\_update\_details](../supabase/migrations/20261120001_schema.sql#L14719))
- 10: You can only switch between branches of the same shop. ([switch\_my\_store](../supabase/migrations/20261231009_remove_join_shop.sql#L38))
- 16: Sales, payments, purchases and stock can't be undone here. Remove the record and record it again. ([undo\_audit\_preview](../supabase/migrations/20261231028_bring_back.sql#L147))
- 9: Nothing in this change can be put back here. ([undo\_audit\_preview](../supabase/migrations/20261231028_bring_back.sql#L158))
- 10: Too many tries. Please wait 15 minutes and try again. ([use\_code](../supabase/migrations/20261220001_worker_profiles_workspaces.sql#L665))
- 27: This customer has already spent Ksh {…} of the wallet credit from this payment, so it can't be voided here. Adjust their balance from the customer screen. ([void\_business\_payment](../supabase/migrations/20261120001_schema.sql#L15141))
- 13: This invoice has payments. Remove them first, or give a credit note instead. ([void\_sales\_invoice](../supabase/migrations/20261120001_schema.sql#L15272))
- 16: This invoice has a credit note, so it can't be voided. Credit what is left instead. ([void\_sales\_invoice](../supabase/migrations/20261120001_schema.sql#L15275))
- 9: Voting has closed: "{…}" is already in our shop. ([vote\_product\_idea](../supabase/migrations/20261120001_schema.sql#L15368))
- 12: Only the owner or an admin can see the web address settings. ([website\_address\_info](../supabase/migrations/20261231001_company_website.sql#L246))
- 10: You do not have permission to change the website brand. ([website\_brand\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L2244))
- 17: Pick a light page background. Text on a dark background is hard to read on this website. ([website\_brand\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L2269))
- 10: Set a website name first, so the free address exists. ([website\_domain\_set\_primary](../supabase/migrations/20261231001_company_website.sql#L197))
- 11: Only the owner or an admin can change the web address. ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L146))
- 9: Only the main branch holds the company's web addresses. ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L149))
- 20: Your plan does not include your own web address. It comes with Pro Plus, or as an add-on to Pro. ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L152))
- 10: That is not a web address. Type it like shop.example.co.ke ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L156))
- 10: That address belongs to the platform. Use your own domain. ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L159))
- 9: That address is already in use by another shop. ([website\_domain\_start](../supabase/migrations/20261231001_company_website.sql#L169))
- 13: The website is too large to save. Remove some pictures or page text. ([website\_draft\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L2831))
- 18: Someone else saved the website since you opened it. Reload to see their changes, then make yours again. ([website\_draft\_save](../supabase/migrations/20261204007_platform_payments_website.sql#L2837))
- 18: That kind of file is not accepted ({…}). Use JPG, PNG, WebP, AVIF, GIF, MP4, WebM or VTT. ([website\_media\_register](../supabase/migrations/20261204007_platform_payments_website.sql#L3694))
- 20: That file is too large (pictures up to 10 MB, videos up to 50 MB, captions up to 200 KB) ([website\_media\_register](../supabase/migrations/20261204007_platform_payments_website.sql#L3697))
- 10: Videos must be between 1 second and 3 minutes long ([website\_media\_register](../supabase/migrations/20261204007_platform_payments_website.sql#L3703))
- 13: Your plan's storage is full ({…} MB). Remove unused media or change plan. ([website\_media\_register](../supabase/migrations/20261204007_platform_payments_website.sql#L3712))
- 11: A campaign still uses this. Replace it in the campaign first. ([website\_media\_remove](../supabase/migrations/20261204007_platform_payments_website.sql#L3771))
- 11: Choose a web address for the shop first (Domains and publishing). ([website\_preview\_link](../supabase/migrations/20261204007_platform_payments_website.sql#L3066))
- 9: You do not have permission to publish the website. ([website\_publish](../supabase/migrations/20261204007_platform_payments_website.sql#L2910))
- 16: Someone else saved the website since you opened it. Reload to see their changes before publishing. ([website\_publish](../supabase/migrations/20261204007_platform_payments_website.sql#L2918))
- 9: Only the owner or an admin can change this. ([website\_search\_status\_set](../supabase/migrations/20261226001_denso_domains_seo_email.sql#L570))
- 9: You do not have permission to see website statistics. ([website\_stats](../supabase/migrations/20261204007_platform_payments_website.sql#L4720))
- 18: This order is running. To stop it, set every day to 0 and send - the shop will confirm. ([withdraw\_my\_regular\_order\_request](../supabase/migrations/20261121001_shop_features.sql#L7952))

### From the server functions (136)

**[ai-config/index.ts](../supabase/functions/ai-config/index.ts)**

- 16: The AI is set up for you, so there is nothing to test or choose here. ([121](../supabase/functions/ai-config/index.ts#L121))

**[airtel-payments/index.ts](../supabase/functions/airtel-payments/index.ts)**

- 11: Paste the client ID and client secret from your Airtel app. ([96](../supabase/functions/airtel-payments/index.ts#L96))
- 9: Country is 2 letters (KE) and currency 3 (KES). ([102](../supabase/functions/airtel-payments/index.ts#L102))
- 10: The merchant code is 3 to 20 letters or digits. ([104](../supabase/functions/airtel-payments/index.ts#L104))
- 9: Airtel didn't accept these keys for [live / test (staging)]: {…} ([110](../supabase/functions/airtel-payments/index.ts#L110))
- 9: Airtel Money isn't set up for this business yet. ([149](../supabase/functions/airtel-payments/index.ts#L149))
- 11: A till prompt is for the sale being rung up only. ([160](../supabase/functions/airtel-payments/index.ts#L160))
- 9: Airtel Money takes whole shillings from 1 to {…}. ([163](../supabase/functions/airtel-payments/index.ts#L163))
- 12: Add the business's email in Business details, so Paystack can send prompts. ([182](../supabase/functions/airtel-payments/index.ts#L182))
- 9: Something went wrong with Airtel Money. Please try again. ([238](../supabase/functions/airtel-payments/index.ts#L238))

**[area-advisor/index.ts](../supabase/functions/area-advisor/index.ts)**

- 16: The assistant is not set up yet. Ask the admin to add it under Settings → AI. ([330](../supabase/functions/area-advisor/index.ts#L330))

**[auth-otp/index.ts](../supabase/functions/auth-otp/index.ts)**

- 27: You've asked for {…} codes for this email in the last hour. Use the newest code we sent (check spam too), or ask for another in {…}. ([30](../supabase/functions/auth-otp/index.ts#L30))
- 19: Many codes have been asked for from this network in the last few minutes. Please try again in {…}. ([33](../supabase/functions/auth-otp/index.ts#L33))
- 13: We're sending a lot of emails right now. Please try again in {…}. ([34](../supabase/functions/auth-otp/index.ts#L34))
- 13: Too many code checks in a short time. Please try again in {…}. ([35](../supabase/functions/auth-otp/index.ts#L35))
- 12: We could not send the email. Please try again in a minute. ([182](../supabase/functions/auth-otp/index.ts#L182))
- 11: This password could not be used. Please choose a different one. ([246](../supabase/functions/auth-otp/index.ts#L246))

**[bi-analyze/index.ts](../supabase/functions/bi-analyze/index.ts)**

- 16: The assistant is not set up yet. Ask the admin to add it under Settings → AI. ([270](../supabase/functions/bi-analyze/index.ts#L270))

**[canva-connect/index.ts](../supabase/functions/canva-connect/index.ts)**

- 20: This design uses paid Canva elements your account hasn't bought. Remove them or buy them in Canva, then import again. ([185](../supabase/functions/canva-connect/index.ts#L185))
- 12: Canva is still preparing the file. Try Import again in a minute. ([186](../supabase/functions/canva-connect/index.ts#L186))
- 9: The exported file could not be downloaded from Canva. ([193](../supabase/functions/canva-connect/index.ts#L193))
- 10: The exported file is too large for the media library. ([195](../supabase/functions/canva-connect/index.ts#L195))
- 14: Canva is connected. You can close this tab and go back to the app. ([220](../supabase/functions/canva-connect/index.ts#L220))
- 13: Canva was not connected. Close this tab and try again from the app. ([220](../supabase/functions/canva-connect/index.ts#L220))
- 10: Canva isn't connected to this platform yet. Use Upload instead. ([274](../supabase/functions/canva-connect/index.ts#L274))
- 9: designId and a picture or video format are required. ([326](../supabase/functions/canva-connect/index.ts#L326))

**[card-payments/index.ts](../supabase/functions/card-payments/index.ts)**

- 12: This shop doesn't take card payments online yet. Please pay with M-Pesa. ([96](../supabase/functions/card-payments/index.ts#L96))
- 11: Add an email address to your account to pay by card. ([101](../supabase/functions/card-payments/index.ts#L101))
- 12: That isn't a Paystack secret key. It starts with sk\_test\_ or sk\_live\_. ([240](../supabase/functions/card-payments/index.ts#L240))
- 13: Paystack doesn't know that card reader. Check its ID on your Paystack dashboard. ([254](../supabase/functions/card-payments/index.ts#L254))
- 9: Card payments are from KSh 1 to KSh {…}. ([323](../supabase/functions/card-payments/index.ts#L323))
- 12: Card payments aren't set up. Add your Paystack key under Settings → Paystack. ([328](../supabase/functions/card-payments/index.ts#L328))
- 18: Paystack needs an email for the receipt. Add the customer's email, or the shop's email in business details. ([344](../supabase/functions/card-payments/index.ts#L344))
- 13: The card reader didn't take the payment: {…}. Is it on and connected? ([395](../supabase/functions/card-payments/index.ts#L395))
- 10: Something went wrong with the card payment. Please try again. ([438](../supabase/functions/card-payments/index.ts#L438))

**[chat/index.ts](../supabase/functions/chat/index.ts)**

- 23: The AI assistant is not yet configured for this business. Please ask the admin to add an API key under Settings > AI Configuration. ([187](../supabase/functions/chat/index.ts#L187))

**[complaints/index.ts](../supabase/functions/complaints/index.ts)**

- 9: There is no open feedback to look at yet. ([92](../supabase/functions/complaints/index.ts#L92))

**[customer-assistant/index.ts](../supabase/functions/customer-assistant/index.ts)**

- 13: You've asked a lot of questions. Please try again in a little while. ([64](../supabase/functions/customer-assistant/index.ts#L64))

**[customer-assistant/logic.ts](../supabase/functions/customer-assistant/logic.ts)**

- 48: I'm not able to answer that one. I can check whether we have a product, price an order, and tell you about delivery, payment, your orders and looking after what you buy. For example, ask "Do you have sugar?" For anything else, our team at {…} can help. ([69](../supabase/functions/customer-assistant/logic.ts#L69))
- 37: I can't answer that in detail right now. The basics: follow the storage note on the pack, check the date, and don't use anything that looks, smells or tastes wrong.[ Our guides have more. / Our team at {…} can tell you more.] ([78](../supabase/functions/customer-assistant/logic.ts#L78))
- 21: We can't supply {…} of {…} right now. Would a smaller amount work? For a large order, please message our team. ([159](../supabase/functions/customer-assistant/logic.ts#L159))
- 15: Yes, we can supply {…} of {…}. That comes to {…}[ before any delivery fee]. ([165](../supabase/functions/customer-assistant/logic.ts#L165))
- 24: Yes, we have {…} at {…}, but only a limited amount is left. How much would you like? I'll check we can cover it. ([177](../supabase/functions/customer-assistant/logic.ts#L177))
- 11: Yes, we have {…} at {…}. How much would you like? ([178](../supabase/functions/customer-assistant/logic.ts#L178))
- 12: Sorry, {…} is out of stock right now.[ We do have {…}.] ([190](../supabase/functions/customer-assistant/logic.ts#L190))
- 22: I can't share that. If you tell me a product and the amount you'd like, I'll check whether we can supply it. ([216](../supabase/functions/customer-assistant/logic.ts#L216))
- 33: I can't give health advice, so please speak to a doctor or pharmacist about that. If you think a product made you unwell, please message our team so we can look into it. ([219](../supabase/functions/customer-assistant/logic.ts#L219))
- 12: Yes, we have {…}. Which one would you like, and how much? ([247](../supabase/functions/customer-assistant/logic.ts#L247))
- 11: Yes, we deliver. {…} You can also pick up your order. ([263](../supabase/functions/customer-assistant/logic.ts#L263))
- 9: You'll see the price for your area at checkout. ([263](../supabase/functions/customer-assistant/logic.ts#L263))
- 12: Delivery isn't available right now, but you can pick up your order. ([264](../supabase/functions/customer-assistant/logic.ts#L264))
- 12: You can pay online by {…} after you place your order.{…} ([273](../supabase/functions/customer-assistant/logic.ts#L273))
- 13: For {…} you get a prompt on your phone to enter your PIN. ([273](../supabase/functions/customer-assistant/logic.ts#L273))
- 11: Our opening hours: {…}. You can order online at any time. ([281](../supabase/functions/customer-assistant/logic.ts#L281))
- 20: You can order online at any time. For our shop hours, please call or message us.[ Our number is {…}.] ([282](../supabase/functions/customer-assistant/logic.ts#L282))
- 9: Please see our Find us section for our details. ([290](../supabase/functions/customer-assistant/logic.ts#L290))
- 17: You can follow your orders in your account. If something is wrong, please message our team there. ([296](../supabase/functions/customer-assistant/logic.ts#L296))
- 28: You can set up regular orders in your account. Choose your products and days, and we'll prepare an order for you to pay on each of those days. ([299](../supabase/functions/customer-assistant/logic.ts#L299))
- 14: We'd love to hear from you. You can share feedback or a suggestion here. ([302](../supabase/functions/customer-assistant/logic.ts#L302))
- 28: Hello! I can check what {…} has available, work out the cost of your order, and answer questions about looking after what you buy. What would you like? ([305](../supabase/functions/customer-assistant/logic.ts#L305))
- 9: Right now we have {…}. Which would you like? ([310](../supabase/functions/customer-assistant/logic.ts#L310))
- 9: Please contact us to ask what is available today. ([310](../supabase/functions/customer-assistant/logic.ts#L310))
- 28: Sorry, we don't have {…} in our shop.[ We do have {…}.] If you're looking for something special, our team can tell you if we can get it. ([322](../supabase/functions/customer-assistant/logic.ts#L322))

**[customer-checkout/daraja.ts](../supabase/functions/customer-checkout/daraja.ts)**

- 13: Safaricom did not answer in time. Check the customer's phone before sending again ([252](../supabase/functions/customer-checkout/daraja.ts#L252))

**[customer-checkout/index.ts](../supabase/functions/customer-checkout/index.ts)**

- 17: {…} couldn't send the payment prompt. Check the number is {…} and try again in a minute. ([26](../supabase/functions/customer-checkout/index.ts#L26))
- 10: Please enter a valid Airtel number, like 0733 123 456. ([55](../supabase/functions/customer-checkout/index.ts#L55))
- 13: This shop isn't taking Airtel Money online right now. Please pay with M-Pesa. ([70](../supabase/functions/customer-checkout/index.ts#L70))
- 15: Airtel Money only takes whole shillings, and this order has cents. Please pay with M-Pesa. ([75](../supabase/functions/customer-checkout/index.ts#L75))
- 12: Airtel Money takes payments up to Ksh {…}. Please pay with M-Pesa. ([78](../supabase/functions/customer-checkout/index.ts#L78))
- 16: Airtel Money couldn't send the payment prompt. Check the number is on Airtel and try again. ([121](../supabase/functions/customer-checkout/index.ts#L121))
- 10: Please enter a valid M-Pesa number, like 0712 345 678. ([135](../supabase/functions/customer-checkout/index.ts#L135))
- 18: M-Pesa only takes whole shillings, and this order has cents. Please ask the shop to adjust the order. ([163](../supabase/functions/customer-checkout/index.ts#L163))
- 9: M-Pesa takes payments from Ksh 1 to Ksh {…}. ([166](../supabase/functions/customer-checkout/index.ts#L166))
- 20: M-Pesa is slow to answer. Check your phone for the prompt before trying again, so you are not charged twice. ([184](../supabase/functions/customer-checkout/index.ts#L184))
- 18: M-Pesa couldn't send the payment prompt. Check the number is on Safaricom and try again in a minute. ([186](../supabase/functions/customer-checkout/index.ts#L186))
- 25: The payment service had a problem on our side. Please check your order in a minute before paying again, so you are not charged twice. ([263](../supabase/functions/customer-checkout/index.ts#L263))

**[email-admin/index.ts](../supabase/functions/email-admin/index.ts)**

- 9: The test email could not be sent. Try again. ([129](../supabase/functions/email-admin/index.ts#L129))

**[email-unsubscribe/index.ts](../supabase/functions/email-unsubscribe/index.ts)**

- 18: The unsubscribe link is incomplete or changed. Please use the link in the latest email from the shop. ([37](../supabase/functions/email-unsubscribe/index.ts#L37))
- 15: You'll stop getting offers and adverts by email. Emails about your orders still come. Unsubscribe ([42](../supabase/functions/email-unsubscribe/index.ts#L42))
- 14: We couldn't unsubscribe you just now. Please try the link again in a minute. ([53](../supabase/functions/email-unsubscribe/index.ts#L53))
- 22: You won't get offers by email any more. You can turn them back on any time on the shop's website under Profile. ([55](../supabase/functions/email-unsubscribe/index.ts#L55))

**[kra-etims/index.ts](../supabase/functions/kra-etims/index.ts)**

- 12: The branch ID is two digits, usually 00 for the head office. ([187](../supabase/functions/kra-etims/index.ts#L187))
- 11: Enter the device serial number KRA gave you for this OSCU. ([188](../supabase/functions/kra-etims/index.ts#L188))
- 10: Enter a KRA item classification code (6 to 10 digits). ([189](../supabase/functions/kra-etims/index.ts#L189))
- 9: KRA accepted the details but sent no communication key. ([210](../supabase/functions/kra-etims/index.ts#L210))
- 12: eTIMS only accepts VAT at 16% or 8%; this sale used {…}%. ([304](../supabase/functions/kra-etims/index.ts#L304))
- 13: This sale is already being sent to KRA. Try again in a minute. ([314](../supabase/functions/kra-etims/index.ts#L314))

**[mpesa-payments/index.ts](../supabase/functions/mpesa-payments/index.ts)**

- 14: Safaricom didn't answer, so the keys couldn't be checked. Try again in a minute. ([127](../supabase/functions/mpesa-payments/index.ts#L127))
- 11: Safaricom refused these keys ({…}). Check them on the Daraja portal. ([129](../supabase/functions/mpesa-payments/index.ts#L129))
- 29: Safaricom says this till's addresses are already registered ({…}). If till payments aren't arriving, change the URLs for this short code on the Daraja portal or ask Safaricom to. ([182](../supabase/functions/mpesa-payments/index.ts#L182))
- 9: On a live till, pay from a phone instead. ([203](../supabase/functions/mpesa-payments/index.ts#L203))
- 9: Enter an amount between KSh 0.01 and KSh 250,000.00. ([210](../supabase/functions/mpesa-payments/index.ts#L210))
- 12: Enter a Safaricom number like 0712 345 678, or leave it empty. ([216](../supabase/functions/mpesa-payments/index.ts#L216))
- 11: A till prompt is for the sale being rung up only. ([298](../supabase/functions/mpesa-payments/index.ts#L298))
- 12: Add the business's email in Business details, so Paystack can send prompts. ([349](../supabase/functions/mpesa-payments/index.ts#L349))

**[platform-pay/index.ts](../supabase/functions/platform-pay/index.ts)**

- 13: Online payment isn't set up yet. Please pay us another way for now. ([93](../supabase/functions/platform-pay/index.ts#L93))
- 9: Add an email address to your account to pay. ([155](../supabase/functions/platform-pay/index.ts#L155))
- 20: Paystack is slow to answer. If no prompt reaches your phone within a minute, tap "No prompt?" and try again. ([189](../supabase/functions/platform-pay/index.ts#L189))

**[send-email/index.ts](../supabase/functions/send-email/index.ts)**

- 9: Email could not be sent. Please try again later. ([100](../supabase/functions/send-email/index.ts#L100))

**[shared/ai-runner.ts](../supabase/functions/shared/ai-runner.ts)**

- 20: This part of the assistant is switched off for this business. The owner can turn it on in Settings, AI. ([64](../supabase/functions/shared/ai-runner.ts#L64))
- 9: The assistant is paused until the plan is renewed. ([68](../supabase/functions/shared/ai-runner.ts#L68))
- 14: Today's assistant questions for this plan are used up. They start again at midnight. ([70](../supabase/functions/shared/ai-runner.ts#L70))
- 18: The assistant is resting for now. Everything else in the app works as normal. Please try again later. ([74](../supabase/functions/shared/ai-runner.ts#L74))
- 12: The assistant is busy right now. Please try again in a minute. ([76](../supabase/functions/shared/ai-runner.ts#L76))
- 21: The AI account has no credit left. Top it up, or set another provider or key in the platform console, AI. ([84](../supabase/functions/shared/ai-runner.ts#L84))
- 15: The AI key was refused. Check it in the platform console, AI, and press Test. ([86](../supabase/functions/shared/ai-runner.ts#L86))
- 12: No AI key is set. Add one in the platform console, AI. ([88](../supabase/functions/shared/ai-runner.ts#L88))
- 11: This use of the AI is switched off in Settings, AI. ([90](../supabase/functions/shared/ai-runner.ts#L90))
- 17: AI and insights is not in this plan. Upgrade, or on Pro buy it as an add-on. ([92](../supabase/functions/shared/ai-runner.ts#L92))
- 16: The plan has ended, so the assistant is paused. Renew the plan to use it again. ([94](../supabase/functions/shared/ai-runner.ts#L94))
- 15: Today's AI limit for the plan is used up. It resets at midnight (Nairobi time). ([96](../supabase/functions/shared/ai-runner.ts#L96))
- 17: The AI service is busy or slow right now. If this keeps happening, check the AI settings. ([98](../supabase/functions/shared/ai-runner.ts#L98))
- 9: No address (base URL) is set for this provider. ([336](../supabase/functions/shared/ai-runner.ts#L336))

**[shared/cors.ts](../supabase/functions/shared/cors.ts)**

- 10: Your session has expired. Please log in again to continue. ([96](../supabase/functions/shared/cors.ts#L96))
- 11: Permission Denied: You are not an active member of this business. ([127](../supabase/functions/shared/cors.ts#L127))
- 12: Too many tries in a short time. Please try again in {…}. ([292](../supabase/functions/shared/cors.ts#L292))

**[shared/kenyaPhone.ts](../supabase/functions/shared/kenyaPhone.ts)**

- 9: Enter a Kenyan mobile number like 0712 345 678. ([130](../supabase/functions/shared/kenyaPhone.ts#L130))
- 22: This looks like [an Airtel / a Safaricom] number, so it can't get a {…} prompt. Use {…}, or mark the number as moved network. ([134](../supabase/functions/shared/kenyaPhone.ts#L134))
- 15: This {…} line can't get {…} prompts. Take the payment manually or use another number. ([137](../supabase/functions/shared/kenyaPhone.ts#L137))

**[shop-auth/logic.ts](../supabase/functions/shop-auth/logic.ts)**

- 11: This password could not be used. Please choose a different one. ([104](../supabase/functions/shop-auth/logic.ts#L104))

**[ussd/index.ts](../supabase/functions/ussd/index.ts)**

- 11: END Too many requests. Please try again in a few minutes. ([123](../supabase/functions/ussd/index.ts#L123))
- 9: {…}: {…} points Wallet Ksh {…} Owed Ksh {…} ([176](../supabase/functions/ussd/index.ts#L176))
- 9: END Sorry, something went wrong. Please try again shortly. ([199](../supabase/functions/ussd/index.ts#L199))

**[ussd/menu.ts](../supabase/functions/ussd/menu.ts)**

- 9: That choice isn't on the list. Please dial again. ([60](../supabase/functions/ussd/menu.ts#L60))
- 13: We don't have that much {…} right now. Please try a smaller amount. ([68](../supabase/functions/ussd/menu.ts#L68))

**[website-domain/cloudflare.ts](../supabase/functions/website-domain/cloudflare.ts)**

- 10: Own web addresses aren't switched on yet. Please contact us. ([20](../supabase/functions/website-domain/cloudflare.ts#L20))

**[website-domain/index.ts](../supabase/functions/website-domain/index.ts)**

- 19: Your email domain {…} was not accepted: {…}. Emails keep coming from the platform's address with your shop's name. ([172](../supabase/functions/website-domain/index.ts#L172))
- 12: Email on your own domain isn't switched on yet. Please contact us. ([196](../supabase/functions/website-domain/index.ts#L196))
- 11: The website has no address yet. Set a website name first. ([207](../supabase/functions/website-domain/index.ts#L207))
- 10: Own web addresses aren't switched on yet. Please contact us. ([218](../supabase/functions/website-domain/index.ts#L218))
- 9: Branded email isn't switched on yet. Please contact us. ([220](../supabase/functions/website-domain/index.ts#L220))
- 9: Set the platform domain first (Settings > Name and addresses). ([233](../supabase/functions/website-domain/index.ts#L233))
- 11: That didn't go through. Please check the address and try again. ([302](../supabase/functions/website-domain/index.ts#L302))

**[website-domain/launch.ts](../supabase/functions/website-domain/launch.ts)**

- 9: {…} addresses in the sitemap are not on {…}. ([72](../supabase/functions/website-domain/launch.ts#L72))
- 9: The page asks search engines not to list it. ([105](../supabase/functions/website-domain/launch.ts#L105))
- 11: The sitemap could not be read. Run the launch checks first. ([148](../supabase/functions/website-domain/launch.ts#L148))
