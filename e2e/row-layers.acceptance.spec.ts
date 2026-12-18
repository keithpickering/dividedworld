import { expect, test, type Page } from '@playwright/test';

/**
 * The engine's row layers carry the mark that brings the row's clip (docs/plans/2026-12-18-row-corners-plan.md, Task 1), read in the board
 * stories (`/?fixture=boards&story=...`): the cover (`.kb-row-cover`), the fill's layer (`.kb-row-layer`) and the landing's flood
 * (`.kb-landing-flood`) carry `data-kb-row-layer` and not `data-kb-leaves`; the landing's card layer (`.kb-landing-layer`) is unmarked and
 * flies free; the ORIGIN box's fill layer (Ad Flock) carries both, since the box draws its own corners. The flood lives a few hundred
 * milliseconds, so a MutationObserver added before the page loads watches for it and reads its attributes whenever it sees it.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 1120 } });

const STORY = (id: string) => `/?fixture=boards&story=${id}`;

/** Once the landing is over (no landing layer or flood in the page) and the element is drawn, reads the element's two marks. */
async function marksAfterLanding(page: Page, story: string, selector: string): Promise<{ layer: boolean; leaves: boolean }> {
  await page.goto(STORY(story));
  await expect(page.locator(selector).first()).toBeAttached({ timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 20_000 });
  const el = page.locator(selector).first();
  await expect(el).toBeAttached();
  return el.evaluate((e) => ({ layer: e.hasAttribute('data-kb-row-layer'), leaves: e.hasAttribute('data-kb-leaves') }));
}

test('boards-35-landing--curtains: the cover is marked as a row layer and does not leave', async ({ page }) => {
  expect(await marksAfterLanding(page, 'boards-35-landing--curtains', '[data-kb-post-row] > .kb-row-cover')).toEqual({ layer: true, leaves: false });
});

test('boards-35-landing--hot-box: the fill layer is marked as a row layer and does not leave', async ({ page }) => {
  expect(await marksAfterLanding(page, 'boards-35-landing--hot-box', '[data-kb-post-row] > .kb-row-layer')).toEqual({ layer: true, leaves: false });
});

test('boards-26-origin-effects--ad-flock: the ORIGIN box\'s layer is marked and leaves the clip', async ({ page }) => {
  await page.goto(STORY('boards-26-origin-effects--ad-flock'));
  const el = page.locator('.kb-origin-row > .kb-row-layer').first();
  await expect(el).toBeAttached({ timeout: 20_000 });
  expect(await el.evaluate((e) => ({ layer: e.hasAttribute('data-kb-row-layer'), leaves: e.hasAttribute('data-kb-leaves') }))).toEqual({ layer: true, leaves: true });
});

/** Watches the page from before it loads and records, per landing element, whether it was ever seen carrying each mark. */
async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = { flood: false, floodMarked: false, floodLeaves: false, layer: false, layerMarked: false, layerLeaves: false };
    (window as unknown as { __kbMarks: typeof seen }).__kbMarks = seen;
    const look = (): void => {
      const f = document.querySelector('[data-kb-post-row] > .kb-landing-flood');
      if (f) { seen.flood = true; if (f.hasAttribute('data-kb-row-layer')) seen.floodMarked = true; if (f.hasAttribute('data-kb-leaves')) seen.floodLeaves = true; }
      const l = document.querySelector('[data-kb-post-row] > .kb-landing-layer');
      if (l) { seen.layer = true; if (l.hasAttribute('data-kb-row-layer')) seen.layerMarked = true; if (l.hasAttribute('data-kb-leaves')) seen.layerLeaves = true; }
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
  });
}
const marks = (page: Page) => page.evaluate(() => (window as unknown as { __kbMarks: Record<string, boolean> }).__kbMarks);

test('boards-35-landing--salty: while the flood is up it is marked as a row layer and does not leave', async ({ page }) => {
  await watch(page);
  await page.goto(STORY('boards-35-landing--salty'));
  await page.waitForFunction(() => (window as unknown as { __kbMarks: { flood: boolean } }).__kbMarks.flood, null, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.kb-landing-flood') === null, null, { timeout: 20_000 });
  expect(await marks(page)).toMatchObject({ flood: true, floodMarked: true, floodLeaves: false });
});

test('[holds] boards-35-landing--salty: while the card\'s layer is up it is neither marked nor leaving, so the card flies free', async ({ page }) => {
  await watch(page);
  await page.goto(STORY('boards-35-landing--salty'));
  await page.waitForFunction(() => (window as unknown as { __kbMarks: { layer: boolean } }).__kbMarks.layer, null, { timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer') === null, null, { timeout: 20_000 });
  expect(await marks(page)).toMatchObject({ layer: true, layerMarked: false, layerLeaves: false });
});
