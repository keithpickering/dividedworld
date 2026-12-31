/**
 * The HUD as a rail beyond its acceptance cases (landscape-rail.acceptance.spec.ts; docs/plans/2026-12-30-landscape-phone-plan.md,
 * Task 2): what stands where in the rail, what gives way first, and what fixed pieces of the page do beside it. A is 844 by 390.
 */
import { expect, test, type Page } from '@playwright/test';
import { armCard } from './focus.ts';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const A = { width: 844, height: 390 };
const PAST_CAP = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone';
const WITHIN = '/?fixture=boards&story=boards-00-hud-past-the-cap--within-the-cap-phone';
const FAILED = '/?fixture=boards&story=boards-00-hud-past-the-cap--failed-phone';

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});
async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}
async function open(page: Page, url = '/b/general', size = 100, window = A, ready = '.kb-hud-hand'): Promise<void> {
  await page.setViewportSize(window);
  await page.goto(url);
  await expect(page.locator(ready).first()).toBeVisible();
  await textSize(page, size);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
}
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

test('captions center on the room and stand on the window\'s foot', async ({ page }) => {
  await open(page);
  await page.evaluate(() => (globalThis as unknown as { __kbCaptions: { say(w: object): void } }).__kbCaptions.say({ text: 'Crowd laughs', ms: 60_000, kind: 'important' }));
  await expect(page.locator('.kb-captions-bar')).toBeVisible();
  const rail = await box(page, '.kb-hud');
  await expect.poll(async () => {
    const bar = await box(page, '.kb-captions-bar');
    return Math.abs((bar.left + bar.right) / 2 - (rail.right + A.width) / 2);
  }).toBeLessThanOrEqual(1);
  await expect.poll(async () => A.height - (await box(page, '.kb-captions-bar')).bottom).toBeCloseTo(10, 0);
});

for (const size of [100, 200]) {
  test(`an armed card wraps in the full width of Hand, with the bell in view, at ${size}% text`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(PAST_CAP);
    await page.locator('.kb-hud-hand').click();
    await armCard(page, /4D Chess/u);
    await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toBeVisible();
    await page.setViewportSize(A);
    await textSize(page, size);
    await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
    const [rail, hand, alerts, menu] = [await box(page, '.kb-hud'), await box(page, '.kb-hud-hand'), await box(page, '.kb-hud-alerts'), await box(page, '.kb-hud-menu')];
    await expect(page.locator('.kb-hud-alerts')).toBeVisible();
    expect(hand.width, 'the full width').toBeGreaterThanOrEqual(rail.width - 24);
    expect(hand.top, 'under the bell and Menu').toBeGreaterThanOrEqual(Math.max(alerts.bottom, menu.bottom) - 1);
    expect(hand.bottom).toBeLessThanOrEqual(A.height + 1);
    expect(await page.locator('.kb-hud-hand').evaluate((e) => e.scrollWidth - e.clientWidth), 'the words wrap').toBeLessThanOrEqual(1);
    expect(await page.locator('.kb-hud-hand-armed').evaluate((e) => e.getBoundingClientRect().height <= e.parentElement!.getBoundingClientRect().height + 1)).toBe(true);
  });
}

const orbs = (page: Page) => page.locator('.kb-hud .kb-orb').evaluateAll((all) => {
  const r = all.map((e) => e.getBoundingClientRect());
  return { rows: new Set(r.map((b) => Math.round(b.top))).size, size: Math.round(r[0]!.width), left: Math.min(...r.map((b) => b.left)), right: Math.max(...r.map((b) => b.right)) };
});

for (const [url, size, rows, across] of [
  [WITHIN, 100, 2, 26], [WITHIN, 125, 2, 26], [WITHIN, 150, 1, 20], [WITHIN, 200, 1, 20], [PAST_CAP, 100, 1, 14], [PAST_CAP, 200, 1, 14],
] as const) {
  test(`the orbs are ${rows} row(s) at ${across}px at ${size}% text${url === PAST_CAP ? ' past the cap' : ''}, inside the rail`, async ({ page }) => {
    await open(page, url, size);
    const got = await orbs(page);
    const rail = await box(page, '.kb-hud');
    expect([got.rows, got.size]).toEqual([rows, across]);
    expect(got.left).toBeGreaterThanOrEqual(rail.left);
    expect(got.right).toBeLessThanOrEqual(rail.right);
  });
}

