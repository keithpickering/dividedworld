/** A stub: the names Task 7's test imports, with no behavior, so the test fails by assertion until the build writes the module. */
export interface Fold { readonly x: number; readonly facing: 1 | -1 }
export interface Wiggler { readonly stub: true }
export interface Look { readonly head: string; readonly segments: readonly string[]; readonly phase: string; readonly pulsing: readonly number[] }
const nope = (): never => {
  throw new Error('the Wiggler model is not built yet');
};
export function wiggler(): Wiggler { return nope(); }
export function press(_w: Wiggler, _i: number, _now: number): Wiggler { return nope(); }
export function release(_w: Wiggler, _i: number, _now: number): Wiggler { return nope(); }
export function look(_w: Wiggler, _now: number): Look { return nope(); }
export function fold(_s: number, _length: number): Fold { return nope(); }
export function bodyAt(_s: number, _length: number): readonly Fold[] { return nope(); }
