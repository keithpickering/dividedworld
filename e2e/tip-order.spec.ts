import { expect, test, type Locator, type Page } from '@playwright/test';
import { lockTheSet } from './tune-dial.ts';

/**
 * The order of the tips on one post (issue #2410), in a browser: what only a real page decides is that each card says it was followed when the reader opens it and not before, that the covers
 * come off in the engine's own order, and that each tip stands over the cover it is for. The order itself, with its other cases, is engine/ui/cards/cue-pile.test.tsx's. The post is
 * the story's (e2e/tip-pile.board.stories.tsx), on the front door, whose page is the memory of its tips.
 */
test.use({ bypassCSP: true });

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const CHANNEL = 'Change the channel!';
const CURTAIN = 'Open the curtain!';
const WALL = 'Tag the wall, or scrub it!';
const INK = 'Scrub the goop!';
/** The set's play on the door: what the reader's station is kept under. */
const SET = 'front-door:play:pile-set';
/** Longer than the 1.5 seconds a tip waits. */
const LONG_ENOUGH = 2500;

const post = (page: Page): Locator => page.locator('#front-door-post-1');
const tip = (page: Page): Locator => page.locator('.kb-cue-words');
const closeTip = (page: Page): Locator => page.getByRole('button', { name: 'Close tip' });
const set = (page: Page): Locator => post(page).locator('.kb-row-cover .dw-tune');
const curtain = (page: Page): Locator => post(page).locator('.kb-row-cover .dw-curtain-button');

async function open(page: Page, story: 'pile' | 'inks' | 'aired' | 'washed', size: { readonly width: number; readonly height: number }) {
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=e2e-tip-pile--${story}`);
  await expect(post(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await post(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
}
/** The next tip to show on the page is this one: read as it comes, not waited for. */
async function next(page: Page, words: string) {
  await expect(tip(page)).toHaveCount(1, { timeout: 5000 });
  expect(await tip(page).textContent()).toBe(words);
}
async function none(page: Page, why: string) {
  for (let t = 0; t < LONG_ENOUGH; t += 100) {
    expect(await tip(page).allTextContents(), why).toEqual([]);
    await page.waitForTimeout(100);
  }
}
const tuneIn = async (page: Page) => {
  await lockTheSet(page, set(page), SET);
  await expect(set(page)).toHaveCount(0, { timeout: 10_000 });
};
const openCurtain = async (page: Page) => {
  await curtain(page).click();
  await expect(post(page).locator('.kb-row-cover')).toHaveCount(0, { timeout: 10_000 });
};

test('a set over a curtain over a wall: the tips go from the outside in', async ({ page }) => {
  await open(page, 'pile', DESKTOP);
  await expect(set(page)).toBeVisible();
  await next(page, CHANNEL);
  await tuneIn(page);
  await next(page, CURTAIN);
  await openCurtain(page);
  await next(page, WALL);
});

test('at a phone\'s width, where the set\'s mark is folded into "+1", its tip stands at "+1", over the set, and the order goes on from the curtain', async ({ page }) => {
  await open(page, 'pile', PHONE);
  await expect(set(page)).toBeVisible();
  /* The strip's own, and not the ones in the set's picture of the row. */
  const more = post(page).locator('.kb-mark-more:not(.dw-tune .kb-mark-more)');
  await expect(more).toHaveAttribute('aria-label', '+1 more card played on this post');
  await next(page, CHANNEL);
  /* Over the cover, in the window, and by "+1": the ✕ is pressed as a finger would press it, so nothing lies over it. */
  await expect(page.locator('.kb-cue')).toHaveAttribute('data-kb-over', '');
  await expect(more).toHaveAttribute('data-kb-cued', '');
  const [cue, mark] = [(await page.locator('.kb-cue').boundingBox())!, (await more.boundingBox())!];
  expect(cue.x).toBeGreaterThanOrEqual(0);
  expect(cue.x + cue.width).toBeLessThanOrEqual(PHONE.width);
  expect(cue.x, 'the tip is over "+1"').toBeLessThanOrEqual(mark.x + mark.width / 2);
  expect(cue.x + cue.width, 'the tip is over "+1"').toBeGreaterThanOrEqual(mark.x + mark.width / 2);
  const gap = mark.y - (cue.y + cue.height);
  expect(gap, 'the tip is just above "+1"').toBeGreaterThanOrEqual(0);
  expect(gap, 'the tip is just above "+1"').toBeLessThan(16);
  await tuneIn(page);
  await next(page, CURTAIN);
  await openCurtain(page);
  await next(page, WALL);
});

test('at a phone\'s width the tip closed at "+1" does not come back at the mark when the strip widens', async ({ page }) => {
  await open(page, 'pile', PHONE);
  await next(page, CHANNEL);
  await closeTip(page).click();
  await none(page, 'the set\'s tip is closed, and the set is still over the post');
  await page.setViewportSize(DESKTOP);
  await expect(post(page).locator('.kb-mark[data-kb-card="tune-it-out"]').first()).toBeAttached();
  await none(page, 'the set\'s tip was closed at "+1"');
});

test('with the set\'s tip closed by its ✕, nothing under the set has a tip until the channel is found', async ({ page }) => {
  await open(page, 'pile', DESKTOP);
  await next(page, CHANNEL);
  await closeTip(page).click();
  await none(page, 'the set is still over the post');
  await tuneIn(page);
  await next(page, CURTAIN);
});

test('with nothing shut the tip is for the effect drawn on top, and closing it brings the wall\'s', async ({ page }) => {
  await open(page, 'inks', DESKTOP);
  await next(page, INK);
  await closeTip(page).click();
  await next(page, WALL);
});

for (const [story, what, over] of [['aired', 'smoke its author aired out', 'Part the smoke!'], ['washed', 'ink its author washed clean', INK]] as const) {
  test(`${what} is behind the wall under it: the wall's tip is first`, async ({ page }) => {
    await open(page, story, DESKTOP);
    await next(page, WALL);
    await closeTip(page).click();
    await next(page, over);
  });
}
