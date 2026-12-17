/**
 * What a post draws while plays of it are withheld (`landings.ts`). A play that arrived live is thrown at its post as a card, and until the landing has
 * covered the post's content area the post draws without it: `usePostLanding` is a post's own landing state, read through a store the landings keep
 * identity-stable, so a post is drawn again only when its own state changes and never for another post's landing, and `drawnNow` is what a drawing keeps
 * of its plays. What only reads the plays for what they are (tails, drives, the count) is not given this: a withheld play is still a play, only not yet drawn.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Id } from '../data/api.ts';
import { landingsOf, type PostLanding } from './landings.ts';
import type { Plays } from './plays.ts';
import type { CardPlay } from './types.ts';

/** The post's landing state: the plays it must not draw yet and the landing running on it. */
export function usePostLanding(plays: Plays, post: Id): PostLanding {
  const landings = landingsOf(plays);
  // Stable for the pair, so a post drawn again for its own reasons does not unsubscribe and subscribe again.
  const subscribe = useCallback((listener: () => void) => landings.subscribe(post, listener), [landings, post]);
  return useSyncExternalStore(subscribe, () => landings.state(post));
}

/** These plays without the withheld ones: the argument itself where none of them is withheld, so a post nothing lands on keeps its lists as they were. */
export function drawnNow(plays: readonly CardPlay[], withheld: ReadonlySet<Id>): readonly CardPlay[] {
  if (withheld.size === 0) return plays;
  const drawn = plays.filter((p) => !withheld.has(p.id));
  return drawn.length === plays.length ? plays : drawn;
}
