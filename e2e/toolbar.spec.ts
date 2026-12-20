import { expect, test, type Locator, type Page } from '@playwright/test';
import { pageViolations } from './axe.ts';

/**
 * The browser toolbar end to end (docs/plans/2026-12-06-browser-toolbar-design.md, sections 3, 7 and 8; plan Task 11), on the demo world with every
 * answer late (`?latency=`, web/src/data/backend.ts) so a load is out long enough to watch. The toolbar's own place and size are held here and in
 * e2e/first-load.spec.ts (the splash's hand-off), since e2e/board-snapshot.ts takes it out of the pages the board match compares.
 */
const THREAD = '/t/00000000-0000-4000-8000-00000000000d';
const SLOW = 1500;

const toolbar = (page: Page) => page.locator('.kb-tb');
const meter = (page: Page) => page.locator('.kb-tb').getByRole('progressbar', { name: 'Loading the page' });
const status = (page: Page) => page.locator('.kb-tb-status-text');
const address = (page: Page) => page.getByRole('textbox', { name: 'Address' });
const button = (page: Page, name: string) => toolbar(page).getByRole('button', { name, exact: true });
const meterNow = async (page: Page) => Number(await meter(page).getAttribute('aria-valuenow'));

/** The last link inside the page, after the window is scrolled to the foot of it: the one a reader meets at the end of a thread. */
async function footLink(page: Page): Promise<Locator> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'the thread is long enough to scroll' }).toBeGreaterThan(0);
  /* The last post's author, near the window's foot (the page's own footer is the frame's, outside it). */
  const link = page.locator('.kb-page a[href^="/c/"]').last();
  await expect(link).toBeInViewport();
  return link;
}

async function openThread(page: Page, slow = SLOW) {
  await page.goto(`${THREAD}?latency=${slow}`);
  await expect(page.locator('#post-1')).toBeVisible({ timeout: 15_000 });
}

test('at the foot of a thread a click shows the meter in the window, climbing, and Opening page in the status pane', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openThread(page);
  const link = await footLink(page);
  const scrolled = await page.evaluate(() => window.scrollY);
  await link.click();
  await expect(status(page)).toContainText('Opening page');
  await expect(meter(page)).toBeInViewport({ ratio: 1 });
  /* The window's chrome is fixed: the page is scrolled well down, the title bar is still at the window's top and the toolbar still stands directly under it (the title bar's 18px). */
  expect(scrolled).toBeGreaterThan(100);
  expect((await page.locator('.kb-titlebar').boundingBox())!.y).toBe(0);
  expect((await toolbar(page).boundingBox())!.y).toBe(18);
  /* Within this one load (still out for 1.5 s): a value above 0, and a later one above it, sampled often. */
  let first = 0;
  await expect.poll(async () => { first = await meterNow(page); return first; }, { intervals: [50], message: 'the meter has left 0' }).toBeGreaterThan(0);
  expect(first, 'the load is still out, so the meter has not landed').toBeLessThan(100);
  await expect(status(page)).toContainText('Opening page');
  await expect.poll(() => meterNow(page), { intervals: [50], message: 'the meter keeps climbing' }).toBeGreaterThan(first);
});

test('Stop cancels the load: the meter empties, the words go back to Done and the page stays', async ({ page }) => {
  await openThread(page);
  await expect(button(page, 'Stop')).toBeDisabled();
  await (await footLink(page)).click();
  await expect(status(page)).toContainText('Opening page');
  await expect(button(page, 'Stop')).toBeEnabled();
  await button(page, 'Stop').click();
  await expect(status(page)).toHaveText('Done');
  await expect(meter(page)).toHaveAttribute('aria-valuenow', '0');
  await expect(button(page, 'Stop')).toBeDisabled();
  /* The load that was out never lands on top of the page: wait out the latency and look. */
  await page.waitForTimeout(SLOW + 500);
  await expect(page).toHaveURL((u) => u.pathname === THREAD);
  await expect(page.locator('#post-1')).toBeVisible();
});

