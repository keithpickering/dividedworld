/**
 * Acceptance: the circle, and the card's size (docs/plans/2026-12-31-hand-swipe-plan.md, Task 2). The story is the phone's hand open on
 * every kind the instance has, with touch. The e2e build serves no `frame-hand-arc` story, so the hand is the demo player's, dealt every
 * card before the page reads it.
 */
import { expect, test, type Page } from '@playwright/test';
import { instance } from '../instances/divided-world/index.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce', bypassCSP: true });

const CARDS = 'ul.kb-hand-cards > li.kb-hand-card';
const EVERY = Object.fromEntries(instance.cards.map((c, i) => [c.key, (i % 3) + 1]));
type Size = { readonly width: number; readonly height: number };
const UPRIGHT: Size = { width: 390, height: 844 };
const TABLET: Size = { width: 768, height: 1024 };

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

async function story(page: Page, size: Size): Promise<void> {
  await page.setViewportSize(size);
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
  /* Enter opens it wherever the HUD stands, the side rail of a phone held sideways too. */
  await page.locator('.kb-hud-hand').press('Enter');
  await expect(page.locator(CARDS)).toHaveCount(instance.cards.length);
  await expect(page.locator('.kb-hand-drawer')).not.toHaveAttribute('data-kb-dealing', '');
  await atRest(page);
}

const middle = (page: Page) => page.locator(CARDS).evaluateAll((items) => items.findIndex((li) => li.hasAttribute('data-kb-middle')));
const width = (page: Page, nth = 0) => page.locator(CARDS).nth(nth).evaluate((li: HTMLElement) => li.offsetWidth);

async function rowTo(page: Page, i: number): Promise<void> {
  await page.locator(CARDS).nth(i).evaluate((li: HTMLElement) => {
    const ul = li.parentElement!;
    ul.scrollLeft = li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2;
  });
  await expect.poll(() => middle(page), { message: 'the card in the middle' }).toBe(i);
  await atRest(page);
}

test('at 768 by 1024 the cards are 150 wide, a step of the circle apart, and the sheet does not scroll', async ({ page }) => {
  await story(page, TABLET);
  const read = await page.locator(CARDS).evaluateAll((items) => {
    const at = items.findIndex((li) => li.hasAttribute('data-kb-middle'));
    const sheet = document.querySelector('.kb-hand-drawer')!;
    return {
      widths: items.filter((_, i) => i !== at).map((li) => (li as HTMLElement).offsetWidth),
      /* A pair across a change of group stands half a step wider. */
      steps: items.slice(1).flatMap((li, i) => (li.hasAttribute('data-kb-group-start') ? [] : [(li as HTMLElement).offsetLeft - (items[i] as HTMLElement).offsetLeft])),
      over: sheet.scrollHeight - sheet.clientHeight,
    };
  });
  expect([...new Set(read.widths)]).toEqual([150]);
  expect(read.steps.filter((s) => Math.abs(s - 99) > 5), 'steps out of 94 to 104').toEqual([]);
  expect(read.over, 'the sheet, taller than its box by').toBeLessThanOrEqual(1);
});

test('at 1000 by 1366 each card in view is turned more than the one on its left', async ({ page }) => {
  await story(page, { width: 1000, height: 1366 });
  await rowTo(page, 29);
  const turns = await page.locator(CARDS).evaluateAll((items) => {
    const ul = items[0]!.parentElement!;
    return items.flatMap((el) => {
      const li = el as HTMLElement;
      const x = li.offsetLeft + li.offsetWidth / 2 - ul.scrollLeft;
      return x > 0 && x < ul.clientWidth ? [parseFloat(getComputedStyle(li).rotate) || 0] : [];
    });
  });
  expect(turns.length).toBeGreaterThan(6);
  expect(turns.slice(1).flatMap((t, i) => (t > turns[i]! + 0.05 ? [] : [`${turns[i]} then ${t}`])), `turns ${turns.join(', ')}`).toEqual([]);
});

test('upright, a card is laid out 104 wide [holds]', async ({ page }) => {
  await story(page, UPRIGHT);
  expect(await width(page, 1)).toBe(104);
});

test('held sideways at 844 by 390, under the side HUD, a card is laid out 104 wide [holds]', async ({ page }) => {
  await story(page, { width: 844, height: 390 });
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  expect(await width(page, 1)).toBe(104);
});

for (const size of [UPRIGHT, TABLET]) {
  test(`at ${size.width} by ${size.height}, at rest on the thirtieth card, no card in view passes the row's foot [holds]`, async ({ page }) => {
    await story(page, size);
    await rowTo(page, 29);
    const past = await page.locator(CARDS).evaluateAll((items) => {
      const row = items[0]!.parentElement!.getBoundingClientRect();
      return items.flatMap((li, i) => {
        const r = li.getBoundingClientRect();
        return r.right > row.left && r.left < row.right && r.bottom > row.bottom + 1 ? [`card ${i} by ${r.bottom - row.bottom}`] : [];
      });
    });
    expect(past).toEqual([]);
  });
}

test('a window made 1000 wide from 768 keeps the same card in the middle [holds]', async ({ page }) => {
  await story(page, TABLET);
  await rowTo(page, 9);
  await page.setViewportSize({ width: 1000, height: 1024 });
  await expect.poll(async () => {
    const off = await page.locator(CARDS).nth(9).evaluate((li: HTMLElement) => {
      const ul = li.parentElement!;
      return Math.abs(li.offsetLeft + li.offsetWidth / 2 - ul.scrollLeft - ul.clientWidth / 2);
    });
    return { middle: await middle(page), centered: off <= 2 };
  }, { timeout: 1000, message: 'the tenth card, still the middle' }).toEqual({ middle: 9, centered: true });
});

test('a window made shorter with the hand open leaves the cards their width [holds]', async ({ page }) => {
  await story(page, TABLET);
  const before = await width(page, 1);
  await page.setViewportSize({ width: 768, height: 800 });
  await atRest(page);
  /* A card that took the new height's size would have it by now; nothing marks that it did not. */
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  expect(await width(page, 1)).toBe(before);
});

test('on the Cards page at 768 by 1024 a card is as wide as the row\'s own width calls for', async ({ page }) => {
  await page.setViewportSize(TABLET);
  await page.goto('/guide/cards');
  const card = page.locator('.kb-cb-row > .kb-cb-card').first();
  await expect(card).toBeVisible();
  /* By the row's width alone: 104 up to 430, 150 from 768, even between. The window's height does not limit it here. */
  await expect.poll(() => card.evaluate((li: HTMLElement) => {
    const want = Math.round(104 + 46 * Math.min(1, Math.max(0, (li.parentElement!.clientWidth - 430) / (768 - 430))));
    return Math.abs(li.offsetWidth - want);
  }), { message: 'px off the width the rule gives for the row' }).toBeLessThanOrEqual(1);
});

test('on the Cards page at 768 by 1024 the next-card button brings the second card to the middle [holds]', async ({ page }) => {
  await page.setViewportSize(TABLET);
  await page.goto('/guide/cards');
  const cards = page.locator('.kb-cb-row > .kb-cb-card');
  await expect(cards.nth(1)).toBeVisible();
  await page.getByRole('button', { name: /^Show the next card/u }).click();
  await expect.poll(() => cards.nth(1).evaluate((li: HTMLElement) => {
    const ul = li.parentElement!;
    return li.hasAttribute('data-kb-middle') && Math.abs(li.offsetLeft + li.offsetWidth / 2 - ul.scrollLeft - ul.clientWidth / 2) <= 2;
  }), { message: 'the second card in the middle' }).toBe(true);
});
