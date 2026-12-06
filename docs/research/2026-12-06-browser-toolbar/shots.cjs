/*
 * Record, written 2026-12-06. Injects toolbar.js into the running dev app (npm run dev:web, port 5173) and
 * takes the shots in this folder: node docs/research/2026-12-06-browser-toolbar/shots.cjs
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const here = __dirname;
const script = fs.readFileSync(path.join(here, 'toolbar.js'), 'utf8');
const base = process.env.BASE ?? 'http://localhost:5173';

async function page(browser, opts, at) {
  const ctx = await browser.newContext({ deviceScaleFactor: 2, ...opts });
  const p = await ctx.newPage();
  await p.goto(`${base}${at}`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('.kb-banner .kb-meter')?.getAttribute('aria-valuenow') === '0' && document.querySelector('.kb-page h1, .kb-page h2'), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  await p.evaluate(script);
  await p.waitForTimeout(200);
  return p;
}
/* Wait until the toolbar says a page is opening and its meter has climbed a way, so the shot shows a load in flight. */
const midLoad = async (p) => { await p.waitForFunction(() => Number(document.querySelector('#kb-mock-toolbar .kb-meter')?.getAttribute('aria-valuenow')) > 30 && document.querySelector('#kb-mock-toolbar').hasAttribute('data-busy'), null, { timeout: 8000 }).catch(() => {}); };
const shot = (p, name) => p.screenshot({ path: path.join(here, `${name}.png`) });

(async () => {
  const b = await chromium.launch();
  const desk = { viewport: { width: 1280, height: 800 } };
  const thread = '/t/00000000-0000-4000-8000-00000000000d';

  let p = await page(b, desk, '/');
  await shot(p, '01-desk-index-at-rest');
  /* Hover a button to show its icon in color and its raised edge. */
  await p.hover('[data-do=back]'); await p.waitForTimeout(100);
  await p.screenshot({ path: path.join(here, '02-desk-hover-back.png'), clip: { x: 0, y: 0, width: 640, height: 60 } });
  await p.close();

  /* A slow load, caught mid-way: the board link clicked with every call 2.5 s late. */
  p = await page(b, desk, '/?latency=2500');
  await p.click('.kb-nav a[href="/b/general"]');
  await midLoad(p);
  await shot(p, '03-desk-opening-a-board');
  await p.close();

  /* Scrolled down a thread: the toolbar is still there. */
  p = await page(b, desk, `${thread}?latency=2500`);
  await p.waitForSelector('.kb-page a[href^="/c/"]', { timeout: 20000 });
  await p.mouse.wheel(0, 1400); await p.waitForTimeout(400);
  /* A link clicked where it is, so the page stays scrolled while the next one opens. */
  await p.evaluate(() => { const a = [...document.querySelectorAll('.kb-page a[href^="/c/"]')].find((x) => x.getBoundingClientRect().top > 100); a?.click(); });
  await midLoad(p);
  await shot(p, '04-desk-scrolled-thread-opening');
  await p.close();

  p = await page(b, { ...desk, colorScheme: 'dark' }, '/?latency=2500');
  await p.click('.kb-nav a[href="/b/general"]');
  await midLoad(p);
  await shot(p, '05-desk-dark-opening');
  await p.close();

  const tablet = { viewport: { width: 820, height: 1000 } };
  p = await page(b, tablet, '/?latency=2500');
  await p.click('.kb-page a[href="/b/general"]');
  await midLoad(p);
  await shot(p, '06-tablet-opening');
  await p.close();

  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
  p = await page(b, phone, '/?latency=2500');
  await p.tap('.kb-page a[href="/b/general"]');
  await midLoad(p);
  await shot(p, '07-phone-opening');
  await p.close();

  /* The corner close up: the coin at rest, then frames of its flip while a page opens (joined into one strip by corner.py). */
  p = await page(b, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 4 }, '/?latency=2500');
  const corner = { x: 1280 - 330, y: 0, width: 330, height: 31 };
  await p.waitForFunction(() => document.querySelector('#kb-mock-toolbar .kb-meter')?.getAttribute('aria-valuenow') === '0', null, { timeout: 8000 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: path.join(here, 'corner-0.png'), clip: corner });
  await p.click('.kb-nav a[href="/b/general"]');
  await midLoad(p);
  for (let k = 1; k <= 4; k++) { await p.screenshot({ path: path.join(here, `corner-${k}.png`), clip: corner, animations: 'allow' }); await p.waitForTimeout(110); }
  await p.close();

  await b.close();
})();
