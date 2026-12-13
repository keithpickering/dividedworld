/** Stub for the acceptance tests (Task 1): the build replaces this file. */
function unbuilt<T extends object>(): T {
  return new Proxy({} as T, {
    get() {
      throw new Error('not built');
    },
  });
}
export const MONITOR: {
  readonly edge: { readonly top: 16; readonly side: 16; readonly foot: 30 };
  readonly cut: { readonly top: 40; readonly side: 72; readonly foot: 56 };
  readonly inset: { readonly top: 6; readonly side: 10; readonly foot: 8 };
  readonly radius: 9;
  readonly drive: { readonly right: 58; readonly bottom: 13; readonly size: 5 };
} = unbuilt();
export const DRIVE_MS: { readonly flicker: 90; readonly hold: 400 } = unbuilt();
export interface Box { readonly left: number; readonly top: number; readonly w: number; readonly h: number }
export interface Pads { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
export function screenPads(_area: Box, _host: { readonly w: number; readonly h: number }): Pads {
  throw new Error('not built');
}
export function driveLit(_pressAt: number | null, _now: number, _reduced: boolean): boolean {
  throw new Error('not built');
}
