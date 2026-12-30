// The platform's pages for one kind of business (redesign 2026-12-30, from the owner's mock-ups):
// /dukas, /milk-bars, /restaurants and /chemists. Each has a first screen with its picture, a day in
// four moments, what the app does for that business, and what it does not do yet, said plainly.
// Every line is something the app does today: products have a unit (litres among them,
// src/utils/units.ts) and quantities with one decimal; a product can be marked perishable with a
// shelf life in days, but there are no expiry alerts and no batch numbers. Prices and plan names
// come from get_public_plans. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, brandName, cheapestPlan, platformPage, planWith } from './platformLayout';
import { kraText } from './planCards';
import { art, ArtName, icon, IconName } from './platformArt';
import { checkList, ctaBand, dayTimeline, goButtons, Moment, SECTION_CSS, trialChecks } from './platformSections';

const money = (n: number) => formatPrice('KSh', n);

/** " Included in every plan." or " Included in Pro and up." for a module, or '' when no plan has it. */
function from(plans: PublicPlans, module: string): string {
  const plan = planWith(plans, module);
  const cheap = cheapestPlan(plans);
  if (!plan) return '';
  return plan === cheap?.name ? ' Included in every plan.' : ` Included in ${plan} and up.`;
}

interface Part { icon: IconName; h: string; p: string[]; not?: boolean }

interface Business {
  path: string;
  /** The search title, before " - Denso POS". */
  title: string;
  description: (name: string, price: string | null) => string;
  h1: string;
  lead: (name: string) => string;
  pictures: { art: ArtName; alt: string }[];
  /** The picture on the left (restaurants, as its mock-up has it) instead of the right. */
  artLeft?: boolean;
  moments: Moment[];
  parts: (plans: PublicPlans) => Part[];
  closing: { heading: string; text: string };
  wa: string;
}

const MATCHING: Part = { icon: 'phone', h: 'Matching M-Pesa', p: [
  'An M-Pesa or Airtel Money sale needs its transaction code before it is saved, so every payment can be found on the statement. Cash, card and bank are there too, and you can switch off what you don\'t use.',
] };

const CLOSING: Part = { icon: 'chart', h: 'Closing the day', p: [
  'End the shift and count the cash. The shift report shows what came in by each way of paying, next to expenses and petty cash, so you know before you go home whether anything is missing.',
  'When the internet drops, cash and mobile money sales are kept on the device and sent when it is back. Credit sales wait for the connection, so a debt is never counted twice.',
] };

const kra = (plans: PublicPlans): Part => ({ icon: 'fileCheck', h: 'KRA', p: [escapeHtml(kraText(plans))] });

