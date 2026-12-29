// The plans as the platform's pages show them (docs/superpowers/plans/2026-12-08-landing-page-sell-online.md):
// bordered plan cards (the Console's suggested plan marked, its button filled), add-on cards for
// any plan, and a table of ticks and crosses whose rows start with what the smallest plan has.
// Everything comes from get_public_plans; nothing here is a price or a plan name.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PublicPlan, PublicPlans, Cycle, signupLink, planWith, subsByPrice } from './platformLayout';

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

export function priceLine(p: PublicPlan, cycle: Cycle): string {
  if (p.kind === 'perpetual') {
    return p.one_time_price != null ? `<b>${escapeHtml(money(p.one_time_price))}</b> <span>once</span>` : '<b>Ask us</b>';
  }
  const v = cycle === 'annual' ? p.annual_price : p.monthly_price;
  return v != null ? `<b>${escapeHtml(money(v))}</b> <span>${cycle === 'annual' ? 'a year' : 'a month'}</span>` : '<b>Ask us</b>';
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
    ...(below ? [`Everything in ${below.name}, plus:`] : ['Till, stock, customers, payments, expenses, staff', 'A monthly KRA file of every sale']),
    ...extras,
    p.modules.includes('own_domain') && !below?.modules.includes('own_domain') ? 'The shop website on your own domain' : '',
    p.ai_daily_cap > 0 && p.ai_daily_cap !== below?.ai_daily_cap ? `${p.ai_daily_cap} AI questions a day` : '',
  ].filter(Boolean);
}

/** One plan as a bordered card. compact (the home page) leaves out the ticked list. */
export function planCard(p: PublicPlan, data: PublicPlans, cycle: Cycle, below: PublicPlan | null, compact = false, ask: AskHref | null = null): string {
  const link = signupLink(data.app_url, p.code, cycle);
  const askLink = priceLine(p, cycle).includes('Ask us') ? ask?.(p) ?? null : null;
  const h = compact ? 'h3' : 'h2';
  const setup = p.setup_fee && Number(p.setup_fee) > 0 ? `<p class="small">Plus ${escapeHtml(money(p.setup_fee))} to set up, paid once with the first payment</p>` : '';
  const lines = compact ? [] : cardLines(p, data, below);
  const ticks = lines.length
    ? `<ul class="ticks">${lines.map((l) => (l.endsWith('plus:') ? `<li class="plus">${escapeHtml(l)}</li>` : `<li>${TICK}<span>${escapeHtml(l)}</span></li>`)).join('')}</ul>`
    : '';
  return `<article class="plan${p.suggested ? ' is-suggested' : ''}${p.kind === 'perpetual' ? ' once' : ''}">
  <div class="head">
    ${p.suggested ? '<p class="tag">Suggested</p>' : p.kind === 'perpetual' ? '<p class="tag tag-once">Pay once, keep it</p>' : ''}
    <${h}>${escapeHtml(p.name)}</${h}>
    ${p.description ? `<p class="desc">${escapeHtml(p.description)}</p>` : ''}
    <p class="price">${priceLine(p, cycle)}</p>
    ${setup}
    <div class="act">${askLink ? `<a class="btn" href="${escapeHtml(askLink)}">Ask us on WhatsApp</a>` : link ? `<a class="btn${p.suggested || p.kind === 'perpetual' ? '' : ' ghost'}" href="${escapeHtml(link)}">Choose ${escapeHtml(p.name)}</a>` : '<p class="small">Sign-up opens soon.</p>'}</div>
  </div>
  ${ticks}
</article>`;
}

