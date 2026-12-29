import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * The rows of Season News that name characters (#2842; engine/ui/season/season.css), read from the browser on their story: the class tags end at one right edge
 * down the page, on the name's line or, where the two do not fit, on the line under it; and the player's own rows, podium cards and standings carry a neon bar and
 * a wash that nobody else's do, which in forced colors is the bar alone, in the system's highlight.
 */
const ROWS = '/?fixture=boards&story=boards-04-season-news--rows';
const NEWS = '/?fixture=boards&story=boards-04-season-news--news';
const RANKINGS = '/?fixture=boards&story=boards-13-rankings--season';

async function open(page: Page, path: string, width: number, height: number, ready: string) {
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await expect(page.locator(ready).first()).toBeVisible();
  await settled(page);
}

const looks = (page: Page, selector: string, pseudo: string) => page.locator(selector).evaluateAll((els, p) => els.map((el) => ({
  own: el.hasAttribute('data-kb-own'), image: getComputedStyle(el, p).backgroundImage,
})), pseudo);

for (const [name, width, height] of [['the desk', 1440, 1000], ['a phone', 390, 844], ['a narrow phone', 320, 640]] as const) {
  test(`${name}: every row's class tags end at one right edge, and stay beside or under the name`, async ({ page }) => {
    await open(page, ROWS, width, height, '.kb-season-who');
    const rows = await page.locator('.kb-season-who').evaluateAll((els) => els.map((el) => {
      const box = (x: Element) => { const r = x.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      const tags = [...el.querySelectorAll('.kb-season-tags .kb-glass-tag')].map(box);
      return { row: box(el), who: box(el.querySelector('.kb-list-who')!), tags };
    }));
    expect(rows).toHaveLength(9);
    const tagged = rows.filter((r) => r.tags.length > 0);
    expect(tagged).toHaveLength(7);
    const edges = tagged.map((r) => Math.max(...r.tags.map((t) => t.right)));
    expect(Math.max(...edges) - Math.min(...edges), `the tags' right edges: ${edges.join(', ')}`).toBeLessThan(1);
    for (const r of tagged) {
      for (const t of r.tags) {
        expect(t.right).toBeLessThanOrEqual(r.row.right + 0.5);
        expect(t.left >= r.who.right || t.top >= r.who.bottom - 4, 'no tag stands on the name').toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('the player\'s own rows are washed and no one else\'s, in the news, on the podium and in the standings', async ({ page }) => {
  await open(page, ROWS, 1440, 1000, '.kb-season-who[data-kb-own]');
  const news = await looks(page, '.kb-season-who', '::before');
  expect(news.filter((r) => r.own)).toHaveLength(4);
  for (const r of news) expect(r.image, `own: ${r.own}`).toMatch(r.own ? /gradient/u : /^none$/u);
  await open(page, NEWS, 1440, 1500, '.kb-season-podium[data-kb-own]');
  const podium = await looks(page, '.kb-season-podium', '::after');
  expect(podium.map((r) => r.own)).toEqual([true, false, true]);
  for (const r of podium) expect(r.image, `own: ${r.own}`).toMatch(r.own ? /gradient/u : /^none$/u);
  await open(page, RANKINGS, 1440, 1000, '.kb-rankings-table tr[data-kb-own]');
  await page.mouse.move(0, 0);
  const standings = await looks(page, '.kb-rankings-table tbody > tr', '::after');
  expect(standings.filter((r) => r.own)).toHaveLength(3);
  for (const r of standings) expect(r.image, `own: ${r.own}`).toMatch(r.own ? /gradient/u : /^none$/u);
});

test('in the standings an own row\'s wash is a plain box that starts at its bar, and takes the lit row\'s cut only while it is lit', async ({ page }) => {
  for (const [width, height] of [[1440, 1000], [390, 844]] as const) {
    await open(page, RANKINGS, width, height, '.kb-rankings-table tr[data-kb-own]');
    await page.mouse.move(0, 0);
    const own = page.locator('.kb-rankings-table tr[data-kb-own]').first();
    const read = () => own.evaluate((tr) => {
      const wash = getComputedStyle(tr, '::after');
      return { clip: wash.clipPath, wash: wash.left, bar: getComputedStyle(tr.querySelector('td')!, '::before').left };
    });
    const rest = await read();
    expect(rest.clip, `at rest, ${width} wide`).toBe('none');
    expect(rest.bar, `the bar stands where the wash starts, ${width} wide`).toBe(rest.wash);
    await own.locator('a').focus();
    await page.keyboard.press('Shift');
    await expect.poll(async () => (await read()).clip).toMatch(/^polygon/u);
  }
});

test('on a phone, an own row a link opened the table at keeps its bar where its wash starts', async ({ page }) => {
  await open(page, RANKINGS, 390, 844, '.kb-rankings-table tr[data-kb-own]');
  const own = page.locator('.kb-rankings-table tr[data-kb-own]').first();
  const gap = () => own.evaluate((tr) => {
    const cell = tr.querySelector('td')!;
    return cell.getBoundingClientRect().left + parseFloat(getComputedStyle(cell, '::before').left) - (tr.getBoundingClientRect().left + parseFloat(getComputedStyle(tr, '::after').left));
  });
  expect(await gap()).toBeCloseTo(0, 1);
  await own.evaluate((tr) => tr.setAttribute('data-kb-highlight', ''));
  expect(await gap()).toBeCloseTo(0, 1);
});

test('in forced colors the player\'s own rows keep their bar, in the system\'s highlight', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  const highlight = () => page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'Highlight'; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
  for (const [path, selector, pseudo] of [
    [ROWS, '.kb-season-who[data-kb-own]', '::before'], [NEWS, '.kb-season-podium[data-kb-own]', '::after'], [RANKINGS, '.kb-rankings-table tr[data-kb-own] td:first-child', '::before'],
  ] as const) {
    await open(page, path, 1440, 1000, selector);
    const bar = await page.locator(selector).first().evaluate((el, p) => {
      const s = getComputedStyle(el, p);
      return { image: s.backgroundImage, color: s.backgroundColor, border: s.borderLeftColor, width: s.borderLeftWidth };
    }, pseudo);
    expect(bar.image, `${selector}: no wash`).toBe('none');
    expect(`${bar.color} ${bar.border}`, `${selector} ${JSON.stringify(bar)}`).toContain(await highlight());
  }
  await page.mouse.move(0, 0);
  expect((await looks(page, '.kb-rankings-table tr[data-kb-own]', '::after')).map((r) => r.image), 'no wash in the standings').toEqual(['none', 'none', 'none']);
});
