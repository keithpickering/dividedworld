/** Stub for the acceptance tests (Task 7): the trial's signatures, answering nothing. */
export interface Setup {
  readonly key: string;
  readonly prompts: 'old' | 'new';
  readonly talk: boolean;
  readonly decides: 'strong' | 'steady' | 'light';
}
export const SETUPS: readonly Setup[] = [];
export const YARDSTICK: string = '';

export interface Run {
  readonly setup: string;
  readonly situation: string;
  readonly repeat: number;
  readonly boss: string;
}
export function trialRuns(_o: { setups: readonly Setup[]; situations: readonly string[]; roster: readonly string[]; repeats: number }): Run[] {
  return [];
}

export interface Shown {
  readonly moves: readonly string[];
  readonly closing: string | null;
}
export interface Pair {
  readonly id: string;
  readonly situation: string;
  readonly boss: string;
  readonly left: Shown;
  readonly right: Shown;
}
export type PairKey = Readonly<Record<string, { readonly left: string; readonly right: string }>>;
export function blindPairs(_held: readonly (Run & { readonly shown: Shown })[], _seed: number): { readonly pairs: readonly Pair[]; readonly key: PairKey } {
  return { pairs: [], key: {} };
}

export type Pick = 'left' | 'right' | 'tie';
export interface Score {
  readonly setup: string;
  readonly wins: number;
  readonly ties: number;
  readonly losses: number;
  readonly replaces: boolean;
}
export function readPicks(_line: string): Readonly<Record<string, Pick>> {
  return {};
}
export function writePicks(_picks: Readonly<Record<string, Pick>>): string {
  return '';
}
export function score(_picks: Readonly<Record<string, Pick>>, _key: PairKey): Score[] {
  return [];
}
export function leaks(_text: string, _words: readonly string[]): string[] {
  return [];
}
export function sameness(_texts: readonly string[], _run?: number): number {
  return -1;
}
