/**
 * The player's log for Log.tsx and Settlement.tsx: the newest page and what its lines name (lines.ts's `LogData`) are the route's document
 * (`log_page`, the glass-load plan, Task 12); each older page is the same read from a cursor, on a press or by a tab that fills itself (`useFill`). Every read is the player's own (the log, their standings and
 * announced Turns, their estimate) or a public Act, character or thread the lines link; none is asked about anyone but because a line of the
 * player's names it. Nothing here writes: the summary marks itself seen once it is drawn (Settlement.tsx).
 *
 * The document is the signed-in account's: the router reads it again for another account, and nothing of the last account's is drawn meanwhile.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Act, Estimate, EffectState, Id, KayfaApi, Log, LogPage, MyCharacter } from '../data/api.ts';
import { estimateActIds, readLogWhole, type LogDoc } from '../glass-docs.ts';
import { useKayfa } from '../context.tsx';
import { isLeaving } from '../glass/Held.tsx';
import { useNavigation } from '../router.tsx';
import { useBoxOpens } from './useBoxOpens.ts';
import { actsFollowed, type LogData } from './lines.ts';

/** The own lines a character's tab reads on for, and the most reads it makes for them. */
export const OWN_LINES = 20;
export const FILL_READS = 5;

/** Two pages as one: every row of both, the newer's first, each settlement and crowd row once, and the older page's cursor. */
export function mergeLogs(newer: Log, older: Log): Log {
  const rows = <T,>(a: readonly T[], b: readonly T[]) => [...a, ...b];
  /* A field neither page has stays absent. */
  const some = <T,>(a: readonly T[] | undefined, b: readonly T[] | undefined) => (a === undefined && b === undefined ? undefined : rows(a ?? [], b ?? []));
  /* A settlement can be on both: known by its crowd row on the newer page, with its lines on the older. The copy with lines is kept. */
  const settlements = new Map(newer.settlements.map((s) => [s.id, s]));
  for (const s of older.settlements) if (!settlements.get(s.id)?.lines.length) settlements.set(s.id, s);
  const crowd = some(newer.crowd, older.crowd);
  /* Every field of a Log is named here, so one added later fails the type check instead of being dropped from the screen. */
  const merged: { readonly [K in keyof Required<Log>]: Log[K] } = {
    settlements: [...settlements.values()],
    wallet: rows(newer.wallet, older.wallet),
    crowd: crowd && [...new Map(crowd.map((c) => [`${c.settlement} ${c.act}`, c])).values()],
    cards: rows(newer.cards, older.cards),
    packs: rows(newer.packs, older.packs),
    playsOnMine: rows(newer.playsOnMine, older.playsOnMine),
    writes: rows(newer.writes, older.writes),
    draws: some(newer.draws, older.draws),
    wallsDrawn: some(newer.wallsDrawn, older.wallsDrawn),
    ballots: some(newer.ballots, older.ballots),
    pollCloses: some(newer.pollCloses, older.pollCloses),
    moved: some(newer.moved, older.moved),
    saves: rows(newer.saves, older.saves),
    setEnds: rows(newer.setEnds, older.setEnds),
    caught: rows(newer.caught, older.caught),
    scoredAs: some(newer.scoredAs, older.scoredAs),
    ended: rows(newer.ended, older.ended),
    infractions: rows(newer.infractions, older.infractions),
    bans: rows(newer.bans, older.bans),
    duels: some(newer.duels, older.duels),
    groupMoves: rows(newer.groupMoves, older.groupMoves),
    reports: rows(newer.reports, older.reports),
    appeals: rows(newer.appeals, older.appeals),
    cosmetics: rows(newer.cosmetics, older.cosmetics),
    trades: some(newer.trades, older.trades),
    letters: some(newer.letters, older.letters),
    pound: some(newer.pound, older.pound),
    gives: some(newer.gives, older.gives),
    falls: rows(newer.falls, older.falls),
    before: older.before,
  };
  return Object.fromEntries(Object.entries(merged).filter(([, field]) => field !== undefined)) as unknown as Log;
}

/** A read that only decorates a line: its failure leaves the line in plain words, never the page unread. */
const orElse = <T,>(read: Promise<T>, fallback: T) => read.catch(() => fallback);

