import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import { inBand } from './bands.ts';

/**
 * Feelin' Fab's foil as a browser lays it out and draws it (docs/plans/2026-11-06-shine-plan.md, Task 9; the design's sections 1, 3, 5
 * and 6): the canvas (.dw-fab-foil) lies under the words, fills the post's body and takes no pointer, a post scrolled out of view draws no frames, reduced
 * motion draws once, and a switch of the board redraws with the other board's band. The computed styles and the element at a point are
 * read from a real page, so a rule that never wins the cascade is red where a regex over fab.css is green. The poisons plant each
 * defect with a style tag and name it: the check reports a list of problems, [] when the page is right, and each poison test expects
 * its own problem in that list (CSP is bypassed for the plant, as e2e/glass-text.spec.ts does; e2e/csp.spec.ts holds the policy).
 *
 * Draws are counted through the loop's probe, which the story page hands over as `window.__kbShineDraws(n)`
 * (instances/divided-world/ui/feelin-fab/Fab.board.stories.tsx): the application exposes nothing.
 *
 * The foil is drawn in a worker, on a canvas whose control the page handed over (engine/ui/shine/foilClient.ts): the page can no longer
 * call getContext on it, so its pixels and size are read from the worker through the story's `window.__kbFabPixels(n)`. That probe
 * reads the worker's own canvas, which cannot show that the worker's frames reach the screen, so one test takes a screenshot of the
 * canvas's box (with the rest of the post's body hidden by a planted style) and compares it with the same box with the canvas hidden; a poison test
 * hides the canvas and expects the measure to read nothing.
 */
test.use({ bypassCSP: true });

const STORY = (name: string) => `/?fixture=boards&story=boards-10-feelin-fab--${name}`;
const FAB = '[data-kb-fab]';

