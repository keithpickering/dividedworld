/**
 * One page of the player's log, from what a backend read, shared by the Supabase adapter (web/src/data/supabase.ts) and the
 * in-memory backend (fake.ts).
 *
 * `logPage` pages by lines (docs/plans/2026-12-27-log-page-reads-plan.md, Task 3): a page is the newest `LOG_ROWS` lines of every
 * source together, which the server cuts itself (`log_page`, 0690), so the adapter only files its rows (`assembleLog`) and the
 * in-memory backend cuts by the same rule (`newestLines`). A line is one row of a source; a settlement's ledger rows are one line,
 * shares and crowd rows are none, and a back whose time passed is one though it gives a card row and a set-end row.
 *
 * The rest of this header is `KayfaApi.log`'s paging (`cutLog`), which no screen calls and Task 4 of that plan leaves to the tests.
 *
 * A backend reads each source of the log newest first, at or before the cursor, at most `LOG_ROWS`
 * rows: the ledger's lines by their settlement's end, the wallet's events, the card ledger, the packs and the
 * plays on the player's posts and the texts cards wrote on them by when each happened, the effects' saves by when each was saved, the
 * player's face-down cards by when each sprang or ended, the player's caught plays by when each was played, the card plays an admin ended by when each was ended, and
 * the player's own infractions, bans, reports and appeals by when each was made, and their decided duels by their settlement's end,
 * and their letters to the Pound and what became of the characters they gave up by when each happened.
 * A staff move into a group (`groupMoves`) is paged by when it landed, with its end and its appeal's ruling on the same row: a recent end or ruling dated after its move shows
 * on the move's page, with its own time on its line, as an appeal's ruling does with `appeals`.
 * The shares are read whole for the settlements read. A source that came back full may hold more at
 * its oldest row's time and before, so the page ends there: it keeps what is newer than the newest of
 * those times (`after`), and the next page reads from that time on, at or before it. A source that
 * came back short has nothing older, and limits nothing.
 *
 * So a page holds whole settlements: a settlement whose lines ran past a full read is left for the
 * next page, whole. A settlement has at most a line per character, reason and card (the ledger's unique
 * index, 0034, and 0150), a few dozen for a player, far under `LOG_ROWS`.
 *
 * A source that does hold `LOG_ROWS` rows at one instant would cut the page exactly where it was read from
 * and hand back the same cursor, and Show older lines would read that page forever (#89 F4). Of the two
 * ways the glass cleanup's plan gave, the page reads that instant again, every row there with no limit,
 * and moves the cursor to the microsecond before it (`readLogPage`); it does not fail, since a failure
 * would leave the older lines out of reach, a dead end of its own. Weighed at a busy instance: the views
 * are the caller's own, so the second read holds one player's rows at one instant. A settlement writes
 * at most a line per character, reason and card (with 6 characters and a class's handful of reasons, some 30)
 * and one wallet event; an action writes a row or two. So it is tens of rows, read only on a page that
 * would not move. It reaches `LOG_ROWS` only where rows were written in bulk at one time (a backfill),
 * and even then it is that player's own rows at that instant, never more than their whole history.
 */
import { lineKey } from '../../rules/settle.ts';
import type { LetterRow, LogBallot, PoundRow, LogPollClose, LogThreadMoved, CardEnded, CardEvent, CaughtPlay, CrowdPaid, EffectSaved, FaceDownEnd, Log, LogAppeal, LogBan, LogCosmetic, LogFall, LogGroupMove, LogDuel, LogInfraction, LogLine, LogPage, LogReport, LogSettlement, LogShare, PackEvent, PlayOnMine, ScoredAs, SurfaceLogRow, TradeLogRow, WalletEvent, WrittenOnMine } from './api.ts';

/** The most rows a page reads from each source. */
export const LOG_ROWS = 200;

/** A ledger line as `my_ledger` reads it: its settlement's window, and whether the settlement kept its shares. */
export interface LedgerRow {
  readonly settlement: number;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly sharesKept: boolean;
  /** What its settlement counted by; absent where it counted by none. */
  readonly multiplier?: number;
  readonly character: string;
  readonly reason: string;
  readonly amount: number;
  /** The numbers its reason's words state (`my_ledger.params`, 0073); absent where the row has none. */
  readonly params?: Readonly<Record<string, number | string>>;
}

