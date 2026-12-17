import type { Id } from '../data/api.ts';
import type { Plays } from './plays.ts';

export type LandingPhase = 'flying' | 'covered' | 'opened';

export interface Arrival { readonly play: Id; readonly home: Id; readonly beyond: boolean }

export interface LandingRun { readonly play: Id; readonly index: number; readonly lead: boolean; readonly phase: LandingPhase }

export interface PostLanding { readonly withheld: ReadonlySet<Id>; readonly run: LandingRun | null }

export interface Landings {
  join(post: Id, host: { readonly homes: readonly Id[]; readonly rank: number }): () => void;
  framed(post: Id, framed: boolean): void;
  hold(post: Id, key: string, held: boolean): void;
  arrive(arrival: Arrival, options?: { readonly again?: true }): void;
  shut(post: Id): void;
  open(post: Id): void;
  done(post: Id): void;
  state(post: Id): PostLanding;
  subscribe(post: Id, listener: () => void): () => void;
}
export function createLandings(): Landings {
  throw new Error('not built');
}
export function landingsOf(_plays: Plays): Landings {
  throw new Error('not built');
}
