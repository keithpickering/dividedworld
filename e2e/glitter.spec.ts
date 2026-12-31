import { expect, test, type Locator, type Page } from '@playwright/test';
import { frameArea } from './framed.ts';
import { inBand } from './bands.ts';
import { effectsLoaded } from './settled.ts';

/**
 * Glitter Bomb's stories as a browser draws them (docs/plans/2026-11-06-shine-plan.md, Task 10): each of the Light, Dark and Still
 * stories ("Boards/09 Glitter Bomb", instances/divided-world/ui/glitter-bomb/Glitter.board.stories.tsx) shows at least one Glitter Bomb
 * host with a painted under-canvas, and the story's probe (`window.__kbShineDraws(n)`) reports draws. A story that seeds its play after
 * the page mounted showed no glitter at all, and only a real page says so.
 */
const STORY = (name: string) => `/?fixture=boards&story=boards-09-glitter-bomb--${name}`;
const HOST = '[data-kb-glitter]';

/** How many of the first host's under-canvas's pixels are painted at all, 0 to 1. The canvas is drawn in the `ground` band of the host's content area (e2e/bands.ts). */
const painted = (page: Page): Promise<number> =>
  inBand(page.locator(HOST).first(), 'ground', 'canvas.dw-glitter-under').evaluate((cv: HTMLCanvasElement) => {
    const { data } = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
    let n = 0, hit = 0;
    for (let i = 3; i < data.length; i += 4 * 13) { n++; if (data[i]! > 0) hit++; }
    return n === 0 ? 0 : hit / n;
  });

for (const name of ['light', 'dark', 'still']) {
  test(`the ${name} story shows glitter, painted under the words, and reports its draws`, async ({ page }) => {
    await page.goto(STORY(name));
    await effectsLoaded(page, HOST);
    await page.locator(HOST).first().scrollIntoViewIfNeeded();
    await expect.poll(() => page.evaluate(() => window.__kbShineDraws?.(0) ?? -1)).toBeGreaterThan(0);
    await expect.poll(() => painted(page)).toBeGreaterThan(0);
  });
}

/**
 * The glitter fills the post's body, as every card's effect does (the owner, 2026-11-06: "the card effect should apply to the entire
 * post in all cases"): in the thread each of its canvases is the body's box (`.kb-act-main`, its padding box, bar to bar), not only the
 * words' own, and a flake that falls lands anywhere on it.
 */
test('the glitter\'s canvases fill the post\'s body', async ({ page }) => {
  await page.goto(STORY('light'));
  await effectsLoaded(page, HOST);
  await page.locator(HOST).first().scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.__kbShineDraws?.(0) ?? -1)).toBeGreaterThan(0);
  const problems = await page.locator(HOST).first().evaluate((host) => {
    const cell = host.closest<HTMLElement>('.kb-act-main');
    if (!cell) return ['the post has no body'];
    const b = cell.getBoundingClientRect();
    const body = { left: b.left + cell.clientLeft, top: b.top + cell.clientTop, width: cell.clientWidth, height: cell.clientHeight };
    /* The canvases are drawn in the `ground` band of the body (e2e/bands.ts); both must be there, so a lookup that finds none cannot pass. */
    const found = [...cell.querySelectorAll<HTMLCanvasElement>(':scope > [data-kb-band="ground"] :is(canvas.dw-glitter-under, canvas.dw-glitter-flash)')];
    if (found.length !== 2) return [`the body holds ${found.length} of the glitter's two ground canvases`];
    return found.flatMap((cv) => {
      const r = cv.getBoundingClientRect();
      return [r.left - body.left, r.top - body.top, r.width - body.width, r.height - body.height].some((d) => Math.abs(d) > 1)
        ? [`${cv.className} is ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}, the body is ${body.width}x${body.height} at ${Math.round(body.left)},${Math.round(body.top)}`]
        : [];
    });
  });
  expect(problems).toEqual([]);
});

/**
 * Cling (docs/plans/2026-11-06-shine-design.md, section 2, "settle, burst and cling"): a mouse passing over a bombed post picks glitter
 * up, and the page-fixed cling layer (`canvas[data-kb-shine="cling"]`) is made by that first pickup. Chromium, the light board, reduced
 * motion off (reduced motion turns cling off by design). The glitter's canvases take no pointer, so what the pointer hits is the post's
 * body, never the surface they stand on: issue #399, where cling knew only the surface and nothing was ever picked up.
 */
