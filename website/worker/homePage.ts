// The platform's home page (denso.co.ke/), redesigned on 2026-12-30 from the owner's mock-ups:
// a hero with an example of the day's till, the four kinds of business, a day in a restaurant, the
// shop website, the plans, the questions owners ask and a closing invitation. Every price, plan
// name, trial and late-payment day comes from get_public_plans; every claim is something the app
// does today; the till figures are a labelled example. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { BUSINESS_PAGES, PlatformSite, PublicPlans, brandName, cheapestPlan, platformPage, planWith, subsByPrice, trialHref, trialLabel, whatsappHref } from './platformLayout';
import { kraText, latePaymentText, planGrid, PLAN_CSS } from './planCards';
import { art, icon, IconName } from './platformArt';
import { checkList, ctaBand, dayTimeline, goButtons, SECTION_CSS, trialChecks } from './platformSections';

const money = (n: number) => formatPrice('KSh', n);

function faq(plans: PublicPlans): { q: string; a: string }[] {
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const cheap = cheapestPlan(plans);
  const biggest = subsByPrice(plans).reduce((n, p) => Math.max(n, p.max_branches), 0);
  const cost = cheap?.monthly_price != null
    ? `Plans start at ${money(Number(cheap.monthly_price))} a month${cheap.annual_price != null ? `, or ${money(Number(cheap.annual_price))} a year` : ''}. `
    : '';
  return [
    { q: 'How much does it cost, and can I try it first?', a: `${cost}${days ? `You can try every part of the app free for ${days} days and pay nothing during the trial.` : 'Choose a plan on the plans page.'}` },
    { q: 'What kind of business is it for?', a: `Shops, mini-marts, restaurants, salons, pharmacies, hardware stores and other businesses that sell over a counter${biggest > 1 ? `, from one branch up to ${biggest} branches` : ''}.` },
    { q: 'Which payments does it take?', a: 'Cash, M-Pesa, Airtel Money, card and bank, and you can switch off any you don\'t use. M-Pesa and Airtel Money sales need the transaction code, so each payment can be matched to the statement. Regular customers can buy on credit and pay later.' },
    { q: 'Does it work without internet, and on which devices?', a: 'Cash and mobile money sales are kept on the device and sent when the connection is back; credit sales wait for it. It runs on Android phones and tablets, Windows and Linux computers and any web browser, and prints to Bluetooth and network receipt printers.' },
    { q: 'How does it work with KRA and eTIMS?', a: kraText(plans) },
    { q: 'Who can see my records?', a: 'Only your business. Each staff member sees only what their role allows, and the database enforces this as well as the app.' },
    { q: 'What happens if I stop paying?', a: `${latePaymentText(plans)} Moving to a smaller plan never deletes your records.` },
  ];
}

/** The example till on the first screen (made up, labelled EXAMPLE): way|amount|sales. The three add up to the total. */
const TILL_TEXT = `Cash|6200|12
M-Pesa|10800|14
Card|1450|2`;
const TILL = TILL_TEXT.split('\n').map((l) => l.split('|')).map(([way, amount, sales]) => ({ way, amount: Number(amount), sales: Number(sales) }));
const TILL_ICON: Record<string, IconName> = { Cash: 'cash', 'M-Pesa': 'phone', Card: 'card' };

/** Example stock: item|size|left|bar width in percent|level (ok, low, out). */
const STOCK_TEXT = `Fresh milk|500ml|16|70|ok
White bread|400g|9|40|low
Eggs|tray of 6|5|20|out`;
const STOCK = STOCK_TEXT.split('\n').map((l) => l.split('|')).map(([item, size, left, bar, level]) => ({ item, size, left, bar, level }));

