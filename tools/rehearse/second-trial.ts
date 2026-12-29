/**
 * The second trial (docs/plans/2026-12-29-talk-before-opus-plan.md, Task 1): the first trial held no mix of a Haiku talk with Opus deciding, so this one sets it against
 * Opus alone. Each situation is held twice with the talk and once without. Pure.
 */
import { blindPairs, score, trialRuns, YARDSTICK, type Pair, type PairKey, type Pick, type Run, type Score, type Setup, type Shown } from './trial.ts';

const TALKS = 'opus-talk';
export const SECOND_SETUPS: readonly Setup[] = Object.freeze([
  Object.freeze({ key: YARDSTICK, prompts: 'new', talk: false, decides: 'strong' }),
  Object.freeze({ key: TALKS, prompts: 'new', talk: true, decides: 'strong' }),
]);
export const SECOND_CAP_DOLLARS = 15;
export const SECOND_REPEATS = 2;

/** `trialRuns`' order, so every paired meeting is held before any second talk, less the yardstick's second meetings, which no pair and no reading would use. */
export function secondRuns(o: { situations: readonly string[]; roster: readonly string[] }): Run[] {
  return trialRuns({ ...o, setups: SECOND_SETUPS, repeats: SECOND_REPEATS }).filter((r) => r.repeat === 0 || r.setup === TALKS);
}

/** Only the first meetings are paired, so both sides of a pair have the same Boss and the second talks are read, not judged. */
export function secondPairs(held: readonly (Run & { readonly shown: Shown })[], seed: number): { readonly pairs: readonly Pair[]; readonly key: PairKey } {
  return blindPairs(held.filter((h) => h.repeat === 0), seed, [TALKS]);
}

export function secondScore(picks: Readonly<Record<string, Pick>>, key: PairKey): Score {
  return score(picks, key, [TALKS])[0]!;
}