test('Back returns to the board and Forward goes to the thread again', async ({ page }) => {
  await page.goto('/b/general?latency=300');
  await expect(page.locator('.kb-thread-row').first()).toBeVisible();
  await page.locator('.kb-thread-title').first().click();
  await expect(page.locator('#post-1')).toBeVisible();
  const thread = new URL(page.url()).pathname;
  expect(thread).toMatch(/^\/t\//u);
  await expect(button(page, 'Back')).toBeEnabled();
  await button(page, 'Back').click();
  await expect(page).toHaveURL((u) => u.pathname === '/b/general');
  await expect(page.locator('.kb-thread-row').first()).toBeVisible();
  await expect(button(page, 'Forward')).toBeEnabled();
  await button(page, 'Forward').click();
  await expect(page).toHaveURL((u) => u.pathname === thread);
  await expect(page.locator('#post-1')).toBeVisible();
});

test('Refresh runs the meter through the page it re-reads, and the page is still there after', async ({ page }) => {
  await openThread(page, 600);
  await page.evaluate(() => {
    const w = window as unknown as { __meter: number[] };
    w.__meter = [];
    const read = () => {
      const now = Number(document.querySelector('.kb-tb [role="progressbar"]')?.getAttribute('aria-valuenow'));
      if (w.__meter[w.__meter.length - 1] !== now) w.__meter.push(now);
    };
    new MutationObserver(read).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-valuenow'] });
  });
  await button(page, 'Refresh').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __meter: number[] }).__meter.some((v) => v > 0 && v < 100)), { message: 'the meter ran' }).toBe(true);
  await expect(page.locator('#post-1')).toBeVisible();
  await expect(page).toHaveURL((u) => u.pathname === THREAD);
  await expect(meter(page)).toHaveAttribute('aria-valuenow', '0');
});

test('a path typed into the Address opens, and a page of another host is not followed', async ({ page }) => {
  await page.goto('/b/general?latency=200');
  await expect(page.locator('.kb-thread-row').first()).toBeVisible();
  await address(page).fill(THREAD);
  await address(page).press('Enter');
  await expect(page.locator('#post-1')).toBeVisible();
  await expect(page).toHaveURL((u) => u.pathname === THREAD);
  await expect(address(page)).toHaveValue(new RegExp(`${THREAD}(\\?|$)`, 'u'));
  /* Another host: the page stays where it is and the status pane says why. */
  await address(page).fill('https://example.com/b/general');
  await address(page).press('Enter');
  await expect(status(page)).toContainText('Only localhost');
  await expect(page).toHaveURL((u) => u.pathname === THREAD);
});

test('on a phone the toolbar slides away on a scroll down, and is back while a page opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openThread(page);
  await expect(toolbar(page)).not.toHaveAttribute('data-kb-tb-hidden', /.*/u);
  /* A scroll down in steps, as a thumb does, past the bar's own height. */
  for (let i = 0; i < 6; i += 1) {
    const at = await page.evaluate(() => window.scrollY);
    const room = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
    if (room < 1) break;
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'the wheel step scrolled' }).toBeGreaterThan(at);
  }
  await expect(toolbar(page)).toHaveAttribute('data-kb-tb-hidden', '');
  await expect.poll(async () => (await toolbar(page).boundingBox())!.y + (await toolbar(page).boundingBox())!.height, { message: 'it has slid out of the window, bar a 1px sliver' }).toBeLessThanOrEqual(1);
  /* A load is out: the bar comes back, so the meter is in view. */
  await (await footLink(page)).click();
  await expect(toolbar(page)).not.toHaveAttribute('data-kb-tb-hidden', /.*/u);
  await expect(meter(page)).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await toolbar(page).boundingBox())!.y).toBe(0);
});

