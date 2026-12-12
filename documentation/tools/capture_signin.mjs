import { chromium } from 'playwright';
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await c.newPage();
await p.addInitScript(() => { localStorage.setItem('isms_terms_accepted','true'); localStorage.setItem('kkm_terms_accepted','true'); localStorage.setItem('isms-onboarding-completed','true'); });
await p.goto('http://localhost:5180/', { waitUntil: 'commit', timeout: 60000 }); await p.waitForTimeout(15000);
const cont=p.getByRole('button',{name:/^Continue/}); if (await cont.isVisible().catch(()=>false)) { await cont.click(); await p.waitForTimeout(5000); }
await p.screenshot({ path: '/home/dennis/Projects/ISMS/documentation/images/screens/sign-in.jpg', type: 'jpeg', quality: 82 });
await b.close();
