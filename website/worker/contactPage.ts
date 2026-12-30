// denso.co.ke/contact: how to reach the team, from the Console's contact fields
// (20261231073: WhatsApp, phone, location; support email from 20261223001; the "Contact us text").
// Buyers and search engines both look for a real business (website review 2026-12-29). A field
// left empty in the Console is simply not shown. No scripts.
import { escapeHtml } from '../src/render';
import { PlatformSite, PublicPlans, brandName, platformPage, telHref, trialHref, trialLabel, whatsappHref } from './platformLayout';

const PAGE_CSS = `.c-list{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:18px;max-width:36rem}
.c-list li{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px 22px;box-shadow:var(--shadow)}.c-list b{font-size:14px;color:var(--muted);font-weight:500}.c-list a,.c-list span{font-size:1.25rem;font-weight:700}
.c-about{max-width:44rem;margin-top:48px;background:var(--mint);border:1px solid var(--mint-line);border-radius:22px;padding:28px}`;

export function contactPageHtml(plans: PublicPlans | null, siteUrl: string, site: PlatformSite | null): string {
  const name = brandName(plans?.platform_name || site?.name || 'Denso POS');
  const wa = whatsappHref(site, `Hello, I have a question about ${name}.`);
  const items = [
    wa && site?.whatsapp ? ['WhatsApp', `<a href="${escapeHtml(wa)}">${escapeHtml(site.whatsapp)}</a>`] : null,
    site?.phone ? ['Phone', `<a href="${escapeHtml(telHref(site.phone))}">${escapeHtml(site.phone)}</a>`] : null,
    site?.email ? ['Email', `<a href="mailto:${escapeHtml(site.email)}">${escapeHtml(site.email)}</a>`] : null,
    site?.location ? ['Where we are', `<span>${escapeHtml(site.location)}</span>`] : null,
  ].filter((x): x is string[] => !!x);
  const body = `
<section style="max-width:44rem">
  <h1>Talk to us</h1>
  <p class="lead">Questions about ${escapeHtml(name)}, a plan or setting up your shop: send a message and a person answers.</p>
  ${plans?.contact_text ? `<p>${escapeHtml(plans.contact_text)}</p>` : ''}
  ${items.length ? `<ul class="c-list">${items.map(([k, v]) => `<li><b>${k}</b>${v}</li>`).join('')}</ul>` : '<p>Our contact details are being added. Until then, start the free trial and write to us from inside the app.</p>'}
</section>
<section class="c-about" aria-labelledby="about">
  <h2 id="about">About ${escapeHtml(name)}</h2>
  <p>${escapeHtml(name)} is a till, stock and money app built for Kenyan shops, restaurants and other businesses that sell over a counter. It runs on Android, Windows, Linux and in any browser, takes cash, M-Pesa, Airtel Money, card and bank, and keeps selling when the internet drops.</p>
  <p><a class="btn" href="${escapeHtml(trialHref(plans))}">${trialLabel(plans)}</a></p>
</section>`;
  return platformPage({
    title: `Contact ${name}: WhatsApp, phone and email`,
    description: `How to reach the ${name} team${site?.location ? ` in ${site.location}` : ''}: WhatsApp, phone and email.`,
    path: '/contact', siteUrl, site, plans, body, extraHead: `<style>${PAGE_CSS}</style>`,
  });
}
