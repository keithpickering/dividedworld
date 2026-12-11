import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * A card's cue on the front door (the effect-cues plan, Task 5): the first time a card's mark comes into view, a few words and a drawn gesture,
 * placed left of the mark, out of the page's flow, close to hide for the page, hidden by the Lens and by leaving the post. The cue is found by its text.
 * "In view" is the post's article scrolled so its content area is in the window.
 */
test.use({ bypassCSP: true });

const SIZES = [
  { name: 'desktop', story: 'boards-00-front-door--front-door', width: 1280, height: 900 },
  { name: 'phone', story: 'boards-00-front-door--front-door-phone', width: 390, height: 844 },
] as const;
const WORDS = 'Scrub the goop!';

async function open(page: Page, size: (typeof SIZES)[number]) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(`/?fixture=boards&story=${size.story}`);
  await expect(page.locator('.kb-front-door')).toBeVisible();
  await expect(page.locator('.kb-mark[data-kb-card="whoops"]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The article that holds a card's mark. */
const post = (page: Page, card: string): Locator => page.locator('article').filter({ has: page.locator(`.kb-mark[data-kb-card="${card}"]`) }).first();
const mark = (page: Page, card: string): Locator => post(page, card).locator(`.kb-mark[data-kb-card="${card}"]`).first();

/** Scroll the post so that it is in view: centered where it fits, its mark centered where it does not. */
async function scrollIn(page: Page, card: string) {
  await post(page, card).evaluate((el, key) => {
    el.scrollIntoView({ block: 'center' });
    if (el.getBoundingClientRect().height > window.innerHeight) el.querySelector(`.kb-mark[data-kb-card="${key}"]`)?.scrollIntoView({ block: 'center' });
  }, card);
}
/** Scroll so that the post is wholly out of the window: to the bottom of the page, or to the top where the post is at the bottom. */
async function scrollAway(page: Page, card: string) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const gone = async () => post(page, card).evaluate((el) => { const r = el.getBoundingClientRect(); return r.bottom < 0 || r.top > window.innerHeight; });
  if (!(await gone())) await page.evaluate(() => window.scrollTo(0, 0));
  if (!(await gone())) throw new Error(`the ${card} post cannot be scrolled out of view on this page`);
}
const cue = (page: Page, words = WORDS): Locator => page.getByText(words, { exact: true });
const closeButton = (page: Page): Locator => page.getByRole('button', { name: 'Close tip' });
/** The cue's root box: the element that carries data-kb-cue around the words. */
const cueBox = (page: Page, words = WORDS) => cue(page, words).first().evaluate((el) => {
  const root = el.closest('[data-kb-cue]') ?? el;
  const r = root.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
});
/** No cue with these words is visible at any moment of the next `ms`. */
async function neverShows(page: Page, words: string, ms: number) {
  for (let t = 0; t < ms; t += 250) {
    await page.waitForTimeout(250);
    expect(await cue(page, words).filter({ visible: true }).count(), `"${words}" showed`).toBe(0);
  }
}

for (const size of SIZES) {
  test.describe(`the cue on the front door, ${size.name}`, () => {
    test(`Whoops!'s cue is not showing a second after its post is in view, and is showing by three`, async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await page.waitForTimeout(1000);
      expect(await cue(page).filter({ visible: true }).count()).toBe(0);
      await expect(cue(page)).toBeVisible({ timeout: 2000 });
    });

    test('it lies left of the Whoops! mark, level with it, and its left edge is inside the post', async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      const box = await cueBox(page);
      const m = (await mark(page, 'whoops').boundingBox())!;
      const article = (await post(page, 'whoops').boundingBox())!;
      expect(box.right, 'the cue ends at or left of the mark').toBeLessThanOrEqual(m.x + 0.5);
      const middle = (box.top + box.bottom) / 2;
      expect(middle, 'its middle is inside the mark\'s top and bottom').toBeGreaterThanOrEqual(m.y);
      expect(middle).toBeLessThanOrEqual(m.y + m.height);
      expect(box.left, 'its left edge is inside the post').toBeGreaterThanOrEqual(article.x - 0.5);
    });

    test('it takes no room: the post\'s height and the next post\'s top are the same before it enters and while it shows', async ({ page }) => {
      await open(page, size);
      const measure = () => post(page, 'whoops').evaluate((el) => {
        const next = el.nextElementSibling ?? el.parentElement?.nextElementSibling;
        return { height: el.getBoundingClientRect().height, nextTop: (next?.getBoundingClientRect().top ?? 0) + window.scrollY };
      });
      await scrollIn(page, 'whoops');
      const before = await measure();
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      const during = await measure();
      expect(Math.abs(during.height - before.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(during.nextTop - before.nextTop)).toBeLessThanOrEqual(1);
    });

    test('the mark is described by the cue\'s words while it shows, and by nothing of them once it is closed', async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      const described = () => mark(page, 'whoops').evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent?.trim() ?? ''));
      expect(await described()).toContain(WORDS);
      await closeButton(page).click();
      await expect(cue(page)).toBeHidden();
      expect(await described()).not.toContain(WORDS);
    });

    test('with the mark focused, Tab reaches Close tip, and Enter hides the cue and puts focus on the mark', async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      await mark(page, 'whoops').focus();
      await page.keyboard.press('Tab');
      await expect(closeButton(page)).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(cue(page)).toBeHidden();
      await expect(mark(page, 'whoops')).toBeFocused();
    });

    test('closing it lasts the page, and a reload shows it again', async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      await closeButton(page).click();
      await expect(cue(page)).toBeHidden();
      await scrollAway(page, 'whoops');
      await scrollIn(page, 'whoops');
      await neverShows(page, WORDS, 3000);
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
    });

    test('scrolling the post out of view hides it, and scrolling back shows it again', async ({ page }) => {
      await open(page, size);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      await scrollAway(page, 'whoops');
      await expect(cue(page).filter({ visible: true })).toHaveCount(0);
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
    });

    test('pressing the mark opens the Lens, and after it closes the cue does not show on that page', async ({ page }) => {
      await open(page, size);
      /* The cue is there to be hidden: on an untouched page it shows. */
      await scrollIn(page, 'whoops');
      await expect(cue(page)).toBeVisible({ timeout: 3000 });
      await open(page, size);
      await scrollIn(page, 'whoops');
      await mark(page, 'whoops').click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await scrollIn(page, 'whoops');
      await neverShows(page, WORDS, 3000);
    });

    test('[holds] Laugh Track and the post with Overreaction, Feelin\' Fab and Steel Chair have no cue', async ({ page }) => {
      await open(page, size);
      for (const card of ['laugh-track', 'overreaction']) {
        await scrollIn(page, card);
        await page.waitForTimeout(3000);
        expect(await post(page, card).getByRole('button', { name: 'Close tip' }).count(), `a cue on the ${card} post`).toBe(0);
      }
    });

    test.describe('with reduced motion', () => {
      test.use({ reducedMotion: 'reduce' });
      test('the cue still shows by three seconds', async ({ page }) => {
        await open(page, size);
        await scrollIn(page, 'whoops');
        await expect(cue(page)).toBeVisible({ timeout: 3000 });
      });
    });
  });
}
