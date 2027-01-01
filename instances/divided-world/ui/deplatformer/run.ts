/** Deplatformer's climb in 3D, with no drawing (docs/plans/2027-01-01-deplatformer-plan.md, Task 3). A stub: nothing here is built yet. */
import type { Body, Jump, Tower, Want } from './tower.ts';
import type { AdSpot, Item } from './deal.ts';

export interface Tape { readonly platform: number; readonly lx: number; readonly lz: number; readonly w: number; readonly d: number }
export interface RunOptions {
  readonly tower: Tower;
  readonly items?: readonly Item[];
  readonly ads?: readonly AdSpot[];
  readonly tapes?: readonly Tape[];
  readonly chairs?: 0 | 1 | 2 | 3;
  /** Whether a point of a platform's top is under goop now. */
  readonly wet?: (platform: number, lx: number, lz: number) => boolean;
  /** Whether a kind can be taken now. Asked at the touch. */
  readonly can?: (kind: string) => boolean;
}
export type ItemState = 'there' | 'held' | 'loose' | 'sent';
export type AdState = 'up' | 'off' | 'shut';
export type RunEvent =
  | { readonly is: 'step' | 'skid' | 'slip' | 'star' | 'called' | 'thrown' | 'hit' | 'clang' } | { readonly is: 'jump'; readonly how: Jump }
  | { readonly is: 'land'; readonly fell: number } | { readonly is: 'fall'; readonly fell: number }
  | { readonly is: 'take'; readonly item: number } | { readonly is: 'loose'; readonly item: number; readonly why: 'hit' | 'fall' | 'let go' | 'refused' } | { readonly is: 'back'; readonly item: number }
  | { readonly is: 'shove' | 'off'; readonly ad: number } | { readonly is: 'shut'; readonly ad: number; readonly opened: number | null }
  | { readonly is: 'peel'; readonly tape: number };
export interface Spot { readonly x: number; readonly y: number; readonly z: number }
/** The chair: held up over the reader's shoulder, and then thrown at `mark`, a point of a platform's top. `through` is how far it has come, 0 as it is thrown and 1 as it lands. */
export type Chair = { readonly is: 'raised' } | { readonly is: 'thrown'; readonly on: number; readonly mark: Spot; readonly through: number };
/** How far from the mark's middle it hits, and the size the mark is drawn. */
export const MARK = 0.95;
export interface Run {
  readonly body: Body;
  /** The tower's time, and the climb's: seconds of steps taken. */
  readonly t: number; readonly clock: number;
  readonly falls: number; readonly hits: number; readonly won: boolean;
  readonly items: readonly (Item & { readonly state: ItemState })[];
  readonly ads: readonly (AdSpot & { readonly state: AdState })[];
  readonly chair: Chair | null;
  tick(want: Want): readonly RunEvent[];
  /** Where a reaction is now: on its platform, or in the air. Every height is the tower's own, the floor's 0. */
  spot(item: number): Spot;
  letGo(item: number): readonly RunEvent[];
  sent(item: number): void;
  refused(item: number): readonly RunEvent[];
  /** A press on an ad's X. */
  close(ad: number): readonly RunEvent[];
  pause(): void;
}
export function run(_o: RunOptions): Run { throw new Error('not built'); }
