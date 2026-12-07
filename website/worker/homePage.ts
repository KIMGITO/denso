// The platform's home page (denso.co.ke/). An amber band with a till receipt (what the app
// prints), then a shop's day in the app, the shop website, the plans and the questions owners
// ask. Every claim is something the app does today; a feature that needs a bigger plan names it,
// from the plan data (planWith), so the page never promises more than the plan gives.
// Server-built, no scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, platformPage, planWith, trialHref, trialLabel } from './platformLayout';

const money = (n: number) => formatPrice('KSh', n);

/** " (Pro and up)" when a module needs a plan above the cheapest, else "". */
function needs(plans: PublicPlans, module: string): string {
  const name = planWith(plans, module);
  const cheapest = plans.plans.filter((p) => p.kind === 'subscription').sort((a, b) => Number(a.monthly_price ?? 0) - Number(b.monthly_price ?? 0))[0];
  return name && cheapest && name !== cheapest.name ? ` ${name} and up.` : '';
}

/** A shop's day, in order. Each line is a screen in the app. */
function day(plans: PublicPlans): { when: string; text: string }[] {
  return [
    { when: 'Opening', text: `Staff clock in on their own phones. Low-stock alerts show what to reorder, and stock can be moved between branches at cost.${needs(plans, 'transfers') ? ` Transfers:${needs(plans, 'transfers')}` : ''}` },
    { when: 'At the counter', text: 'Scan a barcode or search, hold a cart while the next customer pays, and take cash, M-Pesa, Airtel Money, card or bank. A mobile money sale needs its transaction code, so every payment can be matched to the statement. Regular customers can buy on credit and pay later.' },
    { when: 'When the internet drops', text: 'Cash and mobile money sales are kept on the device and sent when the connection is back. Credit sales wait for the connection, so a customer\'s debt is never counted twice.' },
    { when: 'Deliveries', text: `Give an order to a rider by name. What the rider is owed is recorded that day and paid later from petty cash or an account.${needs(plans, 'deliveries') ? ` Deliveries:${needs(plans, 'deliveries')}` : ''}` },
    { when: 'Closing', text: 'End the shift and count the cash. The shift report shows what came in by each way of paying, next to expenses and petty cash.' },
    { when: 'Month end', text: `Profit, spending and what customers owe come from the same records as the sales. Each sale, payment and expense is also posted to double-entry books.${needs(plans, 'accounting') ? ` The books screen:${needs(plans, 'accounting')}` : ''}` },
  ];
}

function faq(plans: PublicPlans): { q: string; a: string }[] {
  const days = plans.trial_enabled ? plans.trial_days : 0;
  return [
    { q: 'Is there a free trial?', a: days ? `Yes, ${days} days on your own shop with every part of the app switched on. You pay nothing during the trial.` : 'Not at the moment. Choose a plan on the plans page.' },
    { q: 'Does it work with M-Pesa?', a: 'Yes. Cash, M-Pesa, Airtel Money, card and bank are the five ways to pay, and each can be switched off. M-Pesa and Airtel Money sales need the transaction code.' },
    { q: 'Can it send receipts to KRA?', a: 'The app sends receipts to KRA eTIMS once your business connects eTIMS in Settings, under Receipts and printing. Until then the app adds no VAT to any sale.' },
    { q: 'What if the internet goes down?', a: 'Sales are kept on the device and sent when you are back online. Sales on credit need the connection.' },
    { q: 'Which devices can I use?', a: 'Android phones and tablets, Windows and Linux computers, and any web browser. Receipts print on Bluetooth and network receipt printers.' },
    { q: 'Can other businesses see my records?', a: 'No. Each business sees only its own records, and each staff member sees only what their role allows. The database enforces this, not only the app.' },
    { q: 'What happens if I stop paying?', a: 'Nothing is deleted. The app keeps working for a few days after a missed payment, then becomes read-only until it is paid.' },
  ];
}

