/** Deplatformer's two kinds that turn about their own length, a roller and a turning block (docs/plans/2027-01-01-deplatformer-plan.md, Task 1). Only tower.ts imports it. Everything here is in the platform's own frame. */
import type { Platform } from './tower.ts';

/** What a solid does to a body: holds it up at a height, stops its head at a height, or pushes it aside in the platform's own frame. */
export type Contact = { readonly on: number } | { readonly under: number } | { readonly push: readonly [number, number] };

/** A roller never stops: `sides` flat sides, each `apothem` from the axle, turning `rate` radians a second. */
const ROLL = { sides: 6, apothem: 1.15, rate: 0.55 } as const;
/** A turning block holds still, and once every `every` seconds turns a quarter in `over` seconds; it warns for `warn` seconds first. */
const TICK = { sides: 4, apothem: 0.95, every: 2.7, over: 0.42, warn: 0.55 } as const;
/** A peg: how thick its foot is (`r`) and how far it stands out of its side (`h`). */
const PEG = { r: 0.17, h: 0.55 } as const;
/** A side leaning steeper than this (radians) is too steep to stand on. */
const STEEPEST = 1.02;
/** A side whose cosine to straight up is under this faces too far sideways to be the top. */
const LEAST_UP = 0.05;
/** A peg this far from upright or more (by the cosine) is on the flank or underneath, and shoves nobody. */
const PEG_UP = 0.3;
/** How far under a top a falling body may be and still be set on it. */
const LEDGE = 0.3;
/** How far under the top a body may have been a step ago and still count as coming from above. */
const ABOVE = 0.12;
/** How fast (a second) a body that is not clear of a solid is eased out of it, on top of its own speed: the most it is ever moved across, so that the camera, which follows it, never jumps. */
export const EASE_OUT = 9;
/** How much of the body's radius must be over a solid to stand on it. */
export const FOOTING = 0.45;
/** Rising no faster than this, it can still be set on a top. */
export const SETTLING = 0.5;
/** How far over the underside a head may have been a step ago and still be stopped by it. */
export const HEAD = 0.15;
/** Feet this little under a peg's end are over it. */
const CLEARS = 0.08;

type Turner = Platform & { readonly kind: 'roll' | 'tick' };
export const isTurner = (p: Platform): p is Turner => p.kind === 'roll' || p.kind === 'tick';

const shapeOf = (p: Turner) => (p.kind === 'roll' ? ROLL : TICK);
/** How far the axle is under a turner's top at rest, and how deep and thick a turner is. */
export const apothemOf = (kind: 'roll' | 'tick'): number => (kind === 'roll' ? ROLL : TICK).apothem;

/** How the pegs of a roller are set: two on every other side and one on the rest, so the way along weaves. */
export const rollerPegs = (): { x: number; side: number }[] =>
  Array.from({ length: ROLL.sides }, (_, side) => (side % 2 === 0 ? [-1.25, 1.25] : [0]).map((x) => ({ x, side }))).flat();

const smooth = (v: number) => {
  const k = Math.max(0, Math.min(1, v));
  return k * k * (3 - 2 * k);
};

export function turned(p: Platform, t: number): number {
  if (p.kind === 'roll') return p.dir * t * ROLL.rate + p.phase;
  if (p.kind !== 'tick') return 0;
  const cycles = t / TICK.every + p.phase;
  const done = Math.floor(cycles);
  const quarters = done + smooth(((cycles - done) * TICK.every) / TICK.over);
  return p.dir * (Math.PI / 2) * quarters;
}

export function warns(p: Platform, t: number): boolean {
  if (p.kind !== 'tick') return false;
  const cycles = t / TICK.every + p.phase;
  return (1 - (cycles - Math.floor(cycles))) * TICK.every < TICK.warn;
}

/** The top at `lz` out from the axle: how high over the axle, and how steep. */
export function crest(p: Turner, lz: number, t: number): { h: number; slope: number } {
  const { sides, apothem } = shapeOf(p);
  const at = turned(p, t);
  let top = { h: Infinity, slope: 0 };
  for (let k = 0; k < sides; k++) {
    const angle = at + (k * 2 * Math.PI) / sides;
    const cos = Math.cos(angle);
    if (cos < LEAST_UP) continue;
    const h = (apothem - lz * Math.sin(angle)) / cos;
    if (h < top.h) top = { h, slope: Math.atan2(Math.sin(angle), cos) };
  }
  return top;
}

/** How far out from the axle it reaches, which is to its farthest edge between two sides. */
export function reach(p: Turner, t: number): number {
  const { sides, apothem } = shapeOf(p);
  const corner = apothem / Math.cos(Math.PI / sides);
  const at = turned(p, t);
  let most = 0;
  for (let k = 0; k < sides; k++) most = Math.max(most, Math.abs(Math.sin(at + ((k + 0.5) * 2 * Math.PI) / sides)) * corner);
  return most;
}

/** Where a body on it is taken by `turn` radians of it: `height` is its feet over the axle. */
export const rolledTo = (lz: number, height: number, turn: number): number => lz * Math.cos(turn) + height * Math.sin(turn);

export interface Shape { readonly r: number; readonly tall: number }

/** The pegs go round with it and shove whoever is in the way. `feet` is the body's height over the axle. Gives where it is shoved to. */
export function shovedByPegs(p: Turner, t: number, lx: number, lz: number, feet: number, body: Shape): readonly [number, number] {
  const apothem = shapeOf(p).apothem;
  let x = lx;
  let z = lz;
  for (const peg of p.pegs ?? []) {
    const angle = turned(p, t) + (peg.side * 2 * Math.PI) / ROLL.sides;
    const up = Math.cos(angle);
    if (up < PEG_UP) continue;
    const dx = x - peg.x;
    const dz = z - Math.sin(angle) * (apothem + PEG.h / 2);
    const apart = Math.sqrt(dx * dx + dz * dz) || 1e-6;
    const least = PEG.r + body.r;
    const over = feet > up * (apothem + PEG.h) - CLEARS;
    if (apart >= least || over || feet + body.tall < 0) continue;
    x += (dx / apart) * (least - apart);
    z += (dz / apart) * (least - apart);
  }
  return [x, z];
}

/** What a turner does to a body that is not standing on it. `was` is the body's height a step ago and `y` now. */
export function meetTurner(p: Turner, t: number, top: number, at: { lx: number; lz: number; y: number; was: number; vy: number }, body: Shape, stoodOn: boolean): Contact | null {
  const { lx, lz, y, was, vy } = at;
  const { apothem } = shapeOf(p);
  const far = reach(p, t);
  const axle = top - apothem;
  const ox = p.w / 2 + body.r - Math.abs(lx);
  const oz = far + body.r - Math.abs(lz);
  if (ox <= 0 || oz <= 0) return null;
  const here = Math.abs(lz) < far ? crest(p, lz, t) : null;
  const surface = here ? axle + here.h : axle;
  const stands = here !== null && ox > body.r * FOOTING && Math.abs(here.slope) < STEEPEST;
  if (stoodOn) return stands ? { on: surface } : null;
  if (y >= surface || y + body.tall <= axle - (here ? Math.min(here.h, far) : 0)) return null;
  if (vy <= SETTLING && stands && (was >= surface - ABOVE || y > surface - LEDGE)) return { on: surface };
  if (was + body.tall <= top - 2 * apothem + HEAD && vy > 0) return { under: axle - apothem - body.tall };
  /* How far it goes in a step is bounded for every solid together, by tower.ts. */
  return ox < oz ? { push: [Math.sign(lx) * ox, 0] } : { push: [0, (Math.sign(lz) || 1) * oz] };
}
