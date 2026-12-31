/**
 * Acceptance: a flick redraws nothing (docs/plans/2026-12-31-hand-swipe-plan.md, Task 1). The story is the phone's hand open on every
 * kind the instance has, at 390 by 844 with touch. The e2e build serves no `frame-hand-arc` story, so the hand is the demo player's,
 * dealt every card before the page reads it.
 */
import { expect, test, type Page } from '@playwright/test';
import { instance } from '../instances/divided-world/index.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce', bypassCSP: true });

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

async function story(page: Page, scripted = false): Promise<void> {
  if (scripted) await page.addInitScript(() => { delete (globalThis as { ViewTimeline?: unknown }).ViewTimeline; });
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
  await expect(page.locator('.kb-hand-drawer')).not.toHaveAttribute('data-kb-dealing', '');
  await atRest(page);
}

const middle = (page: Page) => page.locator(CARDS).evaluateAll((items) => items.findIndex((li) => li.hasAttribute('data-kb-middle')));
const nameOf = async (page: Page, i: number) => (await page.locator(`${CARDS} > button`).nth(i).getAttribute('aria-label'))!.split(', ')[0]!;

/** Scrolls the row so that card `i` stands in its middle. */
const scrollTo = (page: Page, i: number) => page.locator(CARDS).nth(i).evaluate((li: HTMLElement) => {
  const ul = li.parentElement!;
  ul.scrollLeft = li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2;
});

async function rowTo(page: Page, i: number): Promise<void> {
  await scrollTo(page, i);
  await expect.poll(() => middle(page), { message: 'the card in the middle' }).toBe(i);
  await atRest(page);
}

const line = (page: Page) => page.locator('.kb-hand-says b').first();

test('the middle moving from the sixth card to the seventh changes attributes on at most 3 cards', async ({ page }) => {
  await story(page);
  await rowTo(page, 5);
  await expect(line(page)).toHaveText(`${await nameOf(page, 5)}.`);
  await page.evaluate(() => {
    const changed = new Set<Element>();
    (globalThis as unknown as { __changed: Set<Element> }).__changed = changed;
    /* A value written again as it was is no change. */
    new MutationObserver((records) => {
      for (const r of records) {
        const on = r.target as Element;
        const li = on.closest('li.kb-hand-card');
        if (li && on.getAttribute(r.attributeName!) !== r.oldValue) changed.add(li);
      }
    }).observe(document.querySelector('ul.kb-hand-cards')!, { subtree: true, attributes: true, attributeOldValue: true });
  });
  await rowTo(page, 6);
  await expect(line(page)).toHaveText(`${await nameOf(page, 6)}.`);
  const changed = await page.evaluate(() => (globalThis as unknown as { __changed: Set<Element> }).__changed.size);
  expect(changed, 'cards with a changed attribute').toBeLessThanOrEqual(3);
});

test('at rest the middle is above every other card, and of two cards on one side the nearer is above [holds]', async ({ page }) => {
  await story(page);
  for (const at of [0, 11, 40]) {
    await rowTo(page, at);
    const z = await page.locator(CARDS).evaluateAll((items) => items.map((li) => Number(getComputedStyle(li).zIndex)));
    const wrong = z.slice(1).flatMap((above, i) => ((i < at ? above > z[i]! : above < z[i]!) ? [] : [`cards ${i} and ${i + 1}: ${z[i]}, ${above}`]));
    expect(wrong, `middle on card ${at}`).toEqual([]);
  }
});

test('at rest the cards before the middle say left, those after it right, and the middle neither [holds]', async ({ page }) => {
  await story(page);
  await rowTo(page, 11);
  const sides = await page.locator(CARDS).evaluateAll((items) => items.map((li) => li.getAttribute('data-kb-side')));
  expect(sides).toEqual(sides.map((_, i) => (i < 11 ? 'left' : i > 11 ? 'right' : null)));
});

test('the line holds still while the row is scrolled across 12 cards, and names the middle within a second of its stopping', async ({ page }) => {
  await story(page);
  const name = await nameOf(page, 12);
  /* A finger is on the row for the scroll, as in a swipe, so no scripted step counts as the row settling. */
  const seen = await page.evaluate(async (want) => {
    const ul = document.querySelector<HTMLElement>('ul.kb-hand-cards')!;
    const items = [...ul.querySelectorAll<HTMLElement>(':scope > li')];
    const drawer = document.querySelector('.kb-hand-drawer')!;
    const says = () => drawer.querySelector('.kb-hand-says')!.textContent ?? '';
    const early: string[] = [];
    let was = says();
    let left = 12;
    let stepped = performance.now();
    const watch = new MutationObserver(() => {
      const now = says();
      if (now === was) return;
      was = now;
      /* The row stops at the last step. Before it, a card that has been the middle for a tenth of a second may be named: a slow machine's late step is no flick. */
      if (left > 0 && performance.now() - stepped < 90) early.push(now);
    });
    watch.observe(drawer, { subtree: true, childList: true, characterData: true });
    ul.dispatchEvent(new TouchEvent('touchstart', { bubbles: true }));
    for (let i = 1; i <= 12; i++) {
      await new Promise((r) => setTimeout(r, 30));
      stepped = performance.now();
      left = 12 - i;
      ul.scrollLeft = items[i]!.offsetLeft + items[i]!.offsetWidth / 2 - ul.clientWidth / 2;
    }
    ul.dispatchEvent(new TouchEvent('touchend', { bubbles: true }));
    const named = () => drawer.querySelector('.kb-hand-says b')?.textContent === `${want}.`;
    while (!named() && performance.now() - stepped < 3000) await new Promise((r) => setTimeout(r, 20));
    watch.disconnect();
    return { early, took: named() ? performance.now() - stepped : null };
  }, name);
  expect(seen.early, 'the line, changed while the row was moving').toEqual([]);
  expect(seen.took, 'ms until the line named the middle').not.toBeNull();
  expect(seen.took!).toBeLessThanOrEqual(1000);
});

test('the line names the card the row is moved to and held on under a finger [holds]', async ({ page }) => {
  await story(page);
  await page.locator('ul.kb-hand-cards').dispatchEvent('touchstart');
  await scrollTo(page, 1);
  await expect(line(page)).toHaveText(`${await nameOf(page, 1)}.`, { timeout: 1000 });
});

test('with scripted poses, the last card is not turned at rest on the first', async ({ page }) => {
  await story(page, true);
  await rowTo(page, 0);
  const rotate = await page.locator(CARDS).last().evaluate((li) => getComputedStyle(li).rotate);
  expect(['none', '0deg']).toContain(rotate);
});

test('with scripted poses, the cards either side of the eleventh are turned their own ways at rest [holds]', async ({ page }) => {
  await story(page, true);
  await rowTo(page, 10);
  const turn = (i: number) => page.locator(CARDS).nth(i).evaluate((li) => parseFloat(getComputedStyle(li).rotate));
  expect(await turn(9)).toBeLessThan(0);
  expect(await turn(11)).toBeGreaterThan(0);
});
