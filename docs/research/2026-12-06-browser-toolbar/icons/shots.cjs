/*
 * Record, written 2026-12-06. Takes the shots in this folder against the running app with icons.js injected (the app is
 * never changed): build and serve the e2e build (the in-memory backend, no database), then run this.
 *   npx vite build web --mode e2e && npx vite preview web --port 4199 --strictPort
 *   BASE=http://localhost:4199 node docs/research/2026-12-06-browser-toolbar/icons/shots.cjs
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const here = __dirname;
const script = fs.readFileSync(path.join(here, 'icons.js'), 'utf8');
const base = process.env.BASE ?? 'http://localhost:4199';
const out = (n) => path.join(here, n);

async function open(browser, opts, inject) {
  const ctx = await browser.newContext({ bypassCSP: true, deviceScaleFactor: 2, viewport: { width: 1280, height: 800 }, ...opts });
  const p = await ctx.newPage();
  await p.goto(`${base}/`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.querySelector('.kb-tb .kb-meter')?.getAttribute('aria-valuenow') === '0' && document.querySelector('.kb-page h1, .kb-page h2'), null, { timeout: 30000 });
  await p.waitForTimeout(800);
  if (inject) { await p.evaluate(script); await p.waitForTimeout(200); }
  await p.mouse.move(600, 400);
  return p;
}
const top = (p, name) => p.screenshot({ path: out(name), clip: { x: 0, y: 0, width: 1280, height: 140 } });

(async () => {
  const b = await chromium.launch();
  let p = await open(b, {}, false); await top(p, '01-light-current.png'); await p.close();
  p = await open(b, {}, true); await top(p, '02-light-ie5.png'); await p.close();
  p = await open(b, { colorScheme: 'dark' }, false); await top(p, '03-dark-current.png'); await p.close();
  p = await open(b, { colorScheme: 'dark' }, true); await top(p, '04-dark-ie5-classic-gray.png');
  await p.close();

  /* One button hovered (Home: Back is disabled on a first page), light theme, the left of the bar close up. */
  p = await open(b, { deviceScaleFactor: 4 }, true);
  await p.hover('.kb-tb-btn[aria-label="Home"]'); await p.waitForTimeout(150);
  await p.screenshot({ path: out('05-hover.png'), clip: { x: 0, y: 0, width: 520, height: 34 } });
  await p.close();

  /* The sheet: the live current icons, read from the page before the mock is injected, then the new ones. */
  p = await open(b, { deviceScaleFactor: 2, viewport: { width: 1100, height: 1000 } }, false);
  const names = ['back', 'forward', 'stop', 'refresh', 'home', 'full', 'search', 'page', 'go', 'done', 'globe'];
  const current = await p.evaluate(() => {
    const q = (s) => document.querySelector(`.kb-tb ${s}`)?.outerHTML ?? '';
    return {
      back: q('.kb-tb-btn[aria-label="Back"] svg'), forward: q('.kb-tb-btn[aria-label="Forward"] svg'), stop: q('.kb-tb-btn[aria-label="Stop"] svg'),
      refresh: q('.kb-tb-btn[aria-label="Refresh"] svg'), home: q('.kb-tb-btn[aria-label="Home"] svg'), full: q('.kb-tb-btn[aria-label$="Full Screen"] svg'),
      search: q('.kb-tb-btn[aria-label="Search"] svg'), page: q('.kb-tb-addr > svg'), go: q('.kb-tb-btn[aria-label="Go"] svg'),
      done: q('.kb-tb-status-text svg'), globe: q('.kb-tb-zone svg'),
    };
  });
  await p.evaluate(script);
  await p.evaluate(({ names, current }) => {
    const { mk } = window.__ie;
    const sz = (svg, px) => svg.replace('<svg ', `<svg style="width:${px}px;height:${px}px;display:block" `);
    const cell = (html, px, cls = '') => `<td><span class="b ${cls}">${sz(html, px)}</span></td>`;
    const rows = names.map((n) => {
      const cur = current[n] || '', neu = mk(n);
      return `<tr><th>${n}</th>${cell(cur, 16)}${cell(cur, 64)}${cell(neu, 16)}${cell(neu, 64)}${cell(neu, 16, 'ie-hot hot')}${cell(neu, 64, 'ie-hot hot')}</tr>`;
    }).join('');
    const colorGlobe = current.globe;
    const d = document.createElement('div');
    d.className = 'ie-sheet';
    d.style.cssText = 'position:fixed;inset:0;z-index:999;background:#d4d0c8;color:#000;font:12px/1.2 Tahoma,Arial,sans-serif;padding:14px 18px;overflow:hidden';
    d.innerHTML = `<style>
      .ie-sheet table{border-collapse:collapse} .ie-sheet td,.ie-sheet th{padding:3px 12px;text-align:center;vertical-align:middle}
      .ie-sheet th{text-align:right;font-weight:normal} .ie-sheet thead th{text-align:center;font-weight:bold;border-bottom:1px solid #808080;padding-bottom:5px}
      .ie-sheet .b{display:inline-block;padding:2px;border:1px solid transparent} .ie-sheet .b.hot{border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px 0 #808080}
      .ie-sheet svg[data-ie],.ie-sheet svg:not([data-ie]){filter:none}
      .ie-sheet .gl{display:inline-block;margin:0 14px;vertical-align:middle}</style>
      <b>Toolbar icons on the classic face (#d4d0c8). Left: current. Middle: IE4/5 manner at rest. Right: hot (hovered or focused).</b><br><br>
      <table><thead><tr><th></th><th colspan="2">current 1x / 4x</th><th colspan="2">new, at rest 1x / 4x</th><th colspan="2">new, hot 1x / 4x</th></tr></thead><tbody>${rows}</tbody></table>
      <br><b>The zone pane's globe both ways, 1x and 4x:</b>
      <span class="gl">${sz(mk('globe'), 14)} ${sz(mk('globe'), 56)}</span> gray
      <span class="gl">${sz(colorGlobe, 14)} ${sz(colorGlobe, 56)}</span> color (current)`;
    d.querySelectorAll('td > span, .gl').forEach((s) => { s.style.display = s.classList.contains('gl') ? 'inline-flex' : 'inline-block'; s.style.gap = '10px'; s.style.alignItems = 'center'; });
    document.body.append(d);
  }, { names, current });
  await p.waitForTimeout(200);
  await p.screenshot({ path: out('06-icons-sheet.png') });
  await p.close();

  /* The zone both ways, in place. */
  p = await open(b, { deviceScaleFactor: 4 }, false);
  await p.evaluate(() => { window.__ieZone = 'color'; }); await p.evaluate(script); await p.waitForTimeout(150); /* the color globe is the app's own: the mock leaves it */
  await p.screenshot({ path: out('07-zone-color.png'), clip: { x: 920, y: 0, width: 360, height: 34 } });
  await p.evaluate(() => { window.__ieZone = 'gray'; }); await p.evaluate(script); await p.waitForTimeout(150);
  await p.screenshot({ path: out('08-zone-gray.png'), clip: { x: 920, y: 0, width: 360, height: 34 } });
  await p.close();
  await b.close();
})();