/** The example of the day's till: totals by way of paying, stock left and the closing report. */
function tillCard(): string {
  const total = TILL.reduce((t, l) => t + l.amount, 0);
  const sales = TILL.reduce((t, l) => t + l.sales, 0);
  return `<figure class="till" aria-label="An example of the day's till: ${escapeHtml(money(total))} from ${sales} sales by cash, M-Pesa and card, with the stock left">
  <div class="till-head"><div><p class="till-title">Today's till</p><p class="small">Example shop, Nairobi</p></div><span class="ex">Example</span></div>
  <div class="till-total"><div><p>Total sales today</p><p class="big">${escapeHtml(money(total))}</p><p>${sales} sales</p></div><div class="till-close">${icon('receipt', 'xxl')}<span>Closing report</span></div></div>
  <div class="till-ways">${TILL.map((w) => `<div><span class="chip-ic">${icon(TILL_ICON[w.way], 'base')}</span><p>${escapeHtml(w.way)}</p><p class="amt">${escapeHtml(money(w.amount))}</p><p class="cnt">${w.sales} ${w.sales === 1 ? 'sale' : 'sales'}</p></div>`).join('')}</div>
  <div class="till-stock"><p class="till-sub">Stock left</p>${STOCK.map((s) => `<div class="st ${s.level}"><p><b>${escapeHtml(s.item)}</b> ${escapeHtml(s.size)}<span>${s.left} left</span></p><i style="--w:${s.bar}%"></i></div>`).join('')}</div>
  <div class="till-report">${icon('report', 'lg')}<div><b>End-of-day report ready</b><p>Cash, M-Pesa and expenses</p></div><span class="till-btn">View report</span></div>
</figure>`;
}

/** The kinds of business, each with its picture and its own page. */
const TYPES: { path: string; label: string; art: 'type-duka' | 'type-milk' | 'type-restaurant' | 'type-chemist' }[] = [
  { path: '/dukas', label: 'Duka', art: 'type-duka' },
  { path: '/milk-bars', label: 'Milk bar', art: 'type-milk' },
  { path: '/restaurants', label: 'Restaurant', art: 'type-restaurant' },
  { path: '/chemists', label: 'Chemist', art: 'type-chemist' },
];

const STRIP: { icon: IconName; label: string }[] = [
  { icon: 'phone', label: 'M-Pesa matched' }, { icon: 'box', label: 'Stock up to date' }, { icon: 'cash', label: 'Cash' }, { icon: 'chart', label: 'Reports' },
];

const FAQ_ICONS: IconName[] = ['tag', 'store', 'card', 'devices', 'fileCheck', 'shield', 'history'];

