// The public plans page (SaaS step 7): what the platform's own address shows (the bare platform
// domain and www). Built on the server from get_public_plans (20261204005), no scripts, so it
// works under the site's CSP and for search engines. Every "Choose" button opens the app's
// sign-up with that plan picked (?plan=<code>&cycle=...); the app keeps it until they are signed
// in. It names no business.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';

export * from './platformLayout';
import { PublicPlan, PublicPlans, Cycle, signupLink, PlatformSite, platformPage, planWith } from './platformLayout';

const money = (n: number) => formatPrice('KSh', Number(n) || 0);

function priceLine(p: PublicPlan, cycle: Cycle): string {
  if (p.kind === 'perpetual') {
    return p.one_time_price != null ? `<b>${escapeHtml(money(p.one_time_price))}</b> <span>once</span>` : '<b>Ask us</b>';
  }
  const v = cycle === 'annual' ? p.annual_price : p.monthly_price;
  return v != null ? `<b>${escapeHtml(money(v))}</b> <span>${cycle === 'annual' ? 'a year' : 'a month'}</span>` : '<b>Ask us</b>';
}

/** One plan as a row: name, price and button on the left, what it includes on the right. */
function planRow(p: PublicPlan, data: PublicPlans, cycle: Cycle, below: PublicPlan | null): string {
  const names = new Map(data.modules.map((m) => [m.key, m.name]));
  // Each plan lists only what it adds to the plan below it, so the lists stay short.
  const extras = p.modules.filter((k) => k !== 'own_domain' && !below?.modules.includes(k)).map((k) => names.get(k) ?? k);
  const lines = [
    `${p.max_branches} ${p.max_branches === 1 ? 'branch' : 'branches'}, ${p.max_staff} staff`,
    ...(below ? [`Everything in ${below.name}, plus:`] : ['Till, stock, customers and debts, payments and expenses, staff and shifts', 'KRA eTIMS receipts once you connect eTIMS']),
    ...extras,
    p.modules.includes('own_domain') && !below?.modules.includes('own_domain') ? 'The shop website on your own domain' : '',
    p.ai_daily_cap > 0 && p.ai_daily_cap !== below?.ai_daily_cap ? `${p.ai_daily_cap} AI questions a day` : '',
    p.addons_allowed && !below?.addons_allowed ? 'Single parts of the app can be added' : '',
  ].filter(Boolean);
  const link = signupLink(data.app_url, p.code, cycle);
  const setup = p.setup_fee && Number(p.setup_fee) > 0 ? `<p class="small">Plus ${escapeHtml(money(p.setup_fee))} to set up</p>` : '';
  return `<article class="plan">
  <div class="head">
    <h2>${escapeHtml(p.name)}</h2>
    ${p.description ? `<p class="desc">${escapeHtml(p.description)}</p>` : ''}
    <p class="price">${priceLine(p, cycle)}</p>
    ${setup}
    ${link ? `<a class="btn" href="${escapeHtml(link)}">Choose ${escapeHtml(p.name)}</a>` : '<p class="small">Sign-up opens soon.</p>'}
  </div>
  <ul>${lines.map((l) => `<li${l.endsWith('plus:') ? ' class="plus"' : ''}>${escapeHtml(l)}</li>`).join('')}</ul>
</article>`;
}