test('hidden on a phone the bar keeps a 1px sliver of its own gray edge, and no white line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openThread(page);
  for (let i = 0; i < 6; i += 1) {
    const at = await page.evaluate(() => window.scrollY);
    const room = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
    if (room < 1) break;
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'the wheel step scrolled' }).toBeGreaterThan(at);
  }
  await expect(toolbar(page)).toHaveAttribute('data-kb-tb-hidden', '');
  await expect.poll(async () => (await toolbar(page).boundingBox())!.y + (await toolbar(page).boundingBox())!.height, { message: 'one pixel of the bar is left' }).toBeCloseTo(1, 0);
  const css = await toolbar(page).evaluate((el) => {
    const c = getComputedStyle(el);
    return { shadow: c.boxShadow, edge: c.borderBottomColor };
  });
  expect(css.edge).toBe('rgb(128, 128, 128)');
  /* Only the inset highlight: no second, outer shadow to draw a white line at the top of the window. */
  expect(css.shadow).toBe('rgb(255, 255, 255) 0px 1px 0px 0px inset');
});

test('the ▾ is a raised button at rest and a pressed one while its list is open, at the same 24 by 24', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openThread(page, 100);
  const drop = page.getByRole('button', { name: 'Recent pages' });
  const read = () => drop.evaluate((el) => {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { top: c.borderTopColor, left: c.borderLeftColor, bottom: c.borderBottomColor, right: c.borderRightColor, shadow: c.boxShadow, w: r.width, h: r.height };
  });
  const rest = await read();
  expect([rest.top, rest.left]).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
  expect([rest.bottom, rest.right]).toEqual(['rgb(64, 64, 64)', 'rgb(64, 64, 64)']);
  expect(rest.shadow).toContain('rgb(128, 128, 128)');
  expect([rest.w, rest.h]).toEqual([24, 24]);
  await drop.click();
  await expect(drop).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.move(0, 0);
  const open = await read();
  expect([open.top, open.left, open.bottom, open.right]).toEqual(Array(4).fill('rgb(128, 128, 128)'));
  expect([open.w, open.h]).toEqual([24, 24]);
});

/* The Browser group's icons are 20px, larger than the title bar's, as IE5's were; Go's is 16, as IE's small Go was. */
for (const [label, size] of [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 780 }]] as const) {
  test(`the Browser group's icons are 20px and Go's 16 (${label})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openThread(page, 100);
    const wh = (l: import('@playwright/test').Locator) => l.evaluate((el) => { const b = el.getBoundingClientRect(); return [b.width, b.height]; });
    expect(await wh(page.getByRole('button', { name: 'Back' }).locator('svg'))).toEqual([20, 20]);
    if (size.width > 560) expect(await wh(page.getByRole('button', { name: 'Go' }).locator('svg'))).toEqual([16, 16]);
  });
}

/* The ▼ is Windows Classic's 7 by 4 arrow, small inside its 24 by 24 button, at every width: the page icon's 1rem is the page icon's alone. */
for (const [label, size] of [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 780 }]] as const) {
  test(`the ▼ is drawn 7 by 4 inside its button (${label})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openThread(page, 100);
    const arrow = page.getByRole('button', { name: 'Recent pages' }).locator('svg');
    const r = await arrow.evaluate((el) => { const b = el.getBoundingClientRect(); return [b.width, b.height]; });
    expect(r).toEqual([7, 4]);
  });
}

/* Full Screen moved from the toolbar to the title bar's Maximize (docs/plans/2026-12-10-window-titlebar-design.md); e2e/titlebar.spec.ts holds that it enters full screen. */
test('Full Screen is the title bar\'s Maximize in Chromium, and it is a real button', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the Fullscreen API is the browser\'s: Chromium is the one this run holds');
  await page.goto('/b/general');
  const maximize = page.locator('.kb-titlebar').getByRole('button', { name: 'Maximize', exact: true });
  await expect(maximize).toBeVisible();
  await expect(toolbar(page).getByRole('button', { name: 'Full Screen' })).toHaveCount(0);
  expect((await maximize.boundingBox())!.width).toBeGreaterThan(12);
  /* Named for a screen reader, and its glyph is drawn: the icon is a real svg with a size. */
  await expect(maximize).toHaveAccessibleName('Maximize');
  const icon = await maximize.locator('svg').boundingBox();
  expect(icon!.width).toBeGreaterThan(0);
  expect(icon!.height).toBeGreaterThan(0);
});

