// denso.co.ke/features: what the app does, one short line each, in the owner's selling words of
// 2026-12-30 (docs/superpowers/specs/2026-12-30-selling-pages-design.md). Only what the app does
// today: each line names the code that proves it (`proof`), and a line whose proof goes away is cut.
// No prices (only /plans shows them); the trial button comes from get_public_plans. No scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, brandName, closingBand, hasTrial, platformPage, trialHref, trialLabel } from './platformLayout';
import { icon } from './platformArt';
import { spot, SpotName } from './platformSpots';

export interface Feature { title: string; text: string; spot: SpotName; proof: string }

export const FEATURES: Feature[] = [
  { title: 'Your own online shop, no extra website', text: 'Your products and prices go online from the till. Customers order and pay by M-Pesa or card.', spot: 'website',
    proof: 'website/ storefront and checkout, src/features/OnlineStoreView.tsx, /online-shop' },
  { title: 'Fast checkout', text: 'Scan a bar code or search, then tap to sell.', spot: 'rush',
    proof: 'src/features/POSView.tsx, product codes and scan (src/components/products/ProductCodesSheet.tsx)' },
  { title: 'Stock you can trust', text: 'What came in, what sold, what is left. Low-stock alerts before you run out.', spot: 'stock',
    proof: 'src/features/InventoryView.tsx, low-stock alerts (src/services/supplierStockRequests.ts), lowStock in src/services/shiftReport.ts' },
  { title: 'Every way to pay', text: 'Cash, M-Pesa, Airtel Money, card and bank in one till. M-Pesa codes are checked.', spot: 'mpesa',
    proof: 'MONEY_METHODS in src/utils/paymentMethods.ts, payment code check (20261217001)' },
  { title: 'Who owes you', text: 'Customer debts, who paid and when, with invoices you can send.', spot: 'receipt',
    proof: 'customer ledger and invoices (src/features/customers/, src/components/invoices/)' },
  { title: 'Books that keep themselves', text: 'Sales, expenses and payments go into the books. Profit, balance sheet and trial balance any day.', spot: 'report',
    proof: 'src/features/AccountingView.tsx (profitAndLoss, balanceSheet, trial balance), acc_post_source' },
  { title: 'Know your customers', text: 'Each customer\'s buying, debts, invoices and points in one place.', spot: 'rush',
    proof: 'src/features/customers/ (CustomerDetail, customerTimeline)' },
  { title: 'Orders, start to delivered', text: 'Online orders, quotes and regular deliveries, followed until they are done.', spot: 'delivery',
    proof: 'src/features/OnlineStoreView.tsx, src/features/RegularOrdersView.tsx, quotes in POS' },
  { title: 'Promotions that bring people back', text: 'Promo codes, loyalty points and referrals, at the till and online.', spot: 'price',
    proof: 'src/features/PromotionsView.tsx' },
  { title: 'Adverts on your own website', text: 'Run campaigns and adverts on your shop website and see how they do.', spot: 'growth',
    proof: 'src/features/marketing/ (campaigns, placements, performance)' },
  { title: 'Staff you can see', text: 'Every sale names who made it. Each shift ends with its own report.', spot: 'report',
    proof: 'staffName in src/features/SalesView.tsx, per-employee shift report (src/services/shiftReport.ts)' },
  { title: 'Works offline', text: 'Keep selling when the internet drops. Sales send when you are back.', spot: 'offline',
    proof: 'offline sales outbox (src/services/offline/salesOutbox.ts)' },
  { title: 'Closing report on your phone', text: 'At closing the report goes to the owners. Copy it into WhatsApp in one tap.', spot: 'closing',
    proof: 'finishShift in src/services/shiftReport.ts (report to the owners), Copy in src/components/EndShiftModal.tsx' },
  { title: 'A monthly file for KRA', text: 'A monthly sales file for iTax, built from every sale and refund.', spot: 'kra',
    proof: 'src/services/kra/kraService.ts (the monthly file in every plan)' },
];

/** Size of each feature's picture, in pixels. */
const SPOT_PX = 56;

const CSS = `
.fp{max-width:1120px;margin:0 auto;padding:56px 24px 24px}
.fp h1{margin:0;color:var(--head);font-size:44px;line-height:1.12;font-weight:800;letter-spacing:-.5px}
.fp h1 em{font-style:normal;color:var(--link)}
.fp .lead{margin:14px 0 0;color:var(--muted);font-size:18px;line-height:28px;max-width:640px}
.fp .go{display:flex;flex-wrap:wrap;gap:12px;margin-top:24px}
.fp .go a{display:inline-flex;align-items:center;gap:8px;padding:13px 22px;border-radius:10px;font-weight:700;text-decoration:none}
.fp .go .btn{background:#13803f;color:#fff}.fp .go .see{color:var(--head);border:1px solid var(--line);background:var(--card)}
.fl{list-style:none;margin:40px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:28px 32px}
.ft{display:flex;gap:16px;align-items:flex-start}
.ft h2{margin:2px 0 6px;font-size:19px;line-height:24px;color:var(--head)}
.ft p{margin:0;color:var(--muted);font-size:15.5px;line-height:23px}
.ft .sp{flex:none}
@media (max-width:900px){.fl{grid-template-columns:repeat(2,1fr)}.fp h1{font-size:36px}}
@media (max-width:560px){.fp{padding:32px 18px 8px}.fl{grid-template-columns:1fr;gap:22px}.fp h1{font-size:30px}.fp .lead{font-size:16px;line-height:24px}}`;

export function featuresPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans.platform_name || site?.name || 'Denso POS');
  const days = hasTrial(plans) ? plans.trial_days : 0;
  const description = `Online shop, till, stock, books, customers, orders and adverts in one app. Sells offline, on phone, tablet or computer.${days ? ` Try it free for ${days} days.` : ''}`;
  const body = `
<section class="fp" aria-labelledby="top">
  <h1 id="top">Everything your business needs.<br> <em>Nothing confusing.</em></h1>
  <p class="lead">${escapeHtml(name)} works on phone, tablet and computer, and keeps selling without internet.</p>
  <div class="go"><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)} ${icon('arrow', 'md')}</a><a class="see" href="/download">Get the app ${icon('chevronRight', 'sm')}</a></div>
  <ul class="fl">${FEATURES.map((f) => `<li class="ft">${spot(f.spot, SPOT_PX)}<div><h2>${escapeHtml(f.title)}</h2><p>${escapeHtml(f.text)}</p></div></li>`).join('')}</ul>
</section>
${closingBand(plans, 'Start selling today', 'Add your first products and make your first sale in minutes.')}`;
  return platformPage({
    title: `${name} Features: Online Shop, Stock, Books and Orders`, description, path: '/features', siteUrl, site, plans,
    body, extraHead: `<style>${CSS}</style>`,
  });
}
