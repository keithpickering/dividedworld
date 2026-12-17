/**
 * Acceptance: the phone's HUD takes the tab (docs/plans/2026-12-12-phone-hud-tab-plan.md, Task 1). Written from the
 * plan's Spec before the code; laid in unchanged by the build.
 *
 * The board stories of the end-to-end build open with reduced motion, `.kb-hud` visible. Boxes are
 * getBoundingClientRect() in the window's pixels; "inside X" is document.elementFromPoint with closest(X); a custom
 * property is read from `.kb-hud`'s inline style as a number of pixels; the tolerance is 1px unless given.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR_PHONE = '/?fixture=boards&story=boards-00-front-door--front-door-phone';
const CAP = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap';
const CAP_PHONE = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone';
const PHONE = { width: 390, height: 844 };

/** Opens a story at a size, waits for the HUD and, for a while, for the effect that sets `--tab-b` on it. */
async function open(page: Page, url: string, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto(url);
  await expect(page.locator('.kb-hud')).toBeVisible();
  // `--tab-b` is set by an effect: give it its time, then let the assertions that read it speak (a story that never sets it reads NaN)
  await expect.poll(() => page.evaluate(() => (document.querySelector('.kb-hud') as HTMLElement).style.getPropertyValue('--tab-b')), { timeout: 4000 }).not.toBe('').catch(() => undefined);
}

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number };

/** Boxes of the named elements, the tab's points and the root's measured height, all read in the page. */
async function read(page: Page, selectors: Record<string, string>) {
  return page.evaluate((sel) => {
    const box = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
    const boxes: Record<string, Box | null> = {};
    for (const [k, s] of Object.entries(sel)) boxes[k] = box(document.querySelector(s));
    const hud = document.querySelector('.kb-hud') as HTMLElement;
    const num = (n: string) => parseFloat(hud.style.getPropertyValue(n));
    return {
      boxes,
      tabB: num('--tab-b'),
      tabC: num('--tab-c'),
      zoom: (hud as unknown as { currentCSSZoom?: number }).currentCSSZoom ?? 1,
      width: window.innerWidth,
    };
  }, selectors);
}

const need = (b: Box | null | undefined, what: string): Box => { expect(b, `${what} is drawn`).toBeTruthy(); return b as Box; };

/** True when the element at the point is inside `.kb-hud`. */
function insideHud(page: Page, x: number, y: number) {
  return page.evaluate(([px, py]) => { const e = document.elementFromPoint(px as number, py as number); return !!e && e.closest('.kb-hud') !== null; }, [x, y]);
}

test('CAP_PHONE: the seam is drawn', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const display = await page.evaluate(() => getComputedStyle(document.querySelector('.kb-hud-seam')!).display);
  expect(display, 'the seam is not display: none').not.toBe('none');
});

test('CAP_PHONE: the aura is centered, below the HUD top and above the Hand button', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const m = await read(page, { hud: '.kb-hud', aura: '.kb-hud-aura', hand: '.kb-hud-hand' });
  const hud = need(m.boxes.hud, 'hud'), aura = need(m.boxes.aura, 'aura'), hand = need(m.boxes.hand, 'hand');
  expect(Math.abs((aura.left + aura.right) / 2 - m.width / 2), 'centered on the window').toBeLessThanOrEqual(1);
  expect(aura.top, 'top at or below the HUD top').toBeGreaterThanOrEqual(hud.top - 1);
  expect(aura.bottom, 'bottom at or above the Hand button top').toBeLessThanOrEqual(hand.top + 1);
});

test('CAP_PHONE: the tab points follow the aura', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const m = await read(page, { aura: '.kb-hud-aura' });
  const aura = need(m.boxes.aura, 'aura');
  expect(Math.abs(m.tabB - (aura.left - 20)), '--tab-b is the aura left less 20').toBeLessThanOrEqual(1);
  expect(Math.abs(m.tabC - (aura.right + 20)), '--tab-c is the aura right plus 20').toBeLessThanOrEqual(1);
  expect(m.tabB, '--tab-b is more than 28').toBeGreaterThan(28);
});

