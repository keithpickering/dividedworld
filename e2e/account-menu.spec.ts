import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';

/**
 * What only a browser can tell of the HUD's account menu, beside its acceptance cases (account-menu.acceptance.spec.ts): the blank avatar
 * at the narrowest width and the largest text, beside each thing it stands with; the open menu at that size and over a toast; and the
 * browser's own Tab and modified click.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake; readonly __kbDemo: Demo };

const hud = (page: Page) => page.getByRole('region', { name: 'Game HUD' });
const account = (page: Page) => hud(page).getByRole('button', { name: /^Account menu/ });
const items = (page: Page) => page.getByRole('menuitem');

async function open(page: Page, width: number, height: number, path = '/b/general') {
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await expect(hud(page).getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
const textSize = (page: Page, size: string) => page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
const box = (at: Locator) => at.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, cut: el.scrollWidth - el.clientWidth };
});
type Box = Awaited<ReturnType<typeof box>>;
const apart = (a: Box, b: Box) => a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
function inside(b: Box, width: number, height: number, what: string) {
  expect(b.left, `${what}: left`).toBeGreaterThanOrEqual(-0.5);
  expect(b.top, `${what}: top`).toBeGreaterThanOrEqual(-0.5);
  expect(b.right, `${what}: right`).toBeLessThanOrEqual(width + 0.5);
  expect(b.bottom, `${what}: bottom`).toBeLessThanOrEqual(height + 0.5);
}
/** Whether the element is what is drawn at its own center. */
const onTop = (at: Locator) => at.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit !== null && el.contains(hit);
});

/** Signs in an account with no character; `unreadable` makes its characters' read fail. */
async function signInWithNone(page: Page, { unreadable = false } = {}) {
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate((fail) => {
    const { __kbFake: fake } = globalThis as E2eWindow;
    if (fail) fake.myCharacters = () => Promise.reject(new Error('down'));
    fake.signInAs(fake.seed.account('e2e-account-menu', { seasoned: true }));
  }, unreadable);
}

for (const [width, size] of [[320, '100'], [320, '200'], [390, '200'], [1440, '200']] as const) {
  for (const state of ['no character', 'characters unread'] as const) {
    test(`the blank avatar, ${width} wide, text ${size}%, ${state}: it and what it stands beside are whole and apart, and its menu fits`, async ({ page }) => {
      const height = width === 1440 ? 900 : 844;
      await open(page, width, height);
      await signInWithNone(page, { unreadable: state === 'characters unread' });
      const beside = state === 'no character'
        ? hud(page).getByRole('link', { name: 'Make a character' })
        : hud(page).locator('.kb-hud-failed');
      await expect(beside).toBeVisible();
      await expect(account(page)).toBeVisible();
      await textSize(page, size);
      await page.waitForTimeout(200);
      const [a, b] = [await box(account(page)), await box(beside)];
      inside(a, width, height, 'the avatar');
      inside(b, width, height, 'what it stands beside');
      expect(apart(a, b), `${JSON.stringify(a)} and ${JSON.stringify(b)}`).toBe(true);
      /* Its way out of the failed read stays whole and pressable. (The failed words' own scroll width counts the skewed button's lean, so the button's drawn box is read.) */
      const out = state === 'characters unread' ? hud(page).getByRole('button', { name: 'Try again' }) : beside;
      inside(await box(out), width, height, 'the way out');
      if (state === 'no character') expect(b.cut, 'its words are not cut across').toBeLessThanOrEqual(0);
      expect(await onTop(out)).toBe(true);
      expect(await onTop(account(page))).toBe(true);
      for (const other of ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts']) {
        const o = await box(page.locator(other));
        expect(apart(a, o), `the avatar is clear of ${other}`).toBe(true);
        expect(apart(b, o), `what it stands beside is clear of ${other}`).toBe(true);
      }
      await account(page).click();
      await expect(items(page)).toHaveCount(2);
      inside(await box(page.getByRole('menu')), width, height, 'the menu');
      for (const item of await items(page).all()) expect(await onTop(item)).toBe(true);
    });
  }
}