const BUSINESSES: Business[] = [
  {
    path: '/dukas',
    title: 'Duka and Mini-mart POS System in Kenya',
    description: (name, price) => `Sell with barcodes, track stock and match M-Pesa at closing. ${name} keeps your duka selling when the internet drops.${price ? ` From ${price} a month.` : ''}`,
    h1: 'A day in your duka, without the guessing.',
    lead: (name) => `From opening stock to closing money, ${name} keeps your shelves and till in step.`,
    pictures: [{ art: 'stall', alt: 'A shop counter with a till, a receipt printer and a card machine' }, { art: 'basket', alt: 'A basket of unga, cabbage, oranges, tomatoes, cooking oil and soap' }],
    moments: [
      { icon: 'sun', when: 'Morning', title: 'Stock alert', text: 'Unga and cooking oil are running low, and the app says so before they run out.' },
      { icon: 'users', when: 'Midday', title: 'Rush', text: 'Cash and M-Pesa in one till. Scan the barcode or search, and hold a sale while a customer decides.' },
      { icon: 'wifiOff', when: 'Internet off', title: 'Keep selling', text: 'Cash and mobile money sales carry on and are sent when the connection is back.' },
      { icon: 'chart', when: 'Closing', title: 'Report', text: 'See sales, payments, expenses and the stock left.' },
    ],
    parts: (plans) => [
      { icon: 'receipt', h: 'Selling fast', p: [
        'Scan a barcode or search by name, and the sale adds up as you go. Hold a sale while a customer decides, serve the next one, and come back to it.',
      ] },
      { icon: 'box', h: 'Stock you can trust', p: [
        'Record stock as it arrives, and each sale takes off what was sold. Set a reorder level for each product and the app warns you when it is low.',
        `Buy from suppliers with purchase orders and receive the stock at cost.${escapeHtml(from(plans, 'buying'))}`,
      ] },
      { icon: 'users', h: 'Credit for regular customers', p: [
        'Regular customers can buy on credit. Each debt is kept against the customer, and paying it back is recorded the same way as any other payment.',
      ] },
      MATCHING,
      CLOSING,
      { icon: 'bag', h: 'Your duka online', p: [
        `Your products and prices can show on your own website, with M-Pesa prompt or card payment, and the order arrives in the app.${escapeHtml(from(plans, 'online_store'))}`,
      ] },
      kra(plans),
    ],
    closing: { heading: 'Close tonight knowing every shilling.', text: 'Set up your shelves, sell tomorrow, close with the numbers matched.' },
    wa: 'I run a duka',
  },
  {
    path: '/milk-bars',
    title: 'Milk Bar POS System in Kenya',
    description: (name, price) => `Sell milk by the litre, see milk left and match M-Pesa at closing. ${name} keeps selling when the internet drops.${price ? ` From ${price} a month.` : ''}`,
    h1: 'A day in your milk bar, without the guessing.',
    lead: (name) => `From the morning delivery to evening closing, ${name} tracks every litre and every shilling.`,
    pictures: [{ art: 'milk-bar', alt: 'A milk bar with milk cans, bottles, yoghurt cups and a till' }],
    moments: [
      { icon: 'truck', when: 'Morning', title: 'Delivery', text: 'Record the litres that came in, and the stock goes up by that much.' },
      { icon: 'users', when: 'Midday', title: 'Rush', text: 'Sell by the litre or half litre. Cash and M-Pesa in one till.' },
      { icon: 'wifiOff', when: 'Internet off', title: 'Keep selling', text: 'Cash and mobile money sales carry on and are sent when the connection is back.' },
      { icon: 'chart', when: 'Closing', title: 'Report', text: 'See money collected by each way of paying, and how much milk is left.' },
    ],
    parts: (plans) => [
      { icon: 'milk', h: 'Selling by the litre', p: [
        'Each product has its unit, litres and millilitres among them. Quantities take one decimal, so half a litre is 0.5 and a litre and a half is 1.5.',
        'Packed milk, yoghurt and mala can sit beside loose milk, each with its own price.',
      ] },
      { icon: 'box', h: 'Milk left', p: [
        'Each sale takes off what was sold, so the stock count shows how much milk is left. Set a reorder level and the app warns you when it is low.',
        `A daily and monthly stock report shows what came in and what went out.${escapeHtml(from(plans, 'stock_report'))}`,
      ] },
      { icon: 'clock', h: 'Regular customers', p: [
        `Customers who take milk on fixed days can have a regular order, with the amount for each day of the week.${escapeHtml(from(plans, 'regular_orders'))}`,
        'Regular customers can also buy on credit and pay later.',
      ] },
      { icon: 'scale', h: 'Yoghurt and mala', p: [
        `With recipes, making a batch of yoghurt takes the milk it used off stock and adds the cups that were made.${escapeHtml(from(plans, 'production'))}`,
      ] },
      MATCHING,
      CLOSING,
      { icon: 'alert', h: 'What it does not do yet', not: true, p: [
        'It does not test or grade milk, and it does not work out what each farmer is owed per litre. Milk bought from a supplier is recorded as stock received; if you need farmer payouts, tell us: it helps us decide what to build next.',
      ] },
      kra(plans),
    ],
    closing: { heading: 'Know every litre and every shilling.', text: 'Set up your products, sell tomorrow, close with the numbers matched.' },
    wa: 'I run a milk bar',
  },
  {
    path: '/restaurants',
    title: 'Restaurant POS System in Kenya',
    description: (name, price) => `Ring up orders, take cash or M-Pesa and see both totals at closing. ${name} runs on an Android phone and keeps selling when the internet drops.${price ? ` From ${price} a month.` : ''}`,
    h1: 'A day in your restaurant, without the guessing.',
    lead: (name) => `From morning prep to closing, ${name} keeps your kitchen, till and stock in step. Know what your restaurant made today, before you go home.`,
    pictures: [{ art: 'restaurant-kiosk', alt: 'A small restaurant with a counter, shelves and tables' }],
    artLeft: true,
    moments: [
      { icon: 'sun', when: 'Morning', title: 'Stock alert', text: 'Tomatoes are low and pilipili is finished. Buy before the rush.' },
      { icon: 'bell', when: 'Lunch rush', title: 'One till', text: 'Cash and M-Pesa in one till, and orders can be held while people decide.' },
      { icon: 'wifiOff', when: 'Internet off', title: 'Keep selling', text: 'Cash and mobile money sales are kept on the device and sent later.' },
      { icon: 'chart', when: 'Closing', title: 'Report', text: 'See sales, payments and the stock left.' },
    ],
    parts: (plans) => [
      { icon: 'chef', h: 'Taking orders', p: [
        'Search the menu or tap a dish, and the order adds up as you go. Hold an order while the customer decides, serve the next one, and come back to it: several orders can be held at once.',
        `Each sale takes stock off what was sold, and low-stock alerts say what to buy. With recipes, cooking a batch (a pot of stew, a tray of mandazi) takes its ingredients off stock and adds what was made.${escapeHtml(from(plans, 'production'))}`,
      ] },
      MATCHING,
      CLOSING,
      { icon: 'truck', h: 'Online orders and deliveries', p: [
        `Your menu and prices can show on your own website, with M-Pesa prompt or card payment, and the order arrives in the app.${escapeHtml(from(plans, 'online_store'))}`,
        `Give an order to a rider by name; what the rider is owed is recorded that day and paid later.${escapeHtml(from(plans, 'deliveries'))}`,
      ] },
      { icon: 'alert', h: 'What it does not do yet', not: true, p: [
        'There are no table numbers and no kitchen tickets or kitchen screen today. Orders are rung up and held at the till. If you need these, tell us: it helps us decide what to build next.',
      ] },
      kra(plans),
    ],
    closing: { heading: 'Start tonight.', text: 'Set up your menu, sell lunch tomorrow, close with the numbers matched.' },
    wa: 'I run a restaurant',
  },
  {
    path: '/chemists',
    title: 'Chemist and Pharmacy POS System in Kenya',
    description: (name, price) => `Sell medicines with barcodes, track stock and match M-Pesa at closing. ${name} keeps selling when the internet drops.${price ? ` From ${price} a month.` : ''}`,
    h1: 'A day in your chemist, without the guessing.',
    lead: (name) => `From stock on the shelf to money at closing, ${name} keeps your medicines and sales clear.`,
    pictures: [{ art: 'type-chemist', alt: 'A chemist shop with shelves of medicines and a counter with a till' }],
    moments: [
      { icon: 'sun', when: 'Morning', title: 'Stock alert', text: 'Paracetamol is running low, and the app says so before the shelf is empty.' },
      { icon: 'users', when: 'Midday', title: 'Rush', text: 'Scan the pack, take cash or M-Pesa in one till.' },
      { icon: 'wifiOff', when: 'Internet off', title: 'Keep selling', text: 'Cash and mobile money sales carry on and are sent when the connection is back.' },
      { icon: 'chart', when: 'Closing', title: 'Report', text: 'See sales, payments, expenses and the stock left.' },
    ],
    parts: (plans) => [
      { icon: 'pill', h: 'Medicines and stock', p: [
        'Scan the barcode on the pack or search by name. Each sale takes stock off what was sold, and a reorder level for each medicine warns you when it is low.',
        'When you add a medicine you can mark it perishable and record its shelf life in days.',
        `Buy from suppliers with purchase orders and receive the stock at cost.${escapeHtml(from(plans, 'buying'))}`,
      ] },
      MATCHING,
      CLOSING,
      { icon: 'shield', h: 'Who sees what', p: [
        'Each staff member sees only what their role allows, and the database enforces this as well as the app.',
      ] },
      { icon: 'alert', h: 'What it does not do yet', not: true, p: [
        'It does not track batch numbers or the expiry date of each batch, and it does not warn you before stock expires. It holds no prescriptions or patient records. If you need these, tell us: it helps us decide what to build next.',
      ] },
      kra(plans),
    ],
    closing: { heading: 'Close tonight with the numbers matched.', text: 'Set up your medicines, sell tomorrow, close knowing every shilling.' },
    wa: 'I run a chemist',
  },
];

