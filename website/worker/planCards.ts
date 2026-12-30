// The plans as the platform's pages show them (docs/superpowers/plans/2026-12-08-landing-page-sell-online.md):
// bordered plan cards (the Console's suggested plan marked, its button filled), add-on cards for
// any plan, and a table of ticks and crosses whose rows start with what the smallest plan has.
// Everything comes from get_public_plans; nothing here is a price or a plan name.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PublicPlan, PublicPlans, Cycle, signupLink, planWith, subsByPrice } from './platformLayout';
import { icon, IconName } from './platformArt';

/** Where an "Ask us" price leads (a WhatsApp chat), or null to keep the sign-up button. */
export type AskHref = (plan: PublicPlan) => string | null;

const money = (n: number) => formatPrice('KSh', Number(n) || 0);

const TICK = '<svg class="mark" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CROSS = '<svg class="mark" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

/** What each part of the app does, one line each, for the add-on cards. */
export const ADDON_TEXT: Record<string, string> = {
  buying: 'Suppliers, purchase orders and stock received at cost.',
  stock_report: 'A daily and monthly stock report for the owner.',
  transfers: 'Send stock between branches at cost.',
  deliveries: 'Give orders to riders and track what each is owed.',
  promotions: 'Promo codes, referrals and loyalty points.',
  regular_orders: 'Fixed weekly orders for regular customers.',
  production: 'Recipes and batches: making a batch takes its ingredients off stock and adds what was made.',
  quotes: 'Quotes and orders that turn into sales.',
  messaging: 'Send SMS or email to groups of customers.',
  online_store: 'Your own website with your products, prices and online orders.',
  accounting: 'The books screen: ledgers, profit and loss, balance sheet.',
  ai: 'Ask questions about your sales and stock in plain words.',
  own_domain: 'Use your own web address, such as yourshop.co.ke.',
  own_branch_name: 'Show a branch under its own name.',
  kra_auto: 'Each sale goes to KRA eTIMS as it happens, through DigiTax. Without it, every plan keeps a monthly KRA file.',
};

/** What every plan has, before any part of the app is added (these are not modules). */
const BASE_ROWS = [
  'Till, barcode scanning and held sales',
  'Stock and low-stock alerts',
  'Customers, credit and debts',
  'Cash, M-Pesa, Airtel Money, card and bank',
  'Expenses, petty cash and shift reports',
  'Staff, roles and clock-in',
  'Monthly KRA file of every sale, with VAT if registered',
];

/** Characters from which an amount is drawn smaller (KSh 1,465.00 is 12). */
const LONG_PRICE = 12;

export function priceLine(p: PublicPlan, cycle: Cycle): string {
  if (p.kind === 'perpetual') {
    return p.one_time_price != null ? `<b>${escapeHtml(money(p.one_time_price))}</b> <span>once</span>` : '<b>Ask us</b>';
  }
  const v = cycle === 'annual' ? p.annual_price : p.monthly_price;
  // A long amount (KSh 1,465.00 and up) gets a smaller size so "per month" stays beside it.
  const long = v != null && money(v).length >= LONG_PRICE ? ' class="long"' : '';
  return v != null ? `<b${long}>${escapeHtml(money(v))}</b> <span>${cycle === 'annual' ? 'per year' : 'per month'}</span>` : '<b>Ask us</b>';
}

/**
 * How the app works with KRA, as the code does it (20261231061, 20261231062): every plan keeps a
 * monthly KRA file; sending each sale as it happens is the KRA eTIMS automatic add-on, through
 * DigiTax. Denso POS has no KRA connection of its own. The add-on sentence shows only while it is sold.
 */
export function kraText(data: PublicPlans): string {
  const auto = data.modules.find((m) => m.key === 'kra_auto' && m.addable && m.addon_monthly_price != null);
  return 'Every plan keeps a monthly KRA file: each sale and refund, with VAT once your business is VAT registered, ready to file.'
    + (auto ? ` To send each sale to KRA eTIMS as it happens, add ${auto.name} for ${money(auto.addon_monthly_price as number)} a month. Those sales go through DigiTax, an eTIMS provider; ${data.platform_name || 'the app'} does not connect to KRA itself.` : '');
}

