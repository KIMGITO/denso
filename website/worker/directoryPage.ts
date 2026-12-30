// The platform's shop directory, /shops on the platform address (20261226001). Only shops that
// said yes (Website > Search engines) and are open; each links to its own home address, so the
// shops are found from here without depending on it. Built on the server, no scripts.
import { escapeHtml } from '../src/render';
import { brandName, closingBand, platformPage, PlatformSite, PublicPlans } from './platformLayout';

export interface DirectoryShop {
  name: string;
  url: string;
  industry?: string;
  tagline?: string;
  town?: string;
}

const INDUSTRY: Record<string, string> = {
  food_grocery: 'Food and groceries', restaurant: 'Restaurants', beauty: 'Health and beauty', fashion: 'Fashion',
  electronics: 'Electronics', pharmacy: 'Pharmacies', hardware: 'Hardware', professional_services: 'Services',
  logistics: 'Delivery', general_retail: 'Shops', other: 'Other',
};

export function directoryPageHtml(site: PlatformSite, shops: DirectoryShop[], siteUrl: string, plans: PublicPlans | null = null): string {
  const name = brandName(site.name);
  const title = `Shops on ${name}`;
  const description = shops.length
    ? `${shops.length} shops with their own websites on ${name}: order online from each one.`
    : `Shops with their own websites on ${name}.`;
  const groups = new Map<string, DirectoryShop[]>();
  for (const shop of shops) {
    const label = INDUSTRY[shop.industry ?? 'other'] ?? 'Other';
    groups.set(label, [...(groups.get(label) ?? []), shop]);
  }
  const sections = Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([label, list]) => `<section class="group"><h2>${escapeHtml(label)}</h2><ul class="shops">${list
    .map((s) => `<li><a href="${escapeHtml(s.url)}">${escapeHtml(s.name)}</a>${s.town ? ` <span class="small">${escapeHtml(s.town)}</span>` : ''}${s.tagline ? `<p class="small">${escapeHtml(s.tagline)}</p>` : ''}</li>`)
    .join('')}</ul></section>`).join('');
  const empty = !site.directory
    ? '<p class="none">The list of shops is not open yet. Ask a shop for its website address.</p>'
    : '<p class="none">No shops are listed yet. A shop appears here when its owner chooses to be listed.</p>';
  const body = `<div class="pg"><section aria-labelledby="top"><h1 id="top">${escapeHtml(title)}</h1><p class="lead">Shops that run on ${escapeHtml(name)} and chose to be listed. Each name opens that shop's own website.</p></section>
${site.directory && shops.length ? sections : empty}
${closingBand(plans, 'Want your shop here?', 'Every business gets its own website with the prices from the till.')}</div>
<style>.group{padding-top:44px}.group h2{font-size:22px;padding-bottom:10px;border-bottom:1px solid #ecdfc9}.shops{list-style:none;padding:0;margin:14px 0 0;columns:3 16rem;column-gap:40px}
.shops li{break-inside:avoid;padding:8px 0}.shops a{font-weight:600;font-size:17px;color:#0e5a32;text-decoration:none}.shops a:hover{text-decoration:underline}.shops .small{color:#46544b;font-size:14px}.shops p{margin:2px 0 0}.none{margin-top:32px;max-width:40rem;font-size:17px}</style>`;
  return platformPage({ title, description, path: '/shops', siteUrl, site, plans, body, noindex: !site.directory });
}
