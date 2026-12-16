/*
 * Photographs the mockup: the running demo app (npm run dev:web) with mock.css laid over it and the page's parts moved into a
 * scrolling box inside the window. Usage: node mock.cjs <url> <out.png> <width> <height> <desk: teal|haze|none> [window width] [scroll]
 * `none` photographs the app as it stands. The haze is a photograph of a glass page's smoke with its content hidden.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const [,, url, out, w = '2560', h = '1440', desk = 'teal', win = '1024', scroll = '0'] = process.argv;
  const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  let haze = '';
  if (desk === 'haze') {
    await p.goto(new URL('/characters', url).href, { waitUntil: 'networkidle' });
    await p.addStyleTag({ content: '::-webkit-scrollbar { display: none; } .kb-glass-page *:not(.kb-smoke, .kb-smoke *) { visibility: hidden !important; } .kb-glass-page > .kb-smoke, .kb-glass-page > .kb-smoke * { visibility: visible !important; }' });
    await p.waitForTimeout(2500);
    haze = (await p.screenshot({ type: 'jpeg', quality: 80 })).toString('base64');
  }
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1200);
  if (desk !== 'none') {
    await p.addStyleTag({ content: fs.readFileSync(path.join(__dirname, 'mock.css'), 'utf8') });
    await p.evaluate(({ desk, win, haze }) => {
      const root = document.documentElement, frame = document.querySelector('.kb-frame');
      const winEl = document.createElement('div'); winEl.className = 'mock-win';
      const sc = document.createElement('div'); sc.className = 'mock-scroll'; sc.dataset.mockScroller = '';
      winEl.append(sc);
      for (const sel of ['.kb-banner', '.kb-nav', '.kb-page', '.kb-footer']) { const el = frame.querySelector(`:scope > ${sel}`); if (el) sc.append(el); }
      frame.insertBefore(winEl, frame.querySelector('.kb-vignette'));
      /* The window ends where the HUD's band begins: the band is the HUD's box less the tab that stands above it. */
      const hud = document.querySelector('.kb-hud'), tab = document.querySelector('.kb-hud-tab, [class*="hud-tab"]');
      const r = hud.getBoundingClientRect();
      root.style.setProperty('--mock-foot', `${Math.round(innerHeight - r.top - 24 * (parseFloat(getComputedStyle(root).getPropertyValue('--kb-board-scale')) || 1))}px`);
      root.style.setProperty('--mock-w', `min(100vw, ${win}px)`);
      root.dataset.mockDesk = desk;
      /* A window as wide as the screen is maximized: it has no sizing frame, as today. */
      if (innerWidth <= Number(win)) root.dataset.mockMax = '';
      if (haze) root.style.setProperty('--mock-haze', `url(data:image/jpeg;base64,${haze})`);
      return [r.top, tab?.className];
    }, { desk, win, haze }).then((x) => console.log('hud', x));
  }
  await p.waitForTimeout(800);
  /* A thread: the first link in a board's list whose address is a thread's. */
  if (+scroll) { await p.evaluate((y) => (document.querySelector('[data-mock-scroller]') ?? document.scrollingElement).scrollTo(0, y), +scroll); await p.waitForTimeout(400); }
  await p.screenshot({ path: out });
  await b.close();
})();
