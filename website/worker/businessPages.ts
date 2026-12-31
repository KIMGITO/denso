// The platform's pages for one kind of business, copies of the owner's mock-ups of 2026-12-30:
// /restaurants (images 10 phone, 11 tablet, 12 computer) and /retail-shops (was /dukas), /milk-bars,
// /chemists (images 21, 22, 23, computer; tablets and phones follow the restaurant's tablet and phone
// layouts). The kinds added 2026-12-31 (supermarkets, beauty, hardware, fashion, electronics) have no
// mock-up: they use the 'plain' look, one layout for every size, with a stand-in picture. The
// pictures are the mock-ups' own (cut-platform-art.py, the mock-ups' logo painted out); the small
// figures on them are labelled examples. The pill badges and heading underlines are left out (owner).
// Prices, plans and the trial come from get_public_plans. No scripts.
import { escapeHtml } from '../src/render';
import { FEATURE_PAGES, HeaderSpec, PlatformSite, PublicPlans, WHITE_HEADER, brandName, hasTrial, platformPage, trialHref, trialLabel } from './platformLayout';
import { art, icon } from './platformArt';
import { spot, SpotName } from './platformSpots';
import { SOLVES_CSS, solvesHtml } from './solves';


/** One moment of the day, in the words of each layout. */
interface Moment {
  eyebrow: string; time: string; title: string; text: string; short: string; phone: string;
  /** The heading on a tablet and on a phone, when it is not the eyebrow. */
  tabH?: string; phoneH?: string;
  icon: SpotName; ill?: string;
}

interface DayPage {
  path: string; title: string; description: (name: string) => string;
  h1: [string, string]; lead: string; hero: string; heroAlt: string; header: HeaderSpec;
  /** The computer layout: the restaurant's centred one, text left and picture right, or plain (all sizes). */
  look: 'centre' | 'side' | 'plain'; moments: Moment[]; extra?: string;
}

const MOMENTS_RESTAURANT: Moment[] = [
  { eyebrow: 'Morning', time: '7am', title: 'Stock alert', text: 'Tomatoes are running low, so you know what to order before service starts.', short: 'Tomatoes low, pilipili finished.', phone: 'Tomatoes are low. Pilipili is finished. Order before the rush.', tabH: 'Morning|Stock alert', phoneH: 'Morning|Stock alert', icon: 'morning' },
  { eyebrow: 'Lunch Rush', time: '1pm', title: 'Lunch Rush', text: 'Cash and M-Pesa in one till, so orders move fast without confusion.', short: 'Cash and M-Pesa in one till.', phone: 'Orders fly in. Cash and M-Pesa land in one till. No queue at the counter.', icon: 'dish' },
  { eyebrow: 'Internet Off', time: '3pm', title: 'Internet Off', text: 'Keep selling offline and sales send when you are back online.', short: 'Sell offline, sends later.', phone: 'Keep selling offline. Sales send when you are back.', tabH: 'Internet off', phoneH: 'Internet goes off', icon: 'offline' },
  { eyebrow: 'Closing Report', time: '9pm', title: 'Closing Report', text: 'See sales and stock left in one clear report at the end of the day.', short: 'See sales, payments, stock left.', phone: 'You see what you sold, what was paid, what is left. No missing money.', tabH: 'Closing', phoneH: 'Closing', icon: 'closing' },
];

