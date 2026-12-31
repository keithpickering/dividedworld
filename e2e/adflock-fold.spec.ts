import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { effectsLoaded, settled } from './settled.ts';

/**
 * AdFlock on a post under Below the Fold (issue #3023). A shut row has no size, and the flock's one deal was spent on it as the page loaded, so a post opened from its fold showed no ads at all.
 * Here the fold is the engine's, in the app: the page loads with it shut, whichever of the two was played first, and a flock is dealt over the row at its full size as it opens, stands where it stood
 * when the fold is shut and opened again.
 */
const TAG = 'THE-WORDS-OF-THE-FOLDED-FLOCK';
const PARAGRAPH = 'The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.';
const WORDS = [TAG, ...Array.from({ length: 5 }, (_, i) => `Paragraph ${i + 2}. ${PARAGRAPH} ${PARAGRAPH}`)].join('\n\n');
const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();
const row = (page: Page) => article(page).locator('[data-kb-post-row]').first();
const bar = (page: Page) => article(page).locator('.kb-fold-toggle');
const windows = (page: Page) => article(page).locator('.dw-ad');

/** Seeds a thread whose one post wears `cards`, the first played first, and opens it with the game's sound off. */
async function open(page: Page, cards: readonly string[]): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto('/b/general?seed=folded-flock');
  await page.waitForFunction(() => '__kbFake' in globalThis, undefined, { polling: 100 });
  const thread = await page.evaluate(({ words, on }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'Folded flock', 'The thread the folded flock is in.');
    const post = fake.seed.post(made.thread, characters.spritey, words);
    const caster = fake.seed.character(fake.seed.account('folded-flock-caster', { seasoned: true }), 'Casty', 'face');
    on.forEach((card, i) => fake.seed.card(caster, post, card, { layer: i + 1, live: true, config: {}, message: 'Folded flock', id: `00000000-0000-4000-8000-0000000302${i + 1}0` }));
    return made.thread;
  }, { words: WORDS, on: cards });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await effectsLoaded(page, '.kb-fold-toggle');
  await expect(article(page).locator('.dw-adflock-layer'), 'the effect is mounted in the shut row').toHaveCount(1);
  await article(page).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
}

/** Presses the bar and waits until the row is open, at rest. */
async function unfold(page: Page): Promise<void> {
  await bar(page).click();
  await expect(row(page)).toBeVisible();
  await settled(page, { loops: true });
  await expect(page.locator('[data-kb-fold-perspective]')).toHaveCount(0);
}
async function shut(page: Page): Promise<void> {
  await bar(page).click();
  await expect(row(page)).toBeHidden();
}
const landed = (page: Page) => expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'every window of the hand has arrived').toHaveCount(0, { timeout: 20_000 });

/** Each window's title and place, in the page's order. */
const places = (page: Page) => windows(page).evaluateAll((all) => all.map((w) => `${w.querySelector('.dw-ad-title')?.textContent} ${(w as HTMLElement).style.left} ${(w as HTMLElement).style.top}`));

/** The layer and the row as laid out, and how far down the row the windows reach. */
const boxes = (page: Page) => row(page).evaluate((el) => {
  const layer = el.querySelector<HTMLElement>('.dw-adflock-layer')!, r = el.getBoundingClientRect(), l = layer.getBoundingClientRect();
  const ads = [...layer.querySelectorAll('.dw-ad')].map((w) => w.getBoundingClientRect());
  return {
    row: r.height, layer: l.height,
    out: ads.filter((a) => a.left < l.left - 1 || a.right > l.right + 1 || a.top < l.top - 1 || a.bottom > l.bottom + 1).length,
    first: Math.min(...ads.map((a) => a.top - r.top)) / r.height, last: Math.max(...ads.map((a) => a.bottom - r.top)) / r.height,
  };
});

