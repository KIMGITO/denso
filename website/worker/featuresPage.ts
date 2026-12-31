// denso.co.ke/features: the app's selling points, one section each (owner, 2026-12-31): the problem
// it solves, how it helps, three or four plain facts and one of the owner's pictures (drawn in the
// style of /milk-bars, prepared by website/scripts/prepare-feature-art.py). Same cream, type, green and
// header as the other pages, no boxed cards: text and picture sit on the page. Ordered by what a
// shop owner and a search for a POS in Kenya look for first. Only what the app does in a release:
// each section names the code that proves it (`proof`); a section whose proof goes away is cut.
// The owner chose (2026-12-31) to show cart reminders, back-in-stock emails and KRA eTIMS as features,
// not as "coming soon". No prices (only /plans shows them). No scripts.
import { PlatformSite, PublicPlans, brandName, trialSentence } from './platformLayout';
import { Question, SellSection, sellingPageHtml } from './sellingLayout';

export type Feature = SellSection;

export const FEATURES: Feature[] = [
  { id: 'point-of-sale', name: 'POS till', title: 'Scan, sell and hand over a receipt in a few taps',
    text: ['When the queue is long, every slow sale costs you a customer. The cashier scans the bar code with a scanner or the phone camera, or types the first letters of a product, sets the quantity and picks how the customer pays. The receipt prints at once, or goes to the customer by WhatsApp or email.',
      'If someone runs back for the bread they forgot, put their sale on hold, serve the next person and open it again when they return. Discounts, the customer\'s account and delivery are added on the same screen, so nobody leaves the till to finish a sale.'],
    points: ['Bar code scanner, phone camera or search by name', 'Hold a sale and open it again later', 'Sell by the piece, kilo or litre, such as 1.5 kg', 'Receipts on Bluetooth, Wi-Fi or USB printers, as PDF, WhatsApp or email', 'Keyboard shortcuts for each payment method on a computer'],
    pic: 'f-queue', alt: 'A cashier scanning a product at a tablet till while three customers wait in a short line',
    proof: 'src/features/POSView.tsx (held sales, ScanProductsSheet with CodeCamera), QTY_DECIMALS, receipt printing (ba77ea6c), pay keys in src/utils/shortcuts.ts' },
  { id: 'mpesa-payments', name: 'M-Pesa POS', title: 'Every M-Pesa sale is saved with its transaction code',
    text: ['In a busy shop a customer can show an old M-Pesa message, or a sale can be marked as paid when no money came in. Denso POS will not save an M-Pesa, Airtel Money or bank sale without its transaction code, and once the sale is saved nobody can change that code.',
      'With your till number connected, money that arrives without a matching sale is not lost. It waits on the Unclaimed Payments list until someone links it to the right sale or to the right customer\'s account. Cash, card and credit go through the same till, so each shift ends with a total for every payment method.'],
    points: ['Cash, M-Pesa, Airtel Money, card, bank and credit', 'Payment prompts sent to the customer\'s phone', 'Unclaimed till payments matched to a sale or a customer', 'Totals per payment method for every shift'],
    pic: 'f-payment-code', alt: 'A customer showing a payment on her phone while the till confirms the same payment code',
    proof: 'MONEY_METHODS in src/utils/paymentMethods.ts, payment code check (20261217001_sale_payment_proof.sql), Unclaimed Payments (20261213001), till prompts, shift report totals' },
  { id: 'offline-pos', name: 'Offline POS', title: 'Sell through a network cut, and the sales upload later',
    text: ['Mobile data drops, the router restarts, the power goes and the Wi-Fi goes with it. In many apps that means the queue stops. Denso POS keeps the sale on the device instead, the cashier carries on serving, and the app shows that sales are waiting to be sent.',
      'When the connection is back, the waiting sales upload by themselves. Each one carries its own reference and the database refuses a second copy, so a sale sent twice is still counted once. Credit sales and other money movements wait for the connection, so a customer\'s balance is never guessed.'],
    points: ['Cash and mobile money sales while offline', 'Uploads by itself when you are back online', 'A sale is never counted twice'],
    pic: 'f-offline', alt: 'A kiosk still selling with the internet off, three sales waiting to send',
    proof: 'offline sales outbox (src/services/offline/salesOutbox.ts, states waiting and needs_attention), one reference per sale refused twice by the database' },
  { id: 'inventory-management', name: 'Inventory management', title: 'Stock counts that match the shelf, and a warning before you run out',
    text: ['Most stock losses are found weeks late, when the shelf is empty or the count is short. In Denso POS every sale, delivery, return and transfer changes the stock as it happens, and each change is kept in Stock History. The daily and monthly stock report shows what you opened with, where it went and what is left.',
      'Set a low-stock level for each product and the app warns you before it runs out. From the alert, one tap asks your chosen supplier for more, and receiving their delivery adds it to stock at its cost. Restaurants keep kitchen ingredients and recipes too, so each dish sold takes its ingredients from stock.'],
    points: ['Low-stock levels per product, with alerts', 'One-tap stock requests to your supplier', 'Stock History for every change', 'Daily and monthly stock report per product', 'Purchases, supplier bills and returns, with approval limits', 'Recipes and kitchen ingredients for restaurants'],
    pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert for cooking oil while the supplier arrives with boxes',
    proof: 'minStock in src/types.ts, src/features/InventoryView.tsx, Ask supplier (src/services/supplierStockRequests.ts), receive_purchase, Stock History, Stock Report, Ingredients and Recipes screens' },
  { id: 'shift-reports', name: 'Shift reports', title: 'See each shift\'s sales, cash and mobile money from wherever you are',
    text: ['When you are not at the counter, the questions are always the same: what was sold, and is all the money there? Every sale names the worker who made it. When a shift ends, its report is worked out from that shift\'s own sales and sent to the owners, with a total for each payment method, so the cash in the drawer can be checked against the figure.',
      'Copy the report into WhatsApp in one tap. The Audit Log keeps a record of who changed a product, a customer, a supplier or a category, and an owner can undo the change or bring back what was removed.'],
    points: ['Every sale names who served', 'A report for every shift, sent to the owners', 'Cash and mobile money totals to check the drawer', 'Audit Log with undo'],
    pic: 'f-owner-away', alt: 'A shop owner at home on her sofa reading the closing report on her phone',
    proof: 'staffName in src/features/SalesView.tsx, finishShift in src/services/shiftReport.ts, Copy in src/components/EndShiftModal.tsx, Audit Log undo (344f718e)' },
  { id: 'customer-credit', name: 'Customer credit', title: 'Customer debts recorded with every sale, and collected by mobile money',
    text: ['Selling on credit keeps regular customers, but a paper debt book gets lost, torn or argued over. In Denso POS a credit sale goes straight to the customer\'s account. Their page shows every purchase, every payment and what they owe today.',
      'To collect, send an M-Pesa or Airtel Money payment request to the customer\'s phone, or email them an invoice or a statement. Money a customer pays ahead sits in their wallet and pays their next debt by itself.'],
    points: ['Credit sales go to the customer\'s account', 'One list of who owes you and how much', 'Payment requests to the customer\'s phone', 'Invoices and statements by email', 'Wallets for money paid ahead'],
    pic: 'f-owed', alt: 'A shopkeeper checking who owes him on his phone while a customer pays her debt on hers',
    proof: 'customer ledger and wallets (src/features/customers/, wallet pays debt trigger 20261109005), invoices (src/components/invoices/), Payment Prompts screen' },
  { id: 'accounting-kra', name: 'Accounting and KRA', title: 'Profit, balance sheet and KRA files, built from your daily sales',
    text: ['Many small businesses only learn whether they made money when they sit down with a bookkeeper at the end of the year. Denso POS keeps double-entry books for you. Each sale, expense, supplier payment and debt payment is posted the moment it is recorded, and the figures on screen come from the same records as the books.',
      'Open Finance on any day for the profit and loss, the balance sheet and the trial balance. Every plan builds a monthly sales file for KRA iTax from every sale and refund. With the eTIMS add-on, each sale is sent to KRA as it happens, through DigiTax, a KRA-approved integrator.'],
    points: ['Profit and loss, balance sheet and trial balance', 'Expenses and petty cash posted to the books', 'A monthly sales file for KRA iTax on every plan', 'KRA eTIMS add-on: each sale sent to KRA as it happens'],
    pic: 'f-books', alt: 'A business owner at her desk with a laptop showing profit going up and the paper ledger beside it',
    proof: 'src/features/AccountingView.tsx (profitAndLoss, balanceSheet, trial balance), acc_post_source, src/services/kra/kraService.ts, eTIMS through DigiTax (ec86be2c)' },
  { id: 'online-shop', name: 'Online shop', title: 'An online shop that uses the same products, prices and stock as your till',
    text: ['Customers look on their phones before they come in, and many would rather order and have it delivered. Every business on Denso POS gets its own shop website. Products, pictures and prices come from the till, so there is no second list to keep up, and you design the pages and publish them when they are ready.',
      'Customers pay by M-Pesa prompt or card. While they pay, their items are held so the stock can\'t be sold twice, and the order arrives in the app to be packed and delivered. If a customer leaves items in the cart, the shop sends a reminder email, and customers who asked are told by email when a product is back in stock.'],
    points: ['Your own shop website, on your own web address if you have one', 'The same prices as in the shop', 'M-Pesa prompt and card checkout', 'Cart reminder and back-in-stock emails'],
    pic: 'f-online-shop', alt: 'A customer ordering groceries on her phone and the order arriving at the shop\'s till',
    more: { href: '/online-shop', label: 'More about the online shop' },
    proof: 'website/ storefront and checkout, Website screen (draft and publish, 20261206002), src/features/OnlineStoreView.tsx, stock hold (20261218001), own domain (src/utils/tenantHost.ts), cart reminder and back-in-stock emails (e2337bc5)' },
  { id: 'delivery-management', name: 'Deliveries and riders', title: 'Delivery orders, riders and rider pay kept in one place',
    text: ['Delivery orders often live in phone calls and chats, and it is easy to lose track of what left, who took it and what the rider is owed. In Denso POS each delivery is part of a trip, with a rider and an area. At the till you choose whether the customer pays the delivery fee, the rider collects it, or it is free.',
      'The rider\'s pay is counted as spending on the day it is owed, whether you pay that evening or at the end of the week, so your profit is right. Customers who take the same order on fixed days, like milk every morning, are set up once as regular orders, and each delivery becomes one sale.'],
    points: ['Trips, riders and delivery areas', 'Delivery fee paid by the customer, collected by the rider, or free', 'Rider pay recorded on the day it is owed', 'Regular orders on fixed days'],
    pic: 'f-delivery', alt: 'A rider on a motorbike following a route with two stops, one already delivered',
    proof: 'Deliveries screen (trips 20261130001, zones), delivery modes at the till (20261125001), rider pay (20261130004_rider_pay_bills.sql), src/features/RegularOrdersView.tsx' },
  { id: 'loyalty-points', name: 'Loyalty and promotions', title: 'Loyalty points, promo codes and referrals, in the shop and online',
    text: ['Most customers buy from more than one shop, so a small reason to come back matters. Customers earn points on what they pay and on debts they repay, and use them on a later purchase. You decide what the points are worth, and they are never paid out as cash.',
      'Promo codes work at the till and on your shop website. With referrals, a customer shares their code, and both they and the friend they bring get a reward. You can also run adverts on your own website and see how each one did.'],
    points: ['Points on purchases and on debts repaid', 'Promo codes at the till and online', 'Rewards for both sides of a referral', 'Adverts and their results on your website'],
    pic: 'f-customers-back', alt: 'A happy customer showing her points on her phone, with the friend she brought to the shop',
    proof: 'src/features/PromotionsView.tsx (points 20261108002, promo codes, referrals 20261126001-003), src/features/marketing/' },
  { id: 'staff-permissions', name: 'Staff and permissions', title: 'Give each worker only the screens they need',
    text: ['A cashier needs the till, a rider needs deliveries and a manager needs stock. Few of them need the books or the right to change prices. Each worker has a role, and the role decides what they see and what they can do. The database checks every permission, so a worker can\'t get round it from another device or the website.',
      'Workers clock in and out on the app, and their hours are added up for each period. A purchase above a role\'s limit waits for approval, and the app names who can approve it.'],
    points: ['Roles for cashier, rider, manager and more, each one changeable', 'Clock in and out, with hours per period', 'Approval limits for buying'],
    pic: 'f-team', alt: 'A cashier, a rider and a manager standing together in a shop, each with their own name badge',
    proof: 'Roles screen and has_permission in RLS (20261130006), Shift (clock in, hours panel), approval limits in Buying (20261221001)' },
  { id: 'multi-branch', name: 'Multi-branch POS', title: 'Run several branches as one business, and move stock between them',
    text: ['When you open a second shop, you need to know how each one is doing without driving between them. Each branch keeps its own stock, sales and prices, and you switch from one to another in a tap.',
      'To move stock, one branch sends it at cost and the other confirms what arrived, so goods on the way are never lost from the books. You can add branches up to your plan\'s limit.'],
    points: ['Its own stock, sales and prices for each branch', 'Stock transfers at cost, confirmed on arrival', 'Transfers report by product'],
    pic: 'f-branches', alt: 'Two shops on a map, Town and Estate, with a box of stock moving between them',
    proof: 'branch prices (cart re-prices on branch change), onBranchChange (src/stores/), Stock Transfers screen with By product tab (20261111003, 20261130003), plan branch limit' },
  { id: 'business-advice', name: 'Business advice', title: 'Kim, an assistant that explains your own figures',
    text: ['Reports help only if someone reads them. On Home, Kim goes through your sales, stock and spending and tells you what is going well, what is weak and what to try next. The app works out every figure from your books, and Kim explains them.',
      'Ask Kim questions in plain words, such as which products sold best last month, and get short advice on your promotions and your spending.'],
    points: ['Strengths and weak spots on Home', 'Questions about your business in plain words', 'Advice on promotions and spending'],
    pic: 'f-advisor', alt: 'A shop owner reading on her tablet that bread is the top seller and juice is slow',
    proof: 'Home advisor (src/features/home/, bi-analyze, appFacts.ts), Assistant (chat), area advisors (area-advisor)' },
  { id: 'devices', name: 'Android, Windows and web', title: 'Runs on the phone, tablet or computer you already have',
    text: ['You don\'t need to buy a special POS machine. Denso POS runs on Android phones and tablets, on Windows and Linux computers and in any web browser, and they all show the same stock and sales because they work from one set of records.',
      'It prints on 58 mm and 80 mm receipt printers over Bluetooth, Wi-Fi or USB, opens the cash drawer on a new cash sale, and works with bar code scanners. Your records are backed up safely.'],
    points: ['Android, Windows, Linux and the web', '58 mm and 80 mm receipt printers', 'Cash drawer and bar code scanner', 'Records backed up safely'],
    pic: 'f-devices', alt: 'A phone, a tablet and a laptop on a shop counter, all showing the same till',
    more: { href: '/download', label: 'Get the app' },
    proof: 'android/, src-tauri/ (Windows, Linux), web build; printers and cash drawer (src/services/printer/, ba77ea6c); backups (backup-runner/)' },
];