test('[holds] CAP_PHONE: the orbs row and figures sit inside the aura on one line', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const m = await read(page, { aura: '.kb-hud-aura', row: '.kb-orbs-row', figures: '.kb-orbs-figures' });
  const aura = need(m.boxes.aura, 'aura'), row = need(m.boxes.row, 'row'), figures = need(m.boxes.figures, 'figures');
  for (const [name, b] of [['row', row], ['figures', figures]] as const) {
    expect(b.left, `${name} left inside the aura`).toBeGreaterThanOrEqual(aura.left - 1);
    expect(b.right, `${name} right inside the aura`).toBeLessThanOrEqual(aura.right + 1);
    expect(b.top, `${name} top inside the aura`).toBeGreaterThanOrEqual(aura.top - 1);
    expect(b.bottom, `${name} bottom inside the aura`).toBeLessThanOrEqual(aura.bottom + 1);
  }
  expect(Math.abs((row.top + row.bottom) / 2 - (figures.top + figures.bottom) / 2), 'vertical centers within 2px').toBeLessThanOrEqual(2);
});

test('CAP_PHONE: the points over the tab\'s flanks are not inside the HUD', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const m = await read(page, { hud: '.kb-hud' });
  const hud = need(m.boxes.hud, 'hud');
  expect(await insideHud(page, 4, hud.top + 8), 'the left flank').toBe(false);
  expect(await insideHud(page, 386, hud.top + 8), 'the right flank').toBe(false);
});

test('[holds] CAP_PHONE: the point over the tab\'s middle is inside the HUD', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const m = await read(page, { hud: '.kb-hud' });
  const hud = need(m.boxes.hud, 'hud');
  expect(await insideHud(page, 195, hud.top + 8)).toBe(true);
});

test('[holds] CAP_PHONE: the past-the-cap line is drawn once, below the Hand button', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const found = await page.evaluate(() => {
    const needle = 'est. past the cap';
    const holds = (e: Element) => (e.textContent ?? '').includes(needle);
    const drawn = Array.from(document.querySelectorAll('body *')).filter((e) => {
      if (!holds(e)) return false;
      if (e.getBoundingClientRect().height <= 4) return false;
      // the element itself, not an ancestor: none of its children holds the text and is drawn
      return !Array.from(e.children).some((c) => holds(c) && c.getBoundingClientRect().height > 4);
    });
    const hand = document.querySelector('.kb-hud-hand')!.getBoundingClientRect();
    return { count: drawn.length, tops: drawn.map((e) => e.getBoundingClientRect().top), handBottom: hand.bottom };
  });
  expect(found.count, 'exactly one drawn element holds the line').toBe(1);
  expect(found.tops[0], 'its top is at or below the Hand button bottom').toBeGreaterThanOrEqual(found.handBottom - 1);
});

test('[holds] CAP_PHONE: the My log link keeps the way out in its name', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const link = page.getByRole('link', { name: /^My log/ });
  await expect(link).toHaveAccessibleName(/Spend some before the settlement, or it won't fit\./);
});

test('[holds] CAP_PHONE: the measured height is the HUD\'s, rounded up', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  await expect.poll(() => page.evaluate(() => {
    const h = document.querySelector('.kb-hud')!.getBoundingClientRect().height;
    return parseFloat(document.documentElement.style.getPropertyValue('--kb-hud-measured')) - Math.ceil(h);
  })).toBe(0);
});

test('[holds] CAP_PHONE at 320 by 700: the page does not scroll sideways and the orbs link is within the window', async ({ page }) => {
  await open(page, CAP_PHONE, { width: 320, height: 700 });
  const scroll = await page.evaluate(() => (document.scrollingElement as HTMLElement).scrollWidth);
  expect(scroll, 'the scrolling element is at most 320 wide').toBeLessThanOrEqual(320);
  const m = await read(page, { orbs: '.kb-hud-orbs' });
  const orbs = need(m.boxes.orbs, 'the orbs link');
  expect(orbs.left, 'left within the window').toBeGreaterThanOrEqual(-1);
  expect(orbs.right, 'right within the window').toBeLessThanOrEqual(m.width + 1);
});

