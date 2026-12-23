/**
 * Whether a post's reaction totals are withheld from this reader, and everything that decides it, computed once for the two places that need it: the reactions row (`useReactionChips`
 * hides the totals by it) and a post's effects (`PostEffects` hands them `tally: null` by it), so the plays read, the clock and the reader's own characters can never differ between them.
 */
import { useKayfa } from '../context.tsx';
import { usePlayer } from '../player.tsx';
import type { Id } from '../data/api.ts';
import { blindPlaysOf, rewindTotalsVeils, totalsWithheld, useAt, usePlays, type Plays } from './plays.ts';
import { useDrawnRewind } from './standing.ts';
import { drawnNow, usePostLanding } from './useLanding.ts';

export interface Totals {
  /** When the totals come back to everyone: the latest end among the blind plays, those in force and those the post's rewind shows again. Null where none stands, and where the rewind shows one and has no end. */
  readonly blindUntil: string | null;
  readonly isAuthor: boolean;
  /** The reader cast one of the blind plays in force, where any is, and one of those the post's rewind shows again, where any is: casting one of either set is no leave to see past the other. */
  readonly caster: boolean;
  /** A blind play stands and the reader is its author's player or a caster: the totals are shown to them alone. */
  readonly sees: boolean;
  /** The totals are withheld from this reader. */
  readonly withheld: boolean;
  /** The post's rewind hides the totals for longer than any blind play in force does: from the last of those ends to `blindUntil` only the rewind hides them, and only on the screen. */
  readonly byRewind: boolean;
}

/**
 * `author` is the post's author (its stand-in's owner under a veil), as the caller already holds them. The blind plays are those in force now on the post as it is, which no rewind lifts, and those of the
 * picture the post is drawn under (`useDrawnRewind`), which last as long as the rewind. Redraws when a blind play's end passes.
 */
export function useTotalsWithheld(plays: Plays, post: Id, author: Id | null): Totals {
  const { instance } = useKayfa();
  const { characters } = usePlayer();
  const all = usePlays(plays, post).plays;
  const { withheld: notYet } = usePostLanding(plays, post);
  /* A play still landing has changed nothing yet. */
  const here = drawnNow(all, notYet);
  const rewound = useDrawnRewind(plays, post);
  const now = useAt(here.filter((p) => p.ends !== undefined).map((p) => Date.parse(p.ends!)));
  const inForce = blindPlaysOf(here, instance.cards, now);
  const until = rewound === null ? undefined : all.find((p) => p.id === rewound.rewind.play)?.ends;
  const shownAgain = rewound === null ? [] : rewindTotalsVeils(rewound, instance.cards).map((p) => ({ play: p.id, caster: p.caster, ends: until }));
  const blind = [...inForce, ...shownAgain];
  const ends = blind.map((b) => b.ends);
  const blindUntil = ends.length === 0 || ends.includes(undefined) ? null : (ends as readonly string[]).reduce((latest, e) => (Date.parse(e) > Date.parse(latest) ? e : latest));
  /* Who the reader is to the card is their own screen's fact, from their own characters. */
  const isAuthor = author !== null && characters.some((c) => c.id === author);
  const casts = (set: readonly { readonly caster: Id | null }[]) => set.length === 0 || set.some((b) => characters.some((c) => c.id === b.caster));
  const caster = casts(inForce) && casts(shownAgain);
  const byRewind = shownAgain.length > 0 && !inForce.some((b) => until !== undefined && Date.parse(b.ends) >= Date.parse(until));
  return { blindUntil, isAuthor, caster, sees: blind.length > 0 && (isAuthor || caster), withheld: totalsWithheld(blind, isAuthor, caster), byRewind };
}
