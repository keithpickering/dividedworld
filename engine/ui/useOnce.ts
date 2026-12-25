/**
 * A press of `ONCE` made again safely (docs/plans/2026-12-24-one-press-design.md, section 3), for every screen that is not a card's form: `pressOnce`
 * asks what came of the presses before it, which got no answer, and sends its own only where none of them was the same press. `useHeard` tells a screen
 * what the page found by asking on its own, and leaves out what a press is asking after itself. Built on data/unanswered.ts, which keeps the presses.
 *
 * `kind` and `about` name the thing pressed: a press waits for any other of the same thing on this page, so a screen closed and opened again never
 * sends a second beside the first. `said` is what the press carries; equal strings are the same press.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useKayfa } from './context.tsx';
import type { Answer, Id, KayfaApi, Refusal } from './data/api.ts';
import { presses, useUnanswered, type Json, type Kept, type Outcome, type Presses, type Went } from './data/unanswered.ts';
import { usePlayer } from './player.tsx';

export interface OncePress<T> {
  readonly kind: string;
  readonly about: string;
  readonly said: string;
  readonly note?: Json;
  /** An earlier press that landed and said something else: `stop` sends nothing and answers `second`, `send` goes on, since this is a press of its own. */
  readonly changed: 'stop' | 'send';
  /** The screen knows this cannot be made now (a hand too short), and was pressed only to ask after an earlier one: nothing is sent. */
  readonly blocked?: boolean;
  readonly send: () => Promise<Answer<T>>;
}

/** What came of an earlier press that this one asked after. */
export interface Earlier { readonly landed: boolean; readonly said: string; readonly note: Json; readonly value: unknown }

export type Once<T> =
  /** Sent. `kept` is there where it got no answer and can be asked after; `earlier` holds the ones asked after first, oldest first. */
  | { readonly how: 'answered'; readonly answer: Answer<T>; readonly kept: Kept | null; readonly earlier: readonly Earlier[] }
  /** The same press had landed: nothing was sent, and this is what it answered. */
  | { readonly how: 'landed'; readonly value: T }
  /** An earlier one that said something else had landed: nothing was sent. */
  | { readonly how: 'second' }
  /** The earlier ones came to nothing, and this one cannot be made. */
  | { readonly how: 'nothing' }
  /** An earlier one could not be asked after: nothing was sent. `earlier` holds those that could. */
  | { readonly how: 'stopped'; readonly answer: Refusal; readonly earlier: readonly Earlier[] }
  /** The account that pressed left the page: nothing more is sent, and nothing is said. */
  | { readonly how: 'gone' };

/** The requests a press here is asking after itself, and what the page found meanwhile of the things being pressed. */
interface Running { readonly claimed: Set<string>; readonly found: Map<string, Set<Map<string, Outcome>>> }
const runs = new WeakMap<Presses, Running>();
function runningOf(store: Presses): Running {
  let running = runs.get(store);
  if (running === undefined) { running = { claimed: new Set(), found: new Map() }; runs.set(store, running); }
  return running;
}
const thingOf = (kind: string, about: string) => JSON.stringify([kind, about]);
const earlierOf = (kept: Kept, value: unknown, landed: boolean): Earlier => ({ landed, said: kept.said, note: kept.note, value });

