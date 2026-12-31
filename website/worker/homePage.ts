// The platform's home page (denso.co.ke/), a copy of the owner's mock-ups of 2026-12-30 (images 1-3:
// phone, tablet, computer). Only what the mock-ups show: the promise, the main button, an example of
// the day's till (labelled Example; money with 2 decimals, the house rule) and the kinds of business.
// The pill badge above the heading and the underlines are left out (owner). Prices, plans and the trial
// come from get_public_plans. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { BUSINESS_PAGES, PlatformSite, PublicPlans, brandName, hasTrial, platformPage, trialHref, trialLabel, trialDays, trialSentence } from './platformLayout';
import { art, icon } from './platformArt';
import { spot, SpotName } from './platformSpots';
import { SOLVES_CSS, solvesHtml } from './solves';

const money = (n: number) => formatPrice('KSh', n);
/** The check that links to /download (getting the app is setting up). */
const SET_UP = 'Set up in minutes';

/** The example till (made up, labelled Example): way|amount|sales. The three add up to the total. */
const TILL_TEXT = `Cash|6200|12
M-Pesa|10800|14
Card|1450|2`;
const TILL = TILL_TEXT.split('\n').map((l) => l.split('|')).map(([way, amount, sales]) => ({ way, amount: Number(amount), sales: Number(sales) }));
const TILL_ICON: Record<string, SpotName> = { Cash: 'cash', 'M-Pesa': 'mpesa', Card: 'card' };

/** Example stock: item|size|left|bar width in percent|level. */
const STOCK_TEXT = `Fresh Milk|500ml|16|40|mid|thumb-milk
White Bread|400g|9|44|ok|thumb-bread
Eggs|(tray of 6)|5|35|low|thumb-eggs`;
const STOCK = STOCK_TEXT.split('\n').map((l) => l.split('|')).map(([item, size, left, bar, level, pic]) => ({ item, size, left, bar, level, pic }));

const TYPES = [
  { path: '/retail-shops', label: 'Shop', art: 'type-duka' },
  { path: '/milk-bars', label: 'Milk place', art: 'type-milk' },
  { path: '/restaurants', label: 'Restaurant', art: 'type-restaurant' },
  { path: '/chemists', label: 'Pharmacy', art: 'type-chemist' },
] as const;

/** The six small features under the button on phones and tablets. */
const SIX: { icon: SpotName; label: string }[] = [
  { icon: 'cash', label: 'Cash' }, { icon: 'mpesa', label: 'M-Pesa' }, { icon: 'card', label: 'Card' },
  { icon: 'stock', label: 'Stock' }, { icon: 'report', label: 'Report' }, { icon: 'offline', label: 'Works offline' },
];
/** The four on a computer, and the three under the till on a tablet. */
const FOUR: { icon: SpotName; label: string }[] = [
  { icon: 'mpesa', label: 'M-Pesa reconciled' }, { icon: 'stock', label: 'Stock updated live' }, { icon: 'cash', label: 'Cash' }, { icon: 'report', label: 'Report' },
];
const THREE: { icon: SpotName; label: string }[] = [
  { icon: 'mpesa', label: 'M-Pesa reconciled' }, { icon: 'stock', label: 'Stock updated live' }, { icon: 'offline', label: 'Works offline' },
];

function till(): string {
  const total = TILL.reduce((t, l) => t + l.amount, 0);
  const sales = TILL.reduce((t, l) => t + l.sales, 0);
  return `<figure class="till" aria-label="An example of the day's till: ${escapeHtml(money(total))} from ${sales} sales by cash, M-Pesa and card, with the stock left">
  <div class="t-head"><div><p class="t-title">Today's till</p><p class="t-sub">Nairobi, Shop 12, Tue 11 Mar</p></div><span class="t-ex">EXAMPLE</span></div>
  <div class="t-total"><div><p class="t-lab">Total sales today</p><p class="t-big">${escapeHtml(money(total))}</p><p class="t-lab">42 items, ${sales} sales</p></div>
    <div class="t-close">${spot('receipt', 34)}<span>Closing report ${icon('arrow', 'xs')}</span></div></div>
  <div class="t-ways">${TILL.map((w) => `<div>${spot(TILL_ICON[w.way], 40, 't-ic')}<p class="t-way">${escapeHtml(w.way)}</p><p class="t-amt">${escapeHtml(money(w.amount))}</p><p class="t-cnt">↑ ${w.sales} sales</p></div>`).join('')}</div>
  <div class="t-stock"><div class="t-sh"><p>Stock left</p><span>View all ${icon('chevronRight', 'xs')}</span></div>
    ${STOCK.map((s) => `<div class="t-row ${s.level}">${art(s.pic as 'thumb-milk', '', 't-pic')}<div class="t-bar"><p><b>${escapeHtml(s.item)}</b> <span>${escapeHtml(s.size)}</span><em>${s.left} left</em></p><i style="--w:${s.bar}%"></i></div></div>`).join('')}</div>
  <div class="t-rep">${spot('report', 30)}<div><b>End-of-day report ready</b><p>Cash + M-Pesa + stock variance</p></div><span class="t-btn">View report</span></div>
</figure>`;
}

