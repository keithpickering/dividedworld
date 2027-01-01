/** Deplatformer's tower and the body that climbs it (docs/plans/2027-01-01-deplatformer-plan.md, Task 1). A stub: nothing here is built yet. y is up; the tower winds round a column at the origin. */
export const STEP = 1 / 120;      // seconds to a step
export const COLUMN = 3.2;        // the column's radius
export const FLOOR = 15;          // the floor's radius
export const R = 0.42, TALL = 1.35;   // the body
export const KINDS = ['slab', 'belt', 'lift', 'slide', 'sink', 'spin'] as const;
export type Kind = (typeof KINDS)[number];
/** `a` is its angle about the column, `y` its top's height at rest, `w` and `d` its width and depth. `sag` and `load` are a sinking one's state, which `step` changes. */
export interface Platform { readonly id: number; readonly kind: Kind; readonly a: number; readonly y: number; readonly r: number; readonly w: number; readonly d: number; readonly h: number; readonly phase: number; readonly dir: 1 | -1; sag: number; load: number }
/** `top` is the height of the column's top, where the star is. */
export interface Tower { readonly seed: number; readonly platforms: readonly Platform[]; readonly top: number }
export interface Pose { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }
export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; on: number | 'floor' | 'top' | null; face: number; stun: number; slick: boolean }
/** The way to run, in the world, at most 1 long, and whether jump is held. */
export interface Want { readonly x: number; readonly z: number; readonly jump: boolean }
/** `landed` is how far it fell, `on` what it landed on. */
export interface Did { jumped?: true; slipped?: true; landed?: number; on?: number | 'floor' | 'top' }

export function chance(_seed: number): () => number { throw new Error('not built'); }
export function platformsFor(_length: number): number { throw new Error('not built'); }
export function tower(_seed: number, _count: number): Tower { throw new Error('not built'); }
export function pose(_p: Platform, _t: number): Pose { throw new Error('not built'); }
/** A point of the world in a platform's own frame (x to the reader's right, z outward), and back. */
export function into(_q: Pose, _x: number, _z: number): readonly [number, number] { throw new Error('not built'); }
export function outOf(_q: Pose, _lx: number, _lz: number): readonly [number, number] { throw new Error('not built'); }
export function body(): Body { throw new Error('not built'); }
export function step(_w: Tower, _b: Body, _t: number, _want: Want): Did { throw new Error('not built'); }
export function knock(_b: Body, _dx: number, _dz: number): void { throw new Error('not built'); }
export function under(_w: Tower, _b: Body, _t: number): number { throw new Error('not built'); }
/** The bot: how many seconds it takes to the top, or null where it has not got there in `most` (120). */
export function climbs(_w: Tower, _most?: number): number | null { throw new Error('not built'); }
