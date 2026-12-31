/**
 * The hand beside the rail beyond its acceptance cases (landscape-hand.acceptance.spec.ts; docs/plans/2026-12-30-landscape-phone-plan.md,
 * Task 6): which parts share a row at which text size, that the sheet is the room with nothing cut and nothing sideways in every state, and
 * that it stands, closes and moves from the rail. A is 844 by 390 and B 667 by 375.
 */
import { expect, test, type Page } from '@playwright/test';
import { armCard } from './focus.ts';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type E2eWindow = typeof globalThis & { __kbFake: { signInAs(a: unknown): void; seed: { account(id: string): unknown; character(a: unknown, name: string, cls: string): void } } };

const A = { width: 844, height: 390 };
const B = { width: 667, height: 375 };
const UPRIGHT = { width: 390, height: 844 };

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
const drawer = (page: Page) => page.locator('.kb-hand-drawer');

async function open(page: Page, window = A, size = 100): Promise<void> {
  await page.setViewportSize(window);
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await textSize(page, size);
}
async function openHand(page: Page, window = A, size = 100): Promise<void> {
  await open(page, window, size);
  await page.locator('.kb-hud-hand').press('Enter');
  await expect(drawer(page)).toBeVisible();
  await settle(page);
}

/** Whether what is drawn at an element's middle is the element. The smoke takes no press, so for the look every part of the sheet takes one. */
const seen = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const every = document.head.appendChild(document.createElement('style'));
  every.textContent = '.kb-hand-drawer, .kb-hand-drawer * { pointer-events: auto !important; }';
  const r = e.getBoundingClientRect();
  const drawn = e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  every.remove();
  return drawn;
});

/** Two boxes share a row where their heights overlap. */
const overlap = (a: { top: number; bottom: number }, b: { top: number; bottom: number }) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);

/** How far the sheet runs past its box sideways, and what in it, outside the swiped row, lies past its edges. */
const sideways = (page: Page) => drawer(page).evaluate((d) => {
  const r = d.getBoundingClientRect();
  const past = [...d.querySelectorAll<HTMLElement>('.kb-hand-head, .kb-hand-close, .kb-hand-finder, .kb-hand-group .kb-glass-button, .kb-hand-says, .kb-hand-vending a, .kb-hand-empty')]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1); })
    .map((e) => e.className);
  return { scroll: d.scrollWidth - d.clientWidth, past };
});
const NONE = { scroll: 0, past: [] };

for (const [name, window] of [['A', A], ['B', B]] as const) {
  for (const size of [100, 125]) {
    test(`at ${name}, ${size}% text, the chips stand on the heading's row and the card's line beside the Vending Machine`, async ({ page }) => {
      await openHand(page, window, size);
      const [head, finder, close] = [await box(page, '.kb-hand-head'), await box(page, '.kb-hand-finder'), await box(page, '.kb-hand-close')];
      expect(overlap(head, finder), 'the chips beside the heading').toBeGreaterThan(10);
      expect(finder.left).toBeGreaterThanOrEqual(head.right - 1);
      expect(finder.right).toBeLessThanOrEqual(close.left + 1);
      expect(await seen(page, '.kb-hand-head'), 'the heading is drawn over the sheet\'s smoke').toBe(true);
      const [says, vending] = [await box(page, '.kb-hand-says'), await box(page, '.kb-hand-vending a')];
      expect(overlap(says, vending), 'the line beside the button').toBeGreaterThan(10);
      expect(says.right).toBeLessThanOrEqual(vending.left + 1);
      expect(await sideways(page)).toEqual(NONE);
    });
  }
  for (const size of [150, 200]) {
    test(`at ${name}, ${size}% text, the chips, the card's line and the Vending Machine each take their own row`, async ({ page }) => {
      await openHand(page, window, size);
      const [head, finder, close] = [await box(page, '.kb-hand-head'), await box(page, '.kb-hand-finder'), await box(page, '.kb-hand-close')];
      expect(finder.top).toBeGreaterThanOrEqual(Math.max(head.bottom, close.bottom) - 1);
      expect(overlap(head, close), 'Close stays on the heading\'s row').toBeGreaterThan(10);
      expect(await seen(page, '.kb-hand-head'), 'the heading is drawn over the sheet\'s smoke').toBe(true);
      const [says, vending] = [await box(page, '.kb-hand-says'), await box(page, '.kb-hand-vending a')];
      expect(vending.top).toBeGreaterThanOrEqual(says.bottom - 1);
      const sheet = await box(page, '.kb-hand-drawer');
      expect(Math.abs((vending.left + vending.right) / 2 - (sheet.left + 1 + sheet.right) / 2), 'the button in the middle of its row').toBeLessThanOrEqual(2);
      expect(await sideways(page)).toEqual(NONE);
    });
  }
}

