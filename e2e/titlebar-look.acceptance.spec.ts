import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The bar's look (docs/plans/2026-12-19-window-toy-plan.md, Task 1), read on the demo world at `/b/general`: three touching caption buttons in
 * a group named Window, 18px tall at 1280 and 20px on a phone with 18 by 16 buttons, a finger's target reaching past the drawing, and a
 * Maximize that is drawn and `aria-disabled` where full screen is unsupported.
 */
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(60_000);

type Box = { x: number; y: number; width: number; height: number };

const bar = (page: Page) => page.locator('.kb-titlebar').first();
const group = (page: Page) => bar(page).getByRole('group', { name: 'Window' });

async function open(page: Page): Promise<void> {
  await page.goto('/b/general');
  await expect(bar(page)).toBeVisible({ timeout: 20_000 });
}

/** Each caption button's aria-label and box, in document order. */
async function buttons(page: Page): Promise<Array<{ name: string; box: Box }>> {
  return group(page).locator('button').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { name: e.getAttribute('aria-label') ?? '', box: { x: r.x, y: r.y, width: r.width, height: r.height } };
    }),
  );
}

const near = (actual: number, expected: number, what: string) => expect(Math.abs(actual - expected), `${what}: ${actual} vs ${expected}`).toBeLessThanOrEqual(0.5);

function expectTouching(list: Array<{ box: Box }>): void {
  for (let i = 1; i < list.length; i++) near(list[i]!.box.x - (list[i - 1]!.box.x + list[i - 1]!.box.width), 0, `gap ${i}`);
}

test('1280 by 800: Minimize, Maximize and Close touch, the bar is 18px and each button 16 by 14', async ({ page }) => {
  await open(page);
  const list = await buttons(page);
  expect(list.map((b) => b.name.replace('Restore', 'Maximize'))).toEqual(['Minimize', 'Maximize', 'Close']);
  expectTouching(list);
  const barBox = (await bar(page).boundingBox())!;
  near(barBox.height, 18, 'bar height');
  for (const b of list) {
    near(b.box.width, 16, `${b.name} width`);
    near(b.box.height, 14, `${b.name} height`);
  }
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });

  test('the bar is 20px at the top, the toolbar under it, each button 18 by 16 and touching', async ({ page }) => {
    await open(page);
    const barBox = (await bar(page).boundingBox())!;
    near(barBox.y, 0, 'bar y');
    near(barBox.height, 20, 'bar height');
    const tb = (await page.locator('.kb-tb').first().boundingBox())!;
    near(tb.y, 20, 'toolbar top');
    const list = await buttons(page);
    expect(list).toHaveLength(3);
    for (const b of list) {
      near(b.box.width, 18, `${b.name} width`);
      near(b.box.height, 16, `${b.name} height`);
    }
    expectTouching(list);
  });

  test("a finger's target reaches 5px below Close, and below Maximize when it is usable", async ({ page }) => {
    await open(page);
    const probe = async (button: Locator): Promise<boolean> =>
      button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.bottom + 5);
        return hit === el || el.contains(hit);
      });
    expect(await probe(group(page).getByRole('button', { name: 'Close' }))).toBe(true);
    const maximize = group(page).getByRole('button', { name: 'Maximize' });
    if ((await maximize.count()) > 0 && (await maximize.getAttribute('aria-disabled')) !== 'true') expect(await probe(maximize)).toBe(true);
  });
});

test.describe('no full screen', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true });
    });
  });

  test('Maximize is drawn between Minimize and Close, disabled, does nothing and is skipped by the arrow keys', async ({ page }) => {
    await open(page);
    const maximize = group(page).getByRole('button', { name: 'Maximize' });
    await expect(maximize).toHaveCount(1, { timeout: 5_000 });
    expect((await buttons(page)).map((b) => b.name)).toEqual(['Minimize', 'Maximize', 'Close']);
    await expect(maximize).toHaveAttribute('aria-disabled', 'true', { timeout: 5_000 });
    await maximize.click({ timeout: 5_000, force: true });
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    await group(page).getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('ArrowLeft');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')).not.toBe('Maximize');
  });
});
