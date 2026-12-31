/**
 * The React picker beside the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md, Task 5), past its acceptance cases:
 * the control hints, a window that turns or a text size that changes while it is open, the dimmed HUD, and the keys.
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
const textSize = async (page: Page, size: number) => {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
};

async function openPicker(page: Page, window: Size) {
  await page.setViewportSize(window);
  await page.goto('/?fixture=boards&moment=03-react');
  await page.locator('#post-42').getByRole('button', { name: 'React', exact: true }).press('Enter');
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker).toHaveAttribute('data-kb-place', /./u);
  const tip = page.getByRole('button', { name: 'Got it' });
  if (await tip.count()) await tip.click();
  await expect(tip).toHaveCount(0);
  await settle(page);
  return picker;
}
type Picker = Awaited<ReturnType<typeof openPicker>>;

/** The tiles and axis words not whole in the scrolling part, its fade's band left out, with nothing scrolled. */
const hidden = (picker: Picker) => picker.evaluate((dialog) => {
  const part = dialog.querySelector<HTMLElement>('.kb-glass-dialog-scroll')!;
  part.scrollTop = 0;
  const s = part.getBoundingClientRect();
  const foot = s.bottom - 0.4 * parseFloat(getComputedStyle(part).paddingBottom);
  return [...dialog.querySelectorAll('.kb-picker-kind, .kb-picker-axis')].filter((e) => {
    const r = e.getBoundingClientRect();
    return !(r.top >= s.top - 1 && r.bottom <= foot + 1 && r.left >= s.left - 1 && r.right <= s.right + 1);
  }).map((e) => e.getAttribute('data-kb-reaction') ?? e.textContent);
});
const rows = (picker: Picker) => picker.evaluate((dialog) => new Set([...dialog.querySelectorAll('.kb-picker-kind')].map((e) => Math.round(e.getBoundingClientRect().top))).size);
const railRight = (page: Page) => page.locator('.kb-hud').evaluate((e) => e.getBoundingClientRect().right);

for (const [name, window] of [['A', A], ['B', B]] as const) {
  test(`at ${name}, with the control hints showing, all sixteen and both axis words are still in view`, async ({ page }) => {
    const picker = await openPicker(page, window);
    await page.keyboard.press('ArrowRight');
    await expect(picker.locator('.kb-control-hints')).toHaveCount(1);
    await settle(page);
    await expect.poll(() => hidden(picker)).toEqual([]);
    expect(await rows(picker)).toBe(2);
  });

  test(`at ${name}, the axis words and the line between the groups stand clear of the groups and the words, at 100% and 200% text`, async ({ page }) => {
    const picker = await openPicker(page, window);
    for (const size of [100, 200]) {
      await textSize(page, size);
      await expect.poll(() => picker.evaluate((dialog) => {
        const box = (selector: string) => dialog.querySelector(selector)!.getBoundingClientRect();
        const [top, bottom, line, grid] = ['.kb-picker-axis[data-kb-axis="top"]', '.kb-picker-axis[data-kb-axis="bottom"]', '.kb-picker-cross[data-kb-cross="down"]', '.kb-picker-grid'].map(box);
        return [top!.bottom <= grid!.top + 1, bottom!.top >= grid!.bottom - 1, line!.top >= top!.bottom - 1, line!.bottom <= bottom!.top + 1];
      })).toEqual([true, true, true, true]);
    }
  });

  test(`at ${name}, the arrow keys walk the tiles in the order they are drawn`, async ({ page }) => {
    const picker = await openPicker(page, window);
    const focused = () => picker.locator('.kb-picker-kind:focus').evaluate((e) => [...e.closest('.kb-picker-grid')!.querySelectorAll('.kb-picker-kind')].indexOf(e));
    expect(await focused()).toBe(0);
    for (const want of [1, 2, 3, 4, 5]) {
      await page.keyboard.press('ArrowRight');
      expect(await focused()).toBe(want);
    }
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe(13);
    await page.keyboard.press('ArrowLeft');
    expect(await focused()).toBe(12);
    await page.keyboard.press('ArrowUp');
    expect(await focused()).toBe(4);
  });
}

test('a press on the dimmed HUD closes the picker and presses nothing under it', async ({ page }) => {
  const picker = await openPicker(page, A);
  const at = page.url();
  await page.mouse.click(await railRight(page) / 2, 40);
  await expect(picker).toHaveCount(0);
  expect(page.url()).toBe(at);
});

test('a window turned upright and back while the picker is open places it for each', async ({ page }) => {
  const picker = await openPicker(page, A);
  await expect.poll(async () => Math.abs((await picker.boundingBox())!.x - await railRight(page))).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', 'side');
  await expect.poll(async () => {
    const [p, h] = [(await picker.boundingBox())!, (await page.locator('.kb-hud').boundingBox())!];
    return [Math.round(p.x), Math.round(p.width), Math.abs(p.y + p.height - h.y) <= 1];
  }).toEqual([0, 390, true]);
  expect(await rows(picker)).toBe(4);
  await page.setViewportSize(A);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  await expect.poll(async () => {
    const p = (await picker.boundingBox())!;
    return [Math.abs(p.x - await railRight(page)) <= 1, Math.abs(p.y + p.height - A.height) <= 1];
  }).toEqual([true, true]);
  await expect.poll(() => rows(picker)).toBe(2);
});

test('a text size raised to 200% and lowered while the picker is open lays it again', async ({ page }) => {
  const picker = await openPicker(page, B);
  await textSize(page, 200);
  await expect.poll(() => rows(picker)).toBe(4);
  await expect.poll(async () => {
    const p = (await picker.boundingBox())!;
    return [Math.abs(p.x - await railRight(page)) <= 1, Math.abs(p.y + p.height - B.height) <= 1, p.y >= 3];
  }).toEqual([true, true, true]);
  await textSize(page, 100);
  await expect.poll(() => rows(picker)).toBe(2);
  await expect.poll(() => hidden(picker)).toEqual([]);
});

/* 150% text on a window 390 wide by 480 is not the layout at 100% and is at 150%: the mark comes with the text size alone. */
test('a text size that brings the layout on while the picker is open places it from the rail', async ({ page }) => {
  const picker = await openPicker(page, { width: 900, height: 560 });
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', 'side');
  await textSize(page, 150);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
  await expect.poll(async () => Math.abs((await picker.boundingBox())!.x - await railRight(page))).toBeLessThanOrEqual(1);
});

test('the shut message and a refusal stand in the sheet', async ({ page }) => {
  const picker = await openPicker(page, B);
  for (let left = 1; left >= 0; left -= 1) {
    await picker.locator('.kb-picker-kind:not([data-kb-own])').first().click();
    await expect(picker).toHaveCount(0);
    await page.locator('#post-42').getByRole('button', { name: 'React', exact: true }).click();
    await expect(picker.getByRole('status')).toHaveText(`${left} of 3 left`);
  }
  await expect(picker).toContainText('You have left all 3 of your reactions on this post.');
  await expect(picker).toHaveAttribute('data-kb-place', 'sheet');
  await expect.poll(async () => {
    const p = (await picker.boundingBox())!;
    return [Math.abs(p.x - await railRight(page)) <= 1, Math.abs(p.y + p.height - B.height) <= 1];
  }).toEqual([true, true]);
});
