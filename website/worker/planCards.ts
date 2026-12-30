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

/** The card's icon by its place in the row: a stall, a bolt, a building; a tag for the one-off plan. */
const CARD_ICONS: IconName[] = ['store', 'zap', 'building'];

/** One plan as a card: icon, name and description, price, what it has, then its button. compact (the home page) uses h3. */
export function planCard(p: PublicPlan, data: PublicPlans, cycle: Cycle, below: PublicPlan | null, compact = false, ask: AskHref | null = null, place = 0): string {
  const link = signupLink(data.app_url, p.code, cycle);
  const askLink = priceLine(p, cycle).includes('Ask us') ? ask?.(p) ?? null : null;
  const h = compact ? 'h3' : 'h2';
  const setup = p.setup_fee && Number(p.setup_fee) > 0 ? `<p class="small">Plus ${escapeHtml(money(p.setup_fee))} to set up, paid once with the first payment</p>` : '';
  const billed = p.kind === 'perpetual' ? '' : `<p class="billed">${cycle === 'annual' ? 'Billed yearly' : 'Billed monthly'}</p>`;
  const lines = cardLines(p, data, below);
  const ticks = `<ul class="ticks">${lines.map((l) => (l.endsWith('plus:') ? `<li class="plus">${escapeHtml(l)}</li>` : `<li>${TICK}<span>${escapeHtml(l)}</span></li>`)).join('')}</ul>`;
  const glyph = p.kind === 'perpetual' ? 'tag' : CARD_ICONS[Math.min(place, CARD_ICONS.length - 1)];
  const action = askLink ? `<a class="btn" href="${escapeHtml(askLink)}">Ask us on WhatsApp</a>`
    : link ? `<a class="btn${p.suggested || p.kind === 'perpetual' ? '' : ' ghost'}" href="${escapeHtml(link)}">Choose ${escapeHtml(p.name)} ${icon('arrow', 'sm')}</a>`
    : '<p class="small">Sign-up opens soon.</p>';
  return `<article class="plan${p.suggested ? ' is-suggested' : ''}${p.kind === 'perpetual' ? ' once' : ''}">
  <div class="head">
    ${p.suggested ? '<p class="tag">Suggested</p>' : p.kind === 'perpetual' ? '<p class="tag tag-once">Pay once, keep it</p>' : ''}
    <div class="name"><span class="chip-ic">${icon(glyph, 'lg')}</span><div><${h}>${escapeHtml(p.name)}</${h}>${p.description ? `<p class="desc">${escapeHtml(p.description)}</p>` : ''}</div></div>
    <p class="price">${priceLine(p, cycle)}</p>
    ${billed}${setup}
  </div>
  ${ticks}
  <div class="act">${action}</div>
</article>`;
}