test.describe('axe over the toolbar', () => {
  test.use({ bypassCSP: true });

  test('at rest, and with the list of recent pages open, nothing in the toolbar is a violation', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openThread(page, 100);
    /* The toolbar rendered, and axe is run on it alone: every rule stays on, and nothing outside it can be read as its. */
    await expect(toolbar(page)).toBeVisible();
    expect((await toolbar(page).locator('button').count()), 'the toolbar has its buttons').toBeGreaterThan(3);
    expect(await pageViolations(page, '.kb-tb'), 'at rest').toEqual([]);
    await page.getByRole('button', { name: 'Recent pages' }).click();
    await expect(page.getByRole('listbox', { name: 'Recent pages' })).toBeVisible();
    expect(await pageViolations(page, '.kb-tb'), 'the list open').toEqual([]);
  });
});

/**
 * The owner's word of 2026-12-06 (design, section 2): the toolbar keeps Windows Classic's gray in every theme, and the page under it keeps its theme.
 * Read as computed colors in a real cascade with the device set to dark, which jsdom's lack of media queries cannot do.
 */
test.describe('in the dark theme', () => {
  test.use({ colorScheme: 'dark' });
  const color = (page: Page, selector: string, prop: 'backgroundColor' | 'color' | 'outlineColor') =>
    page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p as 'color'], prop);

  test('the toolbar is Windows Classic\'s gray with a white Address well and black words, and the page under it is dark', async ({ page }) => {
    await page.goto(THREAD);
    await expect(page.locator('#post-1')).toBeVisible();
    expect(await color(page, 'body', 'backgroundColor'), 'the page keeps its theme').not.toBe('rgb(212, 208, 200)');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--kb-bg').trim()), 'the page\'s ground is dark').toMatch(/^#[0-3]/u);
    expect(await color(page, '.kb-tb', 'backgroundColor')).toBe('rgb(212, 208, 200)');
    expect(await color(page, '.kb-tb', 'color')).toBe('rgb(0, 0, 0)');
    expect(await color(page, '.kb-tb-addr', 'backgroundColor')).toBe('rgb(255, 255, 255)');
    expect(await color(page, '.kb-tb-addr input', 'color')).toBe('rgb(0, 0, 0)');
    expect(await color(page, '.kb-tb-status-text', 'color')).toBe('rgb(0, 0, 0)');
    expect(await color(page, '.kb-tb-zone', 'color')).toBe('rgb(0, 0, 0)');
    expect(await color(page, '.kb-tb .kb-meter', 'backgroundColor')).toBe('rgb(212, 208, 200)');
    expect(await page.locator('.kb-tb .kb-meter-fill').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('rgb(10, 36, 106)');
    /* Lit from the upper left: a white highlight inside its top edge, and below it only its gray bottom border, no white shine under the bar. */
    expect(await page.locator('.kb-tb').evaluate((el) => getComputedStyle(el).boxShadow)).toBe('rgb(255, 255, 255) 0px 1px 0px 0px inset');
    expect(await page.locator('.kb-tb').evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe('rgb(128, 128, 128)');
    await address(page).focus();
    expect(await color(page, '.kb-tb-addr input', 'outlineColor'), 'the Address\'s focus ring is black on white').toBe('rgb(0, 0, 0)');
  });

  test('the list of recent pages is white with black words', async ({ page }) => {
    await page.goto(THREAD);
    await expect(page.locator('#post-1')).toBeVisible();
    await page.getByRole('button', { name: 'Recent pages' }).click();
    const list = page.locator('.kb-tb-recent');
    await expect(list).toBeVisible();
    expect(await color(page, '.kb-tb-recent', 'backgroundColor')).toBe('rgb(255, 255, 255)');
    expect(await color(page, '.kb-tb-recent', 'color')).toBe('rgb(0, 0, 0)');
  });
});
