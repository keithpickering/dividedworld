import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';
import { obstacleCount, obstacleViolations, pageViolations, violations } from './axe.ts';

/**
 * The self-test of e2e/axe.ts's two passes (deterministic end-to-end plan, Task 10; design section 3). The story (e2e/axe-obstacle.board.stories.tsx) puts a 16 px button 2 px beside the
 * first post's permalink; its address says whether the button is marked `data-kb-obstacle` (`mark`) and named (`name`).
 * - unmarked: the forum's pass fails on target size (the small button is the forum's, judged as the forum is);
 * - marked: the forum's pass is clean (the obstacle is hidden from it, its layout kept);
 * - marked and unnamed: the obstacles' pass fails (a name is held there);
 * - marked and named: the obstacles' pass is clean (target size is let go there, and only there).
 * - an obstacle that pushes the forum aside (`push`: a marked spacer that leaves a forum button 2 px from the permalink) is still judged with the push in place: the forum's pass fails on the
 *   forum's button, and the obstacles' pass has nothing of the forum in it.
 */
test.use({ bypassCSP: true });

const STORY = '/?fixture=boards&story=e2e-axe-obstacle--crowded';

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`${STORY}${query}`);
  await expect(page.locator('.e2e-small, .e2e-pushed')).toBeVisible();
  /* The button's place was measured from the permalink's once the thread drew it: the thread is waited for on the engine's own signal (no card on this page; the frame's own decorations loop, so loops are let go). */
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
}

test('unmarked, the forum\'s pass fails on target size', async ({ page }) => {
  await open(page, '&crowd&name');
  const found = await pageViolations(page);
  expect(found.filter((v) => v.startsWith('target-size')).join('\n')).toContain('e2e-small');
});

test('marked, the forum\'s pass is clean', async ({ page }) => {
  await open(page, '&crowd&mark');
  expect(await obstacleCount(page), 'the story marks its button').toBeGreaterThan(0);
  expect(await pageViolations(page)).toEqual([]);
});

test('marked with no accessible name, the obstacles\' pass fails', async ({ page }) => {
  await open(page, '&crowd&mark');
  expect(await obstacleCount(page), 'the story marks its button').toBeGreaterThan(0);
  expect((await obstacleViolations(page)).join('\n')).toContain('button-name');
});

test('marked and named, the obstacles\' pass is clean (target size is its cost)', async ({ page }) => {
  await open(page, '&crowd&mark&name');
  expect(await obstacleCount(page), 'the story marks its button').toBeGreaterThan(0);
  expect(await obstacleViolations(page)).toEqual([]);
  expect(await pageViolations(page)).toEqual([]);
});

test('an obstacle that pushes the forum aside is judged with the push in place', async ({ page }) => {
  await open(page, '&crowd&push');
  expect(await obstacleCount(page), 'the story marks its spacer').toBeGreaterThan(0);
  const found = (await pageViolations(page)).filter((v) => v.startsWith('target-size')).join('\n');
  expect(found, 'the forum button the marked spacer pushed beside the permalink is found').toContain('e2e-pushed');
  expect(await obstacleViolations(page)).toEqual([]);
});

test('the forum\'s pass leaves the obstacle visible, so the obstacles\' pass after it still judges it', async ({ page }) => {
  await open(page, '&crowd&mark');
  expect(await obstacleCount(page), 'the story marks its button').toBeGreaterThan(0);
  await pageViolations(page);
  await expect(page.locator('.e2e-small'), 'pass 1 hid it only for its own run').toBeVisible();
  expect((await obstacleViolations(page)).join('\n')).toContain('button-name');
});

test('arm puts axe and its style in the document once, and again after a reload', async ({ page }) => {
  await open(page, '&crowd&mark&name');
  await violations(page);
  await violations(page);
  expect(await page.locator('#kb-axe-smoke').count(), 'one smoke style however many runs').toBe(1);
  await page.reload();
  /* The app rewrites its address once it is up, so the reloaded page is not the story: what is held is that the new document has no axe and no smoke style, and that a run arms it. */
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => 'axe' in window), 'a reloaded document has no axe yet').toBe(false);
  await violations(page);
  expect(await page.evaluate(() => 'axe' in window), 'and the run armed it').toBe(true);
  expect(await page.locator('#kb-axe-smoke').count()).toBe(1);
});

test('violations, the whole-page entry, runs the obstacles\' pass as well as the forum\'s', async ({ page }) => {
  await open(page, '&crowd&mark');
  expect(await obstacleCount(page), 'the story marks its button').toBeGreaterThan(0);
  expect((await violations(page)).join('\n')).toContain('button-name');
});

/**
 * The phone's shown toolbar, stuck to the window's top, covers part of whatever the page has scrolled under it: here the Divided logo, 22px tall, 75px down the page. That is let go, since a
 * scroll brings the logo out. Links that crowd each other on the same scrolled page are still found, and so is a link the bar covers at the page's top, where no
 * scroll clears it.
 */
test.describe('under the shown toolbar on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

  /** A link of the page's own, its top `below` the toolbar's foot (above it where negative). */
  const addLink = (page: Page, below: number, width: number, height: number): Promise<void> => page.evaluate(([y, w, h]) => {
    const link = Object.assign(document.createElement('a'), { href: '/', className: 'e2e-link', textContent: 'A link' });
    link.style.cssText = `position: absolute; left: 80px; top: ${document.querySelector('.kb-tb')!.getBoundingClientRect().bottom + window.scrollY + y}px; width: ${w}px; height: ${h}px; background: #fff; color: #000;`;
    document.body.append(link);
  }, [below, width, height] as const);
  const found = async (page: Page): Promise<string> => (await pageViolations(page)).filter((v) => v.startsWith('target-size')).join('\n');

  async function scrolledUnder(page: Page): Promise<void> {
    await open(page, '&crowd&mark&name');
    /* A scroll down slides the bar away and a scroll back up brings it out. */
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(page.locator('.kb-tb')).toHaveAttribute('data-kb-tb-hidden');
    await page.evaluate(() => window.scrollTo(0, 75));
    await expect(page.locator('.kb-tb')).not.toHaveAttribute('data-kb-tb-hidden');
    await settled(page, { loops: true });
    const [bar, logo] = await page.evaluate(() => ['.kb-tb', '.kb-logo'].map((s) => document.querySelector(s)!.getBoundingClientRect()).map((b) => ({ top: b.top, bottom: b.bottom })));
    expect(bar!.top, 'the bar is shown').toBe(0);
    expect(logo!.top, 'the logo\'s top is under the bar').toBeLessThan(bar!.bottom);
    expect(logo!.bottom, 'and its foot is out of it').toBeGreaterThan(bar!.bottom);
  }

  test('the logo a scroll put partly under the bar is let go', async ({ page }) => {
    await scrolledUnder(page);
    expect(await found(page)).toBe('');
  });

  test('two links of the page\'s own that crowd each other are found on the scrolled page', async ({ page }) => {
    await scrolledUnder(page);
    await addLink(page, 150, 120, 10);
    await addLink(page, 162, 120, 10);
    expect(await found(page)).toContain('e2e-link');
  });

  test('a link the bar covers at the page\'s top is found', async ({ page }) => {
    await open(page, '&crowd&mark&name');
    await addLink(page, -13, 120, 22);
    expect(await found(page)).toContain('e2e-link');
  });
});
