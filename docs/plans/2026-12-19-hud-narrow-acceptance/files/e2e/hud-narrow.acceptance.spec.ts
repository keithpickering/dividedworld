import { expect, test, type Page } from '@playwright/test';

/**
 * The phone HUD at narrow widths (docs/plans/2026-12-19-hud-narrow-plan.md, Task 1; issue #2043), read in the end-to-end build on the
 * demo world at `/b/general`, in the phone layout, the window 844px tall. "Armed" is the hand's Stick Around card armed (the Hand button
 * pressed, the card's button in the sheet pressed, `.kb-hud-hand[data-kb-armed]` showing). The picker is the HUD's combobox named
 * "Posting as", with Pipewrench selected. Boxes are read with each button's skew transform taken off for the moment of the reading.
 *
 * Held: Pipewrench stands whole on one line at every width from 320 to 440px by 1px; the bell and Menu are 48px square on every phone;
 * every visible button is at least 48 by 48; the avatar is drawn from 372px and hidden below; the picker takes the hidden avatar's
 * column (it starts at the bar's content edge); the cluster is 184px at 100% text.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

/** Two layout units: Chrome snaps layout boxes to 1/64 px. */
const NEAR = 2 / 64;
const near = (actual: number, expected: number, what: string) =>
  expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(NEAR);

const raf2 = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Opens the demo world on a phone of this width, with Pipewrench picked and every face loaded. */
async function open(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/b/general');
  await expect(page.locator(':root')).toHaveAttribute('data-kb-layout', 'phone');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await page.getByRole('region', { name: 'Game HUD' }).getByRole('combobox', { name: 'Posting as' }).selectOption({ label: 'Pipewrench' });
  await page.evaluate(() => document.fonts.ready);
}

async function resize(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 844 });
  await raf2(page);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-layout', 'phone');
}

async function setSize(page: Page, size: string): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
  await page.evaluate(() => document.fonts.ready);
  await raf2(page);
}

/** Arms Stick Around: the phone puts the sheet away and the Hand button holds the card's name. */
async function arm(page: Page): Promise<void> {
  await page.locator('.kb-hud-hand').click();
  await page.locator('.kb-hand-card', { hasText: 'Stick Around' }).locator('> button').click();
  await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toContainText('Stick Around');
  await raf2(page);
}

async function putBack(page: Page): Promise<void> {
  await page.locator('.kb-hud-hand[data-kb-armed]').click();
  await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toHaveCount(0);
  await raf2(page);
}

type Dims = { width: number; height: number; left: number; shown: boolean };

/** One element's box with its skew taken off, and whether it is visible (visibility visible, display not none). */
const dims = (page: Page, selector: string): Promise<Dims> =>
  page.evaluate((s) => {
    const e = document.querySelector<HTMLElement>(s)!;
    const cs = getComputedStyle(e);
    const was = e.style.transform;
    e.style.transform = 'none';
    const r = e.getBoundingClientRect();
    e.style.transform = was;
    return { width: r.width, height: r.height, left: r.left, shown: cs.visibility === 'visible' && cs.display !== 'none' };
  }, selector);

/** Whether Pipewrench is broken inside a word, or its element is clipped. */
async function pipewrench(page: Page) {
  await expect(page.locator('.kb-hud-picked')).toHaveText('Pipewrench');
  return page.evaluate(() => {
    const drawn = document.querySelector<HTMLElement>('.kb-hud-picked')!;
    const text = drawn.firstChild as Text;
    const range = document.createRange();
    const lines: string[] = [];
    let current = '';
    let top = Number.NaN;
    for (let i = 0; i < text.length; i += 1) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const t = Math.round(range.getBoundingClientRect().top);
      if (t !== top) {
        if (current !== '') lines.push(current);
        current = '';
        top = t;
      }
      current += text.data.charAt(i);
    }
    if (current !== '') lines.push(current);
    return { lines, cut: drawn.scrollWidth > drawn.clientWidth };
  });
}

for (const armed of [false, true]) {
  test(`1px sweep 320 to 440px, 100% text${armed ? ', Stick Around armed' : ', no card armed'}: Pipewrench stands whole on one line, unclipped`, async ({ page }) => {
    test.setTimeout(240_000);
    await open(page, 440);
    if (armed) await arm(page);
    for (let width = 320; width <= 440; width += 1) {
      await resize(page, width);
      const r = await pipewrench(page);
      expect(r.lines, `${width}px: the name is not one line (${r.lines.join(' / ')})`).toEqual(['Pipewrench']);
      expect(r.cut, `${width}px: the name's element is clipped`).toBe(false);
    }
  });
}

for (const size of ['100', '150']) {
  test(`${size}% text: the bell and Menu are 48 by 48 at 320, 360, 412 and 768px`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, 320);
    await setSize(page, size);
    for (const width of [320, 360, 412, 768]) {
      await resize(page, width);
      for (const selector of ['.kb-hud-alerts', '.kb-hud-menu']) {
        const d = await dims(page, selector);
        near(d.width, 48, `${width}px, ${size}%, ${selector} width`);
        near(d.height, 48, `${width}px, ${size}%, ${selector} height`);
      }
    }
  });

  for (const armed of [false, true]) {
    test(`[holds] ${size}% text${armed ? ', Stick Around armed' : ', no card armed'}: every visible button is at least 48 by 48 at 320, 360, 412 and 768px`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, 320);
      await setSize(page, size);
      if (armed) await arm(page);
      for (const width of [320, 360, 412, 768]) {
        await resize(page, width);
        let seen = 0;
        for (const selector of ['.kb-hud-alerts', '.kb-hud-menu', '.kb-hud-hand']) {
          const d = await dims(page, selector);
          if (!d.shown) continue;
          seen += 1;
          expect(d.width, `${width}px, ${size}%, ${selector} width`).toBeGreaterThanOrEqual(48 - NEAR);
          expect(d.height, `${width}px, ${size}%, ${selector} height`).toBeGreaterThanOrEqual(48 - NEAR);
        }
        expect(seen, `${width}px, ${size}%: Menu and Hand are shown`).toBeGreaterThanOrEqual(2);
      }
    });
  }
}

test('100% text: the avatar is hidden at 320, 339, 360 and 371px and drawn at 372, 385, 390 and 412px', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, 320);
  for (const [width, drawn] of [[320, false], [339, false], [360, false], [371, false], [372, true], [385, true], [390, true], [412, true]] as const) {
    await resize(page, width);
    const display = await page.locator('.kb-hud-avatar').evaluate((e) => getComputedStyle(e).display);
    expect(display !== 'none', `${width}px: the avatar is ${drawn ? 'drawn' : 'not drawn'} (display ${display})`).toBe(drawn);
  }
});

for (const size of ['100', '150']) {
  test(`${size}% text: at 320 and 360px the picker starts at the bar's content edge`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 320);
    await setSize(page, size);
    for (const width of [320, 360]) {
      await resize(page, width);
      const edge = await page.locator('.kb-hud-bar').evaluate((e) => e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft));
      const picker = await dims(page, '.kb-hud-swap');
      near(picker.left, edge, `${width}px, ${size}%: the picker's left edge against the bar's content edge`);
    }
  });
}

for (const armed of [false, true]) {
  test(`100% text${armed ? ', Stick Around armed' : ', no card armed'}: the cluster is 184px wide at 320, 372 and 412px`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 320);
    if (armed) await arm(page);
    for (const width of [320, 372, 412]) {
      await resize(page, width);
      const d = await dims(page, '.kb-hud-side');
      near(d.width, 184, `${width}px: the cluster's width`);
    }
  });
}
