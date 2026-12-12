/** Stub for the acceptance pack: the boundary's exports, every function a throw. The build replaces this file. */
import type { BubbleTile } from './bubbles.ts';

export interface Pt { readonly x: number; readonly y: number }
/** One cell of lather. `born` is ms, `life` seconds. */
export interface Cell { x: number; y: number; vx: number; vy: number; readonly r: number; born: number; readonly life: number; readonly ink: boolean }

/** A cell's lather reaches this many of its radii; lather slides down at SAG px a second; a full cell's amount at its middle; foam is where the amount passes FOAM_AT; one call lays for at most MAX_TRAVEL px. */
export const REACH = 2.9;
export const SAG = 3;
export const FULL = 0.9;
export const FOAM_AT = 0.5;
export const MAX_TRAVEL = 400;

/** The cells a wash from `from` to `to` lays. `lasts` is how long lather lasts, in seconds. */
export function layCells(_from: Pt, _to: Pt, _brush: number, _overInk: boolean, _now: number, _lasts: number, _rnd: () => number): Cell[] {
  throw new Error('not built');
}
/** A stroke from `from` to `to` pushes the cells lying under it out to the brush's edge. Changes the cells in place. */
export function pushCells(_cells: readonly Cell[], _from: Pt, _to: Pt, _brush: number, _rnd: () => number): void {
  throw new Error('not built');
}
/** `dt` seconds pass: each cell moves by its velocity and slides down, and its velocity dies away. Changes the cells in place. */
export function moveCells(_cells: readonly Cell[], _dt: number): void {
  throw new Error('not built');
}
/** A cell's amount at its middle and how far its lather reaches at `now`, or null before it is born and once its life is over. */
export function cellLook(_cell: Cell, _now: number): { amount: number; reach: number } | null {
  throw new Error('not built');
}

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** The lather over a box of whole CSS px: `all[j * w + i]` is the amount at the middle of px (x + i, y + j), `ink` the part of it from cells laid over ink. The arrays may be longer than w * h and are used again by the next call. */
export interface Amounts extends Box { readonly all: Float32Array; readonly ink: Float32Array }
export function amountsOf(_cells: readonly Cell[], _now: number, _clip: Box): Amounts | null {
  throw new Error('not built');
}

/** `relief` and `lace` as the bench's sliders; `tint` is the color of lather laid over ink. */
export interface MassLook { readonly relief: number; readonly lace: number; readonly tint: readonly [number, number, number] }
export const RELIEF = 8;
export const LACE = 0.7;
/** RGBA, not premultiplied, row by row, for the canvas px box (x, y, width, height). `data` is used again by the next call. */
export interface Picture { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
export function shadeMass(_amounts: Amounts, _density: number, _tile: BubbleTile | null, _look: MassLook): Picture | null {
  throw new Error('not built');
}
