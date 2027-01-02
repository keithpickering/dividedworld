/**
 * KayfaApi: every read and action the engine's screens make, as one interface.
 *
 * The screens are written against this and nothing else; a backend implements it. Two do: the
 * Supabase adapter in the composition root (web/src/data/supabase.ts), the one place a Supabase
 * client lives ("Portable by construction"), and the in-memory backend beside this file
 * (engine/ui/data/fake.ts), which the stories, the unit tests and the end-to-end tests run on and
 * which refuses what the server refuses, in the same words.
 *
 * What it reads is only what the screens may know: public projections, and the signed-in
 * player's own rows (tools/check-web-reads.mjs holds the adapter to that list). Nothing here
 * answers from a private fact about anyone else: not who owns a character, not its class unless
 * its player made it public, not who reacted ("A response never proves a private fact").
 *
 * Aura is a whole number of hundredths of an orb, as the engine stores it (engine/rules/types.ts).
 * Times are ISO 8601 strings as the server sends them, except an estimate line's `at`, which is
 * epoch milliseconds as the estimate function sends it.
 */
import type { ProviderKey } from '../../rules/providers.ts';
import type { Attachment } from '../../rules/anchor.ts';
import type { PoundWaits, Quadrant, Span } from '../../rules/types.ts';
import type { PronounSet } from '../../rules/pronouns.ts';
import type { Piece } from '../../rules/cosmetics.ts';
import type { GiveLine, Item as TradeItem, Pick as TradePick, WantLine } from '../../rules/trades.ts';
import type { BeyondPost, Gift, Rarity, Reach, SetConditions } from '../../rules/cards.ts';
import type { AlertKind } from '../../rules/alerts.ts';
import type { Career } from '../../system/career.ts';
import type { HandoffFacts } from '../../system/meeting.ts';
import type { CrowdCounts, Stance } from '../../system/recap.ts';
import type { RecordKind } from '../profile/record.ts';
import type { JobRow } from '../../rules/jobs.ts';
import type { CaptionLevel } from '../audio/captions.ts';
import type { PictureWords } from '../../system/pictures.ts';

export type Id = string;

/* ------------------------------------------------------------------ failed reads ---- */

/**
 * Which kind a failed read was: `offline` (the browser said it had no network, so nothing was sent), `silent` (a request that never
 * got an answer, twice), `server` (the server answered, and not with what the screen can use). A 4xx that is not a refusal is `server`,
 * the same for a row that does not exist and a row the caller may not see ("A response never proves a private fact").
 */
export type FailureKind = 'offline' | 'silent' | 'server';

/** A read that failed; its message is the one plain sentence a screen shows, and its kind says which failure it was. */
export class ReadFailure extends Error {
  readonly kind: FailureKind;
  constructor(kind: FailureKind) {
    super('that could not be read right now; try again');
    this.name = 'ReadFailure';
    this.kind = kind;
  }
}

/** The kind of a thrown failure: a `ReadFailure`'s own, and `broken` for anything else (the page's own code). */
export function failureKind(e: unknown): FailureKind | 'broken' {
  return e instanceof ReadFailure ? e.kind : 'broken';
}

/* ------------------------------------------------------------------ answers ---- */

/** A refusal, in the server's own words, with the request field it names when it names one. */
export interface Refusal {
  readonly ok: false;
  readonly error: string;
  readonly field?: string;
  /**
   * Set when no answer came back from a write, so it may have gone through. A press of an action in ONCE is
   * sent again under its id where it can be, and carries `unanswered`, for `settle` to ask after. After any other
   * write the caller looks before it tries again (Acts are append-only, so a blind resend is a duplicate).
   */
  readonly uncertain?: true;
  /** Set when nothing left the device, or the server never ran the write: sending again cannot duplicate. */
  readonly notSent?: true;
  /** Set when the refusal is because the account is barred (a sign-in Auth refused as banned): the screen shows the bar's words, not this error. */
  readonly barred?: true;
  /** For an action of ONCE whose answer never came: the press to settle. */
  readonly unanswered?: Unanswered;
}

/** A press whose answer never came, and the id that asks after it. */
export interface Unanswered { readonly request: string; readonly action: string; readonly at: number }
/** What came of it. `value` is what the action itself answers with. */
export type Settled = { readonly did: 'landed'; readonly value: unknown } | { readonly did: 'nothing' };

/** The words of a write that never left the device. */
export const NOT_SENT = "You're offline, so this was not sent.";
/** The words of a write the server certainly did not run (mirrored in `supabase/functions/act/core.ts`). */
export const NOT_RUN = 'it did not go through; try again';
/** The words of an unexpected failure the server answers with (mirrored in `supabase/functions/act/core.ts`). */
export const BROKE = 'something went wrong. Try again';

/** The words of a lost answer; the adapter and the in-memory backend both say them. */
export const LOST_ANSWER = 'no answer came back, so this may have gone through: look before you try again';
/** What a screen says when `signOut` rejects: the player is still signed in, and the button is there to press again. */
export const SIGN_OUT_FAILED = 'Signing out could not be done right now; try again.';

/** The most threads `spunFrom` reads for one Act when no smaller limit is asked. */
export const SPUN_FROM_MAX = 200;

export type Answer<T> = { readonly ok: true; readonly value: T } | Refusal;

/* ---------------------------------------------------------------- search ---- */

/** The most matches a search counts: it counts to one past this, so `more` says whether there are others. */
export const SEARCH_COUNT_CAP = 1000;
/** The most posts of one thread a thread-result counts before it says "100+". */
export const SEARCH_MATCHES_CAP = 100;
/** A page of results: 1 to `SEARCH_PER_PAGE_MAX`, `SEARCH_PER_PAGE` when not asked. */
export const SEARCH_PER_PAGE = 20;
export const SEARCH_PER_PAGE_MAX = 50;
/** The most card marks a post result carries. */
export const SEARCH_CARDS_MAX = 8;

export type SearchSort = 'relevance' | 'newest' | 'oldest';

/** The filters of a search (search_posts, search_threads). An empty `q` is every post the other filters leave. */
export interface SearchQuery {
  readonly q: string;
  /** A character; one that has not debuted finds nothing, the answer a random id gets. */
  readonly author: Id | null;
  readonly board: Id | null;
  /** ISO times, inclusive; null for none. */
  readonly fromAt: string | null;
  readonly toAt: string | null;
  readonly titlesOnly: boolean;
  /** Null is the default: relevance with keywords, newest without. */
  readonly sort: SearchSort | null;
  /** Null is `SEARCH_PER_PAGE`. */
  readonly perPage: number | null;
}

/** Where the next page starts: the rank (null for newest and oldest), the time and the Act of the last result shown. */
export interface SearchCursor {
  readonly rank: number | null;
  readonly at: string;
  readonly act: Id;
}

/**
 * A page of results. `count` stops at one past `SEARCH_COUNT_CAP` and `more` says it did (so the line reads "More than 1,000"); for threads `more` is
 * also true when the count read only `searchRankPool` matches and left some, so `count` is "at least"; `pooled` says a
 * relevance search ranked only the newest `searchRankPool` matches; `next` is the cursor of the following page, null on the last. Threads by time read at
 * most `searchRankPool` matches a page, so a page may hold fewer than a page's worth, or none, and still have a `next`: Next goes on from the last match read.
 */
export interface SearchPage<T> {
  readonly count: number;
  readonly more: boolean;
  readonly pooled: boolean;
  readonly results: readonly T[];
  readonly next: SearchCursor | null;
}

/** One post that matched. `snippet` carries `<<` and `>>` around the matched words (`snippetParts`). */
export interface PostHit {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly act: Id;
  readonly thread: Id;
  readonly title: string;
  readonly board: Id;
  readonly boardSlug: string;
  readonly boardName: string;
  readonly seq: number;
  /** The page of the thread the post is on. */
  readonly page: number;
  readonly character: Id | null;
  readonly name: string | null;
  readonly createdAt: string;
  readonly snippet: string;
  /** The keys of the cards live on the post, at most `SEARCH_CARDS_MAX`. */
  readonly cards: readonly string[];
}

/** One thread that matched, once, with its best snippet. `matches` counts its matching posts to `SEARCH_MATCHES_CAP`; `matchesMore` says there were others. */
export interface ThreadHit {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly act: Id;
  readonly thread: Id;
  readonly title: string;
  readonly board: Id;
  readonly boardSlug: string;
  readonly boardName: string;
  readonly seq: number;
  readonly page: number;
  readonly character: Id | null;
  readonly name: string | null;
  readonly createdAt: string;
  readonly snippet: string;
  readonly cards: readonly string[];
  readonly matches: number;
  readonly matchesMore: boolean;
}

/** What suggest may be asked: the groups wanted (all three when omitted), a board to keep to, whether to leave out The System's board, and how many of each (1 to 10, default 5). */
export interface SuggestOptions {
  readonly kinds?: readonly ('threads' | 'characters' | 'boards')[];
  readonly board?: Id | null;
  readonly excludeSystem?: boolean;
  readonly most?: number;
}

export interface Suggestions {
  readonly threads: readonly { readonly id: Id; readonly title: string; readonly board: Id; readonly boardName: string }[];
  readonly characters: readonly { readonly id: Id; readonly name: string }[];
  readonly boards: readonly { readonly id: Id; readonly slug: string; readonly name: string }[];
}

/* ---------------------------------------------------------------- the instance ---- */

/** A picture's description, by the address a post shows it at. */
export interface PictureDescription extends PictureWords { readonly address: string }

/** The instance settings a screen reads (the screen_settings view): none of them a private fact. */
export interface ScreenSettings {
  /** The pronouns a character has when nobody said (`Settings.pronouns`, the setting `pronouns`): public, as a title is. */
  readonly pronouns: PronounSet;
  readonly postsPerPage: number;
  /** The text search configuration the search index is built in (`searchLanguage`); a screen never needs it but the view holds it. */
  readonly searchLanguage: string;
  /** How many of the newest matches a relevance search ranks (`searchRankPool`): the count line says "ranked among the newest N" from it. */
  readonly searchRankPool: number;
  /** A thread is HOT with at least this many replies in the last seven days. */
  readonly hotReplies: number;
  readonly editGrace: Span;
  /** The Pound's two waits (`Settings.poundWaits`); absent where the instance sets none. */
  readonly poundWaits?: PoundWaits;
  readonly reactionCap: number;
  readonly crowdPayEach: number;
  readonly crowdFloor: number;
  readonly crowdPayMost: number;
  readonly charactersPerPlayer: number;
  readonly invitesPerPlayer: number;
  readonly inviteLifetime: Span;
  readonly turnCooldown: Span;
  readonly walletCap: number;
  readonly postMaxLength: number;
  readonly titleMaxLength: number;
  /** The poll editor's bounds (`pollOptionsMax`, `pollQuestionMax`, `pollOptionMax`, `pollLastsMin`, `pollLastsMax`, in `screen_settings` from 0390). */
  readonly pollOptionsMax: number;
  readonly pollQuestionMax: number;
  readonly pollOptionMax: number;
  readonly pollLastsMin: Span;
  readonly pollLastsMax: Span;
  readonly registrationMode: 'open' | 'invite' | 'closed';
  readonly settlementLength: Span;
  /** Whether The System is switched on (`systemEnabled`, in `screen_settings` from 0442): the Strategy Guide draws its system-on or system-off passages by it. The instance's own switch, the same for every reader. */
  readonly systemEnabled: boolean;
  /** How long a season lasts (`seasonLength`, in `screen_settings` from 0442): the Strategy Guide says it in words. */
  readonly seasonLength: Span;
  /** How long a card set face down lasts from when it is set (`setLasts`, in `screen_settings` from 0156): the line for a card about to be set says when it would end. A back already set ends when its own `endsAt` says. */
  readonly setLasts: Span;
  /** The old voice's window in tokens (`oldVoiceWindow`, in `screen_settings` from 0353): the most a play may buy is the smaller of its own most and the window less `oldVoicePromptFloor`, so the length slider offers only lengths that fit. */
  readonly oldVoiceWindow: number;
  /** The least prompt, in tokens, a play leaves room for (`oldVoicePromptFloor`, in `screen_settings` from 0353). */
  readonly oldVoicePromptFloor: number;
  /** How often a page polls who is browsing it, in seconds; each poll is also the viewer's heartbeat. */
  readonly presencePollSeconds: number;
  /** How long after its last poll a mask stays listed: what "Who is online" says it counts. */
  readonly presenceWindow: Span;
  /** The numbers the instance's cards give the screens, by name (`Settings.cardSettings`). */
  readonly cardSettings: Readonly<Record<string, number>>;
  /**
   * The economy numbers the cards' rules read, as the server uses them now (0039_card_economy.sql), from the economy row an admin
   * tunes. A card's buy price is not here: it is its slot's (`KayfaApi.machine`). A key it lacks is the compiled economy's (`withCardEconomy`).
   */
  readonly cardEconomy: Readonly<Record<string, number>>;
  /**
   * The instance's economy row as the server holds it now (0073): the numbers a class's words state (the core loop design, section 6,
   * #57), so a description and a line with no numbers of its own say the number an admin has tuned. Settings, none of them a private
   * fact. A key it lacks is the compiled economy's (`economyNow`).
   */
  readonly economy: Readonly<Record<string, number>>;
  /**
   * Every member group's look, the ladder lowest first and then the groups moves confer (`group_kinds`, seeded from `Instance.groups`, 0128): the key a
   * character's `group` names, its name, a #rrggbb color and whether it is drawn striped. Public. The staff rung is a group like any other: a
   * staff character's `group` names it, and its name is the one the postbit's bar, the profile's Group row and the presence chip show.
   */
  readonly groups: readonly { readonly key: string; readonly name: string; /** What the rank bar says, singular; absent where the group has none and the bar says `name`. */ readonly badge?: string; readonly color: string; readonly stripe: boolean; /** True for the ladder's staff rung (`group_kinds.condition` = 'staff'), the group every staff character is in. */ readonly staff: boolean }[];
  /** The alert kinds that toast for a player who has not chosen (`Settings.toastDefaults`). */
  readonly toastDefaults: readonly AlertKind[];
  /** How long a toast stays, in milliseconds, where a world sets it (the boards fixture holds its toasts); absent, the HUD's six seconds. */
  readonly toastMs?: number;
}

/* ------------------------------------------------------------- public reads ---- */

export interface Board {
  readonly id: Id;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  /** The System's own board: only The System posts there; players react and spin. */
  readonly isSystem: boolean;
  /** The move in force that renamed this board (boards_now.move_act): its name and description above are that move's. Null when the board has none. */
  readonly moveAct: Id | null;
}

/** A board's name now and the name it had before any move, for words that name a board (a staff member's moderation log, the admin queue). */
export interface BoardName {
  readonly id: Id;
  readonly slug: string;
  readonly name: string;
  /** The board's own name, which a move in force has changed `name` from. */
  readonly was: string;
}

/** A board on the index: its threads and its latest Act. */
export interface BoardSummary extends Board {
  readonly threadCount: number;
  readonly lastAt: string | null;
  readonly lastCharacter: Id | null;
  readonly lastThread: Id | null;
  /** That thread's title, for the Last post column. */
  readonly lastTitle: string | null;
}

/** A thread as the list shows it (the thread_list view). */
export interface ThreadSummary {
  readonly id: Id;
  readonly board: Id;
  readonly title: string;
  readonly originActId: Id | null;
  readonly createdAt: string;
  /** When its latest Act was made; an edit does not bump a thread. */
  readonly lastAt: string;
  /** Its latest Act's seq: Acts are numbered from 1 in each thread. */
  readonly lastSeq: number;
  /** Its posts after the first: a card, a spin, an unmask, a tally and an edit are no reply. */
  readonly replies: number;
  readonly firstAct: Id | null;
  readonly firstCharacter: Id | null;
  readonly lastAct: Id | null;
  /** Null for The System's own Acts. */
  readonly lastCharacter: Id | null;
  readonly repliesThisWeek: number;
  /** The thread of the Act a spun thread was spun from, which the ORIGIN box subscribes to. Null when it was not spun, or the Act is in no thread. */
  readonly originThread: Id | null;
  /** Where the origin Act can be found, read with the row. Null when it was not spun, or the Act has no place to show. */
  readonly origin: OriginPlace | null;
}

/** Where an Act a play landed on can be found. */
export type PlaceOn =
  | { readonly kind: 'post'; readonly thread: Id; readonly title: string; readonly seq: number }
  | { readonly kind: 'update'; readonly act: Id; readonly title: string }
  | { readonly kind: 'character'; readonly id: Id; readonly name: string | null }
  | { readonly kind: 'thread'; readonly id: Id; readonly title: string }
  | { readonly kind: 'board'; readonly slug: string; readonly name: string };

/** A post's place: its thread, the thread's title and its place number. */
export type PostPlace = Extract<PlaceOn, { kind: 'post' }>;

/**
 * The key of a play place's cast-from post, named once so that no read of it is a property spelled `.from`, which tools/check-web-reads.mjs
 * takes for a database client's: read it as `place[PLAY_FROM]`.
 */
export const PLAY_FROM = 'from' as const;

/**
 * A report, its verdict, an appeal or its ruling as a spun thread's origin (thread_open, 0422). `spun` says which was spun: the ask or the answer. `ask` is the kind of the ask. `asker` is
 * the ask's character as acts_public shows it; `staff` the answer's character, null for an ask no one has answered. `punishment` is what an appeal is of (null for a report) and `group` a
 * move's group (null otherwise). `on` is the post the ask names (a report's post, an infraction's or a ban's infraction's post) or a move's own line, null where there is none.
 */
export interface AnswerPlace {
  readonly kind: 'answer';
  readonly spun: 'ask' | 'answer';
  readonly ask: 'report' | 'appeal';
  readonly asker: { readonly id: Id; readonly name: string };
  readonly staff: { readonly id: Id; readonly name: string } | null;
  readonly punishment: 'infraction' | 'ban' | 'move' | null;
  readonly group: string | null;
  readonly on: PostPlace | null;
}

/** Where a spun thread's origin can be found: an Act with a place number, an update, or a play and where it landed. */
export type OriginPlace = (
  | AnswerPlace
  | Extract<PlaceOn, { kind: 'post' | 'update' }>
  /** A poll, and a public ballot on one (0396): `on` is the poll's post. A secret ballot is no origin. */
  | { readonly kind: 'poll'; readonly question: string; readonly on: PostPlace }
  | { readonly kind: 'ballot'; readonly character: { readonly id: Id; readonly name: string }; readonly question: string; readonly on: PostPlace }
  /*
   * `card` is the card's key, null for a face-down set. `on` is null when the target cannot be placed. `from` is the post a play on a
   * character was cast from, and `at` the post the spin was pressed on (0351); each is null where the thread has none (a play on a post, a
   * thread or a board; a spin that named no post; a row from before the migration).
   */
  | { readonly kind: 'play'; readonly card: string | null; readonly on: PlaceOn | null; readonly from: PostPlace | null; readonly at: PostPlace | null }
) & (
  /** The board the origin's thread is on (0444), on every kind but an update, which is no post in a thread. */
  | { readonly kind: 'update' }
  | { readonly kind: 'post' | 'answer' | 'poll' | 'ballot' | 'play'; readonly board?: Id }
);

/** What `spinPlaces` answers. */
export interface SpinPlaces {
  readonly default: string | null;
  readonly boards: readonly { readonly slug: string; readonly name: string; readonly barred: boolean; readonly until: string | null }[];
}

export type ActKind = 'post' | 'spin' | 'card' | 'edit' | 'tally' | 'reveal' | 'unmask' | 'move' | 'move_end' | 'move_keep' | 'set' | 'take_back' | 'spring' | 'update' | 'card_end' | 'announce'
  /* The Mod Bots' Acts (supabase/migrations/0104 to 0109): meta acts like a card play, none a place in the thread (`seq` null). */
  | 'visit' | 'visit_join' | 'visit_end' | 'report' | 'report_verdict' | 'intercept' | 'infraction' | 'ban' | 'appeal' | 'appeal_ruling'
  /* A mask given up to the Pound, and one taken back (0540): each a place in the season's Pound thread, whose payload is empty. */
  | 'give_up' | 'reclaim'
  /* The adoption agency's ruling on a mask's file (0545): a place in the season's Pound thread, on the give-up it rules on, its payload a verdict and a line. */
  | 'placement'
  /* A persona passing over a summons (0830): an Act of the post's thread on the post, no place in the thread (`seq` null) and no words; its payload is empty. */
  | 'seen'
  /* A gift to a drive (0153): an Act of the drive's thread on its opening play, no place in the thread (`seq` null). */
  | 'donation'
  /* A surface's layer (0317): a draw adds strokes to a play, a wash by the post's character takes ink off. Acts of the play's thread on the play, no place in the thread (`seq` null), and no post to draw. */
  | 'draw' | 'wash'
  /* A poll (0395): a poll on a post, a ballot on a poll, and a close of a poll. Acts of the post's thread, no place in the thread (`seq` null). */
  | 'poll' | 'ballot' | 'poll_close'
  /* The post's author opening a present (design 1.4): an Act of the box's thread on the box, no place in the thread (`seq` null). It ends the box's play; its payload is `{ box, did, how, inside, gift, why }`: `did` is `landed`, `returned` or `given`, and `inside` names what the box held (`{ card }` or `{ gear }`) for every outcome; a card given that was renamed while the box waited adds `became`, the key the opener was given. */
  | 'open_gift';

/** A poll as the page draws it (`thread_page`'s `polls`, 0396): the poll's Act, its counts for each option, how many characters voted, when it ends, whether it has, and its close (an Act of kind `poll_close`) if one was written. */
export interface Poll {
  /** The post (or spin) the poll is on. */
  readonly post: Id;
  readonly act: Act;
  readonly counts: readonly number[];
  readonly voters: number;
  readonly endsAt: string;
  readonly closed: boolean;
  readonly close: Act | null;
  /** Whether any ballot was ever cast on it, a withdrawn one too (thread_page's `balloted`): an edit cannot change a poll that has one, though its voters may be none. */
  readonly balloted: boolean;
}

/** The live counts of a poll (the `poll` event, 0396's `poll_counts`): the same for every caller. */
export interface PollCounts {
  readonly poll: Id;
  readonly counts: readonly number[];
  readonly voters: number;
  readonly endsAt: string;
  readonly closed: boolean;
}

/**
 * A `poll` event: a poll's numbers (`PollCounts`) and `at`, the created_at of the ballot or close that made them. Events can arrive twice or out of order, so a listener
 * applies one only if its `at` is later than the last it applied for that poll (at a tie a closed one wins), and nothing replaces a closed poll's numbers: `closed` is final.
 * `pollHeard` is that rule.
 */
export interface PollEvent extends PollCounts {
  readonly at: string;
}

/** The ordering rule of the `poll` event, for one listener: the handler it returns passes an event on only when it is newer than the last one passed for its poll. */
export function pollHeard(apply: (e: PollEvent) => void): (e: PollEvent) => void {
  const last = new Map<Id, PollEvent>();
  return (e) => {
    const had = last.get(e.poll);
    if (had !== undefined) {
      const [a, b] = [Date.parse(e.at), Date.parse(had.at)];
      const later = Number.isNaN(a) || Number.isNaN(b) ? e.at > had.at : a > b;
      const ties = Number.isNaN(a) || Number.isNaN(b) ? e.at === had.at : a === b;
      if (had.closed || !(later || (ties && e.closed))) return;
    }
    last.set(e.poll, e);
    apply(e);
  };
}

/** A ballot of the caller's own (`my_ballots`, 0395): the poll it is on, its character, the picked indices (empty for a withdrawal) and when. */
export interface Ballot {
  readonly act: Id;
  readonly poll: Id;
  readonly character: Id;
  readonly picks: readonly number[];
  readonly at: string;
}

import type { PollDraft } from '../../rules/polls.ts';
export type { PollDraft };

/** A counted ballot a public poll lists (`voters` in thread_page, 0396): who, which options, when. A secret poll lists none. */
export interface PollVoter {
  readonly poll: Id;
  readonly act: Id;
  readonly character: Id;
  readonly picks: readonly number[];
  readonly at: string;
}

/** What a ballot or a close answers (`cast_ballot`, `close_poll`, `close_poll_as_admin`, 0395): the Act's projection, which on a secret poll names no one, and the poll's counts as they now stand. */
export interface PollWritten {
  readonly act: Act;
  readonly counts: PollCounts;
}

/** One ballot of a public poll's record (`poll_ballots`, 0396): the character with its public face, the picked indices (empty for a withdrawal) and when. */
export interface PollBallot {
  readonly act: Id;
  readonly character: Character;
  readonly picks: readonly number[];
  readonly at: string;
}

/** A page of a public poll's ballots, newest first, 50 at a time; `more` says an older page exists, whose cursor is the last ballot's `at` and `act`. */
export interface PollBallotsPage {
  readonly ballots: readonly PollBallot[];
  readonly more: boolean;
}

/** What a thread's page, and the origin of a spun thread, say of the polls on the posts they draw (0396). Each reads the same for every caller but `myBallots`, the caller's own. */
export interface PollParts {
  /** The current poll of each post drawn. */
  readonly polls: readonly Poll[];
  /** Each public poll's counted ballots with picks, newest first, 50 at most for each poll; a secret poll lists none. */
  readonly voters: readonly PollVoter[];
  /** The polls whose voters are more than the 50 listed: read the rest with `pollBallots`. */
  readonly votersMore: readonly Id[];
  /** The caller's own counted ballots on these polls, a secret one's and a withdrawal's too. */
  readonly myBallots: readonly Ballot[];
}

/**
 * A draw or a wash on a surface, as every reader sees it (`surface_acts`): the Act, whose payload holds a draw's `box` and `groups` or a wash's `cuts`; the grid of coats and a wash's takes are the server's own and are never sent. A draw read from the
 * surface carries `share`, the cells it holds painted now (2 tenths of a coat or more: what it costs the wall, and what the wash has not yet taken), and `places`, where each of its groups is attached in the post's current version (a group with no entry
 * is at its box spot, and one whose place is null has fallen there); a wash, and an Act just written, carry neither.
 */
export interface SurfaceAct extends Act {
  readonly share?: number;
  readonly places?: readonly { readonly grp: number; readonly place: Attachment | null }[];
}
/** A draw or a wash just written (`draw_on_surface`, `wash_surface`): the Act and how the surface stands with it. */
export interface SurfaceWritten extends SurfaceAct {
  /** The cells the layer covers now. */
  readonly covered: number;
  /** The ids of the live draws and washes, oldest first. */
  readonly live: readonly Id[];
}
/** What a surface holds that a page's read gives without its strokes (`thread_page`'s `surfaces`): the cells covered and the live Acts' ids. */
export interface SurfaceNow { readonly covered: number; readonly live: readonly Id[] }
/** A surface's live Acts (`surface_acts`), oldest first, with the cells covered and how many older draws are no longer live. */
export interface SurfaceActs { readonly covered: number; readonly acts: readonly SurfaceAct[]; readonly older: number }

/** A wall in a rewind's picture. `acts` is null as a thread's page carries it, not read yet: `rewindView` answers them. */
export interface SurfaceThen extends Omit<SurfaceActs, 'acts'> { readonly acts: readonly SurfaceAct[] | null }

/**
 * One gift on a drive's wall: who gave (a character, never a player), how much (hundredths) and when. What the drive kept and what arrived are not shown.
 * `name` is the giver's public name (characters_public), carried with the gift so the wall names a giver who never posted in the thread; null only
 * for a gift just heard on the channel, whose name the drive store reads next, or for a giver with no public name.
 */
export interface DriveGift {
  readonly id: Id;
  readonly character: Id | null;
  readonly name: string | null;
  readonly amount: number;
  readonly at: string;
}