/** The comparison table: one row per limit, one column per subscription plan. */
function comparisonTable(subs: PublicPlan[]): string {
  const rows: [string, (p: PublicPlan) => string][] = [
    ['Branches', (p) => String(p.max_branches)],
    ['Staff', (p) => String(p.max_staff)],
    ['Storage', (p) => `${p.storage_mb} MB`],
    ['AI questions a day', (p) => (p.ai_daily_cap > 0 ? String(p.ai_daily_cap) : 'None')],
    ['Own domain for the website', (p) => (p.modules.includes('own_domain') ? 'Yes' : 'No')],
    ['Shop website', (p) => (p.modules.includes('online_store') ? 'Yes' : 'No')],
    ['Add single parts', (p) => (p.addons_allowed ? 'Yes' : 'No')],
  ];
  return `<div class="tablewrap"><table><thead><tr><th></th>${subs.map((p) => `<th>${escapeHtml(p.name)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(([label, f]) => `<tr><th scope="row">${label}</th>${subs.map((p) => `<td>${escapeHtml(f(p))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const PLANS_CSS = `.intro{max-width:44rem}
.cycle{display:flex;gap:22px;margin:22px 0 8px;font-weight:700}.cycle a{color:var(--muted);text-decoration:none;padding-bottom:4px}
.cycle a.on{color:var(--text);background:linear-gradient(var(--band),var(--band)) bottom/100% 3px no-repeat}
.trial{margin:4px 0 0;font-size:16px}
.plans{margin-top:24px}
.plan{display:grid;gap:12px 56px;padding-block:44px;grid-template-columns:minmax(0,1fr)}
@media (min-width:52rem){.plan{grid-template-columns:20rem minmax(0,1fr)}}
.plan h2{margin:0;font-size:1.6rem}.desc{color:var(--muted);margin:4px 0 0}
.price{margin:16px 0 18px;color:var(--muted)}.price b{font-size:2rem;letter-spacing:-.02em;color:var(--text)}
.plan ul{list-style:none;padding:0;margin:0;columns:2 16rem;column-gap:40px}.plan li{padding:5px 0;break-inside:avoid}.plan li.plus{font-weight:700}
.sect h2{margin-top:0}
.tablewrap{overflow-x:auto;margin-top:8px}table{border-collapse:collapse;width:100%;min-width:30rem}
th,td{padding:11px 14px;text-align:left}tbody tr:nth-child(odd){background:var(--soft)}thead th{font-size:1.05rem}
.addons{display:grid;gap:8px 40px;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr));padding:0;list-style:none;margin:8px 0 0}
.notes{max-width:44rem}.notes p{margin:0 0 12px}`;

/** The whole page. */
export function plansPageHtml(data: PublicPlans, cycle: Cycle, siteUrl: string, site: PlatformSite | null = null): string {
  const name = data.platform_name || 'Shop software';
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const perpetual = data.plans.filter((p) => p.kind === 'perpetual');
  const store = planWith(data, 'online_store');
  const ownDomain = planWith(data, 'own_domain');
  const addonPlans = subs.filter((p) => p.addons_allowed).map((p) => p.name).join(', ');
  const trial = data.trial_enabled ? signupLink(data.app_url, 'trial', cycle) : null;
  const addons = data.modules.filter((m) => m.addable && (cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) != null);
  const title = `${name}: plans and prices`;
  const description = `Sales, stock, customers and money for your shop. ${subs.map((p) => p.name).join(', ')} plans${data.trial_enabled ? `, free for ${data.trial_days} days` : ''}.`;
  const tab = (c: Cycle, label: string) =>
    `<a href="${c === 'annual' ? '?cycle=annual' : '/plans'}" class="${cycle === c ? 'on' : ''}"${cycle === c ? ' aria-current="page"' : ''}>${label}</a>`;
  const body = `
<section class="intro">
  <h1>Plans and prices</h1>
  <p class="lead">Every plan has the till, stock, customers, payments and staff. Bigger plans add branches, staff and more parts of the app.</p>
  <nav class="cycle" aria-label="Pay">${tab('monthly', 'Monthly')}${tab('annual', 'Yearly')}</nav>
  ${trial ? `<p class="trial">Not sure yet? <a href="${escapeHtml(trial)}">Try everything free for ${data.trial_days} days</a>. You pay nothing during the trial.</p>` : ''}
</section>
<div class="plans">${subs.map((p, i) => planRow(p, data, cycle, subs[i - 1] ?? null)).join('')}${perpetual.map((p) => planRow(p, data, cycle, null)).join('')}</div>
${subs.length ? `<section class="sect"><h2>Side by side</h2>${comparisonTable(subs)}</section>` : ''}
${addons.length ? `<section class="sect"><h2>Add one part at a time</h2><p class="small">On ${escapeHtml(addonPlans || 'some plans')}, add a single part of the app without moving up a plan.</p><ul class="addons">${addons
    .map((m) => `<li>${escapeHtml(m.name)}: <b>${escapeHtml(money((cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) as number))}</b> ${cycle === 'annual' ? 'a year' : 'a month'}</li>`)
    .join('')}</ul></section>` : ''}
${store ? `<section class="sect notes">
  <h2>The shop website</h2>
  <p>On ${escapeHtml(store)}, the shop gets its own website${site?.domain ? ` at <b>yourshop.${escapeHtml(site.domain)}</b>` : ''}, with the same products and prices as the till, and orders arrive in the app.${ownDomain ? ` ${ownDomain === store ? 'It can also use' : `On ${escapeHtml(ownDomain)} it can use`} the shop's own domain, such as yourshop.co.ke, and send email from it.` : ''}</p>
  ${site?.directory ? '<p><a href="/shops">Shops already online</a></p>' : ''}
</section>` : ''}
<section class="sect notes">
  <h2>Before you pay</h2>
  <p>${Number(data.vat_percent) > 0 ? `Prices are before VAT (${escapeHtml(String(Number(data.vat_percent)))}%).` : 'Prices include everything we charge.'} M-Pesa, card and SMS companies charge their own fees; the app shows an estimate before you choose.</p>
  <p>Moving to a smaller plan never deletes your records. If a payment is late, the app keeps working for a few days, then becomes read-only until it is paid.</p>
  ${data.terms_url && !['/terms', `${siteUrl}/terms`].includes(data.terms_url) ? `<p><a href="${escapeHtml(data.terms_url)}">Plan terms</a></p>` : ''}
</section>`;
  return platformPage({ title, description, path: '/plans', siteUrl, site, plans: data, body, extraHead: `<style>${PLANS_CSS}</style>` });
}
