import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * The first-load splash end to end (docs/plans/2026-11-27-first-load-splash-design.md; plan Task 7), under `vite preview`, so the page's
 * real Content-Security-Policy applies: the splash's script and stylesheet are files of the page's own origin, and nothing here may be
 * refused. The e2e build runs on the in-memory backend, which answers inside the page, so the first route's load is held where the
 * browser can see it: the backend's own chunk (assets/fake-*.js), asked for before any screen can load. Holding it holds the first route.
 */
const THREAD = '/t/00000000-0000-4000-8000-00000000000d';
const FAKE = '**/assets/fake-*.js';
const BUNDLE = '**/assets/index-*.js';

/** The console's Content-Security-Policy reports, and the page's own errors, for a case to end on. */
function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on('console', (m) => { if (/content security policy/iu.test(m.text())) seen.push(m.text()); });
  page.on('pageerror', (e) => seen.push(e.message));
  return seen;
}

/** Holds each request to `pattern` until `release()`, then lets them go on to the server. */
async function hold(page: Page, pattern: string): Promise<() => void> {
  const held: Route[] = [];
  let open = false;
  await page.route(pattern, (route) => {
    if (open) void route.continue();
    else held.push(route);
  });
  return () => { open = true; for (const route of held.splice(0)) void route.continue(); };
}

const splash = (page: Page) => page.locator('#kb-splash');
/**
 * Goes to `path` and waits for the splash's own sheet to apply. The sheet is linked in the document's head, so the browser paints nothing before it is in; but a test that goes on at the
 * commit can ask first, and then neither layout's meter is hidden yet and both answer to `progressbar` (#2020).
 */
async function gotoSplash(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: 'commit' });
  await page.waitForFunction(() => [...document.styleSheets].some((s) => /\/splash-[^/]*\.css$/u.test(s.href ?? '')) && document.getElementById('kb-splash') !== null);
}
/* Two layouts hold a fill (the centered meter's and the toolbar's): the one on screen is the one read. */
const fillColors = (page: Page) => page.locator('.kb-splash-fill:visible').evaluate((el) => getComputedStyle(el).backgroundImage);

test('a held first load shows the meter and the address, then the page draws and the splash is gone', async ({ page }) => {
  const violations = watch(page);
  const release = await hold(page, FAKE);
  await gotoSplash(page, THREAD);
  await expect(splash(page)).toBeVisible();
  await expect(splash(page).getByRole('progressbar', { name: 'Loading the page' })).toBeVisible();
  await expect(page.locator('#kb-splash-text')).toHaveText(/^Opening localhost:\d+\/t\/00000000…$/u);
  /* Every value the banner's meter takes, in order: a mutation observer sees each change, which a frame loop can miss. */
  await page.evaluate(() => {
    const w = window as unknown as { __meter: string[] };
    w.__meter = [];
    const read = () => {
      for (const bar of document.querySelectorAll('[role="progressbar"]:not(.kb-splash-meter)')) {
        const now = bar.getAttribute('aria-valuenow');
        if (now !== null && w.__meter[w.__meter.length - 1] !== now) w.__meter.push(now);
      }
    };
    new MutationObserver(read).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuenow'] });
  });
  release();
  await expect(page.locator('#post-1')).toBeVisible();
  await expect(splash(page)).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('progressbar', { name: 'Loading the page' })).toHaveAttribute('aria-valuenow', '0');
  const seen = await page.evaluate(() => (window as unknown as { __meter: string[] }).__meter);
  expect(seen.slice(0, 2)).toEqual(['100', '0']);
  expect(violations).toEqual([]);
});

