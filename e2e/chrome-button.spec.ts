import { expect, test, type Page } from '@playwright/test';

/**
 * The Chrome button in a real browser (the board-look plan, Task 4, quality review): a small button is a target of at least 24px
 * (WCAG 2.5.8) where Quote, Spin and History stand beside one another and the toolbar's buttons beside one another; under forced
 * colors (Windows High Contrast), where backgrounds and shadows are not drawn, the primary is told from the rest by its border and
 * a pressed button by an outline; and aria-disabled draws as :disabled does.
 */
async function openThread(page: Page): Promise<void> {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'The long one', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The long one' })).toBeVisible();
}

test.describe('target size', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('a post\'s small actions and a toolbar button are at least 24px tall and wide', async ({ page }) => {
    await openThread(page);
    const post = page.getByRole('article').first();
    const buttons = [
      ...(await post.locator('.kb-button[data-kb-size="small"]').all()),
      ...(await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button').all()),
    ];
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const b of buttons) {
      const box = await b.boundingBox();
      expect(box, await b.innerText()).not.toBeNull();
      expect(box!.height, `${await b.innerText()} (${box!.width} x ${box!.height})`).toBeGreaterThanOrEqual(24);
      expect(box!.width, await b.innerText()).toBeGreaterThanOrEqual(24);
    }
  });
});

test.describe('forced colors', () => {
  test.use({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });

  test('the primary button is told from the others by its border, a pressed one by an outline', async ({ page }) => {
    await openThread(page);
    const send = page.getByRole('button', { name: 'Send' });
    const quote = page.getByRole('button', { name: 'Quote' }).first();
    const width = (b: typeof send) => b.evaluate((e) => getComputedStyle(e).borderTopWidth);
    expect(await width(send), 'Send\'s border').toBe('2px');
    expect(await width(quote), 'Quote\'s border').toBe('1px');

    const outline = (b: typeof send) => b.evaluate((e) => { const c = getComputedStyle(e); return `${c.outlineStyle} ${c.outlineWidth}`; });
    const preview = page.getByRole('button', { name: 'Preview' });
    await expect(preview).toHaveAttribute('aria-pressed', 'false');
    expect(await outline(preview), 'not pressed').toMatch(/^none/u);
    await page.getByRole('textbox', { name: 'Your reply' }).fill('hello');
    await preview.click();
    await expect(preview).toHaveAttribute('aria-pressed', 'true');
    expect(await outline(preview), 'pressed').toBe('solid 2px');
  });
});

test.describe('forced colors and a theme\'s glyph disc', () => {
  test.use({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });

  test('a button\'s glyph paints no disc even where a theme sets one', async ({ page }) => {
    await openThread(page);
    await page.evaluate(() => {
      const s = document.documentElement.style;
      s.setProperty('--kb-button-glyph', 'inline-grid');
      s.setProperty('--kb-button-disc-bg', 'radial-gradient(#444, #000)');
      s.setProperty('--kb-button-disc-edge', '#000');
    });
    const glyph = page.getByRole('button', { name: 'Preview' }).locator('.kb-button-glyph');
    const look = await glyph.evaluate((e) => { const c = getComputedStyle(e); return { image: c.backgroundImage, edge: c.borderTopWidth }; });
    expect(look.image, 'no disc gradient').toBe('none');
    expect(look.edge, 'no disc edge (the system forces a border\'s color, so its width goes)').toBe('0px');
  });
});

test.describe('a glyph inside its disc', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('the drawing is inset from the ring and centered in the disc', async ({ page }) => {
    await openThread(page);
    await page.evaluate(() => {
      const s = document.documentElement.style;
      s.setProperty('--kb-button-glyph', 'inline-grid');
      s.setProperty('--kb-button-disc-size', '1.5em');
      s.setProperty('--kb-button-disc-radius', '999px');
      s.setProperty('--kb-button-disc-edge', '#000');
    });
    const glyph = page.getByRole('button', { name: 'Preview' }).locator('.kb-button-glyph');
    const box = await glyph.boundingBox();
    const svg = await glyph.locator('svg').boundingBox();
    expect(svg!.width, 'the drawing is smaller than the disc, by at least 15%').toBeLessThan(box!.width * 0.85);
    expect(svg!.x + svg!.width / 2, 'centered across').toBeCloseTo(box!.x + box!.width / 2, 0);
    expect(svg!.y + svg!.height / 2, 'centered down').toBeCloseTo(box!.y + box!.height / 2, 0);
  });
});

test.describe('aria-disabled', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('draws as :disabled does: the muted label and edge on the plain face, no glow, no shadow', async ({ page }) => {
    await openThread(page);
    const quote = page.getByRole('button', { name: 'Quote' }).first();
    const look = () => quote.evaluate((e) => { const c = getComputedStyle(e); return [c.color, c.borderTopColor, c.backgroundImage, c.backgroundColor, c.textShadow, c.boxShadow]; });
    await quote.evaluate((e) => e.setAttribute('aria-disabled', 'true'));
    const aria = await look();
    await quote.evaluate((e) => { e.removeAttribute('aria-disabled'); e.setAttribute('disabled', ''); });
    const native = await look();
    expect(aria).toEqual(native);
  });
});

test.describe('a slanted button (the period-themes plan, Task 1)', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('--kb-button-skew slants the box, the label stands upright, a small button is still a 24px target and the ring shows', async ({ page }) => {
    await openThread(page);
    await page.evaluate(() => document.documentElement.style.setProperty('--kb-button-skew', '-14deg'));
    const quote = page.getByRole('button', { name: 'Quote' }).first();
    // Task 2 writes this markup (BoardButton); until a page uses it, wrap the label the way it will.
    await quote.evaluate((e) => { if (!e.querySelector('.kb-button-label')) { const l = document.createElement('span'); l.className = 'kb-button-label'; l.append(...e.childNodes); e.append(l); } });
    const matrix = (sel: string) => quote.evaluate((e, s) => {
      const el = s === 'self' ? e : e.querySelector(s)!;
      const t = new DOMMatrix(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform);
      return { a: t.a, b: t.b, c: t.c, d: t.d };
    }, sel);
    const box = await matrix('self');
    expect(box.c, 'the button\'s box leans (skewX(-14deg) has c = tan(-14deg))').toBeCloseTo(Math.tan((-14 * Math.PI) / 180), 3);
    const label = await quote.evaluate((e) => {
      // The label's net transform is the product of every ancestor's, up to the button.
      let m = new DOMMatrix();
      const chain: Element[] = [];
      for (let n: Element | null = e.querySelector('.kb-button-label'); n && n !== e.parentElement; n = n.parentElement) chain.unshift(n);
      for (const n of chain) { const t = getComputedStyle(n).transform; if (t !== 'none') m = m.multiply(new DOMMatrix(t)); }
      return { c: m.c, a: m.a, d: m.d };
    });
    expect(label.c, 'the label is slanted back to upright').toBeCloseTo(0, 3);
    expect(label.a).toBeCloseTo(1, 3);
    expect(label.d).toBeCloseTo(1, 3);

    const size = await quote.evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, h0: (e as HTMLElement).offsetHeight, w0: (e as HTMLElement).offsetWidth }; });
    expect(size.h0, 'target height').toBeGreaterThanOrEqual(24);
    expect(size.w0, 'target width').toBeGreaterThanOrEqual(24);
    await quote.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await quote.evaluate((e) => { const c = getComputedStyle(e); return `${c.outlineStyle} ${c.outlineWidth}`; })).toBe('solid 2px');
  });
});
