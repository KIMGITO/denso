// The platform's pages for one kind of business (owner, 2026-12-31): rebuilt in the layout of
// /features (sellingLayout.ts), with sections written for that business instead of the mock-ups'
// "a day in your shop" cards. Each section says what the app does for that kind of business, in
// two paragraphs, with plain facts and a picture; each names the code that proves it (`proof`).
// Only what the app does: chemists record shelf life but get no expiry alerts, restaurants have
// recipes and ingredients but no table plan, and the pages say so where a buyer would ask.
// The heroes of shops, milk bars, chemists and restaurants are the mock-ups' own pictures
// (cut-platform-art.py), faded at the edges; the other kinds use the owner's feature pictures.
// No prices (only /plans shows them). No scripts.
import { PlatformSite, PublicPlans, brandName, trialSentence } from './platformLayout';
import { Question, SellSection, SellingPage, sellingPageHtml } from './sellingLayout';

interface BusinessPage {
  path: string;
  /** What people search for, the start of the title. */
  title: string;
  description: (name: string) => string;
  crumb: string;
  eyebrow: string;
  h1: [string, string];
  lead: string;
  hero: SellingPage['hero'];
  sections: SellSection[];
  questions: Question[];
}

/** Sections several kinds of business share, in words that fit them all. */
const OFFLINE = (id: string, rush: string): SellSection => ({
  id, name: 'Offline POS', title: 'Keep selling when the network goes',
  text: [`A network cut during ${rush} should not stop the till. Denso POS keeps each sale on the device, the cashier carries on serving, and the app shows that sales are waiting to be sent.`,
    'When the connection is back, the waiting sales upload by themselves. Each one carries its own reference and the database refuses a second copy, so nothing is counted twice. Credit sales wait for the connection, so a customer\'s balance is never guessed.'],
  points: ['Sell with no internet', 'Sales upload by themselves', 'Never counted twice'],
  pic: 'f-offline', alt: 'A kiosk still selling with the internet off, three sales waiting to send',
  proof: 'src/services/offline/salesOutbox.ts',
});

const CLOSING = (id: string, what: string): SellSection => ({
  id, name: 'Shift reports', title: 'Check each shift\'s money from wherever you are',
  text: [`At closing you need to know that ${what} add up. Each shift's report is worked out from that shift's own sales, with a total for cash, M-Pesa, card and credit, and it is sent to the owners when the shift closes.`,
    'Every sale names the worker who made it, so a shortage can be traced to a shift. Copy the report into WhatsApp in one tap, and see in the Audit Log who changed a price or a product.'],
  points: ['Totals per payment method', 'Every sale names who served', 'Report sent to the owners', 'Audit Log of changes'],
  pic: 'f-owner-away', alt: 'A shop owner at home on her sofa reading the closing report on her phone',
  proof: 'finishShift in src/services/shiftReport.ts, staffName in src/features/SalesView.tsx, Audit Log',
});

const ONLINE = (id: string, who: string): SellSection => ({
  id, name: 'Online shop', title: 'Take orders on your own shop website',
  text: [`${who} Your products, pictures and prices come from the till, so there is no second list to keep up, and you publish the pages when they are ready.`,
    'Customers pay by M-Pesa prompt or card. Their items are held while they pay, the order arrives in the app to be packed, and a rider can take it to the door. Customers who leave items in the cart get a reminder email.'],
  points: ['The same prices as the till', 'M-Pesa prompt and card checkout', 'Orders arrive in the app', 'Cart reminder and back-in-stock emails'],
  pic: 'f-online-shop', alt: 'A customer ordering on her phone and the order arriving at the shop\'s till',
  more: { href: '/online-shop', label: 'More about the online shop' },
  proof: 'website/ storefront and checkout, src/features/OnlineStoreView.tsx, stock hold (20261218001), e2337bc5',
});

const BOOKS = (id: string, extra: string): SellSection => ({
  id, name: 'Accounting and KRA', title: 'Profit, books and KRA files from your daily sales',
  text: [`${extra} Every sale, expense, supplier payment and debt payment is posted to double-entry books as it happens, and Finance shows the profit and loss, the balance sheet and products by profit on any day.`,
    'Every plan builds a monthly sales file for KRA iTax from every sale and refund. With the eTIMS add-on, each sale is sent to KRA as it happens, through DigiTax, a KRA-approved integrator.'],
  points: ['Profit and loss and balance sheet', 'Products by profit', 'Monthly iTax sales file', 'KRA eTIMS add-on'],
  pic: 'f-books', alt: 'A business owner at her desk with a laptop showing profit going up and the paper ledger beside it',
  proof: 'src/features/FinanceView.tsx (products by profit), src/features/AccountingView.tsx, acc_post_source, src/services/kra/kraService.ts, ec86be2c',
});

