import { expect, test, type Page } from '@playwright/test';

/**
 * The hand arc on the Main board's moment (docs/plans/2026-11-12-hand-arc-design.md, sections 2 to 4), at 1440 by 900: the hand opens as a modal dialog
 * that holds Tab to its cards and its strip of chips and Find (the hand-finder design, docs/plans/2026-12-18-hand-finder-design.md) and gives focus back to the hand button on Esc;
 * typing on a card opens the strip's search box, which takes the next letters and whose own Esc leaves the hand open; a real press on a chip, by mouse or by touch, lands while the blank box is open;
 * a chip narrows the arc by a real press, and a filter that leaves nothing says so and focuses its way back, at once and at the next opening; a press on the board outside the cards closes it and acts on nothing under
 * it; a hovered card is the topmost thing at its own center; armed and closed, a press on the peek's part above the seam puts the card back, and a double click on the arc's rightmost card leaves it armed; under reduced motion the
 * lift is at once. The last test holds the arc's x to the hand button at a narrower window (a card measured from the fifth column, not from 944px).
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

const BUTTON = /^Hand, \d+ postcards?/;
const MOMENT = '/?fixture=boards&moment=01-main';

async function open(page: Page) {
  await page.goto(MOMENT);
  const button = page.getByRole('button', { name: BUTTON });
  await expect(button).toBeVisible({ timeout: 10_000 });
  await button.click();
  await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
  return button;
}

/** Arms Whoops! from the open hand, which closes the arc and leaves the peek standing over the hand button. */
async function arm(page: Page) {
  const button = await open(page);
  await page.getByRole('button', { name: /^Whoops!, Salty\b/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeHidden();
  return button;
}

test('the hand opens as a dialog, Tab goes through its cards, its chips and Find and stays inside, and Esc closes it and focuses the hand button', async ({ page }) => {
  const button = await open(page);
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  const cards = await hand.locator('li.kb-hand-card > button').count();
  const chips = await hand.getByRole('group', { name: 'Filter your hand' }).getByRole('button').count();
  expect(cards).toBeGreaterThan(1);
  expect(chips).toBeGreaterThan(1);
  const seen: string[] = [];
  for (let i = 0; i < (cards + chips) * 3 + 2; i++) {
    const where = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      const drawer = document.querySelector('.kb-hand-drawer');
      const card = a?.closest('li.kb-hand-card')?.getAttribute('data-kb-card');
      return { inside: !!a && !!drawer?.contains(a), stop: card ? `card ${card}` : a?.closest('.kb-hand-finder') ? `strip ${a.getAttribute('aria-label') ?? a.textContent}` : 'elsewhere' };
    });
    expect(where.inside, `focus after ${i} Tab presses is inside the hand`).toBe(true);
    seen.push(where.stop);
    await page.keyboard.press('Tab');
  }
  expect(new Set(seen).size, 'Tab reaches every card, every chip and Find').toBe(cards + chips);
  /* The order: the cards, then on past the last to the first chip, on past the last chip to Find, and on past Find to the first card. */
  const drawn = await hand.locator('li.kb-hand-card').evaluateAll((all) => all.map((li) => `card ${li.getAttribute('data-kb-card')}`));
  const names = await hand.getByRole('group', { name: 'Filter your hand' }).getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label') ?? b.textContent));
  expect(names.at(-1)).toBe('Find a card');
  const cycle = [...drawn, ...names.map((n) => `strip ${n}`)];
  const from = cycle.indexOf(seen[0]!);
  expect(seen).toEqual(seen.map((_, i) => cycle[(from + i) % cycle.length]));
  await page.keyboard.press('Escape');
  await expect(hand).toBeHidden();
  await expect(button).toBeFocused();
});

test('a real press on a chip narrows the arc, and pressing it again widens it', async ({ page }) => {
  await open(page);
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  const cards = hand.locator('li.kb-hand-card');
  const before = await cards.count();
  const salty = hand.getByRole('group', { name: 'Filter your hand' }).getByRole('button', { name: 'Salty' });
  /* No force: the press must land on the chip, above the cards, and not on the backdrop. */
  await salty.click();
  await expect(salty).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveCount(before - 1);
  await expect(hand.getByRole('status')).toHaveText(`${before - 1} of ${before} shown`);
  await salty.click();
  await expect(cards).toHaveCount(before);
  await expect(hand).toBeVisible();
});

