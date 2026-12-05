// The public plans page (SaaS step 7): what the platform's own address shows (the bare platform
// domain and www). Built on the server from get_public_plans (20261204005), no scripts, so it
// works under the site's CSP and for search engines. Every "Choose" button opens the app's
// sign-up with that plan picked (?plan=<code>&cycle=...); the app keeps it until they are signed
// in. It names no business.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';

export * from './platformLayout';
import { PublicPlan, PublicPlans, Cycle, signupLink, PlatformSite, platformPage } from './platformLayout';

const money = (n: number) => formatPrice('KSh', Number(n) || 0);

function priceLine(p: PublicPlan, cycle: Cycle): string {
  if (p.kind === 'perpetual') {
    return p.one_time_price != null ? `<b>${escapeHtml(money(p.one_time_price))}</b> <span>once</span>` : '<b>Ask us</b>';
  }
  const v = cycle === 'annual' ? p.annual_price : p.monthly_price;
  return v != null ? `<b>${escapeHtml(money(v))}</b> <span>${cycle === 'annual' ? 'a year' : 'a month'}</span>` : '<b>Ask us</b>';
}

function planCard(p: PublicPlan, data: PublicPlans, cycle: Cycle, highlight: boolean): string {
  const names = new Map(data.modules.map((m) => [m.key, m.name]));
  const extras = p.modules.filter((k) => k !== 'own_domain').map((k) => names.get(k) ?? k);
  const lines = [
    `Up to ${p.max_branches} ${p.max_branches === 1 ? 'branch' : 'branches'} and ${p.max_staff} staff`,
    'Selling, stock, customers, money and staff',
    'KRA eTIMS receipts',
    ...extras,
    p.modules.includes('own_domain') ? 'Your own web address for the shop' : '',
    p.ai_daily_cap > 0 ? `${p.ai_daily_cap} AI questions a day` : '',
    p.addons_allowed ? 'Add single modules when you need them' : '',
  ].filter(Boolean);
  const link = signupLink(data.app_url, p.code, cycle);
  const setup = p.setup_fee && Number(p.setup_fee) > 0 ? `<p class="small">Plus ${escapeHtml(money(p.setup_fee))} to set up</p>` : '';
  return `<article class="plan card${highlight ? ' best' : ''}">
  <h2>${escapeHtml(p.name)}</h2>
  ${p.description ? `<p class="desc">${escapeHtml(p.description)}</p>` : ''}
  <p class="price">${priceLine(p, cycle)}</p>
  ${setup}
  <ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ul>
  ${link ? `<a class="btn" style="display:block" href="${escapeHtml(link)}">Choose ${escapeHtml(p.name)}</a>` : '<p class="small">Sign-up opens soon.</p>'}
</article>`;
}

