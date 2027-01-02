/**
 * The screens' addresses: a path, a query and a fragment, on the History API. Small on purpose: a
 * screen links with <Link>, reads where it is with useLocation(), and moves with navigate().
 *
 * No address carries the HUD's character or any of the player's characters but the one a page is
 * about (a profile's): an address is shared, bookmarked and sent as a Referer, and a character in
 * it would say which masks one browser plays (the web plan, "What could vary with a private fact").
 *
 * A route may load before it moves (the forum-load design, sections 1, 5, 6): the router starts the route's
 * loader and leaves the page, and the address bar, as they are until the answer lands, then changes them together.
 * It also holds the prefetch answers and the history cache of loaded pages, both in memory only. A rest or a focus reads a page
 * ahead only when no other read ahead is in flight (engine/ui/ahead.ts, the warm-reads design, section 4); a press reads at once.
 *
 * A move the board itself starts is told to the listeners of `useMoveStart` at the moment it goes ahead, apart from `OnMove`'s telling of
 * a move when it lands: the board's navigation click plays at the press, and a move that loads lands a while after it. A `navigate` is told
 * inside `go`, where the router commits to it (so a guard that holds it back tells nothing until `proceed` lets it through, and one that
 * returns false tells it at once); the board's Back and Forward are told when the popstate that answers them is let through. The history
 * is the browser's, so the router cannot tell a Back the board asked for from one the browser made except by marking the one it asked for:
 * `back()` and `forward()` each leave a mark that the next popstate takes, and a mark no popstate answers within OWN_POP_MS goes
 * (there was nowhere to go), so the browser's own next Back is silent. A guarded popstate carries its mark with it into `proceed`.
 * A move is told in one place only, so a press that also prefetched, a navigate that joined a prefetch and a reload that falls back to
 * `navigate` on a page that failed are each told once; `retry`, a landing, `stop`, a prefetch and an account change tell nothing.
 *
 * A sign-in's arrival (player.tsx) reads the page it goes to behind the screen and shows it with the account, in one commit: `prepare` runs a
 * route's loader with nothing drawn, waited on or cached, `target` says which address it should read, and `landAs` sets the account and shows
 * what was prepared (docs/plans/2026-12-29-one-move-in-design.md, section 3).
 *
 * A move whose screen's code file a release has taken away (release.ts) loads its address as a whole page. Only a move does: the address a
 * page opens on, a read ahead and a silent re-read never reload it, so a fresh page that fails too shows the error screen and cannot loop.
 */
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode, type Ref } from 'react';
import { failureKind } from './data/api.ts';
import { LOAD_LIMIT_MS, readAhead } from './ahead.ts';
import { draftsOnlyHere } from './composer/draft.ts';
import { pressesOnlyHere } from './data/unanswered.ts';
import { asksToLeave, codeFileFailed, openPage, releasedSince, reloadPage } from './release.ts';
import { clearRecent, safeStorage } from './frame/recent.ts';
import { SPLASH_BOARD_KEY } from './frame/splash/stored.ts';
import { GlassWaits, useShown, WAIT_LINE, waitsLit } from './wait.ts';

export interface Location {
  readonly path: string;
  readonly query: URLSearchParams;
  readonly hash: string;
  /** Reached by the browser's back or forward, whose own scroll restoration is left to it. */
  readonly popped: boolean;
  /**
   * The scroll the router brings back for a Back or Forward: where the entry was left. Absent on every other move, and on a Back to an entry whose
   * scroll it did not keep (one from before this document, or one let go of). A page that opens at a place of its own (a fragment, a linked row)
   * leaves the scroll alone while this is set, and the glass page holds it until the page is tall enough (engine/ui/glass/Page.tsx).
   */
  readonly restored?: number;
  /**
   * What the navigation carried in history.state: a choice a page should open with that no address may
   * hold (a character of the player's own). It stays in this browser's history; no server log or Referer sees it.
   */
  readonly state: unknown;
}

type Params = Readonly<Record<string, string>>;

/** What the router needs to know of a route; `Route` in routes.tsx is this and the screen. */
export interface RouteLike {
  readonly path: string;
  readonly load?: (args: { readonly params: Params; readonly query: URLSearchParams; readonly hash: string; readonly signal: AbortSignal }) => Promise<unknown>;
  readonly key?: (params: Params, query: URLSearchParams) => string;
}

/** The params of a path against a pattern, or null when it does not match. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const seg = p[i]!;
    if (seg.startsWith(':')) {
      /* A malformed escape (a hand-typed %E0%A4%A) is an address that matches nothing, never a blank page. */
      try { params[seg.slice(1)] = decodeURIComponent(a[i]!); } catch { return null; }
    } else if (seg !== a[i]) return null;
  }
  return params;
}

/** Why a load shows an error page in place of the screen. */
export type Failure = 'offline' | 'silent' | 'server' | 'broken' | 'find';

/** What the screens draw: the location, the document its route loaded, and whether a load failed. */
export interface Shown {
  readonly location: Location;
  readonly doc: unknown;
  /** False only before the document's first page has landed (a first address whose route loads). */
  readonly ready: boolean;
  readonly failure: Failure | null;
  readonly route: RouteLike | null;
  readonly key: string | null;
}

export interface Navigation {
  /**
   * The load a click is waiting on, for the meter and the cursor; null when none is out. `source` names what started it
   * (a Link's own id, or the name a caller gave `navigate`), so the control pressed can show the wait; null for a
   * navigation that named none (a Back or Forward, or a `navigate` with no source).
   */
  readonly pending: { readonly to: string; readonly startedAt: number; readonly source: string | null; /** A re-read of the shown page in place (the router's retry): no move, and Escape does not stop it. */ readonly silent: boolean } | null;
  /** How many reads a screen has handed to `track` that have not settled. */
  readonly tracking: number;
  /**
   * How the last load or tracked read ended, for the meter: `landed` (the page or the read arrived), `cancelled`
   * (Escape, or another click or a Back took its place) or `failed` (the page cannot be displayed or found, or a
   * tracked read rejected). `seq` rises with every one; null before the first.
   */
  readonly outcome: {
    readonly seq: number;
    readonly kind: 'landed' | 'cancelled' | 'failed';
    /** It landed behind the screen (a sign-in's arrival), so no `pending` came before it. */
    readonly behind?: boolean;
  } | null;
  /** A screen runs the meter for a read of its own within its key (a thread's next page). */
  readonly track: <T>(promise: Promise<T>) => Promise<T>;
}

interface Router {
  readonly location: Location;
  readonly shown: Shown;
  readonly navigate: (to: string, options?: NavigateOptions) => void;
  readonly retry: () => void;
  /** Stops a click's load that is out, as Escape and IE's Stop did; nothing while none is out or during a silent re-read (the browser toolbar's Stop). */
  readonly stop: () => void;
  /** Reads an address early through the gate and returns its withdraw; with `now` it reads at once, as a press does. */
  readonly prefetch: (to: string, options?: PrefetchOptions) => () => void;
  readonly navigation: Navigation;
  readonly attach: (routes: readonly RouteLike[]) => void;
  readonly setAccount: (id: string | null) => void;
  /** Register the one navigation guard (null takes it away); see `NavigationGuard`. */
  readonly setGuard: (guard: NavigationGuard | null) => void;
  /** Adds a listener of moves the board starts (its latest function is read from `ref.current`) and returns its removal. */
  readonly listen: (ref: { readonly current: OnStart }) => () => void;
  readonly moves: { readonly back: () => void; readonly forward: () => void; readonly reload: () => void };
  /**
   * Reads `to`'s page with nothing drawn, waited on or cached; `routes` is a table to take the loader from, and `account` the account it is
   * read for (the document shown is the answer where the router's account is that one already). It never rejects.
   */
  readonly prepare: (to: string, signal: AbortSignal, routes?: readonly RouteLike[], account?: string) => Promise<Prepared>;
  /** The address the player is going to: that of their own move that is out, else the address shown. */
  readonly target: () => string;
  /** The router's account changes to `account` and the prepared page is shown, in one commit. */
  readonly landAs: (account: string, prepared: Prepared) => boolean;
}

