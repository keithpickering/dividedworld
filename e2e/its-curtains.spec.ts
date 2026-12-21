import { expect, test, devices, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * It's Curtains in a browser (docs/plans/2026-11-23-its-curtains-plan.md, Task 8). The curtain's own parts are Vitest's (instances/divided-world/ui/its-curtains/*.test.tsx);
 * what is here is what only a browser decides: what is under the curtain and what a Tab reaches, the real caption bar, a real mouse, a touch swipe against a tap, and the
 * order of the bar, the curtain and the post. The cases run in the app, with a post seeded through `__kbFake` (the e2e build's hook), because the story route has no caption
 * bar. The ORIGIN box case is in e2e/origin-effects.spec.ts.
 *
 * The owner's tuning (its-curtains/tuning.ts): the halves open in 500 ms, the confetti is thrown 40% of the way through the open on ONE window-sized fixed canvas, the drumroll
 * caption comes with a mouse that really moves over the curtain, and on a touch screen while the curtain crosses the reader's line.
 *
 * The post is Mrs. Hooligan's, the curtains Spritey's (the demo world's two characters). Captions are the words of the sound slots (instances/divided-world/ui/sounds.ts):
 * "Drumroll" while the loop plays, "Ta-da!" when the tada plays.
 */
test.use({ bypassCSP: true });

const MAIN = { width: 1280, height: 800 } as const;
type Fabric = 'red' | 'royal-blue' | 'gold';

/** The curtain's own button: the face a reader presses. */
const curtain = (page: Page) => page.locator('.kb-row-cover .dw-curtain-button');
const words = (page: Page) => page.locator('.kb-act-main', { hasText: 'THE-WORDS-UNDER-THE-CURTAIN' });
const NAME = 'Mrs. Hooligan';
/** The curtain's pictures (instances/divided-world/ui/its-curtains/art), as the build names them: the name, a hash, `.webp`. */
const ART = /\/(drape|swag|tassel)[^/]*\.webp(\?|$)/u;
/** A held caption (a loop's) is on the visible stack, not in the live region, which only announces what is said once. */
const held = (page: Page) => page.locator('.kb-captions-text').first();
const region = (page: Page) => page.getByRole('status', { name: 'Sound captions' });

interface Opts { readonly fabrics?: readonly Fabric[]; readonly fold?: boolean; readonly padding?: number; readonly size?: { width: number; height: number } }

/**
 * Seeds a thread with a post by Mrs. Hooligan under the given curtains (outermost last in `fabrics`, as layers go up), and `padding` filler posts above and below it,
 * then opens the thread. Returns once the curtain is drawn.
 */
async function openInApp(page: Page, o: Opts = {}) {
  const fabrics = o.fabrics ?? ['red'];
  if (o.size) await page.setViewportSize(o.size);
  else if (!page.viewportSize()) await page.setViewportSize(MAIN);
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(({ fabrics: fs, fold, padding }) => {
    const w = globalThis as E2eWindow;
    const { characters } = w.__kbDemo;
    const made = w.__kbFake.seed.thread('general', characters.spritey, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best. Number one is Double Dash.');
    const filler = (n: number) => Array.from({ length: n }, (_, i) => w.__kbFake.seed.post(made.thread, characters.spritey, `Filler post ${i + 1}: ${'ordinary words '.repeat(40)}`));
    filler(padding);
    const post = w.__kbFake.seed.post(made.thread, characters.hooligan, 'THE-WORDS-UNDER-THE-CURTAIN. I would like to formally announce that Double Dash is the greatest game ever made.\n\nA second paragraph, so the row has some height to hang its pleats from.');
    filler(padding);
    fs.forEach((fabric, i) => w.__kbFake.seed.card(characters.spritey, post, 'its-curtains', { layer: i + 1, live: true, config: { fabric }, message: `A ${fabric} curtain` }));
    if (fold) w.__kbFake.seed.card(characters.spritey, post, 'below-the-fold', { layer: fs.length + 1, live: true, config: {}, message: 'Below the fold' });
    return made.thread;
  }, { fabrics, fold: o.fold === true, padding: o.padding ?? 0 });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(o.fold ? row(page).locator('.kb-fold-bar') : curtain(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
  if (!o.fold) await curtain(page).evaluate((el) => el.closest('.kb-row-cover')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
}

/** The post's article: the one holding the words. */
function row(page: Page) { return rowOf(page); }
const rowOf = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: 'THE-WORDS-UNDER-THE-CURTAIN' }) }).last();

const confettiCanvas = (page: Page) => page.evaluate(() => [...document.querySelectorAll('canvas')].filter((c) => { const s = getComputedStyle(c); return s.position === 'fixed' && s.pointerEvents === 'none'; }).length);

/** What is on top at a point of the row's middle: the curtain's button, or something of the post. */
const topAtMiddle = async (page: Page) => {
  await curtain(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const r = (await row(page).locator('.kb-act-grid').first().boundingBox())!;
  return page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x!, y!);
    return { curtain: el?.closest('.dw-curtain-button') !== null, what: el ? el.tagName + '.' + el.className : null, inPost: el?.closest('.kb-act-grid') !== null && el?.closest('.kb-row-cover') === null };
  }, [r.x + r.width / 2, r.y + r.height / 2] as const);
};

/** Resolves once scrollY has held still over several frames: a wait on a condition, where a fixed sleep guessed. */
const scrollSettled = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  let last = window.scrollY; let still = 0;
  const tick = () => { if (window.scrollY === last) still++; else { still = 0; last = window.scrollY; } if (still >= 4) resolve(); else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}));

