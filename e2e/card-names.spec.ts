import { expect, test, type Page } from '@playwright/test';
import { loadFaces } from './fonts.ts';
import { screenAtRest } from './settled.ts';

/**
 * A card's name is drawn whole, on its plate (#2252): the display face's capitals stand taller than the name's 0.95 line and its Q hangs under it, and
 * the name's box clips what leaves it (its ellipsis needs that), so the box has to reach past the line to show them. Read in the browser on every card
 * of the instance at every size, and at each fixed width a face is drawn at (e2e/card-names.board.stories.tsx), from where each line's capitals are drawn: its
 * baseline, and the glyphs' own bounds in the face, measured at 1000px since a canvas rounds them to a whole pixel.
 */
interface Name {
  readonly id: string;
  readonly width: number;
  readonly lines: number;
  /** How far the capitals reach past the name's own clipping box, above and below, in px; negative is inside it. */
  readonly clipped: readonly [above: number, below: number];
  /** How far they reach past the plate. */
  readonly past: readonly [above: number, below: number];
  /** Where the first line starts, from the plate's left and top, in px: its baseline's left end. */
  readonly starts: readonly [across: number, down: number];
}

/**
 * The faces whose plate is shorter than two lines of the name's 7px floor (#2257): how far past its plate a name may stand there, in px, which is
 * where it stood when that issue was filed. At every other width a name stays on its plate.
 */
const PAST_PLATE: Readonly<Record<number, number>> = { 28: 3.1, 34: 2.3, 48: 0.4 };

const names = (page: Page) => page.locator('[data-drawn]').evaluateAll((cards): Name[] => {
  const ctx = document.createElement('canvas').getContext('2d')!;
  return cards.map((card) => {
    const plate = card.querySelector('.kb-postcard-plate')!.getBoundingClientRect();
    const name = card.querySelector<HTMLElement>('.kb-postcard-name')!;
    const style = getComputedStyle(name);
    const box = name.getBoundingClientRect();
    ctx.font = `1000px ${style.fontFamily}`;
    const scale = parseFloat(style.fontSize) / 1000;
    const wrapped = [...name.querySelectorAll<HTMLElement>('.kb-postcard-name-line')];
    const ink = (wrapped.length > 0 ? wrapped : [name]).map((line) => {
      const said = ctx.measureText(line.textContent!.trim().toUpperCase());
      /* An empty inline block sits on the baseline of the line it starts. */
      const probe = document.createElement('span');
      probe.style.cssText = 'display: inline-block; width: 0; height: 0';
      line.prepend(probe);
      const { left, bottom: baseline } = probe.getBoundingClientRect();
      probe.remove();
      return { left, baseline, top: baseline - said.actualBoundingBoxAscent * scale, bottom: baseline + said.actualBoundingBoxDescent * scale };
    });
    const first = ink[0]!, last = ink[ink.length - 1]!;
    return {
      id: card.getAttribute('aria-label')!,
      width: Number(card.getAttribute('data-drawn')!.split(' ')[1]),
      lines: ink.length,
      clipped: [box.top - first.top, last.bottom - box.bottom] as const,
      past: [plate.top - first.top, last.bottom - plate.bottom] as const,
      starts: [first.left - plate.left, first.baseline - plate.top] as const,
    };
  });
});

for (const [board, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`on the ${board} board`, () => {
    test.use({ bypassCSP: true, viewport, reducedMotion: 'reduce' });

    test.beforeEach(async ({ page }) => {
      await page.goto('/?fixture=boards&story=e2e-card-names--every');
      await expect(page.locator('[data-drawn]').first()).toBeVisible({ timeout: 15_000 });
      await loadFaces(page);
      await screenAtRest(page);
    });

    test('every card\'s name shows whole, on its plate, at every size', async ({ page }) => {
      const all = await names(page);
      for (const size of ['slot, 86px', 'phone, 104px']) expect(all.filter((n) => n.lines === 2 && n.id.endsWith(size)).length, `names on two lines at the ${size}`).toBeGreaterThan(0);
      const faults = all.flatMap((n) => [
        ...(Math.max(...n.clipped) > 0 ? [`${n.id}: clipped by ${Math.max(...n.clipped).toFixed(2)}px`] : []),
        ...(Math.max(...n.past) > (PAST_PLATE[n.width] ?? 0) ? [`${n.id}: past its plate by ${Math.max(...n.past).toFixed(2)}px`] : []),
      ]);
      expect(faults).toEqual([]);
    });

    test('a name on two lines sits in the middle of its plate at the slot and the phone', async ({ page }) => {
      const two = (await names(page)).filter((n) => n.lines === 2 && (n.width === 86 || n.width === 104));
      expect(two.length).toBeGreaterThan(0);
      for (const n of two) expect(Math.abs(n.past[0] - n.past[1]), `${n.id}: the room above and below`).toBeLessThan(1);
    });

    test('the room past the line moves no name: a name on one line stands where it would without it', async ({ page }) => {
      const drawn = (await names(page)).filter((n) => n.lines === 1);
      expect(drawn.length).toBeGreaterThan(0);
      await page.addStyleTag({ content: '.kb-postcard .kb-postcard-name { padding-block: 0 !important; margin-block: 0 !important; }' });
      const bare = (await names(page)).filter((n) => n.lines === 1);
      const starts = (all: Name[]) => all.map((n) => `${n.id}: ${n.starts.map((px) => px.toFixed(2)).join(', ')}`);
      expect(starts(drawn)).toEqual(starts(bare));
    });
  });
}