const PAGES: BusinessPage[] = [
  {
    path: '/retail-shops', title: 'Shop and Mini-mart POS System in Kenya', crumb: 'Shops and mini-marts', eyebrow: 'POS for shops and mini-marts',
    description: (name) => `Sell with bar codes, keep stock right, replace the debt book and check cash and M-Pesa at closing. ${name} keeps your shop selling when the internet drops.`,
    h1: ['Sell faster, keep stock right', 'and collect what customers owe.'], lead: 'Stop guessing stock. Know what sold, what is left, and who owes you.',
    hero: { pic: 'duka-hero', alt: 'A shop counter with a till and a basket of unga, vegetables and cooking oil', soft: true },
    sections: [
      { id: 'shop-till', name: 'Shop POS till', title: 'Serve the queue with bar codes, search and every way to pay',
        text: ['A mini-mart queue moves at the speed of the slowest sale. Scan the bar code with a scanner or the phone camera, or type the first letters of the product. Loose goods such as sugar or rice sell by the kilo, to one decimal.',
          'The customer pays by cash, M-Pesa, Airtel Money or card, and an M-Pesa sale is only saved with its transaction code. The receipt prints on a small Bluetooth or USB printer, or goes to the customer\'s WhatsApp.'],
        points: ['Bar code scanner or phone camera', 'Loose goods by the kilo, such as 2.5 kg', 'M-Pesa sales saved with their code', 'Receipts printed or sent by WhatsApp'],
        pic: 'f-queue', alt: 'A cashier scanning a product at a tablet till while customers wait in a short line',
        proof: 'src/features/POSView.tsx, ScanProductsSheet, QTY_DECIMALS, 20261217001_sale_payment_proof.sql' },
      { id: 'shop-stock', name: 'Stock control', title: 'Know which shelves are running low before customers notice',
        text: ['Unga, cooking oil, sugar and bread sell every day, and an empty shelf sends the customer next door. Give each product its own low-stock level and the app warns you while there is still time to order. One tap sends the request to your supplier.',
          'Every sale and every delivery changes the count as it happens. The daily stock report shows what each product opened with, what sold, what came in and what is left, so a shortage shows up the same day, not at the end of the month.'],
        points: ['Low-stock level per product', 'Stock requests sent to your supplier', 'Daily and monthly stock report', 'Stock counts and write-offs in the books'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert for cooking oil while the supplier arrives with boxes',
        proof: 'minStock, src/services/supplierStockRequests.ts, Stock Report, stock losses in the books (get_stock_losses)' },
      { id: 'shop-credit', name: 'Customer credit', title: 'Replace the debt book with accounts nobody can argue with',
        text: ['Regular customers take goods on credit and pay at the end of the week or the month. A credit sale goes straight to that customer\'s account with the date and the items, and their balance is always up to date.',
          'When it is time to collect, send a payment request to their phone or email a statement, and the payment clears the debt as soon as it is recorded. One screen lists who owes you and how much.'],
        points: ['Credit sales on the customer\'s account', 'Statements by email', 'M-Pesa payment requests', 'One list of all debts'],
        pic: 'f-owed', alt: 'A shopkeeper checking who owes him on his phone while a customer pays her debt on hers',
        proof: 'src/features/customers/, Payment Prompts screen, statements by email' },
      CLOSING('shop-closing', 'the cash in the drawer and the M-Pesa on your till'),
      OFFLINE('shop-offline', 'the evening rush'),
      ONLINE('shop-online', 'Customers in your estate can order from their phones on your own shop website.'),
    ],
    questions: [
      { q: 'Can I run a small shop on one phone?', a: 'Yes. Install the app on an Android phone, add your products and start selling. A tablet, a computer or a receipt printer can be added later.' },
      { q: 'Can customers buy on credit?', a: 'Yes. A credit sale goes to the customer\'s account, and you can send them a statement or an M-Pesa payment request when it is time to pay.' },
      { q: 'Does it work when the internet goes off?', a: 'Yes. Sales are kept on the device and upload by themselves when you are back online. Credit sales wait for the connection.' },
    ],
  },
  {
    path: '/milk-bars', title: 'Milk Bar POS System in Kenya', crumb: 'Milk bars', eyebrow: 'POS for milk bars and dairies',
    description: (name) => `Record litres received, sell by the litre with cash or M-Pesa, deliver to regular customers and see the milk left at closing. ${name} for milk bars.`,
    h1: ['Litres in, litres sold,', 'and the milk left at closing.'], lead: 'Litres sold, milk left, cash, M-Pesa and debts, in one closing report.',
    hero: { pic: 'milk-hero', alt: 'A milk bar with milk cans, bottles, yoghurt cups and a till', soft: true },
    sections: [
      { id: 'milk-deliveries', name: 'Milk deliveries', title: 'Record the litres that arrive each morning as stock',
        text: ['Fresh milk arrives early, often from more than one supplier, and the amount changes from day to day. Record each delivery as a purchase in litres, and the litres go straight into stock at the price you paid.',
          'Each supplier\'s bill stays on their account until you pay it, and the payment is recorded with the money it moved. You always know what you owe each supplier and how much milk came in this week.'],
        points: ['Litres received recorded as stock', 'Supplier bills and payments', 'What you owe each supplier'],
        pic: 'f-low-stock', alt: 'A shop owner checking stock on her phone while a supplier arrives with a delivery',
        proof: 'receive_purchase, supplier bills in Buying (src/features/BuyingView.tsx)' },
      { id: 'milk-selling', name: 'Selling by the litre', title: 'Sell by the litre, half litre or cup, with cash or M-Pesa',
        text: ['Most milk sells loose. The till takes quantities such as 0.5 L or 1.5 L, and you can also set up fixed items for a cup of mala, a packet of yoghurt or a 500 ml bottle.',
          'Customers pay by cash, M-Pesa or Airtel Money in the same till, and every M-Pesa sale is saved with its transaction code, so the evening count matches what reached your till.'],
        points: ['Quantities to one decimal, such as 1.5 L', 'Fixed items for cups, bottles and packets', 'M-Pesa sales saved with their code'],
        pic: 'f-payment-code', alt: 'A customer showing a payment on her phone while the till confirms the same payment code',
        proof: 'QTY_DECIMALS (20261130007_quantity_one_decimal.sql), 20261217001_sale_payment_proof.sql' },
      { id: 'milk-regular-orders', name: 'Regular customers', title: 'Deliver to regular customers every morning, and bill them once',
        text: ['Homes, hotels and schools take the same milk on fixed days. Set them up once as regular orders, with the amount for each weekday, and the app tells you what to deliver each morning.',
          'Each delivery becomes one sale. Customers who pay weekly or monthly have it on their account, and you can send a statement or a payment request when it is time to pay.'],
        points: ['An amount for each weekday', 'One sale per delivery', 'Weekly or monthly accounts'],
        pic: 'f-delivery', alt: 'A rider on a motorbike following a route with two stops, one already delivered',
        proof: 'src/features/RegularOrdersView.tsx (20261130005), credit for weekly and monthly customers (20261125001)' },
      { id: 'milk-left', name: 'Milk left at closing', title: 'See litres sold, money taken and milk left before you close',
        text: ['Milk spoils, so you need to know each evening how much is left. The daily stock report shows each product\'s opening stock, what came in, what sold and what is left, in litres.',
          'The shift report adds the money: the sales and the total for cash, M-Pesa and credit. It goes to the owners when the shift closes, so you can check from home.'],
        points: ['Opening, sold and left per product', 'Totals per payment method', 'Shift report on your phone'],
        pic: 'f-owner-away', alt: 'A shop owner at home on her sofa reading the closing report on her phone',
        proof: 'daily stock report (src/features/StockReportView.tsx, 20261130003), src/services/shiftReport.ts' },
      OFFLINE('milk-offline', 'the morning rush'),
    ],
    questions: [
      { q: 'Can I sell half a litre?', a: 'Yes. Quantities take one decimal, so 0.5 L and 1.5 L sell at the litre price.' },
      { q: 'Can I record milk from several farmers?', a: 'Yes. Add each farmer as a supplier. Each delivery is a purchase in litres, with its own bill and payments.' },
      { q: 'Can regular customers pay at the end of the month?', a: 'Yes. Their deliveries go on their account, and you send a statement or a payment request when the month ends.' },
    ],
  },
  {
    path: '/chemists', title: 'Chemist and Pharmacy POS System in Kenya', crumb: 'Chemists', eyebrow: 'POS for chemists and pharmacies',
    description: (name) => `Find medicines by bar code or name, keep stock and shelf life on record, limit what staff see and know your profit per product. ${name} for chemists.`,
    h1: ['Every medicine counted,', 'every sale named.'], lead: 'Bar codes, shelf life, staff sales and profit per product.',
    hero: { pic: 'chem-hero', alt: 'A chemist shop with shelves of medicines, a stock alert and a till', soft: true },
    sections: [
      { id: 'chemist-stock', name: 'Medicine stock', title: 'Know which medicines are running low, with shelf life on record',
        text: ['A chemist carries hundreds of small items, and running out of a common medicine sends patients elsewhere. Each product has its own low-stock level, and the app warns you before the shelf is empty. One tap asks your supplier to restock.',
          'For products that expire, record the shelf life in days on the product. Stock counts and write-offs are recorded in the books, so stock lost to damage or expiry shows as a loss you can see.'],
        points: ['Low-stock alerts per product', 'Shelf life recorded per product', 'Counts and write-offs in the books'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes',
        proof: 'minStock and expiryDays (src/features/InventoryView.tsx), get_stock_losses' },
      { id: 'chemist-till', name: 'Pharmacy till', title: 'Find a product fast by bar code or name',
        text: ['Customers often know a brand name, not where it sits on the shelf. Search by the first letters or scan the bar code, add the quantity and take payment by cash, M-Pesa, Airtel Money or card.',
          'Every sale is saved with the worker\'s name, and an M-Pesa sale only with its transaction code. Receipts print on a small printer or go to the customer by WhatsApp or email.'],
        points: ['Search by name or scan the bar code', 'Cash, M-Pesa, Airtel Money and card', 'Receipts printed or sent'],
        pic: 'f-queue', alt: 'A cashier scanning a product at a tablet till while customers wait',
        proof: 'src/features/POSView.tsx, ScanProductsSheet, 20261217001_sale_payment_proof.sql' },
      { id: 'chemist-staff', name: 'Staff and permissions', title: 'Let staff sell without giving them the books',
        text: ['Staff need the till and the stock, not the profit figures or the power to change prices. Each worker\'s role decides what they see and what they can do, and the database itself enforces it.',
          'Workers clock in and out, every sale names who made it, and the Audit Log shows who changed a price or a product. The owner can undo a change or bring back what was removed.'],
        points: ['Roles that limit screens and actions', 'Clock in and out', 'Audit Log with undo'],
        pic: 'f-team', alt: 'A cashier, a rider and a manager standing together in a shop, each with a name badge',
        proof: 'has_permission in RLS (20261130006), Shift, Audit Log undo (344f718e)' },
      BOOKS('chemist-profit', 'Some lines sell a lot but earn little.'),
      CLOSING('chemist-closing', 'the cash and M-Pesa'),
    ],
    questions: [
      { q: 'Does it track expiry dates?', a: 'Each product records its shelf life in days. The app does not warn you before a date, so check expiring stock when you count.' },
      { q: 'Can I see profit per product?', a: 'Yes. Finance lists products by profit, from what each one sold for and what it cost.' },
      { q: 'Can staff change prices?', a: 'Only if their role allows it. The database checks the role on every change.' },
    ],
  },
  {
    path: '/restaurants', title: 'Restaurant POS System in Kenya', crumb: 'Restaurants', eyebrow: 'POS for restaurants and cafés',
    description: (name) => `Recipes that take ingredients from stock, fast orders with cash or M-Pesa, online orders with your own riders and a report at closing. ${name} for restaurants.`,
    h1: ['Every plate sold takes', 'its ingredients from stock.'], lead: 'From morning prep to closing, Denso keeps your kitchen, till and stock in step.',
    hero: { pic: 'r-tab-scene', alt: 'A small restaurant with a counter, a cook and a waiter serving customers', soft: true },
    sections: [
      { id: 'restaurant-recipes', name: 'Recipes and ingredients', title: 'Each dish sold takes its ingredients from kitchen stock',
        text: ['In a kitchen, the stock that matters is rice, flour, oil and tomatoes, not plates. Keep ingredients in their own list, write a recipe for each dish with the amounts for one batch, and every dish sold takes its ingredients from stock.',
          'Ingredients never show on the till or the website and have their own permissions, so a cashier sells chapati without seeing the flour. When a product for sale, such as milk, is used for cooking, move it to the kitchen and the books stay equal to the shelf.'],
        points: ['Recipes per batch', 'Ingredients taken by each dish sold', 'Kitchen stock kept off the till', 'Production batches'],
        pic: 'r-chef', alt: 'A cook stirring a pot in the kitchen', soft: true,
        proof: 'Ingredients and Recipes screens (src/features/ProductionBOMView.tsx), dishes made to order' },
      { id: 'restaurant-orders', name: 'Restaurant till', title: 'Ring up orders quickly at the counter',
        text: ['At lunch, orders come fast. Tap the dishes, change the quantities, hold an order while the customer decides, and take cash, M-Pesa, Airtel Money or card in the same till.',
          'Receipts print on a small printer or go by WhatsApp. Every sale names the worker who made it, so each waiter\'s or cashier\'s sales are on their shift report.'],
        points: ['Held orders', 'Every way to pay in one till', 'Sales per worker'],
        pic: 'r-waiter', alt: 'A waiter serving two customers at a table', soft: true,
        proof: 'src/features/POSView.tsx (held sales), src/services/shiftReport.ts' },
      { id: 'restaurant-delivery', name: 'Food delivery', title: 'Take delivery orders online and send them with your own riders',
        text: ['Customers order from your own website and pay by M-Pesa or card, and the order arrives in the app to be cooked and packed.',
          'Each delivery is part of a rider\'s trip. The delivery fee is paid by the customer, collected by the rider or free, and the rider\'s pay is counted on the day it is owed, so your profit is right.'],
        points: ['Online orders paid by M-Pesa or card', 'Trips and riders', 'Rider pay on the day it is owed'],
        pic: 'f-delivery', alt: 'A rider on a motorbike following a route with two stops, one already delivered',
        proof: 'src/features/OnlineStoreView.tsx, Deliveries (20261130001), rider pay (20261130004)' },
      CLOSING('restaurant-closing', 'the day\'s cash and M-Pesa'),
      OFFLINE('restaurant-offline', 'the lunch rush'),
    ],
    questions: [
      { q: 'Does it work out food costs from recipes?', a: 'Each dish sold takes its ingredients from stock at their cost, so the books show what the food cost you.' },
      { q: 'Does it have a table plan?', a: 'Not yet. Orders are rung up at the counter, and a held order stays open while the customer eats.' },
      { q: 'Can customers order online?', a: 'Yes. They order and pay on your own shop website, and the order arrives in the app.' },
    ],
  },
  {
    path: '/supermarkets', title: 'Supermarket POS System in Kenya', crumb: 'Supermarkets', eyebrow: 'POS for supermarkets',
    description: (name) => `Several tills on one stock, supplier orders with approvals, branches, promotions, books with KRA eTIMS and your own online shop. ${name} for supermarkets.`,
    h1: ['Many tills and branches,', 'one set of stock and books.'], lead: 'Many tills, many branches, one set of books and one online shop.',
    hero: { pic: 'f-queue', alt: 'A cashier scanning a product at a tablet till while customers wait in a short line' },
    sections: [
      { id: 'supermarket-tills', name: 'Several tills', title: 'Run several tills at once, all selling from the same stock',
        text: ['Each till is a phone, tablet or computer with its own cashier signed in. All of them sell from the same stock, so a product sold at one till is gone from the count at the others.',
          'Every sale names its cashier, each shift has its own report with a total for every payment method, and the owner sees all of them. Card payments go through the same till as cash and M-Pesa.'],
        points: ['One stock for every till', 'A report per cashier\'s shift', 'Cash, M-Pesa, Airtel Money and card'],
        pic: 'f-devices', alt: 'A phone, a tablet and a laptop on a shop counter, all showing the same till',
        proof: 'live stock (src/stores/inventoryStore.ts), src/services/shiftReport.ts' },
      { id: 'supermarket-buying', name: 'Buying and suppliers', title: 'Stock counts, supplier orders and approval limits',
        text: ['A supermarket buys from many suppliers and the orders are large. Purchases, supplier bills and returns are kept in Buying, and a purchase above a role\'s limit waits for approval from the person the app names.',
          'Suppliers can have their own login to see your stock requests and send their prices. Low-stock levels, stock counts and write-offs keep the count close to the shelf.'],
        points: ['Purchases, bills and returns', 'Approval limits per role', 'A login for each supplier', 'Low-stock levels and counts'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes',
        proof: 'src/features/BuyingView.tsx, approval limits (20261221001), src/features/SupplierPortalView.tsx' },
      { id: 'supermarket-branches', name: 'Multi-branch POS', title: 'Each branch with its own stock and prices, run as one business',
        text: ['Each branch keeps its own stock, sales and prices, and you switch from one to another in a tap.',
          'To move stock, one branch sends it at cost and the other confirms what arrived, so goods on the way are never lost from the books.'],
        points: ['Own stock and prices per branch', 'Transfers at cost, confirmed on arrival', 'Transfers report by product'],
        pic: 'f-branches', alt: 'Two shops on a map with a box of stock moving between them',
        proof: 'Stock Transfers (20261111003, 20261130003), branch prices' },
      { id: 'supermarket-promotions', name: 'Loyalty and promotions', title: 'Points, promo codes and referrals at every till',
        text: ['Customers earn points on what they pay and on debts they repay, and use them on a later purchase. You decide what the points are worth, and they are never paid out as cash.',
          'Promo codes work at every till and on your shop website, and with referrals both the customer and the friend they bring get a reward.'],
        points: ['Points on purchases', 'Promo codes at the till and online', 'Rewards for both sides of a referral'],
        pic: 'f-customers-back', alt: 'A happy customer showing her points on her phone, with the friend she brought',
        proof: 'src/features/PromotionsView.tsx' },
      BOOKS('supermarket-books', 'A supermarket\'s books are too big to keep by hand.'),
      ONLINE('supermarket-online', 'Many shoppers would rather order online and collect or have it delivered.'),
    ],
    questions: [
      { q: 'How many tills can I run?', a: 'One for each worker your plan allows. Each cashier signs in on their own phone, tablet or computer.' },
      { q: 'Can suppliers see my orders?', a: 'Yes. Each supplier can have a login to see your stock requests and send their prices.' },
      { q: 'Can each branch have its own prices?', a: 'Yes. Prices are set per branch, and the till uses the prices of the branch it is in.' },
    ],
  },
  {
    path: '/beauty-shops', title: 'Beauty Shop and Cosmetics POS System in Kenya', crumb: 'Beauty and cosmetics', eyebrow: 'POS for beauty and cosmetics shops',
    description: (name) => `Hundreds of small products on bar codes, regular customers with points and promo codes, and an online shop with clean product photos. ${name} for beauty shops.`,
    h1: ['Hundreds of small products,', 'and customers who come back.'], lead: 'Know your stock and your regular customers, and sell online too.',
    hero: { pic: 'f-customers-back', alt: 'A happy customer showing her points on her phone, with the friend she brought' },
    sections: [
      { id: 'beauty-stock', name: 'Stock control', title: 'Keep track of every shade, size and brand',
        text: ['A beauty shop has hundreds of small products that look alike and sell at different speeds. Add each one with its own bar code, price and low-stock level, and the app warns you before a best seller runs out.',
          'Every sale and delivery changes the stock as it happens, and the daily and monthly stock report shows which products move and which sit on the shelf.'],
        points: ['A bar code and price per product', 'Low-stock alerts', 'Stock report per product'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes',
        proof: 'src/features/InventoryView.tsx, product codes, Stock Report' },
      { id: 'beauty-loyalty', name: 'Loyalty and promotions', title: 'Give regular customers a reason to come back',
        text: ['Beauty customers come back when they feel known. Each customer\'s page shows what they bought, and they earn points on what they pay. You decide what the points are worth.',
          'Run promo codes at the till and online, reward customers who bring a friend, and run adverts on your own shop website.'],
        points: ['Customer history and points', 'Promo codes at the till and online', 'Referral rewards'],
        pic: 'f-queue', alt: 'A cashier serving customers at a tablet till',
        proof: 'src/features/customers/, src/features/PromotionsView.tsx, src/features/marketing/' },
      { id: 'beauty-online', name: 'Online shop', title: 'An online shop with clean product photos',
        text: ['Beauty products sell on how they look. Take a photo on your phone, and the app can remove the background, so every product shows on a clean white picture in your online shop.',
          'Customers order and pay by M-Pesa or card, and the order arrives in the app. Customers who asked are emailed when a product is back in stock.'],
        points: ['Background removal for product photos', 'M-Pesa and card checkout', 'Back-in-stock emails'],
        pic: 'f-online-shop', alt: 'A customer ordering on her phone and the order arriving at the shop\'s till',
        more: { href: '/online-shop', label: 'More about the online shop' },
        proof: 'src/services/backgroundRemoval.ts, website/ storefront, e2337bc5' },
      CLOSING('beauty-closing', 'the cash, card and M-Pesa'),
      OFFLINE('beauty-offline', 'a busy Saturday'),
    ],
    questions: [
      { q: 'Can I add many similar products quickly?', a: 'Yes. Each product has its own name, bar code and price, and scanning the code finds it at once.' },
      { q: 'Can customers earn points?', a: 'Yes. They earn points on what they pay and use them on a later purchase. Points are never paid out as cash.' },
      { q: 'Do I need a photographer for the online shop?', a: 'No. Take the photo on your phone and remove the background in the app.' },
    ],
  },
  {
    path: '/hardware-shops', title: 'Hardware Shop POS System in Kenya', crumb: 'Hardware', eyebrow: 'POS for hardware shops',
    description: (name) => `Quotes for builders, credit accounts for contractors, goods sold by the metre or kilo and deliveries with your own riders. ${name} for hardware shops.`,
    h1: ['Quotes, credit and deliveries', 'for every builder you serve.'], lead: 'Thousands of items, quotes for big jobs, and credit for regular buyers.',
    hero: { pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes' },
    sections: [
      { id: 'hardware-quotes', name: 'Quotes', title: 'Send builders a quote, then sell it without typing it again',
        text: ['Contractors ask for a price for a whole job before they buy. Build the list at the till, save it as a quote and send it.',
          'When the customer comes back, open the quote, adjust it if needed and sell it. The quote is marked sold and linked to the sale.'],
        points: ['Quotes built at the till', 'Sold from the quote', 'Quote linked to its sale'],
        pic: 'f-payment-code', alt: 'A customer and a shopkeeper confirming a payment at the till',
        proof: 'QuoteFromCartSheet, markQuoteSold (src/services/salesDocs.ts)' },
      { id: 'hardware-credit', name: 'Contractor credit', title: 'Credit accounts for contractors, with invoices and statements',
        text: ['Builders often take goods now and pay when they are paid. Each credit sale goes on the contractor\'s account, and their page shows every purchase, every payment and what they owe today.',
          'Send invoices and statements by email, or a payment request to their phone. Money paid ahead sits in their wallet and pays their next debt by itself.'],
        points: ['Credit on the contractor\'s account', 'Invoices and statements by email', 'Payment requests and wallets'],
        pic: 'f-owed', alt: 'A shopkeeper checking who owes him on his phone while a customer pays on hers',
        proof: 'src/features/customers/, src/components/invoices/, wallet pays debt (20261109005)' },
      { id: 'hardware-stock', name: 'Stock control', title: 'Thousands of items, sold by the piece, metre or kilo',
        text: ['Nails by the kilo, wire by the metre, cement by the bag. Quantities take one decimal, so 2.5 m or 1.5 kg sell at the right price, and search or bar codes find an item among thousands.',
          'Set a low-stock level for fast movers such as cement and nails, and receiving a supplier delivery adds it to stock at its cost.'],
        points: ['Quantities such as 2.5 m', 'Search and bar codes', 'Low-stock alerts', 'Purchases at cost'],
        pic: 'f-queue', alt: 'A cashier scanning a product at a tablet till',
        proof: 'QTY_DECIMALS, src/features/InventoryView.tsx, receive_purchase' },
      { id: 'hardware-delivery', name: 'Deliveries', title: 'Deliver heavy orders with your own riders',
        text: ['Cement, iron sheets and timber often go to the site. Each delivery is part of a trip with a rider and an area, and the fee is paid by the customer, collected by the rider or free.',
          'The rider\'s pay is counted on the day it is owed, whether you pay that evening or at the end of the week.'],
        points: ['Trips, riders and areas', 'Three ways to charge delivery', 'Rider pay recorded'],
        pic: 'f-delivery', alt: 'A rider on a motorbike following a route with two stops',
        proof: 'Deliveries (20261130001), delivery modes (20261125001), rider pay (20261130004)' },
      BOOKS('hardware-books', 'Big orders and credit make the books hard to follow.'),
    ],
    questions: [
      { q: 'Can I sell by the metre?', a: 'Yes. Quantities take one decimal, so 2.5 m of wire sells at the price per metre.' },
      { q: 'Can a quote become a sale?', a: 'Yes. Open the quote at the till and sell it; the quote is marked sold.' },
      { q: 'Can contractors pay later?', a: 'Yes. Credit sales go on their account, and you send invoices, statements or payment requests.' },
    ],
  },
  {
    path: '/fashion-shops', title: 'Clothes and Shoe Shop POS System in Kenya', crumb: 'Clothes and shoes', eyebrow: 'POS for clothes and shoe shops',
    description: (name) => `Show new stock online, take M-Pesa and card, and bring customers back with points, promo codes and referrals. ${name} for clothes and shoe shops.`,
    h1: ['New stock online the day it arrives,', 'and customers who come back.'], lead: 'Your stock online, M-Pesa at the till, and customers who come back.',
    hero: { pic: 'f-online-shop', alt: 'A customer ordering on her phone and the order arriving at the shop\'s till' },
    sections: [
      { id: 'fashion-online', name: 'Online shop', title: 'Restock once, and it shows in the shop and online',
        text: ['When new stock arrives, add it once: the till and your online shop both show it with the same price. Take the photos on your phone and remove the background in the app.',
          'Customers order and pay by M-Pesa or card, and those who asked are emailed when an item is back in stock.'],
        points: ['One product list for till and website', 'Background removal for photos', 'Back-in-stock emails'],
        pic: 'f-devices', alt: 'A phone, a tablet and a laptop showing the same products',
        more: { href: '/online-shop', label: 'More about the online shop' },
        proof: 'website/ storefront, src/services/backgroundRemoval.ts, e2337bc5' },
      { id: 'fashion-loyalty', name: 'Loyalty and promotions', title: 'Points, promo codes and referrals',
        text: ['Fashion customers follow new arrivals and offers. Give points on what they pay, run promo codes at the till and online, and reward customers who bring a friend.',
          'Run adverts on your own shop website and see how each one did.'],
        points: ['Points on purchases', 'Promo codes', 'Referral rewards', 'Adverts on your website'],
        pic: 'f-customers-back', alt: 'A happy customer showing her points on her phone, with the friend she brought',
        proof: 'src/features/PromotionsView.tsx, src/features/marketing/' },
      { id: 'fashion-till', name: 'Shop till', title: 'Cash, M-Pesa and card in one till',
        text: ['Customers pay the way they like. Cash, M-Pesa, Airtel Money and card go through the same till, and every M-Pesa sale is saved with its transaction code.',
          'Receipts print on a small printer or go to the customer by WhatsApp or email.'],
        points: ['Every way to pay', 'M-Pesa codes on every sale', 'Receipts printed or sent'],
        pic: 'f-payment-code', alt: 'A customer showing a payment on her phone while the till confirms the same payment code',
        proof: 'MONEY_METHODS, 20261217001_sale_payment_proof.sql' },
      { id: 'fashion-stock', name: 'Stock control', title: 'See what sells and what sits on the rail',
        text: ['The daily and monthly stock report shows which items move and which do not, so you know what to reorder and what to put on offer.',
          'Low-stock levels warn you before a best seller runs out, and Finance shows products by profit.'],
        points: ['Stock report per product', 'Low-stock alerts', 'Products by profit'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes',
        proof: 'Stock Report, minStock, src/features/FinanceView.tsx' },
      CLOSING('fashion-closing', 'the cash, card and M-Pesa'),
    ],
    questions: [
      { q: 'Does stock update online when I sell in the shop?', a: 'Yes. The till and the website use the same stock.' },
      { q: 'Can I run offers?', a: 'Yes. Promo codes work at the till and online, and you can run adverts on your website.' },
      { q: 'Can customers pay by card?', a: 'Yes. Card goes through the same till as cash and M-Pesa.' },
    ],
  },
  {
    path: '/electronics-shops', title: 'Phone and Electronics Shop POS System in Kenya', crumb: 'Phones and electronics', eyebrow: 'POS for phone and electronics shops',
    description: (name) => `Bar codes, every sale named, payment codes on high-value sales, profit per item and your own online shop. ${name} for phone and electronics shops.`,
    h1: ['High-value stock, every sale named', 'and every payment proven.'], lead: 'Bar codes, who sold what, profit per item, and an online shop.',
    hero: { pic: 'f-devices', alt: 'A phone, a tablet and a laptop on a shop counter, all showing the same till' },
    sections: [
      { id: 'electronics-payments', name: 'Payment proof', title: 'Every phone sold has its payment on record',
        text: ['On a phone or a laptop, one fake payment wipes out a week\'s profit. An M-Pesa, Airtel Money or bank sale is only saved with its transaction code, and nobody can change the code afterwards.',
          'Money that reaches your till without a sale waits on the Unclaimed Payments list until it is matched. Card payments go through the same till.'],
        points: ['Transaction code on every mobile money sale', 'Unclaimed payments matched', 'Card in the same till'],
        pic: 'f-payment-code', alt: 'A customer showing a payment on her phone while the till confirms the same payment code',
        proof: '20261217001_sale_payment_proof.sql, Unclaimed Payments (20261213001)' },
      { id: 'electronics-staff', name: 'Staff sales', title: 'Know who sold what, and who changed what',
        text: ['Every sale names the worker who made it, and each shift has its own report. Roles decide who can change prices or see the books, and the database enforces it.',
          'The Audit Log shows who changed a product or a price, and the owner can undo it.'],
        points: ['Sales per worker', 'Roles for prices and books', 'Audit Log with undo'],
        pic: 'f-team', alt: 'A cashier, a rider and a manager standing together in a shop, each with a name badge',
        proof: 'staffName, has_permission in RLS, Audit Log undo (344f718e)' },
      { id: 'electronics-stock', name: 'Stock control', title: 'Chargers, cables and phones, counted by bar code',
        text: ['Accessories sell fast and are easy to lose. Scan each item\'s bar code at the till, set low-stock levels for fast movers, and count stock with write-offs recorded in the books.',
          'Finance shows products by profit, so you see which phones and accessories earn the most.'],
        points: ['Bar codes and scanning', 'Low-stock alerts', 'Products by profit'],
        pic: 'f-low-stock', alt: 'A shop owner reading a low-stock alert while the supplier arrives with boxes',
        proof: 'product codes, minStock, src/features/FinanceView.tsx' },
      ONLINE('electronics-online', 'Buyers compare prices on their phones before they come in.'),
      CLOSING('electronics-closing', 'the cash, card and M-Pesa'),
    ],
    questions: [
      { q: 'Can I see what each worker sold?', a: 'Yes. Every sale names who made it, and each shift has its own report.' },
      { q: 'How are M-Pesa payments checked?', a: 'A mobile money sale is only saved with its transaction code, which can\'t be changed afterwards.' },
      { q: 'Can I sell online?', a: 'Yes. Your products and prices from the till go on your own shop website.' },
    ],
  },
];

export function businessPageHtml(path: string, plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string | null {
  const b = PAGES.find((x) => x.path === path);
  if (!b) return null;
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const trial = trialSentence(plans);
  return sellingPageHtml({
    path: b.path, title: `${b.title} - ${name}`, description: `${b.description(name)}${trial}`, crumb: b.crumb,
    eyebrow: b.eyebrow, h1: b.h1, lead: b.lead, hero: b.hero, sections: b.sections, questions: b.questions,
    questionsHeading: `Questions about ${name} for ${b.crumb.toLowerCase()}`,
    more: { text: 'This page shows what matters most for this kind of business.', href: '/features', label: 'See every feature' },
  }, plans, siteUrl, site);
}

/** Every business page, for the tests. */
export const BUSINESS_SECTIONS = PAGES.map((b) => ({ path: b.path, sections: b.sections }));

/** The paths of the business pages, for the router. */
export const BUSINESS_PATHS = PAGES.map((b) => b.path);