test('after a visit under a dark-only theme, the next held first load paints that theme\'s ground, not the house fallback', async ({ page }) => {
  const violations = watch(page);
  /* The house fallback, on a device that asks for light: the meter's fill is the house's navy. */
  const release0 = await hold(page, FAKE);
  await gotoSplash(page, THREAD);
  await expect(splash(page)).toBeVisible();
  const fallback = await fillColors(page);
  const fallbackBg = await splash(page).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(fallback).toContain('rgb(10, 36, 106)');
  release0();
  await expect(page.locator('#post-1')).toBeVisible();
  /* One visit under Midnight, a theme that comes in dark only. */
  await page.goto('/settings?section=board');
  await page.getByRole('radiogroup').filter({ has: page.getByRole('radio', { name: /Midnight/u }) }).getByRole('radio', { name: /Midnight/u }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('html')).toHaveAttribute('data-kb-mode', 'dark');
  await expect(page.getByText('Saved to your account.')).toBeVisible();
  /* The engine writes the colors once the theme is on the page; the earlier visit had already written the house's, so wait for Midnight's (a dark record). */
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('kb-splash') ?? ''), { message: 'the splash colors remembered' }).toContain('"mode":"dark"');
  /* A reload with the load held: the splash is drawn in the saved colors before the app is there. */
  await page.unroute(FAKE);
  const release = await hold(page, FAKE);
  await gotoSplash(page, THREAD);
  await expect(splash(page)).toBeVisible();
  /* The meter's navy is Windows Classic's in the dark theme too (the owner's word of 2026-12-06), so the fill no longer tells the saved theme from the fallback; the page's ground does. */
  expect(await fillColors(page)).toContain('rgb(10, 36, 106)');
  expect(await splash(page).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(fallbackBg);
  release();
  await expect(page.locator('#post-1')).toBeVisible();
  await expect(splash(page)).toHaveCount(0);
  expect(violations).toEqual([]);
});

test('with the bundle never arriving, the splash says so at twenty seconds, and Try again loads the page once it can', async ({ page }) => {
  const violations = watch(page);
  /* Stopped before the page is opened, so the twenty seconds are the test's alone: a clock that ran on through a load of over a second was past twenty when it had been moved nineteen. */
  await page.clock.install({ time: new Date('2026-12-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-01T00:00:01Z'));
  await page.route(BUNDLE, (route) => route.abort());
  await gotoSplash(page, THREAD);
  await expect(splash(page).getByRole('progressbar')).toBeVisible();
  await page.clock.fastForward(19_000);
  await expect(splash(page).getByRole('progressbar')).toBeVisible();
  await page.clock.fastForward(2_000);
  await expect(splash(page).getByRole('heading', { level: 1, name: 'This page could not be displayed' })).toBeVisible();
  await expect(splash(page).getByRole('progressbar')).toHaveCount(0);
  const retry = splash(page).getByRole('link', { name: 'Try again' });
  await expect(retry).toHaveAttribute('href', new RegExp(`${THREAD}$`, 'u'));
  /* The way out is the address itself: with the bundle reachable again, it loads. */
  await page.clock.resume();
  await page.unroute(BUNDLE);
  await retry.click();
  await expect(page.locator('#post-1')).toBeVisible();
  await expect(splash(page)).toHaveCount(0);
  expect(violations).toEqual([]);
});

test('with JavaScript off, the noscript line shows and no meter does', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const violations = watch(page);
  await page.goto(THREAD);
  /* Playwright's text and role queries skip a noscript element, so the line is found by its class. */
  await expect(page.locator('.kb-splash-noscript')).toHaveText('This site needs JavaScript to run.');
  await expect(page.locator('.kb-splash-noscript')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.locator('.kb-splash-meter')).toBeHidden();
  expect(violations).toEqual([]);
  await context.close();
});

/**
 * The toolbar's own splash (docs/plans/2026-12-06-browser-toolbar-design.md, section 4; plan Task 11). A device that last drew the board signed in
 * has the flag the toolbar writes (`kb-splash-board`), so the first load of a board path draws the toolbar, with its meter running, before the app is
 * there, and the real toolbar takes over in the same place: the two stand in one box to the pixel, at a desk, between and on a phone. A glass path is
 * the centered meter, flag or no flag.
 */