const list = (items: { icon: SpotName; label: string }[], cls: string) =>
  `<ul class="${cls}">${items.map((f) => `<li>${spot(f.icon, 24)}${escapeHtml(f.label)}</li>`).join('')}</ul>`;

const HOME_CSS = `
body{background:#fdf3e6}
.h{position:relative;overflow:hidden;background:radial-gradient(520px 520px at 1210px 250px,rgba(214,222,186,.42),transparent 70%),linear-gradient(#fdf3e6,#fcf6ec)}
.h-in{position:relative;padding:0 calc(50% - 542px) 0 calc(50% - 558px);display:grid;grid-template-columns:minmax(0,1fr) 467px;column-gap:88px;align-items:start}
.h-left{padding-top:93px}
.h h1{font-size:36px;line-height:38px;font-weight:700;letter-spacing:-.024em;color:#121f17;white-space:nowrap}.lead,.checks li,.four li{white-space:nowrap}
.lead{margin-top:20px;font-size:18px;line-height:22.5px;color:#1f2b24}
.go{display:flex;align-items:center;gap:26px;margin-top:18px}
.go .btn{display:inline-flex;align-items:center;justify-content:center;gap:16px;height:51px;padding:0 32px;border-radius:12px;background:linear-gradient(#25a849,#129245);color:#fff;font-size:20px;font-weight:500;text-decoration:none;box-shadow:0 6px 14px -6px rgba(14,110,50,.6)}
.go .btn:hover{background:#129245}
.go .see{display:inline-flex;align-items:center;gap:8px;font-size:20px;color:#17271d;text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1.5px}
.checks{display:flex;gap:36px;list-style:none;padding:0;margin:17px 0 0;font-size:15px;color:#1f2b24}.checks li{display:flex;align-items:center;gap:12px}
.four{display:flex;list-style:none;padding:12px 0 0;margin:21px 0 0;border-top:1px solid #ecdfc9;font-size:14px;color:#1f2b24}
.four li{display:flex;align-items:center;gap:11px;padding:0 16px}.four li:first-child{padding-left:4px}.four li+li{border-left:1px solid #e6dcc8}
.six,.three{display:none}
.till{margin:43px 0 0;color:#16261c}
.t-head{display:flex;justify-content:space-between;align-items:flex-start;padding:0 4px 0 5px}.t-title{font-size:16px;font-weight:600}.t-sub{font-size:13px;color:#3a463e;margin-top:1px}
.t-ex{background:#fddf80;color:#8a6500;font-size:12px;font-weight:500;letter-spacing:.04em;border-radius:6px;padding:3px 10px;margin-top:5px}
.t-total{display:flex;justify-content:space-between;margin-top:7px;height:86px;border-radius:10px;overflow:hidden;color:#fff;background:linear-gradient(100deg,#005b32 0 66%,#2e824c 66%)}
.t-total>div:first-child{padding:12px 20px}.t-lab{font-size:13px;color:#dcebe0}.t-big{font-size:26px;font-weight:600;line-height:31px;letter-spacing:-.01em}
.t-close{width:155px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:14px}.t-close span{display:flex;align-items:center;gap:6px}
.t-ways{display:grid;grid-template-columns:repeat(3,1fr);margin-top:12px;padding-bottom:9px;border-bottom:1px solid #ebe2cf}
.t-ways>div{padding:0 6px}.t-ways>div+div{border-left:1px solid #ebe2cf;padding-left:23px}
.t-ic{width:40px;height:40px}
.t-way{font-size:13px;margin-top:6px;line-height:16px}.t-amt{font-size:17px;font-weight:600;line-height:20px}.t-cnt{font-size:13px;color:#2f9a4c;line-height:17px}
.t-stock{padding:10px 5px 0}.t-sh{display:flex;justify-content:space-between;align-items:center}.t-sh p{font-size:15px;font-weight:600}.t-sh span{display:flex;align-items:center;gap:6px;font-size:13px;color:#24914a}
.t-row{display:flex;align-items:center;gap:14px;height:31px}.t-pic{width:30px;height:28px;object-fit:contain}.t-bar{flex:1}
.t-bar p{display:flex;font-size:13px;line-height:16px}.t-bar b{font-weight:500}.t-bar span{color:#4b564f;margin-left:4px}.t-bar em{font-style:normal;margin-left:auto;color:#3a463e}
.t-bar i{display:block;height:3px;border-radius:3px;margin-top:4px;background:linear-gradient(var(--c),var(--c)) 0/var(--w) 100% no-repeat,#ddd8c6}
.t-row.mid{--c:#fab554}.t-row.ok{--c:#25a04a}.t-row.low{--c:#f05a3c}.t-row.low em{color:#e5432a}
.t-rep{display:flex;align-items:center;gap:16px;margin-top:12px;height:46px;padding:0 12px 0 22px;border:1px solid #e3ebd2;border-radius:9px;background:#f1f5e3}
.t-rep div{flex:1}.t-rep b{display:block;font-size:13.5px;font-weight:500;color:#16261c;line-height:16px}.t-rep p{font-size:12px;color:#3a463e;line-height:15px}
.t-btn{background:#0e8e43;color:#fff;font-size:15px;font-weight:600;border-radius:7px;padding:4px 20px}
.types{position:relative;margin-top:14px;background:linear-gradient(#fcf7ee,#fbf8f1 30px);padding:7px 0 20px}
.types ul{list-style:none;display:flex;justify-content:center;gap:0;padding:0;margin:0 auto;max-width:1150px}
.types li{flex:0 0 auto}.types a{display:flex;flex-direction:column;align-items:center;color:#16261c;text-decoration:none;font-size:15px;font-weight:500}
.types img{height:170px;width:auto;object-fit:contain;object-position:bottom;margin-bottom:5px}
.types li:nth-child(2) img{margin-left:-8px}
.types .cap{text-align:center;font-size:20px;font-weight:500;color:#16261c;margin-top:12px}
.leaf{position:absolute;right:0;top:115px;width:72px}
.h-band{display:contents}.types{grid-column:1/-1;margin-left:calc(50% - 50vw);margin-right:calc(50% - 50vw)}
@media (max-width:1199px){
  .leaf{display:none}.h{background:#fcf3e6}
  .h-in{grid-template-columns:minmax(0,450px) minmax(0,460px);column-gap:42px;justify-content:space-between;padding:0 37px 0 33px;max-width:none}
  .h-left{padding-top:86px}.h h1{font-size:29.5px;line-height:36px}.lead{font-size:17px;line-height:25px;margin-top:22px}
  .go{flex-direction:column;align-items:stretch;gap:18px;margin-top:24px}.go .btn{height:59px;font-size:21px;border-radius:12px}.go .see{align-self:center;font-size:18px}
  .checks,.four{display:none}
  .six{display:flex;list-style:none;padding:0;margin:30px 0 0;font-size:12px;color:#1f2b24}
  .six li{display:flex;align-items:center;gap:7px;padding:0 7px;white-space:nowrap;font-size:11px}.six li:first-child{padding-left:2px}.six li+li{border-left:1px solid #e6dcc8}
  .six .sp{width:22px;height:22px}
  .till{margin-top:26px}.t-title{font-size:18px}.t-sub{font-size:14px}.t-ex{font-size:13px;padding:4px 10px}
  .t-total{height:104px;border-radius:12px;margin-top:12px}.t-total>div:first-child{padding:15px 18px}.t-lab{font-size:14px}.t-big{font-size:30px;line-height:38px}.t-close{width:150px;font-size:15px}
  .t-ic{width:44px;height:44px}.t-way{font-size:15px;margin-top:8px}.t-amt{font-size:18px;line-height:24px;white-space:nowrap}.t-ways>div+div{padding-left:14px}.t-cnt{font-size:14px}
  .t-ways{margin-top:14px;padding-bottom:12px;border:0}
  .t-sh p{font-size:17px}.t-sh span{font-size:15px}.t-row{height:42px}.t-pic{width:36px;height:34px}.t-bar p{font-size:15px;line-height:19px}.t-bar i{height:4px;margin-top:6px}
  .t-rep{height:62px;border-radius:10px;margin-top:14px;padding:0 12px 0 18px}.t-rep b{font-size:15px;line-height:20px}.t-rep p{font-size:14px;line-height:19px}.t-btn{font-size:16px;padding:8px 18px;border-radius:9px;background:#1d9a4a}
  .three{display:flex;list-style:none;padding:0;margin:36px 0 0;font-size:15px;color:#1f2b24;justify-content:space-between}
  .three li{display:flex;align-items:center;gap:10px;padding:0 8px;white-space:nowrap;font-size:14px}.three li+li{border-left:1px solid #e6dcc8}
  .h-right{grid-column:2;grid-row:1/4}.six{grid-column:1;grid-row:2}.h-band{display:block;grid-column:1;grid-row:3}
  .types{background:none;margin:28px 0 0;padding:0 0 26px}.types ul{justify-content:flex-start;margin-left:-23px}
  .types ul{width:510px;margin-left:-28px}.types li+li{margin-left:-6px}.types li{flex:1 1 0;min-width:0}.types img,.types li:nth-child(n) img{height:auto;width:100%;margin:0}.types a{font-size:0}.types .cap{font-size:13px;text-align:center;margin-top:16px;width:470px;margin-left:-23px}}
@media (max-width:699px){
  .h{background:#fcf6ec}
  .h-in{display:block;padding:0}
  .h-left{position:relative;padding:32px 24px 18px;margin-top:-1px;background:linear-gradient(160deg,#08502f,#0a6136 55%,#08502f);border-radius:0 0 30px 30px;color:#fff}
  .h h1{color:#fff;font-size:21.5px;line-height:27px;letter-spacing:-.02em;white-space:normal}.lead{color:#d7e8dc;font-size:13px;line-height:19px;margin-top:9px;white-space:normal}
  .go{gap:10px;margin-top:11px}.go .btn{height:44px;font-size:15px;border-radius:8px;gap:12px}.go .see{color:#fff;font-size:13px}
  .six{position:relative;margin:9px 0 0;padding:0 8px;justify-content:space-between}
  .six li{flex-direction:column;gap:6px;padding:0;border:0!important;font-size:10px;width:62px;text-align:center}
  .six .sp{width:30px;height:30px}
  .h-right{padding:0 15px}
  .till{margin-top:9px;background:#fffdf9;border:1px solid #efe6d5;border-radius:12px;padding:14px 11px 8px;box-shadow:0 4px 12px -8px rgba(0,0,0,.2)}
  .t-title{font-size:12px}.t-sub{font-size:9.5px}.t-ex{font-size:9px;padding:2px 7px;margin-top:2px}
  .t-total{height:74px;border-radius:8px;margin-top:9px}.t-total>div:first-child{padding:9px 14px}.t-lab{font-size:9.5px}.t-big{font-size:20px;line-height:26px}
  .t-close{width:110px;font-size:10px}.t-close>.sp{width:26px;height:26px}
  .t-ways{margin-top:10px;padding-bottom:6px;border-bottom:1px solid #ebe2cf}.t-ways>div+div{padding-left:16px}
  .t-ic{width:30px;height:30px}.t-way{font-size:9.5px;margin-top:4px;line-height:12px}.t-amt{font-size:13px;line-height:16px}.t-cnt{font-size:9.5px;line-height:13px}
  .t-stock{padding-top:14px}.t-sh p{font-size:11.5px}.t-sh span{font-size:9.5px}.t-row{height:30px;gap:12px}.t-pic{width:22px;height:21px}
  .t-bar p{font-size:9.5px;line-height:12px}.t-bar i{height:3px;margin-top:4px}
  .t-rep{height:45px;margin-top:14px;padding:0 8px 0 12px;gap:10px;border-radius:8px}.t-rep b{font-size:10.5px;line-height:13px}.t-rep p{font-size:8.5px;line-height:12px}.t-btn{font-size:10.5px;padding:5px 13px;border-radius:6px;background:#0e8e43}
  .three{display:none}
  .h-band{margin:0;display:block}
  .types{padding:6px 15px 20px}.types ul{margin:0 -8px;width:auto;justify-content:space-between}.types li{flex:1 1 0}
  .types li+li{margin-left:-4px}.types img,.types li:nth-child(n) img{height:auto;width:100%}.types .cap{width:auto;margin:14px 0 0;font-size:11px}}
/* Narrow tablets (2026-12-31): the two columns don't fit below 1040 px, so one column; no text leaves its box. */
@media (min-width:700px) and (max-width:1039px){
  .h-in{grid-template-columns:minmax(0,1fr);padding:0 33px}.h-left{grid-row:1;padding-top:40px}.six{grid-row:2;flex-wrap:wrap;row-gap:8px}.h-right{grid-column:1;grid-row:3;max-width:560px}.h-band{grid-row:4}
  .three{flex-wrap:wrap;gap:8px 0;justify-content:flex-start}
  .types ul,.types .cap{width:auto;margin-left:0}.kinds{max-width:none;margin-left:0}}
.t-total{height:auto}.t-total>div:first-child{min-width:0}.t-ways>div{min-width:0}
@media (max-width:374px){.t-amt{font-size:11.5px}.t-ways>div+div{padding-left:9px}.t-close{width:92px}}`;

