/**
 * Turning the phone beyond its acceptance cases (landscape-turn.acceptance.spec.ts; docs/plans/2026-12-30-landscape-phone-plan.md,
 * Task 9; engine/ui/glass/turn.ts): a tall post, the Lens, the fields typed in, a permalink and a page read during the turn, a page with no
 * posts, the reader's own wheel, and turning again and again. A is 844 by 390 and upright 390 by 844.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const UPRIGHT: Size = { width: 390, height: 844 };
const THREAD = '/?fixture=boards&moment=03-react';
const LENS = '/?fixture=boards&story=boards-01-lens--lens-whoops-who';

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
/* Past the hold, and past the wait a place is kept after. */
const rest = (page: Page) => page.waitForTimeout(400);

async function open(page: Page, window: Size, url = THREAD): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator('article[id^=post-]').first()).toBeVisible();
  await settle(page);
}
/* The same document goes to another address of the app. */
const go = (page: Page, path: string) => page.evaluate((to) => {
  history.pushState(null, '', to);
  dispatchEvent(new PopStateEvent('popstate'));
}, path);
const threadPath = (page: Page) => page.evaluate(() => location.pathname);
async function turn(page: Page, to: Size): Promise<void> {
  await page.setViewportSize(to);
  await rest(page);
}

const top = (post: Locator) => post.evaluate((e) => e.getBoundingClientRect().top);
const bars = (page: Page) => page.evaluate(() => {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--kb-toolbar-height').trim();
  const h = parseFloat(value) || 0;
  return value.endsWith('rem') ? h * parseFloat(getComputedStyle(document.documentElement).fontSize) : h;
});
/* How far a post stands below the bars. */
const below = async (page: Page, id: string) => await top(page.locator(`#${id}`)) - await bars(page);
/* Scrolls until `selector`'s top stands `by` below the bars, and lets the place be kept. */
async function standAt(page: Page, selector: string, by: number): Promise<void> {
  await page.evaluate(([s, to]) => window.scrollBy(0, document.querySelector(s as string)!.getBoundingClientRect().top - (to as number)), [selector, by + await bars(page)] as const);
  await rest(page);
}
async function still(page: Page, what: () => Promise<number>): Promise<void> {
  const first = await what();
  await page.waitForTimeout(600);
  expect(Math.abs(await what() - first), 'it moved again').toBeLessThanOrEqual(1);
}

test('a tall post whose top is above the bars keeps the same share of itself above them, both ways', async ({ page }) => {
  await open(page, A);
  await standAt(page, '#post-41', -150);
  const at = async () => (await bars(page) - await top(page.locator('#post-41'))) / await page.locator('#post-41').evaluate((e) => e.getBoundingClientRect().height);
  expect(await at()).toBeGreaterThan(0);
  const before = await at();
  await turn(page, UPRIGHT);
  expect(Math.abs(await at() - before)).toBeLessThanOrEqual(0.02);
  await turn(page, A);
  expect(Math.abs(await at() - before)).toBeLessThanOrEqual(0.02);
});

/* Post 41 or 42 is to stand clear of the bars and of the Lens, whichever way the Lens stands. */
async function clearOfLens(page: Page, id: string): Promise<void> {
  await expect.poll(async () => page.evaluate(([post, foot]) => {
    const r = document.querySelector(`#${post}`)!.getBoundingClientRect();
    const lens = document.querySelector('.kb-float')!.getBoundingClientRect();
    const sheet = document.documentElement.getAttribute('data-kb-float') === 'sheet';
    /* Beside the page the post is left of it; under the page, its top part is above it. */
    const seen = sheet ? Math.min(r.bottom, lens.top) - Math.max(r.top, foot as number) : Math.min(r.bottom, window.innerHeight) - Math.max(r.top, foot as number);
    return seen >= 40 && (sheet || r.right <= lens.left + 1) ? 'clear' : `${post} ${r.top}..${r.bottom}, Lens from ${lens.top} / ${lens.left}`;
  }, [id, await bars(page)] as const)).toBe('clear');
  await still(page, () => top(page.locator(`#${id}`)));
}

async function openLens(page: Page): Promise<void> {
  await page.setViewportSize(UPRIGHT);
  await page.goto(LENS);
  await expect(page.locator('.kb-float')).toBeVisible();
  await rest(page);
}

/* Some browsers move the window by themselves to hold what is in view as the page above it grows, and some do not. */
for (const anchoring of ['auto', 'none']) {
  test(`the Lens open on post 41 keeps it in view, turned to A and back, with the browser's scroll anchoring ${anchoring}`, async ({ page }) => {
    await openLens(page);
    await page.addStyleTag({ content: `:root { overflow-anchor: ${anchoring}; }` });
    for (const to of [A, UPRIGHT, A, UPRIGHT]) {
      await turn(page, to);
      await clearOfLens(page, 'post-41');
    }
  });
}

test('a Lens on a post far down a page keeps that post in view, turned upright, where the browser does not anchor the scroll', async ({ page }) => {
  await open(page, A);
  await go(page, `${await threadPath(page)}?page=1`);
  await expect(page.locator('#post-19')).toBeAttached();
  await page.addStyleTag({ content: ':root { overflow-anchor: none; }' });
  await standAt(page, '#post-19', 20);
  await page.locator('#post-19').getByRole('button', { name: 'Report', exact: true }).press('Enter');
  await expect(page.locator('.kb-float')).toBeVisible();
  await rest(page);
  for (const to of [UPRIGHT, A, UPRIGHT]) {
    await turn(page, to);
    await clearOfLens(page, 'post-19');
  }
});