test('a mouse passing over a bombed post picks glitter up, and it drops off over what the pointer passes next', async ({ page }) => {
  await page.goto(STORY('light'));
  await effectsLoaded(page, HOST);
  const host = page.locator(HOST).first();
  await host.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.__kbShineDraws?.(0) ?? -1)).toBeGreaterThan(0);
  expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  const box = (await host.boundingBox())!;
  const y = box.y + box.height / 2;
  /* Back and forth across the words, a few px a move, as a hand passes over a post. */
  for (let i = 0; i < 6 && (await page.locator('canvas[data-kb-shine="cling"]').count()) === 0; i++) {
    await page.mouse.move(box.x + 10, y);
    await page.mouse.move(box.x + box.width - 10, y, { steps: 40 });
  }
  await expect(page.locator('canvas[data-kb-shine="cling"]')).toHaveCount(1);
  /* Off the post, down the page's left edge: what was carried drops off, falls, and the layer goes once nothing is in the air. */
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(2, 100);
    await page.mouse.move(2, 600, { steps: 25 });
  }
  await expect(page.locator('canvas[data-kb-shine="cling"]')).toHaveCount(0, { timeout: 10_000 });
});

/**
 * Shake (docs/plans/2026-11-11-shake-plan.md, Task 5): glitter a fling shakes off lands on a post's cell and on the page, and lies there
 * until the thread is left. The story hands the engine's landing probe over as `window.__kbLanding`. Chromium, the Light story, reduced
 * motion off; the Still story lands nothing.
 */
const landed = (page: Page) => page.evaluate(() => window.__kbLanding?.landed() ?? null);
const nextFrame = (page: Page) => page.evaluate(() => new Promise<void>((r) => { requestAnimationFrame(() => r()); }));

/**
 * A post is read first: its burst fires once the post is framed and its burst point is in the clear view for 300 ms, and a post that has never
 * been read has no flakes to shake.
 */
const read = new WeakSet<Page>();
async function readPost(page: Page): Promise<void> {
  if (read.has(page)) return;
  read.add(page);
  await frameArea(page.locator('.kb-act-main', { has: page.locator(HOST) }).first());
  await expect.poll(() => page.evaluate(() => window.__kbShineDraws?.(0) ?? -1)).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
}

/**
 * The bench's flick: a hand jostling the page at the top, `JOSTLES` times. Each jostle is a frame scrolled down at `JOSTLE` px a second,
 * just past the shake threshold (SHAKE_SPEED, 2,200), then back up at a sixth of that pace, under the threshold, so it shakes nothing
 * back and the page ends where it began.
 *
 * Why this and not a long fling: a flake is thrown at 0.55 of the scroll's speed against the page's way and one that flies off the screen
 * is culled (the owner's decision), and the page's own ground is only the 121 px gutters, the thin gaps between posts and the band above
 * the first post (document y 120 to 243 at 1440 by 1120). A 6,000 px/s fling throws its flakes 280 to 660 px and carries the page 1,000 px
 * from under them, so it almost never lands one on the page (measured: none in eight flings, in CI and here). A jostle sheds from the first
 * post while it is near the top of the view and moves the page so little that the band above it is still in view where the flakes
 * come down: some come back to rest on the post's cell, some on the band.
 *
 * The engine reads a scroll's speed from the page's own clock: the distance between two scroll events over the time between them. So
 * the down frame scrolls `JOSTLE` times the time the frame really took, never 50 ms at most: with that cap a frame of 65 ms or more on a
 * busy CI shard read under SHAKE_SPEED and shook nothing (#520). A scroll made in one frame is heard in the next, so the speed read is
 * `JOSTLE` only where the two frames are alike; on uneven frames a jostle can read slow and shed nothing, and `flingUntilLanded` flicks
 * again rather than count on one. A frame past 80 ms scrolls 80 ms' worth, so the band above the first post stays in view (the engine
 * hears no shake across a gap of 100 ms anyway). The way back goes at a sixth of the pace by the same clock, at most 50 ms' worth a
 * frame, so it reads under SHAKE_SPEED however the frames fall (the cap's 23 px, heard across a 60 Hz frame, reads 1,400 px a second),
 * until the page is where it began.
 *
 * Thirty jostles, not ten: the cell the flakes can come down on is the 30 px date bar, so whether one does is chance, and ten shed too few. Under ten local workers 23 of 40
 * first flicks of ten jostles left none on it, and at that rate eight in a row come about once in a hundred runs (#640, #2166, #2219).
 */
