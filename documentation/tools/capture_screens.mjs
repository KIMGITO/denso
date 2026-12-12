// Screenshots for the documentation (desktop + phone) of the demo shop on the test project.
import { chromium } from 'playwright';
import { demoInit } from './capture_session.mjs';
const OUT = '/home/dennis/Projects/ISMS/documentation/images/screens';
const SCREENS = [['home','h'],['quick-sale','q'],['pos','p'],['sales-log','s'],['online-orders','o'],['website','@'],['payment-prompts','m'],
 ['customers','l'],['marketing','!'],['promotions','%'],['regular-orders','7'],['feedback','v'],['inventory','i'],['stock-history','y'],
 ['stock-transfers','t'],['stock-report','g'],['production','j'],['buying','b'],['deliveries','d'],['payments-expenses','e'],['unclaimed-payments','$'],
 ['petty-cash','c'],['finance','f'],['shift','k'],['workers','w'],['roles','r'],['email','#'],['audit-log','x'],['business-management','z'],
 ['settings',','],['assistant','a'],['notifications','n'],['my-profile','u'],['about','?']];
const b = await chromium.launch();
const init = await demoInit();
async function open(ctx) {
  await ctx.addInitScript(init);
  const p = await ctx.newPage();
  await p.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded', timeout: 180000 }); await p.waitForTimeout(9000);
  const cont = p.getByRole('button', { name: /^Continue/ }); if (await cont.isVisible().catch(() => false)) await cont.click();
  await p.waitForTimeout(3000);
  const pick = p.getByText('Mama Njeri Mini Mart', { exact: true }).first(); if (await pick.isVisible().catch(() => false)) await pick.click();
  await p.waitForTimeout(7000);
  for (const name of [/^Hide for 2 hours$/, /^Close$/, /^Dismiss$/, /^Skip/]) for (const el of await p.getByRole('button', { name }).all()) await el.click().catch(() => {});
  return p;
}
const jpg = (p, n) => p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 82 }).then(() => console.log('saved', n));
const PHONE_ONLY = process.argv.includes('--phone-only');
if (!PHONE_ONLY) {
// sign-in, logged out
{ const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage();
  await p.goto('http://localhost:5180/', { waitUntil: 'domcontentloaded', timeout: 180000 }); await p.waitForTimeout(9000); await jpg(p, 'sign-in'); await c.close(); }
// desktop
{ const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await open(c);
  for (const [n, k] of SCREENS) {
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement?.blur());
    await p.keyboard.press('g'); await p.keyboard.type(k); await p.waitForTimeout(4000);
    if (n === 'home') { const w = p.getByRole('button', { name: /^7 days$/ }); if (await w.isVisible().catch(() => false)) { await w.click(); await p.waitForTimeout(3000); } }
    if (n === 'pos') { for (const t of ['Unga wa Ngano 2kg','Cooking Oil 1L','Fresh Milk 500ml','Bread 400g']) { await p.getByText(t, { exact: true }).first().click().catch(() => {}); await p.waitForTimeout(300); } await p.waitForTimeout(1000); }
    if (n === 'customers') { await p.getByText('Amina Hassan').first().click().catch(() => {}); await p.waitForTimeout(3500); }
    await jpg(p, n);
  }
  await c.close(); }
}
// phone
{ const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = await open(c);
  await jpg(p, 'phone-home');
  for (const [n, k] of SCREENS.filter(([n]) => !['home','email'].includes(n))) { await p.keyboard.press('Escape'); await p.keyboard.press('g'); await p.keyboard.type(k); await p.waitForTimeout(4000); await jpg(p, 'phone-' + n); }
  await c.close(); }
await b.close();