/** A drive's total given and count of gifts, with its latest gifts, newest first (`drive_gifts`): a drive nobody gave to is zeros. */
export interface DriveGifts {
  readonly id: Id;
  readonly total: number;
  readonly count: number;
  readonly gifts: readonly DriveGift[];
}

/** The keyset cursor of a drive's wall: the `at` and `id` of the last gift shown. Gifts that share a time are told apart by id. */
export interface GiftCursor {
  readonly at: string;
  readonly id: Id;
}

/** The next page of a drive's wall (`drive_gifts_page`), newest first, and whether more follow. */
export interface DriveGiftsPage {
  readonly gifts: readonly DriveGift[];
  readonly more: boolean;
}

/** What `donate` answers the giver: the gift's Act and the giver's own balance after, which is no one else's to read. */
export interface Donated {
  readonly act: Act;
  readonly balance: number;
}

/** The `field` of the refusal `reportPost` answers at the account's open-report limit (errcode 53400). */
export const REPORT_LIMIT = 'limit';

/** An Act as every reader sees it (acts_public): the original and, where edited, what it shows now. */
export interface Act {
  readonly id: Id;
  /** Null for The System's own Acts (a tally, the reveal). */
  readonly character: Id | null;
  readonly kind: ActKind;
  readonly thread: Id;
  readonly targetActId: Id | null;
  /**
   * Null for an edit, which is a version of its post, and for a card, which is a tag on its post: neither is a place in the
   * thread, and a post's number is never moved by one. (A card played before that change keeps the number it was given.)
   */
  readonly seq: number | null;
  readonly createdAt: string;
  /**
   * `payload.forged`, on a post, spin or edit that quotes: the verdict, the posts whose quotes in its words are doctored (lowercase ids, sorted, each once), written once when the Act was and absent when
   * there is none. A version in History carries its own. `forgedList` (engine/bbcode/quoted.ts) reads it as a list; every screen that draws an Act's words hands it to `BbCode` and to `parse`.
   */
  readonly payload: Readonly<Record<string, unknown>>;
  readonly currentPayload: Readonly<Record<string, unknown>>;
  /**
   * On a post the page's read gives (`thread_page`, 0456): the post's current version, the id of its latest edit (through `acts_public`, a hidden edit included) or its own id where it has none. Edits are public Acts, so it is
   * the same for every reader and no private fact. A draw's tags name it (`anchor.version`); absent on an Act the page did not read as a post.
   */
  readonly version?: Id;
  readonly editedAt: string | null;
  /** Set only by an edit made after the grace period: what "Last edited" says. */
  readonly shownEditedAt: string | null;
  /**
   * Whether the version this Act shows now (a post's current one, an edit's own) is hidden by an admin (`acts_public.hidden`, 0340): its words are
   * then null in `payload` and `currentPayload`, and the screen draws the hidden note in their place. Absent reads as not hidden. A post's own row
   * says whether its *current* version is hidden; to read whether one version in its History is, the version's `payload.body` is null.
   */
  readonly hidden?: boolean;
  /** Whether any version of this post is hidden (`acts_public.any_hidden`, 0340): the predicate that empties a quote of it, so what a quote's hidden note stands on. Absent reads as no. */
  readonly anyHidden?: boolean;
  /**
   * Whether this post's current version quotes a post an admin hid and has no concealed body yet (`acts_public.concealing`, 0340): its words are null in `payload` and `currentPayload`
   * until the conceal job has written the layer that empties those quotes, a minute or so, and the screen says so plainly in their place. Absent reads as no.
   */
  readonly concealing?: boolean;
  /**
   * What the version this row's own `payload` is says, which History reads: a post's row is its original and an edit's row is the edit, and `hidden` and `concealing` above are about a post's
   * *current* version (`acts_public.payload_hidden`, `payload_concealing`, 0340). `payloadHidden`: an admin hid this version. `payloadConcealing`: this version quotes a post an admin hid and
   * its layer is not written yet. Neither is read from the words, which are null for both and for a body that is simply absent. Absent reads as no.
   */
  readonly payloadHidden?: boolean;
  readonly payloadConcealing?: boolean;
  /**
   * Set only on a card play whose first generation failed, which is then refunded and over (`acts_public.untaken`, 0149): public, the
   * same for every reader, and nothing of the refund rides with it. A play carrying it is not in force, as one with a `card_end` is not.
   */
  readonly untaken?: true;
  /**
   * Set only on a set (a card face down): when the server ends it if nothing springs it or takes it back first (`acts_public.ends_at`, 0156, the
   * `face_down` row's, stored when the card was set). Public and the same span for every back, so it names no card. A screen reads a back's end from
   * here and never adds the setting to when it was set: an admin's change to the setting moves no back already set.
   */
  readonly endsAt?: string;
}

/**
 * The author's own view of their hidden post (`my_hidden_version`, 0342): `hiddenUntilEdited` carries their own words, which only they can read, so they can edit them; `waiting`
 * is an edit that follows a second hide until edited, which an admin looks at before it shows again; it carries the edit's words too, so Edit can start from them. Null for anyone else and for a version that is not hidden
 * until edited.
 */
export type MyHiddenVersion =
  | { readonly status: 'hiddenUntilEdited'; readonly version: Id; readonly words: string; readonly forged?: readonly string[] }
  | { readonly status: 'waiting'; readonly version: Id; readonly words: string; readonly forged?: readonly string[] };
/* `forged` on either: that version's own verdict (its payload's `forged`), which the words are drawn with, as a version in History is. */

/* ------------------------------------------------------------------------------ a visit (the Mod Bots design, sections 6 and 7) ---- */

/** How heavy a charge is: the warn bar's bands (`Settings.warnBar.bands`). */
export type VisitBand = 'minor' | 'moderate' | 'severe';

/** One charge on a visit: the rule broken (in the glass's plain words, as the rule's catalog says it), its band, and what sent it. */
export interface VisitCharge {
  /** "Rule 2: No double posting", or the premise of a board; null where the visit's Act named none. */
  readonly rule: string | null;
  readonly ruleNumber: number | null;
  readonly band: VisitBand;
  /** What drew the charge: a rule broken, a report, a patrol, a tail (obstruction) or a backfired report. */
  readonly cause: 'rule' | 'report' | 'patrol' | 'tail' | 'backfire';
}

/**
 * What a visit asks of anyone who would talk it down. Never an answer: a quiz carries its question and its choices, a bribe its price
 * (hundredths), a distraction nothing (any card cast on the thread does it). A quiz whose question is still being written is `pending`: no question yet, and no answer ever.
 */
export type VisitChallenge =
  | { readonly kind: 'quiz'; readonly question: string; readonly choices: readonly string[] }
  | { readonly kind: 'quiz'; readonly pending: true }
  | { readonly kind: 'bribe'; readonly price: number }
  | { readonly kind: 'distraction' };

/** How a visit ended: filed (the points landed), intercepted (talked down), trapped (a card's trap sprang) or reversed (an admin). */
export type VisitOutcome = 'filed' | 'intercepted' | 'trapped' | 'reversed' | 'dropped';

export interface VisitEnd {
  readonly act: Id;
  readonly at: string;
  readonly outcome: VisitOutcome;
  /** The Act that ended it where one did: the interception, or the spring. */
  readonly byAct: Id | null;
  /** The words the end carries: the Mod's filing line (its own words, which may bluff), or the plain sentence the server wrote. */
  readonly line: string;
}

/** A post's latest visit as the page carries it (thread_page's `visits`). */
export interface Visit {
  readonly id: Id;
  readonly post: Id;
  /** The Mod's character. */
  readonly mod: Id;
  readonly at: string;
  /** When the visit files if nobody talks it down. */
  readonly endsAt: string;
  /** The Mod's arrival line, in its own voice. */
  readonly line: string;
  readonly charges: readonly VisitCharge[];
  readonly challenge: VisitChallenge;
  readonly end: VisitEnd | null;
  /** The ruling of the appeal heard on the infraction it filed (`thread_page`'s visits); absent where none was heard. */
  readonly ruling?: AppealVerdict;
  /** The visit's outcome posts on this page (`thread_page`'s `answers`), by time: each carries the visit's mark beside the visited post's. Empty where none. */
  readonly answers: readonly Id[];
}

/** What a visit's filing put on its author: the infraction Act's own facts. */
export interface VisitInfraction {
  readonly act: Id;
  readonly character: Id;
  readonly points: number;
  readonly band: VisitBand;
  readonly ruleNumber: number | null;
  readonly expiresAt: string;
  readonly at: string;
}

/**
 * How a visit went, from its Acts (read when its Lens tab opens): the report that sent it and the Mod's verdict, each attempt to talk it down,
 * its end, the infraction it filed and the appeal of it with its ruling. Each is an Act as every reader sees it.
 */
export interface VisitStory {
  readonly report: Act | null;
  readonly verdict: Act | null;
  /** Each `intercept` Act of this visit, oldest first. */
  readonly attempts: readonly Act[];
  readonly end: VisitEnd | null;
  readonly infraction: VisitInfraction | null;
  readonly appeal: Act | null;
  readonly ruling: Act | null;
  /** The points on the infraction's character's warn bar now, read with the story (`characters_public`); null with no infraction. */
  readonly warnPoints: number | null;
  /**
   * The posts a Mod wrote for this visit's outcomes (`visit_outcome_posts`, read for every ended visit): the filing's, a talk-down's, an appeal ruling's, each as the Act every reader sees, and the Act the outcome is about.
   * Acts and not ids so a row can show the post's words and link it by its seq, and the Lens needs no read of its own for where it stands; empty where none was posted or the read failed.
   */
  readonly outcomePosts: readonly { readonly kind: 'filed' | 'intercepted' | 'ruling'; readonly about: Id; readonly post: Act }[];
}

/** What `intercept` answers: the attempt's Act, whether it worked, and the character's tail where it did not. */
export interface InterceptResult {
  readonly act: Id;
  readonly succeeded: boolean;
  readonly tailUntil: string | null;
}

/** The three verdicts a report can draw (`report_verdict`): a visit, dismissed, or a backfire onto the reporter's latest post. */
export type ReportVerdict = 'visit' | 'dismissed' | 'backfire';

/** Why a report's price went back (`report_refunds.why`): its judgment failed, it was never judged, or it was judged a visit and none opened. */
export const REPORT_REFUNDS = ['failed', 'stale', 'veiled', 'visited'] as const;
export type ReportRefund = (typeof REPORT_REFUNDS)[number];
/** A report or an appeal, its answer and the punishment an appeal is of: what `exchange` reads. */
export interface Exchange {
  readonly ask: Act;
  readonly answer: Act | null;
  readonly punishment: Act | null;
}

/** A `visit` verdict that opened no visit, and why: the post's author was hidden, or the post was already visited on that charge. */
export type NoVisit = Extract<ReportRefund, 'veiled' | 'visited'>;

/** What a report answers (the staff function's player door): the report's Act, the Mod's verdict and its line (its own words, which may bluff), and the visit it started. */
export interface ReportResult {
  readonly report: Id;
  /** Null where the report was heard and the answer was not carried back: the report is public, and its verdict is in the thread. */
  readonly verdict: ReportVerdict | null;
  readonly line: string;
  readonly visit: Id | null;
  /** The price back for a visit verdict that opened no visit (the post's author hidden, or the post already visited on that charge); null otherwise. */
  readonly refund: { readonly why: NoVisit; readonly amount: number } | null;
  /** The verdict's Act (the one a spin from this report names); null where the report was heard and the answer's Act was not carried back. */
  readonly answer: Id | null;
}

/** An appeal's four rulings (`appeal_ruling`). */
export type AppealVerdict = 'overturned' | 'upheld' | 'reduced' | 'increased';

/** What an appeal answers: the appeal's Act, the ruling and its line (the hearer's own words), the points it moved, and what came back. */
export interface AppealResult {
  readonly appeal: Id;
  readonly verdict: AppealVerdict | null;
  readonly line: string;
  readonly pointsDelta: number;
  /** Hundredths that went back (an overturned appeal); 0 otherwise. */
  readonly refunded: number;
  /** The ruling's Act (the one a spin from this appeal names); null where it was not carried back. */
  readonly answer: Id | null;
}

/** The state a card's effect has saved on one play, and when: what every reader loads, the post author's version. */
export interface EffectState {
  readonly state: unknown;
  readonly savedAt: string;
}

/**
 * One row of a post's tails (`post_tails`, supabase/migrations/0149_card_writes.sql): what a writing card's play made for one version of its post.
 * Every row of every writing play on the post, in version order then play order, and the same for every reader: `text` is the generated words,
 * and on a `waiting` row the words so far, which only grow (null where `failed`, where a waiting job has no words yet, and where an admin has
 * hidden the version, whose words the text may repeat: 0532); `failed` is a flag and never the predicate; `waiting` is a job queued for a
 * version that has no finished row yet (`createdAt` null), so a row with `text` is finished only where `waiting` is false. The version is the post's own Act or
 * an edit of it.
 */
export interface Tail {
  readonly post: Id;
  readonly play: Id;
  readonly version: Id;
  readonly text: string | null;
  readonly failed: boolean;
  readonly waiting: boolean;
  readonly createdAt: string | null;
}

/** A crop frame, in fractions of the picture it was cut from. */
export interface Frame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A debuted character, as anyone sees it: its name and its public profile. */
export interface Character {
  readonly id: Id;
  readonly name: string;
  readonly title: string;
  readonly signature: string;
  /** A URL, or null when it has no avatar. */
  readonly avatarSquare: string | null;
  readonly avatarPortrait: string | null;
  readonly squareFrame: Frame | null;
  readonly portraitFrame: Frame | null;
  /** How tall its portrait is as a multiple of its width, 1 to 2 (character_profiles.portrait_tallness); null for an avatar written before it was kept, or none. */
  readonly portraitTallness: number | null;
  /** The pieces it wears, in layer order (gear_worn, public by character). Empty without a portrait. */
  readonly outfit: readonly Piece[];
  /** The awards its postbit shows in the order its player chose, then each belt it holds (`profile_projection`'s `trophies`). Empty where a read carries none. */
  readonly trophies: readonly ShownTrophy[];
  readonly pipStyle: string;
  /** Its pronouns (character_profiles.pronouns, public like a title): copy about this one character is written with them. A character with no profile row, or whose set a read did not carry (`pronounsUnread`), has the engine's it/its. */
  readonly pronouns: PronounSet;
  /** Set only when a read gave this character's profile row without its set: `pronouns` is then the engine's it/its for display only, and is never offered for saving, so a save cannot overwrite the set the player chose. A character with no profile row at all is not marked: nothing is stored to overwrite. */
  readonly pronounsUnread?: true;
  /** The first day of the month it debuted, "2026-10-01": the month and never the time ("Joined Oct 2026"). */
  readonly joined: string;
  /** Set only for a staff character (a persona or the developer): the instance's key for it. A staff member is known to be staff, signed in or not. */
  readonly staff?: string;
  /** The office a staff character holds now (characters_public). The Boss is shown an Administrator bar and a Mod Bot a Moderator bar; a member or a benched persona has none, and neither has the developer persona (the Updates page's author). Set with `staff`. */
  readonly office?: Office;
  /** The key of the group it is in now (characters_public's `group`, 0128): the look is in `ScreenSettings.groups`. */
  readonly group: string;
  /** The points on its warn bar now (characters_public, carried by a thread's page and by `characters`); absent when it has none. */
  readonly warnPoints?: number;
  /** When its ban ends (characters_public, carried by a thread's page and by `characters`); absent when it is not banned. A ban holds only this character, and ends by itself at that time. */
  readonly bannedUntil?: string;
  /** When the ban from its full warn bar ends (`bar_full_until`, carried by a thread's page and by `characters`); absent while no such ban runs (a ban a card laid leaves it absent), and when `characters` could not read it. */
  readonly barFullUntil?: string;
  /** When a lockout from the thread the page is for ends (`thread_page`'s `locked_until`, a public fact about the character there); absent when it is not locked out. A lockout holds only this character, in that thread, and ends by itself or by an admin. */
  readonly lockedUntil?: string;
}

/** An office a staff character holds (0082). `waiting` is never shown on a character (a persona that has not debuted is in no public list); `developer` is the developer persona's, which holds no office, and `agency` the adoption agency's (0553), which holds none either and has no badge; `anonymous` is the stand-in's, shown for a post whose author a card has hidden, and holds no badge either. */
export type Office = 'boss' | 'mod' | 'member' | 'benched' | 'waiting' | 'developer' | 'agency' | 'anonymous';

/** A sprite's size in its own pixels, each a whole number from 1 to 16; it is drawn at a whole scale (engine/ui/postbit/postbit.css). */
export interface TrophySprite {
  readonly width: number;
  readonly height: number;
}

/**
 * One standing award as a screen shows it. `trophy` is the kind's key: an instance's own kind draws its art from the instance's UI by it, and `art` is the URL of a
 * picture an admin made (the `trophies` bucket), null for an instance's kind. `held` is whether a belt is held now; false for a trophy that is no belt.
 */
export interface ShownTrophy {
  readonly award: Id;
  readonly trophy: string;
  readonly name: string;
  readonly art: string | null;
  readonly belt: boolean;
  readonly held: boolean;
  /** The picture's size in its own pixels where it is a sprite (drawn at a whole scale), null where it is not. */
  readonly sprite: TrophySprite | null;
}

/** An award on a character's trophies page: what its postbit shows, and the words it was given with (`trophies_of`). Never which admin. */
export interface TrophyItem extends ShownTrophy {
  /** The words it carries: the award's own, else the kind's while the reign has no end; null for none, as for a past reign given with no words of its own. */
  readonly line: string | null;
  readonly at: string;
  /** When the reign ended: the instant of the next standing award of the same belt; null for a belt held now and for a trophy that is no belt. */
  readonly ended: string | null;
  /** Who gave it, in plain words ("the season", "a met demand", "an admin", or the Boss's name). */
  readonly by: string;
  /** The season's number for a season's place; null for any other award. */
  readonly season: number | null;
  /** The move that gave it, for the Boss's award and a met demand's: its Act, its thread and its number there (the address of a post); null for any other award. */
  readonly move: TrophyMove | null;
  /** Whether the character's posts show this award (its own choice, which a post makes public); false for a past reign, which no post shows even where it was chosen. */
  readonly shown: boolean;
}

/** A move's Act and where it stands: `/t/<thread>#post-<seq>`. Public, as every move is. */
export interface TrophyMove {
  readonly act: Id;
  readonly thread: Id;
  readonly seq: number;
}

/** How many awards a page of `trophies` holds. */
export const TROPHIES_PAGE = 50;

/** A page of a character's standing awards, newest first; `more` is whether older ones remain. */
export interface TrophyPage {
  readonly awards: readonly TrophyItem[];
  readonly more: boolean;
}

/** Where a page of trophies continues from: the last award of the page before it, by its instant and id (`trophies_of`'s `before` and `before_id`). */
export interface TrophyCursor {
  readonly before: string;
  readonly beforeId: Id;
}

/** One reign of a belt: its holder and when it began and ended (null for the holder now). */
export interface BeltReign {
  readonly award: Id;
  readonly character: Id;
  readonly name: string;
  readonly began: string;
  readonly ended: string | null;
  /** How the reign began, in the words `TrophyItem.by` uses ("<Name>, the Boss", "an admin"); never which admin. */
  readonly by: string;
}

/** How many reigns a page of `beltLineage` holds. */
export const REIGNS_PAGE = 20;

/** A page of a belt's reigns, newest first; `more` is whether earlier ones remain. */
export interface BeltPage {
  readonly reigns: readonly BeltReign[];
  readonly more: boolean;
}

/** Where a page of reigns continues from: the last reign of the page before it, by when it began and its award (`belt_lineage`'s `before` and `before_id`). */
export interface BeltCursor {
  readonly before: string;
  readonly beforeId: Id;
}

/** A gear the player holds: how many copies, its rarity, and which of the player's own characters wear it (`my_wardrobe`). Private to the player. */
export interface WardrobeItem {
  readonly gear: string;
  readonly rarity: Rarity;
  readonly held: number;
  readonly wornBy: readonly Id[];
}

/** What a Random Event gave: `line` is the words it said (an instance's `events.lines` text, with `{item}` still in it for the dialog to fill), `lineKey` which line, `item` the gear or card found, for an outcome of gear or card. */
export interface RandomEvent {
  readonly event: Id;
  readonly outcome: 'line' | 'gear' | 'card';
  readonly item: string | null;
  /** The found item's own rarity (null for a line); the event's is `eventRarity`. */
  readonly rarity: Rarity | null;
  /** The event's own rarity, how rare the happening was, beside `rarity`, the item's. Never below the item's; common for a plain line. */
  readonly eventRarity: Rarity;
  readonly line: string | null;
  readonly lineKey?: string;
  readonly character: Id;
}

/** An award that could not be written, kept for an admin to give by hand (`trophy_award_failures`). */
export interface TrophyAwardFailure {
  readonly id: Id;
  /** The move's Act for a met demand's; null for a season's. */
  readonly move: Id | null;
  readonly season: number | null;
  readonly at: string;
  readonly error: string;
  readonly trophy: string | null;
  /** Whether an award is still owed: no character has had it from an admin yet, one has not, or the characters cannot be read now. A failure with every character given is closed. */
  readonly open: boolean;
  /** Who the trophy was for, where that can be read now (null where it cannot), and whether an admin has given each theirs by hand (`give_failed_award`). */
  readonly characters: readonly { readonly id: Id; readonly name: string; readonly place?: number; readonly given: boolean }[] | null;
}

/** How many failed awards a page of `trophyAwardFailures` holds. */
export const TROPHY_FAILURES_PAGE = 50;

/** A page of the failed awards, the unresolved first and each group newest first; `more` is whether later ones remain. */
export interface TrophyAwardFailuresPage {
  readonly failures: readonly TrophyAwardFailure[];
  readonly more: boolean;
}

/** Where a page of `trophyAwardFailures` continues from: the last failure of the page before it, by its instant, id and whether it was open. */
export interface TrophyAwardFailuresCursor {
  readonly before: string;
  readonly beforeId: Id;
  readonly beforeOpen: boolean;
}

/** A trophy kind as the admin page's choice lists it (`admin_awards`'s `kinds`): `made` is whether an admin made it, `art` the picture's URL for an admin's kind (null for the instance's). */
export interface AdminKind {
  readonly key: string;
  readonly name: string;
  readonly belt: boolean;
  readonly made: boolean;
  readonly art: string | null;
  /** As ShownTrophy's. */
  readonly sprite: TrophySprite | null;
}

/** One award as the admin page lists it: to which character, in what words it was given, and whether it was taken back (a taken-back award stays listed, marked). Never which admin. */
export interface AdminAward {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly award: Id;
  readonly trophy: string;
  readonly name: string;
  readonly belt: boolean;
  readonly art: string | null;
  /** As ShownTrophy's. */
  readonly sprite: TrophySprite | null;
  readonly character: Id;
  readonly to: string;
  /** Who gave it, in plain words ("an admin", "a met demand", the Boss's name). */
  readonly by: string;
  readonly at: string;
  readonly line: string | null;
  readonly reversed: boolean;
}

/** How many awards a page of `adminAwards` holds. */
export const ADMIN_AWARDS_PAGE = 20;

/** A page of recent awards, newest first, with every kind there is; `more` is whether older ones remain. */
export interface AdminAwardsPage {
  readonly awards: readonly AdminAward[];
  readonly kinds: readonly AdminKind[];
  readonly more: boolean;
}

/** Where a page of `adminAwards` continues from: the last award of the page before it, by its instant and id. */
export interface AdminAwardsCursor {
  readonly before: string;
  readonly beforeId: Id;
}

/** A character's season standing and its place, as a page of the standings lists it (standings_page). */
export interface Standing {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly character: Id;
  readonly name: string;
  /** Hundredths. */
  readonly standing: number;
  /**
   * Ties share a place, and the next standing takes the next place (dense, #453). Only a standing above zero is placed: a standing of 0 or below is
   * `null`, unplaced (#492), as the season's results list it.
   */
  readonly place: number | null;
  /** It waits in the Pound now (`current_standings.in_pound`, a public fact); only the season page's standings say so, and it is absent where it does not. */
  readonly inPound?: true;
}

/** A character's standing, its place and how many characters have debuted (`standing_place`). */
export interface StandingPlace {
  /** Hundredths. */
  readonly standing: number;
  /** Ties share a place, and the next standing takes the next place (dense, #453); `null` for a standing of 0 or below, unplaced (#492). */
  readonly place: number | null;
  readonly of: number;
}

export interface Season {
  readonly id: number;
  readonly number: number;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly turnsThread: Id | null;
  readonly revealAct: Id | null;
}

/** A class a character's player made public, as of its date (class_reveals). */
export interface ClassReveal {
  readonly act: Id;
  readonly character: Id;
  readonly class: string;
  readonly at: string;
  readonly via: 'act' | 'debut' | 'turn';
  readonly thread: Id;
}

/** An announced Turn (turns_announced); `was` only when the Turn named its old class, as of the Turn and never since when (#23). */
export interface TurnAnnounced {
  readonly act: Id;
  readonly character: Id;
  readonly at: string;
  readonly was: string | null;
}

/** An adoption out of the Pound (`placements_public`): a class shown before it is out of date, as an announced Turn makes one. The Act is public and says who was placed, never with whom. */
export interface Placement {
  readonly act: Id;
  readonly character: Id;
  readonly at: string;
}

/** What a character has done in public, counted. */
export interface CharacterCounts {
  readonly posts: number;
  /** The threads it started with an opening post; a spun one counts in `spins`. Posts counts the opening posts too. */
  readonly threads: number;
  readonly spins: number;
  readonly cards: number;
}

/** A reaction tally: each kind's count, never who left it. */
export type Tally = Readonly<Record<string, number>>;

/* ------------------------------------------------------------------- the moves ---- */

/** What a machine move's slot sells (a card's key or a pack's), and its price in hundredths as the move landed: `was` the admins' own and `price` the one the move set, both null where the move has no stamp or has not landed. */
export interface MoveSlot {
  readonly card: string | null;
  readonly pack: string | null;
  readonly was: number | null;
  readonly price: number | null;
}

/** A condition on public Acts that ends a move when it is met (engine/system/demands.ts is the catalog of kinds and their plain words). */
export interface Demand {
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
}

/**
 * How far a move's demand had come when the tick last counted it (move_progress, admin_queue): the tick stores its count on the move, so
 * a page read costs nothing in the board's size, and the count may be minutes old. `checkedAt` is when it was counted, and null when it
 * has not been counted yet, in which case the numbers are 0 of 0 and a screen shows none. `error` is set when the demand could not be
 * read, in which case the count is 0 of 0 too.
 */
export interface DemandProgress {
  readonly done: number;
  readonly of: number;
  readonly met: boolean;
  readonly checkedAt: string | null;
  readonly error?: string;
}

/**
 * A move in force as its board shows it: the Boss's `move` Act, its top three reactions and the progress of its demand. The label
 * and the words of the demand are not here; they come from the engine's catalogs by `kind` (engine/system/moves.ts, demands.ts),
 * never from the Boss's own text.
 */
export interface MoveNotice {
  readonly act: Id;
  readonly thread: Id;
  /** The Boss who made it, as a character (null if the Act somehow has none). */
  readonly character: Id | null;
  /** The office its staff character held when it landed (`payload.office`, stamped by `write_staff_act`, 0137); absent on a move from before the stamp, which is read as the Boss's. */
  readonly office?: 'boss' | 'mod';
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  /** Null for a move that asks nothing. */
  readonly demand: Demand | null;
  /** The Boss's own words for it (its stock line or, later, its micro-event line): shown as the Boss's, never as the glass's. */
  readonly body: string;
  readonly expiresAt: string | null;
  readonly landedAt: string;
  /** Null for a move with no demand. */
  readonly progress: DemandProgress | null;
  /** The three kinds with the most reactions, most first; a kind with none is left out. */
  readonly reactions: readonly { readonly kind: string; readonly count: number }[];
}