/**
 * A character's tab that holds few of its own lines reads older pages by itself, as a press would, until it holds `OWN_LINES`, nothing is
 * older, or it has made `FILL_READS` reads for this opening of the tab; so does any tab while `seeking` the settlement the navigation asked
 * to open. Each opening of a tab, coming back to one among them, and each document (`of`) counts its own reads. It lives with the page that
 * is mounted, never in the loader, so a page only prefetched starts none.
 */
export function useFill({ of, tab, own, seeking, older, onOlder, scope }: {
  readonly of: object | undefined;
  /** The tab shown: a character's, or null for All. */
  readonly tab: Id | null;
  /** The tab's own lines on the pages read. */
  readonly own: number;
  readonly seeking: boolean;
  readonly older: 'idle' | 'loading' | 'failed';
  /** Reads the next page, answering false where it started no read; absent when nothing older is left. */
  readonly onOlder: (() => unknown) | undefined;
  /** An element of the page, to know a page on its way out. */
  readonly scope: RefObject<Element | null>;
}): void {
  const opening = useRef({ of, tab, reads: 0, failed: false });
  const was = useRef(older);
  useEffect(() => {
    if (opening.current.of !== of || opening.current.tab !== tab) opening.current = { of, tab, reads: 0, failed: false };
    /* A read that failed while the tab was open, whoever started it, ends this opening's filling; the button is there. A failure from before the tab was opened does not hold it. */
    else if (older === 'failed' && was.current !== 'failed') opening.current.failed = true;
    was.current = older;
    const now = opening.current;
    if (!onOlder || !(seeking || (tab !== null && own < OWN_LINES)) || older === 'loading') return;
    if (now.reads >= FILL_READS || now.failed || isLeaving(scope.current)) return;
    /* Counted only where a read started: React's StrictMode runs this twice, and one read is out at a time. */
    if (onOlder() !== false) now.reads += 1;
  });
}

/** The most ids one read of names asks for, as the adapter keeps its reads by id short. */
const CHUNK = 100;

/**
 * What an older page's lines name that the server's page leaves out: the spring that locked a caster out, the Gimmick a cut names and the
 * open that landed a gift, with what those lead to (`actsFollowed`), and the characters of the Acts read here and of a face-down card's
 * conditions. Nothing is asked where the page and what is held name them all. An Act decides whether a line shows, so its failure fails the page; a name only decorates one.
 */
async function readNamed(api: KayfaApi, page: LogPage, held: ReadonlyMap<Id, Act>, names: ReadonlyMap<Id, string>, mine: readonly MyCharacter[]): Promise<LogPage> {
  const found = new Map<Id, Act>();
  const has = (id: Id) => held.has(id) || found.has(id) || page.acts.some((a) => a.id === id);
  let from: readonly Act[] = page.acts;
  /* Two rounds reach each of them, as `actsFollowed` says. */
  for (let round = 0; round < 2; round++) {
    const ids = actsFollowed(new Map(from.map((a) => [a.id, a]))).filter((id) => !has(id));
    if (ids.length === 0) break;
    from = await api.actsById(ids);
    for (const a of from) found.set(a.id, a);
  }
  const acts = [...page.acts, ...found.values()];
  const known = new Set([...names.keys(), ...page.people.map((c) => c.id), ...mine.map((c) => c.id)]);
  const unnamed = [...new Set([...acts.map((a) => a.character), ...page.log.cards.flatMap((c) => c.who ?? [])])].filter((id): id is Id => id !== null && !known.has(id));
  const people = await Promise.all(Array.from({ length: Math.ceil(unnamed.length / CHUNK) }, (_, i) => orElse(api.characters(unnamed.slice(i * CHUNK, (i + 1) * CHUNK)), [])));
  return { ...page, acts, people: [...page.people, ...people.flat()] };
}

/** The fixed pieces of the log's data: what the route's document read and the player's own rows. */
type Own = Omit<LogData, 'log' | 'acts' | 'names' | 'titles' | 'states'>;

