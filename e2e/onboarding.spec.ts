import { expect, test, type Page } from '@playwright/test';
import { focusedIndicator } from './focus.ts';
import type { Fake } from '../engine/ui/data/fake.ts';
import { finishWelcome, flipSession, signInUnseasoned, signInUnseasonedOnBoard, TOUR_TITLES, walkTour } from './onboarding.ts';

/**
 * The unseasoned path: a new account's welcome, the HUD tour's spotlight walked as a player walks it (real clicks, the keyboard),
 * skipped, replayed from Settings. A page reload cannot be the memory check against the fake: it forgets its world on a reload and
 * signs in the seasoned demo player, who has no tip to show. So "it stays skipped" is read by flipping the session (signed out and in
 * again, e2e/onboarding.ts's flipSession), which makes the page read the account's preferences afresh, and by Settings' Tips switch.
 */
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }] as const;
const tip = (page: Page, title: string) => page.getByRole('dialog', { name: title });
/** After a session flip: Settings' Tips switch reads off, and back on the board, once its HUD is there, no tip is open. */
async function expectSkippedAfterFlip(page: Page): Promise<void> {
  await flipSession(page, page.getByRole('region', { name: 'Game HUD' }));
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: 'Tips' })).not.toBeChecked();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Back to the board' }).click();
  await expect(page.getByRole('region', { name: 'Game HUD' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
const inside = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('a new account is sent to the welcome, and finishing it returns to the board', async ({ page }) => {
      await signInUnseasoned(page);
      expect(new URL(page.url()).pathname).toBe('/welcome');
      await finishWelcome(page);
      expect(new URL(page.url()).pathname).toBe('/');
    });

    test('the first step is a dialog with focus inside; Got it walks every step "n of N"; the last closes the tour', async ({ page }) => {
      await signInUnseasonedOnBoard(page);
      expect(await inside(page)).toBe(true);
      await walkTour(page);
    });

    test('Escape skips the rest, and the account stays skipped (Tips reads off) after the session is read again', async ({ page }) => {
      await signInUnseasonedOnBoard(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      /* Nothing to wait for but an absence, so a later step is given a moment to wrongly appear. */
      await page.waitForTimeout(500);
      for (const later of TOUR_TITLES.slice(1)) await expect(tip(page, later)).toHaveCount(0);
      await expectSkippedAfterFlip(page);
    });

    test('Skip all tips closes the tour, and Tips reads off after the session is read again', async ({ page }) => {
      await signInUnseasonedOnBoard(page);
      await tip(page, TOUR_TITLES[0]).getByRole('button', { name: 'Skip all tips' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expectSkippedAfterFlip(page);
    });

    test('Replay the HUD tour in Settings brings the first step back, and every step is reached again', async ({ page }) => {
      await signInUnseasonedOnBoard(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('region', { name: 'Game HUD' }).getByRole('button', { name: 'Menu', exact: true }).click();
      await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Replay the HUD tour' }).click();
      await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Back to the board' }).click();
      await walkTour(page);
    });

    test('keyboard: Tab stays inside the dialog, and Enter on Got it advances', async ({ page }) => {
      await signInUnseasonedOnBoard(page);
      for (let i = 0; i < 6; i += 1) {
        await page.keyboard.press('Tab');
        expect(await inside(page), `Tab press ${i + 1} left the dialog`).toBe(true);
      }
      await page.keyboard.press('Shift+Tab');
      expect(await inside(page)).toBe(true);
      await page.getByRole('button', { name: 'Got it' }).focus();
      expect((await focusedIndicator(page))?.visible).toBe(true);
      await page.keyboard.press('Enter');
      await expect(tip(page, TOUR_TITLES[1])).toBeVisible();
      expect(await inside(page)).toBe(true);
    });
  });
}

test.describe('the spotlight fade, as the marker reads it', () => {
  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('data-kb-fade is none and the overlay is fully opaque on the first read', async ({ page }) => {
      await signInUnseasoned(page);
      await finishWelcome(page);
      const overlay = page.locator('.kb-tips');
      await expect(overlay).toHaveAttribute('data-kb-fade', 'none');
      /* One read, on purpose: a fade that ran for even a frame would show an opacity below 1 here, and a retrying assertion would wait it out. */
      expect(await overlay.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    });
  });
  test('without it, data-kb-fade is in', async ({ page }) => {
    await signInUnseasonedOnBoard(page);
    await expect(page.locator('.kb-tips')).toHaveAttribute('data-kb-fade', 'in');
  });
});

/*
 * The staff tip (docs/plans/2026-11-29-staff-tip-design.md): the first staff post's office bar fully in view in a thread, with the staff on, asks a
 * dialog pointed at that bar, once. The fake's settings have the staff on (the divided-world default). The thread is seeded while the page stays
 * open and reached by the board's own link, since a page load would reset the fake's world; "seen stays seen" is read by flipping the session, which makes
 * the page read the account's tips afresh and open the thread again (a reload drops the fake's account, as the file's header says).
 */
for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) test.describe(`the staff tip at ${size.width}px`, () => {
  test.use({ viewport: size });
  const TITLE = 'Words from the staff';

  test('a staff post\'s office bar in view asks The Staff, pointed at that bar; Got it closes it, and the thread asks no more', async ({ page }) => {
    await signInUnseasonedOnBoard(page);
    await walkTour(page);
    await page.evaluate((title) => {
      const w = globalThis as typeof globalThis & { __kbFake: Fake };
      const boss = w.__kbFake.seed.staff('e2e-boss', 'Bossy', 'boss');
      const author = w.__kbFake.seed.character(w.__kbFake.seed.account('e2e-talker'), 'Talker', 'face');
      const made = w.__kbFake.seed.thread('general', author, title, 'The floor is open.');
      w.__kbFake.seed.staffPost(boss, made.thread, 'The staff has spoken.');
    }, TITLE);
    const back = page.getByRole('link', { name: TITLE, exact: true });
    await flipSession(page, back);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await back.click();
    const post = page.getByRole('article').filter({ hasText: 'The staff has spoken.' });
    const bar = post.locator('[data-kb-office]');
    await expect(bar).toBeVisible();
    const dialog = tip(page, 'The Staff');
    /* The HUD is fixed over the bottom of the window: a bar behind it is not in view to the player, so nothing is asked until the bar is above it. */
    const hudTop = () => page.locator('section[aria-label="Game HUD"]').evaluate((el) => el.getBoundingClientRect().top);
    /* The thread's first post is tall enough that the staff post's bar opens behind the HUD at both sizes: the case this test is for. */
    expect(await bar.evaluate((el) => el.getBoundingClientRect().bottom), 'the bar opens behind the HUD').toBeGreaterThan(await hudTop());
    await page.waitForTimeout(1000);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await bar.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    /* Visible to the player: what is drawn at the bar's center, under the spotlight's own layer, is the bar, and the bar ends above the HUD. */
    const seen = await bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      /* The page behind the dialog is inert, which hit testing skips; it is lifted for the one synchronous look, and put back. */
      const inert = [...document.querySelectorAll('[inert]')];
      for (const e of inert) e.removeAttribute('inert');
      const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((e) => !e.closest('.kb-tips'));
      for (const e of inert) e.setAttribute('inert', '');
      return { onBar: hit !== undefined && el.contains(hit), bottom: r.bottom };
    });
    expect(seen.onBar, 'the bar is what is drawn at its own center').toBe(true);
    expect(seen.bottom, 'the bar ends above the HUD').toBeLessThanOrEqual(await hudTop());
    /* Pointed at that bar: the spotlight's ring is the bar's own box, the padding of the cut-out round it and no more. */
    const [ring, target] = await Promise.all([
      page.locator('.kb-tips-ring').evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
      bar.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    ]);
    for (const [name, pad] of [['left', target.x - ring.x], ['top', target.y - ring.y], ['right', ring.x + ring.width - (target.x + target.width)], ['bottom', ring.y + ring.height - (target.y + target.height)]] as const) {
      expect(pad, `the ring's ${name} edge is round the bar, within the cut-out's padding`).toBeGreaterThanOrEqual(-1);
      expect(pad, `the ring's ${name} edge hugs the bar`).toBeLessThanOrEqual(10);
    }
    await dialog.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    /* Read again, the thread draws the same post, its bar is in view again, and no dialog comes. */
    await flipSession(page, post.locator('[data-kb-office]'));
    await page.waitForTimeout(1000);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
