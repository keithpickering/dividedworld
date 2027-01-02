/**
 * The Lens beside the page beyond its acceptance cases (landscape-lens.acceptance.spec.ts; docs/plans/2026-12-30-landscape-phone-plan.md,
 * Task 4): a wide short window, what is inert while it covers the room, a moment's replay, a takeover's view, and the keyboard.
 * A is 844 by 390.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };
const UPRIGHT: Size = { width: 390, height: 844 };
const LENS = '/?fixture=boards&story=boards-01-lens--lens-whoops-who';
const HOLD = '/?fixture=boards&moment=08-hold';
const PARTS = ['.kb-titlebar', '.kb-tb', '.kb-banner', '.kb-nav', '.kb-page', '.kb-footer', '.kb-glass-host'];

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});
async function open(page: Page, window = A, size = 100, url = LENS): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator('.kb-float')).toBeVisible();
  await textSize(page, size);
}
const root = (page: Page) => page.locator(':root');
const inert = (page: Page) => page.evaluate((parts) => parts.filter((s) => document.querySelector(`.kb-frame > ${s}`)?.hasAttribute('inert')), PARTS);
const close = (page: Page) => page.locator('.kb-float').getByRole('button', { name: 'Close', exact: true }).press('Enter');
const lens = (page: Page) => page.locator('.kb-float');

for (const window of [{ width: 1280, height: 450 }, { width: 1600, height: 450 }]) {
  test(`at ${window.width} by 450 the window stands between the rail and the Lens, its bars and scrollbar too`, async ({ page }) => {
    await open(page, window);
    await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
    await expect.poll(async () => {
      const [rail, float] = [await box(page, '.kb-hud'), await lens(page).boundingBox()];
      const parts = await page.evaluate(() => ['.kb-titlebar', '.kb-tb', '.kb-wsb', '.kb-frame'].flatMap((s) => {
        const e = document.querySelector(s);
        const r = e?.getBoundingClientRect();
        return r && r.width > 0 ? [{ s, left: r.left, right: r.right }] : [];
      }));
      const edge = window.width > 1280 ? parts : parts.filter((p) => p.s !== '.kb-frame');
      return edge.filter((p) => p.right > float!.x + 1 || (window.width > 1280 && p.left < rail.right - 1)).map((p) => `${p.s} ${p.left}..${p.right}`).join(', ');
    }).toBe('');
    if (window.width > 1280) await expect(page.locator('.kb-wsb')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('at B no control of the toolbar or the title bar runs under the Lens', async ({ page }) => {
  await open(page, B);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
  await expect.poll(async () => {
    const edge = (await lens(page).boundingBox())!.x;
    return page.evaluate((x) => [...document.querySelectorAll('.kb-tb :is(button, input), .kb-titlebar button')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.right > x + 1).length, edge);
  }).toBe(0);
});

test('at 200% the page\'s parts are inert while it covers the room, and turning upright gives them back', async ({ page }) => {
  await open(page, A, 200);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await expect.poll(() => inert(page)).toEqual(PARTS);
  expect(await page.locator('.kb-hud').evaluate((e) => e.closest('[inert]') !== null)).toBe(false);
  await page.setViewportSize(UPRIGHT);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'sheet');
  await expect.poll(() => inert(page)).toEqual([]);
  await page.setViewportSize(A);
  await expect.poll(() => inert(page)).toEqual(PARTS);
  await close(page);
  await expect(lens(page)).toHaveCount(0);
  expect(await inert(page)).toEqual([]);
});

test('at 200% opening it does not move the page, and closing it leaves the page where it was', async ({ page }) => {
  await open(page, A, 200);
  await close(page);
  await expect(lens(page)).toHaveCount(0);
  const mark = page.locator('#post-41 .kb-mark[data-kb-card="whoops"]');
  await mark.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await settle(page);
  const before = await page.evaluate(() => scrollY);
  await mark.press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await settle(page);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await close(page);
  await expect(lens(page)).toHaveCount(0);
  await settle(page);
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test('at 200% Esc closes it, on the same page, and gives focus back to the mark', async ({ page }) => {
  await open(page, A, 200);
  await close(page);
  await expect(lens(page)).toHaveCount(0);
  const mark = page.locator('#post-41 .kb-mark[data-kb-card="whoops"]');
  await mark.press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  const at = page.url();
  await page.keyboard.press('Escape');
  await expect(lens(page)).toHaveCount(0);
  await expect(mark).toBeFocused();
  expect(page.url()).toBe(at);
});

for (const [size, place] of [[100, 'beside'], [200, 'over']] as const) {
  test(`the hand opened while it is ${place} stands over it, and closing the hand leaves it`, async ({ page }) => {
    await open(page, A, size);
    await expect(root(page)).toHaveAttribute('data-kb-float', place);
    await page.locator('.kb-hud-hand').press('Enter');
    await expect(page.locator('.kb-hand-drawer')).toBeVisible();
    await expect.poll(async () => {
      const r = await box(page, '.kb-float');
      return page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.kb-hand-drawer') !== null, [r.left + r.width / 2, r.top + r.height / 2]);
    }).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('.kb-hand-drawer')).toBeHidden();
    await expect(lens(page)).toBeVisible();
  });
}

test('at 200% a moment shown drops it to the foot with the moment above it and the page in use, and Back to now raises it', async ({ page }) => {
  await open(page, A, 200);
  await lens(page).getByRole('button', { name: 'As it landed' }).first().press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'low');
  await expect.poll(() => inert(page)).toEqual([]);
  await expect.poll(async () => {
    const [strip, moment, bars] = [await box(page, '.kb-float'), await box(page, '#post-41 .kb-moment'), await box(page, '.kb-tb')];
    return moment.top >= bars.bottom - 1 && moment.top < strip.top - 40;
  }, { message: 'the moment starts under the bars and well above the strip' }).toBe(true);
  expect(Math.abs((await box(page, '.kb-float')).bottom - (A.height - 8))).toBeLessThanOrEqual(1);
  await page.locator('#post-41').getByRole('button', { name: 'Back to now' }).press('Enter');
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await expect.poll(() => inert(page)).toEqual(PARTS);
});

test('a picker opened from it while it covers the room closes again with the page inert and the Lens in use', async ({ page }) => {
  await open(page, A, 200);
  await lens(page).getByRole('button', { name: 'React' }).first().press('Enter');
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker).toBeVisible();
  /* The Escapes the picker asks for: its first puts away what it opened with. */
  await expect.poll(async () => { await page.keyboard.press('Escape'); return picker.count(); }).toBe(0);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'over');
  await expect.poll(() => inert(page)).toEqual(PARTS);
  expect(await lens(page).evaluate((e) => e.closest('[inert]') !== null)).toBe(false);
  await close(page);
  await expect(lens(page)).toHaveCount(0);
  expect(await inert(page)).toEqual([]);
});