const DAY_PAGES: DayPage[] = [
  {
    path: '/restaurants', look: 'centre', title: 'Restaurant POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Ring up orders, take cash or M-Pesa and see both totals at closing. ${name} keeps selling when the internet drops.`,
    h1: ['A day in your^ restaurant,', 'without the guessing.'], lead: 'From morning prep to closing, Denso keeps your kitchen, till and stock in step.',
    hero: 'r-kiosk', heroAlt: 'A small restaurant with a counter, shelves and tables', moments: MOMENTS_RESTAURANT,
  },
  {
    path: '/retail-shops', look: 'side', title: 'Shop and Mini-mart POS System in Kenya',
    header: { theme: 'white', acts: 'outline-getstarted', nav: [{ label: 'Features', href: '/features' }, { label: 'Pricing', href: '/plans' }, { label: 'Offline Mode', href: '/help' }, { label: 'Support', href: '/help' }] },
    description: (name) => `Sell with barcodes, track stock and match M-Pesa at closing. ${name} keeps your shop selling when the internet drops.`,
    h1: ['A day in your shop,', 'without the guessing.'], lead: 'Stop guessing stock. Know what sold, what is left, and who owes you.',
    hero: 'duka-hero', heroAlt: 'A shop counter with a till and a basket of unga, vegetables and cooking oil',
    moments: [
      { eyebrow: 'Morning', time: '7am', title: 'Stock alert', text: 'unga and oil running low.', short: 'Unga and oil running low.', phone: 'Unga and oil are running low. Order before they run out.', icon: 'morning' },
      { eyebrow: 'Midday', time: '1pm', title: 'Rush', text: 'Cash and M-Pesa in one till.', short: 'Cash and M-Pesa in one till.', phone: 'Cash and M-Pesa in one till. Scan and go.', icon: 'rush' },
      { eyebrow: 'Internet Off', time: '3pm', title: 'Keep selling offline', text: 'Keep selling offline.', short: 'Sell offline, sends later.', phone: 'Keep selling offline. Sales send when you are back.', icon: 'offline' },
      { eyebrow: 'Closing', time: '9pm', title: 'Report', text: 'See sales, payments and stock left.', short: 'See sales, payments, stock left.', phone: 'See sales, payments and stock left.', icon: 'report' },
    ],
  },
  {
    path: '/milk-bars', look: 'side', title: 'Milk Bar POS System in Kenya',
    header: { theme: 'white', acts: 'outline', nav: [{ label: 'Products', list: FEATURE_PAGES, caret: true }, { label: 'For Milk Bars', href: '/milk-bars' }, { label: 'Pricing', href: '/plans' }, { label: 'Support', href: '/help' }] },
    description: (name) => `Sell milk by the litre, see milk left and match M-Pesa at closing. ${name} keeps selling when the internet drops.`,
    h1: ['A day in your milk bar,', 'without the guessing.'], lead: 'Litres sold, milk left, cash, M-Pesa and debts, in one closing report.',
    hero: 'milk-hero', heroAlt: 'A milk bar with milk cans, bottles, yoghurt cups and a till',
    extra: '<p class="hcard hc-milk"><span>Milk Left</span><b>18 L</b><i></i></p>',
    moments: [
      { eyebrow: 'Morning', time: '7am', title: 'Morning Delivery', text: 'litres received recorded.', short: 'Litres received recorded.', phone: 'The litres that came in are recorded as stock.', icon: 'delivery', ill: 'milk-ill1' },
      { eyebrow: 'Midday', time: '1pm', title: 'Midday Rush', text: 'Cash and M-Pesa in one till.', short: 'Cash and M-Pesa in one till.', phone: 'Sell by the litre. Cash and M-Pesa in one till.', icon: 'rush', ill: 'milk-ill2' },
      { eyebrow: 'Internet Off', time: '3pm', title: 'Internet Off', text: 'keep selling offline.', short: 'Sell offline, sends later.', phone: 'Keep selling offline. Sales send when you are back.', icon: 'offline', ill: 'milk-ill3' },
      { eyebrow: 'Closing', time: '9pm', title: 'Closing Report', text: 'see litres sold, money collected, milk left.', short: 'Litres sold, money, milk left.', phone: 'See litres sold, money collected and milk left.', icon: 'report', ill: 'milk-ill4' },
    ],
  },
  {
    path: '/chemists', look: 'side', title: 'Chemist and Pharmacy POS System in Kenya',
    header: { theme: 'white', acts: 'getstarted', nav: [{ label: 'Features', href: '/features' }, { label: 'How it Works', href: '/restaurants' }, { label: 'Pricing', href: '/plans' }, { label: 'Support', href: '/help' }] },
    description: (name) => `Sell medicines, track stock and shelf life, and match M-Pesa at closing. ${name} keeps selling when the internet drops.`,
    h1: ['A day in your| chemist,', 'without the guessing.'], lead: 'Bar codes, shelf life, staff sales and profit per product.',
    hero: 'chem-hero', heroAlt: 'A chemist shop with shelves of medicines, a stock alert and a till',
    moments: [
      { eyebrow: 'Morning', time: '7am', title: 'Stock alert', text: 'Medicines running low.', short: 'Medicines running low.', phone: 'Medicines running low. Order before the shelf is empty.', icon: 'morning', ill: 'chem-ill1' },
      { eyebrow: 'Midday', time: '1pm', title: 'Rush', text: 'Cash and M-Pesa in one till.', short: 'Cash and M-Pesa in one till.', phone: 'Cash and M-Pesa in one till.', icon: 'rush', ill: 'chem-ill2' },
      { eyebrow: 'Internet Off', time: '3pm', title: 'Keep selling offline.', text: 'Sales send when you are back online.', short: 'Sell offline, sends later.', phone: 'Keep selling offline. Sales send when you are back.', icon: 'offline', ill: 'chem-ill3' },
      { eyebrow: 'Closing', time: '9pm', title: 'Report', text: 'See sales, payments and stock left.', short: 'See sales, payments, stock left.', phone: 'See sales, payments and stock left.', icon: 'report', ill: 'chem-ill4' },
    ],
  },
];

