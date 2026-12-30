/**
 * The jigsaw of Cut to Pieces with no screen (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 1): the grid, the deal, each piece's cuts and outline,
 * what a drop does, and what a reader keeps. Pure: the only chance is the one `deal` is handed, and everything after it comes of the seed.
 */
import { SIZES } from '../../cards/cut-to-pieces.ts';
import { seeded } from '../seeded.ts';

/** How many pieces a post may be cut into: the card's own list. */
export const PIECES = SIZES;
export type Count = (typeof PIECES)[number];
export const TALLEST = 560;      // px: the most of a post that is cut
export const SHORTEST = 240;     // px: the least the picture stands
export const LEAST_SIDE = 44;    // px: a finger's piece
export const SNAP = 0.22;        // of a piece's shorter side: how near its place a piece clicks in
export const GLIMPSE_MS = 800, SLICE_MS = 800, BURST_MS = 800;

export interface Size { readonly w: number; readonly h: number }
export interface Grid { readonly cols: number; readonly rows: number }
export interface Kept extends Grid {
  readonly seed: number;
  /** By piece (row times cols, plus column): its cell's top left as shares of the picture's width and height, or null once in place. */
  readonly at: readonly (readonly [number, number] | null)[];
}
export type Kind = 'corner' | 'edge' | 'inner';
/** A side: 0 flat, 1 a tab, -1 a hole; `off` is how far its middle is nudged along the side, as a share of the side. */
export interface Side { readonly cut: -1 | 0 | 1; readonly off: number }
export interface Sides { readonly top: Side; readonly right: Side; readonly bottom: Side; readonly left: Side }

const TAB = 0.24;    // of a cell's shorter side: the unit the bench's tab is drawn in
/* How high the neck's two control points and the bulb's two stand, in tabs. */
const NECK = 0.45, BULB = 1.2;
const STROKE = 4;    // px: the widest stroke an outline is drawn with (cut-to-pieces.css)
const HOLD = 0.7;    // of a cell's width and of its height: the least a drop leaves in the picture
const ASPECT = 1.15; // a cell's width over its height, at its best
const NUDGE = 0.1;   // of a side: the most its middle is nudged either way

/** Every grid of at least 2 by 2 that makes the count. */
function gridsOf(count: number): Grid[] {
  const grids: Grid[] = [];
  for (let cols = 2; cols * 2 <= count; cols++) if (count % cols === 0) grids.push({ cols, rows: count / cols });
  return grids;
}
const shorterSide = (picture: Size, grid: Grid) => Math.min(picture.w / grid.cols, picture.h / grid.rows);
const roomy = (picture: Size, grid: Grid) => shorterSide(picture, grid) >= LEAST_SIDE;
/** A piece's column and row, which are also where it belongs. */
const cellOf = (grid: Grid, piece: number): readonly [number, number] => [piece % grid.cols, Math.floor(piece / grid.cols)];

export function pictureTall(post: Size, count: Count): number {
  const held = Math.min(TALLEST, Math.max(SHORTEST, post.h));
  if (gridsOf(count).some((grid) => roomy({ w: post.w, h: held }, grid))) return held;
  /* A grid narrow enough for the post asks a finger's height of each of its rows. */
  const needs = gridsOf(count).filter((grid) => post.w / grid.cols >= LEAST_SIDE).map((grid) => grid.rows * LEAST_SIDE);
  return Math.min(TALLEST, ...needs);
}

export function gridFor(picture: Size, count: Count): Grid {
  const grids = gridsOf(count);
  const fit = grids.filter((grid) => roomy(picture, grid));
  const off = (grid: Grid) => Math.abs(Math.log(picture.w / grid.cols / (picture.h / grid.rows) / ASPECT));
  if (fit.length > 0) return fit.reduce((best, grid) => (off(grid) < off(best) ? grid : best));
  return grids.reduce((best, grid) => (shorterSide(picture, grid) > shorterSide(picture, best) ? grid : best));
}

export function deal(picture: Size, count: Count, random: () => number): Kept {
  const grid = gridFor(picture, count);
  const seed = Math.floor(random() * 2 ** 32);
  /* Two clicks, in cells across: under one cell, so every column has room on one side of it or the other, and nothing is drawn twice. */
  const clear = (2 * SNAP * shorterSide(picture, grid)) / (picture.w / grid.cols);
  const at = Array.from({ length: count }, (_, piece): [number, number] => {
    const [col] = cellOf(grid, piece);
    const left = Math.max(0, col - clear);
    const right = Math.max(0, grid.cols - 1 - col - clear);
    const drawn = random() * (left + right);
    /* A draw under 1 stays under the whole span, so the last column, with no room on the right, never takes the second branch. */
    const x = drawn < left ? drawn : col + clear + (drawn - left);
    return [x / grid.cols, (random() * (grid.rows - 1)) / grid.rows];
  });
  return { ...grid, seed, at };
}

export function parseKept(raw: unknown, count: Count): Kept | null {
  const { seed, cols, rows, at } = (raw ?? {}) as Record<string, unknown>;
  const grid = gridsOf(count).find((g) => g.cols === cols && g.rows === rows);
  if (!grid || !Number.isSafeInteger(seed) || !Array.isArray(at) || at.length !== count) return null;
  const inRange = (n: unknown): n is number => typeof n === 'number' && n >= -1 && n <= 1;
  const places: ([number, number] | null)[] = [];
  /* By index, not by `every`, which would pass over a hole. */
  for (let i = 0; i < count; i++) {
    const entry: unknown = at[i];
    if (entry === null) {
      places.push(null);
      continue;
    }
    if (!Array.isArray(entry) || entry.length !== 2) return null;
    const [x, y]: unknown[] = entry;
    if (!inRange(x) || !inRange(y)) return null;
    places.push([x, y]);
  }
  return { ...grid, seed: seed as number, at: places };
}