const HOME_CSS = `.hero{display:grid;gap:36px 64px;grid-template-columns:minmax(0,1fr);align-items:center;padding-top:40px}
@media (min-width:48rem){.hero{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:32px}}@media (min-width:64rem){.hero{grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr);gap:64px}}
@media (min-width:48rem) and (max-width:63.99rem){.hero h1{font-size:2.3rem}.hero .lead{font-size:1.1rem}.strip li{padding-inline:10px;font-size:14px}}
.hero h1{font-size:clamp(2.3rem,3.7vw,3.3rem)}.hero .lead{font-size:1.25rem}
.hero .from{margin:16px 0 0;font-weight:700;color:var(--head)}
.strip{display:flex;flex-wrap:wrap;row-gap:10px;gap:10px 0;list-style:none;padding:18px 0;margin:28px 0 0;border-block:1px solid var(--line)}
.strip li{display:flex;align-items:center;gap:8px;padding-inline:14px;font-weight:600;color:var(--head);font-size:15px;white-space:nowrap}.strip li:first-child{padding-left:0}.strip li+li{border-left:1px solid var(--line)}
.strip .ic{color:var(--green)}
@media (max-width:47.99rem){.hero{padding-top:0}
  .hero-text{background:var(--deep);color:#fff;margin-inline:-20px;padding:32px 20px 36px;border-radius:0 0 30px 30px}
  .hero-text h1{color:#fff;font-size:2.15rem}.hero-text .lead{color:#cfe7d6;font-size:1.1rem}.hero-text .from{color:#fff}
  .hero-text .go{flex-direction:column;align-items:stretch;text-align:center}.hero-text .link-arrow{color:#fff;justify-content:center}.hero-text .checks{color:#cfe7d6}.hero-text .checks .ic{color:#6fdc95}
  .strip{border:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:4px}.strip li{flex-direction:column;gap:6px;padding:0;border:0!important;font-size:13px;text-align:center;white-space:normal;line-height:1.25}
  .strip .ic{width:48px;height:48px;padding:12px;border-radius:50%;background:var(--mint)}}
.till{margin:0;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:22px;box-shadow:var(--shadow);font-size:16px}
.till p{margin:0}.till-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.till-title{font-weight:800;font-size:1.2rem;color:var(--head)}
.ex{background:var(--yellow);color:#7a5a00;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:4px 12px;border-radius:8px}
.till-total{margin-top:14px;background:var(--green);color:#fff;border-radius:18px;padding:18px 22px;display:flex;justify-content:space-between;gap:16px;align-items:center}
.till-total p{color:#cfe7d6;font-size:15px}.till-total .big{color:#fff;font-size:clamp(1.8rem,4vw,2.3rem);font-weight:800;letter-spacing:-.02em;line-height:1.2}
.till-close{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:14px;font-weight:600;text-align:center;padding-left:18px;border-left:1px solid rgba(255,255,255,.18)}
.till-ways{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:16px}.till-ways>div{padding:4px 14px}.till-ways>div+div{border-left:1px solid var(--line)}.till-ways>div:first-child{padding-left:4px}
.till-ways .chip-ic{width:44px;height:44px;margin-bottom:6px}.till-ways .amt{font-weight:800;font-size:1.05rem;color:var(--head);white-space:nowrap}.till-ways .cnt{color:var(--btn);font-weight:600;font-size:14px}
  .till-ways{grid-template-columns:minmax(0,1fr);gap:6px}.till-ways>div{display:grid;grid-template-columns:44px minmax(0,1fr) auto;grid-template-rows:auto auto;column-gap:12px;align-items:center;padding:6px 0!important;border:0!important}
  .till-ways .chip-ic{grid-row:1/3;margin:0}.till-ways .amt{grid-column:3;grid-row:1/3}.till-ways .cnt{grid-column:2}}
.till-stock{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}.till-sub{font-weight:800;color:var(--head);margin-bottom:6px!important}
.st{padding:5px 0}.st p{display:flex;gap:6px;font-size:15px}.st p span{margin-left:auto;color:var(--muted)}.st i{display:block;height:6px;border-radius:9px;background:linear-gradient(var(--c),var(--c)) 0/var(--w) 100% no-repeat,#ece6d8;margin-top:5px}
.st.ok{--c:var(--btn)}.st.low{--c:var(--orange)}.st.out{--c:var(--red)}.st.out p span{color:var(--red);font-weight:700}
.till-report{margin-top:14px;display:flex;align-items:center;gap:14px;background:var(--mint);border:1px solid var(--mint-line);border-radius:16px;padding:14px 16px;color:var(--green)}
.till-report div{flex:1}.till-report b{color:var(--head)}.till-report p{font-size:14px;color:var(--muted)}
.till-btn{background:var(--green);color:#fff;font-weight:700;border-radius:10px;padding:9px 16px;font-size:15px;white-space:nowrap}
.types{list-style:none;padding:0;margin:56px 0 0;display:grid;gap:18px;grid-template-columns:repeat(2,minmax(0,1fr))}
@media (min-width:48rem){.types{grid-template-columns:repeat(4,minmax(0,1fr))}}
.types a{display:flex;flex-direction:column;align-items:center;gap:6px;text-decoration:none;color:var(--head);font-weight:700;font-size:1.1rem}
.types img{width:100%;aspect-ratio:16/10;object-fit:contain;object-position:bottom;transition:transform .2s ease}.types a:hover img{transform:translateY(-4px)}
.types-cap{text-align:center;font-size:1.3rem;font-weight:600;color:var(--head);margin:22px 0 0}
.center{text-align:center}.center .lead{margin-inline:auto}
.scene{display:grid;gap:18px;grid-template-columns:minmax(0,1fr);align-items:end;margin-top:36px}.scene .art{margin-inline:auto}
@media (min-width:48rem){.scene{grid-template-columns:1.25fr 1fr 1fr}}
@media (max-width:47.99rem){.scene .art:not(:first-child){display:none}}
.feats{display:grid;gap:18px;grid-template-columns:minmax(0,1fr);background:var(--mint);border-radius:24px;padding:28px 24px;margin-top:28px;list-style:none}
@media (min-width:40rem){.feats{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (min-width:64rem){.feats{grid-template-columns:repeat(4,minmax(0,1fr));padding:32px}}
.feats li{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px}.feats .chip-ic{width:72px;height:72px;background:var(--card);box-shadow:0 0 0 2px var(--mint-line);margin-bottom:8px}
.feats h3{font-size:1.2rem}.feats p{margin:0;color:var(--muted);font-size:16px}
.steps{list-style:none;padding:0;margin:28px 0 0;display:grid;gap:18px;grid-template-columns:minmax(0,1fr);counter-reset:s}
@media (min-width:56rem){.steps{grid-template-columns:repeat(3,minmax(0,1fr))}}
.steps li{display:flex;gap:14px;align-items:flex-start;counter-increment:s}.steps li::before{content:counter(s);flex:0 0 auto;width:40px;height:40px;border-radius:50%;background:var(--green);color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:1.1rem}
.steps h3{font-size:1.15rem}.steps p{margin:0;color:var(--muted);font-size:16px}
.online-pics{position:relative}@media (min-width:48rem){.online-pics{grid-template-columns:.75fr 1fr 1fr}.online-pics .art:first-child{max-height:26rem;width:auto}}.pin{position:absolute;display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px 12px;font-size:14px;font-weight:600;box-shadow:var(--shadow);color:var(--head)}
.pin .ic{color:var(--btn)}.pin.a{left:0;top:18%}.pin.b{left:40%;top:16%}.pin.c{right:0;top:20%}
@media (max-width:47.99rem){.pin{display:none}}
.note{text-align:center;margin:24px 0 0;color:var(--muted)}
.faq-top{display:grid;gap:24px 48px;grid-template-columns:minmax(0,1fr);align-items:start}@media (min-width:56rem){.faq-top{grid-template-columns:minmax(0,1fr) 24rem}}
.ask{display:flex;gap:16px;background:var(--mint);border:1px solid var(--mint-line);border-radius:20px;padding:22px}.ask p{margin:4px 0 8px;color:var(--muted);font-size:16px}.ask b{color:var(--head);font-size:1.1rem}
.qs{list-style:none;padding:0;margin:32px 0 0;display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}@media (min-width:52rem){.qs{grid-template-columns:repeat(2,minmax(0,1fr))}}
.qs li{display:flex;gap:18px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;box-shadow:var(--shadow)}
@media (max-width:30rem),(min-width:48rem) and (max-width:63.99rem){.till{padding:16px}.till-total{padding:16px}.till-close span{display:none}.till-total .big{font-size:1.75rem}
.qs .chip-ic{width:60px;height:60px}.qs h3{font-size:1.2rem;margin-bottom:6px}.qs p{margin:0;color:var(--muted);font-size:16px}`;

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const subs = plans.plans.filter((p) => p.kind !== 'perpetual');
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const cheap = cheapestPlan(plans);
  const from = cheap?.monthly_price != null ? money(Number(cheap.monthly_price)) : null;
  const questions = faq(plans);
  const wa = whatsappHref(site, `Hello, I would like to know more about ${name}.`);
  const store = planWith(plans, 'online_store');
  const setupFee = subs.some((p) => Number(p.setup_fee) > 0);
  // Search words owners use (website review 2026-12-29): POS, M-Pesa, eTIMS, Kenya.
  const title = `${name}: M-Pesa & eTIMS Till for Kenyan Shops`;
  const description = `Sell, track stock and match M-Pesa at closing. Keeps selling offline, on Android, Windows or any browser.${from ? ` From ${from} a month.` : ''}${days ? ` Try it free for ${days} days.` : ''}`;
  const body = `
<section class="hero" aria-labelledby="top">
  <div class="hero-left">
    <div class="hero-text">
      <h1 id="top">At closing time, you know exactly what you sold. No more guessing. No more missing money.</h1>
      <p class="lead">Track cash, M-Pesa and stock in one place, so you can close with confidence every day.</p>
      <div class="go"><a class="btn big" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'md')}</a><a class="link-arrow" href="#plans">See plans ${icon('chevron', 'sm')}</a></div>
      ${from ? `<p class="from">Plans from ${escapeHtml(from)} a month.</p>` : ''}
      ${checkList(trialChecks(plans))}
    </div>
    <ul class="strip">${STRIP.map((s) => `<li>${icon(s.icon, 'lg')}${escapeHtml(s.label)}</li>`).join('')}</ul>
  </div>
  ${tillCard()}
</section>
<ul class="types" aria-label="Kinds of business">${TYPES.map((t) => `<li><a href="${t.path}">${art(t.art, '')}<span>${escapeHtml(t.label)}</span></a></li>`).join('')}</ul>
<p class="types-cap">For dukas, milk bars, restaurants, chemists and more</p>

<section class="sect center" id="day" aria-labelledby="day-h">
  <h2 id="day-h">A day in your restaurant, without the guessing.</h2>
  <p class="lead">From morning prep to closing, ${escapeHtml(name)} keeps your kitchen, till and stock in step.</p>
  <div class="scene">${art('restaurant-kiosk', 'A small restaurant with a counter, shelves and tables')}${art('chef', 'A cook stirring a pot in the kitchen')}${art('waiter-table', 'A waiter serving two customers at a table')}</div>
  ${dayTimeline([
    { icon: 'sun', when: 'Morning', title: 'Stock alert', text: 'Tomatoes are running low, so you know what to buy before service starts.' },
    { icon: 'bell', when: 'Lunch rush', title: 'One till', text: 'Cash and M-Pesa in one till, and each M-Pesa sale carries its code.' },
    { icon: 'wifiOff', when: 'Internet off', title: 'Keep selling', text: 'Cash and mobile money sales are kept on the device and sent when it is back.' },
    { icon: 'chart', when: 'Closing', title: 'Closing report', text: 'See what came in by each way of paying, next to expenses, before you go home.' },
  ])}
  ${goButtons(plans)}
  <p class="note"><a href="/restaurants">How it works for restaurants</a> · ${BUSINESS_PAGES.filter((b) => b.path !== '/restaurants').map((b) => `<a href="${b.path}">${escapeHtml(b.label)}</a>`).join(' · ')}</p>
</section>

<section class="sect" id="online" aria-labelledby="online-h">
  <div class="center"><h2 id="online-h">Your shop, open online. Even after you close.</h2>
  <p class="lead">Every business can have its own website${site?.domain ? `, such as yourshop.${escapeHtml(site.domain)}` : ''}. Your prices from the till show online, and customers pay by M-Pesa prompt or card.</p></div>
  <div class="scene online-pics">${art('online-phone', 'A phone showing a shop website with groceries and an M-Pesa button')}${art('rider', 'A rider on a motorbike taking an order to a customer')}${art('stall-vendor', 'A shopkeeper at a counter with fresh produce and a till')}
    <span class="pin a">${icon('check', 'sm')}Your own website</span><span class="pin b">${icon('pin', 'sm')}Riders for deliveries</span><span class="pin c">${icon('check', 'sm')}Same prices as the till</span></div>
  <ul class="feats">
    <li><span class="chip-ic">${icon('cash', 'xxl')}</span><span class="eyebrow">Payments</span><h3>One till</h3><p>Cash, M-Pesa, Airtel Money, card and bank, in the shop and online.</p></li>
    <li><span class="chip-ic">${icon('phone', 'xxl')}</span><span class="eyebrow">Matching</span><h3>M-Pesa codes</h3><p>Every M-Pesa sale carries its transaction code, so it can be found on the statement.</p></li>
    <li><span class="chip-ic">${icon('box', 'xxl')}</span><span class="eyebrow">Stock</span><h3>Held while they pay</h3><p>Stock is held for a customer while they pay, so two people can't buy the last one.</p></li>
    <li><span class="chip-ic">${icon('wifiOff', 'xxl')}</span><span class="eyebrow">Offline</span><h3>Sell offline</h3><p>In the shop, cash and mobile money sales carry on when the internet drops.</p></li>
  </ul>
  <ol class="steps">
    <li><div><h3>Customer orders online</h3><p>From your website, any time of day.</p></div></li>
    <li><div><h3>Pays by M-Pesa prompt or card</h3><p>The payment is checked before the order is confirmed.</p></div></li>
    <li><div><h3>The order lands in your app</h3><p>Ready to pack, send with a rider or collect.</p></div></li>
  </ol>
  <p class="note">It comes ready for groceries, restaurants, salons, fashion, pharmacies, hardware and more.${store ? ' <a href="/plans">See which plans include the shop website</a>.' : ''}${site?.directory ? ' <a href="/shops">See shops already online</a>.' : ''}</p>
</section>

${subs.length ? `<section class="sect center" id="plans" aria-labelledby="plans-h"><h2 id="plans-h">Simple pricing. No surprises.</h2>
  <p class="lead">${setupFee ? 'A one-time setup fee applies. ' : ''}Every plan has the till, stock, customers, payments and staff.</p>
  ${planGrid(plans, 'monthly', true)}
  <p class="note">${icon('shield', 'md')} Prices in KSh. <a href="/plans">Compare everything each plan includes</a>.</p>
