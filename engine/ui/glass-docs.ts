/**
 * The loaders of the glass routes that read (the glass-load plan, Task 11; the design, sections 1, 5, 6 and 7), beside the board's
 * (screen-docs.ts): each asks the api for its screen's whole document and awaits the screen's lazy chunk beside it, so a landed route never
 * shows a Suspense fallback. Signed out, a document loader answers the same marker the board's do, with no request, and the screen draws its
 * sign-in line as it did. A glass route with no document (New character, Vending, Guide, Sign-in, Welcome, Settings' other sections) has a
 * loader that is its chunk alone, so its first visit is whole too.
 *
 * Nothing here writes: a loader runs on a hover as well as a press, and a hover is not a visit.
 */
import { joinPages, micros } from './data/log-page.ts';
import { createElement, lazy, useState, type ComponentProps, type ComponentType } from 'react';
import type { KayfaApi, Act, AlertsPage, ConductLogRow, Connection, ContactLink, Estimate, Id, LogPage, MyCharactersPage, MyInvite, PoundPage, QueuePage, ReportsPage, SeasonPage, TradeCursor, TradedOffer, TradeOffer, UpdatesPage } from './data/api.ts';
import { connectsLit } from './account/providers/lit.ts';
import { SIGNED_OUT_DOC, type LoadEnv, type ScreenDoc } from './screen-docs.ts';

/** What a glass loader needs of the app: the api, and whether a player is signed in now. */
export type GlassEnv = Pick<LoadEnv, 'api' | 'signedIn'>;

/** Loads a screen's chunk; the same import the lazy component waits on, so it is fetched once. */
export type Preload = () => Promise<unknown>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a screen of any props: the component keeps its own
export interface LazyScreen<C extends ComponentType<any>> {
  readonly Component: ComponentType<ComponentProps<C>>;
  readonly preload: Preload;
}

/**
 * A screen loaded on first use, and the way to load it ahead: `preload` and the component share one import, and an import that failed is
 * tried again by the next preload (a chunk that missed once because the network did is not lost for the session).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export function lazyScreen<C extends ComponentType<any>>(importer: () => Promise<{ readonly default: C }>): LazyScreen<C> {
  let chunk: Promise<{ readonly default: C }> | null = null;
  let loaded: C | null = null;
  const once = () => (chunk ??= importer().then((m) => { loaded = m.default; return m; }, (error: unknown) => { chunk = null; throw error; }));
  const Lazy = lazy(once);
  /*
   * A lazy component suspends on its first render even when its import has long landed (React reads the promise a tick later), and React
   * holds a fallback's reveal for 300 ms: a screen whose load landed would open empty and fill in a third of a second after. So a screen
   * whose chunk is in is drawn directly, chosen once per mount so it never remounts when the chunk lands later.
   */
  function Screen(props: ComponentProps<C>) {
    const [Impl] = useState<ComponentType<ComponentProps<C>>>(() => (loaded ?? Lazy) as ComponentType<ComponentProps<C>>);
    return createElement(Impl, props);
  }
  return { Component: Screen, preload: () => once() };
}

/**
 * A screen whose route also waits for `more` (what an instance's words on it draw, the guide's pictures): the loader lands when the chunk and
 * `more` have, so the screen opens whole, and resolves to the chunk. No `more` is the screen as it was. A `more` that fails does not fail the
 * screen: what it would have fetched draws its own placeholder.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as lazyScreen's own signature
export function withPreload<C extends ComponentType<any>>(screen: LazyScreen<C>, more?: Preload): LazyScreen<C> {
  return { ...screen, preload: () => Promise.all([screen.preload(), Promise.resolve().then(() => more?.()).catch(() => undefined)]).then(([chunk]) => chunk) };
}

/** The chunk and the document side by side: the load lands when both have, and fails when either does. */
async function beside<T>(preload: Preload, read: () => Promise<T>): Promise<T> {
  const [, doc] = await Promise.all([preload(), read()]);
  return doc;
}

/** A route with no document: its chunk alone. The router lands any answer but null (which is "can't be found"). */
export async function loadChunk(preload: Preload): Promise<undefined> {
  await preload();
  return undefined;
}

type Query = URLSearchParams;

/** My characters and Edit profile are one document, so a move between them, or to another character, loads nothing. */
export const charactersKey = (): string => '/characters';