/** A page read behind the screen: what its route's load came to, for `landAs` to show. */
export interface Prepared {
  readonly to: string;
  readonly route: RouteLike | null;
  readonly key: string | null;
  readonly doc: unknown;
  readonly failure: Failure | null;
  /** A release took the screen's code file away: landing loads the address as a whole page. */
  readonly released?: true;
}

/**
 * Asked before an in-app move leaves the address shown (a link, `navigate`, Back or Forward). It returns false to let the move go, or true when it has taken
 * the move over (it is asking the reader), in which case it calls `proceed` if the reader leaves and nothing if they stay. A Back or Forward has
 * already moved the address: a guard that takes it over has the shown address put back, and `proceed` then moves to the address that was asked for.
 * One guard at a time; a move to the address already shown, and one the account change makes, are never asked.
 */
export type NavigationGuard = (proceed: () => void) => boolean;

export interface PrefetchOptions { readonly now?: boolean }

export interface NavigateOptions {
  readonly replace?: boolean;
  readonly state?: unknown;
  readonly afterAccountChange?: boolean;
  readonly source?: string;
  /**
   * The move follows an action that changed the page it goes to (a character made, then My characters): what was read ahead for that
   * address was read before the action, so it is given up, answered or still out, and the page is read afresh.
   */
  readonly fresh?: boolean;
  /** A press has already sounded the board's click for this move (one a press starts after the server answers), so the move says nothing of its own. */
  readonly clicked?: boolean;
}

/** What a move is told as: a `navigate`'s own, or the board's Back or Forward; none for a move the router makes that is told elsewhere or not at all. */
type StartBy = 'navigate' | 'back' | 'forward';

const RouterContext = createContext<Router | null>(null);

/**
 * A query as an address carries it: `?` and its text, or nothing when it is empty. It is read by its
 * text, since URLSearchParams.size is missing before Safari 17, where a test on it drops every query.
 */
export function searchOf(query: URLSearchParams): string {
  const text = String(query);
  return text ? `?${text}` : '';
}

/** A location's path and query, without its fragment: the address a link back to it is given. */
export function addressOf(l: Pick<Location, 'path' | 'query'>): string {
  return l.path + searchOf(l.query);
}

/*
 * A history entry of a route that loads carries { kb: entry key, state: the page's own state }, so the router
 * can find that entry's cached document again on Back. An entry of any other route carries the state as given,
 * and Location.state reads through either.
 */
interface Wrapped { readonly kb: string; readonly state: unknown }
const unwrap = (raw: unknown): { readonly kb: string | null; readonly state: unknown } => {
  if (typeof raw === 'object' && raw !== null && typeof (raw as Wrapped).kb === 'string' && 'state' in raw) return { kb: (raw as Wrapped).kb, state: (raw as Wrapped).state };
  return { kb: null, state: raw };
};
const wrap = (entry: string | null, state: unknown): unknown => (entry ? ({ kb: entry, state: state ?? null } satisfies Wrapped) : state ?? null);

