// Stub: the build writes this module.
import type { Pair, PairKey, Pick, Run, Score, Setup, Shown } from './trial.ts';

export const SECOND_SETUPS: readonly Setup[] = [];
export const SECOND_CAP_DOLLARS = 0;

export function secondRuns(_o: { situations: readonly string[]; roster: readonly string[] }): Run[] {
  return [];
}

export function secondPairs(_held: readonly (Run & { readonly shown: Shown })[], _seed: number): { readonly pairs: readonly Pair[]; readonly key: PairKey } {
  return { pairs: [], key: {} };
}

export function secondScore(_picks: Readonly<Record<string, Pick>>, _key: PairKey): Score {
  return { setup: '', wins: 0, ties: 0, losses: 0, replaces: false };
}
