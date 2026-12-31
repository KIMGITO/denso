# Features page rebuild: selling points and pictures brief

Date 2026-12-31. Page: denso.co.ke/features (`website/worker/featuresPage.ts`).
Today the page is 14 one-line items with 56 px icons. The new page gives each big selling point a
section of its own: what problem it solves, how it helps, three short proof points and one picture.

## Order of the page (most persuasive first)

Each section: **headline = the owner's problem solved**, 2 lines on how it helps, 3 bullets, picture.
Sections alternate picture left / picture right. Every claim is checked against code before it goes in.

| # | Section headline | How it helps the business | Proof points (code) |
|---|---|---|---|
| 1 | Serve the queue fast | Scan or search, tap, paid. Hold one sale while you serve the next. | POS, bar codes, held sales, receipts by Bluetooth/Wi-Fi printer, PDF, email, WhatsApp |
| 2 | Every shilling has a record | M-Pesa, Airtel and bank sales need the payment code, and it can't be changed later. Payments nobody claimed wait to be matched. | payment code check (20261217001), Unclaimed Payments, 5 methods + Credit |
| 3 | Know your shop when you are not there | Every sale names who made it. At closing the shift report goes to the owners' phones. | staffName on sales, shift report to owners, Copy to WhatsApp, Audit Log |
| 4 | Keeps selling when the internet drops | Sales are kept on the device and sent when you're back, never twice. | offline sales outbox, one reference per sale |
| 5 | Never run out of what sells | Low-stock alert, one tap asks your supplier. Every change to stock is kept. | low-stock alerts, Ask supplier, Stock History, Stock Report |
| 6 | Get paid what you are owed | Customer debts and wallets, invoices you can send, M-Pesa / Airtel payment prompts to their phone. | customer ledger, invoices, Payment Prompts, statements by email |
| 7 | Books that keep themselves | Every sale, expense and payment posts to the books. Profit, balance sheet and the KRA monthly file any day. | Finance and Accounting, KRA monthly file |
| 8 | Your own online shop | Products and prices go online from the till. Customers order and pay, the order lands in the app. | storefront, checkout, own domain, Online orders |
| 9 | Deliveries without the guesswork | Riders, trips and areas; rider pay recorded; regular customers delivered on fixed days. | Deliveries, rider pay, Regular Orders |
| 10 | Bring customers back | Points, promo codes, referrals, adverts on your website, messages to customer groups. | Promotions and Points, Marketing, bulk messages |
| 11 | Your team, your rules | Each role sees only what you allow. Clock in and out, approvals for buying. | Roles (enforced by the database), Shift, Buying approvals |
| 12 | One business, many branches | Switch branch in a tap, move stock between branches at cost. | branches, Stock Transfers |
| 13 | Advice from your own numbers | Kim reads your books and tells you what is working and what is weak. The figures come from the books, the AI only explains. | Home advisor, Assistant |
| 14 | On every device you have | Android phone or tablet, Windows, Linux, any browser. | Download page |

Links under the hero: "Made for your kind of business" to /dukas, chemist, milk bar, restaurant pages.

Owner decisions (2026-12-31):
- A short **Coming soon** strip at the bottom lists what is built but not released: cart reminder and
  back-in-stock emails, Ingredients for kitchens, undo in the Audit Log, desktop USB receipt printers,
  sales sent to KRA eTIMS (add-on), export everything as one ZIP. Each moves up into its section once
  it is in a release.
- Backups: say "backed up safely", never how often.

## Pictures (owner, 2026-12-31: same kind as the /milk-bars page)

Reference: `website/public/platform/art/milk-hero.webp` (the /milk-bars hero) and `milk-ill1..4.webp`.
That style: soft flat illustration, light and airy, mostly greens with warm wood and white; a
real-feeling Kenyan shop scene; one or two floating white rounded cards with a short label and a
big figure; background fading to pale green trees and white at the edges; no hard outlines.

### How to send them

- PNG, at least 1600 x 1200 (sections, 4:3) or 1800 x 1080 (hero, 5:3). White or transparent
  background with the edges fading out. I convert to WebP, cut the background and size them.