for (const size of [100, 200]) {
  test(`a control focused in the upper part is scrolled clear of the pinned part, at ${size}% text`, async ({ page }) => {
    await open(page, PAST_CAP, size);
    const picker = page.locator('.kb-hud-select');
    await page.locator('.kb-hud-bar').evaluate((e) => { e.scrollTop = 0; });
    await picker.focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('.kb-hud-orbs')).toBeFocused();
    const orb = await box(page, '.kb-hud-orbs');
    expect(orb.bottom).toBeLessThanOrEqual((await box(page, '.kb-hud-alerts')).top + 1);
    expect(orb.top).toBeGreaterThanOrEqual(-1);
    expect(await page.locator('.kb-hud-bar').evaluate((e) => e.scrollWidth - e.clientWidth), 'no sideways scroll').toBeLessThanOrEqual(0);
  });

  test(`the Aura figure and the estimate stay inside the rail at ${size}% text`, async ({ page }) => {
    await open(page, WITHIN, size);
    await page.locator('.kb-hud-orbs .kb-orbs-figure').evaluate((e) => { e.textContent = '100.00'; });
    await settle(page);
    const [figure, rail] = [await box(page, '.kb-hud-orbs .kb-orbs-figure'), await box(page, '.kb-hud')];
    expect(figure.right).toBeLessThanOrEqual(rail.right);
  });

  test(`a short mask name keeps the phone's size and its picker 48px, at ${size}% text`, async ({ page }) => {
    await open(page, '/b/general', size);
    const pick = await box(page, '.kb-hud-pick');
    expect(pick.height).toBeGreaterThanOrEqual(48);
    /* The seeded name takes two lines at 200%. */
    expect(pick.height).toBeLessThanOrEqual(size === 100 ? 64 : 100);
  });
}

for (const [name, window] of [['A', A], ['B', { width: 667, height: 375 }]] as const) {
  test(`at 200% text the avatar keeps its 44px, so the Aura figure is whole above the pinned part without scrolling, at ${name}`, async ({ page }) => {
    await open(page, WITHIN, 200, window);
    const [avatar, figure, pinned] = [await box(page, '.kb-hud-avatar'), await box(page, '.kb-hud .kb-orbs-figure'), await box(page, '.kb-hud-side')];
    expect([avatar.width, avatar.height]).toEqual([44, 44]);
    expect(await page.locator('.kb-hud-avatar .kb-avatar-none').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)), 'the placeholder\'s letter leaves a margin in its frame').toBeLessThanOrEqual(30);
    expect(figure.bottom, 'the figure').toBeLessThanOrEqual(pinned.top + 1);
  });
}

test('the tab bulges 12px past the rail from 14px above the orbs to 14px below, and the page is pressed beside it', async ({ page }) => {
  await open(page, WITHIN);
  const [aura, rail] = [await box(page, '.kb-hud-aura'), await box(page, '.kb-hud')];
  const at = (x: number, y: number) => page.evaluate(([px, py]) => Boolean(document.elementFromPoint(px!, py!)?.closest('.kb-hud-ground')), [x, y]);
  const middle = (aura.top + aura.bottom) / 2;
  await expect.poll(() => at(rail.right + 8, middle), { message: 'the ground is drawn in the bulge' }).toBe(true);
  expect(await at(rail.right + 8, aura.top - 1)).toBe(true);
  expect(await at(rail.right + 8, aura.top - 17)).toBe(false);
  expect(await at(rail.right + 8, aura.bottom + 17)).toBe(false);
  expect(await at(rail.right + 14, middle)).toBe(false);
});

test('a failed read of the characters keeps Try again, the bell, Menu and Hand in the rail', async ({ page }) => {
  await open(page, FAILED, 200);
  const rail = await box(page, '.kb-hud');
  const again = page.locator('.kb-hud-failed button');
  await again.scrollIntoViewIfNeeded();
  const r = await box(page, '.kb-hud-failed button');
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.right).toBeLessThanOrEqual(rail.right);
  expect(r.bottom).toBeLessThanOrEqual((await box(page, '.kb-hud-alerts')).top + 1);
  for (const selector of ['.kb-hud-alerts', '.kb-hud-menu', '.kb-hud-hand']) expect((await box(page, selector)).bottom).toBeLessThanOrEqual(A.height);
});

/* The page's own fixed pieces, each put on the page as its stylesheet draws it, since no one state has them all. */
const probe = (page: Page, className: string) => page.evaluate((name) => {
  const e = document.createElement('div');
  e.className = name;
  e.textContent = 'x';
  document.querySelector('.kb-frame')!.appendChild(e);
  const r = e.getBoundingClientRect();
  const out = { left: r.left, right: r.right, bottom: r.bottom };
  e.remove();
  return out;
}, className);