test('CAP_PHONE: the past-the-cap line is outside the aura and does not overlap its box', async ({ page }) => {
  await open(page, CAP_PHONE, PHONE);
  const r = await page.evaluate(() => {
    const needle = 'est. past the cap';
    const holds = (e: Element) => (e.textContent ?? '').includes(needle);
    const drawn = Array.from(document.querySelectorAll('body *')).filter((e) => holds(e) && e.getBoundingClientRect().height > 4 && !Array.from(e.children).some((c) => holds(c) && c.getBoundingClientRect().height > 4));
    const e = drawn[0];
    const a = document.querySelector('.kb-hud-aura')!.getBoundingClientRect();
    const n = e?.getBoundingClientRect();
    const overlap = !!n && n.left < a.right && n.right > a.left && n.top < a.bottom && n.bottom > a.top;
    return { found: !!e, inside: e ? e.closest('.kb-hud-aura') !== null : null, overlap };
  });
  expect(r.found, 'the line is drawn').toBe(true);
  expect(r.inside, 'not inside the aura').toBe(false);
  expect(r.overlap, 'its box does not overlap the aura\'s').toBe(false);
});

test('DOOR_PHONE: six sockets, each 30 by 30', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const sizes = await page.evaluate(() => Array.from(document.querySelectorAll('.kb-hud-socket')).map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
  expect(sizes.length, 'six sockets').toBe(6);
  for (const { w, h } of sizes) {
    expect(Math.abs(w - 30), 'width 30').toBeLessThanOrEqual(0.5);
    expect(Math.abs(h - 30), 'height 30').toBeLessThanOrEqual(0.5);
  }
});

test('DOOR_PHONE: the empty aura is centered, holds the sockets and sets the tab points', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const m = await read(page, { aura: '.kb-hud-aura', sockets: '.kb-hud-sockets' });
  const aura = need(m.boxes.aura, 'aura'), sockets = need(m.boxes.sockets, 'sockets');
  expect(Math.abs((aura.left + aura.right) / 2 - m.width / 2), 'centered on the window').toBeLessThanOrEqual(1);
  expect(sockets.left, 'sockets left inside the aura').toBeGreaterThanOrEqual(aura.left - 1);
  expect(sockets.right, 'sockets right inside the aura').toBeLessThanOrEqual(aura.right + 1);
  expect(sockets.top, 'sockets top inside the aura').toBeGreaterThanOrEqual(aura.top - 1);
  expect(sockets.bottom, 'sockets bottom inside the aura').toBeLessThanOrEqual(aura.bottom + 1);
  expect(Math.abs(m.tabB - (aura.left - 20)), '--tab-b is the aura left less 20').toBeLessThanOrEqual(1);
  expect(Math.abs(m.tabC - (aura.right + 20)), '--tab-c is the aura right plus 20').toBeLessThanOrEqual(1);
  expect(m.tabB, '--tab-b is more than 28').toBeGreaterThan(28);
});

test('[holds] DOOR_PHONE: the aura line is not drawn', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const h = await page.evaluate(() => { const e = document.querySelector('.kb-hud-aura-line'); return e ? e.getBoundingClientRect().height : 0; });
  expect(h).toBe(0);
});

test('DOOR_PHONE: the points over the tab\'s flanks are not inside the HUD', async ({ page }) => {
  await open(page, DOOR_PHONE, PHONE);
  const m = await read(page, { hud: '.kb-hud' });
  const hud = need(m.boxes.hud, 'hud');
  expect(await insideHud(page, 4, hud.top + 8), 'the left flank').toBe(false);
  expect(await insideHud(page, 386, hud.top + 8), 'the right flank').toBe(false);
});

test('[holds] CAP: the desk\'s tab points are the aura\'s box less and plus 20, scaled by the HUD\'s zoom', async ({ page }) => {
  await open(page, CAP, { width: 1440, height: 1000 });
  const m = await read(page, { aura: '.kb-hud-aura' });
  const aura = need(m.boxes.aura, 'aura');
  expect(Math.abs(m.tabB * m.zoom - (aura.left - 20)), '--tab-b').toBeLessThanOrEqual(2);
  expect(Math.abs(m.tabC * m.zoom - (aura.right + 20)), '--tab-c').toBeLessThanOrEqual(2);
});