/** STUB (the move band, Task 2): a move as `moves_now` answers it: what it is now, ended or in force (docs/plans/2026-12-17-move-band-design.md). */
export interface MoveNow {
  readonly act: Id;
  readonly seq: number;
  readonly thread: Id;
  readonly character: Id | null;
  readonly office: 'boss' | 'mod' | null;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly demand: Demand | null;
  readonly landedAt: string;
  readonly expiresAt: string | null;
  readonly progress: DemandProgress | null;
  readonly end: (MoveEnd & { readonly act: Id; readonly progress: DemandProgress | null }) | null;
  readonly keep: { readonly act: Id; readonly character: Id; readonly at: string } | null;
}

/** A board a character is barred from posting on (`bars_now`, carried by `my_characters.bars`): the move that bars it, the group that move put it in, and when the bar ends if nothing ends it sooner (null: no end is set). */
export interface Bar {
  readonly board: Id;
  readonly move: Id;
  readonly group: string;
  readonly expiresAt: string | null;
}

/** One apology a character wrote to a move (`my_apologies`): `pending` until the move's staff member rules, then `accepted` or `rejected`; `returned` when the judgment failed or none came in time, and the next may be written at once. */
export interface Apology {
  readonly move: Id;
  readonly state: 'pending' | 'accepted' | 'rejected' | 'returned';
  readonly at: string;
  /** When the next apology to this move may be written (an ISO time); null for a returned one. */
  readonly nextAt: string | null;
}

/** The most reactions a move's notice shows. */
export const NOTICE_REACTIONS = 3;

/** How a landed move ended (moves_log). */
export interface MoveEnd {
  readonly why: 'met' | 'expired' | 'reversed' | 'superseded' | 'spent' | 'unmet' | 'overturned';
  /** `tick`, `admin`, `boss` (the new Boss's review), `inheritance` (the review never came) or `handover`. */
  readonly by: string;
  readonly at: string;
}

/** One landed move of a staff member's, as its moderation log lists it. */
export interface MoveLogRow {
  readonly act: Id;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly demand: Demand | null;
  readonly expiresAt: string | null;
  /** When it landed. */
  readonly at: string;
  readonly thread: Id;
  /** Null while it is in force. */
  readonly end: MoveEnd | null;
  /** The staff key of the Boss that keeps it after a handover (a review's keep), or null. */
  readonly keptBy: string | null;
  /**
   * For a Mod's visit, a report it judged, an appeal it heard or a request it ruled on (`kind` 'visit', 'report', 'appeal' or 'request', whose `params` say the post's number and the plain facts): how it
   * ended (a visit's outcome, a report's verdict, an appeal's ruling), null while a visit is open. For a request (`params`: thread, title, post, ruling, by, ruled, lapses_at, move_kind; the request post's number,
   * its first ruling, the office that ruled, and the current one) it is the later ruling of a request that was passed on ('fulfill', 'reject' or 'lapsed'), null while it waits and on a request ruled at once. Absent on a move.
   */
  readonly outcome?: string | null;
}

/** Where the next page of a moderation log starts: the last row's time and Act, as the page was ordered by them. */
export interface MovesCursor {
  readonly at: string;
  readonly act: Id;
}

/** A page of a staff member's moves, newest first. `older` is the cursor for the next page; null when nothing older is left. */
export interface MovesLog {
  readonly rows: readonly MoveLogRow[];
  readonly older: MovesCursor | null;
}

/** Moves to a page of a moderation log. */
export const MOVES_LOG_PAGE = 20;

/** A staff member's in-character profile, the latest version (staff_profile_now): what it says about itself, and it may bluff. */
export interface StaffProfile {
  readonly staff: string;
  readonly at: string;
  readonly interests: readonly string[];
  /** Characters it named, public ones. */
  readonly favorites: readonly Id[];
  readonly mood: string;
  readonly signature: string;
}

/** One day of a staff member's crowd response (`staff_days_crowd`): a plain record of the counts and the stance, plus the persona's own words in `reason`, which may bluff. */
export interface CrowdDay {
  /** When the day's meeting was (an ISO instant). */
  readonly slot: string;
  readonly counts: CrowdCounts;
  /** `written`: a stance was chosen; `quiet`: nothing to respond to; `failed`: the recap did not land. Only a written day has a stance. */
  readonly outcome: 'written' | 'quiet' | 'failed';
  readonly stance: Stance | null;
  /** The public post the stance was about, or null where none was named or it is no longer public. */
  readonly about: { readonly act: Id; readonly thread: Id; readonly seq: number } | null;
  readonly reason: string | null;
}

/** A move the Boss chose that waits to land (admin_queue). */
export interface QueuedMove {
  readonly id: number;
  readonly staff: string;
  readonly boss: string | null;
  /** The Boss's pronouns, beside its name (admin_queue); the engine's it/its where no character holds the name. */
  readonly bossPronouns: PronounSet;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly demand: Demand | null;
  /** The Boss's own words for choosing it; an admin may read them. */
  readonly why: string;
  readonly goLiveAt: string;
  readonly expiresAt: string | null;
  readonly structural: boolean;
  /** A rename's board as it is called now. */
  readonly boardName: string | null;
  /** When the tick last could not land it, and why in the server's words; null when it has not failed. */
  readonly failedAt: string | null;
  readonly failure: string | null;
  /** When an admin put another Boss in a nomination's place; null when none did. Not who: admins do not need each other's accounts here. */
  readonly replacedAt: string | null;
  /** The words an admin has put in the place of the rename's description (`replace_queued_description`, 0101); null when none did. The Boss's own stay in `params`. */
  readonly adminDescription: string | null;
  /** The queued moves it builds on that have not landed (admin_queue, 0331): it lands after them. Empty for a move that waits for none. */
  readonly waitsFor: readonly { readonly id: number; readonly role: string | null; readonly kind: string; readonly name: string | null }[];
  /** The bundle the move is a part of (admin_queue, 0329), the part's role in it and the bundle's name; all null for a move that is no part of a bundle. */
  readonly bundle: Id | null;
  readonly role: string | null;
  readonly bundleName: string | null;
}

/** A landed move with no end yet (admin_queue). */
export interface MoveInForce {
  readonly act: Id;
  readonly id: number | null;
  readonly staff: string | null;
  readonly boss: string | null;
  readonly bossPronouns: PronounSet;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly demand: Demand | null;
  readonly why: string | null;
  readonly landedAt: string;
  readonly expiresAt: string | null;
  readonly progress: DemandProgress;
  /** The bundle the move is a part of (admin_queue, 0329), the part's role in it and the bundle's name; all null for a move that is no part of a bundle. */
  readonly bundle: Id | null;
  readonly role: string | null;
  readonly bundleName: string | null;
}

/**
 * What an admin did to a post of the player's own, under the code of conduct (`my_conduct_log`, 0340): the decision, its outcome, the version (an Act) and the post it was about,
 * its thread and when. `decision` is its place among the player's own, from the oldest (0697):
 * a line's key, and never a number shared with other players. Never the admin, never the note (that is in the mail), never who reported, and never another player's.
 */
export interface ConductLogRow {
  readonly decision: number;
  readonly outcome: 'hide' | 'hideUntilEdited' | 'unhide' | 'approve';
  readonly versionAct: Id;
  readonly post: Id;
  readonly thread: Id;
  readonly at: string;
}

/** A move that ended, or was held or refused and never landed, in the last 30 days (admin_queue). */
export interface MoveEnded {
  readonly how: 'met' | 'expired' | 'reversed' | 'superseded' | 'spent' | 'overturned' | 'held' | 'refused';
  readonly by: string | null;
  readonly at: string;
  /** Null for a held move, which was never an Act. */
  readonly act: Id | null;
  readonly id: number | null;
  readonly staff: string | null;
  readonly boss: string | null;
  readonly bossPronouns: PronounSet;
  readonly kind: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly demand: Demand | null;
  readonly why: string | null;
  readonly landedAt: string | null;
  /** A card an admin ended (admin_queue): the card's name; its caster's name is `boss`. Absent on a move. */
  readonly card?: string | null;
  /** For a rule refused when it came to land (`how: 'refused'`): the server's reason, in its words. */
  readonly reason?: string | null;
  /** The bundle the move is a part of (admin_queue, 0329), the part's role in it and the bundle's name; all null for a move that is no part of a bundle. */
  readonly bundle: Id | null;
  readonly role: string | null;
  readonly bundleName: string | null;
}

/** A face-up play of a staff character, still in force (admin_queue's `staffCards`), for an admin to end. */
export interface StaffCardPlay {
  readonly play: Id;
  readonly card: string;
  readonly cardName: string;
  readonly staff: string;
  readonly persona: string;
  /** The target's public name: the post's author, or the character, thread or board the play named. */
  readonly targetName: string | null;
  readonly thread: Id;
  readonly threadTitle: string | null;
  readonly at: string;
}

/**
 * A handover that changed the Boss and has no announcement yet (admin_queue's `todos`; the staff roster design, section 11). It clears when an
 * update is posted after `landedAt`, or when an admin dismisses it. `season` is the new season's number. Offices are the office log's words
 * (`boss`, `mod`, `member`, `benched`, `waiting`); `bossWas` is the new Boss's office before it took the seat, null where it held none.
 */
export interface HandoverTodo {
  /** The `season_handovers` row this to-do is for: what a dismissal names, since a roll-over and a departure can share a season. */
  readonly handover: number;
  /** What changed the Boss: `rollover` (a season opened) or `departure` (the outgoing Boss left the instance's roster, and was benched). */
  readonly cause: 'rollover' | 'departure';
  readonly season: number;
  readonly boss: string;
  readonly bossName: string;
  readonly bossPronouns: PronounSet;
  readonly bossWas: string | null;
  readonly outgoing: string | null;
  readonly outgoingName: string | null;
  /** The outgoing Boss's pronouns; the engine's it/its where there is none. */
  readonly outgoingPronouns: PronounSet;
  readonly outgoingOffice: string | null;
  /** How the new Boss was chosen: `nomination` or `rotation`. */
  readonly how: string;
  readonly landedAt: string;
  /**
   * The outgoing Boss's handoff note (0337): out of character, written at its last meeting, for the next Boss and for admins; players never see it. Null where none stands (the last meeting failed).
   * It is the Boss's own words, shown as its note and never as the glass's.
   */
  readonly note: string | null;
  /** What the code knew of the outgoing Boss's season at the handover (`facts_at_handover`, 0765): boards made, merged and closed, beats played, moves in force, the busiest and quietest boards. Whatever has changed since, and whatever the note says. */
  readonly facts: HandoffFacts;
}

/** What the admin screen shows. Each group holds at most `cap` rows; `more` says a group was cut. */
export interface AdminQueue {
  readonly cap: number;
  readonly waiting: readonly QueuedMove[];
  readonly inForce: readonly MoveInForce[];
  readonly ended: readonly MoveEnded[];
  /** The Mod Bots' cards in force from the last 30 days, newest first. */
  readonly staffCards: readonly StaffCardPlay[];
  /** The handovers still waiting for an announcement, newest first. */
  readonly todos: readonly HandoverTodo[];
  readonly more: { readonly waiting: boolean; readonly inForce: boolean; readonly staffCards: boolean; readonly ended: boolean };
  /** The Bosses a waiting nomination can be replaced with: on the roster, not retired, debuted; in the rotation's order. */
  readonly roster: readonly { readonly staff: string; readonly name: string; readonly pronouns: PronounSet }[];
}

/* ---------------------------------------------------------- the player's own ---- */

/** What a successful code or link comes to: whether an account is open and, if not, why; or that Auth refused the sign-in because the login is barred (suspended or banned): nothing is signed in, and the screen says so plainly. `until` is the end of a suspension, null for a ban, undefined when the end is not known. */
export interface SignedIn {
  readonly account: boolean;
  readonly why?: string;
  readonly barred?: { readonly until: string | null | undefined };
}

/** One of the player's own connected accounts: the provider and when it was connected. Seen by its player alone. */
export interface Connection {
  readonly provider: ProviderKey;
  readonly at: string;
}

export interface Session {
  readonly signedIn: boolean;
  /** The account, once one is open; null while signed in with none (an invite is needed). */
  readonly account: Id | null;
  /**
   * The account's own bar (my_bar): null when it has none; `until` is the end of a suspension, null for a ban. Read for a signed-in account
   * only, so signed out it is null. A screen treats a suspension whose `until` has passed as no bar, since the server ends it by itself.
   */
  readonly bar: { readonly until: string | null; /** Set for a bar read while signed out (Auth refused a refresh as banned): its end is not known, so `until` is not said. */ readonly unknown?: true } | null;
  /** Whether the account has accepted the current code of conduct (conduct_accepted); true while signed out, where nothing is asked. */
  readonly conductAccepted: boolean;
}

/** One of the player's own characters (my_characters): seen by its player alone. */
export interface MyCharacter {
  readonly id: Id;
  readonly name: string;
  /** Its pronouns, as a profile shows them to everyone (its player's own choice; the screens that speak about it use them). */
  readonly pronouns: PronounSet;
  /** Its class now: shown to its player as "only you". */
  readonly class: string;
  readonly classSince: string;
  /** When its current class was made public (a reveal, a debut with its class, or a Turn announced with it); null while only its player knows it. */
  readonly classShownAt: string | null;
  /**
   * The settlement end its latest Turn was due at, where a reveal made after that window had ended made the Turn wait for the
   * next settlement (0074_settle_claim.sql); null where it took effect when due, or its class is its first.
   */
  readonly classDueAt: string | null;
  /** When it may next Turn; null when it may now. */
  readonly turnOpensAt: string | null;
  /** Null while a staff persona waits for an office; every other character is active from its creation (0436), so it is never null for a player's. */
  readonly debutedAt: string | null;
  readonly retiredAt: string | null;
  readonly pendingTurn: PendingTurn | null;
  /** Hidden from "Who is online" and "Users browsing": listed nowhere, its player's switch in My characters. */
  readonly presenceHidden: boolean;
  /** When its ban ends (`my_characters.banned_until`, a public fact about it); absent while it is not banned. The composer says so; it ends by itself at that time. */
  readonly bannedUntil?: string;
  /** The boards it is barred from posting on (`my_characters.bars`, from `bars_now`, a public fact about it); absent while it is barred from none. The composer and New thread say so, and each bar ends by itself at its time. */
  readonly bars?: readonly Bar[];
  /** The threads it is locked out of now and when each lockout ends (`my_characters.lockouts`, public facts about it, from the `lockedOut` springs); absent while it is locked out of none. Each ends by itself, or by an admin ending the spring. */
  readonly lockouts?: readonly { readonly thread: Id; readonly until: string }[];
  /** While it waits in the Pound: since when. */
  readonly inPoundSince?: string;
  /** When the file open on it closes. */
  readonly fileClosesAt?: string;
  /** Its player has asked for it back and waits on the file. */
  readonly reclaimWaits?: true;
  /** While it waits in the Pound and can't be taken back yet: when it can (`my_characters.take_back_opens_at`, the `poundWaits` setting's `takeBack`). */
  readonly takeBackOpensAt?: string;
  /** While it can't be given up yet, having come out of the Pound: when it can (`my_characters.give_up_opens_at`, `poundWaits.giveUp`). */
  readonly giveUpOpensAt?: string;
}

/** Where a page of the Pound begins. */
export interface PoundCursor { readonly at: string; readonly id: Id }

/** A character waiting in the Pound, as anyone sees it. */
export interface PoundMask {
  readonly id: Id;
  readonly name: string;
  readonly pronouns: PronounSet;
  readonly tagline: string;
  readonly standing: number;
  readonly since: string;
  readonly file: { readonly closesAt: string; readonly full: boolean } | null;
}

export interface PoundPage { readonly masks: readonly PoundMask[]; readonly next: PoundCursor | null }

/** A row of `my_letters`, newest first. */
export interface LetterRow {
  readonly letter: Id;
  readonly character: Id;
  readonly name: string;
  readonly class: string;
  readonly price: number;
  readonly at: string;
  readonly closesAt: string;
  readonly ruledAt: string | null;
  readonly outcome: 'waiting' | 'chosen' | 'notChosen' | 'setAside' | 'unruled';
  readonly refunded: boolean;
}

/** A row of `my_pound`, newest first. */
export interface PoundRow {
  readonly act: Id | null;
  readonly kind: 'gaveUp' | 'tookBack' | 'reclaimWaits' | 'reclaimDropped' | 'adopted';
  readonly character: Id;
  readonly name: string;
  readonly at: string;
  readonly why: 'chosen' | 'full' | null;
}

/** Where a presence box is: a thread, a board (its page and every thread on it) or the index ("Who is online"). */
export type PresencePlace = { readonly kind: 'thread'; readonly thread: Id } | { readonly kind: 'board'; readonly board: Id } | { readonly kind: 'index' };

/**
 * Who is browsing a place (0041_presence.sql): the characters present within the window, longest present first, at
 * most the instance's presenceNames of them, and how many more. Names and a count of characters only: never an
 * account, and nothing that says which are the caller's.
 */
export interface Presence {
  /** Each name is a character's. `staff` is a public fact (a staff key shows to a visitor); a staff name is listed after its own post there, or while it has an open visit in the thread, whose post's number is `visitPost` (a visit is a public Act). */
  readonly names: readonly { readonly id: Id; readonly name: string; readonly staff: boolean; /** The key of the group it is in now (group_now, 0128): a staff name's chip is that group's name. */ readonly group?: string; readonly visitPost?: number }[];
  readonly others: number;
}

export interface PendingTurn {
  readonly class: string;
  readonly loudness: 'silent' | 'announced';
  readonly showFrom: boolean;
  readonly showTo: boolean;
  /** When the next settlement applies it; null when no window is known yet ("at the next settlement"). */
  readonly takesEffectAt: string | null;
  /**
   * The announcement Act of a committed Turn (0435): written when the Turn was asked, in the thread named, `seq` its place there. A committed Turn stands until it
   * takes effect and can be neither changed nor withdrawn; null for a silent one, which can still be announced later (`announceTurn`).
   */
  readonly announced: { readonly act: Id; readonly thread: Id; readonly seq: number; /** The thread's title, so the link to it needs no read of its own. */ readonly title: string } | null;
}

export interface Wallet {
  /** The settled wallet, the only Aura that can be spent. */
  readonly balance: number;
  readonly cap: number;
}

/** A reaction the player left, through one of their characters. */
export interface MyReaction {
  readonly act: Id;
  readonly kind: string;
  readonly character: Id;
}

/** The live estimate (the estimate function): each reaction's own amount, before the settlement's own adjustments. */
export interface Estimate {
  readonly entries: readonly { readonly character: Id; readonly reason: string; readonly amount: number }[];
  readonly lines: readonly EstimateLine[];
  /** The crowd pay so far (docs/plans/2026-11-20-crowd-pay-design.md): the Acts and the amount, or null. An estimate kept before crowd pay has none. */
  readonly crowd: { readonly acts: readonly Id[]; readonly amount: number } | null;
  readonly asOf: string | null;
  /** Ask again only after this; an ask before it is answered by the same estimate. */
  readonly freshAfter: string | null;
}

export interface EstimateLine {
  readonly character: Id;
  readonly reason: string;
  readonly amount: number;
  readonly act?: Id;
  readonly quadrant?: Quadrant;
  /** Epoch milliseconds: when the one reaction this line pays for landed. */
  readonly at?: number;
}

export interface Preferences {
  /** Which theme: "default" (the instance's first theme, so the engine names none) or a theme's key. */
  readonly theme: string;
  /** Light or dark, or the device's. A theme with one mode fixes it whatever this says, and this stays stored for the theme that holds both. */
  readonly mode: 'system' | 'light' | 'dark';
  readonly postbit: 'side' | 'stacked';
  readonly motion: 'system' | 'reduce' | 'full' | 'snappy';
  /** How much smoke stands behind the glass: all of it, a third of each layer, or none (plain ground). */
  readonly smoke: 'full' | 'low' | 'off';
  /** High puts solid ground under every line of glass text and switches the glass to its `high` key. */
  readonly contrast: 'standard' | 'high';
  /** The text's size for the board and the glass together, in percent; from 150 up the glass is one column. */
  readonly textSize: 100 | 125 | 150 | 200;
  /** Whether a card or avatar tilts toward the pointer; off until the player turns it on. */
  readonly tilt: 'off' | 'on';
  /** Whether card effects use their full colors even below the usual contrast standard; standard until the player turns it on. */
  readonly effects: 'standard' | 'bright';
  /** Whether the game's own sounds (a card's, a mark's) play; off until the player turns it on. */
  readonly gameSound: 'off' | 'on';
  /** The game sounds' volume, 0 to 100 in steps of 5. */
  readonly gameVolume: number;
  /** Whether the interface's sounds play; off until the player turns it on. */
  readonly interfaceSound: 'off' | 'on';
  /** The interface sounds' volume, 0 to 100 in steps of 5. */
  readonly interfaceVolume: number;
  /** Which sounds' captions show: none, only the important ones (the sounds the screen does not already show), or all; "important" until chosen. */
  readonly captions: CaptionLevel;
  /**
   * The cards whose cue this account closed with its close mark (`closeCue`): a closed cue is not shown again. Changed only by
   * `closeCue` and `restoreTips`, never by `setPreferences`; at most 64, read by its own account alone.
   */
  readonly cuesClosed: readonly string[];
  /**
   * The cards whose cue this account followed (`followCue`): a followed cue has done its work and is not shown again. Changed only
   * by `followCue` and `restoreTips`, never by `setPreferences`; at most 64, read by its own account alone.
   */
  readonly cuesFollowed: readonly string[];
  /**
   * When the account last opened Alerts (an ISO time), or null if it never has: what arrived after it is new, on every device. Changed
   * only by `seeAlerts`, only forward; read by its own account alone.
   */
  readonly alertsSeenAt: string | null;
  /** The end (an ISO time) of the last settlement whose summary the account has seen, or null. Changed only by `seeSettlement`, only forward. */
  readonly settlementSeen: string | null;
  /**
   * The alert kinds the player keeps on toast (Settings › Notifications), exactly those; an empty list is a choice (nothing toasts). Null means
   * they never chose, and the instance's `toastDefaults` hold. Changed by `setPreferences` (null there puts it back); read by its own account alone.
   */
  readonly toasts: readonly AlertKind[] | null;
  /** When the account saw the welcome (an ISO time), or null if it has not. Changed only by `seeWelcome`, once; read by its own account alone. */
  readonly welcomedAt: string | null;
  /** Whether the tips show ("on") or the player skipped them ("off"). Changed by `skipTips`, `resumeTips`, `restoreTips` and `replayTour` alone. */
  readonly tips: 'on' | 'off';
  /** The tips (their keys) the account has seen, each shown once; at most 64. Changed by `seeTip`, `restoreTips` and `replayTour` alone. */
  readonly tipsSeen: readonly string[];
  /** The left color of the board's title bar (`#rrggbb`, lowercase), or null for the instance's default. Changed by `setPreferences`; read by its own account alone. */
  readonly titlebarFrom: string | null;
  /** The right color of the board's title bar (`#rrggbb`, lowercase), or null for the instance's default. Changed by `setPreferences`; read by its own account alone. */
  readonly titlebarTo: string | null;
}

/**
 * What `setPreferences` takes: the choices a player makes in Settings, not the two cue lists (`closeCue`, `followCue`, `restoreTips`), the two marks, or the welcome and tips (their own calls).
 * A `toasts` of null puts the choice back to the instance's defaults; a key left out leaves the choice as it is.
 */
export type PreferencesPatch = Partial<Omit<Preferences, 'cuesClosed' | 'cuesFollowed' | 'alertsSeenAt' | 'settlementSeen' | 'welcomedAt' | 'tips' | 'tipsSeen' | 'titlebarFrom' | 'titlebarTo'>> & {
  /** A title bar color, `#rrggbb`. Never null here: a color goes back to its default only with `titlebarDefault`, which the server takes as a pair. */
  readonly titlebarFrom?: string;
  readonly titlebarTo?: string;
  /** Puts both title bar colors back to the instance's defaults; refused beside a color. */
  readonly titlebarDefault?: true;
};

/** What an account's preferences are before it has set any (account_preferences' defaults). */
export const DEFAULT_PREFERENCES: Preferences = { theme: 'default', mode: 'system', postbit: 'side', motion: 'system', smoke: 'full', contrast: 'standard', textSize: 100, tilt: 'off', effects: 'standard', gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80, cuesClosed: [], cuesFollowed: [], alertsSeenAt: null, settlementSeen: null, toasts: null, welcomedAt: null, tips: 'on', tipsSeen: [], titlebarFrom: null, titlebarTo: null, captions: 'important' };

export interface MyInvite {
  readonly id: number;
  readonly createdAt: string;
  readonly used: boolean;
  /** Null once used. */
  readonly expiresAt: string | null;
  readonly expired: boolean;
}

export interface HeldCard {
  readonly card: string;
  readonly held: number;
}

/** What a purchase leaves: the card bought, the settled wallet after it and how many of that card the player now holds (`buy_card`'s answer). */
export interface Bought {
  readonly card: string;
  readonly balance: number;
  readonly held: number;
}

/**
 * One slot of the Vending Machine as every player sees it (`machine_now`, 0139_machine.sql): its place in the grid, what it sells,
 * whether it is for sale, and the price now, in hundredths. A hidden slot is not here, unless a flash sale has opened it. `move` is the Boss's
 * move in force on it (0140_machine_moves.sql), already applied to `availability` and `price`; null where it has none.
 */
export interface Slot {
  readonly id: Id;
  readonly position: number;
  readonly item: { readonly card: string } | { readonly pack: string };
  /** A card's rarity; null for a pack. */
  readonly rarity: Rarity | null;
  readonly availability: 'onSale' | 'soldOut';
  readonly price: number;
  readonly move: SlotMove | null;
}

/**
 * The Boss's move on a slot, as `machine_now` carries it: what a player's screen needs to say plainly what happened and how it ends. The words come from the
 * engine's catalogs by `kind` (engine/system/moves.ts) and `demand` (engine/system/demands.ts, with `progress`), never from the Boss's text. The slot's
 * `availability` and `price` already have the move in them; `was` is the admin's price, which a Reprice moves and a screen strikes through.
 */
export interface SlotMove {
  readonly kind: 'pullSlot' | 'repriceSlot' | 'flashSale';
  /** The move's Act. */
  readonly act: Id;
  /** When it ends on its own (ISO 8601); every machine move has an expiry. */
  readonly ends: string | null;
  /** The demand that ends it early, for a Pull and a markup; null for a markdown and a flash sale, which carry none. */
  readonly demand: Demand | null;
  /** The tick's stored count of that demand; null where there is no demand. */
  readonly progress: DemandProgress | null;
  /** The admin's price, in hundredths. */
  readonly was: number;
  /** A Reprice's percent of `was`; null for the other two. */
  readonly percent: number | null;
  /** A flash sale's window in hours; null for the other two. */
  readonly hours: number | null;
}

/**
 * A slot as an admin reads it (`admin_machine`, 0141_machine_admin.sql): every slot, a hidden one too, at the admin's own availability and price (the Boss's move
 * over it is beside them, never folded in). `move` is the Boss's machine move in force on it, enough to name it and to find it in the queue.
 */