test('the menu at 320 wide and 200% text, with a failure under it, is inside the window and can be dismissed', async ({ page }) => {
  await open(page, 320, 568);
  await signInWithNone(page);
  await page.evaluate(() => { (globalThis as E2eWindow).__kbFake.signOut = () => Promise.reject(new Error('down')); });
  await textSize(page, '200');
  await account(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  const told = hud(page).getByRole('alert').filter({ hasText: 'Signing out could not be done right now; try again.' });
  await expect(told).toBeVisible();
  inside(await box(page.locator('.kb-account-pop')), 320, 568, 'the popover');
  await page.keyboard.press('Escape');
  await expect(told).toHaveCount(0);
  await expect(account(page)).toBeFocused();
});

/* On a phone alone: on a wide window the toasts stand at the other side and never meet the menu. */
test('at 390 by 844 the open menu is drawn over a toast', async ({ page }) => {
  await open(page, 390, 844);
  await page.waitForFunction(() => '__kbDemo' in globalThis);
  await page.evaluate(async () => {
    const { __kbFake: fake, __kbDemo: demo } = globalThis as E2eWindow;
    const [first] = await fake.acts(demo.thread, 1, 1);
    fake.seed.alert(demo.me, { kind: 'ruling', act: first!.id, character: demo.characters.pipewrench, sub: 'warning' });
  });
  await expect(page.locator('.kb-toast').first()).toBeVisible({ timeout: 10_000 });
  await account(page).click();
  await expect(items(page)).toHaveCount(3);
  expect(apart(await box(page.getByRole('menu')), await box(page.locator('.kb-toast').first())), 'the two meet').toBe(false);
  for (const item of await items(page).all()) expect(await onTop(item), await item.innerText()).toBe(true);
});

test('Tab from the open menu closes it and goes on from the avatar', async ({ page }) => {
  await open(page, 1440, 900);
  await account(page).focus();
  await page.keyboard.press('Tab');
  const next = await page.evaluate(() => document.activeElement!.outerHTML);
  await account(page).click();
  await expect(items(page).first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement!.outerHTML)).toBe(next);
});

/*
 * What makes a modified press open a tab is that the item is a real link and the page leaves the press to the browser. The tab itself is not
 * waited for: twice in CI the browser reported none within 30 seconds for a press that was left to it (#2846).
 */
test('a modified click on My characters is left to the browser, and leaves this page', async ({ page }) => {
  await open(page, 1440, 900);
  await account(page).click();
  await page.evaluate(() => {
    document.addEventListener('click', (e) => { setTimeout(() => {
      const link = (e.target as Element).closest('a');
      document.documentElement.dataset.pressed = `${link?.getAttribute('href') ?? 'no link'}, ${e.ctrlKey || e.metaKey ? 'modified' : 'plain'}, ${e.defaultPrevented ? 'prevented' : 'left to the browser'}`;
    }); }, true);
  });
  await page.getByRole('menuitem', { name: 'My characters' }).click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('html')).toHaveAttribute('data-pressed', '/characters, modified, left to the browser');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(account(page)).toBeFocused();
  expect(new URL(page.url()).pathname).toBe('/b/general');
});

/** Whether the element stands whole in the popover's view; `start` asks only that its top does, for one taller than the view. */
const inView = (at: Locator, start = false) => at.evaluate((el, startOnly) => {
  const view = el.closest('.kb-account-pop')!.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const bottom = startOnly && r.height > view.height ? r.top : r.bottom;
  return r.top >= view.top - 0.5 && bottom <= view.bottom + 0.5;
}, start);

test('a menu that scrolls brings the item the keys reach into its view, and leaves the page where it is', async ({ page }) => {
  /* 559 wide is the widest short window the HUD stays at the foot of (engine/ui/glass/side.ts); beside the rail the menu has the window's height and does not scroll. */
  await open(page, 559, 320);
  await textSize(page, '200');
  await account(page).focus();
  await page.keyboard.press('Enter');
  await expect(items(page).first()).toBeFocused();
  expect(await page.locator('.kb-account-pop').evaluate((el) => el.scrollHeight > el.clientHeight), 'the menu scrolls here').toBe(true);
  const scrolled = await page.evaluate(() => window.scrollY);
  for (const [key, name] of [['End', 'Sign out'], ['Home', 'My characters'], ['ArrowDown', 'Settings'], ['ArrowDown', 'Sign out'], ['ArrowDown', 'My characters'], ['ArrowUp', 'Sign out']] as const) {
    await page.keyboard.press(key);
    const item = page.getByRole('menuitem', { name });
    await expect(item).toBeFocused();
    expect(await inView(item, true), `${name} is in view after ${key}`).toBe(true);
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
});

/* Above the foot HUD the menu scrolls at 559; beside the rail, at 844 by 390, it has the window's height. */
for (const [width, height] of [[559, 320], [844, 390]] as const) {
  test(`a failure under a menu that scrolls is brought into view at ${width} by ${height}`, async ({ page }) => {
    await open(page, width, height);
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(() => { (globalThis as E2eWindow).__kbFake.signOut = () => Promise.reject(new Error('down')); });
    await textSize(page, '200');
    await account(page).focus();
    await page.keyboard.press('Enter');
    await expect(items(page).first()).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const told = page.locator('.kb-account-refusal');
    await expect(told).toBeVisible();
    await expect.poll(() => inView(told, true)).toBe(true);
  });
}

test('the window narrowed until the avatar is gone closes its menu, and Esc is the page\'s again', async ({ page }) => {
  await open(page, 390, 844);
  await account(page).click();
  await expect(items(page).first()).toBeFocused();
  await page.setViewportSize({ width: 360, height: 844 });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('.kb-account-pop')).toHaveCount(0);
  await expect(hud(page).getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL((url) => url.pathname === '/characters');
});

test('a failure with the avatar gone is still told, inside the window', async ({ page }) => {
  await open(page, 390, 844);
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const w = globalThis as E2eWindow & { kbFail?: () => void };
    w.__kbFake.signOut = () => new Promise((_, no) => { w.kbFail = () => no(new Error('down')); });
  });
  await account(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.setViewportSize({ width: 360, height: 844 });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.evaluate(() => (globalThis as unknown as { kbFail: () => void }).kbFail());
  const told = page.locator('.kb-account-refusal');
  await expect(told).toBeVisible();
  inside(await box(page.locator('.kb-account-pop')), 360, 844, 'the failure');
  expect(await onTop(told)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(told).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === '/b/general');
});