/** A share as `my_ledger_shares` reads it, named by its line's settlement, character, reason and card (null where the entry names none). */
export interface ShareRow extends LogShare {
  readonly settlement: number;
  readonly character: string;
  readonly reason: string;
  readonly card: string | null;
}

/** What one page's reads returned, each source newest first and at most `limit` rows; the shares whole for the settlements read. */
export interface LogRead {
  readonly ledger: readonly LedgerRow[];
  readonly shares: readonly ShareRow[];
  readonly wallet: readonly WalletEvent[];
  /** The caller's crowd rows (`my_crowd_paid`) for the settlements the wallet rows read name, with their windows; a backend or an older payload that has none leaves it out. Not paged by time: it follows the wallet rows. */
  readonly crowd?: readonly CrowdPaid[];
  readonly cards: readonly CardEvent[];
  readonly packs: readonly PackEvent[];
  readonly playsOnMine: readonly PlayOnMine[];
  readonly writes: readonly WrittenOnMine[];
  /** The draws of the caller's characters and the washes that cut them (`my_draws`), and the draws and washes on their own posts' surfaces (`my_walls_drawn_on`); a backend or an older payload that has none leaves them out. */
  readonly draws?: readonly SurfaceLogRow[];
  readonly wallsDrawn?: readonly SurfaceLogRow[];
  /** The caller's own ballots (`my_ballots`) and the admin closes of their polls (`my_poll_closes`); a backend or an older payload that has none leaves them out. */
  readonly ballots?: readonly LogBallot[];
  readonly pollCloses?: readonly LogPollClose[];
  /** The moves of threads the caller's characters started (`my_threads_moved`); a backend or an older payload that has none leaves it out. */
  readonly moved?: readonly LogThreadMoved[];
  readonly saves: readonly EffectSaved[];
  readonly setEnds: readonly FaceDownEnd[];
  readonly caught: readonly CaughtPlay[];
  /** The caller's characters' scored-as rows, newest settlement first (`my_scored_as`); a backend or an older payload that has none leaves it out. */
  readonly scoredAs?: readonly ScoredAs[];
  readonly ended: readonly CardEnded[];
  readonly infractions: readonly LogInfraction[];
  readonly bans: readonly LogBan[];
  /** The caller's characters' decided duels, newest settlement first (`my_duels`, 0513); a backend or an older payload that has none leaves it out. */
  readonly duels?: readonly LogDuel[];
  /** The filings that landed on a character that took the fall for the caller's posts (`my_falls_taken`); a backend or an older payload that has none leaves it out. */
  readonly falls?: readonly LogFall[];
  readonly groupMoves: readonly LogGroupMove[];
  readonly reports: readonly LogReport[];
  readonly appeals: readonly LogAppeal[];
  readonly cosmetics: readonly LogCosmetic[];
  /** The caller's own trades (`my_trade_log_rows`); a backend or an older payload that has none leaves it out (the older pages' views read none). */
  readonly trades?: readonly TradeLogRow[];
  /** The caller's letters to the Pound (`my_letters`) and what became of the characters they gave up (`my_pound`), 0555; a backend or an older payload that has none leaves them out. */
  readonly letters?: readonly LetterRow[];
  readonly pound?: readonly PoundRow[];
}

/**
 * A time as microseconds since the epoch: Postgres keeps microseconds, and a cursor cut to
 * milliseconds would skip a row that fell between two of them. Fits a double exactly (2^53 µs is
 * some 285 years).
 */
export function micros(iso: string): number {
  const fraction = /T\d\d:\d\d:\d\d\.(\d+)/.exec(iso)?.[1] ?? '';
  return Math.floor(Date.parse(iso) / 1000) * 1_000_000 + Number(fraction.slice(0, 6).padEnd(6, '0'));
}