/** The example sale on the receipt (made up, typical of a Kenyan grocery). */
const EXAMPLE_SALE = [
  { item: 'Sugar 2kg', qty: 1, price: 380 },
  { item: 'Fresh milk 500ml', qty: 3, price: 60 },
  { item: 'Bread 400g', qty: 2, price: 70 },
  { item: 'Cooking oil 1L', qty: 1, price: 340 },
];
/** Loyalty earns 2 points per shilling paid (migration 20261108002). */
const POINTS_PER_KSH = 2;

/** A receipt as the till prints it: the one picture on the page. An example sale, not a real one. */
function receipt(): string {
  const total = EXAMPLE_SALE.reduce((t, l) => t + l.qty * l.price, 0);
  return `<figure class="receipt" aria-label="An example receipt from the till">
  <div class="paper">
    <p class="r-shop">Wanjiru Groceries<br><span>Kimathi Street, Nyeri</span></p>
    <p class="r-meta"><span>TXN-6A41C09E</span><span>Sat 14:32</span></p>
    <table>${EXAMPLE_SALE.map((l) => `<tr><td>${l.item}<br><span>${l.qty} x ${formatPrice('', l.price).trim()}</span></td><td>${money(l.qty * l.price)}</td></tr>`).join('')}</table>
    <p class="r-total"><span>Total</span><span>${money(total)}</span></p>
    <p class="r-meta"><span>M-Pesa</span><span>SKL4H2X9QP</span></p>
    <p class="r-meta"><span>Served by</span><span>Achieng</span></p>
    <p class="r-thanks">Points earned: ${(total * POINTS_PER_KSH).toLocaleString('en-KE')}</p>
  </div>
  <figcaption>The same sale has already taken the items off the shelf count and posted the money to the books.</figcaption>
</figure>`;
}

