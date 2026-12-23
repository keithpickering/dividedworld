/**
 * The HUD's "Next settle" time on the Main board's layout stands whole on one line, over Menu and short of Alerts (issue #2492). The time the
 * player's zone gives may have a two-digit day and hour ("Dec 30, 12:38 AM"), which is wider than the room over Menu at the title's size: it used
 * to wrap, and its second line ran under Menu. Held at the widest window drawn, the board's own width, and the narrowest one the layout takes
 * (1152px, where it is drawn at 0.8), at both text sizes that keep the layout (100% and 125%; from 150% it is the phone's, which has no clock) and
 * with the browser's own font size doubled, which the layout does not follow. The widest month is held too, since the months' names differ in width.
 */
import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

/** Seeds the demo as the app sets it on the window, before the boot reads it: the next settlement, and a settlement job that stopped days ago. */
async function seed(page: Page, late: boolean): Promise<void> {
  await page.addInitScript((stopped) => {
    let held: E2eWindow['__kbFake'] | undefined;
    Object.defineProperty(globalThis, '__kbFake', {
      configurable: true,
      get: () => held,
      set: (fake: E2eWindow['__kbFake']) => {
        held = fake;
        fake.seed.nextSettlementAt(new Date(2026, 11, 30, 0, 38).getTime());
        if (stopped) fake.seed.job('kayfabb-settle', { lastOkAt: new Date(Date.now() - 3 * 86_400_000).toISOString() });
      },
    });
  }, late);
}

async function textSize(page: Page, size: string): Promise<void> {
  await page.evaluate(async (s) => {
    document.documentElement.setAttribute('data-kb-text-size', s);
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, size);
}

/** Where the clock's words and the buttons beside it stand, in the window's px, for the time shown and for the same hour of every month, AM and PM. */
const read = (page: Page) => page.evaluate(() => {
  const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
  const time = document.querySelector<HTMLElement>('.kb-hud-clock-time')!;
  const shown = time.textContent!;
  const months = Array.from({ length: 12 }, (_, m) => new Date(2026, m, 28).toLocaleString('en-US', { month: 'short' }));
  const texts = [shown, ...months.flatMap((m) => ['AM', 'PM'].map((half) => `${m} 28, 12:38 ${half}`))];
  const words = document.createRange();
  const drawn = texts.map((text) => {
    time.textContent = text;
    words.selectNodeContents(time);
    const rects = [...words.getClientRects()];
    return { text, lines: new Set(rects.map((r) => Math.round(r.top))).size, right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(box('.kb-hud-clock').bottom, ...rects.map((r) => r.bottom)) };
  });
  time.textContent = shown;
  return { layout: document.documentElement.getAttribute('data-kb-layout'), shown, drawn, menuTop: box('.kb-hud-menu').top, alertsLeft: box('.kb-hud-alerts').left };
});

for (const late of [false, true]) {
  for (const [label, size, browser] of [['100% text', '100', 16], ['125% text', '125', 16], ["the browser's font size doubled", '100', 32]] as const) {
    test(`${label}${late ? ', with the late settlement note' : ''}: the longest next settle time is one line over Menu, short of Alerts`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: browser } });
      await seed(page, late);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/b/general');
      await expect(page.locator('.kb-hud-clock-time')).toHaveText('Dec 30, 12:38 AM');
      await expect(page.locator('.kb-hud-side > .kb-hidden-note')).toHaveCount(late ? 1 : 0);
      for (const width of [1920, 1440, 1280, 1152]) {
        await page.setViewportSize({ width, height: 900 });
        await textSize(page, size);
        const m = await read(page);
        expect(m.layout, `${width}px draws the Main board's layout`).toBe('main');
        for (const t of m.drawn) {
          expect.soft(t.lines, `${width}px: "${t.text}" is one line`).toBe(1);
          expect.soft(t.bottom, `${width}px: "${t.text}" ends above Menu`).toBeLessThanOrEqual(m.menuTop);
          expect.soft(t.right, `${width}px: "${t.text}" ends short of Alerts`).toBeLessThan(m.alertsLeft);
        }
      }
    });
  }
}