const PAGE_CSS = `.b-hero{display:grid;gap:32px 56px;grid-template-columns:minmax(0,1fr);align-items:center;padding-top:8px}
@media (min-width:56rem){.b-hero{grid-template-columns:minmax(0,1fr) minmax(0,1.05fr)}.b-hero.left .b-art{order:-1}}
.b-hero h1{font-size:clamp(2.3rem,5vw,4rem)}.b-hero .lead{font-size:1.25rem}
.b-art{display:flex;align-items:flex-end;justify-content:center;gap:0}.b-art .art{min-width:0;flex:1 1 0}.b-art .art+.art{margin-left:-8%}
.b-hero .from{margin:14px 0 0;font-weight:700;color:var(--head)}
.parts{list-style:none;padding:0;margin:40px 0 0;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}
@media (min-width:52rem){.parts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.parts li{display:flex;gap:18px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:24px;box-shadow:var(--shadow)}
.parts .chip-ic{width:60px;height:60px}.parts h3{font-size:1.25rem;margin-bottom:6px}.parts p{margin:0 0 10px;color:var(--muted);font-size:16px}.parts p:last-child{margin-bottom:0}
.parts li.not{background:#fff8e6;border-color:#f3dfa6}.parts li.not .chip-ic{background:var(--yellow);color:#7a5a00}
.b-people{display:flex;gap:40px;justify-content:center;margin-top:40px;align-items:flex-end}.b-people .art{max-height:20rem;width:auto}@media (max-width:40rem){.b-people{display:none}}
.b-price{margin-top:40px;text-align:center}.b-price p{margin:0 0 6px;font-size:1.15rem}`;

