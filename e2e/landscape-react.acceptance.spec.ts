/**
 * Acceptance: the React picker beside the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md, Task 5). A is 844 by 390 and
 * B 667 by 375. The picker is opened on post 42 of the thread. Lengths hold within 1px.
 */

import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}

/** An element's box, as drawn. */
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

/** Waits for the side HUD: the root's mark, and the HUD standing at the left, the window's height. */
async function expectRail(page: Page): Promise<void> {
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  const height = page.viewportSize()!.height;
  await expect.poll(async () => {
    const r = await box(page, '.kb-hud');
    return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.height - height) <= 1 && r.width < page.viewportSize()!.width / 2;
  }, { message: 'the HUD stands at the left, as tall as the window' }).toBe(true);
}

const THREAD = '/?fixture=boards&moment=03-react';

async function openPicker(page: Page, window: Size, size = 100) {
  await page.setViewportSize(window);
  await page.goto(THREAD);
  const react = page.locator('#post-42').getByRole('button', { name: 'React', exact: true });
  await expect(react).toBeVisible();
  await textSize(page, size);
  await react.press('Enter');
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker).toHaveAttribute('data-kb-place', /./u);
  const tip = page.getByRole('button', { name: 'Got it' });
  if (await tip.count()) await tip.click();
  await expect(tip).toHaveCount(0);
  await settle(page);
  return picker;
}

/** Waits for the picker to stand from the rail's edge: a sheet across the whole window is another layout's. */
async function expectFromRail(page: Page, picker: Picker): Promise<void> {
  await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
  await expectRail(page);
  await expect.poll(async () => Math.abs((await picker.boundingBox())!.x - (await box(page, '.kb-hud')).right), { message: 'the sheet starts at the rail' }).toBeLessThanOrEqual(1);
}

type Picker = Awaited<ReturnType<typeof openPicker>>;

/** The sixteen reactions, and the axis words where asked, that are not whole in the scrolling part and the window as it stands. */
const hidden = (picker: Picker, also: string) => picker.evaluate((dialog, extra) => {
  const s = dialog.querySelector('.kb-glass-dialog-scroll')!.getBoundingClientRect();
  return [...dialog.querySelectorAll(`.kb-picker-kind${extra}`)].filter((e) => {
    const r = e.getBoundingClientRect();
    return !(r.width > 0 && r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1
      && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1);
  }).map((e) => e.getAttribute('data-kb-reaction') ?? e.textContent);
}, also);

/** Puts the picker's scrolling part back to its top: what is in view then needs no scrolling. */
const unscroll = (picker: Picker) => picker.locator('.kb-glass-dialog-scroll').evaluate((e) => { e.scrollTop = 0; });
const rows = (picker: Picker, selector: string) => picker.evaluate((dialog, sel) => new Set([...dialog.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().top))).size, selector);

for (const [name, window] of [['A', A], ['B', B]] as const) {
  test(`at ${name}, 100% text, all sixteen reactions are in view on two rows, each 44 by 44 or more`, async ({ page }) => {
    const picker = await openPicker(page, window);
    await expect(picker.locator('.kb-picker-kind')).toHaveCount(16);
    await unscroll(picker);
    expect(await hidden(picker, ''), 'not whole with nothing scrolled').toEqual([]);
    expect(await rows(picker, '.kb-picker-kind')).toBe(2);
    const small = await picker.locator('.kb-picker-kind').evaluateAll((all) => all.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width < 43.9 || r.height < 43.9;
    }).length);
    expect(small).toBe(0);
  });

  test(`at ${name}, 100% text, both axis words are in view with the sixteen`, async ({ page }) => {
    const picker = await openPicker(page, window);
    await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
    await expect(picker.locator('.kb-picker-axis')).toHaveText(['Excited', 'Low-key']);
    await unscroll(picker);
    expect(await hidden(picker, ', .kb-picker-axis'), 'not whole with nothing scrolled').toEqual([]);
  });

  for (const size of [100, 200]) {
    test(`at ${name}, ${size}% text, the picker is a sheet from the rail to the window's right edge and foot`, async ({ page }) => {
      const picker = await openPicker(page, window, size);
      await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
      await expectRail(page);
      const rail = (await box(page, '.kb-hud')).right;
      await expect.poll(async () => {
        const r = (await picker.boundingBox())!;
        return Math.abs(r.x - rail) <= 1 && Math.abs(r.x + r.width - window.width) <= 1 && Math.abs(r.y + r.height - window.height) <= 1 && r.y >= 3;
      }, { message: 'the sheet\'s edges' }).toBe(true);
    });

    test(`at ${name}, ${size}% text, every reaction scrolls whole into view and no emoji is wider than its button`, async ({ page }) => {
      const picker = await openPicker(page, window, size);
      await expectFromRail(page, picker);
      const wrong = await picker.evaluate((dialog) => [...dialog.querySelectorAll('.kb-picker-kind')].filter((e) => {
        e.scrollIntoView({ block: 'center' });
        const s = dialog.querySelector('.kb-glass-dialog-scroll')!.getBoundingClientRect();
        const r = e.getBoundingClientRect();
        const emoji = e.querySelector('span')!.getBoundingClientRect();
        return !(r.left >= -1 && r.right <= innerWidth + 1 && r.top >= Math.max(s.top, 0) - 1 && r.bottom <= Math.min(s.bottom, innerHeight) + 1 && emoji.width <= r.width + 1);
      }).map((e) => e.getAttribute('data-kb-reaction')));
      expect(wrong).toEqual([]);
    });
  }

  test(`[holds] at ${name}, Esc closes the picker and focus returns to React`, async ({ page }) => {
    const picker = await openPicker(page, window);
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(page.locator('#post-42').getByRole('button', { name: 'React', exact: true })).toBeFocused();
  });
}

test('at B, 200% text, each group of reactions stands on two rows', async ({ page }) => {
  const picker = await openPicker(page, B, 200);
  await expectFromRail(page, picker);
  const groups = picker.locator('.kb-picker-quad');
  await expect(groups).toHaveCount(4);
  const each = await groups.evaluateAll((all) => all.map((g) => new Set([...g.querySelectorAll('.kb-picker-kind')].map((e) => Math.round(e.getBoundingClientRect().top))).size));
  expect(each).toEqual([2, 2, 2, 2]);
});

test('[holds] at 1280 by 800 the picker is a popover below or above React', async ({ page }) => {
  const picker = await openPicker(page, { width: 1280, height: 800 });
  await expect(picker).toHaveAttribute('data-kb-place', /^(?:below|above)$/u);
});