export interface AdminSlot {
  readonly id: Id;
  readonly position: number;
  readonly item: { readonly card: string } | { readonly pack: string };
  /** A card's rarity; null for a pack. */
  readonly rarity: Slot['rarity'];
  readonly availability: 'onSale' | 'soldOut' | 'hidden';
  /** The admin's price, in hundredths of an orb. */
  readonly price: number;
  readonly move: Pick<SlotMove, 'kind' | 'act' | 'ends' | 'percent' | 'hours'> | null;
  /** The slot's card or pack kind is no longer in the instance's list (out of print), or, for a card, became another card (`became`, its key) or was withdrawn. Always false for a card still in print. */
  readonly retired: boolean;
  /** For a card renamed away: the key of the card it is now; null otherwise. */
  readonly became: string | null;
  /** For a card withdrawn from the game (its refund paid at the seed). */
  readonly withdrawn: boolean;
}

/* ------------------------------------------------------------ the Trading Post ---- */

/**
 * One line of what an offer gives, or of what a taker gave, as the pages show it (`trading_page`, `trades_recent`, the log): a card or a gear by its key and a count, a pack by its kind and the month
 * it was bought (`YYYY-MM`, UTC), never its id and never an account.
 */
export type TradeShown =
  | { readonly item: 'card'; readonly card: string; readonly n: number }
  | { readonly item: 'gear'; readonly gear: string; readonly n: number }
  | { readonly item: 'pack'; readonly kind: string; readonly month: string; readonly n: number };

/** An open offer on the Trading Post's list: what it gives, what it asks (the rules' `WantLine`s), when it was posted and when it ends, and whether it is the caller's own. */
export interface TradeOffer {
  readonly id: Id;
  readonly give: readonly TradeShown[];
  readonly want: readonly WantLine[];
  readonly postedAt: string;
  readonly endsAt: string;
  readonly mine: boolean;
}

/** A keyset on the list: the time and id of the last offer on the page before. */
export interface TradeCursor { readonly at: string; readonly id: Id }

/**
 * A page of the list (`trading_page`): at most 25 offers, newest first, the cursor of the next page or null, how many offers the caller holds open and the most one account may (null where the instance has no setting).
 * A page can hold fewer than 25 rows, even none, while `next` is not null: with `canFill` one call scans a bounded number of candidate offers (250), so a caller continues from `next` until it is null, never stopping at a short page.
 */
export interface TradingPage {
  readonly rows: readonly TradeOffer[];
  readonly next: TradeCursor | null;
  readonly open: number;
  readonly openMost: number | null;
}

/** An offer that was taken (`trades_recent`): what it gave, what the taker gave for it, and when. No account and no taker. */
export interface TradedOffer {
  readonly id: Id;
  readonly give: readonly TradeShown[];
  readonly got: readonly TradeShown[];
  readonly at: string;
}

/** A page of Recently traded (`trades_recent`). */
export interface TradesRecent {
  readonly rows: readonly TradedOffer[];
  readonly next: TradeCursor | null;
}

/**
 * One line of the player's own log of trades (`my_trade_log_rows`, in `log_page`'s `trades`): `posted` (`gave` what was set aside, `want` what it asks, `endsAt` when it ends), `taken` (the caller's offer was taken: `gave` what went
 * out, `got` what came in), `took` (the caller took an offer: `gave` their picks, `got` the offer's goods), and `withdrawn`, `expired` and `closed` (`got` what came back). A field an event does not use is null. Never the other side.
 */
export interface TradeLogRow {
  readonly event: 'posted' | 'taken' | 'took' | 'withdrawn' | 'expired' | 'closed';
  readonly offer: Id;
  readonly at: string;
  readonly gave: readonly TradeShown[] | null;
  readonly got: readonly TradeShown[] | null;
  readonly want: readonly WantLine[] | null;
  readonly endsAt: string | null;
}

/** An offer posted (`post_offer`'s answer): its id and when it ends. */
export interface OfferPosted { readonly offer: Id; readonly endsAt: string }
/** An offer taken (`take_offer`'s answer): what it gave, as it was posted (a pack by its id, now the caller's), and the picks the caller gave. */
export interface OfferTaken { readonly offer: Id; readonly got: readonly GiveLine[]; readonly gave: readonly (readonly TradePick[])[] }
/** An offer withdrawn (`withdraw_offer`'s answer): its id and what came back to the caller's hand. */
export interface OfferWithdrawn { readonly offer: Id; readonly returned: readonly GiveLine[] }
/** An offer an admin closed (`close_offer_as_admin`'s answer): its id alone, since what went back is its offerer's. */
export interface OfferClosed { readonly offer: Id }


/** A pack opened: its id, the cards it gave in pull order, and the settled wallet after it (`buy_pack`'s answer). */
export interface Opened {
  readonly pack: Id;
  readonly contents: readonly string[];
  readonly balance: number;
}

/**
 * A sealed pack opened by the player (`open_pack`'s answer): its id, its kind and the cards it gave in the pack's order. Its own type rather than
 * an `Opened` with an optional balance, because opening moves no Aura, and a balance that is sometimes there would make every purchase screen check it.
 */
export interface Unsealed {
  readonly pack: Id;
  readonly kind: string;
  readonly contents: readonly string[];
  /** The cards in `contents` that were withdrawn from the game, refunded at opening: each its 0-based index into `contents` and its refund in hundredths. Empty when none. */
  readonly refunds: readonly { readonly index: number; readonly refund: number }[];
}

/**
 * A pack the account holds and has not opened (`my_packs` where `opened_at` is null): its kind and when it was given. Its cards are not readable until it is open. A pack the account received by trade
 * (`traded`) carries only the month it was bought, as the first instant of that month (UTC): its day is its buyer's fact (0486).
 */
export interface SealedPack {
  readonly pack: Id;
  readonly kind: string;
  readonly at: string;
  /** True for a pack received by trade, which the account did not buy; absent otherwise. */
  readonly traded?: true;
}

/* ------------------------------------------------------------------ the log ---- */

/**
 * One post's share of a settled ledger line: the line's exact amount split across the posts the live
 * estimate valued for it (engine/rules/settle.ts's shareEntries, written by the settlement; the log
 * shares design). The quadrant is null where the estimate's line named none.
 */
export interface LogShare {
  readonly act: Id;
  readonly quadrant: Quadrant | null;
  readonly amount: number;
}

/** One reason's settled amount for one of the player's characters in one window (`my_ledger`), with its shares (`my_ledger_shares`), each filed under its line by character, reason and card. */
export interface LogLine {
  readonly character: Id;
  readonly reason: string;
  readonly amount: number;
  /** The numbers its reason's words state, as it was settled under them (`ledger.params`, 0073); absent on a row with none. */
  readonly params?: LedgerParams;
  /** Empty where the estimate valued no post for the reason, or the settlement was made before shares were kept. */
  readonly shares: readonly LogShare[];
}

/** A settlement the player has lines in, with every line of the player's in it. */
export interface LogSettlement {
  readonly id: number;
  readonly startsAt: string;
  readonly endsAt: string;
  /** False for a settlement made before its shares were kept, which has none and never will. */
  readonly sharesKept: boolean;
  /** What this settlement counted by (the Aura multiplier's design, section 7); absent or null where it counted by none. */
  readonly multiplier?: number | null;
  readonly lines: readonly LogLine[];
}

/** A change to the player's wallet (`my_wallet_events`): a settlement's credit with what the cap and the floor cut off, a purchase, a play, a trap's payout, and The System's payout for a staff card a trap caught. */
export interface WalletEvent {
  readonly settlement: number | null;
  /* `report`, `refund`, `appeal` and `bribe` are the Mod Bots' (0107 to 0109): a report's or an appeal's price (its `ref` the Act), the price going back, and a bribe that talked a visit down (its `ref` the interception). `grant` is an admin's (0146): Aura given by the instance's operator, `ref` null. `crowd` is crowd pay (0384): the settlement's, `ref` null; the Acts are `Log.crowd`. */
  readonly kind: 'settlement' | 'purchase' | 'play' | 'trap' | 'trapSystem' | 'report' | 'refund' | 'appeal' | 'bribe' | 'grant' | 'gift_out' | 'gift_in' | 'crowd' | 'withdrawal' | 'letter';
  readonly change: number;
  /** What the cap held back of a settlement's credit. */
  readonly overflow: number;
  /** What the floor held back of a settlement's debit. */
  readonly floored: number;
  readonly balanceAfter: number;
  /** A play's Act, or a trap's spring for its payout; null for a settlement, a purchase and a grant. */
  readonly ref: Id | null;
  readonly at: string;
}

/**
 * A card the player bought, pulled from a pack, played or caught (`my_card_ledger`), with its price: a play that cost nothing is here and has no
 * wallet event, and a pulled card costs nothing, since its pack holds the price (`PackEvent`).
 */
export interface CardEvent {
  readonly card: string;
  /** `caught`: a card a catching set card of the player's took (0142); its `act` is the spring, and it cost nothing. */
  /**
   * `returned`: a card back in the hand. A face-down card taken back (0148; its `act` is the take-back) or whose time passed unsprung (no
   * `act`), or a play whose old voice did not answer, so its price went back and its card with it (0149; its `act` is the play).
   */
  /**
   * `renamedOut`, `renamedIn` and `withdrawn` are a seed's (the card retirement design, sections 3 and 4). A held copy a seed moved is a `renamedOut` (or `withdrawn`) row with no `act`; a
   * live face-down back it moved is one whose `act` is the back's set play, and that back shows no `returned` row when it ends. A `renamedIn` row (no `act`) adds a copy to the new key, one
   * per copy moved. A `withdrawn` row's `price` is its refund, in hundredths, one row per copy. The hand fold: `renamedIn` +1; `renamedOut` and `withdrawn` -1 only when `act` is null (a back's play already took it).
   */
  readonly kind: 'bought' | 'played' | 'pulled' | 'caught' | 'returned' | 'found' | 'renamedOut' | 'renamedIn' | 'withdrawn' | 'given'
    /** The Trading Post's escrow and exchange rows (`offer` names the trade): a card set aside, given in a trade, taken out of escrow and received. The server leaves them out of `log_page`'s cards source, since the trades source says each; a page that carried one has no line from it. */
    | 'escrowed' | 'traded_out' | 'unescrowed' | 'traded_in';
  /** The play's Act, or the spring for a caught card; null for a purchase and a pulled card. */
  readonly act: Id | null;
  /** The pack a pulled card came from; absent on any other row. */
  readonly pack?: Id;
  /**
   * For a pulled card: its pack's kind and where the pack came from, read with the card, since the pack's own row is windowed by the day it was given and can be on another page than the opening. `traded` is a
   * pack the player received by trade and did not buy: how its buyer came by it is the buyer's fact (0486).
   */
  readonly packKind?: string;
  readonly packSource?: 'bought' | 'welcome' | 'traded';
  /** For a purchase: true when the Boss had moved the price it was bought at. Absent otherwise, and on any other row. */
  readonly repriced?: boolean;
  readonly price: number;
  readonly at: string;
  /** For a card the player set face down, whether it carries a trap: false for a card with no trap, which never springs. Absent on any other row. */
  readonly springs?: boolean;
  /** For a card the player set face down, the card a catching set card waits to catch (`my_face_down.catches`, the setter's own row), where it was read. */
  readonly catches?: string;
  /** For a Move the player set face down, the phrase the quote must hold for it to land (`my_face_down.phrase`), where it was read. */
  readonly phrase?: string;
  /** For a Move set face down, the passage the quoted excerpt must hold (`my_face_down.passage`, the setter's own row), where it was read. */
  readonly passage?: string;
  /** For a Move set face down, the characters (ids) its Who names (`my_face_down.who`), where it was read; `whoExcept` says whether the quoter must be none of them. */
  readonly who?: readonly Id[];
  readonly whoExcept?: boolean;
}

/**
 * A pack the player bought, was given or received by trade (`my_packs`): its kind, its price, whether the Boss had moved that price, and the cards it gave in pull order.
 * `source` says where it came from: a `welcome` pack costs nothing, and a `traded` pack is one the player did not buy, whose price is 0 and `repriced` false here and whose `at` is the first instant of the month
 * it was bought (UTC), since what its buyer paid and when are the buyer's (0486). `openedAt` is when it was opened, null while it is sealed, and `contents` is empty then.
 */
export interface PackEvent {
  readonly pack: Id;
  /** The pack kind's key, which `InstanceUi.packs` names. */
  readonly kind: string;
  readonly price: number;
  readonly repriced: boolean;
  readonly contents: readonly string[];
  /** When it was bought or given; for a `traded` pack, the month it was bought. */
  readonly at: string;
  readonly source: 'bought' | 'welcome' | 'traded';
  readonly openedAt: string | null;
}

/**
 * A play another player landed on one of the player's own posts, characters or threads (`my_posts_played_on`). `post` is the post the
 * play sits on; `targetName` is the character's name or the thread's title the play landed on, null for a post.
 */
export interface PlayOnMine {
  readonly play: Id;
  readonly post: Id;
  readonly at: string;
  readonly reach: 'post' | 'character' | 'thread';
  readonly targetName: string | null;
  /** The player's character the row is about: the one played on, the thread's starter, or the post's author. */
  readonly targetCharacter: Id | null;
}

/**
 * A thread the player follows that has posts past their place (`my_followed_threads`). `newPosts` is the count of posts by
 * characters the player does not own, counted up to `FOLLOWED_COUNT_CAP` (a count at the cap means that many or more); `newestAt`
 * is the newest such post's time.
 */
export interface FollowedThread {
  readonly thread: Id;
  readonly board: Id;
  readonly title: string;
  readonly newPosts: number;
  readonly newestAt: string;
}
/** The most new posts a followed thread counts (supabase/migrations/0059_follows.sql): a screen words a count at it as "100+". */
export const FOLLOWED_COUNT_CAP = 100;

export type { AlertKind };

/**
 * One line of the player's Alerts (`my_alerts`, supabase/migrations/0060_alerts_read.sql): the kind, and the inputs of the words a
 * screen says. Never a caster, a reactor, an account or a class. `at` is when it arrived: a written alert's time, a followed
 * thread's newest new post, the time a settlement was applied. `sub` is a ruling's sub-key, a settlement's id as text, or `reply` on a `quote` to a character a staff post answered and did not quote. `act` is
 * the public Act a written alert is about (null for a followed thread and a settlement), `character` the player's character it
 * concerns, `thread` and `title` the thread to open and its title, `name` that character's public name, `count` the new posts of a
 * followed thread (to `FOLLOWED_COUNT_CAP`) or the characters a settlement moved. Any of them is null where it does not apply.
 */
export interface Alert {
  readonly kind: AlertKind;
  readonly sub: string | null;
  readonly act: Id | null;
  readonly character: Id | null;
  readonly at: string;
  readonly thread: Id | null;
  readonly name: string | null;
  readonly title: string | null;
  readonly count: number | null;
}
/** One line of an update's plain "What changed" list: a bold label (it may be empty) and the words after it. */
export interface UpdateChange {
  readonly label: string;
  readonly text: string;
}

/**
 * One update, a post of the instance's developer persona (`updates`, supabase/migrations/0062_updates.sql), with the persona that wrote it.
 * Public: it says nothing that depends on who reads. `avatar` is an asset key the instance's UI turns into a picture (null: none).
 * `act` is the Act to react to and to spin a thread from; `thread` is the updates thread's id, which the board never lists.
 */
export interface Update {
  readonly act: Id;
  readonly thread: Id;
  readonly character: Id;
  readonly name: string;
  readonly tagline: string;
  /** The persona's pronouns (updates_read); the engine's it/its where its profile has none. */
  readonly pronouns: PronounSet;
  readonly avatar: string | null;
  readonly title: string;
  readonly body: string;
  readonly changes: readonly UpdateChange[];
  readonly at: string;
  readonly seq: number;
}
/** A page of Updates holds at most this many. */
export const UPDATES_PAGE = 20;

/**
 * One way to reach an instance's admins (the setting `adminContact`, supabase/migrations/0081_admin_contact.sql): a label and an address,
 * which is `https:` or `mailto:`. An admin writes the list in the running instance; it names no account and is the same for every reader.
 */
export interface ContactLink {
  readonly label: string;
  readonly href: string;
}
/** The contact holds at most this many links; a label is at most `CONTACT_LABEL_MAX` characters and an address `CONTACT_HREF_MAX` (0081). */
export const CONTACT_MOST = 5;
export const CONTACT_LABEL_MAX = 40;
export const CONTACT_HREF_MAX = 300;
/**
 * The one whitespace-or-control set a contact link is trimmed of and an address may not hold, as a regex character-class body. The SQL
 * (0081) writes the same set, locale-free: ASCII controls and space, the C1 controls (U+0085 too), U+00A0, U+1680, U+2000-U+200A, U+2028,
 * U+2029, U+202F, U+205F, U+3000, U+FEFF.
 */
export const CONTACT_WS = '\\x00-\\x20\\x7f-\\x9f\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff';

/** What a player made public of a character's class in a season (the reveal's `shown`): its reveals and its announced Turns, in order. */
export interface SeasonShown {
  readonly kind: 'reveal' | 'turn';
  readonly act: Id;
  readonly at: string;
  /** A reveal: the class it named. */
  readonly class: string | null;
  /** A Turn announced with its old class: the class it left. */
  readonly was: string | null;
}
/** One of the season's top three (the reveal's Acts), with its final place and standing. Public; the server marks no one's own. */
export interface SeasonResult {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly character: Id;
  readonly name: string;
  readonly place: number;
  readonly standing: number;
  readonly shown: readonly SeasonShown[];
}
/** A finished season (`finished_seasons`, 0099): one whose results have landed, with the number of characters its final table ranks. */
export interface SeasonFinished {
  readonly number: number;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly resultsAt: string;
  readonly characters: number;
}
/** One row of a finished season's final table (`results_page`, 0099): the name as it was then, the place, the standing and what the player made public. */
export interface SeasonResultRow {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly character: Id;
  readonly name: string;
  /**
   * Dense, as the live standings' (#453): a tie shares a place and the next standing takes the next one. `null` where the season ended with the mask at
   * 0 or below: unplaced, with no place trophy (#492). The table lists the placed first, then the unplaced by standing.
   */
  readonly place: number | null;
  readonly standing: number;
  readonly shown: readonly SeasonShown[];
}
/** One of a character's past seasons (`profile_page` and `record_page`, 0099): where it finished, and when the results landed. */
export interface SeasonRecordRow {
  readonly season: number;
  /** `null` where it finished at 0 or below, unplaced (#492). */
  readonly place: number | null;
  readonly standing: number;
  readonly at: string;
}
/** A name a tally Act holds: a debut, or a Turn (with the class it left where its player announced that, and the class it took where announced). */
export interface TallyName {
  /** Its character's square avatar now, a URL, or null where it has none. */
  readonly face: string | null;
  readonly character: Id;
  readonly name: string;
  readonly class: string | null;
  readonly was: string | null;
}
export type SeasonNewsKind = 'results' | 'tally' | 'roster' | 'bossArrived' | 'bossLeft';
/**
 * One item of season news (`season_news`, supabase/migrations/0063_season_news.sql, 0099, 0100): public, and the same for every reader. `act`, `thread` and
 * `seq` name the Act to link (a landing's first announce Act, or the Boss's post, which is null where the instance wrote no line for it). A `results`
 * item has none of the three: a season's results are rows, not an Act, and the item opens the glass's Rankings of its season.
 * `results` carries the top three and `count`, the characters ranked; `tally` (a landing of announcements, or an old tally Act) its debuts and Turns,
 * at most 20 names with `count` the whole; `roster` (0440) a Roster Report entry that named Turns taking effect, its first 20 in `turns` and `count` the whole, `act`, `thread` and `seq` the entry's first post;
 * a Boss row its `name` and the `quote` of its post.
 */
export interface SeasonNewsItem {
  readonly kind: SeasonNewsKind;
  readonly act: Id | null;
  readonly thread: Id | null;
  readonly seq: number | null;
  readonly at: string;
  readonly season: number;
  readonly name: string | null;
  readonly quote: string | null;
  readonly count: number | null;
  readonly top: readonly SeasonResult[];
  readonly debuts: readonly TallyName[];
  readonly turns: readonly TallyName[];
}
/** A page of season news holds at least this many (more only to keep the items of one instant together). */
export const SEASON_NEWS_PAGE = 20;

/** A page of the Alerts is at least this many lines (more only to keep lines that share an instant together). */
export const ALERTS_PAGE = 30;
/** The count `alertsUnread` stops at: a result at the bound means that many or more, and a screen says "9+". */
export const ALERTS_UNREAD_BOUND = 10;

/**
 * A text or a failure a card that writes made for a post the player's character wrote (`my_posts_written_on`, 0149): the play, the post it is on, the
 * version of the post it was made for, whether the generation failed, whether it comes before any text of the play (`opening`: a text that is the
 * play's first continued the post; a later text was made again for an edit), whether it is the failure that ended the play (`over`: refunded, and
 * no row after it; a failure the play survived, or one after a text, is no line), and when. Public facts and the post's author alone.
 */
export interface WrittenOnMine {
  readonly play: Id;
  readonly post: Id;
  readonly version: Id;
  readonly failed: boolean;
  readonly opening: boolean;
  readonly over: boolean;
  readonly at: string;
}

/**
 * A draw or a wash on a surface as the player's log reads it (`my_draws` and `my_walls_drawn_on`, 0317): the Act, the surface play and the post it is on, the Act's character, the player's own
 * character the line is for (`mine`), when, and the cells it counts, of the grid's 10,000. `kind` is 'draw' (a draw: the cells its strokes cover, public in its payload), 'wash' (the post's own wash: the cells it
 * uncovered, none for a wash over bare cells) or 'cut' (a wash that took cells of the player's own draw: the cells of theirs it took, the washer the post's character). Public facts and the reader's own character
 * alone: nothing of an owner, a class or a reaction.
 */
export interface SurfaceLogRow {
  readonly act: Id;
  readonly kind: 'draw' | 'wash' | 'cut';
  readonly play: Id;
  readonly post: Id;
  readonly character: Id;
  readonly mine: Id;
  readonly at: string;
  readonly cells: number;
}

/** Where a poll's post is, as `log_page` names it: the thread, its title and the post's number. */
export interface LogPlace {
  readonly thread: Id;
  readonly title: string;
  readonly seq: number;
}

/**
 * One of the caller's own ballots, as the log reads it (`my_ballots`): a cast ballot, a change (`changed`: the character had an earlier ballot on the poll) or a withdrawal (`picks` empty). `picks` are 0-based
 * indexes into `options`, the poll's own. A secret ballot is the caller's own fact and is read only here; no line names another voter.
 */
export interface LogBallot {
  readonly act: Id;
  readonly poll: Id;
  readonly character: Id;
  readonly picks: readonly number[];
  readonly at: string;
  readonly question: string;
  readonly secret: boolean;
  readonly options: readonly string[];
  readonly changed: boolean;
  readonly place: LogPlace;
}

/** A staff persona's mark that it read a player's post and will not answer it (a `seen` Act, `thread_page`'s `seen`, 0840): the Act, the post, the persona's character and when. A post under a live veil that hides its author has none. */
export interface Seen {
  readonly act: Id;
  readonly post: Id;
  readonly by: Id;
  readonly at: string;
}

/** A persona passed over a post of the player's own, as the log reads it (`log_page`'s `seen`, 0840): the character that wrote the post, the persona's character and name, and where the post is. */
export interface LogSeen extends Seen {
  readonly character: Id;
  readonly byName: string;
  readonly place: LogPlace;
}

/** A landed `moveThread` of a thread one of the caller's characters started (`my_threads_moved`): the board it left and the board it went to, and the names they and the thread have now. */
export interface LogThreadMoved {
  readonly move: Id;
  readonly at: string;
  readonly thread: Id;
  readonly character: Id;
  readonly from: Id;
  readonly to: Id | null;
  readonly title: string;
  readonly fromName: string | null;
  readonly toName: string | null;
}

/**
 * What one of the caller's own boxes holds (`gift_box`, as `log_page` carries it in `gives`): how it was wrapped and the card or the gear inside. The giver's alone, never anyone else's; a box older than
 * the field has none, and the lines read the open Act as they did.
 */
export interface LogGive {
  readonly box: Id;
  readonly how: 'spring' | 'give';
  /** The card a present holds, or null where it holds a gear. */
  readonly card: string | null;
  /** The gear a present holds, or null where it holds a card. */
  readonly gear: string | null;
}

/** An admin's close of a poll one of the caller's characters wrote (`my_poll_closes`). */
export interface LogPollClose {
  readonly act: Id;
  readonly poll: Id;
  readonly character: Id;
  readonly at: string;
  readonly question: string;
  readonly place: LogPlace;
}

/** When the effect of a play on one of the player's posts was last saved: the post's author's save, which may wash it clean. */
export interface EffectSaved {
  readonly play: Id;
  readonly post: Id;
  readonly savedAt: string;
}

/**
 * The numbers a settled line's reason states, and for a card's payout the key of the card, as a string. A boost (`card.boost`) carries the size it was paid at
 * (`flat`, or `by`) and a cushion (`card.cushion`) its `share`, so a retuned card never restates a settled line; a row settled before sizes were kept has none.
 */
export type LedgerParams = Readonly<Record<string, number | string>>;

/**
 * The end of a card the player set face down (`my_face_down`): it sprang (`spring`, a public Act by then), or its time came with
 * nothing springing it. Which card it was is the player's own row; nobody else reads it.
 */
export interface FaceDownEnd {
  /** The set Act. */
  readonly play: Id;
  readonly card: string;
  readonly post: Id;
  readonly spring: Id | null;
  readonly endedAt: string;
  /** How it ended: it sprang, its setter took it back (a `take_back` Act), or its time passed (`my_face_down.ended_by`). */
  readonly endedBy: 'sprung' | 'taken back' | 'time';
}

/**
 * A class an Off Day-shaped play (a card with `scoresAs`) named for one of the player's characters, as the settlement that scored it
 * recorded it (`my_scored_as`, sent by `log_page` as `scoredAs`): the settled window's own dates, the class the character was scored as
 * there and the play that named it. Its character is one of the caller's own, so it is the only reader's.
 */
export interface ScoredAs {
  readonly settlement: number;
  readonly character: Id;
  /** The class the character was scored as for that window (`class_key`). */
  readonly classKey: string;
  /** The play's Act. */
  readonly play: Id;
  /** The play's card key. */
  readonly card: string;
  /** The settled window's start and end (`settlements.starts_at`, `ends_at`). */
  readonly startsAt: string;
  readonly endsAt: string;
}

/** A play of the player's a trap caught (`my_caught`): its card, its post, the trap's card and spring, what the play cost and what the card cost at the machine. */
export interface CaughtPlay {
  readonly play: Id;
  readonly card: string;
  readonly post: Id;
  readonly trap: string;
  readonly spring: Id;
  readonly price: number;
  readonly at: string;
}

/**
 * A card play an admin ended (`my_cards_ended`, 0092): on a play the player's character cast (`cast`), or on a post, character or
 * thread of the player's it landed on (`onMine`). The names are public ones; a post is named by its author, and its own `targetName`
 * is null.
 */
export interface CardEnded {
  readonly cardEnd: Id;
  readonly play: Id;
  readonly card: string;
  readonly at: string;
  readonly side: 'cast' | 'onMine';
  readonly reach: 'post' | 'character' | 'thread' | 'board';
  readonly targetName: string | null;
  readonly postAuthorName: string | null;
  readonly casterName: string | null;
  /** The player's own character the row is about: the caster on `cast`; on `onMine` the post's author, the character played on, or the thread's starter. */
  readonly character: Id;
}

