/** Stub for the acceptance tests (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1): types and signatures only. */
export const SPRAY_MS = 800;
export const MOST_ARRIVING = 3;
export const FRESH_MS = 2000;
export const DOT_EMS = 0.8;

export function shareAt(_ms: number): number { throw new Error('not built'); }

export interface SprayGroup { readonly unit: 'em' | 'image'; readonly em?: number; readonly strokes: readonly { readonly can: string; readonly cap: string; readonly points: readonly (readonly [number, number])[] }[] }
export interface Sprayed {
  readonly groups: readonly { readonly state: 'none' | 'part' | 'whole'; readonly strokes: SprayGroup['strokes'] }[];
  readonly nib: { readonly group: number; readonly at: readonly [number, number]; readonly can: string } | null;
}
export function sprayedTo(_groups: readonly SprayGroup[], _share: number): Sprayed { throw new Error('not built'); }

export interface Arrivals { readonly seen: ReadonlySet<string> | null; readonly queue: readonly string[] }
export const NO_ARRIVALS: Arrivals = { seen: null, queue: [] };
export function readWall(_was: Arrivals, _draws: readonly { readonly id: string; readonly character: string | null }[], _how: { readonly watched: boolean; readonly landed: boolean; readonly own: string | null }): Arrivals { throw new Error('not built'); }
export function finished(_was: Arrivals, _id: string): Arrivals { throw new Error('not built'); }
export function putUp(_was: Arrivals): Arrivals { throw new Error('not built'); }
