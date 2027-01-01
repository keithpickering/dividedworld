/**
 * Stub for the acceptance tests of Task 6 (docs/plans/2027-01-01-profiles-and-people-plan.md): the names they call, typed, each
 * answering nothing. The build replaces this file whole.
 */
import type { PronounSet } from '../rules/pronouns.ts';

export const PROFILE_LINES_CHARACTERS = 8;
export const PROFILE_LINES_MOST = 4000;

export function charactersToRead(_first: readonly string[], _posts: readonly { readonly author: string }[]): readonly string[] {
  return [];
}

export function profileLines(
  _ids: readonly string[],
  _who: Readonly<Record<string, { readonly name: string; readonly pronouns: PronounSet }>>,
  _said: Readonly<Record<string, Readonly<Record<string, string>>>>,
  _fields: readonly { readonly key: string; readonly label: string }[],
): readonly string[] {
  return [];
}
