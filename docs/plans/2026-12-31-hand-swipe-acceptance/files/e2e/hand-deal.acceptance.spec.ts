/**
 * Acceptance: the deal and the gather (docs/plans/2026-12-31-hand-swipe-plan.md, Task 3). The story is the phone's hand open on every
 * kind the instance has, at 390 by 844 with touch and motion on. The e2e build serves no `frame-hand-arc` story, so the hand is the demo
 * player's, dealt every card before the page reads it. The page's clock is stopped for a run and stepped a frame at a time, so a slow
 * machine reads every frame of a card's wait.
 */
import { expect, test, type Page } from '@playwright/test';
import { instance } from '../instances/divided-world/index.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'no-preference', bypassCSP: true });

const CARDS = 'ul.kb-hand-cards > li.kb-hand-card';
const EVERY = Object.fromEntries(instance.cards.map((c, i) => [c.key, (i % 3) + 1]));

/** Waits for rest: the row's scroll the same over 300ms, and no `data-kb-aiming` on it. */
const atRest = (page: Page) => expect.poll(() => page.evaluate(async () => {
  const ul = document.querySelector('ul.kb-hand-cards')!;
  const from = ul.scrollLeft;
  const until = performance.now() + 300;
  while (performance.now() < until) {
    await new Promise((r) => requestAnimationFrame(r));
    if (ul.scrollLeft !== from || ul.hasAttribute('data-kb-aiming')) return false;
  }
  return true;
}), { message: 'the row at rest', timeout: 10_000 }).toBe(true);

const sheet = (page: Page) => page.locator('.kb-hand-drawer');

async function landed(page: Page): Promise<void> {
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).not.toHaveAttribute('data-kb-dealing', '', { timeout: 10_000 });
  await atRest(page);
}

async function story(page: Page): Promise<void> {
  await page.clock.install();
  await page.addInitScript((held) => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: { me: string }) {
        demo = v;
        (globalThis as unknown as { __kbFake: { seed: { cards: (me: string, c: Record<string, number>) => void } } }).__kbFake.seed.cards(v.me, held);
      },
    });
  }, EVERY);
  await page.goto('/b/general');
  await page.locator('.kb-hud-hand').click();
  await expect(page.locator(CARDS)).toHaveCount(instance.cards.length);
  await landed(page);
}

async function close(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close the hand' }).click();
  await expect(sheet(page)).toBeHidden();
}

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly top: number; readonly bottom: number }
interface Frame {
  readonly card: Box & { readonly transform: string };
  readonly button: Box;
  readonly row: Box;
  readonly sheet: Box;
  /** The Vending Machine button's distance below the line's top, as laid out, whatever the sheet's own entrance draws. */
  readonly vending: number;
}

/** The page as it is drawn now, with card `nth` for the card. */
const read = (page: Page, nth: number) => page.evaluate((n): Frame => {
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, top: r.top, bottom: r.bottom }; };
  const one = (s: string) => document.querySelector<HTMLElement>(s)!;
  const card = document.querySelectorAll('ul.kb-hand-cards > li.kb-hand-card')[n]!;
  const laid = (e: HTMLElement | null) => { let y = 0; for (; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop; return y; };
  return {
    card: { ...box(card), transform: getComputedStyle(card).transform },
    button: box(one('.kb-hud-hand')),
    row: box(one('ul.kb-hand-cards')),
    sheet: box(one('.kb-hand-drawer')),
    vending: laid(one('.kb-hand-vending')) - laid(one('.kb-hand-says')),
  };
}, nth);

