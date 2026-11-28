import { expect, test, type Page } from '@playwright/test';
import { loadFaces } from './fonts.ts';
import { standInFaces } from './board-snapshot.ts';

/**
 * The theme picker's tile row in a browser (docs/plans/2026-11-23-minimal-green-design.md, section 3; the plan's Task 3).
 *
 * ThemeRow measures its tile box and takes the column count from the instance's own count of themes (`tileColumns`, ThemePicker.tsx): the largest
 * count of columns that fits at a tile's floor and divides the count, else the largest that leaves no row of one. The stories of `Boards/19 Theme
 * picker` offer four, six and seven themes beside the instance's own. Six across was measured and refused for Settings' column (about 660px at 1440
 * wide): a tile there is 100px and three of the six labels run 16 to 18px past it.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

const STORY = (name: string) => `boards-19-theme-picker--${name}`;

/** The tiles' rows (how many tiles on each line), with the column box set `boxWidth` wide when given, once ThemeRow has measured it. */
async function rowsOf(page: Page, story: string, size: { width: number; height: number }, boxWidth?: number) {
  await standInFaces(page.context());
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=${story}`);
  await expect(page.locator('.kb-tp-tiles[data-cols] .kb-tp-tile').first()).toBeVisible();
  await loadFaces(page);
  if (boxWidth) {
    const before = await page.locator('.kb-tp-tiles').getAttribute('data-cols');
    await page.evaluate((w) => { document.querySelector<HTMLElement>('.kb-tp-box')!.style.width = `${w}px`; }, boxWidth);
    /* the observer re-measures; wait for the count to change (it may stay the same, so the wait gives up quietly) */
    await page.waitForFunction((b) => document.querySelector('.kb-tp-tiles')!.getAttribute('data-cols') !== b, before, { timeout: 2000 }).catch(() => undefined);
  }
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.kb-tp-tiles')!;
    const tiles = [...row.querySelectorAll<HTMLElement>('.kb-tp-tile')];
    const lines = new Map<number, number>();
    for (const t of tiles) { const y = Math.round(t.getBoundingClientRect().top); lines.set(y, (lines.get(y) ?? 0) + 1); }
    return { perRow: [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c), overflow: row.scrollWidth > row.clientWidth + 1 };
  });
}

test('six tiles lie in two rows of three on Settings\' column at the desktop widths, never five and one', async ({ page }) => {
  for (const width of [1440, 1280]) {
    const r = await rowsOf(page, STORY('six-themes'), { width, height: 900 });
    expect(r.perRow, `at ${width}`).toEqual([3, 3]);
    expect(r.overflow).toBe(false);
  }
});

test('six tiles lie in one row where their column is wide enough for six whole tiles (the welcome page\'s: six real tiles need about 935px)', async ({ page }) => {
  const r = await rowsOf(page, STORY('six-themes'), { width: 1440, height: 900 }, 1000);
  expect(r.perRow).toEqual([6]);
  expect(r.overflow).toBe(false);
});

test('six tiles lie in two rows of three on the phone, never a row of one', async ({ page }) => {
  const r = await rowsOf(page, STORY('six-themes-phone'), { width: 390, height: 844 });
  expect(r.perRow).toEqual([3, 3]);
  expect(r.overflow).toBe(false);
});

test('four tiles are one row on the wide column, and on a narrow one never a row of one', async ({ page }) => {
  const wide = await rowsOf(page, STORY('four-themes'), { width: 1440, height: 900 }, 1000);
  expect(wide.perRow).toEqual([4]);
  const narrow = await rowsOf(page, STORY('four-themes'), { width: 1440, height: 900 }, 400);
  expect(narrow.perRow.every((c) => c >= 2)).toBe(true);
});

test('seven tiles on the wide column are five and two, never six and one', async ({ page }) => {
  const r = await rowsOf(page, STORY('seven-themes'), { width: 1440, height: 900 }, 1000);
  expect(r.perRow).toEqual([5, 2]);
});

test('longer theme names never overflow the row at the desktop widths, and no row is one tile', async ({ page }) => {
  for (const [width, box] of [[1440, undefined], [1280, undefined], [1440, 820], [1440, 1100], [1440, 600]] as const) {
    const r = await rowsOf(page, STORY('long-names'), { width, height: 900 }, box);
    expect(r.overflow, `at ${width}, box ${box ?? 'natural'}`).toBe(false);
    expect(r.perRow.every((c) => c >= 2), `at ${width}, box ${box ?? 'natural'}: ${r.perRow}`).toBe(true);
  }
});
