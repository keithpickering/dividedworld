import { expect, test, type Page } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * My log's lead stands where it stands and is as wide as it is without the Aura multiplier's readout (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 3), at every width and size
 * of text: the readout is beside it where both fit and under it where they do not, and never on it or past the page's edge.
 */
const WIDTHS = [390, 800, 1160, 1280, 1360, 1440, 1560, 1920];
/** Columns narrower than the main layout gives the log today, set on the log itself: the readout's room is the column's and not the page's, and the lead was once narrowed between 1064px and 1213px. */
const COLUMNS = [900, 1064, 1100, 1200, 1250];
const TEXT = ['100', '125', '150', '200'];

const boxes = (page: Page) => page.evaluate(() => {
  const box = (selector: string) => {
    const b = document.querySelector(selector)?.getBoundingClientRect();
    return b === undefined ? null : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
  };
  return { lead: box('.kb-log-lead')!, readout: box('.kb-log-pays'), across: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

const rest = (page: Page) => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));

async function at(page: Page, story: string, text: string) {
  await page.goto(`/?fixture=boards&story=${story}`);
  await settled(page);
  const read: Awaited<ReturnType<typeof boxes>>[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((size) => { document.documentElement.setAttribute('data-kb-text-size', size); }, text);
    await rest(page);
    read.push(await boxes(page));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const width of COLUMNS) {
    await page.evaluate((w) => { document.querySelector<HTMLElement>('.kb-log')!.style.width = `${w}px`; }, width);
    await rest(page);
    read.push(await boxes(page));
  }
  return read;
}

for (const text of TEXT) {
  test(`the lead keeps its place and its width beside the readout, at ${text}% text`, async ({ page }) => {
    const without = await at(page, 'boards-12-log--open', text);
    const withIt = await at(page, 'boards-12-log--scarce', text);
    for (const [i, where] of [...WIDTHS.map((w) => `${w}px`), ...COLUMNS.map((w) => `a ${w}px column`)].entries()) {
      const { lead, readout, across } = withIt[i]!;
      expect(without[i]!.readout, `${where}: no readout without a multiplier`).toBeNull();
      expect(lead, `${where}: the lead`).toEqual(without[i]!.lead);
      const beside = readout!.left >= lead.right && readout!.top === lead.top;
      const under = readout!.top >= lead.bottom && readout!.left === lead.left;
      expect(beside || under, `${where}: the readout is beside the lead or under it: ${JSON.stringify({ lead, readout })}`).toBe(true);
      expect(across, `${where}: nothing past the page's edge`).toBe(0);
      if (text === '100' && i < WIDTHS.length) expect(beside, `${where}: beside it on the main layout`).toBe(WIDTHS[i]! >= 1160);
    }
  });
}