/* The menu goes with the board: what its sign-out came to is told by the page the player has gone on to, or the next that can. */
const FAILED = 'Signing out could not be done right now; try again.';
async function signOutThen(page: Page, to: string, path: string) {
  await open(page, 1440, 900);
  await page.evaluate(() => {
    const w = globalThis as unknown as { __kbFake: Fake; kbFail: () => void };
    w.__kbFake.signOut = () => new Promise((_, no) => { w.kbFail = () => no(new Error('down')); });
  });
  await account(page).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('menuitem', { name: to }).click();
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(hud(page)).toHaveCount(0);
  return () => page.evaluate(() => (globalThis as unknown as { kbFail: () => void }).kbFail());
}

test('a sign-out that fails once the player is in Settings is told there, and not again on the board', async ({ page }) => {
  const fail = await signOutThen(page, 'Settings', '/settings');
  await fail();
  await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible();
  await page.goBack();
  await expect(account(page)).toBeVisible();
  await expect(page.getByText(FAILED)).toHaveCount(0);
});

test('one that fails on My characters waits, and is told above the avatar on the board', async ({ page }) => {
  const fail = await signOutThen(page, 'My characters', '/characters');
  await fail();
  await page.goBack();
  await expect(page.locator('.kb-account-refusal')).toHaveText(FAILED);
  await page.keyboard.press('Escape');
  await expect(page.locator('.kb-account-refusal')).toHaveCount(0);
});

/* With motion the page that is going is held beside the one that comes (glass/Held.tsx), so a failure could be told by both, or go with the first. */
test.describe('with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a failure told in Settings is not drawn by the board the player goes back to, not even as the glass closes', async ({ page }) => {
    const fail = await signOutThen(page, 'Settings', '/settings');
    await fail();
    await expect(page.getByRole('alert').filter({ hasText: FAILED })).toBeVisible();
    await page.evaluate(() => {
      new MutationObserver(() => { if (document.querySelector('.kb-account-refusal')) document.documentElement.dataset.toldAgain = ''; })
        .observe(document.body, { subtree: true, childList: true });
    });
    await page.goBack();
    await expect(account(page)).toBeVisible();
    await expect(page.locator('[data-kb-exiting]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-told-again');
  });

  test('one that comes as Settings closes is told on the board, and stands once the glass has gone', async ({ page }) => {
    await signOutThen(page, 'Settings', '/settings');
    /* Failed in the page as the glass starts to go, so the crossing cannot end first. */
    await page.evaluate(() => {
      const w = globalThis as unknown as { kbFail: () => void };
      const watch = new MutationObserver(() => {
        if (!document.querySelector('[data-kb-world="glass"][data-kb-exiting]')) return;
        watch.disconnect();
        document.documentElement.dataset.failedLeaving = '';
        w.kbFail();
      });
      watch.observe(document.body, { subtree: true, childList: true, attributes: true });
      history.back();
    });
    await expect(page.locator('html')).toHaveAttribute('data-failed-leaving');
    await expect(page.locator('[data-kb-exiting]')).toHaveCount(0);
    await expect(page.locator('.kb-account-refusal')).toHaveText(FAILED);
  });
});