const opened = async (page: Page) => {
  await expect(page.locator('.kb-row-cover')).toHaveCount(0, { timeout: 5000 });
  await expect(words(page).first()).toBeVisible();
};

test('with a mouse: the row is hidden under the curtain and Tab never reaches it, the mouse starts the drumroll, a click opens, and Encore shuts it again', async ({ page }) => {
  await openInApp(page);
  /* Hidden: the curtain's button is what a pointer finds over the whole row, postbit included, and the row's grid is inert. */
  const r = (await row(page).locator('.kb-act-grid').first().boundingBox())!;
  const c0 = (await curtain(page).boundingBox())!;
  expect(c0.y, 'the curtain starts at the top of the row').toBeLessThanOrEqual(r.y + 1);
  expect(c0.y + c0.height, 'and ends at its bottom').toBeGreaterThanOrEqual(r.y + r.height - 1);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  const postbit = row(page).locator('.kb-postbit').first();
  const pb = (await postbit.boundingBox())!;
  const over = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.dw-curtain-button') !== null, [pb.x + pb.width / 2, pb.y + pb.height / 2] as const);
  expect(over, 'the postbit is under the curtain too').toBe(true);
  expect(await row(page).locator('.kb-act-grid').evaluate((el) => [...el.children].filter((k) => !k.classList.contains('kb-row-cover')).every((k) => k.hasAttribute('inert'))), 'everything of the post\'s grid is inert').toBe(true);
  /* Tab: go through the whole page. Nothing inside the post's grid is ever focused, and the curtain's button is. */
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = new Set<string>();
  let inGrid = false;
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      return { grid: a?.closest('.kb-act-grid') !== null && a?.closest('.kb-row-cover') === null && a?.closest('.kb-act-grid')?.textContent?.includes('THE-WORDS-UNDER-THE-CURTAIN') === true, curtain: a?.classList.contains('dw-curtain-button') === true };
    });
    if (at.grid) inGrid = true;
    if (at.curtain) seen.add('curtain');
  }
  expect(inGrid, 'a Tab reached something inside the covered post').toBe(false);
  expect(seen.has('curtain'), 'a Tab reached the curtain\'s button').toBe(true);
  /* A mouse that really moves over the curtain: the drumroll's caption. */
  await curtain(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const c = (await curtain(page).boundingBox())!;
  await page.mouse.move(c.x - 40, c.y + c.height / 2);
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 8 });
  await page.mouse.move(c.x + c.width / 2 + 20, c.y + c.height / 2 + 6, { steps: 4 });
  await expect(held(page)).toHaveText(/drumroll/iu, { timeout: 4000 });
  /* A click opens it: the ta-da, then the post's name and words, visible and pressable. */
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  await expect(region(page)).toHaveText(/ta-da/iu, { timeout: 4000 });
  await opened(page);
  await expect(row(page).locator('.kb-postbit').first()).toContainText(NAME);
  expect(await row(page).locator('.kb-act-grid').evaluate((el) => [...el.children].some((k) => k.hasAttribute('inert'))), 'nothing of the post is inert once open').toBe(false);
  await expect(row(page).getByRole('button', { name: 'Quote', exact: true }).first()).toBeVisible();
  const mid = await words(page).first().boundingBox();
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.kb-act-main') !== null, [mid!.x + mid!.width / 2, mid!.y + 8] as const), 'the words are what a press reaches').toBe(true);
  /* Encore in the Lens shuts it again. */
  await row(page).getByRole('button', { name: /It.s Curtains/u }).first().click();
  const lens = page.getByRole('dialog');
  await expect(lens.getByText('Open for you')).toBeVisible();
  await lens.getByRole('button', { name: 'Encore' }).click();
  await expect(curtain(page)).toBeVisible();
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
});

