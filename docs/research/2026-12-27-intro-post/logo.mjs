/**
 * Films the forum intro post's logo: the Effects Deck's own end card (instances/divided-world/ui/deck/EndCard.tsx), its six themes opening one over
 * another as they do there, but slowly and round again, with the coin turning once as each opens.
 *
 *   npx vite build web --mode e2e --outDir <folder> && npx vite preview web --port 4319 --strictPort --outDir <folder>
 *   node docs/research/2026-12-27-intro-post/logo.mjs http://localhost:4319 [<folder to keep the frames in>]
 *
 * It writes logo.gif, 640 by 312, 15 frames a second. The first frame is House, at rest, which is what a reader who stops moving pictures sees. Nothing goes
 * by the page's own clock: each frame's looks are set from its number, so the last leads into the first. The haze under the line stands still, because all of
 * it moving would be most of the file.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = path.resolve('instances/divided-world/ui/public/intro/logo.gif'), MOST = 4_000_000;
/** Frames a second, and in seconds: a theme's whole turn, its opening, and the coin's spin. */
const FPS = 15, TURN = 1.8, OPEN = 0.8, SPIN = 1;

const [, , site, keep] = process.argv;
if (!site) throw new Error('say where the end-to-end build is served');
const frames = keep ? path.resolve(keep) : mkdtempSync(path.join(os.tmpdir(), 'logo-'));
mkdirSync(frames, { recursive: true });

const browser = await chromium.launch(), clocks = { TURN, OPEN, SPIN };
/** The card on a page of its own, stopped, with `drawAt` on it to set a moment's looks. It gives the number of themes. */
async function stage(page) {
  /* The haze's loop is a film: without it the page keeps the haze's still picture. */
  await page.route(/\.(webm|mp4)(\?|$)/, (r) => r.abort());
  await page.goto(`${site}/?fixture=boards&story=boards-deck--stage&view=end`);
  await page.waitForSelector('.kb-deck-end-card');
  await page.waitForTimeout(1500);
  return page.evaluate(() => {
    const card = document.querySelector('.kb-deck-end'), skins = [...card.querySelectorAll('.kb-deck-skin')], coin = card.querySelector('.kb-deck-end-coin');
    const inSkin = (a) => skins.findIndex((s) => s !== a.effect.target && s.contains(a.effect.target));
    const own = [];
    /* The two themes seen are ordered by z-index, among themselves alone: the coin stands over both. */
    card.querySelector('.kb-deck-end-skins').style.isolation = 'isolate';
    for (const a of card.getAnimations({ subtree: true })) {
      a.pause();
      if (skins.includes(a.effect.target) || a.effect.target === coin) a.cancel();
      else if (inSkin(a) >= 0) own.push({ a, of: inSkin(a), fire: a.animationName === 'kb-deck-skin-fire' });
      else a.finish();
    }
    for (const s of [...skins, coin]) s.style.animation = 'none';
    /** `t` seconds in: theme `k` has been opening for `s` of them, over the one before it. */
    window.drawAt = (t, { TURN, OPEN, SPIN }) => {
      const n = skins.length, k = Math.floor(t / TURN + 1e-9), s = t - k * TURN, now = (k + n - 1) % n, before = (now + n - 1) % n;
      const ease = (x) => { const y = Math.min(1, Math.max(0, x)); return y * y * (3 - 2 * y); };
      skins.forEach((e, i) => {
        e.style.visibility = i === now || i === before ? 'visible' : 'hidden';
        e.style.zIndex = i === now ? 1 : 0;
        /* The first frame is a theme at rest, so an opening begins at the end of the turn before. */
        e.style.clipPath = i === now ? `circle(calc(${1060 * ease(s / OPEN)} * var(--px)) at 50% calc(392 * var(--px)))` : 'none';
      });
      coin.style.transform = `rotateY(${360 * ease(s / SPIN)}deg)`;
      for (const { a, of, fire } of own) {
        const since = of === now ? s : of === before ? s + TURN : 0, { delay, duration } = a.effect.getComputedTiming();
        /* The flames are 36 frames and do not join end to end, so they last for as long as they are seen. */
        a.currentTime = fire ? delay + duration * Math.min(1, since / (TURN + OPEN)) : Math.max(0, delay) + since * 1000;
      }
    };
    return skins.length;
  });
}
const pages = await Promise.all(Array.from({ length: 4 }, () => browser.newPage({ deviceScaleFactor: 2, viewport: { width: 640, height: 360 } })));
const themes = (await Promise.all(pages.map(stage)))[0], count = Math.round(themes * TURN * FPS), at = Math.round(SPIN * FPS);
await Promise.all(pages.map(async (page, p) => {
  for (let i = p; i < count; i += pages.length) {
    /* From House at rest, and round to it again. */
    await page.evaluate(([t, o]) => window.drawAt(t, o), [((i + at) % count) / FPS, clocks]);
    await page.screenshot({ path: `${frames}/${String(i).padStart(4, '0')}.png`, clip: { x: 0, y: 24, width: 640, height: 312 } });
  }
}));
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${frames}/%04d.png`, '-filter_complex',
  '[0:v]scale=640:312:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', OUT], { stdio: 'inherit' });
if (!keep) rmSync(frames, { recursive: true });
const { size } = statSync(OUT);
if (size > MOST) throw new Error(`logo.gif is ${size} bytes, over ${MOST}`);
console.log(`logo.gif: ${count} frames, ${(size / 1e6).toFixed(2)} MB`);
