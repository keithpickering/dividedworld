/**
 * The store of landings: which plays a post must not draw yet, and which landing is running on it. A play that arrives
 * live is thrown at its post as a card, and until its landing has covered the post's row the post draws
 * without that play, so the effect appears under the card and not before it. This module holds that state and nothing
 * of how a landing looks or sounds: the one host a post mounts runs the timetable (`landing-beats.ts`) and reports
 * `shut`, `open` and `done` back here, and the post's drawing reads `state`.
 *
 * It is plain state with no React in it, kept per play store so every post of a page reads one board of landings. A
 * post has one host at a time, and a host starts one landing at a time, when it is ready: joined, framed, held by no
 * key and running nothing. A play beyond a post (on its character, thread or board) lands on every ready host that
 * reaches it, in a cascade by rank; when none is ready it waits for the first host whose turn comes while it is ready,
 * and runs on that one alone, so a play is never thrown twice at a reader who was not looking.
 *
 * `state(post)` is the same object until the post changes, which is what lets a subscriber compare by identity, and a
 * call that changes nothing changes nothing here either. The store makes no play store and calls nothing on the one
 * `landingsOf` is keyed by, so the type import below is the whole dependency.
 */
import type { Id } from '../data/api.ts';
import type { Plays } from './plays.ts';

export type LandingPhase = 'flying' | 'covered' | 'opened';

/** A play that arrived live. `home` is the post it was played on, or, `beyond`, the character, thread or board. */
export interface Arrival { readonly play: Id; readonly home: Id; readonly beyond: boolean; /** The post the caster pressed Play on, for the caster's own play. */ readonly own?: Id; /** With `own`: the play was already held by the store, so only a landing the store still holds live is upgraded; one that is not (already drawn by a plain read) is left alone. */ readonly upgrade?: true }

/** The landing running on a post. `index` is its place in a cascade, from 0; `lead` is whether it sounds the sting. */
export interface LandingRun { readonly play: Id; readonly index: number; readonly lead: boolean; readonly phase: LandingPhase }

/** What a post's drawing reads: the plays not to draw yet, and the landing running on it. */
export interface PostLanding { readonly withheld: ReadonlySet<Id>; readonly run: LandingRun | null }

export interface Landings {
  /** A post's host is on the page. `homes` are the ids a play beyond a post reaches this post by (its author, its thread, its board); `rank` orders hosts top to bottom, least first. Returns the way to leave. */
  join(post: Id, host: { readonly homes: readonly Id[]; readonly rank: number }): () => void;
  /**
   * The post's host is still there, and the ids a play beyond the post reaches it by, or its rank, have changed: a veil's own play changes the byline of the post it lands on (issue #2225).
   * It keeps its landing, its waiting plays, its framing and its holds. Only a waiting play whose home is no longer one of its homes goes, as that play is no longer drawn on the post.
   */
  rejoin(post: Id, host: { readonly homes: readonly Id[]; readonly rank: number }): void;
  framed(post: Id, framed: boolean): void;
  /** While any key holds a post, no landing starts on it. */
  hold(post: Id, key: string, held: boolean): void;
  arrive(arrival: Arrival, options?: { readonly again?: true }): void;
  shut(post: Id): void;
  open(post: Id): void;
  done(post: Id): void;
  state(post: Id): PostLanding;
  subscribe(post: Id, listener: () => void): () => void;
}

interface Host {
  homes: readonly Id[];
  rank: number;
  framed: boolean;
  readonly holds: Set<string>;
  run: LandingRun | null;
  /** Plays waiting for their turn, in arrival order. */
  queue: Id[];
}

const EMPTY: PostLanding = { withheld: new Set(), run: null };

function sameRun(a: LandingRun | null, b: LandingRun | null): boolean {
  if (a === null || b === null) return a === b;
  return a.play === b.play && a.index === b.index && a.lead === b.lead && a.phase === b.phase;
}

function sameState(a: PostLanding, b: PostLanding): boolean {
  if (a.withheld.size !== b.withheld.size || !sameRun(a.run, b.run)) return false;
  for (const p of b.withheld) if (!a.withheld.has(p)) return false;
  return true;
}