/** The comparison table: one row per limit, one column per subscription plan. */
function comparisonTable(subs: PublicPlan[]): string {
  const rows: [string, (p: PublicPlan) => string][] = [
    ['Branches', (p) => String(p.max_branches)],
    ['Staff', (p) => String(p.max_staff)],
    ['Storage', (p) => `${p.storage_mb} MB`],
    ['AI questions a day', (p) => (p.ai_daily_cap > 0 ? String(p.ai_daily_cap) : 'None')],
    ['Own web address', (p) => (p.modules.includes('own_domain') ? 'Yes' : 'No')],
    ['Add single modules', (p) => (p.addons_allowed ? 'Yes' : 'No')],
  ];
  return `<div class="tablewrap"><table><thead><tr><th></th>${subs.map((p) => `<th>${escapeHtml(p.name)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(([label, f]) => `<tr><th scope="row">${label}</th>${subs.map((p) => `<td>${escapeHtml(f(p))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const PLANS_CSS = `.plan{display:flex;flex-direction:column}.plan.best{border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 35%,transparent)}
.plan h2{margin:0;font-size:1.2rem}.desc{color:var(--muted);margin:4px 0 0;font-size:14px}
.price{margin:14px 0 2px;font-size:14px;color:var(--muted)}.price b{font-size:1.6rem;color:var(--text)}
.plan ul{list-style:none;padding:0;margin:14px 0 18px;flex:1}.plan li{padding:4px 0 4px 22px;position:relative;font-size:14px}
.plan li:before{content:"";position:absolute;left:4px;top:11px;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.tabs{display:inline-flex;gap:4px;padding:4px;border:1px solid var(--line);border-radius:12px;margin:16px 0 4px;background:var(--card)}
.tabs a{padding:6px 14px;border-radius:9px;color:var(--text);text-decoration:none;font-weight:600;font-size:14px}.tabs a.on{background:var(--accent);color:var(--accent-text)}
.tablewrap{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:30rem}th,td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;font-size:14px}thead th{font-size:15px}
.addons{display:grid;gap:6px;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));padding:0;list-style:none;margin:0}`;

/** The whole page. */
export function plansPageHtml(data: PublicPlans, cycle: Cycle, siteUrl: string, site: PlatformSite | null = null): string {
  const name = data.platform_name || 'Shop software';
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const perpetual = data.plans.filter((p) => p.kind === 'perpetual');
  const best = subs.length >= 2 ? subs[Math.floor(subs.length / 2)]?.code : undefined;
  const trial = data.trial_enabled ? signupLink(data.app_url, 'trial', cycle) : null;
  const addons = data.modules.filter((m) => m.addable && (cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) != null);
  const title = `${name}: plans and prices`;
  const description = `Sales, stock, customers and money for your shop. ${subs.map((p) => p.name).join(', ')} plans${data.trial_enabled ? `, free for ${data.trial_days} days` : ''}.`;
  const tab = (c: Cycle, label: string) =>
    `<a href="${c === 'annual' ? '?cycle=annual' : '/plans'}" class="${cycle === c ? 'on' : ''}"${cycle === c ? ' aria-current="page"' : ''}>${label}</a>`;
  const body = `
<section class="center">
  <h1>Plans and prices</h1>
  <p class="lead">Sales, stock, customers and money for your shop, on your phone and computer. Each business sees only its own records.</p>
  <nav class="tabs" aria-label="Pay">${tab('monthly', 'Monthly')}${tab('annual', 'Yearly')}</nav>
  ${trial ? `<p><b>Try it free for ${data.trial_days} days.</b> No payment to start. <a class="btn" href="${escapeHtml(trial)}">Start free trial</a></p>` : ''}
</section>
<div class="grid">${subs.map((p) => planCard(p, data, cycle, p.code === best)).join('')}</div>
${subs.length ? `<section><h2>Compare plans</h2>${comparisonTable(subs)}</section>` : ''}
${addons.length ? `<section class="card"><h2 style="margin-top:0">Add-ons for Pro</h2><ul class="addons">${addons
    .map((m) => `<li>${escapeHtml(m.name)}: <b>${escapeHtml(money((cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) as number))}</b> ${cycle === 'annual' ? 'a year' : 'a month'}</li>`)
    .join('')}</ul></section>` : ''}
${perpetual.length ? `<div class="grid">${perpetual.map((p) => planCard(p, data, cycle, false)).join('')}</div>` : ''}
<section class="card">
  <h2 style="margin-top:0">A website for every shop</h2>
  <p class="small">Every shop gets its own website${site?.domain ? `, free at <b>yourshop.${escapeHtml(site.domain)}</b>` : ''}, with its own products, prices, guides and contact page. On Pro Plus it can use its own domain, such as www.yourshop.co.ke, and send email from it. Each website has its own search engine settings, sitemap and address, so customers find the shop on Google by its own name.</p>
  ${site?.directory ? '<p class="small"><a href="/shops">See shops that use us</a></p>' : ''}
</section>
<section class="card">
  <h2 style="margin-top:0">Good to know</h2>
  <p class="small">${Number(data.vat_percent) > 0 ? `Prices are before VAT (${escapeHtml(String(Number(data.vat_percent)))}%).` : 'Prices include everything we charge.'} M-Pesa, card and SMS companies charge separately; the app shows estimates when you choose.</p>
  <p class="small">Moving to a smaller plan never deletes your records. If a payment is late, the app keeps working for a few days, then becomes read-only until it is paid.</p>
  ${data.terms_url && !['/terms', `${siteUrl}/terms`].includes(data.terms_url) ? `<p class="small"><a href="${escapeHtml(data.terms_url)}">Plan terms</a></p>` : ''}
</section>`;
  return platformPage({ title, description, path: '/plans', siteUrl, site, plans: data, body, extraHead: `<style>${PLANS_CSS}</style>` });
}
