// Draws the link-preview picture of every public page of denso.co.ke (SHARE_PICTURES in
// website/worker/platformLayout.ts) into website/public/share/: 1200 x 630 PNG, cream
// background, the page's words in dark green, the DS mark and "Denso POS", the web address, and one of the
// page's own pictures on the right. WhatsApp, Facebook and X show it when the link is shared.
//
//   npx tsx scripts/platform-share-images.ts             every picture
//   npx tsx scripts/platform-share-images.ts /features   one page
//
// Run it again after changing a page's words in SHARE_PICTURES. Needs google-chrome on the PATH.
// src/test/platformPagesTests.ts checks every file is there, 1200 x 630 and under 300 KB.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SHARE_PICTURES } from '../website/worker/platformLayout';

const PUBLIC = resolve('website/public');
const WIDTH = 1200;
const HEIGHT = 630;
const KB = 1024;
const MAX_KB = 300;
const MAX_BYTES = MAX_KB * KB;
/** The web address sits this far above the bottom edge (no trial words: the trial can be switched off). */
const BUTTON_FROM_BOTTOM = 150;

const dataUrl = (file: string, type: string) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
/** Characters HTML gives a meaning to, with the text that shows them as themselves. */
const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
// One of & < > : matches "&" in "Tea & milk", nothing in "Tea and milk".
// https://regex101.com/?regex=%5B%26%3C%3E%5D&testString=Tea%20%26%20milk
const HTML_SPECIAL = /[&<>]/g;
const esc = (s: string) => s.replace(HTML_SPECIAL, (c) => HTML_ESCAPES[c]);

function cardHtml(words: string, art: string): string {
  const font = dataUrl(join(PUBLIC, 'fonts/inter-extrabold.woff'), 'font/woff');
  const fontBold = dataUrl(join(PUBLIC, 'fonts/inter-bold.woff'), 'font/woff');
  const logo = dataUrl(join(PUBLIC, 'logo.png'), 'image/png');
  const pic = dataUrl(join(PUBLIC, `platform/art/${art}.webp`), 'image/webp');
  return `<!doctype html><html><head><style>
@font-face{font-family:I;src:url(${font}) format("woff");font-weight:800}
@font-face{font-family:I;src:url(${fontBold}) format("woff");font-weight:700}
html,body{margin:0;width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden}
body{background:#fdf6ec;font-family:I,sans-serif;position:relative}
.band{position:absolute;left:0;right:0;bottom:0;height:14px;background:#0f2418}
h1{position:absolute;left:72px;top:150px;width:560px;margin:0;color:#0f2418;font-weight:800;font-size:68px;line-height:1.08;letter-spacing:-1px}
.start{position:absolute;left:72px;top:${HEIGHT - BUTTON_FROM_BOTTOM}px;display:inline-block;background:#13803f;color:#fff;font-weight:700;font-size:26px;padding:14px 26px;border-radius:12px}
.brand{position:absolute;left:72px;top:58px;display:flex;align-items:center;gap:14px;font-weight:800;font-size:34px;color:#0f2418}
.brand img{width:52px;height:52px}.brand span{color:#f59e0b}
.pic{position:absolute;right:48px;top:50%;transform:translateY(-50%);max-width:500px;max-height:500px;object-fit:contain}
</style></head><body>
<div class="brand"><img src="${logo}" alt=""><b><span>Denso</span> POS</b></div>
<h1>${esc(words)}</h1>
<div class="start">denso.co.ke</div>
<img class="pic" src="${pic}" alt="">
<div class="band"></div>
</body></html>`;
}

const only = process.argv[2];
const pages = Object.entries(SHARE_PICTURES).filter(([path]) => !only || path === only);
if (!pages.length) throw new Error(`no share picture for ${only}`);
mkdirSync(join(PUBLIC, 'share'), { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'share-'));
try {
  pages.forEach(([path, { file, words, art }]) => {
    const html = join(work, 'card.html');
    writeFileSync(html, cardHtml(words, art));
    const out = join(PUBLIC, file);
    execFileSync('google-chrome', [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
      `--user-data-dir=${join(work, 'chrome')}`, '--force-device-scale-factor=1',
      `--window-size=${WIDTH},${HEIGHT}`, `--screenshot=${out}`, `file://${html}`,
    ], { stdio: 'ignore' });
    const size = statSync(out).size;
    console.log(`${path} -> ${file} (${Math.round(size / KB)} KB)${size >= MAX_BYTES ? '  TOO BIG for WhatsApp' : ''}`);
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