export function loadMyCharacters(env: GlassEnv, preload: Preload): Promise<ScreenDoc<MyCharactersPage>> {
  return beside(preload, async () => ((await env.signedIn()) ? env.api.myCharactersPage() : SIGNED_OUT_DOC));
}

/** What `/season`'s address asks: its tab (Rankings unless News), a finished season, the character whose row opens highlighted, and a page. */
export interface SeasonAsked {
  readonly tab: 'rankings' | 'news';
  readonly season: number | null;
  readonly character: Id | null;
  readonly page: number | null;
}

export function seasonAsked(query: Query): SeasonAsked {
  const season = Number.parseInt(query.get('season') ?? '', 10);
  const page = Number.parseInt(query.get('page') ?? '', 10);
  const named = Number.isInteger(season) && season >= 1 ? season : null;
  return {
    tab: query.get('tab') === 'news' ? 'news' : 'rankings',
    season: named,
    /* A character is named for a finished season's row alone. */
    character: named === null ? null : query.get('character'),
    page: Number.isNaN(page) ? null : page,
  };
}

export const seasonKey = (query: Query): string => {
  const a = seasonAsked(query);
  return `${a.tab}|${a.season ?? ''}|${a.character ?? ''}|${a.page ?? ''}`;
};

/** Null is a season that does not exist, which the router shows as the glass's "can't be found". */
export function loadSeason(env: GlassEnv, query: Query, preload: Preload): Promise<ScreenDoc<SeasonPage> | null> {
  const a = seasonAsked(query);
  return beside(preload, async () => ((await env.signedIn()) ? env.api.seasonPage(a.tab, a.season, a.character, a.page) : SIGNED_OUT_DOC));
}

/** Reach a person is readable signed out, and the same for every reader. */
export function loadContact(env: GlassEnv, preload: Preload): Promise<readonly ContactLink[]> {
  return beside(preload, () => env.api.adminContact());
}

export type SettingsSection = 'account' | 'accessibility' | 'sound' | 'board' | 'notifications';

export const settingsSection = (query: Query): SettingsSection => {
  const asked = query.get('section');
  return asked === 'account' || asked === 'sound' || asked === 'board' || asked === 'notifications' ? asked : 'accessibility';
};

export const settingsKey = (query: Query): string => settingsSection(query);

/** Settings › Account: the caller's invites, the address they sign in with and their connected accounts (each of the last two null where it could not be read: the row says so, and the section still opens). */
export interface AccountDoc {
  readonly invites: readonly MyInvite[];
  readonly address: string | null;
  /** Null too while the feature is dark, when nothing is read. */
  readonly connections: readonly Connection[] | null;
}

/** Account reads the invites and the sign-in address, both the caller's own; the other sections read nothing beyond boot, so they are their chunk alone. */
export function loadSettings(env: GlassEnv, query: Query, preload: Preload): Promise<ScreenDoc<AccountDoc> | undefined> {
  if (settingsSection(query) !== 'account') return loadChunk(preload);
  return beside(preload, async () => {
    if (!(await env.signedIn())) return SIGNED_OUT_DOC;
    const [invites, address, connections] = await Promise.all([
      env.api.invites(),
      env.api.signInAddress().catch((): string | null => null),
      /* Dark, nobody is granted the read, so it is not asked. */
      connectsLit() ? env.api.myConnections().catch((): null => null) : null,
    ]);
    return { invites, address, connections };
  });
}


/** The Alerts page: the newest rows and what their words need. Opening it writes nothing here: the mark moves once the page has landed (`seeAlerts`). */
export const alertsKey = (): string => '/alerts';

export function loadAlerts(env: GlassEnv, preload: Preload): Promise<ScreenDoc<AlertsPage>> {
  return beside(preload, async () => ((await env.signedIn()) ? env.api.alertsPage(null) : SIGNED_OUT_DOC));
}

/** What `/updates`'s address asks: the open update, whether the handover writer is asked for, and the handover it is for (the `season_handovers` row id, only with the writer). */
export interface UpdatesAsked {
  readonly update: Id | null;
  readonly write: string | null;
  readonly handover: number | null;
}

export function updatesAsked(query: Query): UpdatesAsked {
  const write = query.get('write');
  const handover = Number(query.get('handover'));
  return { update: query.get('update'), write, handover: write === 'handover' && Number.isInteger(handover) && handover > 0 ? handover : null };
}

export const updatesKey = (query: Query): string => {
  const a = updatesAsked(query);
  return `${a.update ?? ''}|${a.write ?? ''}|${a.handover ?? ''}`;
};

