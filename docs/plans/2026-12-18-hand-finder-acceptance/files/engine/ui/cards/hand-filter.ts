import type { Alignment } from '../../rules/types.ts';
import type { Play } from '../../rules/cards.ts';
import type { ArcCard } from './arc.ts';

/** What the hand is narrowed by. The lists are in canonical order (ALIGNMENTS'; cast, set, use, keep) with no repeats. */
export interface HandFilter {
  readonly q: string;
  readonly flavors: readonly Alignment[];
  readonly plays: readonly Play[];
}
export const NO_HAND_FILTER: HandFilter = { q: '', flavors: [], plays: [] };

/** Whether the filter narrows anything: text that is not blank, or any chip. */
export function filtering(_filter: HandFilter): boolean { throw new Error('not built'); }

/** A chip: the value it narrows by and the instance's word for it. */
export interface HandChip<T extends string> { readonly value: T; readonly name: string }
/** The chips the hand draws. */
export interface HandChips { readonly plays: readonly HandChip<Play>[]; readonly flavors: readonly HandChip<Alignment>[] }

/** The chips for what the hand holds. */
export function handChips(_cards: readonly ArcCard[]): HandChips { throw new Error('not built'); }

/** The filter with every chip value that `handChips(cards)` does not draw taken out; `q` is kept as given. */
export function prunedFilter(_filter: HandFilter, _cards: readonly ArcCard[]): HandFilter { throw new Error('not built'); }

/** The cards the filter leaves in the hand, in the order given. */
export function filterHand(_cards: readonly ArcCard[], _filter: HandFilter, _armed: string | null): readonly ArcCard[] { throw new Error('not built'); }

/** The key of the first card, in the order given, whose name holds every word of `q`; null for a blank `q` or none. */
export function firstNamed(_cards: readonly ArcCard[], _q: string): string | null { throw new Error('not built'); }