/** The page for one kind of business, or null when the path is not one of them. */
export function businessPageHtml(path: string, plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string | null {
  const b = BUSINESSES.find((x) => x.path === path);
  if (!b) return null;
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const cheap = cheapestPlan(plans);
  const price = cheap?.monthly_price != null ? money(Number(cheap.monthly_price)) : null;
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const parts = b.parts(plans);
  const people = b.path === '/restaurants'
    ? `<div class="b-people">${art('chef', 'A cook stirring a pot in the kitchen')}${art('waiter', 'A waiter bringing food to a table')}</div>` : '';
  const body = `
<section class="b-hero${b.artLeft ? ' left' : ''}" aria-labelledby="top">
  <div>
    <h1 id="top">${escapeHtml(b.h1)}</h1>
    <p class="lead">${escapeHtml(b.lead(name))}</p>
    ${goButtons(plans)}
    ${checkList(trialChecks(plans))}
  </div>
  <div class="b-art">${b.pictures.map((p, i) => art(p.art, p.alt, '', i === 0)).join('')}</div>
</section>
${dayTimeline(b.moments)}
<section class="sect" aria-labelledby="parts-h"><h2 id="parts-h">What ${escapeHtml(name)} does for you</h2>
  <ul class="parts">${parts.map((p) => `<li${p.not ? ' class="not"' : ''}><span class="chip-ic">${icon(p.icon, 'xl')}</span><div><h3>${escapeHtml(p.h)}</h3>${p.p.map((t) => `<p>${t}</p>`).join('')}</div></li>`).join('')}</ul>
  ${people}
</section>
<section class="b-price" aria-label="Price">
  ${price ? `<p>Plans start at ${escapeHtml(price)} a month.</p>` : ''}${days ? `<p>Try every part of the app free for ${days} days and pay nothing during the trial.</p>` : ''}<p><a href="/plans">See all plans and prices</a></p>
</section>
${ctaBand({ plans, site, heading: b.closing.heading, text: b.closing.text, waText: `Hello, ${b.wa} and would like to know more about ${name}.` })}`;
  return platformPage({
    title: `${b.title} - ${name}`, description: b.description(name, price), path: b.path, siteUrl, site, plans, body,
    header: 'light', extraHead: `<style>${SECTION_CSS}${PAGE_CSS}</style>`,
  });
}

/** The paths of the business pages, for the router. */
export const BUSINESS_PATHS = BUSINESSES.map((b) => b.path);
