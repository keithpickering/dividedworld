/**
 * The banner toy's level (docs/plans/2026-12-07-fan-site-banner-design.md, section 5; the plan's Task 2): a grid of 16px tiles across
 * the banner, four rows high, laid from the banner's right edge so it sits on the ground strip's own columns. Its left part is drawn
 * from hand-made segments with a seeded source of chance; its right end is the still scene's (art.ts, TAIL), so the banner looks as it
 * did until the mushroom is pressed, and the mushroom starts where the still scene draws it.
 *
 * Pure: no DOM, no clock.
 */
import { TAIL, TAIL_COLS, TAIL_MUSHROOM_X } from './art.ts';
import { BODY_SCALE, BODY_W, FLOAT_ROW, ROWS, TILE } from './numbers.ts';

export type Tile = 'ground' | 'block' | 'question' | 'empty';
export interface Level {
  /** Whole tiles across. */
  readonly cols: number;
  /** The part tile at the left, in px: the grid starts this far in. */
  readonly offset: number;
  /** `tiles[row][col]`, row 0 the ground, column 0 the leftmost whole tile. */
  readonly tiles: readonly (readonly Tile[])[];
  /** Where the mushroom's box starts: its left edge, in tiles from column 0, standing on the ground. */
  readonly start: { readonly x: number };
}

/** Whether a tile stops the mushroom. Outside the grid across is the banner's edge, which is a wall; below it is the pit. */
export function solid(l: Level, col: number, row: number): boolean {
  if (col < 0 || col >= l.cols) return row >= 0;
  const t = l.tiles[row]?.[col];
  return t !== undefined && t !== 'empty';
}

/** A whole number from lo to hi, both included. */
const pick = (random: () => number, lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));

type Kind = 'pit' | 'step' | 'column' | 'float';
/** How many columns of flat ground each kind of segment keeps on either side of itself, so no two crowd the mushroom. */
const MARGIN: Record<Kind, number> = { pit: 2, step: 2, column: 2, float: 3 };

export function makeLevel(width: number, random: () => number): Level {
  const cols = Math.max(TAIL_COLS, Math.floor(width / TILE));
  const tiles: Tile[][] = Array.from({ length: ROWS }, (_, r) => Array<Tile>(cols).fill(r === 0 ? 'ground' : 'empty'));

  /* The tail: the still scene's blocks on solid ground, counted from the right edge. */
  for (const b of TAIL) tiles[b.row]![cols - 1 - b.col] = b.kind === 'gold' ? 'question' : 'block';

  /*
   * The left part, from column 0 up to three columns short of the tail. It opens with two to six columns of ground and a pit, then lays a
   * segment where one fits, each with its margin of flat ground on both sides, and flat ground between them at random.
   */
  const end = cols - TAIL_COLS - 3;
  let c = 2;
  let last: Kind | null = null;
  while (c < end) {
    /* The first segment is always a pit, so every level that has room for one has one; the rest are drawn at random. */
    if (last && random() < 0.3) { c += pick(random, 1, 3); continue; }
    const kinds: Kind[] = ['pit', 'pit', 'step', 'column', 'float'];
    const kind: Kind = last ? kinds[Math.floor(random() * kinds.length)]! : 'pit';
    if (!last) c += pick(random, 0, 4);
    const size = kind === 'pit' ? pick(random, 2, 3) : kind === 'step' ? pick(random, 2, 4) : kind === 'column' ? 1 : pick(random, 3, 5);
    const from = c + (last ? Math.max(0, MARGIN[kind] - 1) : 0);
    if (from + size + MARGIN[kind] > end) break;
    for (let k = from; k < from + size; k++) {
      if (kind === 'pit') tiles[0]![k] = 'empty';
      else if (kind === 'step') tiles[1]![k] = 'block';
      else if (kind === 'column') { tiles[1]![k] = 'block'; tiles[2]![k] = 'block'; }
      else tiles[FLOAT_ROW]![k] = 'block';
    }
    if (kind === 'float') tiles[FLOAT_ROW]![from + pick(random, 0, size - 1)] = 'question';
    last = kind;
    c = from + size + MARGIN[kind];
  }

  /* The mushroom's box under its drawing: the still scene draws it TAIL_MUSHROOM_X px into the tail, its box centered under it. */
  const drawLeft = cols * TILE - TAIL_COLS * TILE + TAIL_MUSHROOM_X;
  const x = (drawLeft + (24 * BODY_SCALE - BODY_W * TILE) / 2) / TILE;
  return { cols, offset: width - cols * TILE, tiles, start: { x } };
}