export function loadUpdates(env: GlassEnv, query: Query, preload: Preload): Promise<ScreenDoc<UpdatesPage>> {
  const a = updatesAsked(query);
  return beside(preload, async () => ((await env.signedIn()) ? env.api.updatesPage(a.update, null, a.handover) : SIGNED_OUT_DOC));
}

/** What the queue's loader answers a caller who is not an admin: the address exists, so the screen says the queue is for admins (not "can't be found"). */
export const NOT_ADMIN_DOC = Object.freeze({ notAdmin: true as const });
export type NotAdminDoc = typeof NOT_ADMIN_DOC;
export const isNotAdminDoc = (doc: unknown): doc is NotAdminDoc => typeof doc === 'object' && doc !== null && (doc as { notAdmin?: unknown }).notAdmin === true;

export const queueKey = (): string => '/admin/queue';

/** The queue's page and the boards with the descriptions they have now. */
export type QueuePageDoc = QueuePage & { readonly boards: Awaited<ReturnType<KayfaApi['boards']>> };

/** Signed out, or signed in and not an admin: the screen draws "The admin queue is for admins." */
export function loadQueue(env: GlassEnv, preload: Preload): Promise<QueuePageDoc | NotAdminDoc | typeof SIGNED_OUT_DOC> {
  return beside(preload, async () => {
    if (!(await env.signedIn())) return SIGNED_OUT_DOC;
    /* The boards are read beside the page (boot's are as the page loaded, and a description saved since would show stale). */
    const [page, boards] = await Promise.all([env.api.queuePage(), env.api.boards()]);
    return page === null ? NOT_ADMIN_DOC : { ...page, boards };
  });
}

export const reportsKey = (): string => '/admin/reports';

/** Signed out, or signed in and not an admin: the screen draws "The reports screen is for admins." */
export function loadReports(env: GlassEnv, preload: Preload): Promise<ReportsPage | NotAdminDoc | typeof SIGNED_OUT_DOC> {
  return beside(preload, async () => {
    if (!(await env.signedIn())) return SIGNED_OUT_DOC;
    return (await env.api.reportsPage()) ?? NOT_ADMIN_DOC;
  });
}

/** How long the log's estimate is waited for beside its page before the page draws without it (boot's first load waits the same). */
export const ESTIMATE_WAIT_MS = 600;

/** The log's document: its page, and the live estimate if it landed in time (else `estimateLater`, which settles when it does). */
export interface LogDoc {
  readonly page: LogPage;
  readonly estimate: Estimate | null;
  /** The Acts the estimate's lines name that the page did not (`log_page` does not know the estimate), read with it. */
  readonly estimateActs?: readonly Act[];
  /** What admins did to the player's posts (`conductLog`), the versions' Acts and the threads' titles the lines name: the page's log is not asked about them. */
  readonly conduct?: { readonly rows: readonly ConductLogRow[]; readonly acts: readonly Act[]; readonly titles: ReadonlyMap<Id, string>; /** The versions' characters known to be real ones, never a veil's stand-in. */ readonly authors?: readonly Id[] };
  readonly estimateLater?: Promise<Estimate | null>;
  /** A second page, where the first stops short of the newest settlement: the summary draws from it. */
  readonly settled?: LogPage;
}

/** The Acts an estimate's lines name beyond those held. */
export const estimateActIds = (estimate: Estimate, held: ReadonlySet<Id>): Id[] => [...new Set([...estimate.lines.flatMap((l) => (l.act ? [l.act] : [])), ...(estimate.crowd?.acts ?? [])].filter((id) => !held.has(id)))];

/**
 * The plays whose cutting Acts (`actsCutting`) the log's lines need: the page's own played cards, whose Gimmick rows say when they really
 * ended, and every play a cut already read names, whose admin-reversed cutter's row says it is back up only where no other cutter holds it.
 */
export function playsCutAsked(log: Pick<LogPage['log'], 'cards'>, acts: Iterable<Act>): Id[] {
  const plays = new Set(log.cards.flatMap((c) => (c.act === null ? [] : [c.act])));
  for (const a of acts) {
    const cut = a.kind === 'card' ? a.payload.cut : undefined;
    const play = typeof cut === 'object' && cut !== null && !Array.isArray(cut) ? (cut as { play?: unknown }).play : undefined;
    if (typeof play === 'string') plays.add(play);
  }
  return [...plays];
}

