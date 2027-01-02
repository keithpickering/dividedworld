import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * My log's Aura multiplier readout (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 3) stands between the page's head and the table, at the column's left edge and inside it, at
 * every width and size of text, with nothing past the page's edge.
 */
const WIDTHS = [390, 800, 1160, 1280, 1440, 1920];
const TEXT = ['100', '125', '150', '200'];

const rest = (page: Page) => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));

const boxes = (page: Page) => page.evaluate(() => {
  const box = (selector: string) => {
    const b = document.querySelector(selector)!.getBoundingClientRect();
    return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  };
  return { head: box('.kb-page-head'), readout: box('.kb-log-pays'), board: box('.kb-log-board'), across: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

for (const text of TEXT) {
  test(`the readout stands between the head and the table, inside the column, at ${text}% text`, async ({ page }) => {
    await page.goto('/?fixture=boards&story=boards-12-log--scarce');
    await settled(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate((size) => { document.documentElement.setAttribute('data-kb-text-size', size); }, text);
      await rest(page);
      const { head, readout, board, across } = await boxes(page);
      expect(readout.top, `${width}px: under the head`).toBeGreaterThanOrEqual(head.bottom);
      expect(board.top, `${width}px: the table is under it`).toBeGreaterThanOrEqual(readout.bottom);
      expect(readout.left, `${width}px: at the column's left edge`).toBeCloseTo(board.left, 0);
      expect(readout.right, `${width}px: inside the column`).toBeLessThanOrEqual(board.right + 0.5);
      expect(across, `${width}px: nothing past the page's edge`).toBe(0);
    }
  });
}