export function kindOf(grid: Grid, piece: number): Kind {
  const [col, row] = cellOf(grid, piece);
  const borders = Number(col === 0 || col === grid.cols - 1) + Number(row === 0 || row === grid.rows - 1);
  return borders === 2 ? 'corner' : borders === 1 ? 'edge' : 'inner';
}

const FLAT: Side = { cut: 0, off: 0 };
/** The same side seen from the piece across it: a tab is a hole there. `off` runs the same way for both. */
const facing = ({ cut, off }: Side): Side => ({ cut: cut === 1 ? -1 : 1, off });

export function sidesOf(kept: Kept, piece: number): Sides {
  const [col, row] = cellOf(kept, piece);
  /* A cut is named by the piece above or left of it, so both pieces that meet there draw the same one. */
  const cutAt = (way: 'right' | 'below', first: number): Side => {
    const random = seeded(`jigsaw:${kept.seed}:${kept.cols}x${kept.rows}:${way}:${first}`);
    return { cut: random() < 0.5 ? 1 : -1, off: (random() * 2 - 1) * NUDGE };
  };
  return {
    top: row === 0 ? FLAT : facing(cutAt('below', piece - kept.cols)),
    right: col === kept.cols - 1 ? FLAT : cutAt('right', piece),
    bottom: row === kept.rows - 1 ? FLAT : cutAt('below', piece),
    left: col === 0 ? FLAT : facing(cutAt('right', piece - 1)),
  };
}

const RANK: Record<Kind, number> = { corner: 0, edge: 1, inner: 2 };

export function heapOf(kept: Kept): readonly number[] {
  /* Each piece's key is its own, so a piece placed leaves the others in their order. */
  const key = (piece: number) => RANK[kindOf(kept, piece)] + seeded(`jigsaw:${kept.seed}:heap:${piece}`)();
  return kept.at.flatMap((at, piece) => (at ? [{ piece, key: key(piece) }] : [])).sort((a, b) => a.key - b.key).map((p) => p.piece);
}

/** `kept` with one piece's place changed: lying at `to`, or in place (null). */
export const putAt = (kept: Kept, piece: number, to: readonly [number, number] | null): Kept => ({ ...kept, at: kept.at.map((was, i) => (i === piece ? to : was)) });

/** A place held so that at least `HOLD` of a cell stays in the picture on every side. */
export function heldIn(grid: Grid, at: readonly [number, number]): [number, number] {
  /* `+ 0` makes a -0 a 0, which is what JSON would give back. */
  const held = (share: number, cells: number) => Math.min(1 - HOLD / cells, Math.max((HOLD - 1) / cells, share)) + 0;
  return [held(at[0], grid.cols), held(at[1], grid.rows)];
}

export function drop(kept: Kept, piece: number, at: readonly [number, number], picture: Size): Kept {
  /* Only a loose piece's index finds a place here: a placed one finds null, and no piece finds nothing. */
  if (!kept.at[piece] || !at.every(Number.isFinite)) return kept;
  const [col, row] = cellOf(kept, piece);
  const away = Math.hypot((at[0] - col / kept.cols) * picture.w, (at[1] - row / kept.rows) * picture.h);
  return putAt(kept, piece, away <= SNAP * shorterSide(picture, kept) ? null : heldIn(kept, at));
}

export function placed(kept: Kept): number {
  return kept.at.filter((at) => at === null).length;
}
export function solved(kept: Kept): boolean {
  return placed(kept) === kept.at.length;
}

/** How far a tab stands out of its cell: the bulb's curve at its middle, a little past `TAB`. */
export const reachOf = (cell: Size): number => (TAB * Math.min(cell.w, cell.h) * (NECK + 3 * BULB)) / 4;
/** The room round a cell that holds its tabs and the outline's stroke: `outline`'s `pad` and `stillOf`'s. */
export const padOf = (cell: Size): number => Math.ceil(reachOf(cell) + STROKE / 2);

/** One side from (ox, oy) along (ux, uy): a tab stands out to the left of the way it is drawn, and a hole cuts in. */
function sidePath(ox: number, oy: number, ux: number, uy: number, length: number, tab: number, cut: Side['cut'], off: number): string {
  const at = (u: number, v: number) => `${(ox + ux * u + uy * v).toFixed(1)} ${(oy + uy * u - ux * v).toFixed(1)}`;
  if (!cut) return ` L${at(length, 0)}`;
  const middle = length * (0.5 + off);
  const k = (u: number, v: number) => at(middle + u * tab, v * tab * cut);
  return ` L${k(-0.5, 0)} C${k(-0.25, 0)} ${k(-0.2, 0.2)} ${k(-0.35, NECK)} C${k(-0.8, BULB)} ${k(0.8, BULB)} ${k(0.35, NECK)} C${k(0.2, 0.2)} ${k(0.25, 0)} ${k(0.5, 0)} L${at(length, 0)}`;
}

/* The bench's path. The bottom and left sides are drawn backwards, so their `off` is turned round to nudge the same way as their neighbor's. */
export function outline(cell: Size, sides: Sides, pad: number): string {
  const { w, h } = cell;
  const tab = TAB * Math.min(w, h);
  const { top, right, bottom, left } = sides;
  return `M${pad} ${pad}`
    + sidePath(pad, pad, 1, 0, w, tab, top.cut, top.off)
    + sidePath(pad + w, pad, 0, 1, h, tab, right.cut, right.off)
    + sidePath(pad + w, pad + h, -1, 0, w, tab, bottom.cut, -bottom.off)
    + sidePath(pad, pad + h, 0, -1, h, tab, left.cut, -left.off)
    + 'Z';
}
