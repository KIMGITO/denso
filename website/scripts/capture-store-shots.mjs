// Photographs the demo grocery store for denso.co.ke's home page (run by capture-store-shots.sh).
// Drives headless Chrome over its debugging port (Node's own WebSocket, no extra packages):
// answers the cookie question, waits for pictures, scrolls so products and prices show.
//   node website/scripts/capture-store-shots.mjs <url> <outDir>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, outDir] = process.argv.slice(2);
const PORT = 9333;
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'shots-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(250);
  target = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let n = 0;
const waiting = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

// Scroll so the "Fresh picks" shelf (products with their pictures and prices) sits just under the
// shop's sticky header, then let lazy pictures load.
const toProducts = (gap) => `(async () => {
  const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.trim() === 'Fresh picks');
  if (!h) return 'no Fresh picks shelf';
  // The lowest edge of the bars stuck to the top (desktop has two: search row and menu row).
  const top = Math.max(0, ...[...document.querySelectorAll('body *')].filter((x) => {
    const st = getComputedStyle(x), r = x.getBoundingClientRect();
    return (st.position === 'sticky' || st.position === 'fixed') && r.top <= 1 && r.height > 0 && r.height < 300;
  }).map((x) => x.getBoundingClientRect().bottom));
  window.scrollTo(0, window.scrollY + h.getBoundingClientRect().top - top - ${gap});
  await new Promise((r) => setTimeout(r, 3000));
  return 'ok';
})()`;

// Wait until the shop has drawn its products (the dev server compiles on first load).
const ready = `(async () => {
  for (let i = 0; i < 60; i++) {
    if (document.readyState === 'complete' && /KSh/.test(document.body.innerText)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
})()`;
// Answer the cookie question the way a shopper would ("Accept necessary").
const dismiss = `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Accept necessary'); b?.click(); return Boolean(b); })()`;
const headings = `[...document.querySelectorAll('h2')].map((h) => h.textContent.trim()).join(' | ')`;

async function shot(name, width, height, mobile, gap) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url });
  console.log(name, 'ready', await run(ready), 'cookies', await run(dismiss));
  if (process.env.SHOW_HEADINGS) console.log(await run(headings));
  console.log(name, await run(toProducts(gap)));
  const { result } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(result.data, 'base64'));
}
await send('Page.enable');
// Desktop keeps the "pay with M-Pesa" band above the shelf and shows one row of products.
await shot('store-desktop', 1280, 800, false, 110);
await shot('store-phone', 390, 844, true, 24);
ws.close();
chrome.kill();