/** The late-payment sentence, with the days set in the Console when the data has them. */
export function latePaymentText(data: PublicPlans): string {
  const g = data.grace_days, r = data.read_only_days;
  return typeof g === 'number' && typeof r === 'number'
    ? `If a payment is late, the app keeps working for ${g} days, then is read-only for ${r} more days, and is switched off after that until it is paid.`
    : 'If a payment is late, the app keeps working for a few days, then becomes read-only until it is paid.';
}

/** The ticked lines of a card: size, then what it adds to the plan below it. */
function cardLines(p: PublicPlan, data: PublicPlans, below: PublicPlan | null): string[] {
  const names = new Map(data.modules.map((m) => [m.key, m.name]));
  const extras = p.modules.filter((k) => k !== 'own_domain' && !below?.modules.includes(k)).map((k) => names.get(k) ?? k);
  return [
    `${p.max_branches} ${p.max_branches === 1 ? 'branch' : 'branches'}, ${p.max_staff} staff`,
    ...(below ? [`Everything in ${below.name}`] : ['Till, stock, customers, payments, expenses, staff', 'A monthly KRA file of every sale']),
    ...extras,
    p.modules.includes('own_domain') && !below?.modules.includes('own_domain') ? 'The shop website on your own domain' : '',
    p.ai_daily_cap > 0 && p.ai_daily_cap !== below?.ai_daily_cap ? `${p.ai_daily_cap} AI questions a day` : '',
  ].filter(Boolean);
}

/** The card's icon by its place in the row, as each mock-up draws it: computer, tablet, phone. */
const CARD_ICONS: IconName[][] = [['store', 'store', 'store'], ['zap', 'star', 'chart'], ['building', 'building', 'building']];

/**
 * One plan as the pricing mock-ups draw it (images 4-6): icon, name and description, price, what it
 * has, then its button: "Start free trial" while the trial is on, else "Choose <plan>".
 */
export function planCard(p: PublicPlan, data: PublicPlans, cycle: Cycle, below: PublicPlan | null, compact = false, ask: AskHref | null = null, place = 0): string {
  const askLink = priceLine(p, cycle).includes('Ask us') ? ask?.(p) ?? null : null;
  const trial = data.trial_enabled ? signupLink(data.app_url, 'trial', cycle) : null;
  const link = trial ?? signupLink(data.app_url, p.code, cycle);
  const h = compact ? 'h3' : 'h2';
  const setup = p.setup_fee && Number(p.setup_fee) > 0 ? `<p class="setup">Plus ${escapeHtml(money(p.setup_fee))} to set up, paid once</p>` : '';
  const billed = p.kind === 'perpetual' ? 'Paid once' : cycle === 'annual' ? 'Billed yearly' : 'Billed monthly';
  const ticks = `<ul class="ticks">${cardLines(p, data, below).map((l) => `<li>${TICK}<span>${escapeHtml(l)}</span></li>`).join('')}</ul>`;
  const glyphs: IconName[] = p.kind === 'perpetual' ? ['tag', 'tag', 'tag'] : CARD_ICONS[Math.min(place, CARD_ICONS.length - 1)];
  const label = trial ? 'Start free trial' : `Choose ${escapeHtml(p.name)}`;
  const action = askLink ? `<a class="btn" href="${escapeHtml(askLink)}">Ask us on WhatsApp</a>`
    : link ? `<a class="btn${p.suggested ? '' : ' ghost'}" href="${escapeHtml(link)}">${label} ${icon('arrow', 'md')}</a>`
    : '<p class="small">Sign-up opens soon.</p>';
  return `<article class="plan${p.suggested ? ' is-suggested' : ''}${p.kind === 'perpetual' ? ' once' : ''}">
  ${p.suggested ? '<p class="tag">Suggested</p>' : ''}
  <span class="p-ic">${glyphs.map((g, i) => `<span class="v${i}">${icon(g, 'lg')}</span>`).join('')}</span>
  <${h} class="p-name">${escapeHtml(p.name)}</${h}>
  ${p.description ? `<p class="desc">${escapeHtml(p.description)}</p>` : '<p class="desc"></p>'}
  <p class="price">${priceLine(p, cycle)}</p>
  <p class="billed">${billed}</p>${setup}
  ${ticks}
  <div class="act">${action}</div>
</article>`;
}

