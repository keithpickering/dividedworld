/**
 * A press of `ONCE` made again safely (docs/plans/2026-12-24-one-press-design.md, section 3), for every screen that is not a card's form: `pressOnce`
 * asks what came of the presses before it, which got no answer, and sends its own only where none of them was the same press. `useHeard` tells a screen
 * what the page found by asking on its own, and leaves out what a press is asking after itself. Built on data/unanswered.ts, which keeps the presses.
 *
 * `kind` and `about` name the thing pressed: a press waits for any other of the same thing on this page, so a screen closed and opened again never
 * sends a second beside the first. `said` is what the press carries; equal strings are the same press.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useKayfa } from './context.tsx';
import type { Answer, Id, KayfaApi, Refusal } from './data/api.ts';
import { presses, type Json, type Kept, type Outcome, type Presses, type Went } from './data/unanswered.ts';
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

/**
 * What a press that stops at a changed one comes to, for the screen it was pressed on. `waits` is this one unanswered, whose line is `useWaiting`'s to
 * show. `stopped` is an earlier one that could not be asked after: it may be another tab's still on its way, which `useWaiting` leaves out. `refused`
 * says whether an earlier press came to nothing first (`after`), which is said ahead of why this one was refused.
 */
export type End<T> = { readonly how: 'done'; readonly value: T } | { readonly how: 'second' | 'stopped' | 'waits' | 'gone' } | { readonly how: 'refused'; readonly error: string; readonly after: boolean };
export function endOf<T>(pressed: Once<T>): End<T> {
  switch (pressed.how) {
    case 'landed': return { how: 'done', value: pressed.value };
    case 'second': case 'stopped': return { how: pressed.how };
    case 'answered': {
      const { answer } = pressed;
      if (answer.ok) return { how: 'done', value: answer.value };
      if (answer.uncertain === true && pressed.kept) return { how: 'waits' };
      return { how: 'refused', error: answer.error, after: pressed.earlier.some((e) => !e.landed) };
    }
    /* `nothing` is for a press made with `blocked`, whose screen says why itself. */
    default: return { how: 'gone' };
  }
}

/**
 * The requests a press here is asking after itself; what the page found meanwhile of the things being pressed; and, of the things nobody is pressing, what the
 * page found landed and nobody was told, which the next press of that thing counts. `left` says that its account has gone, and it with it.
 */
interface Running { readonly claimed: Set<string>; readonly found: Map<string, Set<Map<string, Outcome>>>; readonly untold: Map<string, Map<string, { readonly earlier: Earlier; readonly left: () => boolean }>>; readonly told: Set<string> }
const runs = new WeakMap<Presses, Running>();
function runningOf(store: Presses): Running {
  let running = runs.get(store);
  if (running === undefined) { running = { claimed: new Set(), found: new Map(), untold: new Map(), told: new Set() }; runs.set(store, running); }
  return running;
}
const thingOf = (account: Id, kind: string, about: string) => JSON.stringify([account, kind, about]);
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
  const thing = thingOf(account, kind, about);
  const found = new Map<string, Outcome>();
  running.found.set(thing, (running.found.get(thing) ?? new Set()).add(found));
  const claimed: string[] = [];
  /* What landed, for whoever waits behind: this press, or the one that kept it from being sent. */
  let went: Went | null = null;
  try {
    const before = (await Promise.all(ahead)).filter((w) => w !== null);
    if (gone()) return { how: 'gone' };
    const earlier: Earlier[] = before.map((w) => ({ landed: true, said: w.said, note: w.note, value: w.value }));
    for (const untold of running.untold.get(thing)?.values() ?? []) if (!untold.left()) earlier.push(untold.earlier);
    running.untold.delete(thing);
    for (const { kept, came, value } of found.values()) if (came !== 'old') earlier.push(earlierOf(kept, value, came === 'landed'));
    const older = store.unanswered(account, kind, about, { any: true });
    for (const k of older) { claimed.push(k.press.request); running.claimed.add(k.press.request); }
    let stopped: Refusal | null = null;
    for (const [i, k] of older.entries()) {
      const settled = await store.settle(account, k);
      if (gone()) return { how: 'gone' };
      /* Another tab may learn of these first and take them off the device: the next press here must still find them. */
      if (!settled.ok) { stopped = settled; for (const unlearned of older.slice(i)) store.hold(account, unlearned); break; }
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

/**
 * What a screen is told of a press of `kind` that the page asked after with nobody pressing. `fn` answers whether the player was told: where nobody was, one that
 * landed is counted by the next press of the same thing, so a line that still says trying again is safe stays true. Heard only while a screen of `kind` is up.
 */
export function useHeard(kind: string, fn: (came: Earlier & { readonly about: string }) => boolean): void {
  const { api } = useKayfa();
  const { account } = usePlayer().session;
  const now = useRef(fn);
  now.current = fn;
  useEffect(() => {
    if (account === null) return undefined;
    const store = presses(api);
    const left = store.leaving(account);
    return store.listen(kind, (o) => {
      const running = runningOf(store);
      const { request } = o.kept.press;
      if (running.claimed.has(request)) return;
      const thing = thingOf(account, kind, o.kept.about);
      const pressing = running.found.get(thing);
      if (pressing !== undefined) { for (const found of pressing) found.set(request, o); return; }
      if (o.came === 'old') return;
      const earlier = earlierOf(o.kept, o.value, o.came === 'landed');
      /* Two screens may hear of one press: told by either, it is over. */
      const untold = running.untold.get(thing) ?? new Map<string, { readonly earlier: Earlier; readonly left: () => boolean }>();
      if (now.current({ ...earlier, about: o.kept.about })) { running.told.add(request); untold.delete(request); }
      else if (earlier.landed && !running.told.has(request)) running.untold.set(thing, untold.set(request, { earlier, left }));
    });
  }, [api, account, kind]);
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

export interface Thing { readonly kind: string; readonly about?: string }

/**
 * The presses of these things that got no answer, for a screen that says trying again is safe. Each is held while it is shown, so the line does not go
 * without a word when another tab learns what came of it first, and the next press here still counts it. Draws again only as these presses change.
 */
export function useWaitingOn(things: readonly Thing[]): readonly Kept[] {
  const { api } = useKayfa();
  const { account } = usePlayer().session;
  const store = presses(api);
  const read = () => (account === null ? [] : things.flatMap((t) => store.unanswered(account, t.kind, t.about)));
  const which = () => read().map((k) => k.press.request).join(' ');
  const shown = useSyncExternalStore(store.subscribe, which, which);
  const waiting = read();
  const now = useRef(waiting);
  now.current = waiting;
  useEffect(() => { if (account !== null) for (const kept of now.current) store.hold(account, kept); }, [store, account, shown]);
  return waiting;
}

/** Whether a press of this got no answer and nobody has learned what came of it. */
export const useWaiting = (kind: string, about?: string): boolean => useWaitingOn([{ kind, ...(about === undefined ? {} : { about }) }]).length > 0;