/** My log and the settlement summary are one document, so a move between them loads nothing. */
export const logKey = (): string => '/log';

/**
 * A page of the log with what its lines need beside it, for the document and for every older page. `held` is what the pages read before hold,
 * so what was asked for them is not asked again.
 */
export async function readLogWhole(api: KayfaApi, reading: Promise<LogPage>, held: { readonly log: Pick<LogPage['log'], 'cards'>; readonly acts: Iterable<Act> }): Promise<LogPage> {
  const read = await reading;
  const before = [...held.acts];
  const have = new Set([...before, ...read.acts].map((a) => a.id));
  /* The Acts that cut a page's plays (actsCutting): a Gimmick's row says when it really ended, and the row that names its cut may be on no
     page read. It decides a fact, not a decoration, so its failure fails the page as the page's own read does. */
  const asked = new Set(playsCutAsked(held.log, before));
  const plays = playsCutAsked(read.log, [...before, ...read.acts]).filter((play) => !asked.has(play));
  const cuttingRead = plays.length === 0 ? [] : api.actsCutting(plays);
  /* The Acts the Pound's lines link, which the server's page does not name (0555); a failed read leaves those lines in plain words. */
  const linked = [...new Set((read.log.pound ?? []).flatMap((p) => (p.act && !have.has(p.act) ? [p.act] : [])))];
  const poundRead = linked.length === 0 ? [] : api.actsById(linked).catch((): readonly Act[] => []);
  const [cutting, pound] = await Promise.all([cuttingRead, poundRead]);
  const extra = [...cutting.filter((a) => !have.has(a.id)), ...pound];
  return extra.length === 0 ? read : { ...read, acts: [...read.acts, ...extra] };
}

export function loadLog(env: GlassEnv, preload: Preload): Promise<ScreenDoc<LogDoc>> {
  return beside(preload, async () => {
    if (!(await env.signedIn())) return SIGNED_OUT_DOC;
    /* The estimate is read beside the page, and only waited for a little: it fills in when it lands. Its Acts (which the page was not asked about)
       are read with it and inside the same bound, so the first frame has their words and a hung read cannot hold the page; a read that fails leaves those lines in plain words. */
    const paged = env.api.logPage(null);
    /* The admin's hides of the player's own posts (my_conduct_log): read beside the page, and a read that fails leaves those lines out rather than the page unread. */
    const conductRead = (async (): Promise<LogDoc['conduct']> => {
      const rows = await env.api.conductLog();
      if (rows.length === 0) return undefined;
      const threads = [...new Set(rows.map((r) => r.thread))];
      const [acts, found] = await Promise.all([
        env.api.actsById([...new Set(rows.map((r) => r.versionAct))]).catch((): readonly Act[] => []),
        Promise.all(threads.map((t) => env.api.thread(t).catch(() => null))),
      ]);
      const titles = new Map(found.flatMap((t) => (t ? [[t.id, t.title] as const] : [])));
      /* Whether a version's character is real or a veil's stand-in decides what the line says of the way out; a read that fails names none. */
      const written = [...new Set(acts.flatMap((a) => (a.character ? [a.character] : [])))];
      const people = written.length === 0 ? [] : await Promise.resolve().then(() => env.api.characters(written)).catch(() => []);
      return { rows, acts, titles, authors: people.filter((p) => p.office !== 'anonymous').map((p) => p.id) };
    })().catch(() => undefined);
    const withActs = Promise.resolve(env.api.estimate()).then(
      async (estimate): Promise<{ readonly estimate: Estimate; readonly acts: readonly Act[] } | null> => {
        const want = estimateActIds(estimate, new Set((await paged).acts.map((a) => a.id)));
        return { estimate, acts: want.length === 0 ? [] : await env.api.actsById(want).catch((): readonly Act[] => []) };
      },
      () => null,
    ).catch(() => null);
    const page = await readLogWhole(env.api, paged, { log: { cards: [] }, acts: [] });
    /* A very busy day's page can stop short of the newest settlement. The summary is of that settlement, so the page holding it is read too.
       `from` is when its pay was written, so a settlement applied late can have a page of lines between its end and its pay: that page stops
       short as well, and one more is read from the end, which holds it, and joined to the pay. A failed read of either fails the load, as the
       summary would otherwise say something untrue. */
    const newest = page.newestSettlement;
    const short = (p: LogPage) => !!newest && p.log.before !== null && micros(p.log.before) >= micros(newest.endsAt);
    let second: LogPage | undefined;
    if (newest && short(page)) {
      second = await readLogWhole(env.api, env.api.logPage(newest.from), page);
      if (short(second)) second = joinPages(second, await readLogWhole(env.api, env.api.logPage(newest.endsAt), { log: { cards: [...page.log.cards, ...second.log.cards] }, acts: [...page.acts, ...second.acts] }));
    }
    const settled = second ? { settled: second } : {};
    const conduct = await conductRead;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const waited = await Promise.race([withActs, new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), ESTIMATE_WAIT_MS); })]);
    clearTimeout(timer);
    if (waited === 'late') return { page, ...settled, estimate: null, ...(conduct ? { conduct } : {}), estimateLater: withActs.then((r) => r?.estimate ?? null) };
    if (waited === null) return { page, ...settled, estimate: null, ...(conduct ? { conduct } : {}) };
    return { page, ...settled, estimate: waited.estimate, estimateActs: waited.acts, ...(conduct ? { conduct } : {}) };
  });
}