- Name each file as in the list below.
- Check the words on the cards are spelled right (image tools often garble text); a picture with
  wrong words comes back for a redo, or I paint the card out and draw it in code.

### Style text: paste at the start of every prompt

> Soft flat digital illustration, clean and friendly, light airy palette of fresh greens (#2a9a48,
> #8fd19e, #d8efd3) with warm natural wood, white and a little amber (#f5a524). Kenyan small
> business setting, people with dark skin, modern casual clothes. Gentle soft shading, no hard black
> outlines, no gradients mesh, no harsh shadows. Background fades to pale green trees and white at
> the edges. Floating white rounded UI cards with soft shadow show short labels in a clean sans-serif
> font. No logos, no brand names, no watermark, no circle behind the scene, no sparkles.
> Wide composition, high detail, 4:3.

### The prompts

**1. `hero.png`** (top of the page, 5:3)
> [style text] A neat Kenyan shop counter at morning. Behind the counter a smiling woman shop owner
> in a green apron taps a white tablet on a stand showing a till screen with product rows and a big
> green "Complete Sale" button. Next to it a small receipt printer with a paper slip coming out.
> Shelves behind with bread, milk cartons, soap, sugar packs and drinks in tidy rows, a green awning
> above. A customer holds a phone toward the counter. Floating card top right: "Today's sales" and
> "KSh 18,240" with a small green bar chart. Floating card right: a phone icon and "Paid ✓".
> Aspect 5:3.

**2. `queue.png`** Serve the queue fast
> [style text] A busy Kenyan supermarket checkout. A young cashier scans a product bar code with a
> small hand scanner at a tablet till; three customers wait in a short calm line, the first already
> holding a printed receipt and a shopping bag. Floating card: a stopwatch icon and "Sale done in
> 8 s". Second floating card: "Held sale" with a small pause icon.

**3. `payment-code.png`** Every shilling has a record
> [style text] Close view of a shop counter. On the left a customer's hand holds a phone with a green
> message on the screen showing a payment code "QJK4H7XT2M". On the right the shop's tablet till
> shows the same code in a box with a big green tick. Some coins and a folded note in a small wooden
> tray. Floating card: "Payment code matched ✓". Second card: "Cash · Mobile money · Card · Bank".

**4. `owner-away.png`** Know your shop when you are not there
> [style text] A woman business owner relaxing at home on a sofa in the evening, holding her phone
> and smiling. The phone screen shows a closing report with a small bar chart. Through the window in
> the soft background a small shop with a green awning, lights on. Floating card: "Closing report"
> with three lines "Sales KSh 24,600", "Cash KSh 9,100", "Mobile KSh 15,500". Second card:
> "Served by: Brian" with a small person icon.

**5. `offline.png`** Keeps selling when the internet drops
> [style text] A small kiosk with a tablet till still making a sale, the cashier handing over a bag.
> Above the tablet a small soft cloud icon crossed with a thin red line (no internet). Floating card:
> "Offline · 3 sales waiting" with an amber clock icon. Second card, slightly behind: "Sent ✓"
> in green, showing the sales go through later.

**6. `low-stock.png`** Never run out of what sells
> [style text] A shop shelf in tidy rows, full except one row of cooking oil bottles with only one
> bottle left and a small amber warning triangle above it. In front, the owner holds a phone showing
> a notification. In the soft background a supplier delivery van arriving with boxes. Floating card:
> "Low stock: Cooking oil 1 L · 2 left". Second card: "Supplier asked ✓".

**7. `owed.png`** Get paid what you are owed
> [style text] A shop counter. An old handwritten exercise book with crossed-out names lies closed
> at the side. The owner holds a phone showing a neat list of customer names with amounts, one row
> marked "Paid" with a green tick. A customer standing nearby looks at her own phone showing a green
> payment request with a keypad. Floating card: "Owed to you KSh 7,350". Second card:
> "Mary paid KSh 1,200 ✓".

**8. `books.png`** Books that keep themselves
> [style text] A tidy wooden desk in the back of a shop. An open laptop shows a simple profit report
> with a rising green bar chart. Beside it a closed old paper ledger with a pen resting on it, a cup
> of tea and a small potted plant. A small balance scale icon in balance. Floating card: "Profit this
> month" and "KSh 86,400" with an up arrow. Second card: "Tax file ready ✓" with a document icon.

**9. `online-shop.png`** Your own online shop
> [style text] A young customer on a sofa holding a phone showing a shop web page: a header, grid of
> product pictures (bread, milk, fruit) and a big green "Order" button. In the soft background the
> shop counter where a tablet till shows a new order card with a small bell. Floating card: "New
> online order · 4 items". Second card: "Paid online ✓".

**10. `delivery.png`** Deliveries without the guesswork
> [style text] A delivery rider in a helmet and green jacket on a motorbike with a green delivery box,
> riding on a clean Kenyan street with small shops. A dotted route line with two map pins, one
> ticked. Floating card: "Trip 2 · 3 stops" with a map pin icon. Second card: "Delivered ✓".

**11. `customers-back.png`** Bring customers back
> [style text] A happy customer at a shop counter holding a phone that shows a loyalty card with
> points and a progress bar. Next to her a friend she brought along. A small price tag with a percent
> sign hangs on the shelf. Floating card: "+120 points" in green. Second card: "Promo code applied
> · 10% off".

**12. `team.png`** Your team, your rules
> [style text] Three staff standing together in a shop: a cashier in an apron, a rider holding a
> helmet, a manager holding a tablet. Each wears a small name badge in a different shade of green.
> Floating card: a list "Cashier: Till ✓", "Rider: Deliveries ✓", "Manager: Stock ✓". Second card:
> "Clocked in 7:58" with a clock icon.

**13. `branches.png`** One business, many branches
> [style text] Two small shop fronts with green awnings on a soft map background, joined by a dotted
> line with a small cardboard box moving along it. In the front a hand holds a phone with two tabs
> at the top of the screen "Town" and "Estate". Floating card: "Stock sent: 12 boxes". Second card:
> "Received ✓".

**14. `advisor.png`** Advice from your own numbers
> [style text] A shop owner at the counter reading a tablet that shows a chart with one green bar
> marked strong and one amber bar marked weak. A friendly chat bubble from the tablet reads
> "Bread sells best before 9am". No robot, no face, no sparkles. Floating card: "Top seller: Bread".
> Second card: "Slow: Juice 1 L" with an amber dot.

**15. `devices.png`** On every device you have
> [style text] On a wooden shop counter: an Android phone, a tablet on a stand and an open laptop
> side by side, all showing the same green till screen. A small receipt printer next to them. Small
> potted plant at the side. Floating card: "Phone · Tablet · Computer". Wide, 4:3.

**16. `closing-band.png`** (optional, bottom band, wide 3:1)
> [style text] Early morning, a shop owner rolling up the metal shutter of a small shop with a green
> awning, tablet under her arm, sun rising softly behind pale green trees. Plenty of empty white
> space on the left for text. Aspect 3:1.

The Coming soon strip uses no new pictures.

## Pictures for each business page (owner, 2026-12-31, second check)

The owner asked that every business page show its own kind of shop and products (a shoe shop shows
shoes on shelves and at the till, a beauty shop shows beauty products). Checked on 2026-12-31: every
shared feature picture (`f-*`) shows a grocery or vegetable shop. They fit Shops and mini-marts, but
not the other kinds of business. Two shared pictures show no products and stay everywhere:
`f-owner-away` (closing report at home) and `f-books` (owner at a desk).

Paste the same **style text** (above) at the start of each prompt. Send PNG files at least
1600 x 1200 (hero 1800 x 1080), named as below. They go in `website/public/platform/art/` through
`website/scripts/prepare-feature-art.py` (same cut-out and fade as the feature pictures).

### What each page shows now

| Page | Section | Picture now | Shows | Verdict | New picture |
|---|---|---|---|---|---|
| Shops and mini-marts | all | duka-hero, f-* | groceries | matches | none |
| Milk bars | Milk deliveries | f-low-stock | cooking oil shelves | wrong | `milk-delivery-in` |
| Milk bars | Selling by the litre | f-payment-code | vegetable shop | wrong | `milk-selling` |
| Milk bars | Regular customers | f-delivery | rider at a produce stall | wrong | `milk-regular` |
| Milk bars | Offline | f-offline | vegetable kiosk | wrong | `milk-offline` |
| Chemists | Medicine stock | f-low-stock | grocery shelves | wrong | `chem-stock` |
| Chemists | Pharmacy till | f-queue | grocery till | wrong | `chem-till` |
| Chemists | Staff | f-team | grocery shop staff | wrong | `chem-staff` |
| Restaurants | Food delivery | f-delivery | rider at a produce stall | wrong | `food-delivery` |
| Restaurants | Offline | f-offline | vegetable kiosk | wrong | `restaurant-offline` |
| Supermarkets | Hero | f-queue | small kiosk | wrong | `super-hero` |
| Supermarkets | Several tills | f-devices | one counter with vegetables | wrong | `super-tills` |
| Supermarkets | Buying and suppliers | f-low-stock | small duka | wrong | `super-buying` |
| Supermarkets | Branches | f-branches | two small shops | weak | `super-branches` |
| Supermarkets | Loyalty | f-customers-back | small shop | weak | `super-promotions` |
| Supermarkets | Online shop | f-online-shop | groceries | matches | none |
| Beauty | Hero | f-customers-back | grocery shop | wrong | `beauty-hero` |
| Beauty | Stock | f-low-stock | grocery shelves | wrong | `beauty-stock` |
| Beauty | Loyalty | f-queue | grocery till | wrong | `beauty-loyalty` |
| Beauty | Online shop | f-online-shop | vegetables | wrong | `beauty-online` |
| Beauty | Offline | f-offline | vegetable kiosk | wrong | `beauty-offline` |
| Hardware | Hero | f-low-stock | cooking oil shelves | wrong | `hardware-hero` |
| Hardware | Quotes | f-payment-code | vegetable shop | wrong | `hardware-quotes` |
| Hardware | Contractor credit | f-owed | grocery shop | wrong | `hardware-credit` |
| Hardware | Stock | f-queue | grocery till | wrong | `hardware-stock` |
| Hardware | Deliveries | f-delivery | rider at a produce stall | wrong | `hardware-delivery` |
| Clothes and shoes | Hero | f-online-shop | vegetables | wrong | `fashion-hero` |
| Clothes and shoes | Online shop | f-devices | vegetables on devices | wrong | `fashion-online` |
| Clothes and shoes | Loyalty | f-customers-back | grocery shop | wrong | `fashion-loyalty` |
| Clothes and shoes | Shop till | f-payment-code | vegetable shop | wrong | `fashion-till` |
| Clothes and shoes | Stock | f-low-stock | grocery shelves | wrong | `fashion-stock` |
| Phones and electronics | Hero | f-devices | vegetables on devices | wrong | `electronics-hero` |
| Phones and electronics | Payment proof | f-payment-code | vegetable shop | wrong | `electronics-payments` |
| Phones and electronics | Staff sales | f-team | grocery shop staff | wrong | `electronics-staff` |
| Phones and electronics | Stock | f-low-stock | grocery shelves | wrong | `electronics-stock` |
| Phones and electronics | Online shop | f-online-shop | vegetables | wrong | `electronics-online` |

That is 34 new pictures. Every closing report and books section keeps `f-owner-away` / `f-books`.

### Milk bars (`/milk-bars`)

**`milk-delivery-in.png`** Milk arriving in the morning
> [style text] Early morning at a small Kenyan milk bar with a green awning. A farmer has arrived on a bicycle carrying two shiny aluminium milk cans. The milk bar attendant in a white coat and green apron pours the milk into a large steel dispenser tank marked with litre lines, holding a tablet in the other hand. Shelves behind with milk bottles, yoghurt cups and mala packets. Floating card: "240 L received" with a small milk can icon. Second card: "Stock updated".

**`milk-selling.png`** Selling by the litre and the cup
> [style text] The counter of a Kenyan milk bar. The attendant fills a customer's plastic container from the tap of a steel milk dispenser; a glass of warm milk and a yoghurt cup stand on the counter. A tablet till on the counter shows three buttons: litre, half litre, cup. The customer holds up her phone to pay. Floating card: "Half litre, Cup" with a small cup icon. Second card: "Paid by M-Pesa ✓".

**`milk-regular.png`** Morning round to regular customers
> [style text] A rider in a green jacket on a motorbike with a crate of milk bottles strapped behind, stopping at the gate of a house in a quiet estate. A woman at the gate takes two bottles and smiles. A dotted route line runs on to two more houses. Floating card: "Morning round: 12 homes". Second card: "Billed once a month ✓".

**`milk-offline.png`** Morning rush without internet
> [style text] A busy Kenyan milk bar in the morning: three customers waiting with containers and cups, the attendant pouring milk while the tablet till keeps working. A small cloud icon with a line through it floats above. Floating card: "Offline, 3 sales waiting". Second card: "Sent ✓".

### Chemists (`/chemists`)

**`chem-stock.png`** Medicine stock and shelf life
> [style text] A clean Kenyan chemist shop. A pharmacist in a white coat stands in front of tidy white shelves of medicine boxes, bottles of syrup and blister packs, checking a tablet. One shelf section is almost empty with a small amber warning triangle above it. Floating card: "Low stock: Paracetamol, 2 boxes". Second card: "Shelf life on record".

**`chem-till.png`** Finding a medicine fast
> [style text] The counter of a Kenyan chemist. The pharmacist in a white coat scans the bar code on a medicine box with a hand scanner while a customer waits holding a small paper prescription. A tablet till on the counter shows the medicine found. Glass cabinet of medicines behind. Floating card: "Found by bar code ✓". Second card: "Sale done".

**`chem-staff.png`** Staff who sell, owner who sees the books
> [style text] Inside a chemist: a pharmacist in a white coat and a young shop assistant in a green polo shirt, each with a name badge, standing behind the counter with medicine shelves behind them. The owner looks at a tablet that shows two people with different permissions. Floating card: "Assistant: sells only". Second card: "Pharmacist: stock".

### Restaurants (`/restaurants`)

**`food-delivery.png`** Food delivery with your own riders
> [style text] A rider in a green jacket with an insulated food delivery box on his motorbike, leaving a small Kenyan restaurant with a green awning. The cook hands him a packed food bag through the counter window. A dotted route line leads to a phone showing the order. Floating card: "Order out for delivery". Second card: "Delivered ✓".

**`restaurant-offline.png`** Lunch rush without internet
> [style text] A busy small Kenyan restaurant at lunchtime. Plates of rice and stew, chapati and tea on the counter, customers waiting, a waiter ringing up an order on a tablet till. A small cloud icon with a line through it floats above. Floating card: "Offline, 3 sales waiting". Second card: "Sent ✓".

### Supermarkets (`/supermarkets`)

**`super-hero.png`** (5:3)
> [style text] A bright, tidy Kenyan supermarket. Three checkout tills in a row, each with a cashier in a green uniform and a short line of shoppers with trolleys and baskets. Aisles behind with shelves of unga, cooking oil, sugar, soap and drinks, fruit and vegetables in crates at the front. Floating card: "3 tills, 1 stock" with a small till icon. Second card: "Today's sales" with a small rising bar chart. Aspect 5:3.

**`super-tills.png`** Several tills, one stock
> [style text] Close view of two supermarket checkout counters side by side with conveyor belts. Each cashier scans goods into a tablet till. Above the tills a soft dotted line joins both tablets to one stock icon (a box). Floating card: "Sold at till 2" and "Stock updated". Second card: "Shift report: Grace".

**`super-buying.png`** Buying and suppliers
> [style text] A supermarket stock room. A manager with a tablet checks a pallet of boxes that a supplier in a green polo shirt is wheeling in on a trolley. Shelves of boxed stock behind. Floating card: "Purchase waiting approval" with a small clock. Second card: "Approved ✓".

**`super-branches.png`** Branches
> [style text] Two supermarket fronts with green signs reading "Town" and "Estate" on a soft map, joined by a dotted road along which a small delivery van carries boxes. Floating card: "Transfer: 20 boxes" and "Received ✓".

**`super-promotions.png`** Points and promo codes
> [style text] A shopper with a full trolley at a supermarket till holding her phone, which shows a points card with a progress bar. The cashier smiles. A shelf price tag with a percent sign hangs nearby. Floating card: "+250 points". Second card: "Promo code applied".

### Beauty and cosmetics shops (`/beauty-shops`)

**`beauty-hero.png`** (5:3)
> [style text] A clean, bright Kenyan beauty and cosmetics shop. Glass shelves with neat rows of lotions, body creams, hair products, braids and wigs, nail polish and make-up in soft colours. A young woman shop owner with braids stands at a white counter with a tablet till, serving a smiling customer who holds a small shopping bag. Floating card: "Best seller: Shea butter". Second card: "Paid ✓". Aspect 5:3.

**`beauty-stock.png`** Every shade, size and brand
> [style text] Close view of a beauty shop shelf with many small bottles, jars and lipsticks in rows of different shades, one row almost empty with a small amber warning triangle above it. The owner scans a product's bar code with her phone. Floating card: "Low stock: Hair oil, 3 left".

**`beauty-loyalty.png`** Regular customers
> [style text] A regular customer at the beauty shop counter showing her phone with a points card; the shop owner recognises her and smiles. Lotions and hair products on the counter, a small gift bag. Floating card: "Welcome back, Njeri" and "+80 points".

**`beauty-online.png`** Online shop with clean product photos
> [style text] The beauty shop owner photographing a lotion bottle with her phone on the counter. Next to the phone a second floating screen shows the same bottle on a clean white background in an online shop grid with other cosmetics. Floating card: "Background removed ✓". Second card: "New online order".

**`beauty-offline.png`** Busy Saturday without internet
> [style text] A busy Saturday in a Kenyan beauty shop: three women customers at the counter holding hair products and lotions, the owner ringing them up on a tablet till that keeps working. Shelves of cosmetics behind. A small cloud icon with a line through it floats above. Floating card: "Offline, 3 sales waiting". Second card: "Sent ✓".

### Hardware shops (`/hardware-shops`)

**`hardware-hero.png`** (5:3)
> [style text] A busy Kenyan hardware shop front. Bags of cement stacked at the side, iron sheets and timber leaning against the wall, shelves of paint tins, nails, pipes and tools behind the counter. The owner in a green dust coat uses a tablet till while a builder in a hard hat and reflective vest waits. Floating card: "Quote sent ✓". Second card: "Cement, 40 bags left". Aspect 5:3.

**`hardware-quotes.png`** Quotes for builders
> [style text] A builder in a reflective vest looking at a quote on his phone at the hardware counter, while the shopkeeper holds a tablet with the same list (cement, iron sheets, nails). Paint tins and tools behind. Floating card: "Quote: Site at Kitengela" with a list icon. Second card: "Sold from quote ✓".

**`hardware-credit.png`** Contractor credit
> [style text] A contractor and the hardware shop owner shaking hands at the counter, cement bags and pipes behind them. On the counter a tablet shows a customer account with a balance. Floating card: "Account: Mwangi Builders" and "Statement sent ✓".

**`hardware-stock.png`** Sold by the piece, metre or kilo
> [style text] The hardware shopkeeper measuring electric wire from a large reel with a tape measure, and a scale with nails on it next to the tablet till. Bins of bolts and screws behind. Floating card: "2.5 m wire" and a second card "1.5 kg nails".

**`hardware-delivery.png`** Deliveries to site
> [style text] A small pickup truck loaded with cement bags and iron sheets arriving at a building site, a driver in a green jacket checking his phone. Dotted route line from a hardware shop in the background. Floating card: "Delivered to site ✓".

### Clothes and shoe shops (`/fashion-shops`)

Show shoes as much as clothes: shoe walls, shoe boxes at the till, customers trying shoes on.

**`fashion-hero.png`** (5:3)
> [style text] A stylish small Kenyan clothes and shoe shop. A full wall of shoes on wooden shelves (sneakers, heels, school shoes, sandals), rails of colourful dresses and shirts, a full-length mirror and a low bench where a customer tries on a sneaker. The owner stands at a small counter with a tablet till and a stack of shoe boxes. Floating card: "New arrivals online ✓". Second card: "Paid by card ✓". Aspect 5:3.

**`fashion-till.png`** Cash, M-Pesa and card in one till
> [style text] The counter of a Kenyan shoe and clothes shop. The owner puts a pair of sneakers into a shoe box beside a folded shirt, next to a tablet till and a small card machine. The customer holds up her phone to pay. A shoe wall behind. Floating card: "Sneakers, Size 42" with a small shoe icon. Second card: "Paid by M-Pesa ✓".

**`fashion-stock.png`** What sells and what sits
> [style text] The owner of a clothes and shoe shop standing between a shoe wall with one almost empty shelf and a full rail of jackets, holding a tablet with a simple chart of two bars, one green and one amber. Floating card: "Top seller: Black sneakers". Second card: "Slow: Denim jacket".

**`fashion-online.png`** Restock once, online too
> [style text] The owner arranging new shoes on a shelf and photographing a pair with her phone, dresses on a rail beside her. A floating phone screen shows the same shoes in an online shop grid with dresses and shirts. Floating card: "Added to your online shop ✓".

**`fashion-loyalty.png`** Points and referrals
> [style text] Two young women friends at the shoe and clothes shop counter laughing, one showing a referral code on her phone, each holding a shoe box and a shopping bag. Floating card: "Referral reward for both". Second card: "10% off".

### Phone and electronics shops (`/electronics-shops`)

**`electronics-hero.png`** (5:3)
> [style text] A modern Kenyan phone and electronics shop. Glass display counter with smartphones, a wall of chargers, earphones and cables in neat hanging packs, a laptop and a TV on display. A young male shop attendant at a tablet till hands a boxed phone to a customer. Floating card: "Payment code matched ✓". Second card: "Sold by: Kevin". Aspect 5:3.

**`electronics-payments.png`** Payment proof
> [style text] Close view of a customer's hand holding a phone with a payment message and a code, next to the shop's tablet till showing the same code in a box with a green tick. A boxed smartphone and earphones on the glass counter. Floating card: "Payment code matched ✓".

**`electronics-staff.png`** Who sold what
> [style text] Two phone shop attendants in green polo shirts behind a glass counter of phones, each with a small name badge, and a tablet showing a list of sales with a name beside each. Floating card: "Kevin: 6 sales" and "Amina: 4 sales".

**`electronics-stock.png`** Accessories by bar code
> [style text] An attendant scanning the bar code on a charger pack with a hand scanner. A wall of hanging accessory packs behind, one hook almost empty with a small amber warning triangle. Floating card: "Low stock: Type-C chargers, 2 left".

**`electronics-online.png`** Buyers compare online, then buy from you
> [style text] A young man on a sofa comparing smartphones on his phone in an online shop grid of phones, earphones and chargers. A dotted line leads to the electronics shop counter, where the attendant puts a boxed phone into a bag next to a tablet till. Floating card: "New online order". Second card: "Ready for pick-up ✓".

### After the pictures arrive

The shared builders `OFFLINE`, `ONLINE` and `CLOSING` in `website/worker/businessPages.ts` use one
picture for every page. They need a picture parameter so milk bars, restaurants and beauty shops can
use their own offline picture, and beauty and electronics their own online picture. Add each new name to
`JOBS` in `prepare-feature-art.py` and to `ART_TEXT` in `website/worker/platformArt.ts`.