const BOARD_FLAG = 'kb-splash-board';
const box = async (locator: ReturnType<Page['locator']>) => (await locator.boundingBox())!;
/** Where a toolbar row's drawn buttons and its Address stand, left to right, in whole px: one shape for the splash's row and the real one's. */
const row = (page: Page, tb: '.kb-splash-tb' | '.kb-tb') => page.locator(tb).evaluate((el) => {
  const drawn = [...el.querySelectorAll('[class~="kb-splash-tb-btn"], [class~="kb-tb-btn"], [class~="kb-splash-tb-addr"], [class~="kb-tb-addr"]')].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
  return drawn.map((b) => [Math.round(b.left), Math.round(b.width)]);
});

/** One signed-in visit with nothing held, so the toolbar has written its flag, and the colors the splash will paint are saved. */
async function visitSignedIn(page: Page) {
  await page.goto(THREAD);
  await expect(page.locator('#post-1')).toBeVisible();
  await expect.poll(() => page.evaluate((k) => window.localStorage.getItem(k), BOARD_FLAG), { message: 'the toolbar wrote its flag' }).toBe('1');
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('kb-splash') ?? ''), { message: 'the splash colors remembered' }).not.toBe('');
}

for (const [label, size] of [['desk', { width: 1280, height: 800 }], ['mid', { width: 700, height: 800 }], ['phone', { width: 390, height: 800 }]] as const) {
  test(`${label}: after a signed-in visit a fresh load of a thread shows the splash toolbar, and the real toolbar replaces it with its box unchanged to the pixel`, async ({ page }) => {
    const violations = watch(page);
    await page.setViewportSize(size);
    await visitSignedIn(page);
    const release = await hold(page, FAKE);
    await gotoSplash(page, THREAD);
    await expect(page.locator('html')).toHaveClass(/kb-splash-board/u);
    const drawn = page.locator('.kb-splash-tb');
    await expect(drawn).toBeVisible();
    /* The centered layout is not drawn under it, and the toolbar's meter is running with the page's address in its status pane. */
    await expect(page.locator('.kb-splash-meter')).toBeHidden();
    await expect(drawn.getByRole('progressbar', { name: 'Loading the page' })).toBeVisible();
    if (size.width > 860) await expect(drawn.locator('.kb-splash-tb-status-text')).toContainText('Opening page');
    /* Back's icon is the real toolbar's 20px. */
    expect(await drawn.locator('.kb-splash-tb-btn svg').first().evaluate((el) => { const b = el.getBoundingClientRect(); return [b.width, b.height]; })).toEqual([20, 20]);
    /* The drawn ▼ is the real toolbar's 7 by 4, not the page icon's 1rem. */
    expect(await drawn.locator('.kb-splash-tb-drop svg').evaluate((el) => { const b = el.getBoundingClientRect(); return [b.width, b.height]; })).toEqual([7, 4]);
    /* The window's two bars (docs/plans/2026-12-10-window-titlebar-design.md): the title bar at the window's top, and the toolbar directly under it (the title bar's 18px, and 20px on a phone, 560px and narrower). On a phone the title bar is in the page's flow and the toolbar sticks under it: at rest, the same boxes. */
    const drawnTitle = page.locator('.kb-splash-titlebar');
    await expect(drawnTitle).toBeVisible();
    const beforeTitle = await box(drawnTitle);
    expect(beforeTitle.y, 'the title bar at the window\'s top').toBe(0);
    const barHeight = size.width <= 560 ? 20 : 18;
    expect(beforeTitle.height, `the title bar's ${barHeight}px`).toBe(barHeight);
    expect(beforeTitle.width, 'across the window').toBe(size.width);
    const before = await box(drawn);
    expect(before.y, 'the toolbar directly under the title bar').toBe(barHeight);
    expect(before.width, 'across the window').toBe(size.width);
    const buttons = await row(page, '.kb-splash-tb');
    release();
    /* The real toolbar is up while the splash holds its last 250 ms; then the splash is gone. */
    const real = page.locator('.kb-tb');
    const realTitle = page.locator('.kb-titlebar');
    await expect(real).toBeVisible();
    expect(await box(real), 'the real toolbar where the splash\'s was').toEqual(before);
    expect(await box(realTitle), 'the real title bar where the splash\'s was').toEqual(beforeTitle);
    /* What is in the row stands still too: a button drawn in one and not the other moves every one after it (issue #2095). */
    expect(await row(page, '.kb-tb'), 'each button and the Address where the splash drew it').toEqual(buttons);
    await expect(splash(page)).toHaveCount(0);
    expect(await box(real), 'and still, once the splash is gone').toEqual(before);
    expect(await box(realTitle), 'and the title bar too').toEqual(beforeTitle);
    await expect(page.locator('#post-1')).toBeVisible();
    expect(violations).toEqual([]);
  });
}

