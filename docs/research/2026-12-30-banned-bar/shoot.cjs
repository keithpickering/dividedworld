/* `node shoot.cjs` from the repository's root, with the e2e build served on 4173 (npx vite build web --mode e2e && npx vite preview web --port 4173): shoots the postbit
   on the real thread page in every theme and lays the pictures out in one sheet for a desk and one for a phone. A card's ban and LOCKED OUT are set on the page's read, as no seed writes them. */
const { chromium } = require('playwright');
const path = require('node:path');
const THEMES = ['house', 'house dark', 'blue-steel', 'midnight', 'hot-rod', 'fan-site', 'minimal-green'];
const CASES = [['before', 'Before the ban'], ['bar', "A full warn bar's ban"], ['card', "A card's ban"], ['revealed', 'Banned, class made public'], ['locked', 'Banned and LOCKED OUT']];
const URL = 'http://localhost:4173';
(async () => {
  const b = await chromium.launch();
  for (const [size, width] of [['desk', 1280], ['phone', 390]]) {
    const cells = {};
    for (const theme of THEMES) for (const [kind] of CASES) {
      const ctx = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await page.goto(`${URL}/b/general`);
      await page.waitForFunction(() => '__kbFake' in globalThis);
      await page.evaluate(async (t) => { await globalThis.__kbFake.setPreferences({ theme: t.split(' ')[0], mode: t.endsWith(' dark') ? 'dark' : 'light' }); }, theme);
      await page.goto(`${URL}/b/general`);
      await page.waitForFunction(() => '__kbFake' in globalThis);
      await page.evaluate(async (kind) => {
        const f = globalThis.__kbFake;
        const who = (await f.myCharacters()).find((c) => c.name === 'Pipewrench').id;
        const svg = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#4a7a9c"/><circle cx="50%" cy="38%" r="${w * 0.28}" fill="#e8c9a0"/><rect x="15%" y="62%" width="70%" height="40%" fill="#a33"/></svg>`)}`;
        f.seed.avatar(who, { square: svg(120, 120), portrait: svg(120, 170) });
        const t = f.seed.thread('general', who, 'Taking my wrench elsewhere', 'You have not heard the last of me.');
        const until = Date.now() + 3 * 86_400_000;
        if (kind === 'bar') f.seed.ban(who, until, { days: 3, infraction: f.seed.infraction(f.seed.visit(f.seed.staff('shot-mod', 'Kassie', 'mod'), t.act, {}), { points: 10, band: 'severe' }) });
        if (kind === 'revealed') f.seed.reveal(who, t.thread);
        if (kind !== 'before' && kind !== 'bar') {
          const read = f.threadPage;
          const end = new Date(until).toISOString();
          f.threadPage = async (...a) => JSON.parse(JSON.stringify(await read.apply(f, a)), (_k, v) => (v && typeof v === 'object' && v.id === who && 'joined' in v ? { ...v, bannedUntil: end, ...(kind === 'locked' ? { lockedUntil: end } : {}) } : v));
        }
        history.pushState(null, '', `/t/${t.thread}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, kind);
      const bit = page.locator('.kb-postbit').first();
      await bit.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      const lock = await bit.locator('.kb-postbit-locked').count(), ban = await bit.locator('[data-kb-banned]').count(), burst = await bit.locator('[data-kb-burst]').count();
      if (lock !== Number(kind === 'locked') || ban !== Number(kind !== 'before') || burst !== Number(kind === 'bar')) throw new Error(`${size} ${theme} ${kind}: locked ${lock}, banned ${ban}, burst ${burst}`);
      cells[`${theme} ${kind}`] = (await bit.screenshot()).toString('base64');
      if (theme === 'house' && kind === 'bar') await page.screenshot({ path: path.join(__dirname, `03-page-${size}.png`) });
      await ctx.close();
    }
    const p = await b.newPage({ viewport: { width: size === 'desk' ? 1200 : 2000, height: 800 }, deviceScaleFactor: 2 });
    await p.setContent(`<style>body{font:14px sans-serif;margin:12px;width:max-content}td{padding:6px;vertical-align:top}th{text-align:left}</style><table><tr><th></th>${CASES.map(([, w]) => `<th>${w}</th>`).join('')}</tr>${THEMES.map((t) => `<tr><th>${t}</th>${CASES.map(([k]) => `<td><img id="i" src="data:image/png;base64,${cells[`${t} ${k}`]}"></td>`).join('')}</tr>`).join('')}</table>`);
    await p.evaluate(async () => { for (const i of document.images) { await i.decode(); i.width = i.naturalWidth / 2; } });
    await p.locator('table').screenshot({ path: path.join(__dirname, size === 'desk' ? '01-desk.png' : '02-phone.png') });
    await p.close();
  }
  await b.close();
})();
