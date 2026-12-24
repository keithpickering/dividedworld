/**
 * The plays this page has sent, by the store of plays they land in. A play on the target names its mask and its card but not the press it came of, so one whose answer was lost is
 * found by what is new there. Two forms of one card played on one target may each be what is new: this is what tells them apart. A play whose answer came is that press's and no
 * other's, and while another press that carried something else may still land, one that is found may be either. It lasts as long as the page; past that a form's draft remembers
 * its own doubt (left-form.ts).
 */

import type { Id } from '../data/api.ts';

/** A play sent and not answered for. */
export interface Press {
  /** The mask, the target and the card, or a card back, which names none. */
  readonly what: string;
  /** The card, and what it carried (`saysOf`): two backs that say the same may be two cards. */
  readonly said: string;
  /** The others like it that carried something else and may land after it went out, less those that were answered for. */
  readonly rivals: Set<Press>;
}

interface Sent {
  readonly out: Set<Press>;
  /** Those given up on, each with the plays that were there then: one may still land. */
  readonly lost: Map<Press, readonly Id[]>;
  /** Each play whose press is known, with the key of the draft it was a play of, where there is one. */
  readonly known: Map<Id, string | null>;
}

const byStore = new WeakMap<object, Sent>();

function sentTo(store: object): Sent {
  let sent = byStore.get(store);
  if (!sent) byStore.set(store, sent = { out: new Set(), lost: new Map(), known: new Map() });
  return sent;
}

/** A play goes out. `landed` says whether a play like it is there that was not among these: one given up on is then no rival. */
export function sendPlay(store: object, what: string, said: string, landed: (there: readonly Id[]) => boolean): Press {
  const { out, lost } = sentTo(store);
  for (const [p, there] of lost) if (p.what === what && landed(there)) lost.delete(p);
  const press: Press = { what, said, rivals: new Set([...out, ...lost.keys()].filter((p) => p.what === what && p.said !== said)) };
  for (const other of press.rivals) other.rivals.add(press);
  out.add(press);
  return press;
}

/** What came of it is known, so it can be no other press's play. */
export function answerPlay(store: object, press: Press): void {
  sentTo(store).out.delete(press);
  for (const other of press.rivals) other.rivals.delete(press);
}

/** It is given up on, with these plays there. */
export function losePlay(store: object, press: Press, there: readonly Id[]): void {
  const { out, lost } = sentTo(store);
  if (out.delete(press)) lost.set(press, there);
}

/** Whether a play that turns up now may be one still out that carried something else. */
export const mayBeAnother = (store: object, what: string, said: string): boolean => [...sentTo(store).out].some((p) => p.what === what && p.said !== said);

/** A play's press is known: `draft` is the key of the draft it was a play of. */
export function knowPlay(store: object, play: Id, draft: string | null): void { sentTo(store).known.set(play, draft); }
export const isKnown = (store: object, play: Id): boolean => sentTo(store).known.has(play);
/** The plays known to be others' than this draft's. */
export const othersThan = (store: object, draft: string): readonly Id[] => [...sentTo(store).known].filter(([, d]) => d !== draft).map(([play]) => play);