test('three stacked: three presses, each showing the next fabric, and the third shows the post', async ({ page }) => {
  /* Layers go up outward: the last seeded is outermost, so Red, Royal Blue, Gold from the outside is gold-last order reversed. */
  await openInApp(page, { fabrics: ['gold', 'royal-blue', 'red'] });
  const fabricOf = () => curtain(page).getAttribute('data-dw-fabric');
  const underOf = () => page.locator('.kb-row-cover [data-dw-under]').getAttribute('data-dw-fabric');
  const label = () => curtain(page).getAttribute('aria-label').then(async (l) => l ?? (await curtain(page).innerText()));
  expect(await fabricOf()).toBe('red');
  expect(await underOf()).toBe('royal-blue');
  expect(await label()).toMatch(/Open the curtain, 1 of 3/u);
  /* A pointer over the stack finds the outermost curtain's button, not the pleats of the one under it. */
  expect(await topAtMiddle(page), 'what a pointer finds at the stack\'s middle').toMatchObject({ curtain: true, inPost: false });
  await curtain(page).click();
  await expect.poll(fabricOf, { timeout: 5000 }).toBe('royal-blue');
  expect(await underOf()).toBe('gold');
  await expect.poll(label).toMatch(/2 of 3/u);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  await curtain(page).click();
  await expect.poll(fabricOf, { timeout: 5000 }).toBe('gold');
  expect(await page.locator('.kb-row-cover [data-dw-under]').count()).toBe(0);
  await expect.poll(label).toMatch(/3 of 3/u);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  await curtain(page).click();
  await opened(page);
});

test('the post shows through the gap while the halves part', async ({ page }) => {
  await openInApp(page);
  const box = (await curtain(page).boundingBox())!;
  await curtain(page).click();
  /* Hold the open at 250 ms of its 500: every running animation and transition of the cover is paused there. */
  await page.waitForFunction(() => document.querySelector('.kb-row-cover .dw-curtain-button[data-dw-opening]') !== null);
  await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
      if (target?.closest('.kb-row-cover')) { a.pause(); a.currentTime = 250; }
    }
  });
  const at = await page.evaluate(([x, y]) => {
    const g = document.querySelector('.kb-row-cover')!;
    const halves = [...g.querySelectorAll('.dw-curtain-button [data-dw-half]')].map((h) => h.getBoundingClientRect());
    const gap = { left: halves[0]!.right, right: halves[1]!.left };
    const hit = document.elementsFromPoint(x!, y!).map((e) => e.tagName + '.' + e.className);
    return { gap, hit };
  }, [box.x + box.width / 2, box.y + box.height / 2] as const);
  expect(at.gap.right - at.gap.left, 'the halves have parted').toBeGreaterThan(40);
  /* Nothing of the cover paints a backdrop at the gap's center: its topmost opaque layer would hide the post. */
  const covered = await page.evaluate(([x, y]) => {
    const out: string[] = [];
    for (const e of document.elementsFromPoint(x!, y!)) {
      const cs = getComputedStyle(e);
      if (e.closest('.kb-row-cover') && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') out.push(e.className + ' ' + cs.backgroundColor);
      if (e.closest('.kb-row-cover') && cs.backgroundImage !== 'none') out.push(e.className + ' ' + cs.backgroundImage.slice(0, 60));
    }
    return out;
  }, [box.x + box.width / 2, box.y + box.height / 2] as const);
  expect(covered, 'what of the cover paints at the gap\'s center').toEqual([]);
});

