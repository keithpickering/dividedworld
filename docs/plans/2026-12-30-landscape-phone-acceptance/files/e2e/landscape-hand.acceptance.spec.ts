/**
 * Acceptance: the hand beside the side HUD (docs/plans/2026-12-30-landscape-phone-plan.md, Task 6). A is 844 by 390 and B 667
 * by 375, on the board signed in with cards in the hand. Lengths hold within 1px.
 */

import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

type Size = { readonly width: number; readonly height: number };
const A: Size = { width: 844, height: 390 };
const B: Size = { width: 667, height: 375 };

const settle = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
});

async function textSize(page: Page, size: number): Promise<void> {
  await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', String(s)), size);
  await settle(page);
}

/** An element's box, as drawn. */
const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
});

/** Waits for the side HUD: the root's mark, and the HUD standing at the left, the window's height. */
async function expectRail(page: Page): Promise<void> {
  await expect(page.locator(':root')).toHaveAttribute('data-kb-hud', 'side');
  const height = page.viewportSize()!.height;
  await expect.poll(async () => {
    const r = await box(page, '.kb-hud');
    return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.height - height) <= 1 && r.width < page.viewportSize()!.width / 2;
  }, { message: 'the HUD stands at the left, as tall as the window' }).toBe(true);
}

async function open(page: Page, window: Size, size = 100): Promise<void> {
  await page.setViewportSize(window);
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-hand')).toBeVisible();
  await textSize(page, size);
}

/** Opens the hand beside the rail: its sheet from the rail to the right edge, the window's height. */
async function openHand(page: Page, window: Size, size = 100): Promise<void> {
  await open(page, window, size);
  await expectRail(page);
  await page.locator('.kb-hud-hand').press('Enter');
  await expect(page.locator('.kb-hand-drawer')).toBeVisible();
  await expectDrawer(page, window);
}

async function expectDrawer(page: Page, window: Size): Promise<void> {
  await expect.poll(async () => {
    const [d, rail] = [await box(page, '.kb-hand-drawer'), await box(page, '.kb-hud')];
    const off = [d.left - rail.right, d.right - window.width, d.top, d.bottom - window.height];
    return off.every((n) => Math.abs(n) <= 1) ? 'as said' : `left, right, top, foot off by ${off.join(', ')}`;
  }, { message: 'the hand\'s sheet, from the rail to the right edge, top to foot' }).toBe('as said');
}

/** Which of Close, a card at the row's middle and the Vending Machine button are not whole in the window; `scroll` brings each in first. */
const missing = (page: Page, parts: readonly string[], scroll: boolean) => page.evaluate(([wanted, bring]) => {
  const drawer = document.querySelector('.kb-hand-drawer')!;
  const d = drawer.getBoundingClientRect();
  const middle = (d.left + d.right) / 2;
  const whole = (e: Element) => {
    if (bring) e.scrollIntoView({ block: 'center', inline: 'center' });
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  };
  return (wanted as string[]).filter((part) => {
    if (part !== 'card') {
      const e = drawer.querySelector(part);
      return !e || !whole(e);
    }
    const cards = [...drawer.querySelectorAll('.kb-hand-card > button')];
    const off = (e: Element) => { const r = e.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - middle); };
    const card = cards.sort((a, b) => off(a) - off(b))[0];
    return !card || !whole(card) || (!bring && off(card) > card.getBoundingClientRect().width / 2);
  });
}, [parts, scroll] as const);

for (const [name, window] of [['A', A], ['B', B]] as const) {
  test(`at ${name} the hand opens from the rail to the window's right edge, top to foot`, async ({ page }) => {
    await openHand(page, window);
  });

  test(`at ${name}, 100% text, Close, a card${name === 'A' ? ' and the Vending Machine' : ''} are in view without scrolling`, async ({ page }) => {
    await openHand(page, window);
    await settle(page);
    const parts = ['.kb-hand-close', 'card', ...(name === 'A' ? ['.kb-hand-vending'] : [])];
    await expect.poll(() => missing(page, parts, false)).toEqual([]);
  });

  test(`at ${name}, 200% text, Close, a card and the Vending Machine each scroll whole into view`, async ({ page }) => {
    await openHand(page, window, 200);
    await settle(page);
    for (const part of ['.kb-hand-close', 'card', '.kb-hand-vending']) {
      expect(await missing(page, [part], true), part).toEqual([]);
    }
  });

  test(`at ${name} the Hand button stays in view and uncovered while the hand is open`, async ({ page }) => {
    await openHand(page, window);
    await settle(page);
    const own = await page.locator('.kb-hud-hand').evaluate((e) => {
      const r = e.getBoundingClientRect();
      const inside = r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
      return inside && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(own).toBe(true);
  });

  test(`at ${name}, arming a card puts the hand away and names it on the Hand button; pressing again puts it back`, async ({ page }) => {
    await openHand(page, window);
    await page.locator('.kb-hand-card', { hasText: 'Stick Around' }).locator('> button').press('Enter');
    await expect(page.locator('.kb-hand-drawer')).toBeHidden();
    const hand = page.locator('.kb-hud-hand[data-kb-armed]');
    await expect(hand).toContainText('Stick Around');
    await settle(page);
    const cut = await hand.evaluate((button) => {
      const rail = document.querySelector('.kb-hud')!.getBoundingClientRect();
      const walk = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      let named = '';
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const parent = n.parentElement!;
        const p = parent.getBoundingClientRect();
        /* Words kept for a screen reader alone, or not drawn, are not what is shown. */
        if (p.width <= 1 || !parent.checkVisibility({ visibilityProperty: true })) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        named += n.textContent;
        for (const r of range.getClientRects()) {
          if (r.left < rail.left - 1 || r.right > rail.right + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(n.textContent!);
        }
        if (parent.scrollWidth > parent.clientWidth + 1 && getComputedStyle(parent).overflowX !== 'visible') out.push(`clipped: ${n.textContent}`);
      }
      if (!named.includes('Stick Around')) out.push(`shown: ${named}`);
      return out;
    });
    expect(cut, 'the card\'s name, whole inside the rail').toEqual([]);
    await hand.press('Enter');
    await expect(page.locator('.kb-hud-hand[data-kb-armed]')).toHaveCount(0);
  });

  test(`[holds] at ${name}, Esc closes the hand and focus returns to the Hand button`, async ({ page }) => {
    await open(page, window);
    await page.locator('.kb-hud-hand').press('Enter');
    await expect(page.locator('.kb-hand-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.kb-hand-drawer')).toBeHidden();
    await expect(page.locator('.kb-hud-hand')).toBeFocused();
  });
}