const draws = (page: Page, nth = 0): Promise<number> => page.evaluate((n) => window.__kbShineDraws?.(n) ?? -1, nth);
/** Waits for a number of animation frames in the page, so a loop that was going to draw has had the chance. */
const frames = (page: Page, n: number): Promise<void> =>
  page.evaluate((count) => new Promise<void>((done) => { let left = count; const tick = () => (--left <= 0 ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), n);

/**
 * Waits until the first post's layout is stable: fonts loaded, and its box unchanged across two frames. A late re-layout (a font,
 * a scrollbar) sets the effect up again and adds a draw, so an exact count is taken only after this.
 */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => new Promise<void>((done) => {
    const el = document.querySelector('[data-kb-fab]')!;
    const read = () => { const r = el.getBoundingClientRect(); return `${r.width}x${r.height}`; };
    let prev = read(), same = 0;
    const tick = () => { const now = read(); same = now === prev ? same + 1 : 0; prev = now; if (same >= 2) done(); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }));
}

/**
 * Opens a story, waits for its first Feelin' Fab and for every post's effects to have landed, and (in view) for its first draw. A cold story on a busy
 * machine takes more than the default 5 s to load its thread and seed its plays (#1523: under load the page was still on its splash at 5 s in 5 of 30
 * runs), so the first post is given the time e2e/hot-box.spec.ts gives its own. The posts' effects load on first use, and a post holding two (the Glam
 * stories' #41 is splatted too, and its foil is drawn inside the Whoops! frame) gets its foil later than a post holding one: until each has landed its
 * content area says `data-kb-settling` (engine/ui/cards/Effects.tsx, `Loading`), so the wait is on that (e2e/settled.ts), not on the first mark alone,
 * after which a slow runner read #41 bare (#1486). Settling also lets the haze bake, which on a runner whose GL is the CPU's slows every frame until it
 * is done (as e2e/shine.spec.ts waits for it). A foil loops for as long as it is up, so loops are not waited on.
 */
async function open(page: Page, name: string, inView = true) {
  await page.goto(STORY(name));
  await expect(page.locator(FAB).first()).toBeAttached({ timeout: 20_000 });
  await settled(page, { loops: true });
  if (inView) {
    await page.locator(FAB).first().scrollIntoViewIfNeeded();
    await expect.poll(() => draws(page)).toBeGreaterThan(0);
  }
}
const plant = (page: Page, css: string) => page.addStyleTag({ content: css });
/* Everything the post's body holds but the foil, hidden: the foil paints the whole body, its reactions and signature too, so only it may differ. */
const HIDE_BODY = '.kb-act-main * { visibility: hidden !important } .dw-fab-foil { visibility: visible !important }';
const setMode = (page: Page, mode: 'light' | 'dark') => page.evaluate((m) => document.documentElement.setAttribute('data-kb-mode', m), mode);

/** The problems with how the canvas lies under the words; none when it is right. */
const layoutProblems = (page: Page, post: number): Promise<string[]> =>
  page.locator(FAB).nth(post).evaluate((host) => {
    const out: string[] = [];
    /* The canvas is drawn in the `ground` band of the content area the host stands in (engine/ui/cards/effect-bands.ts, e2e/bands.ts), not in the host. */
    const area = host.closest<HTMLElement>('[data-kb-content-area]');
    const layer = area?.querySelector<HTMLElement>(':scope > [data-kb-band="ground"]') ?? null;
    const canvas = layer?.querySelector<HTMLCanvasElement>('canvas.dw-fab-foil') ?? null;
    const words = host.querySelector<HTMLElement>(':scope > .dw-fab-words');
    if (!layer || !canvas || !words) return ['the post has no canvas or no words'];
    const c = getComputedStyle(canvas), w = getComputedStyle(words);
    if (canvas.getAttribute('aria-hidden') !== 'true') out.push('canvas is not hidden from assistive tech');
    if (c.position !== 'absolute') out.push(`canvas is ${c.position}, not absolute`);
    if (c.pointerEvents !== 'none') out.push(`canvas takes the pointer (pointer-events ${c.pointerEvents})`);
    /* The canvas's place against the words is its band layer's in the area (each slot isolates, so nothing inside one reaches past it); the words stand at the area's level while the host paints the body. */
    const l = getComputedStyle(layer);
    const zc = Number(l.zIndex), zw = Number(w.zIndex);
    if (!(zc < zw)) out.push(`canvas is not under the words (z-index ${l.zIndex} against ${w.zIndex})`);
    /* In the thread the foil fills the post's body (`.kb-act-main`, its padding box, bar to bar), not only the words' own box. */
    const cell = host.closest<HTMLElement>('.kb-act-main');
    if (!cell) return ['the post has no body'];
    const r = canvas.getBoundingClientRect(), b = cell.getBoundingClientRect();
    const body = { left: b.left + cell.clientLeft, top: b.top + cell.clientTop, width: cell.clientWidth, height: cell.clientHeight };
    if ([r.left - body.left, r.top - body.top, r.width - body.width, r.height - body.height].some((d) => Math.abs(d) > 1)) {
      out.push(`canvas is ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}, the body is ${body.width}x${body.height} at ${Math.round(body.left)},${Math.round(body.top)}`);
    }
    /* Where the words sit, whatever answers a pointer must not be the canvas (a canvas with no pointer is skipped by the browser). */
    const wr = words.getBoundingClientRect();
    const over = document.elementFromPoint(wr.left + wr.width / 2, wr.top + Math.min(8, wr.height / 2));
    if (over === canvas) out.push('the canvas lies over the words');
    return out;
  });

/** The mean relative luminance of a sample of the canvas's pixels, and how many of them are painted at all (read from the worker that holds them). */
const paint = (page: Page, post: number): Promise<{ lum: number; painted: number; w: number; h: number }> =>
  page.evaluate(async (nth) => {
    const size = await window.__kbFabSize!(nth);
    if (!size) throw new Error('there is no foil canvas to read');
    /* A canvas that holds nothing (0 by 0) has no pixels to read: it reports its size and nothing painted. */
    if (size.w === 0 || size.h === 0) return { lum: 0, painted: 0, w: size.w, h: size.h };
    const px = await window.__kbFabPixels!(nth);
    if (!px) throw new Error('the foil canvas holds no pixels');
    const { data } = px;
    const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    let sum = 0, n = 0, painted = 0;
    for (let i = 0; i < data.length; i += 4 * 97) {
      n++;
      if (data[i + 3]! > 0) painted++;
      sum += 0.2126 * lin(data[i]!) + 0.7152 * lin(data[i + 1]!) + 0.0722 * lin(data[i + 2]!);
    }
    return { lum: sum / n, painted: painted / n, w: size.w, h: size.h };
  }, post);

/**
 * The share of the canvas's box on screen that the canvas itself paints: a screenshot of the box's left half (the first tip's card
 * stands over the right of it) as it is, against one with the canvas hidden (the post's own ground), counting the pixels that differ
 * by more than a visible step. Run with the rest of the body hidden (`HIDE_BODY`), so only the canvas can account for the difference.
 */
async function onScreen(page: Page, post: number, thresh = 24): Promise<number> {
  const cv = inBand(page.locator(FAB).nth(post), 'ground', 'canvas.dw-fab-foil');
  const box = (await cv.boundingBox())!;
  /* The HUD is fixed over the foot of the window, so a post body taller than what is left above it would put HUD in the shot: the shot stops at the HUD's top. */
  const floor = await page.evaluate(() => Math.min(window.innerHeight, document.querySelector('.kb-hud')?.getBoundingClientRect().top ?? Infinity));
  const clip = { x: box.x, y: Math.max(0, box.y), width: Math.floor(box.width / 2), height: Math.floor(Math.min(box.height, floor - Math.max(0, box.y))) };
  const shown = (await page.screenshot({ clip })).toString('base64');
  const style = await page.addStyleTag({ content: '.dw-fab-foil { visibility: hidden !important }' });
  const ground = (await page.screenshot({ clip })).toString('base64');
  await style.evaluate((el) => (el as Element).remove());
  return page.evaluate(async ([a, b, THRESH]) => {
    const read = async (b64: string) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, bmp.width, bmp.height);
    };
    const x = await read(a as string), y = await read(b as string);
    if (x.width !== y.width || x.height !== y.height) throw new Error('the two screenshots differ in size');
    let differ = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      const d = Math.abs(x.data[i]! - y.data[i]!) + Math.abs(x.data[i + 1]! - y.data[i + 1]!) + Math.abs(x.data[i + 2]! - y.data[i + 2]!);
      if (d > THRESH) differ++;
    }
    return differ / (x.width * x.height);
  }, [shown, ground, thresh] as const);
}

