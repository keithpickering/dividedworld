/**
 * The "Settlement is late" note is a strip on top of the HUD, on both layouts (issues #2495 and #2021). It used to stand in the buttons' corner:
 * under the clock and the buttons on the Main board's layout, and in a column as narrow as the buttons on the phone's. Held here, with settlement
 * late against the same page with it running: every word of the note can be read (nothing is drawn over it), no part of the bar moves for it, the
 * page's foot scrolls clear of it, the page keeps a third of the window, and the hand's cards stand where they stood.
 */
import { expect, test, type Page } from '@playwright/test';
import { armCard } from './focus.ts';
import type { E2eWindow } from './glass-screens.ts';
import { signInUnseasonedOnBoard } from './onboarding.ts';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const SIZES = [
  { width: 1440, height: 900, text: '100' },
  { width: 1280, height: 800, text: '100' },
  { width: 1152, height: 800, text: '100' },
  { width: 1152, height: 800, text: '125' },
  { width: 1280, height: 800, text: '150' },
  { width: 1280, height: 800, text: '200' },
  { width: 390, height: 844, text: '100' },
  { width: 390, height: 844, text: '200' },
  { width: 320, height: 640, text: '100' },
  { width: 320, height: 640, text: '125' },
  { width: 320, height: 640, text: '150' },
  { width: 320, height: 640, text: '200' },
] as const;

/**
 * A settlement job that stopped days ago, seeded as the app shows its demo (web/src/demo.ts `exposeFake`), before the boot reads it. It hangs on
 * `__kbDemo`, which is set after `__kbFake`: onboarding.ts takes a `__kbFake` on the window for the app being ready, so that one is never defined early.
 */
const seedLate = (page: Page) => page.addInitScript(() => {
  let demo: unknown;
  Object.defineProperty(globalThis, '__kbDemo', {
    configurable: true,
    get: () => demo,
    set: (v: unknown) => {
      demo = v;
      (globalThis as E2eWindow).__kbFake.seed.job('kayfabb-settle', { lastOkAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    },
  });
});

async function open(page: Page, size: (typeof SIZES)[number], late: boolean): Promise<void> {
  if (late) await seedLate(page);
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await page.evaluate((text) => document.documentElement.setAttribute('data-kb-text-size', text), size.text);
  await expect(page.locator('.kb-hud .kb-hidden-note')).toHaveCount(late ? 1 : 0);
  await settle(page);
}

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

const openHand = async (page: Page) => {
  await page.getByRole('button', { name: /^Hand, \d+ postcards?/u }).click();
  await expect(page.locator('.kb-hand-card').first()).toBeVisible();
};

/** The words of the note that something else is drawn over, at their middles, each brought into the note's own view first where the note scrolls. */
const covered = (page: Page) => page.evaluate(() => {
  const note = document.querySelector('.kb-hud .kb-hidden-note')!;
  const out: string[] = [];
  const walk = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    for (const m of n.textContent!.matchAll(/\S+/gu)) {
      const r = document.createRange();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + m[0].length);
      note.scrollTop += r.getBoundingClientRect().top - note.getBoundingClientRect().top - note.clientHeight / 2;
      const b = r.getBoundingClientRect();
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      if (top === null || !note.contains(top)) out.push(m[0]);
    }
  }
  return out;
});

const PARTS = ['.kb-hud-avatar', '.kb-hud-select', '.kb-hud-aura', '.kb-hud-clock', '.kb-hud-alerts', '.kb-hud-menu', '.kb-hud-hand'];
const parts = (page: Page) => page.evaluate((all) => all.map((s) => {
  const b = document.querySelector(s)?.getBoundingClientRect();
  return b ? `${s} ${[b.x, b.y, b.width, b.height].map((v) => v.toFixed(1)).join(' ')}` : `${s} none`;
}), PARTS);

