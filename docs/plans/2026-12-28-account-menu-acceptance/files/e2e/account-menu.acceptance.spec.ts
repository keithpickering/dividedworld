import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The avatar's account menu (docs/plans/2026-12-28-account-menu-plan.md, Task 3, cases 10 to 13), read in the end-to-end build on the
 * demo world at `/b/general`. Cases 1 to 9 are engine/ui/frame/account-menu.acceptance.test.tsx. A size is an element's own, read with
 * its skew transform taken off for the moment of the reading; whether it is inside the window is read from its box as drawn.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

/** Two layout units: Chrome snaps layout boxes to 1/64 px. */
const NEAR = 2 / 64;
/** How long a control that is not there is waited for: well under a test's own limit, so its absence fails an assertion. */
const SOON = { timeout: 5_000 };

const hud = (page: Page) => page.getByRole('region', { name: 'Game HUD' });
/** A banned mask's button goes on to say until when, so the name is matched from its start. */
const account = (page: Page) => hud(page).getByRole('button', { name: /^Account menu/ });

const raf2 = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/b/general');
  await expect(hud(page).getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Signs in an account with no character, one that has seen the welcome (a new one would be sent to /welcome). */
async function signInWithNoCharacter(page: Page): Promise<void> {
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const { __kbFake: fake } = globalThis as unknown as { __kbFake: { signInAs(id: string): void; seed: { account(name: string, options: { seasoned: boolean }): string } } };
    fake.signInAs(fake.seed.account('e2e-account-menu', { seasoned: true }));
  });
}

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const read = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
};
const drawn = (at: Locator): Promise<Box> => at.evaluate(read);
/** The element's box with its own transform off. */
const own = (at: Locator): Promise<Box> => at.evaluate((el) => {
  const e = el as HTMLElement;
  const was = { transform: e.style.transform, transition: e.style.transition };
  /* Its transition is off too, so the box is read at once where it stands, not on its way there. */
  e.style.transition = 'none';
  e.style.transform = 'none';
  const r = e.getBoundingClientRect();
  e.style.transform = was.transform;
  void e.offsetWidth;
  e.style.transition = was.transition;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

function inside(b: Box, width: number, height: number, what: string): void {
  expect(b.width, `${what} has a width`).toBeGreaterThan(0);
  expect(b.height, `${what} has a height`).toBeGreaterThan(0);
  expect(b.left, `${what}: its left edge`).toBeGreaterThanOrEqual(-NEAR);
  expect(b.top, `${what}: its top edge`).toBeGreaterThanOrEqual(-NEAR);
  expect(b.right, `${what}: its right edge`).toBeLessThanOrEqual(width + NEAR);
  expect(b.bottom, `${what}: its bottom edge`).toBeLessThanOrEqual(height + NEAR);
}

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`10. it fits at ${width} by ${height}: the open menu is inside the window and above the avatar, its items are 44px tall and on top, and the HUD's height does not change`, async ({ page }) => {
    await open(page, width, height);
    await expect(account(page)).toBeVisible(SOON);
    const closed = (await drawn(hud(page))).height;
    await account(page).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible(SOON);
    await raf2(page);
    const box = await drawn(menu);
    inside(box, width, height, 'the menu');
    expect(box.bottom, 'the menu stands above the avatar').toBeLessThanOrEqual((await drawn(account(page))).top + NEAR);
    const items = menu.getByRole('menuitem');
    await expect(items).toHaveCount(3);
    for (const item of await items.all()) {
      const name = await item.innerText();
      expect((await own(item)).height, `${name} is at least 44px tall`).toBeGreaterThanOrEqual(44 - NEAR);
      const onTop = await item.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return at !== null && el.contains(at);
      });
      expect(onTop, `${name} is what is drawn at its own center`).toBe(true);
    }
    expect(Math.abs((await drawn(hud(page))).height - closed), 'the HUD is as tall open as closed').toBeLessThanOrEqual(NEAR);
  });
}

test('11. narrow phones: at 360px, with a character, no Account menu button is shown [holds]', async ({ page }) => {
  await open(page, 360, 844);
  await expect(hud(page).getByRole('combobox', { name: 'Posting as' })).toBeVisible();
  await raf2(page);
  await expect(account(page).filter({ visible: true })).toHaveCount(0);
});

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`12. Menu is unchanged at ${width} by ${height}: the HUD's Menu button opens /characters [holds]`, async ({ page }) => {
    await open(page, width, height);
    await hud(page).getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/characters');
  });
}

for (const [width, height] of [[320, 844], [1440, 900]] as const) {
  test(`13. the blank avatar fits at ${width} by ${height}: it and "Make a character" are both shown, inside the window, and do not overlap`, async ({ page }) => {
    await open(page, width, height);
    await signInWithNoCharacter(page);
    const make = hud(page).getByRole('link', { name: 'Make a character' });
    await expect(make).toBeVisible();
    await expect(account(page)).toBeVisible(SOON);
    await raf2(page);
    inside(await drawn(account(page)), width, height, 'the Account menu button');
    inside(await drawn(make), width, height, 'Make a character');
    const [a, b] = [await own(account(page)), await own(make)];
    const apart = a.right <= b.left + NEAR || b.right <= a.left + NEAR || a.bottom <= b.top + NEAR || b.bottom <= a.top + NEAR;
    expect(apart, `the two overlap: ${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true);
  });
}
