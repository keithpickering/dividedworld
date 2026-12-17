// A stub the build replaces: the drawn scrollbar's arithmetic (names and types only, none of the behavior).
export const MIN_THUMB = 0;
export const LINE = 0;
export const REPEAT_DELAY_MS = 0;
export const REPEAT_EVERY_MS = 0;
export interface Bar {
  readonly track: number;
  readonly view: number;
  readonly content: number;
  readonly scroll: number;
  readonly page: number;
}
export interface Thumb { readonly length: number; readonly offset: number }
export function thumb(_bar: Bar): Thumb | null {
  return { length: -1, offset: -1 };
}
export function scrollAt(_bar: Bar, _offset: number): number {
  return -1;
}
export function step(_bar: Bar, _kind: 'line' | 'page', _dir: -1 | 1): number {
  return -1;
}
export function trackSide(_bar: Bar, _at: number): -1 | 0 | 1 {
  return 2 as unknown as -1;
}
