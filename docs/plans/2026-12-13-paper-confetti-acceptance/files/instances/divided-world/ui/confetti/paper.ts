/** Stub for the acceptance tests (Task 1): the build replaces this file. */
export const CONFETTI: {
  readonly tick: number;
  readonly count: 170;
  readonly streamers: readonly [3, 6];
  readonly nodes: 30;
  readonly ribbonPx: readonly [110, 220];
  readonly lieSeconds: 1.6;
  readonly fadeSeconds: 0.5;
  readonly mostSeconds: 9;
  readonly boxMaxPx: 900;
  readonly bleedPx: 160;
  readonly sidePx: 120;
  readonly mostFall: 240;
  readonly white: '#ffffff';
  readonly cream: '#f4e9c8';
  readonly gold: '#e2ba00';
  readonly paleGold: '#f3d24a';
  readonly silver: '#d9dde6';
} = {
  tick: 1 / 120,
  count: 170,
  streamers: [3, 6],
  nodes: 30,
  ribbonPx: [110, 220],
  lieSeconds: 1.6,
  fadeSeconds: 0.5,
  mostSeconds: 9,
  boxMaxPx: 900,
  bleedPx: 160,
  sidePx: 120,
  mostFall: 240,
  white: '#ffffff',
  cream: '#f4e9c8',
  gold: '#e2ba00',
  paleGold: '#f3d24a',
  silver: '#d9dde6',
};
export interface Colors { readonly paper: readonly string[]; readonly foil: readonly string[] }
export type From = { readonly kind: 'corners' } | { readonly kind: 'mouth'; readonly x: number; readonly y: number };
export interface Sheet {
  readonly kind: 'slip' | 'disc';
  readonly foil: boolean;
  readonly face: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly spin: number;
  readonly tilt: number;
  readonly alpha: number;
  readonly landed: boolean;
}
export interface Ribbon {
  readonly face: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly seg: number;
  readonly alpha: number;
  readonly landed: boolean;
}
export interface Throw {
  advance(seconds: number): void;
  readonly seconds: number;
  sheets(): readonly Sheet[];
  ribbons(): readonly Ribbon[];
  readonly over: boolean;
}
export function seedOf(_id: string): number {
  throw new Error('not built');
}
export function colorsOf(_main: readonly string[]): Colors {
  throw new Error('not built');
}
export function confettiThrow(_seed: number, _box: { readonly w: number; readonly h: number }, _colors: Colors, _from: From): Throw {
  throw new Error('not built');
}
export function shade(_face: string, _foil: boolean, _tilt: number, _spin: number): readonly [number, number, number] {
  throw new Error('not built');
}
