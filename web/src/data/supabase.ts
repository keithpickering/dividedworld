/**
 * The Supabase adapter: `KayfaApi` (engine/ui/data/api.ts) on `@supabase/supabase-js`.
 *
 * This is the one place a Supabase client lives ("Portable by construction"), and it reads only
 * what tools/check-web-reads.mjs allows: public projections and the signed-in player's own rows.
 * Every write goes through the `act` function (it validates and sends the broadcasts) except the
 * fifteen rpcs that have no `act` equivalent (mark_read, set_preferences, close_cue, follow_cue, see_alerts, see_settlement, see_welcome, see_tip, resume_tips,
 * skip_tips, restore_tips, replay_tour, set_profile, release_effect, post_update, which is an admin's alone) and the
 * avatar, which is a multipart form to the `avatar` function. Sign-in goes through the `account`
 * function only; Auth's own code endpoints are never called, and the session the `account` function
 * answers with is installed with `auth.setSession`.
 *
 * Failures, in three kinds:
 * - A refusal: an edge function's 4xx `{error, field?}`, or a direct rpc's PostgREST error that
 *   carries the hint `kayfabb.refusal`, is the server's own words for the player, and is passed
 *   through as `{ok: false, error, field?}`.
 * - Anything else is a plain refusal in words written here that quote nothing from inside: no
 *   PostgREST detail, no table or constraint name.
 * - A read that fails in transport (the fetch threw, or a 5xx) is retried once on the request
 *   itself; a second failure throws. ("Three unrelated timeouts are not a poison pill".)
 *
 * A write through `act` of an action in ONCE (engine/rules/actions.ts) carries an id of its own, which the database
 * runs once (docs/plans/2026-12-24-one-press-design.md). With no answer, or a 5xx, it is posted again with that id after
 * each of RESEND_WAITS, and only as the account that pressed; with none after that, the refusal carries the press
 * (`unanswered`) for `settle` to ask after. The posting stops once a newer press about the same thing was made on the
 * page. A keepalive press, sent as a page closes, is posted once; a reaction with no answer as the page closes goes
 * once more then, by keepalive. Every other write
 * (an `act` action outside ONCE, a direct rpc, another function) is never resent: a repeat is the player's decision
 * after looking.
 *
 * No read counts rows. A count over a table that grows with the game (a board's threads, a character's
 * Acts, the season's characters) is work per view that grows with the instance, so every total a screen
 * shows is a counter a trigger keeps (board_counts, character_post_counts, season_size) or comes
 * from an index range on the server (standing_place, standings_page); tools/check-web-reads.mjs refuses a `count` option.
 *
 * Nothing sent here carries the HUD's character beyond the request body the action needs: it is
 * never in a URL, a header or a channel name.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SignedIn } from '../../../engine/ui/data/api.ts';
import { forgedList } from '../../../engine/bbcode/quoted.ts';
import { DEFAULT_PREFERENCES, LOST_ANSWER, pollHeard, NOT_SENT, PLAY_FROM, ReadFailure, REPORT_LIMIT, REPORT_REFUNDS, SPUN_FROM_MAX } from '../../../engine/ui/data/api.ts';
import { assembleLog, LOG_ROWS, readLogPage, type LedgerRow, type LogRange, type LogRead, type ShareRow } from '../../../engine/ui/data/log-page.ts';
import { buildMoveNotice, toDemand, toProgress } from '../../../engine/ui/data/moves.ts';
import { ADMIN_AWARDS_PAGE, ALERTS_PAGE, ALERTS_UNREAD_BOUND, MOVES_LOG_PAGE, REIGNS_PAGE, SEASON_NEWS_PAGE, TROPHIES_PAGE, TROPHY_FAILURES_PAGE, UPDATES_PAGE } from '../../../engine/ui/data/api.ts';
import { RECORD_PAGE } from '../../../engine/ui/profile/record.ts';
import { ENGINE_DEFAULT_PRONOUNS, normalizePronouns, type PronounSet } from '../../../engine/rules/pronouns.ts';
import type { JobRow } from '../../../engine/rules/jobs.ts';
import { ALERT_KINDS, type AlertKind } from '../../../engine/rules/alerts.ts';
import type { Group, GiveLine, GroupPlay, Pick as TradePick, WantLine } from '../../../engine/rules/trades.ts';
import { ALIGNMENTS, type Alignment } from '../../../engine/rules/types.ts';
import { GEAR_VIEWS, type GearView, type Piece } from '../../../engine/rules/cosmetics.ts';
import { RARITIES, type Rarity } from '../../../engine/rules/cards.ts';
import type { Career } from '../../../engine/system/career.ts';
import type { HandoffFacts } from '../../../engine/system/meeting.ts';
import type {
  SurfaceAct, SurfaceActs, SurfaceNow, SurfaceThen, SurfaceWritten, Ballot, Poll, PollCounts, PollEvent, PollVoter, PollWritten,
  AdminJob, AdminJobs, AdminQueue, AllowedAddress, Apology, KnownLink, LinkAccount, LinkFlag, LinksPage, Bar, BoardName, CrowdDay, HandoverTodo, MoveEnded, MoveInForce, MoveNow, MoveLogRow, MovesLog, QueuedMove, StaffCardPlay, StaffProfile,
  Act, ActKind, AdminAward, AdminKind, Answer, AvatarUpload, BeltCursor, BeltPage, BeltReign, RandomEvent, ShownTrophy, TrophyAwardFailure, TrophyItem, TrophySprite, WardrobeItem, Board, Bought, Unsealed, SealedPack, Donated, DriveGift, DriveGifts, BoardSummary, CardEnded, ScoredAs, CardEvent, PackEvent, SurfaceLogRow, WrittenOnMine, CaughtPlay, Character, CharacterCounts, Office, ClassReveal, CreatedCharacter, Estimate, EstimateLine, FaceDownEnd,
  Alert, ContactLink, EffectState, Tail, KindCount, KindPage, PostHit, SearchCursor, SearchPage, SearchQuery, Suggestions, ThreadHit, SeasonFinished, SeasonNewsItem, SeasonRecordRow, SeasonResultRow, SeasonShown, TallyName, Update, FollowedThread, Frame, HeldCard, Id, KayfaApi, MyCharacter, MyInvite, MyReaction, PendingTurn, PinnedThread, PlayAbove, PageOrigin, PlayMoment, Preferences, Rewind, RewindMoment, Refusal, ScreenSettings, Season, Session, Standing,
  Tally, StandingPlace, ThreadSummary, OriginPlace, PlaceOn, TurnAnnounced, Entrance, TurnAsked, Wallet, WalletEvent, CrowdPaid,
  TradeShown, TradeOffer, TradeCursor, TradingPage, TradedOffer, TradesRecent, TradeLogRow, OfferPosted, OfferTaken, OfferWithdrawn,
  Boot, BoardPage, BoardRef, BoardStub, Settled, Unanswered, StaffPin, IndexPage, Opened, AdminSlot, Slot, SlotMove, Presence, ProfilePage, RecordPage, ThreadPage, ThreadPerson, MyCharactersPage, SeasonPage, AlertsPage, UpdatesPage, QueuePage, ReportsPage, MyHiddenVersion, AdminReport, AdminReview, FailedMail, PastDecision, ConductLogRow, LogPage,
  BarState, LetterRow, Placement, PoundMask, PoundPage, PoundRow,
  AppealResult, AppealVerdict, InterceptResult, MyBan, LogAppeal, LogBan, LogDuel, LogCosmetic, LogBallot, LogPollClose, LogThreadMoved, LogGive, LogPlace, LogFall, LogGroupMove, GroupMoveEndWhy, LogInfraction, LogReport, ReportResult, ReportVerdict, Visit, VisitBand, VisitChallenge, VisitCharge, VisitEnd, VisitOutcome, VisitStory, Exchange,
} from '../../../engine/ui/data/api.ts';

export interface SupabaseApiOptions {
  readonly url: string;
  readonly publishableKey: string;
  /** The instance's compiled defaults: used for a key screen_settings does not hold. */
  readonly settingsFallback: ScreenSettings;
  /** For tests; the platform's `fetch` otherwise. */
  readonly fetch?: typeof fetch;
  /** Waits; the browser's timer by default. */
  readonly wait?: (ms: number) => Promise<void>;
  /** For tests of the live channels: a client made elsewhere. */
  readonly client?: SupabaseClient;
  /** Applied to every character the adapter reads, once, where it is made: the instance's pictures for its staff (engine/ui/data/staff-faces.ts). */
  readonly face?: (character: Character) => Character;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
/** A square avatar's storage key as the URL the screens show, null for none (the factory's `avatarUrl`). */
type AvatarOf = (key: string | null) => string | null;

const REFUSAL_HINT = 'kayfabb.refusal';
/** The hint a refusal for a barred account carries (0236_conduct.sql, refuse_if_barred). */
const BARRED_HINT = 'kayfabb.barred';
const LOST = LOST_ANSWER;
const NOT_DONE = 'that could not be done right now; try again';
const NOT_READ = 'that could not be read right now; try again';
/** PostgREST answers at most this many rows to one request unless told fewer; every list read here asks for fewer, ordered. */
const ROW_CAP = 1000;
const rowLimit = (n: number) => Math.max(1, Math.min(Math.floor(n), ROW_CAP));
/** The most ids one read by id names, so its address stays short whoever asks (a page of the log can name a thousand Acts). */
const ID_CHUNK = 100;
/** The most posts one `post_tails` call takes (0149). */
const TAILS_CALL = 200;
/** The most posts one `post_plays` call takes (0410); a longer list is read in calls of this many, run together. */
const POST_PLAYS_CALL = 200;
const chunks = <T,>(xs: readonly T[]): T[][] => Array.from({ length: Math.ceil(xs.length / ID_CHUNK) }, (_, i) => xs.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK));
/**
 * A read by many ids, one request per chunk of them, run together. Every list a read by id takes can grow on a busy
 * instance (a page's plays, a gap of missed posts), so none goes into one address (#104; tools/check-id-reads.mjs holds
 * it). One chunk's failure fails the whole read: a missing chunk would read as no reactions, or a reader held again.
 */
const byChunks = async <I, T>(ids: readonly I[], read: (part: I[]) => Promise<T[]>): Promise<T[]> => (await Promise.all(chunks([...new Set(ids)]).map(read))).flat();
/** Code-point order, never a locale's: a timestamp PostgREST writes (one offset, trailing zeros trimmed) and a lowercase uuid sort as the server sorts them. */
const byCodePoint = (a: unknown, b: unknown): number => {
  const x = String(a ?? '');
  const y = String(b ?? '');
  return x < y ? -1 : x > y ? 1 : 0;
};
/**
 * The rows of an ordered read asked of each chunk, as one query would answer them: sorted by `column` ascending, then
 * by `key` (the row's id), so ties fall the same way on every screen, and cut to `limit`. Each chunk was asked for the
 * whole limit, since one chunk can hold every one of the top rows.
 */
const merged = <R extends Record<string, unknown>>(rows: readonly R[], column: keyof R, key: keyof R, limit?: number): R[] => {
  const out = [...rows].sort((a, b) => byCodePoint(a[column], b[column]) || byCodePoint(a[key], b[key]));
  return limit === undefined ? out : out.slice(0, limit);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How long after each try of a press with no answer the next one is posted: about ten seconds in all. */
const RESEND_WAITS = [1000, 2000, 3000, 4000];
/** No copy of a press is posted from this long after it, however slowly its tries failed, or if the device slept between them. */
const RESEND_WITHIN_MS = 30_000;
/** A version 4 UUID for a press. Built from `getRandomValues`, since `randomUUID` is missing outside a secure context. */
function newRequest(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* ------------------------------------------------------------------- row mappers ---- */

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** A season place as the reads answer it: a number, or null where the mask is unplaced (a standing of 0 or below, #492). */
const placeOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** A jsonb object of numbers by key (a ledger row's `params`, 0073), and for a card's boost the card's key as a string; null where it is none or holds anything else. */
const numbers = (v: unknown): Readonly<Record<string, number | string>> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x))) ? v as Record<string, number | string> : null;

/** A row of account_preferences, or set_preferences' answer, in the screens' words; a column it lacks is its default. */
function toPreferences(r: Row): Preferences {
  const d = DEFAULT_PREFERENCES;
  return {
    theme: r['theme'] ?? d.theme, mode: r['mode'] === 'light' || r['mode'] === 'dark' ? r['mode'] : d.mode, postbit: r['postbit'] ?? d.postbit, motion: r['motion'] ?? d.motion,
    smoke: r['smoke'] ?? d.smoke, contrast: r['contrast'] ?? d.contrast, textSize: num(r['text_size'], d.textSize) as Preferences['textSize'],
    tilt: r['tilt'] === 'on' ? 'on' : d.tilt,
    effects: r['effects'] === 'bright' ? 'bright' : d.effects,
    gameSound: r['game_sound'] === 'on' ? 'on' : d.gameSound, gameVolume: num(r['game_volume'], d.gameVolume),
    interfaceSound: r['interface_sound'] === 'on' ? 'on' : d.interfaceSound, interfaceVolume: num(r['interface_volume'], d.interfaceVolume),
    cuesClosed: Array.isArray(r['cues_closed']) ? r['cues_closed'].filter((k): k is string => typeof k === 'string') : d.cuesClosed,
    cuesFollowed: Array.isArray(r['cues_followed']) ? r['cues_followed'].filter((k): k is string => typeof k === 'string') : d.cuesFollowed,
    alertsSeenAt: str(r['alerts_seen_at']), settlementSeen: str(r['settlement_seen']),
    /* A kind this build does not know (a newer server's) is no kind here; a choice never made stays null, which is not an empty one. */
    toasts: Array.isArray(r['toasts']) ? r['toasts'].filter((k): k is AlertKind => (ALERT_KINDS as readonly unknown[]).includes(k)) : null,
    welcomedAt: str(r['welcomed_at']), tips: r['tips'] === 'off' ? 'off' : d.tips,
    tipsSeen: Array.isArray(r['tips_seen']) ? r['tips_seen'].filter((k): k is string => typeof k === 'string') : d.tipsSeen,
    titlebarFrom: str(r['titlebar_from']), titlebarTo: str(r['titlebar_to']),
    captions: r['captions'] === 'off' || r['captions'] === 'all' ? r['captions'] : d.captions,
  };
}

/** Where a play beyond a post goes, as the act function reads it (engine/rules/actions.ts): nothing for a post's. */
const beyond = (reach: string | undefined, fromPost: string | undefined): Record<string, unknown> =>
  (reach && reach !== 'post' ? { reach, ...(fromPost ? { post: fromPost } : {}) } : {});

/** The characters a body puts words in the mouth of, as the act function reads them (engine/rules/actions.ts): nothing when there are none. */
const framed = (framing: readonly string[] | undefined): Record<string, unknown> => (framing && framing.length > 0 ? { framing } : {});

/** A draw or a wash as `surface_acts` carries it: the public Act, and a draw's `share`, the cells it owns now, and `places`, where its groups are attached in the version shown. */
function toSurfaceAct(r: Row): SurfaceAct {
  return { ...toAct(r), ...(typeof r['share'] === 'number' ? { share: r['share'] } : {}), ...(Array.isArray(r['places']) ? { places: r['places'] as NonNullable<SurfaceAct['places']> } : {}) };
}
/** What draw_on_surface and wash_surface answer: the Act's projection, the cells now covered and the live Acts' ids. */
function toSurfaceWritten(r: Row): SurfaceWritten {
  return { ...toSurfaceAct(r), covered: num(r['covered']), live: (Array.isArray(r['live']) ? r['live'] : []).filter((x): x is Id => typeof x === 'string') };
}
/** thread_page's `surfaces`: by surface play, its cells covered and its live Acts' ids. */
function toSurfaces(v: unknown): Record<Id, SurfaceNow> {
  if (!isObject(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, s]) => isObject(s)).map(([play, s]) => [play, { covered: num((s as Row)['covered']), live: ((s as Row)['live'] as unknown[] | undefined ?? []).filter((x): x is Id => typeof x === 'string') }]));
}

function toAct(r: Row): Act {
  return {
    id: r['id'],
    character: r['character'] ?? null,
    kind: r['kind'] as ActKind,
    thread: r['thread'],
    targetActId: r['target_act_id'] ?? null,
    seq: r['seq'] ?? null,
    createdAt: r['created_at'],
    payload: r['payload'] ?? {},
    currentPayload: r['current_payload'] ?? r['payload'] ?? {},
    editedAt: r['edited_at'] ?? null,
    shownEditedAt: r['shown_edited_at'] ?? null,
    ...(r['hidden'] === true ? { hidden: true } : {}),
    ...(r['any_hidden'] === true ? { anyHidden: true } : {}),
    ...(r['concealing'] === true ? { concealing: true } : {}),
    ...(r['payload_hidden'] === true ? { payloadHidden: true } : {}),
    ...(r['payload_concealing'] === true ? { payloadConcealing: true } : {}),
    ...(r['untaken'] === true ? { untaken: true as const } : {}),
    ...(typeof r['ends_at'] === 'string' ? { endsAt: r['ends_at'] } : {}),
  };
}

/** A staff member's set where a read hands it beside a name: null (a persona with no profile row) is the engine's it/its. */
const pronounsOrDefault = (v: unknown): PronounSet => (isObject(v) ? (v as unknown as PronounSet) : ENGINE_DEFAULT_PRONOUNS);

/** One row of `updates`, or post_update's answer, which is the same row. A change that is not a { label, text } of words is no line. */

function toUpdate(r: Row): Update {
  const changes = Array.isArray(r['changes']) ? (r['changes'] as Row[]) : [];
  return {
    act: r['act'], thread: r['thread'], character: r['character'], name: String(r['name'] ?? ''), tagline: String(r['tagline'] ?? ''), pronouns: pronounsOrDefault(r['pronouns']), avatar: str(r['avatar']),
    title: String(r['title'] ?? ''), body: String(r['body'] ?? ''),
    changes: changes.filter((c) => typeof c?.['text'] === 'string').map((c) => ({ label: typeof c['label'] === 'string' ? c['label'] : '', text: String(c['text']) })),
    at: String(r['at']), seq: num(r['seq']),
  };
}

/** The contact `admin_contact` answers, or `set_admin_contact` stored: a row that is not a { label, href } of words is no link. */
function toContact(v: unknown): ContactLink[] {
  return (Array.isArray(v) ? (v as Row[]) : []).flatMap((e) => (typeof e?.['label'] === 'string' && typeof e['href'] === 'string' ? [{ label: e['label'], href: e['href'] }] : []));
}

/** The names a tally Act holds under `key`; an entry with no id or name is no line. A class is kept only where the entry says it. */
function toTallyNames(v: unknown, avatar: AvatarOf): TallyName[] {
  return (Array.isArray(v) ? (v as Row[]) : []).flatMap((e) => (typeof e?.['character'] === 'string' && typeof e['name'] === 'string'
    ? [{ character: e['character'], name: e['name'], class: str(e['class']), was: str(e['was']), face: avatar(str(e['avatar_square'])) }] : []));
}
/** What a player made public in a season: an entry that is neither a reveal nor a Turn is no line. */
function toShown(v: unknown): SeasonShown[] {
  return rowsOf(v).flatMap((x): SeasonShown[] => (x?.['kind'] === 'reveal' || x?.['kind'] === 'turn'
    ? [{ kind: x['kind'], act: String(x['act']), at: String(x['at']), class: str(x['class']), was: str(x['was']) }] : []));
}
/** One row of a finished season's table (`results_page`), or one of the top three a results item carries. A row with no character is no row. */
function toResult(t: Row, avatar: AvatarOf): SeasonResultRow[] {
  return typeof t?.['character'] === 'string'
    ? [{ character: t['character'], name: String(t['name'] ?? ''), place: placeOrNull(t['place']), standing: num(t['standing']), shown: toShown(t['shown']), face: avatar(str(t['avatar_square'])) }] : [];
}
/** One row of `season_news` (0063, 0099, 0100). Its public detail is read as the server wrote it; what is not in the shape is left out. A results item has no Act, thread or sequence number. */
function toSeasonNews(r: Row, avatar: AvatarOf): SeasonNewsItem {
  const detail = (r['detail'] ?? {}) as Row;
  /* The podium is the placed rows alone (season_news, 0206); an unplaced row the server should not send is no step of it (#492). */
  const top = rowsOf(detail['top']).flatMap((t) => toResult(t, avatar)).flatMap((t) => (t.place === null ? [] : [{ ...t, place: t.place }]));
  return {
    kind: r['kind'], act: r['act'] ?? null, thread: r['thread'] ?? null, seq: r['seq'] === null || r['seq'] === undefined ? null : num(r['seq']), at: String(r['at']),
    season: num(r['season']), name: str(r['name']), quote: str(r['quote']), count: r['count'] === null || r['count'] === undefined ? null : num(r['count']),
    top, debuts: toTallyNames(detail['debuts'], avatar), turns: toTallyNames(detail['turns'], avatar),
  };
}
/** One of a character's past seasons, as profile_page and record_page answer it; a row with no season number is no row. */
function toSeasonRecord(r: Row): SeasonRecordRow[] {
  return typeof r?.['season'] === 'number' ? [{ season: r['season'], place: placeOrNull(r['place']), standing: num(r['standing']), at: String(r['at']) }] : [];
}

/** A search cursor as the search reads return it; one with no time or Act is no cursor. */
function toSearchCursor(v: unknown): SearchCursor | null {
  return isObject(v) && typeof v['at'] === 'string' && typeof v['act'] === 'string'
    ? { rank: typeof v['rank'] === 'number' ? v['rank'] : null, at: v['at'], act: v['act'] }
    : null;
}
function toPostHit(r: Row, avatar: AvatarOf): PostHit {
  return {
    act: r['act'], thread: r['thread'], title: str(r['title']) ?? '', board: r['board'], boardSlug: str(r['board_slug']) ?? '', boardName: str(r['board_name']) ?? '',
    seq: num(r['seq']), page: num(r['page'], 1), character: r['character'] ?? null, face: avatar(str(r['avatar_square'])), name: str(r['name']), createdAt: r['created_at'], snippet: str(r['snippet']) ?? '',
    cards: Array.isArray(r['cards']) ? r['cards'].filter((c): c is string => typeof c === 'string') : [],
  };
}
/** `matches` is a count to 100; `matches_more` (or the text "100+") says there were others. */
function toThreadHit(r: Row, avatar: AvatarOf): ThreadHit {
  const m = r['matches'];
  return { ...toPostHit(r, avatar), matches: typeof m === 'number' ? m : parseInt(String(m), 10) || 0, matchesMore: r['matches_more'] === true || (typeof m === 'string' && m.endsWith('+')) };
}
function toSearchPage<T>(d: unknown, hit: (r: Row) => T): SearchPage<T> {
  if (!isObject(d)) throw new ReadFailure('server');
  return { count: num(d['count']), more: d['more'] === true, pooled: d['pooled'] === true, results: rowsOf(d['results']).map(hit), next: toSearchCursor(d['next']) };
}
/* A cursor's rank is a number or absent (search_cursor_ok refuses a JSON null), so a page sorted by time sends none. */
const cursorArg = (after: SearchCursor | null | undefined) => (after ? (after.rank === null ? { at: after.at, act: after.act } : { ...after }) : null);
const searchArgs = (q: SearchQuery, after: SearchCursor | null | undefined) => ({
  q: q.q, author: q.author, board: q.board, from_at: q.fromAt, to_at: q.toAt, titles_only: q.titlesOnly, sort: q.sort, after: cursorArg(after), per_page: q.perPage,
});

/** A moved-thread stub as board_page lists it and as a board's `moved` event sends it (0455): the thread's id and title, the board it is on now and when it moved; none without that board. */
function toStub(s: Row): BoardStub[] {
  if (typeof s['moved_to'] !== 'string') return [];
  return [{ thread: s['id'], title: str(s['title']) ?? '', movedTo: { id: s['moved_to'], slug: str(s['moved_to_slug']) ?? '', name: str(s['moved_to_name']) ?? '' }, movedAt: str(s['moved_at']) ?? '' }];
}

function toThread(r: Row): ThreadSummary {
  return {
    id: r['id'],
    board: r['board'],
    title: r['title'],
    originActId: r['origin_act_id'] ?? null,
    createdAt: r['created_at'],
    lastAt: r['last_at'],
    lastSeq: num(r['last_seq']),
    replies: num(r['replies']),
    firstAct: r['first_act'] ?? null,
    firstCharacter: r['first_character'] ?? null,
    lastAct: r['last_act'] ?? null,
    lastCharacter: r['last_character'] ?? null,
    repliesThisWeek: num(r['replies_this_week']),
    originThread: r['origin_thread'] ?? null,
    origin: toPlace(r['origin_place']),
  };
}

const toDriveGifts = (v: unknown): DriveGift[] => (Array.isArray(v) ? (v as Row[]) : []).map((g): DriveGift => ({ id: String(g['id']), character: typeof g['character'] === 'string' ? g['character'] : null, name: typeof g['name'] === 'string' ? g['name'] : null, amount: num(g['amount']), at: String(g['at']) }));
/** A drive's row (`drive_gifts`, and a picture's `past`) and a wall's answer (`surface_acts`, and a picture's `past` as rewind_view answers it). */
const toDrive = (d: Row): DriveGifts => ({ id: String(d['drive']), total: num(d['total']), count: num(d['count']), gifts: toDriveGifts(d['gifts']) });
const toWall = (d: Row): SurfaceActs => ({ covered: num(d['covered']), acts: rowsOf(d['acts']).map(toSurfaceAct), older: num(d['older']) });
/** A wall in a picture: a page's has no `acts`, which reads as not read yet. */
const toWallThen = (d: Row): SurfaceThen => (Array.isArray(d['acts']) ? toWall(d) : { ...toWall(d), acts: null });
/** The picked option numbers of a ballot; anything else reads as none. */
const toPicks = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
/** A poll's live numbers (`poll_counts`'s columns, as the `poll` event and cast_ballot's answer carry them). */
const toPollCounts = (r: Row): PollCounts => ({ poll: r['poll'] as Id, counts: toPicks(r['counts']), voters: num(r['voters']), endsAt: String(r['ends_at']), closed: r['closed'] === true });
/** A `poll` event with no time cannot be ordered against the others, so it is dropped rather than heard as the newest or the oldest. */
const toPollEvent = (r: Row): PollEvent | null => (typeof r['at'] === 'string' ? { ...toPollCounts(r), at: r['at'] } : null);
const toPollWritten = (r: Row): PollWritten => ({ act: toAct(r['act'] as Row), counts: toPollCounts(r) });
/** thread_page's poll parts (0396), for the page and for the origin alike; a document without them reads as none. */
const toPollParts = (d: Row) => ({
  polls: rowsOf(d['polls']).map((p): Poll => ({ post: p['post'] as Id, act: toAct(p['act'] as Row), counts: toPicks(p['counts']), voters: num(p['voters']), endsAt: String(p['ends_at']), closed: p['closed'] === true, close: isObject(p['close']) ? toAct(p['close']) : null, balloted: p['balloted'] === true })),
  voters: rowsOf(d['voters']).map((v): PollVoter => ({ poll: v['poll'] as Id, act: v['act'] as Id, character: v['character'] as Id, picks: toPicks(v['picks']), at: String(v['at']) })),
  votersMore: (Array.isArray(d['votersMore']) ? d['votersMore'] : []).filter((x): x is Id => typeof x === 'string'),
  myBallots: rowsOf(d['myBallots']).map((b): Ballot => ({ act: b['act'] as Id, poll: b['poll'] as Id, character: b['character'] as Id, picks: toPicks(b['picks']), at: String(b['at']) })),
});
/** What a given box held, from the open Act the answer carries: its payload's `inside`, a card key (and the key it became, when a given card was renamed) or a gear key; anything else is null. */
const insideOf = (open: unknown): { readonly card: string; readonly became?: string } | { readonly gear: string } | null => {
  const inside = isObject(open) && isObject(open['payload']) ? open['payload']['inside'] : null;
  return !isObject(inside) ? null : typeof inside['card'] === 'string' ? { card: inside['card'], ...(typeof inside['became'] === 'string' ? { became: inside['became'] } : {}) } : typeof inside['gear'] === 'string' ? { gear: inside['gear'] } : null;
};
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string';

/** A play's target place (origin_place's `on`, 0079): every key's type is checked, and a shape this build does not know reads as null. */
function toPlaceOn(raw: unknown): PlaceOn | null {
  if (!isObject(raw)) return null;
  switch (raw['kind']) {
    case 'post':
      return isText(raw['thread']) && isText(raw['title']) && typeof raw['seq'] === 'number' && Number.isFinite(raw['seq'])
        ? { kind: 'post', thread: raw['thread'], title: raw['title'], seq: raw['seq'] } : null;
    case 'update':
      return isText(raw['act']) && isText(raw['title']) ? { kind: 'update', act: raw['act'], title: raw['title'] } : null;
    case 'character':
      return isText(raw['id']) && (raw['name'] === null || isText(raw['name'])) ? { kind: 'character', id: raw['id'], name: raw['name'] } : null;
    case 'thread':
      return isText(raw['id']) && isText(raw['title']) ? { kind: 'thread', id: raw['id'], title: raw['title'] } : null;
    case 'board':
      return isText(raw['slug']) && isText(raw['name']) ? { kind: 'board', slug: raw['slug'], name: raw['name'] } : null;
    default:
      return null;
  }
}

/** A post place, or null for anything else, missing or malformed. */
function toPostPlace(raw: unknown): Extract<PlaceOn, { kind: 'post' }> | null {
  const place = toPlaceOn(raw);
  return place !== null && place.kind === 'post' ? place : null;
}