/**
 * The log's data from the document: the first page and everything its lines name (`log_page`), and the player's own rows. The player's characters and the
 * next settlement are the player's (the frame's, as is the last settled window's end), the estimate is the document's (it may fill in later). A character's latest announced Turn is the line
 * (lines.ts): the document holds every announced Turn, and each character's latest is the one dated at its `classSince`.
 */
export function logDataOf(doc: LogDoc, mine: readonly MyCharacter[], nextSettlement: string | null, estimate: Estimate | null, lastSettled: string | null = null): LogData {
  const { page } = doc;
  /* Turns are the document's: a Turn taken while the page is open shows on the next read. */
  const ids = new Set(mine.map((c) => c.id));
  const names = new Map<Id, string>();
  const staff = new Set<Id>();
  for (const c of page.people) if (!ids.has(c.id)) { names.set(c.id, c.name); if (c.staff !== undefined) staff.add(c.id); }
  const titles = new Map<Id, string>();
  for (const t of page.threads) titles.set(t.id, t.title);
  for (const b of page.boards) titles.set(b.id, b.name);
  const states = new Map<Id, unknown>();
  for (const [play, s] of Object.entries(page.states as Readonly<Record<Id, EffectState>>)) states.set(play, s.state);
  return {
    log: page.log, mine, estimate, standings: page.standings, season: page.season, nextSettlement, lastSettled,
    turns: page.turns.filter((t) => mine.some((c) => c.id === t.character && Date.parse(c.classSince) === Date.parse(t.at))),
    acts: new Map([...page.acts, ...(doc.estimateActs ?? []), ...(doc.conduct?.acts ?? [])].map((a) => [a.id, a])), names, staff, titles: new Map([...titles, ...(doc.conduct?.titles ?? [])]), states,
    ...(doc.conduct ? { conduct: doc.conduct.rows, conductAuthors: new Set(doc.conduct.authors) } : {}),
    ...(page.gives === undefined ? {} : { gives: new Map(page.gives.map((g) => [g.box, g] as const)) }),
    ...(page.heldSince === undefined ? {} : { heldSince: new Map(page.heldSince.map((h) => [h.character, h.at] as const)) }),
    ...(page.newestSettlement ? { newestSettlement: page.newestSettlement } : {}),
  };
}

interface Held {
  readonly doc: LogDoc;
  /** The pages read so far, and what they name. */
  readonly log: Log;
  readonly acts: ReadonlyMap<Id, Act>;
  readonly names: ReadonlyMap<Id, string>;
  /** The staff characters among them: a Mod Bot's catching set card takes nothing, so a line about its catch says the card is spent. */
  readonly staff: ReadonlySet<Id>;
  readonly titles: ReadonlyMap<Id, string>;
  readonly states: ReadonlyMap<Id, unknown>;
  readonly estimate: Estimate | null;
  readonly older: 'idle' | 'loading' | 'failed';
}

/**
 * The player's log, from the route's document, with `older()` to read the next page below it. The document is one account's: the router reads it
 * again for another, and the page starts afresh when it does.
 */