/** A moment of a plain page: the same words on every size. */
const m = (eyebrow: string, time: string, title: string, text: string, icon: SpotName): Moment =>
  ({ eyebrow, time, title, text, short: text, phone: text, icon });
const OFFLINE = m('Internet Off', '3pm', 'Keep selling', 'Sales send when you are back online.', 'offline');
const CLOSING = m('Closing', '9pm', 'Report', 'Sales, payments and stock left, on the owner\'s phone.', 'report');
const ONLINE = m('Afternoon', '4pm', 'Online order', 'An order from your website lands in the app, paid.', 'website');

/** The kinds of business added 2026-12-31, without a mock-up of their own (owner: not only dukas). */
const PLAIN_PAGES: DayPage[] = [
  {
    path: '/supermarkets', look: 'plain', title: 'Supermarket POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Many tills and branches, one set of books and your own online shop. ${name} keeps every till selling when the internet drops.`,
    h1: ['A day in your supermarket,', 'without the guessing.'], lead: 'Many tills, many branches, one set of books and one online shop.',
    hero: 'basket', heroAlt: 'A basket of groceries: unga, cabbage, oranges and cooking oil',
    moments: [m('Morning', '7am', 'Stock alert', 'Fast movers running low, before the shelf is empty.', 'morning'),
      m('Midday', '1pm', 'Rush', 'Scan bar codes. Cash, M-Pesa and card at every till.', 'rush'), OFFLINE, CLOSING],
  },
  {
    path: '/beauty-shops', look: 'plain', title: 'Beauty Shop and Cosmetics POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Track every product, keep regular customers coming back with points and promo codes, and sell online. ${name} for beauty and cosmetics shops.`,
    h1: ['A day in your beauty shop,', 'without the guessing.'], lead: 'Know your stock and your regular customers, and sell online too.',
    hero: 'stall', heroAlt: 'A shop counter with a till and a card machine',
    moments: [m('Morning', '7am', 'Stock alert', 'Best sellers running low. Order before they run out.', 'morning'),
      m('Midday', '1pm', 'Promo code', 'A regular uses a promo code at the till and earns points.', 'price'), ONLINE, CLOSING],
  },
  {
    path: '/hardware-shops', look: 'plain', title: 'Hardware Shop POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Thousands of items, quotes for big jobs and credit for regular buyers. ${name} keeps your hardware selling when the internet drops.`,
    h1: ['A day in your hardware,', 'without the guessing.'], lead: 'Thousands of items, quotes for big jobs, and credit for regular buyers.',
    hero: 'stall', heroAlt: 'A shop counter with a till and a card machine',
    moments: [m('Morning', '7am', 'Stock alert', 'Cement and nails running low.', 'morning'),
      m('Midday', '1pm', 'Quote', 'A builder asks for a quote for a big job. Send it in minutes.', 'receipt'),
      m('Afternoon', '4pm', 'Credit', 'Regular buyers take on credit. Every debt is tracked.', 'cash'), CLOSING],
  },
  {
    path: '/fashion-shops', look: 'plain', title: 'Clothes and Shoe Shop POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Show your stock online, take M-Pesa and card, and bring customers back with points. ${name} for clothes and shoe shops.`,
    h1: ['A day in your fashion shop,', 'without the guessing.'], lead: 'Your stock online, M-Pesa at the till, and customers who come back.',
    hero: 'stall', heroAlt: 'A shop counter with a till and a card machine',
    moments: [m('Morning', '7am', 'New stock', 'Restock it once: the till and your online shop both show it.', 'stock'),
      m('Midday', '1pm', 'Rush', 'Cash, M-Pesa and card in one till.', 'rush'), ONLINE, CLOSING],
  },
  {
    path: '/electronics-shops', look: 'plain', title: 'Phone and Electronics Shop POS System in Kenya', header: WHITE_HEADER,
    description: (name) => `Bar codes, staff sales, profit per item and your own online shop. ${name} for phone and electronics shops.`,
    h1: ['A day in your electronics shop,', 'without the guessing.'], lead: 'Bar codes, who sold what, profit per item, and an online shop.',
    hero: 'stall', heroAlt: 'A shop counter with a till and a card machine',
    moments: [m('Morning', '7am', 'Stock alert', 'Chargers and earphones running low.', 'morning'),
      m('Midday', '1pm', 'Staff sales', 'Every sale names the staff member who made it.', 'rush'), ONLINE, CLOSING],
  },
];