/** Questions a search for these features asks, answered from the sections above (not the ones on /help). */
export const QUESTIONS: Question[] = [
  { q: 'Can I see my shop from my phone when I am away?', a: 'Yes. Sign in on your phone to see sales as they happen, and at the end of every shift its report goes to the owners.' },
  { q: 'Can I see what each worker sold?', a: 'Yes. Every sale names the person who made it, each shift has its own report, and the Audit Log shows who changed what.' },
  { q: 'How does it check M-Pesa payments?', a: 'Every M-Pesa, Airtel Money and bank sale needs its payment code, and the code can\'t be changed afterwards. Till payments with no sale wait in one list until they are matched.' },
  { q: 'Can my customers order online?', a: 'Yes. Your products and prices from the till go on your own website, customers pay by M-Pesa or card, and the order arrives in the app.' },
  { q: 'Can I run more than one branch?', a: 'Yes, up to your plan\'s number of branches. Each has its own stock and sales, and stock moves between them at cost.' },
];

export function featuresPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  return sellingPageHtml({
    path: '/features', crumb: 'Features', jump: true,
    title: `POS Features in Kenya: M-Pesa, Stock, Books, Offline - ${name}`,
    description: `A fast till with M-Pesa code checks, stock alerts, customer debts, books with KRA eTIMS, an online shop and deliveries. Works offline.${trialSentence(plans)}`,
    eyebrow: `${name} features`, h1: ['Everything your shop needs.', 'Nothing confusing.'],
    lead: 'One app for your till, stock, money, customers and online shop. It takes M-Pesa, runs on the phone, tablet or computer you already have, and keeps selling when the internet drops.',
    hero: { pic: 'f-hero', alt: 'A shop owner completing a sale on a tablet till while a customer\'s payment shows as paid' },
    sections: FEATURES, questions: QUESTIONS, questionsHeading: 'Questions about the features',
  }, plans, siteUrl, site);
}