test('the sheet is the room: no cut, no edge at its top, a line down its left, and what it holds is spread to its foot', async ({ page }) => {
  await openHand(page, { width: 932, height: 430 });
  const look = await drawer(page).evaluate((d) => { const c = getComputedStyle(d); return { cut: c.clipPath, top: parseFloat(c.borderTopWidth), left: parseFloat(c.borderLeftWidth), color: c.borderLeftColor, edge: c.getPropertyValue('--kb-glass-edge-hi').trim() }; });
  expect(look.cut).toBe('none');
  expect(look.top).toBe(0);
  expect(look.left).toBeGreaterThan(0);
  const sheet = await box(page, '.kb-hand-drawer');
  expect(sheet.top).toBeCloseTo(0, 0);
  expect(sheet.bottom).toBeCloseTo(430, 0);
  expect(sheet.bottom - (await box(page, '.kb-hand-vending a')).bottom, 'no dead band under the last row, past the room the card\'s line keeps').toBeLessThanOrEqual(44);
});

/* The boards' own hand holds one type, so no pair of chips leaves it empty: the demo world's player is dealt a Sweet Move, a Salty Move and a Salty Gimmick (hand-arc.spec.ts). */
const dealTwoTypes = (page: Page) => page.addInitScript(() => {
  let demo: unknown;
  Object.defineProperty(globalThis, '__kbDemo', {
    configurable: true,
    get: () => demo,
    set(v: { me: unknown }) {
      demo = v;
      (globalThis as unknown as { __kbFake: { seed: { cards: (me: unknown, c: Record<string, number>) => void } } }).__kbFake.seed.cards(v.me, { 'stick-around': 1, whoops: 1, 'heat-magnet': 1 });
    },
  });
});

for (const window of [A, B]) {
  for (const size of [100, 200]) {
    test(`with no card matching at ${window.width} wide, ${size}% text, the words stand in the sheet and nothing runs sideways`, async ({ page }) => {
      await dealTwoTypes(page);
      await openHand(page, window, size);
      await drawer(page).getByRole('button', { name: 'Sweet', exact: true }).click();
      await drawer(page).getByRole('button', { name: 'Gimmick', exact: true }).click();
      await expect(drawer(page).locator('.kb-hand-none')).toBeVisible();
      await settle(page);
      await expect(drawer(page).locator('.kb-hand-says')).toHaveCount(0);
      expect(await sideways(page)).toEqual(NONE);
      const [sheet, none] = [await box(page, '.kb-hand-drawer'), await box(page, '.kb-hand-none')];
      expect(none.left).toBeGreaterThan(sheet.left);
      expect(none.right).toBeLessThan(sheet.right);
      const vending = await box(page, '.kb-hand-vending a');
      expect(vending.top, 'the button under the words').toBeGreaterThanOrEqual(none.bottom - 1);
      expect(Math.abs((vending.left + vending.right) / 2 - (sheet.left + sheet.right) / 2), 'alone on its row it is centered').toBeLessThanOrEqual(2);
    });
  }
}

