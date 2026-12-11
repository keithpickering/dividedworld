import { expect, test, type Page } from '@playwright/test';

/**
 * Every shelf plate on the Vending Machine prints words a reader sees and has a width: stocked, sealed, sold out, struck price.
 * The plates' words are written from an attribute by a pseudo-element, so a plate whose markup lacks the span that carries the
 * attribute is blank and 0px wide, and no landmark or axe check sees it (the shelf is `aria-hidden`).
 * The board fixtures stock every slot; `/vending`'s default world draws a sealed I2, so the sealed plate is read there, and the page asserts it found one.
 */
const SCREENS = [
  '/?fixture=boards&moment=07-vending',
  '/?fixture=boards&story=boards-booster-packs--machine',
  '/vending',
];

/** What a sighted reader sees on a plate: its own and its descendants' text and what their pseudo-elements write. */
async function plates(page: Page) {
  return page.locator('.kb-vending-shelf .kb-vending-slot-code').evaluateAll((els) => {
    const strip = (s: string) => s.replace(/^"|"$|^none$|^normal$/gu, '');
    const words = (n: Element): string => `${strip(getComputedStyle(n, '::before').content)}${[...n.childNodes].map((c) => (c.nodeType === 3 ? c.textContent : c instanceof Element ? words(c) : '')).join('')}${strip(getComputedStyle(n, '::after').content)}`;
    return els.map((el) => ({
      sealed: !!el.closest('.kb-vending-cell')?.querySelector('.kb-vending-slot--sealed'),
      written: !!el.querySelector('.kb-vending-slot-words[data-kb-text]'),
      text: words(el).trim(),
      width: Math.round(el.getBoundingClientRect().width),
    }));
  });
}

for (const url of SCREENS) {
  test(`every shelf plate on ${url} prints words and has a width, at rest and lit`, async ({ page }) => {
    await page.goto(url);
    await page.locator('.kb-vending-shelf').first().waitFor({ state: 'attached', timeout: 15_000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rest = await plates(page);
    expect(rest.length, JSON.stringify(rest)).toBeGreaterThan(0);
    if (url === '/vending') expect(rest.some((p) => p.sealed), 'the default world draws a sealed plate').toBe(true);
    for (const p of rest) {
      expect(p.text, `a plate's words (sealed: ${p.sealed})`).toMatch(/^[A-Z]\d+( · .*)?$|^Sold out$/u);
      expect(p.written, `a plate's words are written on the words' own span (${p.text})`).toBe(true);
      expect(p.width, `a plate's width (${p.text})`).toBeGreaterThan(0);
    }
    /* Lit: the keys on each stocked slot. */
    const slots = page.locator('button.kb-vending-slot:not([aria-disabled="true"])');
    const n = await slots.count();
    for (let i = 0; i < n; i += 1) {
      await slots.nth(i).focus();
      await page.keyboard.press('Shift');
      const lit = await plates(page);
      expect(lit.map((p) => p.text), 'lit, the plates keep their words').toEqual(rest.map((p) => p.text));
      expect(lit.every((p) => p.width > 0)).toBe(true);
    }
  });
}
