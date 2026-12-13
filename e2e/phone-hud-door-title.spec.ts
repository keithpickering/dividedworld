/**
 * The phone's door title is set in the display face, whose glyphs reach 0.25em above the line box. At large text
 * that reach (13px at 200%) must not run into the sockets' row above it.
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR_PHONE = '/?fixture=boards&story=boards-00-front-door--front-door-phone';

for (const size of ['100', '150', '200']) {
  test(`DOOR_PHONE at text ${size}%: the title's glyph tops clear the sockets' row above`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(DOOR_PHONE);
    await expect(page.locator('.kb-hud')).toBeVisible();
    await page.evaluate((s) => document.documentElement.setAttribute('data-kb-text-size', s), size);
    const m = await page.evaluate(() => {
      const t = document.querySelector('.kb-hud-door-title') as HTMLElement;
      const sockets = Array.from(document.querySelectorAll('.kb-hud-socket')).map((e) => e.getBoundingClientRect().bottom);
      const em = parseFloat(getComputedStyle(t).fontSize);
      const glyphTop = t.getBoundingClientRect().top - 0.25 * em;
      return { glyphTop, socketsBottom: Math.max(...sockets), em };
    });
    expect(m.glyphTop, `the glyph tops (0.25em above the line box) are below the sockets (${JSON.stringify(m)})`).toBeGreaterThanOrEqual(m.socketsBottom);
  });
}