test('typing on a card opens the search, which takes the next letters; its Esc leaves the hand open and the next closes it', async ({ page }) => {
  const button = await open(page);
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  const cards = hand.locator('li.kb-hand-card');
  const before = await cards.count();
  await expect(cards.locator('button').first()).toBeFocused();
  await page.keyboard.press('w');
  const box = hand.getByRole('searchbox', { name: 'Find a card in your hand' });
  await expect(box).toBeFocused();
  await page.keyboard.press('h');
  /* The first letter once, and the second after it: the caret stands at the end. */
  await expect(box).toHaveValue('wh');
  expect(await box.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([2, 2]);
  await page.keyboard.type('oops');
  await expect(box).toHaveValue('whoops');
  await expect(cards).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await expect(hand).toBeVisible();
  await expect(cards).toHaveCount(before);
  await expect(cards.locator('button').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(hand).toBeHidden();
  await expect(button).toBeFocused();
});

for (const by of ['mouse', 'touch'] as const) {
  test.describe(`a real press by ${by}`, () => {
    test.use({ hasTouch: by === 'touch' });
    test('on a chip presses it while the blank search box is open, and the box keeps the focus', async ({ page }) => {
      await open(page);
      const hand = page.getByRole('dialog', { name: 'Your hand' });
      await hand.getByRole('button', { name: 'Find a card' }).click();
      const box = hand.getByRole('searchbox', { name: 'Find a card in your hand' });
      await expect(box).toBeFocused();
      const salty = hand.getByRole('group', { name: 'Filter your hand' }).getByRole('button', { name: 'Salty' });
      /* Held for a mouse, so the press is well before the click that ends it. A touch lifts before its mousedown comes. */
      if (by === 'touch') await salty.tap(); else await salty.click({ delay: 100 });
      await expect(salty).toHaveAttribute('aria-pressed', 'true');
      await expect(box).toBeFocused();
    });
  });
}

test('Enter on the only card that matches arms it and closes the hand, which stays closed', async ({ page }) => {
  const button = await open(page);
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  await page.keyboard.type('whoops');
  await expect(hand.locator('li.kb-hand-card')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(hand).toBeHidden();
  await expect(page.locator('button.kb-hand-peek-press')).toHaveCount(1);
  await expect(button).toBeFocused();
});

test('a filter that leaves nothing says so, Show every card can be pressed, and a hand that opens that way focuses it', async ({ page }) => {
  /* The boards' own hand holds one type, so no pair of chips leaves it empty: the demo world's player is dealt a Sweet Move, a Salty Move and a Salty Gimmick. */
  await page.addInitScript(() => {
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
  await page.goto('/b/general');
  const button = page.getByRole('button', { name: BUTTON });
  await expect(button).toBeVisible({ timeout: 10_000 });
  await button.click();
  const hand = page.getByRole('dialog', { name: 'Your hand' });
  await hand.getByRole('button', { name: 'Sweet', exact: true }).click();
  await hand.getByRole('button', { name: 'Gimmick', exact: true }).click();
  const none = hand.getByText('No card in your hand matches.');
  await expect(none).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(hand).toBeHidden();
  await button.click();
  const show = hand.getByRole('button', { name: 'Show every card' });
  await expect(show).toBeFocused();
  /* A real press, above the backdrop. */
  await show.click();
  await expect(none).toHaveCount(0);
  await expect(hand.locator('li.kb-hand-card > button').first()).toBeFocused();
});

test('a press on the board outside the cards closes the hand and does not follow a link under it', async ({ page }) => {
  await open(page);
  const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'General', exact: true });
  const box = (await link.boundingBox())!;
  const before = page.url();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeHidden();
  /* A navigation that did not happen has no event to wait for, so the check gives one a moment to start. */
  await page.waitForTimeout(300);
  expect(page.url()).toBe(before);
  /* The link under the press is live: pressed with the hand closed, it goes where it says. */
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).not.toHaveURL(before);
});

test('hovering a card makes it the topmost element at its own center', async ({ page }) => {
  await open(page);
  await page.mouse.move(5, 5);
  const card = page.locator('li.kb-hand-card').first();
  await card.hover({ force: true });
  const top = await card.evaluate((li) => {
    const r = li.getBoundingClientRect();
    return li.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  expect(top).toBe(true);
});

test('armed and closed, a press on the peek above the seam puts the card back', async ({ page }) => {
  await arm(page);
  const peek = page.locator('button.kb-hand-peek-press');
  await expect(peek).toBeVisible();
  const box = (await peek.boundingBox())!;
  /* The part above the seam: the card's top 90px, the HUD (z-index 30) covering the rest. */
  const x = box.x + box.width / 2, y = box.y + 40;
  const hit = await page.evaluate(([px, py]) => document.querySelector('button.kb-hand-peek-press')!.contains(document.elementFromPoint(px!, py!)), [x, y]);
  expect(hit, 'the peek button is the topmost element above the seam').toBe(true);
  await page.mouse.click(x, y);
  await expect(page.locator('button.kb-hand-peek-press')).toHaveCount(0);
  await expect(page.getByRole('button', { name: BUTTON })).toBeFocused();
});

test('a double click on the arc\'s rightmost card leaves it armed, the peek standing where the second press lands', async ({ page }) => {
  await open(page);
  const card = page.locator('li.kb-hand-card').last().locator('button').first();
  await card.dblclick({ force: true });
  await page.waitForTimeout(300);
  await expect(page.locator('button.kb-hand-peek-press')).toHaveCount(1);
});

test('under reduced motion a hovered card is in its lifted pose at once, with no transition', async ({ page }) => {
  await open(page);
  await page.mouse.move(5, 5);
  const card = page.locator('li.kb-hand-card').last();
  await card.hover({ force: true });
  const style = await card.evaluate((li) => {
    const c = getComputedStyle(li);
    return { transform: c.transform, duration: c.transitionDuration };
  });
  /* The lifted pose is upright at scale 1.25: matrix(1.25, 0, 0, 1.25, 0, -110) before the card's own offset, so no rotation term remains. */
  const m = style.transform.match(/matrix\(([^)]+)\)/)![1]!.split(',').map(Number);
  expect(m[0]).toBeCloseTo(1.25, 2);
  expect(Math.abs(m[1]!)).toBeLessThan(0.001);
  expect(m[5]).toBeCloseTo(-110, 0);
  expect(style.duration).toMatch(/^0s(, 0s)*$/);
});

test('at 1300 wide the board\'s three cards stand where they do at 1440, and the peek stands over the hand button', async ({ page }) => {
  /** The centers of the arc's cards from the hand button's center, once open. */
  const offsets = async () => {
    await page.goto(MOMENT);
    const button = page.getByRole('button', { name: BUTTON });
    await expect(button).toBeVisible({ timeout: 10_000 });
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    await page.mouse.move(5, 5);
    return page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((e) => /^Hand, \d+ postcard/.test(e.getAttribute('aria-label') ?? ''))!.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      /* Below 1440 the board is scaled down (--kb-board-scale), so offsets are read in the board's own pixels. */
      const k = Number(getComputedStyle(document.documentElement).getPropertyValue('--kb-board-scale')) || 1;
      return [...document.querySelectorAll<HTMLElement>('li.kb-hand-card')].map((li) => {
        const fan = parseFloat(li.style.getPropertyValue('--kb-fan-x'));
        const r = li.getBoundingClientRect();
        return { key: li.dataset.kbCard!, fan, x: (r.left + r.width / 2 - bx) / k, y: (r.top + r.height / 2 - by) / k };
      });
    });
  };
  const wide = await offsets();
  await page.setViewportSize({ width: 1300, height: 900 });
  const narrow = await offsets();
  expect(narrow.length).toBe(wide.length);
  for (const w of wide) {
    const n = narrow.find((c) => c.key === w.key)!;
    expect(Math.abs(n.x - w.x), `${w.key}'s x offset from the hand button`).toBeLessThanOrEqual(1);
    /* Under the zoom the board is 1440 wide at every window, so the two widths agree even where a card is measured from the wrong column; its place from the hand button is held too: a card at x 0 stands 10px left of the button's center (a card further right than that is held inside the window, so only the cards at x 0 and left of it are held to it; 150px wide, its left 170px short of the list's right edge, the button's center 105px short of it). */
    if (n.fan <= 0) expect(Math.abs(n.x - n.fan + 10), `${w.key} stands where an x-${-n.fan} card does from the hand button`).toBeLessThanOrEqual(4);
    expect(Math.abs(n.y - w.y), `${w.key}'s y offset from the hand button`).toBeLessThanOrEqual(1);
  }
  /* Armed and closed, the peek stands where a card at x 0 would, over the hand button. */
  await arm(page);
  const gap = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((e) => /^Hand, \d+ postcard/.test(e.getAttribute('aria-label') ?? ''))!.getBoundingClientRect();
    const p = document.querySelector('.kb-hand-peek-card')!.getBoundingClientRect();
    const k = Number(getComputedStyle(document.documentElement).getPropertyValue('--kb-board-scale')) || 1;
    return ((p.left + p.width / 2) - (b.left + b.width / 2)) / k;
  });
  expect(Math.abs(gap + 10), 'the peek\'s center from where a card at x 0 stands over the hand button').toBeLessThan(4);
});

