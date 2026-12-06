/**
 * Whether a post's reaction totals are withheld from this reader, and everything that decides it, computed once for the two places that need it: the reactions row (`useReactionChips`
 * hides the totals by it) and a post's effects (`PostEffects` hands them `tally: null` by it), so the plays read, the clock and the reader's own characters can never differ between them.
 */
import { useKayfa } from '../context.tsx';
import { usePlayer } from '../player.tsx';
import type { Id } from '../data/api.ts';
import { blindPlaysOf, totalsWithheld, useAt, type BlindPlay } from './plays.ts';
import type { CardPlay } from './types.ts';

export interface Totals {
  readonly blind: readonly BlindPlay[];
  /** The latest end among the blind plays in force, or null where none stands. */
  readonly blindUntil: string | null;
  readonly isAuthor: boolean;
  /** The reader cast one of the blind plays. */
  readonly caster: boolean;
  /** A blind play stands and the reader is its author's player or a caster: the totals came for them alone. */
  readonly sees: boolean;
  /** The totals are withheld from this reader. */
  readonly withheld: boolean;
}

/** `here` is the post's plays (`usePlays(...).plays`), `author` the post's author (its stand-in's owner under a veil), both as the caller already holds them. Redraws when a blind play's end passes. */
export function useTotalsWithheld(here: readonly CardPlay[], author: Id | null): Totals {
  const { instance } = useKayfa();
  const { characters } = usePlayer();
  const now = useAt(here.filter((p) => p.ends !== undefined).map((p) => Date.parse(p.ends!)));
  const blind = blindPlaysOf(here, instance.cards, now);
  const blindUntil = blind.length === 0 ? null : blind.reduce((latest, b) => (Date.parse(b.ends) > Date.parse(latest) ? b.ends : latest), blind[0]!.ends);
  /* Who the reader is to the card is their own screen's fact, from their own characters. */
  const isAuthor = author !== null && characters.some((c) => c.id === author);
  const caster = blind.some((b) => b.caster !== null && characters.some((c) => c.id === b.caster));
  return { blind, blindUntil, isAuthor, caster, sees: blindUntil !== null && (isAuthor || caster), withheld: totalsWithheld(blind, isAuthor, caster) };
}
