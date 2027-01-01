# Denso POS Getting Started and Access (GS)

Release v1.35.0 · Updated 2027-01-01 from the source code · For: anyone starting from nothing

> **Important:** This guide covers how to get in and set up a company for the first time. How each
> screen works is in the [User Guide](02-user-guide.md). What an administrator must set up is in
> the [Administration Guide](03-administration-guide.md).

## 1. What you need

| Item | Needed for |
|---|---|
| An email address you can read | Signing up, the verification code, password reset, invitations |
| A phone that can receive SMS codes or a phone number on M-Pesa or Airtel | Customer payment prompts, alerts (optional for staff) |
| A computer (Windows or Linux) or an Android phone, or a web browser | Running the staff app |
| Internet for first sign-in | Sign-in and the first sync. Sales can still be recorded offline (see 6.3) |

## 2. Install the staff app

The same app is offered on every platform. Downloads are published from the release site; a
signed-in administrator can also download test builds from the test web app.

| Platform | What to install | Notes |
|---|---|---|
| Windows | The `.msi` or `.exe` installer | Updates itself from the release site |
| Linux | The `.deb` package or the `.AppImage` | `.deb` for Debian and Ubuntu |
| Android | The signed `.apk` | Allow installs from this source once; then it updates from inside the app |
| Web | Open the company's web address in Chrome, Edge or Safari | Nothing to install. Add it to the home screen on a phone |

**Check:** open the app. The sign-in screen appears. Go to **About** (in the menu under
*You & the app*) to see the version. It should read 1.15.0 or later.

Sign-in screens are always light. They have no theme switch.

## 3. Create your account

<!-- fig -->
![Signing in to Denso POS](../images/screens/sign-in.jpg)

*Figure 1: Signing in to Denso POS (demo shop).*

1. Open the app and choose **Create your account**.
2. Enter your first name and your email address, then **Continue**. (Two short steps, not yet in a
   release: `RegisterScreen.tsx`. The last name is optional and can be added later in My Profile.)
3. Enter your phone and a password. The password must be at least 8 characters, with a capital letter,
   a small letter and a number. Type it again in **Type it again**: the account is not made until both are
   the same. **Back** returns to the name and email.
4. Enter the code sent to your email. The code is checked on the server only. If the phone closes the app
   while you read the email, opening it again goes back to the code screen with your email filled in, for
   30 minutes; Sign in also shows **Enter the code** (not yet in a release; `src/app/auth/pendingCode.ts`).
   Only the screen and the email are kept on the device, never the code or the password.
5. Read and accept the Terms of Use. The app shows them the first time, and again when they change.

**Check:** the app goes on to the business step. If it does not, check your spam folder for the code.

**A phone number belongs to one account.** If another account already has the phone you enter,
the app stops with "This phone number is already used by another account." and nothing is saved.
Use a different number, or sign in to that account. The database refuses it too
(`handle_new_user`, migration `20261231034`).

### 3.1 Continue with Google (not yet in a release)