</section>` : ''}

<section class="sect" id="faq" aria-labelledby="faq-h">
  <div class="faq-top"><div><h2 id="faq-h">Questions? Answered.</h2><p class="lead">What Kenyan shop owners ask before they start, with clear answers.</p></div>
  ${wa ? `<div class="ask"><span class="chip-ic">${icon('chat', 'xl')}</span><div><b>Still have questions?</b><p>Send us a message and a person answers.</p><a class="link-arrow" href="${escapeHtml(wa)}">Ask us on WhatsApp ${icon('arrow', 'sm')}</a></div></div>` : ''}</div>
  <ul class="qs">${questions.map((f, i) => `<li><span class="chip-ic">${icon(FAQ_ICONS[i % FAQ_ICONS.length], 'xl')}</span><div><h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p></div></li>`).join('')}</ul>
</section>

${ctaBand({ plans, site, id: 'invite', heading: 'Close today knowing your numbers.', text: 'Track cash, M-Pesa and stock in one place, and close every day with confidence.', waText: `Hello, I would like to know more about ${name}.`, button: days && trialHref(plans) !== '/plans' ? 'Start free trial' : undefined })}`;
  const extraHead = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  // Every "<" becomes \u003c so the JSON cannot close its script tag.
  }).replaceAll('<', '\\u003c')}</script>
<link rel="preload" as="image" href="/platform/art/type-duka.webp">
<style>${SECTION_CSS}${HOME_CSS}${PLAN_CSS}</style>`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead, flush: true });
}