/** The plain look: text and picture side by side on a computer, one above the other on a phone. */
const PLAIN_CSS = `
body{background:#fbf8f0}
.bp{max-width:1180px;margin:0 auto;padding:40px 24px 8px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,460px);gap:40px;align-items:center}
.bp h1{font-size:52px;line-height:58px;font-weight:700;letter-spacing:-.025em;color:#0d3a22}.bp h1 em{font-style:normal;color:#1f8f47}
.bp .lead{margin-top:18px;font-size:18px;line-height:26px;color:#2a3a30;max-width:480px}
.bp .go3{display:flex;flex-wrap:wrap;align-items:center;gap:24px;margin-top:24px}
.bp .chk{display:flex;flex-wrap:wrap;list-style:none;padding:0;margin:20px 0 0;font-size:14px;color:#2e3a33;gap:20px}.bp .chk li{display:flex;align-items:center;gap:9px}
.bp .bp-pic{width:100%;max-height:440px;object-fit:contain}
.bp-day{max-width:1180px;margin:24px auto 0;padding:0 24px;list-style:none;display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.bp-day li{display:flex;gap:14px;align-items:center;background:#fff;border-radius:14px;padding:16px 14px;box-shadow:0 6px 20px -14px rgba(0,0,0,.35)}
.bp-day .sp{width:56px;height:56px;flex:0 0 auto}.bp-day .eb{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#2f8f47;font-weight:500}
.bp-day h2{font-size:18px;line-height:23px;font-weight:600;color:#15241b}.bp-day p{font-size:14px;line-height:20px;color:#2e3a33;margin-top:2px}
@media (max-width:1199px){.bp{grid-template-columns:minmax(0,1fr) minmax(0,340px)}.bp h1{font-size:38px;line-height:44px}.bp-day{grid-template-columns:repeat(2,1fr)}}
@media (max-width:699px){.bp{grid-template-columns:1fr;padding:22px 18px 0;gap:16px}.bp h1{font-size:29px;line-height:34px;text-align:center}.bp .lead{text-align:center;font-size:15px;line-height:22px;margin:10px auto 0}
  .bp .go3{flex-direction:column;align-items:stretch;gap:10px}.bp .go3 .try{justify-content:center}.bp .go3 .see{justify-content:center}.bp .chk{justify-content:center}
  .bp .bp-pic{max-height:260px}.bp-day{grid-template-columns:1fr;padding:0 16px;gap:10px}}`;

/** Every business page: the mock-ups' first, then the plain ones. */
const PAGES: DayPage[] = [...DAY_PAGES, ...PLAIN_PAGES];

/** The trial and plans buttons under a heading (tablets, phones and the plain look). */
const GO3_CSS = `.go3 .try{display:inline-flex;align-items:center;gap:22px;height:50px;padding:0 26px;border-radius:999px;background:#0e6b3a;color:#fff;font-size:18.5px;font-weight:500;text-decoration:none;white-space:nowrap}
.go3 .see{display:inline-flex;align-items:center;gap:12px;font-size:19px;font-weight:600;color:#0e5a32;text-decoration:none;white-space:nowrap}`;

