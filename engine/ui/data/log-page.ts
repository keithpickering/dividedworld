/**
 * One page of the player's log, cut from what a backend read: `KayfaApi.log`'s paging, shared by the
 * Supabase adapter (web/src/data/supabase.ts) and the in-memory backend (fake.ts), so both cut a page
 * the same way.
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
import type { LetterRow, LogBallot, PoundRow, LogPollClose, LogThreadMoved, CardEnded, CardEvent, CaughtPlay, CrowdPaid, EffectSaved, FaceDownEnd, Log, LogAppeal, LogBan, LogCosmetic, LogFall, LogGroupMove, LogDuel, LogInfraction, LogLine, LogReport, LogSettlement, LogShare, PackEvent, PlayOnMine, ScoredAs, SurfaceLogRow, TradeLogRow, WalletEvent, WrittenOnMine } from './api.ts';

/** The most rows a page reads from each source. */
export const LOG_ROWS = 200;

/** A ledger line as `my_ledger` reads it: its settlement's window, and whether the settlement kept its shares. */
export interface LedgerRow {
  readonly settlement: number;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly sharesKept: boolean;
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

/** Stub: the newest `limit` lines of everything read. */
export function newestLines(read: LogRead, limit: number = LOG_ROWS): Log {
  return cutLog(read, limit);
}

/** Stub: every row of `read`, uncut, with `before` as given. */
export function assembleLog(read: LogRead, before: string | null): Log {
  void before;
  return cutLog(read);
}

/** The page: whatever is newer than the oldest time a full source reached, and that time as the next cursor. */
export function cutLog(read: LogRead, limit: number = LOG_ROWS): Log {
  const reached = (rows: readonly unknown[], oldest: () => string) => (rows.length >= limit ? [oldest()] : []);
  const edges = [
    ...reached(read.ledger, () => read.ledger[read.ledger.length - 1]!.endsAt),
    ...reached(read.wallet, () => read.wallet[read.wallet.length - 1]!.at),
    ...reached(read.cards, () => read.cards[read.cards.length - 1]!.at),
    ...reached(read.packs, () => read.packs[read.packs.length - 1]!.at),
    ...reached(read.playsOnMine, () => read.playsOnMine[read.playsOnMine.length - 1]!.at),
    ...reached(read.writes, () => read.writes[read.writes.length - 1]!.at),
    ...reached(read.draws ?? [], () => read.draws![read.draws!.length - 1]!.at),
    ...reached(read.wallsDrawn ?? [], () => read.wallsDrawn![read.wallsDrawn!.length - 1]!.at),
    ...reached(read.ballots ?? [], () => read.ballots![read.ballots!.length - 1]!.at),
    ...reached(read.pollCloses ?? [], () => read.pollCloses![read.pollCloses!.length - 1]!.at),
    ...reached(read.moved ?? [], () => read.moved![read.moved!.length - 1]!.at),
    ...reached(read.saves, () => read.saves[read.saves.length - 1]!.savedAt),
    ...reached(read.setEnds, () => read.setEnds[read.setEnds.length - 1]!.endedAt),
    ...reached(read.caught, () => read.caught[read.caught.length - 1]!.at),
    ...reached(read.scoredAs ?? [], () => read.scoredAs![read.scoredAs!.length - 1]!.endsAt),
    ...reached(read.ended, () => read.ended[read.ended.length - 1]!.at),
    ...reached(read.infractions, () => read.infractions[read.infractions.length - 1]!.at),
    ...reached(read.bans, () => read.bans[read.bans.length - 1]!.at),
    ...reached(read.duels ?? [], () => read.duels![read.duels!.length - 1]!.endsAt),
    ...reached(read.falls ?? [], () => read.falls![read.falls!.length - 1]!.at),
    ...reached(read.groupMoves, () => read.groupMoves[read.groupMoves.length - 1]!.at),
    ...reached(read.reports, () => read.reports[read.reports.length - 1]!.at),
    ...reached(read.appeals, () => read.appeals[read.appeals.length - 1]!.at),
    ...reached(read.cosmetics, () => read.cosmetics[read.cosmetics.length - 1]!.at),
    ...reached(read.trades ?? [], () => read.trades![read.trades!.length - 1]!.at),
    ...reached(read.letters ?? [], () => read.letters![read.letters!.length - 1]!.at),
    ...reached(read.pound ?? [], () => read.pound![read.pound!.length - 1]!.at),
  ];
  /* The newest of the times a full source reached, as that source wrote it, so the next read starts exactly there. */
  const after = edges.length === 0 ? null : edges.reduce((a, b) => (micros(b) > micros(a) ? b : a));
  const cut = after === null ? null : micros(after);
  const keep = (iso: string) => cut === null || micros(iso) > cut;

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
     so it is a settlement here with no lines, where the ledger would have held it (it ended after the page's cut); a settlement the ledger does hold is never replaced. */
  const crowdKept = new Set(read.wallet.filter((e) => e.kind === 'crowd' && e.settlement !== null && keep(e.at)).map((e) => e.settlement));
  const crowd = (read.crowd ?? []).filter((c) => crowdKept.has(c.settlement));
  for (const c of crowd) {
    if (!settlements.has(c.settlement) && keep(c.endsAt)) settlements.set(c.settlement, { row: { settlement: c.settlement, startsAt: c.startsAt, endsAt: c.endsAt, sharesKept: true, character: '', reason: '', amount: 0 }, lines: new Map(), order: [] });
  }
  const byShare = (a: LogShare, b: LogShare) => Math.abs(b.amount) - Math.abs(a.amount) || (a.act < b.act ? -1 : a.act > b.act ? 1 : 0) || String(a.quadrant).localeCompare(String(b.quadrant));
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const cardOf = (l: LedgerRow) => (typeof l.params?.card === 'string' ? l.params.card : '');
  const out: LogSettlement[] = [...settlements.values()]
    .sort((a, b) => micros(b.row.endsAt) - micros(a.row.endsAt))
    .map(({ row, lines, order }) => ({
      id: row.settlement, startsAt: row.startsAt, endsAt: row.endsAt, sharesKept: row.sharesKept,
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
    before: after,
  };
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
