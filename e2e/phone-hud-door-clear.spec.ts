/**
 * The desk's door block keeps at least 24px clear of the plate's slanted edges, at the nearest point (the phone HUD
 * tab design, section 3), measured perpendicular to the edge from the block's nearest corner to the plate's border.
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';

test('DOOR at 1440: the door block is at least 24px clear of the plate\'s slanted edges, measured to the border', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(DOOR);
  await expect(page.locator('.kb-hud')).toBeVisible();
  const clear = await page.evaluate(() => {
    const plate = document.querySelector('.kb-hud-plate--door') as HTMLElement;
    const block = document.querySelector('.kb-hud-door-words') as HTMLElement;
    const bbox = plate.getBoundingClientRect();
    const cs = getComputedStyle(plate);
    const m = new DOMMatrix(cs.transform);
    const border = parseFloat(cs.borderLeftWidth);
    const w = plate.offsetWidth, h = plate.offsetHeight;
    const cx = (bbox.left + bbox.right) / 2, cy = (bbox.top + bbox.bottom) / 2;
    const at = (x: number, y: number) => { const p = m.transformPoint(new DOMPoint(x, y)); return { x: cx + p.x, y: cy + p.y }; };
    /* The border's outer edge, then the edge the block is measured to: the border box's own, which is the inner edge of the line. */
    const edge = (side: -1 | 1, inset: number) => ({ a: at(side * (w / 2 - inset), -h / 2), b: at(side * (w / 2 - inset), h / 2) });
    const r = block.getBoundingClientRect();
    const corners = [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]] as const;
    const dist = (e: { a: { x: number; y: number }; b: { x: number; y: number } }, px: number, py: number) => {
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
      return Math.abs(dy * (px - e.a.x) - dx * (py - e.a.y)) / Math.hypot(dx, dy);
    };
    const nearest = (inset: number) => Math.min(...([-1, 1] as const).flatMap((side) => corners.map(([x, y]) => dist(edge(side, inset), x, y))));
    return { toBorderBox: nearest(0), toInnerEdge: nearest(border), skew: cs.transform };
  });
  expect(clear.toInnerEdge, `clear of the border's inner edge (${JSON.stringify(clear)})`).toBeGreaterThanOrEqual(24);
});
