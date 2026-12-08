/**
 * The tallies of the Acts on screen, kept apart from the page. A tally only grows, so each kind's
 * largest count wins whatever order the counts arrive in (a broadcast may come twice or late), and
 * a change wakes only the post it belongs to: a storm of reactions on a busy thread re-renders the
 * posts it lands on and never the page. A post reads its own through `useTally`.
 */
import { useSyncExternalStore } from 'react';
import type { Id, Tally } from '../data/api.ts';

const NONE: Tally = Object.freeze({});

export interface Tallies {
  get(act: Id): Tally;
  /** How many Acts have a listener: a key with none left is dropped. */
  listening(): number;
  /** Keep each kind's largest; true when anything grew. */
  merge(act: Id, tally: Tally): boolean;
  subscribe(act: Id, listener: () => void): () => void;
}

export function createTallies(): Tallies {
  const counts = new Map<Id, Tally>();
  const listeners = new Map<Id, Set<() => void>>();
  return {
    get: (act) => counts.get(act) ?? NONE,
    listening: () => listeners.size,
    merge(act, tally) {
      const now = counts.get(act) ?? NONE;
      let next: Record<string, number> | null = null;
      for (const [kind, count] of Object.entries(tally)) {
        if (count > (now[kind] ?? 0)) (next ??= { ...now })[kind] = count;
      }
      if (!next) return false;
      counts.set(act, next);
      for (const l of [...(listeners.get(act) ?? [])]) l();
      return true;
    },
    subscribe(act, listener) {
      const set = listeners.get(act) ?? new Set();
      listeners.set(act, set.add(listener));
      return () => {
        set.delete(listener);
        if (set.size === 0 && listeners.get(act) === set) listeners.delete(act);
      };
    },
  };
}

export function useTally(tallies: Tallies, act: Id): Tally {
  return useSyncExternalStore((l) => tallies.subscribe(act, l), () => tallies.get(act));
}

const NEVER = () => () => {};
const NO_COUNTS = () => null;

/** A post's counts where there is a store to read them from, else null; with none, nothing is subscribed to, so a card's effect that does not read the counts is never woken by them. */
export function useTallyIf(tallies: Tallies | null, act: Id): Tally | null {
  return useSyncExternalStore(tallies ? (l) => tallies.subscribe(act, l) : NEVER, tallies ? () => tallies.get(act) : NO_COUNTS);
}
