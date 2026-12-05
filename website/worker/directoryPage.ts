// The platform's shop directory, /shops on the platform address (20261226001). Only shops that
// said yes (Website > Search engines) and are open; each links to its own home address, so the
// shops are found from here without depending on it. Built on the server, no scripts.
import { escapeHtml } from '../src/render';
import { platformPage, PlatformSite, PublicPlans } from './platformLayout';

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
  const title = `Shops on ${site.name}`;
  const description = shops.length
    ? `${shops.length} shops with their own websites on ${site.name}: order online from each one.`
    : `Shops with their own websites on ${site.name}.`;
  const groups = new Map<string, DirectoryShop[]>();
  for (const shop of shops) {
    const label = INDUSTRY[shop.industry ?? 'other'] ?? 'Other';
    groups.set(label, [...(groups.get(label) ?? []), shop]);
  }
  const sections = Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([label, list]) => `<section><h2>${escapeHtml(label)}</h2><div class="grid">${list
    .map((s) => `<a class="card shoplink" href="${escapeHtml(s.url)}"><b>${escapeHtml(s.name)}</b>${s.town ? ` <span class="small">${escapeHtml(s.town)}</span>` : ''}${s.tagline ? `<p class="small">${escapeHtml(s.tagline)}</p>` : ''}</a>`)
    .join('')}</div></section>`).join('');
  const empty = !site.directory
    ? '<section class="card"><p>The list of shops is not open yet. Every shop still has its own website; ask the shop for its address.</p></section>'
    : '<section class="card"><p>No shops are listed yet. A shop appears here when its owner chooses to be listed.</p></section>';
  const body = `<section class="center"><h1>${escapeHtml(title)}</h1><p class="lead">Each shop has its own website. Listed only when the shop asked to be.</p></section>
${site.directory && shops.length ? sections : empty}
<style>.shoplink{text-decoration:none;color:var(--text)}.shoplink p{margin:4px 0 0}</style>`;
  return platformPage({ title, description, path: '/shops', siteUrl, site, plans, body, noindex: !site.directory });
}