/** The tablet and phone layouts every business page shares (images 10 and 11). */
const SMALL_CSS = `
.dt,.dm{display:none}@media (max-width:1199px){.dk{display:none}}.mb{display:none}@media (max-width:699px){.mb{display:inline}}
@media (max-width:1199px){
  .dd{display:none!important}.dt{display:grid}
  .top.white{background:transparent;box-shadow:none}.top.white .top-in{height:70px;padding-left:572px}.top.white .brand img{width:34px;height:34px}.top.white .brand b{font-size:23px}.top.white .brand b span{font-size:10px}
  .dt{grid-template-columns:545px minmax(0,1fr);column-gap:22px;padding:0 24px 30px 5px}
  .dt .hero-t{grid-row:1/5;width:545px;max-height:640px;object-fit:contain;object-position:top;margin-top:6px}
  .dt h1{font-size:33px;line-height:40px;font-weight:700;color:#0f3d24;letter-spacing:-.02em;padding-top:50px}.dt h1 em{font-style:normal;color:#1f8f47}
  .dt .lead{font-size:17px;line-height:24px;color:#2a3a30;margin-top:18px}
  .dt ol{list-style:none;padding:0;margin:12px 0 0}.dt li{position:relative;display:grid;grid-template-columns:64px 1fr;column-gap:16px;align-items:center;height:88px;border-bottom:1px solid #efe6d5}
  .dt li:last-child{border:0}.dt li:not(:last-child)::after{content:"";position:absolute;left:31px;top:76px;height:24px;border-left:2px solid #1f6f3b}
  .dt li .sp{width:54px;height:54px}
  .dt h2{font-size:19px;line-height:24px;font-weight:600;color:#15241b}.dt h2 span{font-weight:400;margin:0 8px}.dt p{font-size:14.5px;color:#2e3a33;margin-top:2px}
  .dt .go3{display:flex;justify-content:space-between;align-items:center;margin-top:24px}}
@media (max-width:699px){
  .dt{display:none!important}.dm{display:block;padding:0 20px 20px}
  .top.white{background:#fbf8f0}.top.white .top-in{height:46px;padding-left:20px}.top.white .brand img{width:32px;height:32px}.top.white .brand b{font-size:24px}
  .dm h1{text-align:center;font-size:29px;line-height:30px;font-weight:700;color:#0f4a2a;letter-spacing:-.02em;padding-top:8px}.dm h1 em{font-style:normal}
  .dm .lead{text-align:center;font-size:12px;line-height:14px;color:#2a3a30;margin:6px auto 0;max-width:290px}
  .dm .hero-m{width:100%;margin-top:6px}
  .dm ol{list-style:none;margin:0 2px;padding:6px 12px;background:#f8f1e4;border-radius:10px}
  .dm li{display:grid;grid-template-columns:30px 14px 1fr;column-gap:10px;align-items:start;padding:5px 0}

  .dm .n{font-size:12px;color:#3a463e;margin-top:6px}.dm h2{font-size:12.5px;line-height:16px;font-weight:600;color:#15241b;margin-top:2px}
  .dm h2 i{font-style:normal;font-size:9px;font-weight:600;color:#1f8f47;margin-left:6px}.dm p{font-size:9px;line-height:12px;color:#3a463e}
  .dm .go3{display:flex;flex-direction:column;align-items:stretch;gap:6px;margin:8px 0 0}.dm .go3 .try{justify-content:center;height:31px;font-size:16px;border-radius:14px;gap:0;padding:0}.dm .go3 .try .ic{display:none}.dm .go3 .see{justify-content:center;font-size:13px;font-weight:500}}
${GO3_CSS}`;

