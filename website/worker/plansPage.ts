// The public plans page (SaaS step 7): what the platform's own address shows (the bare platform
// domain and www). Built on the server from get_public_plans (20261204005), no scripts, so it
// works under the site's CSP and for search engines. Every "Choose" button opens the app's
// sign-up with that plan picked (?plan=<code>&cycle=...); the app keeps it until they are signed
// in. It names no business.
import { escapeHtml } from '../src/render';

export * from './platformLayout';
import { PublicPlans, Cycle, signupLink, PlatformSite, platformPage, planWith, brandName, cheapestPlan, whatsappHref } from './platformLayout';
import { formatPrice } from '../src/numbers';
import { addonCards, featureTable, kraText, latePaymentText, planGrid, PLAN_CSS } from './planCards';

const PLANS_CSS = `.intro{max-width:44rem}
.cycle{display:flex;gap:22px;margin:22px 0 8px;font-weight:700}.cycle a{color:var(--muted);text-decoration:none;padding-bottom:4px}
.cycle a.on{color:var(--text);background:linear-gradient(var(--band),var(--band)) bottom/100% 3px no-repeat}
.trial{margin:4px 0 0;font-size:16px}
.sect h2{margin-top:0}
.notes{max-width:44rem}.notes p{margin:0 0 12px}`;

/** The whole page. */
export function plansPageHtml(data: PublicPlans, cycle: Cycle, siteUrl: string, site: PlatformSite | null = null): string {
  const name = brandName(data.platform_name || site?.name || 'Denso POS');
  const cheap = cheapestPlan(data);
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const store = planWith(data, 'online_store');
  const ownDomain = planWith(data, 'own_domain');
  const trial = data.trial_enabled ? signupLink(data.app_url, 'trial', cycle) : null;
  // Search words owners use: POS, prices, Kenya (website review 2026-12-29).
  const from = cheap?.monthly_price != null ? ` from ${formatPrice('KSh', Number(cheap.monthly_price))}` : '';
  const title = `POS System Prices in Kenya${from} - ${name}`;
  const description = `${name} plans for Kenyan shops and restaurants: ${subs.map((p) => p.name).join(', ')}${from ? `,${from} a month` : ''}. Till, stock, M-Pesa matching and a monthly KRA file in every plan${data.trial_enabled ? `. Free for ${data.trial_days} days` : ''}.`;
  const ask = (p: { name: string }) => whatsappHref(site, `Hello, I would like the price of the ${p.name} plan of ${name}.`);
  const tab = (c: Cycle, label: string) =>
    `<a href="${c === 'annual' ? '?cycle=annual' : '/plans'}" class="${cycle === c ? 'on' : ''}"${cycle === c ? ' aria-current="page"' : ''}>${label}</a>`;
  const body = `
<section class="intro">
  <h1>${escapeHtml(name)} plans and prices</h1>
  <p class="lead">Every plan has the till, stock, customers, payments and staff, with M-Pesa matching and a monthly KRA file. Bigger plans add branches, staff and more parts of the app.</p>
  <nav class="cycle" aria-label="Pay">${tab('monthly', 'Monthly')}${tab('annual', 'Yearly')}</nav>
  ${trial ? `<p class="trial">Not sure yet? <a href="${escapeHtml(trial)}">Try everything free for ${data.trial_days} days</a>. You pay nothing during the trial.</p>` : ''}
</section>
${planGrid(data, cycle, false, ask)}
${addonCards(data, cycle)}
${subs.length ? `<section class="sect"><h2>Everything, plan by plan</h2>${featureTable(data)}</section>` : ''}
${store ? `<section class="sect notes">
  <h2>The shop website</h2>
  <p>On ${escapeHtml(store)}, the shop gets its own website${site?.domain ? ` at <b>yourshop.${escapeHtml(site.domain)}</b>` : ''}, with the same products and prices as the till, and orders arrive in the app.${ownDomain ? ` ${ownDomain === store ? 'It can also use' : `On ${escapeHtml(ownDomain)} it can use`} the shop's own domain, such as yourshop.co.ke, and send email from it.` : ''}</p>
  ${site?.directory ? '<p><a href="/shops">Shops already online</a></p>' : ''}
</section>` : ''}
<section class="sect notes">
  <h2>KRA and eTIMS</h2>
  <p>${escapeHtml(kraText(data))}</p>
</section>
<section class="sect notes">
  <h2>Before you pay</h2>
  <p>${Number(data.vat_percent) > 0 ? `Prices are before VAT (${escapeHtml(String(Number(data.vat_percent)))}%).` : 'Prices include everything we charge.'} M-Pesa, card and SMS companies charge their own fees; the app shows an estimate before you choose.</p>
  <p>Moving to a smaller plan never deletes your records. ${escapeHtml(latePaymentText(data))}</p>
  ${data.terms_url && !['/terms', `${siteUrl}/terms`].includes(data.terms_url) ? `<p><a href="${escapeHtml(data.terms_url)}">Plan terms</a></p>` : ''}
</section>`;
  return platformPage({ title, description, path: '/plans', siteUrl, site, plans: data, body, extraHead: `<style>${PLAN_CSS}${PLANS_CSS}</style>` });
}