for (const size of [100, 200]) {
  test(`at ${size}% text the focus ring of Close is whole inside the sheet`, async ({ page }) => {
    await openHand(page, A, size);
    await drawer(page).locator('.kb-hand-close').focus();
    const [sheet, close] = [await box(page, '.kb-hand-drawer'), await box(page, '.kb-hand-close')];
    const reach = await page.locator('.kb-hand-close').evaluate((e) => { const c = getComputedStyle(e); return c.outlineStyle === 'none' ? 0 : parseFloat(c.outlineWidth) + parseFloat(c.outlineOffset); });
    expect(reach, 'a ring is drawn').toBeGreaterThan(0);
    expect(close.top - reach).toBeGreaterThanOrEqual(sheet.top);
    expect(close.right + reach).toBeLessThanOrEqual(sheet.right);
  });
}

for (const window of [A, B]) {
  test(`at ${window.width} wide a refusal is read whole without scrolling, over a hand whose line is below the window`, async ({ page }) => {
    await page.setViewportSize(window);
    await page.goto('/?fixture=boards&story=boards-05-cards--phone-salty');
    await page.locator('.kb-hud-hand').press('Enter');
    await expect(drawer(page)).toBeVisible();
    await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
    /* What the hand marks the line with when a sealed pack is refused (Hand.tsx). */
    await page.locator('.kb-hand-says').evaluate((e) => e.setAttribute('data-kb-refusal', ''));
    await settle(page);
    const says = await page.locator('.kb-hand-says').evaluate((e) => { const w = document.createRange(); w.selectNodeContents(e); const r = w.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    expect(says.top).toBeGreaterThanOrEqual(0);
    expect(says.bottom).toBeLessThanOrEqual(window.height);
    expect(await seen(page, '.kb-hand-says b'), 'over the cards').toBe(true);
  });
}

test('an empty hand says so inside the sheet, with the Vending Machine under it', async ({ page }) => {
  await open(page, B);
  await page.evaluate(() => (globalThis as E2eWindow).__kbFake.signInAs(null));
  await expect(page.locator('.kb-hud-orbs')).toHaveCount(0);
  await page.evaluate(() => {
    const w = globalThis as E2eWindow;
    const account = w.__kbFake.seed.account('e2e-no-cards');
    w.__kbFake.seed.character(account, 'Newcomer', 'face');
    w.__kbFake.signInAs(account);
  });
  await page.getByRole('button', { name: /^Hand, 0 postcards/u }).press('Enter');
  await expect(page.locator('.kb-hand-empty')).toBeVisible();
  await settle(page);
  expect(await sideways(page)).toEqual(NONE);
  const [empty, vending] = [await box(page, '.kb-hand-empty'), await box(page, '.kb-hand-vending a')];
  expect(vending.top).toBeGreaterThanOrEqual(empty.bottom - 1);
  expect(vending.bottom).toBeLessThanOrEqual(B.height + 1);
});

for (const window of [A, B]) {
  test(`at ${window.width} wide the card's line keeps its height as the row is moved through every card`, async ({ page }) => {
    await openHand(page, window);
    const cards = drawer(page).locator('li.kb-hand-card > button');
    const heights = new Set<number>();
    const tops = new Set<number>();
    for (let i = 0; i < await cards.count(); i++) {
      await cards.nth(i).focus();
      await settle(page);
      heights.add(Math.round((await box(page, '.kb-hand-says')).height));
      tops.add(Math.round(await page.locator('.kb-hand-cards').evaluate((e) => e.getBoundingClientRect().top + e.parentElement!.scrollTop)));
    }
    expect([...heights], 'the line\'s height').toHaveLength(1);
    expect([...tops], 'the row does not move').toHaveLength(1);
  });

  test(`at ${window.width} wide the chips' status speaks without moving the row`, async ({ page }) => {
    await openHand(page, window);
    const measure = () => page.evaluate(() => {
      const d = document.querySelector('.kb-hand-drawer')!;
      return [d.querySelector('.kb-hand-finder')!, d.querySelector('.kb-hand-cards')!].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top + d.scrollTop), Math.round(r.height)]; });
    });
    const before = await measure();
    await drawer(page).locator('.kb-hand-group .kb-glass-button').first().click();
    await expect(drawer(page).locator('.kb-hand-shown')).not.toBeEmpty();
    await settle(page);
    expect(await measure()).toEqual(before);
  });
}

