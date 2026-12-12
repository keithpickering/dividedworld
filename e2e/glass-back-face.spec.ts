import { expect, test, type Page } from '@playwright/test';

/**
 * Back to the board wears the active board theme's Chrome button (docs/plans/2026-12-12-themed-back-design.md): the face inside the link has
 * the face, edge, ink, type, case, radius and slant of a board button drawn on the same page under the same theme, and the board button's own
 * size. The link around it stays the bar's target, as tall as a tab. On the Main board's layout the face stands level with the tabs; on the
 * phone it keeps the left of its row, and the row keeps its height.
 *
 * The board button it is held to is a bare `kb-button` put into the glass page, so both are read under one theme, one root and one text size.
 */
test.use({ bypassCSP: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });

/** Chooses a theme in Settings › The board, as a player does, and waits until the page wears it. */
async function wear(page: Page, name: string, key: string) {
  await page.goto('/settings');
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link', { name: /board/iu }).click();
  /* From the keyboard, as e2e/glass-text.spec.ts chooses a text size: the tile's picture and plate stand over its radio for a pointer. */
  const radio = page.getByRole('radio', { name: new RegExp(`^${name}`, 'u') }).first();
  await radio.focus();
  await page.keyboard.press('Space');
  await expect(radio).toBeChecked();
  await page.waitForFunction((k) => document.documentElement.dataset.kbTheme === k, key);
  /* The root names the theme as soon as its link's href is swapped (engine/ui/appearance.ts), before the stylesheet has
     loaded, so a read made then sees the theme before. The link's sheet is the new one only once it has loaded. */
  await page.waitForFunction(() => {
    const link = document.querySelector<HTMLLinkElement>('link#kb-theme');
    return !!link && link.sheet !== null && link.sheet.href === link.href;
  });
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
  const link = document.querySelector('.kb-glass-menu-back')!;
  /* The link itself where it holds no face (the glass Back before this design), so the comparison, not the lookup, decides. */
  const back = link.querySelector(':scope > .kb-button') ?? link;
  const tab = document.querySelector('.kb-glass-menu-tab')!;
  const out = {
    back: read(back), board: read(probe), backHeight: back.getBoundingClientRect().height, boardHeight: probe.getBoundingClientRect().height,
    target: link.getBoundingClientRect().height, tab: tab.getBoundingClientRect().height,
  };
  probe.remove();
  return out;
}, [...FACE]);

for (const [name, key] of [['House', 'house'], ['Hot Debate', 'hot-rod']] as const) {
  test(`in ${name}, Back is the board's Chrome button, at the board button's size`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await wear(page, name, key);
    const { back, board, backHeight, boardHeight, target, tab } = await faces(page);
    expect(back).toEqual(board);
    expect(Math.abs(backHeight - boardHeight), `Back's face ${backHeight}px, a board button ${boardHeight}px`).toBeLessThanOrEqual(2);
    expect(Math.abs(target - tab), `Back's target ${target}px, a tab ${tab}px`).toBeLessThanOrEqual(1);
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
    return { back: mid(document.querySelector('.kb-glass-menu-back > .kb-button') ?? document.querySelector('.kb-glass-menu-back')!), tab: mid(document.querySelector('.kb-glass-menu-tab')!) };
  });
  expect(Math.abs(back - tab), `Back's middle ${back}, a tab's ${tab}`).toBeLessThanOrEqual(2);
});

test('on the phone Back\'s face keeps the left of its own row, above the tabs, and its target is a tab\'s height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await wear(page, 'House', 'house');
  const f = await page.evaluate(() => {
    const link = document.querySelector('.kb-glass-menu-back')!.getBoundingClientRect();
    const back = (document.querySelector('.kb-glass-menu-back > .kb-button') ?? document.querySelector('.kb-glass-menu-back')!).getBoundingClientRect();
    const tab = document.querySelector('.kb-glass-menu-tab')!.getBoundingClientRect();
    const row = document.querySelector('.kb-glass-menu-row')!;
    const list = document.querySelector('.kb-glass-menu-list')!.getBoundingClientRect();
    const start = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingLeft);
    return { left: back.left, start, height: link.height, tab: tab.height, bottom: link.bottom, listTop: list.top };
  });
  expect(Math.abs(f.left - f.start), `Back at ${f.left}, the row starts at ${f.start}`).toBeLessThanOrEqual(1);
  expect(Math.abs(f.height - f.tab), `Back's target ${f.height}px, a tab ${f.tab}px`).toBeLessThanOrEqual(1);
  expect(f.bottom).toBeLessThanOrEqual(f.listTop + 1);
});

test('focused from the keyboard, Back\'s ring is drawn around the face, not around the larger target', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await wear(page, 'Hot Debate', 'hot-rod');
  const back = page.getByRole('link', { name: 'Back to the board' });
  await back.focus();
  /* A keyboard move puts the page in focus-visible: Tab away and back. */
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(back).toBeFocused();
  const rings = await back.evaluate((link) => {
    const face = link.querySelector(':scope > .kb-button');
    const ring = (e: Element) => { const c = getComputedStyle(e); return `${c.outlineStyle} ${c.outlineWidth}`; };
    return { link: ring(link), face: face === null ? null : ring(face) };
  });
  expect(rings.link).toMatch(/^none/u);
  expect(rings.face).not.toBeNull();
  expect(rings.face).not.toMatch(/^none/u);
});
