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

/*
 * Back to a page that is short as it is drawn and gets its height after: the scroll is held until the page is tall enough for it, and is the reader's from
 * their first input (#2932). The Wardrobe holds a space of its own until its reads answer, and the welcome letter is short until its pictures and parts are in.
 */
/** Leaves by the menu's tab and comes Back, with the page then at rest. */
async function awayAndBack(page: Page, path: string, tab: string): Promise<void> {
  await page.locator(`nav[aria-label="Menu"] a[href="${tab}"]`).evaluate((el: HTMLElement) => el.click());
  await page.waitForURL(`**${tab}`);
  await atTop(page);
  await page.goBack();
  await page.waitForURL(`**${path}`);
}
/** Scrolls to the page's foot, the place a page that comes back short loses first. */
async function toFoot(page: Page): Promise<number> {
  await heightAtRest(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
  return scrollY(page);
}
/** The part of the Wardrobe that is there once its reads have answered, whatever the mask wears. */
const wardrobe = (page: Page) => page.getByRole('heading', { name: 'Shown on posts' });
/** Makes the Wardrobe's read take `ms`, as a slow line does. */
async function slowWardrobe(page: Page, ms: number): Promise<void> {
  await page.evaluate((wait) => {
    const fake = (globalThis as unknown as { __kbFake: { wardrobe: () => Promise<unknown> } }).__kbFake;
    const read = fake.wardrobe.bind(fake);
    fake.wardrobe = async () => { await new Promise((done) => setTimeout(done, wait)); return read(); };
  }, ms);
}

for (const { name, viewport } of [{ name: 'at a desk', viewport: { width: 1440, height: 500 } }, { name: "at a phone's width", viewport: { width: 390, height: 600 } }]) {
  test(`Back to the Wardrobe finds it where it was read, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/wardrobe');
    await expect(wardrobe(page)).toBeVisible();
    const read = await toFoot(page);
    await awayAndBack(page, '/wardrobe', '/alerts');
    await expect(wardrobe(page)).toBeVisible();
    await heightAtRest(page);
    await expect.poll(() => scrollY(page), 'Back finds the page where it was read').toBe(read);
  });
}

test('Back to the Wardrobe on a slow line, from a page far longer than it, finds it where it was read', async ({ page }) => {
  await page.goto('/wardrobe');
  await expect(wardrobe(page)).toBeVisible();
  const read = await toFoot(page);
  await slowWardrobe(page, 2500);
  await awayAndBack(page, '/wardrobe', '/guide');
  await expect(page.getByText('Loading the wardrobe.')).toBeVisible();
  await expect(wardrobe(page)).toBeVisible();
  await heightAtRest(page);
  await expect.poll(() => scrollY(page), 'Back finds the page where it was read').toBe(read);
});

test('a reader who scrolls while the Wardrobe loads keeps their own place', async ({ page }) => {
  await page.goto('/wardrobe');
  await expect(wardrobe(page)).toBeVisible();
  await toFoot(page);
  await slowWardrobe(page, 2500);
  await awayAndBack(page, '/wardrobe', '/alerts');
  await expect(page.getByText('Loading the wardrobe.')).toBeVisible();
  await page.mouse.move(700, 300);
  /* To the top of the wait, which is taller than this window and comes back scrolled. */
  await page.mouse.wheel(0, -2000);
  await expect.poll(() => scrollY(page)).toBe(0);
  await expect(page.getByText('Loading the wardrobe.'), 'the reader reached the top while it still loaded').toBeAttached();
  await expect(wardrobe(page)).toBeVisible();
  await heightAtRest(page);
  expect(await scrollY(page), 'the page is left at the top the reader scrolled to').toBe(0);
});

test('Back to the welcome letter finds it where it was read', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.locator('.kb-welcome')).toBeVisible();
  const read = await toFoot(page);
  await awayAndBack(page, '/welcome', '/alerts');
  await heightAtRest(page);
  await expect.poll(() => scrollY(page), 'Back finds the page where it was read').toBe(read);
});

/*
 * The Guide opened at a section brings the section's heading to the top, and again once the faces are in. Reached by Back it is where it was read instead,
 * past that heading (#2931); a link to the section still opens at its heading.
 */
test('Back to the Guide at a section finds it where it was read, and a link to a section opens at its heading', async ({ page }) => {
  await page.goto('/guide#classes');
  const top = () => page.locator('#classes').evaluate((el) => Math.round(el.getBoundingClientRect().top));
  await heightAtRest(page);
  const landed = await top();
  expect(landed, 'the section opens under the menu bar').toBeGreaterThanOrEqual(0);
  expect(landed, 'the section opens near the top').toBeLessThan(250);
  const heading = await scrollY(page);
  await page.evaluate(() => window.scrollBy(0, 282));
  await expect.poll(() => scrollY(page)).toBe(heading + 282);
  await awayAndBack(page, '/guide#classes', '/alerts');
  await heightAtRest(page);
  await expect.poll(() => scrollY(page), 'Back finds the Guide where it was read').toBe(heading + 282);
  /* Off to another section by the contents, and Back: the same place again, within the one page. */
  await page.locator('.kb-guide-toc a').last().evaluate((el: HTMLElement) => el.click());
  await expect.poll(() => scrollY(page)).toBeGreaterThan(heading + 1000);
  await heightAtRest(page);
  await page.goBack();
  await page.waitForURL('**/guide#classes');
  await expect.poll(() => scrollY(page), 'Back within the Guide finds the place too').toBe(heading + 282);
  /* The link itself, pressed again, still goes to the heading. */
  await page.locator('.kb-guide-toc a[href="/guide#classes"]').evaluate((el: HTMLElement) => el.click());
  await expect.poll(top, 'the link lands on the heading').toBe(landed);
});
