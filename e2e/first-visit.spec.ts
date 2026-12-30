/**
 * What a newcomer meets first, as it is laid out: a tip's panel stands whole inside the window however large the text (issue #2502), and the ring
 * round the React menu's grid stands clear of it on every side once the menu has come to rest (issue #2691).
 */
import { expect, test, type Page } from '@playwright/test';
import type { Fake } from '../engine/ui/data/fake.ts';
import { signInUnseasonedOnBoard, TOUR_TITLES } from './onboarding.ts';

type E2eWindow = typeof globalThis & { readonly __kbFake: Fake };

const frames = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

test.describe('a tip\'s panel at large text', () => {
  test.use({ reducedMotion: 'reduce', bypassCSP: true });

  const read = (page: Page) => page.locator('.kb-tips-panel').evaluate((panel) => {
    const box = (s: string) => { const b = document.querySelector(s)!.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
    const words = panel.querySelector('.kb-tips-words') ?? panel;
    return { panel: box('.kb-tips-panel'), hud: box('.kb-hud'), acts: box('.kb-tips-acts'), more: words.scrollHeight - words.clientHeight, stop: words.getAttribute('tabindex'), fades: getComputedStyle(words).maskImage !== 'none' };
  });
  /** Whether the button is drawn whole inside the panel, and a press at its middle reaches it. */
  const pressable = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name }).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const p = el.closest('.kb-tips-panel')!.getBoundingClientRect();
    const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return b.top >= p.top && b.bottom <= p.bottom && top !== null && el.contains(top);
  });

  for (const [width, height, text, scrolls] of [[390, 844, '100', false], [390, 844, '200', true], [320, 640, '200', true]] as const) {
    test(`${width} by ${height} at ${text}% text: every step stands between the window's top and the HUD, ${scrolls ? 'its words scroll' : 'its words are whole'}, and its buttons are in reach`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await signInUnseasonedOnBoard(page);
      await page.evaluate((t) => document.documentElement.setAttribute('data-kb-text-size', t), text);
      for (const title of TOUR_TITLES) {
        const tip = page.getByRole('dialog', { name: title });
        await expect(tip).toBeVisible();
        await frames(page);
        const at = await read(page);
        expect(at.panel.top, `${title}: clear of the window's top`).toBeGreaterThanOrEqual(8);
        expect(at.panel.bottom, `${title}: clear of the HUD`).toBeLessThanOrEqual(at.hud.top);
        if (scrolls) expect(at.more, `${title}: its words need more than the room`).toBeGreaterThan(0);
        else expect(at.more, `${title}: nothing to scroll`).toBeLessThanOrEqual(0);
        expect(at.stop, `${title}: a tab stop only where there is something to scroll`).toBe(scrolls ? '0' : null);
        expect(at.fades, `${title}: the words fade over the buttons only where more lie under them`).toBe(scrolls);
        await expect(tip.getByRole('button', { name: 'Got it' })).toBeFocused();
        for (const name of ['Got it', 'Skip all tips']) expect(await pressable(page, name), `${title}: ${name}`).toBe(true);
        if (scrolls) {
          /* By the keyboard alone: the words are the stop before the buttons, and End brings their last line in. */
          await page.keyboard.press('Shift+Tab');
          await page.keyboard.press('Shift+Tab');
          await expect(tip.locator('.kb-tips-words')).toBeFocused();
          await page.keyboard.press('End');
          await expect.poll(() => tip.locator('.kb-tips-words').evaluate((w) => Math.round(w.scrollHeight - w.clientHeight - w.scrollTop))).toBeLessThanOrEqual(1);
          /* The last line stands clear of the fade then. */
          const last = await tip.locator('.kb-tips-line').evaluate((line) => { const w = line.parentElement!; return w.getBoundingClientRect().bottom - line.getBoundingClientRect().bottom - parseFloat(getComputedStyle(line).fontSize) * 0.5; });
          expect(last, `${title}: room under the last line`).toBeGreaterThanOrEqual(0);
        }
        await tip.getByRole('button', { name: 'Got it' }).click();
      }
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }
});

test('under high contrast the words that scroll are never faded: a line over the buttons says there is more', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInUnseasonedOnBoard(page);
  await page.evaluate(() => { const r = document.documentElement; r.setAttribute('data-kb-text-size', '200'); r.setAttribute('data-kb-contrast', 'high'); });
  const words = page.locator('.kb-tips-words');
  await expect(words).toHaveAttribute('tabindex', '0');
  expect(await words.evaluate((w) => ({ mask: getComputedStyle(w).maskImage, line: getComputedStyle(w).borderBottomStyle }))).toEqual({ mask: 'none', line: 'solid' });
});

/** A newcomer who has seen the tour but not the React menu's tip, on a thread, with the menu open on a post. */
async function openFirstMenu(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(async () => {
    const fake = (globalThis as E2eWindow).__kbFake;
    const account = fake.seed.account('e2e-first-menu');
    fake.seed.character(account, 'Newcomer', 'face');
    fake.signInAs(account);
    await fake.seeWelcome();
    for (const key of ['tour-plate', 'tour-orbs', 'tour-hand']) await fake.seeTip(key);
    history.pushState(null, '', '/t/00000000-0000-4000-8000-00000000000d');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.locator('#post-1').getByRole('button', { name: 'React' }).click();
  await expect(page.locator('.kb-tips-ring')).toBeVisible();
}

for (const [width, height] of [[900, 800], [390, 844], [768, 900]] as const) {
  test(`${width}px: the ring round the React menu's grid stands 6px clear of it on every side once the menu is at rest`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openFirstMenu(page);
    const read = () => page.evaluate(() => {
      const menu = document.querySelector('[role="dialog"].kb-glass-dialog')!;
      const grid = menu.querySelector('.kb-picker-grid')!.getBoundingClientRect();
      const ring = document.querySelector('.kb-tips-ring')!.getBoundingClientRect();
      return {
        resting: menu.getAnimations().length === 0 && ['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(getComputedStyle(menu).transform),
        air: [grid.left - ring.left, grid.top - ring.top, ring.right - grid.right, ring.bottom - grid.bottom],
      };
    });
    await expect.poll(async () => (await read()).resting, { message: 'the menu is at rest' }).toBe(true);
    await expect.poll(async () => Math.max(...(await read()).air.map((a) => Math.abs(a - 6))), { message: 'px the ring is off its 6px of air, at worst', timeout: 2000 }).toBeLessThanOrEqual(1);
  });
}
