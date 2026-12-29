/**
 * What differs between the trials the runner holds (trial-run.ts): the setups, the runs, the pairs, the score, the cap and the directory. Everything else is one code. Pure.
 */
import { SECOND_CAP_DOLLARS, SECOND_REPEATS, SECOND_SETUPS, secondPairs, secondRuns, secondScore } from './second-trial.ts';
import { blindPairs, extraRuns, score, SETUPS, trialRuns, type Run, type Setup } from './trial.ts';

export type TrialName = 'first' | 'second';

export interface Trial {
  readonly setups: readonly Setup[];
  /** The repeats each situation is held. Only the first trial's may be asked for, which its tests do to stay small. */
  readonly repeats: (asked?: number) => number;
  readonly runs: (o: { situations: readonly string[]; roster: readonly string[]; repeats: number }) => Run[];
  readonly pairs: typeof blindPairs;
  readonly score: typeof score;
  readonly capDollars: number;
  /** Under rehearsals/meetings. */
  readonly folder: string;
}

export const TRIALS: Readonly<Record<TrialName, Trial>> = {
  first: {
    setups: SETUPS,
    repeats: (asked) => asked ?? 3,
    // The extra meetings (a fourth of the yardstick and of one rival in each situation) are what let no meeting be shown in two pairs.
    runs: (o) => [...trialRuns({ setups: SETUPS, ...o }), ...extraRuns(o)],
    pairs: blindPairs,
    score,
    capDollars: 40,
    folder: 'trial',
  },
  second: {
    setups: SECOND_SETUPS,
    repeats: () => SECOND_REPEATS,
    runs: secondRuns,
    pairs: secondPairs,
    score: (picks, key) => [secondScore(picks, key)],
    capDollars: SECOND_CAP_DOLLARS,
    folder: 'second',
  },
};