/** An infraction filed against one of the player's characters: the Act, what it was for, its points, when they drop off and what has taken some off. */
export interface LogInfraction {
  readonly infraction: Id;
  readonly character: Id;
  readonly at: string;
  readonly band: VisitBand;
  readonly points: number;
  readonly ruleNumber: number | null;
  /** The rule in the glass's words ("Rule 2: No double posting"). */
  readonly rule: string | null;
  /** The Mod that filed it. */
  readonly mod: string | null;
  readonly post: Id;
  readonly postSeq: number | null;
  readonly thread: Id;
  readonly expiresAt: string;
  /** The points an appeal took off. */
  readonly relief: number;
  /** When a ban emptied the bar, so these points stopped counting before their time; null where none did. */
  readonly emptiedAt: string | null;
  /** The points Happy Hearts took off (`my_infractions.card_relief`, 0361); 0 or absent where no card did (a payload older than 0361 has none). Counted beside `relief`, which is an appeal's. */
  readonly cardRelief: number;
  /** The Act of the Take the Fall play this infraction landed through, on the character that took the fall (`my_infractions.fall_play`); null for an ordinary filing. */
  readonly fallPlay: Id | null;
}

/**
 * A filing that landed on a character that took the fall for a post one of the player's characters wrote (`my_falls_taken`, 0361): the row
 * is the author's player's, and the points are the taker's, named by its public name. Nothing here says who owns the taker.
 */
export interface LogFall {
  readonly infraction: Id;
  /** The player's own character that wrote the post (the author). */
  readonly character: Id;
  readonly at: string;
  readonly post: Id;
  readonly postSeq: number | null;
  readonly thread: Id;
  /** The rule in the glass's words, as `LogInfraction.rule` is. */
  readonly rule: string | null;
  /** The points that landed on the taker. */
  readonly points: number;
  /** The Mod that filed it. */
  readonly mod: string | null;
  /** The public name of the character that took the fall. */
  readonly takerName: string | null;
}

/** A ban on one of the player's characters. */
export interface LogBan {
  readonly ban: Id;
  readonly character: Id;
  readonly at: string;
  readonly days: number;
  /** When it ends now: an appeal's ruling read in place of its own end. */
  readonly until: string;
  /** The infraction that filled the bar; null on a ban a play laid (`duel`), which no Mod filed and breaks no rule, so `rule` is null there too. */
  readonly infraction: Id | null;
  readonly rule: string | null;
  readonly thread: Id;
  /** The verdict of the ruling on its appeal (`my_bans`, 0157); null with no ruling. */
  readonly ruling: AppealVerdict | null;
  /** When the ban ends by its own Act, before any ruling. */
  readonly ownUntil: string;
  /** When an Ultra Happy Heart lifted it (`my_bans.lifted_at`, 0361); null where none did. A lift ends the ban at that time, so `until` reads the same. */
  readonly liftedAt: string | null;
  /** The key of the card whose play lifted it; null where none did. */
  readonly liftedCard: string | null;
  /** The match a play's ban came from (`my_bans`' play columns, 0507), from the banned character's side; a ban from a full bar has none. */
  readonly duel?: DuelFacts;
}

/** One match as one side reads it: the play, the card's key, the other side and its public name, and both sides' settled sums in the window, in hundredths, `own` the reading side's. */
export interface DuelFacts { readonly play: Id; readonly card: string; readonly against: Id; readonly againstName: string; readonly own: number; readonly theirs: number }

/**
 * A decided duel on one of the player's characters (`my_duels`, 0513), one row for each side the player has. `startsAt` and `endsAt` are the settled window's, whose sums these are, and not the play's stated times,
 * which a retuned settlement length can leave behind. `ban` and `until` are this side's ban and when it ends now, `againstUntil` the other side's; each is null where that side was not banned.
 */
export interface LogDuel extends DuelFacts {
  readonly settlement: number; readonly startsAt: string; readonly endsAt: string; readonly character: Id;
  readonly ban: Id | null; readonly until: string | null; readonly againstUntil: string | null;
}

/** A ban running on one of the player's characters: its Act (what an appeal names), when it ends, how long it was and the rule that filled the bar. */
export interface MyBan {
  readonly ban: Id;
  readonly character: Id;
  readonly until: string;
  readonly days: number;
  readonly rule: string | null;
  /** An appeal on it is open or used: each ban is appealed once. Absent where a read does not say, and the server then says it. */
  readonly appealed?: boolean;
}

/** What a character's player can still do about a bar (`punishments_now`): the apologies made on its move, newest first, and whether an appeal of it is open or used. */
export interface BarState {
  readonly apologies: readonly Apology[];
  readonly appealed: boolean;
}

/** How a group move ended (`move_end`): its demand met, its expiry, an admin's reversal, a favor not met at its check, an appeal overturning it, or the handover. */
export type GroupMoveEndWhy = 'met' | 'expired' | 'reversed' | 'unmet' | 'overturned' | 'superseded' | 'spent';

/**
 * A staff member moving one of the player's characters into a group (`my_group_moves`, 0134), with how it ended and the appeal's ruling on it. Every field is a public fact about
 * the character's own move; none names another member of a group.
 */
export interface LogGroupMove {
  readonly move: Id;
  readonly character: Id;
  readonly at: string;
  /** The announcements thread the move was made in, and its place there: what the line links to. */
  readonly thread: Id;
  readonly seq: number | null;
  /** The group's key (its name is the instance's content). */
  readonly group: string;
  readonly board: Id | null;
  readonly boardName: string | null;
  /** When it ends now (`move_expires_at`: an appeal's ruling read in place of the move's own end); null for a move with no end of its own. */
  readonly expiresAt: string | null;
  /** The end the move's own Act set when it landed; the line that says it landed names this one, and the ruling's line carries any change. */
  readonly landedUntil: string | null;
  /** A favor's check: it stays if the demand is met by then. */
  readonly checkAt: string | null;
  readonly demand: string | null;
  /** The office the move landed under (its stamp, 0137), for the role word ("The Boss", "A Mod"); the hearer of its appeal is the same staff member. */
  readonly office: Office | null;
  readonly endedWhy: GroupMoveEndWhy | null;
  readonly endedBy: string | null;
  readonly endedAt: string | null;
  readonly ruling: AppealVerdict | null;
  readonly ruledAt: string | null;
  /** The end an appeal's ruling set. */
  readonly ruledUntil: string | null;
  /** The office that heard the latest ruling (its stamp, 0157); null for a ruling written before the stamp, and for a move with none. No default stands in for it. */
  readonly ruledOffice: Office | null;
}

/** A report one of the player's characters made. */
export interface LogReport {
  readonly report: Id;
  readonly character: Id;
  readonly at: string;
  readonly post: Id;
  readonly postSeq: number | null;
  readonly thread: Id;
  /** Null until it is heard. */
  readonly verdict: ReportVerdict | null;
  readonly verdictAt: string | null;
  readonly mod: string | null;
  /** Why its price went back, where it did. */
  readonly refund: ReportRefund | null;
  /** Whether the verdict opened a visit (`my_reports.visit_opened`, 0505); null until it is heard. */
  readonly visitOpened: boolean | null;
  /** The verdict's Act (`my_reports.verdict_act`, 0422); null until it is heard. */
  readonly answer: Id | null;
}

/** An appeal one of the player's characters made. */
export interface LogAppeal {
  readonly appeal: Id;
  readonly character: Id;
  readonly at: string;
  readonly punishment: Id;
  /** What was appealed: warn points, a ban, or a group move that punishes (`my_appeals.punishment_kind`; a move has no post number). */
  readonly punishmentKind: 'infraction' | 'ban' | 'move';
  readonly postSeq: number | null;
  readonly thread: Id;
  readonly verdict: AppealVerdict | null;
  readonly ruledAt: string | null;
  readonly pointsDelta: number | null;
  readonly hearer: string | null;
  readonly refund: 'failed' | 'stale' | 'expired' | null;
  /** The ruling's Act (`my_appeals.ruling_act`, 0422); null until it is ruled on. */
  readonly answer: Id | null;
}

/**
 * A page of the player's own log, newest first: everything at or before the page's cursor and after
 * `before`, which is where the next page starts (null at the log's start). Each source is read a page
 * at a time, so a long-played account reads a page and never its history.
 */