/** `here` says whether the account that pressed is still the one on the page. */
export async function pressOnce<T>(api: KayfaApi, account: Id, here: () => boolean, { kind, about, said, note = null, changed, blocked = false, send }: OncePress<T>): Promise<Once<T>> {
  const store = presses(api);
  const running = runningOf(store);
  const left = store.leaving(account);
  const gone = () => !here() || left();
  const ahead = store.waiting(account, kind, [about]);
  /* Taken before anything is waited for, so a later press of the same thing waits behind this one until it is over. */
  const over = store.wait(account, kind, about);
  const thing = thingOf(kind, about);
  const found = new Map<string, Outcome>();
  running.found.set(thing, (running.found.get(thing) ?? new Set()).add(found));
  const claimed: string[] = [];
  /* What landed, for whoever waits behind: this press, or the one that kept it from being sent. */
  let went: Went | null = null;
  try {
    const before = (await Promise.all(ahead)).filter((w) => w !== null);
    if (gone()) return { how: 'gone' };
    const earlier: Earlier[] = before.map((w) => ({ landed: true, said: w.said, note: w.note, value: w.value }));
    for (const { kept, came, value } of found.values()) if (came !== 'old') earlier.push(earlierOf(kept, value, came === 'landed'));
    const older = store.unanswered(account, kind, about, { any: true });
    for (const k of older) { claimed.push(k.press.request); running.claimed.add(k.press.request); }
    let stopped: Refusal | null = null;
    for (const k of older) {
      const settled = await store.settle(account, k);
      if (gone()) return { how: 'gone' };
      if (!settled.ok) { stopped = settled; break; }
      earlier.push(earlierOf(k, settled.value.did === 'landed' ? settled.value.value : undefined, settled.value.did === 'landed'));
    }
    const landed = earlier.filter((e) => e.landed);
    const same = landed.find((e) => e.said === said);
    const last = same ?? landed.at(-1);
    if (last !== undefined) went = { about, said: last.said, note: last.note, value: last.value };
    if (same !== undefined) return { how: 'landed', value: same.value as T };
    if (last !== undefined && changed === 'stop') return { how: 'second' };
    if (stopped !== null) return { how: 'stopped', answer: stopped, earlier };
    if (blocked) return { how: 'nothing' };
    const { answer, kept } = await store.make(account, { kind, about, said, note }, send);
    if (answer.ok) went = { about, said, note, value: answer.value };
    if (gone()) return { how: 'gone' };
    return { how: 'answered', answer, kept, earlier };
  } finally {
    over(went);
    for (const request of claimed) running.claimed.delete(request);
    const all = running.found.get(thing);
    all?.delete(found);
    if (all?.size === 0) running.found.delete(thing);
  }
}

/** What a screen is told of a press of `kind` that the page asked after with nobody pressing: `landed` with its value, or `nothing`. */
export function useHeard(kind: string, fn: (came: Earlier & { readonly about: string }) => void): void {
  const { api } = useKayfa();
  const now = useRef(fn);
  now.current = fn;
  useEffect(() => {
    const store = presses(api);
    return store.listen(kind, (o) => {
      const running = runningOf(store);
      if (running.claimed.has(o.kept.press.request)) return;
      const pressing = running.found.get(thingOf(kind, o.kept.about));
      if (pressing !== undefined) { for (const found of pressing) found.set(o.kept.press.request, o); return; }
      if (o.came !== 'old') now.current({ ...earlierOf(o.kept, o.value, o.came === 'landed'), about: o.kept.about });
    });
  }, [api, kind]);
}

/** `pressOnce` for the player on the page. What an earlier press did is read again before it answers. */
export function useOnce(): <T>(press: OncePress<T>) => Promise<Once<T>> {
  const { api } = useKayfa();
  const player = usePlayer();
  const now = useRef(player);
  now.current = player;
  return useMemo(() => async <T,>(press: OncePress<T>): Promise<Once<T>> => {
    const { account } = now.current.session;
    /* Nobody to keep a press for: the server refuses it. */
    if (account === null) return { how: 'answered', answer: await press.send(), kept: null, earlier: [] };
    const here = () => now.current.session.account === account;
    const left = presses(api).leaving(account);
    const once = await pressOnce(api, account, here, press);
    if (once.how === 'landed' || once.how === 'second' || ('earlier' in once && once.earlier.some((e) => e.landed))) await now.current.refresh();
    return here() && !left() ? once : { how: 'gone' };
  }, [api]);
}

/** Whether a press of this got no answer and nobody has learned what came of it. */
export function useWaiting(kind: string, about?: string): boolean {
  const { api } = useKayfa();
  return useUnanswered(api, usePlayer().session.account, kind, about).length > 0;
}