/** The subscription cards in a row, then any one-off plan straight below (left out when compact). */
export function planGrid(data: PublicPlans, cycle: Cycle, compact = false, ask: AskHref | null = null): string {
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const once = compact ? [] : data.plans.filter((p) => p.kind === 'perpetual');
  return `<div class="plan-grid">${subs.map((p, i) => planCard(p, data, cycle, subs[i - 1] ?? null, compact, ask, i)).join('')}</div>${
    once.length ? `<div class="plan-once">${once.map((p) => planCard(p, data, cycle, null, false, ask)).join('')}</div>` : ''}`;
}

/** "Add one part to any plan", or the plans that may add parts when not all of them can. */
export function addonHeading(data: PublicPlans): string {
  const subs = data.plans.filter((p) => p.kind === 'subscription');
  return subs.every((p) => p.addons_allowed)
    ? 'Add one part to any plan'
    : `Add one part to ${subs.filter((p) => p.addons_allowed).map((p) => p.name).join(', ')}`;
}

/** The add-on cards, or '' when no part has a price for this cycle. */
export function addonCards(data: PublicPlans, cycle: Cycle): string {
  const priced = data.modules.filter((m) => m.addable && (cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) != null);
  if (!priced.length || !data.plans.some((p) => p.kind === 'subscription' && p.addons_allowed)) return '';
  const cards = priced.map((m) => {
    const price = (cycle === 'annual' ? m.addon_annual_price : m.addon_monthly_price) as number;
    const from = planWith(data, m.key);
    return `<li class="addon"><h3>${escapeHtml(m.name)}</h3>${ADDON_TEXT[m.key] ? `<p>${escapeHtml(ADDON_TEXT[m.key])}</p>` : ''}<div class="addon-foot"><p class="addon-price"><b>${escapeHtml(money(price))}</b> ${cycle === 'annual' ? 'a year' : 'a month'}</p>${from ? `<p class="addon-in">Included in ${escapeHtml(from)}</p>` : ''}</div></li>`;
  }).join('');
  return `<section class="sect addons"><h2>${escapeHtml(addonHeading(data))}</h2><p class="lead">Pay for one part without moving up a plan.</p><ul class="addon-grid">${cards}</ul></section>`;
}

const MB_PER_GB = 1024;
const storage = (mb: number) => (mb >= MB_PER_GB && mb % MB_PER_GB === 0 ? `${mb / MB_PER_GB} GB` : `${mb} MB`);

/** The table's rows: what every plan has, then each part by the plan it starts on, then the limits. */
export function featureRows(data: PublicPlans): { label: string; cells: (boolean | string)[] }[] {
  const subs = subsByPrice(data);
  const startsAt = (key: string) => {
    const i = subs.findIndex((p) => p.modules.includes(key));
    return i < 0 ? subs.length : i;
  };
  const modules = data.modules.map((m, i) => ({ m, i })).sort((a, b) => startsAt(a.m.key) - startsAt(b.m.key) || a.i - b.i);
  return [
    ...BASE_ROWS.map((label) => ({ label, cells: subs.map(() => true as boolean | string) })),
    // A part no plan includes but any plan can buy says "Add-on", not a row of crosses.
    ...modules.map(({ m }) => {
      const addOnOnly = m.addable && m.addon_monthly_price != null && !subs.some((p) => p.modules.includes(m.key));
      return { label: m.name, cells: subs.map((p) => (addOnOnly ? (p.addons_allowed ? 'Add-on' : false) : p.modules.includes(m.key)) as boolean | string) };
    }),
    { label: 'Branches', cells: subs.map((p) => String(p.max_branches)) },
    { label: 'Staff', cells: subs.map((p) => String(p.max_staff)) },
    { label: 'Storage', cells: subs.map((p) => storage(p.storage_mb)) },
    { label: 'AI questions a day', cells: subs.map((p) => (p.ai_daily_cap > 0 ? String(p.ai_daily_cap) : false)) },
  ];
}