/** One Act a settlement paid the caller crowd pay for (`my_crowd_paid`, 0384), with that settlement's window: the caller's own rows, never an account. */
export interface CrowdPaid {
  readonly settlement: number;
  readonly act: Id;
  /** The most Acts one settlement paid, as the setting stood when this one was paid (`crowd_paid.most`): the log's cap sentence is read from it, never from today's setting. */
  readonly most: number;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface Log {
  /** The player's own letters to the Pound, and what happened to characters they gave up. */
  readonly letters?: readonly LetterRow[];
  readonly pound?: readonly PoundRow[];
  /** What the caller's own boxes among this page's card rows hold in the pages read after the first, which `useLog` joins from each page's `LogPage.gives`. Absent: none is known. */
  readonly gives?: readonly LogGive[];
  /** The warn points the player's characters were given, by when each landed (`my_infractions`). */
  readonly infractions: readonly LogInfraction[];
  /** The bans laid on the player's characters, by when each began (`my_bans`). */
  readonly bans: readonly LogBan[];
  /** The caller's characters' decided duels, newest settlement first; a payload with none, or one older than 0513, leaves it out. */
  readonly duels?: readonly LogDuel[];
  /** The filings that landed on a character that took the fall for one of the player's posts, by when each landed (`my_falls_taken`). Absent from a payload older than the card; read it as none. */
  readonly falls: readonly LogFall[];
  /** The staff moves of the player's characters into groups, by when each landed (`my_group_moves`). */
  readonly groupMoves: readonly LogGroupMove[];
  /** The reports the player's characters made, by when each was made (`my_reports`). */
  readonly reports: readonly LogReport[];
  /** The appeals the player's characters made, by when each was made (`my_appeals`). */
  readonly appeals: readonly LogAppeal[];
  readonly settlements: readonly LogSettlement[];
  readonly wallet: readonly WalletEvent[];
  /** The Acts crowd pay was paid for, by the settlements the wallet rows of kind `crowd` name (`my_crowd_paid`); a settlement whose only line of the player's is crowd pay is also a settlement here with no lines. Absent from a payload older than crowd pay; read it as none. */
  readonly crowd?: readonly CrowdPaid[];
  readonly cards: readonly CardEvent[];
  /** The packs the player bought, by when each was bought. */
  readonly packs: readonly PackEvent[];
  readonly playsOnMine: readonly PlayOnMine[];
  /** The texts and failures of cards that write on the player's posts, by when each was made (`my_posts_written_on`). */
  readonly writes: readonly WrittenOnMine[];
  /** The draws the player's characters made on surfaces, and the washes that cut them, by when each landed (`my_draws`). Absent from a payload older than the surface; read it as none. */
  readonly draws?: readonly SurfaceLogRow[];
  /** The draws on, and the washes of, the surfaces on the player's own posts, by when each landed (`my_walls_drawn_on`). Absent from a payload older than the surface; read it as none. */
  readonly wallsDrawn?: readonly SurfaceLogRow[];
  /** The ballots the player's characters cast, changed or withdrew (`my_ballots`), by when each was cast. Absent from a payload older than polls; read it as none. */
  readonly ballots?: readonly LogBallot[];
  /** The admin closes of polls the player's characters wrote (`my_poll_closes`), by when each landed. Absent from a payload older than polls; read it as none. */
  readonly pollCloses?: readonly LogPollClose[];
  /** The moves of threads the player's characters started, by when each landed (`my_threads_moved`). Absent from a payload older than the move line; read it as none. */
  readonly moved?: readonly LogThreadMoved[];
  /** The personas that passed over posts the player's characters wrote, newest first. Absent from a payload older than the mark; read it as none. */
  readonly seen?: readonly LogSeen[];
  readonly saves: readonly EffectSaved[];
  /** The player's cards set face down that sprang or ended, by when. */
  readonly setEnds: readonly FaceDownEnd[];
  /** The player's plays a trap caught, by when each was played. */
  readonly caught: readonly CaughtPlay[];
  /** The classes the player's characters were scored as for a settled window, newest settlement first. Absent from a payload older than the card that names them; read it as none. */
  readonly scoredAs?: readonly ScoredAs[];
  /** The card plays an admin ended that the player cast or that landed on theirs, by when each was ended. */
  readonly ended: readonly CardEnded[];
  /** What happened to the player's characters beside the game's Aura: a Random Event's find, an admin's gear, a trophy given or taken back and a belt lost, by when each happened (`cosmetic_log_rows`). */
  readonly cosmetics: readonly LogCosmetic[];
  /** The player's own trades, by when each happened (`my_trade_log_rows`, `log_page`'s `trades`). Absent from a payload older than the Trading Post; read it as none. */
  readonly trades?: readonly TradeLogRow[];
  /** The next page's cursor: pass it to `log` for what is older. Null when nothing older is left. */
  readonly before: string | null;
}

/**
 * One line of the cosmetics log (`cosmetic_log_rows`, 0213), the caller's own and never another account's. A `found` row is a Random Event of the character (`outcome`: the line it said, a piece of gear or a card, `item` the gear's or card's key,
 * `text` the line the Event was rolled with); a `granted` row is gear an admin gave (`item`, `copies`, `character` the mask it was given through, or null where the grant did not name one); an `awarded` row is a trophy given
 * (`by`, and the Boss's name in `byName`; a season's `season` and `place`; the award's own `line` where an admin wrote one); a `reversed` row is an award an admin took back; a `lost` row is a belt that passed from the character to
 * `toName`, a character's name, which is public (`by`, `byName` as an award's); a `given` row is a gear a present gave the caller (`item`, `act` the open), an `unwrapped` row a gear an admin's end of the caller's own present gave back (`item`, `act` the end). A field a kind does not use is null.
 */
export interface LogCosmetic {
  readonly kind: 'found' | 'granted' | 'awarded' | 'reversed' | 'lost' | 'beltBack' | 'given' | 'unwrapped';
  readonly id: string;
  /** The Act a `given` or an `unwrapped` row names (0463): the open that gave the caller a gear, or an admin's end that gave one back to its giver. Null or absent for every other kind. */
  readonly act?: Id | null;
  readonly at: string;
  readonly character: Id | null;
  readonly outcome: 'line' | 'gear' | 'card' | null;
  readonly item: string | null;
  readonly text: string | null;
  readonly copies: number | null;
  readonly trophy: string | null;
  readonly name: string | null;
  readonly by: 'season' | 'boss' | 'demand' | 'admin' | null;
  readonly byName: string | null;
  readonly season: number | null;
  readonly place: number | null;
  readonly line: string | null;
  readonly toName: string | null;
}

/* ------------------------------------------------------------------ actions ---- */

/** A character made: active at once, with no Act (0436). */
export interface CreatedCharacter {
  readonly id: Id;
  readonly name: string;
  readonly class: string;
}

export interface TurnAsked {
  readonly class: string;
  readonly loudness: 'silent' | 'announced';
  readonly showFrom: boolean;
  readonly showTo: boolean;
  readonly takesEffectAt: string | null;
  /** The announcement Act an announced Turn wrote at once, and its thread; null for a silent one. */
  readonly announced: { readonly act: Id; readonly thread: Id } | null;
}

/** What an avatar upload sends: the two re-encoded WebP crops and their frames, never the original. */
export interface AvatarUpload {
  readonly character: Id;
  /** 256 by 256 WebP, cut from inside the portrait. */
  readonly square: Blob;
  /** 256 to 512 wide, up to twice as tall; null for a recrop of the square from the stored portrait. */
  readonly portrait: Blob | null;
  readonly squareFrame: Frame;
  readonly portraitFrame: Frame | null;
  /** The files that move, beside the stills; absent or null for a still avatar. */
  readonly moving?: { readonly square: Blob; readonly portrait: Blob | null } | null;
}

/* --------------------------------------------------------------------- live ---- */

export interface ThreadListener {
  /** A new Act, or an edited post again under its own id. May come twice or out of order: key by id. */
  readonly onAct?: (act: Act) => void;
  /** A tally that only grows: keep each kind's largest. */
  readonly onTally?: (act: Id, tally: Tally) => void;
  readonly onEffect?: (play: Id, savedAt: string) => void;
  /** A draw or a wash landed on a surface: the play and the cells it now covers (the `surface` event). Read the play's live Acts again if they are drawn. */
  readonly onSurface?: (play: Id, covered: number) => void;
  /** A writing play made a tail, or a piece of one (`card_text`): the play and the version of its post and nothing else. Read the post's tails again. */
  readonly onText?: (play: Id, version: Id) => void;
  /**
   * A play of a card that replies landed its reply under `parent`: the card's play and the reply as an Act (the `under` event). The reply is never heard as an
   * `onAct`, so no screen draws it at the thread's tail first; it takes a number of its own that is left empty where the thread is paged. May come twice: key by id.
   */
  readonly onUnder?: (parent: Id, play: Id, act: Act) => void;
  /** A poll's numbers after a ballot or a close (the `poll` event): characters counted, never who. Delivered in order of `at` per poll (`pollHeard`): an older event heard late is dropped, and a closed poll's numbers are final. */
  readonly onPoll?: (counts: PollEvent) => void;
  /**
   * The channel is joined and events are heard from now on. Called again each time the channel rejoins after a drop. A screen drawn from a
   * document read before this has missed whatever landed until now, and so has one whose connection dropped: what landed while the
   * channel was not joined is the listener's to read.
   */
  readonly onJoined?: () => void;
}

export interface BoardListener {
  /** A thread of the board has a new post (or is new): its row as the board page lists it. May come twice or out of order: key by id, and keep the row with the later `lastAt`. */
  readonly onRow?: (row: ThreadSummary) => void;
  /**
   * A thread of this board was moved to another: the stub this board's next read lists for it (board_page's `stubs`, 0455), for a move that board_page would still list.
   * A page that shows the thread draws the stub in its place; one that does not shows it as the next read would. May come twice: key by thread.
   */
  readonly onMoved?: (stub: BoardStub) => void;
  /** A thread left this board and this board lists no stub for it (a reversal's old board, or a move older than `movedStubDays`): the page drops its row, pin, sticky and stub. */
  readonly onGone?: (thread: Id) => void;
  /** More than 50 threads moved off or onto this board at once, so no per-thread events came: the page is out of date, and a read shows it. */
  readonly onChanged?: () => void;
}

export interface IndexListener {
  /** A board of the index has changed: its entry as the index lists it. May come twice: key by id. */
  readonly onBoard?: (board: BoardSummary) => void;
}

/** An alert as the private channel announces it (`account:<id>`, supabase/migrations/0058_alerts.sql): the public projection, with no caster, reactor, account or class. */
export type LiveAlert = Pick<Alert, 'kind' | 'sub' | 'act' | 'character' | 'at'> & {
  /** The alert's own id (`alerts.id`, a uuid), so a client that hears one twice, or hears it and reads the list, can tell it is the same. */
  readonly id: string;
  /** How long it waited in the outbox, in milliseconds, as the drain measured it on the server; absent or null where unknown. A late one does not toast (alerts/toast-fresh.ts). */
  readonly queuedMs?: number | null;
};

/**
 * News for everyone as the `reach` topic announces it (`news`, supabase/migrations/0063_season_news.sql): an update or an item of season news as it lands. Public, and the same for every
 * listener; no account, no character of a player's. It has no id of its own: its kind, sub, Act and time are its identity, so one heard twice is one.
 */
export type LiveNews = Pick<Alert, 'kind' | 'sub' | 'act' | 'at'> & {
  /** How long it waited in the outbox, in milliseconds, as the drain measured it on the server; absent or null where unknown. */
  readonly queuedMs?: number | null;
};

/**
 * A settlement applied, as the `reach` topic announces it (`settled`, supabase/migrations/0063_season_news.sql): its id and when it was applied. Public and
 * the same for every listener (everyone sees the clock); whether it moved the listener's characters is read from the listener's own alerts.
 */
export interface LiveSettled {
  readonly id: string;
  readonly at: string;
}

export interface AccountListener {
  /** An alert for the player's own account, as it is written. May come twice: key by act and kind, or reread the list. */
  readonly onAlert?: (alert: LiveAlert) => void;
  /** Something about the player's own state changed (a wallet, a hand, a ban, an infraction, a move on their characters): a poke with no payload, to read the state again. */
  readonly onSelf?: () => void;
}

export interface ReachListener {
  /**
   * A card played beyond a post (a character, a thread or a board; the card reach design), as the public Act it is, wherever the
   * page is. May come twice or out of order: key by id. Every signed-in player hears every one, so a page keeps the plays whose
   * target it shows and drops the rest.
   */
  readonly onPlay?: (play: Act) => void;
  /** An update or an item of season news, as it lands, for every signed-in player alike. May come twice: key by kind, sub, Act and time. */
  readonly onNews?: (news: LiveNews) => void;
  /** A settlement was applied, for every signed-in player alike. May come twice: key by id. */
  readonly onSettled?: (settled: LiveSettled) => void;
  /** The channel is joined and events are heard from now on; called again each time it rejoins after a drop. What landed while it was not joined is the listener's to read. */
  readonly onJoined?: () => void;
}

/* ---------------------------------------------------------------- the api ---- */

/** A thread pinned to the top of its board's list by a live thread play whose card pins (pinned_threads, 0055): the thread, its play's Act, and when the pin ends. */
export interface PinnedThread {
  readonly thread: ThreadSummary;
  readonly play: Id;
  readonly endsAt: string;
  readonly act: Act;
}

/** A live play beyond a post (effects_above, 0055_card_reach.sql): its Act, the reach and target it lands on, and when it ends. */
export interface PlayAbove {
  readonly play: Id;
  readonly reach: BeyondPost;
  readonly target: Id;
  readonly endsAt: string;
  readonly act: Act;
}

/**
 * A moment is a play's (play_moment, 0072_play_moments.sql) or a spin's (spin_moment, 0351_spin_at_post.sql): the post as it read when a play landed on it, with every play on it then, as
 * each stood. `version` is the post with that version's words as its current payload; `layers` is the play itself first, as it landed
 * (no state), then each layer that was on the post, with what it had saved then or null where it had saved none; `above` is each play
 * beyond a post live then on the post's author, its thread or its board. `recorded` is false for a play from before the snapshot,
 * which holds itself alone. The same answer for every reader: a card back is a back in it, for its setter as for anyone. A spin's moment is
 * the post as it read when the spin was written: its `layers` hold the play the spin was pressed from first, and its `above` leaves that play out.
 */
export interface PlayMoment {
  readonly version: Act;
  readonly layers: readonly {
    readonly act: Act;
    readonly state: EffectState | null;
    /**
     * In a rewind's picture (0518_rewind_walls.sql), a card that saves no state as it stood at the point: a wall as `surface_acts` would have answered then, a drive as `drive_gifts` would have (every play
     * of the drive carries the same one). A thread's page leaves a wall's Acts out (`SurfaceThen`). Absent on every other layer, on a landing's or a spin's moment, and on a rewind that landed before 0518.
     */
    readonly past?: SurfaceThen | DriveGifts | null;
  }[];
  readonly above: readonly PlayAbove[];
  readonly recorded: boolean;
  /** The moment's time: the play's, or the spin's. */
  readonly at: string;
}

/**
 * A live rewind play's view (rewind_view, 0413_rewind.sql; the Time Machine design, 4.2): the post as the rewind shows it. `at` is the point the play names (an ISO time) and `version` the post
 * with the words of the latest version saved at or before it, shaped as a moment's `version` is (a version an admin hid shows the hidden placeholder). The same answer for every reader.
 */
export interface Rewind {
  readonly play: Id;
  readonly post: Id;
  readonly at: string;
  readonly version: Act;
  /**
   * The cards that were up on the post at the point, each with the state it stood in then (rewind_view's `picture`, 0510_rewind_moments.sql), fixed
   * as the rewind landed: `layers` are the picture's, `version` and `at` the rewind's own, `above` is empty and `recorded` true. Null for a rewind
   * that has none.
   */
  readonly picture: PlayMoment | null;
  /** The instance's anonymous stand-in where the picture holds a card with an author veil, else null. */
  readonly standIn: Id | null;
}

/** A moment a rewind of a post may name (rewind_points, 0510_rewind_moments.sql): the Act it names, its time, what it is, and a play's card. */
export interface RewindMoment {
  readonly act: Id;
  readonly at: string;
  /** `first` is the post as first posted (the post's own Act, at its time plus the edit grace). */
  readonly kind: 'first' | 'edit' | 'play';
  /** The play's card key; null for the others. */
  readonly card: string | null;
}

/* ------------------------------------------------------------- one call per screen ---- */

/*
 * A screen's document is the answers of the methods its load calls today, in one request. Each field is typed as that method's
 * answer (`Awaited<ReturnType<KayfaApi['tallies']>>` and so on), so the screens hydrate the stores they hydrate today from the
 * same shapes, and the fake builds each document from its own methods. The `unread` of a page is the bell's count (`alertsUnread`).
 */

/** The frame and the HUD in one read (boot, 0097): what the first load asks of a dozen methods. */
export interface Boot {
  readonly settings: ScreenSettings;
  /** `session().account`: null for a signed-in caller with no account yet. */
  readonly account: Session['account'];
  readonly preferences: Preferences;
  readonly characters: Awaited<ReturnType<KayfaApi['myCharacters']>>;
  /** The public face of each of the player's characters (`characters(ids)`), in the order of `characters`. */
  readonly faces: Awaited<ReturnType<KayfaApi['characters']>>;
  readonly wallet: Wallet;
  readonly cards: Awaited<ReturnType<KayfaApi['myCards']>>;
  readonly boards: Awaited<ReturnType<KayfaApi['boards']>>;
  /** `isAdmin()`: whether the caller is an admin. */
  readonly admin: boolean;
  readonly unread: number;
  readonly nextSettlementAt: Awaited<ReturnType<KayfaApi['nextSettlementAt']>>;
  readonly lastSettledAt: Awaited<ReturnType<KayfaApi['lastSettledAt']>>;
  /** The end of the newest settlement the caller has ledger lines in: `log().settlements[0]?.endsAt`. */
  readonly newestSettlement: string | null;
  /** What the open window counts by, the same for every player: a public number (the Aura multiplier's design, section 5); null or absent where there is none. */
  readonly auraMultiplier?: number | null;
  /**
   * When the window that figure counts for is due to close: the first settlement due after the last settled one. Unlike `nextSettlementAt` it does not step past a
   * settlement that is due and not yet applied, so a time already past says that the figure is an old window's. Null: the end is not known (a season's first window). Absent: not said.
   */
  readonly auraMultiplierUntil?: string | null;
}

/** The index (index_page, 0095): the boards, the characters who posted last on them, and who is online. */
export interface IndexPage {
  readonly boards: Awaited<ReturnType<KayfaApi['boards']>>;
  readonly characters: Awaited<ReturnType<KayfaApi['characters']>>;
  readonly presence: Presence;
  readonly unread: number;
}

/** A board named where a closed board's threads went, or where a thread moved to: enough to link it. */
export interface BoardRef {
  readonly id: Id;
  readonly slug: string;
  readonly name: string;
}

/**
 * A thread that was moved away from the board whose page lists it, within the instance's `movedStubDays` (board_page, 0326): a row that links to the thread
 * and names the board it is on now. It is a fact of the move, public as the move is.
 */
export interface BoardStub {
  readonly thread: Id;
  readonly title: string;
  readonly movedTo: BoardRef;
  /** When the move landed. */
  readonly movedAt: string;
}

/**
 * A board that is closed (board_page, 0326): merged into another (`mergedInto`), or made by a move that was reversed (`fallback`, where its threads went). Exactly one is set.
 * Its page lists no threads and no stubs.
 */
export interface BoardClosed {
  readonly mergedInto: BoardRef | null;
  readonly fallback: BoardRef | null;
  /** The first open board its threads are in, following merges and fallbacks on (the board above may itself be closed since); null when none can be named. */
  readonly goesTo: BoardRef | null;
}

/** A live pin on a staff thread, as `admin_staff_pins()` (added by 0448) returns a row of it for the admin's Machine screen: the thread, its title and when it was pinned (ISO 8601), the live pins of the open season, oldest pin first. */
export interface StaffPin {
  readonly thread: Id;
  readonly title: string;
  readonly pinnedAt: string;
}

/** A board's page (board_page, 0095). `page` is the page shown, clamped to the board's last. */
export interface BoardPage {
  readonly board: Board;
  /** Null for an open board. */
  readonly closed: BoardClosed | null;
  /** The threads moved away from this board within `movedStubDays`, newest move first: drawn below the board's own threads, taking none of the page's slots. */
  readonly stubs: readonly BoardStub[];
  readonly total: number;
  readonly page: number;
  readonly threads: readonly ThreadSummary[];
  readonly pins: Awaited<ReturnType<KayfaApi['pinnedThreads']>>;
  /** Page 1 of the staff board: the threads an announcement pinned (board_page's `stickies`, 0448), each as the page's own rows are, oldest pin first. Empty on every other page and board. Drawn first, taking none of the page's slots, and left out of the rows below. */
  readonly stickies: readonly ThreadSummary[];
  /** The board's own live card plays (`effectsAbove([], null, board)`). */
  readonly banner: Awaited<ReturnType<KayfaApi['effectsAbove']>>;
  readonly states: Awaited<ReturnType<KayfaApi['effectStates']>>;
  readonly releases: Awaited<ReturnType<KayfaApi['myReleases']>>;
  readonly tallies: Awaited<ReturnType<KayfaApi['tallies']>>;
  readonly mine: Awaited<ReturnType<KayfaApi['myReactions']>>;
  readonly reading: Awaited<ReturnType<KayfaApi['reading']>>;
  readonly views: Awaited<ReturnType<KayfaApi['viewCounts']>>;
  readonly characters: Awaited<ReturnType<KayfaApi['characters']>>;
  readonly presence: Presence;
  readonly unread: number;
}

/** How many plays of a kind a post has had, and how many took (a play that was refunded did not). `card` is null for the back kind, which names no card. */
export interface KindCount {
  readonly post: Id;
  readonly card: string | null;
  readonly all: number;
  readonly took: number;
}

/** What `postPlays` answers: the plays a page draws for its posts, and the count of each kind. */
export interface PostPlaysRead {
  readonly plays: readonly Act[];
  readonly counts: readonly KindCount[];
}

/** A page of a kind's older plays (`kindPlays`): the plays newest first with the Acts that end or spring them, and what each row of the Lens's Who reads. */
export interface KindPage {
  readonly plays: readonly Act[];
  readonly tallies: Readonly<Record<Id, Tally>>;
  readonly mine: readonly MyReaction[];
  readonly spun: readonly ThreadSummary[];
  readonly cast: readonly Character[];
  readonly next: { readonly at: string; readonly id: Id } | null;
}

/** A character on a thread's page: what the postbit draws, from the methods the thread reads people by. */
export interface ThreadPerson {
  readonly character: Character;
  /** `characterStats([id])[id].posts` */
  readonly posts: number;
  /** `standingAmounts([id])[id]`, hundredths. */
  readonly standing: number;
  readonly reveals: readonly ClassReveal[];
  readonly turns: readonly TurnAnnounced[];
  /** The adoptions of the characters named here, as `turns` holds their Turns; empty while the reader may not read them. */
  readonly placements: readonly Placement[];
  /** `entrances([id])`'s `entrance`: the Act the character entered by (its first post or spin), or null (the debut band, docs/plans/2026-12-15-debut-band-design.md, section 3). */
  readonly entrance: Id | null;
  /** `entrances([id])`'s `entered`: whether the character has entered. */
  readonly entered: boolean;
  /** `entrances([id])`'s `returns` (the re-debut, docs/plans/2026-12-21-the-pound-re-debut-plan.md). */
  readonly returns: readonly Id[];
  /** `entrances([id])`'s `returning`. */
  readonly returning: boolean;
}

/**
 * Where a character entered (`character_entrances`, 0491; docs/plans/2026-12-15-debut-band-design.md, sections 3-4): its first Act of kind post, spin, unmask or announce by creation time, as every reader reads the Act's character
 * (a post under a live author veil is the stand-in's). `entrance` is that Act's id when it is a post or a spin, else null; `entered` is whether there is such an Act, and is always true for a staff character.
 * The same for every caller, and computed from nothing private.
 *
 * The re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md): an adoption is a `placement` that placed the character, and the character's return after one is its first such Act later than the
 * adoption and not later than the next, by creation time and then id (so a post under a live author veil is no return). `returns` holds each return that is a post or a spin, oldest first, never the
 * `entrance`; a return that is an unmask or an announced Turn is in no list. `returning` is true when the character has entered, has been adopted and has no return yet after its latest adoption. A
 * staff character has `[]` and false.
 */
export interface Entrance { readonly character: Id; readonly entrance: Id | null; readonly entered: boolean; readonly returns: readonly Id[]; readonly returning: boolean }

/**
 * What the ORIGIN box draws of a spun thread, carried by the page that holds the thread's first Act (`origin` in thread_page, 0372; docs/plans/2026-11-14-origin-in-page-design.md, section 4):
 * the origin Act, the plays the page reads for it (`postPlays`: those in force, each kind's two stand-ins, and the Acts that end or spring them) and the count of each kind, the moment of a play on a post
 * or a character (the spin's own where the spin was pressed at a post, else the play's), where the post a play is on can be found, and the characters the box names. The same for every caller; a
 * reaction of the caller's, a saved state or a release is the page's own list (`tallies`, `mine`, `states`, `releases`), never a part of it.
 */
export interface PageOrigin {
  /** The origin Act as everyone reads it; null where it is not there (a thread spun from an Act an import left behind). */
  readonly act: Act | null;
  /** The plays on it as `postPlays` answers for one post: those in force, each kind's newest and most-drawn play, and the springs, take-backs and `card_end` Acts beside them, in the order of their dates. */
  readonly plays: readonly Act[];
  /** How many plays of each kind the origin post has had, and how many took (`counts` of `postPlays`). */
  readonly counts: readonly KindCount[];
  /** The moment of the play the origin is, or the spin it was pressed through; null for any other origin. */
  readonly moment: PlayMoment | null;
  /** The post a play is on: the pressed post of a spin at a post, else the cast-from post of a play on a character, else the post a play on a post is on; null for any other origin. */
  readonly at: { readonly thread: Id; readonly seq: number } | null;
  /** The origin's author, each play's caster, the character a play at character reach is on and each voter listed on its poll, with their profiles. */
  readonly cast: readonly Character[];
  /** The polls on the origin's post (`PollParts`); empty where the origin has none. */
  readonly polls: readonly Poll[];
  readonly voters: readonly PollVoter[];
  readonly votersMore: readonly Id[];
  readonly myBallots: readonly Ballot[];
  /** Who passed over the origin's post, oldest first; `cast` holds each of them. Absent from a payload older than the mark; read it as none. */
  readonly seen?: readonly Seen[];
}

/** A thread's page (thread_page, 0094): the page a page number or a seq lands on, with everything it draws. */
export interface ThreadPage {
  /** `thread(id)` */
  readonly thread: ThreadSummary;
  readonly page: number;
  /** `acts(thread, first, last)` of the page. */
  readonly acts: readonly Act[];
  /** The board cards written in this thread (`board_card_ids`, 0438), which sit on no post: from the page's first Act up to the next page's first (the last page, to the end), oldest first. */
  readonly boardCards: readonly Act[];
  /** The authors and casters on the page. */
  readonly people: readonly ThreadPerson[];
  /** The plays on the page's posts (`postPlays`): those in force, each kind's newest and most-drawn play, and the Acts that end or spring them. */
  readonly plays: readonly Act[];
  /** How many plays of each kind each of the page's posts has had, and how many took. */
  readonly counts: readonly KindCount[];
  /** Each surface play among them: the cells it covers and its live Acts' ids, never a stroke (`surfaces` in thread_page, 0317). */
  readonly surfaces: Readonly<Record<Id, SurfaceNow>>;
  readonly above: Awaited<ReturnType<KayfaApi['effectsAbove']>>;
  /** Each reply a play in force draws under one of the page's posts (`post_under`, 0348): the parent, the play and the reply as an Act. One for each post at most, one level deep. */
  readonly under: readonly { readonly parent: Id; readonly play: Id; readonly act: Act }[];
  /** Each number in the page's range whose Act is drawn under a post elsewhere (its parent's number): the page leaves it empty, and a screen following that number goes to the parent. */
  readonly cut: readonly { readonly seq: number; readonly parentSeq: number }[];
  /** The plays at thread reach that keep their level on this page's posts after they wore off (a `keeps` card, a play that ended by time and not by an admin), in the shape of `above`. */
  readonly kept: readonly PlayAbove[];
  readonly faces: Awaited<ReturnType<KayfaApi['myFaceDown']>>;
  /** STUB (the move band, Task 2): the moves of the page's Acts, and those its ends and keeps are of. */
  readonly moves: readonly MoveNow[];
  /**
   * The caller's own veiled posts among the page's (`my_veiled_posts`): a post whose author an author veil hides is shown under the stand-in to every reader, and only its author's player
   * is told here that it is theirs, which of their characters wrote it, the veil's play and when it ends. Empty for everyone else.
   */
  readonly veiled: readonly { readonly post: Id; readonly character: Id; readonly play: Id; readonly endsAt: string }[];
  readonly states: Awaited<ReturnType<KayfaApi['effectStates']>>;
  readonly releases: Awaited<ReturnType<KayfaApi['myReleases']>>;
  /** The Take the Fall plays on the page that a filing has spent (an infraction names each as its `fall_play`), by the play's id; a payload older than the card leaves it out, and it reads as none. */
  readonly spent?: readonly Id[];
  readonly tallies: Awaited<ReturnType<KayfaApi['tallies']>>;
  readonly mine: Awaited<ReturnType<KayfaApi['myReactions']>>;
  readonly spun: Awaited<ReturnType<KayfaApi['spunFromMany']>>;
  /** Each page post's latest visit, if it has one. */
  readonly visits: readonly Visit[];
  /** Who passed over the page's posts and the replies nested under their plays, oldest first; `people` holds each of them. Absent from a payload older than the mark; read it as none. */
  readonly seen?: readonly Seen[];
  /** `reading([thread])` */
  readonly reading: Awaited<ReturnType<KayfaApi['reading']>>;
  /** `board(thread.board)`; null where it cannot be read. */
  readonly board: Board | null;
  readonly following: boolean;
  readonly presence: Presence;
  readonly unread: number;
  /** The origin of a spun thread, on the page that holds its first Act; null on any other page and on a thread that was not spun (`PageOrigin`). */
  readonly origin: PageOrigin | null;
  /** Each live rewind on the page's posts, a reply drawn under one, and the origin post (`rewind_view`, latest played first); empty where none, and none once it ends. */
  readonly rewinds: readonly Rewind[];
  /** The polls on the page's posts (`PollParts`), and the characters its voters name, with their profiles (as `people` is for authors). */
  readonly polls: readonly Poll[];
  readonly voters: readonly PollVoter[];
  readonly votersMore: readonly Id[];
  readonly voterCast: readonly Character[];
  readonly myBallots: readonly Ballot[];
}

/** A character's profile page (profile_page, 0096). */
export interface ProfilePage {
  readonly character: Character;
  readonly counts: CharacterCounts;
  readonly standing: Awaited<ReturnType<KayfaApi['standingPlace']>>;
  readonly settledAt: Awaited<ReturnType<KayfaApi['lastSettledAt']>>;
  readonly season: Awaited<ReturnType<KayfaApi['season']>>;
  readonly reveals: Awaited<ReturnType<KayfaApi['classReveals']>>;
  readonly turns: Awaited<ReturnType<KayfaApi['turnsAnnounced']>>;
  /** The adoptions of the characters named here, as `turns` holds their Turns; empty while the reader may not read them. */
  readonly placements: readonly Placement[];
  /** `characterActs(id, ['post', 'spin', 'card'], { offset: 0, limit: PROFILE_ROWS })` */
  readonly acts: Awaited<ReturnType<KayfaApi['characterActs']>>;
  /** The card plays' target Acts and the Turns' Acts (`actsById`). */
  readonly targets: Awaited<ReturnType<KayfaApi['actsById']>>;
  /** Thread id to its title now, for the opening posts among `acts`. */
  readonly titles: Readonly<Record<Id, string>>;
  readonly seasons: readonly SeasonRecordRow[];
  readonly unread: number;
  /** When it last wrote a post, spun a thread or played a card, as the board shows authors (an Act under a live author veil counts for the stand-in only; a card a trap laid counts for no one); null where it has done none. */
  readonly lastActive: string | null;
}

/** The orders of the member list: by name, by the month joined (newest first) or by posts (most first); a wrong word is `name`. */
export const MEMBER_SORTS = ['name', 'joined', 'posts'] as const;
export type MemberSort = (typeof MEMBER_SORTS)[number];

/** A row of the member list (members_page, 1025): a debuted character, but for the stand-in, the adoption agency and the developer persona. */
export interface MemberRow {
  readonly id: Id;
  readonly name: string;
  /** Set only for a staff character, as `Character.staff` and `Character.office` are. */
  readonly staff?: string;
  readonly office?: Office;
  /** The key of its group (`ScreenSettings.groups`), as `Character.group`. */
  readonly group: string;
  /** The first day of the month it debuted: the month and never the time. */
  readonly joined: string;
  /** Posts as the board shows authors: the number shown. */
  readonly posts: number;
  /** As `ProfilePage.lastActive`. */
  readonly lastActive: string | null;
  /** It waits in the Pound. */
  readonly inPound: boolean;
}

/** A page of the member list: the order and page answered, the whole count of members and 50 rows at most. */
export interface MembersPage {
  readonly sort: MemberSort;
  readonly page: number;
  readonly total: number;
  readonly rows: readonly MemberRow[];
}

/** A page of a character's public record (record_page, 0096). */
export interface RecordPage {
  readonly kind: RecordKind;
  readonly page: number;
  readonly character: Character;
  readonly counts: CharacterCounts;
  readonly reveals: Awaited<ReturnType<KayfaApi['classReveals']>>;
  readonly turns: Awaited<ReturnType<KayfaApi['turnsAnnounced']>>;
  /** The adoptions of the characters named here, as `turns` holds their Turns; empty while the reader may not read them. */
  readonly placements: readonly Placement[];
  readonly seasons: readonly SeasonRecordRow[];
  /** The window of the character's own Acts (`characterActs`) starting at row `from`: for `all`, the extras ahead of the window push the read down by their number. */
  readonly acts: Awaited<ReturnType<KayfaApi['characterActs']>>;
  readonly windowFrom: number;
  readonly targets: Awaited<ReturnType<KayfaApi['actsById']>>;
  /** Thread id to its title now, for the opening posts among `acts`. */
  readonly titles: Readonly<Record<Id, string>>;
  readonly unread: number;
}

/** The player's characters page (my_characters_page, 0115): every character, with what the Characters and Edit profile screens draw of each. */
export interface MyCharactersPage {
  readonly characters: Awaited<ReturnType<KayfaApi['myCharacters']>>;
  /** The public face of each debuted character (`characters(ids)`); a character that has not debuted has none. */
  readonly faces: Awaited<ReturnType<KayfaApi['characters']>>;
  /** `characterCounts(id)` of each character. */
  readonly counts: Readonly<Record<Id, CharacterCounts>>;
  /** `standingAmounts(ids)` of the debuted characters, hundredths. */
  readonly standings: Awaited<ReturnType<KayfaApi['standingAmounts']>>;
  readonly reveals: Awaited<ReturnType<KayfaApi['classReveals']>>;
  readonly turns: Awaited<ReturnType<KayfaApi['turnsAnnounced']>>;
  /** The adoptions of the characters named here, as `turns` holds their Turns; empty while the reader may not read them. */
  readonly placements: readonly Placement[];
  readonly nextSettlementAt: Awaited<ReturnType<KayfaApi['nextSettlementAt']>>;
}

/** The season page (season_page, 0117): the News tab, the live standings or a finished season's final table, by `tab`. Null where the season asked for does not exist. */
export type SeasonPage =
  | { readonly tab: 'news'; readonly season: Awaited<ReturnType<KayfaApi['season']>>; readonly news: Awaited<ReturnType<KayfaApi['seasonNews']>> }
  | {
    readonly tab: 'standings';
    readonly season: Awaited<ReturnType<KayfaApi['season']>>;
    readonly finished: Awaited<ReturnType<KayfaApi['finishedSeasons']>>;
    readonly page: number;
    readonly standings: Awaited<ReturnType<KayfaApi['standingsPage']>>;
    /** `standingsCount()` */
    readonly size: number;
    readonly reveals: Awaited<ReturnType<KayfaApi['classReveals']>>;
    readonly turns: Awaited<ReturnType<KayfaApi['turnsAnnounced']>>;
    /** The adoptions of the characters named here, as `turns` holds their Turns; empty while the reader may not read them. */
    readonly placements: readonly Placement[];
  }
  | {
    readonly tab: 'results';
    readonly season: Awaited<ReturnType<KayfaApi['season']>>;
    readonly finished: Awaited<ReturnType<KayfaApi['finishedSeasons']>>;
    readonly page: number;
    /** `resultPlace(season, character)`: the character's 0-based place in the table; null where none was asked for or it has no row. */
    readonly place: Awaited<ReturnType<KayfaApi['resultPlace']>>;
    readonly results: Awaited<ReturnType<KayfaApi['resultsPage']>>;
  };

/** The Alerts page (alerts_page, 0119): the newest rows and everything the words need beside them. */
export interface AlertsPage {
  readonly alerts: Awaited<ReturnType<KayfaApi['alerts']>>;
  /** The account's mark (`preferences().alertsSeenAt`). */
  readonly seenAt: string | null;
  readonly openedAt: Awaited<ReturnType<KayfaApi['accountOpenedAt']>>;
  /** The Acts the rows name and the ones those lead to (`actsById`). */
  readonly acts: Awaited<ReturnType<KayfaApi['actsById']>>;
  /** The authors of the third link of those Acts, and the characters the new lines name: a drawing's drawer, the character a fall landed on, the Mod (by `staff` key) a warning names (`characters(ids)`). */
  readonly people: Awaited<ReturnType<KayfaApi['characters']>>;
  /** The first post of each followed thread among the rows (`openingActs`). */
  readonly openings: Awaited<ReturnType<KayfaApi['openingActs']>>;
  readonly reading: Awaited<ReturnType<KayfaApi['reading']>>;
  /** The boards the rows' moves name (a thread moved): public names, by id. */
  readonly boards: readonly { readonly id: Id; readonly name: string }[];
  /** The threads those moves name (the thread that moved; the row's own thread is the move's): public titles, by id. */
  readonly threads: readonly { readonly id: Id; readonly title: string }[];
}

/** The Updates page (updates_page, 0121): a page of Updates, the open one's reactions, and for an admin with a handover season the queue. */
export interface UpdatesPage {
  readonly updates: Awaited<ReturnType<KayfaApi['updates']>>;
  /** The tallies of the open Update (`update`, or the newest). */
  readonly tallies: Awaited<ReturnType<KayfaApi['tallies']>>;
  readonly mine: Awaited<ReturnType<KayfaApi['myReactions']>>;
  readonly queue?: Awaited<ReturnType<KayfaApi['adminQueue']>>;
}

/** The outcomes an admin gives a report (`decide_report`, 0340): none and close end it with no word to the author, the others tell the author what happened. */
export const REPORT_OUTCOMES = ['none', 'nudge', 'hide', 'hideUntilEdited', 'suspend', 'ban', 'close'] as const;
export type ReportOutcomeKey = (typeof REPORT_OUTCOMES)[number];
/** What `decide` takes besides a report's outcomes: bring a version back, lift a bar, approve an edit. */
export type DecideOutcome = ReportOutcomeKey | 'unhide' | 'lift' | 'approve';
/** One outcome of a decision: `until` (an ISO time) only for a suspension, `note` the words that go into the author's mail. */
export interface ReportOutcome {
  readonly outcome: ReportOutcomeKey;
  readonly until?: string;
  readonly note?: string;
}
/** An account's decision before this one, as the admin screen shows it. */
export interface PastDecision {
  readonly outcome: string;
  readonly until: string | null;
  readonly at: string;
  readonly note: string;
}
/** An open report (`admin_reports`, 0342): the reported version's words, the section and note the reporter gave, and the author's account (null for a staff post) with its past decisions. The reporter is not shown. */
export interface AdminReport {
  readonly id: number;
  readonly versionAct: Id;
  readonly post: Id;
  readonly thread: Id | null;
  readonly section: string;
  readonly note: string | null;
  readonly at: string;
  readonly author: Id | null;
  readonly words: string;
  readonly past: readonly PastDecision[];
}
/** A post hidden until its author edited it, edited since and not yet decided again: the admin's re-review list (`reviews_due`). */
export interface AdminReview {
  readonly decision: number;
  readonly post: Id;
  readonly versionAct: Id;
  readonly thread: Id | null;
  readonly editedAt: string;
  readonly author: Id | null;
  readonly words: string;
}
/** A mail whose latest attempt failed (it will be tried again) or was refused (it never will be). */
export interface FailedMail {
  readonly id: number;
  readonly template: string;
  readonly account: Id;
  readonly kind: 'failed' | 'refused';
  readonly error: string;
  readonly at: string;
}
/** The reports screen's page (`admin_reports` and `admin_failed_mail`); null for a caller who is not an admin. */
export interface ReportsPage {
  /** At most 50, newest first; `moreReports` says more are open than these. */
  readonly reports: readonly AdminReport[];
  readonly moreReports: boolean;
  /** At most 50, oldest first (the ones waiting longest); `moreReviews` says more wait. */
  readonly reviews: readonly AdminReview[];
  readonly moreReviews: boolean;
  /** At most 200, newest first; `moreFailed` says more failed. */
  readonly failed: readonly FailedMail[];
  readonly moreFailed: boolean;
  /** Mail waiting to go with no admin reply-to address set (Settings.conduct.adminAddress), which is why it waits; 0 once one is set. */
  readonly waiting: number;
  readonly addressSet: boolean;
}

/** What a run of the log check found and mended, and when: counts alone. */
export interface JobFind { readonly at: string; readonly found: number; readonly mended: number }
/** How far behind the log check is: the nights of a full pass, and whether that pass is still going. */
export interface JobBehind { readonly nights: number; readonly now: boolean }
/** One job on the Jobs page (`admin_jobs`): its `job_status` columns and pg_cron's last run of it, null where the newest 20,000 runs of all jobs hold none of it. */
export interface AdminJob extends JobRow {
  readonly lastRun: { readonly status: string; readonly message: string | null; readonly at: string } | null;
  /** The last run that found entries to mend, for the job that mends (kayfabb-log-check): how many it found and how many it mended. Null when none has, and for every other job. */
  readonly lastFind: JobFind | null;
  /** The nights the log check's full pass has taken once they are too many (`now`), or that its last one took where they were. Null while it keeps up, and for every other job. */
  readonly behind: JobBehind | null;
}
/** The Jobs page's read (`admin_jobs`); null for a caller who is not an admin. */
export interface AdminJobs {
  readonly jobs: readonly AdminJob[];
  /** Whether the two Vault entries the function jobs read are present (the same on every row, so held once): never their values. */
  readonly vault: { readonly functionsUrl: boolean; readonly jobsKey: boolean };
}

/** One account on the links page: its id and its characters' names, oldest first (an admin may see who is behind which mask here, and only here). */
export interface LinkAccount { readonly account: Id; readonly characters: readonly string[] }
/** An open flag: the signal that raised it, its evidence (`sign_ins` and `days`; `votes`, `of` and `days`; `provider` for a connection; none for the door) and its pair; `b` is null for a door flag, which has one account. */
export interface LinkFlag {
  readonly id: number; readonly signal: 'door' | 'network' | 'votes' | 'connection'; readonly at: string;
  readonly evidence: Readonly<Record<string, number | string>>; readonly a: LinkAccount; readonly b: LinkAccount | null;
  /** False for a door flag whose login has signed in and never opened its account (#2014): `a` then has no characters, and the flag can be dismissed or allowed, not marked or acted on. Absent means open. */
  readonly opened?: boolean;
}
/** A pair an admin has said is allowed, and when. */
export interface KnownLink { readonly a: LinkAccount; readonly b: LinkAccount; readonly at: string }
/** An address an admin allowed on a door flag, not yet used: it may have a login of its own beside `holder`'s, and when its account opens the two are a known link. */
export interface AllowedAddress { readonly id: number; readonly address: string; readonly holder: LinkAccount; readonly at: string }
/** The links page in one read: open flags newest first (`more` where the page was cut), the known links, and the allowed addresses not yet used (none when absent). */
export interface LinksPage { readonly flags: readonly LinkFlag[]; readonly more: boolean; readonly known: readonly KnownLink[]; readonly allowed?: readonly AllowedAddress[] }

/** The admin queue page (queue_page, 0121); null for a caller who is not an admin. */
export interface QueuePage {
  readonly queue: Awaited<ReturnType<KayfaApi['adminQueue']>>;
  readonly boardNames: Awaited<ReturnType<KayfaApi['boardNames']>>;
  readonly bosses: Awaited<ReturnType<KayfaApi['bosses']>>;
  readonly contact: Awaited<ReturnType<KayfaApi['adminContact']>>;
}

/** The player's log page (`log_page`): the lines `log(before)` answers, and what they name. */
export interface LogPage {
  readonly log: Awaited<ReturnType<KayfaApi['log']>>;
  /** The Acts the lines name and the ones those lead to, two rounds (`actsById`). */
  readonly acts: Awaited<ReturnType<KayfaApi['actsById']>>;
  /** `effectStates(plays)` of the saves. */
  readonly states: Awaited<ReturnType<KayfaApi['effectStates']>>;
  /** The other characters the lines name (`characters(ids)`). */
  readonly people: Awaited<ReturnType<KayfaApi['characters']>>;
  /** The threads the announced Turns and thread-reaching plays name (`thread(id)`). */
  readonly threads: readonly ThreadSummary[];
  /** The boards board-reaching plays name (`board(id)`). */
  readonly boards: readonly Board[];
  /** `standingAmounts(ids)` of the player's characters. */
  readonly standings: Awaited<ReturnType<KayfaApi['standingAmounts']>>;
  /** Every announced Turn of the player's characters (`turnsAnnounced(ids)`); the log draws only each character's latest, which the screen picks with the characters it holds (the one whose announcement is dated at its `classSince`). */
  readonly turns: Awaited<ReturnType<KayfaApi['turnsAnnounced']>>;
  readonly season: Awaited<ReturnType<KayfaApi['season']>>;
  /** What the caller's own boxes among the page's card rows hold (`log_page`'s `gives`): how each was wrapped and what is inside, from the first minute, before any open. Absent from a payload older than the field; read it as none. */
  readonly gives?: readonly LogGive[];
  /** Since when the caller has held each character of theirs that was ever away (`log_page`'s `heldSince`); one held from the beginning is not named. Absent from a payload older than the field; read it as none. */
  readonly heldSince?: readonly { readonly character: Id; readonly at: string }[];
  /** The newest settlement that holds a line of the player's, whatever page was asked for: its end, and the cursor a page holding it is read from. Null where none does. */
  readonly newestSettlement?: { readonly endsAt: string; readonly from: string } | null;
}

/** An application's choices, as `my_application` answers them: the name that was taken, and what else was applied for. */
export interface MyApplication {
  readonly name: string;
  readonly class: string;
  readonly pronouns: PronounSet;
}

export interface KayfaApi {
  /**
   * Each press of an action in ONCE, handed over synchronously as it is made, before the method's first await, so it can be kept while
   * it is out. None for a press found offline. The listener is told the press's id, action and time only, and never of another account's
   * press. Returns a stop.
   */
  onPress(listener: (press: Unanswered) => void): () => void;
  /** What came of a press with no answer. An answer that is lost again is an `uncertain` refusal. */
  settle(press: Unanswered): Promise<Answer<Settled>>;
  /**
   * The time, in milliseconds, that the times this backend hands out are read against: every screen that sets a time from the data (an Act's date, a
   * play's end, a ban's or an expiry's) beside "now" reads it here and never the page's own clock (`Date.now()`), so no test's result depends on the
   * date it runs on (issue #244, tools/check-one-clock.mjs). The real backend answers the real clock; the fake answers its own, which a test sets.
   */
  now(): number;
  /* Signing in: passwordless, through the account function only, in the same words for every address. */
  session(): Promise<Session>;
  /**
   * What a machine says of the pictures at these addresses (`picture_words`, 0985): the described ones only, the same for every signed-in caller, and nothing for a caller who is signed out. Never part of a
   * post's words, a quote or a search.
   */
  pictureWords(addresses: readonly string[]): Promise<readonly PictureDescription[]>;
  onSession(listener: (s: Session) => void): () => void;
  /** `next` is the path the player came from, which the emailed link carries back; the server drops one that is not a path on the site. `conduct` is the version of the code of conduct the register form's box agreed to; it rides with the login and the account records it when it opens. `application` is the character the form asks for; its answers never leave the page. Only a request with one makes a login. */
  requestCode(email: string, invite: string | null, next: string | null, conduct?: number | null, door?: { readonly shownFor: number }, application?: { readonly name: string; readonly class: string; readonly pronouns: PronounSet }): Promise<Answer<{ readonly message: string }>>;
  verifyCode(email: string, code: string): Promise<Answer<SignedIn>>;
  /** The link in the same email as the code: `tokenHash` is the `token_hash` the link carries, and a good one signs in exactly as the code does (the same `account`, the same `why`, the same `barred`); a link that does not work is refused with field `link`. */
  verifyLink(tokenHash: string): Promise<Answer<SignedIn>>;
  openAccount(invite: string | null): Promise<Answer<{ readonly opened: boolean }>>;
  /**
   * Starts a trip to a provider (the `connect` function): `url` is where to send the browser, and `hold` the secret this browser keeps
   * for the way back. `handle` is what the player typed on Bluesky's step, absent or null where they typed none.
   */
  beginProvider(provider: ProviderKey, o: { readonly purpose: 'sign-in' | 'connect'; readonly handle?: string | null }): Promise<Answer<{ readonly url: string; readonly hold: string }>>;
  /** Ends a trip with what the provider sent back: a sign-in, an account no one here holds (with the claim for it), or a connection. */
  finishProvider(hold: string, params: Readonly<Record<string, string>>): Promise<Answer<SignedIn | { readonly unknown: { readonly provider: ProviderKey; readonly claim: string } } | { readonly connected: ProviderKey }>>;
  claimProvider(claim: string): Promise<Answer<{ readonly connected: ProviderKey }>>;
  disconnectProvider(provider: ProviderKey): Promise<Answer<{ readonly disconnected: ProviderKey }>>;
  /** The caller's own connections, oldest first (my_connections). */
  myConnections(): Promise<readonly Connection[]>;
  /** Ends this device's session alone; the player's other devices stay signed in. Rejects when this device still holds the session, so the screen says so (`SIGN_OUT_FAILED`) and stays; a server error that left nothing on the device resolves. */
  signOut(): Promise<void>;
  /** The signed-in account accepts the code of conduct at this version (accept_conduct). */
  acceptConduct(version: number): Promise<Answer<Record<string, never>>>;
  /** The address the session signed in with, the player's own, for Settings › Account; null signed out. */
  signInAddress(): Promise<string | null>;
  isAdmin(): Promise<boolean>;
  /** The moves waiting to land, in force, and ended or held in the last 30 days. An admin's alone; anyone else is refused (the call throws). */
  adminQueue(): Promise<AdminQueue>;
  /**
   * An admin's update, written as the developer persona. The title and body are held to the limits a post is; `changes` is the plain
   * list under "What changed": a blank row is dropped and the words are trimmed, and a label with no text, a text over 600 characters,
   * a label over 80 or more than 30 changes is refused naming which. An admin's alone, and written by no model.
   */
  postUpdate(title: string, body: string, changes: readonly UpdateChange[]): Promise<Answer<Update>>;
  /** Puts a handover's to-do away without an update (`dismiss_handover_todo`). An admin's alone; a handover that did not change the Boss is refused, and one already dismissed is answered. */
  dismissHandoverTodo(handover: number): Promise<Answer<{ readonly handover: number; readonly season: number }>>;
  /**
   * How players reach the admins (`admin_contact`): the links an admin set, or none. Public, and the same for every caller, signed in or
   * not, because the player who most needs a person may be the one who cannot sign in. Rejects when it cannot be read.
   */
  adminContact(): Promise<readonly ContactLink[]>;
  /**
   * An admin's write of the contact (`set_admin_contact`), at most `CONTACT_MOST` links. The words are trimmed, an empty row is dropped
   * and a bare email becomes `mailto:`; an address that is neither `https:` nor `mailto:`, a label over `CONTACT_LABEL_MAX`, an address over
   * `CONTACT_HREF_MAX` or more links than `CONTACT_MOST` is refused, naming the row (the refusal's words say "row N"). Answers with what was
   * stored. An admin's alone.
   */
  setAdminContact(links: readonly ContactLink[]): Promise<Answer<readonly ContactLink[]>>;
  /** Holds a move that is waiting: it never lands. An admin's alone, and it cannot be taken back. */
  holdMove(id: number): Promise<Answer<{ readonly id: number; readonly heldAt: string; /** The queued moves held with it, which build on it. */ readonly heldAlso: readonly number[] }>>;
  /** Ends a move in force now as reversed by an admin; the old name returns at once. An admin's alone. */
  reverseMove(act: Id): Promise<Answer<{ readonly act: Id; readonly endedBy: Id; /** The moves in force that built on it, ended with it. */ readonly alsoEnded: readonly Id[]; /** The queued moves held with it. */ readonly heldAlso: readonly number[] }>>;
  /**
   * Ends a card play as reversed by an admin (`reverse_card`, 0092): a `card_end` Act of no character is written beside the play, the
   * layer comes off and the card stops counting; the original play is never changed. An admin's alone; a caught play, one that has
   * worn off and one already ended are refused in words that say nothing of a face-down card. It cannot be taken back (play the card
   * again). Answers the end's Act and the play.
   */
  reverseCard(play: Id): Promise<Answer<{ readonly act: Id; readonly play: Id }>>;
  /** Puts another Boss of the roster in a waiting nomination's place (`id` is the queue row's). An admin's alone; a nomination that has landed or been held is refused. */
  replaceSuccessor(id: number, boss: string): Promise<Answer<{ readonly id: number; readonly boss: string }>>;
  /**
   * Puts an admin's words in the place of a waiting rename's description (`replace_queued_description`, 0101): when the rename lands they
   * become a `describe` Act beside it, and the Boss's words stay on the rename. `id` is the queue row's. An admin's alone; a row that has
   * landed or been held, a move that is no rename, and a description empty or over 2000 characters are refused. A second call replaces the first.
   */
  replaceQueuedDescription(id: number, description: string): Promise<Answer<{ readonly id: number; readonly description: string }>>;
  /**
   * Replaces a board's description at any time (`describe_board`, 0101), by a `describe` Act that names the board's open rename, if there is
   * one, and so ends with it. An admin's alone; a board that is not there and a description empty or over 2000 characters are refused.
   */
  describeBoard(board: Id, description: string): Promise<Answer<{ readonly board: Id; readonly description: string }>>;
  /** The instance's whole roster by staff key and name, a waiting persona included (`boss_roster_names`): an admin's alone; anyone else is refused (the call throws). */
  bosses(): Promise<readonly { readonly staff: string; readonly name: string; readonly pronouns: PronounSet }[]>;
  /** The names of staff who have debuted, by staff key (`characters_public`): public, so a waiting persona is not in it. The public moderation log names a nominee and a keeper from it. */
  staffNames(): Promise<readonly { readonly staff: string; readonly name: string; readonly pronouns: PronounSet }[]>;

