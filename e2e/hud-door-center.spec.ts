/**
 * The desk's front door (issue #3072): the empty orbs and the line under them stand in the middle of the HUD's raised tab, and
 * where registration is open, so that no note stands under Sign in and Register, the two buttons stand level with the middle of
 * the character plate. With a note under them (by invite) the buttons keep their higher place, which e2e/hud-door-aura-line.spec.ts
 * holds by the note. Read at the desk's own widths: 1440, a scaled desk, the narrowest one, and one wider than the bar.
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';
const OPEN = '/?fixture=boards&story=boards-00-front-door--front-door-open';

for (const width of [1920, 1440, 1280, 1152]) {
  test(`DOOR at ${width}: the empty orbs and their line are centered in the tab`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(DOOR);
    await expect(page.locator('.kb-hud-aura-line')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'main');
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => {
      const middle = (rects: DOMRect[]) => (Math.min(...rects.map((r) => r.left)) + Math.max(...rects.map((r) => r.right))) / 2;
      const words = document.createRange();
      words.selectNodeContents(document.querySelector('.kb-hud-aura-line')!);
      /* The tab's flat top, from the points the bar is cut along (the third and the fourth), in the bar's own px. */
      const bar = document.querySelector('.kb-hud-bar') as HTMLElement;
      const points = getComputedStyle(bar).clipPath.replace(/^polygon\(|\)$/g, '').split(',').map((p) => parseFloat(p));
      const box = bar.getBoundingClientRect();
      const tab = box.left + ((points[2]! + points[3]!) / 2) * (box.width / bar.offsetWidth);
      return { tab, orbs: middle([...document.querySelectorAll('.kb-hud-socket')].map((e) => e.getBoundingClientRect())), line: middle([...words.getClientRects()]) };
    });
    expect(Math.abs(m.orbs - m.tab), `the orbs' middle is the tab's (${JSON.stringify(m)})`).toBeLessThanOrEqual(1);
    expect(Math.abs(m.line - m.tab), `the line's middle is the tab's (${JSON.stringify(m)})`).toBeLessThanOrEqual(1);
  });

  test(`DOOR at ${width}, registration open: Sign in and Register stand level with the character plate's middle`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(OPEN);
    await expect(page.locator('.kb-hud-door-join')).toHaveText('Register');
    await expect(page.locator('html')).toHaveAttribute('data-kb-layout', 'main');
    await expect(page.locator('.kb-hud-door-note')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => {
      const middle = (s: string) => { const r = document.querySelector(s)!.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
      return { plate: middle('.kb-hud-plate--door'), signIn: middle('.kb-hud-door-in'), register: middle('.kb-hud-door-join') };
    });
    expect(Math.abs(m.signIn - m.plate), `Sign in's middle is the plate's (${JSON.stringify(m)})`).toBeLessThanOrEqual(1.5);
    expect(Math.abs(m.register - m.plate), `Register's middle is the plate's (${JSON.stringify(m)})`).toBeLessThanOrEqual(1.5);
  });
}
