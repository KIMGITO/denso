// denso.co.ke/contact: how to reach the team, from the Console's contact fields
// (20261231073: WhatsApp, phone, location; support email from 20261223001; the "Contact us text").
// Buyers and search engines both look for a real business (website review 2026-12-29). A field
// left empty in the Console is simply not shown. No scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, brandName, closingBand, hasTrial, platformPage, telHref, whatsappHref } from './platformLayout';
import { spot, SpotName } from './platformSpots';

const PAGE_CSS = `.c-list{list-style:none;padding:0;margin:36px 0 0;max-width:640px}
.c-list li{display:flex;align-items:center;gap:20px;padding:18px 0;border-bottom:1px solid #ecdfc9}.c-list li:last-child{border-bottom:0}
.c-list b{display:block;font-size:14px;color:#46544b;font-weight:500}.c-list a,.c-list span{font-size:21px;font-weight:600;color:#0e5a32;text-decoration:none}.c-list a:hover{text-decoration:underline}
.c-about{margin-top:56px;max-width:720px}.c-about p{margin-top:12px;font-size:17px;color:#26332b}
@media (max-width:699px){.c-list a,.c-list span{font-size:18px}.c-list .sp{width:40px;height:40px}}`;

export function contactPageHtml(plans: PublicPlans | null, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans?.platform_name || site?.name || 'Denso POS');
  const wa = whatsappHref(site, `Hello, I have a question about ${name}.`);
  const items = [
    wa && site?.whatsapp ? ['chat', 'WhatsApp', `<a href="${escapeHtml(wa)}">${escapeHtml(site.whatsapp)}</a>`] : null,
    site?.phone ? ['call', 'Phone', `<a href="${escapeHtml(telHref(site.phone))}">${escapeHtml(site.phone)}</a>`] : null,
    site?.email ? ['email', 'Email', `<a href="mailto:${escapeHtml(site.email)}">${escapeHtml(site.email)}</a>`] : null,
    site?.location ? ['pin', 'Where we are', `<span>${escapeHtml(site.location)}</span>`] : null,
  ].filter((x): x is string[] => !!x);
  const body = `
<div class="pg">
<section aria-labelledby="top">
  <h1 id="top">Talk to us</h1>
  <p class="lead">Questions about ${escapeHtml(name)}, a plan or setting up your shop: send a message and a person answers.</p>
  ${plans?.contact_text ? `<p class="lead">${escapeHtml(plans.contact_text)}</p>` : ''}
  ${items.length ? `<ul class="c-list">${items.map(([pic, k, v]) => `<li>${spot(pic as SpotName, 48)}<div><b>${k}</b>${v}</div></li>`).join('')}</ul>` : `<p class="lead">Our contact details are being added. Until then, ${hasTrial(plans) ? 'start the free trial' : 'sign up'} and write to us from inside the app.</p>`}
</section>
<section class="c-about" aria-labelledby="about">
  <h2 id="about">About ${escapeHtml(name)}</h2>
  <p>${escapeHtml(name)} is a till, stock and money app built for Kenyan shops, restaurants and other businesses that sell over a counter. It runs on Android, Windows, Linux and in any browser, takes cash, M-Pesa, Airtel Money, card and bank, and keeps selling when the internet drops.</p>
</section>
${closingBand(plans, 'Close today knowing your numbers.', 'Track cash, M-Pesa and stock in one place, and close every day with confidence.')}
</div>`;
  return platformPage({
    title: `Contact ${name}: WhatsApp, phone and email`,
    description: `How to reach the ${name} team${site?.location ? ` in ${site.location}` : ''}: WhatsApp, phone and email.`,
    path: '/contact', siteUrl, site, plans, body, extraHead: `<style>${PAGE_CSS}</style>`,
  });
}
