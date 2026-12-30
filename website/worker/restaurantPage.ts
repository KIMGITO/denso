// denso.co.ke/restaurants: one of the business pages (businessPages.ts), kept under its old name
// for the router and the tests.
import { PlatformSite, PublicPlans } from './platformLayout';
import { businessPageHtml } from './businessPages';

export function restaurantPageHtml(plans: PublicPlans, siteUrl: string, site: PlatformSite | null): string {
  return businessPageHtml('/restaurants', plans, siteUrl, site) ?? '';
}