/**
 * The hand opens calmly (the phone-hand design, section 1), with motion on: a card lifts for a keyboard's focus, a hover that has moved, or the arming, and
 * never for the focus the script gives the first card after a mouse press, nor for a card that lands under a still pointer, and the deal's end is not
 * followed by a second movement.
 */
test.describe('the hand opens calmly with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });

  async function load(page: Page) {
    await page.goto(MOMENT);
    const button = page.getByRole('button', { name: BUTTON });
    await expect(button).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'smooth'); });
    return button;
  }

  /** The lift's matrix is upright at 1.25 and 110px up (frame.css); a card at rest, in its fan, is not. */
  const lifted = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('li.kb-hand-card')].map((li) => {
    const m = getComputedStyle(li).transform.match(/matrix\(([^)]+)\)/)?.[1]?.split(',').map(Number);
    return { key: li.dataset.kbCard!, lifted: !!m && Math.abs(m[0]! - 1.25) < 0.01 && Math.abs(m[5]! + 110) < 1 };
  }));
  const cardAt = (page: Page, x: number, y: number) => page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.closest<HTMLElement>('li.kb-hand-card')?.dataset.kbCard ?? null, [x, y] as const);

  test('opened with a mouse press that does not move, no card lifts; once the pointer moves onto a card it lifts', async ({ page }) => {
    const button = await load(page);
    await button.click();
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    await page.waitForTimeout(2000);
    /* The first card holds the focus the opening gave it, and stands in its slot. */
    expect((await lifted(page)).filter((c) => c.lifted), 'no card is lifted').toEqual([]);
    const at = await page.evaluate(() => {
      const r = document.querySelector<HTMLElement>('li.kb-hand-card:last-child')!.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, key: document.querySelector<HTMLElement>('li.kb-hand-card:last-child')!.dataset.kbCard! };
    });
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(1200);
    expect((await lifted(page)).find((c) => c.key === at.key)!.lifted).toBe(true);
  });

  test('a card that lands under a pointer parked there and still does not lift; once the pointer moves it does', async ({ page }) => {
    const button = await load(page);
    /* The board's fixture holds two kinds, so no card lands over the hand button's own press: the pointer is parked where the last card will land, and the hand opened with the keyboard. */
    await page.mouse.move(1400, 700);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    await page.waitForTimeout(2000);
    const key = await cardAt(page, 1400, 700);
    expect(key, 'a card has landed under the parked pointer').not.toBeNull();
    expect((await lifted(page)).find((c) => c.key === key)!.lifted, 'the card under the still pointer').toBe(false);
    await page.mouse.move(1405, 700);
    await page.waitForTimeout(1200);
    expect((await lifted(page)).find((c) => c.key === key)!.lifted, 'the card once the pointer has moved').toBe(true);
  });

  test('opened with the keyboard, the first card is lifted once the deal ends', async ({ page }) => {
    const button = await load(page);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Your hand' })).toBeVisible();
    await page.waitForTimeout(2000);
    const cards = await lifted(page);
    expect(cards[0]!.lifted, 'the first card').toBe(true);
    expect(cards.filter((c) => c.lifted)).toHaveLength(1);
  });

  test('no card moves up the screen once its deal has landed: the lift does not play after the deal', async ({ page }) => {
    const button = await load(page);
    /* Every frame, each card's top, and whether a play still holds its transform inline (glass/play.ts clears it when the card lands, which is when it stands at its slot). */
    await page.evaluate(() => {
      const w = window as unknown as { __tops: Record<string, { top: number; playing: boolean }[]>; __go: boolean };
      w.__tops = {};
      w.__go = true;
      const tick = () => {
        for (const li of document.querySelectorAll<HTMLElement>('li.kb-hand-card')) {
          /* A card in the hidden drawer has no box yet. */
          const r = li.getBoundingClientRect();
          if (r.width > 0) (w.__tops[li.dataset.kbCard!] ??= []).push({ top: r.top, playing: li.style.transform !== '' });
        }
        if (w.__go) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await button.click();
    await page.waitForTimeout(2500);
    const tops = await page.evaluate(() => { (window as unknown as { __go: boolean }).__go = false; return (window as unknown as { __tops: Record<string, { top: number; playing: boolean }[]> }).__tops; });
    const keys = Object.keys(tops);
    expect(keys.length).toBeGreaterThan(1);
    for (const key of keys) {
      const t = tops[key]!;
      const played = t.findIndex((f) => f.playing);
      expect(played, `${key} is dealt`).toBeGreaterThanOrEqual(0);
      const landed = t.findIndex((f, i) => i > played && !f.playing);
      expect(landed, `${key} lands`).toBeGreaterThan(played);
      const rest = t[landed]!.top;
      expect(Math.min(...t.slice(landed).map((f) => f.top)), `${key} never moves up past the top ${rest} it landed at`).toBeGreaterThanOrEqual(rest - 2);
    }
  });
});