export function useLog(api: KayfaApi, doc: LogDoc, mine: readonly MyCharacter[], nextSettlement: string | null, lastSettled: string | null = null) {
  const { track } = useNavigation();
  const { instance } = useKayfa();
  const [held, setHeld] = useState<Held>(() => heldOf(doc, mine, nextSettlement));
  const current = held.doc === doc ? held : heldOf(doc, mine, nextSettlement);
  if (current !== held) setHeld(current);

  /* What the boxes hold: the document's (`log_page`, the first page's) and each older page's own (`Log.gives`, `my_gives`). */
  const data = useMemo<LogData>(() => {
    const own = logDataOf(doc, mine, nextSettlement, current.estimate, lastSettled);
    const gives = current.log.gives === undefined ? own.gives : new Map([...(own.gives ?? []), ...current.log.gives.map((g) => [g.box, g] as const)]);
    return { ...own, ...(gives === undefined ? {} : { gives }), log: current.log, acts: current.acts, names: current.names, staff: current.staff, titles: current.titles, states: current.states };
  }, [doc, mine, nextSettlement, lastSettled, current]);

  /* The estimate that was not in time fills in when it lands; the Acts its lines name, which the page did not, are read then. */
  useEffect(() => {
    const later = doc.estimateLater;
    if (!later) return undefined;
    let live = true;
    void later.then(async (estimate) => {
      if (!live || estimate === null) return;
      const want = estimateActIds(estimate, new Set(current.acts.keys()));
      const read = want.length === 0 ? [] : await orElse(api.actsById(want), [] as readonly Act[]);
      if (!live) return;
      setHeld((now) => (now.doc !== doc ? now : { ...now, estimate, acts: new Map([...now.acts, ...read.map((a) => [a.id, a] as const)]) }));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each document
  }, [api, doc]);

  /* The opens of the boxes the player's lines are about (useBoxOpens): added to the Acts the lines read. The boxes left on the player's posts, and the boxes the player's own characters left (the box's own `played` row says which, whatever it holds: a gear leaves no row of its own), whose open says what was inside and what became of it. One read for the page's boxes, asked once for each box (useBoxOpens). */
  const wraps = useCallback((key: unknown) => instance.cards.some((c) => c.wraps === true && c.key === key), [instance.cards]);
  const authored = useMemo(() => new Set(current.log.playsOnMine.filter((p) => p.reach === 'post' && wraps(current.acts.get(p.play)?.payload.card)).map((p) => p.play)), [current.log.playsOnMine, current.acts, wraps]);
  const boxes = useMemo(() => [...new Set([...authored, ...current.log.cards.flatMap((c) => {
    const play = c.kind === 'played' && c.act !== null ? current.acts.get(c.act) : undefined;
    return play?.kind === 'card' && wraps(play.payload.card) ? [play.id] : [];
  })])], [authored, current.log.cards, current.acts, wraps]);
  useBoxOpens(api, doc, boxes,
    (forDoc, opens) => setHeld((now) => (now.doc !== forDoc ? now : { ...now, acts: new Map([...now.acts, ...opens.map((a) => [a.id, a] as const)]) })));

  /* The document whose older page is out: one read at a time, over presses and the tab's filling, and before any render says so. */
  const out = useRef<LogDoc | null>(null);
  /** Reads the next page and joins it to those read, answering false where it started no read. */
  const older = useCallback(() => {
    const before = current.log.before;
    if (out.current === doc || before === null) return false;
    out.current = doc;
    setHeld((now) => ({ ...now, older: 'loading' }));
    const landed = (then: (now: Held) => Held) => {
      if (out.current === doc) out.current = null;
      setHeld((now) => (now.doc === doc ? then(now) : now));
    };
    /* The read is the router's to count (the meter), and the button is busy while it is out. */
    track(readLogWhole(api, api.logPage(before), { log: current.log, acts: current.acts.values() }).then((page) => readNamed(api, page, current.acts, current.names, mine))).then(
      (page) => landed((now) => joined(now, page, mine)),
      () => landed((now) => ({ ...now, older: 'failed' })),
    );
    return true;
  }, [api, doc, current, mine, track]);

  return { data, older, olderState: current.older };
}

/** An older page joined to what is held: its rows, and the Acts, names, titles, states and boxes they name, read from it as the document's are. */
function joined(now: Held, page: LogPage, mine: readonly MyCharacter[]): Held {
  const d = logDataOf({ page, estimate: null }, mine, null, null);
  return {
    ...now,
    log: mergeLogs(now.log, page.gives === undefined ? page.log : { ...page.log, gives: page.gives }),
    acts: new Map([...now.acts, ...d.acts]),
    names: new Map([...now.names, ...d.names]),
    staff: new Set([...now.staff, ...(d.staff ?? [])]),
    titles: new Map([...now.titles, ...d.titles]),
    states: new Map([...now.states, ...d.states]),
    older: 'idle',
  };
}

function heldOf(doc: LogDoc, mine: readonly MyCharacter[], nextSettlement: string | null): Held {
  const d = logDataOf(doc, mine, nextSettlement, doc.estimate);
  return { doc, log: d.log, acts: d.acts, names: d.names, staff: d.staff ?? new Set<Id>(), titles: d.titles, states: d.states, estimate: doc.estimate, older: 'idle' };
}
