// Stub: the answer in an opened thread.
import type { Chosen, OfferedReactions } from './reactions.ts';
import type { Trim } from './validate.ts';

export interface VisitFacts {
  readonly mayPost: boolean; readonly posts: readonly { readonly act: string; readonly seq: number }[];
  readonly reactions: OfferedReactions | null; readonly limits: { readonly postMaxLength: number; readonly wordsMost?: number };
}

export function visitSchema(_f: VisitFacts): Record<string, unknown> { return {}; }
export function repairVisit(_raw: unknown, _f: VisitFacts): { readonly reply: { readonly words: string; readonly to: string | null; readonly note?: string } | null; readonly reactions: readonly Chosen[]; readonly trims: readonly Trim[]; readonly why?: string } {
  return { reply: null, reactions: [], trims: [] };
}
