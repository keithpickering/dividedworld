import { expect, test, type Page } from '@playwright/test';
import { MIN_TILE, TILE_GAP, quadrantWidth } from '../engine/ui/reactions/layout.ts';
import { settled } from './settled.ts';

/**
 * The picker's CSS and its layout module agree (docs/plans/2026-12-16-picker-stretch-plan.md, Task 3): reactions.css draws a quadrant's tiles in the
 * width `quadrantWidth` (engine/ui/reactions/layout.ts) says they share, in the popover and on the sheet at 390px, and the gap between tiles is TILE_GAP.
 * The picker lays itself out by that number until it has measured its own, so a CSS that drew another width would lay a quadrant out for room it does not have.
 * The post is the veil story's #42, which carries a card's kind (💀 in Hype).
 */
test.use({ bypassCSP: true });

const URL = '/?fixture=boards&story=boards-01-veiled-and-blind-posts--reader';

async function openPicker(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto(URL);
  await expect(page.locator('#post-42')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
  await settled(page, { loops: true });
  await page.locator('#post-42').getByRole('button', { name: 'React', exact: true }).click();
  const picker = page.getByRole('dialog', { name: /^React to / });
  await expect(picker.getByRole('button', { name: '💀, Hype, added by a card' })).toBeVisible();
  await settled(page, { loops: true });
  return picker;
}

for (const [place, viewport] of [['popover', { width: 1440, height: 1120 }], ['sheet', { width: 390, height: 844 }]] as const) {
  test(`a quadrant's tiles are drawn the width quadrantWidth gives, a gap apart, on the ${place}`, async ({ page }) => {
    const picker = await openPicker(page, viewport);
    await expect(picker).toHaveAttribute('data-kb-place', place === 'sheet' ? 'sheet' : /^(?!sheet$)/);
    const facts = await picker.evaluate((el) => [...el.querySelectorAll('.kb-picker-kinds')].map((kinds) => {
      const k = kinds.getBoundingClientRect();
      const tiles = [...kinds.querySelectorAll('.kb-picker-kind')].map((t) => t.getBoundingClientRect());
      return { layout: kinds.closest('.kb-picker-quad')!.getAttribute('data-kb-layout'), width: k.width, left: k.left, right: k.right, tiles: tiles.map((t) => ({ left: t.left, right: t.right, top: t.top, bottom: t.bottom })) };
    }));
    expect(facts).toHaveLength(4);
    const want = quadrantWidth(place, viewport.width);
    for (const f of facts) {
      expect(f.width).toBeCloseTo(want, 0);
      for (const t of f.tiles) expect(t.right - t.left).toBeGreaterThanOrEqual(MIN_TILE - 0.5);
      /* A row of tiles is at least 58px tall in the popover, 52px on the sheet. */
      for (const t of f.tiles) expect(t.bottom - t.top).toBeGreaterThanOrEqual((place === 'sheet' ? 52 : 58) - 0.5);
      expect(f.layout).toBe('columns');
      /* Every tile that has a neighbor on its right stands TILE_GAP from it (the tiles that share a row). */
      for (const a of f.tiles) for (const b of f.tiles) {
        if (a === b || b.left < a.right - 0.5 || Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) < 1) continue;
        if (b.left - a.right < TILE_GAP + 8) expect(b.left - a.right).toBeCloseTo(TILE_GAP, 0);
      }
      /* They fill the quadrant: the outermost tiles meet its edges. */
      expect(Math.min(...f.tiles.map((t) => t.left))).toBeCloseTo(f.left, 0);
      expect(Math.max(...f.tiles.map((t) => t.right))).toBeCloseTo(f.right, 0);
    }
  });
}

/* A card's kind keeps the glass's lit state: under the keys its edge is the neon one a house tile's is, though its resting edge is dashed. */
test('a card kind under the keys takes the lit edge a house kind takes, and stays dashed', async ({ page }) => {
  const picker = await openPicker(page, { width: 1440, height: 1120 });
  const hype = picker.getByRole('group', { name: 'Hype' });
  const edge = () => page.evaluate(() => { const c = getComputedStyle(document.activeElement!); return { color: c.borderTopColor, style: c.borderTopStyle, shadow: c.outlineColor + c.boxShadow }; });
  await hype.getByRole('button', { name: 'Hundred points, Hype' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(hype.getByRole('button', { name: '💀, Hype, added by a card' })).toBeFocused();
  const card = await edge();
  await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => document.activeElement!.hasAttribute('data-kb-card'))).toBe(false);
  const house = await edge();
  expect(card.color).toBe(house.color);
  expect(card.style).toBe('dashed');
});

test('a card kind under the pointer takes the lit edge a house kind takes', async ({ page }) => {
  const picker = await openPicker(page, { width: 1440, height: 1120 });
  const hype = picker.getByRole('group', { name: 'Hype' });
  const color = (name: string) => hype.getByRole('button', { name }).evaluate((el) => getComputedStyle(el).borderTopColor);
  await hype.getByRole('button', { name: '💀, Hype, added by a card' }).hover();
  const card = await color('💀, Hype, added by a card');
  await hype.getByRole('button', { name: 'Hundred points, Hype' }).hover();
  const house = await color('Hundred points, Hype');
  expect(card).toBe(house);
});