test.describe('the foil in a real page', () => {
  test('the canvas lies under the words, fills the post\'s body and takes no pointer', async ({ page }) => {
    await open(page, 'two-light');
    expect(await layoutProblems(page, 0)).toEqual([]);
  });

  test('the canvas is painted, at the post body\'s size times the device\'s density, scaled to cost what the words did', async ({ page }) => {
    await open(page, 'three-light');
    const { painted } = await paint(page, 0);
    await settle(page);
    const size = await page.evaluate(() => {
      const host = document.querySelector('[data-kb-fab]')!;
      const cell = host.closest<HTMLElement>('.kb-act-main')!;
      /* The body is drawn at the share of the density that costs what the words' box did, no less than half (engine/ui/cards/body.ts `paintScale`). */
      const own = host.getBoundingClientRect(), body = cell.clientWidth * cell.clientHeight;
      const scale = Math.min(1, Math.max(0.5, Math.sqrt((own.width * own.height) / body)));
      const d = Math.min(2, window.devicePixelRatio || 1) * scale;
      return { w: Math.round(cell.clientWidth * d), h: Math.round(cell.clientHeight * d) };
    });
    const now = await paint(page, 0);
    expect(now.w).toBe(size.w);
    expect(now.h).toBe(size.h);
    expect(painted).toBeGreaterThan(0.99);
  });

  test('a post in view keeps drawing while shimmer runs', async ({ page }) => {
    await open(page, 'one-light');
    const before = await draws(page);
    await expect.poll(() => draws(page)).toBeGreaterThan(before + 3);
  });

  test('a post scrolled out of view draws no frames, and draws again when it returns', async ({ page }) => {
    await open(page, 'twenty-light');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => { const a = await draws(page); await frames(page, 6); return (await draws(page)) - a; }).toBe(0);
    const away = await draws(page);
    await page.mouse.move(300, 300);
    await frames(page, 20);
    expect(await draws(page)).toBe(away);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => draws(page)).toBeGreaterThan(away);
  });

  test('reduced motion draws once, and neither the pointer nor time draws it again', async ({ page }) => {
    await page.addInitScript(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
    await open(page, 'one-still');
    await settle(page);
    await frames(page, 4);
    const base = await draws(page);
    expect(base).toBeGreaterThanOrEqual(1);
    await page.mouse.move(200, 200);
    await page.mouse.move(500, 400);
    await frames(page, 30);
    expect(await draws(page)).toBe(base);
    expect((await paint(page, 0)).painted).toBeGreaterThan(0.99);
  });

  test('switching the board redraws with the other board\'s band, even when the foil is held', async ({ page }) => {
    await page.addInitScript(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
    await open(page, 'two-still');
    await settle(page);
    await frames(page, 10);
    const light = await paint(page, 0);
    expect(light.lum).toBeGreaterThan(0.59);
    const before = await draws(page);
    await setMode(page, 'dark');
    await expect.poll(() => draws(page)).toBe(before + 1);
    const dark = await paint(page, 0);
    expect(dark.lum).toBeLessThan(0.05);
    await setMode(page, 'light');
    await expect.poll(() => draws(page)).toBe(before + 2);
    expect((await paint(page, 0)).lum).toBeGreaterThan(0.59);
  });
});

