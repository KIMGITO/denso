// The public plans page (SaaS step 7): what the platform's own address shows (the bare platform
// domain and www). Built on the server from get_public_plans (20261204005), no scripts, so it
// works under the site's CSP and for search engines. Every "Choose" button opens the app's
// sign-up with that plan picked (?plan=<code>&cycle=...); the app keeps it until they are signed
// in. It names no business.
import { escapeHtml } from '../src/render';

export * from './platformLayout';
import { PublicPlans, Cycle, PlatformSite, platformPage, brandName, cheapestPlan, whatsappHref } from './platformLayout';
import { formatPrice } from '../src/numbers';
import { art } from './platformArt';
import { spot } from './platformSpots';
import { planGrid, PLAN_CSS } from './planCards';

const PLANS_CSS = `
.pp{position:relative;overflow:hidden;background:radial-gradient(900px 500px at 50% 0,#fcf5ea,transparent 70%),linear-gradient(#fbf6ec,#f8f6ea);padding:0 20px 30px;min-height:751px}
.pp .leaf-l{position:absolute;left:0;bottom:0;width:180px;opacity:.95}.pp .leaf-r{position:absolute;right:0;top:230px;width:150px}
.pp-in{position:relative;max-width:1100px;margin:0 auto;text-align:center}
.pp h1{padding-top:80px;font-size:59px;line-height:52px;font-weight:700;letter-spacing:-.03em;color:#10211a;max-width:520px;margin:0 auto}
.pp .sub{margin-top:24px;font-size:17px;color:#2b3830}
.pp .note{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:22px;font-size:16.5px;color:#3a463e}
@media (max-width:1199px){.pp{padding:0 33px 30px;min-height:0;background:#fbf4ea}.pp .leaf-l,.pp .leaf-r{display:none}.pp-in{text-align:left;max-width:none}
  .pp h1{padding-top:68px;font-size:44px;line-height:46px;max-width:none;margin:0}.pp .sub{margin-top:8px;font-size:18px;line-height:24px;max-width:380px}
  .pp .note{margin-top:18px;font-size:15px}.pp .note .sp{display:none}}
@media (max-width:699px){.pp{padding:0 15px 18px}
  .pp-top{background:linear-gradient(160deg,#08502f,#0a6136 55%,#08502f);color:#fff;margin:0 -15px;padding:42px 24px 20px;border-radius:0 0 30px 30px}
  .pp h1{padding-top:0;color:#fff;font-size:28px;line-height:34px}.pp .sub{color:#e3efe6;font-size:13px;line-height:18px;margin-top:6px;max-width:270px}
  .pp .note{text-align:center;font-size:10px;line-height:14px;flex-direction:column;gap:0;margin-top:12px}}`;

/** The pricing page, a copy of the mock-ups (images 4-6): heading, the plan cards and the note under them. */
export function plansPageHtml(data: PublicPlans, cycle: Cycle, siteUrl: string, site: PlatformSite | null = null): string {
  const name = brandName(data.platform_name || site?.name || 'Denso POS');
  const cheap = cheapestPlan(data);
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const setupFee = data.plans.some((p) => Number(p.setup_fee) > 0);
  const days = data.trial_enabled ? data.trial_days : 0;
  // Search words owners use: POS, prices, Kenya (website review 2026-12-29).
  const from = cheap?.monthly_price != null ? ` from ${formatPrice('KSh', Number(cheap.monthly_price))}` : '';
  const title = `POS System Prices in Kenya${from} - ${name}`;
  const description = `${name} plans for Kenyan businesses: ${subs.map((p) => p.name).join(', ')}${from ? `,${from} a month` : ''}. Till, stock, M-Pesa matching and a monthly KRA file in every plan${data.trial_enabled ? `. Free for ${data.trial_days} days` : ''}.`;
  const ask = (p: { name: string }) => whatsappHref(site, `Hello, I would like the price of the ${p.name} plan of ${name}.`);
  // Cheap next to the rest (owner 2026-12-31), without naming anyone else's prices: one app and one
  // bill in place of a separate website and bookkeeping app. The online shop and books are in Pro Plus
  // or added to a smaller plan (plan_modules), so no plan is promised them here.
  const sub = `${setupFee ? 'One-time setup fee applies. ' : ''}All plans include till, stock, customers, payments and staff.`;
  const value = 'Till, online shop and books in one app, on one bill. No separate website or bookkeeping app.';
  const note = `${setupFee ? '<span>One-time setup fee applies.</span> ' : ''}<span>Prices in KSh, ${cycle === 'annual' ? 'per year' : 'per month'}.</span>`;
  const body = `
<section class="pp" aria-labelledby="top">
  ${art('leaf-plans-l', '', 'leaf-l')}${art('leaf-plans-r', '', 'leaf-r')}
  <div class="pp-in">
    <div class="pp-top"><h1 id="top">Simple pricing.<br class="nd"> No surprises.</h1>
    <p class="sub">${escapeHtml(sub)}<span class="m-only">${days ? ` Try free for ${days} days.` : ''}</span></p></div>
    ${planGrid(data, cycle, false, ask)}
    <p class="value">${escapeHtml(value)}</p>
    <p class="note">${spot('privacy', 22)}${note}</p>
  </div>
</section>`;
  return platformPage({ title, description, path: '/plans', siteUrl, site, plans: data, body,
    extraHead: `<style>${PLAN_CSS}${PLANS_CSS}.value{margin:26px auto 0;max-width:640px;font-size:18px;line-height:26px;font-weight:600;color:#0e5a32}@media (max-width:699px){.value{font-size:14px;line-height:20px;margin-top:16px}}.m-only{display:none}.nd{display:none}@media (max-width:1199px){.nd{display:inline}}@media (max-width:699px){.m-only{display:inline}}</style>` });
}
