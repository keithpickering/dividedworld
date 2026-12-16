/** Stub for the acceptance tests (Task 1): the build replaces this file. */
function unbuilt<T extends object>(): T {
  return new Proxy({} as T, {
    get() {
      throw new Error('not built');
    },
  });
}
export const DRIPS: {
  readonly most: 5;
  readonly perEms: 9;
  readonly length: readonly [0.8, 2.5];
  readonly width: readonly [0.16, 0.28];
  readonly bulb: readonly [1.1, 1.5];
  readonly sway: 0.4;
  readonly drop: 0.55;
} = unbuilt();
/** A drip in the units its line's points are in: its root, how far it falls (y grows downward), its radius and its bulb's. */
export interface Drip { readonly x: number; readonly y: number; readonly length: number; readonly r: number; readonly bulb: number }
export function dripsOf(_points: readonly (readonly [number, number])[], _cap: string, _em?: number): readonly Drip[] {
  throw new Error('not built');
}