/** The row of links to every kind of business, under the four pictures. */
const KINDS_CSS = `.kinds{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px;margin:10px auto 0;max-width:900px;font-size:15px}
.types .kinds a{display:inline;color:#0e5a32;font-weight:500;font-size:inherit;text-decoration:none}.kinds a:hover{text-decoration:underline}
@media (max-width:1199px){.kinds{justify-content:flex-start;max-width:470px;margin-left:-23px;font-size:13px}}@media (max-width:699px){.kinds{justify-content:center;margin:10px 0 0;font-size:12px;gap:4px 12px}}`;

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const days = trialDays(plans);
  // Search words owners use (website review 2026-12-29): POS, Kenya. The online shop first, then stock and
  // books, for every kind of business (owner 2026-12-31). No price: prices are only on /plans (owner rule 2026-12-16).
  const title = `${name}: POS, Online Shop and Books for Kenyan Businesses`;
  const description = `Sell in store and online from one app, with no extra website to build. Stock, books, customers, orders and adverts. Works offline.${trialSentence(plans)}`;
  const checks = [...(days ? ['No card needed'] : []), 'Works offline', SET_UP];
  const body = `
<section class="h" aria-labelledby="top">
  ${art('leaf-right', '', 'leaf')}
  <div class="h-in">
    <div class="h-left">
      <h1 id="top">Your shop, in your pocket.</h1>
      <p class="lead"><b>Sell in store and online. Know your stock. Know your money.</b><br> ${escapeHtml(name)} works on phone, tablet and computer. Even without internet.</p>
      <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'lg')}</a><a class="see" href="/features">See how it works ${icon('chevron', 'sm')}</a></div>
      <ul class="checks">${checks.map((c) => `<li>${spot('tick', 16)}${c === SET_UP ? `<a href="/download">${escapeHtml(c)}</a>` : escapeHtml(c)}</li>`).join('')}</ul>
      ${list(FOUR, 'four')}
    </div>
    ${list(SIX, 'six')}
    <div class="h-right">${till()}${list(THREE, 'three')}</div>
    <div class="h-band"><div class="types"><ul>${TYPES.map((t) => `<li><a href="${t.path}">${art(t.art, t.label)}<span>${escapeHtml(t.label)}</span></a></li>`).join('')}</ul>
      <p class="cap">For shops, supermarkets, beauty, hardware, fashion, restaurants &amp; more</p>
      <p class="kinds">${BUSINESS_PAGES.map((k) => `<a href="${k.path}">${escapeHtml(k.label)}</a>`).join('')}</p></div></div>
  </div>
</section>
${solvesHtml('One app for the whole business', 'Your own online shop without building another website, and everything behind it.')}`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead: `<style>${HOME_CSS}${KINDS_CSS}${SOLVES_CSS}</style>` });
}
