// The platform's home page (denso.co.ke/), plan docs/superpowers/plans/2026-12-08-landing-page-sell-online.md.
// It leads with the price, the shop's own website and books that keep themselves: an amber band
// with a restaurant receipt, the shop website with a real picture of one, a day with the app,
// the plans as cards and the questions owners ask. Every price, plan name, trial and late-payment
// day comes from get_public_plans; every claim is something the app does today. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, cheapestPlan, platformPage, planWith, subsByPrice, trialHref, trialLabel } from './platformLayout';
import { latePaymentText, planGrid, PLAN_CSS } from './planCards';
import { PICTURE_CSS, receipt, storePicture } from './homePictures';

const money = (n: number) => formatPrice('KSh', n);

/** " Transfers: Pro and up." when a module needs a plan above the cheapest, else "". */
function needs(plans: PublicPlans, module: string, label: string): string {
  const name = planWith(plans, module);
  return name && name !== cheapestPlan(plans)?.name ? ` ${label}: ${name} and up.` : '';
}

/** A day with the app, in order. Each line is a screen in the app. */
function day(plans: PublicPlans): { when: string; text: string }[] {
  return [
    { when: 'Opening', text: `Staff clock in on their own phones. Low-stock alerts show what to reorder, and stock can be moved between branches at cost.${needs(plans, 'transfers', 'Transfers')}` },
    { when: 'At the counter', text: 'Scan a barcode or search, hold a cart while the next customer pays, and take cash, M-Pesa, Airtel Money, card or bank. A mobile money sale needs its transaction code, so every payment can be matched to the statement. Regular customers can buy on credit and pay later.' },
    { when: 'When the internet drops', text: 'Cash and mobile money sales are kept on the device and sent when the connection is back. Credit sales wait for the connection, so a customer\'s debt is never counted twice.' },
    { when: 'Deliveries', text: `Give an order to a rider by name. What the rider is owed is recorded that day and paid later from petty cash or an account.${needs(plans, 'deliveries', 'Deliveries')}` },
    { when: 'Closing', text: 'End the shift and count the cash. The shift report shows what came in by each way of paying, next to expenses and petty cash.' },
    { when: 'Month end', text: `Profit, spending and what customers owe come straight from the sales, payments and expenses, which are also posted to double-entry books as they happen. Nobody types them in twice.${needs(plans, 'accounting', 'The books screen')}` },
  ];
}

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
    { q: 'Can it send receipts to KRA?', a: 'The app sends receipts to KRA eTIMS once your business connects eTIMS in Settings, under Receipts and printing. Until then the app adds no VAT to any sale.' },
    { q: 'Who can see my records?', a: 'Only your business. Each staff member sees only what their role allows, and the database enforces this as well as the app.' },
    { q: 'What happens if I stop paying?', a: `${latePaymentText(plans)} Moving to a smaller plan never deletes your records.` },
  ];
}

/** What the shop website costs, from the plan data, or '' when nothing sells it. */
function storePrice(plans: PublicPlans): string {
  const subs = plans.plans.filter((p) => p.kind === 'subscription');
  const anyPlan = subs.length > 0 && subs.every((p) => p.addons_allowed);
  const addon = (key: string) => {
    const m = plans.modules.find((x) => x.key === key && x.addable);
    return anyPlan && m?.addon_monthly_price != null ? Number(m.addon_monthly_price) : null;
  };
  const store = planWith(plans, 'online_store');
  const storeAddon = addon('online_store');
  const domain = planWith(plans, 'own_domain');
  const domainAddon = addon('own_domain');
  const parts = [
    store ? `Included in ${escapeHtml(store)}.` : '',
    storeAddon != null ? `${store ? 'Any other plan' : 'Any plan'} can add it for ${escapeHtml(money(storeAddon))} a month.` : '',
    domain ? `Your own address, such as yourshop.co.ke, is included in ${escapeHtml(domain)}${domainAddon != null ? `, or added to any plan for ${escapeHtml(money(domainAddon))} a month` : ''}.` : '',
  ].filter(Boolean);
  return parts.length ? `<p class="cost">${parts.join(' ')}</p>` : '';
}