/** The restaurant's computer layout (image 12): centred heading, three pictures, the day in a band. */
const CENTRE_CSS = `
body{background:#fbf8f0}
.dd{position:relative;width:1300px;margin:0 auto;padding-bottom:36px}
.dd h1{padding-top:36px;text-align:center;font-size:69px;line-height:77px;font-weight:700;letter-spacing:-.025em;color:#0d3a22}.dd h1 em{font-style:normal}
.dd .lead{text-align:center;margin:18px auto 0;font-size:23px;line-height:32px;color:#2a3a30;max-width:490px}
.dd .pics{display:flex;align-items:flex-end;justify-content:space-between;margin:-4px -10px 0;padding:0}.dd .pics .art:nth-child(1){width:490px}.dd .pics .art:nth-child(2){width:350px}.dd .pics .art:nth-child(3){width:405px}
.dd .band{position:relative;margin-top:50px;list-style:none;display:grid;grid-template-columns:repeat(4,1fr);background:#e6f0df;border-radius:18px;padding:0 0 18px}
.dd .band li{display:flex;flex-direction:column;align-items:center;text-align:center;position:relative}
.dd .band .sp{width:84px;height:84px;margin-top:20px;position:relative;z-index:1}
.dd .band li:not(:last-child)::after{content:"";position:absolute;top:62px;left:calc(50% + 50px);right:calc(-50% + 50px);border-top:2px dashed #7cbf8e}
.dd .band li:not(:last-child)::before{content:"";position:absolute;top:57px;right:calc(-50% + 46px);width:10px;height:10px;border-radius:50%;background:#2a9a48}
.dd .eb{margin-top:14px;letter-spacing:.14em;text-transform:uppercase;font-size:13.5px;color:#2f8f47}
.dd .band h2{font-size:24px;line-height:30px;font-weight:600;color:#15241b;margin-top:2px}.dd .band p{font-size:15px;line-height:21px;color:#2e3a33;max-width:190px;margin-top:6px}
.dd .go2{display:flex;justify-content:center;align-items:center;gap:38px;margin-top:20px}
.dd .try{display:inline-flex;align-items:center;gap:30px;height:62px;padding:0 36px;border-radius:999px;background:#0e6b3a;color:#fff;font-size:24px;font-weight:500;text-decoration:none}
.dd .see{display:inline-flex;align-items:center;gap:16px;font-size:22px;font-weight:600;color:#0e5a32;text-decoration:none}
.dd .end{display:flex;justify-content:center;list-style:none;padding:0;margin:14px 0 0;font-size:15px;color:#5b675f}.dd .end li{padding:0 18px}.dd .end li+li{border-left:1px solid #d8d2c4}
@media (max-width:1299px) and (min-width:1200px){.dd{transform:scale(calc(100vw / 1300px));transform-origin:top center}}`;

/** Shop, milk bar and chemist on a computer (images 21-23): text left, picture right, the day below. */
const SIDE_CSS = `
body{background:#fbf8f0}
.top.white{background:transparent;box-shadow:none}.top.white .top-in{height:62px}
.ds{position:relative;height:var(--sh);overflow:hidden}
.ds .hero{position:absolute;left:calc(50% + var(--hx));top:var(--ht);width:var(--hw);height:auto}
.ds .txt{position:relative;z-index:1;width:1300px;margin:0 auto;padding:var(--tp) 0 0 var(--tl)}
.ds h1{font-size:var(--h1);line-height:var(--lh);font-weight:700;letter-spacing:-.025em;color:#0d3a22;max-width:var(--h1w)}.ds h1 em{font-style:normal;color:var(--h1b,#0d3a22)}
.ds .lead{margin-top:20px;font-size:18px;line-height:26px;color:#2a3a30;max-width:380px}
.ds .go{display:flex;align-items:center;gap:30px;margin-top:24px}
.ds .try{display:inline-flex;align-items:center;gap:22px;height:51px;padding:0 24px;border-radius:var(--br);background:#0e6b3a;color:#fff;font-size:18.5px;font-weight:500;text-decoration:none;box-shadow:0 8px 16px -10px rgba(10,80,40,.7)}
.ds .see{display:inline-flex;align-items:center;gap:12px;font-size:18.5px;font-weight:600;color:#0e5a32;text-decoration:none}
.ds .chk{display:flex;list-style:none;padding:0;margin:24px 0 0;font-size:14px;color:#2e3a33;gap:24px}.ds .chk li{display:flex;align-items:center;gap:9px}
.hcard{position:absolute;z-index:2;background:#fff;border-radius:10px;box-shadow:0 6px 16px -8px rgba(0,0,0,.3);padding:10px 16px 10px 52px;font-size:13px;color:#1d2a22}
.hcard b{display:block;font-size:19px;font-weight:600}.hcard i{display:block;height:5px;border-radius:5px;width:76px;margin-top:6px;background:linear-gradient(#36a24d,#36a24d) 0/72% 100% no-repeat,#e6e0d2}
.hc-milk{left:calc(50% - 70px);top:358px;width:143px}.hc-milk::before{content:"";position:absolute;left:18px;top:14px;width:18px;height:36px;border:2px solid #1d2a22;border-radius:6px 6px 4px 4px}
.ds-day{position:relative;z-index:2;width:1280px;margin:-110px auto 0;list-style:none;padding:0;display:grid;grid-template-columns:repeat(4,1fr)}
.ds-day.cards{gap:44px;margin-top:0;width:1278px}.ds-day.cards li{display:flex;gap:16px;align-items:center;height:103px;padding:0 14px;background:#fff;border-radius:14px;box-shadow:0 6px 20px -14px rgba(0,0,0,.35)}
.ds-day.cards .sp{width:66px;height:66px;flex:0 0 auto}
.ds-day.panel{margin-top:0;width:1250px;background:rgba(255,253,247,.92);border:1px solid #efe6d5;border-radius:18px 18px 0 0;padding:16px 20px 0;column-gap:12px}
.ds-day.panel li{display:grid;grid-template-columns:70px 1fr;column-gap:14px;align-content:start;position:relative}
.ds-day.panel li:not(:last-child)::after{content:"";position:absolute;right:4px;top:30px;width:64px;border-top:2px solid #9fd1a9}.ds-day.panel li:not(:last-child)::before{content:"";position:absolute;right:4px;top:26px;width:8px;height:8px;border-top:2px solid #9fd1a9;border-right:2px solid #9fd1a9;transform:rotate(45deg)}
.ds-day.panel h2{white-space:nowrap}.ds-day.panel p{max-width:150px}.ds-day.cards p{max-width:180px}.ds-day.cards h2{white-space:nowrap;font-size:18px}
.ds-day.panel .sp{width:62px;height:62px}.ds-day.panel .ill{grid-column:1/-1;height:88px;width:auto;object-fit:contain;justify-self:start;margin:10px 0 0 70px}
.ds-day .eb{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:#2f8f47;font-weight:500}
.ds-day h2{font-size:19px;line-height:24px;font-weight:600;color:#15241b}.ds-day p{font-size:14px;line-height:20px;color:#2e3a33;margin-top:2px}
.ds-day.pill .eb{font-weight:600}`;