test('words typed in the Report form survive the turn both ways, focus stays, and the field is in view', async ({ page }) => {
  await open(page, A);
  await page.locator('#post-42').getByRole('button', { name: 'Report', exact: true }).press('Enter');
  const words = page.locator('.kb-float textarea');
  await words.fill('words held across a turn');
  await words.focus();
  for (const to of [UPRIGHT, A, UPRIGHT]) {
    await turn(page, to);
    await expect(words).toBeFocused();
    await expect(words).toHaveValue('words held across a turn');
    await expect(words).toBeInViewport({ ratio: 0.9 });
    await clearOfLens(page, 'post-42');
  }
});

test('words typed in a post being edited survive the turn both ways, focus stays, and the field is in view above the HUD', async ({ page }) => {
  await open(page, A);
  await go(page, `${await threadPath(page)}?page=2`);
  const post = page.locator('article[id^=post-]', { has: page.getByRole('button', { name: 'Edit', exact: true }) }).first();
  await post.getByRole('button', { name: 'Edit', exact: true }).press('Enter');
  const words = page.locator('article[id^=post-] textarea').first();
  await words.fill('an edit held across a turn');
  await words.focus();
  await rest(page);
  for (const to of [UPRIGHT, A]) {
    await turn(page, to);
    await expect(words).toBeFocused();
    await expect(words).toHaveValue('an edit held across a turn');
    await expect.poll(() => words.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const hud = document.querySelector('.kb-hud')!.getBoundingClientRect();
      const foot = document.documentElement.getAttribute('data-kb-hud') === 'side' ? innerHeight : hud.top;
      return r.top >= -1 && r.bottom <= foot + 1;
    })).toBe(true);
  }
});

test('a reply box left behind with its focus and its words does not take the reader from the post they scrolled to', async ({ page }) => {
  await open(page, UPRIGHT);
  const words = page.getByRole('textbox', { name: 'Your reply' });
  await words.fill('typed, and then a post is read again');
  await standAt(page, '#post-41', 20);
  await expect(words).not.toBeInViewport();
  for (const to of [A, UPRIGHT]) {
    await turn(page, to);
    expect(Math.abs(await below(page, 'post-41') - 20)).toBeLessThanOrEqual(2);
    await expect(words).toBeFocused();
    await expect(words).toHaveValue('typed, and then a post is read again');
  }
});

test('a permalink the thread lands at right after a turn stands, not the old place', async ({ page }) => {
  await open(page, A);
  await go(page, `${await threadPath(page)}?page=1`);
  await expect(page.locator('#post-3')).toBeAttached();
  await standAt(page, '#post-3', 20);
  const path = await threadPath(page);
  await page.setViewportSize(UPRIGHT);
  await go(page, `${path}?page=1#post-12`);
  await rest(page);
  await expect(page.locator('#post-12')).toBeInViewport();
  const landed = await top(page.locator('#post-12'));
  expect(landed).toBeGreaterThanOrEqual(0);
  expect(landed).toBeLessThan(200);
  await still(page, () => top(page.locator('#post-12')));
});

test('the next page read during a turn keeps the post', async ({ page }) => {
  await open(page, A);
  await go(page, `${await threadPath(page)}?page=1`);
  await expect(page.locator('#post-20')).toBeAttached();
  await standAt(page, '#post-19', 30);
  await page.getByRole('link', { name: 'Continue to page 2' }).evaluate((a) => (a as HTMLElement).click());
  await page.setViewportSize(UPRIGHT);
  await rest(page);
  await expect(page.locator('#post-21')).toBeAttached();
  expect(Math.abs(await below(page, 'post-19') - 30)).toBeLessThanOrEqual(24);
});

for (const path of ['/settings', '/guide']) {
  test(`${path}, a page with no posts, keeps its share of its height both ways`, async ({ page }) => {
    await page.setViewportSize(A);
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await rest(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight * 0.3));
    await rest(page);
    const share = () => page.evaluate(() => scrollY / document.documentElement.scrollHeight);
    const before = await share();
    expect(before).toBeGreaterThan(0.1);
    for (const to of [UPRIGHT, A]) {
      await turn(page, to);
      expect(Math.abs(await share() - before)).toBeLessThanOrEqual(0.02);
    }
  });
}

test('the reader\'s own wheel right after the turn is not fought', async ({ page }) => {
  await open(page, A);
  await standAt(page, '#post-42', 10);
  await page.setViewportSize(UPRIGHT);
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, -300);
  await rest(page);
  expect(await below(page, 'post-42')).toBeGreaterThan(200);
});

test('turning upright and back three times does not creep', async ({ page }) => {
  await open(page, A);
  await standAt(page, '#post-42', 10);
  const start = await page.evaluate(() => scrollY);
  for (let i = 0; i < 3; i += 1) {
    await turn(page, UPRIGHT);
    expect(Math.abs(await below(page, 'post-42') - 10), 'upright').toBeLessThanOrEqual(2);
    await turn(page, A);
    expect(Math.abs(await page.evaluate(() => scrollY) - start), 'back at A').toBeLessThanOrEqual(2);
  }
});
