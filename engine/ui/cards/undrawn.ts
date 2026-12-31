/**
 * The cards whose effect is not drawn on a post because their code did not load (unloaded.tsx). What the engine gives up to a card while it is on a post (the reaction row's tiles, `CardUi.drawsReactions`) it takes
 * back while the card is named here. Kept per play store, as `landingsOf` is, with no React in it.
 */
import type { Id } from '../data/api.ts';
import type { Plays } from './plays.ts';

export interface Undrawn {
  readonly has: (post: Id, card: string) => boolean;
  /** Names a card on a post until the answer is called. */
  readonly add: (post: Id, card: string) => () => void;
  readonly subscribe: (tell: () => void) => () => void;
}

export function createUndrawn(): Undrawn {
  /* One entry for each effect not drawn: under a rewind a card can be on a post twice, live and in the picture. */
  const names = new Map<object, string>();
  const listeners = new Set<() => void>();
  const told = () => { for (const tell of listeners) tell(); };
  const nameOf = (post: Id, card: string) => `${post}:${card}`;
  return {
    has: (post, card) => [...names.values()].includes(nameOf(post, card)),
    add: (post, card) => {
      const mine = {};
      names.set(mine, nameOf(post, card));
      told();
      return () => { names.delete(mine); told(); };
    },
    subscribe: (tell) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
  };
}

const byStore = new WeakMap<Plays, Undrawn>();

/** The undrawn cards of a play store: the same object each time for the same store. */
export function undrawnOf(plays: Plays): Undrawn {
  let undrawn = byStore.get(plays);
  if (undrawn === undefined) { undrawn = createUndrawn(); byStore.set(plays, undrawn); }
  return undrawn;
}
