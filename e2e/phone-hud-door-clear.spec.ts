/**
 * The desk's door block keeps at least 24px clear of the plate's slanted edges, at the nearest point (the phone HUD
 * tab design, section 3): measured perpendicular to the edge, from the block's nearest corner to the border's inner
 * edge, at the desk's own width, at the widths where the layout is drawn scaled with the window (the lengths in it
 * scale alike, so the clear is 24 times the board's scale; 1152 is the narrowest, below it the layout is the Phone's). At 200% text the layout is the
 * Phone's at every width, whose door has no slanted plate: there the test says so.
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';

const CASES = [
  { width: 1440, text: '100' },
  { width: 1280, text: '100' },
  /* The board's switch to the Phone layout is 1152 at the smallest text (Frame.test.tsx's boardSwitch): this is the narrowest scaled desk. */
  { width: 1152, text: '100' },
] as const;

for (const { width, text } of CASES) {
  test(`DOOR at ${width}, text ${text}%: the door block is at least 24px (design px) clear of the plate's slanted edges, measured to the border's inner edge`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(DOOR);
    await expect(page.locator('.kb-hud')).toBeVisible();
    if (text !== '100') await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), text);
    const clear = await page.evaluate(() => {
      const root = document.documentElement;
      const plate = document.querySelector('.kb-hud-plate--door') as HTMLElement;
      const block = document.querySelector('.kb-hud-door-words') as HTMLElement;
      const scale = parseFloat(getComputedStyle(root).getPropertyValue('--kb-board-scale')) || 1;
      const layout = root.getAttribute('data-kb-layout');
      const bbox = plate.getBoundingClientRect();
      const cs = getComputedStyle(plate);
      const m = new DOMMatrix(cs.transform);
      const border = parseFloat(cs.borderLeftWidth) * scale;
      /* The plate's box in its own (untransformed) pixels, as the screen draws them. */
      const w = plate.offsetWidth * scale, h = plate.offsetHeight * scale;
      const cx = (bbox.left + bbox.right) / 2, cy = (bbox.top + bbox.bottom) / 2;
      const at = (x: number, y: number) => { const p = m.transformPoint(new DOMPoint(x, y)); return { x: cx + p.x, y: cy + p.y }; };
      const r = block.getBoundingClientRect();
      const corners = [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]] as const;
      /* The perpendicular distance from a corner to the plate's side edge (the border's outer edge), less the border's width: the edge the block is measured to is the border's inner one. */
      const dist = (side: -1 | 1, px: number, py: number) => {
        const a = at(side * (w / 2), -h / 2), b = at(side * (w / 2), h / 2);
        const dx = b.x - a.x, dy = b.y - a.y;
        return Math.abs(dy * (px - a.x) - dx * (py - a.y)) / Math.hypot(dx, dy);
      };
      const nearest = Math.min(...([-1, 1] as const).flatMap((side) => corners.map(([x, y]) => dist(side, x, y)))) - border;
      return { layout, scale, nearest, need: 24 * scale, skew: cs.transform };
    });
    expect(clear.layout, `the desk's layout is drawn (${JSON.stringify(clear)})`).toBe('main');
    expect(clear.nearest, `clear of the border's inner edge (${JSON.stringify(clear)})`).toBeGreaterThanOrEqual(clear.need - 0.05);
  });
}

test('DOOR at 200% text: the layout is the Phone\'s at the desk\'s width, and the door\'s plate is square, so no slanted edge is there to clear', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(DOOR);
  await expect(page.locator('.kb-hud')).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-text-size', '200'));
  await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'phone');
  expect(await page.locator('.kb-hud-plate--door').evaluate((e) => getComputedStyle(e).transform)).toBe('none');
});