const cards = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.kb-hand-card, .kb-hand-finder')].map((c) => {
  const b = c.getBoundingClientRect();
  return [b.x, b.y, b.width, b.height].map((v) => v.toFixed(1)).join(' ');
}));

for (const size of SIZES) {
  test(`${size.width} by ${size.height} at ${size.text}% text: the late note is read whole, moves nothing in the bar, and the page's foot clears it`, async ({ page, context }) => {
    await open(page, size, false);
    const before = await parts(page);
    const late = await context.newPage();
    await open(late, size, true);

    expect(await covered(late), 'words of the note with something drawn over them').toEqual([]);
    expect(await parts(late), 'the bar\'s parts stand where they stood').toEqual(before);

    /* It scrolls at the one size whose words need more than its room, and is a tab stop only there. */
    const scrolls = await late.locator('.kb-hud .kb-hidden-note').evaluate((n) => ({ more: n.scrollHeight > n.clientHeight, stop: n.getAttribute('tabindex') }));
    expect(scrolls).toEqual(size.width === 320 && size.text === '200' ? { more: true, stop: '0' } : { more: false, stop: null });

    /* The strip is on the bar, across the window, and leaves the page a part of a short window. */
    const at = await late.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      window.scrollTo(0, document.documentElement.scrollHeight);
      return { note: box('.kb-hud .kb-hidden-note').toJSON(), hud: box('.kb-hud').toJSON(), foot: Math.max(...[...document.querySelectorAll('.kb-footer *')].map((e) => e.getBoundingClientRect().bottom)), width: document.documentElement.clientWidth };
    });
    expect(at.note.width).toBeCloseTo(at.width, 0);
    expect(at.note.top).toBeCloseTo(at.hud.top, 0);
    expect(at.foot, 'the footer scrolls clear of the strip').toBeLessThanOrEqual(at.note.top);
    expect(at.note.top, 'a third of the window at least is the page\'s').toBeGreaterThanOrEqual(size.height / 3 - 1);
  });
}

for (const size of [SIZES[1], SIZES[3], SIZES[6]] as const) {
  test(`${size.width}px at ${size.text}% text: the open hand stands where it does with settlement running`, async ({ page, context }) => {
    await open(page, size, false);
    await openHand(page);
    await settle(page);
    const before = await cards(page);
    expect(before.length).toBeGreaterThan(0);
    const late = await context.newPage();
    await open(late, size, true);
    await openHand(late);
    await settle(late);
    expect(await cards(late)).toEqual(before);
  });
}

test('390px at 200% text: a tip on the phone, which covers the page, stands where it does with settlement running', async ({ page, context }) => {
  const top = async (p: Page, late: boolean) => {
    await p.setViewportSize({ width: 390, height: 844 });
    if (late) await seedLate(p);
    await signInUnseasonedOnBoard(p);
    await p.evaluate(() => document.documentElement.setAttribute('data-kb-text-size', '200'));
    await expect(p.locator('.kb-hud-late')).toHaveCount(late ? 1 : 0);
    await settle(p);
    return p.locator('.kb-tips-panel').evaluate((e) => Math.round(e.getBoundingClientRect().top));
  };
  expect(await top(await context.newPage(), true)).toBe(await top(page, false));
});

test('320 by 640 at 200% text: the strip that scrolls shows its focus ring inside its own box, since it spans the window', async ({ page }) => {
  await open(page, SIZES[11], true);
  const note = page.locator('.kb-hud .kb-hud-late');
  await page.keyboard.press('Tab');
  await note.focus();
  const ring = await note.evaluate((n) => { const c = getComputedStyle(n); return { shown: n.matches(':focus-visible') && c.outlineStyle !== 'none', width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset) }; });
  expect(ring.shown).toBe(true);
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(ring.offset + ring.width, 'no part of the ring is outside the strip').toBeLessThanOrEqual(0);
});