test('keyboard alone: Tab to the curtain, then Enter opens it', async ({ page }) => {
  await openInApp(page);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  for (let i = 0; i < 120; i++) {
    if (await curtain(page).evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(curtain(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await opened(page);
});

test("with the pictures' requests blocked: the curtain still hides the words and still opens", async ({ page }) => {
  /* A reader whose pictures never arrive: a pleat is the fabric's mid color with its nap, and the swags are the cloth and the glint, never see-through. */
  const aborted: string[] = [];
  await page.route(ART, (route) => { aborted.push(route.request().url()); return route.abort(); });
  await openInApp(page);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  const color = await curtain(page).locator('.dw-curtain-pleat').first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(color).not.toBe('rgba(0, 0, 0, 0)');
  await expect(words(page).first()).toHaveAttribute('inert', '');
  await curtain(page).click();
  await opened(page);
  /* The run's two strips and the tassel are small enough that the build inlines them as data: they are never a request, so they cannot be refused. */
  for (const part of ['drape-top-shade', 'drape-hem-shade', 'swag-shade', 'swag-trim']) expect(aborted.some((u) => u.includes(part)), `${part} was asked for, and refused`).toBe(true);
});

test('in forced colors the curtain is a solid panel and no picture of it is asked for', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (ART.test(r.url())) asked.push(r.url()); });
  await page.emulateMedia({ forcedColors: 'active' });
  await openInApp(page);
  await expect(curtain(page).locator('.dw-curtain-label')).toBeVisible();
  expect(asked).toEqual([]);
  await curtain(page).click();
  await opened(page);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('one press opens it, and no confetti canvas is ever made', async ({ page }) => {
    await openInApp(page);
    await page.evaluate(() => {
      const w = window as unknown as { __seenCanvas: number };
      w.__seenCanvas = 0;
      new MutationObserver(() => { w.__seenCanvas += document.querySelectorAll('canvas').length; }).observe(document.body, { childList: true, subtree: true });
    });
    await curtain(page).click();
    await opened(page);
    await page.waitForTimeout(800);
    expect(await confettiCanvas(page), 'no confetti canvas now').toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __seenCanvas: number }).__seenCanvas), 'and none was added while it opened').toBe(0);
  });
});

test('with motion, a press throws confetti on one window-sized fixed canvas and removes it after', async ({ page }) => {
  await openInApp(page);
  await curtain(page).click();
  await expect.poll(() => confettiCanvas(page), { timeout: 3000 }).toBe(1);
  const size = await page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].find((k) => getComputedStyle(k).position === 'fixed')!; const r = c.getBoundingClientRect(); return { w: r.width, h: r.height, iw: innerWidth, ih: innerHeight }; });
  expect(size.w).toBe(size.iw);
  expect(size.h).toBe(size.ih);
  await opened(page);
  /* Paper lies on the post's floor before it fades, and a throw is over by 9.5 s whatever its box (confetti/paper.ts: CONFETTI.mostSeconds and fadeSeconds); the canvas goes with it. */
  await expect.poll(() => confettiCanvas(page), { timeout: 12_000 }).toBe(0);
});

