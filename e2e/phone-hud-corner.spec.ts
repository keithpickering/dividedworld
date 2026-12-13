/**
 * The phone HUD's tab follows the aura's group and its points are not clamped (the phone HUD tab design, "Too narrow for shoulders"): where the group and its
 * 20px each side leave less than a slope's width, part of the slope shows at the window's edge as a cut corner. The seam is drawn along those points
 * (Hud.tsx), and the ground and the bar are cut along them (glass/base.css, frame.css), so the seam stands on the glass's edge. A cut that clamps a point to
 * its own side draws a steeper edge than the seam's slope, and the seam runs off the glass over the page at the corner (the final review of PR #1662).
 *
 * Each cut's corner is read from its computed clip-path, resolved against the box it clips, and held to the seam's corner points.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const PAST_PHONE = '/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone';

/** The seam's four tab points, and each cut's points on the tab's line, as the page draws them. */
const corners = (page: Page) => page.evaluate(() => {
  /* A length in a clip: px, %, calc(% ± px), or a min() or max() of those, against the box's side. */
  const len = (v: string, side: number): number => {
    const t = v.trim();
    const clamp = /^(min|max)\((.*)\)$/u.exec(t);
    if (clamp) {
      const args = clamp[2]!.split(/,(?![^(]*\))/u).map((a) => len(a, side));
      return clamp[1] === 'min' ? Math.min(...args) : Math.max(...args);
    }
    const calc = /^calc\(\s*(-?[\d.]+)%\s*([+-])\s*(-?[\d.]+)px\s*\)$/u.exec(t);
    if (calc) return (+calc[1]! / 100) * side + (calc[2] === '+' ? 1 : -1) * +calc[3]!;
    return t.endsWith('%') ? (parseFloat(t) / 100) * side : parseFloat(t);
  };
  const pointsOf = (el: Element) => {
    const poly = /^polygon\((.*)\)$/u.exec(getComputedStyle(el).clipPath);
    if (!poly) return null;
    const r = el.getBoundingClientRect();
    return poly[1]!.split(/,(?![^(]*\))/u).map((p) => {
      const [x, y] = p.trim().split(/\s+(?![^(]*\))/u);
      return [len(x!, r.width), len(y!, r.height)] as const;
    });
  };
  const seam = document.querySelector('.kb-hud-seam polyline')!.getAttribute('points')!.trim().split(/\s+/u).map((p) => p.split(',').map(Number) as [number, number]);
  return {
    width: innerWidth,
    /* The seam's polyline: its foot, then a, b, c, d, then its foot again; a and d are on the tab's foot, b and c on its top. */
    seam: { a: seam[1]![0], b: seam[2]![0], c: seam[3]![0], d: seam[4]![0] },
    ground: pointsOf(document.querySelector('.kb-glass-hud-tab')!),
    bar: pointsOf(document.querySelector('.kb-hud-bar')!),
  };
});

for (const [name, width, path] of [['the board, within the cap', 390, '/b/general'], ['past the cap', 320, PAST_PHONE]] as const) {
  test(`phone, ${width} wide, ${name}: the ground's and the bar's tab corners stand on the seam's, a cut corner where the slope leaves the window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    await expect(page.locator('.kb-hud-seam')).toBeVisible();
    const got = await corners(page);
    /* The case the rule is for: the tab's slope reaches past a side of the window. */
    expect(got.seam.a < 0 || got.seam.d > got.width, `the tab's slope leaves the window (a ${got.seam.a}, d ${got.seam.d}, width ${got.width})`).toBe(true);
    for (const [cut, pts] of [['ground', got.ground], ['bar', got.bar]] as const) {
      expect(pts, `the ${cut} is cut by a polygon`).not.toBeNull();
      /* The cut's points are 0 tab-h, a tab-h, b 0, c 0, d tab-h, 100% tab-h, then its foot. */
      const [, a, b, c, d] = pts!;
      expect([a![0], b![0], c![0], d![0]], `the ${cut}'s corners are the seam's`).toEqual([got.seam.a, got.seam.b, got.seam.c, got.seam.d]);
    }
  });
}

test('a cut that clamps its corner to its own side is named, against the seam that keeps the slope', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/b/general');
  await expect(page.locator('.kb-hud-seam')).toBeVisible();
  await page.addStyleTag({ content: '.kb-glass-hud-tab { clip-path: polygon(0 var(--tab-h), max(0px, var(--tab-a)) var(--tab-h), var(--tab-b) 0, var(--tab-c) 0, min(100%, var(--tab-d)) var(--tab-h), 100% var(--tab-h), 100% 100%, 0 100%) !important; }' });
  const got = await corners(page);
  expect(got.seam.a, 'the tab\'s slope leaves the window at the left').toBeLessThan(0);
  expect(got.ground![1]![0], 'the clamped corner stands off the seam\'s').not.toBe(got.seam.a);
});
