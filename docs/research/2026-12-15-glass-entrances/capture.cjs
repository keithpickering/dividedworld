/*
 * Takes the snapshot build.mjs packs: five pause-menu screens of the app as it is built, at rest, at 1440 by 900.
 *
 *   npx vite build web --mode e2e && npx vite preview web --port 4173 --strictPort    (the in-memory backend; no database)
 *   node docs/research/2026-12-15-glass-entrances/capture.cjs <an empty folder>
 *
 * It opens the Log board's moment of the boards' fixture, where the log holds lines, and moves through the menu's tabs in the app, so every
 * screen's styles are loaded into one document in the order the app loads them. For each screen it keeps the page's markup (pictures drawn
 * down to the size they are shown at) and a still of the haze alone. Of the app's style sheets it keeps, in their order and as they were
 * written, the rules whose selector matches something on one of the five screens (a state such as :hover aside), with each @media rule
 * settled as it stands at this size, so the bench's layout does not change with the window it is opened in.
 */
const { chromium } = require('playwright');
const postcss = require('postcss');
const fs = require('fs');
const path = require('path');
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node capture.cjs <folder>'); process.exit(1); }
const BASE = process.env.KB_BENCH_URL || 'http://localhost:4173';
(async () => {
  const b = await chromium.launch({ args: ['--font-render-hinting=none','--disable-lcd-text','--force-color-profile=srgb'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, bypassCSP: true });
  const page = await ctx.newPage();
  await page.goto(BASE + '/?fixture=boards&moment=12-log');
  await page.waitForTimeout(3500);
  /* The app's style sheets, as written, in the order the document applies them (asked for again at the end, when every screen's are loaded). */
  const sheetList = () => page.evaluate(() => [...document.styleSheets].map((s) => s.href ?? { text: s.ownerNode.textContent }));
  const matched = new Set();
  const STATE = /:(hover|focus-visible|focus-within|focus|active|checked|disabled|visited|link|target|placeholder-shown|indeterminate|enabled|any-link)\b/g;
  /* A pseudo-element, in either spelling: a minifier writes :before and :after with one colon. */
  const PSEUDO = /::[\w-]+(\([^)]*\))?|:(before|after|first-line|first-letter)\b/g;
  /* Marks every selector that matches something on the page now; called at each screen, once the sheets are parsed. */
  let selectors = [];
  const mark = async () => {
    const hits = await page.evaluate(([list, stateSrc, pseudoSrc]) => {
      const STATE = new RegExp(stateSrc, 'g'), PSEUDO = new RegExp(pseudoSrc, 'g');
      const hit = (sel) => {
        try { if (document.querySelector(sel)) return true; } catch { return true; }
        const base = sel.replace(PSEUDO, '').replace(STATE, '');
        if (base === sel) return false;
        try { return !!document.querySelector(base.replace(/(^|[\s>+~,(])(?=[\s>+~,)]|$)/g, '$1*')); } catch { return true; }
      };
      return list.map(hit);
    }, [selectors, STATE.source, PSEUDO.source]);
    selectors.forEach((s, i) => { if (hits[i]) matched.add(s); });
  };
  const snap = async (name) => {
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.scrollTo(0, 0));
    const html = await page.evaluate(async () => {
      const src = document.querySelector('.kb-glass-page');
      const imgs = [...src.querySelectorAll('img')];
      const data = new Map();
      for (const im of imgs) {
        try {
          const r = im.getBoundingClientRect(); if (!r.width || !im.naturalWidth) continue;
          const sc = Math.min(1, (r.width * 2) / im.naturalWidth);
          const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * sc)); c.height = Math.max(1, Math.round(im.naturalHeight * sc));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          data.set(im, c.toDataURL('image/webp', 0.82));
        } catch (e) { }
      }
      const clone = src.cloneNode(true);
      const cimgs = [...clone.querySelectorAll('img')];
      imgs.forEach((im, i) => { const d = data.get(im); if (d) { cimgs[i].setAttribute('src', d); cimgs[i].removeAttribute('srcset'); cimgs[i].removeAttribute('loading'); } });
      clone.querySelectorAll('canvas, script').forEach((c) => c.remove());
      clone.querySelectorAll('.kb-smoke-layers').forEach((l) => { l.innerHTML = ''; l.setAttribute('data-bench-haze', ''); });
      clone.querySelectorAll('.kb-smoke-motion').forEach((l) => l.remove());
      return clone.outerHTML;
    });
    // the haze alone
    await page.addStyleTag({ content: '.kb-glass-menu, .kb-glass-content, .kb-smoke-calm { visibility: hidden !important }' }).then(async (h) => {
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, `haze-${name}.jpg`), type: 'jpeg', quality: 78 });
      await h.evaluate((n) => n.remove());
    });
    await page.screenshot({ path: path.join(OUT, `rest-${name}.png`) });
    return html;
  };
  const screens = {};
  screens.log = await snap('log');
  const go = async (label) => { await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: label, exact: true }).click(); };
  await go('My characters'); screens.characters = await snap('characters');
  await go('Season'); screens.season = await snap('season');
  await go('Market'); screens.market = await snap('market');
  await go('Settings'); screens.settings = await snap('settings');

  /* Every sheet is loaded now. Parse them as written, then visit each screen again and mark what its page matches. */
  const text = async (url) => (await (await fetch(url)).text());
  const sheets = [];
  for (const sh of await sheetList()) sheets.push(typeof sh === 'string' ? { base: sh, root: postcss.parse(await text(sh)) } : { base: BASE + '/', root: postcss.parse(sh.text) });
  const all = new Set(); const medias = new Set(); const supports = new Set();
  for (const { root } of sheets) root.walk((n) => {
    if (n.type === 'rule' && !(n.parent.type === 'atrule' && /keyframes$/.test(n.parent.name))) for (const sel of n.selectors) all.add(sel);
    if (n.type === 'atrule' && n.name === 'media') medias.add(n.params);
    if (n.type === 'atrule' && n.name === 'supports') supports.add(n.params);
  });
  selectors = [...all];
  await mark();
  for (const label of ['My log', 'My characters', 'Season', 'Market', 'Settings']) { await go(label); await page.waitForTimeout(2500); await mark(); }
  const holds = await page.evaluate(([m, s]) => [m.map((q) => matchMedia(q).matches), s.map((q) => CSS.supports(q))], [[...medias], [...supports]]);
  const mediaHolds = new Map([...medias].map((q, i) => [q, holds[0][i]])), supportsHolds = new Map([...supports].map((q, i) => [q, holds[1][i]]));
  const used = await page.evaluate(() => { const u = []; document.fonts.forEach((f) => { if (f.status === 'loaded') u.push(f.family.replace(/["']/g, '') + '|' + f.weight + '|' + f.style); }); return [...new Set(u)]; });

  const stats = { kept: 0, dropped: 0 };
  const dataUrl = async (url) => { const r = await fetch(url); return `data:${r.headers.get('content-type') || 'application/octet-stream'};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`; };
  let css = '';
  for (const { base, root } of sheets) {
    root.walkComments((c) => c.remove());
    root.walkAtRules('font-face', (r) => r.remove());   // the faces come from the instance's files (build.mjs)
    root.walkRules((r) => {
      if (r.parent.type === 'atrule' && /keyframes$/.test(r.parent.name)) return;
      const keep = r.selectors.filter((sel) => matched.has(sel));
      if (keep.length) { r.selectors = keep; stats.kept++; } else { r.remove(); stats.dropped++; }
    });
    /* A condition that holds here is dropped and its rules kept in place; one that does not takes its rules with it. Innermost first. */
    const settle = (name, table) => { let again = true; while (again) { again = false; root.walkAtRules(name, (r) => { if (again) return; again = true; if (table.get(r.params)) r.replaceWith(r.nodes ?? []); else r.remove(); }); } };
    settle('media', mediaHolds); settle('supports', supportsHolds);
    root.walkAtRules((r) => { if (r.nodes && r.nodes.length === 0) r.remove(); });
    let out = root.toString();
    const urls = new Set([...out.matchAll(/url\((["']?)([^)"']+)\1\)/g)].map((m) => m[2]).filter((u) => !u.startsWith('data:') && !u.startsWith('#')));
    for (const u of urls) { try { out = out.split(u).join(await dataUrl(new URL(u, base).href)); } catch { } }
    css += out + '\n';
  }
  const rootAttrs = await page.evaluate(() => Object.fromEntries([...document.documentElement.attributes].map((a) => [a.name, a.value])));
  fs.writeFileSync(path.join(OUT, 'snapshot.json'), JSON.stringify({ css, fonts: used, rootAttrs, screens }));
  console.log(stats, used, 'css', css.length, Object.fromEntries(Object.entries(screens).map(([k, v]) => [k, v.length])));
  await b.close();
})();