/** An ask or an answer's person: `{id, name}`, both text, else null. */
function toWho(raw: unknown): { readonly id: Id; readonly name: string } | null {
  return isObject(raw) && isText(raw['id']) && isText(raw['name']) ? { id: raw['id'], name: raw['name'] } : null;
}

/** A spun thread's origin_place (thread_open and thread_list, 0079): null for no place, a malformed one or an unknown kind; a play whose `on` is malformed keeps `on: null`. */
function toPlace(raw: unknown): OriginPlace | null {
  const place = toPlaceBare(raw);
  /* The origin's thread's board (0428): a text on every kind but an update, else absent. */
  return place !== null && place.kind !== 'update' && isObject(raw) && isText(raw['board']) ? { ...place, board: raw['board'] } : place;
}

/** toPlace's kinds, without the board. */
function toPlaceBare(raw: unknown): OriginPlace | null {
  if (!isObject(raw)) return null;
  if (raw['kind'] === 'play') {
    if (!(raw['card'] === null || isText(raw['card']))) return null;
    /* `from` and `at` (0351) are each a post place, else null: a row from before the migration has neither key. */
    return { kind: 'play', card: raw['card'], on: toPlaceOn(raw['on']), from: toPostPlace(raw[PLAY_FROM]), at: toPostPlace(raw['at']) };
  }
  /* A poll, and a public ballot on one (0396): the question and the poll's post; a ballot also names its character. */
  if (raw['kind'] === 'poll' || raw['kind'] === 'ballot') {
    const on = toPostPlace(raw['on']);
    const who = raw['character'];
    if (!isText(raw['question']) || on === null) return null;
    if (raw['kind'] === 'poll') return { kind: 'poll', question: raw['question'], on };
    return isObject(who) && isText(who['id']) && isText(who['name']) ? { kind: 'ballot', character: { id: who['id'], name: who['name'] }, question: raw['question'], on } : null;
  }
  /* An ask or an answer (0422): every key is checked; the post is a post place or null; anything else malformed is no place. */
  if (raw['kind'] === 'answer') {
    const asker = toWho(raw['asker']);
    const staff = raw['staff'] === null ? null : toWho(raw['staff']);
    const spun = raw['spun'] === 'ask' || raw['spun'] === 'answer' ? raw['spun'] : null;
    const ask = raw['ask'] === 'report' || raw['ask'] === 'appeal' ? raw['ask'] : null;
    const punishment = raw['punishment'] === null ? null : raw['punishment'] === 'infraction' || raw['punishment'] === 'ban' || raw['punishment'] === 'move' ? raw['punishment'] : undefined;
    const group = raw['group'] === null || isText(raw['group']) ? raw['group'] : undefined;
    if (spun === null || ask === null || asker === null || (staff === null && raw['staff'] !== null) || punishment === undefined || group === undefined) return null;
    return { kind: 'answer', spun, ask, asker, staff, punishment, group, on: toPostPlace(raw['on']) };
  }
  const place = toPlaceOn(raw);
  return place !== null && (place.kind === 'post' || place.kind === 'update') ? place : null;
}

/**
 * The thread an `act` answer carries (it holds no list columns), with its first Act filled in. It
 * does not know a spun thread's origin (the answer names the Act, not its thread's title), so those
 * two are null here; the list reads them with the row.
 */
function toNewThread(t: Row, first: Act): ThreadSummary {
  return {
    id: t['id'],
    board: t['board'],
    title: t['title'],
    originActId: t['origin_act_id'] ?? null,
    createdAt: t['created_at'],
    lastAt: first.createdAt,
    lastSeq: first.seq ?? 1,
    replies: 0,
    firstAct: first.id,
    firstCharacter: first.character,
    lastAct: first.id,
    lastCharacter: first.character,
    repliesThisWeek: 0,
    originThread: null,
    origin: null,
  };
}

function toBoard(r: Row): Board {
  return { id: r['id'], slug: r['slug'], name: r['name'], description: r['description'] ?? '', isSystem: r['is_system'] === true, moveAct: r['move_act'] ?? null };
}

/** One board of the index (index_page and boot, the same row), as boards() answers it. */
function toBoardSummary(r: Row): BoardSummary {
  return { ...toBoard(r), threadCount: num(r['thread_count']), lastAt: r['last_at'] ?? null, lastCharacter: r['last_character'] ?? null, lastThread: r['last_thread'] ?? null, lastTitle: r['last_title'] ?? null };
}

/** A presence box (here and presence_box answer the same): a name with no id or name is no line. */
function toPresence(v: Row): Presence {
  const names = (Array.isArray(v['names']) ? v['names'] : []).flatMap((n: Row) =>
    typeof n?.['id'] === 'string' && typeof n?.['name'] === 'string'
      ? [{ id: n['id'], name: n['name'], staff: n['staff'] === true, ...(typeof n['group'] === 'string' ? { group: n['group'] } : {}), ...(typeof n['visit_post'] === 'number' ? { visitPost: n['visit_post'] } : {}) }] : []);
  return { names, others: num(v['others']) };
}

/** A row of current_season, as season() answers it. */
const toSeason = (r: Row): Season => ({ id: r['id'], number: r['number'], startsAt: r['starts_at'], endsAt: r['ends_at'] ?? null, turnsThread: r['turns_thread'] ?? null, revealAct: r['reveal_act'] ?? null });
const toClassReveal = (r: Row): ClassReveal => ({ act: r['act'], character: r['character'], class: r['class'], at: r['at'], via: r['via'], thread: r['thread'] });
const toTurn = (r: Row): TurnAnnounced => ({ act: r['act'], character: r['character'], at: r['at'], was: r['was'] ?? null });
/** A slot of machine_now (0139_machine.sql): a card's or a pack's, never both; a hidden slot is not in the view. */
const SLOT_MOVES: readonly SlotMove['kind'][] = ['pullSlot', 'repriceSlot', 'flashSale'];
/** The move on a slot as machine_now's `move` carries it (0140), or none: a kind this client does not know is no move it can word. */
const toSlotMove = (v: unknown): SlotMove | null => {
  if (!isObject(v)) return null;
  const kind = SLOT_MOVES.find((k) => k === v['kind']);
  if (!kind || typeof v['act'] !== 'string') return null;
  const demand = toDemand(v['demand']);
  return {
    kind, act: v['act'], ends: orNull(v['ends']), demand, progress: demand ? toProgress(v['progress']) : null,
    was: num(v['was']), percent: v['percent'] == null ? null : num(v['percent']), hours: v['hours'] == null ? null : num(v['hours']),
  };
};
/** A slot as machine_now carries it, or none: a row whose availability is not one a screen can word (the view holds no hidden slot) is dropped, never shown on sale. */
const toSlot = (r: Row): Slot[] => {
  const availability = r['availability'] === 'onSale' ? 'onSale' : r['availability'] === 'soldOut' ? 'soldOut' : null;
  if (availability === null) return [];
  return [{
    id: r['slot'], position: num(r['position']),
    item: typeof r['card'] === 'string' ? { card: r['card'] } : { pack: String(r['pack'] ?? '') },
    rarity: str(r['rarity']) as Slot['rarity'],
    availability,
    price: num(r['price']), move: toSlotMove(r['move']),
  }];
};
/** A slot as admin_machine carries it (0141), or none: a row whose availability is not one of the three is dropped, never shown as something else. */
const toAdminSlot = (r: Row): AdminSlot[] => {
  const availability = (['onSale', 'soldOut', 'hidden'] as const).find((a) => a === r['availability']);
  if (!availability) return [];
  const m = isObject(r['move']) ? r['move'] : null;
  const kind = m ? SLOT_MOVES.find((k) => k === m['kind']) : undefined;
  return [{
    id: r['slot'], position: num(r['position']),
    item: typeof r['card'] === 'string' ? { card: r['card'] } : { pack: String(r['pack'] ?? '') },
    rarity: str(r['rarity']) as Slot['rarity'], availability, price: num(r['price']),
    retired: r['retired'] === true, became: typeof r['became'] === 'string' ? r['became'] : null, withdrawn: r['withdrawn'] === true,
    move: m && kind && typeof m['act'] === 'string' ? { kind, act: m['act'], ends: orNull(m['ends']), percent: m['percent'] == null ? null : num(m['percent']), hours: m['hours'] == null ? null : num(m['hours']) } : null,
  }];
};
/** open_pack's `refunds`: each withdrawn card's index into the contents and its refund in hundredths; anything else is dropped. */
const toRefunds = (v: unknown): Unsealed['refunds'] => (Array.isArray(v) ? (v as Row[]).filter((x) => isObject(x) && typeof x['index'] === 'number').map((x) => ({ index: num(x['index']), refund: num(x['refund']) })) : []);
const toHeldCard = (r: Row): HeldCard => ({ card: r['card'], held: num(r['held']) });
const toMyReaction = (r: Row): MyReaction => ({ act: r['act'], kind: r['kind'], character: r['character'] });
/** A kind's count of plays on a post (post_plays, thread_page: `counts`); the back kind's card is null. */
const toCount = (r: Row): KindCount => ({ post: r['post'], card: str(r['card']), all: num(r['all']), took: num(r['took']) });
const toPlayAbove = (x: Row): PlayAbove => ({ play: x['play'], reach: x['reach'], target: x['target'], endsAt: x['ends_at'], act: toAct(x['act']) });
const toPinned = (x: Row): PinnedThread => ({ thread: toThread(x['thread']), play: x['play'], endsAt: x['ends_at'], act: toAct(x['act']) });
/** standing_place's answer; null where it is none. */
const toStandingPlace = (v: unknown): StandingPlace | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? { standing: num((v as Row)['standing']), place: placeOrNull((v as Row)['place']), of: num((v as Row)['of']) } : null;
/** The bell's count as alertsUnread() answers it: whole, at least 0, to the bound. */
const toUnread = (v: unknown): number => Math.min(ALERTS_UNREAD_BOUND, Math.max(0, Math.floor(num(v))));
/** character_post_counts' row, or none: a character that has done nothing counts zero. */
const toCounts = (v: unknown): CharacterCounts => ({ posts: num(isObject(v) ? v['posts'] : 0), spins: num(isObject(v) ? v['spins'] : 0), cards: num(isObject(v) ? v['cards'] : 0) });
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
/** A list of ids, or [] where the field is absent (a server older than the column). */
const toIds = (v: unknown): Id[] => (Array.isArray(v) ? v.filter((x): x is Id => typeof x === 'string') : []);
/** A `job_status` row (snake case) as the engine reads it: `grace` is the `jobGraceMinutes` setting's object, or null. */
function toJobRow(x: Row): JobRow {
  const g = x['grace'];
  const grace = isObject(g) ? Object.fromEntries(Object.entries(g).filter((e): e is [string, number] => typeof e[1] === 'number')) : null;
  const at = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  return { job: String(x['job'] ?? ''), schedule: at(x['schedule']), active: x['active'] === true, firstSeen: at(x['first_seen']), lastOkAt: at(x['last_ok_at']), grace };
}

const BANDS: readonly VisitBand[] = ['minor', 'moderate', 'severe'];
const CAUSES: readonly VisitCharge['cause'][] = ['rule', 'patrol', 'report', 'tail', 'backfire'];
const OUTCOMES: readonly VisitOutcome[] = ['filed', 'intercepted', 'trapped', 'reversed', 'dropped'];
const VERDICTS: readonly ReportVerdict[] = ['visit', 'dismissed', 'backfire'];
const RULINGS: readonly AppealVerdict[] = ['overturned', 'upheld', 'reduced', 'increased'];
const OFFICES: readonly Office[] = ['boss', 'mod', 'member', 'benched', 'waiting', 'developer', 'agency', 'anonymous'];
const MOVE_END_WHYS: readonly GroupMoveEndWhy[] = ['met', 'expired', 'reversed', 'unmet', 'overturned', 'superseded', 'spent'];

/** A charge as a visit's Act carries it: a band it does not name is the lightest, a cause it does not name the rule's. */
function toCharge(c: Row): VisitCharge {
  return {
    rule: str(c['rule']), ruleNumber: typeof c['rule_number'] === 'number' ? c['rule_number'] : null,
    band: BANDS.find((b) => b === c['band']) ?? 'minor', cause: CAUSES.find((k) => k === c['cause']) ?? 'rule',
  };
}

/**
 * A visit's end, from thread_page's `end` or a `visit_end` Act's payload: null where the outcome is not one of the five. The tick wrote a visit it gave up on as `reversed` with no
 * `by_act` before `dropped` existed, and no Act is edited, so that shape reads as dropped here.
 */
function toVisitEnd(e: Row, at: unknown, act: unknown): VisitEnd | null {
  const found = OUTCOMES.find((o) => o === e['outcome']);
  const byAct = str(e['by_act']);
  const outcome = found === 'reversed' && byAct === null ? 'dropped' : found;
  return outcome && typeof act === 'string' ? { act, at: str(at) ?? '', outcome, byAct, line: str(e['line']) ?? '' } : null;
}

/** The challenge a visit carries: never an answer. A quiz whose question the page could not read is a distraction, which asks nothing it cannot say. */
function toChallenge(c: Row): VisitChallenge {
  if (c['kind'] === 'quiz' && c['pending'] === true) return { kind: 'quiz', pending: true };
  if (c['kind'] === 'quiz' && typeof c['question'] === 'string' && Array.isArray(c['choices'])) return { kind: 'quiz', question: c['question'], choices: (c['choices'] as unknown[]).filter((x): x is string => typeof x === 'string') };
  if (c['kind'] === 'bribe') return { kind: 'bribe', price: num(c['price']) };
  return { kind: 'distraction' };
}

function toVisit(v: Row): Visit {
  const end = isObject(v['end']) ? toVisitEnd(v['end'], (v['end'] as Row)['at'], (v['end'] as Row)['act']) : null;
  return {
    id: v['visit'], post: v['post'], mod: v['mod'], at: str(v['at']) ?? '', endsAt: str(v['ends_at']) ?? '', line: str(v['line']) ?? '',
    charges: rowsOf(v['charges']).map(toCharge), challenge: toChallenge(isObject(v['challenge']) ? v['challenge'] : {}), end,
    answers: (Array.isArray(v['answers']) ? v['answers'] : []).filter((x): x is Id => typeof x === 'string'),
    ...(RULINGS.find((r) => r === v['ruling']) ? { ruling: RULINGS.find((r) => r === v['ruling'])! } : {}),
  };
}
/** effect_state rows, as effectStates() answers them. */
const toStates = (list: Row[]): Record<Id, EffectState> => Object.fromEntries(list.map((r) => [r['play'], { state: r['state'], savedAt: r['saved_at'] }]));
/** post_tails rows (0149), as tails() answers them: `failed` is the flag and never the predicate, and a waiting job has the words so far (0640) or none, and no time. */
const toTails = (list: Row[]): Tail[] => list.map((r) => ({
  post: r['post'], play: r['play'], version: r['version'], text: str(r['text']), failed: r['failed'] === true, waiting: r['waiting'] === true, createdAt: str(r['created_at']),
}));
/** An answer's tallies as tallies() answers them for the acts asked: an act with none is an empty tally. */
function toTallies(asked: readonly Id[], list: Row[]): Record<Id, Tally> {
  const out: Record<Id, Record<string, number>> = Object.fromEntries(asked.map((a) => [a, {}]));
  for (const r of list) (out[r['act']] ??= {})[r['kind']] = num(r['count']);
  return out;
}
/** Counts by thread as viewCounts() answers them for the threads asked: 0 for a thread with no row. */
function toViews(asked: readonly Id[], list: Row[]): Record<Id, number> {
  const out: Record<Id, number> = Object.fromEntries(asked.map((t) => [t, 0]));
  for (const r of list) out[r['thread']] = num(r['views']);
  return out;
}

function toFrame(v: unknown): Frame | null {
  if (!v || typeof v !== 'object') return null;
  const f = v as Row;
  return [f['x'], f['y'], f['w'], f['h']].every((n) => typeof n === 'number' && Number.isFinite(n)) ? { x: f['x'], y: f['y'], w: f['w'], h: f['h'] } : null;
}

/** The numbers of an array the server sent; anything else is none. */
const numberList = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []);
const orNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const params = (v: unknown): Readonly<Record<string, unknown>> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** The bundle a move is a part of, as admin_queue says it: all null where it is no part of one. */
const bundleOf = (r: Row) => ({ bundle: orNull(r['bundle']), role: orNull(r['role']), bundleName: orNull(r['bundleName']) });

function toQueued(r: Row): QueuedMove {
  return {
    id: num(r['id']), staff: String(r['staff'] ?? ''), boss: orNull(r['boss']), bossPronouns: pronounsOrDefault(r['bossPronouns']), kind: String(r['kind'] ?? ''), params: params(r['params']), demand: toDemand(r['demand']),
    why: String(r['why'] ?? ''), goLiveAt: String(r['goLiveAt'] ?? ''), expiresAt: orNull(r['expiresAt']), structural: r['structural'] === true, boardName: orNull(r['boardName']),
    failedAt: orNull(r['failedAt']), failure: orNull(r['failure']), replacedAt: orNull(r['replacedAt']), adminDescription: orNull(r['adminDescription']),
    waitsFor: (Array.isArray(r['waitsFor']) ? r['waitsFor'] : []).filter((x): x is Row => !!x && typeof x === 'object').map((x) => ({ id: num(x['id']), role: orNull(x['role']), kind: String(x['kind'] ?? ''), name: orNull(x['name']) })),
    ...bundleOf(r),
  };
}

/** The facts of a season as admin_queue hands them (handoff_facts, 0337): each list read defensively, so a row the database could not make is an empty list and not a crash. */
function toHandoffFacts(v: unknown): HandoffFacts {
  const r = params(v) as Row;
  const board = (x: Row) => ({ board: String(x['board'] ?? ''), name: String(x['name'] ?? '') });
  const ranked = (x: Row) => ({ ...board(x), posts: num(x['posts']) });
  return {
    created: rowsOf(r['created']).map(board),
    merged: rowsOf(r['merged']).map((x) => ({ ...board(x), into: String(x['into'] ?? ''), intoName: String(x['intoName'] ?? '') })),
    closed: rowsOf(r['closed']).map(board),
    beats: rowsOf(r['beats']).map((x) => ({ staff: String(x['staff'] ?? ''), beat: String(x['beat'] ?? ''), at: String(x['at'] ?? '') })),
    moves: rowsOf(r['moves']).map((x) => ({
      act: String(x['act'] ?? ''), kind: String(x['kind'] ?? ''), params: params(x['params']), landedAt: String(x['landedAt'] ?? ''), expiresAt: orNull(x['expiresAt']), by: String(x['by'] ?? ''), boardName: orNull(x['boardName']),
    })),
    busiest: rowsOf(r['busiest']).map(ranked),
    quietest: rowsOf(r['quietest']).map(ranked),
  };
}

function toTodo(r: Row): HandoverTodo {
  return {
    handover: num(r['handover']), cause: r['cause'] === 'departure' ? 'departure' : 'rollover', season: num(r['season']), boss: String(r['boss'] ?? ''), bossName: String(r['bossName'] ?? r['boss'] ?? ''), bossPronouns: pronounsOrDefault(r['bossPronouns']), bossWas: orNull(r['bossWas']), outgoing: orNull(r['outgoing']),
    outgoingName: orNull(r['outgoingName']), outgoingPronouns: pronounsOrDefault(r['outgoingPronouns']), outgoingOffice: orNull(r['outgoingOffice']), how: String(r['how'] ?? ''), landedAt: String(r['landedAt'] ?? ''),
    note: orNull(r['note']), facts: toHandoffFacts(r['facts']),
  };
}

/** A move as `moves_now` answers it (0493); an end's or a keep's absence, and an end's missing count, read as null. */
function toMoveNow(r: Row): MoveNow {
  const e = isObject(r['end']) ? r['end'] : null;
  const k = isObject(r['keep']) ? r['keep'] : null;
  const why = e?.['why'];
  return {
    act: String(r['act'] ?? ''), seq: num(r['seq']), thread: String(r['thread'] ?? ''), character: orNull(r['character']), office: r['office'] === 'boss' || r['office'] === 'mod' ? r['office'] : null,
    kind: String(r['kind'] ?? ''), params: params(r['params']), demand: toDemand(r['demand']), landedAt: String(r['landedAt'] ?? ''), expiresAt: orNull(r['expiresAt']),
    progress: isObject(r['progress']) ? toProgress(r['progress']) : null,
    end: e === null ? null : { act: String(e['act'] ?? ''), /* An end reason this client has no words for is kept as it came: moveCard reads it as "it ended", where any known reason in its place would be untrue. */ why: String(why ?? '') as NonNullable<MoveNow['end']>['why'], by: String(e['by'] ?? ''), at: String(e['at'] ?? ''), progress: isObject(e['progress']) ? toProgress(e['progress']) : null },
    keep: k === null ? null : { act: String(k['act'] ?? ''), character: String(k['character'] ?? ''), at: String(k['at'] ?? '') },
  };
}

function toInForce(r: Row): MoveInForce {
  return {
    act: r['act'], id: typeof r['id'] === 'number' ? r['id'] : null, staff: orNull(r['staff']), boss: orNull(r['boss']), bossPronouns: pronounsOrDefault(r['bossPronouns']), kind: String(r['kind'] ?? ''), params: params(r['params']),
    demand: toDemand(r['demand']), why: orNull(r['why']), landedAt: String(r['landedAt'] ?? ''), expiresAt: orNull(r['expiresAt']), progress: toProgress(r['progress']),
    ...bundleOf(r),
  };
}

function toEnded(r: Row): MoveEnded {
  const how = r['how'];
  return {
    how: how === 'met' || how === 'expired' || how === 'reversed' || how === 'superseded' || how === 'spent' || how === 'refused' ? how : 'held', by: orNull(r['by']), at: String(r['at'] ?? ''), act: orNull(r['act']),
    id: typeof r['id'] === 'number' ? r['id'] : null, staff: orNull(r['staff']), boss: orNull(r['boss']), bossPronouns: pronounsOrDefault(r['bossPronouns']), kind: String(r['kind'] ?? ''), params: params(r['params']),
    demand: toDemand(r['demand']), why: orNull(r['why']), landedAt: orNull(r['landedAt']), card: orNull(r['card']), reason: orNull(r['reason']),
    ...bundleOf(r),
  };
}

function toStaffCard(r: Row): StaffCardPlay {
  return {
    play: r['play'], card: String(r['card'] ?? ''), cardName: String(r['cardName'] ?? r['card'] ?? ''), staff: String(r['staff'] ?? ''), persona: String(r['persona'] ?? ''),
    targetName: orNull(r['targetName']), thread: r['thread'], threadTitle: orNull(r['threadTitle']), at: String(r['at'] ?? ''),
  };
}

/** The answer of turn and announce_turn (0435): the Turn as queued, with the announcement Act it wrote at once where it is announced. */
function toTurnAsked(r: Row): TurnAsked {
  const told = isObject(r['announcement']) ? r['announcement'] : null;
  return {
    class: r['class'], loudness: r['loudness'], showFrom: r['show_from'] === true, showTo: r['show_to'] === true, takesEffectAt: r['takes_effect_at'] ?? null,
    announced: told && told['id'] && told['thread'] ? { act: told['id'] as Id, thread: told['thread'] as Id } : null,
  };
}

function toMyCharacter(r: Row): MyCharacter {
  const pending: PendingTurn | null = r['pending_class']
    ? {
        class: r['pending_class'],
        loudness: r['pending_loudness'] === 'silent' ? 'silent' : 'announced',
        showFrom: r['pending_show_from'] === true,
        showTo: r['pending_show_to'] === true,
        takesEffectAt: r['takes_effect_at'] ?? null,
        announced: r['pending_announce_act'] && r['pending_announce_thread']
          ? { act: r['pending_announce_act'], thread: r['pending_announce_thread'], seq: Number(r['pending_announce_seq'] ?? 0), title: String(r['pending_announce_title'] ?? '') }
          : null,
      }
    : null;
  return {
    id: r['id'],
    name: r['name'],
    pronouns: pronounsOrDefault(r['pronouns']),
    class: r['class'],
    classSince: r['class_since'],
    classShownAt: r['class_shown_at'] ?? null,
    classDueAt: r['class_due_at'] ?? null,
    turnOpensAt: r['turn_opens_at'] ?? null,
    debutedAt: r['debuted_at'] ?? null,
    retiredAt: r['retired_at'] ?? null,
    pendingTurn: pending,
    presenceHidden: r['presence_hidden'] === true,
    ...(typeof r['banned_until'] === 'string' && Date.parse(r['banned_until']) > Date.now() ? { bannedUntil: r['banned_until'] } : {}),
    ...(toBars(r['bars']).length > 0 ? { bars: toBars(r['bars']) } : {}),
    ...(toLockouts(r['lockouts']).length > 0 ? { lockouts: toLockouts(r['lockouts']) } : {}),
    /* The Pound's (0555), each null or false for a character that is not in it and waits on nothing. */
    ...(typeof r['in_pound_since'] === 'string' ? { inPoundSince: r['in_pound_since'] } : {}),
    ...(typeof r['file_closes_at'] === 'string' ? { fileClosesAt: r['file_closes_at'] } : {}),
    ...(r['reclaim_waits'] === true ? { reclaimWaits: true as const } : {}),
    ...(typeof r['take_back_opens_at'] === 'string' ? { takeBackOpensAt: r['take_back_opens_at'] } : {}),
    ...(typeof r['give_up_opens_at'] === 'string' ? { giveUpOpensAt: r['give_up_opens_at'] } : {}),
  };
}

const toPlacement = (r: Row): Placement => ({ act: r['act'], character: r['character'], at: r['at'] });
const toApology = (move: Id, r: Row, at: string): Apology => ({
  move, state: r['state'] === 'accepted' || r['state'] === 'rejected' || r['state'] === 'returned' ? r['state'] : 'pending', at: String(r[at] ?? ''), nextAt: orNull(r['next_at']),
});
/** A character waiting in the Pound, as `pound_page` answers it. */
const toPoundMask = (m: Row): PoundMask => ({
  id: m['id'], name: m['name'], pronouns: pronounsOrDefault(m['pronouns']), tagline: m['tagline'], standing: num(m['standing']), since: m['since'],
  file: m['file'] ? { closesAt: m['file']['closes_at'], full: m['file']['full'] === true } : null,
});
/** A row of `my_letters`, without the letter's words, which no screen shows. */
const toLetter = (r: Row): LetterRow => ({
  letter: r['letter'], character: r['character'], name: r['name'], class: r['class'], price: num(r['price']), at: r['at'], closesAt: r['closes_at'], ruledAt: str(r['ruled_at']), outcome: r['outcome'], refunded: r['refunded'] === true,
});
/** A row of `my_pound`. */
const toPoundRow = (r: Row): PoundRow => ({ act: str(r['act']), kind: r['kind'], character: r['character'], name: r['name'], at: r['at'], why: r['why'] === 'chosen' || r['why'] === 'full' ? r['why'] : null });

/** The lockouts `my_characters.lockouts` carries, `[{ thread, until }]`; a malformed entry, or one whose time has passed, is left out. */
function toLockouts(v: unknown): { thread: string; until: string }[] {
  return Array.isArray(v) ? v.filter((x): x is { thread: string; until: string } => isObject(x) && typeof x['thread'] === 'string' && typeof x['until'] === 'string' && Date.parse(x['until']) > Date.now()).map((x) => ({ thread: x.thread, until: x.until })) : [];
}

/** The bars `my_characters.bars` carries: each board, the move, the group and when it ends; a malformed entry is left out. */
function toBars(v: unknown): Bar[] {
  return (Array.isArray(v) ? v : []).filter((b): b is Row => isObject(b) && typeof b['board'] === 'string' && typeof b['move'] === 'string')
    .map((b): Bar => ({ board: b['board'], move: b['move'], group: typeof b['group'] === 'string' ? b['group'] : '', expiresAt: orNull(b['expires_at']) }));
}

/** One row of `finished_seasons`; a row with no number is no row. */
const toFinished = (x: Row): SeasonFinished[] => (typeof x?.['number'] === 'number'
  ? [{ number: x['number'], startsAt: String(x['starts_at']), endsAt: String(x['ends_at']), resultsAt: String(x['results_at']), characters: num(x['characters']) }] : []);

/** One row of `standings_page`, or of the season page's standings. */
const toStanding = (x: Row, avatar: AvatarOf): Standing => ({ character: x['character'], name: x['name'], standing: num(x['standing']), place: placeOrNull(x['place']), face: avatar(str(x['avatar_square'])), ...(x['in_pound'] === true ? { inPound: true as const } : {}) });

/** One row of `my_alerts`; a kind this build does not know (a newer server's) is no line, rather than a line a screen cannot word. */
function toAlert(a: Row): Alert[] {
  return (ALERT_KINDS as readonly string[]).includes(String(a['kind']))
    ? [{
      kind: a['kind'] as AlertKind, sub: str(a['sub']), act: str(a['act']), character: str(a['character']), at: String(a['at']),
      thread: str(a['thread']), name: str(a['name']), title: str(a['title']), count: typeof a['count'] === 'number' ? a['count'] : null,
    }]
    : [];
}

/** What `admin_queue` answers, as `adminQueue()` and the Updates and queue pages carry it. */
function toAdminQueue(v: unknown): AdminQueue {
  const q = isObject(v) ? v : {};
  const more = (isObject(q['more']) ? q['more'] : {}) as Row;
  return {
    cap: num(q['cap']), waiting: rowsOf(q['waiting']).map(toQueued), inForce: rowsOf(q['inForce']).map(toInForce), ended: rowsOf(q['ended']).map(toEnded),
    staffCards: rowsOf(q['staffCards']).map(toStaffCard),
    more: { waiting: more['waiting'] === true, inForce: more['inForce'] === true, staffCards: more['staffCards'] === true, ended: more['ended'] === true },
    roster: rowsOf(q['roster']).flatMap((r) => (typeof r['staff'] === 'string' ? [{ staff: r['staff'], name: String(r['name'] ?? r['staff']), pronouns: pronounsOrDefault(r['pronouns']) }] : [])),
    todos: rowsOf(q['todos']).flatMap((r) => (typeof r['boss'] === 'string' ? [toTodo(r)] : [])),
  };
}