test('a press on the dimmed rail closes the hand and goes nowhere', async ({ page }) => {
  await openHand(page);
  const url = page.url();
  const rail = await box(page, '.kb-hud');
  await page.mouse.click(rail.right / 2, 24);
  await expect(drawer(page)).toBeHidden();
  await expect(page).toHaveURL(url);
});

test('a keyboard over the window\'s foot and top does not cover the sheet', async ({ page }) => {
  await openHand(page);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--kb-room-foot', '150px');
    document.documentElement.style.setProperty('--kb-room-top', '20px');
  });
  await settle(page);
  const sheet = await box(page, '.kb-hand-drawer');
  expect(sheet.top).toBeCloseTo(20, 0);
  expect(sheet.bottom).toBeCloseTo(240, 0);
  await page.locator('.kb-hand-vending a').scrollIntoViewIfNeeded();
  expect((await box(page, '.kb-hand-vending a')).bottom).toBeLessThanOrEqual(241);
});

test('turning the phone with the hand open keeps it open and laid out each way', async ({ page }) => {
  await openHand(page, UPRIGHT);
  const upright = await box(page, '.kb-hand-drawer');
  await drawer(page).evaluate((e) => { (e as unknown as { kbSame: boolean }).kbSame = true; });
  const tabRoom = () => drawer(page).evaluate((e) => parseFloat(getComputedStyle(e).paddingBottom));
  const room = await tabRoom();
  await page.setViewportSize(A);
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  await expect.poll(async () => (await box(page, '.kb-hand-drawer')).left - (await box(page, '.kb-hud')).right).toBeCloseTo(0, 0);
  await expect(drawer(page)).toBeVisible();
  await expect(page.locator('.kb-hand-peek')).toHaveCount(0);
  expect((await box(page, '.kb-hand-drawer')).bottom).toBeCloseTo(390, 0);
  expect(await tabRoom(), 'no room kept for the tab').toBeLessThan(room - 20);
  await page.setViewportSize(UPRIGHT);
  await expect(page.locator(':root')).not.toHaveAttribute('data-kb-hud', 'side');
  await expect.poll(async () => (await box(page, '.kb-hand-drawer')).left).toBeCloseTo(upright.left, 0);
  await expect(drawer(page)).toBeVisible();
  await expect.poll(async () => (await box(page, '.kb-hand-drawer')).bottom).toBeCloseTo(upright.bottom, 0);
  expect(await drawer(page).evaluate((e) => (e as unknown as { kbSame?: boolean }).kbSame), 'the same sheet, never drawn again').toBe(true);
});

test('an armed card draws no peek over the sheet', async ({ page }) => {
  await openHand(page);
  await armCard(page, /Stick Around/u);
  await page.locator('.kb-hud-hand').press('Enter');
  await expect(page.locator('.kb-hand-peek')).toHaveCount(0);
});

test.describe('its motion', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('it slides in from the rail\'s side, not from below', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'snappy'); });
    await page.evaluate(() => {
      const w = globalThis as unknown as { kbSeen: number[][] };
      w.kbSeen = [];
      const until = performance.now() + 700;
      const look = () => {
        const d = document.querySelector<HTMLElement>('.kb-hand-drawer');
        if (d && !d.hidden) { const r = d.getBoundingClientRect(); w.kbSeen.push([r.left, r.top]); }
        if (performance.now() < until) requestAnimationFrame(look);
      };
      look();
    });
    await page.locator('.kb-hud-hand').press('Enter');
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => (globalThis as unknown as { kbSeen: number[][] }).kbSeen);
    const rail = (await box(page, '.kb-hud')).right;
    expect(Math.min(...seen.map(([left]) => left!)), 'it comes from the left').toBeLessThan(rail - 3);
    expect(Math.max(...seen.map(([, top]) => Math.abs(top!))), 'it never stands below its place').toBeLessThanOrEqual(1);
  });
});
