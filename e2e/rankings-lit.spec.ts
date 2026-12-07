import { expect, test, type Page } from '@playwright/test';
import { open, type Probe } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * The lit row of the standings (the glass look plan, Task 9 and its review fixes; the glass language design, sections 3 and 8; engine/ui/rankings/rankings.css), read
 * where it is drawn: its fill is the row's `::after`, which the light's highlight is on, its bloom the row header's; its hit area is the row, in a browser that
 * ignores `position` on a table row too; and under forced colors it is the system's highlight, in the high key as in the others. The words' legibility on the fill
 * is e2e/glass-text.spec.ts's.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 2000 }, deviceScaleFactor: 1 });

const rankings: Probe = { name: 'Rankings, on the Rankings board\'s moment', path: '/?fixture=boards&moment=13-rankings' };
const row = (page: Page, n: number) => page.locator('.kb-rankings-table tbody > tr').nth(n);
const link = (page: Page, n: number) => row(page, n).locator('a.kb-rankings-link');

/** The page is open and its rows are their height: the player's own marks have landed, which stands some rows taller. */
async function opened(page: Page) {
  await open(page, rankings);
  await expect(page.locator('.kb-rankings-table [data-kb-tone="yours"]').first()).toBeVisible();
  await settled(page, { loops: true });
}

async function keysOn(page: Page, n: number) {
  await page.keyboard.press('Shift');
  await link(page, n).focus();
}

test.describe('with the light', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the lit row\'s fill carries the light\'s highlight, at the place the light is in the row\'s own box', async ({ page }) => {
    await opened(page);
    const box = (await row(page, 3).boundingBox())!;
    const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.5 };
    await page.mouse.move(at.x - 40, at.y - 10);
    await page.mouse.move(at.x, at.y, { steps: 6 });
    /* The light eases to the pointer; it has arrived when the row's own property is where the pointer is, closer than the half pixel the fill is held to below (a looser poll let the fill be read while the light was still coming in). */
    await expect.poll(async () => Math.abs((await row(page, 3).evaluate((tr) => parseFloat(tr.style.getPropertyValue('--kb-light-x')))) - (at.x - box.x))).toBeLessThan(0.1);
    const lit = await row(page, 3).evaluate((tr) => ({
      fill: getComputedStyle(tr, '::after').backgroundImage,
      x: tr.style.getPropertyValue('--kb-light-x'),
      onLink: tr.querySelector('a.kb-rankings-link')!.getAttribute('style'),
    }));
    expect(lit.fill, 'the fill has the radial highlight over the gradient').toMatch(/radial-gradient.*linear-gradient/u);
    expect(lit.onLink, 'the light is the row\'s, not the link\'s').toBeNull();
    /* The highlight is drawn where the pointer is: the fill reaches the reach past the row on the left, so the center is at the light plus the reach. */
    const center = await row(page, 3).evaluate((tr) => {
      const reach = parseFloat(getComputedStyle(tr, '::after').left) * -1;
      return { reach, text: getComputedStyle(tr, '::after').backgroundImage.match(/radial-gradient\(circle at ([\d.]+)px/u)?.[1] ?? null };
    });
    expect(center.reach).toBe(16);
    expect(Number(center.text)).toBeCloseTo(at.x - box.x + 16, 0);
    /* The row ahead of it is not lit, nor does it hold the light. */
    expect(await row(page, 2).evaluate((tr) => tr.style.getPropertyValue('--kb-light-x'))).toBe('');
  });

  test('a poison: a row that does not name itself the light\'s host draws the highlight at the link\'s place, which is named', async ({ page }) => {
    await opened(page);
    await page.evaluate(() => document.querySelectorAll('[data-kb-lit-host]').forEach((el) => el.removeAttribute('data-kb-lit-host')));
    const box = (await row(page, 3).boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3 - 40, box.y + 10);
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 6 });
    await expect.poll(() => link(page, 3).evaluate((a) => a.style.getPropertyValue('--kb-light-x'))).not.toBe('');
    expect(await row(page, 3).evaluate((tr) => tr.style.getPropertyValue('--kb-light-x'))).toBe('');
  });
});

test.describe('the table under the pointer', () => {
  test('lighting a row moves no column and no row', async ({ page }) => {
    await opened(page);
    const widths = () => page.evaluate(() => ({ heads: [...document.querySelectorAll('.kb-rankings-table thead th')].map((t) => Math.round(t.getBoundingClientRect().width)), rows: [...document.querySelectorAll('.kb-rankings-table tbody > tr')].map((t) => Math.round(t.getBoundingClientRect().height)) }));
    const rest = await widths();
    const box = (await row(page, 3).boundingBox())!;
    await page.mouse.move(box.x + 200, box.y + box.height / 2);
    await expect(row(page, 3).locator('xpath=self::*[1]')).toHaveCSS('--kb-row-lit', '');
    expect(await widths()).toEqual(rest);
    await page.mouse.move(box.x + 200, box.y - 400);
    await keysOn(page, 6);
    expect(await widths()).toEqual(rest);
  });
});