  settings(): Promise<ScreenSettings>;

  /* What anyone signed in can read. */
  /** Every board with its thread count (a counter) and latest thread: for the index, which lists them all. */
  boards(): Promise<readonly BoardSummary[]>;
  /** One board by its slug or its id, or null: a screen that needs one board's row never reads the list of boards. */
  board(slugOrId: string): Promise<Board | null>;
  /** Every board's name now and the name it had before any move: a handful of rows, for the words that name a board (the moderation log, the admin queue). */
  boardNames(): Promise<readonly BoardName[]>;
  /**
   * The words that name the threads a `moveThread` moves (move_thread_names, 0327): each thread's title now and the board it left (`left`), keyed by the move's Act when it has landed, else by
   * the thread (a waiting move leaves the board the thread is on now). A thread that cannot be read is left out, and the sentence says "a thread".
   */
  moveThreadNames(items: readonly { readonly thread: Id; readonly act: Id | null }[]): Promise<Readonly<Record<Id, { readonly title: string; readonly left: Id | null }>>>;
  /**
   * A move in force, as its board shows it, or null when the Act is no move (or none the reader may see). The progress is
   * `move_progress`, a public read: it counts characters, posts and public tallies and never players.
   */
  moveNotice(act: Id): Promise<MoveNotice | null>;
  /** STUB (the move band, Task 2). */
  movesNow(acts: readonly Id[]): Promise<readonly MoveNow[]>;
  /**
   * The slots the machine moves are about (move_slots, 0523), keyed by the move's Act when it has landed, else by the slot. A landed move answers any signed-in caller; a slot by itself
   * (a waiting move's) answers only an admin, with no prices. What cannot be read is left out, and the sentence says "a slot".
   */
  moveSlots(items: readonly { readonly act: Id | null; readonly slot: Id }[]): Promise<Readonly<Record<Id, MoveSlot>>>;
  /**
   * What was done about a bar on a character the caller plays now, whichever player did it: the apologies made on its move and whether it was appealed (`punishments_now`, 0555, #2467), so a character
   * adopted out of the Pound reads like any other. An apology nobody ruled on (`returned`) is the caller's own alone (`my_apologies`). Another player's character, or an id that is no one's,
   * reads none. Rejects when it cannot be read.
   */
  barState(character: Id, move: Id): Promise<BarState>;
  /**
   * The posts a draft's real quotes falsely name (`quote_check`, forged-quotes design section 8): the save's own check run on the words, so the composer can say so before the post is written. The same answer
   * for every caller, computed from versions anyone can read; it never refuses a post. Rejects when it cannot be read.
   */
  quoteCheck(body: string): Promise<readonly string[]>;
  /** A page of a staff member's moves, newest first, `MOVES_LOG_PAGE` to a page; pass the last page's `older` for the next. */
  movesLog(staff: string, before?: MovesCursor | null): Promise<MovesLog>;
  /** A staff member's latest in-character profile, or null before it has one (a Mod Bot has none until it is asked to write one). */
  staffProfile(staff: string): Promise<StaffProfile | null>;
  /**
   * A staff member's last seven days of crowd response (`staff_days_crowd`, 0479), newest first: the day's reaction counts, whether its recap was written, and the stance, the Act it
   * was about and the reason. The same rows for every caller, anonymous included. Rejects when it cannot be read.
   */
  staffCrowd(staff: string): Promise<readonly CrowdDay[]>;
  /** A staff member's career (`staff_career`): the seasons it led and the offices it held, plain facts any reader may see. */
  staffCareer(staff: string): Promise<Career>;
  /** A page of a board's threads, newest first; `total` is the board's thread counter, never a count of the list. */
  threads(board: Id, page: { readonly offset: number; readonly limit: number }): Promise<{ readonly threads: readonly ThreadSummary[]; readonly total: number }>;
  thread(id: Id): Promise<ThreadSummary | null>;
  /** A thread's Acts from one seq to another, both included, edits left out (each shows through its post). */
  acts(thread: Id, fromSeq: number, toSeq: number): Promise<readonly Act[]>;
  act(id: Id): Promise<Act | null>;
  /** Several Acts by id in one read; an id that is not an Act (or none the reader may see) is left out. Order is not promised. */
  actsById(ids: readonly Id[]): Promise<readonly Act[]>;
  /**
   * The landed card Acts whose public `cut.play` names one of these plays, in one read: what the log reads to say a Gimmick ended at the cut, wherever the log has paged to.
   * The cut is public on the Act, so this reads nothing private. A play nothing cut has no Act here; order is not promised.
   */
  actsCutting(plays: readonly Id[]): Promise<readonly Act[]>;
  /** The first post (seq 1) of each of these threads, in one read; a thread with none the reader may see is left out. Order is not promised. */
  openingActs(threads: readonly Id[]): Promise<readonly Act[]>;
  /** A post's every version, the original first, each as it was written. */
  history(post: Id): Promise<readonly Act[]>;
  /** The threads spun from an Act, oldest first, at most `limit` (default `SPUN_FROM_MAX`): a result as long as the limit may be cut. */
  spunFrom(act: Id, limit?: number): Promise<readonly ThreadSummary[]>;
  /**
   * The threads spun from any of these Acts, oldest first, in one read (a page asks once, not once
   * per post), at most `limit` rows in all; each names its origin in `originActId`. A result as long
   * as `limit` may be cut, and an Act with none in it may have some.
   */
  spunFromMany(acts: readonly Id[], limit: number): Promise<readonly ThreadSummary[]>;
  /**
   * What a page reads of the plays on these posts (at most 200 at a time), in one read: the plays that hold a place on each (a card, at any reach, that is not ended, and a back that is live), the newest and the most-drawn play of
   * each kind whether it is over or not, and the Acts beside them that end or spring them (`card_end`, `spring`, `take_back`), each play once, in the order of their dates; and a count for each kind of a post.
   * A back is one kind that names no card (`card` null), counted once sprung. The same for every caller.
   */
  postPlays(posts: readonly Id[]): Promise<PostPlaysRead>;
  /**
   * A page of a post's older plays of a kind (`card` null for card backs): those not in force, newest first, strictly before `before` (the `next` of the page before, null for the first page), at most `size` (1 to 50), with their ends,
   * their public tallies, the reader's own reactions, the threads spun from them and their casters. `next` is the cursor of the next page, null where none are left.
   */
  kindPlays(post: Id, card: string | null, before: { readonly at: string; readonly id: Id } | null, size: number): Promise<KindPage>;
  /**
   * The `card_end` and `open_gift` Acts whose target is one of these Acts (a play, a box, or a lockout's spring), read by target alone: a play's place
   * on its post, and how many plays the post holds, do not matter. Each names what it ends or opens in `targetActId`. An empty list reads nothing.
   */
  cardEnds(targets: readonly Id[]): Promise<readonly Act[]>;
  /**
   * The live plays above a page's posts (effects_above, 0055): on any of these characters, on this thread and on this board, oldest
   * first, in one batched read (a page asks once, however many posts it holds). Each play's Act sits where it was played; its `target`
   * is the character, thread or board it lands on, and it is drawn there until `endsAt`. Public: nothing about who owns a character.
   */
  effectsAbove(characters: readonly Id[], thread: Id | null, board: Id | null): Promise<readonly PlayAbove[]>;
  /** The board's pinned threads (pinned_threads, 0055), newest pin first: one read of the board's live pins, never of its threads. */
  pinnedThreads(board: Id): Promise<readonly PinnedThread[]>;
  /** The state each play's effect has saved (the post's author saves it), by play; a play that has saved none is absent. Any signed-in reader may read it. */
  effectStates(plays: readonly Id[]): Promise<Readonly<Record<Id, EffectState>>>;
  /**
   * The tails of a page of posts (`post_tails`): every row of every writing play on them, in version order then play order, and the waiting jobs.
   * At most 200 posts a call (the server refuses more); a post with no writing play has no row. The same for every signed-in reader.
   */
  tails(posts: readonly Id[]): Promise<readonly Tail[]>;
  /** A play's moment (`PlayMoment`), read once when asked for; null for an id that is no play on a post. Any signed-in reader may read it. */
  playMoment(play: Id): Promise<PlayMoment | null>;
  /** A rewind play's view (`Rewind`), read once when asked for; null for an id that is no rewind play on a post. Any signed-in reader may read it. */
  rewindView(play: Id): Promise<Rewind | null>;
  /** The moments a rewind of a post may name, oldest first, at most 101; none for an id that is no post. The same for every signed-in reader. */
  rewindPoints(post: Id): Promise<readonly RewindMoment[]>;
  /** A spin's moment (`PlayMoment`, 0351), read once when asked for; null for an id that is no spin, or a spin that names no post. Any signed-in reader may read it. */
  spinMoment(spin: Id): Promise<PlayMoment | null>;
  /** Debuted characters with their profiles; an id not among them (waiting, or none) is left out. */
  characters(ids: readonly Id[]): Promise<readonly Character[]>;
  characterCounts(id: Id): Promise<CharacterCounts>;
  /** A page of postbits' counts in one read: each character's posts (kind post, edits not counted), every id asked about, 0 where none or not debuted. */
  characterStats(ids: readonly Id[]): Promise<Readonly<Record<Id, { readonly posts: number }>>>;
  /**
   * A page of a character's public Acts of those kinds, newest first, for its public record and a profile's latest rows.
   * It carries no total: a page is never counted (that would read the character's whole history on every view); a record's
   * totals are `characterCounts` (posts, threads, spins, cards).
   */
  characterActs(id: Id, kinds: readonly ActKind[], page: { readonly offset: number; readonly limit: number }): Promise<readonly Act[]>;
  /** Every Act asked about, with an empty tally where none has been left. */
  tallies(acts: readonly Id[]): Promise<Readonly<Record<Id, Tally>>>;
  /** Every thread asked about, 0 where none has been counted yet (the count moves hourly, never live). */
  viewCounts(threads: readonly Id[]): Promise<Readonly<Record<Id, number>>>;
  season(): Promise<Season | null>;
  /**
   * A page of the open season's standings: every debuted character, ranked by standing (ties share a place, and the next
   * standing takes the next place: dense, #453), then by name; at most 1,000 rows, empty past the end. The whole season is
   * never read at once, and a page costs the page on the server (one range of an index, and a probe for each distinct
   * standing above it, never a ranking of the season).
   */
  standingsPage(offset: number, limit: number): Promise<readonly Standing[]>;
  /**
   * The open season's standing of each character asked about, and nothing else: 0 for one with no standings row (a debuted
   * character with nothing settled yet, which is all this is asked about), so a page of postbits reads one row each and
   * never ranks the season.
   */
  standingAmounts(ids: readonly Id[]): Promise<Readonly<Record<Id, number>>>;
  /**
   * One debuted character's standing, its place and how many characters have debuted, or null for one that has not (or none):
   * the profile's "Place 7 of 40", computed on the server by counting index ranges (never by ranking the season) and a counter.
   */
  standingPlace(id: Id): Promise<StandingPlace | null>;
  /** How many characters have debuted, as the standings list them: a counter's one row, never a count of the standings. */
  standingsCount(): Promise<number>;
  /** When the season's standings were last settled: the latest settlement's end. */
  lastSettledAt(): Promise<string | null>;
  classReveals(characters: readonly Id[]): Promise<readonly ClassReveal[]>;
  /** Where each of these characters entered (the debut band): one entry for each distinct id the directory holds, none for another. */
  entrances(characters: readonly Id[]): Promise<readonly Entrance[]>;
  turnsAnnounced(characters: readonly Id[]): Promise<readonly TurnAnnounced[]>;
  /** The adoptions out of the Pound of these characters (from `placements_public`), oldest first: each one makes a class revealed before it out of date. */
  placements(characters: readonly Id[]): Promise<readonly Placement[]>;
  nextSettlementAt(): Promise<string | null>;