const HOME_CSS = `.band{background:var(--band);color:var(--band-text);box-shadow:0 0 0 100vmax var(--band);clip-path:inset(0 -100vmax);padding-block:28px 64px;margin-bottom:24px}
.band .lead{color:#3a3014}.band a:not(.btn){color:#141414}
.hero{display:grid;gap:40px;align-items:center;grid-template-columns:minmax(0,1fr)}
@media (min-width:56rem){.hero{grid-template-columns:minmax(0,1.25fr) minmax(0,.85fr)}}
.hero .go{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;margin-top:28px}.hero .go a:not(.btn){font-weight:700}
.hero .fine{font-size:15px;margin-top:14px;color:#3a3014}
.receipt{margin:0;justify-self:center;width:min(100%,20rem)}
.paper{background:#fffef9;color:#1c1c1c;font:13.5px/1.45 ui-monospace,"Cascadia Mono","DejaVu Sans Mono",Menlo,monospace;padding:22px 20px 28px;transform:rotate(1.6deg);
  --z:8px;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/calc(2*var(--z)) 100%;filter:drop-shadow(0 18px 18px rgba(80,50,0,.25))}
.paper p{margin:0}.r-shop{text-align:center;font-weight:700;margin-bottom:14px!important}.r-shop span{font-weight:400}
.r-meta{display:flex;justify-content:space-between;gap:12px}
.paper table{width:100%;border-collapse:collapse;margin:12px 0}.paper td{padding:3px 0;vertical-align:top}.paper td:last-child{text-align:right;white-space:nowrap}.paper td span{color:#666}
.r-total{display:flex;justify-content:space-between;font-weight:700;font-size:15.5px;padding-block:8px;margin-bottom:8px!important;background:linear-gradient(#1c1c1c,#1c1c1c) top/100% 1px no-repeat}
.r-thanks{text-align:center;margin-top:14px!important;color:#666}
.receipt figcaption{font-size:14px;margin-top:22px;color:#3a3014;max-width:20rem}
.day{display:grid;gap:28px 48px;margin:28px 0 0;grid-template-columns:minmax(0,1fr)}
@media (min-width:48rem){.day{grid-template-columns:12rem minmax(0,40rem)}}
.day dt{font-weight:800;font-size:1.15rem;letter-spacing:-.01em}.day dd{margin:0;color:var(--muted)}
@media (max-width:47.99rem){.day dd{margin-top:-22px}}
.site{background:var(--soft);box-shadow:0 0 0 100vmax var(--soft);clip-path:inset(0 -100vmax);padding-block:56px;margin-top:64px}
.site p{max-width:40rem}
.prices{margin:24px 0 0;padding:0;list-style:none;max-width:46rem}
.prices li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 24px;padding-block:14px}
.prices b{font-size:1.2rem}.prices .amt{text-align:right;font-weight:700;white-space:nowrap}.prices .amt span{font-weight:400;color:var(--muted);font-size:14px}
.prices p{margin:0;color:var(--muted);grid-column:1/-1}
.qs{max-width:44rem;margin-top:16px}.qs details{padding-block:10px}
.qs summary{cursor:pointer;font-weight:700;font-size:1.05rem;list-style:none;display:flex;justify-content:space-between;gap:16px}.qs summary::-webkit-details-marker{display:none}
.qs summary::after{content:"+";font-weight:400;font-size:1.3rem;line-height:1;color:var(--muted)}.qs details[open] summary::after{content:"\\2212"}
.qs details p{margin:8px 0 0;color:var(--muted)}`;

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = plans.platform_name || site?.name || 'Denso';
  const subs = plans.plans.filter((p) => p.kind !== 'perpetual');
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const questions = faq(plans);
  const store = planWith(plans, 'online_store');
  const ownDomain = planWith(plans, 'own_domain');
  const title = `${name}: shop software for sales, stock, M-Pesa and KRA receipts`;
  const description = `${name} is a till, stock book and money record for Kenyan shops, on Android, Windows, Linux and the web${days ? `. ${days} days free` : ''}.`;
  const price = (p: (typeof subs)[number]) =>
    p.monthly_price != null ? `${escapeHtml(money(Number(p.monthly_price)))} <span>a month</span>` : 'Ask us';
  const body = `
<section class="band"><div class="hero">
  <div>
    <h1>Sell at the counter. Stock and books update by themselves.</h1>
    <p class="lead">${escapeHtml(name)} is a till, a stock book and a money record for Kenyan shops. It runs on Android phones, Windows and Linux computers, and in the browser.</p>
    <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a><a href="/plans">Plans and prices</a></div>
    ${days ? `<p class="fine">You pay nothing during the ${days} days.</p>` : ''}
  </div>
  ${receipt()}
</div></section>
<section class="sect" aria-labelledby="day"><h2 id="day">A day in the shop</h2>
  <p class="lead measure">What the app does, in the order a shop uses it.</p>
  <dl class="day">${day(plans).map((d) => `<dt>${escapeHtml(d.when)}</dt><dd>${escapeHtml(d.text)}</dd>`).join('')}</dl>
</section>
${store ? `<section class="site" aria-labelledby="site"><h2 id="site">A website for the shop</h2>
  <p>On ${escapeHtml(store)}, the shop gets its own website${site?.domain ? ` at yourshop.${escapeHtml(site.domain)}` : ''}, with the same products and prices as the till. Customers order online and the order arrives in the app.${ownDomain ? ` ${ownDomain === store ? 'It can also use' : `On ${escapeHtml(ownDomain)} it can use`} the shop's own domain, such as yourshop.co.ke.` : ''}</p>
  ${site?.directory ? '<p><a href="/shops">Shops already online</a></p>' : ''}
</section>` : ''}
${subs.length ? `<section class="sect" aria-labelledby="plans"><h2 id="plans">Plans</h2>
  <ul class="prices">${subs.map((p) => `<li><b>${escapeHtml(p.name)}</b><span class="amt">${price(p)}</span>${p.description ? `<p>${escapeHtml(p.description)}</p>` : ''}</li>`).join('')}</ul>
  <p><a href="/plans">What each plan includes</a></p>
</section>` : ''}
<section class="sect" aria-labelledby="faq"><h2 id="faq">Questions owners ask</h2>
  <div class="qs">${questions.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('')}</div>
</section>`;
  const extraHead = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  // "<" becomes \u003c so the JSON cannot close its script tag: matches "</script>", leaves "a" alone.
  }).replace(/</g, '\\u003c')}</script>
<style>${HOME_CSS}</style>`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead, onBand: true });
}