test('an armed card stands above the strip as far as it stands above the bar with settlement running', async ({ page, context }) => {
  const above = async (p: Page, late: boolean) => {
    await open(p, SIZES[1], late);
    await openHand(p);
    await armCard(p, /^Whoops!, Salty\b/u);
    await expect(p.locator('.kb-hand-peek-card')).toBeVisible();
    await settle(p);
    return p.evaluate(() => Math.round(document.querySelector('.kb-hud')!.getBoundingClientRect().top - document.querySelector('.kb-hand-peek-card')!.getBoundingClientRect().top));
  };
  const running = await above(page, false);
  expect(running).toBeGreaterThan(0);
  expect(Math.abs(await above(await context.newPage(), true) - running)).toBeLessThanOrEqual(1);
});

test('the empty hand\'s words stand above the strip as far as they stand above the bar with settlement running', async ({ page, context }) => {
  const above = async (p: Page, late: boolean) => {
    await open(p, SIZES[1], late);
    await p.evaluate(() => { const w = globalThis as E2eWindow; w.__kbFake.signInAs(null); });
    await expect(p.locator('.kb-hud-orbs')).toHaveCount(0);
    await p.evaluate(() => {
      const w = globalThis as E2eWindow;
      const account = w.__kbFake.seed.account('e2e-no-cards');
      w.__kbFake.seed.character(account, 'Newcomer', 'face');
      w.__kbFake.signInAs(account);
    });
    await p.getByRole('button', { name: /^Hand, 0 postcards/u }).click();
    await expect(p.locator('.kb-hand-empty')).toBeVisible();
    await settle(p);
    return p.evaluate(() => Math.round(document.querySelector('.kb-hud')!.getBoundingClientRect().top - document.querySelector('.kb-hand-empty')!.getBoundingClientRect().bottom));
  };
  const running = await above(page, false);
  expect(running).toBeGreaterThan(0);
  expect(Math.abs(await above(await context.newPage(), true) - running)).toBeLessThanOrEqual(1);
});

/** Each line of the note's words, in the window's px. */
const lines = (page: Page) => page.locator('.kb-hud .kb-hud-late').evaluate((n) => {
  const r = document.createRange();
  r.selectNodeContents(n);
  const rows = new Map<number, { left: number; right: number }>();
  for (const b of r.getClientRects()) {
    const row = rows.get(Math.round(b.top));
    rows.set(Math.round(b.top), row ? { left: Math.min(row.left, b.left), right: Math.max(row.right, b.right) } : { left: b.left, right: b.right });
  }
  return [...rows.values()];
});

test('the words are centered over the wide bar, balanced where they take two lines, and start at the left on the phone', async ({ page }) => {
  await open(page, SIZES[1], true);
  /* The last is a reader who spaces their letters out (0.12em, WCAG 1.4.12), where the words take two lines. */
  for (const [width, text, spacing, count] of [[1440, '100', '', 1], [1280, '100', '', 1], [1152, '100', '', 1], [1152, '125', '', 1], [1152, '125', '0.12em', 2]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((t) => document.documentElement.setAttribute('data-kb-text-size', t), text);
    await page.locator('.kb-hud .kb-hud-late').evaluate((n, v) => { (n as HTMLElement).style.letterSpacing = v; }, spacing);
    await settle(page);
    const at = await lines(page);
    expect(at, `${width}px at ${text}%`).toHaveLength(count);
    for (const l of at) expect(Math.abs((l.left + l.right) / 2 - width / 2), `${width}px at ${text}%: centered`).toBeLessThanOrEqual(3);
    const long = at.map((l) => l.right - l.left);
    expect(Math.min(...long) / Math.max(...long), `${width}px at ${text}%: no short last line`).toBeGreaterThan(0.7);
  }
  await page.locator('.kb-hud .kb-hud-late').evaluate((n) => { (n as HTMLElement).style.letterSpacing = ''; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-text-size', '100'));
  await settle(page);
  const phone = await lines(page);
  expect(phone.length).toBeGreaterThan(1);
  for (const l of phone) expect(l.left).toBeCloseTo(phone[0]!.left, 0);
});