/**
 * Windowed (the board-window design, section 8; plan Task 7): wider than the board's window the splash draws the window as the app does, and the
 * hand-off moves nothing: the title bar, the toolbar, the frame's two edges and the scrollbar's column each stand where the real ones will. 1921 is
 * odd, where the window's left edge is rounded down (frame.css) and the splash must round the same way.
 */
for (const width of [1920, 1921]) {
  test(`${width} wide: the splash's window, bars and scrollbar stand where the real ones do, and the hand-off moves none`, async ({ page }) => {
    const violations = watch(page);
    await page.setViewportSize({ width, height: 1080 });
    await visitSignedIn(page);
    const release = await hold(page, FAKE);
    await gotoSplash(page, THREAD);
    await expect(page.locator('html')).toHaveClass(/kb-splash-board/u);
    const left = Math.floor((width - 1280) / 2);
    const frame = page.locator('.kb-splash-window');
    await expect(frame).toBeVisible();
    const title = await box(page.locator('.kb-splash-titlebar'));
    const bar = await box(page.locator('.kb-splash-tb'));
    const drawnFrame = await box(frame);
    const wsb = await box(page.locator('.kb-splash-wsb'));
    expect(drawnFrame, 'the panel is the window, 1280 wide, on a whole pixel').toMatchObject({ x: left, y: 0, width: 1280 });
    expect(title, 'the title bar inside the frame\'s edges').toMatchObject({ x: left + 4, y: 0, width: 1272 });
    expect(bar, 'the toolbar inside them, under the title bar').toMatchObject({ x: left + 4, y: 18, width: 1272 });
    expect(wsb, 'the scrollbar column in the right edge, from under the toolbar').toMatchObject({ x: left + 1280 - 4 - 16, y: 48, width: 16 });
    /* Outside the panel the desktop's ground, inside it the page's: read off the splash's own pixels. */
    const grounds = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const paint = (v: string) => { const p = document.createElement('i'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
      return {
        outside: getComputedStyle(document.querySelector('.kb-splash')!).backgroundColor,
        glass: paint(css.getPropertyValue('--kb-splash-glass-ground')),
        inside: getComputedStyle(document.querySelector('.kb-splash-window')!).backgroundColor,
        page: paint(css.getPropertyValue('--kb-splash-page-bg')),
      };
    });
    expect(grounds.outside, 'the desktop outside the window is the glass\'s ground').toBe(grounds.glass);
    expect(grounds.inside, 'the panel is the page\'s ground').toBe(grounds.page);
    release();
    await expect(page.locator('.kb-tb')).toBeVisible();
    expect(await box(page.locator('.kb-titlebar')), 'the real title bar where the splash\'s was').toEqual(title);
    expect(await box(page.locator('.kb-tb')), 'the real toolbar where the splash\'s was').toEqual(bar);
    await expect(splash(page)).toHaveCount(0);
    await expect(page.locator('#post-1')).toBeVisible();
    const real = await box(page.locator('.kb-frame'));
    expect({ x: real.x, width: real.width }, 'the real frame\'s two edges where the splash\'s were').toEqual({ x: drawnFrame.x, width: drawnFrame.width });
    /* The column's foot is not compared, only its x, y and width: the splash's bar runs to the screen's foot, and the app's stops at --kb-hud-band (0 until the HUD mounts), the HUD covering the difference. */
    const realBar = await box(page.locator('.kb-wsb'));
    expect({ x: realBar.x, y: realBar.y, width: realBar.width }, 'the real scrollbar\'s column where the splash\'s was').toEqual({ x: wsb.x, y: wsb.y, width: wsb.width });
    expect(violations).toEqual([]);
  });
}