  /* The player's own. */
  myCharacters(): Promise<readonly MyCharacter[]>;
  wallet(): Promise<Wallet>;
  myReactions(acts: readonly Id[]): Promise<readonly MyReaction[]>;
  myCards(): Promise<readonly HeldCard[]>;
  /** The Vending Machine's slots as everyone sees them now, in grid order: public, the same for every caller, a hidden slot absent. */
  machine(): Promise<readonly Slot[]>;
  /** Every slot of the machine, hidden ones too, in grid order, as an admin sees them. An admin's alone; anyone else is refused (the call throws). */
  adminMachine(): Promise<readonly AdminSlot[]>;
  /** The live pins on staff threads, oldest pin first, for the Machine screen (`admin_staff_pins`). An admin's alone; anyone else is refused (the call throws). */
  adminStaffPins(): Promise<readonly StaffPin[]>;
  /** An admin takes a staff thread's pin down (`unpin_staff_thread`, 0448). A thread with no live pin is refused in the server's words ("That thread has no live pin."). */
  unpinStaffThread(thread: Id): Promise<Answer<{ readonly thread: Id }>>;
  /**
   * Saves a slot's availability and price (`set_slot`). A price is at least 1 (hundredths of an orb). Taking a pack off sale ends, as reversed by the admin, every
   * Pull whose card is then in no pack on sale; `ended` counts them. An admin's alone.
   */
  setSlot(slot: Id, availability: AdminSlot['availability'], price: number): Promise<Answer<{ readonly slot: Id; readonly ended: number }>>;
  /** Swaps a slot with its neighbor in the grid (`move_slot`); the first slot up and the last slot down answer `moved: false` and change nothing. An admin's alone. */
  moveSlot(slot: Id, direction: 'up' | 'down'): Promise<Answer<{ readonly slot: Id; readonly moved: boolean }>>;
  /**
   * Saves the machine page in one transaction (`save_machine`): the slots in the order given (all of them, each once) and each one's availability and price. A refusal
   * anywhere in the list saves nothing; its `field` is `<slot id>/availability` or `<slot id>/price` where one slot's word is at fault, so the page can mark it.
   * `ended` counts the Pulls this ended (see `setSlot`). An admin's alone.
   */
  saveMachine(changes: readonly { readonly slot: Id; readonly availability: AdminSlot['availability']; readonly price: number }[]): Promise<Answer<{ readonly ended: number }>>;
  /** Which of these plays the player has released themselves from (Stick Around's certification): the player's own rows, never counted or broadcast. */
  myReleases(plays: readonly Id[]): Promise<readonly Id[]>;
  /** The furthest seq read in each thread asked about; a thread never read is absent. */
  reading(threads: readonly Id[]): Promise<Readonly<Record<Id, number>>>;
  /**
   * Never lowers what was read; `through` is the HUD's character, if one is chosen. Says whether it
   * was recorded, never with a refusal's words: a read mark is no action of the player's, and one
   * not recorded (signed out, no answer) is simply sent again with the next position.
   */
  markRead(thread: Id, seq: number, through: Id | null): Promise<boolean>;
  /**
   * One presence poll: marks `through` (the HUD's mask; null for none) present at the place, unless it is hidden or
   * retired, and answers the place's box. A mask arrives on its first poll and leaves only by aging out: a poll
   * through another mask never removes this one. Rejects on a refusal or a lost answer, so the caller counts failures.
   */
  here(place: PresencePlace, through: Id | null): Promise<Presence>;
  /** The frame and the HUD in one read. Refused for a visitor, as the server refuses it. */
  boot(): Promise<Boot>;
  /** The index in one read. */
  indexPage(): Promise<IndexPage>;
  /** A board's page in one read; null where the board does not exist. `effectCards` names the cards the instance draws an effect for. */
  boardPage(slug: string, page: number, effectCards: readonly string[]): Promise<BoardPage | null>;
  /** The posts that match a search, a page at a time; `after` is the previous page's `next`. Refused (rejects) on an argument out of range, as the server refuses it. */
  searchPosts(q: SearchQuery, after?: SearchCursor | null): Promise<SearchPage<PostHit>>;
  /** The threads that match a search, each once with its best snippet, paged as `searchPosts` is. */
  searchThreads(q: SearchQuery, after?: SearchCursor | null): Promise<SearchPage<ThreadHit>>;
  /** Suggestions for a prefix of 2 to 100 characters; an empty prefix with only threads asked lists the newest threads. */
  suggest(prefix: string, options?: SuggestOptions): Promise<Suggestions>;
  /** A thread's page in one read, at a page or around a seq (the seq wins); null where the thread does not exist. Also the read for a next page and a gap. A null `perPage` is the instance's own postsPerPage, which the server reads (a first load does not know it yet). */
  threadPage(thread: Id, at: { readonly page?: number | null; readonly seq?: number | null }, perPage: number | null, effectCards: readonly string[]): Promise<ThreadPage | null>;
  /** How a visit went (`VisitStory`), read when its Lens tab opens: its thread and post are the page's. */
  visitStory(thread: Id, visit: Id, post: Id): Promise<VisitStory>;
  /**
   * A report, a verdict, an appeal or a ruling and the rest of its exchange (the ORIGIN box of a spun thread): the ask, its answer (null while none), and for an appeal the punishment it is of.
   * Rejects where `origin` is none of the four kinds or cannot be found, so the box shows Try again.
   */
  exchange(origin: Id): Promise<Exchange>;
  /**
   * One try to talk a visit down, through this character (`intercept`): a quiz's `answer` is one of its choices; a bribe and a distraction take none.
   * Refused in the server's words (a character that has tried, a quiz another of the player's characters has answered, a visit that is over, a short wallet).
   */
  intercept(through: Id, visit: Id, answer: string | null): Promise<Answer<InterceptResult>>;
  /**
   * Reports a post through this character (the staff function's player door): paid, public, and answered at once by the Mod on the board's beat. Refused in the server's words
   * (a banned character, a day's quota spent, a short wallet); a judgment that failed refunds it and says so.
   */
  fileReport(through: Id, post: Id, reason: string): Promise<Answer<ReportResult>>;
  /** Appeals one of this character's punishments (an infraction's Act, or a ban's): a plea, a price, one appeal per punishment. */
  fileAppeal(through: Id, punishment: Id, plea: string): Promise<Answer<AppealResult>>;
  /** How many reports this character may still make today (UTC). Shown only to the player of that character; null where it could not be read. */
  reportsLeft(character: Id): Promise<number | null>;
  /**
   * Reports a version (a post, or one of its edits) to admins (`report_post`): the account's own report, never a character's. Refused in the server's words; the refusal for the
   * open-report limit has `field: REPORT_LIMIT`, and the form then asks `myOpenReports` for the account's own count. `note` is at most 1000 characters.
   */
  reportPost(version: Id, section: string, note: string): Promise<Answer<null>>;
  /** How many reports to admins the signed-in account holds open and the most it may (`my_open_reports`): the caller's own count, shown only to them; null where it could not be read. */
  myOpenReports(): Promise<{ readonly open: number; readonly most: number } | null>;
  /** The author's own words of a post hidden until they edit it, or where it waits for an admin (`my_hidden_version`); null for anyone else's post or a post that is not so hidden. It rejects where it could not be read. */
  myHiddenVersion(post: Id): Promise<MyHiddenVersion | null>;
  /** The public name of the Mod on a board's beat, who judges its reports, and the board's name; null where no Mod is on staff. */
  beatMod(board: Id): Promise<{ readonly mod: string; readonly pronouns: PronounSet; readonly board: string } | null>;
  /** The ban now running on a character the player plays now (`punishments_now`), whoever played it when it was given, for the appeal to the Boss; null where it is not banned. */
  myBan(character: Id): Promise<MyBan | null>;
  /** The player's own characters in one read, with what the Characters and Edit profile screens draw of each. */
  myCharactersPage(): Promise<MyCharactersPage>;
  /**
   * The caller's own application whose name was taken by the time its code was used (`my_application`, 0930); null when there is none, it
   * has lapsed (seven days), or a character has been made since.
   */
  myApplication(): Promise<MyApplication | null>;
  /** The season page in one read, by `tab` ('news', else the standings or a finished `season`'s table, at `page` or around `character`); null where the season does not exist. */
  seasonPage(tab: string | null, season: number | null, character: Id | null, page: number | null): Promise<SeasonPage | null>;
  /** The Alerts page in one read, the rows at or before `before`. */
  alertsPage(before: string | null): Promise<AlertsPage>;
  /** The Updates page in one read: a page of Updates at or before `before`, `update` open (the newest when null); a handover (its `season_handovers` id) asks an admin's queue as well. */
  updatesPage(update: Id | null, before: string | null, handover: number | null): Promise<UpdatesPage>;
  /** The admin queue page in one read; null for a caller who is not an admin. */
  queuePage(): Promise<QueuePage | null>;
  /** Every job's schedule and last good run (`job_status`): the same for every caller, the rows `jobHealth` reads. */
  jobStatus(): Promise<readonly JobRow[]>;
  /** The Jobs page in one read (`admin_jobs`); null for a caller who is not an admin. */
  adminJobs(): Promise<AdminJobs | null>;
  /** The links page in one read (`admin_links`); null for a caller who is not an admin. */
  linksPage(): Promise<LinksPage | null>;
  /** An admin closes an open flag (`close_link_flag`): 'known' needs a second account, records the pair and closes every open flag of it. */
  closeLinkFlag(flag: number, as: 'dismissed' | 'known' | 'acted'): Promise<Answer<null>>;
  /** An admin removes a known link, the pair given in either order (`remove_known_link`). */
  removeKnownLink(a: Id, b: Id): Promise<Answer<null>>;
  /** An admin lets one exact address, a spelling of a door flag's account's address, have a login of its own, and closes the flag (`allow_door_address`). */
  allowDoorAddress(flag: number, address: string): Promise<Answer<null>>;
  /** An admin takes back an allowed address that no account has used yet (`remove_address_allowance`). */
  removeAllowedAddress(allowance: number): Promise<Answer<null>>;
  /** Whether `Settings.conduct.adminAddress` is set (`admin_address_set`), the one boolean the admin pages' strip needs; null for a caller who is not an admin. */
  adminAddressSet(): Promise<boolean | null>;
  /** The reports screen in one read; null for a caller who is not an admin. */
  reportsPage(): Promise<ReportsPage | null>;
  /** An admin decides an open report with one to six outcomes (`decide_report`); each tells the author what it says, the reporter is told the same whatever was decided. */
  decideReport(report: number, outcomes: readonly ReportOutcome[]): Promise<Answer<{ readonly decisions: readonly number[] }>>;
  /** An admin acts with no report (`decide`): approve or unhide a version, hide it again, or act on an account. */
  decide(on: { readonly account?: Id; readonly version?: Id }, outcome: DecideOutcome, until?: string, note?: string): Promise<Answer<null>>;
  /** The log in one read, the rows at or before `before`. */
  logPage(before: string | null): Promise<LogPage>;
  /** What admins did to the player's own posts, newest first (`my_conduct_log`): the log says each in plain words. Empty where signed out. */
  conductLog(): Promise<readonly ConductLogRow[]>;
  /** A character's profile page in one read; null where the character is not shown. */
  profilePage(character: Id): Promise<ProfilePage | null>;
  /** A page of the member list in one read (members_page, 1025), 50 rows; `sort` is a `MemberSort` (anything else is `name`) and the page is held to 1 to 10000. */
  membersPage(sort: string, page: number): Promise<MembersPage>;
  /** A page of a character's record in one read; null where the character is not shown. */
  recordPage(character: Id, kind: RecordKind, page: number): Promise<RecordPage | null>;
  /** A place's presence box on its own: it marks no one present, which is `here`'s. */
  presenceBox(place: PresencePlace): Promise<Presence>;
  /** Hides a mask of the player's from every presence box, or shows it again; answers whether it is now hidden. */
  setPresenceHidden(character: Id, hidden: boolean): Promise<Answer<boolean>>;
  preferences(): Promise<Preferences>;
  setPreferences(p: PreferencesPatch): Promise<Answer<Preferences>>;
  /**
   * Records that the account closed the cue of the card `card` (its key): added once, however often it is called, and answered
   * with the preferences. Refused for a key that is not a card's key or a 65th closed cue.
   */
  closeCue(card: string): Promise<Answer<Preferences>>;
  /**
   * Records that the account followed the cue of the card `card` (its key): added once, however often it is called, and answered
   * with the preferences. Refused for a key that is not a card's key or a 65th followed cue.
   */
  followCue(card: string): Promise<Answer<Preferences>>;
  /** Marks the welcome seen, once: a second call leaves the first time. Answers the preferences. */
  seeWelcome(): Promise<Answer<Preferences>>;
  /** Records that the account has seen the tip `key`, once however often it is called. Refused for a key that is not a tip's key or a 65th. */
  seeTip(key: string): Promise<Answer<Preferences>>;
  /** "Skip tips": turns the tips off, keeping what was seen. */
  skipTips(): Promise<Answer<Preferences>>;
  /** The Tips switch turned on: turns the tips on and forgets nothing, so what was seen stays seen. */
  resumeTips(): Promise<Answer<Preferences>>;
  /** "Show tips again": turns the tips on and forgets the tips seen and the cards met. The welcome stays seen. */
  restoreTips(): Promise<Answer<Preferences>>;
  /**
   * "Replay the HUD tour": forgets the tour's tips alone (`tour-plate`, `tour-orbs`, `tour-hand`), turns the tips on, and marks the welcome
   * seen if it never was (the tour waits on it), keeping a first time.
   */
  replayTour(): Promise<Answer<Preferences>>;
  /**
   * Marks Alerts as opened at `at` (an ISO time) on the account, and answers the mark as it now stands. Only forward: an older time
   * leaves the mark and answers it, and a time past the server's clock is taken as now.
   */
  seeAlerts(at: string): Promise<Answer<string>>;
  /** Marks the settlement ending at `endsAt` (an ISO time) as seen on the account, as `seeAlerts` does: only forward; answers the mark. */
  seeSettlement(endsAt: string): Promise<Answer<string>>;
  /**
   * Whether the player follows the thread: their own choice, else whether one of their characters started it (`following_thread`).
   * Rejects when it cannot be read or nobody is signed in; it is the player's own fact and appears in no public read.
   */
  following(thread: Id): Promise<boolean>;
  /** Follows the thread (`on` true) or stops following it, and answers the state now. Refused for a thread that does not exist or no one signed in. */
  follow(thread: Id, on: boolean): Promise<Answer<boolean>>;
  /** The threads the player follows that have posts past their place, newest first, at most 50 (`my_followed_threads`). */
  followed(): Promise<readonly FollowedThread[]>;
  /**
   * A page of the player's Alerts (`my_alerts`), newest first: the newest `ALERTS_PAGE` lines older than `before` (an ISO time,
   * exclusive; none for the newest page), and every line sharing the instant of the last, so a later page never repeats one. The
   * next page is read from the oldest `at` of this one. Written alerts, followed threads with new posts and settlements that moved
   * the player's characters; every player's news joins it in the updates and season-news builds. Rejects when it cannot be read.
   */
  alerts(before?: string | null): Promise<readonly Alert[]>;
  /** How many alerts arrived after the account's mark (`my_alerts_unread`), at most `ALERTS_UNREAD_BOUND`; a result at the bound is shown "9+". Rejects when it cannot be read. */
  alertsUnread(): Promise<number>;
  /**
   * Whether the settlement `id` moved the caller's characters (`my_settlement_moved`): how many of them, and when it was applied (an ISO time), or
   * null when it moved none, is another player's alone, or does not exist; the answer has the same shape for any id. Read at a random moment after a
   * settlement is announced, so no client asks in the same instant. Rejects when it cannot be read.
   */
  settlementMoved(id: string): Promise<{ readonly count: number; readonly at: string } | null>;
  /**
   * When the caller's account was opened (an ISO time; accounts.created_at, read by its own account alone), or null where it is older
   * than anything this backend holds: an account that has never opened Alerts counts as new only what arrived after it joined (issue
   * #148), so the page's divider starts here when there is no mark. Rejects when it cannot be read.
   */
  accountOpenedAt(): Promise<string | null>;
  /**
   * A page of the Updates, newest first, `UPDATES_PAGE` to a page: those older than `before` (an ISO time, exclusive; none for the
   * newest page). The developer persona's posts, which anyone signed in reads; they are the same for every reader.
   */
  updates(before?: string | null): Promise<readonly Update[]>;
  /**
   * A page of the season's news (`season_news`), newest first: the newest `SEASON_NEWS_PAGE` older than `before` (an ISO time, exclusive; none
   * for the newest page) and every item sharing the instant of the last. Public: the same for every reader, and no character is marked as the
   * player's own (a screen marks them from `myCharacters`).
   */
  seasonNews(before?: string | null): Promise<readonly SeasonNewsItem[]>;
  /** The seasons whose results have landed (`finished_seasons`, 0099), newest first, at most 200. Public. */
  finishedSeasons(): Promise<readonly SeasonFinished[]>;
  /** A page of a finished season's final table (`results_page`, 0099): 50 rows by place, then name, then character; a season without results, or a page past the end, is empty. */
  resultsPage(season: number, page: number): Promise<readonly SeasonResultRow[]>;
  /**
   * A character's index in that table's order (`result_place`, 0099), counted from 0 and not a place number, so the page holding it is
   * `Math.floor(index / 50) + 1`; null where the season has no row for it.
   */
  resultPlace(season: number, character: Id): Promise<number | null>;
  estimate(): Promise<Estimate>;
  /** The lines of a page of the player's own log (`logPage`'s `log`): the newest with no cursor, then each older page from the last one's `before`. */
  log(before?: string | null): Promise<Log>;
  invites(): Promise<readonly MyInvite[]>;
  createInvite(): Promise<Answer<{ readonly invite: number; readonly code: string }>>;
  reissueInvite(invite: number): Promise<Answer<{ readonly invite: number; readonly code: string }>>;

  /*
   * Acting, as one of the player's characters. `framing`, on a post, a thread start and a spin, is the ids the body's counterfeit quotes name
   * (`framedIn`, composer/text.ts); each debuted character of another player that the body names is told (the `framed` alert, 0118).
   */
  startThread(board: string, character: Id, title: string, body: string, framing?: readonly Id[], poll?: PollDraft): Promise<Answer<{ readonly thread: ThreadSummary; readonly act: Act }>>;
  /** `poll` puts a poll on the post (0395); a draft the settings refuse, or the database does, comes back in its words. */
  post(thread: Id, character: Id, body: string, quote: Id | null, framing?: readonly Id[], poll?: PollDraft): Promise<Answer<Act>>;
  /** `poll` left out keeps the post's poll, a draft sets one (replacing the old, until it has ballots), `{ removed: true }` takes it away. */
  edit(post: Id, character: Id, body: string, poll?: PollDraft | { readonly removed: true }): Promise<Answer<Act>>;
  /** One ballot of the character's on a poll: its picks (distinct option numbers, at most the poll's `pick`), or none to withdraw. The latest ballot before the poll's end counts. */
  castBallot(poll: Id, character: Id, picks: readonly number[]): Promise<Answer<PollWritten>>;
  /** The poll's own character closes it early. */
  closePoll(poll: Id, character: Id): Promise<Answer<PollWritten>>;
  /** An admin closes any poll; the Act has no character and says it is an admin's. */
  closePollAsAdmin(poll: Id): Promise<Answer<PollWritten>>;
  /** A public poll's ballots, the changes included, newest first, 50 at a time; `after` is the last ballot of the page held (`at` and `act`). A secret poll is refused. */
  pollBallots(poll: Id, after?: { readonly at: string; readonly act: Id }): Promise<Answer<PollBallotsPage>>;
  /** `board` is the slug of the board the thread opens on (0444); left out, today's board (the origin's thread's, or the players' board from The System's), with a bar checked on it. */
  spin(origin: Id, character: Id, title: string, body: string, framing?: readonly Id[], at?: Id, board?: string): Promise<Answer<{ readonly thread: ThreadSummary; readonly act: Act }>>;
  /**
   * A barred character's apology (`apologize`, 0130): the spin of the move that bars it, onto the board it bars, with the bar the one thing skipped, and a waiting
   * apology the move's staff member rules on. Refused while the character is banned, on a move that is not this character's or has ended, while one waits, and
   * within `Settings.apology.apologyEveryHours` of the last (the refusal names the time the next opens). `framing` is a spin's: the characters its counterfeit quotes name are told.
   */
  apologize(move: Id, character: Id, title: string, body: string, framing?: readonly Id[], board?: string): Promise<Answer<{ readonly thread: ThreadSummary; readonly act: Act }>>;
  /**
   * What a spin's form offers (`spin_places`, 0444): the slug of today's board for the origin (null for no Act) and every open board that is not The System's, in the index's order,
   * with whether the character is barred from it and until when (null: no end set). The character must be the caller's. A failed read throws.
   */
  spinPlaces(origin: Id, character: Id): Promise<SpinPlaces>;
  /**
   * Buy a card from its slot of the Vending Machine, from the settled wallet only: the ghost estimate cannot be spent. The slot is
   * sent with the price it showed, and the server refuses, in plain words, a price that is no longer its own. Private, and nothing
   * about it is broadcast.
   */
  buyCard(slot: Slot): Promise<Answer<Bought>>;
  /**
   * Buy a pack from its slot, the same way; the server rolls it, and it comes back opened: the cards it gave in pull order, already in
   * the hand. Private.
   */
  buyPack(slot: Slot): Promise<Answer<Opened>>;
  /** The packs the account was given and has not opened, newest first (`my_packs`): a sealed pack's cards are readable by no one. Private. */
  sealedPacks(): Promise<readonly SealedPack[]>;
  /**
   * Open one of the account's own sealed packs (`open_pack`): its cards, in the pack's order, are in the hand. Moves no Aura, so no balance comes back. A pack
   * that does not exist and one that is another account's are refused in the same words, and so is one already open. Private.
   */
  openPack(pack: Id): Promise<Answer<Unsealed>>;
  /**
   * A page of the Trading Post's list (`trading_page`): `tab` is every open offer ('open', the caller's own marked `mine`) or the caller's own ('mine'); `item` narrows to the offers a line of which names that item exactly, on either side
   * (a pack by its kind); `canFill` keeps the offers the caller's own hand fills in full (the open tab, their own never); `before` is the previous page's `next`. With `canFill` a page may be short, or empty, with `next` set (a call scans a bounded number of candidates): keep reading from `next` until it is null. The same for every viewer but `mine`; no account, taker or pack id.
   */
  tradingPage(tab: 'open' | 'mine', item: TradeItem | null, canFill: boolean, before: TradeCursor | null): Promise<TradingPage>;
  /** Recently traded (`trades_recent`): taken offers, newest first, 25 to a page, by what each gave and what the taker gave for it; no account and no taker. */
  tradesRecent(before: TradeCursor | null): Promise<TradesRecent>;
  /**
   * Post an offer (`post_offer`): `give` is set aside at once (a card or a gear with a count, or one sealed pack by its id) and `want` is what it asks (exact items or groups). Refused in the rules' words (engine/rules/trades.ts) when the
   * shape is wrong, and in the database's when the caller does not hold what it gives or holds the most offers open. Private.
   */
  postOffer(give: readonly GiveLine[], want: readonly WantLine[]): Promise<Answer<OfferPosted>>;
  /** Take an open offer with `picks`, the copies that fill each of its lines in order. "This offer is no longer open." where it ended, was taken or never was; "That's your own offer." for the caller's own. Private. */
  takeOffer(offer: Id, picks: readonly (readonly TradePick[])[]): Promise<Answer<OfferTaken>>;
  /** Withdraw the caller's own open offer: what it set aside comes back. "No such open offer." for one that is not the caller's, has ended or never was, in one sentence. Private. */
  withdrawOffer(offer: Id): Promise<Answer<OfferWithdrawn>>;
  /** An admin ends any open offer (`close_offer_as_admin`): its escrow goes back and its offerer is told. */
  closeOfferAsAdmin(offer: Id): Promise<Answer<OfferClosed>>;
  /**
   * Play a card the player holds on a post, as one of their characters: the card's own settings (`config`), the caster's message (plain
   * text, at most 200 characters, may be empty), the price its rules decide from the post as it stands. The card's Act comes back.
   * Beyond a post (`reach`), `target` is the character, the thread or the board, and a character play names the post whose postbit
   * took it (`fromPost`); the Act comes back with its reach, its target and its end in its payload (0055_card_reach.sql). A surface card's play carries
   * its first draw (`first`, the card's own shape): a play without one is refused ("draw your tag first"), the refusal on the field `first`.
   * A card that replies carries `reply`, the caster's post written with the play: it lands under the target while the play is in force, and a play without one is refused ("write the reply this card carries"). A cast that is caught writes none.
   * A card that wraps another (design 1.4) carries `gift`, one of three (`Gift`): a card from the caster's hand to spring on the post with the configuration of it, a card to give, or a piece of gear to give, sent apart from `config` so it never joins the box's payload; any other card is refused one, and a wrapper without one is refused. The caster pays the box's price and the gift's own on the post, both at the wrap.
   */
  playCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, message: string, reach?: Reach, fromPost?: Id, first?: unknown, reply?: { readonly body: string; readonly framing?: readonly Id[] }, boardThread?: Id, gift?: Gift): Promise<Answer<Act>>;
  /**
   * Open a present (design 1.4): only the account that owns the post's character can; anyone else is refused ("only this post's author can open it"), and so is a box already opened or ended. The box's play ends and its slot is free, then a Move to spring is tried on the post as a cast by the giver's character, at no price: `did` is `landed` with the gift's own play, or `returned` with the words the landing refused it in (a ward, a full post), the gift then back in its giver's hand and `gift` null. A card or a gear given goes to the opener's hand or wardrobe: `did` is `given` and `gift` is null.
   */
  openGift(box: Id): Promise<Answer<{ readonly box: Id; readonly did: 'landed' | 'returned' | 'given'; readonly gift: Act | null; readonly why: string | null; readonly inside: { readonly card: string; readonly became?: string } | { readonly gear: string } | null }>>;
  /**
   * Give `amount` (hundredths, one the drive offers) to a drive, as one of the player's characters: the gift's Act and the giver's balance after.
   * A closed drive, an amount not offered, a short wallet, a banned character and a thing that is no drive are refused in the database's words.
   */
  donate(character: Id, drive: Id, amount: number): Promise<Answer<Donated>>;
  /** Each drive's total, count and latest gifts, in the order asked, in one call (`drive_gifts`, at most 100 drives): an id that is no drive is zeros. */
  driveGifts(drives: readonly Id[]): Promise<readonly DriveGifts[]>;
  /** The gifts of one drive after the cursor, newest first (`drive_gifts_page`). */
  driveGiftsPage(drive: Id, before: GiftCursor): Promise<DriveGiftsPage>;
  /**
   * Set a card the player holds face down on a post of the character's own (the card mechanic's design, section 3): its Act, a card
   * back, comes back naming no card. A trap that strikes carries the struck card's settings (`config`), which that card's rules check.
   * A Move may be set with `when`, its conditions (quote-conditions design, section 1): sent only when one is set, and never for a set card. A surface card is never set (faceUpOnly), so a set carries no drawing.
   */
  setCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, when?: SetConditions): Promise<Answer<Act>>;
  /**
   * Take a card the player set face down back into the hand, before it springs and before its time ends (`take_back`): the setter's own back on a post
   * of the character's, free, and its Act (a take-back, naming the set) comes back. A back that is not the player's, or that has ended, is refused in the same words.
   */
  takeBack(character: Id, set: Id): Promise<Answer<Act>>;
  /** Take a given-up character back, or ask to while a file is open on it. */
  reclaim(character: Id): Promise<Answer<{ readonly waits: boolean }>>;
  /** Give a character up to the Pound. */
  giveUp(character: Id): Promise<Answer<{ readonly thread: Id }>>;
  /** Write a letter for a character waiting in the Pound. */
  writeLetter(character: Id, cls: string, body: string): Promise<Answer<{ readonly closesAt: string; readonly balance: number }>>;
  /** The characters waiting in the Pound, a page at a time. */
  poundPage(before: PoundCursor | null): Promise<PoundPage>;
  /** Use a card the player holds on a post of the character's own (a ward), as a play is: its Act comes back, with its end. */
  useCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, message: string, reach?: Reach, fromPost?: Id): Promise<Answer<Act>>;
  /** Which card each of the player's own card backs among these sets is (`my_face_down`), by set; another's back is absent. */
  myFaceDown(sets: readonly Id[]): Promise<Readonly<Record<Id, string>>>;
  /** Release the player from a play's effect, for good and on every device; the player's own, and said again it is the same. */
  releaseEffect(play: Id): Promise<Answer<{ readonly play: Id; readonly releasedAt: string }>>;
  /** Save the state of a play's effect, as the character that wrote the post it landed on (no one else may); the card's rules bound what it holds. */
  saveEffect(play: Id, character: Id, state: Readonly<Record<string, unknown>>): Promise<Answer<{ readonly play: Id; readonly savedAt: string }>>;
  /**
   * Add a drawing to a surface play (a play of a card with `CardRules.surface`), as one of the player's characters: the card's rules check its shape
   * and the database holds the limits (its refusal comes back in its words). The Act comes back with the cells covered and the live list.
   */
  draw(play: Id, character: Id, input: unknown): Promise<Answer<SurfaceWritten>>;
  /** Take ink off a surface play, as the character that wrote the post (any other is refused); the same answer as a draw. */
  wash(play: Id, character: Id, input: unknown): Promise<Answer<SurfaceWritten>>;
  /** A surface play's live draws and washes, oldest first (`surface_acts`); null where the play has no surface. */
  surfaceActs(play: Id): Promise<SurfaceActs | null>;
  /** Leave a reaction: an instance's kind, or a post-local one (key `x-…`) its post offers. The tally is null where the post's totals are hidden (a blind post), for everyone alike. `keepalive` asks the request to outlive the page (a tab closing). One that has no answer yet as the page closes is sent once more then, as the same press. */
  react(act: Id, character: Id, kind: string, opts?: { readonly keepalive?: boolean }): Promise<Answer<{ readonly act: Id; readonly tally: Tally | null }>>;
  /** An announced Turn names its `thread` and is posted there at once; a silent one is posted nowhere and takes none. */
  turn(character: Id, to: string, loudness: 'silent' | 'announced', showFrom: boolean, showTo: boolean, thread?: Id): Promise<Answer<TurnAsked>>;
  /** Announces and commits a silent Turn that is waiting (`announce_turn`, 0435): where, and which of its classes it names. */
  announceTurn(character: Id, thread: Id, showFrom: boolean, showTo: boolean): Promise<Answer<TurnAsked>>;
  withdrawTurn(character: Id): Promise<Answer<{ readonly withdrawn: true }>>;
  unmask(character: Id, thread: Id, message: string): Promise<Answer<Act>>;
  /** `pronouns` left out: the instance's default (`Settings.pronouns`), as the server takes it. */
  createCharacter(name: string, cls: string, pronouns?: PronounSet): Promise<Answer<CreatedCharacter>>;
  /** `pronouns` left out: the stored set stays. */
  setProfile(character: Id, title: string, signature: string, pipStyle: string, pronouns?: PronounSet): Promise<Answer<Character>>;
  setAvatar(upload: AvatarUpload): Promise<Answer<Character>>;

  /* Gear, trophies and Random Events (the cosmetics design). */
  /** Each gear the player holds with its copies and where they are worn: the player's own, empty for one who holds none. */
  wardrobe(): Promise<Answer<readonly WardrobeItem[]>>;
  /** Saves what a character wears, the whole outfit replacing the one before (`set_outfit`); refused in the server's words (a layer shared, a copy not free, too many pieces). Through a character the player plays. */
  setOutfit(character: Id, pieces: readonly Piece[]): Promise<Answer<{ readonly worn: number }>>;
  /** A page of a character's standing awards, newest first, `TROPHIES_PAGE` to a page; `cursor` continues after the last of the page before. Public. */
  trophies(character: Id, cursor?: TrophyCursor): Promise<TrophyPage>;
  /** A page of a belt's holders, newest first, each reign with how it began and its end (`belt_lineage`); refused for a trophy that is no belt. */
  beltLineage(trophy: string, cursor?: BeltCursor): Promise<Answer<BeltPage>>;
  /** Chooses which of a character's standing awards its postbit shows, in order, the whole set replacing the one before (`show_trophies`). Through a character the player plays. */
  showTrophies(character: Id, awards: readonly Id[]): Promise<Answer<{ readonly shown: number }>>;
  /** A chance at a Random Event for a character the player plays: null where none comes (inside the window, at the day's most, or a draw of nothing). Never says which. */
  randomEvent(character: Id): Promise<Answer<RandomEvent | null>>;
  /** Gives copies of a gear to whoever plays a character (`grant_gear`, 1 to 100). An admin's alone. */
  grantGear(character: Id, gear: string, copies: number): Promise<Answer<{ readonly granted: number }>>;
  /** Gives a trophy to a character, with words of its own or none (`award_trophy`). An admin's alone. */
  awardTrophy(trophy: string, character: Id, line?: string): Promise<Answer<{ readonly award: Id }>>;
  /** Takes an award back (`reverse_award`); a belt it took passes back to whoever held it before, if anyone did. An admin's alone. */
  reverseAward(award: Id): Promise<Answer<{ readonly reversed: Id }>>;
  /** Makes a trophy kind of the admin's own: `art`, a WebP the `trophy-art` function stores first (`art.file`; the size it answers, not `width` and `height` here, is what `make_trophy` is given), then the kind (`make_trophy`). An admin's alone. A `make_trophy` that fails after the art is stored leaves that file behind, unlisted and size-bound; nothing names it. */
  makeTrophy(name: string, line: string | null, art: { readonly file: Blob; readonly width: number; readonly height: number } | null, belt: boolean): Promise<Answer<{ readonly trophy: string }>>;
  /** The awards that could not be written, the unresolved first and each group newest first, a page at a time (`trophy_award_failures`). An admin's alone. */
  trophyAwardFailures(cursor?: TrophyAwardFailuresCursor): Promise<Answer<TrophyAwardFailuresPage>>;
  /**
   * Gives a failed award by hand to one of the characters it was for and records that, in one step (`give_failed_award`): the kind is the failure's own (a met demand's, or the
   * season place's). Refused for a character already given it, one the failure was not for, and a failure whose characters cannot be read now. An admin's alone.
   */
  giveFailedAward(failure: Id, character: Id): Promise<Answer<{ readonly award: Id }>>;
  /** The recent awards, newest first, with every trophy kind (`admin_awards`): the trophies admin page's list. An admin's alone. */
  adminAwards(cursor?: AdminAwardsCursor): Promise<Answer<AdminAwardsPage>>;
  /** The character a name means, folded as names are kept (`admin_character_named`), or null for none; its id and name only, never who plays it. An admin's alone. */
  adminCharacterNamed(name: string): Promise<Answer<{ readonly id: Id; readonly name: string } | null>>;

  /* Live: Acts, tallies and saved effects on a thread; new threads on a board. Each returns its unsubscribe. */
  subscribeThread(thread: Id, listener: ThreadListener): () => void;
  subscribeBoard(board: Id, listener: BoardListener): () => void;
  /** Live: the index's boards, as each changes. Returns its unsubscribe. */
  subscribeIndex(listener: IndexListener): () => void;
  /** Live: the signed-in player's own alerts (their private channel); nothing while signed out. Returns its unsubscribe. */
  subscribeAccount(listener: AccountListener): () => void;
  /** Live: plays beyond a post, for every page that shows their target (issue 140). Returns its unsubscribe. */
  subscribeReach(listener: ReachListener): () => void;
}