test('Below the Fold on the same post: the bar, then the curtain, then the post', async ({ page }) => {
  await openInApp(page, { fold: true });
  const bar = row(page).locator('.kb-fold-bar');
  await expect(bar).toBeVisible();
  const toggle = row(page).getByRole('button', { name: /Show post|Hide post/u }).first();
  /* The bar is outermost: the post is folded, and a curtain shows only once the bar is opened. */
  await expect(toggle).toHaveText(/Show post/u);
  await expect(curtain(page)).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveText(/Hide post/u);
  await expect(curtain(page)).toBeVisible();
  const under = await page.evaluate(() => document.querySelector('.kb-row-cover .dw-curtain-button')!.getBoundingClientRect().top - document.querySelector('.kb-fold-bar')!.getBoundingClientRect().bottom);
  expect(under, 'the curtain is under the bar').toBeGreaterThanOrEqual(-1);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  await curtain(page).click();
  await opened(page);
  /* Both boxes read in one evaluate, so a scroll between the reads cannot skew the comparison. */
  const gap = await page.evaluate(() => {
    const barBox = document.querySelector('.kb-fold-bar')!.getBoundingClientRect();
    const wordsBox = [...document.querySelectorAll('.kb-act-main')].find((e) => e.textContent?.includes('THE-WORDS-UNDER-THE-CURTAIN'))!.getBoundingClientRect();
    return wordsBox.top - barBox.bottom;
  });
  expect(gap, 'the words are under the bar').toBeGreaterThan(-1);
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel });

  /** A touch's swipe by the DevTools protocol: a finger down at (x, y), dragged by dy over `steps`, and lifted. */
  async function swipe(page: Page, x: number, y: number, dy: number) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / steps }] });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  }

  /** Puts the curtain's row across the reader's line, and then out of it. */
  const lineY = (page: Page) => page.evaluate(() => {
    const hud = Number.parseFloat(document.documentElement.style.getPropertyValue('--kb-hud-measured')) || 0;
    return ((window.innerHeight - hud) * 50) / 100;
  });
  const scrollRowTo = (page: Page, rel: 'across' | 'above') => page.evaluate(async (where) => {
    const el = document.querySelector('.kb-row-cover')!;
    const hud = Number.parseFloat(document.documentElement.style.getPropertyValue('--kb-hud-measured')) || 0;
    const line = ((window.innerHeight - hud) * 50) / 100;
    const r = el.getBoundingClientRect();
    window.scrollBy({ top: where === 'across' ? r.top + r.height / 2 - line : r.bottom + 200 - line, behavior: 'instant' });
  }, rel);

  test('scrolling the post through the line shows the drumroll, a swipe from the curtain scrolls and opens nothing, and a tap opens it', async ({ page }) => {
    await openInApp(page, { padding: 6, size: { width: 412, height: 915 } });
    /* Scrolled away from the curtain: no drumroll yet. */
    await scrollRowTo(page, 'above');
    await scrollSettled(page);
    await expect(page.locator('.kb-captions-text').filter({ hasText: /drumroll/iu })).toHaveCount(0);
    /* Through the line: the drumroll's caption. */
    await scrollRowTo(page, 'across');
    expect(await lineY(page)).toBeGreaterThan(0);
    await expect(held(page)).toHaveText(/drumroll/iu, { timeout: 4000 });
    /* A swipe that starts on the curtain scrolls the page, and the curtain is still shut. */
    const c = (await curtain(page).boundingBox())!;
    const y0 = await page.evaluate(() => window.scrollY);
    await swipe(page, c.x + c.width / 2, Math.min(c.y + c.height / 2, 700), -240);
    await scrollSettled(page);
    const y1 = await page.evaluate(() => window.scrollY);
    expect(y1, 'the swipe scrolled the page').toBeGreaterThan(y0 + 50);
    await expect(page.locator('.kb-row-cover')).toHaveCount(1);
    expect(await confettiCanvas(page), 'nothing was thrown').toBe(0);
    /* A tap opens it. */
    await scrollRowTo(page, 'across');
    await scrollSettled(page);
    const t = (await curtain(page).boundingBox())!;
    await page.touchscreen.tap(t.x + t.width / 2, Math.min(t.y + t.height / 2, 800));
    await opened(page);
  });
});

/**
 * A moment's row (docs/plans/2026-11-29-origin-row-design.md, decision 3; plan Task 8): a thread post opened to As it landed for a play that landed under a curtain draws that curtain at
 * row level, over the whole row, and not inside the moment's words; the curtain is the moment's own, so pressing it opens the moment and not the live post; and Back to now returns the live row,
 * its cells the ones that were there. The live curtain is opened first, so the live row and the moment's differ: a moment that showed the live row would show no curtain.
 * Poison: a moment that drew the curtain around its words (the stand-in), or one that kept the live row's open state.
 */
