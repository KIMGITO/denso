// denso.co.ke/restaurants: the first page for one kind of business (website review 2026-12-29).
// Every line is something the app does today; what it does not do (table numbers, kitchen
// tickets) is said plainly. Prices and plan names come from get_public_plans. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite, PublicPlans, brandName, cheapestPlan, platformPage, planWith, trialHref, trialLabel, whatsappHref } from './platformLayout';
import { kraText } from './planCards';

const money = (n: number) => formatPrice('KSh', n);

/** "Included in Pro and up." or "Included in every plan." for a module, or '' when no plan has it. */
function from(plans: PublicPlans, module: string): string {
  const plan = planWith(plans, module);
  const cheap = cheapestPlan(plans);
  if (!plan) return '';
  return plan === cheap?.name ? ' Included in every plan.' : ` Included in ${plan} and up.`;
}

const PAGE_CSS = `.r-sect{max-width:44rem;padding-block:40px 0}.r-sect h2{margin-bottom:10px}.r-sect p{margin:0 0 12px}
.r-cta{display:flex;flex-wrap:wrap;gap:12px;margin-top:20px}`;

export function restaurantPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const cheap = cheapestPlan(plans);
  const price = cheap?.monthly_price != null ? money(Number(cheap.monthly_price)) : null;
  const days = plans.trial_enabled ? plans.trial_days : 0;
  const wa = whatsappHref(site, `Hello, I run a restaurant and would like to know more about ${name}.`);
  const cta = `<div class="r-cta"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a>${wa ? `<a class="btn ghost" href="${escapeHtml(wa)}">Ask us on WhatsApp</a>` : ''}</div>`;
  const sections: { h: string; p: string[] }[] = [
    { h: 'Taking orders', p: [
      'Search the menu or tap a dish, and the order adds up as you go. Hold an order while the customer decides, serve the next one, and come back to it: several orders can be held at once.',
      `Each sale takes stock off what was sold, and low-stock alerts say what to buy. With recipes, cooking a batch (a pot of stew, a tray of mandazi) takes its ingredients off stock and adds what was made.${escapeHtml(from(plans, 'production'))}`,
    ] },
    { h: 'Matching M-Pesa', p: [
      'An M-Pesa or Airtel Money sale needs its transaction code before it is saved, so every payment can be found on the statement. Cash, card and bank are there too, and you can switch off what you don\'t use.',
    ] },
    { h: 'Closing the day', p: [
      'End the shift and count the cash. The shift report shows what came in by each way of paying, next to expenses and petty cash, so you know before you go home whether anything is missing.',
      'When the internet drops, cash and mobile money sales are kept on the phone and sent when it is back. Credit sales wait for the connection, so a debt is never counted twice.',
    ] },
    { h: 'Online orders and deliveries', p: [
      `Your menu and prices can show on your own website, with M-Pesa prompt or card payment, and the order arrives in the app.${escapeHtml(from(plans, 'online_store'))}`,
      `Give an order to a rider by name; what the rider is owed is recorded that day and paid later.${escapeHtml(from(plans, 'deliveries'))}`,
    ] },
    { h: 'What it does not do yet', p: [
      'There are no table numbers and no kitchen tickets or kitchen screen today. Orders are rung up and held at the till. If you need these, tell us: it helps us decide what to build next.',
    ] },
    { h: 'KRA', p: [escapeHtml(kraText(plans))] },
    { h: 'Price', p: [
      `${price ? `Plans start at ${escapeHtml(price)} a month. ` : ''}${days ? `Try every part of the app free for ${days} days and pay nothing during the trial. ` : ''}<a href="/plans">See all plans and prices</a>.`,
    ] },
  ];
  const title = `Restaurant POS System in Kenya - ${name}`;
  const description = `Ring up orders, take cash or M-Pesa and see both totals at closing. ${name} runs on an Android phone and keeps selling when the internet drops.${price ? ` From ${price} a month.` : ''}`;
  const body = `
<section class="intro" style="max-width:44rem">
  <h1>Know what your restaurant made today, before you go home</h1>
  <p class="lead">Ring up each order, take cash or M-Pesa, and see both totals at closing. ${escapeHtml(name)} runs on an Android phone and keeps taking cash and mobile money sales when the internet drops.</p>
  ${cta}
</section>
${sections.map((s) => `<section class="r-sect"><h2>${escapeHtml(s.h)}</h2>${s.p.map((t) => `<p>${t}</p>`).join('')}</section>`).join('\n')}
<section class="r-sect"><h2>Start tonight</h2><p>Set up your menu, sell lunch tomorrow, close with the numbers matched.</p>${cta}</section>`;
  return platformPage({ title, description, path: '/restaurants', siteUrl, site, plans, body, extraHead: `<style>${PAGE_CSS}</style>` });
}
