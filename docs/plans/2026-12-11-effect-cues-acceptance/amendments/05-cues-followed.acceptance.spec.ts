import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Each cued effect says when it is followed (the effect-cues plan, Task 6), on the front door through the browser: a scrub of
 * Whoops!'s ink, a strip of Autocorrect lifted and Below the Fold's bar pressed each end that card's cue for good, and the
 * door has no lesson: two different cards followed leave every other card's cue to show (amendment 05, the owner's call of
 * 2026-12-13). A case that expects a cue not to show first shows, on an untouched page, that the cue
 * is there to be kept away: a page with no cue at all would otherwise pass it.
 */
test.use({ bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';
const SCRUB = 'Scrub the goop!';
const PEEL = 'Peel the tape!';
const UNFOLD = 'Unfold the post!';
const CURTAIN = 'Open the curtain!';

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(DOOR);
  await expect(page.locator('.kb-front-door')).toBeVisible();
  await expect(page.locator('.kb-mark[data-kb-card="whoops"]').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const post = (page: Page, card: string): Locator => (card === 'below-the-fold'
  ? page.locator('article[data-kb-fold]').first()
  : page.locator('article').filter({ has: page.locator(`.kb-mark[data-kb-card="${card}"]`) }).first());
/**
 * Amendment 02: It's Curtains is scrolled to the window's top, not its middle. Below the Fold's post sits directly above it
 * on the front door, and centered, its fold bar is wholly in view too: the topmost cue in view shows first (the design's
 * section 6), so Below the Fold's would show in its place.
 */
async function scrollIn(page: Page, card: string) {
  await post(page, card).evaluate((el, top) => {
    el.scrollIntoView({ block: top ? 'start' : 'center' });
    if (!top && el.getBoundingClientRect().height > window.innerHeight) el.scrollIntoView({ block: 'start' });
  }, card === 'its-curtains');
}
const cue = (page: Page, words: string): Locator => page.getByText(words, { exact: true });
const closeButton = (page: Page): Locator => page.getByRole('button', { name: 'Close tip' });
const foldBar = (page: Page): Locator => page.getByRole('button', { name: /^(Show|Hide) post #\d+ by /u }).first();

/** A pointer drag back and forth across the middle of Whoops!'s ink, as a hand scrubs a stubborn core. */
async function scrub(page: Page) {
  const canvas = post(page, 'whoops').locator('.kb-whoops-ink').first();
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.47, y);
  await page.mouse.down();
  for (let pass = 0; pass < 6; pass++) await page.mouse.move(box.x + box.width * (pass % 2 === 0 ? 0.6 : 0.47), y, { steps: 20 });
  await page.mouse.up();
}
/** Autocorrect's top strip lifted: the pointer goes down on its end and is dragged along it, past its far end. */
async function lift(page: Page) {
  const hit = post(page, 'autocorrect').locator('.dw-ac-hit').first();
  await expect(hit).toBeVisible();
  const b = (await hit.boundingBox())!;
  const y = b.y + b.height / 2;
  await page.mouse.move(b.x + 4, y);
  await page.mouse.down();
  for (let s = 1; s <= 10; s++) { await page.mouse.move(b.x + 4 + (s * (b.width + 20)) / 10, y - s); await page.waitForTimeout(16); }
  await page.mouse.up();
}
async function neverShows(page: Page, words: string, ms: number) {
  for (let t = 0; t < ms; t += 250) {
    await page.waitForTimeout(250);
    expect(await cue(page, words).filter({ visible: true }).count(), `"${words}" showed`).toBe(0);
  }
}
/** On an untouched page, the cues named show when their posts come into view: the cue is there to be kept away. */
async function control(page: Page, ...cues: readonly (readonly [card: string, words: string])[]) {
  await open(page);
  for (const [card, words] of cues) {
    await scrollIn(page, card);
    await expect(cue(page, words), `the untouched ${card} cue shows`).toBeVisible({ timeout: 3000 });
  }
  await open(page);
}

test('Whoops!: a scrub across the ink, without pressing close, hides its cue within a second', async ({ page }) => {
  await open(page);
  await scrollIn(page, 'whoops');
  await expect(cue(page, SCRUB)).toBeVisible({ timeout: 3000 });
  await scrub(page);
  await expect(cue(page, SCRUB)).toBeHidden({ timeout: 1000 });
});

test('Autocorrect: a strip lifted within a second of arriving keeps its cue from showing', async ({ page }) => {
  await control(page, ['autocorrect', PEEL]);
  await scrollIn(page, 'autocorrect');
  await lift(page);
  await neverShows(page, PEEL, 3000);
});

test('Below the Fold: its bar pressed before the cue enters keeps the cue from showing', async ({ page }) => {
  await control(page, ['below-the-fold', UNFOLD]);
  await scrollIn(page, 'below-the-fold');
  await foldBar(page).click();
  await neverShows(page, UNFOLD, 3000);
});

test('one followed is not the lesson: after Whoops! is scrubbed, It\'s Curtains still shows its cue', async ({ page }) => {
  await open(page);
  await scrollIn(page, 'whoops');
  await scrub(page);
  await scrollIn(page, 'its-curtains');
  await expect(cue(page, CURTAIN)).toBeVisible({ timeout: 3000 });
});

test('two followed is no lesson on the door: after Whoops! is scrubbed and Below the Fold\'s bar pressed, It\'s Curtains and Autocorrect still show their cues', async ({ page }) => {
  await open(page);
  await scrollIn(page, 'whoops');
  await scrub(page);
  await scrollIn(page, 'below-the-fold');
  await foldBar(page).click();
  await scrollIn(page, 'its-curtains');
  await expect(cue(page, CURTAIN)).toBeVisible({ timeout: 3000 });
  await scrollIn(page, 'autocorrect');
  await expect(cue(page, PEEL)).toBeVisible({ timeout: 3000 });
});

test('a close is not a follow: after Whoops!\'s cue is closed and Below the Fold\'s bar pressed, It\'s Curtains still shows its cue', async ({ page }) => {
  await open(page);
  await scrollIn(page, 'whoops');
  await expect(cue(page, SCRUB)).toBeVisible({ timeout: 3000 });
  await closeButton(page).click();
  await scrollIn(page, 'below-the-fold');
  await foldBar(page).click();
  await scrollIn(page, 'its-curtains');
  await expect(cue(page, CURTAIN)).toBeVisible({ timeout: 3000 });
});