test("As it landed for a play under a curtain shows the curtain at row level, and Back to now returns the live row", async ({ page }) => {
  /* Wide, so that the Lens, which goes with the moment, stands clear of the post. */
  await openInApp(page, { size: { width: 1920, height: 1000 } });
  await curtain(page).click();
  await opened(page);
  await settled(page, { loops: true });
  const post = row(page);
  const grid = post.locator('.kb-act-grid').first();
  /* The live row's own cells, marked, to be found again after Back to now. */
  await post.evaluate((el) => { el.querySelector('.kb-act-grid')!.setAttribute('data-test-live', ''); el.querySelector('.kb-postbit')!.setAttribute('data-test-live', ''); });
  await post.getByRole('button', { name: /It.s Curtains/u }).first().click();
  const lens = page.getByRole('dialog');
  const landed = lens.getByRole('button', { name: 'As it landed' });
  if (!(await landed.isVisible())) await lens.getByText(/\d+ plays?/u).first().click();
  await landed.click();
  /* The moment's curtain is shut over the whole row: in the grid's cover, over the postbit as over the words, and nothing of the moment holds one. */
  await expect(post.locator('.kb-moment')).toBeAttached();
  await expect(curtain(page)).toBeVisible();
  await expect(post.locator('.kb-act-grid > .kb-row-cover .dw-curtain-button')).toHaveCount(1);
  if (process.env.KB_POISON === 'origin-row') await post.evaluate((el) => el.querySelector('.kb-act-main')!.append(el.querySelector('.dw-curtain')!.cloneNode(true)));
  await expect(post.locator('.kb-act-main .dw-curtain, .kb-moment .dw-curtain')).toHaveCount(0);
  const rect = (await grid.boundingBox())!;
  const c = (await curtain(page).boundingBox())!;
  expect(Math.abs(c.y - rect.y), "the moment's curtain starts at the row's top").toBeLessThanOrEqual(1);
  expect(Math.abs(c.y + c.height - (rect.y + rect.height)), 'and ends at its bottom').toBeLessThanOrEqual(1);
  expect(Math.abs(c.x - rect.x) <= 1 && Math.abs(c.width - rect.width) <= 1, "and spans the row's width, the postbit's column too").toBe(true);
  expect(await topAtMiddle(page)).toMatchObject({ curtain: true, inPost: false });
  expect(await grid.evaluate((el) => [...el.children].filter((k) => !k.classList.contains('kb-row-cover')).every((k) => k.hasAttribute('inert'))), "everything of the moment's row is inert").toBe(true);
  /* The plate stands above the row, outside the cover: its Back to now is reachable with the curtain shut (docs/plans/2026-12-19-moment-plate-design.md, 2.1), pressable at its own center and under no inert ancestor. */
  const back = post.getByRole('button', { name: 'Back to now', exact: true });
  await expect(back).toBeVisible();
  expect(await back.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return (hit === b || b.contains(hit)) && b.closest('[inert]') === null;
  }), "Back to now is pressable with the curtain shut").toBe(true);
  /* Opening the curtain is the moment's own: the moment's words show, and the plate is where it was. */
  await curtain(page).click({ position: { x: 40, y: 80 } });
  await expect(page.locator('.kb-row-cover')).toHaveCount(0, { timeout: 5000 });
  await expect(back).toBeVisible();
  await back.click();
  await expect(post.locator('.kb-moment')).toHaveCount(0);
  /* The live row is back as the reader left it: open, its own grid and postbit, never remounted. */
  await expect(page.locator('.kb-row-cover')).toHaveCount(0);
  await expect(words(page).first()).toBeVisible();
  if (process.env.KB_POISON === 'origin-row') await post.evaluate((el) => el.querySelector('.kb-postbit')!.removeAttribute('data-test-live'));
  await expect(post.locator('.kb-act-grid[data-test-live] > .kb-postbit[data-test-live]'), "the live row's cells are the ones from before").toHaveCount(1);
});

/**
 * The cloth's seam (issue #1698): the pleat lays three pictures (heading, run, hem), and when the box's height or its page offset is fractional the browser must still draw
 * them edge to edge. This runs the real curtain in the app, lifts its row cover to a fixed box of a fractional height at a fractional offset (so the real Curtain, its real
 * `measure` and its real CSS are what is drawn), screenshots the viewport, and reads each device row's mean green over the left half's pleats (the cloth is smooth from row
 * to row, so a row that is not the mean of its two neighbors is a line: a gap shows the bare mid color, an overlap a double shade). Measured on the unfixed cloth the
 * seam's row is 8 to 10 (of 255) off its neighbors' mean, and every row within 3 of the seam but that one is under 1; the tolerance is 2.
 *
 * Two drawings: as shipped (the halves have `will-change: transform`, so Chrome keeps each on a layer of its own and snaps it whole, which hides the line), and with the
 * halves drawn on the page's own layer (`will-change: auto`, as a browser that does not promote them, or one that has dropped the layer, draws them), where the unfixed
 * cloth shows the line at DPR 1, 1.5 and 2 alike.
 */