The Sign in, New account and Join screens also show **Continue with Google** when the build has a
Google client set up. It sits at the bottom, under the email form (not yet in a release). After a tap, a
full-screen panel says **Opening Google…** and then **Signing you in…** until it is done, so there is no
need to tap again (`GoogleButton.tsx`). On the web it is always there: Google's own button when Google's script loads,
otherwise the app's own button, which opens Google's sign-in page and comes back to the app (for example
when the browser blocks Google's script). On Android the phone's Google account
sheet opens; on the Windows and Linux app your browser opens Google, and the tab says you can close
it when you are done. Google is used for sign-in only: the app gets your name and email, nothing else.

- A Google email with no account yet makes one. No email code is needed, because Google has proven
  the email. The app then asks for your phone (**Add your phone**); a phone another account has is
  refused in the same way.
- A Google email that already has a confirmed account signs in to that account. Its password still works.
- If someone made an account with your email but never confirmed it, signing in with Google takes it
  over and removes the password they set.
- Customer accounts from a shop's website cannot sign in to the staff app this way.

The rules are in [docs/adr/0001-google-sign-in-staff-app.md](../../docs/adr/0001-google-sign-in-staff-app.md);
the server part is the `staff-auth` function.

Only the verified email counts. An invitation is accepted only by the email it was sent to (see
Part I, section 4 of the [Administration Guide](03-administration-guide.md)).

## 4. Start your company

Anyone with a confirmed account can start a company of their own, with a free trial (one per person,
if trials are on), an approved request or a paid plan. The database decides (`can_create_business`,
`create_business_with_owner`). Someone who already works in a company, for example a cashier, starts one
from **My Profile → Start your own company** or from the branch list (**Start your own company**); not yet
in a release (`ProfileView.tsx`, `WorkspaceSwitcher.tsx`, `StartCompanySheet.tsx`). They own the new
company and keep their role in the old one, and switch between the two from the branch list.

The branch list opens by tapping the business name or logo at the top, on phones as on computers,
even with one branch (not in a release yet; `TopBar.tsx`, `Sidebar.tsx`). It holds **Start your own
company** and, for platform admins, **Platform administration**.

1. Choose **Start a business**, then a plan. A new account gets one free trial, if trials are on.
   The plan decides what is switched on. The plans and their limits are in Section 4.4 of the
   [Technical Documentation](04-technical-documentation.md).
2. Free trial: enter the business name, kind, country and currency, then **Create my business**.
3. Paid plan (create, then pay; released in v1.19.0): the plan page shows **What you will pay**
   (plan, set-up, VAT, **Due now** and the price after that; `PlanChooser.tsx`). Accept the terms,
   tap **Continue**, enter the business name, kind, country and currency, then **Create and go to
   checkout**. Add-ons are ticked at checkout: the first three show, with **See more** for the rest
   (`CheckoutStep.tsx`; not in a release yet). The company is
   created at once but stays locked on its checkout until it is paid (`CompanyDetailsStep.tsx`,
   `CompanyCheckoutGate.tsx`, migration `20261231016`). At checkout you can still change the plan,
   monthly or yearly, and add-ons; the server works out the total each time. Pay by M-Pesa (a
   prompt on your phone), card, or Google Pay / Apple Pay. A payment stays open 15 minutes for
   M-Pesa and 30 minutes for card, with the time left shown. The screen moves on by itself when
   the payment is recorded, and the company opens. While it waits, **Refresh payment** (amber; "I have paid" up to v1.26.1) checks
   at once and **Cancel** (red) stops the payment and goes back to the ways to pay; a prompt
   cancelled on the phone does the same within seconds, with the reason shown. A company not paid
   for within 7 days of being created is deleted, with the owner's sign-in unless it is used
   elsewhere. A platform admin sees **Go to admin console** on this screen, so an unpaid company of
   their own never locks them out of the console (`CompanyCheckoutGate.tsx`; not in a release yet). A card is paid on Paystack's page, and you come back to Denso POS by yourself after paying or
   pressing Cancel there, with the result shown (not yet released; see User Guide, Business). The owner is emailed on day 2, day 5 and the last day (day 7), and paying before then
   keeps it. A company that started on a free trial is never deleted this way (migration
   `20261231033`, not yet released).
4. "Ask us" plans (perpetual licence) send a request to the platform operator instead.

**Released:** step 3 has been in the app since v1.19.0. The seven-day deletion of an unpaid company and its emails
(migration `20261231033`) are in the code but not yet released.

After this step the company has one branch. A second and later branches are added from
**Business** → Branches, if the plan allows more than one.

**Check:** the Home screen opens and shows the branch name at the top.

## 5. Set up the first things (in this order)

| # | Where | What | Why it comes first |
|---|---|---|---|
| 1 | Business | Company details, tax number, logo | Receipts and invoices print these |
| 2 | Settings → Payment methods | Switch on the methods you accept (Cash, M-Pesa, Airtel Money, Card, Bank) | The till only offers methods that are on |
| 3 | Settings → Receipts & printing | Paper size, printer, receipt text | Receipts are printed as set here |
| 4 | Inventory | Add products, prices and categories | Nothing can be sold until a product exists |
| 5 | Inventory → Adjust stock → Restock, or Buying | Opening stock (a new product starts at 0) | Stock is only as right as the first count, so enter it carefully |
| 6 | Workers | Invite each member of staff, with their role | Roles decide what each person sees (see the [Administration Guide](03-administration-guide.md)) |
| 7 | Roles | Check the role defaults, change them if needed | Every person's access comes from here |
| 8 | Settings → M-Pesa (Daraja) and Settings → Airtel Money | Only if you use them | Needs the company's own Daraja or Airtel keys |

Money and stock are recorded from the first sale. Set the opening stock and the payment methods
before the first sale, so the books start correctly.

## 6. Sign in on another device

### 6.1 Signing in

Use the same email and password on every device, or Continue with Google with the same email. Signing out on one device ends that device's
session at once; other devices stay signed in until they sign out or their session expires.

**After 12 hours unused you are signed out** (not yet in a release). "Used" means a tap, click, key press or
scroll in the app. The sign-in screen then says "Session expired. Please sign in again." This applies to everyone who
signs in to the app, including owners, riders, suppliers and the Console, not to shoppers on your website.
Sales saved offline and not yet sent stay on the device and are sent after you sign in again. A signed-out
phone gets no order alerts until someone signs in on it.

### 6.2 Joining an existing company

1. The owner or an administrator invites you with your email address.
2. Open the invitation email, or the app's invitation screen, and choose **Join a business**.
3. Sign in with the invited email, or Continue with Google with that email. The invitation works
   only for that email: a Google account with another email is signed out again with a message.
4. Your role decides what you see. A new member sees only the screens their role allows.

A person can belong to more than one company. The company and branch you are in are shown on
the screen, and you can switch between them. Switching changes everything on screen.

The owner (or anyone with `staff.update`) can let a worker into more branches of the same company from
the worker's record in **Workers** → **Branches they can work in** (not yet in a release; migration
`20261231070`). The worker then taps the branch name at the top and picks a branch; there is no need to
sign out. They keep the same role in each branch, and count once on the plan's team limit.

