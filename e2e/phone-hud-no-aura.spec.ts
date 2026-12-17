/**
 * With no aura to stand a tab on, the phone's HUD draws as a plain band (the owner's decision on #1669). The aura has no width while the player's characters
 * load, and for as long as they fail to load ("Your characters couldn't be loaded"), so the tab has no points. The controls then take the top row, with no
 * empty row above them; the seam runs flat along the glass's own top edge, not down over uncut glass; and the ground and the bar are not cut to a tab. The
 * failed state's words and its way out ("Try again") stay on the glass, in plain words.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const STATES = [
  ['loading', '/?fixture=boards&story=boards-00-hud-past-the-cap--loading-phone'],
  ['failed', '/?fixture=boards&story=boards-00-hud-past-the-cap--failed-phone'],
] as const;

/** One layout unit: Chrome snaps layout boxes to 1/64 px. */
const SNAP = 1 / 64;

const read = (page: Page) => page.evaluate(() => {
  const hud = document.querySelector('.kb-hud') as HTMLElement;
  const bar = document.querySelector('.kb-hud-bar') as HTMLElement;
  const ground = document.querySelector('.kb-glass-hud-tab') as HTMLElement;
  const svg = document.querySelector('.kb-hud-seam') as SVGElement;
  const points = svg.querySelector('polyline')!.getAttribute('points')!.trim().split(/\s+/u).map((p) => p.split(',').map(Number) as [number, number]);
  const top = (e: Element) => e.getBoundingClientRect().top;
  const cs = getComputedStyle(bar);
  const controls = ['.kb-hud-menu', '.kb-hud-hand', '.kb-hud-alerts'].map((s) => document.querySelector(s)!.getBoundingClientRect());
  const controlsBottom = Math.max(...controls.map((r) => r.bottom));
  const failed = document.querySelector('.kb-hud-failed');
  const failedBox = failed?.getBoundingClientRect() ?? null;
  const tryAgain = failed?.querySelector('button')?.getBoundingClientRect() ?? null;
  const hudBox = hud.getBoundingClientRect();
  return {
    seamYs: [...new Set(points.map((p) => p[1]))],
    /* Where the seam's line stands on the window, against where the glass's top is (the ground's own top edge). */
    seamAt: top(svg) + points[0]![1],
    groundTop: top(ground),
    groundClip: getComputedStyle(ground).clipPath,
    barClip: cs.clipPath,
    rows: cs.gridTemplateRows.split(' ').map(parseFloat),
    padTop: parseFloat(cs.paddingTop),
    barTop: top(bar),
    controlsBottom,
    controlsTop: Math.min(...controls.map((r) => r.top)),
    tab: hud.style.getPropertyValue('--tab-a'),
    words: failed?.textContent ?? null,
    failedBox, tryAgain,
    hudBox: { left: hudBox.left, right: hudBox.right, top: hudBox.top, bottom: hudBox.bottom },
  };
});

for (const [width, size] of [[390, '100'], [320, '100'], [390, '200']] as const) {
  for (const [state, url] of STATES) {
    test(`phone, ${width} wide, text ${size}%, ${state}: no aura, so the HUD is a plain band`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url);
      if (size !== '100') await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
      await expect(page.locator('.kb-hud-menu')).toBeVisible();
      if (state === 'failed') await expect(page.locator('.kb-hud-failed')).toBeVisible();
      else await expect(page.locator('.kb-hud-failed, .kb-hud-make, .kb-hud-avatar')).toHaveCount(0);
      /* Give the HUD's measuring effect its time: a tab, if one were drawn, would be set by now. */
      await page.waitForTimeout(300);
      const got = await read(page);
      expect.soft(got.tab, 'no tab points are set').toBe('');
      /* The aura has no width, so it must not hold a row open: the controls' row is the bar's first. */
      /* At a larger text size the controls take two rows of their own (frame.css), the bell, Menu and Hand under the picker's row; with no picker here, still never an empty one first. */
      expect.soft(got.rows.every((r) => r > 0), `no row of the bar is empty (${got.rows.join(', ')})`).toBe(true);
      expect.soft(got.controlsTop - got.barTop, 'the controls stand at the band\'s top padding, with no row above them').toBeLessThanOrEqual(got.padTop + SNAP + 1);
      expect.soft(got.seamYs, 'the seam is flat').toHaveLength(1);
      expect.soft(Math.abs(got.seamAt - got.groundTop), `the seam's line is on the glass's top edge (seam ${got.seamAt}, glass ${got.groundTop})`).toBeLessThanOrEqual(1);
      expect.soft(got.groundClip, 'the ground is not cut to a tab').toBe('none');
      expect.soft(got.barClip, 'the bar is not cut to a tab').toBe('none');
      if (state === 'failed') {
        expect.soft(got.words).toContain("Your characters couldn't be loaded.");
        for (const box of [got.failedBox!, got.tryAgain!]) {
          expect(box.top, 'inside the HUD at the top').toBeGreaterThanOrEqual(got.hudBox.top - 1);
          expect(box.bottom, 'inside the HUD at the foot').toBeLessThanOrEqual(got.hudBox.bottom + 1);
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.right).toBeLessThanOrEqual(width);
        }
        expect.soft(got.failedBox!.top, 'the words stand under the controls, not over them').toBeGreaterThanOrEqual(got.controlsBottom - 1);
        await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
      }
    });
  }
}