const HOME_CSS = `.band{background:var(--band);color:var(--band-text);box-shadow:0 0 0 100vmax var(--band);clip-path:inset(0 -100vmax);padding-block:28px 64px}
.band .lead{color:#3a3014}.band a:not(.btn){color:#141414}
.hero{display:grid;gap:40px;align-items:center;grid-template-columns:minmax(0,1fr)}
@media (min-width:56rem){.hero{grid-template-columns:minmax(0,1.25fr) minmax(0,.85fr)}}
.hero .from{font-size:1.35rem;font-weight:800;letter-spacing:-.01em;margin:14px 0 0;color:#141414}
.hero .go{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;margin-top:28px}.hero .go a:not(.btn){font-weight:700}
.hero .fine{font-size:15px;margin-top:14px;color:#3a3014}
.site{background:var(--soft);box-shadow:0 0 0 100vmax var(--soft);clip-path:inset(0 -100vmax);padding-block:64px;display:grid;gap:36px 56px;grid-template-columns:minmax(0,1fr);align-items:center}
@media (min-width:56rem){.site{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}}
@media (max-width:55.99rem){.site .store-pic{order:-1}}
.site p{max-width:34rem;margin:0 0 14px}.site .cost{font-weight:700}
.day{display:grid;gap:28px 48px;margin:28px 0 0;grid-template-columns:minmax(0,1fr)}
@media (min-width:48rem){.day{grid-template-columns:12rem minmax(0,40rem)}}
.day dt{font-weight:800;font-size:1.15rem;letter-spacing:-.01em}.day dd{margin:0;color:var(--muted)}
@media (max-width:47.99rem){.day dd{margin-top:-22px}}
.qs{max-width:44rem;margin-top:16px}.qs details{padding-block:10px;border-bottom:1px solid var(--line)}
.qs summary{cursor:pointer;font-weight:700;font-size:1.05rem;list-style:none;display:flex;justify-content:space-between;gap:16px}.qs summary::-webkit-details-marker{display:none}
.qs summary::after{content:"+";font-weight:400;font-size:1.3rem;line-height:1;color:var(--muted)}.qs details[open] summary::after{content:"\\2212"}
.qs details p{margin:8px 0 0;color:var(--muted)}`;

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = plans.platform_name || site?.name || 'Denso';
  const subs = plans.plans.filter((p) => p.kind !== 'perpetual');
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const cheap = cheapestPlan(plans);
  const questions = faq(plans);
  const title = `${name}: till, stock, books and an online shop for Kenyan businesses`;
  const description = `${name} gives a Kenyan business its till, stock and money records and its own website, on Android, Windows, Linux and the web${cheap?.monthly_price != null ? `, from ${money(Number(cheap.monthly_price))} a month` : ''}${days ? `. ${days} days free` : ''}.`;
  const body = `
<section class="band"><div class="hero">
  <div>
    <h1>Sell at the counter and online. The books keep themselves.</h1>
    <p class="lead">${escapeHtml(name)} gives your business a till, stock records, money records and its own website. It runs on Android, Windows, Linux and in any browser.</p>
    ${cheap?.monthly_price != null ? `<p class="from">Plans from ${escapeHtml(money(Number(cheap.monthly_price)))} a month.</p>` : ''}
    <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a><a href="/plans">See plans and prices</a></div>
    ${days ? `<p class="fine">${days} days free with every part of the app switched on. You pay nothing during the trial.</p>` : ''}
  </div>
  ${receipt()}
</div></section>
<section class="site" aria-labelledby="site">
  <div>
    <h2 id="site">Your shop, open online</h2>
    <p>Every product and price in the till shows on your own website${site?.domain ? ` at yourshop.${escapeHtml(site.domain)}` : ''}. Customers pay by M-Pesa prompt or card, and the order arrives in the app.</p>
    <p>Stock is held for a customer while they pay, so two people can't buy the last one.</p>
    <p>It comes ready for groceries, restaurants, salons, fashion, pharmacies, hardware and more, and you can change the look in the app.</p>
    ${storePrice(plans)}
    ${site?.directory ? '<p><a href="/shops">See shops already online</a></p>' : ''}
  </div>
  ${storePicture(site, name)}
</section>
<section class="sect" aria-labelledby="day"><h2 id="day">A day with ${escapeHtml(name)}</h2>
  <p class="lead measure">What the app does on its own, from opening time to month end.</p>
  <dl class="day">${day(plans).map((d) => `<dt>${escapeHtml(d.when)}</dt><dd>${escapeHtml(d.text)}</dd>`).join('')}</dl>
</section>
${subs.length ? `<section class="sect" aria-labelledby="plans"><h2 id="plans">Plans</h2>
  <p class="lead measure">Every plan has the till, stock, customers, payments and staff. Choose by size, and add single parts when you need them.</p>
  ${planGrid(plans, 'monthly', true)}
  <p><a href="/plans">Compare everything each plan includes</a></p>
</section>` : ''}
<section class="sect" aria-labelledby="faq"><h2 id="faq">Questions owners ask</h2>
  <div class="qs">${questions.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('')}</div>
</section>`;
  const extraHead = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  // Every "<" becomes \u003c so the JSON cannot close its script tag.
  }).replaceAll('<', '\\u003c')}</script>
<style>${HOME_CSS}${PICTURE_CSS}${PLAN_CSS}</style>`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead, onBand: true });
}