/** One of the roster rows `boss_roster_names` answers. */
const toBosses = (v: unknown): { readonly staff: string; readonly name: string; readonly pronouns: PronounSet }[] => rowsOf(v).flatMap((x) => (typeof x['staff'] === 'string' ? [{ staff: x['staff'], name: String(x['name'] ?? x['staff']), pronouns: pronounsOrDefault(x['pronouns']) }] : []));

/** A draw or a wash on a surface, as the log reads it (`my_draws`, `my_walls_drawn_on`, 0317): public facts and the reader's own character. */
const surfaceLogRow = (r: Row): SurfaceLogRow => ({ act: r['act'], kind: r['kind'], play: r['play'], post: r['post'], character: r['character'], mine: r['mine'], at: r['at'], cells: num(r['cells']) });
/** A poll's post as `log_page` names it ({kind: 'post', thread, title, seq}). */
const logPlace = (v: Row): LogPlace => ({ thread: String(v['thread']), title: String(v['title'] ?? ''), seq: num(v['seq']) });
const COSMETIC_KINDS = ['found', 'granted', 'awarded', 'reversed', 'lost', 'beltBack', 'given', 'unwrapped'] as const;
const COSMETIC_OUTCOMES = ['line', 'gear', 'card'] as const;
const COSMETIC_BYS = ['season', 'boss', 'demand', 'admin'] as const;

/*
 * The Trading Post's lines as its pages answer them (supabase/migrations/0485_trade_reads.sql). A list is read whole or not at all: a line the rules have no case for, or a count that is not a whole number
 * of 1 or more, makes the list unreadable (null), and what holds it is dropped whole (an offer, a log row) or refused (a ReadFailure, for the answer of a move). A line left out would shift the places the
 * Take dialog's picks are indexed by, and a log line with a line missing would say what did not happen.
 */
const tradeCount = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 ? v : null);
/** Every element read by `one`, or null where any is not. */
const wholeList = <T,>(v: unknown, one: (l: Row) => T | null): T[] | null => {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const l of v) {
    const read = isObject(l) ? one(l) : null;
    if (read === null) return null;
    out.push(read);
  }
  return out;
};
const toTradeShown = (v: unknown): TradeShown[] | null => wholeList(v, (l): TradeShown | null => {
  const n = tradeCount(l['n']);
  if (n === null) return null;
  if (l['item'] === 'card' && typeof l['card'] === 'string') return { item: 'card', card: l['card'], n };
  if (l['item'] === 'gear' && typeof l['gear'] === 'string') return { item: 'gear', gear: l['gear'], n };
  if (l['item'] === 'pack' && typeof l['kind'] === 'string' && typeof l['month'] === 'string') return { item: 'pack', kind: l['kind'], month: l['month'], n };
  return null;
});
const GROUP_PLAYS: readonly string[] = ['cast', 'set', 'use'];
/** A group of kinds: its columns are the ones its item has and each a value the rules know. */
const toTradeGroup = (g: unknown): Group | null => {
  if (!isObject(g)) return null;
  const column = (k: string, known: readonly string[]): { ok: boolean; value?: string } => (g[k] === undefined || g[k] === null ? { ok: true } : typeof g[k] === 'string' && known.includes(g[k] as string) ? { ok: true, value: g[k] as string } : { ok: false });
  const only = (allowed: readonly string[]) => Object.keys(g).every((k) => k === 'item' || allowed.includes(k));
  if (g['item'] === 'card' && only(['alignment', 'play', 'rarity'])) {
    const al = column('alignment', ALIGNMENTS), pl = column('play', GROUP_PLAYS), ra = column('rarity', RARITIES);
    if (!al.ok || !pl.ok || !ra.ok) return null;
    return { item: 'card', ...(al.value ? { alignment: al.value as Alignment } : {}), ...(pl.value ? { play: pl.value as GroupPlay } : {}), ...(ra.value ? { rarity: ra.value as Rarity } : {}) };
  }
  if (g['item'] === 'gear' && only(['rarity'])) {
    const ra = column('rarity', RARITIES);
    return ra.ok ? { item: 'gear', ...(ra.value ? { rarity: ra.value as Rarity } : {}) } : null;
  }
  if (g['item'] === 'pack' && only(['kind'])) {
    if (g['kind'] !== undefined && g['kind'] !== null && typeof g['kind'] !== 'string') return null;
    return { item: 'pack', ...(typeof g['kind'] === 'string' ? { kind: g['kind'] } : {}) };
  }
  return null;
};
const toTradeWant = (v: unknown): WantLine[] | null => wholeList(v, (l): WantLine | null => {
  const n = tradeCount(l['n']);
  if (n === null || ('exact' in l) === ('group' in l)) return null;
  if ('group' in l) { const g = toTradeGroup(l['group']); return g === null ? null : { group: g, n }; }
  const e = l['exact'];
  if (!isObject(e)) return null;
  if (e['item'] === 'card' && typeof e['card'] === 'string') return { exact: { item: 'card', card: e['card'] }, n };
  if (e['item'] === 'gear' && typeof e['gear'] === 'string') return { exact: { item: 'gear', gear: e['gear'] }, n };
  if (e['item'] === 'pack' && typeof e['kind'] === 'string') return { exact: { item: 'pack', kind: e['kind'] }, n };
  return null;
});
/** What a take or a return answers: the lines as posted (a pack by its id). A line that cannot be read makes the answer a ReadFailure. */
const toGiveLines = (v: unknown): GiveLine[] => {
  const lines = wholeList(v, (l): GiveLine | null => {
    if (l['item'] === 'pack') return typeof l['pack'] === 'string' ? { item: 'pack', pack: l['pack'] } : null;
    const n = tradeCount(l['n']);
    if (n === null) return null;
    if (l['item'] === 'card' && typeof l['card'] === 'string') return { item: 'card', card: l['card'], n };
    if (l['item'] === 'gear' && typeof l['gear'] === 'string') return { item: 'gear', gear: l['gear'], n };
    return null;
  });
  if (lines === null) throw new ReadFailure('server');
  return lines;
};
const toTakenPicks = (v: unknown): TradePick[][] => {
  if (!Array.isArray(v)) throw new ReadFailure('server');
  return v.map((line: unknown): TradePick[] => {
    const picks = wholeList(line, (p): TradePick | null => {
      const n = tradeCount(p['n']);
      if (n === null) return null;
      if (p['item'] === 'card' && typeof p['card'] === 'string') return { item: 'card', card: p['card'], n };
      if (p['item'] === 'gear' && typeof p['gear'] === 'string') return { item: 'gear', gear: p['gear'], n };
      if (p['item'] === 'pack' && typeof p['pack'] === 'string' && n === 1) return { item: 'pack', pack: p['pack'], n };
      return null;
    });
    if (picks === null) throw new ReadFailure('server');
    return picks;
  });
};
/** An offer's id in an answer; one that is not text is a malformed answer. */
const tradeId = (v: unknown): string => { if (typeof v !== 'string') throw new ReadFailure('server'); return v; };
const toTradeCursor = (v: unknown): TradeCursor | null => (isObject(v) && typeof v['at'] === 'string' && typeof v['id'] === 'string' ? { at: v['at'], id: v['id'] } : null);
const TRADE_EVENTS = ['posted', 'taken', 'took', 'withdrawn', 'expired', 'closed'] as const;
/** One row of `log_page`'s `trades` source (`my_trade_log_rows`); a row of an event the code does not know is no row. */
const toTradeLogRow = (r: Row): TradeLogRow[] => {
  const event = TRADE_EVENTS.find((e) => e === r['event']);
  if (event === undefined) return [];
  /* A list that is there and cannot be read drops the row: a line of the log with a line missing says what did not happen. */
  const gave = r['gave'] === null || r['gave'] === undefined ? null : toTradeShown(r['gave']);
  const got = r['got'] === null || r['got'] === undefined ? null : toTradeShown(r['got']);
  const want = r['want'] === null || r['want'] === undefined ? null : toTradeWant(r['want']);
  if ((r['gave'] != null && gave === null) || (r['got'] != null && got === null) || (r['want'] != null && want === null) || typeof r['offer'] !== 'string' || typeof r['at'] !== 'string') return [];
  return [{ event, offer: r['offer'], at: r['at'], gave, got, want, endsAt: str(r['ends_at']) }];
};
const toTradingPage = (d: unknown): TradingPage => {
  if (!isObject(d)) throw new ReadFailure('server');
  return {
    rows: rowsOf(d['rows']).flatMap((r): TradeOffer[] => {
      const give = toTradeShown(r['give']), want = toTradeWant(r['want']);
      return give === null || want === null || give.length === 0 || want.length === 0 ? [] : [{ id: String(r['id']), give, want, postedAt: String(r['posted_at']), endsAt: String(r['ends_at']), mine: r['mine'] === true }];
    }),
    next: toTradeCursor(d['next']), open: num(d['open']), openMost: typeof d['openMost'] === 'number' ? d['openMost'] : null,
  };
};
const toTradesRecent = (d: unknown): TradesRecent => {
  if (!isObject(d)) throw new ReadFailure('server');
  return { rows: rowsOf(d['rows']).flatMap((r): TradedOffer[] => {
    const give = toTradeShown(r['give']), got = toTradeShown(r['got']);
    return give === null || got === null ? [] : [{ id: String(r['id']), give, got, at: String(r['at']) }];
  }), next: toTradeCursor(d['next']) };
};

/** The log's rows as a page is made from them, from the rows of the player's views (`log`) or of `log_page`'s sources: both name their columns the same. */
/** Where a pack came from, as my_packs and my_card_ledger say it (0486 adds `traded`, a pack the caller did not buy); anything else is a purchase, as before. */
const packSource = (v: unknown): 'bought' | 'welcome' | 'traded' => (v === 'welcome' || v === 'traded' ? v : 'bought');

function toLogRead(src: Readonly<Record<'ledger' | 'wallet' | 'cards' | 'packs' | 'playsOnMine' | 'writes' | 'draws' | 'wallsDrawn' | 'saves' | 'setEnds' | 'caught' | 'ended' | 'infractions' | 'bans' | 'falls' | 'groupMoves' | 'reports' | 'appeals' | 'cosmetics', Row[]>> & { readonly duels?: Row[]; readonly crowd?: Row[]; readonly ballots?: Row[]; readonly pollCloses?: Row[]; readonly moved?: Row[]; readonly trades?: Row[]; readonly letters?: Row[]; readonly pound?: Row[] }, shareRows: Row[], backs: ReadonlyMap<string, Row> = new Map()): LogRead {
  const ledger = src['ledger'].map((r): LedgerRow => ({
    settlement: num(r['settlement']), startsAt: r['starts_at'], endsAt: r['ends_at'], sharesKept: r['shares_kept'] !== false,
    character: r['character'], reason: r['reason'], amount: num(r['amount']), ...((p) => (p ? { params: p } : {}))(numbers(r['params'])),
    ...(typeof r['multiplier'] === 'number' ? { multiplier: r['multiplier'] } : {}),
  }));
  const shares: ShareRow[] = [...shareRows].sort((a, b) => num(b['settlement']) - num(a['settlement']))
    .map((r) => ({ settlement: num(r['settlement']), character: r['character'], reason: r['reason'], card: r['card'] ?? null, act: r['act'], quadrant: r['quadrant'] ?? null, amount: num(r['amount']) }));
  return {
    ledger,
    shares,
    ...(src.crowd === undefined ? {} : { crowd: src.crowd.map((r): CrowdPaid => ({ settlement: num(r['settlement']), act: r['act'], most: num(r['most']), startsAt: r['starts_at'], endsAt: r['ends_at'] })) }),
    wallet: src['wallet'].map((r): WalletEvent => ({
      settlement: typeof r['settlement'] === 'number' ? r['settlement'] : null, kind: r['kind'], change: num(r['change']), overflow: num(r['overflow']),
      floored: num(r['floored']), balanceAfter: num(r['balance_after']), ref: r['ref'] ?? null, at: r['at'],
    })),
    cards: src['cards'].map((r): CardEvent => ({
      card: r['card'], kind: r['kind'], act: r['act'] ?? null, price: num(r['price']), at: r['at'],
      ...(typeof r['springs'] === 'boolean' ? { springs: r['springs'] } : {}),
      /* What a card set face down waits for: the setter's own back (`my_face_down`), read beside the ledger. */
      ...(typeof backs.get(r['act'])?.['catches'] === 'string' ? { catches: backs.get(r['act'])!['catches'] } : {}),
      ...(typeof backs.get(r['act'])?.['phrase'] === 'string' ? { phrase: backs.get(r['act'])!['phrase'] } : {}),
      ...(typeof backs.get(r['act'])?.['passage'] === 'string' ? { passage: backs.get(r['act'])!['passage'] } : {}),
      ...(Array.isArray(backs.get(r['act'])?.['who']) ? { who: backs.get(r['act'])!['who'], whoExcept: backs.get(r['act'])!['who_except'] === true } : {}),
      ...(typeof r['pack'] === 'string' ? { pack: r['pack'] } : {}),
      ...(typeof r['pack_kind'] === 'string' ? { packKind: r['pack_kind'], packSource: packSource(r['pack_source']) } : {}),
      ...(r['kind'] === 'bought' && r['repriced'] === true ? { repriced: true } : {}),
    })),
    packs: src['packs'].map((r): PackEvent => ({
      pack: r['id'], kind: r['pack'], price: num(r['price']), repriced: r['repriced'] === true,
      /* A sealed pack's `contents` is null (0377): its cards are read by no one until it is opened. */
      contents: Array.isArray(r['contents']) ? r['contents'].filter((c): c is string => typeof c === 'string') : [], at: r['bought_at'],
      source: packSource(r['source']), openedAt: typeof r['opened_at'] === 'string' ? r['opened_at'] : null,
    })),
    playsOnMine: src['playsOnMine'].map((r) => ({ play: r['play'], post: r['post'], at: r['at'], reach: r['reach'], targetName: r['target_name'] ?? null, targetCharacter: r['target_character'] ?? null })),
    writes: src['writes'].map((r): WrittenOnMine => ({ play: r['play'], post: r['post'], version: r['version'], failed: r['failed'] === true, opening: r['opening'] === true, over: r['over'] === true, at: r['at'] })),
    ...(src.ballots === undefined ? {} : { ballots: src.ballots.flatMap((r): LogBallot[] => (isObject(r['place']) ? [{
      act: r['act'], poll: r['poll'], character: r['character'], picks: Array.isArray(r['picks']) ? r['picks'].filter((n): n is number => typeof n === 'number') : [], at: r['at'], question: String(r['question'] ?? ''),
      secret: r['secret'] === true, options: Array.isArray(r['options']) ? r['options'].map(String) : [], changed: r['changed'] === true, place: logPlace(r['place']),
    }] : [])) }),
    ...(src.pollCloses === undefined ? {} : { pollCloses: src.pollCloses.flatMap((r): LogPollClose[] => (isObject(r['place']) ? [{ act: r['act'], poll: r['poll'], character: r['character'], at: r['at'], question: String(r['question'] ?? ''), place: logPlace(r['place']) }] : [])) }),
    ...(src.trades === undefined ? {} : { trades: src.trades.flatMap(toTradeLogRow) }),
    ...(src.letters === undefined ? {} : { letters: src.letters.map(toLetter) }),
    ...(src.pound === undefined ? {} : { pound: src.pound.map(toPoundRow) }),
    ...(src.moved === undefined ? {} : { moved: src.moved.map((r): LogThreadMoved => ({ move: r['move'], at: r['at'], thread: r['thread'], character: r['character'], from: r['from_board'], to: str(r['to_board']), title: String(r['title'] ?? ''), fromName: str(r['from_name']), toName: str(r['to_name']) })) }),
    draws: src['draws'].map(surfaceLogRow),
    wallsDrawn: src['wallsDrawn'].map(surfaceLogRow),
    saves: src['saves'].map((r) => ({ play: r['play'], post: r['post'], savedAt: r['saved_at'] })),
    setEnds: src['setEnds'].map((r): FaceDownEnd => ({ play: r['play'], card: r['card'], post: r['post'], spring: r['spring'] ?? null, endedAt: r['ended_at'], endedBy: r['ended_by'] === 'taken back' || r['ended_by'] === 'sprung' || r['ended_by'] === 'time' ? r['ended_by'] : r['spring'] ? 'sprung' : 'time' })),
    caught: src['caught'].map((r): CaughtPlay => ({
      play: r['play'], card: r['card'], post: r['post'], trap: r['trap'], spring: r['spring'], price: num(r['price']),
      at: r['at'],
    })),
    ended: src['ended'].map((r): CardEnded => ({
      cardEnd: r['card_end'], play: r['play'], card: r['card'], at: r['at'], side: r['side'], reach: r['reach'],
      targetName: r['target_name'] ?? null, postAuthorName: r['post_author_name'] ?? null, casterName: r['caster_name'] ?? null, character: r['character'],
    })),
    infractions: src['infractions'].map((r): LogInfraction => ({
      infraction: r['infraction'], character: r['character'], at: r['at'], band: BANDS.find((b) => b === r['band']) ?? 'minor', points: num(r['points']),
      ruleNumber: typeof r['rule_number'] === 'number' ? r['rule_number'] : null, rule: str(r['rule']), mod: str(r['mod_name']), post: r['post'],
      postSeq: typeof r['post_seq'] === 'number' ? r['post_seq'] : null, thread: r['thread'], expiresAt: r['expires_at'], relief: num(r['relief']), emptiedAt: str(r['emptied_at']), cardRelief: num(r['card_relief']), fallPlay: str(r['fall_play']),
    })),
    bans: src['bans'].map((r): LogBan => ({ ban: r['ban'], character: r['character'], at: r['at'], days: num(r['days']), until: r['until'], infraction: str(r['infraction']), rule: str(r['rule']), thread: r['thread'], ruling: RULINGS.find((v) => v === r['ruling']) ?? null, ownUntil: r['own_until'] ?? r['until'], liftedAt: str(r['lifted_at']), liftedCard: str(r['lifted_card']),
      /* A play's ban names its play and the match (0507); a ban from the bar answers those columns null, and an older payload has none. */
      ...(typeof r['play'] === 'string' ? { duel: { play: r['play'], card: String(r['card']), against: r['against'], againstName: String(r['against_name'] ?? ''), own: num(r['own_amount']), theirs: num(r['against_amount']) } } : {}) })),
    ...(src.duels === undefined || src.duels.length === 0 ? {} : { duels: src.duels.map((r): LogDuel => ({
      settlement: num(r['settlement']), startsAt: r['starts_at'], endsAt: r['ends_at'], play: r['play'], card: String(r['card']), character: r['character'], against: r['against'], againstName: String(r['against_name'] ?? ''),
      own: num(r['amount']), theirs: num(r['against_amount']), ban: str(r['ban']), until: str(r['ban_until']), againstUntil: str(r['against_ban_until']),
    })) }),
    falls: src['falls'].map((r): LogFall => ({
      infraction: r['infraction'], character: r['character'], at: r['at'], post: r['post'], postSeq: typeof r['post_seq'] === 'number' ? r['post_seq'] : null, thread: r['thread'],
      rule: str(r['rule']), points: num(r['points']), mod: str(r['mod_name']), takerName: str(r['taker_name']),
    })),
    groupMoves: src['groupMoves'].map((r): LogGroupMove => ({
      move: r['move'], character: r['character'], at: r['at'], thread: r['thread'], seq: typeof r['seq'] === 'number' ? r['seq'] : null, group: String(r['group'] ?? ''),
      board: str(r['board']), boardName: str(r['board_name']), expiresAt: str(r['expires_at']), landedUntil: str(r['landed_until']), checkAt: str(r['check_at']), demand: str(r['demand']),
      office: OFFICES.find((o) => o === r['office']) ?? null,
      endedWhy: MOVE_END_WHYS.find((w) => w === r['ended_why']) ?? null, endedBy: str(r['ended_by']), endedAt: str(r['ended_at']),
      ruling: RULINGS.find((v) => v === r['ruling']) ?? null, ruledAt: str(r['ruled_at']), ruledUntil: str(r['ruled_until']), ruledOffice: OFFICES.find((o) => o === r['ruled_office']) ?? null,
    })),
    reports: src['reports'].map((r): LogReport => ({
      report: r['report'], character: r['character'], at: r['at'], post: r['post'], postSeq: typeof r['post_seq'] === 'number' ? r['post_seq'] : null, thread: r['thread'],
      verdict: VERDICTS.find((v) => v === r['verdict']) ?? null, verdictAt: str(r['verdict_at']), mod: str(r['mod_name']), refund: REPORT_REFUNDS.find((w) => w === r['refund']) ?? null, visitOpened: typeof r['visit_opened'] === 'boolean' ? r['visit_opened'] : null, answer: str(r['verdict_act']),
    })),
    cosmetics: src['cosmetics'].map((r): LogCosmetic => ({
      kind: COSMETIC_KINDS.find((k) => k === r['kind']) ?? 'found', id: String(r['id']), at: r['at'], character: str(r['character']),
      /* A gear move's `id` is the Act it names (0463). */
      act: r['kind'] === 'given' || r['kind'] === 'unwrapped' ? String(r['id']) : null,
      outcome: COSMETIC_OUTCOMES.find((o) => o === r['outcome']) ?? null, item: str(r['item']), text: str(r['text']), copies: typeof r['copies'] === 'number' ? r['copies'] : null,
      trophy: str(r['trophy']), name: str(r['name']), by: COSMETIC_BYS.find((b) => b === r['by']) ?? null, byName: str(r['by_name']),
      season: typeof r['season'] === 'number' ? r['season'] : null, place: typeof r['place'] === 'number' ? r['place'] : null, line: str(r['line']), toName: str(r['to_name']),
    })),
    appeals: src['appeals'].map((r): LogAppeal => ({
      appeal: r['appeal'], character: r['character'], at: r['at'], punishment: r['punishment'], punishmentKind: r['punishment_kind'] === 'ban' ? 'ban' : r['punishment_kind'] === 'move' ? 'move' : 'infraction',
      postSeq: typeof r['post_seq'] === 'number' ? r['post_seq'] : null, thread: r['thread'], verdict: RULINGS.find((v) => v === r['verdict']) ?? null, ruledAt: str(r['ruled_at']),
      pointsDelta: typeof r['points_delta'] === 'number' ? r['points_delta'] : null, hearer: str(r['hearer_name']),
      refund: r['refund'] === 'failed' || r['refund'] === 'stale' || r['refund'] === 'expired' ? r['refund'] : null, answer: str(r['ruling_act']),
    })),
  };
}

function toEstimate(r: Row): Estimate {
  const lines = (Array.isArray(r['lines']) ? r['lines'] : []).map((l: Row): EstimateLine => ({
    character: l['character'],
    reason: l['reason'],
    amount: l['amount'],
    ...(l['act'] !== undefined && l['act'] !== null ? { act: l['act'] } : {}),
    ...(l['quadrant'] !== undefined && l['quadrant'] !== null ? { quadrant: l['quadrant'] } : {}),
    ...(typeof l['at'] === 'number' ? { at: l['at'] } : {}),
  }));
  const entries = (Array.isArray(r['entries']) ? r['entries'] : []).map((e: Row) => ({ character: e['character'], reason: e['reason'], amount: e['amount'] }));
  // An estimate kept before crowd pay has no crowd: it reads as none.
  const c = r['crowd'];
  const crowd = isObject(c) && Array.isArray(c['acts']) && typeof c['amount'] === 'number' ? { acts: (c['acts'] as unknown[]).filter((x): x is Id => typeof x === 'string'), amount: c['amount'] } : null;
  return { entries, lines, crowd, asOf: r['asOf'] ?? null, freshAfter: r['freshAfter'] ?? null };
}

/* ---------------------------------------------------------------------- the adapter ---- */

type Res = { data: unknown; error: { message: string; hint?: string | null; code?: string | null } | null; status: number };