test('a fresh load of /log, a glass page, shows the centered splash even where the toolbar flag is set', async ({ page }) => {
  const violations = watch(page);
  await visitSignedIn(page);
  const release = await hold(page, FAKE);
  await gotoSplash(page, '/log');
  await expect(splash(page)).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/kb-splash-board/u);
  await expect(page.locator('.kb-splash-tb')).toBeHidden();
  await expect(page.locator('.kb-splash-meter')).toBeVisible();
  await expect(page.locator('#kb-splash-text')).toHaveText(/^Opening localhost:\d+\/log…$/u);
  /* Centered: the meter's middle is the window's middle across, not in a toolbar's row at the top. */
  const meterBox = await box(page.locator('.kb-splash-meter'));
  const viewport = page.viewportSize()!;
  expect(Math.abs(meterBox.x + meterBox.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(meterBox.y).toBeGreaterThan(40);
  release();
  await expect(splash(page)).toHaveCount(0);
  expect(violations).toEqual([]);
});

/**
 * The owner's word of 2026-12-06 (design, section 2): the toolbar is Windows Classic's gray in the dark theme too, so the splash's toolbar draws the
 * same fixed colors from the first paint, and the hand-off to the real toolbar changes none of them.
 */
test.describe('in the dark theme', () => {
  test.use({ colorScheme: 'dark' });
  const paint = (page: Page, selector: string) =>
    page.locator(selector).first().evaluate((el) => { const s = getComputedStyle(el); return { background: s.backgroundColor, color: s.color }; });

  test('the splash toolbar draws the classic face, a white Address well and black words, as the real toolbar does', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await visitSignedIn(page);
    const release = await hold(page, FAKE);
    await gotoSplash(page, THREAD);
    await expect(page.locator('.kb-splash-tb')).toBeVisible();
    expect((await paint(page, '.kb-splash-tb')).background).toBe('rgb(212, 208, 200)');
    expect((await paint(page, '.kb-splash-tb')).color).toBe('rgb(0, 0, 0)');
    expect(await page.locator('.kb-splash-tb').evaluate((el) => getComputedStyle(el).boxShadow), 'no white shine under the bar, as on the real toolbar').toBe('rgb(255, 255, 255) 0px 1px 0px 0px inset');
    expect((await paint(page, '.kb-splash-tb-addr')).background).toBe('rgb(255, 255, 255)');
    expect((await paint(page, '.kb-splash-tb-addr-text')).color).toBe('rgb(0, 0, 0)');
    expect((await paint(page, '.kb-splash-tb-status-text')).color).toBe('rgb(0, 0, 0)');
    expect(await fillColors(page)).toContain('rgb(10, 36, 106)');
    release();
    await expect(page.locator('#post-1')).toBeVisible();
    await expect(splash(page)).toHaveCount(0);
    expect((await paint(page, '.kb-tb')).background).toBe('rgb(212, 208, 200)');
    expect((await paint(page, '.kb-tb-addr')).background).toBe('rgb(255, 255, 255)');
  });
});
