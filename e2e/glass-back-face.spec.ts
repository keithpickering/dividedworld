import { expect, test, type Page } from '@playwright/test';

/**
 * Back to the board wears the active board theme's Chrome button (docs/plans/2026-12-12-themed-back-design.md): its face, edge, ink, type,
 * case, radius and slant are those of a board button drawn on the same page under the same theme, and its size is the board button's own,
 * not the bar's. On the Main board's layout it stands in the row's middle, level with the tabs; on the phone it keeps the left of its row.
 *
 * The board button it is held to is a bare `kb-button` put into the glass page, so both are read under one theme, one root and one text size.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

/** Chooses a theme in Settings › The board, as a player does, and waits until the page wears it. */
async function wear(page: Page, name: string, key: string) {
  await page.goto('/settings');
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: /board/iu }).click();
  await page.getByRole('radio', { name: new RegExp(`^${name}`, 'u') }).first().check();
  await page.waitForFunction((k) => document.documentElement.dataset.kbTheme === k, key);
  await page.evaluate(async () => { window.scrollTo(0, 0); await document.fonts.ready; });
}

const FACE = ['backgroundImage', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopLeftRadius', 'color', 'textShadow', 'boxShadow', 'fontFamily', 'fontSize', 'fontWeight', 'textTransform', 'letterSpacing', 'transform'] as const;

/** Back's face beside a board button's, read in the same page. */
const faces = (page: Page) => page.evaluate((fields) => {
  const probe = document.createElement('span');
  probe.className = 'kb-button';
  probe.innerHTML = '<span class="kb-button-label">Probe</span>';
  document.querySelector('nav.kb-glass-menu')!.append(probe);
  const read = (e: Element) => Object.fromEntries(fields.map((f) => [f, getComputedStyle(e)[f]]));
  const back = document.querySelector('.kb-glass-menu-back')!;
  const out = { back: read(back), board: read(probe), backHeight: back.getBoundingClientRect().height, boardHeight: probe.getBoundingClientRect().height };
  probe.remove();
  return out;
}, [...FACE]);

for (const [name, key] of [['House', 'house'], ['Hot Debate', 'hot-rod']] as const) {
  test(`in ${name}, Back is the board's Chrome button, at the board button's size`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await wear(page, name, key);
    const { back, board, backHeight, boardHeight } = await faces(page);
    expect(back).toEqual(board);
    expect(Math.abs(backHeight - boardHeight), `Back ${backHeight}px, a board button ${boardHeight}px`).toBeLessThanOrEqual(2);
    expect(backHeight).toBeGreaterThanOrEqual(24);
  });
}

test('the faces differ between two themes, so the test above reads the theme and not a fixed look', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await wear(page, 'House', 'house');
  const house = (await faces(page)).back;
  await wear(page, 'Hot Debate', 'hot-rod');
  const hot = (await faces(page)).back;
  expect(hot.fontFamily).not.toBe(house.fontFamily);
  expect(hot.borderTopColor).not.toBe(house.borderTopColor);
});

test('on the Main board\'s layout Back stands level with the tabs, in the row\'s middle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await wear(page, 'House', 'house');
  const { back, tab } = await page.evaluate(() => {
    const mid = (e: Element) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
    return { back: mid(document.querySelector('.kb-glass-menu-back')!), tab: mid(document.querySelector('.kb-glass-menu-tab')!) };
  });
  expect(Math.abs(back - tab), `Back's middle ${back}, a tab's ${tab}`).toBeLessThanOrEqual(2);
});

test('on the phone Back keeps the left of its own row, above the tabs, a target of at least 24px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wear(page, 'House', 'house');
  const f = await page.evaluate(() => {
    const back = document.querySelector('.kb-glass-menu-back')!.getBoundingClientRect();
    const row = document.querySelector('.kb-glass-menu-row')!;
    const list = document.querySelector('.kb-glass-menu-list')!.getBoundingClientRect();
    const start = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft);
    return { left: back.left, start, height: back.height, bottom: back.bottom, listTop: list.top };
  });
  expect(Math.abs(f.left - f.start), `Back at ${f.left}, the row starts at ${f.start}`).toBeLessThanOrEqual(1);
  expect(f.height).toBeGreaterThanOrEqual(24);
  expect(f.bottom).toBeLessThanOrEqual(f.listTop + 1);
});
