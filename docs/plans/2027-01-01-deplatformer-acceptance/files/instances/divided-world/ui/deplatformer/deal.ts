/** What a Deplatformer tower is dealt (docs/plans/2027-01-01-deplatformer-plan.md, Task 2). A stub: nothing here is built yet. */
import type { Tower } from './tower.ts';

export interface Kinded { readonly key: string; readonly quadrant: string | null }
/** A reaction on a platform: where in the platform's own frame, and whether that is the side a hop lands on (`lx` below 0). */
export interface Item { readonly platform: number; readonly kind: string; readonly lx: number; readonly lz: number; readonly near: boolean }
/** An ad's window on a platform; `n` counts them from 0. */
export interface AdSpot { readonly platform: number; readonly n: number; readonly lx: number; readonly lz: number }
export function dealt(_seed: number, _length: number): Tower { throw new Error('not built'); }
export function itemsOn(_w: Tower, _kinds: readonly Kinded[]): readonly Item[] { throw new Error('not built'); }
export function adsOn(_w: Tower): readonly AdSpot[] { throw new Error('not built'); }