const read = (w: Window, popped = false, restored?: number): Location => ({ path: w.location.pathname, query: new URLSearchParams(w.location.search), hash: w.location.hash.replace(/^#/, ''), popped, ...(restored !== undefined ? { restored } : {}), state: unwrap(w.history.state).state });

/**
 * Told of every move, from the location shown to the one about to be: `from` is null for the
 * document's first. It is called before the screens change, so the page moved from is still drawn
 * and can be measured (the glass's Back keeps the board's place this way, engine/ui/glass/back.ts).
 * A move that loads is told when its load lands, never at the click. A popstate is told as it arrives,
 * before the browser restores the scroll of the entry it reached.
 */
export type OnMove = (from: Location | null, to: Location) => void;

/**
 * How long the pointer rests on a link before its page is read early. A rest reads through the gate in ahead.ts, which lets one
 * read ahead be in flight at a time in the document, so the connection that is left serves a click (the warm-reads design,
 * section 4); a press reads at once and never waits.
 */
const REST_MS = 100;
export { LOAD_LIMIT_MS };
const PREFETCH_KEPT_MS = 30_000;
const ENTRY_KEPT_MS = 5 * 60_000;
const ENTRIES_MAX = 20;
const PREFETCHES_MAX = 20;

interface Pending { readonly id: number; readonly to: string; readonly controller: AbortController; readonly startedAt: number; account: string | null | undefined; readonly popped: boolean; readonly initial: boolean; readonly silent: boolean; readonly joined: string | null; readonly source: string | null; readonly req: Request }
interface Prefetched { readonly promise: Promise<unknown>; readonly controller: AbortController; readonly timer: ReturnType<typeof setTimeout>; settledAt: number | null }
interface Entry { doc: unknown; scrollY: number; at: number }
type Outcome = { readonly kind: 'doc'; readonly doc: unknown } | { readonly kind: 'failure'; readonly failure: Failure } | { readonly kind: 'aborted' } | { readonly kind: 'released' };
interface Request { readonly full: string; readonly replace?: boolean; readonly state?: unknown; readonly popped: boolean; readonly kb: string | null; readonly initial?: boolean; readonly silent?: boolean; readonly afterAccountChange?: boolean; readonly source?: string }

/** The same route, or two that share one loader (My characters and Edit profile): with the same key they are one document. */
const sameRoute = (a: RouteLike | null, b: RouteLike): boolean => a === b || (a?.load !== undefined && a.load === b.load);

const keyOf = (route: RouteLike, params: Params, query: URLSearchParams, path: string): string => (route.key ? route.key(params, query) : path + searchOf(query));

/** Starts a route's loader; a loader that throws before it returns a promise is a load that failed. */
function invoke(route: RouteLike, url: URL, params: Params, signal: AbortSignal): Promise<unknown> {
  try {
    return route.load!({ params, query: new URLSearchParams(url.search), hash: url.hash.replace(/^#/, ''), signal });
  } catch (e) {
    return Promise.reject(e);
  }
}

/**
 * What a load that rejected comes to: a failure, or, where `reload` is allowed and a release has taken the screen's code file away, a load of
 * the whole page. Words the device would not keep are on this page alone: it keeps them, and shows the error screen.
 */
function failedLoad(w: Window, error: unknown, signal: AbortSignal, reload: boolean): Promise<Outcome> {
  const failed: Outcome = { kind: 'failure', failure: failureKind(error) };
  if (!reload || !codeFileFailed(error)) return Promise.resolve(failed);
  return releasedSince(w, signal).then((released) => (released && !draftsOnlyHere() && !pressesOnlyHere() ? { kind: 'released' } : failed));
}

/** The router over the window's own history. */
export function RouterProvider({ children, window: w = globalThis.window, onMove }: { readonly children: ReactNode; readonly window?: Window; readonly onMove?: OnMove }) {
  const [shown, setShown] = useState<Shown>(() => ({ location: read(w), doc: undefined, ready: false, failure: null, route: null, key: null }));
  const [pending, setPending] = useState<Navigation['pending']>(null);
  const [tracking, setTracking] = useState(0);
  const [outcome, setOutcome] = useState<Navigation['outcome']>(null);
  const report = useCallback((kind: NonNullable<Navigation['outcome']>['kind'], behind?: boolean) => setOutcome((o) => ({ seq: (o?.seq ?? 0) + 1, kind, behind })), []);
  /* What is shown, for the next move's `from`, and the latest onMove, so a new one does not re-subscribe. */
  const shownRef = useRef(shown);
  const entryRef = useRef<string | null>(unwrap(w.history.state).kb);
  const pendingRef = useRef<Pending | null>(null);
  const guardRef = useRef<NavigationGuard | null>(null);
  const setGuard = useCallback((g: NavigationGuard | null) => { guardRef.current = g; }, []);
  const goRef = useRef<(to: string, options: NavigateOptions | undefined, as: StartBy | null) => void>(() => undefined);
  const listeners = useRef(new Set<{ readonly current: OnStart }>());
  const listen = useCallback((ref: { readonly current: OnStart }) => { listeners.current.add(ref); return () => { listeners.current.delete(ref); }; }, []);
  /* Told from a copy, so a listener that unmounts another mid-telling skips nobody; with no listener a move does nothing here. */
  const tell = useCallback((start: MoveStart) => { if (listeners.current.size) for (const l of [...listeners.current]) l.current(start); }, []);
  /* The marks the board's own Back and Forward leave for the popstates that answer them, oldest first, each with the timer that forgets it. */
  const ownPops = useRef<{ readonly by: 'back' | 'forward'; readonly timer: ReturnType<typeof setTimeout> }[]>([]);
  /* What the popstate a Leave causes was asked as, when the board's own Back or Forward was held by the guard. */
  const allowBy = useRef<'back' | 'forward' | null>(null);
  /* The DOM event inside which the pending load began, if any: the same keydown that began a load (Esc to go Back) must not also stop it. */
  const startedBy = useRef<Event | undefined>(undefined);
  const routesRef = useRef<readonly RouteLike[]>([]);
  /* undefined until the first account is heard of: that one is the account the first loads ran under. */
  const accountRef = useRef<string | null | undefined>(undefined);
  const told = useRef(false);
  const prefetched = useRef(new Map<string, Prefetched>());
  /* The withdraw of the read most recently left waiting at the gate, so a drop of the prefetches leaves nothing waiting. */
  const waitingWithdraw = useRef<() => void>(() => undefined);
  const cache = useRef(new Map<string, Entry>());
  const restore = useRef<number | null>(null);
  const sequence = useRef(0);
  const initialStarted = useRef(false);
  const moved = useRef(onMove);
  moved.current = onMove;

  const routeFor = useCallback((path: string): { readonly route: RouteLike; readonly params: Params } | null => {
    for (const route of routesRef.current) {
      const params = match(route.path, path);
      if (params) return { route, params };
    }
    return null;
  }, []);
  const newEntry = () => `${Date.now().toString(36)}-${++sequence.current}`;
  /*
   * Where each entry sits in this document's history, relative to the first (a push is the one after the entry it left), so a Back or Forward a guard
   * stops can be undone with history.go(delta). An entry reached before this document's first one, or after a move whose place was lost, has none.
   */
  const positions = useRef(new Map<string, number>());
  const posRef = useRef<number | null>(0);
  const placed = (entry: string, push: boolean) => {
    const at = push && posRef.current !== null ? posRef.current + 1 : posRef.current;
    if (at === null) positions.current.delete(entry); else positions.current.set(entry, at);
    posRef.current = at;
  };
  /* The popstate that undoes a guarded one is not a move; the one that follows a Leave is not asked again. */
  const undoing = useRef(false);
  const allowPop = useRef(false);
  /* The shown entry's scroll and the time it was left, so Back finds where the reader was. */
  const leave = useCallback(() => {
    const e = entryRef.current ? cache.current.get(entryRef.current) : undefined;
    if (e) { e.scrollY = w.scrollY; e.at = Date.now(); }
    /*
     * A prefetch bridges a pointer's rest and the click that follows it. Once the reader has moved, what was read early is of before the
     * move (a page's address read at a hover, and moved to again after a visit elsewhere, would show the page as it was), so the answered
     * ones go; those still being read are another link's, and the move's own load has already taken the one it joined.
     */
    for (const [k, p] of prefetched.current) {
      if (p.settledAt !== null) { clearTimeout(p.timer); prefetched.current.delete(k); }
    }
  }, [w]);
  const remember = useCallback((entry: string, doc: unknown) => {
    cache.current.delete(entry);
    cache.current.set(entry, { doc, scrollY: 0, at: Date.now() });
    while (cache.current.size > ENTRIES_MAX) cache.current.delete(cache.current.keys().next().value as string);
  }, []);
  const commit = useCallback((next: Shown, entry: string | null, tell = true) => {
    if (tell) moved.current?.(shownRef.current.location, next.location);
    shownRef.current = next;
    entryRef.current = entry;
    setShown(next);
  }, []);
  /* A prefetch is kept by its address and the account it was made under. */
  const prefetchKey = (address: string) => `${accountRef.current ?? ''}|${address}`;
  /*
   * Stops the pending load. A Back that was loading has already moved the address bar to its target; stopping
   * it puts the bar back on the page still shown by replacing the target's entry with the shown page's address
   * and state, under the shown page's key. That keeps the stack the length it is, pushes nothing, and leaves bar
   * and page agreeing; history.go(delta) would need each entry's index, which nothing here tracks, and would
   * itself raise a popstate. The target entry is the one given up. A popstate that cancels (`restoreBar` false)
   * has been moved by the browser to a new entry, which must not be written over.
   */
  const cancelPending = useCallback((restoreBar = true) => {
    const p = pendingRef.current;
    if (!p) return;
    pendingRef.current = null;
    startedBy.current = undefined;
    p.controller.abort();
    setPending(null);
    report('cancelled');
    if (p.popped && restoreBar && entryRef.current) {
      const l = shownRef.current.location;
      w.history.replaceState(wrap(entryRef.current, l.state), '', addressOf(l) + (l.hash ? `#${l.hash}` : ''));
    }
  }, [w, report]);
  /* A silent re-read of the shown page (the router's retry) that is out now, if one is. */
  const refreshOut = (): boolean => { const p = pendingRef.current; return !!p && p.silent && !p.initial && !p.popped; };
  const retryRef = useRef<() => void>(() => undefined);
  const takePrefetch = useCallback((address: string): Promise<unknown> | null => {
    const k = `${accountRef.current ?? ''}|${address}`;
    const e = prefetched.current.get(k);
    if (!e) return null;
    if (e.settledAt === null || Date.now() - e.settledAt < PREFETCH_KEPT_MS) return e.promise;
    prefetched.current.delete(k);
    return null;
  }, []);

  /* The history entry a load ends on: the one the browser is at for a Back or a first load, else its own. */
  const enter = useCallback((req: Request): string => {
    const entry = req.kb ?? newEntry();
    const url = new URL(req.full, w.location.href);
    const state = req.popped || req.initial ? unwrap(w.history.state).state : req.state;
    if (req.popped || req.initial) w.history.replaceState(wrap(entry, state), '', req.full);
    else if (req.replace || url.pathname + url.search + url.hash === w.location.pathname + w.location.search + w.location.hash) { w.history.replaceState(wrap(entry, state), '', req.full); placed(entry, false); }
    else { w.history.pushState(wrap(entry, state), '', req.full); placed(entry, true); }
    return entry;
  }, [w]);

  /* A load lands: the history entry first, then the new location and its document in one state update. */
  const land = useCallback((req: Request, found: { readonly route: RouteLike; readonly params: Params }, outcome: Outcome & { readonly kind: 'doc' | 'failure' }) => {
    const entry = enter(req);
    leave();
    /* An older entry that is loaded again still gets the scroll it was left at. */
    const before = req.popped ? cache.current.get(entry)?.scrollY : undefined;
    const location = read(w, req.popped, before);
    const ok = outcome.kind === 'doc';
    if (ok) remember(entry, outcome.doc);
    if (before !== undefined) restore.current = before;
    commit({ location, doc: ok ? outcome.doc : undefined, ready: true, failure: ok ? null : outcome.failure, route: found.route, key: ok ? keyOf(found.route, found.params, location.query, location.path) : null }, entry, !req.initial && !req.silent);
  }, [w, enter, leave, remember, commit]);

  /*
   * The whole page is loaded at the address moved to. The entry is made first and that is what reloads, so Back, and what the move carried,
   * are as after any move. The wait stays shown until the page goes. Work begun while the load was out is the guard's to ask about, as it
   * would be at the press: the move is then stopped, and Leave makes it again. Work that only the browser's question stands for is asked
   * about with nothing moved yet, so Stay leaves the page and its address as they were; Leave opens the bare address, so what the move carried
   * and the glass's board place are not kept there (the browser's Back is). A Back that is stopped leaves the shown address on
   * the entry it went to (`cancelPending`), so what is made in its place replaces that one.
   */
  const reopen = useCallback((req: Request) => {
    const state = req.popped ? unwrap(w.history.state).state : req.state;
    const replace = req.popped || !!req.replace;
    if (!req.afterAccountChange && guardRef.current?.(() => goRef.current(req.full, { replace, state, source: req.source }, null))) { cancelPending(); return; }
    if (asksToLeave(w)) { cancelPending(); openPage(w, req.full, replace); return; }
    pendingRef.current = null;
    startedBy.current = undefined;
    enter(req);
    moved.current?.(shownRef.current.location, read(w, req.popped));
    reloadPage(w);
  }, [w, enter, cancelPending]);

  const startLoad = useCallback((req: Request, found: { readonly route: RouteLike; readonly params: Params }) => {
    cancelPending();
    const url = new URL(req.full, w.location.href);
    const address = url.pathname + url.search;
    const id = ++sequence.current;
    const controller = new AbortController();
    const startedAt = Date.now();
    const joined = takePrefetch(address);
    startedBy.current = w.event;
    pendingRef.current = { id, to: req.full, controller, startedAt, account: accountRef.current, popped: req.popped, initial: !!req.initial, silent: !!req.silent, joined: joined ? prefetchKey(address) : null, source: req.source ?? null, req };
    setPending({ to: req.full, startedAt, source: req.source ?? null, silent: !!req.silent });
    const promise = joined ?? invoke(found.route, url, found.params, controller.signal);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = new Promise<Outcome>((resolve) => {
      controller.signal.addEventListener('abort', () => resolve({ kind: 'aborted' }));
      timer = setTimeout(() => { resolve({ kind: 'failure', failure: 'silent' }); controller.abort(); }, LOAD_LIMIT_MS);
      promise.then((doc) => resolve(doc === null ? { kind: 'failure', failure: 'find' } : { kind: 'doc', doc }), (error: unknown) => {
        void failedLoad(w, error, controller.signal, !req.initial && !req.silent).then(resolve);
      });
    });
    void outcome.then((o) => {
      clearTimeout(timer);
      const p = pendingRef.current;
      if (p?.id !== id || o.kind === 'aborted' || p.account !== accountRef.current) return;
      if (o.kind === 'released') { reopen(req); return; }
      pendingRef.current = null;
      startedBy.current = undefined;
      setPending(null);
      report(o.kind === 'doc' ? 'landed' : 'failed');
      land(req, found, o);
    });
  }, [w, cancelPending, takePrefetch, land, reopen, report]);

  /*
   * The document's first move is told in a layout effect: a parent's passive effect runs after its
   * children's, so a screen that moves as it mounts (sign-in, for a reader already signed in) would
   * otherwise be told before it, and the first move would name the address it moved to. A layout
   * effect runs once the page is in the document and before every passive effect, a child's
   * included; a screen that moved in a layout effect of its own would still come first, and none does.
   */
  useLayoutEffect(() => {
    /* The first entry is keyed too, so its scroll is kept like every other. */
    const entry = entryRef.current ?? newEntry();
    entryRef.current = entry;
    if (!positions.current.has(entry)) positions.current.set(entry, 0);
    posRef.current = positions.current.get(entry) ?? 0;
    w.history.replaceState(wrap(entry, unwrap(w.history.state).state), '');
    if (!cache.current.has(entry)) remember(entry, undefined);
    if (!told.current) { told.current = true; moved.current?.(null, shownRef.current.location); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* The scroll a Back restored from memory, set once the page it belongs to is drawn. */
  useLayoutEffect(() => {
    if (restore.current === null) return;
    const y = restore.current;
    restore.current = null;
    w.scrollTo(0, y);
  }, [shown, w]);
  /* The browser would restore a scroll before the page it belongs to is drawn, so the router does it. */
  useEffect(() => {
    let before: ScrollRestoration | undefined;
    try { before = w.history.scrollRestoration; w.history.scrollRestoration = 'manual'; } catch { /* a window without it */ }
    return () => { try { if (before) w.history.scrollRestoration = before; } catch { /* as above */ } };
  }, [w]);
  /* A click's load that may be stopped: one is out and it is not a silent re-read. Escape and the toolbar's Stop share it. */
  const stoppable = (): boolean => !!pendingRef.current && !pendingRef.current.silent;
  const stop = useCallback(() => { if (stoppable()) cancelPending(); }, [cancelPending]);
  /* Escape stops a pending load, as IE's Stop did. It is not the router's in a text field or over a modal, and it is not consumed. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !stoppable()) return;
      if (startedBy.current === e) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      if (w.document.querySelector('[aria-modal="true"], dialog[open]')) return;
      cancelPending();
    };
    w.addEventListener('keydown', onKey);
    return () => w.removeEventListener('keydown', onKey);
  }, [w, cancelPending]);

  useEffect(() => {
    const onPop = () => {
      const kb = unwrap(w.history.state).kb;
      posRef.current = kb ? positions.current.get(kb) ?? null : null;
      if (undoing.current) { undoing.current = false; return; }
      const guard = guardRef.current;
      const allowed = allowPop.current;
      allowPop.current = false;
      const mark = ownPops.current.shift();
      if (mark) clearTimeout(mark.timer);
      const by = allowed ? allowBy.current : mark?.by ?? null;
      allowBy.current = null;
      if (guard && !allowed) {
        const popped = w.location.pathname + w.location.search + w.location.hash;
        const l = shownRef.current.location;
        const shownAt = addressOf(l) + (l.hash ? `#${l.hash}` : '');
        const poppedAt = posRef.current;
        const shownPos = entryRef.current ? positions.current.get(entryRef.current) ?? null : null;
        const delta = poppedAt !== null && shownPos !== null && poppedAt !== shownPos ? shownPos - poppedAt : null;
        const proceed = () => {
          if (delta === null) { goRef.current(popped, undefined, by); return; }
          allowPop.current = true;
          allowBy.current = by;
          w.history.go(-delta);
        };
        if (popped !== shownAt && guard(proceed)) {
          /* The reader is being asked: the address goes back to the entry shown, by the way it left; where that is not known, to a new entry for it. */
          if (delta !== null) { undoing.current = true; w.history.go(delta); }
          else { const entry = newEntry(); w.history.pushState(wrap(entry, undefined), '', shownAt); placed(entry, true); }
          return;
        }
      }
      if (by) tell({ from: shownRef.current.location, to: w.location.pathname + w.location.search + w.location.hash, by, replace: false, afterAccountChange: false, clicked: false });
      const location = read(w, true);
      const found = routeFor(location.path);
      const sh = shownRef.current;
      const refreshing = refreshOut();
      cancelPending(false);
      const key = found ? keyOf(found.route, found.params, location.query, location.path) : null;
      const same = !!found && sh.ready && !sh.failure && sameRoute(sh.route, found.route) && sh.key === key;
      if (!found?.route.load || same) {
        leave();
        const kept = kb ? cache.current.get(kb)?.scrollY : undefined;
        restore.current = kept ?? null;
        commit({ location: read(w, true, kept), doc: same ? sh.doc : undefined, ready: true, failure: null, route: found?.route ?? null, key }, kb);
        report('landed');
        if (refreshing && same) retryRef.current();
        return;
      }
      const cached = kb ? cache.current.get(kb) : undefined;
      if (cached && Date.now() - cached.at < ENTRY_KEPT_MS) {
        leave();
        restore.current = cached.scrollY;
        commit({ location: read(w, true, cached.scrollY), doc: cached.doc, ready: true, failure: null, route: found.route, key }, kb);
        report('landed');
        return;
      }
      startLoad({ full: w.location.pathname + w.location.search + w.location.hash, popped: true, kb }, found);
    };
    w.addEventListener('popstate', onPop);
    return () => w.removeEventListener('popstate', onPop);
  }, [w, routeFor, cancelPending, leave, commit, startLoad, report]);

  /* `as` is what the move is told as: a `navigate` by default, a Back or Forward when a guard held one and its proceed re-makes it here, none for a retry. */
  const go = useCallback((to: string, options: NavigateOptions | undefined, as: StartBy | null) => {
    // An in-app navigation never leaves the site: an address that resolves elsewhere (a stray `next`,
    // a link built from text) is the index. A <Link> to another site is left to the browser instead.
    let url = new URL(to, w.location.href);
    if (url.origin !== w.location.origin) url = new URL('/', w.location.href);
    const full = url.pathname + url.search + url.hash;
    const found = routeFor(url.pathname);
    const sh = shownRef.current;
    if (as) tell({ from: sh.location, to: full, by: as, replace: !!options?.replace, afterAccountChange: !!options?.afterAccountChange, clicked: !!options?.clicked });
    const query = new URLSearchParams(url.search);
    const key = found ? keyOf(found.route, found.params, query, url.pathname) : null;
    const same = !!found && sh.ready && !sh.failure && sameRoute(sh.route, found.route) && sh.key === key;
    if (found?.route.load && !same) {
      if (options?.fresh) {
        const ahead = prefetchKey(url.pathname + url.search);
        const early = prefetched.current.get(ahead);
        if (early) { clearTimeout(early.timer); early.controller.abort(); prefetched.current.delete(ahead); }
      }
      startLoad({ full, replace: options?.replace, state: options?.state, popped: false, kb: null, afterAccountChange: options?.afterAccountChange, source: options?.source }, found);
      return;
    }
    /* A route with no loader, or a move within its key, moves at once. */
    const refreshing = refreshOut();
    cancelPending();
    const entry = newEntry();
    const state = wrap(entry, options?.state);
    if (options?.replace || full === w.location.pathname + w.location.search + w.location.hash) { w.history.replaceState(state, '', full); placed(entry, false); }
    else { w.history.pushState(state, '', full); placed(entry, true); }
    /* The address has moved and the page has not: pushState scrolls nothing and draws nothing. */
    leave();
    remember(entry, same ? sh.doc : undefined);
    commit({ location: read(w), doc: same ? sh.doc : undefined, ready: true, failure: null, route: found?.route ?? null, key }, entry);
    report('landed');
    /* A re-read of the shown document that was out was read for the address left; it is asked again for the address now shown (its document is the same key's). */
    if (refreshing && same) retryRef.current();
  }, [w, routeFor, startLoad, cancelPending, leave, remember, commit, report]);
  goRef.current = go;
  const guarded = useCallback((to: string, options?: NavigateOptions, as: StartBy | null = 'navigate') => {
    const guard = guardRef.current;
    if (guard && !options?.afterAccountChange) {
      const url = new URL(to, w.location.href);
      const same = url.pathname + url.search + url.hash === w.location.pathname + w.location.search + w.location.hash;
      if (url.origin === w.location.origin && !same && guard(() => goRef.current(to, options, as))) return;
    }
    go(to, options, as);
  }, [w, go]);
  const navigate = useCallback((to: string, options?: NavigateOptions) => guarded(to, options), [guarded]);

  /*
   * Reads the shown address again. A page that failed is tried as a move; a page that is shown (its screen has done something that changes
   * its document, a Turn, an invite) is read again in place, silently: the old page stays drawn until the new document lands, no move is
   * told, Escape does not stop it, and the address's entry is replaced. A route with no loader has nothing to read, and moves as before.
   */
  const retry = useCallback(() => {
    const sh = shownRef.current;
    const l = sh.location;
    const full = addressOf(l) + (l.hash ? `#${l.hash}` : '');
    const found = routeFor(l.path);
    if (found?.route.load && sh.ready && !sh.failure) {
      /* What was read ahead for this address is of before the action: the page is read afresh. */
      const ahead = prefetchKey(l.path + searchOf(l.query));
      const early = prefetched.current.get(ahead);
      if (early) { clearTimeout(early.timer); early.controller.abort(); prefetched.current.delete(ahead); }
      startLoad({ full, replace: true, state: l.state, popped: false, kb: null, silent: true }, found);
      return;
    }
    guarded(full, { replace: true }, null);
  }, [guarded, routeFor, startLoad]);
  /* The board's Refresh: told as a move, then exactly a retry. */
  const reload = useCallback(() => {
    const l = shownRef.current.location;
    tell({ from: l, to: addressOf(l) + (l.hash ? `#${l.hash}` : ''), by: 'reload', replace: true, afterAccountChange: false, clicked: false });
    retry();
  }, [retry, tell]);
  /* Back and Forward use the history as ever; the router marks the popstate that answers, which a mark nothing answers in OWN_POP_MS forgets. */
  const ownMove = useCallback((by: 'back' | 'forward') => {
    const mark = { by, timer: setTimeout(() => { ownPops.current = ownPops.current.filter((m) => m !== mark); }, OWN_POP_MS) };
    ownPops.current.push(mark);
    if (by === 'back') w.history.back(); else w.history.forward();
  }, [w]);
  const moves = useMemo(() => ({ back: () => ownMove('back'), forward: () => ownMove('forward'), reload: () => reload() }), [ownMove, reload]);
  useEffect(() => () => { for (const m of ownPops.current) clearTimeout(m.timer); ownPops.current = []; }, []);

  retryRef.current = retry;

  const prefetch = useCallback((to: string, options?: PrefetchOptions): (() => void) => {
    const none = () => undefined;
    const url = new URL(to, w.location.href);
    if (url.origin !== w.location.origin) return none;
    const found = routeFor(url.pathname);
    if (!found?.route.load) return none;
    /* An address that is the document already shown (a move the router makes without a read) needs nothing read ahead. */
    const sh = shownRef.current;
    if (sh.ready && !sh.failure && sameRoute(sh.route, found.route) && sh.key === keyOf(found.route, found.params, url.searchParams, url.pathname)) return none;
    const address = url.pathname + url.search;
    /*
     * The address the load that is out reads (a key chose a link, and the focus resting on it asks for it again; Enter on a focused link):
     * that load is its read, so none is made beside it (#1889). Asked again when a waiting read gets its turn, as the move may have begun since.
     */
    const loading = () => { const p = pendingRef.current; if (!p) return false; const out = new URL(p.to, w.location.href); return out.pathname + out.search === address; };
    if (loading() || takePrefetch(address)) return none;
    /* The read itself. The entry is made when it starts, never while it waits at the gate, so a waiting address is not held. */
    const begin = (): Promise<unknown> => {
      /* Out by the time a waiting read gets its turn (a move began), or held (a press read it): nothing is read twice. */
      if (loading()) return Promise.resolve();
      const held = prefetched.current.get(prefetchKey(address));
      if (held) return held.promise;
      /* Entries answered and left unused for the kept time go, and the oldest past the cap are given up. */
      for (const [k, e] of prefetched.current) {
        if (e.settledAt !== null && Date.now() - e.settledAt >= PREFETCH_KEPT_MS) { clearTimeout(e.timer); prefetched.current.delete(k); }
      }
      while (prefetched.current.size >= PREFETCHES_MAX) {
        const [k, e] = prefetched.current.entries().next().value as [string, Prefetched];
        clearTimeout(e.timer); e.controller.abort(); prefetched.current.delete(k);
      }
      const key = prefetchKey(address);
      /*
       * An entry dropped while its read is in flight (the cap, a drop of the prefetches) leaves the gate held until that request settles or
       * LOAD_LIMIT_MS: on purpose, since no signal reaches the request (the design, section 4) and its connection is still busy.
       */
      const controller = new AbortController();
      const promise = invoke(found.route, url, found.params, controller.signal);
      /* Past the limit it is aborted and, if it never answered (a loader that ignores its signal), forgotten. */
      const timer = setTimeout(() => { controller.abort(); if (prefetched.current.get(key) === entry && entry.settledAt === null) prefetched.current.delete(key); }, LOAD_LIMIT_MS);
      const entry: Prefetched = { promise, controller, timer, settledAt: null };
      prefetched.current.set(key, entry);
      promise.then(() => { clearTimeout(timer); entry.settledAt = Date.now(); }, () => { clearTimeout(timer); if (prefetched.current.get(key) === entry) prefetched.current.delete(key); });
      return promise;
    };
    if (options?.now) { begin().catch(() => undefined); return none; }
    const withdraw = readAhead(begin);
    waitingWithdraw.current = withdraw;
    return withdraw;
  }, [w, routeFor, takePrefetch]);

  const dropPrefetches = useCallback((except?: string | null) => {
    /* The read that waits at the gate was asked for before the drop (and perhaps another account): it is given up. */
    waitingWithdraw.current();
    waitingWithdraw.current = () => undefined;
    for (const [k, e] of prefetched.current) {
      if (k === except) continue;
      clearTimeout(e.timer); e.controller.abort(); prefetched.current.delete(k);
    }
  }, []);
  const beginInitial = useCallback(() => {
    if (initialStarted.current || shownRef.current.ready || pendingRef.current) return;
    initialStarted.current = true;
    const l = shownRef.current.location;
    const found = routeFor(l.path);
    if (found?.route.load) startLoad({ full: l.path + searchOf(l.query) + (l.hash ? `#${l.hash}` : ''), popped: false, kb: entryRef.current, initial: true }, found);
  }, [routeFor, startLoad]);
  /*
   * A different account empties every cache, stops the load in flight (it was asked for the earlier account and
   * may carry its data) and takes the shown document off the same-key shortcut, so no move reuses or remembers it.
   * The first account the router hears of is only recorded. A first load that is stopped is started again.
   */
  const setAccount = useCallback((id: string | null) => {
    if (accountRef.current === id) return;
    const first = accountRef.current === undefined;
    accountRef.current = id;
    if (first) {
      if (pendingRef.current) pendingRef.current.account = id;
      /* What was prefetched before the account was known may carry no one's data, or another's; the load that joined one keeps it. */
      dropPrefetches(pendingRef.current?.joined);
      return;
    }
    const was = pendingRef.current;
    cancelPending(false);
    dropPrefetches();
    cache.current.clear();
    shownRef.current = { ...shownRef.current, key: null };
    if (was?.initial) { initialStarted.current = false; beginInitial(); return; }
    /*
     * A move made by an act that changes the account itself (signing out, then going to the index) is the new account's move, whichever
     * of the two the router hears first: it is asked again under the new account, not dropped with a click made under the old one.
     */
    if (was?.req.afterAccountChange && !was.popped) {
      const moved = routeFor(new URL(was.req.full, w.location.href).pathname);
      if (moved?.route.load) { startLoad(was.req, moved); return; }
    }
    /* A Back or Forward that was loading is asked again for the address the browser is at, under the new account. */
    if (was?.popped) {
      const found = routeFor(w.location.pathname);
      if (found?.route.load) { startLoad({ full: w.location.pathname + w.location.search + w.location.hash, popped: true, kb: unwrap(w.history.state).kb, silent: true }, found); return; }
    }
    /*
     * The shown document was read for the earlier account: read it again for this one, in place. A second change heard while a read is
     * still out for the first finds the document already off the screen (`ready` false) and nothing shown to read again; the read just
     * stopped is the page's way back, so it is asked again under the newest account, or the page would stay blank for good.
     */
    const sh = shownRef.current;
    if (!sh.ready && was?.req.replace && !was.popped && !was.initial) {
      const again = routeFor(new URL(was.req.full, w.location.href).pathname);
      if (again?.route.load) { startLoad(was.req, again); return; }
    }
    const found = sh.ready ? routeFor(sh.location.path) : null;
    if (found?.route.load) {
      /* Not drawn under the new account until the read lands; a read is not a move, so onMove is not told. */
      commit({ ...sh, doc: undefined, ready: false, failure: null }, entryRef.current, false);
      startLoad({ full: addressOf(sh.location) + (sh.location.hash ? `#${sh.location.hash}` : ''), replace: true, state: sh.location.state, popped: false, kb: null, silent: true }, found);
    }
  }, [w, cancelPending, dropPrefetches, beginInitial, routeFor, startLoad, commit]);

  /* Leaving the page: nothing stays out, and a second run of the effects (StrictMode) starts the first load again. */
  useEffect(() => () => {
    cancelPending(false);
    dropPrefetches();
    initialStarted.current = false;
  }, [cancelPending, dropPrefetches]);

  const prepare = useCallback((to: string, signal: AbortSignal, routes?: readonly RouteLike[], account?: string): Promise<Prepared> => {
    let url = new URL(to, w.location.href);
    if (url.origin !== w.location.origin) url = new URL('/', w.location.href);
    const found = routeFor(url.pathname);
    const key = found ? keyOf(found.route, found.params, url.searchParams, url.pathname) : null;
    const page = { to: url.pathname + url.search + url.hash, route: found?.route ?? null, key };
    const of = (doc: unknown, failure: Failure | null): Prepared => ({ ...page, doc, failure });
    const sh = shownRef.current;
    if (account !== undefined && accountRef.current === account && found && sh.ready && !sh.failure && sameRoute(sh.route, found.route) && sh.key === key) return Promise.resolve(of(sh.doc, null));
    /* The loader may come from another table; the route the page is shown under stays the attached one, whose identity the router compares. */
    const loader = found ? routes?.find((r) => r.path === found.route.path) ?? found.route : null;
    if (!found || !loader?.load) return Promise.resolve(of(undefined, null));
    return new Promise<Prepared>((resolve) => {
      if (signal.aborted) { resolve(of(undefined, 'silent')); return; }
      signal.addEventListener('abort', () => resolve(of(undefined, 'silent')));
      invoke(loader, url, found.params, signal).then((doc) => resolve(doc === null ? of(undefined, 'find') : of(doc, null)), (error: unknown) => {
        void failedLoad(w, error, signal, true).then((o) => resolve(o.kind === 'released' ? { ...of(undefined, 'broken'), released: true } : of(undefined, o.kind === 'failure' ? o.failure : 'broken')));
      });
    });
  }, [w, routeFor]);

  const target = useCallback((): string => {
    const p = pendingRef.current;
    if (p && !p.silent && !p.initial) return p.to;
    const l = shownRef.current.location;
    return addressOf(l) + (l.hash ? `#${l.hash}` : '');
  }, []);

  /*
   * The account changes and the prepared page is shown in one commit. It empties what setAccount empties. Where the player's own move is out,
   * the landing is that move's and takes its entry the way that load would have; else it replaces the entry shown, and a page at the same
   * address keeps its state and is no move. The useRouterAccount that follows with this account then finds nothing to do.
   */
  const landAs = useCallback((account: string, prepared: Prepared) => {
    const p = pendingRef.current;
    const move = p && !p.silent && !p.initial ? p : null;
    accountRef.current = account;
    cancelPending(false);
    dropPrefetches();
    cache.current.clear();
    shownRef.current = { ...shownRef.current, key: null };
    const was = shownRef.current.location;
    const changed = prepared.to !== addressOf(was) + (was.hash ? `#${was.hash}` : '');
    const req: Request = move ? { ...move.req, full: prepared.to } : { full: prepared.to, replace: true, popped: false, kb: null, state: changed ? undefined : was.state };
    if (prepared.released) { reopen(req); return false; }
    const entry = enter(req);
    leave();
    const location = read(w, req.popped);
    const failed = prepared.failure !== null;
    if (!failed) remember(entry, prepared.doc);
    commit({ location, doc: failed ? undefined : prepared.doc, ready: true, failure: prepared.failure, route: prepared.route, key: failed ? null : prepared.key }, entry, changed);
    if (changed || move) report(failed ? 'failed' : 'landed', true);
    return changed;
  }, [w, cancelPending, dropPrefetches, reopen, enter, leave, remember, commit, report]);

  const track = useCallback(<T,>(promise: Promise<T>): Promise<T> => {
    setTracking((n) => n + 1);
    const settle = (kind: 'landed' | 'failed') => () => { setTracking((n) => n - 1); report(kind); };
    promise.then(settle('landed'), settle('failed'));
    return promise;
  }, [report]);

  /* Routes hands over the route list; a first address whose route loads is loaded here, once. */
  const attach = useCallback((routes: readonly RouteLike[]) => {
    routesRef.current = routes;
    beginInitial();
  }, [beginInitial]);

  const navigation = useMemo(() => ({ pending, tracking, outcome, track }), [pending, tracking, outcome, track]);
  const value = useMemo(() => ({ location: shown.location, shown, navigate, retry, stop, prefetch, navigation, attach, setAccount, setGuard, listen, moves, prepare, target, landAs }), [shown, navigate, retry, stop, prefetch, navigation, attach, setAccount, setGuard, listen, moves, prepare, target, landAs]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

/**
 * Holds the router as it was: while `held`, everything below reads the location and the page it read last before it was held, so a
 * screen that is leaving (an exit animation) keeps drawing the page it was and not the one that replaced it. Released, it reads the
 * live router again. The held value is taken during render, as the render that holds it is the one that starts the exit.
 */
export function RouterHold({ held, children }: { readonly held: boolean; readonly children: ReactNode }) {
  const live = useContext(RouterContext);
  const kept = useRef(live);
  if (!held) kept.current = live;
  const outer = useContext(HoldContext);
  const [hold] = useState(() => makeHold(outer));
  useLayoutEffect(() => { hold.set(held); }, [hold, held]);
  return (
    <HoldContext.Provider value={hold}>
      <RouterContext.Provider value={held ? kept.current : live}>{children}</RouterContext.Provider>
    </HoldContext.Provider>
  );
}

/**
 * Whether a RouterHold above is holding. The held router still names the load that was out, so a link below it would go on marking a
 * wait that has landed. A link asks only while it is marked, and by listening: a value in the context would draw every link of a leaving
 * screen again. It is told apart from GlassWaits, which a held screen's own parts turn on again beneath the hold.
 */
interface Hold { readonly held: () => boolean; readonly set: (held: boolean) => void; readonly subscribe: (listener: () => void) => () => void }

function makeHold(outer: Hold | null): Hold {
  let own = false;
  const listeners = new Set<() => void>();
  return {
    held: () => own || (outer?.held() ?? false),
    set(held) { own = held; listeners.forEach((l) => l()); },
    subscribe(listener) {
      listeners.add(listener);
      const leaveOuter = outer?.subscribe(listener);
      return () => { listeners.delete(listener); leaveOuter?.(); };
    },
  };
}

const HoldContext = createContext<Hold | null>(null);
const noHold = () => () => undefined;
const notHeld = () => false;

/** Whether a RouterHold above is holding, asked only while `on`; false, and nothing listened to, otherwise. */
function useHeld(on: boolean): boolean {
  const hold = useContext(HoldContext);
  const ask = on && hold !== null;
  return useSyncExternalStore(ask ? hold.subscribe : noHold, ask ? hold.held : notHeld, notHeld);
}

function useRouter(): Router {
  const r = useContext(RouterContext);
  if (!r) throw new Error('a screen is rendered inside a RouterProvider');
  return r;
}

export function useLocation(): Location {
  return useRouter().location;
}

export function useNavigate(): Router['navigate'] {
  return useRouter().navigate;
}

/** What a sign-in's arrival asks of the router (see the header). */
export function useArrivalRouter(): Pick<Router, 'prepare' | 'target' | 'landAs'> {
  return useRouter();
}

/**
 * A link that moves within the app without a reload; a modified click opens as the browser would.
 *
 * Under `GlassWaits` it marks its own wait (docs/plans/2026-12-30-glass-loading-design.md, sections 2.3 and 2.5): while the load
 * named for it is out it carries `data-kb-pending`, and once that has lasted WAIT_SHOW_MS, `data-kb-waiting` with its form, `text`
 * where it is laid out inline and `box` otherwise, which also ends in the line a box's wait is drawn on.
 */
export function Link({ to, replace, state, source, early: readEarly = true, wait, ref, children, onClick, onPointerEnter, onPointerLeave, onPointerDown, onFocus, onBlur, ...rest }: { readonly to: string; readonly replace?: boolean; readonly state?: unknown; readonly early?: boolean; /** Names this link's load for `usePendingFrom`; the link's own id when none is given. */ readonly source?: string; /** For a link that draws its wait itself: it says `own`, and nothing is added to it. */ readonly wait?: 'own'; readonly ref?: Ref<HTMLAnchorElement> } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const navigate = useNavigate();
  const prefetch = usePrefetch();
  const ownSource = useId();
  const waits = useContext(GlassWaits);
  const { pending } = useRouter().navigation;
  /* A silent re-read names no source, so it matches no link. */
  const out = waits && pending !== null && pending.source === (source ?? ownSource) && waitsLit();
  const marks = !useHeld(out) && out;
  const shown = useShown(marks);
  /* The form is read from the element once, as each wait shows: in a layout effect, so nothing is painted between, an older wait's form included. */
  const element = useRef<HTMLAnchorElement | null>(null);
  const [form, setForm] = useState<'text' | 'box' | null>(null);
  useLayoutEffect(() => {
    if (shown && !wait) setForm(getComputedStyle(element.current!).display === 'inline' ? 'text' : 'box');
  }, [shown, wait]);
  /* The caller's ref with this one, the same function from render to render so a caller's is not called again. */
  const attach = useCallback((node: HTMLAnchorElement | null) => {
    element.current = node;
    if (typeof ref === 'function') return ref(node);
    if (ref) ref.current = node;
    return undefined;
  }, [ref]);
  /* The pointer's rest and the keyboard's focus each wait REST_MS, so holding Tab through a list reads nothing. */
  const pointerRest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focusRest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /*
   * The read this link has waiting at the gate, and which triggers still want it: it starts if the pointer or the focus is still on the
   * link (the warm-reads design, section 4), so a leave or a blur gives up the place only when the other trigger is gone as well.
   */
  const withdraw = useRef<() => void>(() => undefined);
  const resting = useRef({ pointer: false, focus: false });
  const giveUp = () => { withdraw.current(); withdraw.current = () => undefined; };
  const leaveRest = (trigger: 'pointer' | 'focus') => {
    resting.current[trigger] = false;
    if (!resting.current.pointer && !resting.current.focus) giveUp();
  };
  useEffect(() => () => { clearTimeout(pointerRest.current); clearTimeout(focusRest.current); withdraw.current(); }, []);
  /*
   * A link that would be left to the browser (a target, a download) is not read early; the router's own prefetch refuses another site. A link
   * that says `early={false}` is never read ahead: Back to the board reopens a page that changes while the reader is away, and the menu's focus
   * would have it read as the menu opens, kept thirty seconds and shown stale.
   */
  const early = (trigger: 'pointer' | 'focus' | 'press') => {
    if (!readEarly || rest.target || rest.download !== undefined) return;
    if (trigger === 'press') {
      /* A press gives up this link's own rest that is waiting: the press reads at once, and the rest would read a second time. */
      giveUp();
      resting.current = { pointer: false, focus: false };
      prefetch(to, { now: true });
      return;
    }
    resting.current[trigger] = true;
    withdraw.current = prefetch(to);
  };
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    /* A click loads on its own: a read of this link that waits at the gate is not started after it. */
    giveUp();
    resting.current = { pointer: false, focus: false };
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target || rest.download !== undefined) return;
    if (new URL(to, window.location.href).origin !== window.location.origin) return;
    e.preventDefault();
    navigate(to, { replace, state, source: source ?? ownSource });
  };
  return (
    <a
      ref={attach}
      href={to}
      onClick={click}
      onPointerEnter={(e) => { onPointerEnter?.(e); clearTimeout(pointerRest.current); pointerRest.current = setTimeout(() => early('pointer'), REST_MS); }}
      onPointerLeave={(e) => { onPointerLeave?.(e); clearTimeout(pointerRest.current); leaveRest('pointer'); }}
      onPointerDown={(e) => { onPointerDown?.(e); if (e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) early('press'); }}
      onFocus={(e) => { onFocus?.(e); clearTimeout(focusRest.current); focusRest.current = setTimeout(() => early('focus'), REST_MS); }}
      onBlur={(e) => { onBlur?.(e); clearTimeout(focusRest.current); leaveRest('focus'); }}
      {...rest}
      {...(marks ? { 'data-kb-pending': '', 'data-kb-waiting': shown ? wait ?? form ?? undefined : undefined } : undefined)}
    >
      {children}
      {shown && form === 'box' && WAIT_LINE}
    </a>
  );
}

export function useNavigation(): Navigation {
  return useRouter().navigation;
}

/**
 * True while a load is out that `source` started; false for no source. On a screen held as it leaves the wait is over, though the held
 * router still names it (`useHeld`); while the glass-loading flag is dark it is said until the screen is gone.
 */
export function usePendingFrom(source: string | undefined): boolean {
  const { pending } = useRouter().navigation;
  const out = source !== undefined && pending !== null && pending.source === source;
  return !useHeld(out && waitsLit()) && out;
}

/** Starts the load of an address without moving, through the one-at-a-time gate (or at once with `now`); a click on it soon after finds the answer. Returns its withdraw. */
export function usePrefetch(): Router['prefetch'] {
  return useRouter().prefetch;
}

/** Stops a click's load that is out (`Router['stop']`): the browser toolbar's Stop. */
export function useStop(): Router['stop'] {
  return useRouter().stop;
}

/**
 * Tells the router whose session this is: a change empties every prefetch and every cached page. `undefined` is a session not yet
 * known (or one that could not be read), which is told as no account and clears nothing; `null` is a session that resolved signed out.
 */
export function useRouterAccount(id: string | null | undefined): void {
  const { setAccount } = useRouter();
  const before = useRef<string | null>(null);
  useLayoutEffect(() => {
    /* Settled signed out, however it came about: the splash's board flag only says how to draw the next load, so it goes, as with a session
     * that expired while no tab was open. The recent pages go only with a sign-out this running app saw (design section 8). */
    if (id === null) {
      const storage = safeStorage();
      if (before.current !== null) clearRecent(storage);
      try { storage?.removeItem(SPLASH_BOARD_KEY); } catch { /* storage refused */ }
    }
    if (id !== undefined) before.current = id;
    setAccount(id ?? null);
  }, [id, setAccount]);
}

/** For `Routes`: what to draw, how to try again, and where to hand over the routes. */
export function useRouterInternals(): Pick<Router, 'shown' | 'retry' | 'attach'> {
  return useRouter();
}

/** Register a navigation guard while mounted (a screen holding unsaved work); a render outside the router registers none. Pass a stable function. */
export function useNavigationGuard(guard: NavigationGuard): void {
  const router = useContext(RouterContext);
  const setGuard = router?.setGuard;
  useEffect(() => {
    if (!setGuard) return undefined;
    setGuard(guard);
    return () => setGuard(null);
  }, [setGuard, guard]);
}

/** A move the board itself started, told at the moment it goes ahead. */
export interface MoveStart {
  /** The location shown when the move started. */
  readonly from: Location;
  /** The address moved to: its path, query and fragment, as the address bar will hold it. */
  readonly to: string;
  /** What started it: `navigate` (a Link, or a call of `navigate`), or the board's own Back, Forward or Refresh. */
  readonly by: 'navigate' | 'back' | 'forward' | 'reload';
  /** A `navigate` asked with `replace`; always true for a `reload`, always false for a `back` or a `forward`. */
  readonly replace: boolean;
  /** A `navigate` asked with `afterAccountChange`. */
  readonly afterAccountChange: boolean;
  /** A `navigate` asked with `clicked`; the router tells every other move with it false. */
  readonly clicked?: boolean;
}
export type OnStart = (start: MoveStart) => void;
/** Listens, while the component is mounted, for every move the board starts. Any number may listen. The latest listener given is the one called. */
export function useMoveStart(listener: OnStart): void {
  const { listen } = useRouter();
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => listen(latest), [listen]);
}
/** The board's own Back, Forward and Refresh. The three functions are the same on every render. */
export function useBoardMoves(): { readonly back: () => void; readonly forward: () => void; readonly reload: () => void } {
  return useRouter().moves;
}
/** How long a `back()` or a `forward()` waits for the popstate that answers it before it is forgotten. */
export const OWN_POP_MS = 1000;