/** Every row `keep` takes of what was read, filed as the screens draw it: the ledger's rows by settlement with their shares. `keepStub` takes the end of a settlement known by a crowd row alone. */
function file(read: LogRead, keep: (iso: string) => boolean, keepStub: (iso: string) => boolean): Omit<Log, 'before'> {
  const settlements = new Map<number, { readonly row: LedgerRow; readonly lines: Map<string, LogShare[]>; readonly order: LedgerRow[] }>();
  for (const row of read.ledger) {
    if (!keep(row.endsAt)) continue;
    const s = settlements.get(row.settlement) ?? { row, lines: new Map<string, LogShare[]>(), order: [] };
    settlements.set(row.settlement, s);
    s.lines.set(lineKey(row.character, row.reason, row.params?.card), []);
    s.order.push(row);
  }
  for (const share of read.shares) {
    const line = settlements.get(share.settlement)?.lines.get(lineKey(share.character, share.reason, share.card));
    line?.push({ act: share.act, quadrant: share.quadrant, amount: share.amount });
  }
  /* Crowd pay follows the wallet rows kept, as the shares follow the ledger's: the rows of a settlement whose crowd event the page holds. A settlement whose only line of the player's is crowd pay has no ledger row,
     so it is a settlement here with no lines, where `keepStub` takes its end; a settlement the ledger does hold is never replaced. */
  const crowdKept = new Set(read.wallet.filter((e) => e.kind === 'crowd' && e.settlement !== null && keep(e.at)).map((e) => e.settlement));
  const crowd = (read.crowd ?? []).filter((c) => crowdKept.has(c.settlement));
  for (const c of crowd) {
    if (!settlements.has(c.settlement) && keepStub(c.endsAt)) settlements.set(c.settlement, { row: { settlement: c.settlement, startsAt: c.startsAt, endsAt: c.endsAt, sharesKept: true, character: '', reason: '', amount: 0 }, lines: new Map(), order: [] });
  }
  const byShare = (a: LogShare, b: LogShare) => Math.abs(b.amount) - Math.abs(a.amount) || (a.act < b.act ? -1 : a.act > b.act ? 1 : 0) || String(a.quadrant).localeCompare(String(b.quadrant));
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const cardOf = (l: LedgerRow) => (typeof l.params?.card === 'string' ? l.params.card : '');
  const out: LogSettlement[] = [...settlements.values()]
    .sort((a, b) => micros(b.row.endsAt) - micros(a.row.endsAt))
    .map(({ row, lines, order }) => ({
      id: row.settlement, startsAt: row.startsAt, endsAt: row.endsAt, sharesKept: row.sharesKept, ...(row.multiplier === undefined ? {} : { multiplier: row.multiplier }),
      /* By character, then reason, then card (none first): ordered here, whatever order the read handed its rows in, so both backends hand the screens one order. */
      lines: [...order].sort((a, b) => cmp(a.character, b.character) || cmp(a.reason, b.reason) || cmp(cardOf(a), cardOf(b))).map((l): LogLine => ({ character: l.character, reason: l.reason, amount: l.amount, ...(l.params ? { params: l.params } : {}), shares: [...lines.get(lineKey(l.character, l.reason, l.params?.card))!].sort(byShare) })),
    }));
  return {
    settlements: out,
    wallet: read.wallet.filter((e) => keep(e.at)),
    ...(read.crowd === undefined ? {} : { crowd }),
    cards: read.cards.filter((e) => keep(e.at)),
    packs: read.packs.filter((e) => keep(e.at)),
    playsOnMine: read.playsOnMine.filter((e) => keep(e.at)),
    writes: read.writes.filter((e) => keep(e.at)),
    ...(read.draws === undefined ? {} : { draws: read.draws.filter((e) => keep(e.at)) }),
    ...(read.wallsDrawn === undefined ? {} : { wallsDrawn: read.wallsDrawn.filter((e) => keep(e.at)) }),
    ...(read.ballots === undefined ? {} : { ballots: read.ballots.filter((e) => keep(e.at)) }),
    ...(read.pollCloses === undefined ? {} : { pollCloses: read.pollCloses.filter((e) => keep(e.at)) }),
    ...(read.moved === undefined ? {} : { moved: read.moved.filter((e) => keep(e.at)) }),
    saves: read.saves.filter((e) => keep(e.savedAt)),
    setEnds: read.setEnds.filter((e) => keep(e.endedAt)),
    caught: read.caught.filter((e) => keep(e.at)),
    ...(read.scoredAs === undefined ? {} : { scoredAs: read.scoredAs.filter((e) => keep(e.endsAt)) }),
    ended: read.ended.filter((e) => keep(e.at)),
    infractions: read.infractions.filter((e) => keep(e.at)),
    bans: read.bans.filter((e) => keep(e.at)),
    ...(read.duels === undefined ? {} : { duels: read.duels.filter((e) => keep(e.endsAt)) }),
    falls: (read.falls ?? []).filter((e) => keep(e.at)),
    groupMoves: read.groupMoves.filter((e) => keep(e.at)),
    reports: read.reports.filter((e) => keep(e.at)),
    appeals: read.appeals.filter((e) => keep(e.at)),
    cosmetics: read.cosmetics.filter((e) => keep(e.at)),
    ...(read.trades === undefined ? {} : { trades: read.trades.filter((e) => keep(e.at)) }),
    ...(read.letters === undefined ? {} : { letters: read.letters.filter((e) => keep(e.at)) }),
    ...(read.pound === undefined ? {} : { pound: read.pound.filter((e) => keep(e.at)) }),
  };
}

