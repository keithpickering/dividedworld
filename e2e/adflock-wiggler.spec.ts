import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { VIRTUAL_FRAMES } from './lid-watch.ts';

/**
 * The Wiggler's flight (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7; its Review focus, "the lid's lesson", steel-chair.spec.ts): when he breaks out of his window he is drawn on the effect's air layer
 * (`.dw-adflock-air`, a sibling of the clipped flock layer), and nothing between that layer and the page may clip him, or he is cut off at the post's border. This is the browser's word on what the stylesheets
 * and the ancestors say: a thread post holds the Wiggler's ad, the four segments are pressed by key, and every frame of his flight is read. At some frame the middle of his box is past a border of the post's row, most of it is left after every clipping ancestor's padding box (`overflow` other than visible, `contain: paint`, `clip-path`, `clip`). His window is first dragged to the row's bottom-right corner with the row's bottom at the screen's middle (he breaks out toward the side with more screen, across a row as wide as it, so he leaves the row falling through its bottom, and the HUD's bar covers the screen's bottom); the topmost element at a point of it is the flight itself, not a post
 * or a layer drawn over it. Then the flight is removed, and his flower is left on the empty stage.
 *
 * `KB_POISON=adflock-air-z` gives the air layer `z-index: auto` (he is drawn under the windows) and the first-frames check is red.
 * `KB_POISON=adflock-air` plants the defect by hand (the air layer gets `overflow: hidden`) and the test is red; the clipping ancestors found are printed on every run.
 */
const POISON = process.env.KB_POISON ?? '';
if (POISON && POISON !== 'adflock-air' && POISON !== 'adflock-air-z') throw new Error(`KB_POISON names "${POISON}", which is no poison of e2e/adflock-wiggler.spec.ts: adflock-air, adflock-air-z`);
test.use({ bypassCSP: true });

const TAG = 'THE-WORDS-OF-THE-WIGGLER-POST';
/* A flock is dealt to cover the words' box: a long post takes a full hand. */
const PARAGRAPH = 'The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.';
const WORDS = [TAG, ...Array.from({ length: 5 }, (_, i) => `Paragraph ${i + 2}. ${PARAGRAPH} ${PARAGRAPH}`)].join('\n\n');
const PLAY = '00000000-0000-4000-8000-000000000b01';
const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();

/** Seeds a thread whose one post wears AdFlock and opens it, with the game's sound off; each load deals a fresh flock (`seed` picks it). */
async function open(page: Page, seed: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto(`/b/general?seed=${seed}`);
  /* Polled on a timer, not on frames: the frames are held (VIRTUAL_FRAMES, below) from each load's start until the watcher stands, so a wait polled on frames that misses the fake at its first look never looks again. */
  await page.waitForFunction(() => '__kbFake' in globalThis, undefined, { polling: 100 });
  const thread = await page.evaluate(({ words, play }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'The Wiggler', 'The thread the Wiggler is in.');
    for (let i = 0; i < 2; i++) fake.seed.post(made.thread, characters.spritey, `Neighbor post ${i + 1}: ${'ordinary words '.repeat(30)}`);
    const post = fake.seed.post(made.thread, characters.spritey, words);
    for (let i = 0; i < 2; i++) fake.seed.post(made.thread, characters.spritey, `Neighbor post ${i + 3}: ${'ordinary words '.repeat(30)}`);
    const caster = fake.seed.character(fake.seed.account('wiggler-caster', { seasoned: true }), 'Casty', 'face');
    fake.seed.card(caster, post, 'adflock', { layer: 1, live: true, config: {}, message: 'The Wiggler', id: play });
    return made.thread;
  }, { words: WORDS, play: PLAY });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