/** The subscription cards in a row, then any one-off plan straight below (left out when compact). */
export function planGrid(data: PublicPlans, cycle: Cycle, compact = false, ask: AskHref | null = null): string {
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const once = compact ? [] : data.plans.filter((p) => p.kind === 'perpetual');
  return `<div class="plan-grid${compact ? ' compact' : ''}">${subs.map((p, i) => planCard(p, data, cycle, subs[i - 1] ?? null, compact, ask)).join('')}</div>${
    once.length ? `<div class="plan-once"><h2 class="once-head">Or pay once</h2><p class="small once-lead">No monthly bill. One payment and the app is yours to use.</p>${once.map((p) => planCard(p, data, cycle, null, false, ask)).join('')}</div>` : ''}`;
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

/** Styles for the cards, add-ons and table, shared by the home and plans pages. */
export const PLAN_CSS = `.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.plan-grid{display:grid;gap:20px;grid-template-columns:minmax(0,1fr);margin-top:28px}
@media (min-width:60rem){.plan-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.plan-grid,.plan-once,.addon-grid{--amber:#ffb020;--amber-ink:#141414;--amber-deep:#9a4a00;--amber-tint:#fff7e6;--amber-line:#f3c56b}
@media (prefers-color-scheme:dark){.plan-grid,.plan-once,.addon-grid{--amber:#ffa41b;--amber-deep:#ffb84d;--amber-tint:#2a2113;--amber-line:#6b4a12}}
.plan{position:relative;border:1px solid var(--line);border-top:4px solid var(--amber);border-radius:14px;padding:28px;display:flex;flex-direction:column;gap:20px;background:var(--bg);transition:border-color .18s ease}
.plan:hover{border-color:var(--amber)}
.plan .head{display:flex;flex-direction:column}
.plan h2,.plan h3{margin:0;font-size:1.5rem;letter-spacing:-.015em}.plan .desc{color:var(--muted);margin:4px 0 0;font-size:16px}
.plan .price{margin:18px 0 4px;color:var(--muted);display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px}.plan .price span{white-space:nowrap}.plan .price b{font-size:2.1rem;font-weight:800;letter-spacing:-.02em;color:var(--text);font-variant-numeric:tabular-nums}
.plan .act{margin-top:18px}.plan .act .btn{display:block;transition:background-color .15s ease,color .15s ease,box-shadow .15s ease}
.plan .btn{background:var(--amber);color:var(--amber-ink)!important}
.plan .btn:hover,.plan:hover .btn:not(.ghost){background:var(--text);color:var(--bg)!important;filter:none}
.plan .btn.ghost{background:transparent;color:var(--text)!important;box-shadow:inset 0 0 0 2px var(--amber)}
.plan:hover .btn.ghost,.plan .btn.ghost:hover{background:var(--amber);color:var(--amber-ink)!important;box-shadow:inset 0 0 0 2px var(--amber)}
.plan.is-suggested{border:2px solid var(--amber);border-top-width:6px;padding:27px;background:var(--amber-tint)}
.plan-grid .plan.is-suggested{margin-top:14px}@media (min-width:60rem){.plan-grid .plan.is-suggested{margin-top:0}.plan-grid{margin-top:40px}}
.tag{position:absolute;top:-16px;left:26px;background:var(--amber);color:var(--amber-ink);font-size:13px;font-weight:700;border-radius:999px;padding:3px 12px;margin:0;box-shadow:0 0 0 4px var(--bg)}
.ticks{list-style:none;padding:0;margin:0;font-size:16px}
.ticks li{display:grid;grid-template-columns:1.4rem minmax(0,1fr);gap:4px;padding:5px 0}.ticks li .mark{color:var(--amber-deep);margin-top:4px}
.ticks li.plus{display:block;font-weight:700;padding-top:10px}
.plan-once{margin-top:48px}.plan-once .once-head{margin:0}.plan-once .once-lead{margin:2px 0 26px;font-size:16px}
.plan.once{border:2px solid var(--amber);border-top-width:6px;padding:27px;background:linear-gradient(135deg,var(--amber-tint),var(--bg) 70%)}
@media (min-width:60rem){.plan.once{display:grid;grid-template-columns:20rem minmax(0,1fr);gap:16px 48px;align-items:start}.plan.once .ticks{columns:2 14rem;column-gap:32px;padding-left:40px;border-left:1px dashed var(--amber-line)}.plan.once .ticks li{break-inside:avoid}}
.addon-grid{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}
.addon{position:relative;border:1px solid var(--line);border-radius:14px;padding:22px 22px 20px;display:flex;flex-direction:column;gap:6px;background:var(--bg);overflow:hidden}
.addon::before{content:"";position:absolute;inset:0 auto 0 0;width:4px;background:var(--amber)}
.addon h3{margin:0;font-size:1.15rem}.addon p{margin:0;color:var(--muted);font-size:16px}
.addon-foot{margin-top:auto;padding-top:14px;border-top:1px dashed var(--amber-line);display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.addon .addon-price{color:var(--muted);white-space:nowrap}.addon .addon-price b{color:var(--text);font-size:1.3rem;font-weight:800;font-variant-numeric:tabular-nums}
.addon .addon-in{font-size:14px;color:var(--muted)}
.tablewrap{overflow-x:auto;margin-top:16px;border:1px solid var(--line);border-radius:12px}
table.features{border-collapse:collapse;width:100%;min-width:28rem;font-size:16px}
@media (max-width:40rem){.features th,.features td{padding:10px 10px}.features th[scope=row]{max-width:11rem}}
.features th,.features td{padding:11px 16px;text-align:center;border-bottom:1px solid var(--line)}
.features tbody tr:last-child th,.features tbody tr:last-child td{border-bottom:0}
.features th[scope=row]{text-align:left;font-weight:500;background:var(--bg);position:sticky;left:0}
.features thead th{font-size:1.05rem;font-weight:800;background:var(--soft)}.features thead th.sug{box-shadow:inset 0 -4px 0 var(--band)}
.features td.yes .mark{color:var(--ok)}.features td.no .mark{color:var(--no)}
.features td{font-variant-numeric:tabular-nums;font-weight:700}`;