for (const { name, cards, reduced } of [
  { name: 'AdFlock played, then the fold', cards: ['adflock', 'below-the-fold'], reduced: false },
  { name: 'the fold played, then AdFlock', cards: ['below-the-fold', 'adflock'], reduced: false },
  { name: 'under reduced motion', cards: ['adflock', 'below-the-fold'], reduced: true },
]) {
  test(`${name}: a page loaded with the fold shut deals a whole flock as it opens, and keeps it through a shut and a reopening`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await open(page, cards);
    await expect(row(page)).toBeHidden();
    await unfold(page);
    await expect.poll(() => windows(page).count(), { message: 'a flock is dealt' }).toBeGreaterThan(2);
    await landed(page);
    const at = await boxes(page);
    expect(at.layer, 'the layer is the whole row, with what overhang it has').toBeGreaterThanOrEqual(at.row - 1);
    expect(at.layer).toBeLessThanOrEqual(at.row + 29);
    expect(at.out, 'no window stands past the layer').toBe(0);
    expect(at.first, 'the flock starts near the top of the row').toBeLessThan(0.35);
    expect(at.last, 'and reaches down it').toBeGreaterThan(0.65);
    const stood = await places(page);
    await shut(page);
    await expect(windows(page).first()).toBeHidden();
    await unfold(page);
    expect(await places(page), 'opened again, every window is where it was').toEqual(stood);
  });
}

test('a fold shut while the flock is still arriving holds the rest of it, and opened again the rest arrives', async ({ page }) => {
  test.slow();
  await open(page, ['adflock', 'below-the-fold']);
  await bar(page).click();
  await expect.poll(() => windows(page).count(), { message: 'the first window lands', intervals: [30] }).toBeGreaterThan(0);
  await shut(page);
  const arriving = article(page).locator('.dw-adflock-layer[data-dw-arriving]');
  await expect(arriving, 'some of the hand has yet to come').toHaveCount(1);
  /* The watch that says a post is framed answers on the next frames; then nothing may land, however long the fold is shut. */
  await page.waitForTimeout(200);
  const held = await windows(page).count();
  await page.waitForTimeout(2500);
  expect(await windows(page).count(), 'a shut fold lands no window').toBe(held);
  await unfold(page);
  await landed(page);
  expect(await windows(page).count()).toBeGreaterThan(held);
});

test('a fold opened low in the window lands no window until the post is framed', async ({ page }) => {
  test.slow();
  /* The clock the swing runs on, which the case slows, so that the browser's first report of the post in view comes while the row is nearly edge on. At full speed the swing is past that in some runs and the fault is not met. */
  await page.addInitScript(() => {
    const real = performance.now.bind(performance), frame = requestAnimationFrame.bind(window);
    let rate = 1, since = 0, was = 0;
    const now = (): number => was + (real() - since) * rate;
    performance.now = now;
    window.requestAnimationFrame = (cb) => frame(() => cb(now()));
    (window as unknown as { __pace: (r: number) => void }).__pace = (r) => { was = now(); since = real(); rate = r; };
  });
  const pace = (r: number) => page.evaluate((to) => (window as unknown as { __pace: (r: number) => void }).__pace(to), r);
  await open(page, ['adflock', 'below-the-fold']);
  /* The bar stands 260 px above the window's foot, so most of the post opens under it. */
  await page.locator('.kb-acts').first().evaluate((el: HTMLElement) => { el.style.marginTop = '1200px'; el.style.marginBottom = '1500px'; });
  await bar(page).evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - (window.innerHeight - 260), behavior: 'instant' }));
  await pace(0.02);
  await bar(page).click();
  await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'the flock is dealt').toHaveCount(1);
  await page.waitForTimeout(500);
  expect(await row(page).evaluate((el) => Number(/rotateX\((-?[\d.]+)deg\)/.exec(el.style.transform)?.[1])), 'the row is still nearly edge on').toBeLessThan(-70);
  await pace(1);
  await settled(page, { loops: true });
  await expect(page.locator('[data-kb-fold-perspective]')).toHaveCount(0);
  await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'the flock is dealt').toHaveCount(1);
  await page.waitForTimeout(1500);
  expect(await windows(page).count(), 'and none of it lands on a post mostly out of sight').toBe(0);
  await article(page).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect.poll(() => windows(page).count()).toBeGreaterThan(0);
});