test('the Wiggler leaves his window and the post, and is seen outside it, clipped by nothing', async ({ page }) => {
  test.setTimeout(120_000);
  /* Each load is dealt fresh and a hand holds at most nine of the fourteen: load until the Wiggler's window is dealt. */
  /* Frames of 1/60 s whatever the machine (lid-watch.ts), held until the watcher stands (`__releaseFrames`); added once, since an init script runs on every load. */
  await page.addInitScript(VIRTUAL_FRAMES);
  let dealt = false;
  for (let load = 0; load < 12 && !dealt; load++) {
    await open(page, `wiggler-${load}`);
    /* The flock waits for its post to be framed before its first window arrives, and the post sits below two neighbors: bring it into view. */
    await article(page).scrollIntoViewIfNeeded();
    await expect.poll(() => article(page).locator('.dw-ad').count(), { message: 'a flock is dealt' }).toBeGreaterThan(0);
    /* The windows arrive one at a time (instances/divided-world/ui/adflock/arrival.ts), the layer marked `data-dw-arriving` until the last has landed: the whole hand is read once it has. */
    await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'every window of the hand has arrived').toHaveCount(0, { timeout: 15_000 });
    dealt = (await article(page).locator('.dw-ad-title', { hasText: 'Hot Wigglers in your thread' }).count()) > 0;
    if (dealt) await expect(article(page).locator('.dw-wig-stage'), 'his stage is drawn').toBeAttached({ timeout: 15_000 });
  }
  expect(dealt, 'a load dealt the Wiggler in twelve tries').toBe(true);
  if (POISON === 'adflock-air') await page.addStyleTag({ content: '.dw-adflock-air { overflow: hidden !important; }' });
  if (POISON === 'adflock-air-z') await page.addStyleTag({ content: '.dw-adflock-air { z-index: auto !important; }' });
  /* He breaks out through the wall facing more of the screen (#2122), which on a row as wide as the screen is across the post, and the arc ends at 1.2 s, too soon to cross it: so he leaves the row by its bottom border, falling.
     The row's bottom stands at the screen's middle, so he is seen below it, clear of the HUD's bar at the screen's bottom, which covers him; his window is dragged by its title bar to the row's bottom-right corner. */
  /* By its title bar's arrow keys (20 px a press, held in the row): the row is about as tall as the screen above the HUD, so a pointer drag could not reach its bottom from its top. */
  const bar = article(page).locator('.dw-ad', { has: page.locator('.dw-wig-stage') }).locator('.dw-ad-tb');
  await bar.focus();
  for (let i = 0; i < 70; i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 50; i++) await page.keyboard.press('ArrowDown');
  await article(page).locator('.kb-act-grid').evaluate((row) => { window.scrollBy({ top: row.getBoundingClientRect().bottom - innerHeight * 0.5, behavior: 'instant' }); });
  await page.evaluate(() => {
    const out = { frames: 0, outside: 0, visible: 0, painted: 0, early: 0, earlyHit: 0, earlyCovers: '', covers: '', clippers: [] as string[], gone: false, side: 0, wall: 0, first: NaN, last: NaN };
    (window as unknown as { __wig: typeof out }).__wig = out;
    const art = [...document.querySelectorAll('article')].find((a) => a.querySelector('.dw-wig-stage'))!;
    const row = art.querySelector<HTMLElement>('.kb-act-grid')!;
    const clips = (el: Element): boolean => {
      const s = getComputedStyle(el);
      return s.overflowX !== 'visible' || s.overflowY !== 'visible' || /paint|strict|content/.test(s.contain) || s.clipPath !== 'none' || (s.clip !== 'auto' && s.clip !== '');
    };
    let seen = false;
    const tick = (): void => {
      const flight = art.querySelector<HTMLElement>('.dw-adflock-flight');
      if (flight) {
        seen = true;
        const f = flight.getBoundingClientRect();
        const r = row.getBoundingClientRect();
        out.frames++;
        /* #2122: at the first frame he stands at the wall he breaks out by, the one on the side of the stage with more screen beside it (`side`, 1 the right); `wall` is how far his box's edge on that side is from the stage's inner edge there. */
        if (out.frames === 1) {
          const st = art.querySelector<HTMLElement>('.dw-wig-stage')!, b = st.getBoundingClientRect();
          out.side = innerWidth - b.right >= b.left ? 1 : -1;
          out.wall = out.side === 1 ? Math.abs(f.right - (b.left + st.clientLeft + st.clientWidth)) : Math.abs(f.left - (b.left + st.clientLeft));
          out.first = (f.left + f.right) / 2;
        }
        out.last = (f.left + f.right) / 2;
        /* The first frames, while he is still over his own window: the topmost element at his center is the flight (he is not drawn under any window). */
        if (out.early < 5) {
          const nodes = [flight, ...flight.querySelectorAll<HTMLElement>('.dw-wig-part')];
          const saved = nodes.map((n) => n.style.pointerEvents);
          nodes.forEach((n) => { n.style.pointerEvents = 'auto'; });
          const mx = (f.left + f.right) / 2, my = (f.top + f.bottom) / 2;
          if (f.width > 0 && mx >= 0 && my >= 0 && mx < innerWidth && my < innerHeight) {
            out.early++;
            const top = document.elementFromPoint(mx, my);
            if (top && flight.contains(top)) out.earlyHit++; else if (top) out.earlyCovers = `${top.tagName.toLowerCase()}.${[...top.classList].join('.')}`;
          }
          nodes.forEach((n, i) => { n.style.pointerEvents = saved[i]!; });
        }
        /* Outside: the middle of his box is past a border of the row. */
        const cx = (f.left + f.right) / 2, cy = (f.top + f.bottom) / 2;
        if (f.width > 0 && (cx <= r.left || cx >= r.right || cy <= r.top || cy >= r.bottom)) {
          out.outside++;
          /* What is left of his box after every clipping ancestor's padding box, and whether that is a good part of it and he is seen (opacity). */
          let box = { left: f.left, top: f.top, right: f.right, bottom: f.bottom };
          for (let el = flight.parentElement; el && el !== document.documentElement; el = el.parentElement) {
            if (!clips(el)) continue;
            const c = el.getBoundingClientRect();
            box = { left: Math.max(box.left, c.left + el.clientLeft), top: Math.max(box.top, c.top + el.clientTop), right: Math.min(box.right, c.left + el.clientLeft + el.clientWidth), bottom: Math.min(box.bottom, c.top + el.clientTop + el.clientHeight) };
            const tag = `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
            if (!out.clippers.includes(tag)) out.clippers.push(tag);
          }
          const left = Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
          if (left >= 0.6 * f.width * f.height && Number(flight.style.opacity || '1') > 0.2) {
            out.visible++;
            /* The flight takes no pointer (its layer does not), so it and its parts are let through for the probe. */
            const nodes = [flight, ...flight.querySelectorAll<HTMLElement>('.dw-wig-part')];
            const saved = nodes.map((n) => n.style.pointerEvents);
            nodes.forEach((n) => { n.style.pointerEvents = 'auto'; });
            let hit = false;
            for (let gx = 0; gx < 5 && !hit; gx++) for (let gy = 0; gy < 5 && !hit; gy++) {
              const x = box.left + (box.right - box.left) * (gx + 0.5) / 5, y = box.top + (box.bottom - box.top) * (gy + 0.5) / 5;
              if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
              const top = document.elementFromPoint(x, y);
              if (top && flight.contains(top)) hit = true; else if (top) out.covers = `${top.tagName.toLowerCase()}.${[...top.classList].join('.')}`;
            }
            nodes.forEach((n, i) => { n.style.pointerEvents = saved[i]!; });
            if (hit) out.painted++;
          }
        }
      } else if (seen) { out.gone = true; return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { __releaseFrames: () => void }).__releaseFrames();
  });
  /* The four segments, by key: Space down and up on each. */
  for (let k = 1; k <= 4; k++) {
    const segment = article(page).locator(`button[aria-label="Wiggler segment ${k} of 4"]`);
    await segment.focus();
    await page.keyboard.press('Space');
  }
  await page.waitForFunction(() => (window as unknown as { __wig: { gone: boolean } }).__wig.gone, undefined, { timeout: 30_000 });
  const seen = await page.evaluate(() => (window as unknown as { __wig: { side: number; wall: number; first: number; last: number; frames: number; outside: number; visible: number; painted: number; early: number; earlyHit: number; earlyCovers: string; covers: string; clippers: string[]; gone: boolean } }).__wig);
  console.log(`left by the ${seen.side === 1 ? 'right' : 'left'} wall (edge ${seen.wall.toFixed(1)} px off), flew ${seen.last - seen.first > 0 ? 'right' : 'left'}; ${seen.frames} frames in flight, ${seen.outside} outside the post's row (the middle of his box past a border), ${seen.visible} of them seen; clipping ancestors: ${seen.clippers.join(', ') || 'none'}; painted ${seen.painted}; first frames ${seen.earlyHit}/${seen.early} on top${seen.earlyCovers ? `, covered by ${seen.earlyCovers}` : ''}${seen.covers ? `, last covered by ${seen.covers}` : ''}`);
  expect(seen.frames, 'a flight was drawn').toBeGreaterThan(0);
  /* #2122: he breaks out through the side wall facing more screen, and flies that way; anything after (his fall out of the row) is the arc's. */
  expect(seen.wall, `he left from the ${seen.side === 1 ? 'right' : 'left'} wall of his stage, the side with more screen`).toBeLessThan(4);
  expect(Math.sign(seen.last - seen.first), 'and flew that way').toBe(seen.side);
  expect(seen.outside, `he was outside the post's row (the middle of his box past a border) at some frame (clipping ancestors on the way up: ${seen.clippers.join(', ') || 'none'})`).toBeGreaterThan(0);
  expect(seen.visible, `and a good part of him was seen there (not cut away by ${seen.clippers.join(', ') || 'any ancestor'})`).toBeGreaterThan(0);
  expect(seen.painted, 'and painted there: the topmost element at a point of him is the flight, nothing covers it').toBeGreaterThan(0);
  expect(seen.early, 'the first frames of flight were probed').toBeGreaterThan(0);
  expect(seen.earlyHit, `at the first frames of flight the topmost element at his center is the flight, not a window (covered by ${seen.earlyCovers || 'nothing'})`).toBe(seen.early);
  expect(seen.gone, 'the flight is removed when its arc is done').toBe(true);
  await expect(article(page).locator('[data-wig-flower]'), 'his flower is left on the empty stage').toHaveCount(1);
  await expect(article(page).locator('.dw-wig-stage button'), 'and no segment').toHaveCount(0);
});
