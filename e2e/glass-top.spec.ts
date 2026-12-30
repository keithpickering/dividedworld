import { expect, test, type Page } from '@playwright/test';
import { loadFaces } from './fonts.ts';
import { settled } from './settled.ts';

/**
 * Entering the glass from a board that was scrolled down: the glass page starts at its top (engine/ui/glass/Page.tsx), as a move between
 * two glass screens does, rather than opening as far down as the board had been read.
 */
test.use({ deviceScaleFactor: 1, viewport: { width: 1440, height: 500 } });

test('a glass page entered from a scrolled board starts at its top', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.locator('.kb-hud-avatar').click();
  await page.getByRole('menuitem', { name: 'My characters' }).click();
  await expect(page.locator('.kb-roster-card').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

/** Waits until the page's height is its own: a face that arrives after the scroll sets the words again (the Guide goes from 13,811 px to 12,188), and the page moves under the place just read (#2062). */
async function heightAtRest(page: Page): Promise<void> {
  await loadFaces(page);
  await settled(page, { loops: true });
}

/*
 * The world a crossing leaves stays where it was read while the other opens over it or closes off it (#1836): it is lifted out of the layout and
 * pinned at the window's scroll (engine/ui/glass/Held.tsx), and only the world arriving starts at its top. The scroll is the one the world was
 * drawn at, not what the window holds once it has been lifted out: the document is then only as tall as the world arriving, and the browser has
 * cut the scroll down to that. Read in the frame its exit is marked and at every frame until it has gone, a part of the world stands where it
 * stood when the move began.
 */
async function leavesInPlace(page: Page, world: 'board' | 'glass', part: string, move: () => Promise<void>): Promise<void> {
  const before = await page.locator(`.kb-world[data-kb-world="${world}"] ${part}`).first().evaluate((el) => el.getBoundingClientRect().top);
  await page.evaluate(({ world, part }) => {
    const seen: number[] = [];
    (window as unknown as { seen: number[] }).seen = seen;
    const el = document.querySelector(`.kb-world[data-kb-world="${world}"]`)!;
    new MutationObserver((_, watch) => {
      if (!el.hasAttribute('data-kb-exiting')) return;
      watch.disconnect();
      const read = () => {
        if (!el.isConnected) return;
        seen.push(el.querySelector(part)!.getBoundingClientRect().top);
        requestAnimationFrame(read);
      };
      read();
    }).observe(el, { attributes: true, attributeFilter: ['data-kb-exiting'] });
  }, { world, part });
  await move();
  await expect(page.locator(`.kb-world[data-kb-world="${world}"]`)).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.length, `the ${world} was read while it left`).toBeGreaterThan(0);
  expect(seen.map(Math.round), `the ${world} stood where it was scrolled at every frame of its exit`).toEqual(seen.map(() => Math.round(before)));
}

test('a board left for a short glass page stays where it was scrolled while the glass opens over it', async ({ page }) => {
  await page.goto('/b/general');
  await expect(page.locator('.kb-thread-list')).toBeVisible();
  await heightAtRest(page);
  await page.evaluate(() => window.scrollTo(0, Math.floor(document.documentElement.scrollHeight / 2)));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  /* Alerts is a short page, shorter than the board was scrolled. */
  await leavesInPlace(page, 'board', '.kb-thread-list', () => page.locator('.kb-world[data-kb-world="board"] a[href="/alerts"]').click());
  await expect.poll(() => page.evaluate(() => window.scrollY), 'the glass starts at its top').toBe(0);
});

test('a long glass page left for a board stays where it was scrolled while it closes', async ({ page }) => {
  await page.goto('/guide');
  const screen = page.locator('.kb-glass-screen');
  await expect(screen).toBeVisible();
  await heightAtRest(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(2000);
  /* The Strategy Guide is far longer than the board it closes back to; Escape is the glass's Back. */
  await leavesInPlace(page, 'glass', '.kb-glass-screen', () => page.keyboard.press('Escape'));
});

/*
 * Two glass pages that share a document (engine/ui/glass-routes.tsx) are one screen to the page's count and two pages to the player, so a move between them
 * starts at the top with focus on main as any other does (#2914), and the browser's Back still finds the page where it was read. Nothing in My log links
 * to the settlement's summary, so that pair's other way is engine/ui/glass/Page.test.tsx's alone. Back to the summary, which has no menu bar,
 * is checked here; Back to the pages with one is checked below.
 */
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
/** Scrolls partway down, as a reader does. */
async function readOn(page: Page): Promise<number> {
  await heightAtRest(page);
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(() => scrollY(page)).toBe(300);
  return 300;
}
async function atTop(page: Page): Promise<void> {
  await expect.poll(() => scrollY(page), 'the page starts at its top').toBe(0);
  await expect(page.getByRole('main')).toBeFocused();
}

test('Edit profile opened from a scrolled My characters starts at its top, and so does the way back', async ({ page }) => {
  await page.goto('/characters');
  await expect(page.locator('.kb-roster-card').first()).toBeVisible();
  await readOn(page);
  /* Pressed by its own click, since Playwright's would scroll the button into view first. */
  await page.getByRole('link', { name: 'Edit profile' }).first().evaluate((el: HTMLElement) => el.click());
  await page.waitForURL('**/characters/edit');
  await atTop(page);
  await readOn(page);
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Characters', exact: true }).evaluate((el: HTMLElement) => el.click());
  await page.waitForURL('**/characters');
  await atTop(page);
});

test('My log opened from a scrolled settlement summary starts at its top, and Back keeps the scroll', async ({ page }) => {
  await page.goto('/?fixture=boards&moment=09-settlement');
  await page.waitForURL('**/log/settlement');
  const open = page.getByRole('link', { name: 'Open my log' });
  await expect(open).toBeVisible();
  const read = await readOn(page);
  await open.evaluate((el: HTMLElement) => el.click());
  await page.waitForURL('**/log');
  await atTop(page);
  await page.goBack();
  await page.waitForURL('**/log/settlement');
  await expect.poll(() => scrollY(page), 'Back finds the summary where it was read').toBe(read);
});

/*
 * Back to a page with the menu bar: the bar brings its current tab into the strip as the page opens and as the tabs settle, and moves the strip
 * alone. It once moved the window too, up by about the bar's height, after the scroll was restored (#2922). So the window is read once the page
 * is at rest, and the tab is read to be whole in the strip.
 */
for (const { name, viewport } of [{ name: 'at a desk', viewport: { width: 1440, height: 500 } }, { name: "at a phone's width", viewport: { width: 390, height: 600 } }]) {
  test.describe(name, () => {
    test.use({ viewport });
    for (const { path, tab } of [{ path: '/characters', tab: 'Characters' }, { path: '/guide', tab: 'Guide' }, { path: '/settings', tab: 'Settings' }]) {
      test(`Back to ${path} finds it where it was read, with its tab in the strip`, async ({ page }) => {
        await page.goto(path);
        const menu = page.getByRole('navigation', { name: 'Menu' });
        const current = menu.getByRole('link', { name: tab, exact: true });
        await expect(current).toHaveAttribute('aria-current', 'page');
        const read = await readOn(page);
        await menu.getByRole('link', { name: 'Alerts', exact: true }).evaluate((el: HTMLElement) => el.click());
        await page.waitForURL('**/alerts');
        await atTop(page);
        await page.goBack();
        await page.waitForURL(`**${path}`);
        await expect(current).toHaveAttribute('aria-current', 'page');
        await heightAtRest(page);
        expect(await scrollY(page), 'Back finds the page where it was read').toBe(read);
        const out = await current.evaluate((el) => {
          const strip = el.closest('ul')!.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return Math.max(strip.left - r.left, r.right - strip.right);
        });
        expect(out, 'the current tab is whole in the strip').toBeLessThanOrEqual(1);
      });
    }
  });
}