/** Per page: picture width, text position and heading size, as measured on its mock-up. */
const SIDE_LOOK: Record<string, string> = {
  '/retail-shops': '--hw:840px;--hx:-120px;--ht:3px;--sh:503px;--tp:72px;--tl:9px;--h1:58px;--lh:61px;--h1w:530px;--br:999px',
  '/milk-bars': '--hw:763px;--hx:-43px;--ht:-6px;--sh:458px;--tp:112px;--tl:30px;--h1:55px;--lh:62px;--h1w:620px;--br:9px;--h1b:#24913f',
  '/chemists': '--hw:740px;--hx:-20px;--ht:30px;--sh:461px;--tp:56px;--tl:30px;--h1:57px;--lh:63px;--h1w:600px;--br:999px',
};

/** "Morning|Stock alert" becomes Morning, the time, then Stock alert. */
const heading = (h: string, time: string) => { const [a, b] = h.split('|'); return `${escapeHtml(a)}${time}${b ? ` ${escapeHtml(b)}` : ''}`; };

export function businessPageHtml(path: string, plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string | null {
  const b = PAGES.find((x) => x.path === path);
  if (!b) return null;
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const trial = hasTrial(plans);
  const tryLink = `<a class="try" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'lg')}</a>`;
  const see = `<a class="see" href="/plans">See Plans ${icon(b.look === 'centre' ? 'arrow' : 'chevronRight', 'md')}</a>`;
  const end = [...(trial ? ['No card needed'] : []), 'Set up in minutes', 'Works offline'];
  const h1 = `${escapeHtml(b.h1[0]).replace('|', '<br class="dk">').replace('^', '<br class="mb">')}<br> <em>${escapeHtml(b.h1[1])}</em>`;
  const desk = b.look === 'centre'
    ? `<section class="dd" aria-labelledby="top"><h1 id="top">${h1}</h1><p class="lead">${escapeHtml(b.lead)}</p>
  <div class="pics">${art('r-kiosk', b.heroAlt, '', true)}${art('r-chef', 'A cook stirring a pot in the kitchen')}${art('r-waiter', 'A waiter serving two customers at a table')}</div>
  <ol class="band">${b.moments.map((m) => `<li>${spot(m.icon, 84)}<p class="eb">${escapeHtml(m.eyebrow)}</p><h2>${escapeHtml(m.title)}</h2><p>${escapeHtml(m.text)}</p></li>`).join('')}</ol>
  <div class="go2">${tryLink}${see}</div><ul class="end">${end.map((e) => `<li>${e}</li>`).join('')}</ul></section>`
    : `<section class="ds dd" style="${SIDE_LOOK[b.path]}" aria-labelledby="top">${art(b.hero, b.heroAlt, 'hero', true)}${b.extra ?? ''}
  <div class="txt"><h1 id="top">${h1}</h1><p class="lead">${escapeHtml(b.lead)}</p><div class="go">${tryLink}${see}</div>
  <ul class="chk">${(trial ? ['No card required', 'Works offline', 'Set up in minutes'] : ['Works offline', 'Set up in minutes']).map((c) => `<li>${spot('tick', 16)}${c}</li>`).join('')}</ul></div></section>
<ol class="ds-day dd ${b.moments[0].ill ? `panel${b.path === '/chemists' ? ' pill' : ''}` : 'cards'}">${b.moments.map((m) => `<li>${spot(m.icon, 66)}<div><p class="eb">${escapeHtml(m.eyebrow)}</p><h2>${escapeHtml(m.title)}</h2><p>${escapeHtml(m.text)}</p></div>${m.ill ? art(m.ill, '', 'ill') : ''}</li>`).join('')}</ol>`;
  const solves = solvesHtml('More than a till', 'Your online shop, stock, books, customers, orders and adverts, in the same app.');
  if (b.look === 'plain') {
    const plainH1 = `${escapeHtml(b.h1[0])}<br> <em>${escapeHtml(b.h1[1])}</em>`;
    const chk = (trial ? ['No card required', 'Works offline', 'Set up in minutes'] : ['Works offline', 'Set up in minutes']);
    const body = `<section class="bp" aria-labelledby="top"><div><h1 id="top">${plainH1}</h1><p class="lead">${escapeHtml(b.lead)}</p>
  <div class="go3">${tryLink}${see}</div><ul class="chk">${chk.map((c) => `<li>${spot('tick', 16)}${c}</li>`).join('')}</ul></div>${art(b.hero, b.heroAlt, 'bp-pic', true)}</section>
<ol class="bp-day">${b.moments.map((x) => `<li>${spot(x.icon, 56)}<div><p class="eb">${escapeHtml(x.eyebrow)} ${x.time}</p><h2>${escapeHtml(x.title)}</h2><p>${escapeHtml(x.text)}</p></div></li>`).join('')}</ol>${solves}`;
    return platformPage({
      title: `${b.title} - ${name}`, description: `${b.description(name)}${trial ? ` Try it free for ${plans.trial_days} days.` : ''}`, path: b.path, siteUrl, site, plans,
      body, header: b.header, extraHead: `<style>${PLAIN_CSS}${GO3_CSS}${SOLVES_CSS}</style>`,
    });
  }
  const heroT = b.look === 'centre' ? art('r-tab-scene', b.heroAlt, 'hero-t') : art(b.hero, b.heroAlt, 'hero-t');
  const tab = `<section class="dt" aria-label="${escapeHtml(b.h1.join(' '))}">${heroT}<div><h1>${h1}</h1><p class="lead">${escapeHtml(b.lead)}</p>
  <ol>${b.moments.map((m) => `<li>${spot(m.icon, 54)}<div><h2>${heading(m.tabH ?? m.eyebrow, `<span>${m.time}</span>`)}</h2><p>${escapeHtml(m.short)}</p></div></li>`).join('')}</ol>
  <div class="go3">${tryLink}${see}</div></div></section>`;
  const heroM = b.look === 'centre' ? art('r-m-scene', b.heroAlt, 'hero-m') : art(b.hero, b.heroAlt, 'hero-m');
  const phone = `<section class="dm" aria-label="${escapeHtml(b.h1.join(' '))}"><h1>${h1}</h1><p class="lead">${escapeHtml(b.lead)}</p>${heroM}
  <ol>${b.moments.map((m, i) => `<li>${spot(m.icon, 30, 'mi')}<span class="n">${i + 1}</span><div><h2>${heading(m.phoneH ?? m.eyebrow, `<i>${m.time}</i>`)}</h2><p>${escapeHtml(m.phone)}</p></div></li>`).join('')}</ol>
  <div class="go3">${tryLink}${see}</div></section>`;
  return platformPage({
    title: `${b.title} - ${name}`, description: `${b.description(name)}${trial ? ` Try it free for ${plans.trial_days} days.` : ''}`, path: b.path, siteUrl, site, plans,
    body: `${desk}${tab}${phone}${solves}`, header: b.header,
    extraHead: `<style>${b.look === 'centre' ? CENTRE_CSS : SIDE_CSS}${SMALL_CSS}${SOLVES_CSS}</style>`,
  });
}

/** The paths of the business pages, for the router. */
export const BUSINESS_PATHS = PAGES.map((b) => b.path);