const JOSTLE = 2800, JOSTLES = 30;
async function flick(page: Page): Promise<void> {
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await page.waitForTimeout(300);
  await page.evaluate(async ({ v, n }) => {
    let last = performance.now(), jostles = 0, back = 0;
    await new Promise<void>((done) => {
      const step = (now: number) => {
        const dt = (now - last) / 1000; last = now;
        if (back > 0) {
          const up = Math.min(back, (v / 6) * Math.min(0.05, dt));
          window.scrollBy(0, -up); back -= up;
        } else if (jostles++ < n) {
          const before = window.scrollY;
          window.scrollBy(0, v * Math.min(0.08, dt));
          back = window.scrollY - before;
        } else { done(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }, { v: JOSTLE, n: JOSTLES });
}

/** The old bench's fling, a long one: 6,000 px a second coasting with exp(-2.6 dt). Used where nothing should land, to be sure it could have. */
async function fling(page: Page): Promise<void> {
  await readPost(page);
  await page.evaluate(() => { window.scrollTo(0, 0); });
  await page.waitForTimeout(300);
  await page.evaluate(async () => {
    let v = 6000, last = performance.now();
    await new Promise<void>((done) => {
      const step = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        window.scrollBy(0, v * dt);
        v *= Math.exp(-2.6 * dt);
        if (v < 30) done(); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
}

/**
 * Glitter that lands is the flake's own: some on a post's cell and some on the page's ground. So flicks go on, each given the plan's 3 s
 * to land, until glitter lies on a post cell and on the page, at most `FLINGS` of them. The first does it in nearly every run; on a
 * busy shard's uneven frames a flick can shed little (see `flick`), so a few more are allowed before it fails.
 */
const FLINGS = 8;
async function flingUntilLanded(page: Page): Promise<void> {
  await readPost(page);
  const both = async () => { const l = await landed(page); return l!.cell > 0 && l!.page > 0; };
  for (let i = 0; i < FLINGS; i++) {
    await flick(page);
    const end = Date.now() + 3000;
    while (Date.now() < end) { if (await both()) return; await page.waitForTimeout(100); }
  }
  expect(await both(), `glitter on a post cell and on the page after ${FLINGS} flicks: ${JSON.stringify(await landed(page))}`).toBe(true);
}

async function seeded(page: Page, name: string, width = 1440): Promise<void> {
  /* The story's own size (the Glitter story is opened at 1440 by 1120): the band of page above the first post is as tall as the
   * flick needs, and a short view shakes only a few flakes off it. */
  await page.setViewportSize({ width, height: 1120 });
  await page.goto(STORY(name));
  await effectsLoaded(page, HOST);
  await expect.poll(() => page.evaluate(() => window.__kbLanding !== undefined)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** The pixels of a clip of the page's screenshot, as a string, to compare two shots. */
const shot = async (page: Page, x: number, y: number): Promise<string> =>
  (await page.screenshot({ clip: { x: Math.max(0, x - 6), y: Math.max(0, y - 6), width: 12, height: 12 } })).toString('base64');

/**
 * Up to `n` points of a tile's landed flakes in view, the strongest first and 14 px apart: all of them, or with `open` only those where the surface's own ground is what a reader sees, nothing of the page's
 * content over it. A tile lies over its surface's ground and under its content, so a flake that came to rest under the date, a cue's words, a mark or the HUD is hidden as it should be, and a sample of only such flakes said the
 * tile did not show (#645, #2161). On a cell, the browser must find the cell itself at the point; on the page, the element it finds must have no words of its own there, and be in no picture or control and in nothing fixed.
 */
const flakePoints = (tile: Locator, n: number, open: boolean): Promise<{ x: number; y: number }[]> => tile.evaluate((t: HTMLCanvasElement, [most, only]: readonly [number, boolean]) => {
  const r = t.getBoundingClientRect();
  if (!t.width || !t.height) return [];
  const bare = (x: number, y: number): boolean => {
    const el = document.elementFromPoint(x, y);
    if (!el) return false;
    if (t.dataset.kbLanding === 'cell') return el === t.parentElement;
    if (el.closest('img, svg, canvas, button, a, input, textarea')) return false;
    for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return false;
    return [...el.childNodes].every((c) => {
      if (c.nodeType !== Node.TEXT_NODE) return true;
      const words = document.createRange();
      words.selectNodeContents(c);
      return [...words.getClientRects()].every((b) => x < b.left - 6 || x > b.right + 6 || y < b.top - 6 || y > b.bottom + 6);
    });
  };
  const { data } = t.getContext('2d')!.getImageData(0, 0, t.width, t.height);
  const painted: { p: number; a: number }[] = [];
  for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) painted.push({ p: i >> 2, a: data[i]! });
  painted.sort((u, v) => v.a - u.a);
  const out: { x: number; y: number }[] = [];
  for (const { p } of painted) {
    const x = r.left + ((p % t.width) / t.width) * r.width, y = r.top + (Math.floor(p / t.width) / t.height) * r.height;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
    if (out.every((o) => Math.hypot(o.x - x, o.y - y) > 14) && (!only || bare(x, y))) out.push({ x, y });
    if (out.length >= most) break;
  }
  return out;
}, [n, open] as const);
const barePoints = (tile: Locator, n: number) => flakePoints(tile, n, true);

/** Flicks on, at most `FLINGS` times, until each of these kinds has a flake at rest where nothing is over it (`barePoints`), so a sample taken next has one to read. */
async function flingUntilBare(page: Page, kinds: readonly ('cell' | 'page')[]): Promise<void> {
  const short = async () => {
    const without: string[] = [];
    for (const kind of kinds) {
      let found = 0;
      for (const tile of await page.locator(`canvas[data-kb-landing="${kind}"]`).all()) found += (await barePoints(tile, 1)).length;
      if (!found) without.push(kind);
    }
    return without;
  };
  for (let i = 0; i < FLINGS; i++) {
    await flick(page);
    await page.waitForTimeout(3000);
    if ((await short()).length === 0) return;
  }
  expect(await short(), `the kinds with no landed flake in the open after ${FLINGS} more flicks`).toEqual([]);
}

test.setTimeout(120_000);
test('a fling shakes glitter onto a post and the page, and nothing stays in the air', async ({ page }) => {
  await seeded(page, 'light');
  await flingUntilLanded(page);
  await page.waitForTimeout(5000);
  expect(await page.evaluate(() => window.__kbLanding!.tiles().cell > 0 && window.__kbLanding!.tiles().page > 0)).toBe(true);
  /* A flake over what is neither a glitter cell nor the page's ground (a postbit, another post) keeps falling at its settled speed, about
   * 70 px a second, until it is over ground or leaves the screen (shake design, section 4): up to 16 s down a view 1,120 px tall. */
  await expect(page.locator('canvas[data-kb-shine="cling"]')).toHaveCount(0, { timeout: 20_000 });
});

test('leaving the thread sweeps what landed', async ({ page }) => {
  await seeded(page, 'light');
  await flingUntilLanded(page);

  await page.locator('a[href*="/b/"]').first().click();
  /* Every kind of landed glitter goes: the effect's own, a post cell's and the page's. */
  await expect.poll(async () => { const l = await landed(page); return [l!.effect, l!.cell, l!.page]; }, { timeout: 5000 }).toEqual([0, 0, 0]);
  expect(await page.evaluate(() => window.__kbLanding!.tiles().page)).toBe(0);
});

test('what landed shows, a scroll over it draws no tile, and the ground is not painted over', async ({ page }) => {
  await seeded(page, 'light');
  await flingUntilLanded(page);
  await flingUntilBare(page, ['cell', 'page']);
  /* A tile out of view has no backing store, so each tile is brought into view, read once it has drawn again, and its flakes' points
   * compared with the ground there: the same screen with every tile hidden. The points are flakes with nothing over them (`barePoints`),
   * pooled across the kind's tiles, the strongest of each, until there are `SAMPLES`, and at least one must differ. */
  const SAMPLES = 6;
  const withTiles = new Map<string, Array<{ at: { x: number; y: number; png: string }[]; scroll: number }>>();
  for (const kind of ['cell', 'page']) {
    const tiles = page.locator(`canvas[data-kb-landing="${kind}"]`);
    expect(await tiles.count(), `${kind} tiles`).toBeGreaterThan(0);
    const groups: Array<{ at: { x: number; y: number; png: string }[]; scroll: number }> = [];
    let pooled = 0;
    for (let k = 0; k < await tiles.count() && pooled < SAMPLES; k++) {
      const tile = tiles.nth(k);
      await tile.evaluate((t) => { t.scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(600);
      const points = await barePoints(tile, SAMPLES - pooled);
      if (!points.length) continue;
      const at = [];
      for (const q of points) at.push({ ...q, png: await shot(page, q.x, q.y) });
      groups.push({ at, scroll: await page.evaluate(() => window.scrollY) });
      pooled += points.length;
    }
    expect(pooled, `painted flakes on the ${kind}'s tiles`).toBeGreaterThan(0);
    withTiles.set(kind, groups);
    /* A scroll over landed glitter draws no tile. */
    const draws0 = await page.evaluate(() => window.__kbLanding!.draws());
    await page.evaluate(() => { window.scrollBy(0, 30); });
    await nextFrame(page); await nextFrame(page); await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__kbLanding!.draws()), 'tile draws over a scroll').toBe(draws0);
  }
  /* (The page's CSP takes no injected style sheet; the style property is the CSSOM's.) */
  await page.evaluate(() => { document.querySelectorAll<HTMLElement>('canvas[data-kb-landing]').forEach((c) => { c.style.visibility = 'hidden'; }); });
  for (const [kind, groups] of withTiles) {
    let differ = 0, n = 0;
    for (const g of groups) {
      await page.evaluate((y) => { window.scrollTo(0, y); }, g.scroll);
      await nextFrame(page); await nextFrame(page);
      for (const q of g.at) { n++; if ((await shot(page, q.x, q.y)) !== q.png) differ++; }
    }
    expect(differ, `some of the ${kind}'s ${n} flakes' points, across ${groups.length} tiles, are not the ground's`).toBeGreaterThan(0);
  }
});

/**
 * The window's ground lies under the page's glitter (docs/plans/2026-12-15-board-window-plan.md, Task 3's fix): the frame's ground is a
 * layer at z -1 before the page's tiles, so the tiles show over it and flakes land on it, at the width of a maximized window (1280) and of
 * a windowed one (1920), where the desktop on either side of the frame is not the page's ground and takes none.
 */
for (const width of [1280, 1920]) {
  test(`at ${width} wide, glitter lands on the page, its tile shows over the window's ground, and none lies on the desktop`, async ({ page }) => {
    await seeded(page, 'light', width);
    await flingUntilLanded(page);
    await flingUntilBare(page, ['page']);
    const frame = await page.locator('.kb-frame').first().boundingBox();
    expect(frame, 'the board frame').not.toBeNull();
    const tiles = page.locator('canvas[data-kb-landing="page"]');
    expect(await tiles.count(), 'page tiles').toBeGreaterThan(0);
    const SAMPLES = 6;
    const lying: Array<{ x: number; y: number }> = [];
    const seen: Array<{ x: number; y: number; png: string; scroll: number }> = [];
    for (let k = 0; k < await tiles.count() && seen.length < SAMPLES; k++) {
      const tile = tiles.nth(k);
      await tile.evaluate((t) => { t.scrollIntoView({ block: 'center' }); });
      await page.waitForTimeout(600);
      lying.push(...await flakePoints(tile, SAMPLES, false));
      const points = await barePoints(tile, SAMPLES - seen.length);
      const scroll = await page.evaluate(() => window.scrollY);
      for (const q of points) seen.push({ ...q, png: await shot(page, q.x, q.y), scroll });
    }
    expect(seen.length, 'painted flakes on the page tiles').toBeGreaterThan(0);
    /* No flake lies on the desktop at either side of the frame: up to `SAMPLES` flakes of each tile read, with something over them or not. */
    for (const q of lying) expect(q.x >= frame!.x - 1 && q.x <= frame!.x + frame!.width + 1, `a page flake at x ${q.x}, the frame at ${frame!.x} to ${frame!.x + frame!.width}`).toBe(true);
    /* The tiles show: the same screen with them hidden differs at some flake. */
    await page.evaluate(() => { document.querySelectorAll<HTMLElement>('canvas[data-kb-landing="page"]').forEach((c) => { c.style.visibility = 'hidden'; }); });
    let differ = 0;
    for (const q of seen) {
      await page.evaluate((y) => { window.scrollTo(0, y); }, q.scroll);
      await nextFrame(page); await nextFrame(page);
      if ((await shot(page, q.x, q.y)) !== q.png) differ++;
    }
    expect(differ, `some of ${seen.length} page flakes show over the window's ground`).toBeGreaterThan(0);
  });
}

/**
 * A page is as tall as what it draws, whatever glitter lies on it (#3048). A thread's pages are one screen, so glitter that landed near the
 * foot of a tall page is still kept when the reader moves to a shorter one; its tiles held the document at the tall page's height. The
 * bomb is on page 3, the short one, so a mouse picks glitter up there and carries it (the move is by the keyboard, so the hand stays
 * still) to page 1, where it drops down the page's own gutter, below where page 3 ends.
 */
const heights = (page: Page) => page.evaluate(() => ({
  doc: document.documentElement.scrollHeight,
  drawn: Math.max(innerHeight, Math.round(document.querySelector('.kb-frame')!.getBoundingClientRect().bottom + scrollY)),
}));
async function exact(page: Page, where: string): Promise<number> {
  await expect.poll(async () => { const h = await heights(page); return h.doc - h.drawn; }, { message: `${where}: the document's height past what the page draws` }).toBe(0);
  return (await heights(page)).doc;
}
async function toPage(page: Page, n: number): Promise<void> {
  await page.locator('.kb-pager').getByRole('link', { name: `Page ${n}`, exact: true }).first().press('Enter');
  await expect(page.locator('.kb-pager [aria-current="page"]').first()).toHaveText(String(n));
}
/** Page tiles that take room below `y`, in document px. */
const tilesBelow = (page: Page, y: number) => page.evaluate((from) =>
  [...document.querySelectorAll('canvas[data-kb-landing="page"]')].filter((c) => { const r = c.getBoundingClientRect(); return r.height > 0 && r.bottom + scrollY > from; }).length, y);

for (const [name, width, height] of [['a desktop', 1280, 800], ['a phone', 390, 844]] as const) {
  test(`on ${name}, a shorter page keeps none of a taller page's height, though glitter lies near the taller one's foot`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await page.goto(STORY('light'));
    await effectsLoaded(page, HOST);
    await readPost(page);
    const short = await exact(page, 'page 3, before any glitter');
    const host = page.locator(HOST).first();
    for (let i = 0; i < FLINGS; i++) {
      await frameArea(page.locator('.kb-act-main', { has: page.locator(HOST) }).first());
      const box = (await host.boundingBox())!;
      const y = Math.min(height - 200, Math.max(150, box.y + box.height / 2));
      for (let k = 0; k < 3; k++) {
        await page.mouse.move(box.x + 10, y);
        await page.mouse.move(box.x + box.width - 10, y, { steps: 30 });
      }
      await toPage(page, 1);
      await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight - innerHeight - 300); });
      const gutter = await page.evaluate(() => (document.querySelector('.kb-frame')!.getBoundingClientRect().left + document.querySelector('.kb-page')!.getBoundingClientRect().left) / 2);
      await page.mouse.move(gutter, 150);
      await page.mouse.move(gutter, height - 150, { steps: 15 });
      const end = Date.now() + 1500;
      while (Date.now() < end && (await tilesBelow(page, short)) === 0) await page.waitForTimeout(100);
      if ((await tilesBelow(page, short)) > 0) break;
      await toPage(page, 3);
    }
    expect(await tilesBelow(page, short), 'glitter on page 1, below where page 3 ends').toBeGreaterThan(0);
    expect(await exact(page, 'page 1')).toBeGreaterThan(short + height);

    await toPage(page, 3);
    await exact(page, 'page 3');
    await toPage(page, 2);
    await exact(page, 'page 2');
    /* The glitter is kept while the reader is in the thread: back on its page, it shows. */
    await page.goBack();
    await exact(page, 'page 3, by the browser\'s Back');
    await toPage(page, 1);
    await exact(page, 'page 1 again');
    await expect.poll(() => tilesBelow(page, short)).toBeGreaterThan(0);
    /* And out of the thread, from the tall page to a short board. */
    await page.locator('.kb-frame a[href*="/b/"]:visible').first().press('Enter');
    await expect(page).toHaveURL(/\/b\//u);
    await exact(page, 'the board');
  });
}

test('under reduced motion a fling lands nothing', async ({ page }) => {
  await seeded(page, 'still');
  await fling(page);
  await flick(page);
  await page.waitForTimeout(3000);
  expect(await landed(page)).toEqual({ effect: 0, cell: 0, page: 0 });
});

/**
 * What hangs out of a cell that glitter has landed on (the cell is positioned and isolated, engine/ui/thread/thread.css): the marks
 * strip and its cue still paint above the body, and the things that open from a post (a mark's dialog, the Report
 * dialog; the postbit has no hover card in this codebase, engine/ui/postbit/Postbit.tsx, so there is none to check) are neither clipped nor behind the next post. Every cell of the bombed post carries `data-kb-landed`,
 * which is what the engine sets and all the CSS reads, after glitter has really landed on the thread.
 */
/** Whether the element is what the page shows at points across its box (the box cut to the view), not something under another. */
const onTop = (loc: Locator): Promise<string[]> => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const x0 = Math.max(0, r.left), x1 = Math.min(innerWidth, r.right), y0 = Math.max(0, r.top), y1 = Math.min(innerHeight, r.bottom);
  if (x1 - x0 < 2 || y1 - y0 < 2) return ['is not in view'];
  const bad: string[] = [];
  for (const [fx, fy] of [[0.15, 0.15], [0.85, 0.15], [0.5, 0.5], [0.15, 0.85], [0.85, 0.85]] as const) {
    const x = x0 + (x1 - x0) * fx, y = y0 + (y1 - y0) * fy;
    const hit = document.elementFromPoint(x, y);
    if (!hit || (!el.contains(hit) && !hit.contains(el))) bad.push(`at ${Math.round(x)},${Math.round(y)} the page shows ${hit?.tagName}.${hit?.className}`);
  }
  return bad;
});

test('with glitter landed on its cells, a post\'s marks, cue and dialogs are not covered or clipped', async ({ page }) => {
  await seeded(page, 'light');
  await flingUntilLanded(page);
  const post = page.locator(HOST).first().locator('xpath=ancestor::article[1]');
  await post.evaluate((a) => {
    for (const c of Array.from(a.children)) if (!c.classList.contains('kb-visually-hidden')) c.setAttribute('data-kb-landed', '');
  });
  await post.scrollIntoViewIfNeeded();
  await page.evaluate(() => { window.scrollBy(0, -200); });
  await page.waitForTimeout(300);
  /* (a) The marks strip, and the cue hung under it, over the body. */
  const marks = post.locator('.kb-marks').first();
  expect(await onTop(marks)).toEqual([]);
  const cue = post.locator('.kb-cue').first();
  await expect(cue).toBeVisible();
  expect(await onTop(cue)).toEqual([]);
  /* (b) A mark's dialog, the Report dialog. */
  const opened: Array<[string, () => Promise<unknown>, Locator]> = [
    ['a mark\'s dialog', () => post.locator('.kb-mark').first().click(), page.locator('[role="dialog"]:visible, [popover]:popover-open').first()],
    ['the Report dialog', () => post.getByRole('button', { name: 'Report' }).click(), page.locator('[role="dialog"]:visible, [popover]:popover-open').first()],
  ];
  for (const [what, open, shown] of opened) {
    await open();
    await page.waitForTimeout(400);
    /* A dialog that did not open would be a check passed for nothing. */
    await expect(shown, `${what} opens`).toBeVisible();
    expect(await onTop(shown), `${what} is shown whole, above the next post`).toEqual([]);
    await page.keyboard.press('Escape');
    await page.mouse.move(2, 2);
  }
});

/**
 * A kept post (docs/plans/2026-11-12-glitter-keeps-plan.md, Task 6; the design's section 4): the Kept story's Glitter Bomb wore off
 * three days ago, and #41's character wrote a post four days ago, inside the bomb's week, and one a day ago, after it. #41 itself
 * (October 29) and the posts around it are from before the week. The post written inside shows its glitter settled and never bursts; the
 * posts outside show none; the mark the card puts on a postbit is on the first alone, and its Lens says the bomb ended and that posts written
 * while it was up keep it. A live post's burst is the one thing a kept post never does: its over-canvas (`.dw-glitter-over`) is given a
 * backing store while the burst is in the air, so the Light story is the control that it does, and the kept post's stays 0 by 0.
 */
test('a post written inside a worn-off Glitter Bomb\'s week keeps its glitter settled, with its mark and ended words; the posts outside have none', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1120 });
  const post = (text: string) => page.locator('article', { hasText: text });
  const inside = post('Written in the Glitter Bomb\'s week');
  const after = post('Written after the week');
  const before = page.locator('#post-41');
  /* The settled canvases are drawn in the `ground` band of the host's content area and the burst's in its `air` band (e2e/bands.ts). */
  const canvases = (host: Locator) => host.locator(HOST).evaluate((h) => {
    const area = h.closest('[data-kb-content-area]') ?? h;
    const size = (band: string, c: string) => { const cv = area.querySelector<HTMLCanvasElement>(`:scope > [data-kb-band="${band}"] canvas.${c}`); return cv ? `${cv.width}x${cv.height}` : 'none'; };
    return { under: size('ground', 'dw-glitter-under'), flash: size('ground', 'dw-glitter-flash'), over: size('air', 'dw-glitter-over') };
  });

  await page.goto(STORY('kept'));
  await expect(inside).toHaveCount(1);
  await inside.scrollIntoViewIfNeeded();
  /* Settled: drawn once in view, and its canvases are sized. */
  await expect.poll(() => page.evaluate(() => window.__kbShineDraws?.(0) ?? -1)).toBeGreaterThan(0);
  await expect(inside.locator(HOST)).toHaveCount(1);
  await expect.poll(() => painted(page)).toBeGreaterThan(0);
  expect((await canvases(inside)).under).not.toBe('0x0');
  /* No burst: the burst fires once the post is framed with its point in view for 300 ms; wait past that and a few frames more, then the burst canvas still has no backing store. */
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(250);
    expect((await canvases(inside)).over, 'a kept post bursts').toBe('0x0');
  }
  /* The posts outside the week have no glitter at all, nor does anything else on the page. */
  await expect(after.locator(HOST)).toHaveCount(0);
  await expect(before.locator(HOST)).toHaveCount(0);
  await expect(page.locator(HOST)).toHaveCount(1);

  /* The card's mark is on the post inside and on neither outside; its Lens says the bomb ended and what that means for this post. */
  const markOn = (host: Locator) => host.locator('.kb-mark[data-kb-card="glitter-bomb"]');
  await expect(markOn(inside)).toHaveCount(1);
  await expect(markOn(after)).toHaveCount(0);
  await expect(markOn(before)).toHaveCount(0);
  await markOn(inside).click();
  const lens = page.getByRole('dialog').filter({ hasText: 'Glitter Bomb' }).first();
  await expect(lens).toBeVisible();
  await expect(lens.getByText(/^Ended .*\. Posts written while it was up keep it\.$/u)).toBeVisible();
  await expect(lens.getByText(/^Ends /u)).toHaveCount(0);
  await page.keyboard.press('Escape');

  /* The control: a live bomb on the same post does burst, so the zero above is the keeping and not an over-canvas that never wakes. */
  await page.goto(STORY('light'));
  await effectsLoaded(page, HOST);
  const live = page.locator('article', { has: page.locator(HOST) }).first();
  await frameArea(live.locator('.kb-act-main', { has: page.locator(HOST) }).first());
  /* The burst's air time is short, so the over-canvas is watched every frame from the moment the post is in view. */
  const burst = await live.locator(HOST).evaluate((h) => new Promise<boolean>((done) => {
    /* The burst's canvas is drawn in the `air` band of the host's content area (e2e/bands.ts). */
    const over = (h.closest('[data-kb-content-area]') ?? h).querySelector<HTMLCanvasElement>(':scope > [data-kb-band="air"] canvas.dw-glitter-over')!;
    const end = performance.now() + 6000;
    const tick = () => { if (over.width > 0 && over.height > 0) done(true); else if (performance.now() > end) done(false); else requestAnimationFrame(tick); };
    tick();
  }));
  expect(burst, 'a live post bursts').toBe(true);
});
