/** Stub: the picker's layout as a pure module. The build replaces it. */
export const MIN_TILE = 44;
export const TILE_GAP = 4;

export interface QuadrantLayout {
  readonly mode: 'columns' | 'rows';
  readonly house: readonly number[];
  readonly cards: readonly number[];
}

export function layQuadrant(_house: number, _cards: number, _width: number): QuadrantLayout {
  throw new Error('not built');
}

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export function boxes(_layouts: readonly [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout]): readonly (readonly Box[])[] {
  throw new Error('not built');
}

export function step(_all: readonly Box[], _at: number, _key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): number | null {
  throw new Error('not built');
}

export function quadrantWidth(_place: 'popover' | 'sheet', _windowWidth: number): number {
  throw new Error('not built');
}