test.describe('the worker\'s frames reach the screen', () => {
  test('with the rest of the body hidden, the canvas\'s box on screen is painted by the canvas, not the post\'s ground', async ({ page }) => {
    await open(page, 'three-light');
    await settle(page);
    /* On the page's own fallback the screenshot would pass too: the canvas must be the worker's. */
    expect(await page.evaluate(() => window.__kbFabAdopted!(0)), 'the canvas was handed to the foil worker').toBe(true);
    await plant(page, HIDE_BODY);
    await frames(page, 4);
    expect(await onScreen(page, 0)).toBeGreaterThan(0.95);
  });
});

/**
 * Feelin' Glam in a real page (docs/plans/2026-11-11-card-notes-part-2-plan.md, Task 10): the Glam lends one more level to the posts it reaches, so a
 * post is lit (a foil canvas mounted) exactly where it has a level. Live, post 41 holds the Glam alone (level 1) and post 42 two Fabs and the Glam (level 3);
 * after its week, post 47 was written in it and keeps its level, and 48 and the rest are bare.
 */
const lit = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('article[data-kb-seq]')).map((a) => ({
  seq: Number((a as HTMLElement).dataset.kbSeq),
  canvases: a.querySelectorAll('canvas.dw-fab-foil').length,
  level: a.querySelector('[data-kb-fab]')?.getAttribute('data-kb-level') ?? null,
})));

