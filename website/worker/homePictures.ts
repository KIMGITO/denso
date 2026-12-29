// The two pictures on denso.co.ke's home page: a till receipt from a made-up Zimmerman restaurant
// (what the app prints) and the demo grocery website, Wanjiru's Groceries, in a laptop and a phone (real screenshots of
// website/src/dev/demoStorefront.ts, made by website/scripts/capture-store-shots.sh).
import { escapeHtml } from '../src/render';
import { formatPrice } from '../src/numbers';
import { PlatformSite } from './platformLayout';

const money = (n: number) => formatPrice('KSh', n);

/** The example sale on the receipt (made up, typical of a Nairobi eatery): item, quantity, price. */
const SALE_TEXT = `Beef pilau|1|350
Chapati|4|30
Chicken stew|1|400
Chai|2|50`;
export const EXAMPLE_SALE = SALE_TEXT.split('\n').map((row) => {
  const [item, qty, price] = row.split('|');
  return { item, qty: Number(qty), price: Number(price) };
});

/** A receipt as the till prints it. An example sale, not a real one. */
export function receipt(): string {
  const total = EXAMPLE_SALE.reduce((t, l) => t + l.qty * l.price, 0);
  return `<figure class="receipt" aria-label="An example receipt from the till">
  <div class="paper">
    <p class="r-shop">Mama Ciku's Kitchen<br><span>Zimmerman, Nairobi</span></p>
    <p class="r-meta"><span>TXN-6A41C09E</span><span>Fri 13:05</span></p>
    <table>${EXAMPLE_SALE.map((l) => `<tr><td>${l.item}<br><span>${l.qty} x ${formatPrice('', l.price).trim()}</span></td><td>${money(l.qty * l.price)}</td></tr>`).join('')}</table>
    <p class="r-total"><span>Total</span><span>${money(total)}</span></p>
    <p class="r-meta"><span>M-Pesa</span><span>SKL4H2X9QP</span></p>
    <p class="r-meta"><span>Served by</span><span>Otieno</span></p>
  </div>
  <figcaption>This sale has already updated the stock count and posted the money to the books.</figcaption>
</figure>`;
}

/** The demo shop website on a laptop, with the phone view overlapping it. */
export function storePicture(site: PlatformSite | null, name: string): string {
  const address = site?.domain ? `<span class="addr">wanjiru.${escapeHtml(site.domain)}</span>` : '';
  return `<figure class="store-pic">
  <div class="laptop"><div class="bar" aria-hidden="true"><i></i><i></i><i></i>${address}</div>
    <img src="/platform/store-desktop.webp" width="1280" height="800" alt="An example shop website: Wanjiru&#39;s Groceries with products, prices and a cart" loading="lazy">
  </div>
  <div class="phone"><img src="/platform/store-phone.webp" width="390" height="844" alt="The same shop website on a phone" loading="lazy"></div>
  <figcaption>An example shop website made with ${escapeHtml(name)}.</figcaption>
</figure>`;
}

export const PICTURE_CSS = `.receipt{margin:0;justify-self:center;width:min(100%,20rem)}
.paper{background:#fffef9;color:#1c1c1c;font:13.5px/1.45 ui-monospace,"Cascadia Mono","DejaVu Sans Mono",Menlo,monospace;padding:22px 20px 28px;transform:rotate(1.6deg);
  --z:8px;mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50%/calc(2*var(--z)) 100%;filter:drop-shadow(0 18px 18px rgba(80,50,0,.25))}
.paper p{margin:0}.r-shop{text-align:center;font-weight:700;margin-bottom:14px!important}.r-shop span{font-weight:400}
.r-meta{display:flex;justify-content:space-between;gap:12px}
.paper table{width:100%;border-collapse:collapse;margin:12px 0}.paper td{padding:3px 0;vertical-align:top}.paper td:last-child{text-align:right;white-space:nowrap}.paper td span{color:#666}
.r-total{display:flex;justify-content:space-between;font-weight:700;font-size:15.5px;padding-block:8px;margin-bottom:8px!important;background:linear-gradient(#1c1c1c,#1c1c1c) top/100% 1px no-repeat}
.receipt figcaption{font-size:14px;margin-top:22px;color:#3a3014;max-width:20rem}
.store-pic{margin:0;position:relative;padding-bottom:28px}
.laptop{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--bg);box-shadow:0 24px 48px -24px rgba(20,20,20,.35)}
.laptop .bar{display:flex;align-items:center;gap:6px;padding:9px 12px;background:var(--soft);border-bottom:1px solid var(--line)}
.laptop .bar i{width:9px;height:9px;border-radius:50%;background:var(--line)}
.laptop .addr{margin-left:12px;font-size:13px;color:var(--muted);background:var(--bg);border-radius:999px;padding:2px 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.laptop img,.phone img{display:block;width:100%;height:auto}
.phone{position:absolute;right:-12px;bottom:0;width:26%;border:6px solid #141414;border-radius:22px;overflow:hidden;background:#141414;box-shadow:0 18px 36px -12px rgba(20,20,20,.45)}
.store-pic figcaption{font-size:14px;color:var(--muted);margin-top:14px;max-width:24rem}
@media (max-width:47.99rem){.laptop{display:none}.phone{position:static;width:min(72%,17rem);margin:0 auto}.store-pic{padding-bottom:0}.store-pic figcaption{text-align:center;margin-inline:auto}}`;
