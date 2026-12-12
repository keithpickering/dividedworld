import { expect, test, type Page } from '@playwright/test';
import { open, type Probe } from './glass-screens.ts';
import { settled } from './settled.ts';

/**
 * The lit row of the standings (the glass look plan, Task 9 and its review fixes; the glass language design, sections 3 and 8; engine/ui/rankings/rankings.css), read
 * where it is drawn: its tint is the row's `::after`, which the light's sheen is on, its neon edge the row header's ring; its name alone is the link and the fill is placed over the row, in a browser that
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
    /* The pointer is on the name, the one lit control of the row (the rest of the row is the host's, and without the host it has no light to write). */
    const name = (await link(page, 3).boundingBox())!;
    await page.mouse.move(name.x - 30, name.y + name.height / 2);
    await page.mouse.move(name.x + name.width / 2, name.y + name.height / 2, { steps: 6 });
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
  test('the tint is skewed with cut corners, reaches 16px past the content, and its edge is a ring of the same polygon with no bloom', async ({ page }) => {
    await opened(page);
    await keysOn(page, 3);
    const got = await row(page, 3).evaluate((tr) => {
      const fill = getComputedStyle(tr, '::after');
      const edge = getComputedStyle(tr.querySelector('.kb-rankings-name')!, '::after');
      const table = tr.closest('table')!.getBoundingClientRect();
      const r = tr.getBoundingClientRect();
      const pane = tr.closest('.kb-glass-pane')!.getBoundingClientRect();
      /* Nothing between the row and the page clips what hangs below it: the pane draws its face and edge in children and clips none of its own, and no ancestor clips down. */
      const clips: string[] = [];
      for (let el: Element | null = tr.parentElement; el && el !== document.body; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (/hidden|clip|auto|scroll/u.test(s.overflowY) || s.clipPath !== 'none' || /paint/u.test(s.contain)) clips.push(`${el.tagName}.${el.className}: ${s.overflowY} ${s.clipPath} ${s.contain}`);
      }
      return { clip: fill.clipPath, left: fill.left, right: fill.right, filter: edge.filter, edgeBg: edge.backgroundColor, edgeClip: edge.clipPath, tint: fill.backgroundImage, row: { l: r.left, r: r.right }, table: { l: table.left, r: table.right }, pane: { l: pane.left, r: pane.right }, clips };
    });
    expect(got.clip).toMatch(/^polygon\(14px 0(px)?, 100% 0(px)?, calc\(100% - 14px\) 100%, 0(px)? 100%\)$/u);
    expect(got.left).toBe('-16px');
    expect(got.right).toBe('-16px');
    expect(got.filter, 'no bloom: the edge is a line').toBe('none');
    expect(got.edgeBg, 'the edge is the neon').not.toBe('rgba(0, 0, 0, 0)');
    expect(got.edgeClip, 'a ring: the polygon with its inner polygon cut out').toMatch(/^polygon\(.*\)$/u);
    expect(got.tint, 'the tint is drawn, and no gradient of the old fill is').toMatch(/linear-gradient\(.*\)$/u);
    expect(got.tint).not.toMatch(/blur|lit-hi/u);
    expect(got.clips, 'nothing clips the row\'s reach').toEqual([]);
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

test.describe('a lit row under forced colors always draws Canvas and CanvasText with a Highlight edge (#1631)', () => {
  const HIGHLIGHT = async (page: Page) => page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'background-color: Canvas; color: CanvasText; border-color: Highlight; border-style: solid;';
    document.body.append(probe);
    const s = getComputedStyle(probe);
    const out = { fill: s.backgroundColor, ink: s.color, frame: s.borderTopColor };
    probe.remove();
    return out;
  });

  for (const key of ['high', 'normal'] as const) {
    test(`the row's fill and ink, key ${key}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await opened(page);
      await page.evaluate((k) => { if (k === 'high') document.documentElement.setAttribute('data-kb-contrast', 'high'); }, key);
      const restRow = await row(page, 3).evaluate((tr) => `${getComputedStyle(tr.querySelector('.kb-rankings-name')!, '::after').backgroundColor} ${getComputedStyle(tr, '::after').backgroundColor}`);
      await keysOn(page, 3);
      const system = await HIGHLIGHT(page);
      /* At rest the row draws no edge and no tint; lit it draws both. */
      expect(restRow, 'at rest: no edge, a clear tint').toMatch(/^rgba\(\d+, \d+, \d+, 0\) rgba\(\d+, \d+, \d+, 0\)$/u);
      const got = await row(page, 3).evaluate((tr) => ({ fill: getComputedStyle(tr, '::after').backgroundColor, ink: getComputedStyle(tr.querySelector('td.kb-rankings-standing')!).color, frame: getComputedStyle(tr.querySelector('.kb-rankings-name')!, '::after').backgroundColor }));
      expect(got.fill).toBe(system.fill);
      expect(got.ink).toBe(system.ink);
      expect(got.frame).toBe(system.frame);
    });

    test(`a lit control's fill and ink, key ${key}`, async ({ page }) => {
      await page.emulateMedia({ forcedColors: 'active' });
      await opened(page);
      await page.evaluate((k) => { if (k === 'high') document.documentElement.setAttribute('data-kb-contrast', 'high'); }, key);
      const frameOf = () => link(page, 3).evaluate((a) => getComputedStyle(a).outlineColor);
      const restFrame = await frameOf();
      /* The pointer, not the keys: the keys' own focus ring is a Highlight line too, so only the pointer shows the lit frame alone. */
      await link(page, 3).hover();
      /* Canvas and CanvasText are the link's colors at rest too: the frame, Highlight, is what says lit. */
      const highlight = await page.evaluate(() => { const p = document.createElement('i'); p.style.color = 'Highlight'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
      expect(await frameOf()).toBe(highlight);
      expect(restFrame).not.toBe(highlight);
      /* The name is a lit control: Canvas and CanvasText in a Highlight frame (#1631, parts.css). */
      const system = await page.evaluate(() => { const p = document.createElement('div'); p.style.cssText = 'background-color: Canvas; color: CanvasText;'; document.body.append(p); const s = getComputedStyle(p); const out = { fill: s.backgroundColor, ink: s.color, frame: s.borderTopColor }; p.remove(); return out; });
      const got = await link(page, 3).evaluate((a) => ({ fill: getComputedStyle(a).backgroundColor, ink: getComputedStyle(a).color }));
      expect(got.fill).toBe(system.fill);
      expect(got.ink).toBe(system.ink);
    });
  }
});

test.describe('the name is the link, and the fill is the row\'s box', () => {
  /** The row's fill is its `::after`: positioned, reaching the reach past the row each side, so its width is the row's and two reaches. */
  const fillIsRow = (page: Page, n: number) => row(page, n).evaluate((tr) => {
    const fill = parseFloat(getComputedStyle(tr, '::after').width);
    return Math.abs(fill - (tr.getBoundingClientRect().width + 32));
  });

  test('nothing is stretched over the row: the link is the name, and the other cells are not in it', async ({ page }) => {
    await opened(page);
    expect(await page.locator('.kb-rankings-hit').count()).toBe(0);
    const got = await row(page, 3).evaluate((tr) => {
      const a = tr.querySelector('a.kb-rankings-link')!.getBoundingClientRect();
      const rank = tr.querySelector('td.kb-rankings-rank')!.getBoundingClientRect();
      return { right: a.right, rankLeft: rank.left, width: a.width, row: tr.getBoundingClientRect().width };
    });
    expect(got.right, 'the link ends before the rank cell begins').toBeLessThanOrEqual(got.rankLeft);
    expect(got.width, 'the link is the name, not the row').toBeLessThan(got.row / 2);
  });

  test('the fill is the row\'s own box', async ({ page }) => {
    await opened(page);
    expect(await fillIsRow(page, 3)).toBeLessThan(1);
  });

  for (const motion of ['reduce', 'no-preference'] as const) {
    test(`in a browser that ignores \`position\` on a table row, the row is still what the fill is placed over (motion ${motion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await opened(page);
      /* Such a browser leaves a row static: the fill's containing block would be the pane's. The row names itself another way: a transform. */
      await page.addStyleTag({ content: '.kb-rankings-table tbody > tr { position: static !important; }' });
      expect(await fillIsRow(page, 3)).toBeLessThan(1);
    });
  }

  test('the poison: a row that is neither positioned nor transformed leaves its fill placed over the pane, which is named', async ({ page }) => {
    await opened(page);
    await page.addStyleTag({ content: '.kb-rankings-table tbody > tr { position: static !important; transform: none !important; filter: none !important; }' });
    expect(await fillIsRow(page, 3)).toBeGreaterThan(1);
  });

  test('the pointer anywhere on the row lights the whole row: the rank cell, the standing and the row\'s empty end', async ({ page }) => {
    await opened(page);
    /* Lit is the fill drawn: the row's `::after` has its gradients, and at rest it has none (the switch is empty when lit and unset otherwise, which reads the same from outside). */
    const fill = () => row(page, 4).evaluate((tr) => getComputedStyle(tr, '::after').backgroundImage);
    for (const sel of ['td.kb-rankings-rank', 'td.kb-rankings-standing', 'td.kb-rankings-cls']) {
      await page.mouse.move(2, 2);
      await expect.poll(fill, `at rest before ${sel}`).toBe('none');
      const b = (await row(page, 4).locator(sel).boundingBox())!;
      await page.mouse.move(b.x + 4, b.y + b.height / 2);
      await expect.poll(fill, `lit by the pointer on ${sel}`).toMatch(/gradient/u);
    }
  });
});

test.describe('a press and a drag on the row (#1496)', () => {
  const here = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search;
  const cellBox = async (page: Page, n: number, cell: string) => (await row(page, n).locator(cell).boundingBox())!;
  const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? '');

  test('a drag across a standing selects its text and opens nothing', async ({ page }) => {
    await opened(page);
    const start = here(page);
    const rank = await cellBox(page, 3, 'td.kb-rankings-rank');
    const standing = await cellBox(page, 3, 'td.kb-rankings-standing');
    const texts = await row(page, 3).evaluate((tr) => ({ rank: tr.querySelector('td.kb-rankings-rank')!.textContent!.trim(), standing: tr.querySelector('td.kb-rankings-standing')!.textContent!.trim() }));
    await page.mouse.move(rank.x + 2, rank.y + rank.height / 2);
    await page.mouse.down();
    await page.mouse.move(standing.x + standing.width - 2, standing.y + standing.height / 2, { steps: 8 });
    await page.mouse.up();
    const text = await selected(page);
    expect(text, 'the rank cell\'s words are selected').toContain(texts.rank);
    expect(text, 'the standing\'s words are selected').toContain(texts.standing);
    expect(here(page), 'a drag that selects opens nothing').toBe(start);
  });

  test('a press on a cell elsewhere on the row opens what the name\'s link opens', async ({ page }) => {
    await opened(page);
    const start = here(page);
    const to = new URL((await link(page, 3).getAttribute('href'))!, page.url());
    const b = await cellBox(page, 3, 'td.kb-rankings-place');
    await page.mouse.click(b.x + 4, b.y + b.height / 2);
    await expect.poll(() => here(page)).not.toBe(start);
    expect(new URL(page.url()).pathname).toBe(to.pathname);
  });

  test('a press on the name is the link\'s own', async ({ page }) => {
    await opened(page);
    const start = here(page);
    const to = new URL((await link(page, 3).getAttribute('href'))!, page.url());
    await link(page, 3).click();
    await expect.poll(() => here(page)).not.toBe(start);
    expect(new URL(page.url()).pathname).toBe(to.pathname);
  });

  test('the link is the one tab stop of a row', async ({ page }) => {
    await opened(page);
    const stops = await row(page, 3).evaluate((tr) => [...tr.querySelectorAll<HTMLElement>('*')].filter((el) => el.tabIndex >= 0).map((el) => el.tagName));
    expect(stops).toEqual(['A']);
  });
});
