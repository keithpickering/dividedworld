/** A stub: the names Task 9's test imports, with wrong values, so the test fails by assertion until the build writes the module. */
export const HOLES = 0;
export const UP_MS = 0;
export const DOWN_MS = 0;
export interface CatchToy { readonly kind: 'catch'; readonly motion: 'whack' | 'fly'; readonly sprite: string; readonly hits: number; readonly seconds: number | null; readonly hit: string; readonly miss: string; readonly timeout: string; readonly prize: string }
export interface Catch { readonly phase: string; readonly hits: number; readonly misses: number }
const nope = (): never => {
  throw new Error('the catching model is not built yet');
};
export function catchGame(_toy: CatchToy): Catch { return nope(); }
export function hit(_c: Catch, _now: number): Catch { return nope(); }
export function miss(_c: Catch, _now: number): Catch { return nope(); }
export function tick(_c: Catch, _now: number): Catch { return nope(); }
export function again(_c: Catch): Catch { return nope(); }
export function left(_c: Catch, _now: number): number | null { return nope(); }
export function nextHole(_prev: number | null, _r: () => number): number { return nope(); }
export function crossing(_rect: { x: number; y: number; w: number; h: number }, _p: { x: number; y: number }): boolean { return nope(); }
