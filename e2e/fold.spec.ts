import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { PICTURE_HOST } from './fold-pictured.ts';
import { settled } from './settled.ts';
import { throttle } from './throttle.ts';

/**
 * Below the Fold as a browser draws it (docs/plans/2026-11-11-below-the-fold-plan.md, Task 4; the row's bar is docs/plans/2026-11-13-fold-the-row-plan.md, Task 6): the folded post is the bar and none of
 * its words, a press shows them, Tab reaches the bar and Enter opens it, axe finds nothing on the folded and the open post on either
 * board, and at a phone's width the bar is at least 44px tall. The post is the Below the Fold board's (post #41 of the boards fixture,
 * instances/divided-world/ui/below-the-fold/Fold.board.stories.tsx); the story route renders no play function, so each test presses the
 * bar itself.
 */
test.use({ bypassCSP: true });
test.beforeEach(({ page }) => throttle(page));

const STORY = (name: string) => `/?fixture=boards&story=boards-20-below-the-fold--${name}`;
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const bar = (page: Page) => page.getByRole('button', { name: /^(Show|Hide) post #\d+ by /u }).first();
/** The folded article: the one post in the story that wears the fold. */
const article = (page: Page) => page.locator('article[data-kb-fold]').first();
const body = (page: Page) => article(page).locator('.kb-act-grid');
const barRow = (page: Page) => article(page).locator('.kb-fold-bar');

/** Opens a story and waits for its first fold. */
async function open(page: Page, name: string) {
  await page.goto(STORY(name));
  await expect(bar(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

/** A run of the post's own words, which the folded post must not show. */
const words = async (page: Page): Promise<string> => ((await body(page).locator('[data-kb-cell="words"]').evaluate((el) => el.textContent ?? '')).trim().slice(0, 24));

/** axe's violations over the whole page, contrast included; none when the page is right. */
async function violations(page: Page): Promise<string[]> {
  await page.addStyleTag({ content: '.kb-smoke-layers { display: none !important; }' });
  await page.evaluate(axeSource);
  const found = await page.evaluate(async (tags) => {
    const axe = (window as unknown as { axe: { run(c: unknown, o: unknown): Promise<{ violations: { id: string; impact: string | null; nodes: { target: unknown }[] }[] }> } }).axe;
    return (await axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations;
  }, TAGS);
  /* The page's own scroll is the viewport's, as e2e/a11y.spec.ts lets go. */
  return found
    .map((v) => ({ ...v, nodes: v.id === 'scrollable-region-focusable' ? v.nodes.filter((n) => !(Array.isArray(n.target) && n.target.length === 1 && (n.target[0] === 'body' || n.target[0] === 'html'))) : v.nodes }))
    .filter((v) => v.nodes.length > 0)
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 8).map((n) => JSON.stringify(n.target)).join(' | ')}`);
}

test('a folded post shows the bar and none of its words or its postbit, and a press shows them', async ({ page }) => {
  await open(page, 'folded-light');
  await expect(bar(page)).toHaveText(/Show post/u);
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false');
  const said = await words(page);
  expect(said.length).toBeGreaterThan(5);
  await expect(body(page)).toBeHidden();
  await expect(article(page).locator('.kb-postbit').first()).toBeHidden();
  await expect(page.getByText(said).first()).toBeHidden();
  await bar(page).click();
  await expect(bar(page)).toHaveText(/Hide post/u);
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(said).first()).toBeVisible();
  await expect(article(page).locator('.kb-postbit').first()).toBeVisible();
  await bar(page).click();
  await expect(body(page)).toBeHidden();
});

test('the bar shows the avatar, the name and the number, across the width of the posts', async ({ page }) => {
  await open(page, 'folded-light');
  const row = barRow(page);
  await expect(row.locator('.kb-fold-avatar')).toBeVisible();
  await expect(row.locator('.kb-fold-name')).toBeVisible();
  await expect(row.locator('.kb-fold-seq')).toHaveText('#41');
  const bar = (await row.boundingBox())!;
  const list = (await article(page).evaluate((el) => { const list = el.parentElement!; const r = list.getBoundingClientRect(); /* The list's rule is its border; the posts fill what is inside it. */ return { x: r.x + list.clientLeft, width: list.clientWidth }; }));
  expect(Math.abs(bar.width - list.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(bar.x - list.x)).toBeLessThanOrEqual(1);
});

test('a mark on the bar opens the post\'s Lens without unfolding the row', async ({ page }) => {
  await open(page, 'folded-light');
  await barRow(page).locator('.kb-mark').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(body(page)).toBeHidden();
});

test('Tab reaches the toggle and Enter opens it, and Shift+Tab from the row\'s first control returns to it', async ({ page }) => {
  await open(page, 'folded-light');
  await page.keyboard.press('Tab');
  for (let i = 0; i < 80; i++) {
    if (await bar(page).evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(bar(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(body(page)).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await body(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect(bar(page)).toBeFocused();
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('a press shows the row by the next frame, with nothing left on the grid', async ({ page }) => {
    await open(page, 'folded-light');
    const after = await page.evaluate(async () => {
      const toggle = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => /^Show post #\d+ by /u.test(b.getAttribute('aria-label') ?? ''))!;
      toggle.click();
      await new Promise((done) => requestAnimationFrame(done));
      const grid = toggle.closest('article')!.querySelector<HTMLElement>('.kb-act-grid')!;
      return { hidden: grid.hidden, transform: grid.style.transform, height: grid.style.height, moving: toggle.closest('article')!.querySelector('[data-kb-content-area]')!.hasAttribute('data-kb-settling') };
    });
    expect(after).toEqual({ hidden: false, transform: '', height: '', moving: false });
    await settled(page, { loops: true });
    await expect(body(page)).toBeVisible();
  });
});

test('without reduced motion the open settles with the grid at rest', async ({ page }) => {
  await open(page, 'folded-light');
  await bar(page).click();
  await expect(body(page)).toBeVisible();
  await settled(page, { loops: true });
  /* Whoops! on this post says it is settling while a band shows its stand-in (docs/plans/2026-12-16-play-landing-plan.md, Task 9: "Whoops! says it is settling"), and the opened row re-bands it a few times, so the mark goes off and on again for about a second after the fold's own motion ends. `settled` can return in a gap: wait until the mark has stayed off for 400 ms. */
  await page.waitForFunction(() => {
    const w = window as unknown as { __kbQuietSince?: number };
    if (document.querySelector('[data-kb-settling]')) { delete w.__kbQuietSince; return false; }
    w.__kbQuietSince ??= performance.now();
    return performance.now() - w.__kbQuietSince >= 400;
  }, null, { polling: 'raf', timeout: 30_000 });
  const rest = await body(page).evaluate((el) => ({ transform: (el as HTMLElement).style.transform, height: (el as HTMLElement).style.height, moving: el.closest('article')!.querySelector('[data-kb-content-area]')!.hasAttribute('data-kb-settling') }));
  expect(rest).toEqual({ transform: '', height: '', moving: false });
});

for (const mode of ['light', 'dark'] as const) {
  test(`axe finds nothing on the folded post or the open one, on the ${mode} board`, async ({ page }) => {
    await open(page, `folded-${mode}`);
    expect(await violations(page)).toEqual([]);
    await bar(page).click();
    await expect(body(page)).toBeVisible();
    await settled(page, { loops: true });
    expect(await violations(page)).toEqual([]);
  });
}

test.describe('at a phone\'s width', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  test('the bar is at least 44px tall and its name truncates rather than wrapping', async ({ page }) => {
    await open(page, 'folded-light');
    const box = await barRow(page).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const name = barRow(page).locator('.kb-fold-name');
    const lines = await name.evaluate((el) => ({ white: getComputedStyle(el).whiteSpace, overflow: getComputedStyle(el).textOverflow, height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
    expect(lines.white).toBe('nowrap');
    expect(lines.overflow).toBe('ellipsis');
    expect(lines.height).toBeLessThanOrEqual(lines.line + 1);
  });
});

/**
 * The jolt on a close (docs/plans/2026-11-29-below-the-fold-sounds-design.md, items 5, 8 and 9, Task 6): the close of a row that moves shakes the
 * board's four parts and never the glass, no fixed element sits inside a part while it runs (a transform makes a part the containing block of any),
 * and nothing is left on a part afterward. Under reduced motion no part is animated.
 */
const PARTS = ['.kb-banner', '.kb-nav', 'main.kb-page', '.kb-footer'];

test('a close jolts the banner, the nav, the page and the footer, and never the HUD, with no fixed element inside a part', async ({ page }) => {
  await open(page, 'folded-light');
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-motion', 'full'));
  await bar(page).click();
  await expect(body(page)).toBeVisible();
  await settled(page, { loops: true });
  const seen = await page.evaluate(async (parts) => {
    /* A script's animation, not a CSS one: the jolt is Web Animations (frame/jolt.ts), and a part or the HUD may hold CSS animations of its own. */
    const isScript = (a: Animation) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition);
    const toggle = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => /^Hide post #\d+ by /u.test(b.getAttribute('aria-label') ?? ''))!;
    const t0 = performance.now();
    toggle.click();
    const counts = (): number[] => parts.map((p) => document.getAnimations().filter((a) => isScript(a) && (a.effect as KeyframeEffect | null)?.target === document.querySelector(p)).length);
    /* The HUD's smoke drifts by CSS, always; only a script's animation is the jolt's. */
    const inHud = (): number => document.getAnimations().filter((a) => { const t = (a.effect as KeyframeEffect | null)?.target; return isScript(a) && t instanceof Element && t.closest('.kb-hud') !== null; }).length;
    let firstAt = -1;
    let counted: number[] = [];
    let hud = 0;
    let fixed: string[] = [];
    let marked = 0;
    /* A window past the jolt's end (410 + 260 ms), so a slow runner's stalled frames still see it. */
    while (performance.now() - t0 < 900) {
      await new Promise((done) => requestAnimationFrame(done));
      const c = counts();
      hud += inHud();
      if (firstAt < 0 && c.every((n) => n > 0)) {
        firstAt = performance.now() - t0;
        counted = c;
        /* The walk, once, while the jolt runs: every descendant of every marked part (four of them, so the walk is never of nothing). */
        marked = document.querySelectorAll('[data-kb-jolt]').length;
        for (const part of document.querySelectorAll('[data-kb-jolt]')) {
          for (const el of part.querySelectorAll('*')) if (getComputedStyle(el).position === 'fixed') fixed.push(`${el.tagName.toLowerCase()}.${(el as HTMLElement).className} in ${part.tagName.toLowerCase()}.${(part as HTMLElement).className}`);
        }
      }
    }
    return { firstAt, counted, hud, fixed, marked };
  }, PARTS);
  expect(seen.firstAt, 'the parts held an animation after the close press').toBeGreaterThan(0);
  expect(seen.firstAt).toBeLessThanOrEqual(600);
  expect(seen.counted).toEqual([1, 1, 1, 1]);
  expect(seen.hud).toBe(0);
  expect(seen.marked).toBe(4);
  expect(seen.fixed).toEqual([]);
  /* After a second, nothing is left on any part. */
  await page.waitForTimeout(1000);
  const left = await page.evaluate(() => [...document.querySelectorAll('[data-kb-jolt]')].map((el) => getComputedStyle(el).transform));
  expect(left).toHaveLength(4);
  expect(left.filter((t) => t !== 'none')).toEqual([]);
});

test.describe('with reduced motion on the root', () => {
  test('a close starts no animation on any part', async ({ page }) => {
    await open(page, 'folded-light');
    await page.evaluate(() => document.documentElement.setAttribute('data-kb-motion', 'reduce'));
    await bar(page).click();
    await expect(body(page)).toBeVisible();
    await settled(page, { loops: true });
    const ran = await page.evaluate(async (parts) => {
      const isScript = (a: Animation) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition);
      [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => /^Hide post #\d+ by /u.test(b.getAttribute('aria-label') ?? ''))!.click();
      let most = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < 900) {
        await new Promise((done) => requestAnimationFrame(done));
        most = Math.max(most, document.getAnimations().filter((a) => { const t = (a.effect as KeyframeEffect | null)?.target; return isScript(a) && t instanceof Element && parts.some((p) => t.matches(p)); }).length);
      }
      return { most, marked: document.querySelectorAll('[data-kb-jolt]').length };
    }, PARTS);
    expect(ran.marked).toBe(4);
    expect(ran.most).toBe(0);
  });
});

/**
 * A moment's row (docs/plans/2026-11-29-origin-row-design.md, decision 3; plan Task 8): the play that folded the post, opened to As it landed after the reader pressed Show post, folds the post again at row level, the bar
 * the post's own and not a part of the moment's words; Show post on it opens the moment; and Back to now returns the live row, open as the reader left it, its cells the ones from before.
 * Poison: a moment that drew a bar inside its words (the stand-in), or a Back to now that left the post folded.
 */
test('As it landed for the play that folded the post folds it again at row level, and Back to now returns the live row', async ({ page }) => {
  await open(page, 'folded-light');
  await bar(page).click();
  await expect(body(page)).toBeVisible();
  await settled(page, { loops: true });
  await article(page).evaluate((el) => { el.querySelector('.kb-act-grid')!.setAttribute('data-test-live', ''); el.querySelector('.kb-postbit')!.setAttribute('data-test-live', ''); });
  await article(page).locator('.kb-mark').first().click();
  const lens = page.getByRole('dialog');
  const landed = lens.getByRole('button', { name: 'As it landed' });
  if (!(await landed.isVisible())) await lens.getByText(/\d+ plays?/u).first().click();
  await landed.click();
  /* Below the Fold draws its own arrival, so its row is held open from the first frame through the landing, which starts once the post is framed, and shuts by the fold's own motion when it ends (docs/plans/2026-12-16-play-landing-plan.md, Tasks 4, 6 and 7). */
  await article(page).locator('[data-kb-content-area]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  /* Folded again, by the moment's own row: the bar is the post's, over its whole width, and none of the moment is in the words. */
  await expect(article(page)).toHaveAttribute('data-kb-fold', 'folded', { timeout: 15_000 });
  await expect(bar(page)).toHaveText(/Show post/u);
  await expect(body(page)).toBeHidden();
  if (process.env.KB_POISON === 'origin-row') await article(page).evaluate((el) => el.querySelector('.kb-act-main')!.append(el.querySelector('.kb-fold-bar')!.cloneNode(true)));
  await expect(article(page).locator('.kb-act-main .kb-fold-bar, .kb-moment .kb-fold-bar')).toHaveCount(0);
  expect(await article(page).locator('.kb-moment').count(), 'the moment is drawn, in the folded row').toBe(1);
  const mine = (await barRow(page).boundingBox())!;
  const list = await article(page).evaluate((el) => { const l = el.parentElement!; const r = l.getBoundingClientRect(); return { x: r.x + l.clientLeft, width: l.clientWidth }; });
  expect(Math.abs(mine.width - list.width), "the bar spans the thread's width").toBeLessThanOrEqual(1);
  /* Show post opens the moment, and Back to now is in its tag. */
  await bar(page).click();
  await expect(body(page)).toBeVisible();
  const back = article(page).getByRole('button', { name: 'Back to now', exact: true });
  await expect(back).toBeVisible();
  await back.click();
  await expect(article(page).locator('.kb-moment')).toHaveCount(0);
  await expect(article(page)).toHaveAttribute('data-kb-fold', 'open');
  await expect(body(page)).toBeVisible();
  if (process.env.KB_POISON === 'origin-row') await article(page).evaluate((el) => el.querySelector('.kb-postbit')!.removeAttribute('data-test-live'));
  await expect(article(page).locator('.kb-act-grid[data-test-live] > .kb-postbit[data-test-live]'), "the live row's cells are the ones from before").toHaveCount(1);
});

/*
 * Issue #1880: the pictures under a fold are loaded while it is shut, so the row opens to its real height. The post is the pictured story's (e2e/fold-pictured.board.stories.tsx):
 * an avatar, a portrait, worn gear, a trophy and an `[img]`, every one drawn by the engine. The `[img]` host is answered here, a little late, as a real picture host would.
 */
/** A plain PNG of `w` by `h`, tall enough that a row which measured it before it loaded would be far too short. */
function solidPng(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x88)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

test('the pictures under a shut fold load before it opens, and the row opens to the height it rests at', async ({ page }) => {
  const picture = solidPng(400, 600);
  await page.route(`${PICTURE_HOST}/**`, async (route) => {
    await new Promise((done) => setTimeout(done, 200));
    await route.fulfill({ body: picture, contentType: 'image/png' });
  });
  await page.goto('/?fixture=boards&story=e2e-fold-pictured--folded');
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
  const pictures = body(page).locator('img');
  /* An avatar, a portrait, two pieces of gear, a trophy and the `[img]`: the postbit may draw more than one of some, never fewer than these kinds. */
  expect(await pictures.count()).toBeGreaterThanOrEqual(5);
  await expect(body(page).locator(`img[src^="${PICTURE_HOST}"]`)).toHaveCount(1);
  /* Every picture under the shut fold has loaded and has its size. */
  await expect.poll(() => pictures.evaluateAll((all) => all.filter((i) => !(i as HTMLImageElement).complete || (i as HTMLImageElement).naturalWidth === 0).map((i) => (i as HTMLImageElement).src)), { timeout: 5000 }).toEqual([]);
  /* The open's motion is watched write by write: the height it swings to is the height the row then rests at. Each height is read as the next write replaces it (the one that clears it takes the last), since a
     read once a frame runs before the swing writes that frame's height, and never saw the last one when it was cleared before the next frame (#2167). */
  await body(page).evaluate((g) => {
    const seen: number[] = [];
    (window as unknown as { kbFoldSeen: number[] }).kbFoldSeen = seen;
    new MutationObserver((changes) => { for (const c of changes) { const was = /(?:^|;)\s*height:\s*([\d.]+)px/u.exec(c.oldValue ?? ''); if (was) seen.push(Number(was[1])); } }).observe(g, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
  });
  await bar(page).click();
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'true');
  await settled(page, { loops: true });
  const swung = await page.evaluate(() => Math.max(...(window as unknown as { kbFoldSeen: number[] }).kbFoldSeen));
  const rests = await body(page).evaluate((g) => g.getBoundingClientRect().height);
  expect(await body(page).evaluate((g) => g.style.height)).toBe('');
  expect(Math.abs(swung - rests)).toBeLessThanOrEqual(1);
});

/*
 * Issue #1893: a reader on a slow connection may open the fold before an `[img]` with no size has arrived. The open measures the row at the press, so the
 * picture lands mid-swing; the swing still reaches the height the row rests at, rather than stopping short and jumping when the picture's size is known.
 */
test('a picture that lands while the fold opens is in the height the swing reaches', async ({ page }) => {
  const picture = solidPng(400, 600);
  let release!: () => void;
  const held = new Promise<void>((done) => { release = done; });
  await page.route(`${PICTURE_HOST}/**`, async (route) => {
    await held;
    await route.fulfill({ body: picture, contentType: 'image/png' });
  });
  /* The page's clock, stopped at the press: the swing moves only as the test moves it, so the picture lands during it however long the machine takes to fetch and decode one. In real time a loaded runner's picture could land after the swing was over, which is another case (#2167). */
  await page.clock.install();
  await page.goto('/?fixture=boards&story=e2e-fold-pictured--folded');
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
  const pictures = body(page).locator('img');
  const late = body(page).locator(`img[src^="${PICTURE_HOST}"]`);
  await expect(late).toHaveCount(1);
  /* Every other picture has its size; the `[img]` is still held back, so it has none at the press. */
  await expect.poll(() => pictures.evaluateAll((all) => all.filter((i) => !(i as HTMLImageElement).complete || (i as HTMLImageElement).naturalWidth === 0).map((i) => (i as HTMLImageElement).src)), { timeout: 5000 }).toEqual([`${PICTURE_HOST}/desk.png`]);
  await body(page).evaluate((g) => {
    const seen: number[] = [];
    (window as unknown as { kbFoldSeen: number[] }).kbFoldSeen = seen;
    new MutationObserver((changes) => { for (const c of changes) { const was = /(?:^|;)\s*height:\s*([\d.]+)px/u.exec(c.oldValue ?? ''); if (was) seen.push(Number(was[1])); } }).observe(g, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await bar(page).click();
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'true');
  /* The picture arrives a little way into the swing. */
  await page.clock.runFor(120);
  /* The swing is still running when the picture is let through, so this asks what happens mid-swing. */
  expect(await body(page).evaluate((g) => g.style.height)).not.toBe('');
  release();
  await expect.poll(() => late.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await body(page).evaluate((g) => g.style.height), 'the picture landed in the swing').not.toBe('');
  await page.clock.resume();
  await settled(page, { loops: true });
  expect(await body(page).evaluate((g) => g.style.height)).toBe('');
  const swung = await page.evaluate(() => Math.max(...(window as unknown as { kbFoldSeen: number[] }).kbFoldSeen));
  const rests = await body(page).evaluate((g) => g.getBoundingClientRect().height);
  expect(Math.abs(swung - rests)).toBeLessThanOrEqual(1);
});

/*
 * Issue #1893, the end of the open: the turn's spring settles a little after the height reaches its mark, so a picture can land between the two. Its size is
 * still in the height the motion ends at. The window is a frame or two wide, too narrow to time from the network, so the page's clock is stepped a frame at a
 * time once the bar is pressed, and on the first frame the height has stopped while the row still turns, the `[img]` is made taller and its `load` fired.
 */
test('a picture that lands after the height has its mark, while the row still turns, is in the height the motion ends at', async ({ page }) => {
  const picture = solidPng(400, 600);
  await page.route(`${PICTURE_HOST}/**`, (route) => route.fulfill({ body: picture, contentType: 'image/png' }));
  await page.clock.install();
  await page.goto('/?fixture=boards&story=e2e-fold-pictured--folded');
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.fonts.ready);
  const pictures = body(page).locator('img');
  await expect.poll(() => pictures.evaluateAll((all) => all.filter((i) => !(i as HTMLImageElement).complete || (i as HTMLImageElement).naturalWidth === 0).length), { timeout: 5000 }).toBe(0);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.clock.runFor(1000);
  await bar(page).click();
  await expect(bar(page)).toHaveAttribute('aria-expanded', 'true');
  const seen: number[] = [];
  let last = '';
  let landed = false;
  for (let frame = 0; frame < 150; frame++) {
    await page.clock.runFor(16);
    const now = await body(page).evaluate((g) => ({ height: g.style.height, transform: g.style.transform }));
    if (now.height) seen.push(parseFloat(now.height));
    /* The height has stopped where it rose to, not at the 0 it starts from: the window is at the end of the swing. */
    if (!landed && now.transform !== '' && now.height !== '' && now.height === last && parseFloat(now.height) > 0) {
      await body(page).evaluate((g, host) => {
        const img = g.querySelector<HTMLImageElement>(`img[src^="${host}"]`)!;
        img.style.height = `${img.getBoundingClientRect().height + 300}px`;
        img.dispatchEvent(new Event('load'));
      }, PICTURE_HOST);
      landed = true;
    }
    last = now.height;
    if (landed && now.height === '') break;
  }
  expect(landed, 'the picture landed while the row still turned').toBe(true);
  expect(await body(page).evaluate((g) => g.style.height)).toBe('');
  const rests = await body(page).evaluate((g) => g.getBoundingClientRect().height);
  expect(Math.abs(Math.max(...seen) - rests)).toBeLessThanOrEqual(1);
});
