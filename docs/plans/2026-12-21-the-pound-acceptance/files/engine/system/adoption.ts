/**
 * Stub for The Pound, Task 10: the names and signatures, with inert bodies.
 */
import type { PronounSet } from '../rules/pronouns.ts';
import type { Trim } from './validate.ts';

export const ADOPTION_LINE_MOST: number = 0;
export const ADOPTION_LINES: { readonly placed: string; readonly nobody: string } = { placed: '', nobody: '' };

export interface AdoptionInput {
  readonly selfPrompt: string;
  readonly character: {
    readonly name: string;
    readonly pronouns: PronounSet;
    readonly tagline: string;
    readonly signature: string;
    readonly standing: number;
    /** Classes made public, by name, with the day each was. */
    readonly revealed: readonly { readonly class: string; readonly on: string }[];
    readonly posts: readonly string[];
  };
  readonly letters: readonly { readonly letter: string; readonly body: string }[];
}

export function adoptionPrompt(i: AdoptionInput): { readonly system: string; readonly message: string; readonly schema: Record<string, unknown> } {
  void i;
  return { system: '', message: '', schema: {} };
}

export interface RepairedAdoption {
  readonly verdict: 'placed' | 'nobody' | null;
  readonly letter: string | null;
  readonly line: string;
  readonly trims: readonly Trim[];
  readonly dropped: { readonly path: string; readonly predicate: string } | null;
}

export function repairAdoption(raw: unknown, i: Pick<AdoptionInput, 'letters'>, names: readonly string[], lines?: { readonly placed: string; readonly nobody: string }): RepairedAdoption {
  void raw;
  void i;
  void names;
  void lines;
  return { verdict: null, letter: null, line: '', trims: [], dropped: null };
}