export function createSupabaseApi(options: SupabaseApiOptions): KayfaApi {
  let bannedByRefresh = false;
  const signedOutSession = (): Session => ({ signedIn: false, account: null, bar: bannedByRefresh ? { until: null, unknown: true } : null, conductAccepted: true });
  const { url, publishableKey, settingsFallback } = options;
  const face = options.face ?? ((c: Character) => c);
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  const doFetch: typeof fetch = options.fetch ?? ((...a) => globalThis.fetch(...a));
  // supabase-js sends its key as the bearer where there is no session; a publishable key goes in apikey alone (Supabase's
  // migration guide, docs/plans/2026-11-02-api-keys-design.md), so a bearer that is the key itself is taken off. A session's
  // token is passed on as it is.
  const clientFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    const res = headers.get('authorization') !== `Bearer ${publishableKey}` ? await doFetch(input, init) : await doFetch(input, { ...init, headers: (headers.delete('authorization'), headers) });
    /* The one place a refusal because the account is barred is noticed, whatever asked: the session is read again so the gate shows at once. */
    if (res.status >= 400 && res.status < 500) {
      const refresh = String(input instanceof Request ? input.url : input).includes('/auth/v1/token');
      void res.clone().text().then((t) => {
        /* Auth refused a token refresh because the login is banned: the sign-in screen is signed out, so the bar is kept here and every screen shows the barred words, never "try again". */
        if (refresh && t.includes('user_banned')) { bannedByRefresh = true; void reloadSession(); }
        else if (t.includes(BARRED_HINT)) void reloadSession();
      }, () => undefined);
    }
    return res;
  };
  /** A session's token and whose it is: both null signed out, and `''` for a session that names no user. */
  type Known = { readonly token: string | null; readonly who: string | null };
  const knownIn = (s: { readonly access_token?: string; readonly user?: { readonly id?: string } | null } | null | undefined): Known => ({ token: s?.access_token ?? null, who: s ? s.user?.id ?? '' : null });
  /* The last session this client has seen; undefined until one is known. A keepalive request (a page closing) uses it without
   * awaiting getSession: a closing page may not live to finish a token refresh, and a token near expiry is still valid. */
  let known: Known | undefined = undefined;
  const client: SupabaseClient =
    options.client ??
    createClient(url, publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      global: { fetch: clientFetch },
    });
  /* Keeps `known` current without an await: the callback only copies the session. */
  try {
    client.auth.onAuthStateChange((_event, s) => {
      known = knownIn(s);
    });
  } catch {
    /* A client without auth events: the token is learned from bearer() alone. */
  }
  const avatarUrl = (key: string | null): string | null => (key ? `${url}/storage/v1/object/public/avatars/${key}` : null);
  /** An admin's trophy art, in the public `trophies` bucket (an instance's own kinds have none: their art is the instance UI's, by the kind's key). */
  const trophyArtUrl = (key: string | null): string | null => (key ? `${url}/storage/v1/object/public/trophies/${key}` : null);

  /* ------------------------------------------------------------- the request layer ---- */

  /**
   * Whether a request failed in transport, so that sending it again may succeed: no answer at all, or a 5xx whose error carries no
   * Postgres code. A Postgres code (SQLSTATE: five digits and capital letters, as 57014 for a statement timeout) says the database
   * answered: that is a fact about the request, thrown at once, and a statement that timed out and is sent again only costs the
   * database the same work twice (CLAUDE.md, "Three unrelated timeouts are not a poison pill";
   * docs/plans/2026-11-15-warm-reads-design.md §5). PostgREST's own codes begin `PGRST` and are longer; a gateway's error has none.
   */
  const transport = (r: Res) => r.error !== null && (r.status === 0 || (r.status >= 500 && !/^[0-9A-Z]{5}$/.test(r.error.code ?? '')));

  /** A moment (play_moment, spin_moment): one read, a refusal in words read as null. */
  async function momentOf(run: () => PromiseLike<unknown>): Promise<PlayMoment | null> {
    const r = await read(async () => {
      const x = (await run()) as Res;
      return x.error?.hint === 'kayfabb.refusal' ? { data: null, error: null, status: 200 } : x;
    });
    return toMoment(r.data);
  }
  /** A layer of a moment or of a rewind's picture: the play and what it had saved; in a picture, a wall's or a drive's past (0518), mapped as the live reads map it, its key absent where the server sends none. */
  const toLayer = (l: Row) => {
    const past = l['past'];
    return { act: toAct(l['act']), state: l['savedAt'] == null ? null : { state: l['state'], savedAt: l['savedAt'] }, ...(isObject(past) ? { past: typeof past['drive'] === 'string' ? toDrive(past as Row) : toWallThen(past as Row) } : {}) };
  };
  /** A moment as play_moment and spin_moment answer it, and as a thread's page carries it in `origin.moment`; null for none. */
  function toMoment(data: unknown): PlayMoment | null {
    const m = data as Row | null;
    if (!m) return null;
    const layers = (m['layers'] as Row[]).map(toLayer);
    return {
      version: toAct(m['version']),
      layers,
      above: (m['above'] as Row[]).map(toPlayAbove),
      recorded: m['recorded'] === true,
      /* A server from before 0352 answers a play's moment without `at`: a play's moment is at its play's time, the first layer's. */
      at: isText(m['at']) ? m['at'] : layers[0]?.act.createdAt ?? '',
    };
  }

  /** A rewind as rewind_view answers it, and as a thread's page carries it in `rewinds`; null for none. */
  function toRewind(data: unknown): Rewind | null {
    if (!isObject(data) || !isObject(data['version']) || typeof data['play'] !== 'string' || typeof data['post'] !== 'string' || typeof data['at'] !== 'string') return null;
    const version = toAct(data['version']);
    const picture = data['picture'];
    return {
      play: data['play'], post: data['post'], at: data['at'], version,
      /* A server from before 0510 sends neither key. */
      picture: isObject(picture) ? { version, layers: rowsOf(picture['layers']).map(toLayer), above: [], recorded: true, at: data['at'] } : null,
      standIn: str(data['standIn']),
    };
  }

  /**
   * A read whose arguments the server may refuse (the search reads, through screen_refusal): a refusal carrying the hint is thrown in the
   * server's own words, so a screen can tell a refused search from one that never reached the server (a `ReadFailure`); anything else is `read`'s.
   */
  async function refusableRead(run: () => PromiseLike<unknown>): Promise<Res> {
    let refused = null as string | null;
    const r = await read(async () => {
      const x = (await run()) as Res;
      if (x.error?.hint === REFUSAL_HINT && x.error.message) refused = x.error.message;
      return x;
    }).catch((e: unknown) => {
      if (refused !== null) throw new Error(refused);
      throw e;
    });
    return r;
  }
  /** A read, retried once on the request itself when it failed in transport (`transport`: never a database error); a second failure throws plain words. */
  async function read(run: () => PromiseLike<unknown>, pastEnd = false): Promise<Res> {
    /* The browser says it has no network: nothing is sent. */
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ReadFailure('offline');
    const once = async (): Promise<Res> => {
      try {
        return (await run()) as Res;
      } catch {
        return { data: null, error: { message: 'transport' }, status: 0 };
      }
    };
    let r = await once();
    if (transport(r)) r = await once();
    /* A range that starts past the end is PostgREST's 416: for a page, that is an empty page. */
    if (r.error && !(pastEnd && r.status === 416)) throw new ReadFailure(r.status === 0 ? 'silent' : 'server');
    return r;
  }
  const list = async (run: () => PromiseLike<unknown>): Promise<Row[]> => {
    const r = await read(run);
    return Array.isArray(r.data) ? (r.data as Row[]) : [];
  };
  /** Every row a read names, a page of rows at a time (the server returns at most `ROW_CAP` at once); `run` reads the rows from `start` to `end`. */
  const every = async (run: (start: number, end: number) => PromiseLike<unknown>): Promise<Row[]> => {
    const out: Row[] = [];
    for (let start = 0; ; start += ROW_CAP) {
      const r = await read(() => run(start, start + ROW_CAP - 1), true);
      const page = Array.isArray(r.data) ? (r.data as Row[]) : [];
      out.push(...page);
      if (page.length < ROW_CAP) return out;
    }
  };

  /** The bearer: the session's access token, or null signed out, when the publishable key in apikey is the whole of the call's credentials. */
  async function bearer(): Promise<string | null> {
    try {
      return (known = knownIn((await client.auth.getSession()).data.session)).token;
    } catch {
      return null;
    }
  }

  const refusal = (error: string, field?: string): Refusal => (field ? { ok: false, error, field } : { ok: false, error });
  /** No answer came back from a write: it may have gone through, and the caller looks before it tries again. */
  const uncertain = (): Refusal => ({ ok: false, error: LOST, uncertain: true });
  /** Nothing left the device, or the server never ran the write: sending again cannot duplicate. */
  const notSent = (error: string = NOT_SENT): Refusal => ({ ok: false, error, notSent: true });
  const offline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

  /** What came back from one POST; null where nothing did. */
  type Got = { readonly status: number; readonly text: string } | null;

  async function send(fn: string, body: unknown, token: string | null, keepalive: boolean): Promise<Got> {
    try {
      const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
      const res = await doFetch(`${url}/functions/v1/${fn}`, {
        method: 'POST',
        headers: { apikey: publishableKey, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(isForm ? {} : { 'content-type': 'application/json' }) },
        body: isForm ? (body as FormData) : JSON.stringify(body),
        ...(keepalive ? { keepalive: true } : {}),
      });
      return { status: res.status, text: await res.text() };
    } catch {
      return null;
    }
  }

  /** The JSON object an answer's body holds, or null. */
  const objectIn = (text: string): Row | null => {
    try {
      const p: unknown = JSON.parse(text);
      return isObject(p) ? p : null;
    } catch {
      return null;
    }
  };

  /** What an answer comes to. `lost` is the words for a 5xx with none of its own; `resend` is true only for a read. */
  function answered(got: NonNullable<Got>, lost: string, resend: boolean): Answer<Row> {
    const parsed = objectIn(got.text);
    if (got.status >= 200 && got.status < 300 && parsed) return { ok: true, value: parsed };
    /* A refusal for a bar, from a function that answers for the player: the session is read again, as the rpc path does. */
    if (parsed?.['hint'] === BARRED_HINT) void reloadSession();
    const words = parsed ? str(parsed['error']) : null;
    /* A 5xx from a write is an answer that may not say whether it was done: its words are shown, and the caller looks before it resends. */
    if (got.status >= 500 && !resend && lost === LOST && parsed?.['sent'] === false) return notSent(words ?? NOT_SENT);
    if (got.status >= 500 && !resend && lost === LOST) return { ok: false, error: words ?? LOST, uncertain: true };
    if (words) return { ...refusal(words, str(parsed?.['field']) ?? undefined), ...(parsed?.['hint'] === BARRED_HINT ? { barred: true as const } : {}) };
    return refusal(got.status >= 500 ? lost : NOT_DONE);
  }

  /** One POST to an edge function. `resend` is true only for a read (the estimate): a write is resent only by `pressOnce`, under its id. */
  async function edge(fn: string, body: unknown, lost: string, resend = false): Promise<Answer<Row>> {
    if (!resend && offline()) return notSent();
    const token = await bearer();
    let got = await send(fn, body, token, false);
    if (resend && (got === null || got.status >= 500)) got = await send(fn, body, token, false);
    if (got === null) return resend || lost !== LOST ? refusal(lost) : uncertain();
    return answered(got, lost, resend);
  }

  /** The session as it is now. */
  async function sessionNow(): Promise<Known> {
    try {
      return (known = knownIn((await client.auth.getSession()).data.session));
    } catch {
      return { token: null, who: null };
    }
  }

  /**
   * Whether an answer below 500 is the `act` function's own: a success is a JSON object, and a refusal says why as `error` (act/core.ts). What stands
   * in front of the function answers in other shapes: a page, or a JSON body with a `message`.
   */
  const fromAct = ({ status, text }: NonNullable<Got>): boolean => {
    const said = objectIn(text);
    return said !== null && ((status >= 200 && status < 300) || typeof said['error'] === 'string');
  };

  /** Who hears each press of ONCE as it is made (`onPress`). */
  const pressListeners = new Set<(press: Unanswered) => void>();

  /** What becomes of a press as the page closes: `keepalive` where it is made by the closing itself, `leaves` where it goes once more if it has no answer by then. */
  type AtClose = { readonly keepalive?: boolean; readonly leaves?: boolean };

  /**
   * One press of an action in ONCE: the body with an id of its own, and, with no answer or a 5xx, the same body marked `again` after each
   * wait. The first answer below 500 is the press's answer. A later try reads the session afresh and is posted only as the account of the
   * first; where that account is gone, the try has no answer. After a try that may have landed, a copy's refused session (401) is no
   * answer either, nor is one that is not the function's own (`fromAct`). Once `superseded`, or RESEND_WITHIN_MS after the press, no further copy is posted, and the press ends as it does after the last.
   * A press that `leaves` and has no answer when the page closes goes once more at once, by keepalive, as the account that made it: the page takes the try that is out, and the wait for the next, with it.
   */
  async function pressOnce(action: string, body: Row, { keepalive = false, leaves = false }: AtClose, superseded: () => boolean): Promise<Answer<Row>> {
    if (offline()) return notSent();
    const at = Date.now();
    const late = () => Date.now() - at >= RESEND_WITHIN_MS;
    const request = newRequest();
    for (const l of [...pressListeners]) l({ request, action, at });
    const first = { ...body, request };
    /* A page closing may not live through a wait, so a keepalive press is sent once. With a known token it takes no await before its fetch, so the request starts within the caller's task. */
    const waits = keepalive ? [] : RESEND_WAITS;
    /* Whose press it is, once its session is read. */
    let who: string | null | undefined;
    /* Whether every try so far was answered with "the write never ran". A copy sent as the page closes is one whose answer nobody reads. */
    let neverRan = true;
    const onHide = (): void => {
      if (!known || (who !== undefined && who !== known.who) || superseded() || late()) return;
      neverRan = false;
      void send('act', { ...first, again: true }, known.token, true);
    };
    const page = leaves && !keepalive && typeof window !== 'undefined' ? window : null;
    page?.addEventListener('pagehide', onHide);
    try {
      const session = keepalive && known !== undefined ? known : await sessionNow();
      who = session.who;
      let got = await send('act', first, session.token, keepalive);
      for (let tries = 0; ; tries++) {
        /* Neither a refused session nor a gateway's answer says anything of an earlier try that may have landed. */
        if (!neverRan && got !== null && got.status < 500 && (got.status === 401 || !fromAct(got))) got = null;
        if (got !== null && got.status < 500) return answered(got, LOST, false);
        neverRan &&= got !== null && objectIn(got.text)?.['sent'] === false;
        const ms = waits[tries];
        if (ms === undefined || late()) break;
        await wait(ms);
        const now = await sessionNow();
        /* Asked after the session is read, right before the copy would be posted. */
        if (superseded() || late()) break;
        got = now.who === session.who ? await send('act', { ...first, again: true }, now.token, false) : null;
      }
      const parsed = got === null ? null : objectIn(got.text);
      const words = parsed ? str(parsed['error']) : null;
      if (neverRan) return notSent(words ?? NOT_SENT);
      /* "It did not go through" is not known to be true where an earlier try may have. */
      return { ok: false, error: parsed?.['sent'] === false ? LOST : words ?? LOST, uncertain: true, unanswered: { request, action, at } };
    } finally {
      page?.removeEventListener('pagehide', onHide);
    }
  }

  /** A direct rpc that writes: its refusals are the server's words, a lost answer is never resent. */
  async function rpcWrite(run: () => PromiseLike<unknown>, fieldOf?: (code: string | null | undefined) => string | undefined): Promise<Answer<Row>> {
    if (offline()) return notSent();
    let r: Res;
    try {
      r = (await run()) as Res;
    } catch {
      return uncertain();
    }
    if (!r.error) return { ok: true, value: (r.data && typeof r.data === 'object' ? r.data : {}) as Row };
    if (r.error.hint === REFUSAL_HINT && r.error.message) return refusal(r.error.message, fieldOf?.(r.error.code));
    return r.status === 0 || r.status >= 500 ? uncertain() : refusal(NOT_DONE);
  }

  /* ----------------------------------------------------------------- session ---- */

  /** What a sign-in answer from the account function comes to, for a code and a link alike: the session it carries installed, and whether an account opened. */
  async function signedIn(a: Answer<Row>): Promise<Answer<SignedIn>> {
    /* Auth refused the sign-in because the login is barred (the function's 403 with the barred hint), after a code or a link alike: its end is not known here, so the screen says no date. */
    if (!a.ok && a.barred) { bannedByRefresh = false; return { ok: true, value: { account: false, barred: { until: undefined } } }; }
    if (!a.ok) return a;
    bannedByRefresh = false;
    const s = a.value['session'] as Row | undefined;
    if (!s || !str(s['access_token']) || !str(s['refresh_token'])) return refusal(NOT_DONE);
    const set = await client.auth.setSession({ access_token: s['access_token'], refresh_token: s['refresh_token'] }).catch(() => null);
    if (!set || set.error) return refusal(NOT_DONE);
    const why = str(a.value['why']);
    return { ok: true, value: { account: a.value['account'] === true, ...(why ? { why } : {}) } };
  }
  async function currentSession(): Promise<Session> {
    const { data } = await client.auth.getSession();
    if (!data.session) return signedOutSession();
    /* The bar and the code are read beside whoami. A failed my_bar read is no bar (the server refuses a barred account's writes, and its hint reloads this); a failed conduct_accepted read is NOT accepted, since nothing server-side enforces the code and agreeing again is harmless. */
    const [r, bar, accepted] = await Promise.all([
      read(() => client.rpc('whoami')),
      read(() => client.rpc('my_bar')).then((x) => x.data, () => null),
      read(() => client.rpc('conduct_accepted')).then((x) => x.data, () => false),
    ]);
    const until = bar && typeof bar === 'object' ? (bar as Row)['until'] : undefined;
    return {
      signedIn: true,
      account: typeof r.data === 'string' ? r.data : null,
      bar: bar && typeof bar === 'object' ? { until: typeof until === 'string' ? until : null } : null,
      conductAccepted: accepted === true,
    };
  }

  /** Everyone who asked to hear the session, so a refusal for a bar can tell them without waiting for Auth to change. */
  const sessionListeners = new Set<(s: Session) => void>();
  let reloading: Promise<void> | null = null;
  function reloadSession(): Promise<void> {
    reloading ??= currentSession()
      .then((s) => { for (const l of [...sessionListeners]) l(s); }, () => undefined)
      .finally(() => { reloading = null; });
    return reloading;
  }

  /* ---------------------------------------------------------------- settings ---- */

  /** What screen_settings holds laid over the instance's compiled defaults: a key it lacks, or holds as another type, is the default. */
  function mergeSettings(held: Row): ScreenSettings {
    const out: Row = { ...settingsFallback };
    for (const key of Object.keys(settingsFallback)) {
      const v = held[key];
      const d = (settingsFallback as unknown as Row)[key];
      if (v !== null && v !== undefined && typeof v === typeof d) out[key] = v;
    }
    /* The Pound's waits have no compiled default: an instance that holds none has none. */
    if (isObject(held['poundWaits'])) out['poundWaits'] = held['poundWaits'];
    return out as unknown as ScreenSettings;
  }
  let settingsOnce: Promise<ScreenSettings> | null = null;
  function settings(): Promise<ScreenSettings> {
    settingsOnce ??= list(() => client.from('screen_settings').select('settings').limit(1))
      .then((rows) => mergeSettings(rows[0]?.['settings'] ?? {}))
      .catch((e: unknown) => {
        settingsOnce = null;
        throw e;
      });
    return settingsOnce;
  }

  /* ---------------------------------------------------------------- characters ---- */

  /** The office characters_public shows a staff character; anything else it might say is no office. */
  const toOffice = (o: unknown): Office | undefined => OFFICES.find((x) => x === o);

  /** A view as the database stores it: one of the five names, else null (the item's default). */
  const toView = (v: unknown): GearView | null => ((GEAR_VIEWS as readonly unknown[]).includes(v) ? (v as GearView) : null);
  /** A piece worn as gear_worn or a profile's `outfit` has it, in layer order. */
  const toPieces = (v: unknown): Piece[] => rowsOf(v).map((w): Piece => ({ gear: w['gear'], x: num(w['x']), y: num(w['y']), w: num(w['w']), turn: num(w['turn']), layer: num(w['layer']), view: toView(w['view']) })).sort((a, b) => a.layer - b.layer);
  /** A kind's sprite as the reads carry it: an object whose width and height are whole numbers from 1 to 16, else null. */
  const spriteOf = (v: unknown): TrophySprite | null => {
    const o = v !== null && typeof v === 'object' ? (v as Row) : null;
    const side = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 16;
    return o !== null && side(o['width']) && side(o['height']) ? { width: o['width'], height: o['height'] } : null;
  };
  /** An award as `trophy_item` has it; `held` is a belt's alone, null otherwise. */
  const toShownTrophy = (t: Row): ShownTrophy => ({ award: t['award'], trophy: t['trophy'], name: t['name'], art: trophyArtUrl(str(t['art'])), belt: t['belt'] === true, held: t['held'] === true, sprite: spriteOf(t['sprite']) });
  const toTrophyItem = (t: Row): TrophyItem => ({ ...toShownTrophy(t), line: str(t['line']), at: t['at'], by: t['by'], season: typeof t['season'] === 'number' ? t['season'] : null,
    move: ((m: Row | null) => (m ? { act: m['act'], thread: m['thread'], seq: m['seq'] } : null))(typeof t['move'] === 'object' ? (t['move'] as Row | null) : null), shown: t['shown'] === true });

  /* A character from its row and its profile row. Where a profile row came without a set (a select or a projection dropped the column: the column is not null), the
     engine's it/its stands for display only and `pronounsUnread` marks it, so Edit profile never offers it for saving over the set the player chose. With no profile row
     at all (a character made before an instance was seeded, 0124) nothing is stored to overwrite: it/its is what a read shows, unmarked, and set_profile makes the row. */
  const toCharacter = (c: Row, p: Row | undefined): Character => {
    const set = p?.['pronouns'];
    return face({
      id: c['id'],
      name: c['name'],
      title: p?.['title'] ?? '',
      signature: p?.['signature'] ?? '',
      avatarSquare: avatarUrl(p?.['avatar_square'] ?? null),
      avatarPortrait: avatarUrl(p?.['avatar_portrait'] ?? null),
      squareFrame: toFrame(p?.['square_frame']),
      portraitFrame: toFrame(p?.['portrait_frame']),
      portraitTallness: typeof p?.['portrait_tallness'] === 'number' ? p['portrait_tallness'] : null,
      outfit: toPieces(p?.['outfit']),
      trophies: rowsOf(p?.['trophies']).map(toShownTrophy),
      pipStyle: p?.['pip_style'] ?? 'default',
      pronouns: isObject(set) ? pronounsOrDefault(set) : ENGINE_DEFAULT_PRONOUNS,
      ...(p !== undefined && !isObject(set) ? { pronounsUnread: true as const } : {}),
      joined: c['joined'] ?? '',
      ...(typeof c['warn_points'] === 'number' && c['warn_points'] > 0 ? { warnPoints: c['warn_points'] } : {}),
      ...(typeof c['banned_until'] === 'string' && Date.parse(c['banned_until']) > Date.now() ? { bannedUntil: c['banned_until'] } : {}),
      ...(typeof c['locked_until'] === 'string' && Date.parse(c['locked_until']) > Date.now() ? { lockedUntil: c['locked_until'] } : {}),
      ...(typeof c['staff'] === 'string' ? { staff: c['staff'], ...(toOffice(c['office']) ? { office: toOffice(c['office'])! } : {}) } : {}),
      group: typeof c['group'] === 'string' ? c['group'] : '',
    });
  };

  /** A character a document carries with its profile nested (`profile` null where it has none). */
  const faceOf = (c: Row): Character => toCharacter(c, isObject(c['profile']) ? c['profile'] : undefined);

  async function characters(ids: readonly Id[]): Promise<readonly Character[]> {
    if (ids.length === 0) return [];
    /* Three reads in parallel, each a lookup by character: its name, its profile and the pieces it wears (gear_worn, public by character). The shelf of trophies has no
       table to read (trophy_shelf is the server's): a face read here carries none, and a screen document carries it nested with the profile. */
    const [cs, ps, worn] = await Promise.all([
      byChunks(ids, (part) => list(() => client.from('characters_public').select('id,name,joined,staff,office,group').in('id', part))),
      byChunks(ids, (part) => list(() => client.from('character_profiles').select('character,title,signature,avatar_square,avatar_portrait,square_frame,portrait_frame,portrait_tallness,pip_style,pronouns').in('character', part))),
      /* Paged and ordered, since a chunk of masks can wear more than the row cap holds: a page cut short would drop pieces silently. */
      byChunks(ids, (part) => every((start, end) => client.from('gear_worn').select('character,layer,gear,x,y,w,turn,view').in('character', part).order('character', { ascending: true }).order('layer', { ascending: true }).range(start, end))),
    ]);
    const outfits = new Map<string, Row[]>();
    for (const w of worn) outfits.set(w['character'] as string, [...(outfits.get(w['character'] as string) ?? []), w]);
    const profile = new Map(ps.map((p) => [p['character'] as string, { ...p, outfit: outfits.get(p['character'] as string) ?? [] }]));
    const byId = new Map(cs.map((c) => [c['id'] as string, c]));
    return ids.flatMap((id) => {
      const c = byId.get(id);
      return c ? [toCharacter(c, profile.get(id))] : [];
    });
  }

  /** A profile an answer carries, with the name looked up (the answer holds none). */
  async function profileCharacter(p: Row): Promise<Character> {
    let found: Row | undefined;
    try {
      found = (await list(() => client.from('characters_public').select('id,name,joined,staff,office,group').eq('id', p['character']).limit(1)))[0];
    } catch {
      found = undefined;
    }
    return toCharacter({ id: p['character'], name: found?.['name'] ?? '', joined: found?.['joined'] ?? '', staff: found?.['staff'], office: found?.['office'], group: found?.['group'] }, p);
  }

  /* -------------------------------------------------------------------- live ---- */

  interface Topic {
    readonly channel: ReturnType<SupabaseClient['channel']>;
    readonly listeners: Set<(event: string, payload: Row) => void>;
    /** Each listener's own "the channel is joined" callback, for the ones that asked (a screen that reads what it missed before the join). */
    readonly joiners: Map<(event: string, payload: Row) => void, () => void>;
    /** The channel last reported SUBSCRIBED and has not reported anything else since: events are heard from now. */
    joined: boolean;
    closed: boolean;
  }
  const topics = new Map<string, Topic>();

  /**
   * `joined` is called when the channel is joined (Realtime's SUBSCRIBED) and again each time it rejoins after a drop; an event that
   * landed while the channel was not joined is never replayed, so a listener that must not miss one reads again on it. A listener
   * added to a topic that is already joined is told in a microtask, if it is still listening then.
   */
  function join(name: string, events: readonly string[], listener: (event: string, payload: Row) => void, joined?: () => void): () => void {
    let topic = topics.get(name);
    if (!topic) {
      const channel = client.channel(name, { config: { private: true } });
      const made: Topic = { channel, listeners: new Set(), joiners: new Map(), joined: false, closed: false };
      for (const event of events) {
        channel.on('broadcast', { event }, (m: { payload?: unknown }) => {
          const payload = (m.payload ?? {}) as Row;
          for (const l of [...made.listeners]) l(event, payload);
        });
      }
      topics.set(name, made);
      topic = made;
      void (async () => {
        let token: string | undefined;
        try {
          token = (await client.auth.getSession()).data.session?.access_token;
          await client.realtime.setAuth(token);
        } catch {
          /* subscribed anyway: the server refuses a channel it does not authorize */
        }
        if (made.closed) return;
        channel.subscribe((status: string) => {
          made.joined = status === 'SUBSCRIBED';
          if (made.joined) for (const told of [...made.joiners.values()]) told();
        });
      })();
    }
    const mine = topic;
    mine.listeners.add(listener);
    if (joined) {
      mine.joiners.set(listener, joined);
      if (mine.joined) queueMicrotask(() => { if (mine.joined && mine.joiners.get(listener) === joined) joined(); });
    }
    return () => {
      mine.joiners.delete(listener);
      if (!mine.listeners.delete(listener) || mine.listeners.size > 0) return;
      mine.closed = true;
      topics.delete(name);
      void client.removeChannel(mine.channel);
    };
  }

  /* --------------------------------------------------------------- estimate ---- */

  /* The estimate is the signed-in player's own, so its cache belongs to one user: when the session's user
     changes the answer and any ask in flight are dropped, and an answer that lands after a change is
     returned to the one who asked and never kept. */
  let lastEstimate: { answer: Estimate; until: number } | null = null;
  let estimateInFlight: Promise<Estimate> | null = null;
  let estimateOwner: string | null | undefined;
  /** Notes the session's user; true when it is not the one the estimate cache belongs to. */
  function ownerChanged(id: string | null): boolean {
    if (id === estimateOwner) return false;
    estimateOwner = id;
    lastEstimate = null;
    estimateInFlight = null;
    return true;
  }

  /* -------------------------------------------------------------------- the api ---- */

  const idOk = (id: string) => UUID.test(id);
  const endsByTarget = async (ids: readonly string[]): Promise<Row[]> => {
    const rows = await byChunks(ids, (part) => list(() => client.from('acts_public').select('*').in('kind', ['card_end', 'open_gift']).in('target_act_id', part).order('created_at', { ascending: true }).limit(ID_CHUNK)));
    return merged(rows, 'created_at', 'id');
  };
  /** A write of an action outside ONCE: posted once. One in ONCE goes by `press`. */
  const act = async <T,>(body: Row, map: (r: Row) => T | Promise<T>): Promise<Answer<T>> => {
    const a = await edge('act', body, LOST);
    return a.ok ? { ok: true, value: await map(a.value) } : a;
  };
  /**
   * A trade move whose answer cannot be read: the move has landed (the server answered), so the caller is told it may have gone through, as for a lost answer, and reads its hand again, never an exception
   * that leaves the hand as it was.
   */
  const tradeMove = async <T,>(run: () => Promise<Answer<T>>): Promise<Answer<T>> => {
    try { return await run(); } catch (e) { if (e instanceof ReadFailure) return { ok: false, error: LOST, uncertain: true }; throw e; }
  };
  const withThread = (r: Row) => {
    const a = toAct(r['act']);
    return { thread: toNewThread(r['thread'], a), act: a };
  };

  /*
   * What each card set face down waits for (`my_face_down.catches`, `.phrase`, `.passage`, `.who` and `.who_except`, the setter's own row, 0142 and 0144), by set: the ledger row of a set carries `springs` and
   * names neither. Only the ledger rows of a set are asked for; a read that fails leaves the log's line to say "the card it names", never an unread page.
   */
  const readBacks = async (cards: readonly Row[]): Promise<ReadonlyMap<string, Row>> => {
    const sets = cards.filter((r) => typeof r['springs'] === 'boolean' && typeof r['act'] === 'string').map((r) => r['act'] as string);
    if (sets.length === 0) return new Map();
    try {
      return new Map((await byChunks(sets, (part) => list(() => client.from('my_face_down').select('play,catches,phrase,passage,who,who_except').in('play', part)))).map((r) => [r['play'] as string, r]));
    } catch { return new Map(); }
  };

  /*
   * What the caller's own boxes among a page's card rows hold (`my_gives`, 0463: the giver's own gift_box rows, none of anyone else's), by the boxes' Acts the rows name: the older pages' counterpart of `log_page`'s `gives`.
   * One read for the page's boxes, in chunks of ids. A read that fails leaves the lines to say what they did before the field, never an unread page.
   */
  const readGives = async (cards: readonly { readonly act: string | null }[]): Promise<LogGive[]> => {
    const boxes = [...new Set(cards.flatMap((c) => (c.act === null ? [] : [c.act])))];
    if (boxes.length === 0) return [];
    try {
      return (await byChunks(boxes, (part) => list(() => client.from('my_gives').select('box,how,card,gear').in('box', part)))).map((r): LogGive => ({ box: r['box'], how: r['how'] === 'give' ? 'give' : 'spring', card: str(r['card']), gear: str(r['gear']) }));
    } catch { return []; }
  };

  /** The bans and bars in force on a character the caller plays now, with their apologies and whether each was appealed (0555); empty for any other. */
  const punishmentsNow = async (character: Id): Promise<Row> => {
    const d = (await read(() => client.rpc('punishments_now', { in_character: character }))).data;
    return isObject(d) ? d : {};
  };

  /* The views `log` is read from, one range of them. */
  const readLogViews = async (range: LogRange): Promise<LogRead> => {
    /*
     * One view's rows: a page long at or before the cursor, newest first by `column` then `page`'s order; or every row at one
     * instant, a page of rows at a time, in `whole`'s order, which holds still from one page of rows to the next. Typed
     * loosely, since supabase-js's builder types are too deep to pass through a generic.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    type Q = any;
    /* Each view is named where it is read, so the reads guard (tools/check-web-reads.mjs) reads which view each is. */
    const rows = (from: () => Q, column: string, page: (q: Q) => Q, whole: readonly string[]): Promise<Row[]> => {
      if (!('at' in range)) return list(() => page((range.before ? from().lte(column, range.before) : from()).order(column, { ascending: false })).limit(range.limit));
      return every((start, end) => whole.reduce((q: Q, c) => q.order(c, { ascending: true }), from().eq(column, range.at)).range(start, end));
    };
    const [ledgerRows, walletRows, cardRows, packRows, playRows, writeRows, drawRows, wallRows, saveRows, endRows, caughtRows, endedRows, infractionRows, banRows, duelRows, fallRows, groupMoveRows, reportRows, appealRows, cosmeticRows, letterRows, poundViewRows] = await Promise.all([
      rows(() => client.from('my_ledger').select('settlement,starts_at,ends_at,character,reason,amount,shares_kept,params,multiplier'), 'ends_at',
        (q) => q.order('character', { ascending: true }).order('reason', { ascending: true }), ['settlement', 'character', 'reason']),
      rows(() => client.from('my_wallet_events').select('settlement,kind,change,overflow,floored,balance_after,ref,at'), 'at', (q) => q, ['settlement', 'kind', 'ref', 'change', 'overflow', 'floored', 'balance_after']),
      rows(() => client.from('my_card_ledger').select('card,kind,act,price,at,springs,pack,repriced,pack_kind,pack_source'), 'at', (q) => q, ['card', 'kind', 'act', 'price', 'pack']),
      /* The packs the player bought (0139): kind, price, the Boss's markup and the cards in pull order; the pulled rows above name each by `pack`. */
      rows(() => client.from('my_packs').select('id,pack,price,repriced,contents,bought_at,opened_at,source'), 'bought_at', (q) => q, ['id']),
      rows(() => client.from('my_posts_played_on').select('play,post,at,reach,target_name,target_character'), 'at', (q) => q, ['play']),
      /* The texts and failures of cards that write on the posts the player's characters wrote (0149): the rows are the author's alone, and public facts. */
      rows(() => client.from('my_posts_written_on').select('play,post,version,failed,opening,over,at'), 'at', (q) => q.order('play', { ascending: true }).order('version', { ascending: true }), ['play', 'version']),
      /* What was drawn and washed on a surface (0317): the player's own draws and the washes that cut them, and what was drawn on and washed off the walls of their own posts; each reads the caller's own characters. */
      rows(() => client.from('my_draws').select('act,kind,play,post,character,mine,at,cells'), 'at', (q) => q.order('act', { ascending: true }).order('mine', { ascending: true }), ['act', 'mine']),
      rows(() => client.from('my_walls_drawn_on').select('act,kind,play,post,character,mine,at,cells'), 'at', (q) => q.order('act', { ascending: true }).order('mine', { ascending: true }), ['act', 'mine']),
      /* The effects saved on the player's posts (0519): each the player's while they held the post's character when it was saved. */
      rows(() => client.from('my_effects_saved').select('play,post,saved_at'), 'saved_at', (q) => q, ['play']),
      /* The player's own cards set face down, by when each sprang or ended (0054); one still live has no end yet. */
      rows(() => client.from('my_face_down').select('play,card,post,spring,ended_at,ended_by').not('ended_at', 'is', null), 'ended_at', (q) => q, ['play']),
      rows(() => client.from('my_caught').select('play,card,post,trap,spring,price,at'), 'at', (q) => q, ['play']),
      /* The card plays an admin ended that the player cast or that landed on theirs (0092); a third party's reversal is in no one's view but its own. */
      rows(() => client.from('my_cards_ended').select('card_end,play,card,at,side,reach,target_name,post_author_name,caster_name,character'), 'at', (q) => q, ['card_end']),
      /* The Mod Bots' lines (0111): the warn points, bans, reports and appeals of the player's own characters; each view answers from the caller's own rows alone. */
      rows(() => client.from('my_infractions').select('infraction,character,at,band,points,rule_number,rule,mod_name,post,post_seq,thread,expires_at,relief,emptied_at,card_relief,fall_play'), 'at', (q) => q, ['infraction']),
      rows(() => client.from('my_bans').select('ban,character,at,days,until,infraction,rule,thread,ruling,own_until,lifted_at,lifted_card,play,card,against,against_name,own_amount,against_amount'), 'at', (q) => q, ['ban']),
      /* The decided duels of the player's characters (0513): one row a side, by the settlement that decided it. */
      rows(() => client.from('my_duels').select('settlement,starts_at,ends_at,play,card,character,against,against_name,amount,against_amount,ban,ban_until,against_ban_until'), 'ends_at',
        (q) => q.order('settlement', { ascending: true }).order('character', { ascending: true }).order('play', { ascending: true }), ['settlement', 'character', 'play']),
      /* The filings that landed on a character that took the fall for a post of the player's (0361): the author's own rows, and the taker's public name. */
      rows(() => client.from('my_falls_taken').select('infraction,character,at,post,post_seq,thread,rule,points,mod_name,taker_name'), 'at', (q) => q, ['infraction']),
      /* The staff moves of the player's characters into groups (0134): each with how it ended and the appeal's ruling on it. */
      rows(() => client.from('my_group_moves').select('move,character,at,thread,seq,group,board,board_name,expires_at,landed_until,check_at,demand,office,ended_why,ended_by,ended_at,ruling,ruled_at,ruled_until,ruled_office'), 'at', (q) => q, ['move']),
      rows(() => client.from('my_reports').select('report,character,at,post,post_seq,thread,verdict,verdict_at,mod_name,refund,verdict_act,visit_opened'), 'at', (q) => q, ['report']),
      rows(() => client.from('my_appeals').select('appeal,character,at,punishment,punishment_kind,post_seq,thread,verdict,ruled_at,points_delta,hearer_name,refund,ruling_act'), 'at', (q) => q, ['appeal']),
      /* What happened to the player's characters beside Aura (0213): a find, an admin's gear, a trophy given or taken back, a belt lost; the caller's own rows alone. */
      rows(() => client.from('my_cosmetic_log').select('kind,id,at,character,outcome,item,text,copies,trophy,name,by,by_name,season,place,line,to_name'), 'at', (q) => q, ['kind', 'id']),
      /* The caller's letters to the Pound and what became of the characters they gave up (0555), in log_page's order; a letter's words are never asked for. */
      rows(() => client.from('my_letters').select('letter,character,name,class,price,at,closes_at,ruled_at,outcome,refunded'), 'at', (q) => q.order('letter', { ascending: true }), ['letter']),
      rows(() => client.from('my_pound').select('act,kind,character,name,at,why'), 'at',
        (q) => q.order('act', { ascending: true }).order('kind', { ascending: true }).order('character', { ascending: true }), ['act', 'kind', 'character']),
    ]);
    const pound = { letters: letterRows, pound: poundViewRows };
    const ids = [...new Set(ledgerRows.map((r) => num(r['settlement'])))];
    /* Paged within each chunk of settlements, then merged in the read's own order. A settlement's rows all come from
       one chunk, already in the server's order (its collation for the text keys), so the merge is a stable sort
       by settlement alone, newest first, which keeps that order inside each settlement. The log files each share
       under its line (engine/ui/data/log-page.ts), so no screen sees the order across settlements; the sort keeps
       the read's promise of each source newest first, as one query answered it. */
    const shareRows = ids.length === 0 ? [] : await byChunks(ids, (part) => every((start, end) => client.from('my_ledger_shares').select('settlement,character,reason,card,act,quadrant,amount').in('settlement', part)
      .order('settlement', { ascending: false }).order('character', { ascending: true }).order('reason', { ascending: true }).order('card', { ascending: true }).order('act', { ascending: true }).order('quadrant', { ascending: true })
      .range(start, end)));
    /* The Acts crowd pay was paid for, for the settlements the wallet rows read name (0384): the caller's own rows, and each settlement's window (public), which a settlement with no ledger row of the player's gives nowhere else. */
    const crowdIds = [...new Set(walletRows.filter((r) => r['kind'] === 'crowd' && typeof r['settlement'] === 'number').map((r) => num(r['settlement'])))];
    const crowdPaid = crowdIds.length === 0 ? [] : await byChunks(crowdIds, (part) => every((start, end) => client.from('my_crowd_paid').select('settlement,act,most').in('settlement', part)
      .order('settlement', { ascending: false }).order('act', { ascending: true }).range(start, end)));
    const windows = crowdIds.length === 0 ? [] : await byChunks(crowdIds, (part) => every((start, end) => client.from('settlements').select('id,starts_at,ends_at').in('id', part).order('id', { ascending: true }).range(start, end)));
    const crowdRows = crowdPaid.flatMap((r) => { const w = windows.find((x) => num(x['id']) === num(r['settlement'])); return w ? [{ settlement: r['settlement'], act: r['act'], most: r['most'], starts_at: w['starts_at'], ends_at: w['ends_at'] }] : []; });
    return toLogRead({ crowd: crowdRows, ledger: ledgerRows, wallet: walletRows, cards: cardRows, packs: packRows, playsOnMine: playRows, writes: writeRows, draws: drawRows, wallsDrawn: wallRows, saves: saveRows, setEnds: endRows, caught: caughtRows, ended: endedRows, infractions: infractionRows, bans: banRows, duels: duelRows, falls: fallRows, groupMoves: groupMoveRows, reports: reportRows, appeals: appealRows, cosmetics: cosmeticRows, ...pound }, shareRows, await readBacks(cardRows));
  };

  /*
   * A row of the table below: what the action answers with, from the `act` function's answer (the one map its method and `settle` both read), and what a press of it
   * is about, from the body posted. A newer press about the same thing stops the copies of an older one; null where nothing does. `also` is another thing whose newer
   * press stops them.
   */
  type Thing = (b: Row) => readonly unknown[];
  const pressRow = <V,>(value: (r: Row) => V, thing: Thing | null, also: Thing | null = null) => ({ value, thing, also });
  const closing = (b: Row) => ['close', b['poll']];
  const turning = (b: Row) => ['turn', b['character']];
  const leaving = (b: Row) => ['leave', b['character']];
  const buying = (b: Row) => ['buy', b['slot']];
  /* A post's play carries no `reach` (`beyond`). */
  const playing = (b: Row) => ['card', b['reach'] ?? 'post', b['target']];
  /* The actions of ONCE (engine/rules/actions.ts), each with a row: supabase.test.tsx holds it. */
  const PRESSES = {
    startThread: pressRow((r: Row) => ({ thread: toNewThread(r['thread'], toAct(r['act'])), act: toAct(r['act']) }), (b) => ['startThread', b['board'], b['character']]),
    post: pressRow(toAct, (b) => ['post', b['thread'], b['character']]),
    edit: pressRow(toAct, (b) => ['edit', b['post']]),
    spin: pressRow(withThread, (b) => ['spin', b['origin'], b['character']]),
    apologize: pressRow(withThread, (b) => ['apologize', b['move'], b['character']]),
    react: pressRow((r: Row) => ({ act: r['act'] as Id, tally: isObject(r['tally']) ? r['tally'] as Tally : null }), (b) => ['react', b['act'], b['character'], b['kind']]),
    /* A ballot or a close answers the Act's projection (a secret poll's names no one) and the poll's counts, the shape the `poll` event carries (0395 cast_ballot). */
    castBallot: pressRow(toPollWritten, (b) => ['ballot', b['poll'], b['character']], closing),
    closePoll: pressRow(toPollWritten, closing),
    closePollAsAdmin: pressRow(toPollWritten, closing),
    turn: pressRow(toTurnAsked, turning),
    announceTurn: pressRow(toTurnAsked, turning),
    withdrawTurn: pressRow((_r: Row) => ({ withdrawn: true as const }), turning),
    unmask: pressRow(toAct, (b) => ['unmask', b['character']]),
    buyCard: pressRow((r: Row): Bought => ({ card: r['card'], balance: num(r['balance']), held: num(r['held']) }), buying),
    buyPack: pressRow((r: Row): Opened => ({ pack: r['pack'], contents: Array.isArray(r['contents']) ? r['contents'].filter((c): c is string => typeof c === 'string') : [], balance: num(r['balance']) }), buying),
    /* A gift: the Edge Function's answer is the gift's projection and the giver's own balance after. */
    donate: pressRow((r: Row): Donated => ({ act: toAct(r['gift'] as Row), balance: num(r['balance']) }), (b) => ['donate', b['drive'], b['character']]),
    postOffer: pressRow((r: Row): OfferPosted => { if (typeof r['offer'] !== 'string' || typeof r['ends_at'] !== 'string') throw new ReadFailure('server'); return { offer: r['offer'], endsAt: r['ends_at'] }; }, () => ['postOffer']),
    takeOffer: pressRow((r: Row): OfferTaken => ({ offer: tradeId(r['offer']), got: toGiveLines(r['got']), gave: toTakenPicks(r['gave']) }), (b) => ['takeOffer', b['offer']]),
    withdrawOffer: pressRow((r: Row): OfferWithdrawn => ({ offer: tradeId(r['offer']), returned: toGiveLines(r['returned']) }), (b) => ['withdrawOffer', b['offer']]),
    /* The answer of a play that carried a reply names it too (`under`, as the broadcast does): it is handed to the thread's listeners here, as the broadcast would, so the caster's own screen nests it
       even where the broadcast is slow or lost; a screen that hears both ignores the second. */
    playCard: pressRow((row: Row) => {
      const { under, ...card } = row;
      if (isObject(under) && typeof card['thread'] === 'string') for (const l of [...(topics.get(`thread:${card['thread']}`)?.listeners ?? [])]) l('under', under);
      return toAct(card);
    }, playing),
    useCard: pressRow(toAct, playing),
    setCard: pressRow(toAct, playing),
    takeBack: pressRow(toAct, (b) => ['takeBack', b['set']]),
    /* The act function answers `thread` only when it was just made, so the thread is read from the give-up's Act. */
    giveUp: pressRow((r: Row) => ({ thread: r['act']['thread'] as Id }), leaving),
    reclaim: pressRow((r: Row) => ({ waits: r['waits'] === true }), leaving),
    writeLetter: pressRow((r: Row) => ({ closesAt: r['closes_at'] as string, balance: num(r['balance']) }), (b) => ['writeLetter', b['character']]),
    /* A draw and a wash are written by the act function's `draw` and `wash` (draw_on_surface, wash_surface, 0154); the answer is the Act with the cells covered and the live ids. */
    /* A drawing is sent from a form that waits for its answer, so a second one while the first is out is most likely the same one again; washes come in quick succession, and each must land. */
    draw: pressRow(toSurfaceWritten, (b) => ['draw', b['play'], b['character']]),
    wash: pressRow(toSurfaceWritten, null),
    createCharacter: pressRow((r: Row): CreatedCharacter => ({ id: r['id'], name: r['name'], class: r['class'] }), () => ['createCharacter']),
    reverseCard: pressRow((r: Row) => ({ act: r['id'] as Id, play: r['play'] as Id }), (b) => ['reverseCard', b['play']]),
    openGift: pressRow((r: Row) => ({ box: String(r['box']), did: r['did'] === 'landed' ? 'landed' as const : r['did'] === 'given' ? 'given' as const : 'returned' as const, gift: isObject(r['gift']) ? toAct(r['gift']) : null, why: typeof r['why'] === 'string' ? r['why'] : null, inside: insideOf(r['open']) }), (b) => ['openGift', b['box']]),
  };
  type PressAction = keyof typeof PRESSES;
  type Answered<K extends PressAction> = ReturnType<(typeof PRESSES)[K]['value']>;
  /** The presses under way: the things whose newer press stops each one's copies, and whether one has. */
  const pending = new Set<{ readonly stoppedBy: readonly string[]; stopped: boolean }>();
  /** A press of an action in ONCE, answered by its row. */
  const press = async <K extends PressAction>(action: K, fields: Row, atClose: AtClose = {}): Promise<Answer<Answered<K>>> => {
    const body = { action, ...fields };
    const { value, thing, also } = PRESSES[action];
    const key = thing === null ? null : JSON.stringify(thing(body));
    /* Counted from the moment it is made: before the press is found to be offline, or anything is awaited. */
    if (key !== null) for (const older of pending) if (older.stoppedBy.includes(key)) older.stopped = true;
    const mine = { stoppedBy: [...(key === null ? [] : [key]), ...(also === null ? [] : [JSON.stringify(also(body))])], stopped: false };
    pending.add(mine);
    try {
      const a = await pressOnce(action, body, atClose, () => mine.stopped);
      return a.ok ? { ok: true, value: (value as (r: Row) => Answered<K>)(a.value) } : a;
    } finally {
      pending.delete(mine);
    }
  };

  const api: KayfaApi = {
    now: () => Date.now(),
    onPress(listener) {
      pressListeners.add(listener);
      return () => { pressListeners.delete(listener); };
    },
    session: currentSession,
    onSession(listener) {
      sessionListeners.add(listener);
      let heardFor: string | null | undefined;
      const { data } = client.auth.onAuthStateChange((_event, s) => {
        const id = s?.user?.id ?? null;
        ownerChanged(id);
        // A token refresh or a repeat sign-in of the same user changes nothing a screen shows.
        if (id === heardFor) return;
        heardFor = id;
        // Not awaited inside the callback: Auth holds its lock while it runs.
        setTimeout(() => {
          void (s ? currentSession() : Promise.resolve<Session>(signedOutSession()))
            .catch((): Session => ({ signedIn: !!s, account: null, bar: null, conductAccepted: true }))
            .then(listener);
        }, 0);
      });
      return () => { sessionListeners.delete(listener); data.subscription.unsubscribe(); };
    },
    async acceptConduct(version) {
      const a = await rpcWrite(() => client.rpc('accept_conduct', { version }));
      /* A reload already in flight may have read before this accept landed: wait for it, then read afresh. */
      if (a.ok) { await reloading; await reloadSession(); }
      return a.ok ? { ok: true, value: {} } : a;
    },
    async requestCode(email, invite, next, conduct, door) {
      const a = await edge('account', { action: 'requestCode', email, invite, next, ...(typeof conduct === 'number' ? { conduct } : {}), ...(door ? { shownFor: door.shownFor, website: door.website } : {}) }, NOT_DONE);
      return a.ok ? { ok: true, value: { message: String(a.value['message'] ?? ''), ...(str(a.value['invite']) ? { invite: a.value['invite'] } : {}) } } : a;
    },
    verifyCode: async (email, code) => signedIn(await edge('account', { action: 'verifyCode', email, code }, NOT_DONE)),
    verifyLink: async (tokenHash) => signedIn(await edge('account', { action: 'verifyLink', tokenHash }, NOT_DONE)),
    async openAccount(invite) {
      const a = await act({ action: 'openAccount', invite }, (r) => ({ opened: r['opened'] === true }));
      /* Auth's user is unchanged, so onAuthStateChange says nothing: the session is read again, after any reload already out, as acceptConduct does. */
      if (a.ok && a.value.opened) { await reloading; await reloadSession(); }
      return a;
    },
    async signOut() {
      lastEstimate = null;
      /* This device's session alone ('local'): the library's default ends every one the player has. It answers with an error and does not throw. */
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) {
        /* It takes the session off the device for some errors (a 500 from the server) and not others (a refresh with no answer), so the device is
         * asked. A null session with an error is not signed out: an expired token that could not be refreshed reads so while it is still stored.
         * Thrown before the bar is touched: a player who stays signed in keeps it. */
        const held = await client.auth.getSession();
        if (held.data.session || held.error) throw error;
      }
      if (bannedByRefresh) { bannedByRefresh = false; await reloadSession(); }
    },
    /* Reads the client's own session for its address, which is not signing in, up or a reset, so it is outside Task 11's rule that those go through the account function; no table is read. */
    async signInAddress() {
      return (await client.auth.getSession()).data.session?.user.email ?? null;
    },
    async isAdmin() {
      try {
        return (await read(() => client.rpc('is_admin'))).data === true;
      } catch {
        return false;
      }
    },

    settings,

    async boards() {
      const [bs, counted] = await Promise.all([
        list(() => client.from('boards_now').select('id,slug,name,description,is_system,move_act').order('created_at', { ascending: true })),
        list(() => client.from('board_counts').select('board,threads')),
      ]);
      const threadCounts = new Map(counted.map((c) => [c['board'] as string, num(c['threads'])]));
      /* One read of each board's newest thread, by the (board, last_at) index: a handful of boards, a row each. */
      return Promise.all(
        bs.map(async (b): Promise<BoardSummary> => {
          const l = (await list(() => client.from('thread_list').select('*').eq('board', b['id']).order('last_at', { ascending: false }).limit(1)))[0];
          return { ...toBoard(b), threadCount: threadCounts.get(b['id']) ?? 0, lastAt: l?.['last_at'] ?? null, lastCharacter: l?.['last_character'] ?? null, lastThread: l?.['id'] ?? null, lastTitle: l?.['title'] ?? null };
        }),
      );
    },
    async board(slugOrId) {
      const rows = await list(() => client.from('boards_now').select('id,slug,name,description,is_system,move_act').eq(idOk(slugOrId) ? 'id' : 'slug', slugOrId).limit(1));
      return rows[0] ? toBoard(rows[0]) : null;
    },
    async boardNames() {
      const [now, own] = await Promise.all([list(() => client.from('boards_now').select('id,slug,name')), list(() => client.from('boards').select('id,name'))]);
      const was = new Map(own.map((b) => [b['id'] as string, String(b['name'])]));
      return now.map((b): BoardName => ({ id: b['id'], slug: b['slug'], name: b['name'], was: was.get(b['id']) ?? b['name'] }));
    },
    async moveThreadNames(items) {
      const wanted = items.filter((i) => idOk(i.thread)).slice(0, 50);
      if (wanted.length === 0) return {};
      const d = (await read(() => client.rpc('move_thread_names', { items: wanted.map((i) => ({ thread: i.thread, act: i.act })) }))).data;
      return Object.fromEntries(rowsOf(d).map((r) => [r['key'] as Id, { title: str(r['title']) ?? '', left: typeof r['left'] === 'string' ? r['left'] : null }]));
    },
    async moveSlots(items) {
      const wanted = items.filter((i) => idOk(i.act ?? i.slot)).slice(0, 50);
      if (wanted.length === 0) return {};
      /* The server answers a slot by itself only for an item with no `act` key at all, so a waiting move sends none. */
      const d = (await read(() => client.rpc('move_slots', { items: wanted.map((i) => (i.act === null ? { slot: i.slot } : { act: i.act })) }))).data;
      const price = (v: unknown) => (typeof v === 'number' ? v : null);
      return Object.fromEntries(rowsOf(d).map((r) => [r['key'] as Id, { card: str(r['card']), pack: str(r['pack']), was: price(r['was']), price: price(r['price']) }]));
    },
    async moveNotice(id) {
      if (!idOk(id)) return null;
      const a = (await list(() => client.from('acts_public').select('*').eq('id', id).eq('kind', 'move').limit(1)))[0];
      if (!a) return null;
      const [counts, progress] = await Promise.all([
        list(() => client.from('reaction_tallies').select('kind,count').eq('act', id)),
        read(() => client.rpc('move_progress', { move_act: id })).then((r) => r.data, () => null),
      ]);
      const tally: Record<string, number> = {};
      for (const r of counts) tally[r['kind']] = num(r['count']);
      return buildMoveNotice(toAct(a), tally, progress);
    },
    async quoteCheck(body) {
      const r = await read(() => client.rpc('quote_check', { body }));
      return Array.isArray(r.data) ? r.data.filter((x): x is string => typeof x === 'string') : [];
    },
    async barState(character, move): Promise<BarState> {
      if (!idOk(character)) return { apologies: [], appealed: false };
      /* The caller's own apologies (0133): only for those whose judgment failed, which punishments_now leaves to their writer. */
      const own = async () => (await list(() => client.rpc('my_apologies', { in_character: character }))).filter((r) => r['move_act'] === move).map((r) => toApology(move, r, 'created_at'));
      const [now, mine] = await Promise.all([punishmentsNow(character), own()]);
      const bar = rowsOf(now['bars']).find((b) => b['move'] === move);
      const made = rowsOf(bar?.['apologies']).map((r) => toApology(move, r, 'at'));
      return { appealed: bar?.['appealed'] === true, apologies: [...made, ...mine.filter((a) => a.state === 'returned')].sort((a, b) => byCodePoint(b.at, a.at)) };
    },
    async movesLog(staff, before): Promise<MovesLog> {
      /* Newest first by (at, id), a page and one more row to know whether older ones remain; the keyset is the last row's, so a page turn reads a page. */
      let q = client.from('moves_log').select('id,kind,params,demand,expires_at,thread,at,ended_why,ended_by,ended_at,kept_by').eq('staff', staff);
      if (before && idOk(before.act)) q = q.or(`at.lt.${before.at},and(at.eq.${before.at},id.lt.${before.act})`);
      const rows = await list(() => q.order('at', { ascending: false }).order('id', { ascending: false }).limit(MOVES_LOG_PAGE + 1));
      const page = rows.slice(0, MOVES_LOG_PAGE);
      const last = page.at(-1);
      return {
        rows: page.map((r): MoveLogRow => ({
          act: r['id'], kind: String(r['kind'] ?? ''), params: params(r['params']), demand: toDemand(r['demand']), expiresAt: orNull(r['expires_at']), at: r['at'], thread: r['thread'],
          end: r['ended_why'] === 'met' || r['ended_why'] === 'expired' || r['ended_why'] === 'reversed' || r['ended_why'] === 'superseded' || r['ended_why'] === 'spent'
            ? { why: r['ended_why'], by: String(r['ended_by'] ?? ''), at: String(r['ended_at'] ?? '') }
            : null,
          keptBy: typeof r['kept_by'] === 'string' ? r['kept_by'] : null,
          ...(r['kind'] === 'visit' || r['kind'] === 'report' || r['kind'] === 'appeal' || r['kind'] === 'request' ? { outcome: typeof r['ended_why'] === 'string' ? r['ended_why'] : null } : {}),
        })),
        older: rows.length > MOVES_LOG_PAGE && last ? { at: last['at'], act: last['id'] } : null,
      };
    },
    async staffProfile(staff): Promise<StaffProfile | null> {
      const r = (await list(() => client.from('staff_profile_now').select('staff,at,interests,favorites,mood,signature').eq('staff', staff).limit(1)))[0];
      if (!r) return null;
      const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
      return { staff: r['staff'], at: r['at'], interests: texts(r['interests']), favorites: texts(r['favorites']), mood: String(r['mood'] ?? ''), signature: String(r['signature'] ?? '') };
    },
    async staffCrowd(staff): Promise<readonly CrowdDay[]> {
      /* The rows arrive newest first from the read (0479); the screen's `days[0]` is the latest day. */
      const v = (await read(() => client.rpc('staff_days_crowd', { of_staff: staff }))).data;
      return (Array.isArray(v) ? (v as Row[]) : []).flatMap((r): CrowdDay[] => {
        const outcome = r['outcome'];
        const stance = r['stance'];
        if (outcome !== 'written' && outcome !== 'quiet' && outcome !== 'failed') return [];
        if (stance !== null && stance !== undefined && stance !== 'listen' && stance !== 'doubleDown' && stance !== 'shrug') return [];
        if (typeof r['slot'] !== 'string' || Number.isNaN(Date.parse(r['slot']))) return [];
        const c = r['counts'] && typeof r['counts'] === 'object' && !Array.isArray(r['counts']) ? (r['counts'] as Row) : {};
        const a = r['about'] && typeof r['about'] === 'object' && !Array.isArray(r['about']) ? (r['about'] as Row) : null;
        const about = a && typeof a['act'] === 'string' && typeof a['thread'] === 'string' && typeof a['seq'] === 'number' ? { act: a['act'], thread: a['thread'], seq: a['seq'] } : null;
        return [{
          slot: new Date(r['slot']).toISOString(),
          counts: { excitedPositive: num(c['excitedPositive']), excitedNegative: num(c['excitedNegative']), calmPositive: num(c['calmPositive']), boredNegative: num(c['boredNegative']) },
          outcome, stance: stance ?? null, about, reason: typeof r['reason'] === 'string' ? r['reason'] : null,
        }];
      });
    },
    async staffCareer(staff): Promise<Career> {
      const v = (await read(() => client.rpc('staff_career', { of_staff: staff }))).data;
      const c = v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};
      const rows = (x: unknown): Row[] => (Array.isArray(x) ? (x as Row[]) : []);
      const until = (x: unknown): string | null => (typeof x === 'string' ? x : null);
      return {
        led: rows(c['led']).map((r) => ({ season: num(r['season']), since: String(r['since'] ?? ''), until: until(r['until']), how: String(r['how'] ?? '') })),
        offices: rows(c['offices']).map((r) => ({ office: String(r['office'] ?? ''), since: String(r['since'] ?? ''), until: until(r['until']), cause: String(r['cause'] ?? '') })),
      };
    },
    async adminQueue(): Promise<AdminQueue> {
      return toAdminQueue((await read(() => client.rpc('admin_queue'))).data);
    },
    async dismissHandoverTodo(handover) {
      const a = await rpcWrite(() => client.rpc('dismiss_handover_todo', { handover }));
      return a.ok ? { ok: true, value: { handover: num(a.value['handover']), season: num(a.value['season']) } } : a;
    },
    /* A page of the Updates (`updates`, 0062): public, the same for every reader, newest first. */
    async updates(before) {
      const r = await read(() => client.rpc('updates', { before: before ?? null, most: UPDATES_PAGE }));
      return (Array.isArray(r.data) ? (r.data as Row[]) : []).map(toUpdate);
    },
    /* The seasons whose results landed (`finished_seasons`, 0099): public, newest first. */
    async finishedSeasons() {
      const r = await read(() => client.rpc('finished_seasons'));
      return rowsOf(r.data).flatMap(toFinished);
    },
    /* A page of a finished season's final table (`results_page`, 0099): 50 rows. */
    async resultsPage(season, page) {
      const r = await read(() => client.rpc('results_page', { in_season: season, page }));
      return rowsOf(r.data).flatMap((t) => toResult(t, avatarUrl));
    },
    /* A character's 0-based index in that table (`result_place`, 0099), or null where the season has no row for it. */
    async resultPlace(season, character) {
      if (!idOk(character)) return null;
      const r = await read(() => client.rpc('result_place', { in_season: season, in_character: character }));
      return typeof r.data === 'number' ? r.data : null;
    },
    /* A page of the season's news (`season_news`, 0063): public, the same for every reader, newest first. */
    async seasonNews(before) {
      const r = await read(() => client.rpc('season_news', { before: before ?? null, most: SEASON_NEWS_PAGE }));
      return (Array.isArray(r.data) ? (r.data as Row[]) : []).map((x) => toSeasonNews(x, avatarUrl));
    },
    /* An admin's update, written as the developer persona; the answer is the update as `updates` reads it. */
    async postUpdate(title, body, changes) {
      const a = await rpcWrite(() => client.rpc('post_update', { title, body, changes: changes.map((c) => ({ label: c.label, text: c.text })) }));
      return a.ok ? { ok: true, value: toUpdate(a.value) } : a;
    },
    /* How players reach the admins (`admin_contact`, 0081): public, one setting, the same for every caller. A row that is not a link is left out. */
    async adminContact() {
      const r = await read(() => client.rpc('admin_contact'));
      return toContact(r.data);
    },
    async setAdminContact(links) {
      const a = await rpcWrite(() => client.rpc('set_admin_contact', { links: links.map((l) => ({ label: l.label, href: l.href })) }));
      return a.ok ? { ok: true, value: toContact(a.value) } : a;
    },
    async holdMove(id) {
      const a = await rpcWrite(() => client.rpc('hold_move', { id }));
      return a.ok ? { ok: true, value: { id: num(a.value['id']), heldAt: String(a.value['heldAt'] ?? ''), heldAlso: numberList(a.value['heldAlso']) } } : a;
    },
    async replaceSuccessor(id, boss) {
      const a = await rpcWrite(() => client.rpc('replace_successor', { id, boss }));
      return a.ok ? { ok: true, value: { id: num(a.value['id']), boss: String(a.value['boss'] ?? '') } } : a;
    },
    async replaceQueuedDescription(id, description) {
      const a = await rpcWrite(() => client.rpc('replace_queued_description', { id, description }));
      return a.ok ? { ok: true, value: { id: num(a.value['id']), description: String(a.value['description'] ?? '') } } : a;
    },
    async describeBoard(board, description) {
      const a = await rpcWrite(() => client.rpc('describe_board', { board, description }));
      return a.ok ? { ok: true, value: { board: String(a.value['board'] ?? board), description: String(a.value['description'] ?? '') } } : a;
    },
    /* The Boss list is the database's roster (`boss_roster_names`, 0082, an admin's read): a waiting persona's name is in no public view. */
    async bosses() {
      return toBosses((await read(() => client.rpc('boss_roster_names'))).data);
    },
    /* The names anyone may read: staff in characters_public, which holds only the debuted. */
    async staffNames() {
      const rowsOf = await list(() => client.from('characters_public').select('id,staff,name').not('staff', 'is', null));
      /* Their pronouns are their profiles': one more read of the same characters, public like the names. */
      /* A failed read of the sets costs the sets, not the names: each then reads as the engine's it/its. */
      const sets = new Map((await byChunks(rowsOf.map((x) => x['id'] as string), (part) => list(() => client.from('character_profiles').select('character,pronouns').in('character', part))).catch(() => [] as Row[])).map((p) => [p['character'], p['pronouns']]));
      return rowsOf.flatMap((x) => (typeof x['staff'] === 'string' ? [{ staff: x['staff'], name: String(x['name'] ?? ''), pronouns: pronounsOrDefault(sets.get(x['id'])) }] : []));
    },
    async reverseMove(act) {
      const a = await rpcWrite(() => client.rpc('reverse_move', { move_act: act }));
      return a.ok ? { ok: true, value: { act: a.value['act'], endedBy: a.value['endedBy'], alsoEnded: Array.isArray(a.value['alsoEnded']) ? a.value['alsoEnded'] : [], heldAlso: numberList(a.value['heldAlso']) } } : a;
    },
    /* An admin's end of a card goes through the act function, which owns the broadcasts (a layer comes off for everyone reading). */
    reverseCard: (play) => press('reverseCard', { play }),
    /* The post's author opens a present (open_gift, 0457), through the act function as every write is: the open Act and the gift's own play, if it landed, are heard on the thread; the answer names which. */
    openGift: (box) => press('openGift', { box }),
    async threads(board, page) {
      /* The page is the list's rows; the total is the board's counter (a trigger keeps it), so a page turn counts nothing. */
      const total = async () => num((await list(() => client.from('board_counts').select('threads').eq('board', board).limit(1)))[0]?.['threads']);
      if (page.limit <= 0) return { threads: [], total: await total() };
      const [rows, all] = await Promise.all([
        list(() => client.from('thread_list').select('*').eq('board', board).order('last_at', { ascending: false }).range(page.offset, page.offset + page.limit - 1)),
        total(),
      ]);
      return { threads: rows.map(toThread), total: all };
    },
    async thread(id) {
      /* thread_open: every thread by its id, the reveal and Turns threads (which thread_list leaves out of a board's list) included. */
      const r = await list(() => client.from('thread_open').select('*').eq('id', id).limit(1));
      return r[0] ? toThread(r[0]) : null;
    },
    async acts(thread, fromSeq, toSeq) {
      const rows = await list(() => client.from('acts_public').select('*').eq('thread', thread).gte('seq', fromSeq).lte('seq', toSeq).not('kind', 'in', '(edit,card,donation)').order('seq', { ascending: true }));
      return rows.map(toAct);
    },
    async act(id) {
      const r = await list(() => client.from('acts_public').select('*').eq('id', id).limit(1));
      return r[0] ? toAct(r[0]) : null;
    },
    async actsById(ids) {
      const wanted = [...new Set(ids)].filter(idOk);
      if (wanted.length === 0) return [];
      return (await byChunks(wanted, (part) => list(() => client.from('acts_public').select('*').in('id', part)))).map(toAct);
    },
    /* The ids first (cutting_acts, 0405, which reads acts by its partial index acts_cut_play: a filter on acts_public's payload cannot reach it),
       then those Acts as anyone reads them. */
    async actsCutting(plays) {
      const wanted = [...new Set(plays)].filter(idOk);
      if (wanted.length === 0) return [];
      const ids = await byChunks(wanted, async (part) => {
        const r = await read(() => client.rpc('cutting_acts', { plays: part }));
        return (Array.isArray(r.data) ? (r.data as unknown[]) : []).filter((id): id is string => typeof id === 'string' && idOk(id));
      });
      if (ids.length === 0) return [];
      return (await byChunks(ids, (part) => list(() => client.from('acts_public').select('*').in('id', part)))).map(toAct);
    },
    async openingActs(threads) {
      const wanted = [...new Set(threads)].filter(idOk);
      if (wanted.length === 0) return [];
      return (await byChunks(wanted, (part) => list(() => client.from('acts_public').select('*').in('thread', part).eq('seq', 1)))).map(toAct);
    },
    async history(post) {
      if (!idOk(post)) return [];
      const rows = await list(() => client.from('acts_public').select('*').or(`id.eq.${post},and(kind.eq.edit,target_act_id.eq.${post})`).order('created_at', { ascending: true }));
      return rows.map(toAct);
    },
    async spunFrom(actId, limit = SPUN_FROM_MAX) {
      if (!idOk(actId)) return [];
      const rows = await list(() => client.from('thread_list').select('*').eq('origin_act_id', actId).order('created_at', { ascending: true }).limit(rowLimit(limit)));
      return rows.map(toThread);
    },
    async spunFromMany(actIds, limit) {
      const wanted = [...new Set(actIds)].filter(idOk);
      if (wanted.length === 0) return [];
      const rows = await byChunks(wanted, (part) => list(() => client.from('thread_list').select('*').in('origin_act_id', part).order('created_at', { ascending: true }).limit(rowLimit(limit))));
      return merged(rows, 'created_at', 'id', rowLimit(limit)).map(toThread);
    },
    async cardEnds(targets) {
      const wanted = [...new Set(targets)].filter(idOk);
      return wanted.length === 0 ? [] : (await endsByTarget(wanted)).map(toAct);
    },
    async postPlays(posts) {
      /* post_plays (0410) holds a call to 200 posts, which a page's posts always are: a longer list is read in calls of that many, run together. The calls hold disjoint posts, and every play and rider belongs to one post, so no play comes twice. Each call's plays arrive as the server orders them, by date and id, so the merge keeps that order; one call's failure fails the whole read. */
      const wanted = [...new Set(posts)].filter(idOk);
      if (wanted.length === 0) return { plays: [], counts: [] };
      const parts = Array.from({ length: Math.ceil(wanted.length / POST_PLAYS_CALL) }, (_, i) => wanted.slice(i * POST_PLAYS_CALL, (i + 1) * POST_PLAYS_CALL));
      const answers = await Promise.all(parts.map(async (part) => (await read(() => client.rpc('post_plays', { posts: part }))).data as Row | null));
      const rows = answers.flatMap((d) => (isObject(d) ? rowsOf(d['plays']) : []));
      return { plays: merged(rows, 'created_at', 'id').map(toAct), counts: answers.flatMap((d) => (isObject(d) ? rowsOf(d['counts']).map(toCount) : [])) };
    },
    async kindPlays(post, card, before, size) {
      const none: KindPage = { plays: [], tallies: {}, mine: [], spun: [], cast: [], next: null };
      if (!idOk(post) || (before !== null && !idOk(before.id))) return none;
      const d = (await read(() => client.rpc('kind_plays', { post, card, before_at: before?.at ?? null, before_id: before?.id ?? null, size }))).data as Row | null;
      if (!isObject(d)) return none;
      const plays = rowsOf(d['plays']).map(toAct);
      const next = d['next'];
      return {
        plays, tallies: toTallies(plays.map((a) => a.id), rowsOf(d['tallies'])), mine: rowsOf(d['mine']).map(toMyReaction), spun: rowsOf(d['spun']).map(toThread),
        cast: rowsOf(d['cast']).map((p) => toCharacter(p['character'], isObject(p['profile']) ? p['profile'] : undefined)),
        next: isObject(next) && typeof next['at'] === 'string' && typeof next['id'] === 'string' ? { at: next['at'], id: next['id'] } : null,
      };
    },
    async effectsAbove(characters, thread, board) {
      /* One request per chunk of characters, run together (effects_above holds at most 200 a call); the thread and the board are
         asked once, in the first. The answers are joined oldest first, as one query would order them. */
      const wanted = [...new Set(characters)].filter(idOk);
      const at = { thread: thread && idOk(thread) ? thread : null, board: board && idOk(board) ? board : null };
      if (wanted.length === 0 && !at.thread && !at.board) return [];
      const parts = wanted.length ? chunks(wanted) : [[]];
      const answers = await Promise.all(parts.map(async (part, n) => {
        const r = await read(() => client.rpc('effects_above', { characters: part, thread: n === 0 ? at.thread : null, board: n === 0 ? at.board : null }));
        return Array.isArray(r.data) ? (r.data as Row[]) : [];
      }));
      return answers.flat()
        .map(toPlayAbove)
        .sort((a, b) => (a.act.createdAt < b.act.createdAt ? -1 : a.act.createdAt > b.act.createdAt ? 1 : a.play < b.play ? -1 : a.play > b.play ? 1 : 0));
    },
    async pinnedThreads(board) {
      /* One read of the board's live pins (pinned_threads, 0055), newest first, as the server orders them. */
      if (!idOk(board)) return [];
      const r = await read(() => client.rpc('pinned_threads', { board }));
      const rows = Array.isArray(r.data) ? (r.data as Row[]) : [];
      return rows.map(toPinned);
    },
    async effectStates(plays) {
      const wanted = [...new Set(plays)].filter(idOk);
      const out: Record<Id, EffectState> = {};
      if (wanted.length === 0) return out;
      const rows = await byChunks(wanted, (part) => list(() => client.from('effect_state').select('play,state,saved_at').in('play', part)));
      for (const r of rows) out[r['play']] = { state: r['state'], savedAt: r['saved_at'] };
      return out;
    },
    async tails(posts) {
      /* post_tails (0149) holds a call to 200 posts, which is what the screens ask for at most: a page's posts are one call, and a longer list is cut at that, run together. The rows come as the server orders them (version, then play). */
      const wanted = [...new Set(posts)].filter(idOk);
      if (wanted.length === 0) return [];
      const parts = Array.from({ length: Math.ceil(wanted.length / TAILS_CALL) }, (_, i) => wanted.slice(i * TAILS_CALL, (i + 1) * TAILS_CALL));
      const answers = await Promise.all(parts.map((part) => every((start, end) => client.rpc('post_tails', { posts: part }).range(start, end))));
      return toTails(answers.flat());
    },
    async playMoment(play) {
      /* One read of the moment (play_moment, 0072); an id that is no play on a post is refused in words, which is null here. */
      if (!idOk(play)) return null;
      return momentOf(() => client.rpc('play_moment', { play }));
    },
    async rewindPoints(post) {
      /* One read of the moments (rewind_points, 0510); an id that is no post has none. */
      if (!idOk(post)) return [];
      const rows = await list(() => client.rpc('rewind_points', { post }));
      return rows.map((x) => ({ act: String(x['act']), at: String(x['at']), kind: x['kind'] as RewindMoment['kind'], card: str(x['card']) }));
    },
    async rewindView(play) {
      /* One read of the rewind's view (rewind_view, 0412); an id that is no rewind play on a post is null, or refused in words, which is null here. */
      if (!idOk(play)) return null;
      const r = await read(async () => {
        const x = (await client.rpc('rewind_view', { play })) as Res;
        return x.error?.hint === 'kayfabb.refusal' ? { data: null, error: null, status: 200 } : x;
      });
      return toRewind(r.data);
    },
    async spinMoment(spin) {
      /* One read of the moment (spin_moment, 0351); a spin that names no post is refused in words, which is null here. */
      if (!idOk(spin)) return null;
      return momentOf(() => client.rpc('spin_moment', { spin }));
    },
    async myReleases(plays) {
      const wanted = [...new Set(plays)].filter(idOk);
      if (wanted.length === 0) return [];
      return (await byChunks(wanted, (part) => list(() => client.from('effect_releases').select('play').in('play', part)))).map((r): Id => r['play']);
    },
    async releaseEffect(play) {
      const a = await rpcWrite(() => client.rpc('release_effect', { play }));
      return a.ok ? { ok: true, value: { play: a.value['play'], releasedAt: a.value['released_at'] } } : a;
    },
    /* A purchase names its slot and the price the screen showed; the database holds the slot and refuses a price that has since changed. */
    buyCard: (slot) => press('buyCard', { slot: slot.id, price: slot.price }),
    buyPack: (slot) => press('buyPack', { slot: slot.id, price: slot.price }),
    /* The packs given and not yet opened: the view answers a sealed pack's kind and date and no cards. */
    /* A pack received by trade reads only the month it was bought (0486), and is marked so a screen never calls it the player's purchase. */
    sealedPacks: async () => (await list(() => client.from('my_packs').select('id,pack,bought_at,source').is('opened_at', null).is('held', true).order('bought_at', { ascending: false }))).map((r): SealedPack => ({ pack: r['id'], kind: r['pack'], at: r['bought_at'], ...(r['source'] === 'traded' ? { traded: true as const } : {}) })),
    /* Opening is a direct function of the account's own pack (open_pack), not an act: no Aura moves, and no balance comes back. */
    openPack: async (pack) => {
      const a = await rpcWrite(() => client.rpc('open_pack', { pack }));
      return a.ok ? { ok: true, value: { pack: a.value['pack'], kind: a.value['kind'], contents: Array.isArray(a.value['contents']) ? a.value['contents'].filter((c): c is string => typeof c === 'string') : [], refunds: toRefunds(a.value['refunds']) } satisfies Unsealed } : a;
    },
    /* The Trading Post: the two reads are functions of the caller's session (trading_page, trades_recent); the moves are the service's, through `act`, as a purchase is; the admin's close is a direct function (only_admins reads the caller). */
    async tradingPage(tab, item, canFill, before) {
      return toTradingPage((await read(() => client.rpc('trading_page', { tab, item, can_fill: canFill, before }))).data);
    },
    async tradesRecent(before) {
      return toTradesRecent((await read(() => client.rpc('trades_recent', { before }))).data);
    },
    postOffer: (give, want) => tradeMove(() => press('postOffer', { give, want })),
    takeOffer: (offer, picks) => tradeMove(() => press('takeOffer', { offer, picks })),
    withdrawOffer: (offer) => tradeMove(() => press('withdrawOffer', { offer })),
    closeOfferAsAdmin: (offer) => tradeMove(async () => {
      const a = await rpcWrite(() => client.rpc('close_offer_as_admin', { offer }));
      return a.ok ? { ok: true, value: { offer: tradeId(a.value['offer']) } } : a;
    }),
    donate: (character, drive, amount) => press('donate', { character, drive, amount }),
    async driveGifts(drives) {
      /* drive_gifts holds a call to 100 drives and answers each in the order asked; a page's drives are one call. */
      const wanted = [...new Set(drives)].filter(idOk).slice(0, 100);
      if (wanted.length === 0) return [];
      const r = await read(() => client.rpc('drive_gifts', { drives: wanted }));
      return (Array.isArray(r.data) ? (r.data as Row[]) : []).map(toDrive);
    },
    async driveGiftsPage(drive, before) {
      if (!idOk(drive) || !idOk(before.id)) return { gifts: [], more: false };
      const r = await read(() => client.rpc('drive_gifts_page', { drive, before_at: before.at, before_id: before.id }));
      const d = isObject(r.data) ? r.data : {};
      return { gifts: toDriveGifts(d['gifts']), more: d['more'] === true };
    },
    /* A card that replies sends its reply as `body` and `framing`, as a post does; the function names them for the play. */
    playCard: (card, character, target, config, message, reach, fromPost, first, reply, boardThread, gift) => press('playCard', { card, character, target, config, message, ...beyond(reach, fromPost), ...(boardThread === undefined ? {} : { boardThread }), ...(first === undefined ? {} : { first }), ...(reply === undefined ? {} : { body: reply.body, ...framed(reply.framing) }), ...(gift === undefined ? {} : { gift }) }),
    setCard: (card, character, target, config, when) => press('setCard', { card, character, target, config, ...(when ? { when } : {}) }),
    takeBack: (character, set) => press('takeBack', { character, set }),
    giveUp: (character) => press('giveUp', { character }),
    reclaim: (character) => press('reclaim', { character }),
    writeLetter: (character, cls, body) => press('writeLetter', { character, class: cls, text: body }),
    async poundPage(before): Promise<PoundPage> {
      const d = (await read(() => client.rpc('pound_page', { before_at: before?.at ?? null, before_id: before?.id ?? null }))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const next = d['next'] as Row | null;
      return { masks: rowsOf(d['masks']).map(toPoundMask), next: next ? { at: next['at'], id: next['id'] } : null };
    },
    useCard: (card, character, target, config, message, reach, fromPost) => press('useCard', { card, character, target, config, message, ...beyond(reach, fromPost) }),
    async myFaceDown(sets) {
      if (sets.length === 0) return {};
      const rows = await byChunks([...new Set(sets)], (part) => list(() => client.from('my_face_down').select('play,card').in('play', part)));
      return Object.fromEntries(rows.map((r) => [r['play'], r['card']]));
    },
    saveEffect: (play, character, state) => act({ action: 'saveEffect', character, play, state }, (r) => ({ play: r['play'], savedAt: r['saved_at'] })),
    draw: (play, character, input) => press('draw', { character, play, input }),
    wash: (play, character, input) => press('wash', { character, play, input }),
    async surfaceActs(play) {
      if (!idOk(play)) return null;
      const r = await read(() => client.rpc('surface_acts', { play }));
      const d = r.data as Row | null;
      if (!isObject(d)) return null;
      return toWall(d);
    },
    characters,
    async characterCounts(id): Promise<CharacterCounts> {
      // One row of counters kept by a trigger (0030), never a count of the character's Acts; none for a character that has done nothing.
      if (!idOk(id)) return { posts: 0, spins: 0, cards: 0 };
      const r = (await list(() => client.from('character_post_counts').select('character,posts,spins,cards').eq('character', id)))[0];
      return { posts: num(r?.['posts']), spins: num(r?.['spins']), cards: num(r?.['cards']) };
    },
    async characterStats(ids) {
      const out: Record<Id, { posts: number }> = Object.fromEntries(ids.map((id) => [id, { posts: 0 }]));
      if (ids.length === 0) return out;
      for (const r of await byChunks(ids, (part) => list(() => client.from('character_post_counts').select('character,posts').in('character', part)))) out[r['character']] = { posts: num(r['posts']) };
      return out;
    },
    async characterActs(id, kinds, page) {
      /* A page and no count (a count reads the character's whole history); a range past the end is PostgREST's 416, an empty page. */
      if (kinds.length === 0 || page.limit <= 0 || !idOk(id)) return [];
      const r = await read(() =>
        client.from('acts_public').select('*').eq('character', id).in('kind', [...kinds]).order('created_at', { ascending: false }).range(page.offset, page.offset + page.limit - 1),
      true);
      return (Array.isArray(r.data) ? (r.data as Row[]) : []).map(toAct);
    },
    async tallies(acts) {
      const out: Record<Id, Record<string, number>> = Object.fromEntries(acts.map((a) => [a, {}]));
      if (acts.length === 0) return out;
      for (const r of await byChunks(acts, (part) => list(() => client.from('reaction_tallies').select('act,kind,count').in('act', part)))) {
        (out[r['act']] ??= {})[r['kind']] = num(r['count']);
      }
      return out as Readonly<Record<Id, Tally>>;
    },
    async viewCounts(threads) {
      const out: Record<Id, number> = Object.fromEntries(threads.map((t) => [t, 0]));
      if (threads.length === 0) return out;
      for (const r of await byChunks(threads, (part) => list(() => client.from('thread_view_counts').select('thread,views').in('thread', part)))) out[r['thread']] = num(r['views']);
      return out;
    },
    async season() {
      /* The season the standings read, named on the server (standings_season()), so a screen never names one season over another's ranking. */
      const r = (await list(() => client.from('current_season').select('*').limit(1)))[0];
      return r
        ? toSeason(r)
        : null;
    },
    /* A page of the ranking from the server, which reads one range of the standings' index for it and never ranks the
       season (standings_page, supabase/migrations/0030_screens_reads.sql); at most a row cap's worth, as it answers. */
    async standingsPage(offset, limit) {
      if (limit <= 0) return [];
      const r = await read(() => client.rpc('standings_page', { page_offset: Math.max(0, Math.floor(offset)), page_limit: rowLimit(limit) }));
      const rows = Array.isArray(r.data) ? (r.data as Row[]) : [];
      return rows.map((x) => toStanding(x, avatarUrl));
    },
    async standingAmounts(ids) {
      const out: Record<Id, number> = Object.fromEntries(ids.map((id) => [id, 0]));
      const wanted = ids.filter(idOk);
      if (wanted.length === 0) return out;
      /* Through current_standings, which reads the season standings_season() names on the server (the rule the
         profile's place and the standings page read too, written once in 0030_screens_reads.sql): a probe of the
         standings' primary key per character. A character with no row there stands at 0. */
      for (const r of await byChunks(wanted, (part) => list(() => client.from('current_standings').select('character,standing').in('character', part)))) out[r['character']] = num(r['standing']);
      return out;
    },
    async standingPlace(id): Promise<StandingPlace | null> {
      if (!idOk(id)) return null;
      return toStandingPlace((await read(() => client.rpc('standing_place', { of_character: id }))).data);
    },
    async standingsCount() {
      return num((await list(() => client.from('season_size').select('characters').limit(1)))[0]?.['characters']);
    },
    async lastSettledAt() {
      const r = await list(() => client.from('settlements').select('ends_at').order('ends_at', { ascending: false }).limit(1));
      return r[0]?.['ends_at'] ?? null;
    },
    /* character_entrances (0491; docs/plans/2026-12-15-debut-band-design.md, section 4): where each character entered, one row for each distinct id the directory holds. */
    /* moves_now (0493; docs/plans/2026-12-17-move-band-design.md): what each distinct id that is a move is now, ended or in force, one answer for every caller. */
    async movesNow(acts) {
      if (acts.length === 0) return [];
      return byChunks(acts, async (part) => rowsOf((await read(() => client.rpc('moves_now', { acts: part }))).data).map(toMoveNow));
    },
    async entrances(chars) {
      if (chars.length === 0) return [];
      const rows = await byChunks(chars, async (part) => rowsOf((await read(() => client.rpc('character_entrances', { chars: part }))).data));
      return rows.map((r): Entrance => ({ character: r['character'] as Id, entrance: typeof r['entrance'] === 'string' ? r['entrance'] : null, entered: r['entered'] === true, returns: toIds(r['returns']), returning: r['returning'] === true }));
    },
    async classReveals(chars) {
      if (chars.length === 0) return [];
      const rows = await byChunks(chars, (part) => list(() => client.from('class_reveals').select('act,character,class,at,via,thread').in('character', part).order('at', { ascending: true })));
      return merged(rows, 'at', 'act').map(toClassReveal);
    },
    async turnsAnnounced(chars) {
      if (chars.length === 0) return [];
      const rows = await byChunks(chars, (part) => list(() => client.from('turns_announced').select('act,character,at,was').in('character', part).order('at', { ascending: true })));
      return merged(rows, 'at', 'act').map(toTurn);
    },
    async placements(chars) {
      if (chars.length === 0) return [];
      const rows = await byChunks(chars, (part) => list(() => client.from('placements_public').select('act,character,at').in('character', part).order('at', { ascending: true })));
      return merged(rows, 'at', 'act').map(toPlacement);
    },
    async nextSettlementAt() {
      return str((await read(() => client.rpc('next_settlement_at'))).data);
    },

    async myCharacters() {
      return (await list(() => client.from('my_characters').select('*').order('name', { ascending: true }))).map(toMyCharacter);
    },
    async wallet(): Promise<Wallet> {
      const r = (await list(() => client.from('my_wallet').select('balance,cap').limit(1)))[0];
      return { balance: num(r?.['balance']), cap: typeof r?.['cap'] === 'number' ? r['cap'] : (await settings()).walletCap };
    },
    async myReactions(acts) {
      if (acts.length === 0) return [];
      const rows = await byChunks(acts, (part) => list(() => client.from('my_reactions').select('act,kind,character').in('act', part)));
      return rows.map(toMyReaction);
    },
    async myCards() {
      return (await list(() => client.from('my_cards').select('card,held'))).map(toHeldCard);
    },
    async machine() {
      return (await list(() => client.from('machine_now').select('slot,position,card,pack,rarity,availability,price,move').order('position', { ascending: true }))).flatMap(toSlot);
    },
    async adminMachine() {
      const v = (await read(() => client.rpc('admin_machine'))).data;
      return (Array.isArray(v) ? (v as Row[]) : []).flatMap(toAdminSlot);
    },
    async adminStaffPins() {
      const v = (await read(() => client.rpc('admin_staff_pins'))).data;
      return (Array.isArray(v) ? (v as Row[]) : []).flatMap((r): StaffPin[] => (isObject(r) && typeof r['thread'] === 'string' ? [{ thread: r['thread'], title: str(r['title']) ?? '', pinnedAt: str(r['pinned_at']) ?? '' }] : []));
    },
    async unpinStaffThread(thread) {
      const a = await rpcWrite(() => client.rpc('unpin_staff_thread', { in_thread: thread }));
      return a.ok ? { ok: true, value: { thread: a.value['thread'] } } : a;
    },
    async setSlot(slot, availability, price) {
      const a = await rpcWrite(() => client.rpc('set_slot', { slot, availability, price }));
      return a.ok ? { ok: true, value: { slot: a.value['slot'], ended: num(a.value['ended']) } } : a;
    },
    async moveSlot(slot, direction) {
      const a = await rpcWrite(() => client.rpc('move_slot', { slot, direction }));
      return a.ok ? { ok: true, value: { slot: a.value['slot'], moved: a.value['moved'] === true } } : a;
    },
    async saveMachine(changes) {
      if (offline()) return notSent();
      let r: { readonly data: unknown; readonly error: { readonly message?: string; readonly details?: string; readonly hint?: string } | null; readonly status?: number };
      try {
        r = (await client.rpc('save_machine', { changes })) as typeof r;
      } catch {
        return uncertain();
      }
      if (!r.error) return { ok: true, value: { ended: num((r.data as Row | null)?.['ended']) } };
      if (r.error.hint === REFUSAL_HINT && r.error.message) {
        /* The refusal's detail is `slot=<id> field=<availability|price>`: the page marks that field. */
        const m = /^slot=([0-9a-f-]{36}) field=(availability|price)$/u.exec(r.error.details ?? '');
        return refusal(r.error.message, m ? `${m[1]}/${m[2]}` : undefined);
      }
      return (r.status ?? 0) === 0 || (r.status ?? 0) >= 500 ? uncertain() : refusal(NOT_DONE);
    },
    async reading(threads) {
      const out: Record<Id, number> = {};
      if (threads.length === 0) return out;
      for (const r of await byChunks(threads, (part) => list(() => client.from('reading').select('thread,furthest_seq').in('thread', part)))) out[r['thread']] = num(r['furthest_seq']);
      return out;
    },
    async markRead(thread, seq, through) {
      return (await rpcWrite(() => client.rpc('mark_read', { in_thread: thread, seq, through }))).ok;
    },
    async here(place, through) {
      const at = place.kind === 'thread' ? place.thread : place.kind === 'board' ? place.board : null;
      const a = await rpcWrite(() => client.rpc('here', { in_kind: place.kind, in_place: at, through }));
      // A refusal or a lost answer throws, so the poll counts it as a failure and keeps its last answer.
      if (!a.ok) throw new Error(a.error);
      return toPresence(a.value);
    },
    /* The screens' documents: one rpc each, whose rows are the views' own (snake_case) and are mapped with the converters above, so each
       field is what the method named in its type answers for the same data. A load writes nothing (the design's section 4). */
    async boot(): Promise<Boot> {
      const d = (await read(() => client.rpc('boot'))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const settings = mergeSettings(isObject(d['settings']) ? d['settings'] : {});
      const w: Row = isObject(d['wallet']) ? d['wallet'] : {};
      return {
        settings,
        account: str(d['account']),
        preferences: isObject(d['preferences']) ? toPreferences(d['preferences']) : DEFAULT_PREFERENCES,
        characters: rowsOf(d['characters']).map(toMyCharacter),
        faces: rowsOf(d['faces']).map((f) => toCharacter(f, isObject(f['profile']) ? f['profile'] : undefined)),
        wallet: { balance: num(w['balance']), cap: typeof w['cap'] === 'number' ? w['cap'] : settings.walletCap },
        cards: rowsOf(d['cards']).map(toHeldCard),
        boards: rowsOf(d['boards']).map(toBoardSummary),
        admin: d['admin'] === true,
        unread: toUnread(d['unread']),
        nextSettlementAt: str(d['nextSettlementAt']),
        lastSettledAt: str(d['lastSettledAt']),
        newestSettlement: str(d['newestSettlement']),
        auraMultiplier: typeof d['auraMultiplier'] === 'number' ? d['auraMultiplier'] : null,
        ...(d['auraMultiplierUntil'] === undefined ? {} : { auraMultiplierUntil: str(d['auraMultiplierUntil']) }),
      };
    },
    async indexPage(): Promise<IndexPage> {
      const d = (await read(() => client.rpc('index_page'))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      return { boards: rowsOf(d['boards']).map(toBoardSummary), characters: rowsOf(d['characters']).map(faceOf), presence: toPresence(d['presence'] ?? {}), unread: toUnread(d['unread']) };
    },
    async searchPosts(q, after): Promise<SearchPage<PostHit>> {
      return toSearchPage((await refusableRead(() => client.rpc('search_posts', searchArgs(q, after)))).data, (x) => toPostHit(x, avatarUrl));
    },
    async searchThreads(q, after): Promise<SearchPage<ThreadHit>> {
      return toSearchPage((await refusableRead(() => client.rpc('search_threads', searchArgs(q, after)))).data, (x) => toThreadHit(x, avatarUrl));
    },
    async suggest(prefix, options): Promise<Suggestions> {
      const d = (await refusableRead(() => client.rpc('search_suggest', {
        prefix, kinds: options?.kinds ? [...options.kinds] : null, board: options?.board ?? null, exclude_system: options?.excludeSystem ?? false, most: options?.most ?? null,
      }))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      return {
        threads: rowsOf(d['threads']).map((t) => ({ id: t['id'], title: str(t['title']) ?? '', board: t['board'], boardName: str(t['board_name']) ?? '' })),
        characters: rowsOf(d['characters']).map((c) => ({ id: c['id'], name: str(c['name']) ?? '' })),
        boards: rowsOf(d['boards']).map((b) => ({ id: b['id'], slug: str(b['slug']) ?? '', name: str(b['name']) ?? '' })),
      };
    },
    async boardPage(slug, page, effectCards): Promise<BoardPage | null> {
      const d = (await read(() => client.rpc('board_page', { in_slug: slug, in_page: page, effect_cards: [...effectCards] }))).data as Row | null;
      if (!isObject(d)) return null;
      const pins = rowsOf(d['pins']).map(toPinned);
      const banner = rowsOf(d['banner']).map(toPlayAbove);
      const threads = rowsOf(d['threads']).map(toThread);
      const stickies = rowsOf(d['stickies']).map(toThread);
      const marked = [...pins.map((p) => p.act.id), ...banner.map((p) => p.act.id)];
      const reading: Record<Id, number> = {};
      for (const r of rowsOf(d['reading'])) reading[r['thread']] = num(r['furthest_seq']);
      const ref = (v: unknown): BoardRef | null => (isObject(v) && typeof v['id'] === 'string' ? { id: v['id'], slug: str(v['slug']) ?? '', name: str(v['name']) ?? '' } : null);
      const stubs = rowsOf(d['stubs']).flatMap(toStub);
      return {
        board: toBoard(d['board'] as Row), closed: d['closed'] === true ? { mergedInto: ref(d['mergedInto']), fallback: ref(d['fallback']), goesTo: ref(d['goesTo']) } : null, stubs,
        total: num(d['total']), page: num(d['page'], 1), threads, pins, stickies, banner,
        states: toStates(rowsOf(d['states'])), releases: rowsOf(d['releases']).map((r): Id => r['play']),
        tallies: toTallies(marked, rowsOf(d['tallies'])), mine: rowsOf(d['mine']).map(toMyReaction), reading,
        views: toViews([...stickies.map((t) => t.id), ...pins.map((p) => p.thread.id), ...threads.map((t) => t.id)], rowsOf(d['views'])),
        characters: rowsOf(d['characters']).map(faceOf), presence: toPresence(d['presence'] ?? {}), unread: toUnread(d['unread']),
      };
    },
    async threadPage(thread, at, perPage, effectCards): Promise<ThreadPage | null> {
      /* An address that is no id names no thread: it is not found, as `thread(id)` answers, rather than a read the server refuses. */
      if (!idOk(thread)) return null;
      const d = (await read(() => client.rpc('thread_page', { in_thread: thread, in_page: at.page ?? null, in_seq: at.seq ?? null, per_page: perPage, effect_cards: [...effectCards] }))).data as Row | null;
      if (!isObject(d)) return null;
      const acts = rowsOf(d['acts']).map(toAct);
      const plays = rowsOf(d['plays']).map(toAct);
      const above = rowsOf(d['above']).map(toPlayAbove);
      /* The replies drawn under the page's posts, the numbers the page leaves empty, and the plays that kept their level past their end; a document without them reads as none. */
      const under = rowsOf(d['under']).map((u) => ({ parent: u['parent'] as Id, play: u['play'] as Id, act: toAct(u['act']) }));
      const cut = rowsOf(d['cut']).map((c) => ({ seq: num(c['seq']), parentSeq: num(c['parent_seq']) }));
      const kept = rowsOf(d['kept']).map(toPlayAbove);
      /* The board cards written in the thread (0438); a document without the key reads as none. */
      const boardCards = rowsOf(d['boardCards']).map(toAct);
      const summary = toThread(d['summary'] as Row);
      /* The origin of a spun thread, on the page that holds its first Act (0372); a document without the key, or with a null one, has none. */
      const o = d['origin'];
      const origin: PageOrigin | null = isObject(o)
        ? {
            act: isObject(o['act']) ? toAct(o['act']) : null, plays: rowsOf(o['plays']).map(toAct), counts: rowsOf(o['counts']).map(toCount), moment: toMoment(o['moment']),
            at: isObject(o['at']) && typeof o['at']['thread'] === 'string' ? { thread: o['at']['thread'], seq: num(o['at']['seq']) } : null,
            cast: rowsOf(o['cast']).map((p) => toCharacter(p['character'], isObject(p['profile']) ? p['profile'] : undefined)),
            ...toPollParts(o),
          }
        : null;
      /* The ids the page's tallies were asked for: its Acts, then the plays on its posts and above them, the nested replies and the kept plays, and the origin's Act and plays (the plays' ends are no plays). */
      const asked = [
        ...acts.map((a) => a.id), ...plays.map((a) => a.id), ...above.map((x) => x.act.id), ...under.map((u) => u.act.id), ...kept.map((x) => x.act.id), ...boardCards.map((a) => a.id),
        ...(origin === null ? [] : [...(origin.act === null ? [] : [origin.act.id]), ...origin.plays.filter((a) => a.kind !== 'card_end').map((a) => a.id)]),
      ];
      const reading: Record<Id, number> = typeof d['reading'] === 'number' ? { [thread]: d['reading'] } : {};
      return {
        thread: summary, page: num(d['page'], 1), acts, boardCards,
        moves: rowsOf(d['moves']).map(toMoveNow),
        people: rowsOf(d['people']).map((p): ThreadPerson => ({
          character: toCharacter(p['character'], isObject(p['profile']) ? p['profile'] : undefined), posts: num(p['posts']), standing: num(p['standing']),
          reveals: rowsOf(p['reveals']).map(toClassReveal), turns: rowsOf(p['turns']).map(toTurn), placements: rowsOf(p['placements']).map(toPlacement),
          entrance: typeof p['entrance'] === 'string' ? p['entrance'] : null, entered: p['entered'] === true, returns: toIds(p['returns']), returning: p['returning'] === true,
        })),
        visits: rowsOf(d['visits']).map(toVisit),
        plays, counts: rowsOf(d['counts']).map(toCount), surfaces: toSurfaces(d['surfaces']), above, under, cut, kept, faces: Object.fromEntries(rowsOf(d['faces']).map((f) => [f['play'], f['card']])),
        veiled: rowsOf(d['veiled']).map((v) => ({ post: v['post'] as Id, character: v['character'] as Id, play: v['play'] as Id, endsAt: String(v['ends_at']) })), states: toStates(rowsOf(d['states'])),
        releases: (Array.isArray(d['releases']) ? d['releases'] : []).filter((x): x is Id => typeof x === 'string'),
        /* The Take the Fall plays a filing has spent; a document without them reads as none. */
        spent: (Array.isArray(d['spent']) ? d['spent'] : []).filter((x): x is Id => typeof x === 'string'),
        tallies: toTallies(asked, rowsOf(d['tallies'])), mine: rowsOf(d['mine']).map(toMyReaction), spun: rowsOf(d['spun']).map(toThread), reading,
        board: isObject(d['board']) ? toBoard(d['board']) : null, following: d['following'] === true,
        presence: toPresence(d['presence'] ?? {}), unread: toUnread(d['unread']), origin, rewinds: rowsOf(d['rewinds']).map(toRewind).filter((x): x is Rewind => x !== null),
        ...toPollParts(d), voterCast: rowsOf(d['voterCast']).map((p) => toCharacter(p['character'], isObject(p['profile']) ? p['profile'] : undefined)),
      };
    },
    async visitStory(thread, visit, _post): Promise<VisitStory> {
      const none: VisitStory = { report: null, verdict: null, attempts: [], end: null, infraction: null, appeal: null, ruling: null, warnPoints: null, outcomePosts: [] };
      if (!idOk(thread) || !idOk(visit)) return none;
      /* Each read is narrowed on the server to this visit (the Act's own payload names it) or to its one Act, so no bound on the thread's reports or attempts can leave the visit's out. */
      const mine = () => client.from('acts_public').select('*').eq('thread', thread);
      const [attempts, ended, infractions, verdicts] = await Promise.all([
        list(() => mine().eq('kind', 'intercept').eq('payload->>visit_act', visit).order('created_at', { ascending: true }).limit(200)),
        list(() => mine().eq('kind', 'visit_end').eq('target_act_id', visit).limit(1)),
        list(() => mine().eq('kind', 'infraction').eq('payload->>visit_act', visit).order('created_at', { ascending: true }).limit(1)),
        list(() => mine().eq('kind', 'report_verdict').eq('payload->>visit_act', visit).order('created_at', { ascending: true }).limit(1)),
      ]);
      const verdict = verdicts[0];
      const inf = infractions[0];
      const p = isObject(inf?.['payload']) ? (inf!['payload'] as Row) : null;
      const who = p && typeof p['character'] === 'string' ? p['character'] : null;
      /* Every ended visit may have outcome posts: visit_outcome_posts names them (the posts' ids, what each is about and its kind, never an error or a source), and each is read as any Act is. A failed read is no post, never a failed story. */
      const outcomes = ended[0]
        ? (async (): Promise<{ kind: 'filed' | 'intercepted' | 'ruling'; about: Id; post: Row }[]> => {
          const r = await read(() => client.rpc('visit_outcome_posts', { visit }));
          const named = (Array.isArray(r.data) ? r.data : []).filter((o): o is Row => isObject(o) && (o['kind'] === 'filed' || o['kind'] === 'intercepted' || o['kind'] === 'ruling') && typeof o['about'] === 'string' && typeof o['post'] === 'string' && idOk(o['post']));
          if (named.length === 0) return [];
          /* One read for all of them, as `actsById` makes it. */
          const acts = new Map((await byChunks([...new Set(named.map((o) => String(o['post'])))], (part) => list(() => client.from('acts_public').select('*').in('id', part)))).map((a) => [String(a['id']), a]));
          return named.flatMap((o) => { const act = acts.get(String(o['post'])); return act ? [{ kind: o['kind'] as 'filed' | 'intercepted' | 'ruling', about: String(o['about']), post: act }] : []; });
        })().catch(() => [])
        : Promise.resolve([]);
      const [reports, appeals, bar, posted] = await Promise.all([
        verdict && idOk(String(verdict['target_act_id'])) ? list(() => mine().eq('kind', 'report').eq('id', verdict['target_act_id']).limit(1)) : Promise.resolve([] as Row[]),
        inf ? list(() => mine().eq('kind', 'appeal').eq('target_act_id', inf['id']).order('created_at', { ascending: true }).limit(1)) : Promise.resolve([] as Row[]),
        who && idOk(who) ? list(() => client.from('characters_public').select('warn_points').eq('id', who).limit(1)) : Promise.resolve([] as Row[]),
        outcomes,
      ]);
      const appeal = appeals[0];
      const rulings = appeal ? await list(() => mine().eq('kind', 'appeal_ruling').eq('target_act_id', appeal['id']).limit(1)) : [];
      return {
        report: reports[0] ? toAct(reports[0]) : null, verdict: verdict ? toAct(verdict) : null, attempts: attempts.map(toAct),
        end: ended[0] && isObject(ended[0]['payload']) ? toVisitEnd(ended[0]['payload'], ended[0]['created_at'], ended[0]['id']) : null,
        infraction: inf && p && who
          ? { act: inf['id'], character: who, points: num(p['points']), band: BANDS.find((b) => b === p['band']) ?? 'minor', ruleNumber: typeof p['rule_number'] === 'number' ? p['rule_number'] : null, expiresAt: str(p['expires_at']) ?? '', at: str(inf['created_at']) ?? '' }
          : null,
        appeal: appeal ? toAct(appeal) : null, ruling: rulings[0] ? toAct(rulings[0]) : null,
        warnPoints: inf && typeof bar[0]?.['warn_points'] === 'number' ? bar[0]['warn_points'] : null,
        outcomePosts: posted.map((o) => ({ kind: o.kind, about: o.about, post: toAct(o.post) })),
      };
    },
    async exchange(origin): Promise<Exchange> {
      if (!idOk(origin)) throw new Error('that exchange could not be found');
      const one = async (build: () => PromiseLike<unknown>): Promise<Row | undefined> => (await list(build))[0];
      const here = await one(() => client.from('acts_public').select('*').eq('id', origin).limit(1));
      const kind = here?.['kind'];
      if (kind !== 'report' && kind !== 'report_verdict' && kind !== 'appeal' && kind !== 'appeal_ruling') throw new Error('that is not a report or an appeal');
      const isAsk = kind === 'report' || kind === 'appeal';
      const answered = kind === 'report' ? 'report_verdict' : 'appeal_ruling';
      const ask = isAsk ? here : await one(() => client.from('acts_public').select('*').eq('id', String(here!['target_act_id'])).limit(1));
      if (!ask) throw new Error('that exchange could not be found');
      const [answer, punishment] = await Promise.all([
        isAsk ? one(() => client.from('acts_public').select('*').eq('kind', answered).eq('target_act_id', origin).limit(1)) : Promise.resolve(here),
        ask['kind'] === 'appeal' && typeof ask['target_act_id'] === 'string' ? one(() => client.from('acts_public').select('*').eq('id', ask['target_act_id']).limit(1)) : Promise.resolve(undefined),
      ]);
      return { ask: toAct(ask), answer: answer ? toAct(answer) : null, punishment: punishment ? toAct(punishment) : null };
    },
    async intercept(through, visit, answer): Promise<Answer<InterceptResult>> {
      if (!idOk(through) || !idOk(visit)) return refusal('that visit could not be found');
      const a = await rpcWrite(() => client.rpc('intercept', { through, visit_act: visit, answer }));
      return a.ok ? { ok: true, value: { act: a.value['intercept'], succeeded: a.value['succeeded'] === true, tailUntil: str(a.value['tail_until']) } } : a;
    },
    async fileReport(through, post, reason): Promise<Answer<ReportResult>> {
      if (!idOk(through) || !idOk(post)) return refusal('that post could not be found');
      /* The staff function's player door (supabase/functions/staff/report.ts): the player's own session pays and opens it; a judgment that failed refunds it and says so. */
      const a = await edge('staff', { through, post, reason }, LOST);
      if (!a.ok) return a;
      const verdict = VERDICTS.find((v) => v === a.value['verdict']) ?? null;
      const back = a.value['refund'];
      const given: Record<string, unknown> = typeof back === 'object' && back !== null ? { ...back } : {};
      const refund: ReportResult['refund'] = given['why'] === 'veiled' || given['why'] === 'visited' ? { why: given['why'], amount: num(given['amount']) } : null;
      return { ok: true, value: { report: String(a.value['report'] ?? ''), verdict, line: str(a.value['line']) ?? '', visit: str(a.value['visit']), refund, answer: str(a.value['answer']) } };
    },
    async fileAppeal(through, punishment, plea): Promise<Answer<AppealResult>> {
      if (!idOk(through) || !idOk(punishment)) return refusal('that punishment could not be found');
      const a = await edge('staff/appeal', { through, punishment, plea }, LOST);
      if (!a.ok) return a;
      const verdict = RULINGS.find((v) => v === a.value['verdict']) ?? null;
      return { ok: true, value: { appeal: String(a.value['appeal'] ?? ''), verdict, line: str(a.value['line']) ?? '', pointsDelta: num(a.value['points_delta']), refunded: num(a.value['refunded']), answer: str(a.value['answer']) } };
    },
    async reportsLeft(character): Promise<number | null> {
      if (!idOk(character)) return null;
      try {
        /* my_reports_left (0111): the caller's own characters' quotas, by open_report's own rule; a character that is not theirs has no row. */
        const r = (await list(() => client.from('my_reports_left').select('left').eq('character', character).limit(1)))[0];
        return typeof r?.['left'] === 'number' ? r['left'] : null;
      } catch {
        return null;
      }
    },
    async reportPost(version, section, note) {
      if (!idOk(version)) return refusal('that post could not be found');
      /* The open-report limit (errcode 53400) is told apart by `field: 'limit'`, so the form can say it as its own state and ask for the account's own count. */
      const a = await rpcWrite(() => client.rpc('report_post', { version_act: version, section, note: note.trim() === '' ? null : note }), (code) => (code === '53400' ? REPORT_LIMIT : undefined));
      return a.ok ? { ok: true, value: null } : a;
    },
    async myOpenReports(): Promise<{ readonly open: number; readonly most: number } | null> {
      try {
        const d = (await read(() => client.rpc('my_open_reports'))).data;
        return isObject(d) && typeof d['open'] === 'number' && typeof d['most'] === 'number' ? { open: d['open'], most: d['most'] } : null;
      } catch {
        return null;
      }
    },
    async myHiddenVersion(post): Promise<MyHiddenVersion | null> {
      if (!idOk(post)) return null;
      /* A failed read rejects: null is the answer that there is nothing to edit, and a screen says so. */
      const d = (await read(() => client.rpc('my_hidden_version', { act: post }))).data;
      if (!isObject(d) || typeof d['version'] !== 'string') return null;
      /* The version's own verdict rides with its words (`my_hidden_version`'s `forged`), so they are drawn as the version was judged. */
      const forged = forgedList(d);
      if (d['status'] === 'hiddenUntilEdited' && typeof d['words'] === 'string') return { status: 'hiddenUntilEdited', version: d['version'], words: d['words'], ...(forged ? { forged } : {}) };
      return d['status'] === 'waiting' && typeof d['words'] === 'string' ? { status: 'waiting', version: d['version'], words: d['words'], ...(forged ? { forged } : {}) } : null;
    },
    async beatMod(board): Promise<{ readonly mod: string; readonly pronouns: PronounSet; readonly board: string } | null> {
      if (!idOk(board)) return null;
      try {
        const d = (await read(() => client.rpc('beat_mod_name', { in_board: board }))).data;
        return isObject(d) && typeof d['mod'] === 'string' && typeof d['board'] === 'string' ? { mod: d['mod'], pronouns: pronounsOrDefault(d['pronouns']), board: d['board'] } : null;
      } catch {
        return null;
      }
    },
    async myBan(character): Promise<MyBan | null> {
      if (!idOk(character)) return null;
      /* The bans in force for whoever holds the character now (0555, #2467), the one that ends last first. */
      const b = rowsOf((await punishmentsNow(character))['bans'])[0];
      return b ? { ban: b['ban'], character, until: b['until'], days: num(b['days']), rule: str(b['rule']), appealed: b['appealed'] === true } : null;
    },
    async profilePage(character): Promise<ProfilePage | null> {
      if (!idOk(character)) return null;
      const d = (await read(() => client.rpc('profile_page', { in_character: character }))).data as Row | null;
      if (!isObject(d)) return null;
      return {
        character: toCharacter(d['character'] as Row, isObject(d['profile']) ? d['profile'] : undefined), counts: toCounts(d['counts']),
        standing: toStandingPlace(d['standing']), settledAt: str(d['settled_at']), season: isObject(d['season']) ? toSeason(d['season']) : null,
        reveals: rowsOf(d['reveals']).map(toClassReveal), turns: rowsOf(d['turns']).map(toTurn), placements: rowsOf(d['placements']).map(toPlacement), acts: rowsOf(d['acts']).map(toAct),
        targets: rowsOf(d['targets']).map(toAct), seasons: rowsOf(d['seasons']).flatMap(toSeasonRecord), unread: toUnread(d['unread']),
      };
    },
    async recordPage(character, kind, page): Promise<RecordPage | null> {
      if (!idOk(character)) return null;
      const d = (await read(() => client.rpc('record_page', { in_character: character, in_kind: kind, in_page: page }))).data as Row | null;
      if (!isObject(d)) return null;
      const reveals = rowsOf(d['reveals']).map(toClassReveal);
      const turns = rowsOf(d['turns']).map(toTurn);
      const seasons = rowsOf(d['seasons']).flatMap(toSeasonRecord);
      const shown = num(d['page'], 1);
      const kindShown = (['all', 'post', 'spin', 'card', 'class', 'seasons'] as const).find((k) => k === d['kind']) ?? 'all';
      /* The window's first row: for `all`, the extras merged in ahead of it push the read down by their number (the function's own rule). */
      const from = kindShown === 'all' ? Math.max(0, (shown - 1) * RECORD_PAGE - (reveals.length + turns.length + seasons.length)) : (shown - 1) * RECORD_PAGE;
      return {
        kind: kindShown, page: shown, character: toCharacter(d['character'] as Row, isObject(d['profile']) ? d['profile'] : undefined), counts: toCounts(d['counts']),
        reveals, turns, placements: rowsOf(d['placements']).map(toPlacement), seasons, acts: rowsOf(d['acts']).map(toAct), windowFrom: from, targets: rowsOf(d['targets']).map(toAct), unread: toUnread(d['unread']),
      };
    },
    async myCharactersPage(): Promise<MyCharactersPage> {
      const d = (await read(() => client.rpc('my_characters_page'))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const mine = rowsOf(d['characters']);
      const debuted = mine.filter((c) => isObject(c['face']));
      return {
        characters: mine.map(toMyCharacter), faces: debuted.map((c) => faceOf(c['face'])),
        counts: Object.fromEntries(mine.map((c) => [c['id'], toCounts(c['counts'])])),
        standings: Object.fromEntries(debuted.map((c) => [c['id'], num(c['standing'])])),
        reveals: merged(mine.flatMap((c) => rowsOf(c['reveals'])), 'at', 'act').map(toClassReveal),
        turns: merged(mine.flatMap((c) => rowsOf(c['turns'])), 'at', 'act').map(toTurn),
        placements: merged(mine.flatMap((c) => rowsOf(c['placements'])), 'at', 'act').map(toPlacement),
        nextSettlementAt: str(d['nextSettlementAt']),
      };
    },
    async seasonPage(tab, season, character, page): Promise<SeasonPage | null> {
      const d = (await read(() => client.rpc('season_page', { in_tab: tab, in_season: season, in_character: character !== null && idOk(character) ? character : null, in_page: page }))).data as Row | null;
      if (!isObject(d)) return null;
      const now = isObject(d['season']) ? toSeason(d['season']) : null;
      if ('news' in d) return { tab: 'news', season: now, news: rowsOf(d['news']).map((x) => toSeasonNews(x, avatarUrl)) };
      const finished = rowsOf(d['finished']).flatMap(toFinished);
      if ('results' in d) return { tab: 'results', season: now, finished, page: num(d['page'], 1), place: typeof d['place'] === 'number' ? d['place'] : null, results: rowsOf(d['results']).flatMap((t) => toResult(t, avatarUrl)) };
      return {
        tab: 'standings', season: now, finished, page: num(d['page'], 1), standings: rowsOf(d['standings']).map((x) => toStanding(x, avatarUrl)), size: num(d['size']),
        reveals: rowsOf(d['reveals']).map(toClassReveal), turns: rowsOf(d['turns']).map(toTurn), placements: rowsOf(d['placements']).map(toPlacement),
      };
    },
    async alertsPage(before): Promise<AlertsPage> {
      const d = (await read(() => client.rpc('alerts_page', { in_before: before }))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const reading: Record<Id, number> = {};
      for (const r of rowsOf(d['reading'])) reading[r['thread']] = num(r['furthest_seq']);
      return {
        alerts: rowsOf(d['alerts']).flatMap(toAlert), seenAt: str(d['seenAt']), openedAt: str(d['openedAt']), acts: rowsOf(d['acts']).map(toAct),
        people: rowsOf(d['people']).map(faceOf), openings: rowsOf(d['openings']).map(toAct), reading,
        boards: rowsOf(d['boards']).flatMap((b) => (typeof b['id'] === 'string' && typeof b['name'] === 'string' ? [{ id: b['id'], name: b['name'] }] : [])),
        threads: rowsOf(d['threads']).flatMap((t) => (typeof t['id'] === 'string' && typeof t['title'] === 'string' ? [{ id: t['id'], title: t['title'] }] : [])),
      };
    },
    /* The RPC's `in_handover_season` only asks for the queue (any non-null); the id names which to-do the page then opens. */
    async updatesPage(update, before, handover): Promise<UpdatesPage> {
      const d = (await read(() => client.rpc('updates_page', { in_update: update !== null && idOk(update) ? update : null, in_before: before, in_handover_season: handover }))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const updates = rowsOf(d['updates']).map(toUpdate);
      /* The open Update is the one asked for when it is on the page, else the newest of the page (as Updates.tsx shows it): the tallies were read for it alone. */
      const open = update !== null && updates.some((u) => u.act === update) ? update : updates[0]?.act;
      return {
        updates, tallies: toTallies(open === undefined ? [] : [open], rowsOf(d['tallies'])), mine: rowsOf(d['mine']).map(toMyReaction),
        ...(isObject(d['queue']) ? { queue: toAdminQueue(d['queue']) } : {}),
      };
    },
    async queuePage(): Promise<QueuePage | null> {
      const d = (await read(() => client.rpc('queue_page'))).data as Row | null;
      if (!isObject(d)) return null;
      return {
        queue: toAdminQueue(d['queue']),
        boardNames: rowsOf(d['boardNames']).map((b): BoardName => ({ id: b['id'], slug: b['slug'], name: b['name'], was: b['was'] ?? b['name'] })),
        bosses: toBosses(d['bosses']), contact: toContact(d['contact']),
      };
    },
    async jobStatus(): Promise<readonly JobRow[]> {
      return rowsOf((await read(() => client.rpc('job_status'))).data).map(toJobRow);
    },
    async linksPage(): Promise<LinksPage | null> {
      /* admin_links answers null for a caller who is not an admin: that is no page, not an empty one. */
      const d = (await read(() => client.rpc('admin_links'))).data as Row | null;
      if (!isObject(d)) return null;
      const account = (v: unknown): LinkAccount => {
        const x = isObject(v) ? v : {};
        return { account: String(x['account'] ?? ''), characters: Array.isArray(x['characters']) ? (x['characters'] as unknown[]).map(String) : [] };
      };
      const x = d;
      return {
        flags: rowsOf(x['flags']).map((f): LinkFlag => ({
          id: num(f['id']), signal: f['signal'] === 'network' || f['signal'] === 'votes' ? f['signal'] : 'door', at: String(f['at'] ?? ''),
          evidence: Object.fromEntries(Object.entries(isObject(f['evidence']) ? f['evidence'] : {}).map(([k, v]) => [k, num(v)])),
          a: account(f['a']), b: isObject(f['b']) ? account(f['b']) : null,
          ...(f['opened'] === false ? { opened: false } : {}),
        })),
        more: x['more'] === true,
        known: rowsOf(x['known']).map((k): KnownLink => ({ a: account(k['a']), b: account(k['b']), at: String(k['at'] ?? '') })),
        allowed: rowsOf(x['allowed']).map((w): AllowedAddress => ({ id: num(w['id']), address: String(w['address'] ?? ''), holder: account(w['holder']), at: String(w['at'] ?? '') })),
      };
    },
    async closeLinkFlag(flag, as): Promise<Answer<null>> {
      const a = await rpcWrite(() => client.rpc('close_link_flag', { flag, as_: as }));
      return a.ok ? { ok: true, value: null } : a;
    },
    async removeKnownLink(a, b): Promise<Answer<null>> {
      const r = await rpcWrite(() => client.rpc('remove_known_link', { a, b }));
      return r.ok ? { ok: true, value: null } : r;
    },
    async allowDoorAddress(flag, address): Promise<Answer<null>> {
      const r = await rpcWrite(() => client.rpc('allow_door_address', { flag, address }));
      return r.ok ? { ok: true, value: null } : r;
    },
    async removeAllowedAddress(allowance): Promise<Answer<null>> {
      const r = await rpcWrite(() => client.rpc('remove_address_allowance', { allowance }));
      return r.ok ? { ok: true, value: null } : r;
    },
    async adminJobs(): Promise<AdminJobs | null> {
      /* A caller who is not an admin has no page (admin_jobs would refuse them); is_admin is the one way to ask. */
      if ((await read(() => client.rpc('is_admin'))).data !== true) return null;
      const rows = rowsOf((await read(() => client.rpc('admin_jobs'))).data);
      const at = (v: unknown): string | null => (typeof v === 'string' ? v : null);
      return {
        jobs: rows.map((x): AdminJob => {
          const start = at(x['last_start']);
          return { ...toJobRow(x), lastRun: at(x['last_status']) === null && start === null ? null : { status: String(x['last_status'] ?? ''), message: at(x['last_message']), at: start ?? '' },
            lastFind: at(x['found_at']) === null ? null : { at: String(x['found_at']), found: num(x['found']), mended: num(x['mended']) },
            behind: typeof x['behind'] !== 'number' ? null : { nights: x['behind'], now: x['behind_now'] === true } };
        }),
        vault: { functionsUrl: rows[0]?.['url_set'] === true, jobsKey: rows[0]?.['key_set'] === true },
      };
    },
    async adminAddressSet(): Promise<boolean | null> {
      /* admin_address_set answers null for a caller who is not an admin: no answer, not an unset address. */
      const d = (await read(() => client.rpc('admin_address_set'))).data;
      return typeof d === 'boolean' ? d : null;
    },
    async reportsPage(): Promise<ReportsPage | null> {
      /* A caller who is not an admin has no page (admin_reports would refuse them); is_admin is the one way to ask. */
      if ((await read(() => client.rpc('is_admin'))).data !== true) return null;
      const [reports, mail] = await Promise.all([read(() => client.rpc('admin_reports')), read(() => client.rpc('admin_failed_mail'))]);
      const r = isObject(reports.data) ? reports.data : {};
      const m = isObject(mail.data) ? mail.data : {};
      const id = (v: unknown): string | null => (typeof v === 'string' ? v : null);
      return {
        reports: rowsOf(r['reports']).map((x): AdminReport => ({
          id: num(x['id']), versionAct: String(x['versionAct'] ?? ''), post: String(x['post'] ?? ''), thread: id(x['thread']), section: String(x['section'] ?? ''), note: id(x['note']), at: String(x['at'] ?? ''),
          author: id(x['author']), words: String(x['words'] ?? ''),
          past: rowsOf(x['past']).map((d): PastDecision => ({ outcome: String(d['outcome'] ?? ''), until: id(d['until']), at: String(d['at'] ?? ''), note: String(d['note'] ?? '') })),
        })),
        reviews: rowsOf(r['reviews']).map((x): AdminReview => ({
          decision: num(x['decision']), post: String(x['post'] ?? ''), versionAct: String(x['versionAct'] ?? ''), thread: id(x['thread']), editedAt: String(x['editedAt'] ?? ''), author: id(x['author']), words: String(x['words'] ?? ''),
        })),
        failed: rowsOf(m['failed']).map((x): FailedMail => ({ id: num(x['id']), template: String(x['template'] ?? ''), account: String(x['account'] ?? ''), kind: x['kind'] === 'refused' ? 'refused' : 'failed', error: String(x['error'] ?? ''), at: String(x['at'] ?? '') })),
        moreReports: r['moreReports'] === true, moreReviews: r['moreReviews'] === true, moreFailed: m['moreFailed'] === true,
        waiting: num(m['waiting']), addressSet: m['addressSet'] !== false,
      };
    },
    async decideReport(report, outcomes) {
      const a = await rpcWrite(() => client.rpc('decide_report', { report, outcomes: outcomes.map((o) => ({ outcome: o.outcome, ...(o.until === undefined ? {} : { until: o.until }), ...(o.note === undefined ? {} : { note: o.note }) })) }));
      return a.ok ? { ok: true, value: { decisions: (Array.isArray(a.value) ? (a.value as unknown[]) : []).map((n) => num(n)) } } : a;
    },
    async decide(on, outcome, until, note) {
      const a = await rpcWrite(() => client.rpc('decide', { account: on.account ?? null, version_act: on.version ?? null, outcome, until: until ?? null, note: note ?? '' }));
      return a.ok ? { ok: true, value: null } : a;
    },
    async presenceBox(place): Promise<Presence> {
      const at = place.kind === 'thread' ? place.thread : place.kind === 'board' ? place.board : null;
      const d = (await read(() => client.rpc('presence_box', { in_kind: place.kind, in_place: at }))).data as Row | null;
      return toPresence(isObject(d) ? d : {});
    },
    async setPresenceHidden(character, hidden) {
      const a = await rpcWrite(() => client.rpc('set_presence_hidden', { in_character: character, hidden }));
      return a.ok ? { ok: true, value: a.value['hidden'] === true } : a;
    },
    async preferences(): Promise<Preferences> {
      const r = (await list(() => client.from('account_preferences').select('theme,mode,postbit,motion,smoke,contrast,text_size,tilt,effects,game_sound,game_volume,interface_sound,interface_volume,cues_closed,cues_followed,alerts_seen_at,settlement_seen,toasts,welcomed_at,tips,tips_seen,titlebar_from,titlebar_to,captions').limit(1)))[0];
      return r ? toPreferences(r) : DEFAULT_PREFERENCES;
    },
    async setPreferences(p) {
      const a = await rpcWrite(() => client.rpc('set_preferences', {
        theme: p.theme ?? null, mode: p.mode ?? null, postbit: p.postbit ?? null, motion: p.motion ?? null,
        smoke: p.smoke ?? null, contrast: p.contrast ?? null, text_size: p.textSize ?? null, tilt: p.tilt ?? null, effects: p.effects ?? null,
        game_sound: p.gameSound ?? null, game_volume: p.gameVolume ?? null, interface_sound: p.interfaceSound ?? null, interface_volume: p.interfaceVolume ?? null,
        toasts: p.toasts ?? null, toasts_default: p.toasts === null,
        titlebar_from: p.titlebarFrom ?? null, titlebar_to: p.titlebarTo ?? null, titlebar_default: p.titlebarDefault === true,
        captions: p.captions ?? null,
      }));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async closeCue(card) {
      const a = await rpcWrite(() => client.rpc('close_cue', { card }));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async followCue(card) {
      const a = await rpcWrite(() => client.rpc('follow_cue', { card }));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async seeWelcome() {
      const a = await rpcWrite(() => client.rpc('see_welcome'));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async seeTip(key) {
      const a = await rpcWrite(() => client.rpc('see_tip', { key }));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async skipTips() {
      const a = await rpcWrite(() => client.rpc('skip_tips'));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async resumeTips() {
      const a = await rpcWrite(() => client.rpc('resume_tips'));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async restoreTips() {
      const a = await rpcWrite(() => client.rpc('restore_tips'));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async replayTour() {
      const a = await rpcWrite(() => client.rpc('replay_tour'));
      return a.ok ? { ok: true, value: toPreferences(a.value) } : a;
    },
    async seeAlerts(at) {
      const a = await rpcWrite(() => client.rpc('see_alerts', { at }));
      return a.ok ? { ok: true, value: str(a.value['seen']) ?? at } : a;
    },
    async following(thread) {
      return (await read(() => client.rpc('following_thread', { in_thread: thread }))).data === true;
    },
    async follow(thread, on) {
      const a = await rpcWrite(() => client.rpc('follow_thread', { in_thread: thread, on_: on }));
      return a.ok ? { ok: true, value: a.value['following'] === true } : a;
    },
    async followed() {
      return (await list(() => client.from('my_followed_threads').select('thread,board,title,new_posts,newest_at').order('newest_at', { ascending: false }).limit(50)))
        .map((r): FollowedThread => ({ thread: r['thread'], board: r['board'], title: String(r['title'] ?? ''), newPosts: num(r['new_posts']), newestAt: String(r['newest_at']) }));
    },
    async alerts(before) {
      const r = await read(() => client.rpc('my_alerts', { before: before ?? null, most: ALERTS_PAGE }));
      return rowsOf(r.data).flatMap(toAlert);
    },
    async accountOpenedAt() {
      /* The caller's own, through a function and not the accounts table, which a screen never reads (0066). */
      const r = await read(() => client.rpc('my_account_opened'));
      const at = str(r.data);
      if (at === null) throw new Error('no account is open');
      return at;
    },
    async alertsUnread() {
      const r = await read(() => client.rpc('my_alerts_unread'));
      return toUnread(r.data);
    },
    async settlementMoved(id) {
      /* The caller's own ledger lines in one settlement, through a function (0076); no row is "moved none", for any id alike. */
      const r = await read(() => client.rpc('my_settlement_moved', { settlement: id }));
      const row = Array.isArray(r.data) ? (r.data[0] as Record<string, unknown> | undefined) : undefined;
      const at = row === undefined ? null : str(row['applied_at']);
      return row === undefined || at === null ? null : { count: Math.max(0, Math.floor(num(row['count']))), at };
    },
    async seeSettlement(endsAt) {
      const a = await rpcWrite(() => client.rpc('see_settlement', { ends_at: endsAt }));
      return a.ok ? { ok: true, value: str(a.value['seen']) ?? endsAt } : a;
    },
    /*
     * A page of the player's own log: each of its own views read newest first, at or before the cursor and a page long, then the
     * shares of the settlements read, whole (a page of rows at a time), and the page cut where the first full source ends
     * (engine/ui/data/log-page.ts). A page that would not move the cursor is read again at its one instant, every row there, a
     * page of rows at a time in an order that holds still. Every view answers from the caller's own rows alone.
     */
    async log(before) {
      const log = await readLogPage(readLogViews, before ?? null);
      const gives = await readGives(log.cards);
      return gives.length === 0 ? log : { ...log, gives };
    },
    /* What admins did to the player's own posts (`my_conduct_log`, 0340): the caller's own rows, newest first; an unknown outcome is no row. */
    async conductLog() {
      const d = (await read(() => client.rpc('my_conduct_log'))).data;
      return rowsOf(d).flatMap((r): ConductLogRow[] => {
        const outcome = r['outcome'];
        return outcome === 'hide' || outcome === 'hideUntilEdited' || outcome === 'unhide' || outcome === 'approve'
          ? [{ decision: num(r['decision']), outcome, versionAct: String(r['version_act']), post: String(r['post']), thread: String(r['thread']), at: String(r['at']) }] : [];
      });
    },
    /* A page of the log in one read (`log_page`, 0690): the server cuts it to the newest lines, older pages alike, so nothing is cut here. */
    async logPage(before): Promise<LogPage> {
      const d = (await read(() => client.rpc('log_page', { in_before: before, in_most: LOG_ROWS }))).data as Row | null;
      if (!isObject(d)) throw new ReadFailure('server');
      const sources: Row = isObject(d['sources']) ? d['sources'] : {};
      const first = toLogRead({
        crowd: rowsOf(sources['crowd']), ballots: rowsOf(sources['ballots']), pollCloses: rowsOf(sources['pollCloses']), moved: rowsOf(sources['moved']), trades: rowsOf(sources['trades']),
        ledger: rowsOf(sources['ledger']), wallet: rowsOf(sources['wallet']), cards: rowsOf(sources['cards']), packs: rowsOf(sources['packs']), playsOnMine: rowsOf(sources['playsOnMine']), writes: rowsOf(sources['writes']), draws: rowsOf(sources['draws']), wallsDrawn: rowsOf(sources['wallsDrawn']), saves: rowsOf(sources['saves']),
        setEnds: rowsOf(sources['setEnds']), caught: rowsOf(sources['caught']), ended: rowsOf(sources['ended']),
        infractions: rowsOf(sources['infractions']), bans: rowsOf(sources['bans']), duels: rowsOf(sources['duels']), falls: rowsOf(sources['falls']), groupMoves: rowsOf(sources['groupMoves']), reports: rowsOf(sources['reports']), appeals: rowsOf(sources['appeals']), cosmetics: rowsOf(sources['cosmetics']),
        ...(Array.isArray(sources['letters']) ? { letters: rowsOf(sources['letters']) } : {}), ...(Array.isArray(sources['pound']) ? { pound: rowsOf(sources['pound']) } : {}),
      }, rowsOf(d['shares']), await readBacks(rowsOf(sources['cards'])));
      /* The scored-as rows (`my_scored_as`) ride beside the sources, newest first; the column is `named_class` (a readable view column may not be `class_key`), and an older payload has none. */
      const firstRead: LogRead = Array.isArray(d['scoredAs'])
        ? { ...first, scoredAs: rowsOf(d['scoredAs']).map((r): ScoredAs => ({ settlement: num(r['settlement']), character: r['character'], classKey: String(r['named_class'] ?? ''), play: r['play'], card: r['card'], startsAt: r['starts_at'], endsAt: r['ends_at'] })) }
        : first;
      const log = assembleLog(firstRead, str(d['before']));
      const newest = d['newestSettlement'];
      return {
        newestSettlement: isObject(newest) ? { endsAt: String(newest['ends_at']), from: String(newest['from']) } : null,
        log, acts: rowsOf(d['acts']).map(toAct), states: toStates(rowsOf(d['states'])), people: rowsOf(d['people']).map(faceOf),
        threads: rowsOf(d['threads']).map(toThread), boards: rowsOf(d['boards']).map(toBoard), standings: Object.fromEntries(rowsOf(d['standings']).map((r) => [r['character'], num(r['standing'])])),
        turns: rowsOf(d['turns']).map(toTurn), season: isObject(d['season']) ? toSeason(d['season']) : null,
        ...(Array.isArray(d['gives']) ? { gives: rowsOf(d['gives']).map((r): LogGive => ({ box: r['box'], how: r['how'] === 'give' ? 'give' : 'spring', card: str(r['card']), gear: str(r['gear']) })) } : {}),
        ...(Array.isArray(d['heldSince']) ? { heldSince: rowsOf(d['heldSince']).map((r) => ({ character: r['character'], at: r['at'] })) } : {}),
      };
    },
    estimate() {
      if (lastEstimate && Date.now() < lastEstimate.until) return Promise.resolve(lastEstimate.answer);
      if (estimateInFlight) return estimateInFlight;
      let mine!: Promise<Estimate>;
      mine = (async () => {
        try {
          const a = await edge('estimate', {}, NOT_READ, true);
          if (!a.ok) throw new Error(a.error);
          const answer = toEstimate(a.value);
          const until = answer.freshAfter ? Date.parse(answer.freshAfter) : Number.NaN;
          // Still the ask in flight: the user has not changed since it was sent.
          if (estimateInFlight === mine) lastEstimate = Number.isNaN(until) ? null : { answer, until };
          return answer;
        } finally {
          if (estimateInFlight === mine) estimateInFlight = null;
        }
      })();
      estimateInFlight = mine;
      return mine;
    },
    async invites() {
      const rows = await list(() => client.from('my_invites').select('id,created_at,used,expires_at,expired').order('created_at', { ascending: false }));
      return rows.map((r): MyInvite => ({ id: r['id'], createdAt: r['created_at'], used: r['used'] === true, expiresAt: r['expires_at'] ?? null, expired: r['expired'] === true }));
    },
    createInvite: () => act({ action: 'createInvite' }, (r) => ({ invite: r['invite'], code: r['code'] })),
    reissueInvite: (invite) => act({ action: 'reissueInvite', invite }, (r) => ({ invite: r['invite'], code: r['code'] })),

    async settle({ request, action }: Unanswered): Promise<Answer<Settled>> {
      if (offline()) return notSent();
      const got = await send('act', { action: 'settle', request }, await bearer(), false);
      /* Only the function's own answer is the last word on a press (as `pressOnce` has it): a refused session or a gateway's answer says nothing of it. */
      if (got === null || (got.status < 500 && (got.status === 401 || !fromAct(got)))) return uncertain();
      const a = answered(got, LOST, false);
      if (!a.ok) return a;
      if (a.value['did'] === 'nothing') return { ok: true, value: { did: 'nothing' } };
      if (a.value['did'] !== 'landed') return uncertain();
      const answer = a.value['answer'] as Row;
      /* A press kept by another build of the page may name an action this one does not know: its answer is handed on as it came. */
      const map: (r: Row) => unknown = Object.hasOwn(PRESSES, action) ? PRESSES[action as PressAction].value : (r) => r;
      return tradeMove(async () => ({ ok: true, value: { did: 'landed', value: map(answer) } }));
    },
    startThread: (board, character, title, body, framing, poll) => press('startThread', { board, character, title, body, ...framed(framing), ...(poll ? { poll } : {}) }),
    post: (thread, character, body, quote, framing, poll) => press('post', { thread, character, body, ...(quote ? { quote } : {}), ...framed(framing), ...(poll ? { poll } : {}) }),
    edit: (post, character, body, poll) => press('edit', { post, character, body, ...(poll ? { poll } : {}) }),
    castBallot: (poll, character, picks) => press('castBallot', { poll, character, picks: [...picks] }),
    closePoll: (poll, character) => press('closePoll', { poll, character }),
    closePollAsAdmin: (poll) => press('closePollAsAdmin', { poll }),
    async pollBallots(poll, after) {
      const a = await rpcWrite(() => client.rpc('poll_ballots', { poll, before: after?.at ?? null, before_id: after?.act ?? null }));
      return a.ok ? { ok: true, value: { ballots: rowsOf(a.value['ballots']).map((b) => ({ act: b['act'] as Id, character: toCharacter(isObject(b['character']) ? b['character'] : {}, isObject(b['character']) ? b['character'] : undefined), picks: toPicks(b['picks']), at: String(b['at']) })), more: a.value['more'] === true } } : a;
    },
    spin: (origin, character, title, body, framing, at, board) => press('spin', { origin, character, title, body, ...framed(framing), ...(at ? { at } : {}), ...(board ? { board } : {}) }),
    apologize: (move, character, title, body, framing, board) => press('apologize', { move, character, title, body, ...framed(framing), ...(board ? { board } : {}) }),
    async spinPlaces(origin, character) {
      /* One read (spin_places, 0428): a failed read throws as the others do. */
      const d = (await read(() => client.rpc('spin_places', { origin, through: character }))).data;
      const boards = isObject(d) ? rowsOf(d['boards']) : [];
      return {
        default: isObject(d) && isText(d['default']) ? d['default'] : null,
        boards: boards.map((b) => ({ slug: String(b['slug']), name: String(b['name']), barred: b['barred'] === true, until: isText(b['until']) ? b['until'] : null })),
      };
    },
    react: (target, character, kind, opts) => press('react', { act: target, character, kind }, { keepalive: opts?.keepalive === true, leaves: true }),
    turn: (character, to, loudness, showFrom, showTo, thread) =>
      press('turn', { character, class: to, loudness, showFrom, showTo, ...(thread === undefined ? {} : { thread }) }),
    announceTurn: (character, thread, showFrom, showTo) => press('announceTurn', { character, thread, showFrom, showTo }),
    withdrawTurn: (character) => press('withdrawTurn', { character }),
    unmask: (character, thread, message) => press('unmask', { character, thread, message }),
    createCharacter: (name, cls, pronouns) => press('createCharacter', { name, class: cls, ...(pronouns === undefined ? {} : { pronouns }) }),
    async setProfile(character, title, signature, pipStyle, pronouns) {
      /* A null set keeps the stored one (set_profile, 0124). A set goes out normalized: the picker and the fake judge it trimmed and lowercased, as the act
         function sends createCharacter's, and set_profile lowers a set but refuses a space, in words that name no form. */
      const a = await rpcWrite(() => client.rpc('set_profile', { through: character, title, signature, pip_style: pipStyle, pronouns: pronouns === undefined ? null : normalizePronouns(pronouns) }));
      return a.ok ? { ok: true, value: await profileCharacter(a.value) } : a;
    },
    async setAvatar(upload: AvatarUpload) {
      const form = new FormData();
      form.append('character', upload.character);
      form.append('frames', JSON.stringify({ square: upload.squareFrame, portrait: upload.portraitFrame }));
      form.append('square', upload.square, 'square.webp');
      if (upload.portrait) form.append('portrait', upload.portrait, 'portrait.webp');
      const a = await edge('avatar', form, LOST);
      return a.ok ? { ok: true, value: await profileCharacter(a.value) } : a;
    },

    async wardrobe() {
      /* rpcWrite is the one rpc call that answers with the server's refusal words (a read() would throw them away); my_wardrobe writes nothing, so a lost answer costs only a look again. */
      const a = await rpcWrite(() => client.rpc('my_wardrobe'));
      return a.ok ? { ok: true, value: rowsOf(a.value).map((w): WardrobeItem => ({ gear: w['gear'], rarity: w['rarity'], held: num(w['held']), wornBy: Array.isArray(w['worn_by']) ? (w['worn_by'] as Id[]) : [] })) } : a;
    },
    async setOutfit(character, pieces) {
      const a = await edge('wardrobe', { action: 'setOutfit', character, pieces }, LOST);
      return a.ok ? { ok: true, value: { worn: num(a.value['worn']) } } : a;
    },
    async trophies(character, cursor) {
      /* A read of public facts about a character: the page is the same for everyone, and 50 awards to a page. */
      const d = (await read(() => client.rpc('trophies_of', { of_character: character, before: cursor?.before ?? null, before_id: cursor?.beforeId ?? null, most: TROPHIES_PAGE }))).data as Row | null;
      return { awards: rowsOf(d?.['awards']).map(toTrophyItem), more: d?.['more'] === true };
    },
    async beltLineage(trophy, cursor) {
      /* rpcWrite for its refusal words, as wardrobe does: "not a belt" is the server's answer to show. */
      const a = await rpcWrite(() => client.rpc('belt_lineage', { trophy_key: trophy, before: cursor?.before ?? null, before_id: cursor?.beforeId ?? null, most: REIGNS_PAGE }));
      return a.ok ? { ok: true, value: { reigns: rowsOf(a.value['reigns']).map((r): BeltReign => ({ award: r['award'], character: r['character'], name: r['name'], began: r['began'], ended: str(r['ended']), by: r['by'] })), more: a.value['more'] === true } } : a;
    },
    async showTrophies(character, awards) {
      const a = await edge('wardrobe', { action: 'showTrophies', character, awards }, LOST);
      return a.ok ? { ok: true, value: { shown: num(a.value['shown']) } } : a;
    },
    async randomEvent(character) {
      const a = await edge('wardrobe', { action: 'randomEvent', character }, LOST);
      if (!a.ok) return a;
      const e = isObject(a.value['event']) ? (a.value['event'] as Row) : null;
      if (e === null) return { ok: true, value: null };
      /* An outcome or rarity the client does not know, or an item that is not text, is no event it can show: a bad answer, never an event made up from it. */
      const outcome = e['outcome'];
      const rarity = str(e['rarity']);
      if ((outcome !== 'line' && outcome !== 'gear' && outcome !== 'card') || (rarity !== null && !(RARITIES as readonly string[]).includes(rarity)) || (e['item'] != null && typeof e['item'] !== 'string')) return refusal(NOT_READ);
      /* An answer from an edge function not yet deployed has no event rarity: it reads as common, as every event was before. */
      const eventRarity = str(e['eventRarity']) ?? 'common';
      if (!(RARITIES as readonly string[]).includes(eventRarity)) return refusal(NOT_READ);
      const lineKey = str(e['lineKey']);
      return { ok: true, value: { event: e['event'], outcome, item: str(e['item']), rarity: rarity as RandomEvent['rarity'], eventRarity: eventRarity as RandomEvent['eventRarity'], line: str(e['line']), ...(lineKey !== null ? { lineKey } : {}), character: e['character'] } };
    },
    async grantGear(character, gear, copies) {
      const a = await rpcWrite(() => client.rpc('grant_gear', { of_character: character, gear_key: gear, copies }));
      return a.ok ? { ok: true, value: { granted: num(a.value['granted']) } } : a;
    },
    async awardTrophy(trophy, character, line) {
      const a = await rpcWrite(() => client.rpc('award_trophy', { trophy_key: trophy, of_character: character, said: line ?? null }));
      return a.ok ? { ok: true, value: { award: a.value['award'] } } : a;
    },
    async reverseAward(award) {
      const a = await rpcWrite(() => client.rpc('reverse_award', { of_award: award }));
      return a.ok ? { ok: true, value: { reversed: a.value['reversed'] } } : a;
    },
    async makeTrophy(name, line, art, belt) {
      /* The picture is stored first, by the trophy-art function (an admin's alone), and make_trophy is given the key it answers; a kind that fails after leaves a file nobody names. */
      let key: string | null = null;
      let width: number | null = null;
      let height: number | null = null;
      if (art !== null) {
        const form = new FormData();
        form.append('file', art.file, 'art.webp');
        const stored = await edge('trophy-art', form, LOST);
        if (!stored.ok) return stored;
        key = str(stored.value['key']);
        /* A 200 with no key is no stored picture: a kind made without it would be pictureless, which is not what was asked. */
        if (key === null) return refusal(NOT_DONE);
        /* The size is the function's own reading of the file, never the client's number; a function that answers none (the release window) is no refusal, and the kind is then no sprite. */
        const w = stored.value['width'];
        const h = stored.value['height'];
        /* One number alone is no reading: the kind is smooth, and the stored file is no reason to refuse. */
        if (typeof w === 'number' && typeof h === 'number') { width = w; height = h; }
      }
      const a = await rpcWrite(() => client.rpc('make_trophy', { trophy_name: name, said: line, art_key: key, art_width: width, art_height: height, is_belt: belt }));
      return a.ok ? { ok: true, value: { trophy: a.value['trophy'] } } : a;
    },
    async trophyAwardFailures(cursor) {
      const a = await rpcWrite(() => client.rpc('trophy_award_failures', { before: cursor?.before ?? null, before_id: cursor?.beforeId ?? null, before_open: cursor?.beforeOpen ?? null, most: TROPHY_FAILURES_PAGE }));
      return a.ok ? { ok: true, value: {
        failures: rowsOf(a.value['failures']).map((f): TrophyAwardFailure => ({
          id: f['id'], move: str(f['move']), season: typeof f['season'] === 'number' ? f['season'] : null, at: f['at'], error: f['error'], trophy: str(f['trophy']), open: f['open'] === true,
          characters: Array.isArray(f['characters']) ? rowsOf(f['characters']).map((c) => ({ id: c['id'], name: c['name'], ...(typeof c['place'] === 'number' ? { place: c['place'] } : {}), given: c['given'] === true })) : null,
        })),
        more: a.value['more'] === true,
      } } : a;
    },
    async giveFailedAward(failure, character) {
      const a = await rpcWrite(() => client.rpc('give_failed_award', { failure, of_character: character }));
      return a.ok ? { ok: true, value: { award: a.value['award'] } } : a;
    },
    async adminAwards(cursor) {
      const a = await rpcWrite(() => client.rpc('admin_awards', { before: cursor?.before ?? null, before_id: cursor?.beforeId ?? null, most: ADMIN_AWARDS_PAGE }));
      return a.ok ? { ok: true, value: {
        awards: rowsOf(a.value['awards']).map((x): AdminAward => ({ award: x['award'], trophy: x['trophy'], name: x['name'], art: str(x['art']), sprite: spriteOf(x['sprite']), belt: x['belt'] === true, character: x['character'], face: avatarUrl(str(x['avatar_square'])), to: x['to'], by: x['by'], at: x['at'], line: str(x['line']), reversed: x['reversed'] === true })),
        kinds: rowsOf(a.value['kinds']).map((k): AdminKind => ({ key: k['key'], name: k['name'], belt: k['belt'] === true, made: k['made'] === true, art: str(k['art']), sprite: spriteOf(k['sprite']) })),
        more: a.value['more'] === true,
      } } : a;
    },
    async adminCharacterNamed(name) {
      const a = await rpcWrite(() => client.rpc('admin_character_named', { of_name: name }));
      return a.ok ? { ok: true, value: isObject(a.value) && typeof a.value['id'] === 'string' ? { id: a.value['id'], name: String(a.value['name']) } : null } : a;
    },

    subscribeThread(thread, l) {
      const onPoll = l.onPoll && pollHeard(l.onPoll);
      return join(`thread:${thread}`, ['act', 'tally', 'effect', 'surface', 'card_text', 'under', 'poll'], (event, p) => {
        if (event === 'act') l.onAct?.(toAct(p));
        else if (event === 'poll') { const e = toPollEvent(p); if (e) onPoll?.(e); }
        else if (event === 'under') l.onUnder?.(p['parent'], p['play'], toAct(p['act']));
        else if (event === 'surface') l.onSurface?.(p['play'], num(p['covered']));
        else if (event === 'tally') l.onTally?.(p['act'], (p['tally'] ?? {}) as Tally);
        else if (event === 'effect') l.onEffect?.(p['play'], p['saved_at']);
        else if (event === 'card_text') l.onText?.(p['play'], p['version']);
      }, l.onJoined);
    },
    subscribeBoard(board, l) {
      return join(`board:${board}`, ['row', 'moved', 'gone', 'changed'], (event, p) => {
        if (event === 'moved') { for (const stub of toStub(p)) l.onMoved?.(stub); }
        else if (event === 'gone') { if (typeof p['id'] === 'string') l.onGone?.(p['id']); }
        else if (event === 'changed') l.onChanged?.();
        else l.onRow?.(toThread(p));
      });
    },
    /* The index's own topic, `index`: one `board` event per board that changed, shaped as index_page's entry. */
    subscribeIndex(l) {
      return join('index', ['board'], (_event, p) => { l.onBoard?.(toBoardSummary(p)); });
    },
    /* The player's own channel, `account:<their id>` (supabase/migrations/0061_account_channel.sql lets only that account hear it). It is
       opened for the account signed in when this is called; a caller that follows sign-in changes subscribes again after one. */
    subscribeAccount(l) {
      let off: (() => void) | null = null;
      let closed = false;
      void (async () => {
        let id: string | undefined;
        try { id = (await client.auth.getSession()).data.session?.user.id; } catch { /* no session: nothing to hear */ }
        if (!id || closed) return;
        off = join(`account:${id}`, ['alert', 'self'], (event, p) => {
          if (event === 'self') { l.onSelf?.(); return; }
          l.onAlert?.({ id: p['id'], kind: p['kind'], sub: p['sub'] ?? null, act: p['act'] ?? null, character: p['character'] ?? null, at: p['at'], queuedMs: typeof p['queuedMs'] === 'number' && Number.isFinite(p['queuedMs']) ? p['queuedMs'] : null });
        });
      })();
      return () => { closed = true; off?.(); };
    },
    /* Plays beyond a post, and news, on `reach`: every signed-in player hears every one. A play's Act is the public one its thread carries; news is an update or an item of season news, as 0063 announces it. */
    subscribeReach(l) {
      return join('reach', ['effect', 'news', 'settled'], (event, p) => {
        if (event === 'news') l.onNews?.({ kind: p['kind'], sub: p['sub'] ?? null, act: p['act'] ?? null, at: p['at'], queuedMs: typeof p['queuedMs'] === 'number' && Number.isFinite(p['queuedMs']) ? p['queuedMs'] : null });
        else if (event === 'settled') l.onSettled?.({ id: String(p['id']), at: p['at'] });
        else l.onPlay?.(toAct(p));
      }, l.onJoined);
    },
  };
  return api;
}
