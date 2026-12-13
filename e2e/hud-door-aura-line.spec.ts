/**
 * On the desk's front door, the line under the empty aura's sockets ("Earn reactions to fill your Aura...") stands level
 * with the note under the buttons ("No invite? Ask someone who plays."): the two read as one row across the door, as they
 * did while the aura carried its "AURA" label. The label is gone, and the line must not drift up with it, nor must anything
 * stand in its place for a reader to find. Measured at the desk's own widths (the same three as phone-hud-door-clear.spec.ts),
 * on the bottom of each line's first line box (Range.getClientRects), which is the same distance from the baseline in both
 * since both are set in the label role. On main (with the label) the aura's line stood 3px
 * (design px) lower than the note at 1440, and 2.4px and 2.0px at 1280 and 1152 as drawn: the two lines have different line
 * heights, so their text sits a little apart in boxes that start level. That offset is what "level" means here, and the test holds
 * it to within 1px of 3 design px, which absorbs the rounding of boxes laid out at a fractional zoom.
 */
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';

for (const width of [1440, 1280, 1152]) {
  test(`DOOR at ${width}: the aura's line and the "No invite?" note are level, and no "AURA" label is there`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(DOOR);
    await expect(page.locator('.kb-hud')).toBeVisible();
    const m = await page.evaluate(() => {
      const firstLineBottom = (el: Element) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
        const top = Math.min(...rects.map((r) => r.top));
        return Math.max(...rects.filter((r) => r.top === top).map((r) => r.bottom));
      };
      const line = document.querySelector('.kb-hud-aura-line') as HTMLElement;
      const note = document.querySelector('.kb-hud-door-note') as HTMLElement;
      const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb-board-scale')) || 1;
      return {
        layout: document.documentElement.getAttribute('data-kb-layout'),
        scale,
        line: firstLineBottom(line),
        note: firstLineBottom(note),
        lineText: line.textContent,
        noteText: note.textContent,
        aura: (document.querySelector('.kb-hud-aura--empty') as HTMLElement).innerText,
      };
    });
    console.log(`MEASURE ${width} ${JSON.stringify(m)} delta=${(m.line - m.note).toFixed(3)}`);
    expect(m.layout, 'the desk layout is drawn').toBe('main');
    expect(m.lineText).toContain('Earn reactions');
    expect(m.noteText).toContain('No invite?');
    expect(m.aura.toLowerCase(), 'the label stays removed').not.toMatch(/^\s*aura\s*$/m);
    expect(Math.abs(m.line - m.note - 3 * m.scale), `the two lines are level, the aura's 3 design px lower as on main (${JSON.stringify(m)})`).toBeLessThanOrEqual(1);
  });
}
