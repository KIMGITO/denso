// The app screens on denso.co.ke's home page, drawn in HTML like the receipt (homePictures.ts):
// one day at the made-up Mama Ciku's Kitchen, as the review of 2026-12-29 asked. Each screen shows
// what the app does at that moment; the figures are an example, not a real shop. No scripts.
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { EXAMPLE_SALE } from './homePictures';

const money = (n: number) => formatPrice('KSh', n);

/** The lunch sale on the till: the same lines as the receipt. */
const LUNCH = EXAMPLE_SALE;
const lunchTotal = LUNCH.reduce((t, l) => t + l.qty * l.price, 0);

/** A phone frame around one screen. */
const phone = (label: string, title: string, inner: string) =>
  `<div class="scr" role="img" aria-label="${escapeHtml(label)}"><div class="scr-top"><span>${escapeHtml(title)}</span></div><div class="scr-body">${inner}</div></div>`;

/** The other example figures (made up): name|amount. */
const FIGURES_TEXT = `tea|150
mandazi|120
cash|8450
mpesa|23780
expenses|1200`;
const FIG = Object.fromEntries(FIGURES_TEXT.split('\n').map((l) => l.split('|')).map(([k, v]) => [k, Number(v)]));

const row = (a: string, b: string, cls = '') => `<p class="scr-row${cls ? ` ${cls}` : ''}"><span>${a}</span><span>${b}</span></p>`;

export function tillScreen(): string {
  return phone(`The till: a lunch order of ${money(lunchTotal)} paid by M-Pesa, with its transaction code`, 'Till',
    `${LUNCH.map((l) => row(`${escapeHtml(l.item)} <i>x${l.qty}</i>`, money(l.qty * l.price))).join('')}
    ${row('Total', money(lunchTotal), 'scr-total')}
    <p class="scr-pay"><span>Cash</span><span class="on">M-Pesa</span><span>Card</span></p>
    <p class="scr-code">M-Pesa code <b>SKL4H2X9QP</b></p>
    <p class="scr-btn">Complete sale</p>`);
}

function stockScreen(): string {
  return phone('A low-stock alert for fresh milk, and Otieno clocked in', 'Alerts',
    `<p class="scr-note">Otieno clocked in at 6:28am</p>
    <div class="scr-alert"><b>Low stock: Fresh milk 500ml</b><span>3 left. Reorder at 10.</span></div>
    <div class="scr-alert soft"><b>Low stock: Chapati flour 2kg</b><span>2 left. Reorder at 5.</span></div>`);
}

function offlineScreen(): string {
  return phone('No internet: the sale is saved on the phone and sent later', 'Till',
    `<p class="scr-off">No internet. Sales are kept on this phone and sent when it is back.</p>
    ${row('Chai <i>x3</i>', money(FIG.tea))}
    ${row('Mandazi <i>x6</i>', money(FIG.mandazi))}
    ${row('Total', money(FIG.tea + FIG.mandazi), 'scr-total')}
    <p class="scr-note">Cash. Saved. 4 sales waiting to send.</p>`);
}

function closingScreen(): string {
  return phone('The closing report: cash counted matches, every M-Pesa payment has its code', 'Shift report',
    `${row('Cash expected', money(FIG.cash))}
    ${row('Cash counted', money(FIG.cash))}
    ${row('M-Pesa, 41 sales', money(FIG.mpesa))}
    ${row('Expenses', money(FIG.expenses))}
    <p class="scr-ok">Cash matches. Every M-Pesa sale has its code.</p>`);
}

/** The day, in order: time, words, screen. */
export function dayStory(): { when: string; text: string; screen: string }[] {
  return [
    { when: '6:30am', text: 'Otieno clocks in. Milk is running low, and the app says so before the first customer asks.', screen: stockScreen() },
    { when: '1:05pm', text: 'Lunch rush. Pilau, chapati, chai. Paid by M-Pesa, and the transaction code goes in with the sale.', screen: tillScreen() },
    { when: '3:20pm', text: 'The internet is gone. Cash and M-Pesa sales carry on, and go up when the connection is back.', screen: offlineScreen() },
    { when: '9:00pm', text: 'Cash counted. M-Pesa matched. Go home.', screen: closingScreen() },
  ];
}

export const SCREEN_CSS = `.scr{width:min(100%,15.5rem);background:#fff;color:#1c1c1c;border:7px solid #141414;border-radius:24px;overflow:hidden;font-size:13.5px;line-height:1.4;box-shadow:0 18px 36px -14px rgba(20,20,20,.4)}
.scr-top{background:#141414;color:#fff;font-weight:700;padding:8px 14px 10px;font-size:13px}
.scr-body{padding:12px 14px 16px;display:flex;flex-direction:column;gap:6px;min-height:13.5rem}
.scr p{margin:0}.scr-row{display:flex;justify-content:space-between;gap:10px}.scr-row span:last-child{white-space:nowrap;font-variant-numeric:tabular-nums}.scr-row i{font-style:normal;color:#666}
.scr-total{font-weight:800;border-top:1px solid #ddd;padding-top:6px}
.scr-pay{display:flex;gap:6px;margin-top:4px!important}.scr-pay span{flex:1;text-align:center;border:1px solid #ddd;border-radius:6px;padding:4px 0;font-size:12.5px}.scr-pay .on{background:#1d7a3e;border-color:#1d7a3e;color:#fff;font-weight:700}
.scr-code{font-size:12.5px;color:#444}.scr-code b{color:#1c1c1c;letter-spacing:.03em}
.scr-btn{margin-top:auto!important;background:#ffb020;color:#141414;text-align:center;font-weight:800;border-radius:8px;padding:8px 0}
.scr-note{font-size:12.5px;color:#555}
.scr-alert{border-left:4px solid #b42318;background:#fdf0ee;border-radius:6px;padding:7px 10px;display:flex;flex-direction:column}.scr-alert span{font-size:12.5px;color:#555}
.scr-alert.soft{border-left-color:#c98500;background:#fff7e6}
.scr-off{background:#fdf0ee;color:#8a1c12;border-radius:6px;padding:7px 10px;font-size:12.5px;font-weight:600}
.scr-ok{margin-top:auto!important;background:#e8f5ec;color:#14532d;border-radius:6px;padding:8px 10px;font-weight:700}
.story{list-style:none;padding:0;margin:32px 0 0;display:grid;gap:40px;grid-template-columns:minmax(0,1fr)}
@media (min-width:40rem){.story{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:64rem){.story{grid-template-columns:repeat(4,minmax(0,1fr));gap:28px}}
.story li{display:flex;flex-direction:column;gap:10px}
.story .when{font-weight:800;font-size:1.35rem;letter-spacing:-.01em;margin:0}.story .what{margin:0 0 8px;color:var(--muted);min-height:4.8em}
.story .scr{align-self:center}
.hero-art{display:flex;align-items:flex-start;justify-content:center;gap:0}
.hero-art .scr{transform:rotate(-2.5deg);margin-top:28px;margin-right:-6px;position:relative;z-index:1;flex:0 0 auto;width:12rem;font-size:12.5px}
.hero-art .scr-body{min-height:0}.hero-art .receipt{flex:0 1 16rem;min-width:0}
@media (max-width:64rem) and (min-width:56rem){.hero-art .scr{display:none}}
@media (max-width:30rem){.hero-art .scr{display:none}}`;