### 6.3 Offline use

Sales are recorded on the device when the connection drops and are sent when it returns. Credit
sales and money matters wait for a connection. The screen shows when a sale is waiting to send.
A sale that is waiting is not yet in the books or the reports.

## 7. Web address for customers

Each company can publish a customer website from the **Website** screen. The address is set
there. Customers can order, pay with M-Pesa, Airtel Money or card, and see their own orders. Orders are
taken only once the shop takes one of these online (Settings > Payments & connections; migration
`20261231104`, not yet in a release), and a new shop offers pickup until delivery is turned on.
A customer account is separate for each company, even when the email is the same.

## 8. Test system

A separate test system exists for trying new versions before they reach the shops. It uses its
own database, and its app is called **Denso POS Test**. Test data is not live data. Do not enter real
sales into the test system. Use it only if you are asked to test a new release.

Test payments (M-Pesa sandbox, **Send a test payment**, Airtel test mode, Paystack test keys, KRA's
test system) exist only in Denso POS Test. The live Denso POS app does not offer them (not yet in a release).

## 9. If something goes wrong on the first day

| Symptom | What to check |
|---|---|
| The verification code never arrives | Spam folder; then ask an administrator to check Email → Logs |
| "This email is already registered" | Use Sign in, or Forgot password. A sign-up never confirmed with the code is removed after 7 days, then the email can sign up again (from the next release) |
| "You've asked for 6 codes for this email in the last hour" | Use the newest code already sent (check spam). The message says how long until another can be sent (from the next release) |
| The company list is empty after sign-in | You may not have been invited to any company. Ask the owner to invite your email |
| A screen is missing from the menu | Your role does not include it, or the plan does not include its module. The [Screen reference](generated/screens.md) lists what each screen needs |
| Payment methods are missing at the till | They are switched off in Settings → Payment methods |
| Sales do not send after going offline | Reconnect, then wait for the sync message. Do not reinstall: unsent sales stay on the device until they send |

When the problem is not listed here, use the in-app support
message. The platform operator sees problem reports from the app.
