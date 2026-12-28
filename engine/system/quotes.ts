// A stub for the acceptance tests: the shapes, answering wrongly. The build replaces this file.
import type { Trim } from './validate.ts';

export const QUOTES_MOST: number = 0;
export const QUOTE_WORDS_MOST: number = 0;
export interface QuotablePost { readonly act: string; readonly seq: number; readonly own: string; readonly body: string }
export function placeQuotes(_words: string, _o: { readonly posts: readonly QuotablePost[]; readonly wordsMost: number; readonly postMaxLength: number }): { readonly body: string; readonly said: string; readonly trims: readonly Trim[] } {
  return { body: 'STUB', said: 'STUB', trims: [{ path: 'stub', predicate: 'stub', before: 0, after: 0 }] };
}