/** The Trading Post's tabs: every open offer, the player's own, and what was traded lately. `/trading`'s `?tab=` names one (Open offers unless Mine or Recently traded). */
export type TradingTab = 'open' | 'mine' | 'recent';

export const tradingTab = (query: Query): TradingTab => (query.get('tab') === 'mine' ? 'mine' : query.get('tab') === 'recent' ? 'recent' : 'open');

/** The address says nothing the document depends on: `?tab=` picks a phone's part or a desktop's focus, and the item filter and "only ones I can fill" are the page's own, read again when they change. */
export const tradingKey = (_query: Query): string => 'trading';

/** The first page of the reader's own open offers and the cursor of the next, with how many they hold open and the most one account may (null where the instance has no setting). */
export interface TradingMine {
  readonly rows: readonly TradeOffer[];
  readonly next: TradeCursor | null;
  readonly open: number;
  readonly openMost: number | null;
}

/**
 * The Trading Post's document: its three parts, read side by side on every load (the Trading Post look design, section 4). `rows` and `next` are the first page of open offers, `mine` the reader's own (with how many
 * they hold open of the most one account may, which Post an offer reads), and `traded` and `tradedNext` the first page of Recently traded. A part whose read failed is null and the other two stand; the page says
 * so in that part alone. `tab` is the address at load only (`?tab=mine`, `?tab=recent`, else Open); the page reads `useLocation` for the live one, which picks a phone's part and moves a desktop's focus, and it is no part of the load. No account, taker or pack id is in any of it.
 */
export interface TradingDoc {
  readonly tab: TradingTab;
  readonly rows: readonly TradeOffer[] | null;
  readonly next: TradeCursor | null;
  readonly mine: TradingMine | null;
  readonly traded: readonly TradedOffer[] | null;
  readonly tradedNext: TradeCursor | null;
}

export function loadTrading(env: GlassEnv, query: Query, preload: Preload): Promise<ScreenDoc<TradingDoc>> {
  const tab = tradingTab(query);
  return beside(preload, async (): Promise<ScreenDoc<TradingDoc>> => {
    if (!(await env.signedIn())) return SIGNED_OUT_DOC;
    const [open, mine, recent] = await Promise.allSettled([env.api.tradingPage('open', null, false, null), env.api.tradingPage('mine', null, false, null), env.api.tradesRecent(null)]);
    return {
      tab,
      rows: open.status === 'fulfilled' ? open.value.rows : null,
      next: open.status === 'fulfilled' ? open.value.next : null,
      mine: mine.status === 'fulfilled' ? { rows: mine.value.rows, next: mine.value.next, open: mine.value.open, openMost: mine.value.openMost } : null,
      traded: recent.status === 'fulfilled' ? recent.value.rows : null,
      tradedNext: recent.status === 'fulfilled' ? recent.value.next : null,
    };
  });
}

/** The Pound's document: the first page of who waits, or null where it could not be read, so the page still draws its head and says so (as the Trading Post's parts do). */
export interface PoundDoc {
  readonly page: PoundPage | null;
}

export const poundKey = (): string => '/pound';

export function loadPound(env: GlassEnv, preload: Preload): Promise<ScreenDoc<PoundDoc>> {
  return beside(preload, async (): Promise<ScreenDoc<PoundDoc>> => ((await env.signedIn()) ? { page: await env.api.poundPage(null).catch(() => null) } : SIGNED_OUT_DOC));
}