/** The times of each source's rows, in the order read: newest first. The ledger's are its settlements' ends. */
function sourceTimes(read: LogRead, setEnds: LogRead['setEnds'] = read.setEnds): readonly (readonly string[])[] {
  const at = (rows: readonly { readonly at: string }[] = []) => rows.map((r) => r.at);
  return [
    read.ledger.map((r) => r.endsAt), at(read.wallet), at(read.cards), at(read.packs), at(read.playsOnMine), at(read.writes), at(read.draws), at(read.wallsDrawn),
    at(read.ballots), at(read.pollCloses), at(read.moved), read.saves.map((r) => r.savedAt), setEnds.map((r) => r.endedAt), at(read.caught),
    (read.scoredAs ?? []).map((r) => r.endsAt), at(read.ended), at(read.infractions), at(read.bans), (read.duels ?? []).map((r) => r.endsAt), at(read.falls),
    at(read.groupMoves), at(read.reports), at(read.appeals), at(read.cosmetics), at(read.trades), at(read.letters), at(read.pound),
  ];
}

/** The time of every line read, as the server's page rule counts them (`log_page`): a settlement once, and a back whose time passed once. */
function lineTimes(read: LogRead): string[] {
  /* A lapsed back's returned card and its set-end row are written at one instant, and each pair there is one line. */
  const returned = new Map<number, number>();
  for (const c of read.cards) if (c.kind === 'returned') returned.set(micros(c.at), (returned.get(micros(c.at)) ?? 0) + 1);
  const alone = read.setEnds.filter((e) => {
    const n = e.endedBy === 'time' ? returned.get(micros(e.endedAt)) ?? 0 : 0;
    if (n > 0) returned.set(micros(e.endedAt), n - 1);
    return n === 0;
  });
  const [, ...rest] = sourceTimes(read, alone);
  return [...new Map(read.ledger.map((r) => [r.settlement, r.endsAt])).values(), ...rest.flat()];
}

/*
 * In the two pages below, a settlement known by a crowd row alone is always made, whatever its end is against the cursor: the crowd row
 * follows its wallet row and comes on no other page. Where its ledger lines are on an older one, `mergeLogs` keeps the copy with lines.
 */
const always = () => true;

/** Every row of `read`, uncut, with `before` as given: a page the server has already cut. */
export function assembleLog(read: LogRead, before: string | null): Log {
  return { ...file(read, always, always), before };
}

/**
 * The newest `limit` lines of `read`, which holds every row at or before a cursor: `log_page`'s own page rule, for the in-memory backend.
 * With more lines than that, the page is what is newer than the next line, and `before` is its time; where the newest `limit + 1` are one
 * instant there is nothing newer, so the page is that instant whole and `before` the microsecond before it.
 */