const SEAM_TOLERANCE = 2;
for (const layer of ['as shipped', 'on the page layer'] as const) {
  for (const dpr of [1, 1.5, 2]) {
    test.describe(`cloth seams ${layer} at a device pixel ratio of ${dpr}`, () => {
      test.use({ deviceScaleFactor: dpr });
      for (const [height, offset] of [[300.4, 0.3], [413.6, 0.7]] as const) {
        test(`no row at the hem's seam differs from its neighbors, nor is there a sliver under the hem, in a box ${height} tall at ${offset} down`, async ({ page }) => {
          await openInApp(page, { size: { width: 800, height: 700 } });
          if (layer === 'on the page layer') await page.addStyleTag({ content: '.dw-curtain-half { will-change: auto !important; }' });
          await page.evaluate(([h, y]) => {
            /* Nothing but the cover is drawn, on black, so the rows under the box are known. */
            document.documentElement.style.background = '#000';
            document.body.style.cssText += '; background: #000; visibility: hidden';
            const cover = document.querySelector<HTMLElement>('.kb-row-cover')!;
            Object.assign(cover.style, { position: 'fixed', left: '20px', top: `${40 + y!}px`, right: 'auto', bottom: 'auto', width: '600px', height: `${h}px`, zIndex: '99999', visibility: 'visible' });
          }, [height, offset] as const);
          await page.waitForFunction((h) => {
            const el = document.querySelector<HTMLElement>('.dw-curtain');
            return el !== null && el.style.getPropertyValue('--dw-drape-hem') !== '' && Math.abs(el.getBoundingClientRect().height - h) < 0.01;
          }, height);
          await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
          const hem = await page.evaluate(() => parseFloat(document.querySelector<HTMLElement>('.dw-curtain')!.style.getPropertyValue('--dw-drape-hem')));
          const shot = await page.screenshot();
          const rows = await page.evaluate(async ([b64, by, bh, ratio]) => {
            const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
            const c = new OffscreenCanvas(img.width, img.height);
            const g = c.getContext('2d')!;
            g.drawImage(img, 0, 0);
            /* The left half's pleats (the box is 600 wide from x 20), clear of the overlap at the middle. */
            const x0 = Math.round(50 * ratio!), w = Math.round(240 * ratio!);
            const y0 = Math.round(by! * ratio!), n = Math.round(bh! * ratio!) + 4;
            const d = g.getImageData(x0, y0, w, n).data;
            const out: number[] = [];
            for (let y = 0; y < n; y++) { let s = 0; for (let x = 0; x < w; x++) s += d[(y * w + x) * 4 + 1]!; out.push(s / w); }
            return { out };
          }, [shot.toString('base64'), 40 + offset, height, dpr] as const);
          /* The box's last row is the last one that is not the black backdrop behind it. */
          let last = rows.out.length - 1;
          while (last > 0 && rows.out[last]! < 2) last--;
          const seam = Math.round((height - hem) * dpr);
          const v = rows.out;
          const spikes: string[] = [];
          for (let y = seam - 3; y <= seam + 3; y++) {
            const off = v[y]! - (v[y - 1]! + v[y + 1]!) / 2;
            if (Math.abs(off) > SEAM_TOLERANCE) spikes.push(`row ${y}: ${off.toFixed(1)}`);
          }
          expect(spikes, `rows within 3 of the hem's top edge (row ${seam}) that are not between their neighbors; mean green of rows ${seam - 4} to ${seam + 4}: ${v.slice(seam - 4, seam + 5).map((x) => x.toFixed(1)).join(' ')}`).toEqual([]);
          /* The box's foot is the hem's own foot (a green of 5 to 6) to its last row: a sliver of the bare mid color (44 to 52) under the hem would show in the last rows. */
          const foot = v.slice(last - 3, last + 1);
          expect(Math.max(...foot), `the box's last four rows (mean green ${foot.map((x) => x.toFixed(1)).join(' ')}) are the hem's foot`).toBeLessThanOrEqual(8);
        });
      }
    });
  }
}
