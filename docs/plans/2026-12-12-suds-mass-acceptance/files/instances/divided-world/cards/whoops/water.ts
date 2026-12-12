/** Stub for the acceptance pack: the boundary's exports, every function a throw. The build replaces this file. */

/** A drop of dirty water running down the post. `born` is ms; `life` seconds; `v` px a second; `acc` px a second a second. */
export interface Drip { x: number; y: number; v: number; readonly acc: number; r: number; readonly born: number; life: number; readonly ph: number; readonly ph2: number }
/** A drop sitting where it was left. */
export interface Bead { readonly x: number; readonly y: number; readonly r: number; readonly born: number; readonly life: number }
/** Every drop's size is times DROP (the owner's 1.0); a bead over HEAVY × DROP in radius runs; a drip grows to at most MOST × DROP. */
export const DROP = 1;
export const HEAVY = 3.4;
export const MOST = 7.5;

/** The water a wash from `from` to `to` leaves. `rate` is the drips' rate (the instance's 2). */
export function layWater(
  _from: { readonly x: number; readonly y: number }, _to: { readonly x: number; readonly y: number },
  _brush: number, _overInk: boolean, _now: number, _rate: number, _rnd: () => number,
): { drips: Drip[]; beads: Bead[] } {
  throw new Error('not built');
}

/** Where a drip ran in one step: a line `width` wide to add to the wet sheen. */
export interface Trail { readonly from: { readonly x: number; readonly y: number }; readonly to: { readonly x: number; readonly y: number }; readonly width: number }
/** `dt` seconds pass, ending at `now`. Changes both lists in place. `floor` is the height of the host's box. */
export function stepWater(_drips: Drip[], _beads: Bead[], _now: number, _dt: number, _floor: number, _rnd: () => number): Trail[] {
  throw new Error('not built');
}