for (const mode of ['light', 'dark'] as const) {
  test.describe(`Feelin' Glam on the ${mode} board`, () => {
    test('live: every post of the thread has one foil canvas, post 41 at level 1 (the Glam alone) and 42 at level 3 (two Fabs and the Glam)', async ({ page }) => {
      await open(page, `glam-live-${mode}`);
      const posts = await lit(page);
      const by = (n: number) => posts.find((p) => p.seq === n)!;
      expect(by(41)).toMatchObject({ canvases: 1, level: '1' });
      expect(by(42)).toMatchObject({ canvases: 1, level: '3' });
      /* The Glam reaches the whole thread: each other post holds the Glam's one level, and none is left without a canvas. */
      expect(posts.length).toBeGreaterThan(2);
      expect(posts.filter((p) => p.canvases !== 1)).toEqual([]);
      expect(posts.filter((p) => p.seq !== 42 && p.level !== '1')).toEqual([]);
      expect(await page.locator('canvas.dw-fab-foil').count()).toBe(posts.length);
    });

    test('over: the post written in its week (47) has one foil canvas, 48 and the others none', async ({ page }) => {
      await open(page, `glam-over-${mode}`);
      const posts = await lit(page);
      const by = (n: number) => posts.find((p) => p.seq === n)!;
      expect(by(47)).toMatchObject({ canvases: 1 });
      expect(by(48)).toMatchObject({ canvases: 0, level: null });
      expect(posts.filter((p) => p.seq !== 47 && p.canvases > 0)).toEqual([]);
      expect(await page.locator('canvas.dw-fab-foil').count()).toBe(1);
    });
  });
}

test.describe('Feelin\' Glam under reduced motion', () => {
  test('the foil of each lit post is drawn once and then held still, on the live Glam', async ({ page }) => {
    await open(page, 'glam-live-light');
    /* Both lit posts are to be in the window, since the foil is drawn only while its post is: the second one stands 35px below the window's foot, where the browser toolbar's 30px put it (design 2026-12-06-browser-toolbar-design, section 8), so it is scrolled to by the least that shows it (the first stays in view). */
    await page.locator(FAB).nth(1).scrollIntoViewIfNeeded();
    await expect.poll(() => draws(page, 1)).toBeGreaterThan(0);
    /* The story sets full motion itself, so reduced motion is asked for on the page once it is up, as a player's setting does. */
    await page.evaluate(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
    await settle(page);
    await frames(page, 4);
    const base = [await draws(page, 0), await draws(page, 1)];
    expect(base[0]).toBeGreaterThanOrEqual(1);
    expect(base[1]).toBeGreaterThanOrEqual(1);
    await page.mouse.move(200, 200);
    await page.mouse.move(500, 400);
    await frames(page, 30);
    expect([await draws(page, 0), await draws(page, 1)]).toEqual(base);
  });
});

/*
 * The poisons: each defect the checks above exist to catch, planted by a style tag in a real page, and named by the check.
 * Each red run, with the check expecting no problem, is recorded in the PR that added this spec.
 */
/* The canvas lies in a slot that isolates (engine/ui/cards/effect-bands.ts), so a z-index on the canvas itself orders it only inside its slot and cannot raise
   it over the words: the defect a raise plants is on the band layer that holds it, which is what sets its place in the area. */
const RAISE = '[data-kb-band]:has(> [data-kb-band-slot] > canvas.dw-fab-foil) { z-index: 5 !important }';

test.describe('the poisons, planted in a real page', () => {
  test('a canvas raised over the words is named', async ({ page }) => {
    await open(page, 'two-light');
    await plant(page, RAISE);
    expect(await layoutProblems(page, 0)).toContain('canvas is not under the words (z-index 5 against 0)');
  });

  test('a canvas that takes the pointer is named', async ({ page }) => {
    await open(page, 'two-light');
    await plant(page, '.dw-fab-foil { pointer-events: auto !important }');
    expect(await layoutProblems(page, 0)).toContain('canvas takes the pointer (pointer-events auto)');
  });

  test('a canvas that is raised and takes the pointer together is named by the element at the words\' point', async ({ page }) => {
    await open(page, 'two-light');
    await plant(page, `.dw-fab-foil { pointer-events: auto !important } ${RAISE}`);
    expect(await layoutProblems(page, 0)).toContain('the canvas lies over the words');
  });

  test('a canvas that is not shown leaves the box the post\'s ground, and the on-screen check reads nothing', async ({ page }) => {
    await open(page, 'three-light');
    await settle(page);
    await plant(page, HIDE_BODY);
    await plant(page, '.dw-fab-foil { opacity: 0 !important }');
    await frames(page, 4);
    expect(await onScreen(page, 0)).toBeLessThan(0.01);
  });
});