/** The subscription cards in a row, then any one-off plan straight below (left out when compact). */
export function planGrid(data: PublicPlans, cycle: Cycle, compact = false, ask: AskHref | null = null): string {
  const subs = data.plans.filter((p) => p.kind !== 'perpetual');
  const once = compact ? [] : data.plans.filter((p) => p.kind === 'perpetual');
  return `<div class="plan-grid${compact ? ' compact' : ''}">${subs.map((p, i) => planCard(p, data, cycle, subs[i - 1] ?? null, compact, ask, i)).join('')}</div>${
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

/** Styles for the cards, add-ons and table, shared by the home and plans pages (mock-ups of 2026-12-30). */
export const PLAN_CSS = `.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.plan-grid{display:grid;gap:22px;grid-template-columns:minmax(0,1fr);margin-top:40px;align-items:stretch}
@media (min-width:60rem){.plan-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.plan{position:relative;text-align:left;border:1px solid var(--line);border-radius:22px;padding:30px 28px 28px;display:flex;flex-direction:column;gap:18px;background:var(--card);box-shadow:var(--shadow)}
.plan .head{display:flex;flex-direction:column}.plan .name{display:flex;gap:14px;align-items:center}
.plan h2,.plan h3{margin:0;font-size:1.55rem;letter-spacing:-.015em}.plan .desc{color:var(--muted);margin:2px 0 0;font-size:16px;line-height:1.35}
.plan .price{margin:22px 0 0;color:var(--muted);display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;font-size:1.1rem}.plan .price span{white-space:nowrap}
.plan .price b{white-space:nowrap;font-size:clamp(2rem,3vw,2.5rem);font-weight:800;letter-spacing:-.025em;color:var(--head);line-height:1.1}
.plan .billed{margin:2px 0 0;color:var(--muted);font-size:15px}
.plan .small{margin:8px 0 0}
.ticks{list-style:none;padding:18px 0 0;margin:0;font-size:16px;border-top:1px solid var(--line);flex:1}
.ticks li{display:grid;grid-template-columns:1.7rem minmax(0,1fr);gap:6px;padding:5px 0}.ticks li .mark{color:#fff;background:var(--btn);border-radius:50%;padding:3px;width:20px;height:20px;margin-top:2px}
.ticks li.plus{display:block;font-weight:700;padding-top:4px}
.plan .act .btn{display:flex;width:100%}
.plan.is-suggested{background:var(--green);border-color:var(--green);color:#fff;box-shadow:0 24px 50px -24px rgba(8,74,41,.8)}
.plan.is-suggested h2,.plan.is-suggested h3,.plan.is-suggested .price b{color:#fff}.plan.is-suggested .desc,.plan.is-suggested .price,.plan.is-suggested .billed,.plan.is-suggested .small{color:#cfe7d6}
.plan.is-suggested .ticks{border-color:rgba(255,255,255,.18)}.plan.is-suggested .chip-ic{background:rgba(255,255,255,.14);color:#fff}
.plan.is-suggested .btn{background:var(--btn)}.plan.is-suggested .btn:hover{background:#25b257}
@media (min-width:60rem){.plan-grid .plan.is-suggested{margin-block:-12px;padding-block:42px 40px}}
.tag{position:absolute;top:-17px;left:50%;transform:translateX(-50%);background:var(--btn);color:#fff;font-size:15px;font-weight:700;border-radius:999px;padding:5px 18px;margin:0;white-space:nowrap;box-shadow:0 0 0 4px var(--bg)}
.tag.tag-once{background:var(--green)}
.plan-once{margin-top:56px}.plan-once .once-head{margin:0}.plan-once .once-lead{margin:2px 0 26px;font-size:16px}
.plan.once{border:2px solid var(--mint-line)}
@media (min-width:60rem){.plan.once{display:grid;grid-template-columns:20rem minmax(0,1fr);grid-template-rows:auto auto;gap:16px 48px;align-items:start}.plan.once .ticks{grid-row:1/3;grid-column:2;columns:2 14rem;column-gap:32px;border-top:0;padding-top:0}.plan.once .ticks li{break-inside:avoid}}
.addon-grid{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))}
.addon{border:1px solid var(--line);border-radius:18px;padding:22px;display:flex;flex-direction:column;gap:6px;background:var(--card);box-shadow:var(--shadow)}
.addon h3{margin:0;font-size:1.15rem}.addon p{margin:0;color:var(--muted);font-size:16px}
.addon-foot{margin-top:auto;padding-top:14px;border-top:1px solid var(--line);display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.addon .addon-price{color:var(--muted);white-space:nowrap}.addon .addon-price b{color:var(--head);font-size:1.3rem;font-weight:800}
.addon .addon-in{font-size:14px;color:var(--green);background:var(--mint);border-radius:999px;padding:2px 10px}
.tablewrap{position:relative;overflow-x:auto;margin-top:16px;border:1px solid var(--line);border-radius:18px;background:var(--card);box-shadow:var(--shadow)}
table.features{border-collapse:collapse;width:100%;min-width:28rem;font-size:16px}
@media (max-width:40rem){.features th,.features td{padding:10px 10px}.features th[scope=row]{max-width:11rem}}
.features th,.features td{padding:12px 16px;text-align:center;border-bottom:1px solid var(--line)}
.features tbody tr:last-child th,.features tbody tr:last-child td{border-bottom:0}
.features th[scope=row]{text-align:left;font-weight:500;background:var(--card);position:sticky;left:0}
.features thead th{font-size:1.05rem;font-weight:800;background:var(--mint)}.features thead th.sug{background:var(--green);color:#fff}
.features td.yes .mark{color:var(--ok)}.features td.no .mark{color:var(--no)}
.features td{font-weight:700}`;