export function newestLines(read: LogRead, limit: number = LOG_ROWS): Log {
  const times = lineTimes(read).sort((a, b) => micros(b) - micros(a));
  const next = times[limit];
  if (next === undefined) return assembleLog(read, null);
  const edge = micros(next);
  if (micros(times[0]!) > edge) return { ...file(read, (iso) => micros(iso) > edge, always), before: next };
  return { ...file(read, (iso) => micros(iso) >= edge, always), before: times.some((t) => micros(t) < edge) ? justBefore(next) : null };
}

/** The page: whatever is newer than the oldest time a full source reached, and that time as the next cursor. */
export function cutLog(read: LogRead, limit: number = LOG_ROWS): Log {
  const edges = sourceTimes(read).flatMap((times) => (times.length >= limit ? [times[times.length - 1]!] : []));
  /* The newest of the times a full source reached, as that source wrote it, so the next read starts exactly there. */
  const after = edges.length === 0 ? null : edges.reduce((a, b) => (micros(b) > micros(a) ? b : a));
  const cut = after === null ? null : micros(after);
  const keep = (iso: string) => cut === null || micros(iso) > cut;
  return { ...file(read, keep, keep), before: after };
}

/** What a page reads from each source: newest first at or before `before`, at most `limit` rows; or every row at exactly `at`. */
export type LogRange = { readonly before: string | null; readonly limit: number } | { readonly at: string };

/** The microsecond just before `iso`, written to the microsecond in UTC: a cursor at or before it reads nothing at `iso`. */
export function justBefore(iso: string): string {
  const m = micros(iso) - 1;
  const seconds = Math.floor(m / 1_000_000);
  return `${new Date(seconds * 1000).toISOString().slice(0, 19)}.${String(m - seconds * 1_000_000).padStart(6, '0')}+00:00`;
}

/** Whether a page moves the cursor back from the one it was read with (a first page always does). */
function moves(page: Log, before: string | null): boolean {
  return before === null || page.before === null || micros(page.before) < micros(before);
}

/** The page of every row at one instant, and the microsecond before it as the next cursor. */
function atInstant(read: LogRead, at: string): Log {
  return { ...cutLog(read, Infinity), before: justBefore(at) };
}

/**
 * One page of the log from a backend's reads (both backends page through here). A page cut where it was read from is read
 * again at that one instant, whole, and the next cursor is the microsecond before it, so a cursor only ever moves back and
 * every row is read once (the header says why, and what the second read can cost).
 */
export async function readLogPage(read: (range: LogRange) => LogRead | Promise<LogRead>, before: string | null, limit: number = LOG_ROWS): Promise<Log> {
  const page = cutLog(await read({ before, limit }), limit);
  return moves(page, before) ? page : atInstant(await read({ at: before! }), before!);
}

/** `readLogPage` over reads that answer at once, as the in-memory backend's do (fake.ts). */
export function readLogPageNow(read: (range: LogRange) => LogRead, before: string | null, limit: number = LOG_ROWS): Log {
  const page = cutLog(read({ before, limit }), limit);
  return moves(page, before) ? page : atInstant(read({ at: before! }), before!);
}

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

/**
 * Two pages of the log as one, with what the lines of both name: the newer's rows first, each Act, character, thread and board once, and the
 * rest (the standings, the season) the newer's. For the summary (`loadLog`), which draws one settlement of the pages and none of the lines a gap between them leaves out.
 */
export function joinPages(newer: LogPage, older: LogPage): LogPage {
  const once = <T extends { readonly id: string }>(a: readonly T[], b: readonly T[]): T[] => { const have = new Set(a.map((x) => x.id)); return [...a, ...b.filter((x) => !have.has(x.id))]; };
  return {
    ...newer, log: mergeLogs(newer.log, older.log), acts: once(newer.acts, older.acts), people: once(newer.people, older.people),
    threads: once(newer.threads, older.threads), boards: once(newer.boards, older.boards), states: { ...older.states, ...newer.states },
    ...(newer.gives === undefined && older.gives === undefined ? {} : { gives: [...(newer.gives ?? []), ...(older.gives ?? [])] }),
  };
}
