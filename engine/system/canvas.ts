/** A stub for the acceptance tests of docs/plans/2027-01-02-staff-drawings-plan.md, Task 2: the build writes this module. */
export const CANVAS: { readonly width: 256; readonly height: 224 } = { width: 256, height: 224 };
export interface Sprite { readonly name: string; readonly colors: Readonly<Record<string, string>>; readonly rows: readonly string[] }
export interface ReadySprite extends Sprite { readonly about: string; readonly credit?: string }
export interface Sprites { readonly ready: readonly ReadySprite[]; readonly own: readonly Sprite[] }
export interface Skipped { readonly line: number; readonly text: string; readonly why: string }
export interface Painted {
  readonly rgba: Uint8Array;
  readonly marks: number;
  readonly skipped: readonly Skipped[];
  readonly own: readonly Sprite[];
  readonly ready: readonly string[];
}
export function paint(_source: string, _sprites: Sprites): Painted {
  throw new Error('not built');
}
export function canvasGuide(_sprites: Sprites): string {
  throw new Error('not built');
}
export function spriteProblems(_sprite: Sprite, _most: number): string[] {
  throw new Error('not built');
}