test('it settles: placed once, and a reader\'s scroll stays where they put it', async ({ page }) => {
  await open(page);
  await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
  await settle(page);
  const writes = await page.evaluate(() => new Promise<number>((done) => {
    let count = 0;
    const watch = new MutationObserver((all) => { count += all.length; });
    watch.observe(document.querySelector('.kb-float')!, { attributes: true, attributeFilter: ['style'] });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-room', 'data-kb-float'] });
    setTimeout(() => { watch.disconnect(); done(count); }, 600);
  }));
  expect(writes).toBe(0);
  await page.mouse.move(300, 200);
  await page.mouse.wheel(0, 200);
  await settle(page);
  const put = await page.evaluate(() => scrollY);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBe(put);
});

for (const size of [100, 200]) {
  test(`in Stick Around's view at ${size}% text it stands beside the view, and Break free is not covered`, async ({ page }) => {
    await page.setViewportSize(A);
    await page.goto(HOLD);
    const view = page.getByRole('dialog', { name: 'Stick Around' });
    await expect(view).toBeVisible({ timeout: 10_000 });
    await view.getByRole('button', { name: /^Stick Around, 1 play/u }).press('Enter');
    await expect(lens(page)).toBeVisible();
    await textSize(page, size);
    await expect(root(page)).toHaveAttribute('data-kb-float', 'beside');
    await expect.poll(async () => {
      const [float, dialog] = [await box(page, '.kb-float'), await box(page, '.kb-hold-view')];
      return dialog.right <= float.left + 1 && Math.abs(float.right - (A.width - 8)) <= 1;
    }).toBe(true);
    /* A trial press is the browser's own test that nothing lies over the button, in the window. */
    await view.getByRole('button', { name: 'Break free', exact: true }).click({ trial: true, timeout: 5_000 });
    await expect(view.getByRole('button', { name: 'Break free', exact: true })).toBeInViewport({ ratio: 0.9 });
  });
}

/* A keyboard takes the window's foot and leaves the window as it was: the visual viewport alone says so. */
const keyboard = (page: Page) => page.addInitScript(() => {
  const view = Object.assign(new EventTarget(), { width: 844, height: 200, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => view });
});
const typing = (page: Page) => page.evaluate(() => visualViewport!.dispatchEvent(new Event('resize')));

test('a late settlement\'s note stands above the keyboard, and the Lens above the note', async ({ page }) => {
  await keyboard(page);
  await page.addInitScript(() => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set: (v: unknown) => {
        demo = v;
        (globalThis as unknown as { __kbFake: { seed: { job(name: string, row: { lastOkAt: string }): void } } }).__kbFake.seed.job('kayfabb-settle', { lastOkAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
      },
    });
  });
  await page.setViewportSize(A);
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-late')).toBeVisible();
  await typing(page);
  await expect.poll(async () => Math.abs((await box(page, '.kb-hud-late')).bottom - 200)).toBeLessThanOrEqual(1);
});

test('a phone\'s sheet stands above the keyboard', async ({ page }) => {
  await keyboard(page);
  await page.setViewportSize(A);
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await typing(page);
  await expect.poll(() => page.evaluate(() => {
    const e = document.createElement('div');
    e.className = 'kb-sheet';
    e.textContent = 'x';
    document.querySelector('.kb-frame')!.appendChild(e);
    /* Its entrance moves it; the foot is where it stands. */
    e.style.animation = 'none';
    const bottom = e.getBoundingClientRect().bottom;
    e.remove();
    return Math.round(bottom);
  })).toBe(200);
});

test('at A at 200% text the application form\'s rows stack', async ({ page }) => {
  await page.setViewportSize(A);
  await page.goto('/?fixture=boards&story=boards-00-application--form');
  await expect(page.getByRole('button', { name: 'Submit application' })).toBeVisible();
  await textSize(page, 200);
  await expect(root(page)).toHaveAttribute('data-kb-room', 'narrow');
  expect(await page.locator('.kb-app-table td').first().evaluate((e) => getComputedStyle(e).display)).toBe('block');
});
