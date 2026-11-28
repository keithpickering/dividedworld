import { expect, test, type Page } from '@playwright/test';
import { loadFaces } from './fonts.ts';
import { standInFaces } from './board-snapshot.ts';

/**
 * The theme picker's tile row in a browser (docs/plans/2026-11-23-minimal-green-design.md, section 3; the plan's Task 3).
 *
 * The row lays out the instance's own count of tiles (`--kb-tp-count`, set by ThemeRow): all in one line where they fit (a column of 780px or
 * more for six), and on a narrower column in even rows (six: 6, then 3, then 2), never one tile alone on a row. The story is the picker's (`Boards/19 Theme picker`); the
 * instance may list five themes or six, so the test makes the row hold exactly the count it is asked about (cloning a tile or dropping one, and
 * setting `--kb-tp-count` as ThemeRow does) and reads where each tile landed. Six across was measured and refused for Settings' column (about
 * 660px at 1440 wide): a tile there is 100px and three of the six labels run 16 to 18px past it.
 */
test.use({ reducedMotion: 'reduce', bypassCSP: true });

const MAIN = 'boards-19-theme-picker--picker';
const PHONE = 'boards-19-theme-picker--picker-phone';

async function rowsOf(page: Page, story: string, size: { width: number; height: number }, count: number, boxWidth?: number) {
  await standInFaces(page.context());
  await page.setViewportSize(size);
  await page.goto(`/?fixture=boards&story=${story}`);
  await expect(page.locator('.kb-tp-tiles .kb-tp-tile').first()).toBeVisible();
  await loadFaces(page);
  return page.evaluate(([n, box]) => {
    const row = document.querySelector<HTMLElement>('.kb-tp-tiles')!;
    const tiles = () => [...row.querySelectorAll<HTMLElement>('.kb-tp-tile')];
    while (tiles().length < n) row.append(tiles().at(-1)!.cloneNode(true));
    while (tiles().length > n) tiles().at(-1)!.remove();
    row.style.setProperty('--kb-tp-count', String(n));
    if (box) row.closest<HTMLElement>('.kb-tp-box')!.style.width = `${box}px`;
    const lines = new Map<number, number>();
    for (const t of tiles()) { const y = Math.round(t.getBoundingClientRect().top); lines.set(y, (lines.get(y) ?? 0) + 1); }
    const widths = tiles().map((t) => Math.round(t.getBoundingClientRect().width * 10) / 10);
    return { perRow: [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c), widths, overflow: row.scrollWidth > row.clientWidth + 1 };
  }, [count, boxWidth] as const);
}

test('six tiles lie in two rows of three on Settings\' column at the desktop widths, never five and one', async ({ page }) => {
  for (const width of [1440, 1280]) {
    const r = await rowsOf(page, MAIN, { width, height: 900 }, 6);
    expect(r.perRow, `at ${width}`).toEqual([3, 3]);
    expect(r.overflow).toBe(false);
  }
});

test('six tiles lie in one row where their column is wide enough for six whole tiles (the welcome page\'s)', async ({ page }) => {
  const r = await rowsOf(page, MAIN, { width: 1440, height: 900 }, 6, 820);
  expect(r.perRow).toEqual([6]);
  expect(r.overflow).toBe(false);
});

test('six tiles lie in two rows of three on the phone, never a row of one', async ({ page }) => {
  const r = await rowsOf(page, PHONE, { width: 390, height: 844 }, 6);
  expect(r.perRow).toEqual([3, 3]);
  expect(r.overflow).toBe(false);
});

test('a width between breaks into even rows, not five and one', async ({ page }) => {
  const r = await rowsOf(page, MAIN, { width: 900, height: 900 }, 6);
  expect(r.perRow).toEqual([3, 3]);
});