/** Every frame of the run that pressing `press` starts, from its first to its last. */
async function run(page: Page, press: string, nth: number): Promise<Frame[]> {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.locator(press).evaluate((b: HTMLElement) => b.click());
  const frames: Frame[] = [];
  for (let i = 0; i < 120; i++) {
    await page.clock.runFor(16);
    /* A real frame or two, for the browser to draw what this one of the page's wrote. */
    await page.waitForTimeout(40);
    if (!(await sheet(page).evaluate((d) => d.hasAttribute('data-kb-dealing')))) {
      if (frames.length > 0) break;
      continue;
    }
    frames.push(await read(page, nth));
  }
  await page.clock.resume();
  expect(frames.length, 'frames of the run').toBeGreaterThan(0);
  return frames;
}

/** The frames in which the card is waiting: from the first, until its transform first changes. */
const waiting = (frames: readonly Frame[]) => {
  const moved = frames.findIndex((f) => f.card.transform !== frames[0]!.card.transform);
  return moved < 0 ? frames : frames.slice(0, moved);
};

/** The last card whose box reaches into the row, at rest. */
const lastInView = (page: Page) => page.locator(CARDS).evaluateAll((items) => {
  const row = items[0]!.parentElement!.getBoundingClientRect();
  return items.reduce((last, li, i) => { const r = li.getBoundingClientRect(); return r.right > row.left && r.left < row.right ? i : last; }, 0);
});

test('a close leaves the middle card where it was, at its width, until it moves off', async ({ page }) => {
  await story(page);
  await page.locator(CARDS).nth(7).evaluate((li: HTMLElement) => {
    const ul = li.parentElement!;
    ul.scrollLeft = li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2;
  });
  await expect(page.locator(CARDS).nth(7)).toHaveAttribute('data-kb-middle', '');
  await atRest(page);
  const before = (await read(page, 7)).card;
  const held = waiting(await run(page, '.kb-hand-close', 7));
  expect(held.map((f) => Math.round(Math.hypot(f.card.x - before.x, f.card.y - before.y))).filter((far) => far > 6), 'px from where it was').toEqual([]);
  expect(held.map((f) => Math.round(Math.abs(f.card.w - before.w))).filter((off) => off > 4), 'px off its width').toEqual([]);
});

test('on an open the last card in view waits at the hand button', async ({ page }) => {
  await story(page);
  const last = await lastInView(page);
  await close(page);
  /* The first frame is left out. */
  const held = waiting(await run(page, '.kb-hud-hand', last)).slice(1);
  expect(held.length, 'frames of its wait after the first').toBeGreaterThan(0);
  expect(held.map((f) => Math.round(Math.hypot(f.card.x - f.button.x, f.card.y - f.button.y))).filter((far) => far > 8), 'px from the button').toEqual([]);
});

test('on an open the row reaches the sheet\'s foot while the cards deal, and ends above the line at rest', async ({ page }) => {
  await story(page);
  await close(page);
  const frames = await run(page, '.kb-hud-hand', 0);
  expect(frames.map((f) => Math.round(f.sheet.bottom - f.row.bottom)).filter((short) => short > 24), 'px the row ends above the sheet\'s foot').toEqual([]);
  await landed(page);
  const rest = await page.evaluate(() => document.querySelector('ul.kb-hand-cards')!.getBoundingClientRect().bottom - document.querySelector('.kb-hand-says')!.getBoundingClientRect().top);
  expect(rest, 'px the row reaches below the line\'s top at rest').toBeLessThanOrEqual(1);
});

test('the Vending Machine button stands as far from the line during an open as at rest [holds]', async ({ page }) => {
  await story(page);
  const { vending } = await read(page, 0);
  await close(page);
  const frames = await run(page, '.kb-hud-hand', 0);
  expect(frames.filter((f) => Math.abs(f.vending - vending) > 1).map((f) => f.vending), `not ${vending}`).toEqual([]);
});

test('a hand closed, opened again and at rest has no inline transform on a card [holds]', async ({ page }) => {
  await story(page);
  await close(page);
  await page.locator('.kb-hud-hand').click();
  await landed(page);
  expect(await page.locator(CARDS).evaluateAll((items) => items.filter((li) => (li as HTMLElement).style.transform !== '').length)).toBe(0);
});
