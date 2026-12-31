/**
 * The reaction picker's layout as a pure module: how each quadrant of the 2x2 grid lays out its house kinds and card
 * kinds for the width its tiles share, the box of every tile in the whole grid, and which tile an arrow key moves to.
 * No DOM, no state; the picker draws what this says (docs/plans/2026-12-16-picker-stretch-design.md). Beside the side HUD
 * a quadrant is one row where its width has room (docs/plans/2026-12-30-landscape-phone-plan.md, Task 5).
 */
export const MIN_TILE = 44; // px: the narrowest a tile may be
export const TILE_GAP = 4; // px: between tiles (reactions.css, --kb-glass-space-2xs)

const EPS = 1e-9;
// The widths before the screen is measured (design section 3): the popover's quadrant is 222px; the sheet has 32px of side
// padding and an 8px gap between its two quadrants, and each quadrant spends 24px of its width on its own padding and border.
const POPOVER_QUADRANT_WIDTH = 222;
const SHEET_SIDE_PADDING = 32;
const SHEET_QUADRANT_GAP = 8;
const QUADRANT_CHROME = 24;
/* Beside the side HUD the quadrant spends 8px on each side of its tiles (reactions.css), and the sheet's padding and gap are as above. */
const SIDE_QUADRANT_CHROME = 16;

export interface QuadrantLayout {
  /** `columns`: card kinds stand in stacks beside the house block. `rows`: they stand in rows on the cross's side of it. */
  readonly mode: 'columns' | 'rows';
  /** How many tiles each row of the house block holds, top to bottom. */
  readonly house: readonly number[];
  /** `columns`: how many card kinds each stack holds, the stack beside the house block first. `rows`: how many each row holds, the row beside the house block first. */
  readonly cards: readonly number[];
}

/** Split `count` items into runs of at most `size`, the last run what remains. */
function runs(count: number, size: number): number[] {
  const out: number[] = [];
  for (let left = count; left > 0; left -= size) out.push(Math.min(size, left));
  return out;
}

/**
 * `houseKinds` and `cardKinds` count the kinds on offer; `width` is the px the quadrant's tiles share. With `across`, the narrowest a
 * tile may be for that, all the kinds stand in one row where they fit at it: the house block one run, each card kind a stack of 1.
 */
export function layQuadrant(houseKinds: number, cardKinds: number, width: number, across?: number): QuadrantLayout {
  // With no house kinds the card kinds are laid as the house.
  const house = houseKinds === 0 ? cardKinds : houseKinds;
  const cards = houseKinds === 0 ? 0 : cardKinds;
  const all = house + cards;
  if (across !== undefined && all >= 1 && (width - TILE_GAP * (all - 1)) / all >= across) return { mode: 'columns', house: [house], cards: runs(cards, 1) };
  const houseRows = runs(house, 2);
  if (cards === 0) return { mode: 'columns', house: houseRows, cards: [] };
  const stacks = runs(cards, houseRows.length);
  const n = (house === 1 ? 1 : 2) + stacks.length;
  if ((width - TILE_GAP * (n - 1)) / n >= MIN_TILE) return { mode: 'columns', house: houseRows, cards: stacks };
  const fit = Math.floor((width + TILE_GAP) / (MIN_TILE + TILE_GAP));
  const k = Number.isFinite(fit) ? Math.max(1, fit) : 1; // a width that is not a number is one kind a row
  return { mode: 'rows', house: houseRows, cards: runs(cards, k) };
}

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** A band of `count` equal tiles across [x, x + w), at height `y` with height `h`. */
function band(out: Box[], count: number, x: number, y: number, w: number, h: number): void {
  for (let i = 0; i < count; i++) out.push({ x: x + (w * i) / count, y, w: w / count, h });
}

