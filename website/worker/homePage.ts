// The platform's home page (denso.co.ke/): leads to the free trial, then what the app does,
// three steps, a plans preview and the questions owners ask. Server-built, no scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, platformPage, trialHref, trialLabel } from './platformLayout';

const TILES: { title: string; text: string }[] = [
  { title: 'Sell faster', text: 'A till for the counter and the phone: barcodes, held carts, receipts and sales that keep working when the internet drops.' },
  { title: 'Know your stock', text: 'Stock by branch, low-stock alerts, transfers, and a restock that updates your books.' },
  { title: 'Keep your customers', text: 'Customer accounts, debt you can chase, loyalty points and messages to the people who buy from you.' },
  { title: 'Track every shilling', text: 'M-Pesa, Airtel Money, card, bank and cash in one place, with expenses, petty cash and real books behind them.' },
  { title: 'Run your team', text: 'Cashiers, managers and riders each see only what they should. Delivery pay and shifts are recorded.' },
  { title: 'Get a website', text: 'Every shop gets its own website for online orders, found on Google by the shop\'s own name.' },
];

const STEPS = [
  { title: 'Sign up', text: 'Make an account and start the free trial.' },
  { title: 'Add your products', text: 'Type them in, or bring your price list.' },
  { title: 'Start selling', text: 'Open the till on your phone or computer and make your first sale.' },
];

function faq(plans: PublicPlans): { q: string; a: string }[] {
  const days = plans.trial_enabled ? plans.trial_days : 0;
  return [
    { q: 'Is there a free trial?', a: days ? `Yes. You get ${days} days free to try everything on your own shop. You do not need to pay to start.` : 'Choose a plan on the plans page. Each plan can be cancelled at any time.' },
    { q: 'Does it work with M-Pesa?', a: 'Yes. It records M-Pesa, Airtel Money, card, bank and cash payments, and can send an M-Pesa prompt to the customer\'s phone.' },
    { q: 'Can it send receipts to KRA?', a: 'Yes. Once your business connects KRA eTIMS, receipts are sent to KRA from the app.' },
    { q: 'What if the internet goes down?', a: 'Sales you make offline are kept on the device and sent when you are back online.' },
    { q: 'Which devices can I use?', a: 'Android phones, Windows and Linux computers, and any web browser.' },
    { q: 'Can other shops see my records?', a: 'No. Each business sees only its own records, and staff only see what their role allows.' },
  ];
}

export function homePageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = plans.platform_name || site?.name || 'Denso';
  const subs = plans.plans.filter((p) => p.kind !== 'perpetual');
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const questions = faq(plans);
  const title = `${name}: shop software for sales, stock, M-Pesa and KRA receipts`;
  const description = `Run your shop with ${name}: sales, stock, customers and money, M-Pesa and KRA eTIMS${days ? `. ${days} days free` : ''}.`;
  const price = (p: (typeof subs)[number]) => (p.monthly_price != null ? `${escapeHtml(formatPrice('KSh', Number(p.monthly_price)))} <span class="small">a month</span>` : 'Ask us');
  const body = `
<section class="hero center">
  <h1>Run your shop: sales, stock, M-Pesa, customers and KRA receipts</h1>
  <p class="lead">${escapeHtml(name)} puts selling, stock, money and staff in one app on your phone and computer.${days ? ` ${days} days free, no payment to start.` : ''}</p>
  <p><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a> <a class="btn ghost" href="/plans">See plans</a></p>
</section>
<section aria-labelledby="what"><h2 id="what">What it does</h2>
  <div class="grid">${TILES.map((t) => `<div class="tile card"><h3>${escapeHtml(t.title)}</h3><p class="small">${escapeHtml(t.text)}</p></div>`).join('')}</div>
</section>
<section aria-labelledby="how"><h2 id="how">How it works</h2>
  <ol class="steps">${STEPS.map((s, i) => `<li class="step card"><span class="n">${i + 1}</span><h3>${escapeHtml(s.title)}</h3><p class="small">${escapeHtml(s.text)}</p></li>`).join('')}</ol>
</section>
<section aria-labelledby="plans"><h2 id="plans">Plans</h2>
  <div class="grid">${subs.map((p) => `<a class="card planlink" href="/plans"><h3>${escapeHtml(p.name)}</h3><p class="small">${escapeHtml(p.description ?? '')}</p><p class="pr">${price(p)}</p></a>`).join('')}</div>
  <p><a href="/plans">See everything in each plan</a></p>
</section>
<section aria-labelledby="faq"><h2 id="faq">Questions</h2>
  ${questions.map((f) => `<details class="card"><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('')}
</section>
<section class="center"><h2>Ready to try it?</h2><p><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a></p></section>`;
  const extraHead = `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: questions.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }).replace(/</g, '\\u003c')}</script>
<style>.hero{padding:24px 0 8px}.hero .btn{margin:6px}.tile h3,.step h3,.planlink h3{margin:0 0 6px;font-size:1.05rem}.tile p,.step p{margin:0}
.steps{list-style:none;padding:0;margin:0;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))}.step .n{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--accent);color:var(--accent-text);font-weight:800;margin-bottom:8px}
.planlink{text-decoration:none;color:var(--text)}.planlink .pr{margin:8px 0 0;font-weight:800;font-size:1.3rem}.planlink p{margin:0}
details.card{margin-top:10px}summary{cursor:pointer;font-weight:700}details p{margin:8px 0 0;color:var(--muted)}</style>`;
  return platformPage({ title, description, path: '/', siteUrl, site, plans, body, extraHead });
}
