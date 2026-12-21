/**
 * The hand's filter (docs/plans/2026-12-18-hand-finder-design.md): which held cards a search and its chips leave in the
 * hand. It asks the card browser's own `findCards`, so a word finds in the hand what it finds there, and keeps the
 * hand's order where the browser would sort by name.
 */
import { ALIGNMENTS, type Alignment } from '../../rules/types.ts';
import type { Play } from '../../rules/cards.ts';
import type { ArcCard } from './arc.ts';
import type { CardFace } from './faces.ts';
import { NO_FINDER, PLAYS_ORDER, findCards, nameHolds, wordsOf } from './finder.ts';

/** What the hand is narrowed by. The lists are in canonical order (ALIGNMENTS'; cast, set, use, keep) with no repeats. */
export interface HandFilter {
  readonly q: string;
  readonly flavors: readonly Alignment[];
  readonly plays: readonly Play[];
}
export const NO_HAND_FILTER: HandFilter = { q: '', flavors: [], plays: [] };

/** Whether the filter narrows anything: text that is not blank, or any chip. */
export function filtering(filter: HandFilter): boolean {
  return filter.q.trim() !== '' || filter.flavors.length > 0 || filter.plays.length > 0;
}

/** A chip: the value it narrows by and the instance's word for it. */
export interface HandChip<T extends string> { readonly value: T; readonly name: string }
/** The chips the hand draws. */
export interface HandChips { readonly plays: readonly HandChip<Play>[]; readonly flavors: readonly HandChip<Alignment>[] }

/** One chip for each of `order`'s values some known card has, named by the first; a lone chip could narrow nothing, so none. */
function chipsOf<T extends string>(
  faces: readonly CardFace[], order: readonly T[], value: (face: CardFace) => string, name: (face: CardFace) => string,
): readonly HandChip<T>[] {
  const chips = order.flatMap((v) => {
    const first = faces.find((f) => value(f) === v);
    return first ? [{ value: v, name: name(first) }] : [];
  });
  return chips.length < 2 ? [] : chips;
}

/** The chips for what the hand holds. */
export function handChips(cards: readonly ArcCard[]): HandChips {
  // An unknown face's play and alignment are placeholders.
  const faces = cards.map((c) => c.face).filter((f) => !f.unknown);
  return {
    plays: chipsOf(faces, PLAYS_ORDER, (f) => f.play, (f) => f.kind),
    flavors: chipsOf(faces, ALIGNMENTS, (f) => f.alignment, (f) => f.tag),
  };
}

/** The filter with every chip value that `handChips(cards)` does not draw taken out; `q` is kept as given. */
export function prunedFilter(filter: HandFilter, cards: readonly ArcCard[]): HandFilter {
  const chips = handChips(cards);
  return {
    q: filter.q,
    flavors: filter.flavors.filter((v) => chips.flavors.some((c) => c.value === v)),
    plays: filter.plays.filter((v) => chips.plays.some((c) => c.value === v)),
  };
}

/** The cards the filter leaves in the hand, in the order given. */
export function filterHand(cards: readonly ArcCard[], filter: HandFilter, armed: string | null): readonly ArcCard[] {
  if (!filtering(filter)) return cards;
  const findable = cards.map((c) => ({ face: c.face, onSale: false, inPrint: true }));
  const found = new Set(findCards(findable, { ...NO_FINDER, ...filter }).map((c) => c.face.key));
  // The armed card stays, so a play in progress never loses its card.
  const kept = cards.filter((c) => c.face.key === armed || found.has(c.face.key));
  // `group` counts only the groups present, so it closes up over the ones that left.
  const groups = [...new Set(kept.map((c) => c.group))];
  return kept.map((c) => ({ ...c, group: groups.indexOf(c.group) }));
}

/** The key of the first card, in the order given, whose name holds every word of `q`; null for a blank `q` or none. */
export function firstNamed(cards: readonly ArcCard[], q: string): string | null {
  const words = wordsOf(q);
  // With no words, every name would hold them all.
  if (words.length === 0) return null;
  return cards.find((c) => !c.face.unknown && nameHolds(c.face, words))?.face.key ?? null;
}
