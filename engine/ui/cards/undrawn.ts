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
  const names = new Set<string>();
  const listeners = new Set<() => void>();
  const told = () => { for (const tell of listeners) tell(); };
  const nameOf = (post: Id, card: string) => `${post}:${card}`;
  return {
    has: (post, card) => names.has(nameOf(post, card)),
    add: (post, card) => {
      names.add(nameOf(post, card));
      told();
      return () => { names.delete(nameOf(post, card)); told(); };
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
