/** Deplatformer's climb in words (docs/plans/2027-01-01-deplatformer-plan.md, Task 2). A stub: nothing here is built yet. */
import type { Tower } from './tower.ts';

export const BEAT = 0.91;   // seconds of the tower's time to a press
export const AIR = 0.5;     // and to a jump
export const HOP = { off: 3, up: 2 }, LEAP = { off: 6, up: 3 };
export interface Gap { readonly off: number; readonly up: number }
/** A reaction as it is told: its key, and the words it is called by. */
export interface Named { readonly kind: string; readonly name: string }
/** What is on a platform now. `landing` is goop where a jump comes down, `any` goop anywhere on it. `tape` is what a strip of tape on it says, not yet peeled. */
export interface Here { readonly said: string; readonly item: (Named & { readonly near: boolean }) | null; readonly ad: string | null; readonly wet: { readonly landing: boolean; readonly any: boolean }; readonly tape: string | null }
/** The world it is climbed in, which whoever draws it keeps. `can` is whether a kind can be taken; `held` what has been taken and not yet sent, the latest last. */
export interface Around {
  at(platform: number): Here;
  can(kind: string): boolean;
  held(): readonly Named[];
  take(kind: string): void;
  letGo(kind: string): void;
  wash(platform: number): void;
  shut(platform: number): void;
  peel(platform: number): void;
  readonly chairs: 0 | 1 | 2 | 3;
}
export type Key = 'hop' | 'leap' | 'wait' | 'duck' | 'use' | 'letgo' | 'again';
/** `on`: the platform stood on, -1 for the ground. `chair`: the beats until one comes, 0 when it is coming now, and `Infinity` with no chairs. */
export interface State { readonly on: number; readonly slide: boolean; readonly chair: number; readonly falls: number; readonly hits: number; readonly beats: number; readonly won: boolean }
export interface Use { readonly does: 'wash' | 'shove' | 'take'; readonly label: string }
export interface Climb { state(): State; start(): string; press(key: Key): string; use(): Use | null; /** Where the next platform is now. */ gap(): Gap; /** Where it will be when a jump made now comes down. */ comes(): Gap }
export function climbInWords(_w: Tower, _around: Around): Climb { throw new Error('not built'); }
/** How many presses a reader takes who hops or leaps whenever `comes` says it will do and waits otherwise, or null past six to a platform. */
export function readsUp(_w: Tower): number | null { throw new Error('not built'); }