const MARK_CELL = {
  true: `<td class="yes">${TICK}<span class="vh">Included</span></td>`,
  false: `<td class="no">${CROSS}<span class="vh">Not included</span></td>`,
};
const cell = (c: boolean | string) => (typeof c === 'boolean' ? MARK_CELL[`${c}`] : `<td>${escapeHtml(c)}</td>`);

export function featureTable(data: PublicPlans): string {
  const subs = subsByPrice(data);
  if (!subs.length) return '';
  return `<div class="tablewrap"><table class="features"><thead><tr><th scope="col"><span class="vh">Part of the app</span></th>${subs.map((p) => `<th scope="col"${p.suggested ? ' class="sug"' : ''}>${escapeHtml(p.name)}</th>`).join('')}</tr></thead><tbody>${featureRows(data)
    .map((r) => `<tr><th scope="row">${escapeHtml(r.label)}</th>${r.cells.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** Styles for the plan cards, to the pricing mock-ups (images 4 phone, 5 tablet, 6 computer). */
export const PLAN_CSS = `.p-ic .v1,.p-ic .v2{display:none}@media (max-width:1199px){.p-ic .v0{display:none}.p-ic .v1{display:block}}@media (max-width:699px){.p-ic .v1{display:none}.p-ic .v2{display:block}}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.plan-grid{display:grid;grid-template-columns:340px 364px 342px;gap:14px;justify-content:center;align-items:center;margin-top:40px}
.plan{position:relative;text-align:left;display:grid;grid-template-columns:44px 1fr;column-gap:13px;align-content:start;background:#fffdf9;border:1px solid #ece3d2;border-radius:14px;padding:20px 17px 14px 22px;box-shadow:0 8px 22px -18px rgba(40,40,20,.35);min-height:411px}
.p-ic{grid-row:1/3;width:44px;height:44px;border-radius:10px;background:#e3efd8;color:#2a9a48;display:flex;align-items:center;justify-content:center;align-self:start;margin-top:1px}
.p-name{font-size:20px;line-height:26px;font-weight:600;color:#15241b;margin:0}.desc{font-size:14px;line-height:20px;color:#46524a}
.price{grid-column:1/-1;margin-top:20px;display:flex;align-items:baseline;gap:10px;color:#3f4a43;font-size:17px}.price span{white-space:nowrap}.price b.long{font-size:33px}.price:has(b.long) span{font-size:15px}.price b{font-size:41px;line-height:46px;font-weight:700;color:#121f17;letter-spacing:-.02em;white-space:nowrap}
.billed{grid-column:1/-1;font-size:14px;color:#4c574f;margin-top:2px}.setup{grid-column:1/-1;font-size:13px;color:#4c574f}
.ticks{grid-column:1/-1;list-style:none;padding:13px 0 0;margin:14px 0 0;border-top:1px solid #ece3d2;font-size:15px;color:#1d2a22}
.ticks li{display:flex;align-items:flex-start;gap:12px;line-height:20px;padding:3.7px 0}.ticks .mark{flex:0 0 auto;width:19px;height:19px;color:#2a9a48;border:1.6px solid #36a24d;border-radius:50%;padding:2px}
.act{grid-column:1/-1;margin-top:auto;padding-top:22px}
.act .btn{display:flex;align-items:center;justify-content:center;gap:12px;height:45px;border-radius:10px;font-size:18px;font-weight:600;text-decoration:none;color:#fff;background:linear-gradient(#25a849,#16943f)}
.act .btn.ghost{background:#fff;color:#11703a;border:1.6px solid #1f8f47}.act .btn.ghost:hover{background:#eef6ea}
.plan.is-suggested{background:linear-gradient(160deg,#0d5a33,#0a4a2a);border-color:#0a4a2a;color:#fff;min-height:427px;padding-top:28px;box-shadow:0 26px 40px -26px rgba(6,60,30,.8)}
.plan.is-suggested .p-name,.plan.is-suggested .price b{color:#fff}.plan.is-suggested .desc,.plan.is-suggested .billed,.plan.is-suggested .setup{color:#d3e6d8}.plan.is-suggested .price{color:#8fdc9f}
.plan.is-suggested .ticks{border-color:rgba(255,255,255,.16);color:#f2f7f3}.plan.is-suggested .ticks .mark{background:#33ad55;border-color:#33ad55;color:#fff}
.plan.is-suggested .p-ic{background:linear-gradient(145deg,#2d8f53,#145c35);color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.25)}
.tag{position:absolute;top:-17px;left:50%;transform:translateX(-50%);background:linear-gradient(#2fb257,#1d9a46);color:#fff;font-size:18px;font-weight:600;border-radius:999px;padding:4px 22px;white-space:nowrap;box-shadow:0 0 0 2px #fdf6ec}
.plan-once{display:flex;justify-content:center;margin-top:24px}.plan-once .plan{width:min(100%,700px);min-height:0}
@media (max-width:1199px){
  .plan-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:24px;align-items:stretch}
  .plan{grid-template-columns:1fr;padding:18px 18px 16px;min-height:363px;border-radius:12px}
  .p-ic{grid-row:auto;margin:0 0 12px}.desc,.billed{display:none}.p-name{font-size:24px;line-height:30px}
  .price{margin-top:2px;gap:8px;font-size:18px;flex-wrap:wrap}.price b{font-size:35px;line-height:42px}.price b.long{font-size:27px}
  .ticks{margin-top:10px;padding-top:10px;font-size:14.5px}.ticks li{gap:10px;padding:2.5px 0}
  .act{padding-top:18px}.act .btn{height:38px;font-size:17px;font-weight:600}.act .btn .ic{display:none}
  .plan.is-suggested{min-height:371px;margin-top:-8px;padding-top:18px}.tag{top:-17px;font-size:18px;padding:3px 16px}}
@media (max-width:699px){
  .plan-grid{grid-template-columns:1fr;gap:10px;margin-top:14px}
  .plan{grid-template-columns:1fr auto;padding:12px 14px 9px;min-height:0;border-radius:10px;box-shadow:none}
  .p-ic{grid-column:2;grid-row:1/3;width:34px;height:34px;border-radius:50%;margin:6px 0 0}.p-ic .ic{width:19px;height:19px}
  .p-name{grid-column:1;font-size:12.5px;line-height:16px;color:#0f3d24}.desc{display:block;grid-column:1/-1;grid-row:3;font-size:9.5px;line-height:13px}
  .price{grid-column:1;grid-row:2;margin:0;font-size:10px;gap:5px}.price b,.price b.long{font-size:23px;line-height:28px}.price:has(b.long) span{font-size:10px}
  .billed,.setup{display:none}
  .ticks{grid-row:4;margin-top:8px;padding-top:8px;font-size:9.5px}.ticks li{gap:8px;padding:1.4px 0;line-height:13px}.ticks .mark{width:12px;height:12px;border:0;padding:0}
  .act{grid-row:5;padding-top:7px}.act .btn,.act .btn.ghost{height:24px;font-size:11px;border-radius:5px;background:#1f9d48;color:#fff;border:0}.act .btn .ic{display:block;width:12px;height:12px}
  .plan.is-suggested{background:#fffdf9;color:#15241b;border:2px solid #1f8f47;margin:0;padding-top:12px;box-shadow:none;min-height:0}
  .plan.is-suggested .p-name{color:#0f3d24}.plan.is-suggested .price b{color:#121f17}.plan.is-suggested .price{color:#3f4a43}.plan.is-suggested .desc{color:#46524a}
  .plan.is-suggested .ticks{color:#1d2a22;border-color:#ece3d2}.plan.is-suggested .ticks .mark{background:none;color:#2a9a48;border-color:#36a24d}
  .plan.is-suggested .p-ic{background:#e3efd8;color:#2a9a48;box-shadow:none}
  .tag{left:auto;right:6px;transform:none;top:-11px;font-size:9.5px;padding:2px 8px;box-shadow:none}}
.addon-grid,.tablewrap{display:none}`;