function quadrantBoxes(layout: QuadrantLayout, ox: number, oy: number, outerRight: boolean, cardsAbove: boolean): Box[] {
  const out: Box[] = [];
  const { house, cards } = layout;
  if (layout.mode === 'columns') {
    /* The house block is as many columns as its widest row. */
    const hc = Math.max(1, ...house);
    const n = hc + cards.length;
    const colW = 1 / n;
    const houseX = outerRight ? ox + 1 - hc * colW : ox;
    house.forEach((count, r) => band(out, count, houseX, oy + r / house.length, hc * colW, 1 / house.length));
    cards.forEach((count, s) => {
      const x = outerRight ? houseX - (s + 1) * colW : houseX + (hc + s) * colW;
      // a stack's kinds share its height equally
      for (let i = 0; i < count; i++) out.push({ x, y: oy + i / count, w: colW, h: 1 / count });
    });
    return out;
  }
  const bands = house.length + cards.length;
  const h = 1 / bands;
  // Top to bottom, the bands stand: house then card rows (Heat, Hype), or card rows farthest first then house (Groan, Calm).
  const houseTop = cardsAbove ? cards.length : 0;
  house.forEach((count, r) => band(out, count, ox, oy + (houseTop + r) * h, 1, h));
  cards.forEach((count, r) => {
    const slot = cardsAbove ? cards.length - 1 - r : house.length + r;
    band(out, count, ox, oy + slot * h, 1, h);
  });
  return out;
}

/**
 * Each tile's box in the whole grid, where a quadrant is a unit square: Heat at (0,0), Hype at (1,0), Groan at (0,1),
 * Calm at (1,1). One array for each quadrant, in that order; within it the house kinds in order, then the card kinds.
 */
export function boxes(layouts: readonly [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout]): readonly (readonly Box[])[] {
  return [
    quadrantBoxes(layouts[0], 0, 0, false, false),
    quadrantBoxes(layouts[1], 1, 0, true, false),
    quadrantBoxes(layouts[2], 0, 1, false, true),
    quadrantBoxes(layouts[3], 1, 1, true, true),
  ];
}

/** The index, in the flattened boxes, of the tile a key moves to from `at`, or null when it moves nowhere. */
export function step(all: readonly Box[], at: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): number | null {
  const from = all[at];
  if (!from) return null;
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  // Reduce each key to one frame: `lo`/`hi` along the direction of travel, `a0`/`a1` across it.
  const frame = (b: Box) => {
    const pos = horizontal ? b.x : b.y;
    const len = horizontal ? b.w : b.h;
    const apos = horizontal ? b.y : b.x;
    const alen = horizontal ? b.h : b.w;
    return key === 'ArrowLeft' || key === 'ArrowUp'
      ? { lo: -(pos + len), hi: -pos, a0: apos, a1: apos + alen }
      : { lo: pos, hi: pos + len, a0: apos, a1: apos + alen };
  };
  const f = frame(from);
  let best: { i: number; gap: number; off: number } | null = null;
  for (let i = 0; i < all.length; i++) {
    if (i === at) continue;
    const g = frame(all[i]!);
    if (g.lo < f.hi - EPS) continue;
    if (Math.min(f.a1, g.a1) - Math.max(f.a0, g.a0) <= EPS) continue;
    const gap = g.lo - f.hi;
    const off = Math.abs((g.a0 + g.a1) / 2 - (f.a0 + f.a1) / 2);
    // nearer gap wins; gaps within the tolerance tie, and then the nearer center; the first seen (lower index) keeps a tie
    const d = best === null ? -Infinity : gap - best.gap;
    if (d < -EPS || (d <= EPS && off < best!.off - EPS)) best = { i, gap, off };
  }
  return best === null ? null : best.i;
}

/** The width a quadrant's tiles share before the screen has been measured. `side` is the sheet beside the side HUD, and its `width` the room's: the window's less the rail's. */
export function quadrantWidth(place: 'popover' | 'sheet' | 'side', width: number): number {
  if (place === 'popover') return POPOVER_QUADRANT_WIDTH;
  return Math.floor((width - SHEET_SIDE_PADDING - SHEET_QUADRANT_GAP) / 2) - (place === 'side' ? SIDE_QUADRANT_CHROME : QUADRANT_CHROME);
}
