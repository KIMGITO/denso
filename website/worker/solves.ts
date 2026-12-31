// The problems the app solves, in the order the owner wants them in front (2026-12-31): the online
// shop with no second website first, then stock, books, customers, orders, promotions and adverts.
// Shown on the home page and every business page. Each line is something the app does today; `proof`
// names the code. No plan is named: some of these are add-ons on the smaller plans (plan_modules).
import { escapeHtml } from '../src/render';
import { spot, SpotName } from './platformSpots';

export interface Solve { title: string; text: string; spot: SpotName; href?: string; proof: string }

export const SOLVES: Solve[] = [
  { title: 'Your online shop, no extra website', text: 'Your products and prices go online from the till. Customers order and pay by M-Pesa or card.',
    spot: 'website', href: '/online-shop', proof: 'website/ storefront and checkout, src/features/OnlineStoreView.tsx' },
  { title: 'Stock you can trust', text: 'What came in, what sold, what is left. Alerts before you run out.',
    spot: 'stock', href: '/features', proof: 'src/features/InventoryView.tsx, low-stock alerts (src/services/supplierStockRequests.ts)' },
  { title: 'Books that keep themselves', text: 'Sales, expenses and payments go into the books. Profit and balance sheet any day.',
    spot: 'report', proof: 'src/features/AccountingView.tsx (profitAndLoss, balanceSheet), acc_post_source' },
  { title: 'Know your customers', text: 'Each customer\'s buying, debts, invoices and points in one place.',
    spot: 'rush', proof: 'src/features/customers/, src/components/invoices/' },
  { title: 'Orders, start to delivered', text: 'Online orders, quotes and regular deliveries, followed until they are done.',
    spot: 'delivery', proof: 'src/features/OnlineStoreView.tsx, src/features/RegularOrdersView.tsx, quotes in POS' },
  { title: 'Promotions that bring people back', text: 'Promo codes, loyalty points and referrals, at the till and online.',
    spot: 'price', proof: 'src/features/PromotionsView.tsx' },
  { title: 'Adverts on your own website', text: 'Run campaigns and adverts on your shop website and see how they do.',
    spot: 'growth', proof: 'src/features/marketing/ (campaigns, placements, performance)' },
];

/** Size of each card's picture, in pixels. */
const SPOT_PX = 44;

export const SOLVES_CSS = `
.sv{max-width:1180px;margin:0 auto;padding:44px 24px 36px}
.sv h2{font-size:34px;line-height:40px;font-weight:700;letter-spacing:-.02em;color:#0d3a22;text-align:center}
.sv .sv-lead{text-align:center;font-size:17px;line-height:25px;color:#2a3a30;margin:10px auto 0;max-width:620px}
.sv ul{list-style:none;padding:0;margin:30px 0 0;display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
.sv li{background:#fff;border:1px solid #efe6d5;border-radius:14px;padding:18px 18px 20px}
.sv li:first-child{grid-column:span 2;background:#e6f0df;border-color:#d3e5c8}
.sv h3{font-size:18px;line-height:23px;font-weight:600;color:#15241b;margin-top:10px}
.sv p{font-size:14.5px;line-height:21px;color:#2e3a33;margin-top:4px}
.sv a{color:#0e5a32;font-weight:600;text-decoration:none}.sv a:hover{text-decoration:underline}
@media (max-width:1199px){.sv ul{grid-template-columns:repeat(2,1fr)}.sv h2{font-size:29px;line-height:35px}}
@media (max-width:699px){.sv{padding:28px 16px 22px}.sv ul{grid-template-columns:1fr;gap:12px}.sv li:first-child{grid-column:auto}.sv h2{font-size:23px;line-height:29px}.sv .sv-lead{font-size:14px;line-height:20px}}`;

/** The section: a heading, a short line and one card per problem solved. */
export function solvesHtml(heading: string, lead: string): string {
  return `<section class="sv" aria-labelledby="sv-h"><h2 id="sv-h">${escapeHtml(heading)}</h2><p class="sv-lead">${escapeHtml(lead)}</p>
<ul>${SOLVES.map((s) => `<li>${spot(s.spot, SPOT_PX)}<h3>${s.href ? `<a href="${s.href}">${escapeHtml(s.title)}</a>` : escapeHtml(s.title)}</h3><p>${escapeHtml(s.text)}</p></li>`).join('')}</ul></section>`;
}