export function createLandings(): Landings {
  const hosts = new Map<Id, Host>();
  const states = new Map<Id, PostLanding>();
  const listeners = new Map<Id, Set<() => void>>();
  /** Plays waiting or running, and the posts each is on. */
  const live = new Map<Id, Set<Id>>();
  /**
   * Plays whose landing has ended everywhere it was, so a second copy of the same Act (the caster's answer and the
   * channel's) never lands twice. One id for each play that arrived live while the page was open: it grows as the play
   * store it is keyed by does, and goes with it.
   */
  const finished = new Set<Id>();

  /**
   * The post the caster pressed Play on, for each play that is the caster's own (issue #1833). On that post the play does not wait to be framed: the page has just
   * been scrolled to it, or it already is. A hold and a run in progress still stop it, and on any other post it waits as any play does. Gone with the play's last host.
   */
  const own = new Map<Id, Id>();

  /** The character, thread or board each live play beyond a post was played on. Gone with the play's last host. */
  const beyondOn = new Map<Id, Id>();

  const isReady = (h: Host): boolean => h.framed && h.holds.size === 0 && h.run === null;
  /** Whether `play` may start on `post`'s host now: ready, or free of holds and runs where it is the caster's own. */
  const readyFor = (post: Id, h: Host, play: Id): boolean => isReady(h) || (own.get(play) === post && h.holds.size === 0 && h.run === null);

  /** Recompute a post's state, and replace it and tell its listeners only if it is not what it was. */
  function refresh(post: Id): void {
    const h = hosts.get(post);
    let next: PostLanding;
    if (h === undefined) next = EMPTY;
    else {
      const withheld = new Set<Id>(h.queue);
      if (h.run !== null && h.run.phase === 'flying') withheld.add(h.run.play);
      next = { withheld, run: h.run };
    }
    if (sameState(states.get(post) ?? EMPTY, next)) return;
    if (next === EMPTY) states.delete(post); else states.set(post, next);
    const set = listeners.get(post);
    // A copy to iterate, checked against the live set, so a listener another one unsubscribed is not called.
    if (set !== undefined) for (const l of [...set]) if (set.has(l)) l();
  }

  function leaveHost(play: Id, post: Id): void {
    const on = live.get(play);
    if (on === undefined) return;
    on.delete(post);
    if (on.size === 0) { live.delete(play); own.delete(play); beyondOn.delete(play); finished.add(play); }
  }

  /** Start the next waiting play on a host that is ready. Returns the posts that changed. */
  function start(post: Id, touched: Set<Id>): void {
    const h = hosts.get(post);
    if (h === undefined || h.queue.length === 0) return;
    const at = h.queue.findIndex((q) => readyFor(post, h, q));
    if (at < 0) return;
    const [play] = h.queue.splice(at, 1);
    if (play === undefined) return;
    h.run = { play, index: 0, lead: true, phase: 'flying' };
    touched.add(post);
    // Its turn has come here: it leaves every other host it was waiting on, for good.
    for (const other of [...(live.get(play) ?? [])]) {
      if (other === post) continue;
      const o = hosts.get(other);
      if (o !== undefined) o.queue = o.queue.filter((q) => q !== play);
      leaveHost(play, other);
      touched.add(other);
    }
  }

  function settle(touched: Set<Id>): void {
    for (const post of [...touched]) refresh(post);
  }

  function endRun(post: Id, h: Host): void {
    if (h.run !== null) leaveHost(h.run.play, post);
    h.run = null;
  }

  const landings: Landings = {
    join(post, spec) {
      const before = hosts.get(post);
      // A post has one host at a time; one that joins over another takes its place, and the other's plays go with it.
      if (before !== undefined) for (const p of [...before.queue, ...(before.run === null ? [] : [before.run.play])]) leaveHost(p, post);
      const h: Host = { homes: spec.homes, rank: spec.rank, framed: false, holds: new Set(), run: null, queue: [] };
      hosts.set(post, h);
      refresh(post);
      return () => {
        if (hosts.get(post) !== h) return;
        for (const p of [...h.queue, ...(h.run === null ? [] : [h.run.play])]) leaveHost(p, post);
        hosts.delete(post);
        refresh(post);
      };
    },

    rejoin(post, spec) {
      const h = hosts.get(post);
      if (h === undefined) return;
      h.homes = spec.homes;
      h.rank = spec.rank;
      const reaches = (play: Id): boolean => { const on = beyondOn.get(play); return on === undefined || h.homes.includes(on); };
      const gone = h.queue.filter((q) => !reaches(q));
      h.queue = h.queue.filter(reaches);
      for (const play of gone) leaveHost(play, post);
      refresh(post);
    },

    framed(post, framed) {
      const h = hosts.get(post);
      if (h === undefined || h.framed === framed) return;
      h.framed = framed;
      const touched = new Set<Id>([post]);
      start(post, touched);
      settle(touched);
    },

    hold(post, key, held) {
      const h = hosts.get(post);
      if (h === undefined) return;
      if (held) { h.holds.add(key); return; }
      if (!h.holds.delete(key)) return;
      const touched = new Set<Id>([post]);
      start(post, touched);
      settle(touched);
    },

    arrive({ play, home, beyond, own: pressed, upgrade }, options) {
      if (upgrade === true && !live.has(play)) return;
      if (live.has(play)) {
        /* The channel's copy came first: the caster's own answer makes it the caster's, and it starts if it waits on the post pressed. */
        const on = live.get(play)!;
        if (pressed === undefined || own.has(play) || !on.has(pressed)) return;
        own.set(play, pressed);
        const touched = new Set<Id>();
        start(pressed, touched);
        settle(touched);
        return;
      }
      if (finished.has(play) && options?.again !== true) return;
      const touched = new Set<Id>();
      if (!beyond) {
        const h = hosts.get(home);
        if (h === undefined) return;
        finished.delete(play);
        if (pressed !== undefined) own.set(play, pressed);
        live.set(play, new Set([home]));
        h.queue.push(play);
        touched.add(home);
        start(home, touched);
        settle(touched);
        return;
      }
      const reached = [...hosts.entries()].filter(([, h]) => h.homes.includes(home));
      if (reached.length === 0) return;
      finished.delete(play);
      if (pressed !== undefined) own.set(play, pressed);
      beyondOn.set(play, home);
      const ready = reached.filter(([post, h]) => readyFor(post, h, play) && h.queue.length === 0).sort((a, b) => a[1].rank - b[1].rank);
      if (ready.length > 0) {
        live.set(play, new Set(ready.map(([post]) => post)));
        ready.forEach(([post, h], index) => { h.run = { play, index, lead: index === 0, phase: 'flying' }; touched.add(post); });
        settle(touched);
        return;
      }
      // None is ready, so none starts here: it waits, withheld, until its turn comes on one of them while it is ready.
      live.set(play, new Set(reached.map(([post]) => post)));
      for (const [post, h] of reached) { h.queue.push(play); touched.add(post); }
      if (pressed !== undefined) start(pressed, touched);
      settle(touched);
    },

    shut(post) {
      const h = hosts.get(post);
      if (h === undefined || h.run === null || h.run.phase !== 'flying') return;
      h.run = { ...h.run, phase: 'covered' };
      refresh(post);
    },

    open(post) {
      const h = hosts.get(post);
      if (h === undefined || h.run === null || h.run.phase === 'opened') return;
      h.run = { ...h.run, phase: 'opened' };
      refresh(post);
    },

    done(post) {
      const h = hosts.get(post);
      if (h === undefined || h.run === null) return;
      endRun(post, h);
      const touched = new Set<Id>([post]);
      start(post, touched);
      settle(touched);
    },

    state: (post) => states.get(post) ?? EMPTY,

    subscribe(post, listener) {
      let set = listeners.get(post);
      if (set === undefined) { set = new Set(); listeners.set(post, set); }
      // A wrapper, so one function subscribed twice is two subscriptions.
      const mine = (): void => listener();
      set.add(mine);
      return () => {
        const now = listeners.get(post);
        if (now === undefined) return;
        now.delete(mine);
        if (now.size === 0) listeners.delete(post);
      };
    },
  };
  return landings;
}

const byStore = new WeakMap<Plays, Landings>();

/** The landings of a play store: the same object each time for the same store, another for another. */
export function landingsOf(plays: Plays): Landings {
  let landings = byStore.get(plays);
  if (landings === undefined) { landings = createLandings(); byStore.set(plays, landings); }
  return landings;
}