test.describe('the shape', () => {
  test('the fill is skewed with cut corners, reaches 16px past the content, and its bloom hangs unclipped', async ({ page }) => {
    await opened(page);
    await keysOn(page, 3);
    const got = await row(page, 3).evaluate((tr) => {
      const fill = getComputedStyle(tr, '::after');
      const bloom = getComputedStyle(tr.querySelector('.kb-rankings-name')!, '::after');
      const table = tr.closest('table')!.getBoundingClientRect();
      const r = tr.getBoundingClientRect();
      const pane = tr.closest('.kb-glass-pane')!.getBoundingClientRect();
      /* Nothing between the row and the page clips what hangs below it: the pane draws its face and edge in children and clips none of its own, and no ancestor clips down. */
      const clips: string[] = [];
      for (let el: Element | null = tr.parentElement; el && el !== document.body; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (/hidden|clip|auto|scroll/u.test(s.overflowY) || s.clipPath !== 'none' || /paint/u.test(s.contain)) clips.push(`${el.tagName}.${el.className}: ${s.overflowY} ${s.clipPath} ${s.contain}`);
      }
      return { clip: fill.clipPath, left: fill.left, right: fill.right, filter: bloom.filter, bloomBg: bloom.backgroundColor, row: { l: r.left, r: r.right }, table: { l: table.left, r: table.right }, pane: { l: pane.left, r: pane.right }, clips };
    });
    expect(got.clip).toMatch(/^polygon\(14px 0(px)?, 100% 0(px)?, calc\(100% - 14px\) 100%, 0(px)? 100%\)$/u);
    expect(got.left).toBe('-16px');
    expect(got.right).toBe('-16px');
    expect(got.filter).toMatch(/blur\(22px\)/u);
    expect(got.bloomBg).not.toBe('rgba(0, 0, 0, 0)');
    expect(got.clips, 'nothing clips the pane\'s bloom').toEqual([]);
    /* The fill stays inside the pane's frame: the pane's edge is not under it. */
    expect(got.row.l - 16).toBeGreaterThan(got.pane.l + 2);
    expect(got.row.r + 16).toBeLessThan(got.pane.r - 2);
  });

  test('the pane\'s edge is drawn along its whole length with a row lit, last row and first alike', async ({ page }) => {
    await opened(page);
    for (const n of [0, 8]) {
      await keysOn(page, n);
      const edge = await page.locator('.kb-rankings-board').evaluate((pane) => {
        const lit = pane.querySelector('tbody > tr:has(a.kb-rankings-link:focus-visible)')!;
        const fill = lit.getBoundingClientRect();
        const box = pane.getBoundingClientRect();
        const cut = getComputedStyle(lit, '::after');
        return { gapLeft: fill.left - parseFloat(cut.left) * -1 - box.left, gapRight: box.right - (fill.right + 16) };
      });
      expect(edge.gapLeft, `row ${n + 1}: the fill's left end stands clear of the pane's edge`).toBeGreaterThan(1.5);
      expect(edge.gapRight, `row ${n + 1}: the fill's right end stands clear of the pane's edge`).toBeGreaterThan(1.5);
    }
  });
});

test.describe('a lit row under forced colors always draws the system\'s highlight', () => {
  const HIGHLIGHT = async (page: Page) => page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'background-color: Highlight; color: HighlightText;';
    document.body.append(probe);
    const s = getComputedStyle(probe);
    const out = { fill: s.backgroundColor, ink: s.color };
    probe.remove();
    return out;
  });

  for (const key of ['high', 'normal'] as const) {
    test(`the row's fill and ink, key ${key}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await opened(page);
      await page.evaluate((k) => { if (k === 'high') document.documentElement.setAttribute('data-kb-contrast', 'high'); }, key);
      await keysOn(page, 3);
      const system = await HIGHLIGHT(page);
      const got = await row(page, 3).evaluate((tr) => ({ fill: getComputedStyle(tr, '::after').backgroundColor, ink: getComputedStyle(tr.querySelector('td.kb-rankings-standing')!).color }));
      expect(got.fill).toBe(system.fill);
      expect(got.ink).toBe(system.ink);
    });

    test(`a lit control's fill and ink, key ${key}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await opened(page);
      await page.evaluate((k) => { if (k === 'high') document.documentElement.setAttribute('data-kb-contrast', 'high'); }, key);
      await keysOn(page, 3);
      const system = await HIGHLIGHT(page);
      const got = await link(page, 3).evaluate((a) => ({ fill: getComputedStyle(a).backgroundColor, ink: getComputedStyle(a).color }));
      expect(got.fill).toBe(system.fill);
      expect(got.ink).toBe(system.ink);
    });
  }
});

test.describe('the hit area is the row', () => {
  const hitIsRow = (page: Page, n: number) => row(page, n).evaluate((tr) => {
    const hit = tr.querySelector('.kb-rankings-hit')!.getBoundingClientRect();
    const r = tr.getBoundingClientRect();
    return { dl: Math.abs(hit.left - r.left), dr: Math.abs(hit.right - r.right), dt: Math.abs(hit.top - r.top), db: Math.abs(hit.bottom - r.bottom) };
  });

  test('the stretched hit span covers the row and nothing more', async ({ page }) => {
    await opened(page);
    expect(Object.values(await hitIsRow(page, 3)).every((d) => d < 1)).toBe(true);
  });

  for (const motion of ['reduce', 'no-preference'] as const) {
    test(`in a browser that ignores \`position\` on a table row, the row is still what the hit span is stretched over (motion ${motion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await opened(page);
      /* Such a browser leaves a row static: the span's containing block would be the pane's. The row names itself another way: a transform (and, while a row's entrance has left its inline styles, a filter). */
      await page.addStyleTag({ content: '.kb-rankings-table tbody > tr { position: static !important; }' });
      expect(Object.values(await hitIsRow(page, 3)).every((d) => d < 1)).toBe(true);
    });
  }

  test('the poison: a row that is neither positioned nor transformed leaves its hit span stretched over the pane, which is named', async ({ page }) => {
    await opened(page);
    await page.addStyleTag({ content: '.kb-rankings-table tbody > tr { position: static !important; transform: none !important; filter: none !important; }' });
    expect(Object.values(await hitIsRow(page, 3)).every((d) => d < 1)).toBe(false);
  });
});