test('the new posts bar, a sheet, a modal, a float\'s sheet, the taskbar item, the vignette and the footer keep off the rail', async ({ page }) => {
  await open(page);
  const edge = (await box(page, '.kb-hud')).right;
  for (const name of ['kb-new-bar', 'kb-sheet', 'kb-overlay', 'kb-vignette', 'kb-taskbar-item']) {
    expect((await probe(page, name)).left, name).toBeGreaterThanOrEqual(edge - 1);
  }
  expect((await probe(page, 'kb-sheet')).bottom).toBeCloseTo(A.height, 0);
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-float', 'sheet'));
  const float = await page.evaluate(() => {
    const e = document.createElement('div');
    e.className = 'kb-glass kb-float';
    Object.assign(e.style, { left: '0px', right: '0px', width: 'auto', maxWidth: 'none', bottom: '0px', height: '40px' });
    document.body.appendChild(e);
    const r = e.getBoundingClientRect();
    e.remove();
    return { left: r.left, right: r.right };
  });
  expect(float.left).toBeCloseTo(edge, 0);
  expect(float.right).toBeCloseTo(A.width, 0);
  expect((await box(page, '.kb-footer')).left).toBeGreaterThanOrEqual(edge);
});

for (const window of [A, { width: 667, height: 375 }, { width: 1100, height: 450 }]) {
  test(`a closed board's desktop icon stands in the room, where a press opens the board again, at ${window.width} wide`, async ({ page }) => {
    await open(page, '/b/general', 100, window);
    const edge = (await box(page, '.kb-hud')).right;
    const bar = await box(page, '.kb-titlebar');
    const zoom = await box(page, '.kb-zoom-probe');
    expect.soft([zoom.left, zoom.right], 'the zoom is measured from the window in the room').toEqual([bar.left, bar.right]);
    await page.locator('.kb-titlebar').getByRole('button', { name: 'Close' }).click();
    const icon = page.locator('.kb-desktop-icon');
    await expect(icon).toBeVisible();
    expect((await box(page, '.kb-desktop-icon')).left).toBeGreaterThanOrEqual(edge);
    await icon.dblclick({ timeout: 5_000 });
    await expect(page.locator('.kb-tb')).toBeVisible();
  });
}

for (const window of [{ width: 560, height: 320 }, { width: 667, height: 375 }]) {
  test(`the tab falls in the page's gutter and covers none of its words, at ${window.width} wide`, async ({ page }) => {
    await open(page, '/b/general', 100, window);
    const edge = (await box(page, '.kb-hud')).right;
    /* The room beside the rail is narrow at both, so the nav is folded away (engine/ui/room.ts). */
    await expect(page.locator('.kb-nav')).toBeHidden();
    for (const selector of ['.kb-banner', '.kb-page', '.kb-footer']) expect((await box(page, selector)).left, selector).toBeGreaterThanOrEqual(edge + 12);
    const link = page.locator('.kb-crumb a').first();
    expect(await link.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + 1, (r.top + r.bottom) / 2)); }), 'the link\'s first letter is pressed').toBe(true);
  });
}

for (const window of [{ width: 667, height: 375 }, A]) {
  test(`an event band in a thread reaches no farther than the rail's tab, at ${window.width} wide`, async ({ page }) => {
    await open(page, '/?fixture=boards&moment=03-react', 100, window);
    const [rail, band] = await page.locator('.kb-page .kb-acts > .kb-act').first().evaluate((act) => {
      act.setAttribute('data-kb-event', '');
      const e = document.createElement('div');
      e.className = 'kb-event-window';
      e.style.height = '10px';
      act.querySelector('.kb-act-main')!.append(e);
      return [document.querySelector('.kb-hud')!.getBoundingClientRect().right, e.getBoundingClientRect().left];
    });
    expect(band).toBeGreaterThanOrEqual(rail! + 12);
  });
}

test('a desktop window squashed flat stands its board window in the room beside the rail', async ({ page }) => {
  await open(page, '/b/general', 100, { width: 1600, height: 450 });
  const edge = (await box(page, '.kb-hud')).right;
  const [frame, bar, tools] = [await box(page, '.kb-frame'), await box(page, '.kb-titlebar'), await box(page, '.kb-tb')];
  expect(frame.left).toBeGreaterThanOrEqual(edge);
  expect(frame.left - edge).toBeCloseTo(1600 - frame.right, -1);
  expect(bar.left).toBeCloseTo(frame.left + 4, 0);
  expect(tools.left).toBeCloseTo(frame.left + 4, 0);
  await open(page, '/b/general', 100, { width: 1300, height: 450 });
  const narrow = await box(page, '.kb-frame');
  expect(narrow.left).toBeCloseTo(edge, 0);
  expect(narrow.right).toBeCloseTo(1300, 0);
});
