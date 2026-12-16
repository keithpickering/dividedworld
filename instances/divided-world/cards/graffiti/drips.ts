/**
 * Where a line runs (the Graffiti wet paint plan, Task 1; docs/plans/2026-12-13-graffiti-wet-paint-design.md, "Drips"): a stock or fat line
 * lets fall a few drips from its lower edge, a thin run with a bulb at its foot. A skinny line never runs.
 *
 * A drip is decoration, as the overspray and the speckle are: it lays no coat, does not count toward the wall's limit, and a press does not hit
 * it. The painter (`spray.ts`) draws it only while the paint at its root is there, so scrubbing or washing the line takes its drips with it.
 *
 * Where the drips fall and how long they are comes from a generator seeded by the line's own points, read to a hundredth of an em as the
 * speckle's are, so every screen shows the same drips on the same line, and a group drawn at another size has the same drips at that size:
 * every number is drawn in ems and only then multiplied by `em`.
 */
import { CAPS_EM } from '../graffiti.ts';
import { mulberry32 } from '../whoops/splat.ts';

type Pt = readonly [number, number];

export const DRIPS = {
  /** The most drips a line has. */
  most: 5,
  /** About one drip for each this many ems of line. */
  perEms: 9,
  /** A drip's length, ems. */
  length: [0.8, 2.5],
  /** A drip's radius, as a share of the line's radius. */
  width: [0.16, 0.28],
  /** The bulb's radius at its foot, as a share of the drip's. */
  bulb: [1.1, 1.5],
  /** How far to the side of a point a root may be, as a share of the line's radius. */
  sway: 0.4,
  /** How far under a point a root is, as a share of the line's radius: about where the line's lower edge is. */
  drop: 0.55,
} as const;

/** A drip in the units its line's points are in: its root, how far it falls (y grows downward), its radius and its bulb's. */
export interface Drip { readonly x: number; readonly y: number; readonly length: number; readonly r: number; readonly bulb: number }

/** The stroke's own points, hashed (FNV-1a over each, to `1 / scale` of a unit) into a seed that is the same on every screen. */
export function seedOf(points: readonly Pt[], scale: number): number {
  let h = 0x811c9dc5;
  for (const [x, y] of points) for (const n of [Math.round(x * scale), Math.round(y * scale)]) {
    h = Math.imul(h ^ (n & 0xffff), 0x01000193); h = Math.imul(h ^ ((n >> 16) & 0xffff), 0x01000193);
  }
  return h >>> 0;
}

const isRunningCap = (cap: string): cap is 'stock' | 'fat' => cap !== 'skinny' && Object.hasOwn(CAPS_EM, cap);
const lerp = (range: readonly [number, number], t: number): number => range[0] + (range[1] - range[0]) * t;

/** The drips of one line. `points` are the line's, `cap` its cap, `em` how many of the points' units one em is (1 for a group in ems). */
export function dripsOf(points: readonly Pt[], cap: string, em = 1): readonly Drip[] {
  if (!isRunningCap(cap) || !Number.isFinite(em) || em <= 0) return [];
  // Everything is worked in ems, then multiplied by em, so the drips scale with the group exactly.
  const ems = points.map(([x, y]): Pt => [x / em, y / em]);
  const along: number[] = [0];
  for (let i = 1; i < ems.length; i++) along.push(along[i - 1]! + Math.hypot(ems[i]![0] - ems[i - 1]![0], ems[i]![1] - ems[i - 1]![1]));
  const lengthEms = along[along.length - 1]!;
  // A point at infinity (or not a number) gives a line of no finite length, and no finite place to hang a drip.
  if (!Number.isFinite(lengthEms)) return [];
  const rng = mulberry32(seedOf(ems, 100));
  // Rounded at random between floor and ceil, so a line's count grows smoothly with its length rather than in a step every perEms.
  const count = Math.min(DRIPS.most, Math.floor(lengthEms / DRIPS.perEms + rng()));
  const radius = CAPS_EM[cap] / 2;
  const out: Drip[] = [];
  for (let i = 0; i < count; i++) {
    // One drip to each equal share of the line, somewhere in it, hung from the point of the line nearest that place along it.
    const want = ((i + rng()) / count) * lengthEms;
    let at = 0;
    while (at + 1 < along.length && along[at + 1]! <= want) at++;
    if (at + 1 < along.length && along[at + 1]! - want < want - along[at]!) at++;
    const [px, py] = ems[at]!;
    const r = radius * lerp(DRIPS.width, rng());
    out.push({
      x: (px + radius * DRIPS.sway * (rng() * 2 - 1)) * em,
      y: (py + radius * DRIPS.drop) * em,
      length: lerp(DRIPS.length, rng()) * em,
      r: r * em,
      bulb: r * lerp(DRIPS.bulb, rng()) * em,
    });
  }
  return out;
}
