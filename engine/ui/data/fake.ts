/**
 * The in-memory backend: KayfaApi (engine/ui/data/api.ts) with nothing behind it but a few maps.
 *
 * The screens' stories, their unit tests and the end-to-end build run on this, so it holds what the
 * server holds and refuses what the server refuses, in the server's words (supabase/migrations and
 * engine/rules/actions.ts, whose own `decide()` reads each request here as the Edge Function does).
 * It is deterministic: ids count up, time is a clock a test advances, nothing is random.
 *
 * Public reads go through the same projections the server has: a waiting character is in none of
 * them, an owner is in none, a class is public only through a reveal or an announced Turn, a
 * tally is counts. What a test controls is on `seed` (state the server's own code would have made:
 * a settlement, a reveal), on `clock`, on `signInAs`, and on `broadcast`, which can hold
 * the live events a post or a reaction sends and deliver them twice and out of order.
 *
 * Where it differs from the server, and says so:
 *  - A bar is not refused by post, start thread or spin (the database's `barred()` does); `apologize` is, `barState` reads it, and `myCharacters` carries `bars`.
 *  - The Pound's files are ruled on by `closeFile` alone, at any time (the server waits for the close); a line left out is written empty (the server asks 1 to 280 characters), there is no sweep of stale files, no verdict `off` and no mail of a move.
 *  - After a move, the rows that were its old player's stay theirs by their moment (my_stretches).
 *  - A barred account's writes are not refused (the server's refuse_if_barred), and of its reads only `boot` is; the bar shows in the session until its date, and sets its letters aside.
 *  - A month is thirty days (a cooldown, a lifetime); the server counts calendar months.
 *  - A name is taken by the engine's own `sameName` (case and look-alike folding, as the database's).
 *  - A new character is active at once and writes no Act (0436); `seed.character(..., { debuted: false })` still makes a waiting character of any kind, which the server makes only for a staff persona.
 *  - A card's seeded settings are not drawn (a play carries no `seed`); a saved effect is kept as the post's author sent it, unchecked by the card's rules; and there is no check that a Turn's settlement is now due.
 */
import { CONNECT_PATH, handleOf, PROVIDERS, type ProviderKey } from '../../rules/providers.ts';
import { movesName } from '../../rules/moving-avatar.ts';
import { isPost, type Instance, type Quadrant, type Settings, type Span } from '../../rules/types.ts';
import { pollHeard, type LogBallot, type LogPlace, type LogPollClose, type Settled, type Unanswered } from './api.ts';
import { decide, ONCE } from '../../rules/actions.ts';
import { countedBallots, lastsHours, pickRefusal, pollCounts, pollDraftProblems, type PollDraft } from '../../rules/polls.ts';
import { isFixed, rollPack } from '../../rules/packs.ts';
import { eventRarity as lineRarity, GEAR_VIEWS, outfitProblems, PIECE_TURN_MOST, PIECE_WIDTH, type Piece } from '../../rules/cosmetics.ts';
import { fallsOn, inPrint, instant, RARITIES, type Rarity } from '../../rules/cards.ts';
import { atOrBelow, gearNotFreeWords, giftNotHeldWords, giftProblem, isLive, wardTurnsAway, giftSplit, refusalTime, spanMs, OLD_VOICE_OFF, withheld, playOf as kindOfPlay, postTarget, casterMessage, decidePlay, decideSet, decideUse, decideDraw, decideWash, effectsOnTarget, noQuoteWords, quoteStop, type BeyondPost, type CardEffect, type CardRules, type CardTarget, type EffectsAbove, type Gift, type PostTarget, type Reach, type SetConditions } from '../../rules/cards.ts';
import { sameName } from '../../rules/names.ts';
import { fillOffer, offerProblem, picksProblem, type GiveLine, type Holdings, type Item as TradeItem, type Pick as TradePick, type WantLine } from '../../rules/trades.ts';
import { pointAt, rewindConfig, rewindMoments, rewindOffered, REWIND_IN_GRACE, REWIND_PICK, REWIND_SAME, type MomentPlay, type Version } from '../../rules/rewind.ts';
import { fromBits, fromCoatString, legacyCoats, minusCoats, paintedCount, PAINTED, type Coats } from '../../rules/surface.ts';
import { contentOf, mapPlace, mapPlaces, type Attachment } from '../../rules/anchor.ts';
import { frameProblem } from '../../rules/frame.ts';
import { earnedGroup } from '../../rules/groups.ts';
import { ALERT_KINDS, isWritten, type WrittenKind } from '../../rules/alerts.ts';
import { ANONYMOUS_STAFF_KEY, DEFAULT_ANONYMOUS, DEFAULT_DEVELOPER } from '../../rules/instance.ts';
import { emojiBase, emojiOfKey, localKey, localReaction, singleEmoji } from '../../rules/emoji.ts';
import { normalizePronouns, pronounProblems, type PronounSet } from '../../rules/pronouns.ts';
import type { Career } from '../../system/career.ts';
import type { HandoffFacts } from '../../system/meeting.ts';
import type { CrowdCounts, Stance } from '../../system/recap.ts';
import { ADMIN_AWARDS_PAGE, MEMBER_SORTS, type MemberRow, type MembersPage, ALERTS_PAGE, ALERTS_UNREAD_BOUND, type FailureKind, type SignedIn, CONTACT_HREF_MAX, CONTACT_LABEL_MAX, CONTACT_MOST, CONTACT_WS, DEFAULT_PREFERENCES, FOLLOWED_COUNT_CAP, LOST_ANSWER, MOVES_LOG_PAGE, NOT_SENT, PLAY_FROM, ReadFailure, REPORT_LIMIT, REIGNS_PAGE, TROPHIES_PAGE, TROPHY_FAILURES_PAGE, SEARCH_CARDS_MAX, SEARCH_COUNT_CAP, SEARCH_MATCHES_CAP, SEARCH_PER_PAGE, SEARCH_PER_PAGE_MAX, SEASON_NEWS_PAGE, SPUN_FROM_MAX, UPDATES_PAGE } from './api.ts';
import { buildMoveNotice, toDemand, toProgress } from './moves.ts';
import { lastDue } from '../../rules/cron.ts';
import { JOBS, type JobRow } from '../../rules/jobs.ts';
import { TIP_KEYS, TOUR_KEYS } from '../tips/keys.ts';
import { outerQuotes, quotedActs, visibleText } from '../../bbcode/visible.ts';
import { forgedList, forgedSet, holds, quoteHeld, quoteSource } from '../../bbcode/quoted.ts';
import { mentionIds, parse, type BbNode } from '../../bbcode/parse.ts';
import { outcomeQuote } from '../../bbcode/outcome-quote.ts';
import { concealQuotes } from '../../bbcode/conceal.ts';
import { pageOf } from '../thread/pages.ts';
import { PROFILE_ROWS, RECORD_KINDS, RECORD_PAGE, type RecordKind } from '../profile/record.ts';
import { actsFollowed, actsNamed } from '../log/lines.ts';
import { micros, newestLines, type LedgerRow, type LogRead, type ShareRow } from './log-page.ts';
import type { PictureWords } from '../../system/pictures.ts';
import type {
  SurfaceLogRow,
  AdminReport, AdminReview, ConductLogRow, DecideOutcome, FailedMail, PastDecision, ReportOutcome, ReportsPage,
  AdminJob, JobBehind, JobFind, AdminJobs, AdminQueue, BoardName, LinkFlag, LinksPage, Demand, HandoverTodo, MoveEnded, MoveEnd, MoveInForce, MoveNow, MoveLogRow, MovesCursor, MovesLog, QueuedMove, StaffCardPlay, StaffProfile,
  Act, Apology, Bar, AccountListener, PlayAbove, Tail, ActKind, Alert, ContactLink, SeasonFinished, SeasonNewsItem, SeasonRecordRow, SeasonResult, SeasonResultRow, TallyName, SeasonShown, Update, UpdateChange, Answer, AvatarUpload, Bought, Unsealed, SealedPack, Board, BoardListener, IndexListener, BoardSummary, CardEvent, PackEvent, Character, CharacterCounts, Office, ClassReveal, CreatedCharacter, EffectState, PlayMoment, Rewind, RewindMoment, PageOrigin,
  BarState, LetterRow, Placement, PoundCursor, PoundPage, PoundRow, Estimate, EstimateLine, FollowedThread, Frame, HeldCard, Id, KayfaApi, LogShare, MyCharacter, MyInvite, MyReaction, PendingTurn, Preferences, PreferencesPatch, Refusal,
  TradeShown, TradeOffer, TradeCursor, TradingPage, TradedOffer, TradesRecent, TradeLogRow, OfferPosted, OfferTaken, OfferWithdrawn, OfferClosed,
  Boot, BoardPage, BoardRef, StaffPin, BoardStub, IndexPage, Opened, AdminSlot, Slot, SlotMove, ProfilePage, RecordPage, ThreadPage, ThreadPerson, MyCharactersPage, SeasonPage, AlertsPage, UpdatesPage, QueuePage, LogPage, Seen,
  SurfaceActs, SurfaceNow, SurfaceThen, SurfaceWritten, SurfaceAct, Ballot, Poll, PollBallotsPage, PollCounts, PollEvent, PollVoter, PollWritten,
  AdminAward, AdminKind, BeltCursor, BeltPage, BeltReign, RandomEvent, ShownTrophy, TrophyAwardFailure, TrophyCursor, TrophyItem, TrophyPage, TrophySprite, WardrobeItem,
  KindCount, KindPage, PostPlaysRead, PostHit, ThreadHit, SearchCursor, SearchPage, SearchQuery, SearchSort, Suggestions,
  AppealResult, AppealVerdict, LogAppeal, LogBan, LogDuel, DuelFacts, LogCosmetic, LogFall, LogGroupMove, LogInfraction, LogReport, NoVisit, ReportRefund, ReportResult, ReportVerdict, Visit, VisitBand, VisitCharge, VisitEnd, VisitOutcome, VisitStory, Exchange,
  Donated, DriveGift, DriveGifts, Presence, PresencePlace, ReachListener, ScreenSettings, Season, Session, Standing, Tally, ThreadListener, ThreadSummary, OriginPlace, PlaceOn, TurnAnnounced, Entrance, Wallet, WalletEvent,
} from './api.ts';

/** The tour's tips, which `replayTour` forgets alone: the engine's one list, which the SQL's replay_tour is held to (engine/ui/tips/keys.test.ts). */
const TOUR_TIPS: readonly string[] = TOUR_KEYS;

/** When a seasoned account (`Seed.account`, `Seed.character`) saw the welcome: fixed, so nothing about it moves with a scene's clock. */
const SEASONED_WELCOME = '2026-10-01T00:00:00.000Z';

/** The code `verifyCode` accepts for any address. */
export const TEST_CODE = '123456';

/** The link hash `verifyLink` accepts, for the address of the last code asked for: the shape the server takes (16 to 256 of A-Z, a-z, 0-9, `_` and `-`). */
export const TEST_LINK = 'test-link-hash-0123456789_ABCDEF';

/** The account function's two answers (core.ts): to an application, and to Sign in, which makes no login. The same for every address. */
const RECEIVED = 'Your application has been received. A code is on its way to the address you gave. Enter it here to open your account.';
const SIGN_IN = 'If this address has an account, a code is on its way. If not, the email says how to apply.';
const ALREADY_PUBLIC = 'that character\'s class is already public; after a Turn, the new class can be revealed';
const SYSTEM_BOARD = 'only the staff post here; spin a thread from what they said';
const MINUTE = 60_000;
/** The charge a report's visit carries: the match against earlier visits and the visit it opens share it. */
const REPORT_CHARGE = { rule: 'Rule 2: No double posting', rule_number: 2 } as const;
const DAY = 86_400_000;
export const START = Date.UTC(2026, 9, 29, 12);

export interface LiveEvent {
  readonly topic: string;
  readonly event: 'act' | 'tally' | 'row' | 'moved' | 'gone' | 'changed' | 'board' | 'self' | 'effect' | 'surface' | 'card_text' | 'under' | 'alert' | 'news' | 'settled' | 'poll';
}

export interface Seed {
  /** What the provider answers from now; `{ subject: 'test-<provider>' }` unless set. */
  provider(provider: ProviderKey, outcome: { readonly subject: string } | 'canceled' | 'down'): void;
  /** An account's connection, already made. */
  connection(account: Id, provider: ProviderKey, subject: string): void;
  /**
   * An account. `joinedAt` is when the account was opened (accounts.created_at); a seeded player was here before anything seeded, unless a
   * test says when they joined. `seasoned` makes its player a veteran of the forum: the welcome seen (at a fixed time, so a scene does not
   * move with the clock) and every onboarding tip seen, so no spotlight or tour waits on the board. Tips stay 'on'.
   */
  account(name: string, options?: { email?: string; admin?: boolean; joinedAt?: number; seasoned?: boolean }): Id;
  /** A login with no account behind it: what an application leaves once it lapses or its invite is spent. Its code signs in. */
  login(address: string): void;
  admin(account: Id, on?: boolean): void;
  /** Bars an account (`until` in epoch ms, null for a ban) or, with no `until`, lifts the bar; the account's session then carries it. */
  bar(account: Id, until?: number | null): void;
  /** An account that has not accepted the current code of conduct. */
  unaccepted(account: Id): void;
  /** A character of an account; debuted unless said otherwise. */
  character(account: Id, name: string, cls: string, options?: { debuted?: boolean; retired?: boolean; at?: number; pronouns?: PronounSet }): Id;
  retire(character: Id): void;
  /** An admin brings a retired character back; throws where its player's roster is full. */
  restore(character: Id): void;
  /** A character's name changed in its row only (what a Turn's rename does to `characters`): no Act is written, so every post that names it by id reads the new name. */
  rename(character: Id, name: string): void;
  /** A thread with its first Act; a null character is The System's, on its board only, and a staff character's opens it as its own post. */
  thread(board: string, character: Id | null, title: string, body?: string, options?: SeedAct): { thread: Id; act: Id };
  post(thread: Id, character: Id | null, body: string, options?: SeedAct & { quote?: Id }): Id;
  /** The place a seeded Act holds in its thread (its `seq`), so a story names a post by the Act it seeded and not by a number that the posts seeded before it (a Mod's outcome post among them) move. */
  seqOf(act: Id): number;
  /** A poll on a post, written by the post's own character dated `at` (else now) and closing at `at` plus `draft.lasts`; returns the poll's Act. A draft the settings refuse is thrown. */
  poll(post: Id, draft: PollDraft, options?: { readonly at?: number }): Id;
  /** A ballot of a character's on a poll, as its player, dated `at` (else now); refused in the server's words like any other. */
  ballot(character: Id, poll: Id, picks: readonly number[], options?: { readonly at?: number }): Id;
  /** An edit of a post by its own character, as that character's player, dated `at` (else now); returns the edit's Act, which is the version the History lists. */
  edit(post: Id, character: Id, body: string, options?: SeedAct): Id;
  /** A reaction, refused in the server's words like any other. */
  react(account: Id, character: Id, act: Id, kind: string): void;
  /**
   * A settlement: applies the waiting Turns (class history starts
   * then, so the cooldown does) but for one whose character revealed at or after `at`, which waits for the next (0074), writes its ledger lines with their shares, credits each account's
   * wallet with its lines' sum as apply_settlement does (held to the cap and the floor, with a wallet
   * event saying what either cut off) and adds each character's to its standing, sets the wallets (by
   * account) and standings (by character) given outright, and dates `lastSettledAt`. Each part can be
   * left out. Its window runs from the last settlement's end, or one settlement's length before `at`.
   * `sharesKept: false` is a settlement made before shares were kept (0034), which carries none. A
   * line's shares add up to it, and an account's wallet is credited by its lines or set, never both.
   */
  settle(options: {
    at?: number; wallet?: Readonly<Record<Id, number>>; standings?: Readonly<Record<Id, number>>; turns?: boolean;
    ledger?: readonly SeedLine[]; sharesKept?: boolean;
    /** What this settlement counted by (left out: by none), and what it set for the next, which `boot` answers from then on (left out: null). */
    multiplier?: number; nextMultiplier?: number;
    /** Crowd pay, by account: each one's wallet event of kind `crowd` for this settlement. It needs `ledger`, which makes the settlement (empty will do). */
    crowd?: Readonly<Record<Id, number>>;
  }): void;
  season(season: Partial<Season>): void;
  nextSettlementAt(at: number | null): void;
  views(thread: Id, count: number): void;
  /** Gives a card, set or spring a place number in its thread, as a play written before 0035 held one: the number is the fake's only legacy shape, for tests that read a play's place. */
  legacyNumber(act: Id): void;
  /**
   * An alert the writers of the Acts would have written for `account` (`write_alert`, 0058), of a kind that is not read from the Acts
   * themselves: a trap struck or sprung, a hint, a ruling. A quote and a card on the account's post, character or thread are alerts
   * here as the Acts that make them are (a post that quotes theirs, a card played on theirs by another player), so seeding either
   * is refused. `act` is the Act it is about, `character` the account's character it concerns, `at` an epoch (else now).
   */
  alert(account: Id, alert: { kind: WrittenKind; act: Id; character?: Id; sub?: string; at?: number }): void;
  /**
   * A change of Boss at a season's roll-over, or (`cause: 'departure'`) when the outgoing Boss left the instance's roster mid-season (a `season_handovers` row, 0051; 0403 adds its id and cause, ids from 1 in the order seeded): the outgoing Boss (null at the first) and the arriving one, by staff key,
   * dated `at` (else now). Season news then holds the Boss's arrival and departure, quoting the first post each wrote in the handover's own thread (0437), which this opens on the staff board
   * (titled by `handoverThreadTitle`) and returns; `farewell` and `arrival` are the outgoing and arriving Boss's words in it, in that order; a remark elsewhere is not its words. A change of Boss is also a to-do in the admin queue
   * (`how` rotation unless said, `bossWas` the new Boss's office before, `outgoingOffice` member unless said), until an update is seeded or posted
   * after `at` or an admin dismisses it. The to-do carries the outgoing Boss's handoff `note` (null: none) and the season's `facts` (empty lists unless said), as admin_queue does (0337). The season is the next number: the first season is the seed's, and each handover opens the one after.
   */
  handover(handover: { outgoing?: string | null; boss: string; at?: number; how?: 'nomination' | 'rotation'; bossWas?: string | null; outgoingOffice?: string | null; note?: string | null; facts?: Partial<HandoffFacts>; cause?: 'rollover' | 'departure'; farewell?: string; arrival?: string }): Id;
  /**
   * An update by the developer persona (what `post_update` writes, 0062), dated `at` (else now): the developer character is made on its first
   * update, from the instance's persona (else the engine's plain one), and so is the updates thread on The System's board. Returns the Act.
   */
  update(update: { title: string; body: string; changes?: readonly UpdateChange[]; at?: number }): Id;
  /** An account's decision recorded before the screen opens (the admin screen's past decisions), dated `at` (else now). */
  conductDecision(decision: { account: Id; outcome: string; until?: number; note?: string; at?: number; /** The version an admin's decision was about (a hide, an unhide, an approve): it is in the author's `conductLog`. */ version?: Id }): void;
  /**
   * A job's `job_status` row, in the world from now. Every job starts healthy: scheduled as a deployed instance schedules it, active, first seen when the world began, and last good at its latest due time at or before the clock (read lazily, so it never ages into stopped as the clock advances). What this leaves out keeps that default; null removes the job's row, so it reads "not scheduled".
   */
  job(job: string, row?: { schedule?: string | null; active?: boolean; firstSeen?: string | null; lastOkAt?: string | null; grace?: Record<string, number> | null } | null): void;
  /** Removes a job's row: it reads "not scheduled" (`job(name, null)`). */
  noJob(job: string): void;
  /** The job's last pg_cron run (`admin_jobs`'s `lastRun`), `at` else the clock; null clears it. A job with no call here has a succeeded run of '1 row' at its last good run. */
  jobRun(job: string, run: { status: string; message?: string | null; at?: number } | null): void;
  /** The last run of the log check that found entries to mend (`landed_check`, through `admin_jobs`), or null for none. */
  jobFind(job: string, find: { found: number; mended: number; at?: number } | null): void;
  /** How far behind the log check is (`admin_jobs`), or null while it keeps up. */
  jobBehind(job: string, behind: JobBehind | null): void;
  /** Whether the two Vault entries are present (both, by default). */
  jobVault(vault: { functionsUrl?: boolean; jobsKey?: boolean }): void;
  /** An open report (`report_post`, 0340) on a post's version, dated `at` (else now), by `reporter` (an account) when the open-report limit is under test: the screen shows the version's words, the section and the note. */
  conductReport(report: { version: Id; section: string; note?: string; at?: number; reporter?: Id }): number;
  /** A post hidden until its author edited it and edited since, awaiting an admin's second look (`reviews_due`): `words` are the edit's. */
  conductReview(review: { post: Id; version?: Id; words: string; at?: number }): void;
  /**
   * A version hidden by an admin (`hide`), hidden until its author edits it (`hideUntilEdited`), or an edit of the author's that waits for an admin after a second hide until
   * edited (`waiting`): its words are null in every read a player makes, a post's `hidden` says so, and a quote of the post is emptied. The author's own words stay in the fake, which
   * `myHiddenVersion` gives to the author of a version hidden until edited.
   */
  hide(version: Id, how: 'hide' | 'hideUntilEdited' | 'waiting'): void;
  /** A version that quotes a post an admin hid whose layer the conceal job has not written yet: its body is null and `concealing` true until `concealed` says the job has run. */
  concealing(version: Id): void;
  /** The conceal job has run for this version: its body is served again, with the quotes of hidden posts emptied. */
  concealed(version: Id): void;
  /** A mail whose latest attempt failed (it is tried again) or was refused (never again). */
  failedMail(mail: { account: Id; template: string; kind: 'failed' | 'refused'; error: string; at?: number }): void;
  /** Mail waiting to go because no admin reply-to address is set (`n` rows with no attempt); with none set, `addressSet` is false. */
  mailWaiting(n: number): void;
  /** The contact an admin set (`set_admin_contact`, 0081), past its admin check and held to its rules: a seed is the database's own hand. Refused in the server's words. */
  contact(links: readonly ContactLink[]): void;
  cards(account: Id, held: Readonly<Record<string, number>>): void;
  /**
   * The seed that applies the instance's card retirement (`apply_instance`, the card retirement design section 3): every copy of a card the instance no longer lists, held or face down and live, is moved once.
   * A card a listed card's `formerly` names is a `renamedOut` row and a `renamedIn` row under the new key, per copy; a card in `Instance.withdrawn` is a `withdrawn` row per copy, its refund (hundredths) the row's price, and
   * one `withdrawal` wallet event per account. A held copy's out row has no Act; a live back's is the back's set play, and that back shows no `returned` row when it ends.
   */
  retireCards(options?: { at?: number }): void;
  /** Copies of gear the account holds (`gear_ledger`), added to any it holds. */
  gear(account: Id, held: Readonly<Record<string, number>>): void;
  /** A standing award of a trophy kind (the instance's or an admin's) for a character, dated `at` (else now), by the season unless `by` says; returns its id. A belt's holder is the latest. */
  award(character: Id, trophy: string, options?: { at?: number; by?: 'season' | 'boss' | 'demand' | 'admin'; line?: string; move?: Id }): Id;
  /** The outcome of the next Random Event roll that comes past the window and the day's most, in place of the weighted draw; null is a roll that finds nothing. */
  nextEvent(event: { outcome: RandomEvent['outcome']; item?: string; line?: string; eventRarity?: Rarity } | null): void;
  /** Turns on the weighted draw from the settings' odds for a roll nothing scripted; off at first, so an unscripted fake never opens a dialog over a page a test or story is about something else. */
  eventsOn(on?: boolean): void;
  /** An award that could not be written, as `trophyAwardFailures` lists it, for an admin to give by hand. */
  awardFailure(failure: Omit<TrophyAwardFailure, 'id' | 'open' | 'characters'> & { readonly characters: readonly { readonly id: Id; readonly name: string; readonly place?: number }[] | null }): Id;
  /** The account's settled wallet, as a purchase or a card play leaves it between settlements (`settle` sets it at one, and dates it). Writes no wallet event: it is the state the seed starts from. */
  wallet(account: Id, balance: number): void;
  /**
   * An invite the account made, dated `at` (else now), so a list of them can be seeded: `used` is one that someone registered with, which keeps no code a
   * page could show. It writes no Act and counts toward the account's open invites like a made one (`createInvite` is the action).
   */
  invite(account: Id, invite?: { at?: number; used?: boolean }): number;
  /** A purchase from the Vending Machine by an account, dated `at`: `buyCard` as that player from the card's on-sale slot, refused as it is, with its wallet event and card ledger row. */
  buy(account: Id, card: string, options?: { at?: number }): void;
  /**
   * An admin's change to the slot that sells a card or a pack (`item`): whether it is for sale, hidden or sold out, and its price in hundredths.
   * The machine reads it at once, as the database's rows are read at the next look. `move` is the Boss's move the slot shows (`Slot.move`):
   * the fake applies no move, so it only says what the machine shows beside it, and a test that draws a pulled slot seeds the availability
   * and price the move would have made as well (the database's `machine_now` has the move already applied to both).
   */
  slot(item: { readonly card: string } | { readonly pack: string }, change: { availability?: 'onSale' | 'soldOut' | 'hidden'; price?: number; move?: SlotMove | null }): void;
  /** A character's Turn asked by its player, waiting for the next settlement; refused in the server's words like any other. */
  turn(character: Id, to: string, options?: { loudness?: 'silent' | 'announced'; showFrom?: boolean; showTo?: boolean; /** Where an announced Turn is posted, at once. */ thread?: Id }): void;
  /** What the account's next estimate holds; its times are the ask's. */
  estimate(account: Id, estimate: { entries?: Estimate['entries']; lines?: readonly EstimateLine[]; crowd?: Estimate['crowd'] }): void;
  /** A character's unmask Act in a thread, as its player's reveal (`via` 'act') or a debut's or a Turn's. */
  reveal(character: Id, thread: Id, options?: { via?: ClassReveal['via']; class?: string; at?: number; message?: string }): Id;
  /**
   * An announce Act (0100) of a Turn of a character, in the thread: the character's own Act, naming the class it Turned from (`was`) and to (`class`)
   * where its player said so. `since` writes instead the tally of The System's that announced Turns before #23 and 0100, which the database still holds.
   */
  announceTurn(character: Id, thread: Id, options?: { was?: string; class?: string; since?: string; at?: number }): Id;
  /**
   * A character's Turn announce Act (0100) in the Roster Report thread of the season open at `at` (else now), which this opens on the staff board where the
   * season has none. Unlike the guard, it does not check that `class` is the one the character holds, so a seed states what the board shows.
   */
  announce(character: Id, what: 'turn', options?: { was?: string; class?: string; ahead?: boolean; at?: number }): Id;
  /**
   * A debut announce Act as the database still holds those written before 0436, in the Roster Report thread of the season open at `at` (else now): history, read as it always
   * was (the board's line, the class reveal a `class` makes). Nothing writes one now, so this is no writer a test can reach by the game's own means; a character made now
   * writes no Act.
   */
  debutHistory(character: Id, options?: { class?: string; at?: number }): Id;
  /**
   * A Roster Report entry that names Turns taking effect (`write_roster_entry`, 0440): `post` is the entry's first post (a staff post the seed has written), `turns` the first of the Turns taking effect as the entry's record
   * holds them, `count` how many took effect (the turns' number where unsaid). Season News lists it as one `roster` item linking the post, dated `at` (else now).
   */
  rosterEntry(post: Id, turns: readonly Omit<TallyName, 'face'>[], options?: { at?: number; count?: number }): void;
  /**
   * A season's results as they landed (`season_results`, 0099): one frozen row per character, `name` as it was then (else the character's now),
   * dated `at` (else now). The fake never ends a season itself; this is the state its end would have left. Written once: a second call for the
   * season throws, as the table refuses an edit.
   */
  seasonResults(season: number, rows: readonly { character: Id; name?: string; place: number | null; standing: number; shown?: readonly SeasonShown[] }[], options?: { at?: number }): void;
  avatar(character: Id, urls: { square?: string; portrait?: string }): void;
  /** A tally on an Act as if that many others had reacted, kind by kind: no one's reaction (no account or character stands behind it), only the counts every reader sees. */
  tally(act: Id, counts: Readonly<Record<string, number>>): void;
  /** A staff character (a Boss or a Mod Bot): debuted, owned by no player, with no class; it acts only through the seed below. */
  staff(key: string, name: string, office: 'boss' | 'mod' | 'member' | 'benched', options?: { title?: string; signature?: string; at?: number; debuted?: boolean; pronouns?: PronounSet }): Id;
  /**
   * A persona's chatter session (a `staff_sessions` row, 0415): `staff` is in session from `startsAt` to `endsAt` (epoch ms). Presence lists it while one is open
   * (the index's box beside the capped players, never in their "others" count; a thread's and a board's box once it has posted there since the session began or has a player's reply waiting there).
   */
  staffSession(staff: string, session: { readonly startsAt: number; readonly endsAt: number }): void;
  /** A staff member's career as `staff_career` would return it (default: none). */
  career(key: string, career: Career): void;
  /** One day of a staff member's crowd response as `staff_days_crowd` would return it (counts default to 0; outcome to `written`, stance to `listen`). */
  crowdDay(key: string, day: { slot: number; counts?: Partial<CrowdCounts>; outcome?: 'written' | 'quiet' | 'failed'; stance?: Stance; about?: { act: Id; thread: Id; seq: number }; reason?: string }): void;
  /** A staff member's in-character profile, a version at `at` (the latest is the one read). */
  staffProfile(key: string, profile: { interests?: readonly string[]; favorites?: readonly Id[]; mood?: string; signature?: string; at?: number }): void;
  /** A staff thread pinned as a sticky (what an announcement writes, 0448), at `at` (default now): the staff board's page 1 lists it first, and the admin's Machine screen lists it with an Unpin. */
  stickyPin(thread: Id, options?: { at?: number }): void;
  /**
   * A staff character's post in a thread (The System's board for the Boss; any board for a persona's pool post, which presence lists it for). `answers` is the post a staff reply targets, whether or not its body quotes it; of a
   * list, the first is targeted and the rest are answered beside it, as a turn's reply answers several: their authors are told, and the Act carries the target alone.
   */
  staffPost(staff: Id, thread: Id, body: string, options?: { at?: number; answers?: Id | readonly Id[]; ruling?: { readonly verdict: 'accepted' | 'rejected'; readonly apology: Id } }): Id;
  /**
   * A conferGroup move that has landed (what `apply_mod_move`/`apply_meeting` write): `staff` moved `character` into `group` (a key of the instance's groups), barring it from `board` (a
   * slug; absent: no bar). It asks for an accepted apology (`apologyAccepted`) and runs to `expiresAt` (default three days on; null: it has no end date). Returns the move's Act.
   */
  /** The Boss's trophy award, landed: a move Act of kind awardTrophy (no demand; it ends at once in the real thing, which the notice does not need). */
  trophyMove(staff: string, move: { readonly character: Id; readonly trophy: string; readonly body?: string; readonly at?: number }): Id;
  groupMove(staff: string, move: { readonly office?: 'boss' | 'mod' | null; readonly character: Id; readonly group: string; readonly board?: string; readonly body?: string; readonly at?: number; readonly expiresAt?: number | null; readonly demand?: boolean }): Id;
  /** A staff character's office changes (a handover, a reassignment): moves it made before keep the office stamped on them. */
  setOffice(staff: string, office: 'boss' | 'mod' | 'member' | 'benched' | 'waiting'): void;
  /** An apology a character wrote to a move (`apologize`): the spin Act is written as the server writes it, and the row is in `state` (default `pending`) from `at`. Returns the row's apology Act. */
  apology(character: Id, move: Id, state?: 'pending' | 'accepted' | 'rejected' | 'returned', options?: { at?: number }): Id;
  /**
   * A landed move: the Boss's `move` Act in a thread of The System's board (the first thread there is used, or one is made), as the
   * tick writes it. A rename takes the board's slug; the demand's board is the same board unless the demand names another.
   */
  move(staff: string, move: SeedMove & { lasting?: { readonly kind: string; readonly params: Readonly<Record<string, unknown>> }; bundle?: SeedBundle }): Id;
  /** A move's end, as end_move writes it: the board's old name returns. */
  endMove(act: Id, end: { why: 'met' | 'expired' | 'reversed' | 'overturned' | 'unmet' | 'superseded' | 'spent'; by?: string; at?: number }): Id;
  /** The new Boss keeps a move of an earlier Boss after a handover (a `move_keep` Act): the move's log row says who keeps it. */
  keepMove(act: Id, staff: string, options?: { at?: number }): Id;
  /** A move the Boss chose that waits in the admin queue; returns its queue id. */
  queueMove(staff: string, move: SeedMove & { goLiveAt: number; why?: string; failure?: { at: number; text: string }; refusal?: { at: number; text: string };
    /** A lasting move (`createBoard`, `moveThread`, `mergeBoard`) in place of a rename: its kind and params, a board or thread named by slug or id as the move's params name them. */
    lasting?: { readonly kind: string; readonly params: Readonly<Record<string, unknown>> };
    /** The move as a part of a bundle: the bundle's id and name (the same for every part) and the part's role, which another part's board param may name as `{role}`. */
    bundle?: SeedBundle;
    /** Queue ids of moves it builds on without naming them by role (a later move into a board one made): it waits for them. */
    waitsOn?: readonly number[] }): number;
  /** A board of the players beyond the instance's own, for a scene that moves threads between boards or closes one. */
  board(slug: string, name: string, description?: string): void;
  /** A thread moved to another board (a landed `moveThread`), dated `at` (default now): it is on the new board, and the board it left lists it as a stub until `movedStubDays` pass. */
  moveThread(thread: Id, board: string, options?: { at?: number }): void;
  /** A board closed: merged into another (its threads go there), or closed with its threads going to `fallback` (default: the first open board of the players). */
  closeBoard(board: string, how: { mergedInto: string } | { fallback?: string }): void;
  /** A nomination of a successor waiting in the admin queue (`boss` is a roster key); returns its queue id. */
  queueSuccessor(staff: string, boss: string, options: { goLiveAt: number; why?: string }): number;
  /** An admin's hold on a queued move, dated `at`: it never lands. */
  holdQueued(id: number, at?: number): void;
  /**
   * A card play by a character on an Act, in the Act's own thread (what a player's play makes; the cards plan makes the real action).
   * With `paid`, its player's card ledger records the play at that price and the wallet pays it, as `play_card` does (a wallet event
   * where it is more than 0); without, the play is an Act alone, held and paid for nowhere. With `unrecorded`, it is a play from before
   * moments were snapshotted (0072): its moment is not taken. With `id`, the play's Act has that id instead of a fresh one (refused
   * where an Act already has it), so a story or a test can choose what an id-seeded effect rolls.
   */
  card(character: Id, target: Id, card: string, options?: { message?: string; config?: Readonly<Record<string, unknown>>; at?: number; live?: boolean; layer?: number; paid?: number; caught?: Id; ends?: string; instant?: boolean; unrecorded?: boolean; spring?: Id; tokens?: number; drawn?: string; id?: string }): Id;
  /**
   * A card played beyond a post (what `play_card` writes for a reach, 0055): on a character (from `post`, one of its posts), a thread or
   * a board, its Act where play_card puts it and its play_reach row ending at `ends` (an epoch, else the card's lasts cut to its reach's
   * bound). Held and paid for nowhere. With `unrecorded`, a play on a character is one from before its moment was snapshotted (0352). Returns the play's Act.
   */
  reach(character: Id, reach: BeyondPost, target: Id, card: string, options?: { post?: Id; at?: number; ends?: number; message?: string; config?: Readonly<Record<string, unknown>>; live?: boolean; unrecorded?: boolean; thread?: Id }): Id;
  /**
   * A card set face down by a character on a post of its own (what `set_card` writes): a set Act naming no card, and the setter's own
   * record of which card it is. Returns the set Act.
   */
  set(character: Id, target: Id, card: string, options?: { at?: number; endsAt?: number }): Id;
  /** The spring of a set (what `spring_traps` writes): a spring Act on its post naming the card, and `caught` where it caught a play. Returns the spring Act. */
  spring(set: Id, options?: { trigger?: string; caught?: Id; by?: Id; at?: number }): Id;
  /**
   * A Mod's visit to a post, as `start_visit` writes it (the Mod Bots design, section 6): the `visit` Act, ending `endsInMs` from now (default 3 hours)
   * with `charges` (default one minor breach of Rule 2) and a `challenge`. A quiz's `answer` is the fake's alone, never carried to a reader.
   */
  visit(mod: Id, post: Id, options?: { at?: number; endsInMs?: number; line?: string; charges?: readonly SeedCharge[]; challenge?: SeedChallenge }): Id;
  /** A staff persona passes over a player's post or a spin's opening Act, as `pass_summons` writes it (0830): a `seen` Act, which takes no number in the thread. */
  seen(persona: Id, post: Id, options?: { at?: number; live?: boolean }): Id;
  /**
   * A request a staff member ruled on (`staff_requests`, 0424), as its moderation log lists it: the request post, the first ruling (`fulfill`, `reject` or `confer`), the office that ruled, and for a confer how it ended
   * (`ruled` by a meeting, or `lapsed`; neither is still waiting). Only the log reads it here: the fake has no meeting to rule it.
   */
  staffRequest(staff: string, post: Id, options: { ruling: 'fulfill' | 'reject' | 'confer'; by?: 'mod' | 'boss'; moveKind?: string; ruled?: 'fulfill' | 'reject'; lapsed?: boolean; at?: number }): void;
  /** A visit's end (`end_visit`): filed, intercepted, trapped, reversed or dropped, with the Act that ended it where one did. A filing with a line posts it as the Mod does (`file_visit`), unless `unposted` says its post was refused. */
  visitEnd(visit: Id, end: { outcome: VisitOutcome; by?: Id; line?: string; at?: number; unposted?: boolean }): Id;
  /** The written concession a visit's Mod holds (`visit_concessions`), posted when the visit is talked down; `{who}` is the interceptor's name. Never carried to a reader before it is posted. */
  concession(visit: Id, body: string): void;
  /** The stock lines a Mod's staff key draws a concession from when none was written (the persona's `concessions`); the draw is deterministic by the visit. */
  stockConcessions(staff: string, lines: readonly string[]): void;
  /** A visit's outcome post as already written: `post` is a post of the visit's thread, and the story names it (as `kind`, about the Act `about`, default the visit's end). For a screen's test that needs the post without the outcome writing it. */
  outcomePost(visit: Id, post: Id, kind?: 'filed' | 'intercepted' | 'ruling', about?: Id): void;
  /** A character's report of a post (`open_report`), with its reason. */
  report(character: Id, post: Id, reason: string, options?: { at?: number }): Id;
  /** A Mod's verdict on a report (`close_report`): the visit it sent, where it sent one. */
  verdict(report: Id, mod: Id, verdict: 'visit' | 'dismissed' | 'backfire', options?: { line?: string; visit?: Id; at?: number }): Id;
  /** The infraction a visit's filing wrote (`infract`) against its post's author, dropping off at `expiresAt` (default two weeks on, from `at`, which defaults to the visit's own date). A live Take the Fall play on the post that no infraction yet names takes it instead: the filing lands on the play's caster and names it (`fall_play`), which spends it. */
  infraction(visit: Id, options?: { points?: number; band?: VisitBand; ruleNumber?: number | null; expiresAt?: number; at?: number }): Id;
  /** A character's appeal of an infraction, a ban or a group move on it (`open_appeal`), and the staff member's ruling on it (`until`: the end a ruling sets, as on a ban). */
  appeal(character: Id, infraction: Id, plea: string, options?: { at?: number }): Id;
  ruling(appeal: Id, mod: Id, verdict: 'overturned' | 'upheld' | 'reduced' | 'increased', options?: { line?: string; at?: number; until?: number }): Id;
  /** The points a heart's play took off an infraction (`warn_reliefs`, 0361): the play is a `card` Act the seed has written. Counted while that play is not ended. */
  relief(play: Id, infraction: Id, points: number): void;
  /** A ban a heart's play lifted (`ban_lifts`, 0361): the ban ends at the play's time while that play is not ended. */
  lift(play: Id, ban: Id): void;
  /** The ban a full bar writes (`infract`): the character is banned until `until` (an Act of no character, as the server writes it), and its bar is emptied. */
  ban(character: Id, until: number, options?: { days?: number; infraction?: Id; at?: number }): Id;
  /** A gift on a drive (the donation `donate` writes): the character gave `amount` hundredths; `arrives` is what reached the post's author after overhead (default: all of it). Returns the donation's Act. */
  donation(character: Id, drive: Id, amount: number, options?: { arrives?: number; at?: number }): Id;
  /** A draw on a wall (a card play of a surface card): the Act a drawing alert is about. Held and paid for nowhere. */
  draw(character: Id, wall: Id, options?: { at?: number }): Id;
  /** An admin's end of a card play (the card_end `reverse_card` writes): the Act a card-ended alert is about. */
  cardEnd(play: Id, options?: { at?: number }): Id;
  /** An admin's close of a poll (the poll_close `close_poll_as_admin` writes): the Act a poll-closed alert is about. */
  pollClose(poll: Id, options?: { at?: number }): Id;
  /** What the next report or appeal is answered with (the Mod's judgment, which the fake does not make): a report's verdict, an appeal's ruling. The defaults are `dismissed` and `upheld`. */
  judging(answers: { readonly report?: ReportVerdict | 'failed'; readonly appeal?: AppealVerdict | 'failed'; /** Run once after the report's price is taken and before its verdict (the model call's window, in which a veil can land), then cleared. */ readonly meanwhile?: () => void }): void;
  /** A saved card effect on a thread's play, heard by its subscribers. */
  effect(thread: Id, play: Id): void;
  /**
   * What a writing play made for a version of its post (`finish_card_write`, 0149): its row (`text`, or `failed`), the waiting job it ends, and
   * the `card_text` event on the post's thread, which carries the play and the version alone. A play of a card whose rules `write` is
   * queued at the post's version when it lands, and again at each edit, as the server does; this delivers what the model made, later.
   * `quiet` keeps the event back (a screen that was not listening), so a test can see the row without it. A failure of a play's first
   * generation, with no newer job waiting, refunds it as the server does: the play is over and its Act reads `untaken` from then (`acts_public`,
   * 0149); a failure of a regeneration of a play that made a text before refunds nothing, and a play already over takes no text.
   */
  text(play: Id, version: Id, result: { readonly text: string } | { readonly failed: true }, options?: { readonly quiet?: boolean }): void;
  /**
   * A piece of a writing play's tail (`save_card_piece`): `sofar` is all the words so far of its waiting job at `version`, not the new ones
   * alone. `tails` gives them on the waiting row (none while the version is hidden), and the `card_text` event goes to the post's thread
   * unless `quiet`. Throws for a play with no waiting job at that version, and for words that do not begin with the ones before.
   * `text` ends the job with the finished tail.
   */
  piece(play: Id, version: Id, sofar: string, options?: { readonly quiet?: boolean }): void;
  /**
   * The next press of an action of ONCE (engine/rules/actions.ts), or the next of the other writes that can lose one (an admin's close of an offer, a report,
   * an outfit, the trophies shown), gets no answer, as when the network drops all the while the adapter tries: it answers with an uncertain refusal. `went` says
   * whether the server did it before the answer was lost. A press of ONCE carries `unanswered`, which `settle` answers: `landed` with its value where it went and
   * was not refused, `nothing` otherwise.
   */
  loseNextAnswer(went: boolean): void;
  /** The next read of any kind rejects with a `ReadFailure` of this kind, once. */
  failNextRead(kind: FailureKind): void;
  /** While on, every write answers the not-sent refusal and changes nothing, and every read rejects as offline. */
  offline(on: boolean): void;
}

/** A charge a seeded visit carries. */
export interface SeedCharge { readonly rule?: string; readonly ruleNumber?: number | null; readonly band?: VisitBand; readonly cause?: VisitCharge['cause'] }
/** A seeded visit's challenge; a quiz's `answer` is one of its `choices`. */
export type SeedChallenge =
  | { readonly kind: 'quiz'; readonly question: string; readonly choices: readonly string[]; readonly answer: string }
  | { readonly kind: 'quiz'; readonly pending: true }
  | { readonly kind: 'bribe'; readonly price: number }
  | { readonly kind: 'distraction' };

/** A settled ledger line a seed writes: one reason's amount for one character, and its shares, which add up to it. */
export interface SeedLine {
  readonly character: Id;
  readonly reason: string;
  readonly amount: number;
  /** The numbers its reason's words state, as the settlement wrote them into its ledger row (`ledger.params`, 0073). */
  readonly params?: Readonly<Record<string, number | string>>;
  readonly shares?: readonly { readonly act: Id; readonly quadrant?: LogShare['quadrant']; readonly amount: number }[];
}

/** A rename a seed lands or queues: the board by slug, its new name, subject and description, and the demand it carries. */
/** A part of a bundle (0329): the bundle's id and name, and the part's role in it. */
export interface SeedBundle {
  readonly id: string;
  readonly name: string;
  readonly role?: string;
}

export interface SeedMove {
  readonly board: string;
  readonly name: string;
  readonly premise?: string;
  readonly description?: string;
  /** The Boss's stock line. */
  readonly body?: string;
  /** A kind and its params; a `board` slug in the params becomes the board's id. Omitted: the move asks nothing. */
  readonly demand?: { readonly kind: string; readonly params: Readonly<Record<string, unknown>> };
  /** Epoch milliseconds. */
  readonly at?: number;
  readonly expiresAt?: number;
  /** The tick has not counted its demand yet: its progress carries no count and no time (the server's `{checkedAt: null}`). */
  readonly uncounted?: boolean;
}

interface SeedAct {
  readonly at?: number;
  /** For The System's Acts: `tally` (default), `reveal`, or `post` (an Act written with no character, a post the staff's word names). */
  readonly kind?: 'tally' | 'reveal' | 'post';
  readonly payload?: Readonly<Record<string, unknown>>;
  /** An Act written as one from before the verdict existed (0393 backfills no verdict): it is not judged, so its quotes are real quotes whatever their words. For a test of what the conceal layer does to such quotes. */
  readonly unjudged?: boolean;
}

export interface Fake extends KayfaApi {
  /** A test's read of what is connected to an account. */
  connectionsOf(account: Id): readonly { provider: ProviderKey; subject: string }[];
  signInAs(account: Id | null): void;
  /** Holds a description of the picture at an address, as the `pictures` job would have written it. */
  describePicture(address: string, told: PictureWords): void;
  /** Rules on the file open on a character, as the agency would; `writer` is the account whose letter is chosen. A test's control: it rules at any time, though the server waits for the file's close. */
  closeFile(character: Id, verdict: 'placed' | 'nobody' | 'failed', writer?: Id, line?: string): void;
  emailOf(account: Id): string;
  /** The `next` the last code was asked with, null where none was. */
  lastNext(): string | null;
  /** The `door` (time on the form) the last code was asked with; undefined until a call carries one. */
  readonly lastDoor?: { readonly shownFor: number };
  /** Sets what `linksPage` answers (null for a caller who is not an admin); `closeLinkFlag`, `removeKnownLink`, `allowDoorAddress` and `removeAllowedAddress` change it as the SQL would. */
  setLinks(page: LinksPage | null): void;
  readonly clock: { now(): number; advance(ms: number): void };
  readonly broadcast: {
    /** Every event the server would have sent, held or not. */
    readonly log: readonly LiveEvent[];
    /** Keep the events sent from now instead of delivering them. */
    hold(): void;
    /** Deliver the held events, and stop holding; returns how many were held. */
    flush(options?: { reverse?: boolean; twice?: boolean }): number;
    /**
     * How many listeners hear `reach` now. A screen subscribes in an effect, which React may run after the screen is already drawn, and an
     * event sent before it subscribes is lost (as a real Realtime event would be), so a test that sends one waits for the listener it means.
     */
    reachListeners(): number;
    /**
     * Keep the thread and reach listeners that subscribe from now on unjoined, as a channel still being joined is: they hear nothing and are
     * not told `onJoined`, until `join()`. Ends with `join()`.
     */
    holdJoins(): void;
    /** Join every listener waiting for it (each is told `onJoined`) and end the hold; returns how many joined. */
    join(): number;
    /** Tell every joined thread and reach listener `onJoined` again, as a channel that dropped and rejoined does. */
    rejoin(): void;
    /**
     * Whether the answer of a play that carried a reply hands that reply to the thread's listeners itself (the adapter does, from the act function's `under`), apart from the broadcast: on
     * by default. A test of the broadcast's own order turns it off.
     */
    echoAnswers(on: boolean): void;
  };
  readonly seed: Seed;
  /** Always `KAYFA_FAKE_BACKEND`: what the bundle guard finds if the fake ever reaches a production build. */
  readonly marker: string;
}

interface CharRec {
  readonly id: Id;
  /** Changes only as an adoption moves it (`moveMask`). */
  owner: Id;
  readonly name: string;
  readonly createdAt: number;
  debutedAt: number | null;
  retiredAt: number | null;
  /** Each class it has held and when it began; `dueAt`, where a reveal made that class's Turn wait past the settlement it was due at (0074). */
  readonly history: { cls: string; at: number; dueAt?: number; /** The announcement Act a committed Turn wrote ahead (class_history.announce_act, 0435). */ announce?: Id }[];
  /** `dueAt`: the first settlement that passed the Turn over (0074); a Turn asked again is a new one, with none. */
  pending: (PendingTurn & { asked: number; dueAt?: number }) | null;
  /** Hidden from every presence box (presence_hidden, 0041). */
  presenceHidden: boolean;
  title: string;
  signature: string;
  pipStyle: string;
  pronouns: PronounSet;
  square: string | null;
  portrait: string | null;
  squareFrame: Frame | null;
  portraitFrame: Frame | null;
  portraitTallness: number | null;
  /** gear_worn: the pieces it wears, in layer order. */
  outfit: Piece[];
  /** trophies_shown: the awards its postbit shows, in order. */
  shown: Id[];
  /** Set for a staff character. */
  staff?: { readonly key: string; readonly office: Office };
}
/** A request a staff member ruled on (`seed.staffRequest`): what the moderation log lists of it. */
interface StaffRequestRec {
  readonly request: Id;
  readonly staff: Id;
  readonly ruling: 'fulfill' | 'reject' | 'confer';
  readonly by: 'mod' | 'boss';
  readonly moveKind: string | null;
  readonly ruled: 'fulfill' | 'reject' | null;
  readonly lapsed: boolean;
  readonly at: number;
}

interface ActRec {
  readonly id: Id;
  readonly order: number;
  readonly character: Id | null;
  readonly kind: ActKind;
  readonly thread: Id;
  readonly target: Id | null;
  readonly seq: number | null;
  readonly at: number;
  readonly payload: Readonly<Record<string, unknown>>;
}
/** A stay in the Pound (pound_stays), and how it ended (pound_leaves); `order` places its moments among the Acts'. */
interface StayRec {
  readonly character: Id;
  readonly owner: Id;
  readonly act: Id;
  readonly at: number;
  readonly order: number;
  leave: { readonly how: 'reclaim' | 'adoption' | 'retired'; readonly act: Id | null; readonly at: number; readonly order: number } | null;
  readonly files: FileRec[];
}
interface FileRec {
  readonly closesAt: number;
  readonly letters: LetterRec[];
  /** A take-back waiting on the ruling (pound_reclaims), and how it ended (pound_reclaim_ends). */
  reclaim: { readonly at: number; readonly order: number } | null;
  reclaimEnd: { readonly how: 'landed' | 'dropped'; readonly why: 'chosen' | 'full' | null; readonly at: number; readonly order: number } | null;
  ruling: { readonly verdict: 'placed' | 'nobody' | 'failed'; readonly letter: Id | null; readonly act: Id | null; readonly at: number } | null;
}
interface LetterRec { readonly id: Id; readonly account: Id; readonly cls: string; readonly price: number; readonly at: number; readonly order: number; refunded: 'setAside' | 'failed' | null }
interface ThreadRec { readonly id: Id; board: Id; readonly title: string; readonly origin: Id | null; readonly at: number; nextSeq: number }
interface AccountRec {
  readonly id: Id;
  readonly email: string;
  /** When the account was opened (accounts.created_at, 0001): a mark never set counts from here (0066). */
  readonly createdAt: number;
  admin: boolean;
  prefs: Preferences;
  wallet: number;
  cards: Record<string, number>;
  /** gear_ledger counted by gear: the copies the account holds. */
  gear: Record<string, number>;
  /** random_event_rolls: when it last rolled, and the Random Events it has had. */
  rolledAt: number | null;
  eventsAt: number[];
  reading: Map<Id, number>;
  /** The account's follow choices over the default (thread_follows, 0059). */
  follows: Map<Id, boolean>;
  estimate: { entries: Estimate['entries']; lines: readonly EstimateLine[]; crowd: Estimate['crowd'] };
  asked: Estimate | null;
}
interface InviteRec { readonly id: number; readonly owner: Id; code: string; readonly createdAt: number; issuedAt: number; usedBy: Id | null }

/** The most candidate offers one `tradingPage` call with `canFill` looks at (the database's is 250; this one is small so a screen meets the short page it will meet live). */
export const TRADE_SCAN_MOST = 6;
/** A row of `season_results` as it was written: the face is not stored, it is read when the table is (`resultsPage`). */
type StoredResultRow = Omit<SeasonResultRow, 'face'>;
const refuse = (error: string, field?: string): Refusal => (field === undefined ? { ok: false, error } : { ok: false, error, field });
const ok = <T,>(value: T): Answer<T> => ({ ok: true, value });
const iso = (ms: number) => new Date(ms).toISOString();
/** A `cosmetic_log_rows` row with nothing said: each kind fills what it uses. */
const NO_COSMETIC = { act: null, character: null, outcome: null, item: null, text: null, copies: null, trophy: null, name: null, by: null, byName: null, season: null, place: null, line: null, toName: null } as const;
/** The kinds of Act that take no place in a thread (`acts_take_seq`, supabase/migrations/0109): an edit, a card's marks and the Mod Bots' meta acts. */
const UNPLACED: ReadonlySet<ActKind> = new Set<ActKind>(['edit', 'card', 'set', 'take_back', 'spring', 'card_end', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'infraction', 'ban', 'appeal', 'appeal_ruling', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'seen']);

/**
 * The api's writes: the one split `failNextRead` and `offline` share. Every method that answers an `Answer` is one, and `markRead` (a
 * boolean) and `signOut` (nothing) besides; the record's type is computed from KayfaApi, so a write missing here, or a read listed, fails tsc.
 */
type WriteName = { [K in keyof KayfaApi]: KayfaApi[K] extends (...a: never[]) => Promise<infer R> ? (R extends Answer<unknown> ? K : never) : never }[keyof KayfaApi] | 'markRead' | 'signOut';
const WRITES: ReadonlySet<string> = new Set(Object.keys({
  closeLinkFlag: true, removeKnownLink: true, beginProvider: true, finishProvider: true, claimProvider: true, disconnectProvider: true, allowDoorAddress: true, removeAllowedAddress: true, requestCode: true, verifyCode: true, verifyLink: true, openAccount: true, signOut: true, postUpdate: true, dismissHandoverTodo: true, setAdminContact: true,
  holdMove: true, reverseMove: true, reverseCard: true, openGift: true, replaceSuccessor: true, replaceQueuedDescription: true, describeBoard: true, setSlot: true,
  moveSlot: true, saveMachine: true, unpinStaffThread: true, intercept: true, fileReport: true, fileAppeal: true, markRead: true, setPresenceHidden: true,
  setPreferences: true, closeCue: true, followCue: true, seeWelcome: true, seeTip: true, skipTips: true, resumeTips: true, restoreTips: true, replayTour: true,
  seeAlerts: true, donate: true, seeSettlement: true, follow: true, createInvite: true, reissueInvite: true, startThread: true, post: true, edit: true, castBallot: true, closePoll: true, closePollAsAdmin: true, pollBallots: true, spin: true,
  giveUp: true, reclaim: true, writeLetter: true, apologize: true, buyCard: true, buyPack: true, openPack: true, postOffer: true, takeOffer: true, withdrawOffer: true, closeOfferAsAdmin: true, playCard: true, setCard: true, takeBack: true, useCard: true, releaseEffect: true, saveEffect: true, draw: true, wash: true,
  react: true, turn: true, withdrawTurn: true, unmask: true, createCharacter: true, announceTurn: true, setProfile: true, setAvatar: true,
  acceptConduct: true, reportPost: true, decideReport: true, decide: true,
  wardrobe: true, setOutfit: true, beltLineage: true, showTrophies: true, randomEvent: true, grantGear: true, awardTrophy: true, reverseAward: true, makeTrophy: true,
  trophyAwardFailures: true, giveFailedAward: true, adminAwards: true, adminCharacterNamed: true, settle: true,
} satisfies Record<WriteName, true>));
/** The methods that are not a promise of something: everything else is made one. */
const NOT_PROMISED = new Set(['now', 'onPress', 'onSession', 'subscribeThread', 'subscribeBoard', 'subscribeIndex', 'subscribeAccount', 'subscribeReach']);
type Sync<T> = { [K in keyof T]: T[K] extends (...a: infer A) => Promise<infer R> ? (...a: A) => R : T[K] };

/**
 * The string tools/check-web-bundle.mjs looks for in the production bundle. It is a value on the
 * object createFake returns, not an export nothing reads, because a bundler drops an unused
 * export and keeps a property of an object that is built.
 */
export const FAKE_BACKEND_MARKER = 'KAYFA_FAKE_BACKEND';
export function createFake(options: { instance: Instance; settings?: Partial<ScreenSettings>; now?: () => number; /** Applied to every character the fake shows, as the adapter's `face` is (engine/ui/data/staff-faces.ts). */ face?: (character: Character) => Character }): Fake {
  /* A screen's economy (ScreenSettings.economy) is laid over the instance's, as economyNow does, never in place of it: a world given the
     web's fallback, which holds none, keeps the compiled numbers. */
  const settings: Settings = { ...options.instance.settings, ...options.settings, economy: { ...options.instance.settings.economy, ...options.settings?.economy } };
  const instance: Instance = { ...options.instance, settings };
  const screen: ScreenSettings = {
    pronouns: settings.pronouns,
    postsPerPage: settings.postsPerPage, searchLanguage: settings.searchLanguage, searchRankPool: settings.searchRankPool, hotReplies: settings.hotReplies, editGrace: settings.editGrace, reactionCap: settings.reactionCap, crowdPayEach: settings.crowdPayEach, crowdFloor: settings.crowdFloor, crowdPayMost: settings.crowdPayMost,
    charactersPerPlayer: settings.charactersPerPlayer, invitesPerPlayer: settings.invitesPerPlayer, inviteLifetime: settings.inviteLifetime,
    turnCooldown: settings.turnCooldown, walletCap: settings.walletCap, postMaxLength: settings.postMaxLength, titleMaxLength: settings.titleMaxLength,
    pollOptionsMax: settings.pollOptionsMax, pollQuestionMax: settings.pollQuestionMax, pollOptionMax: settings.pollOptionMax, pollLastsMin: settings.pollLastsMin, pollLastsMax: settings.pollLastsMax, registrationMode: settings.registrationMode, settlementLength: settings.settlementLength, systemEnabled: settings.systemEnabled, seasonLength: settings.seasonLength, setLasts: settings.setLasts, oldVoiceWindow: settings.oldVoiceWindow, oldVoicePromptFloor: settings.oldVoicePromptFloor, cardSettings: settings.cardSettings,
    presencePollSeconds: settings.presencePollSeconds, presenceWindow: settings.presenceWindow, toastDefaults: settings.toastDefaults,
    /* What screen_settings's groups holds (0128): the ladder lowest first, then the groups a move confers. */
    groups: options.settings?.groups ?? [...options.instance.groups.ladder.map((g) => ({ key: g.key, name: g.name, ...(g.badge !== undefined ? { badge: g.badge } : {}), color: g.color, stripe: g.stripe === true, staff: g.when.kind === 'staff' })), ...options.instance.groups.conferred.map((g) => ({ key: g.key, name: g.name, ...(g.badge !== undefined ? { badge: g.badge } : {}), color: g.color, stripe: g.stripe === true, staff: false }))],
    ...(options.settings?.toastMs === undefined ? {} : { toastMs: options.settings.toastMs }),
    /* What screen_settings's cardEconomy holds (0039): the economy this backend prices with, cut to what the cards' prices read. */
    cardEconomy: Object.fromEntries(Object.entries(settings.economy).filter(([key]) => instance.cards.some((c) => (c.reads ?? []).some((r) => (typeof r === 'string' ? r : r.key) === key)))),
    /* What screen_settings's economy holds (0073): the whole economy row. */
    economy: settings.economy,
    ...(settings.poundWaits === undefined ? {} : { poundWaits: settings.poundWaits }),
  };

  /* ----------------------------------------------------------------------- time ---- */
  let offset = 0;
  /* What the links page answers: set by `setLinks`, changed by the two closes. */
  let links: LinksPage | null = null;
  /* The next allowed address's id, as the SQL's identity gives one. */
  let nextAllowance = 1;
  const base = options.now ?? (() => START);
  const now = () => base() + offset;
  const span = (s: Span) => s.count * (s.unit === 'minute' ? MINUTE : s.unit === 'hour' ? 60 * MINUTE : s.unit === 'day' ? DAY : s.unit === 'week' ? 7 * DAY : 30 * DAY);

  /** Begins at 2, where the first instance's two boards left it, so every id the content was given before boards had a sequence of their own is still the one a pinned seed was chosen on. */
  let counter = 2;
  const uuid = () => `00000000-0000-4000-8000-${(++counter).toString(16).padStart(12, '0')}`;
  /** A board's id, from a sequence of its own (the variant nibble 8001): an instance with more boards moves no id of the content made after them, so a story that pins a seed (a dent's shape is a hash of its play's id) draws the same whatever the instance holds. */
  let boardCounter = 0;
  const boardUuid = () => `00000000-0000-4000-8001-${(++boardCounter).toString(16).padStart(12, '0')}`;

  /* ---------------------------------------------------------------------- state ---- */
  const accounts = new Map<Id, AccountRec>();
  const byEmail = new Map<string, Id>();
  const characters = new Map<Id, CharRec>();
  /** trophy_awards and trophy_reversals (0206): an award stands until `reversed`. */
  const awards: { id: Id; trophy: string; character: Id; at: number; by: 'season' | 'boss' | 'demand' | 'admin'; line: string | null; season: number | null; move: Id | null; reversed: boolean; reversedAt?: number }[] = [];
  /** What `cosmetic_log_rows` reads beside the awards: the finds of Random Events and the gear an admin gave, each of one account, newest last. */
  const cosmeticEvents: { account: Id; ms: number; row: LogCosmetic }[] = [];
  /** The kinds an admin made (`make_trophy`), beside the instance's own. */
  const madeKinds: { key: string; name: string; line: string | null; belt: boolean; art: string | null; size: { width: number; height: number } | null }[] = [];
  /** The Random Events a test scripted (`Seed.nextEvent`), taken in order before the weighted draw; null is a roll that finds nothing. */
  let weightedEvents = false;
  const scripted: (Pick<RandomEvent, 'outcome'> & { item?: string; line?: string; eventRarity?: Rarity } | null)[] = [];
  const awardFailures: (Omit<TrophyAwardFailure, 'open' | 'characters'> & { characters: readonly { readonly id: Id; readonly name: string; readonly place?: number }[] | null })[] = [];
  /** trophy_failure_resolutions: `${failure}:${character}` for each award an admin gave by hand. */
  const failureGiven = new Set<string>();
  const acts = new Map<Id, ActRec>();
  const placedIndex = new Map<Id, ActRec[]>();
  const lastPlacedAt = new Map<Id, number>();
  /** Moves whose demand the tick has not counted (SeedMove.uncounted). */
  const uncounted = new Set<Id>();
  const threads = new Map<Id, ThreadRec>();
  const reactions: { act: Id; account: Id; character: Id; kind: string }[] = [];
  /** post_veils (0357): a veil card's play, the post it is on, the post's own character (which never changes), the caster's account and when it ends. Insert-only. */
  const veils = new Map<Id, { readonly post: Id; readonly veil: 'author' | 'totals'; readonly author: Id | null; readonly casterAccount: Id | null; readonly endsAt: number }>();
  /** post_reaction_kinds (Task 5): the reaction kinds a post holds from a reaction card's play, by post and key. Insert-only; an ended play's kind stays, no longer offered. */
  const postKinds = new Map<string, { readonly post: Id; readonly key: string; readonly emoji: string; readonly quadrant: Quadrant; readonly play: Id }>();
  const postKindKey = (post: Id, key: string) => `${post} ${key}`;
  const invites: InviteRec[] = [];
  /** The logins Auth holds beside the seeded accounts' own, each with the invite it was made with (Auth keeps the first request's), by address. Only an application, or the seed, makes one. */
  const logins = new Map<string, string | null>();
  /** `applications` (0930), by address. `account` is set where the account opened and its character was refused. */
  const applications = new Map<string, { name: string; class: string; pronouns: PronounSet; invite: string | null; conduct: number | null; expiresAt: number; account: Id | null }>();
  /** The address the last code was asked for, which `TEST_LINK` signs in. */
  let lastAsked: string | null = null;
  let lastNextAsked: string | null = null;
  let lastDoorAsked: { readonly shownFor: number } | undefined;
  const views = new Map<Id, number>();
  /** Presence (0041): one row per character, written only by that character's own polls. */
  const presence = new Map<Id, { kind: PresencePlace['kind']; place: Id | null; board: Id | null; placeSince: number; onlineSince: number; seenAt: number }>();
  const standingOf = new Map<Id, number>();
  /** `season_results` and the season's `results_at` (0099), by season number: written once, as the season ended. */
  const results = new Map<number, { at: number; rows: readonly StoredResultRow[] }>();
  const seasons: Season[] = [{ id: 1, number: 1, startsAt: iso(START), endsAt: null, turnsThread: null, revealAct: null }];
  let lastSettled: number | null = null;
  /* What the last seeded settlement set for the window now open (`seed.settle`'s `nextMultiplier`), which boot answers. */
  let auraMultiplier: number | null = null;
  let nextSettlement: number | null = null;
  const boards: Board[] = options.instance.boards.map((b) => ({ id: boardUuid(), slug: b.slug, name: b.name, description: b.description, isSystem: b.system === true, moveAct: null }));
  /* Moves: how each landed move ended, the staff profiles (versions, newest read), and the admin queue's own rows. */
  /** An admin's descriptions in the order given (`describe` Acts): the board, the rename each names (or none), the words. */
  const describes: { board: Id; moveAct: Id | null; text: string }[] = [];
  /** The apologies barred characters wrote (`apologies`, 0129). */
  const apologies: { move: Id; apology: Id; character: Id; state: 'pending' | 'accepted' | 'rejected' | 'returned'; at: number }[] = [];
  const moveEnds = new Map<Id, { why: 'met' | 'expired' | 'reversed' | 'superseded' | 'spent' | 'unmet' | 'overturned'; by: string; at: number }>();
  const careers = new Map<string, Career>();
  const staffSessions: { staff: string; startsAt: number; endsAt: number }[] = [];
  const staffCrowds = new Map<string, { slot: number; counts: CrowdCounts; outcome: 'written' | 'quiet' | 'failed'; stance: Stance | null; about: { act: Id; thread: Id; seq: number } | null; reason: string | null }[]>();
  const staffProfiles: { key: string; at: number; interests: string[]; favorites: Id[]; mood: string; signature: string }[] = [];
  interface QueueRec { id: number; staff: string; successor?: string; lasting?: { kind: string; params: Readonly<Record<string, unknown>> }; bundle?: { id: string; name: string; role: string | null }; waitsOn?: readonly number[]; move: SeedMove; why: string; goLiveAt: number; failure: { at: number; text: string } | null; refusal?: { at: number; text: string }; heldAt: number | null; landed: Id | null; replacedAt?: number; adminDescription?: string }
  const queue: QueueRec[] = [];
  /** A queued part's bundle, role and the bundle's name, as admin_queue says them (null for a move that is no part of one). */
  const bundleOf = (q: QueueRec | undefined) => ({ bundle: q?.bundle?.id ?? null, role: q?.bundle?.role ?? null, bundleName: q?.bundle?.name ?? null });
  /** The parts of the same bundle that build on `root`, breadth first: those whose board params name its role, and those that name theirs. */
  const followers = (root: QueueRec): QueueRec[] => {
    const found: QueueRec[] = [];
    let frontier = [root];
    while (frontier.length > 0) {
      const next: QueueRec[] = [];
      for (const r of frontier) {
        const role = r.bundle?.role;
        if (!role) continue;
        for (const x of queue) {
          if (x === root || found.includes(x) || x.bundle?.id !== r.bundle!.id) continue;
          if (['board', 'into', 'fallback'].some((k) => (x.lasting?.params[k] as { role?: unknown } | undefined)?.role === role)) { found.push(x); next.push(x); }
        }
      }
      frontier = next;
    }
    return found;
  };
  /** Where a landed `moveThread` took a thread from (thread_departures, 0326). */
  /** The live pins on staff threads (staff_pin_events, 0448): a thread and when it was pinned; an unpin removes it. */
  const staffPins: { thread: Id; at: number }[] = [];
  const departures: { thread: Id; origin: Id; to: Id; at: number }[] = [];
  /** A closed board: merged into another, or closed with where its threads went (boards_now.closed and merged_into, 0320). */
  const closedBoards = new Map<Id, { mergedInto: Id | null; fallback: Id | null }>();
  const isClosed = (b: Board): boolean => closedBoards.has(b.id);
  /** The first open board a closed board's threads are in, following merges and fallbacks on. */
  const openEnd = (id: Id): Id | null => {
    let here: Id | null = id;
    for (let hops = 0; hops < 50 && here !== null; hops++) {
      const gone = closedBoards.get(here);
      if (!gone) return here === id ? null : here;
      here = gone.mergedInto ?? gone.fallback;
    }
    return null;
  };
  /** The staff key of the Boss that keeps each move after a handover, by the move's Act. */
  const moveKeeps = new Map<Id, string>();
  const playersBoard = boards.find((b) => !b.isSystem);
  /* The developer persona and its updates thread (0062), made at the first update; the board never lists that thread. */
  let developerId: Id | null = null;
  let updatesThreadId: Id | null = null;

  /* The pictures a test, a story or the dev server holds a description of, by address (`describePicture`). */
  const described = new Map<string, PictureWords>();

  /* The connected accounts, as the `connect` function holds them (the connected accounts plan, Task 5): no provider is called, and a test says what each answers. */
  const connections: { account: Id; provider: ProviderKey; subject: string; at: number }[] = [];
  const outcomes = new Map<ProviderKey, { readonly subject: string } | 'canceled' | 'down'>();
  /** By the hold: one trip to a provider, ten minutes, used once. */
  const attempts = new Map<string, { state: string; provider: ProviderKey; purpose: 'sign-in' | 'connect'; account: Id | null; expiresAt: number }>();
  const claims = new Map<string, { provider: ProviderKey; subject: string; expiresAt: number }>();
  const UNFINISHED = 'That did not finish. Start again.';
  const outcomeOf = (provider: ProviderKey) => outcomes.get(provider) ?? { subject: `test-${provider}` };
  /** connect_account: the refusal for `held` or `full`, else the connection stands. */
  const connectTo = (account: Id, provider: ProviderKey, subject: string): Answer<{ connected: ProviderKey }> => {
    const name = PROVIDERS[provider].name;
    const holder = connections.find((c) => c.provider === provider && c.subject === subject);
    if (holder && holder.account !== account) return refuse(`That ${name} account is already connected to another account here.`);
    if (!holder) {
      if (connections.some((c) => c.account === account && c.provider === provider)) return refuse(`Your account already has a ${name} account connected. Disconnect it first.`);
      connections.push({ account, provider, subject, at: now() });
    }
    return ok({ connected: provider });
  };
  let session: { email: string | null; account: Id | null } = { email: null, account: null };
  const sessionListeners = new Set<(s: Session) => void>();
  /** Each account's bar (null `until` is a ban) and whether it has accepted the current code: a test sets them through the seed; an account has accepted by default. */
  const bars = new Map<Id, { until: number | null }>();
  const unaccepted = new Set<Id>();
  /** The account's bar now, or null: a suspension whose date has passed is no bar (account_bar, 0340). */
  const barNow = (account: Id | null): { until: string | null } | null => {
    const bar = account === null ? undefined : bars.get(account);
    if (!bar || (bar.until !== null && bar.until <= now())) return null;
    return { until: bar.until === null ? null : iso(bar.until) };
  };
  const sessionNow = (): Session => ({
    signedIn: session.email !== null,
    account: session.account,
    bar: barNow(session.account),
    conductAccepted: session.account === null || !unaccepted.has(session.account),
  });
  const setSession = (next: typeof session) => {
    session = next;
    const snapshot = sessionNow();
    const heard = [...sessionListeners];
    queueMicrotask(() => { for (const l of heard) l(snapshot); });
  };
  const me = () => (session.account === null ? null : accounts.get(session.account) ?? null);

  /* ----------------------------------------------------------------------- live ---- */
  const threadListeners = new Map<Id, Set<ThreadListener>>();
  const boardListeners = new Map<Id, Set<BoardListener>>();
  const indexListeners = new Set<IndexListener>();
  const accountListeners = new Map<Id, Set<AccountListener>>();
  const reachListeners = new Set<ReachListener>();
  /* A thread or reach listener sits in its set only while its channel is joined, as in Realtime a channel hears nothing until it is: it is
     joined a microtask after it subscribes (queued before any event a test sends in the same tick, so that one is still heard), or when
     `broadcast.join()` ends a hold. Every delivery below reads the sets as they stand when it runs. */
  let joinsHeld = false;
  const waiting: (() => boolean)[] = [];
  const attach = <L extends { readonly onJoined?: () => void }>(set: Set<L>, listener: L): (() => void) => {
    let left = false;
    const join = () => {
      if (left) return false;
      set.add(listener);
      listener.onJoined?.();
      return true;
    };
    if (joinsHeld) waiting.push(join);
    else queueMicrotask(join);
    return () => { left = true; set.delete(listener); };
  };
  const log: LiveEvent[] = [];
  let held: (() => void)[] | null = null;
  let muted = false;
  const send = (topic: string, event: LiveEvent['event'], deliver: () => void) => {
    if (muted) return;
    log.push({ topic, event });
    if (held) held.push(deliver);
    else queueMicrotask(deliver);
  };
  const sendAct = (act: ActRec) => {
    const shown = publicAct(act);
    send(`thread:${act.thread}`, 'act', () => { for (const l of [...(threadListeners.get(act.thread) ?? [])]) l.onAct?.(shown); });
    /* The alert the write queued (write_alert, 0058), announced to the target's account alone: none for a staff or unowned target, or
       for the account that did it. */
    sendAlerts(act);
    sendRows(act);
    sendSelfFor(act);
  };
  const sendAlerts = (act: ActRec) => {
    for (const alert of derivedAlert(act)) {
      const live = { id: crypto.randomUUID(), kind: alert.kind, sub: alert.sub, act: act.id, character: alert.character, at: iso(act.at) };
      send(`account:${alert.account}`, 'alert', () => { for (const l of [...(accountListeners.get(alert.account) ?? [])]) l.onAlert?.(live); });
    }
  };
  /** The back a spring, or the card it laid, came from; none for any other play. */
  function setOf(play: ActRec): ActRec | undefined {
    const spring = play.kind === 'spring' ? play : acts.get(String(play.payload.spring));
    return spring && acts.get(String(spring.payload.set));
  }
  /** The account a play came from (play_payer, else holder_at the play, 0519): a back's setter, a present's giver, or who held the character as it was played. */
  function playPayer(play: ActRec): Id | undefined {
    const from = setOf(play) ?? play;
    return giftsLanded.get(String(play.payload.opened))
      ?? (from.character === null ? undefined : ownerAt(from.character, from.at, from.order));
  }
  /** The posts a staff post answers beside its target (`seed.staffPost`): the server's Act does not carry them. */
  const alsoAnswered = new Map<Id, readonly Id[]>();
  /** For a post or a spin, the Acts it quotes or answers whose real character no reader was shown as it was written (an author veil, a secret ballot): `quoteAlerts` counts them as they stood then. */
  const hiddenThen = new Map<Id, ReadonlySet<Id>>();
  /** Whether acts_public serves an Act without its real character now. */
  const handHidden = (id: Id): boolean => {
    const a = acts.get(id);
    return a !== undefined && (shownAuthor(a) !== a.character || (a.kind === 'ballot' && a.target !== null && pollOf(a.target)?.payload.secret === true));
  };
  /** What a post or a spin quotes (`post_quotes_of`), and what a staff post answers, its target first. */
  function quotedAndAnswered(a: ActRec): { readonly quoted: readonly Id[]; readonly answered: readonly Id[] } {
    const forged = forgedSet(forgedList(a.payload));
    const there = (id: Id) => !forged?.has(id) && acts.has(id);
    const body = typeof a.payload.body === 'string' ? a.payload.body : '';
    const quoted: Id[] = /\[quote=/i.test(body) ? outerQuotes(parse(body, undefined, forged)).filter(there) : [];
    const staff = !!characters.get(a.character!)?.staff;
    if (a.kind === 'post' && !staff && a.target !== null && there(a.target) && !quoted.includes(a.target)) quoted.unshift(a.target);
    return { quoted, answered: a.kind === 'post' && staff ? [...(a.target === null ? [] : [a.target]), ...(alsoAnswered.get(a.id) ?? [])] : [] };
  }
  function noteHidden(a: ActRec): void {
    const { quoted, answered } = quotedAndAnswered(a);
    hiddenThen.set(a.id, new Set([...quoted, ...answered].filter(handHidden)));
  }
  /**
   * quote_alerts (0691), for a post or a spin: who its words tell by `quote`, in its order. First the posts it quotes (post_quotes_of, 0689: the real quotes of Acts there are that stand in no other, a forged one never, and a
   * player's post's target before them where they do not quote it), then what a staff post answers, its target first (`reply`). Each character once, at its first place; the first five, whoever they are, a
   * post or other Act whose character no reader is shown counted apart from that character's others; then none for a staff or unowned character, or one of the writer's own account.
   */
  function quoteAlerts(a: ActRec): { account: Id; kind: 'quote'; sub: 'reply' | null; character: Id }[] {
    const { quoted, answered } = quotedAndAnswered(a);
    const hidden = hiddenThen.get(a.id);
    const places = new Set<Id>();
    const told = new Map<Id, 'reply' | null>();
    for (const [ids, sub] of [[quoted, null], [answered, 'reply']] as const) {
      for (const id of ids) {
        const c = acts.get(id)?.character;
        if (c == null) continue;
        const place = hidden?.has(id) ? id : c;
        if (!places.has(place) && places.size === 5) continue;
        places.add(place);
        if (!told.has(c)) told.set(c, sub);
      }
    }
    const writer = ownerAt(a.character!, a.at, a.order);
    return [...told].flatMap(([character, sub]) => {
      const owner = ownerAt(character, a.at, a.order);
      return owner == null || owner === writer ? [] : [{ account: owner, kind: 'quote' as const, sub, character }];
    });
  }
  /**
   * The alerts an Act writes, read from the Act as `write_alert`'s callers do: a quote of a post, a card on a post, a character or a
   * thread, a gift to a drive's post, a drawing on a wall, and a card an admin ended, for the owner of what it landed on (the caster's player too, for the card ended).
   * Empty for a staff target, a spring, and a target of the Act's own account (a card's caster's, for the end of one).
   */
  function derivedAlert(a: ActRec): { account: Id; kind: 'quote' | 'cardOnYours' | 'cardEnded' | 'gift'; sub: 'drew' | 'onYours' | 'reply' | null; character: Id }[] {
    /* Written to whoever held the character as the Act landed. */
    const ownerOf = (c: Id | null | undefined) => (c == null ? undefined : ownerAt(c, a.at, a.order));
    /* An admin ended a card: the alert is the caster's own player's, about the card_end (reverse_card's write_alert; none for a staff
       caster), and the side it landed on's (onYours), none for the caster's own. */
    if (a.kind === 'card_end') {
      const play = a.target === null ? undefined : acts.get(a.target);
      const caster = play?.character;
      const out: { account: Id; kind: 'cardEnded'; sub: 'onYours' | null; character: Id }[] = [];
      const casterOwner = play && playPayer(play);
      if (caster != null && casterOwner) out.push({ account: casterOwner, kind: 'cardEnded', sub: null, character: caster });
      if (play === undefined || (play.kind !== 'card' && play.kind !== 'spring')) return out;
      const reach = (play.payload.reach ?? 'post') as string;
      const target = play.kind === 'spring' ? (typeof play.payload.locks === 'string' ? play.payload.locks : undefined)
        : reach === 'post' ? (play.target === null ? undefined : acts.get(play.target)?.character)
        : reach === 'character' ? String(play.payload.character)
        : reach === 'thread' ? [...acts.values()].find((x) => x.thread === play.payload.thread && x.seq === 1)?.character : undefined;
      const owner = ownerOf(target);
      if (target != null && owner && owner !== casterOwner) out.push({ account: owner, kind: 'cardEnded', sub: 'onYours', character: target });
      return out;
    }
    /* A drive's post's author is told of a gift, and a wall's of a drawing; a staff drawer (no character) tells the author as well. */
    if (a.kind === 'donation' || a.kind === 'draw') {
      const play = a.target === null ? undefined : acts.get(a.target);
      const post = play?.target == null ? undefined : acts.get(play.target);
      const author = post?.character;
      const owner = ownerOf(author);
      if (author == null || !owner || owner === ownerOf(a.character)) return [];
      return [{ account: owner, kind: a.kind === 'donation' ? 'gift' : 'cardOnYours', sub: a.kind === 'draw' ? 'drew' : null, character: author }];
    }
    if (a.character === null) return [];
    if (a.kind === 'post' || a.kind === 'spin') return quoteAlerts(a);
    if (a.kind !== 'card' || a.target === null || a.payload.spring !== undefined) return [];
    const reach = (a.payload.reach ?? 'post') as string;
    const target = reach === 'post' ? acts.get(a.target)?.character
      : reach === 'character' ? String(a.payload.character)
      : reach === 'thread' ? [...acts.values()].find((x) => x.thread === a.payload.thread && x.seq === 1)?.character : null;
    const owner = ownerOf(target);
    if (owner == null || owner === ownerOf(a.character)) return [];
    return [{ account: owner, kind: 'cardOnYours', sub: null, character: target! }];
  }
  /* A play beyond a post is also heard on `reach` by every signed-in page (act/core.ts's BROADCASTS.play_card). */
  const sendReach = (act: ActRec) => {
    if (act.payload.reach !== 'character' && act.payload.reach !== 'thread' && act.payload.reach !== 'board') return;
    const shown = publicAct(act);
    send('reach', 'effect', () => { for (const l of [...reachListeners]) l.onPlay?.(shown); });
  };
  /* An update is announced on `reach` to every signed-in page as it is written (news_announce, 0063); a seed is the database's own hand and says nothing. */
  const sendNews = (a: ActRec) => {
    const news = { kind: 'update' as const, sub: null, act: a.id, at: iso(a.at) };
    send('reach', 'news', () => { for (const l of [...reachListeners]) l.onNews?.(news); });
  };
  /* A settlement applied is announced on `reach` to every signed-in page (settlement_announce, 0063): its id and time, nothing of any player's. */
  const sendSettled = (id: number, at: number) => {
    const settled = { id: String(id), at: iso(at + APPLIED_AFTER) };
    send('reach', 'settled', () => { for (const l of [...reachListeners]) l.onSettled?.(settled); });
  };
  /* A placed Act bumps its thread: the thread's row on its board (`row`) and the board's entry on the index (`board`), as thread_row and board_summary (0455) send them. */
  const sendRows = (act: ActRec) => {
    const t = threads.get(act.thread);
    if (!t || act.seq === null || !listed(t)) return;
    const board = boards.find((b) => b.id === t.board);
    const row = summary(t);
    send(`board:${t.board}`, 'row', () => { for (const l of [...(boardListeners.get(t.board) ?? [])]) l.onRow?.(row); });
    if (!board || isClosed(board)) return;
    const entry = boardEntry(board);
    send('index', 'board', () => { for (const l of [...indexListeners]) l.onBoard?.(entry); });
  };
  /** The stub a departure lists on the board it left, as board_page draws it: the thread's title, the board it is on now and when it moved. */
  const stubOf = (d: { thread: Id; at: number }): BoardStub => {
    const moved = threads.get(d.thread)!;
    const here = boards.find((b) => b.id === moved.board)!;
    return { thread: d.thread, title: moved.title, movedTo: { id: here.id, slug: here.slug, name: boardNow(here).name }, movedAt: iso(d.at) };
  };
  /**
   * A landed board move, as rebuild_thread_places sends it (0455): `row` on the new board, `moved` (the stub the old board's page would list, none once the move is
   * older than movedStubDays) on the old, and `board` on the index for each of the two boards, as an open board's entry.
   */
  const sendMoved = (t: ThreadRec, from: Id, at: number) => {
    const row = summary(t);
    send(`board:${t.board}`, 'row', () => { for (const l of [...(boardListeners.get(t.board) ?? [])]) l.onRow?.(row); });
    if (at >= now() - settings.movedStubDays * DAY) {
      const stub = stubOf({ thread: t.id, at });
      send(`board:${from}`, 'moved', () => { for (const l of [...(boardListeners.get(from) ?? [])]) l.onMoved?.(stub); });
    } else send(`board:${from}`, 'gone', () => { for (const l of [...(boardListeners.get(from) ?? [])]) l.onGone?.(t.id); });
    for (const id of [from, t.board]) {
      const board = boards.find((b) => b.id === id);
      if (!board || isClosed(board)) continue;
      const entry = boardEntry(board);
      send('index', 'board', () => { for (const l of [...indexListeners]) l.onBoard?.(entry); });
    }
  };
  /**
   * The Act kinds the database pokes the owner's account about with `self` (`self_kinds()`, 0455), besides a `move` naming one of their characters. The wallet moves
   * (any kind but a settlement's), the card ledger rows and the ban lifts and warn reliefs poke too, where the fake writes them. One list, so a kind added to the SQL is added here.
   */
  const SELF_KINDS: ReadonlySet<ActKind> = new Set<ActKind>(['appeal_ruling', 'ban', 'card_end', 'open_gift', 'infraction', 'move', 'move_end', 'spring', 'unmask', 'give_up', 'reclaim', 'placement']);
  /** The kinds whose target Act is followed, up to two hops, to find what they change (`act_self_characters`'s chain). */
  const SELF_CHAIN: ReadonlySet<ActKind> = new Set<ActKind>(['move_end', 'card_end', 'appeal_ruling', 'appeal']);
  const sendSelf = (account: Id | null | undefined) => {
    if (account == null || account === '') return;
    send(`account:${account}`, 'self', () => { for (const l of [...(accountListeners.get(account) ?? [])]) l.onSelf?.(); });
  };
  /** A text that is a character id, else null (`self_uuid`): a payload is JSON, and a character in it is only as good as its writer. */
  const selfCharacter = (v: unknown): Id | null => (typeof v === 'string' && characters.has(v) ? v : null);
  /**
   * The characters one Act changes (`act_self_characters`, 0455): the Act and, for an Act that ends or rules on another, the Act it points at and that Act's own target, up to two hops; on each the payload's
   * `character`, a move's `params.character` and a spring's `locks`; an unmask's, a give_up's and a reclaim's own character; and the character a play lifted a ban from (`ban_lifts`).
   */
  const actSelfCharacters = (act: ActRec): Set<Id> => {
    const named = new Set<Id>();
    let at: ActRec | undefined = act;
    for (let hop = 0; at !== undefined; hop++) {
      const params = at.payload['params'] as Record<string, unknown> | undefined;
      for (const c of [at.payload['character'], params?.['character'], at.payload['locks']]) { const id = selfCharacter(c); if (id !== null) named.add(id); }
      if (hop === 0 && (at.kind === 'unmask' || at.kind === 'give_up' || at.kind === 'reclaim') && at.character !== null && characters.has(at.character)) named.add(at.character);
      /* An open is the opener's own Act and changes the giver's hand on a return: both are poked, the giver through the box's character (`act_self_characters`, 0457). */
      if (hop === 0 && at.kind === 'open_gift') for (const c of [at.character, at.target === null ? null : acts.get(at.target)?.character ?? null]) if (c !== null && characters.has(c)) named.add(c);
      /* A placement changes what the player of the give_up it rules on reads of the mask (`act_self_characters`, 0545). */
      if (hop === 0 && at.kind === 'placement') { const c = at.target === null ? null : acts.get(at.target)?.character ?? null; if (c !== null && characters.has(c)) named.add(c); }
      for (const l of banLifts) if (l.play === at.id) { const id = selfCharacter(acts.get(l.ban)?.payload['character']); if (id !== null) named.add(id); }
      /* Mirrors act_self_characters' two-hop limit; the kind cut (SELF_CHAIN) ends today's chains first. */
      if (hop >= 2 || !SELF_CHAIN.has(at.kind) || at.target === null) break;
      at = acts.get(at.target);
    }
    return named;
  };
  /** The Act's self poke, as `acts_self` sends it: the owner of each character the Act changes, once, for the kinds `self_kinds()` lists. */
  const sendSelfFor = (act: ActRec) => {
    if (!SELF_KINDS.has(act.kind)) return;
    for (const owner of new Set([...actSelfCharacters(act)].map((c) => characters.get(c)?.owner))) sendSelf(owner);
  };

  /* ---------------------------------------------------------------- projections ---- */
  const edits = (post: ActRec) => [...acts.values()].filter((a) => a.kind === 'edit' && a.target === post.id).sort((a, b) => a.at - b.at || a.order - b.order);

  /** The anonymous poster's character, made when it is first needed (seed_instance, 0357): the instance's persona, else the engine's plain one. It is no map entry: no roster of staff holds it. */
  let standInRec: CharRec | null = null;
  function standIn(): CharRec {
    if (standInRec !== null) return standInRec;
    const persona = options.instance.anonymous ?? DEFAULT_ANONYMOUS;
    const at = now();
    standInRec = {
      id: uuid(), owner: '', name: persona.name, createdAt: at, debutedAt: at, retiredAt: null, history: [{ cls: '', at }], pending: null, presenceHidden: false,
      title: (persona.tagline ?? '').slice(0, 40), signature: '', pipStyle: options.instance.pipStyles[0]?.key ?? 'default',
      pronouns: persona.pronouns ?? settings.pronouns,
      square: null, portrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], shown: [], staff: { key: ANONYMOUS_STAFF_KEY, office: 'anonymous' },
    };
    return standInRec;
  }
  /** A character by id, the stand-in included. */
  const charOf = (id: Id): CharRec | undefined => (standInRec !== null && id === standInRec.id ? standInRec : characters.get(id));
  /** The face a list row shows for a character: its square avatar now, or null where it has none. */
  const faceOf = (id: Id | null): string | null => (id === null ? null : characters.get(id)?.square ?? null);
  /** Whether a veil is live: before its end and its play not ended by an admin (post_veils_live). */
  const veilLive = (play: Id, v: { readonly endsAt: number }): boolean => v.endsAt > now() && !over(play);
  const liveVeils = (post: Id, kind: 'author' | 'totals') => [...veils].filter(([play, v]) => v.post === post && v.veil === kind && veilLive(play, v)).map(([, v]) => v);
  /**
   * The character an Act is shown under (acts_public, 0357): the stand-in while an author veil is live on the post, and on what its own author did to it that is no content of its own (`deep`: an edit, a set,
   * a card, a take-back, a spring), never on the author's own post or spin that targets it (a quote of it, a spin from it: a veil cast on one of those hides that one); `shown_author` (the thread list, the
   * search) reads the post itself alone.
   */
  function shownAuthor(a: ActRec, deep = true): Id | null {
    if (a.character === null || veils.size === 0) return a.character;
    const veiled = liveVeils(a.id, 'author').length > 0
      || (deep && a.kind !== 'post' && a.kind !== 'spin' && a.target !== null && liveVeils(a.target, 'author').some((v) => v.author === a.character));
    /* A draw or a wash on a wall (0317): its target is the card's play and the play's the post, so the wash, which is the post's own character's alone, names the author too (acts_public's fifth select). */
    const wall = deep && (a.kind === 'draw' || a.kind === 'wash') && a.target !== null ? acts.get(a.target) : undefined;
    const walled = wall !== undefined && wall.kind === 'card' && wall.target !== null && liveVeils(wall.target, 'author').some((v) => v.author === a.character);
    /* The card a back of the post's own author laid on a quote (lay_sprung, 0357): the card is the setter's and its payload names the spring, which targets the post the back was set on, so while an author veil is live on that
       post it is shown under the stand-in as the spring is (post_veil_cards). The fake does not play a Move from a quote, so such a card is seeded (`seed.card` with `spring`, after `seed.spring`). */
    const sprung = deep && a.kind === 'card' && typeof a.payload.spring === 'string' && (() => {
      const spring = acts.get(a.payload.spring as string);
      return spring !== undefined && spring.kind === 'spring' && spring.target !== null && liveVeils(spring.target, 'author').some((v) => v.author === a.character);
    })();
    /* An open (0457) is the post's author's Act on the box, whose target is the box and whose character is the giver's: read through its box to the post, as a draw or a wash is read through its card. */
    const box = deep && a.kind === 'open_gift' && a.target !== null ? acts.get(a.target) : undefined;
    const opened = box !== undefined && box.kind === 'card' && box.target !== null && liveVeils(box.target, 'author').some((v) => v.author === a.character);
    return veiled || walled || sprung || opened ? standIn().id : a.character;
  }
  /**
   * character_entrances (0491; docs/plans/2026-12-15-debut-band-design.md, sections 3-4): one entry for each distinct id of a character the directory shows (a debuted one), none for another. A staff character has entered with no entrance;
   * a player's has entered by its first Act of kind post, spin, unmask or announce by creation time, then id, as `shownAuthor` shows the Act's character (a post under a live author veil is the stand-in's, so it is not its author's
   * entrance until the veil is over); the entrance is that Act's id when it is a post or a spin, else null.
   *
   * The re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 1): the character's return after each adoption (a `placed` placement on a give-up of its own) is its first such Act later than
   * the adoption and not later than the next, by creation time and then id. `returns` holds each return that is a post or a spin and not the entrance, oldest first; `returning` says it has entered,
   * been adopted and has no return after the latest adoption. A staff character has none.
   */
  function entrancesOf(ids: readonly Id[]): Entrance[] {
    const made = new Map<Id, ActRec[]>();
    const adoptions = new Map<Id, number[]>();
    for (const a of acts.values()) {
      if (a.kind === 'placement' && a.payload.verdict === 'placed' && a.target !== null) {
        const adopted = acts.get(a.target)?.character;
        if (adopted) adoptions.set(adopted, [...(adoptions.get(adopted) ?? []), a.at]);
        continue;
      }
      if (a.kind !== 'post' && a.kind !== 'spin' && a.kind !== 'unmask' && a.kind !== 'announce') continue;
      const who = shownAuthor(a);
      if (who === null) continue;
      const held = made.get(who);
      if (held === undefined) made.set(who, [a]); else held.push(a);
    }
    const isPosted = (a: ActRec) => a.kind === 'post' || a.kind === 'spin';
    return [...new Set(ids)].flatMap((id): Entrance[] => {
      const c = charOf(id);
      if (c === undefined || c.debutedAt === null) return [];
      if (c.staff !== undefined) return [{ character: id, entrance: null, entered: true, returns: [], returning: false }];
      const mine = [...(made.get(id) ?? [])].sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1));
      const first = mine[0];
      const placed = [...(adoptions.get(id) ?? [])].sort((x, y) => x - y);
      const back = placed.map((at, i) => mine.find((a) => a.at > at && a.at <= (placed[i + 1] ?? Infinity)));
      return [{
        character: id, entrance: first !== undefined && isPosted(first) ? first.id : null, entered: first !== undefined,
        returns: back.flatMap((a) => (a !== undefined && a !== first && isPosted(a) ? [a.id] : [])),
        returning: first !== undefined && placed.length > 0 && back.at(-1) === undefined,
      }];
    });
  }
  /** The personas that passed over these posts, oldest first, as thread_page lists them (0840): a post under a live author veil has none, for every reader alike. */
  const seenOn = (posts: readonly Id[]): Seen[] => [...acts.values()]
    .filter((a) => a.kind === 'seen' && posts.includes(a.target!) && liveVeils(a.target!, 'author').length === 0)
    .sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1))
    .map((a) => ({ act: a.id, post: a.target!, by: a.character!, at: iso(a.at) }));
  /** my_veiled_posts (0357): the caller's own live author veils among these posts, by post, for the player of the post's own character alone. */
  const myVeiled = (posts: readonly Id[]) => [...veils].filter(([play, v]) => v.veil === 'author' && v.author !== null && posts.includes(v.post) && veilLive(play, v) && heldThen(me()?.id, v.author, acts.get(v.post)!))
    .sort(([, x], [, y]) => (x.post < y.post ? -1 : x.post > y.post ? 1 : 0)).map(([play, v]) => ({ post: v.post, character: v.author!, play, endsAt: iso(v.endsAt) }));
  /** totals_withheld (0357): a live totals veil is on the Act and the account neither owns its author nor cast a live totals veil on it. */
  function totalsWithheld(act: Id, account: Id | undefined): boolean {
    const live = liveVeils(act, 'totals');
    if (live.length === 0) return false;
    return !live.some((v) => v.casterAccount === account || heldThen(account, v.author, acts.get(act)!));
  }
  /** The versions hidden from players (hide, hideUntilEdited, and an edit that waits for an admin), as acts_public's `hidden` and `public_payload` serve them. */
  const hiddenVersions = new Map<Id, 'hide' | 'hideUntilEdited' | 'waiting'>();
  /** The quoting versions whose layer the job has not written yet (seeded): their bodies are withheld and `concealing` is true, as acts_public serves them (0340). */
  const concealingActs = new Set<Id>();
  /** The posts with a hidden version, whose quotes the conceal job empties. */
  const hiddenPosts = (): Set<string> => new Set([...hiddenVersions.keys()].map((v) => (acts.get(v)?.kind === 'edit' ? acts.get(v)!.target : v)).filter((p): p is Id => p !== null));
  /**
   * A payload as a player reads it (`shown_payload`): a hidden version's body is null, and so is a body awaiting its layer; any other has its quotes of hidden posts emptied by the engine's own concealQuotes, as the job does.
   * The job is asked for the hidden posts the Act quotes without a verdict against them (`hidden_refs` leaves its forged posts out), so a forged quote of a hidden post keeps its words: they are the poster's own.
   */
  const publicPayload = (payload: Readonly<Record<string, unknown>>, hidden: boolean, version: Id): Readonly<Record<string, unknown>> => {
    if (typeof payload['body'] !== 'string') return payload;
    if (hidden || concealingActs.has(version)) return { ...payload, body: null };
    const asked = hiddenPosts();
    for (const f of forgedList(payload) ?? []) asked.delete(f);
    return { ...payload, body: concealQuotes(payload['body'], asked) };
  };

  /** An Act as a reader sees it: a ballot on a secret poll names no character and no picks, for every reader alike (acts_public, 0395). */
  function publicAct(a: ActRec): Act {
    const shown = plainAct(a);
    return a.kind === 'ballot' && a.target !== null && pollOf(a.target)?.payload.secret === true
      ? { ...shown, character: null, payload: { secret: true }, currentPayload: { secret: true } } : shown;
  }
  function plainAct(a: ActRec): Act {
    const latest = a.kind === 'post' ? edits(a).at(-1) : undefined;
    const own = hiddenVersions.has(a.id);
    const cur = latest === undefined ? own : hiddenVersions.has(latest.id);
    return {
      id: a.id, character: shownAuthor(a), kind: a.kind, thread: a.thread, targetActId: a.target, seq: a.seq, createdAt: iso(a.at), payload: publicPayload(a.payload, own, a.id),
      currentPayload: publicPayload(latest?.payload ?? a.payload, cur, latest?.id ?? a.id),
      editedAt: latest ? iso(latest.at) : null,
      shownEditedAt: latest && latest.at > a.at + span(settings.editGrace) ? iso(latest.at) : null,
      hidden: cur,
      ...(isPost(a.kind) ? { version: edits(a).at(-1)?.id ?? a.id } : {}),
      ...(own ? { payloadHidden: true } : {}),
      ...(concealingActs.has(a.id) && !own ? { payloadConcealing: true } : {}),
      ...(concealingActs.has(latest?.id ?? a.id) && !cur ? { concealing: true } : {}),
      ...(a.kind === 'post' && (own || edits(a).some((e) => hiddenVersions.has(e.id))) ? { anyHidden: true } : {}),
      ...(untakenPlays.has(a.id) ? { untaken: true as const } : {}),
      /* A set's end is the face_down row's, stored when it was set (acts_public.ends_at, 0156). */
      ...(a.kind === 'set' && faceDown.get(a.id) ? { endsAt: iso(faceDown.get(a.id)!.endsAt) } : {}),
    };
  }

  /** Whether the account follows the thread: its choice, else whether one of its characters started it (following_thread, 0059). */
  const follows = (account: AccountRec, threadId: Id): boolean => {
    const chosen = account.follows.get(threadId);
    if (chosen !== undefined) return chosen;
    const opening = placed(threadId)[0];
    return opening !== undefined && heldThen(account.id, opening.character, opening);
  };
  /** The answer a seeded quiz visit holds (never carried to a reader), and its question and choices, by visit. */
  const staffRequests: StaffRequestRec[] = [];
  /** A written concession by visit, the stock lines by staff key, and the outcome posts written for a visit. */
  const writtenConcessions = new Map<Id, string>();
  const stockLines = new Map<string, readonly string[]>();
  const outcomePosts = new Map<Id, { kind: 'filed' | 'intercepted' | 'ruling'; about: Id; post: Id }[]>();
  const visitQuizzes = new Map<Id, { readonly question: string; readonly choices: readonly string[]; readonly answer: string }>();
  const visitEndOf = (e: ActRec): VisitEnd => ({ act: e.id, at: iso(e.at), outcome: e.payload.outcome as VisitOutcome, byAct: (e.payload.by_act as Id | undefined) ?? null, line: (e.payload.line as string | undefined) ?? '' });
  /** A visit as `thread_page` carries it: its charges (the start's and each join's), its challenge without an answer, and its end. */
  function visitOf(v: ActRec, shown: ReadonlySet<Id>): Visit {
    const c = v.payload.challenge as { kind: string; price?: number };
    const quiz = visitQuizzes.get(v.id);
    const end = [...acts.values()].find((a) => a.kind === 'visit_end' && a.target === v.id);
    const joins = [...acts.values()].filter((a) => a.kind === 'visit_join' && a.target === v.id).sort((a, b) => a.order - b.order).map((a) => a.payload.charge as Record<string, unknown>);
    return {
      id: v.id, post: v.target!, mod: v.character!, at: iso(v.at), endsAt: v.payload.ends_at as string, line: (v.payload.line as string | undefined) ?? '',
      charges: [...(v.payload.charges as Record<string, unknown>[]), ...joins].map((x): VisitCharge => ({ rule: (x.rule as string | undefined) ?? null, ruleNumber: (x.rule_number as number | null | undefined) ?? null, band: x.band as VisitBand, cause: x.cause as VisitCharge['cause'] })),
      challenge: c.kind === 'quiz' ? (quiz ? { kind: 'quiz', question: quiz.question, choices: quiz.choices } : { kind: 'quiz', pending: true }) : c.kind === 'bribe' ? { kind: 'bribe', price: c.price ?? 0 } : { kind: 'distraction' },
      end: end ? visitEndOf(end) : null,
      ...((r) => (r ? { ruling: r } : {}))(rulingOnVisit(v.id)),
      answers: (outcomePosts.get(v.id) ?? []).filter((o) => shown.has(o.post)).sort((x, y) => (acts.get(x.post)!.at - acts.get(y.post)!.at) || (acts.get(x.post)!.order - acts.get(y.post)!.order)).map((o) => o.post),
    };
  }
  /** The verdict of the appeal heard on the infraction a visit filed (thread_page's `ruling`), or undefined. */
  function rulingOnVisit(visit: Id): AppealVerdict | undefined {
    const inf = [...acts.values()].find((a) => a.kind === 'infraction' && a.payload.visit_act === visit);
    const appeal = inf ? [...acts.values()].find((a) => a.kind === 'appeal' && a.target === inf.id) : undefined;
    const ruling = appeal ? [...acts.values()].find((a) => a.kind === 'appeal_ruling' && a.target === appeal.id) : undefined;
    return ruling?.payload.verdict as AppealVerdict | undefined;
  }
  /** Each of these posts' latest visit (`vis` in thread_page), and the visit an outcome post among them answers: a visit is on the page when its outcome post is, though the visited post is on another page. */
  const visitsOn = (posts: readonly Id[]): Visit[] => {
    const out = new Map<Id, Visit>();
    const shown = new Set(posts);
    for (const p of posts) {
      const latest = [...acts.values()].filter((a) => a.kind === 'visit' && a.target === p).sort((a, b) => b.order - a.order)[0];
      if (latest) out.set(latest.id, visitOf(latest, shown));
    }
    for (const [visit, list] of outcomePosts) if (!out.has(visit) && list.some((o) => shown.has(o.post)) && acts.has(visit)) out.set(visit, visitOf(acts.get(visit)!, shown));
    return [...out.values()];
  };
  /** The placed Acts of each thread in seq order, and the greatest time of any of them, kept as Acts are written so a thread's row and its board's entry never scan every Act. */
  const placed = (threadId: Id): ActRec[] => [...(placedIndex.get(threadId) ?? [])];

  /** The account's followed threads with posts past its place by characters it does not own, newest first, at most 50 (my_followed_threads, 0059). */
  function followedFor(account: AccountRec): FollowedThread[] {
    const out: FollowedThread[] = [];
    for (const t of threads.values()) {
      if (!follows(account, t.id)) continue;
      const past = placed(t.id).filter((a) => a.kind === 'post' && a.seq! > (account.reading.get(t.id) ?? 0) && a.character !== null && !heldThen(account.id, a.character, a));
      if (past.length === 0) continue;
      out.push({ thread: t.id, board: t.board, title: t.title, newPosts: Math.min(past.length, FOLLOWED_COUNT_CAP), newestAt: iso(Math.max(...past.map((a) => a.at))) });
    }
    return out.sort((a, b) => Date.parse(b.newestAt) - Date.parse(a.newestAt)).slice(0, 50);
  }

  /** Where an Act is found, as an Act's own post or update place: an update, else a post with a place number, else nowhere. */
  const placeOf = (a: ActRec | undefined): Extract<PlaceOn, { kind: 'post' | 'update' }> | null =>
    !a ? null
    : a.kind === 'update' ? { kind: 'update', act: a.id, title: String(a.payload['title']) }
    : a.seq !== null ? { kind: 'post', thread: a.thread, title: threads.get(a.thread)!.title, seq: a.seq }
    : null;

  /** A spun thread's origin place, by the rules of thread_open's origin_place (0079), in order: none; an update; a play (kind first, so a numbered card is one) with its card (null for a set) and its target; any Act with a place number. A board is named as it is called now (0152), as boards_now names it. */
  function originPlace(origin: ActRec, first: ActRec | undefined): OriginPlace | null {
    const place = originPlaceBare(origin, first);
    /* thread_open (0444): the origin's thread's board, on every kind but an update. */
    return place !== null && place.kind !== 'update' ? { ...place, board: threads.get(origin.thread)!.board } : place;
  }
  function originPlaceBare(origin: ActRec, first: ActRec | undefined): OriginPlace | null {
    if (origin.kind === 'update') return placeOf(origin);
    if (origin.kind === 'card' || origin.kind === 'set' || origin.kind === 'spring') {
      const card = origin.kind === 'set' ? null : String(origin.payload['card']);
      const beyond = reachPlays.get(origin.id);
      let on: PlaceOn | null;
      if (beyond) {
        const named = beyond.reach === 'character' ? characters.get(beyond.target) : undefined;
        on = beyond.reach === 'character' ? { kind: 'character', id: beyond.target, name: named?.debutedAt != null ? named.name : null }
          : beyond.reach === 'thread' ? { kind: 'thread', id: beyond.target, title: threads.get(beyond.target)!.title }
          : { kind: 'board', slug: boards.find((b) => b.id === beyond.target)!.slug, name: boardNow(boards.find((b) => b.id === beyond.target)!).name };
      } else {
        // A play with no play_reach row is on a post (0079 joins the target post only then; every beyond-post play has a reach row).
        on = origin.target !== null ? placeOf(acts.get(origin.target)) : null;
      }
      /* The cast-from post of a play on a character, and the post a spin was pressed on (0351): each a post place, else null. */
      const postPlace = (a: ActRec | undefined): Extract<PlaceOn, { kind: 'post' }> | null => a && a.seq !== null ? { kind: 'post', thread: a.thread, title: threads.get(a.thread)!.title, seq: a.seq } : null;
      const from = origin.kind === 'card' && origin.payload.reach === 'character' && origin.target !== null ? postPlace(acts.get(origin.target)) : null;
      const pressed = first?.kind === 'spin' && typeof first.payload.at === 'string' ? postPlace(acts.get(first.payload.at)) : null;
      return { kind: 'play', card, on, from, at: pressed };
    }
    /* A poll, and a public ballot on one (0396): the question and the poll's post; a secret ballot has no character to name and is no origin. */
    if (origin.kind === 'poll' || origin.kind === 'ballot') {
      const poll = origin.kind === 'poll' ? origin : acts.get(origin.target!);
      const post = poll?.target == null ? undefined : acts.get(poll.target);
      const on = post === undefined || post.seq === null ? null : placeOf(post);
      if (poll === undefined || on === null || on.kind !== 'post') return null;
      if (origin.kind === 'poll') return { kind: 'poll', question: String(poll.payload.question), on };
      const who = origin.character === null || poll.payload.secret === true ? undefined : characters.get(origin.character);
      return who === undefined ? null : { kind: 'ballot', character: { id: who.id, name: who.name }, question: String(poll.payload.question), on };
    }
    /* A report, its verdict, an appeal or its ruling (0422): the ask, its answer, what an appeal is of and the post or line the place names. An asker no one can name is no place. */
    if (origin.kind === 'report' || origin.kind === 'report_verdict' || origin.kind === 'appeal' || origin.kind === 'appeal_ruling') {
      const ask = origin.kind === 'report' || origin.kind === 'appeal' ? origin : acts.get(origin.target ?? '');
      /* Names as 0422 gives them: the ask's character as acts_public shows it (the stand-in under a veil), and a player's character that has not debuted has no public name, so no place (it falls through, as SQL does). */
      const asker = ask === undefined || ask.character === null ? undefined : charOf(shownAuthor(ask) ?? '');
      if (ask === undefined || asker === undefined || (asker.staff === undefined && asker.debutedAt === null)) return null;
      const answered = origin.kind === 'report_verdict' || origin.kind === 'appeal_ruling' ? origin
        : [...acts.values()].find((a) => a.kind === (ask.kind === 'report' ? 'report_verdict' : 'appeal_ruling') && a.target === ask.id);
      const answerer = answered?.character == null ? undefined : characters.get(answered.character);
      const staff = answerer !== undefined && (answerer.staff !== undefined || answerer.debutedAt !== null) ? answerer : undefined;
      const punishment = ask.kind === 'appeal' ? acts.get(ask.target ?? '') : undefined;
      const about = ask.kind === 'report' ? acts.get(ask.target ?? '')
        : punishment?.kind === 'infraction' || punishment?.kind === 'ban' ? acts.get(String(punishedPost(punishment)))
        : punishment?.kind === 'move' ? punishment : undefined;
      const on = about === undefined || about.seq === null ? null : placeOf(about);
      const params = (punishment?.payload['params'] ?? {}) as Record<string, unknown>;
      return {
        kind: 'answer', spun: origin === ask ? 'ask' : 'answer', ask: ask.kind === 'report' ? 'report' : 'appeal', asker: { id: asker.id, name: asker.name },
        staff: staff === undefined ? null : { id: staff.id, name: staff.name },
        punishment: punishment?.kind === 'infraction' || punishment?.kind === 'ban' || punishment?.kind === 'move' ? punishment.kind : null,
        group: punishment?.kind === 'move' && typeof params['group'] === 'string' ? params['group'] : null,
        on: on !== null && on.kind === 'post' ? on : null,
      };
    }
    return origin.seq !== null ? placeOf(origin) : null;
  }

  const lastAtOf = (t: ThreadRec): number => lastPlacedAt.get(t.id) ?? t.at;
  function summary(t: ThreadRec): ThreadSummary {
    const all = placed(t.id);
    const first = all[0];
    const last = all.at(-1);
    const week = now() - 7 * DAY;
    const origin = t.origin === null ? undefined : acts.get(t.origin);
    // The greatest time of any placed (non-edit) Act, as threads.last_at is; the creation time with none, since lastAt is not null here.
    return {
      id: t.id, board: t.board, title: t.title, originActId: t.origin, createdAt: iso(t.at), lastAt: iso(lastAtOf(t)), lastSeq: t.nextSeq - 1,
      replies: all.filter((a) => a.kind === 'post' && a.seq! > 1).length,
      firstAct: first?.id ?? null, firstCharacter: first ? shownAuthor(first, false) : null, lastAct: last?.id ?? null, lastCharacter: last ? shownAuthor(last, false) : null,
      // Capped at the hotReplies threshold, as thread_list counts it: a screen only compares it with that.
      repliesThisWeek: Math.min(settings.hotReplies, all.filter((a) => a.kind === 'post' && a.seq! > 1 && a.at > week && a.at <= now()).length),
      originThread: origin?.thread ?? null, origin: origin ? originPlace(origin, first) : null,
    };
  }

  const classAt = (c: CharRec, at: number) => [...c.history].reverse().find((h) => h.at <= at)?.cls ?? c.history[0]!.cls;
  const classNow = (c: CharRec) => c.history.at(-1)!;
  const lastTurn = (c: CharRec) => (c.history.length > 1 ? c.history.at(-1)!.at : null);
  const turnOpens = (c: CharRec) => {
    const at = lastTurn(c);
    return at === null || at + span(settings.turnCooldown) <= now() ? null : at + span(settings.turnCooldown);
  };
  /** A board's entry on the index (`index_page`, `board_summary`): its name, its thread count and its latest thread. */
  function boardEntry(b: Board): BoardSummary {
    const mine = [...threads.values()].filter((t) => t.board === b.id && listed(t));
    const latestRec = [...mine].sort((x, y) => lastAtOf(y) - lastAtOf(x) || y.id.localeCompare(x.id))[0];
    const latest = latestRec === undefined ? undefined : summary(latestRec);
    return { ...boardNow(b), threadCount: mine.length, lastAt: latest?.lastAt ?? null, lastCharacter: latest?.lastCharacter ?? null, lastThread: latest?.id ?? null, lastTitle: latest?.title ?? null };
  }
  const takesEffectAt = () => (nextSettlement === null ? null : iso(nextSettlement));

  /** What the hearts took off an infraction and the bans they lifted (`warn_reliefs`, `ban_lifts`, 0361): rows of their own beside the Acts, each counting only while its play is not ended (`card_ended`). */
  const warnReliefs: { readonly play: Id; readonly infraction: Id; readonly points: number }[] = [];
  const banLifts: { readonly play: Id; readonly ban: Id }[] = [];
  /** The points an appeal's ruling took off an infraction (`infraction_relief`): the negative `points_delta` of the ruling on an appeal of it. */
  const appealRelief = (inf: Id): number => {
    const ruling = [...acts.values()].find((r) => r.kind === 'appeal_ruling' && acts.get(r.target ?? '')?.kind === 'appeal' && acts.get(r.target ?? '')?.target === inf);
    return Math.max(0, -Number(ruling?.payload.points_delta ?? 0));
  };
  /** The points the hearts took off an infraction, those whose play is still on (`card_relief`). */
  const cardRelief = (inf: Id): number => warnReliefs.reduce((n, r) => (r.infraction === inf && !over(r.play) ? n + r.points : n), 0);
  /** The points an infraction still counts: what it was, less an appeal's and the hearts' relief, never below nothing. */
  const pointsLeft = (a: ActRec): number => Math.max(0, (a.payload.points as number) - appealRelief(a.id) - cardRelief(a.id));
  /** `ban_from_bar` (0507): a ban from a full warn bar names the infraction that filled it; one a play laid does not, is no step on the bar and empties nothing. */
  const banFromBar = (ban: ActRec): boolean => ban.payload.infraction_act !== undefined;
  /** The id of the post a punishment is about: an infraction's own, a ban's infraction's, or for a play's ban the post the play was played from (`spin_answer_place`, `my_appeals`, `moves_log`, 0508). */
  const punishedPost = (p: ActRec | undefined): unknown => p?.kind !== 'ban' ? p?.payload.about_act
    : banFromBar(p) ? acts.get(String(p.payload.infraction_act))?.payload.about_act : acts.get(String(p.payload.play_act))?.target;
  /** A character's infractions that count toward its bar: not dropped off, and after its last ban from the bar (which empties it), oldest first by time then by order (the relief walk's order). */
  const liveInfractions = (id: Id): ActRec[] => {
    const bans = [...acts.values()].filter((a) => a.kind === 'ban' && banFromBar(a) && a.payload.character === id).map((a) => a.at);
    const last = bans.length === 0 ? -Infinity : Math.max(...bans);
    return [...acts.values()].filter((a) => a.kind === 'infraction' && a.payload.character === id && Date.parse(a.payload.expires_at as string) > now() && a.at > last)
      .sort((x, y) => x.at - y.at || x.order - y.order);
  };
  /** The fall plays an infraction names as its `fall_play`: spent (`acts_fall_spent`, 0361). */
  const spentPlays = (): Set<Id> => new Set([...acts.values()].flatMap((a) => (a.kind === 'infraction' && typeof a.payload.fall_play === 'string' ? [a.payload.fall_play] : [])));
  /** The points of a character's infractions that have not dropped off or been taken off (`warn_points`, 0361). */
  const warnOf = (id: Id): number => liveInfractions(id).reduce((n, a) => n + pointsLeft(a), 0);
  /** When a ban ends by its own Act or its appeal's ruling, before any heart lifts it (`ban_ends` without `ban_lifts`, 0109). */
  const banEndWithoutLift = (a: ActRec): number => {
    const ruling = [...acts.values()].find((r) => r.kind === 'appeal_ruling' && typeof r.payload.until === 'string' && acts.get(r.target ?? '')?.target === a.id);
    return Date.parse((ruling?.payload.until ?? a.payload.until) as string);
  };
  /** When a ban ends now (`ban_ends`, 0361): the least of its end and the earliest lift of it whose play is still on. */
  const banEnd = (a: ActRec): number => {
    const lifted = banLifts.filter((l) => l.ban === a.id && !over(l.play)).map((l) => acts.get(l.play)!.at);
    return Math.min(banEndWithoutLift(a), ...lifted);
  };
  /** The latest end of a character's running bans that `counts` takes, or null: a ban's end, an appeal's ruling on it read in its place, a heart's lift read in place of both. */
  const latestBanEnd = (id: Id, counts: (ban: ActRec) => boolean): number | null => {
    let latest: number | null = null;
    for (const a of acts.values()) {
      if (a.kind !== 'ban' || a.payload.character !== id || !counts(a)) continue;
      const until = banEnd(a);
      if (until > now() && (latest === null || until > latest)) latest = until;
    }
    return latest;
  };
  /** When a character's latest running ban ends, or null (banned_until, 0109). */
  const bannedUntilOf = (id: Id): number | null => latestBanEnd(id, () => true);
  /** When a character's running ban from a full warn bar ends, or null (bar_full_until, 0850). */
  const barFullUntilOf = (id: Id): number | null => latestBanEnd(id, banFromBar);
  /** `not_banned` (0104): the refusal a banned character meets, whichever kind of ban it is, in the SQL's words, the time rounded up to the minute. */
  const notBanned = (who: Id): Refusal | null => {
    const until = bannedUntilOf(who);
    return until === null ? null : refuse(`this character is banned until ${refusalTime(iso(Math.ceil(until / 60_000) * 60_000))}; the ban ends by itself then, and it holds only this character, not your other characters`);
  };
  /** When a lockout spring ends (`lockout_ends`, 0402): the least of its `until` and the time of a `card_end` on it. */
  const lockoutEnds = (spring: ActRec): number => {
    const ends = [...acts.values()].filter((x) => x.kind === 'card_end' && x.target === spring.id).map((x) => x.at);
    return Math.min(Date.parse(String(spring.payload.until)), ...ends);
  };
  /** The live lockout springs that lock a character, with when each ends (`locked_out_until`): a `lockedOut` spring, public as the Move that sprang it is. */
  const lockoutsOf = (who: Id): { spring: ActRec; thread: Id; until: number }[] => [...acts.values()]
    .filter((a) => a.kind === 'spring' && a.payload.did === 'lockedOut' && a.payload.locks === who && a.thread !== null)
    .map((a) => ({ spring: a, thread: a.thread!, until: lockoutEnds(a) })).filter((l) => l.until > now());
  /** The latest end of a character's lockouts in a thread, or null (`locked_out_until`). */
  const lockedOutUntil = (who: Id, thread: Id): number | null => {
    const mine = lockoutsOf(who).filter((l) => l.thread === thread).map((l) => l.until);
    return mine.length === 0 ? null : Math.max(...mine);
  };
  /** `not_locked_out` (0402): the refusal a locked-out character meets in its thread, in the SQL's words, the time rounded up to the minute as `not_banned` says it. */
  const lockedOutRefusal = (who: Id, thread: Id): Refusal | null => {
    const until = lockedOutUntil(who, thread);
    return until === null ? null : refuse(`${characters.get(who)?.name ?? 'this character'} is locked out of this thread until ${refusalTime(iso(Math.ceil(until / 60_000) * 60_000))}; the lockout ends by itself then, and it holds only this character, not your other characters`);
  };
  function publicCharacter(c: CharRec): Character {
    return (options.face ?? ((x: Character) => x))({
      id: c.id, name: c.name, title: c.title, signature: c.signature, avatarSquare: c.square, avatarPortrait: c.portrait, squareFrame: c.squareFrame,
      portraitFrame: c.portraitFrame, portraitTallness: c.portraitTallness, outfit: c.outfit.map((o) => ({ ...o })), trophies: shelf(c.id), pipStyle: c.pipStyle, pronouns: c.pronouns,
      joined: `${iso(c.debutedAt!).slice(0, 7)}-01`,
      ...(warnOf(c.id) > 0 ? { warnPoints: warnOf(c.id) } : {}),
      ...(bannedUntilOf(c.id) !== null ? { bannedUntil: iso(bannedUntilOf(c.id)!) } : {}),
      ...(barFullUntilOf(c.id) !== null ? { barFullUntil: iso(barFullUntilOf(c.id)!) } : {}),
      ...(c.staff ? { staff: c.staff.key, office: c.staff.office } : {}),
      group: groupOf(c),
    });
  }
  /** `last_active` (1025): the newest post, spin or card Act the board shows as its, but not a card a trap laid. */
  function lastActiveOf(who: Id): string | null {
    let newest: number | null = null;
    for (const a of acts.values()) {
      const counted = a.kind === 'post' || a.kind === 'spin' || (a.kind === 'card' && a.payload.spring === undefined);
      if (counted && shownAuthor(a) === who && (newest === null || a.at > newest)) newest = a.at;
    }
    return newest === null ? null : iso(newest);
  }
  /** The group a character is in: the highest rung it holds (a conferred group is the moves' business, not this fake's), from the posts as the projection shows them, as the count a player reads is (group_now, 0357). */
  function groupOf(c: CharRec): string {
    /* The stand-in a veil shows is no scored character and holds no rung, and is no Mod Bot either: no group (group_now answers it null, 0357), so no screen draws a bar or a staff badge for it. */
    if (c.staff?.office === 'anonymous') return '';
    const posts = [...acts.values()].filter((a) => a.kind === 'post' && shownAuthor(a) === c.id).length;
    return earnedGroup(instance.groups.ladder, { posts, seasons: 0, staff: c.staff !== undefined && c.staff !== null });
  }

  /* ---------------------------------------------------------------------- moves ---- */
  /** The moves in force, newest first: a landed `move` Act with no end. */
  const inForce = () => [...acts.values()].filter((a) => a.kind === 'move' && !moveEnds.has(a.id)).sort((a, b) => b.at - a.at || b.order - a.order);
  /** The boards a character is barred from posting on now (bars_now, less a move past its expiry that the tick has not ended). */
  /** When a move ends by itself (`move_expires_at`): the latest appeal ruling's `until`, else the move's own expiry; null for a move with no end of its own. */
  const moveEndsAt = (a: ActRec): string | null => {
    const ruled = [...acts.values()].filter((r) => r.kind === 'appeal_ruling' && typeof r.payload['until'] === 'string' && acts.get(r.target ?? '')?.target === a.id).sort((x, y) => y.at - x.at)[0];
    return typeof ruled?.payload['until'] === 'string' ? ruled.payload['until'] : typeof a.payload['expires_at'] === 'string' ? a.payload['expires_at'] : null;
  };
  const barsOf = (character: Id): Bar[] => inForce().filter((a) => {
    const params = (a.payload['params'] ?? {}) as Record<string, unknown>;
    const end = moveEndsAt(a);
    return a.payload['kind'] === 'conferGroup' && params['character'] === character && typeof params['board'] === 'string' && (end === null || Date.parse(end) > now());
  }).map((a): Bar => {
    const params = a.payload['params'] as Record<string, unknown>;
    return { board: String(params['board']), move: a.id, group: String(params['group']), expiresAt: moveEndsAt(a) };
  });
  const apologyEveryMs = (): number => 3_600_000 * (settings.apology.apologyEveryHours);
  /** A board as it is called now: its latest rename in force, else its own row (boards_now). */
  function boardNow(b: Board): Board {
    const m = inForce().find((a) => a.payload['kind'] === 'renameBoard' && (a.payload['params'] as Record<string, unknown>)['board'] === b.id);
    /* The latest describe naming the open rename (or, with none open, naming no move), else the rename's own words, else the board's. */
    const said = describes.filter((d) => d.board === b.id && d.moveAct === (m?.id ?? null)).at(-1)?.text;
    if (!m) return said === undefined ? b : { ...b, description: said };
    const p = m.payload['params'] as Record<string, unknown>;
    return { ...b, name: String(p['name']), description: said ?? String(p['description'] ?? b.description), moveAct: m.id };
  }

  /** A seeded rename's params and demand as a move Act carries them: boards by id. */
  const moveParams = (m: SeedMove) => ({
    board: boards.find((b) => b.slug === m.board)?.id ?? m.board, name: m.name, premise: m.premise ?? `The subject of ${m.name}`, description: m.description ?? `About ${m.name}`,
  });
  /** A lasting move's params as its Act carries them: a board named by slug becomes its id. */
  const lastingParams = (p: Readonly<Record<string, unknown>>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(p).map(([k, v]) => [k, (k === 'board' || k === 'into' || k === 'fallback') && typeof v === 'string' ? boards.find((b) => b.slug === v)?.id ?? v : v]));
  const moveDemand = (m: SeedMove): Demand | null => {
    if (!m.demand) return null;
    const named = m.demand.params['board'];
    return { kind: m.demand.kind, params: { ...m.demand.params, ...(typeof named === 'string' ? { board: boards.find((b) => b.slug === named)?.id ?? named } : {}) } };
  };
  /** The words a thread title's tokens take (`move_thread_title`, 0437): a board's, a character's, a group's, a trophy's and a machine slot's card or pack's name for the id or key a move's params hold; any other param as it stands. */
  const titleToken = (token: string, params: Readonly<Record<string, unknown>>): string => {
    const named = (v: unknown): string => (typeof v === 'string' ? v : '');
    switch (token) {
      case 'board': return boards.find((x) => x.id === named(params['board']) || x.slug === named(params['board']))?.name ?? '';
      case 'characterName': return characters.get(named(params['character']))?.name ?? '';
      case 'groupName': return instance.groups.conferred.find((g) => g.key === named(params['group']))?.name ?? named(params['group']);
      case 'trophyName': return instance.trophies.kinds.find((k) => k.key === named(params['trophy']))?.name ?? named(params['trophy']);
      case 'slotName': {
        const item = slotRecs.find((r) => r.id === named(params['slot']))?.item;
        if (!item) return 'a slot';
        if ('card' in item) return instance.cards.find((c) => c.key === item.card)?.name ?? item.card;
        return instance.packs.find((p) => p.key === item.pack)?.name ?? item.pack;
      }
      default: return named(params[token]);
    }
  };
  const MACHINE_KINDS: readonly string[] = ['pullSlot', 'repriceSlot', 'flashSale'];
  /** The stamp a reprice's and a flash sale's Act takes as it lands (write_staff_act, 0523): the admins' own price of its slot and the one the move set. A slot that is not there, or a percent that is no number, stamps nothing. */
  const slotStamp = (kind: string, params: Readonly<Record<string, unknown>>): { slotPrice?: { was: number; price: number } } => {
    const rec = slotRecs.find((r) => r.id === params['slot']);
    const percent = params['percent'];
    if (!rec || (kind !== 'flashSale' && (kind !== 'repriceSlot' || typeof percent !== 'number'))) return {};
    const was = adminPrice(rec);
    return { slotPrice: { was, price: kind === 'flashSale' ? was : Math.min(2147483647, Math.max(1, Math.round(was * (percent as number) / 100))) } };
  };
  /** A staff thread for a landed move: titled by the instance's `threadTitles` for its kind (a kind with none, by its plain words), the move written at seq 1; a bundle's later parts land in the first part's thread (0437). */
  const bundleThreads = new Map<string, Id>();
  function moveThread(kind: string, params: Readonly<Record<string, unknown>>, at: number, bundle?: string): Id {
    const held = bundle === undefined ? undefined : bundleThreads.get(bundle);
    if (held !== undefined) return held;
    const board = boards.find((b) => b.isSystem);
    if (!board) throw new Error('the instance has no System board');
    const template = instance.system.threadTitles[kind];
    const plain = kind.replace(/([A-Z])/gu, ' $1').toLowerCase();
    const title = template === undefined ? plain.charAt(0).toUpperCase() + plain.slice(1) : template.replace(/\{(\w+)\}/gu, (_, token: string) => titleToken(token, params));
    const made = openThread(board.id, title, null, at).id;
    if (bundle !== undefined) bundleThreads.set(bundle, made);
    return made;
  }
  const staffId = (key: string): Id => {
    const c = [...characters.values()].find((x) => x.staff?.key === key);
    if (!c) throw new Error(`no staff member ${key}`);
    return c.id;
  };

  /**
   * `move_progress`, as demand_progress counts it: characters, posts and tallies after the landing, never a staff character's, never players.
   * The server stores the tick's count and says when it was counted; the fake counts as it is asked and says it counted just now, unless
   * the seed said the move was never counted (`uncounted`).
   */
  function progressOf(move: ActRec): { done?: number; of?: number; met?: boolean; checkedAt: string | null } {
    if (uncounted.has(move.id)) return { checkedAt: null };
    return { ...countOf(move), checkedAt: iso(now()) };
  }
  function countOf(move: ActRec): { done: number; of: number; met: boolean } {
    const demand = toDemand(move.payload['demand']);
    if (!demand) return { done: 0, of: 0, met: false };
    const p = demand.params;
    /* By the character a post is shown under, as demand_progress reads acts_public: a post under a live author veil is the stand-in's, which holds the anonymous staff office, so it drops out of the count while the veil is up (0359). */
    const after = [...acts.values()].filter((a) => {
      const shown = a.kind === 'post' && a.at > move.at ? shownAuthor(a, false) : null;
      return shown !== null && shown !== standInRec?.id && !characters.get(shown)?.staff;
    });
    const onBoard = (a: ActRec) => threads.get(a.thread)?.board === p['board'];
    const count = (n: number) => Math.max(1, Math.trunc(Number(n)));
    switch (demand.kind) {
      case 'postsOnBoard': { const of = count(p['count'] as number); const have = after.filter(onBoard).length; return { done: Math.min(have, of), of, met: have >= of }; }
      case 'distinctCharactersOnBoard': { const of = count(p['count'] as number); const have = new Set(after.filter(onBoard).map((a) => a.character)).size; return { done: Math.min(have, of), of, met: have >= of }; }
      case 'quadrantOnBoard': {
        const of = count(p['count'] as number);
        const have = after.filter(onBoard).filter((a) => liveVeils(a.id, 'totals').length === 0).reduce((sum, a) => sum + Object.entries(tallyOf(a.id)).reduce((n, [kind, c]) => n + (instance.reactions.find((r) => r.key === kind)?.quadrant === p['quadrant'] ? c : 0), 0), 0);
        return { done: Math.min(have, of), of, met: have >= of };
      }
      case 'characterPostsInThread': { const have = after.some((a) => a.thread === p['thread'] && a.character === p['character']) ? 1 : 0; return { done: have, of: 1, met: have === 1 }; }
      /* The fake does not count quotes: a crossQuote reads as not begun. */
      default: return { done: 0, of: 2, met: false };
    }
  }

  const demandOf = (id: Id): Demand | null => toDemand(acts.get(id)?.payload['demand']);

  /**
   * The payload of a `move_end` the fake writes, as end_move writes it (0493): `{why, by}`, and `progress` (`{done, of, met, checkedAt}`) as the move's
   * progress stood just before, where the move has a demand and it was counted (a non-null `checkedAt`); no `progress` key otherwise. The demand check mirrors
   * open_moves: a stored count exists only for a move with a demand.
   */
  function endPayload(move: ActRec, why: string, by: string): Record<string, unknown> {
    const p = progressOf(move);
    const counted = toDemand(move.payload['demand']) !== null && p.checkedAt !== null;
    return { why, by, ...(counted ? { progress: { done: p.done, of: p.of, met: p.met, checkedAt: p.checkedAt } } : {}) };
  }
  const isObject = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === 'object' && v !== null && !Array.isArray(v);
  /** The latest `move_end` and `move_keep` of each move, in one pass over the Acts: the later `at`, then the later `order`. */
  function latestEndsAndKeeps(): { ends: Map<Id, ActRec>; keeps: Map<Id, ActRec> } {
    const ends = new Map<Id, ActRec>();
    const keeps = new Map<Id, ActRec>();
    for (const a of acts.values()) {
      if ((a.kind !== 'move_end' && a.kind !== 'move_keep') || a.target === null) continue;
      const into = a.kind === 'move_end' ? ends : keeps;
      const was = into.get(a.target);
      if (was === undefined || a.at > was.at || (a.at === was.at && a.order > was.order)) into.set(a.target, a);
    }
    return { ends, keeps };
  }
  /** `moves_now` (0493): what each distinct id that is a `move` Act is now; the same for every caller. */
  function movesNowOf(ids: readonly Id[]): MoveNow[] {
    const { ends, keeps } = latestEndsAndKeeps();
    return [...new Set(ids)].flatMap((id): MoveNow[] => {
      const a = acts.get(id);
      if (!a || a.kind !== 'move') return [];
      const demand = toDemand(a.payload['demand']);
      const e = ends.get(id);
      const k = keeps.get(id);
      const ep = e && isObject(e.payload['progress']) ? toProgress(e.payload['progress']) : null;
      return [{
        act: id, seq: a.seq ?? 0, thread: a.thread, character: a.character, office: a.payload['office'] === 'boss' || a.payload['office'] === 'mod' ? a.payload['office'] : null,
        kind: typeof a.payload['kind'] === 'string' ? a.payload['kind'] : '', params: isObject(a.payload['params']) ? a.payload['params'] : {}, demand, landedAt: iso(a.at), expiresAt: moveEndsAt(a),
        progress: e === undefined && demand !== null ? toProgress(progressOf(a)) : null,
        end: e ? { act: e.id, why: e.payload['why'] as MoveEnd['why'], by: String(e.payload['by'] ?? ''), at: iso(e.at), progress: ep } : null,
        keep: k && k.character !== null ? { act: k.id, character: k.character, at: iso(k.at) } : null,
      }];
    });
  }

  const tallyOf = (act: Id): Tally => {
    const counts: Record<string, number> = {};
    for (const r of reactions) if (r.act === act) counts[r.kind] = (counts[r.kind] ?? 0) + 1;
    return counts;
  };

  /* -------------------------------------------------------------------- updates ---- */
  /** The developer persona's staff character, made when it is first needed: the instance's persona, else the engine's plain one (seed_instance, 0062). */
  function developer(): CharRec {
    if (developerId !== null) return characters.get(developerId)!;
    const persona = options.instance.developer ?? DEFAULT_DEVELOPER;
    const at = now();
    const c: CharRec = {
      id: uuid(), owner: '', name: persona.name, createdAt: at, debutedAt: at, retiredAt: null, history: [{ cls: '', at }], pending: null, presenceHidden: false,
      title: persona.tagline.slice(0, 40), signature: '', pipStyle: options.instance.pipStyles[0]?.key ?? 'default',
      pronouns: persona.pronouns ?? settings.pronouns,
      square: null, portrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], shown: [], staff: { key: 'developer', office: 'developer' },
    };
    characters.set(c.id, c);
    developerId = c.id;
    return c;
  }
  /** The updates thread on The System's board, which no list of that board holds. */
  function updatesThread(): ThreadRec {
    if (updatesThreadId !== null) return threads.get(updatesThreadId)!;
    const board = boards.find((b) => b.isSystem);
    if (!board) throw new Error('the instance has no System board');
    updatesThreadId = openThread(board.id, 'Updates', null).id;
    return threads.get(updatesThreadId)!;
  }
  /* A board's list leaves out the updates thread and an old season's reveal thread (thread_list, 0063, 0099); the Roster Report thread is listed. thread() opens any of them by id (thread_open). */
  const seasonThreads = (): Set<Id> => new Set(seasons.map((s) => (s.revealAct === null ? null : acts.get(s.revealAct)?.thread ?? null)).filter((x): x is Id => x !== null));
  const listed = (t: ThreadRec) => t.id !== updatesThreadId && !seasonThreads().has(t.id);
  /** `within` (0005): text that is something and no longer than the setting, in the server's words. */
  const within = (field: string, value: string, most: number): string | null =>
    /^[\s\u200b-\u200d\u2060]*$/u.test(value) ? `${field} is empty` : [...value].length > most ? `${field} is longer than ${most} characters` : null;
  const contactEdge = new RegExp(`^[${CONTACT_WS}]+|[${CONTACT_WS}]+$`, 'gu');
  const contactSpaced = new RegExp(`[${CONTACT_WS}]`, 'u');
  /** How players reach the admins (the setting `adminContact`); none until an admin sets it. */
  let contact: readonly ContactLink[] = [];
  /**
   * set_admin_contact (0081) past its admin check, as the SQL repairs and refuses: whitespace trimmed, an empty row and keys that are no part of a link dropped, a bare email
   * (`name@host.tld`, with no scheme, slash, query or space) made `mailto:`; refused, in the SQL's words, naming the row (counted as typed, an empty row too): a label or
   * address with no partner, a label over 40 characters, an address over 300 or with a space or control character, an address that is neither `https://host` nor
   * `mailto:name@host`, and a sixth link. An input that looks like an email but carries a scheme (`javascript:a@b`) is no bare email and is refused as an address.
   */
  function writeContact(links: unknown): Answer<readonly ContactLink[]> {
    const rows = links == null ? [] : links;
    if (!Array.isArray(rows)) return refuse(`the contact is a list of { label, href }, not a ${typeof rows}`);
    const fixed: ContactLink[] = [];
    for (const [i, row] of rows.entries()) {
      const n = i + 1;
      if (row === null || typeof row !== 'object' || Array.isArray(row)) return refuse(`row ${n} is { label, href }, not a ${row === null ? 'null' : Array.isArray(row) ? 'array' : typeof row}`);
      const e = row as Record<string, unknown>;
      if (e['label'] != null && typeof e['label'] !== 'string') return refuse(`row ${n} has a label that is text`);
      if (e['href'] != null && typeof e['href'] !== 'string') return refuse(`row ${n} has an address that is text`);
      const label = String(e['label'] ?? '').replace(contactEdge, '');
      let href = String(e['href'] ?? '').replace(contactEdge, '');
      if (label === '' && href === '') continue;
      if (href === '') return refuse(`row ${n} has a label and no address; give it an address, or leave the row out`);
      if (label === '') return refuse(`row ${n} has an address and no label; give it a label, or leave the row out`);
      if (label.replace(/[\u200b-\u200d\u2060\ufeff]/gu, '') === '') return refuse(`row ${n} has a label with something visible in it, not only zero-width characters`);
      if ([...label].length > CONTACT_LABEL_MAX) return refuse(`row ${n} has a label of at most ${CONTACT_LABEL_MAX} characters`);
      if ([...href].length > CONTACT_HREF_MAX) return refuse(`row ${n} has an address of at most ${CONTACT_HREF_MAX} characters`);
      if (contactSpaced.test(href)) return refuse(`row ${n} has an address with no spaces or control characters in it`);
      if (/^[^@:/?#]+@[^@:/?#]+\.[^@:/?#]+$/.test(href)) href = `mailto:${href}`;
      if (!(/^https:\/\/[^/?#@]+([/?#]|$)/i.test(href) || /^mailto:[^@:/?#]+@[^@:/?#]+$/i.test(href))) return refuse(`row ${n} has an address that is https: or mailto: (a bare email is made mailto:)`);
      if (fixed.length >= CONTACT_MOST) return refuse(`the contact holds at most ${CONTACT_MOST} links, and row ${n} is one too many`);
      fixed.push({ label, href });
    }
    contact = fixed;
    return ok(fixed);
  }
  /** One update, with the persona that wrote it (the `updates` read). */
  function updateOf(a: ActRec): Update {
    const c = characters.get(a.character!)!;
    return {
      act: a.id, thread: a.thread, character: c.id, name: c.name, tagline: c.title, pronouns: c.pronouns, avatar: (options.instance.developer ?? DEFAULT_DEVELOPER).avatar ?? null,
      title: String(a.payload['title']), body: String(a.payload['body']), changes: a.payload['changes'] as UpdateChange[], at: iso(a.at), seq: a.seq!,
    };
  }
  /* ------------------------------------------------------------------ season news ---- */
  /** The Roster Report entries that named Turns taking effect (`news_landed` kind `roster`, 0440), as the seed wrote them. */
  const rosterNews: { readonly post: Id; readonly turns: readonly Omit<TallyName, 'face'>[]; readonly count: number; readonly at: number }[] = [];
  /** The Boss changes the fake's seeds hold (`season_handovers`, 0051): who left, who arrived, and when. */
  const handovers: { readonly id: number; readonly cause: 'rollover' | 'departure'; readonly outgoing: string | null; readonly boss: string; readonly at: number; readonly how: string; readonly bossWas: string | null; readonly outgoingOffice: string | null; readonly note: string | null; readonly facts: HandoffFacts; readonly thread: Id }[] = [];
  /** The handovers whose to-do an admin dismissed (`handover_dismissals`), by the handover's id. */
  const dismissedTodos = new Set<number>();
  /** The season a handover belongs to: a roll-over opens the one after the roll-overs before it, a departure happens in the one open then (the first season is the seed's). */
  const seasonOfHandover = (i: number): number => 1 + handovers.slice(0, i + 1).filter((x) => x.cause === 'rollover').length;
  /* The conduct screen's world (0340-0342): open reports, decisions, the re-review list, mail that failed and mail waiting for an address. */
  interface ReportRec { readonly id: number; readonly version: Id; readonly section: string; readonly note: string | null; readonly at: number; readonly reporter?: Id }
  interface DecisionRec { readonly id: number; readonly report: number | null; readonly version: Id | null; readonly account: Id | null; readonly outcome: string; readonly until: number | null; readonly note: string; readonly at: number }
  /** The most reports to admins an account holds open (`Settings.conduct.openReportsMost`): the fake's own, three. */
  const CONDUCT_OPEN_MOST = 3;
  /** The pages the reports screen reads (admin_reports, admin_failed_mail): 50 reports and edits, 200 failed mails, each with a flag for more. */
  const REPORTS_PAGE = 50;
  const FAILED_PAGE = 200;
  /** `job_status`'s rows and pg_cron's last run of each, which a story or test sets (`Seed.job`, `Seed.jobRun`). */
  const jobDefaults: Readonly<Record<string, string>> = {
    'kayfabb-chatter': '*/15 * * * *', 'kayfabb-requests': '37 4 * * *', 'kayfabb-log-check': '13 9 * * *', 'kayfabb-meet': '0 11 * * *', 'kayfabb-outbox': '* * * * *', 'kayfabb-pictures': '* * * * *', 'kayfabb-settle': '0 10 * * *', 'kayfabb-staff': '*/5 * * * *', 'kayfabb-summons': '* * * * *', 'kayfabb-trade-expiry': '*/5 * * * *', 'kayfabb-view-counts': '41 * * * *', 'kayfabb-warm-reads': '* * * * *',
  };
  const jobOverrides = new Map<string, Partial<JobRow>>();
  const jobGone = new Set<string>();
  const jobRuns = new Map<string, { status: string; message: string | null; at: number } | null>();
  const jobFinds = new Map<string, JobFind>();
  const jobBehinds = new Map<string, JobBehind>();
  const jobFirstSeen = iso(now());
  /** A job's row as `job_status()` reads it: the healthy default under what a test set. */
  const jobRow = (job: string): JobRow => {
    const o = jobOverrides.get(job) ?? {};
    const schedule = 'schedule' in o ? o.schedule! : jobDefaults[job] ?? '* * * * *';
    let due: string | null = null;
    /* Dated by the clock the api answers with, read at call time: the page's own where onPageClock (web/src/data/fixtures/page-clock.ts)
       has replaced the api's `now`, since the screens judge these rows by that clock; a healthy job must read healthy on it. */
    const at = (api as KayfaApi).now();
    if (schedule !== null) { try { due = lastDue(schedule, new Date(at))?.toISOString() ?? null; } catch { due = null; } }
    return { job, schedule, active: o.active ?? true, firstSeen: 'firstSeen' in o ? o.firstSeen! : jobFirstSeen, lastOkAt: 'lastOkAt' in o ? o.lastOkAt! : due, grace: o.grace ?? null };
  };
  const jobRowsNow = (): JobRow[] => JOBS.filter((j) => !jobGone.has(j.name)).map((j) => jobRow(j.name));
  const jobVault = { functionsUrl: true, jobsKey: true };
  const conductReports: ReportRec[] = [];
  const conductDecisions: DecisionRec[] = [];
  const conductReviews: { decision: number; post: Id; version: Id; words: string; at: number }[] = [];
  const conductFailed: (FailedMail & { readonly atMs: number })[] = [];
  let conductWaiting = 0;
  let conductNextId = 1;
  let conductAddress = true;
  const authorOf = (version: Id): Id | null => {
    const a = acts.get(version);
    /* The account that wrote it (conduct_author), whoever holds the character now. */
    return a?.character == null ? null : ownerAt(a.character, a.at, a.order) || null;
  };
  const postOf = (version: Id): Id => { const a = acts.get(version); return a?.kind === 'edit' && a.target !== null ? a.target : version; };
  const recordDecision = (d: Omit<DecisionRec, 'id' | 'at'>): number => {
    const id = conductNextId++;
    conductDecisions.push({ ...d, id, at: now() });
    return id;
  };

  /** The to-dos the admin queue holds: each change of Boss with no update after it and no dismissal, newest first (admin_queue's `todos`). */
  function handoverTodos(): HandoverTodo[] {
    const latest = updateActs()[0]?.at ?? -Infinity;
    return handovers.flatMap((h, i): HandoverTodo[] => {
      const season = seasonOfHandover(i);
      if (h.outgoing === h.boss || latest > h.at || dismissedTodos.has(h.id)) return [];
      return [{
        handover: h.id, cause: h.cause, season, boss: h.boss, bossName: staffByKey(h.boss)?.name ?? h.boss, bossPronouns: staffByKey(h.boss)?.pronouns ?? settings.pronouns, bossWas: h.bossWas, outgoing: h.outgoing, outgoingName: h.outgoing === null ? null : staffByKey(h.outgoing)?.name ?? h.outgoing,
        outgoingPronouns: (h.outgoing === null ? undefined : staffByKey(h.outgoing)?.pronouns) ?? settings.pronouns,
        outgoingOffice: h.outgoing === null ? null : h.outgoingOffice, how: h.how, landedAt: iso(h.at), note: h.note, facts: h.facts,
      }];
    }).reverse();
  }
  const staffByKey = (key: string) => [...characters.values()].find((c) => c.staff?.key === key);
  /** The first post of a staff member in the handover's own thread: what the Boss said as it came or went (a later remark elsewhere is not it). */
  function bossPost(key: string, thread: Id): ActRec | undefined {
    const who = staffByKey(key);
    if (!who) return undefined;
    return [...acts.values()].filter((a) => a.kind === 'post' && a.character === who.id && a.thread === thread).sort((x, y) => (x.seq ?? 0) - (y.seq ?? 0))[0];
  }
  const names = (v: unknown): TallyName[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []).map((e) => ({
    character: String(e['character']), name: String(e['name']), class: typeof e['class'] === 'string' ? e['class'] : null, was: typeof e['was'] === 'string' ? e['was'] : null,
    face: faceOf(String(e['character'])) }));
  /** record_page's and profile_page's `titles`: the title now of each thread an opening post among these Acts started. */
  const titlesOf = (listed: readonly Act[]): Record<Id, string> => Object.fromEntries(listed.flatMap((a) => (a.kind === 'post' && a.seq === 1 ? [[a.thread, threads.get(a.thread)!.title]] : [])));
  /** A character's past seasons (profile_page, record_page, 0099): its row in each season's results, by when they landed and then number, newest first, at most 50. */
  const seasonsOf = (id: Id): SeasonRecordRow[] => [...results.entries()].sort(([x, a], [y, b]) => b.at - a.at || y - x).flatMap(([season, r]) => {
    const row = r.rows.find((x) => x.character === id);
    return row ? [{ season, place: row.place, standing: row.standing, at: iso(r.at) }] : [];
  }).slice(0, 50);
  /**
   * The final table's order (`season_results_by_standing`, 0206): standing, highest first, then name, then character. Places are dense by standing, so the
   * placed come first by place and the unplaced (a standing of 0 or below, #492) follow them by standing.
   */
  const resultOrder = (rows: readonly StoredResultRow[]): StoredResultRow[] =>
    [...rows].sort((x, y) => y.standing - x.standing || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0) || (x.character < y.character ? -1 : x.character > y.character ? 1 : 0));
  /** `season_news` (0063, 0099, 0100) over what the fake holds: a results item from each season's rows, each landing of announce Acts and each old tally with names, the Boss's arrival and farewell. */
  function newsItems(): SeasonNewsItem[] {
    const out: SeasonNewsItem[] = [];
    const base = { act: null, thread: null, seq: null, name: null, quote: null, count: null, top: [], debuts: [], turns: [] } as const;
    /* The podium is the first three placed rows (season_news, 0206): an unplaced mask is on no podium (#492). */
    for (const [season, r] of results) {
      const top = resultOrder(r.rows).flatMap((x): SeasonResult[] => (x.place === null ? [] : [{ ...x, place: x.place, face: faceOf(x.character) }])).slice(0, 3);
      out.push({ ...base, kind: 'results', at: iso(r.at), season, count: r.rows.length, top });
    }
    for (const a of acts.values()) {
      if (a.kind !== 'tally') continue;
      const debuts = names(a.payload['debuts']);
      const turns = names(a.payload['turns']);
      if (debuts.length + turns.length === 0) continue;
      out.push({ ...base, kind: 'tally', act: a.id, thread: a.thread, seq: a.seq, at: iso(a.at), season: Number(a.payload['season'] ?? 0), count: debuts.length + turns.length, debuts, turns });
    }
    /* A landing is the announce Acts of one thread at one instant (news_landed, 0100): its item names the first, counts them all and lists the first 20 names, debuts then Turns. */
    const landings = new Map<string, ActRec[]>();
    /* An announcement written ahead of its Turn makes no item (news_announce, 0440): the Turn is news when it takes effect, in the Roster Report's entry that names it. */
    for (const a of [...acts.values()].filter((x) => x.kind === 'announce' && x.payload['ahead'] !== true).sort((x, y) => (x.seq ?? 0) - (y.seq ?? 0) || x.order - y.order)) {
      const key = `${a.thread}|${a.at}`;
      landings.set(key, [...(landings.get(key) ?? []), a]);
    }
    for (const group of landings.values()) {
      const first = group[0]!;
      const entry = (a: ActRec): TallyName => ({ character: a.character!, name: characters.get(a.character!)?.name ?? '', class: typeof a.payload['class'] === 'string' ? a.payload['class'] : null, was: typeof a.payload['was'] === 'string' ? a.payload['was'] : null, face: faceOf(a.character) });
      const named = group.slice(0, 20);
      out.push({
        ...base, kind: 'tally', act: first.id, thread: first.thread, seq: first.seq, at: iso(first.at), season: seasons.find((x) => x.turnsThread === first.thread)?.number ?? 0, count: group.length,
        debuts: named.filter((a) => a.payload['what'] === 'debut').map(entry), turns: named.filter((a) => a.payload['what'] === 'turn').map(entry),
      });
    }
    for (const r of rosterNews) {
      const post = acts.get(r.post)!;
      out.push({ ...base, kind: 'roster', act: post.id, thread: post.thread, seq: post.seq, at: iso(r.at), season: [...seasons].filter((x) => Date.parse(x.startsAt) <= r.at).sort((x, y) => y.number - x.number)[0]?.number ?? 1, count: r.count, turns: r.turns.map((t) => ({ ...t, face: faceOf(t.character) })) });
    }
    for (const h of handovers) {
      if (h.boss === h.outgoing) continue;
      const number = [...seasons].filter((s) => Date.parse(s.startsAt) <= h.at).sort((x, y) => y.number - x.number)[0]?.number ?? 1;
      const arrived = bossPost(h.boss, h.thread);
      out.push({ ...base, kind: 'bossArrived', act: arrived?.id ?? null, thread: arrived?.thread ?? null, seq: arrived?.seq ?? null, at: iso(h.at), season: number, name: staffByKey(h.boss)?.name ?? h.boss, quote: arrived ? String(arrived.payload['body'] ?? '') : null });
      if (h.outgoing !== null) {
        const left = bossPost(h.outgoing, h.thread);
        out.push({ ...base, kind: 'bossLeft', act: left?.id ?? null, thread: left?.thread ?? null, seq: left?.seq ?? null, at: iso(h.at), season: h.cause === 'departure' ? number : number - 1, name: staffByKey(h.outgoing)?.name ?? h.outgoing, quote: left ? String(left.payload['body'] ?? '') : null });
      }
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || String(a.act ?? '').localeCompare(String(b.act ?? '')));
  }
  /** A page as `season_news` cuts it: the newest `most` older than `before`, with every item sharing the instant of the last. */
  function newsPage(before: string | null | undefined, most: number): SeasonNewsItem[] {
    const until = before == null ? Infinity : Date.parse(before);
    const older = newsItems().filter((n) => Date.parse(n.at) < until);
    const last = older[Math.min(most, older.length) - 1];
    return last === undefined ? [] : older.filter((n) => Date.parse(n.at) >= Date.parse(last.at));
  }
  const updateActs = () => [...acts.values()].filter((a) => a.kind === 'update').sort((a, b) => b.at - a.at || b.order - a.order);
  /**
   * post_update (0062) past its admin check, which `postUpdate` makes (a seed is the database's own hand): an update. The words are held as a post's are; the changes are repaired where they can be (the space
   * around words, a row with neither label nor text) and refused, naming the predicate and the change's number, where they cannot.
   */
  function writeUpdate(title: string, body: string, changes: readonly UpdateChange[], at: number | undefined): Answer<Update> {
    const bad = within('title', title, settings.titleMaxLength) ?? within('body', body, settings.postMaxLength);
    if (bad) return refuse(bad);
    const fixed: UpdateChange[] = [];
    for (const [i, c] of (changes ?? []).entries()) {
      const label = String(c?.label ?? '').replace(/^\s+|\s+$/g, '');
      const text = String(c?.text ?? '').replace(/^\s+|\s+$/g, '');
      if (label === '' && text === '') continue;
      if (text === '') return refuse(`change ${i + 1} has a label and no text; give it a text, or leave the row out`);
      fixed.push({ label, text });
    }
    if (fixed.length > 30) return refuse('an update lists at most 30 changes');
    for (const [i, c] of fixed.entries()) {
      if ([...c.label].length > 80) return refuse(`change ${i + 1} has a label of at most 80 characters`);
      if ([...c.text].length > 600) return refuse(`change ${i + 1} has a text of 1 to 600 characters`);
    }
    const written = write({ character: developer().id, kind: 'update', thread: updatesThread().id, payload: { title, body, changes: fixed }, at });
    return ok(updateOf(written));
  }

  /* -------------------------------------------------------------------- writing ---- */
  let order = 0;
  /** Whether the verdict is worked out as an Act is written: off only while the seed writes an Act that predates it. */
  let judging = true;
  /** The time a seeded player's Act is dated, while the seed runs it through the action (the clock otherwise). */
  let stamp: number | null = null;
  function write(a: { id?: Id; character: Id | null; kind: ActKind; thread: Id; target?: Id | null; payload: Record<string, unknown>; at?: number }): ActRec {
    const t = threads.get(a.thread)!;
    /* acts_forged_quotes (Task 3), before the insert: a client's `forged` is dropped, the verdict is written when there is one, and a post whose target is forged is written with no target (so no back springs and no quote alert is written). */
    let payload = a.payload;
    let target = a.target ?? null;
    if ((a.kind === 'post' || a.kind === 'spin' || a.kind === 'edit') && typeof payload['body'] === 'string') {
      const { forged: _client, ...rest } = payload;
      const verdict = forgedQuotes(payload['body'], a.at ?? stamp ?? now());
      payload = verdict.length > 0 ? { ...rest, forged: verdict } : rest;
      if (a.kind === 'post' && target !== null && verdict.includes(target)) target = null;
    }
    /* An edit is a version of its post and a card is a tag on its post: neither takes a place in the thread (0035_card_takes_no_seq.sql). */
    const placedAct = !UNPLACED.has(a.kind);
    const rec: ActRec = {
      id: a.id ?? uuid(), order: ++order, character: a.character, kind: a.kind, thread: a.thread, target, seq: placedAct ? t.nextSeq++ : null,
      at: a.at ?? stamp ?? now(), payload,
    };
    acts.set(rec.id, rec);
    if (rec.kind === 'post' || rec.kind === 'spin') noteHidden(rec);
    if (rec.seq !== null) {
      const list = placedIndex.get(rec.thread);
      if (list === undefined) placedIndex.set(rec.thread, [rec]); else list.push(rec);
      lastPlacedAt.set(rec.thread, Math.max(lastPlacedAt.get(rec.thread) ?? -Infinity, rec.at));
    }
    /* An open is the other way a box's play ends (open_gift): over for every reader of "in force", though it is no admin's end. */
    if ((rec.kind === 'card_end' || rec.kind === 'open_gift') && rec.target !== null) reversedPlays.add(rec.target);
    /* The landed card Acts that name a Gimmick they cut, by that play, in the order written (acts_cut_play): what cutBy reads. */
    if (rec.kind === 'card' && rec.payload.caught === undefined && rec.payload.cut !== undefined) {
      const named = String((rec.payload.cut as { play?: unknown }).play);
      cutters.set(named, [...(cutters.get(named) ?? []), rec.id]);
    }
    /* A play on a post's or on a character's (cast from a post, 0352) takes its moment; a thread's and a board's take none. */
    if ((rec.kind === 'card' || rec.kind === 'set' || rec.kind === 'spring') && rec.target !== null && (onPost(rec) || rec.payload.reach === 'character')) takeMoment(rec);
    if (rec.kind === 'spin' && typeof rec.payload.at === 'string') takeSpinMoment(rec);
    if (rec.kind === 'edit' && rec.target !== null) takeEditStates(rec);
    /* After the cuts above, as the server's picture is taken once the play's rows are written. */
    if (rec.kind === 'card' && rec.target !== null && typeof rec.payload.rewind_at === 'string' && onPost(rec)) takeRewindPicture(rec);
    queueWrites(rec);
    return rec;
  }
  function openThread(board: Id, title: string, origin: Id | null, at?: number): ThreadRec {
    const t: ThreadRec = { id: uuid(), board, title, origin, at: at ?? stamp ?? now(), nextSeq: 1 };
    threads.set(t.id, t);
    return t;
  }

  /* ---------------------------------------------------------------- the Pound ---- */
  /* Each character's stays, oldest first, and each move of one between players: who held it, and when and after which Act it left them. */
  const stays = new Map<Id, StayRec[]>();
  const moved = new Map<Id, { readonly was: Id; readonly at: number; readonly order: number }[]>();
  const poundThreads = new Map<number, Id>();
  const openStay = (character: Id): StayRec | undefined => ((s) => (s?.leave === null ? s : undefined))(stays.get(character)?.at(-1));
  const inPound = (character: Id): boolean => openStay(character) !== undefined;
  const openFile = (stay: StayRec | undefined): FileRec | undefined => ((f) => (f?.ruling === null ? f : undefined))(stay?.files.at(-1));
  /** Who held a character at a row's moment (my_stretches): an Act by its order, any other row by its time, one at the very instant of a move being the old player's. */
  const ownerAt = (character: Id, at: number, ord?: number): Id | undefined =>
    moved.get(character)?.find((m) => (ord === undefined ? at <= m.at : ord < m.order))?.was ?? characters.get(character)?.owner;
  const heldThen = (account: Id | undefined, character: Id | null | undefined, row: { readonly at: number; readonly order?: number }): boolean =>
    account !== undefined && character != null && ownerAt(character, row.at, row.order) === account;
  /** The end of each wait (the `poundWaits` setting), or null where there is none. */
  const takeBackAt = (stay: StayRec | undefined): number | null => (stay === undefined || settings.poundWaits?.takeBack === undefined ? null : stay.at + span(settings.poundWaits.takeBack));
  const giveUpAt = (character: Id): number | null => {
    const left = stays.get(character)?.at(-1)?.leave;
    return left == null || left.how === 'retired' || settings.poundWaits?.giveUp === undefined ? null : left.at + span(settings.poundWaits.giveUp);
  };
  /** A wait's end as a refusal says it: rounded up to the minute, so nobody is told a time at which they are still refused (refusal_time_up, 0550). */
  const saidEnd = (ends: number): string => refusalTime(iso(Math.ceil(ends / MINUTE) * MINUTE));
  /** waiting_refusal (0550): what anything done through a waiting character is told. */
  const poundWords = (character: Id): string => {
    const ends = takeBackAt(openStay(character));
    return ends !== null && now() < ends
      ? `that character is in the Pound; you can take it back from ${saidEnd(ends)}, unless somebody adopts it first`
      : 'that character is in the Pound; you can take it back from My characters';
  };
  const ROSTER_FULL = 'your roster is full; giving up another character frees a slot';
  const ownedCount = (account: Id) => [...characters.values()].filter((c) => c.owner === account && c.retiredAt === null && !inPound(c.id)).length;
  const rosterFull = (account: Id): boolean => ownedCount(account) >= settings.charactersPerPlayer;
  /** set_aside (0545): a writer with no free slot, or barred. */
  const setAside = (account: Id): boolean => rosterFull(account) || (bars.has(account) && (bars.get(account)!.until === null || bars.get(account)!.until! > now()));
  function poundThread(): Id {
    const season = seasons.find((s) => s.endsAt === null) ?? seasons[seasons.length - 1]!;
    const had = poundThreads.get(season.number);
    if (had !== undefined) return had;
    const title = (options.instance.copy?.poundThreadTitle ?? 'Season {season}: The Pound').replace('{season}', String(season.number));
    const made = openThread(boards.find((b) => b.isSystem)!.id, title, null).id;
    poundThreads.set(season.number, made);
    return made;
  }
  function giveUp(character: Id): Answer<{ readonly thread: Id }> {
    const bad = request({ action: 'giveUp', character });
    if (bad) return bad;
    const account = me()!;
    const own = characters.get(character);
    if (own?.owner === account.id && own.debutedAt !== null && own.retiredAt === null && inPound(character)) return refuse('that character is already in the Pound');
    const c = acting(character);
    if (isRefusal(c)) return c;
    const opens = giveUpAt(character);
    if (opens !== null && now() < opens) return refuse(`that character came out of the Pound too recently; you can give it up from ${saidEnd(opens)}`);
    if (c.pending?.loudness === 'silent') c.pending = null;
    c.outfit = [];
    presence.delete(c.id);
    const act = write({ character, kind: 'give_up', thread: poundThread(), payload: {} });
    stays.set(character, [...(stays.get(character) ?? []), { character, owner: account.id, act: act.id, at: act.at, order: act.order, leave: null, files: [] }]);
    sendAct(act);
    return ok({ thread: act.thread });
  }
  /** write_reclaim (0545): the reclaim Act and the stay's leave. The caller sends the Act. */
  function landReclaim(stay: StayRec): ActRec {
    const act = write({ character: stay.character, kind: 'reclaim', thread: poundThread(), payload: {} });
    stay.leave = { how: 'reclaim', act: act.id, at: act.at, order: act.order };
    return act;
  }
  function reclaim(character: Id): Answer<{ readonly waits: boolean }> {
    const bad = request({ action: 'reclaim', character });
    if (bad) return bad;
    const account = me()!;
    const stay = openStay(character);
    if (stay?.owner !== account.id) return refuse('that character is not yours to take back');
    const opens = takeBackAt(stay);
    if (opens !== null && now() < opens) return refuse(`you can take that character back from ${saidEnd(opens)}, unless somebody adopts it first`);
    const file = openFile(stay);
    if (file) {
      file.reclaim ??= { at: now(), order: ++order };
      return ok({ waits: true });
    }
    if (rosterFull(account.id)) return refuse(ROSTER_FULL);
    sendAct(landReclaim(stay));
    return ok({ waits: false });
  }
  function writeLetter(character: Id, cls: string, body: string): Answer<{ readonly closesAt: string; readonly balance: number }> {
    const bad = request({ action: 'writeLetter', character, class: cls, text: body });
    if (bad) return bad;
    const account = me()!;
    if (!settings.systemEnabled) return refuse('the Pound is closed right now');
    const stay = openStay(character);
    if (!stay) return refuse('that character is not in the Pound');
    if (rosterFull(account.id)) return refuse(ROSTER_FULL);
    const { letterPrice, fileHours, lettersMost } = settings.pound;
    let file = openFile(stay);
    if (file) {
      if (file.letters.some((l) => l.account === account.id)) return refuse('you already have a letter in this file');
      if (file.letters.length >= lettersMost) return refuse('this file is full');
      if (file.closesAt <= now()) return refuse('this file has closed');
    }
    if (account.wallet < letterPrice) return refuse('your wallet holds less than that');
    if (!file) {
      file = { closesAt: now() + fileHours * 60 * MINUTE, letters: [], reclaim: null, reclaimEnd: null, ruling: null };
      stay.files.push(file);
    }
    const letter: LetterRec = { id: uuid(), account: account.id, cls, price: letterPrice, at: now(), order: ++order, refunded: null };
    file.letters.push(letter);
    account.wallet -= letterPrice;
    recordWallet(account.id, letter.at, { settlement: null, kind: 'letter', change: -letterPrice, overflow: 0, floored: 0, balanceAfter: account.wallet, ref: letter.id });
    return ok({ closesAt: iso(file.closesAt), balance: account.wallet });
  }
  const tellRuling = (account: Id, character: Id, sub: string, act: Id) => {
    const line = { account, kind: 'ruling' as const, sub, act, character, at: now() };
    seededAlerts.push(line);
    send(`account:${account}`, 'alert', () => { for (const l of [...(accountListeners.get(account) ?? [])]) l.onAlert?.({ id: crypto.randomUUID(), kind: line.kind, sub, act, character, at: iso(line.at) }); });
  };
  /** close_file (0545), and move_mask where somebody is placed. */
  function closeFile(character: Id, verdict: 'placed' | 'nobody' | 'failed', writer?: Id, line = ''): void {
    const stay = openStay(character);
    const file = openFile(stay);
    if (!stay || !file) throw new Error('there is no open file on that character');
    if (verdict !== 'placed' && writer !== undefined) throw new Error('only a placement names a writer');
    const c = characters.get(character)!;
    const aside = new Set(file.letters.filter((l) => setAside(l.account)));
    const picked = verdict === 'placed' ? file.letters.find((l) => l.account === writer) : undefined;
    if (verdict === 'placed' && (!picked || aside.has(picked))) throw new Error('that account has no letter in the file that can be chosen');
    const ruled = verdict !== 'failed';
    const wants = file.reclaim !== null;
    const lands = wants && verdict !== 'placed' && !rosterFull(stay.owner);
    const at = now();
    /* The agency rules, or the Boss where the instance has none (adoption_judge, 0553). */
    const staff = [...characters.values()].filter((x) => x.retiredAt === null);
    const judge = staff.find((x) => x.staff?.office === 'agency') ?? staff.find((x) => x.staff?.office === 'boss');
    const placement = ruled ? write({ character: judge?.id ?? null, kind: 'placement', thread: poundThread(), target: stay.act, payload: { verdict, line } }) : null;
    if (picked) {
      stay.leave = { how: 'adoption', act: placement!.id, at, order: placement!.order };
      if (picked.account !== stay.owner) {
        moved.set(character, [...(moved.get(character) ?? []), { was: c.owner, at, order: ++order }]);
        c.owner = picked.account;
      }
      c.history.push({ cls: picked.cls, at });
      c.presenceHidden = false;
      c.outfit = [];
      presence.delete(c.id);
      for (const id of [stay.owner, picked.account]) Object.assign(accounts.get(id)!, { estimate: { entries: [], lines: [], crowd: null }, asked: null });
      sendSelf(picked.account);
    }
    const came = lands ? landReclaim(stay) : null;
    if (wants) file.reclaimEnd = { how: lands ? 'landed' : 'dropped', why: lands ? null : picked ? 'chosen' : 'full', at, order: ++order };
    file.ruling = { verdict, letter: picked?.id ?? null, act: placement?.id ?? null, at };
    if (placement) sendAct(placement);
    if (came) sendAct(came);
    for (const l of file.letters) tellRuling(l.account, character, l === picked ? 'letterChosen' : !ruled || aside.has(l) ? 'letterRefunded' : 'letterNotChosen', placement?.id ?? stay.act);
    if (wants) {
      if (picked?.account !== stay.owner) tellRuling(stay.owner, character, lands ? 'reclaimLanded' : 'reclaimDropped', came?.id ?? placement?.id ?? stay.act);
      if (!lands && !ruled) sendSelf(stay.owner);
    } else if (picked && picked.account !== stay.owner) tellRuling(stay.owner, character, 'adopted', placement!.id);
    for (const l of file.letters) {
      if (ruled && !aside.has(l)) continue;
      l.refunded = ruled ? 'setAside' : 'failed';
      giveBack(accounts.get(l.account)!, l.price, l.id);
    }
  }
  /** pound_page (0555): who waits, newest first, the same for every account. */
  function poundPage(before: PoundCursor | null): PoundPage {
    if (!me()) return { masks: [], next: null };
    const older = [...stays.keys()].flatMap((id) => openStay(id) ?? [])
      .filter((s) => !before || s.at < Date.parse(before.at) || (s.at === Date.parse(before.at) && s.character < before.id))
      .sort((a, b) => b.at - a.at || (a.character < b.character ? 1 : -1));
    const page = older.slice(0, 25);
    const last = page.at(-1);
    return {
      masks: page.map((s) => {
        const c = characters.get(s.character)!;
        const file = openFile(s);
        return { id: c.id, name: c.name, pronouns: c.pronouns, tagline: c.title, standing: standingOf.get(c.id) ?? 0, since: iso(s.at), file: file ? { closesAt: iso(file.closesAt), full: file.letters.length >= settings.pound.lettersMost } : null };
      }),
      next: older.length > page.length ? { at: iso(last!.at), id: last!.character } : null,
    };
  }
  /** placements_public (0555), oldest first; read by a signed-in reader alone. */
  const placementsOf = (ids: readonly Id[]): Placement[] => (me() ? ids : []).flatMap((id) => (stays.get(id) ?? []).flatMap((s) => (s.leave?.how === 'adoption' ? [{ act: s.leave.act!, character: id, at: iso(s.leave.at) }] : [])))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  /** my_letters (0555): the account's own letters. */
  const letterRows = (account: Id | undefined): { ms: number; order: number; row: LetterRow }[] => [...stays.values()].flat().flatMap((s) => s.files.flatMap((f) => f.letters.filter((l) => l.account === account).map((l) => ({
    ms: l.at, order: l.order,
    row: {
      letter: l.id, character: s.character, name: characters.get(s.character)!.name, class: l.cls, price: l.price, at: iso(l.at), closesAt: iso(f.closesAt), ruledAt: f.ruling === null ? null : iso(f.ruling.at),
      outcome: f.ruling === null ? 'waiting' as const : f.ruling.letter === l.id ? 'chosen' as const : l.refunded === 'setAside' ? 'setAside' as const : f.ruling.verdict === 'failed' ? 'unruled' as const : 'notChosen' as const,
      refunded: l.refunded !== null,
    },
  }))));
  /** my_pound (0555): what became of the characters the account gave up, from their own stays. */
  const poundRows = (account: Id | undefined): { ms: number; order: number; row: PoundRow }[] => [...stays.values()].flat().filter((s) => s.owner === account).flatMap((s) => {
    const of = (kind: PoundRow['kind'], act: Id | null, when: { readonly at: number; readonly order: number }, why: PoundRow['why'] = null) =>
      ({ ms: when.at, order: when.order, row: { act, kind, character: s.character, name: characters.get(s.character)!.name, at: iso(when.at), why } });
    /* Whether a file's ruling chose the account's own letter: asked of each file for its dropped reclaim, and of them all for `adopted`. */
    const choseOwner = (f: (typeof s.files)[number]) => f.letters.some((l) => l.id === f.ruling?.letter && l.account === s.owner);
    return [
      of('gaveUp', s.act, s),
      ...(s.leave?.how === 'reclaim' ? [of('tookBack', s.leave.act, s.leave)] : []),
      ...s.files.flatMap((f) => [
        ...(f.reclaim ? [of('reclaimWaits', null, f.reclaim)] : []),
        ...(f.reclaimEnd?.how === 'dropped' && !choseOwner(f) ? [of('reclaimDropped', f.ruling!.act, f.reclaimEnd, f.reclaimEnd.why)] : []),
      ]),
      /* A dropped reclaim of a character somebody else was chosen for says it was adopted. */
      ...(s.leave?.how === 'adoption' && !s.files.some((f) => choseOwner(f) || f.reclaimEnd?.why === 'chosen') ? [of('adopted', s.leave.act, s.leave)] : []),
    ];
  });

  /** The character as its player acts it, or the refusal acting() makes: the same words whoever owns it, or whether it exists. */
  function acting(through: Id): CharRec | Refusal {
    const account = me();
    const c = characters.get(through);
    if (!account) return refuse('sign in to act');
    if (!c || c.owner !== account.id) return refuse('you do not play that character');
    if (c.debutedAt === null) return refuse('that character debuts at the next settlement');
    if (c.retiredAt !== null) return refuse('that character is retired; an admin can restore it');
    if (inPound(c.id)) return refuse(poundWords(c.id));
    return c;
  }
  /** presence_mask (0041): its player's, and debuted; a retired mask is not refused, its poll writing nothing. */
  function presenceMask(through: Id): CharRec | Refusal {
    const account = me();
    const c = characters.get(through);
    if (!account || !c || c.owner !== account.id) return refuse('you do not play that character');
    if (c.debutedAt === null) return refuse('that character debuts at the next settlement');
    return c;
  }
  /* The next write whose answer is lost (see `Seed.loseNextAnswer`). */
  /** The delivery of the reply the last play's answer carries (read and cleared by `playCard`'s export), and whether an answer hands it on at all (`broadcast.echoAnswers`). */
  let answeredUnder: (() => void) | null = null;
  let echoing = true;
  let losing: { readonly went: boolean } | null = null;
  /** The presses of ONCE that landed, by account and request: the value `settle` answers, and the reply a play carried, which it hands on. */
  const landed = new Map<string, { readonly value: unknown; readonly hear: (() => void) | null }>();
  const pressListeners = new Set<(press: Unanswered) => void>();
  /** `run`, whose next answer may be lost. With `action` (one of ONCE), each call is a press: it has an id, is handed to `onPress` first and can be settled, and a lost answer carries it. */
  const lossy = <A extends unknown[], R>(run: (...a: A) => Answer<R>, action?: string) => (...a: A): Answer<R> => {
    const lose = losing;
    losing = null;
    /* Read before the run: the account that pressed. */
    const account = me()?.id;
    const press = action === undefined ? undefined : { request: crypto.randomUUID(), action, at: Date.now() };
    if (press) for (const l of [...pressListeners]) l(press);
    const lostAnswer: Refusal = { ok: false, error: LOST_ANSWER, uncertain: true, ...(press ? { unanswered: press } : {}) };
    if (lose && !lose.went) return lostAnswer;
    answeredUnder = null;
    const done = run(...a);
    if (done.ok && press && account !== undefined) landed.set(`${account} ${press.request}`, { value: done.value, hear: answeredUnder });
    return lose ? lostAnswer : done;
  };
  const settle = ({ request }: Unanswered): Answer<Settled> => {
    const account = me()?.id;
    if (account === undefined) return refuse('sign in to act');
    const press = landed.get(`${account} ${request}`);
    if (press?.hear && echoing) queueMicrotask(press.hear);
    return ok(press ? { did: 'landed', value: press.value } : { did: 'nothing' });
  };
  /* The next read fails (see `Seed.failNextRead`). */
  let failing: FailureKind | null = null;
  /* Offline (see `Seed.offline`). */
  let off = false;
  const isRefusal = (x: unknown): x is Refusal => typeof x === 'object' && x !== null && (x as Refusal).ok === false;

  /** The Edge Function's reading of a request: signed in, then well formed. */
  function request(fields: Record<string, unknown>): Refusal | null {
    if (!me()) return refuse('sign in to act');
    const d = decide(fields, instance);
    return d.ok ? null : refuse(d.why, d.field);
  }

  /** `not_closed` (0328): the refusal a closed board's startings, spins and Turn announcements meet, in the SQL's words. */
  const closedRefusal = (board: Board): Refusal | null => {
    const closed = closedBoards.get(board.id);
    if (!closed) return null;
    const went = boards.find((b) => b.id === (closed.mergedInto ?? closed.fallback));
    return refuse(closed.mergedInto !== null
      ? `this board was merged into ${went ? boardNow(went).name : 'another board'}${openEnd(board.id) !== closed.mergedInto && openEnd(board.id) !== null ? `, which was closed too; its threads are in ${boardNow(boards.find((b) => b.id === openEnd(board.id))!).name}, so start your thread there instead` : ', and its threads are there; start your thread there instead'}`
      : `this board was closed, and its threads are in ${boardNow(boards.find((b) => b.id === (openEnd(board.id) ?? closed.fallback))!).name}; start your thread there instead`);
  };
  function threadAndBoard(id: Id): { t: ThreadRec; board: Board } | Refusal {
    const t = threads.get(id);
    if (!t) return refuse('there is no such thread');
    return { t, board: boards.find((b) => b.id === t.board)! };
  }

  /**
   * write_framed (0118): for each distinct id among the first 5 of `framing`, a debuted character whose id the body holds as `user=<id>` (case ignored)
   * is told through write_alert's rules, which skip a staff character (no owner) and the acting account's own masks. Any other id is skipped silently. Answers the ids it counted.
   */
  function writeFramed(body: string, framing: readonly Id[] | undefined, act: ActRec): ReadonlySet<Id> {
    const mine = me()?.id;
    const lowered = body.toLowerCase();
    const ids = new Set((framing ?? []).slice(0, 5));
    for (const named of ids) {
      const c = characters.get(named);
      if (!c || c.debutedAt === null || !lowered.includes(`user=${named.toLowerCase()}`)) continue;
      if (!c.owner || c.owner === mine) continue;
      frame(c.owner, named, act);
    }
    return ids;
  }
  /**
   * write_mentions (0480, called at the end of write_framed): for each of the first 5 distinct ids a body mentions (`@[name](id)`, as mentionIds reads them, lowercase, in order of first appearance)
   * that is a debuted character, its owner is told a `mention` through write_alert's rules, which skip a staff character (no owner) and the acting account's own masks. Any other id is skipped silently.
   * A character the Act tells by `quote` has that alert alone (0691).
   */
  function writeMentions(body: string, act: ActRec): void {
    const mine = me()?.id;
    const quoted = new Set(derivedAlert(act).flatMap((a) => (a.kind === 'quote' ? [a.character] : [])));
    for (const id of mentionIds(body).slice(0, 5)) {
      const c = characters.get(id);
      if (!c || c.debutedAt === null || !c.owner || c.owner === mine || quoted.has(id)) continue;
      frame(c.owner, id, act, 'mention');
    }
  }
  /** One framed alert (or a mention), written and heard live by the character's owner. */
  function frame(owner: Id, character: Id, act: ActRec, kind: WrittenKind = 'framed') {
    seededAlerts.push({ account: owner, kind, sub: null, act: act.id, character, at: act.at });
    const live = { id: crypto.randomUUID(), kind, sub: null, act: act.id, character, at: iso(act.at) };
    send(`account:${owner}`, 'alert', () => { for (const l of [...(accountListeners.get(owner) ?? [])]) l.onAlert?.(live); });
  }
  /**
   * write_forged_framed (0696): the author of each post a forged quote names in the Act (its verdict, `payload.forged`) is told, as write_framed tells a character a counterfeit names, and the two lists count
   * together toward the most 5: `named` is what write_framed returned (the ids it counted), each character is told once, and an author who has not debuted, has no owner or is the acting
   * account's own is skipped as there. A post whose author no reader is shown takes a place of its own, whoever wrote it and whoever is named. Called for a post, a thread start and a spin, never an edit or a pool post.
   */
  function writeForgedFramed(act: ActRec, named: ReadonlySet<Id>) {
    const mine = me()?.id;
    const places = new Set<Id>();
    const told = new Set(named);
    for (const quoted of forgedList(act.payload) ?? []) {
      const rec = acts.get(quoted);
      if (!rec || (rec.kind !== 'post' && rec.kind !== 'spin') || rec.character === null) continue;
      const hidden = handHidden(quoted);
      if (!hidden && named.has(rec.character)) continue;
      const place = hidden ? quoted : rec.character;
      if (!places.has(place) && named.size + places.size >= 5) break;
      places.add(place);
      if (told.has(rec.character)) continue;
      told.add(rec.character);
      const c = characters.get(rec.character);
      if (!c || c.debutedAt === null || !c.owner || c.owner === mine) continue;
      frame(c.owner, rec.character, act);
    }
  }

  /**
   * quote_forged (Task 3): the posts a body's real quotes name whose words do not stand in any eligible version, for an Act written at `at`: the post itself if it is a post or a spin, and its edits written at or before
   * `at`, none of them hidden. A quote stands when every piece of its text is in a version's source in order (an empty quote of a real post stands); a post with one quote that stands in none is forged, and so is an id
   * that is no post or has no version to read. Each version is read with its own verdict, as the database's sources are. Sorted, each once, as the database writes it.
   */
  function forgedQuotes(body: unknown, at: number): string[] {
    if (!judging || typeof body !== 'string' || !/\[quote=/i.test(body)) return [];
    const out: string[] = [];
    for (const [id, quotes] of quoteHeld(parse(body))) {
      const rec = acts.get(id);
      const versions = rec === undefined ? [] : [...((rec.kind === 'post' || rec.kind === 'spin') && rec.at <= at ? [rec] : []), ...edits(rec).filter((e) => e.at <= at)];
      const sources = versions.filter((v) => !hiddenVersions.has(v.id) && typeof v.payload.body === 'string')
        .map((v) => quoteSource(parse(v.payload.body as string, undefined, forgedSet(forgedList(v.payload)))));
      if (sources.length === 0 || quotes.some((pieces) => !sources.some((s) => holds(s, pieces)))) out.push(id);
    }
    return out.sort();
  }

  /**
   * The acts_quote_guard (Task 3): the refusal for the first Act a body or a target quotes that carries a live no-quote, in the words every writer is given, or null.
   * The quoted Acts are the target (a post's `quoting`) and every real quote the body holds, less those the edited post's current body already held. `thread` is where the
   * Act is written (null for a thread not yet made), so a quote from another thread says so.
   */
  function stoppedQuote(thread: Id | null, target: Id | null, body: string, already: string = '', forged: readonly Id[] = []): string | null {
    // As the guard on acts does, a body is walked only where it holds a quote tag, and the current body only where the first list holds an Act.
    const inBody = (text: string): string[] => (/\[quote=/i.test(text) ? quotedActs(parse(text)) : []);
    /* acts_quote_guard leaves out the Act's forged posts, the target and the body's quotes alike: a doctored quote is a counterfeit, which No-quote never refused. */
    const named = [...new Set([...(target === null ? [] : [target]), ...inBody(body)])].filter((q) => !forged.includes(q));
    if (named.length === 0) return null;
    const held = new Set(inBody(already));
    const quoted = named.filter((q) => !held.has(q));
    for (const q of quoted) {
      const stop = quoteStop(effectsOn(q), new Date(now()));
      if (!stop) continue;
      const quotedPost = acts.get(q)!;
      return noQuoteWords(instance.cards.find((c) => c.key === stop.card)?.name ?? String(stop.card), stop.ends, thread !== null && quotedPost.thread === thread ? quotedPost.seq : null);
    }
    return null;
  }

  /* ----------------------------------------------------------------------- polls ---- */
  /* A poll is an Act of kind `poll` on a post; its current poll is the latest on the post unless that is a removal. A ballot is an Act on a poll, a close an Act on a poll: all three take no place in the thread. The counts are `pollCounts`' (rules/polls.ts). */
  const pollOf = (id: Id): ActRec | undefined => { const a = acts.get(id); return a?.kind === 'poll' && a.payload.removed !== true ? a : undefined; };
  const byTime = (x: ActRec, y: ActRec) => x.at - y.at || x.order - y.order;
  const pollsOn = (post: Id): ActRec[] => [...acts.values()].filter((a) => a.kind === 'poll' && a.target === post).sort(byTime);
  const currentPoll = (post: Id): ActRec | undefined => { const latest = pollsOn(post).at(-1); return latest !== undefined && latest.payload.removed !== true ? latest : undefined; };
  const closeOf = (poll: Id): ActRec | undefined => [...acts.values()].filter((a) => a.kind === 'poll_close' && a.target === poll).sort(byTime)[0];
  const pollEnd = (p: ActRec): number => Math.min(Date.parse(String(p.payload.closes_at)), closeOf(p.id)?.at ?? Infinity);
  const ballotsOn = (poll: Id): ActRec[] => [...acts.values()].filter((a) => a.kind === 'ballot' && a.target === poll).sort(byTime);
  const asCounted = (b: ActRec) => ({ act: b.id, character: b.character, picks: b.payload.picks as readonly number[], at: iso(b.at) });
  /** The poll's post as log_page names it ({thread, title, seq}), or null where the poll's post is not there. */
  const pollPlace = (p: ActRec): LogPlace | null => {
    const post = p.target === null ? undefined : acts.get(p.target);
    return post === undefined || post.seq === null ? null : { thread: post.thread, title: threads.get(post.thread)?.title ?? '', seq: post.seq };
  };
  /** The caller's own ballots and the admin closes of their polls (my_ballots, my_poll_closes), each with the poll's words and place, in the rows log_page's sources hold. */
  function pollLog(account: Id): { readonly ballots: { readonly ms: number; readonly order: number; readonly r: LogBallot }[]; readonly closes: { readonly ms: number; readonly order: number; readonly r: LogPollClose }[] } {
    const ownedBy = (c: Id | null, a: ActRec) => heldThen(account, c, a);
    const ballots = [...acts.values()].filter((a) => a.kind === 'ballot' && ownedBy(a.character, a)).flatMap((a) => {
      const p = pollOf(a.target ?? '');
      const place = p === undefined ? null : pollPlace(p);
      if (p === undefined || place === null) return [];
      const previous = ballotsOn(p.id).filter((o) => o.character === a.character && (o.at < a.at || (o.at === a.at && o.order < a.order))).at(-1);
      const changed = previous !== undefined && (previous.payload.picks as readonly number[]).length > 0;
      return [{ ms: a.at, order: a.order, r: { act: a.id, poll: p.id, character: a.character!, picks: a.payload.picks as readonly number[], at: iso(a.at), question: String(p.payload.question), secret: p.payload.secret === true, options: p.payload.options as readonly string[], changed, place } }];
    });
    const closes = [...acts.values()].filter((a) => a.kind === 'poll_close' && a.payload.by === 'admin').flatMap((a) => {
      const p = pollOf(a.target ?? '');
      const place = p === undefined ? null : pollPlace(p);
      if (p === undefined || place === null || !ownedBy(p.character, a)) return [];
      return [{ ms: a.at, order: a.order, r: { act: a.id, poll: p.id, character: p.character!, at: iso(a.at), question: String(p.payload.question), place } }];
    });
    return { ballots, closes };
  }
  /** poll_counts: characters counted, the same for every caller. */
  function countsOf(p: ActRec): PollCounts {
    const endsAt = iso(pollEnd(p));
    const { counts, voters } = pollCounts({ options: p.payload.options as readonly unknown[], endsAt }, ballotsOn(p.id).map(asCounted));
    return { poll: p.id, counts, voters, endsAt, closed: now() >= pollEnd(p) };
  }
  /** The live `poll` event: counts, never who. */
  const heardPoll = new WeakMap<ThreadListener, (e: PollEvent) => void>();
  const sendPoll = (p: ActRec, by: ActRec) => {
    const event: PollEvent = { ...countsOf(p), at: iso(by.at) };
    send(`thread:${p.thread}`, 'poll', () => {
      for (const l of [...(threadListeners.get(p.thread) ?? [])]) {
        if (l.onPoll === undefined) continue;
        if (!heardPoll.has(l)) heardPoll.set(l, pollHeard(l.onPoll));
        heardPoll.get(l)!(event);
      }
    });
  };
  /** The poll Act of a draft, written for the post by its character (poll_written); the draft was read by `decide`, so only the end is made here. */
  function writePoll(post: ActRec, character: Id, draft: PollDraft): ActRec {
    const at = stamp ?? now();
    return write({ character, kind: 'poll', thread: post.thread, target: post.id, at, payload: { question: draft.question, options: draft.options, pick: draft.pick, secret: draft.secret, closes_at: iso(at + lastsHours(draft.lasts)! * 3_600_000) } });
  }
  /** What cast_ballot and the closes refuse of a poll alike: not one, replaced or removed, closed. */
  function pollRefusal(p: ActRec | undefined): Refusal | null {
    if (p === undefined) return refuse('there is no such poll');
    if (currentPoll(p.target!)?.id !== p.id) return refuse('that poll was replaced');
    if (now() >= pollEnd(p)) return refuse('that poll has closed');
    return null;
  }
  const wrote = (rec: ActRec, p: ActRec): Answer<PollWritten> => { sendAct(rec); sendPoll(p, rec); return ok({ act: publicAct(rec), counts: countsOf(p) }); };

  function castBallot(poll: Id, character: Id, picks: readonly number[]): Answer<PollWritten> {
    const bad = request({ action: 'castBallot', poll, character, picks });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const p = pollOf(poll);
    if (p !== undefined && boards.find((b) => b.id === threads.get(p.thread)!.board)?.isSystem) return refuse(SYSTEM_BOARD);
    const closed = pollRefusal(p);
    if (closed) return closed;
    const n = (p!.payload.options as readonly unknown[]).length;
    const most = p!.payload.pick as number;
    if (picks.length > most || picks.some((g) => g < 0 || g >= n) || new Set(picks).size !== picks.length) return refuse(pickRefusal(most));
    const rec = write({ character, kind: 'ballot', thread: p!.thread, target: p!.id, payload: { picks: [...picks].sort((x, y) => x - y) } });
    return wrote(rec, p!);
  }
  function closePollBy(poll: Id, character: Id | null): Answer<PollWritten> {
    const p = pollOf(poll);
    if (p === undefined) return refuse('there is no such poll');
    if (character !== null && p.character !== character) return refuse('only a poll\'s author can close it');
    const closed = pollRefusal(p);
    if (closed) return closed;
    const close = write({ character, kind: 'poll_close', thread: p.thread, target: p.id, payload: { by: character === null ? 'admin' : 'author' } });
    /* An admin's close tells the poll's own player (close_poll_as_admin's write_alert, which passes no acting account):
       ruling/pollClosed, about the close, the admin's own poll included; none for a staff one, which has no owner. */
    const owner = character === null && p.character !== null ? characters.get(p.character)?.owner : undefined;
    if (owner) {
      const line = { account: owner, kind: 'ruling' as const, sub: 'pollClosed', act: close.id, character: p.character, at: close.at };
      seededAlerts.push(line);
      send(`account:${owner}`, 'alert', () => { for (const l of [...(accountListeners.get(owner) ?? [])]) l.onAlert?.({ id: crypto.randomUUID(), kind: line.kind, sub: line.sub, act: line.act, character: line.character, at: iso(line.at) }); });
    }
    return wrote(close, p);
  }
  function closePoll(poll: Id, character: Id): Answer<PollWritten> {
    const bad = request({ action: 'closePoll', poll, character });
    if (bad) return bad;
    const c = acting(character);
    return isRefusal(c) ? c : closePollBy(poll, character);
  }
  function closePollAsAdmin(poll: Id): Answer<PollWritten> {
    const bad = request({ action: 'closePollAsAdmin', poll });
    if (bad) return bad;
    return adminOnly('closes a poll') ?? closePollBy(poll, null);
  }
  /** poll_ballots: a public poll's ballots, the changes included, newest first, 50 a page by the keyset (at, act). */
  function pollBallots(poll: Id, after?: { readonly at: string; readonly act: Id }): Answer<PollBallotsPage> {
    if (!me()) return refuse('sign in to read');
    const p = pollOf(poll);
    if (p === undefined) return refuse('there is no such poll');
    if (p.payload.secret === true) return refuse('that poll\'s ballots are secret');
    const before = after === undefined ? Infinity : Date.parse(after.at);
    const older = ballotsOn(poll).filter((b) => b.at < before || (b.at === before && after !== undefined && b.id < after.act)).sort((x, y) => byTime(y, x) || (x.id < y.id ? 1 : -1));
    const page = older.slice(0, 50);
    const named = core.characters([...new Set(page.map((b) => b.character!))]);
    return ok({ ballots: page.map((b) => ({ act: b.id, character: named.find((x) => x.id === b.character)!, picks: b.payload.picks as readonly number[], at: iso(b.at) })), more: older.length > 50 });
  }
  /**
   * The polls a set of posts draw, as thread_page reads them (0396): each post's current poll with its counts and close, a public poll's counted ballots with picks (the newest 50) and the polls with more,
   * and the caller's own counted ballots, a secret one's and a withdrawal's too. `cast` names the voters listed.
   */
  function pollParts(posts: readonly Id[]): { polls: Poll[]; voters: PollVoter[]; votersMore: Id[]; myBallots: Ballot[]; cast: Id[] } {
    const current = [...new Set(posts)].flatMap((post) => currentPoll(post) ?? []).sort(byTime);
    const polls = current.map((p): Poll => {
      const k = countsOf(p);
      const close = closeOf(p.id);
      return { post: p.target!, act: publicAct(p), counts: k.counts, voters: k.voters, endsAt: k.endsAt, closed: k.closed, close: close === undefined ? null : publicAct(close), balloted: ballotsOn(p.id).length > 0 };
    });
    const open = current.filter((p) => p.payload.secret !== true);
    const voters = open.flatMap((p) => countedBallots(ballotsOn(p.id).map(asCounted), iso(pollEnd(p))).filter((b) => b.picks.length > 0)
      .sort((x, y) => Date.parse(y.at) - Date.parse(x.at) || (x.act! < y.act! ? 1 : -1)).slice(0, 50)
      .map((b): PollVoter => ({ poll: p.id, act: b.act!, character: b.character!, picks: b.picks, at: b.at })));
    const mine = me()?.id;
    const myBallots = current.flatMap((p) => countedBallots(ballotsOn(p.id).map(asCounted), iso(pollEnd(p))).filter((b) => heldThen(mine, b.character, acts.get(b.act!)!))
      .map((b): Ballot => ({ act: b.act!, poll: p.id, character: b.character!, picks: b.picks, at: b.at }))).sort((x, y) => Date.parse(x.at) - Date.parse(y.at) || (x.act < y.act ? -1 : 1));
    return {
      polls, voters, votersMore: polls.filter((p) => acts.get(p.act.id)!.payload.secret !== true && p.voters > 50).map((p) => p.act.id), myBallots,
      cast: [...new Set(voters.map((v) => v.character))].sort(),
    };
  }

  /**
   * An outcome's post (post_outcome): `by` posts `line` in the visit's thread, quoting `quote`, and the visit answers with it. Best effort: with no line, or a poster gone from the office, nothing is posted.
   */
  function postOutcome(visit: ActRec, kind: 'filed' | 'intercepted' | 'ruling', about: Id, by: Id | null, line: string | undefined, quote: Id | null | undefined): void {
    const mod = by === null ? undefined : characters.get(by);
    if (!mod?.staff || mod.retiredAt !== null || line === undefined || line === '' || !quote || !acts.has(quote)) return;
    if ((outcomePosts.get(visit.id) ?? []).some((o) => o.about === about)) return;
    /* The post opens with a real quote of its target's current words, as post_outcome writes it (the outcome quotes plan); the Mod's words are never cut for it, and a post with no room for one word has none. */
    const target = acts.get(quote)!;
    const said = (edits(target).at(-1)?.payload ?? target.payload)['body'];
    /* The room is post_outcome's: what the post may hold, less the Mod's words and the 53 characters of fixed markup (`[quote=`, the 36-character id, `]`, `[/quote]`, the line break); the words, their `…` and their cover shrink to it. */
    const opening = typeof said === 'string' ? outcomeQuote(quote, said, settings.postMaxLength - line.length - 53) : '';
    const written = write({ character: mod.id, kind: 'post', thread: visit.thread, target: quote, payload: { body: `${opening}${line}` } });
    sendAct(written);
    outcomePosts.set(visit.id, [...(outcomePosts.get(visit.id) ?? []), { kind, about, post: written.id }]);
  }
  /** The talked-down Mod's line (post_concession): the written concession, else a stock line of its staff key drawn by the visit's id, `{who}` filled once with the interceptor's name. */
  function concessionLine(visit: ActRec, who: string): string | undefined {
    const mod = visit.character === null ? undefined : characters.get(visit.character);
    if (!mod?.staff) return undefined;
    const lines = stockLines.get(mod.staff.key) ?? [];
    const draw = [...visit.id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const line = writtenConcessions.get(visit.id) ?? (lines.length > 0 ? lines[draw % lines.length]! : undefined);
    return line?.replace('{who}', () => who);
  }

  function post(thread: Id, character: Id, body: string, quote: Id | null, framing?: readonly Id[], poll?: PollDraft): Answer<Act> {
    const bad = request({ action: 'post', thread, character, body, quote, ...(framing ? { framing } : {}), ...(poll ? { poll } : {}) });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const found = threadAndBoard(thread);
    if (isRefusal(found)) return found;
    if (found.board.isSystem) return refuse(SYSTEM_BOARD);
    const lockedOut = lockedOutRefusal(character, thread);
    if (lockedOut) return lockedOut;
    if (quote !== null && !acts.has(quote)) return refuse('there is no such Act to quote');
    const verdict = forgedQuotes(body, stamp ?? now());
    const stopped = stoppedQuote(thread, quote !== null && verdict.includes(quote) ? null : quote, body, '', verdict);
    if (stopped) return refuse(stopped);
    const written = write({ character, kind: 'post', thread, target: quote, payload: { body } });
    if (poll) writePoll(written, character, poll);
    sendAct(written);
    writeForgedFramed(written, writeFramed(body, framing, written));
    writeMentions(body, written);
    return ok(publicAct(written));
  }

  /** spin_board (0444): today's board for an origin, its thread's board or, where that is The System's, the players' board; null for no Act or an edit. */
  function spinBoard(origin: Id): Board | null {
    const from = acts.get(origin);
    if (!from || from.kind === 'edit') return null;
    const home = boards.find((b) => b.id === threads.get(from.thread)!.board)!;
    return home.isSystem ? playersBoard! : home;
  }

  /** The board a spin or an apology names (spin_written's, 0444): it exists and is not The System's; null slug is no board named. Open and bar are checked later, in start_thread's order. */
  function namedBoard(slug: string): Board | Refusal {
    const board = boards.find((b) => b.slug === slug);
    if (!board) return refuse('there is no such board');
    if (board.isSystem) return refuse(`${boardNow(board).name} is the staff's own board; pick another board`);
    return board;
  }

  /** When a board's bars end, as not_barred and spin_places read it (0880): the latest end, or null while any of them has none. */
  function barsEnd(here: readonly { readonly expiresAt: string | null }[]): string | null {
    return here.reduce<string | null>((latest, { expiresAt }, i) => (i === 0 ? expiresAt : latest === null || expiresAt === null ? null : Date.parse(expiresAt) > Date.parse(latest) ? expiresAt : latest), null);
  }

  /** not_barred (0880): the character's words for a bar on the board, with the time it ends rounded up to the minute; null for no bar. */
  function barRefusal(character: Id, board: Board): Refusal | null {
    const here = barsOf(character).filter((b) => b.board === board.id);
    if (here.length === 0) return null;
    const until = barsEnd(here);
    const shown = until === null ? 'a time not yet set' : `${iso(Math.ceil(Date.parse(until) / 60_000) * 60_000).slice(0, 16).replace('T', ' ')} UTC`;
    return refuse(`${characters.get(character)!.name} is barred from posting on ${boardNow(board).name} until ${shown}`);
  }

  function startThread(boardSlug: string, character: Id, title: string, body: string, framing?: readonly Id[], poll?: PollDraft): Answer<{ thread: ThreadSummary; act: Act }> {
    const bad = request({ action: 'startThread', board: boardSlug, character, title, body, ...(framing ? { framing } : {}), ...(poll ? { poll } : {}) });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const board = boards.find((b) => b.slug === boardSlug);
    if (!board) return refuse('there is no such board');
    if (board.isSystem) return refuse(SYSTEM_BOARD);
    const closed = closedRefusal(board);
    if (closed) return closed;
    const stopped = stoppedQuote(null, null, body, '', forgedQuotes(body, stamp ?? now()));
    if (stopped) return refuse(stopped);
    const t = openThread(board.id, title, null);
    const written = write({ character, kind: 'post', thread: t.id, payload: { body } });
    if (poll) writePoll(written, character, poll);
    sendAct(written);
    writeForgedFramed(written, writeFramed(body, framing, written));
    writeMentions(body, written);
    return ok({ thread: summary(t), act: publicAct(written) });
  }

  function spin(origin: Id, character: Id, title: string, body: string, framing?: readonly Id[], at?: Id, boardSlug?: string): Answer<{ thread: ThreadSummary; act: Act }> {
    const bad = request({ action: 'spin', origin, character, title, body, ...(framing ? { framing } : {}), ...(at === undefined ? {} : { at }), ...(boardSlug ? { board: boardSlug } : {}) });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const from = acts.get(origin);
    if (!from || from.kind === 'edit') return refuse('there is no such Act to spin from');
    /* spin_written (0395): a close is not spun, a replaced or removed poll is not, and a secret ballot would have no one to name. */
    if (from.kind === 'poll_close') return refuse('spin the poll');
    if (from.kind === 'poll' && currentPoll(from.target!)?.id !== from.id) return refuse('that poll was replaced');
    if (from.kind === 'ballot' && acts.get(from.target!)?.payload.secret === true) return refuse('a secret ballot cannot be spun');
    /* No board is today's board; a named one is found as start_thread finds one, and open and bar are checked after the at-post check, as spin_written does. */
    const named = boardSlug ? namedBoard(boardSlug) : spinBoard(origin)!;
    if (isRefusal(named)) return named;
    const board = named;
    /* spin_written (0351, 0357): a spin names a post only from a live character play, on a post of the character the play is on as the post shows its author (a veiled post is the stand-in's). Nothing here reads who owns either. */
    if (at !== undefined) {
      const reach = reachPlays.get(origin);
      const post = acts.get(at);
      const there = from.kind === 'card' && from.payload.caught === undefined && reach?.reach === 'character' && post !== undefined && isPost(post.kind) && shownAuthor(post, false) === reach.target
        && reach.endsAt > now() && !reversedPlays.has(origin) && cutBy(origin) === undefined;
      if (!there) return refuse('that card is not on that post');
    }
    const shut = closedRefusal(board);
    if (shut) return shut;
    const barred = barRefusal(character, board);
    if (barred) return barred;
    const stopped = stoppedQuote(null, null, body, '', forgedQuotes(body, stamp ?? now()));
    if (stopped) return refuse(stopped);
    const t = openThread(board.id, title, origin);
    const written = write({ character, kind: 'spin', thread: t.id, target: origin, payload: { title, body, ...(at === undefined ? {} : { at }) } });
    sendAct(written);
    writeForgedFramed(written, writeFramed(body, framing, written));
    writeMentions(body, written);
    return ok({ thread: summary(t), act: publicAct(written) });
  }

  function react(act: Id, character: Id, kind: string, _opts?: { readonly keepalive?: boolean }): Answer<{ act: Id; tally: Tally | null }> {
    /* A post-local kind (a card added it to one post, key `x-…`) passes the rules by its shape; the post's own kinds are read below, as `react` reads them. */
    const local = emojiOfKey(kind) !== null;
    const bad = request({ action: 'react', act, character, kind });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const target = acts.get(act);
    if (!target) return refuse('there is no such Act');
    if (target.kind === 'edit') return refuse('an edit is not reacted to; react to the post');
    const account = me()!;
    const author = target.character === null ? null : characters.get(target.character);
    if (author && (author.owner === account.id || heldThen(account.id, author.id, target))) return refuse('your characters cannot react to each other');
    if (local) {
      const held = postKinds.get(postKindKey(act, kind));
      if (!held) return refuse(`there is no reaction ${JSON.stringify(kind)}`, 'kind');
      if (over(held.play)) return refuse('that reaction is no longer offered on this post');
    }
    const mine = reactions.filter((r) => r.act === act && r.account === account.id);
    if (mine.some((r) => r.kind === kind)) return refuse('you have already left that reaction here');
    if (mine.length >= settings.reactionCap) return refuse(`you have left ${settings.reactionCap} reactions here, the most there are`);
    reactions.push({ act, account: account.id, character, kind });
    /* A blind post answers no tally to anyone, and none is broadcast: a broadcast is the same for the whole channel (react, 0357). */
    if (liveVeils(act, 'totals').length > 0) return ok({ act, tally: null });
    const tally = tallyOf(act);
    send(`thread:${target.thread}`, 'tally', () => { for (const l of [...(threadListeners.get(target.thread) ?? [])]) l.onTally?.(act, tally); });
    return ok({ act, tally });
  }

  /* --------------------------------------------------------------- a card that writes ---- */
  /** card_texts (0149): one row per play and version, the generation or its failure. */
  const texts: { play: Id; version: Id; text: string | null; at: number; order: number }[] = [];
  /** card_writes (0149): a play's waiting job, at the version it will continue, with the words so far (`sofar`, none until a piece lands); one per play, a newer version replacing it. */
  const jobs = new Map<Id, { post: Id; version: Id; sofar?: string }>();
  const writes = (card: unknown): boolean => instance.cards.some((c) => c.key === card && c.writes !== undefined);
  /** A card Act that is a live writing play on a post (live_writing_plays): a card of the post's own reach that writes, no caught play, no ended one. */
  const writingPlay = (a: ActRec): boolean => a.kind === 'card' && a.target !== null && (a.payload.reach ?? 'post') === 'post' && a.payload.caught === undefined && writes(a.payload.card);
  /** The trigger on acts (card_writes_enqueue): a writing play queues its job at the post's version, an edit queues each live writing play on the post again. */
  function queueWrites(rec: ActRec) {
    if (rec.kind !== 'card' && rec.kind !== 'edit') return;
    if (writingPlay(rec)) jobs.set(rec.id, { post: rec.target!, version: edits(acts.get(rec.target!)!).at(-1)?.id ?? rec.target! });
    else if (rec.kind === 'edit' && rec.target !== null) {
      for (const k of acts.values()) if (writingPlay(k) && k.target === rec.target && !over(k.id)) jobs.set(k.id, { post: rec.target, version: rec.id });
    }
  }
  /** post_tails (0149, 0532): every row of every writing play on the posts, oldest version first, then each waiting job whose version has no row yet, with its words so far. A text whose version is hidden is held back (null). */
  function tails(posts: readonly Id[]): Tail[] {
    if (new Set(posts).size > 200) throw new Error('tails are read for at most 200 posts at a time');
    const out: { row: Tail; vat: number; pat: number; order: number }[] = [];
    for (const post of new Set(posts)) {
      for (const k of acts.values()) {
        if (!writingPlay(k) || k.target !== post) continue;
        for (const x of texts.filter((t) => t.play === k.id)) {
          out.push({ row: { post, play: k.id, version: x.version, text: hiddenVersions.has(x.version) ? null : x.text, failed: x.text === null, waiting: false, createdAt: iso(x.at) }, vat: acts.get(x.version)!.at, pat: k.at, order: k.order });
        }
        const job = jobs.get(k.id);
        if (job && !texts.some((t) => t.play === k.id && t.version === job.version) && !over(k.id)) {
          out.push({ row: { post, play: k.id, version: job.version, text: hiddenVersions.has(job.version) ? null : job.sofar ?? null, failed: false, waiting: true, createdAt: null }, vat: acts.get(job.version)!.at, pat: k.at, order: k.order });
        }
      }
    }
    return out.sort((a, b) => a.vat - b.vat || a.pat - b.pat || a.order - b.order).map((x) => x.row);
  }

  /** The state a play's effect has saved, as effect_state keeps it: one row per play, the newest save. */
  const effects = new Map<Id, { state: unknown; at: number }>();
  /**
   * Each play on a post's moment, as play_moments and play_moment_layers keep it (0072): the post's version when it landed, and every
   * other layer then with what it had saved. Taken in `write`, as the trigger takes it on the Act's insert, so every path that lands a
   * play takes one: a cast, a Set, a spring, a seed.
   */
  const moments = new Map<Id, { version: Id; layers: readonly { layer: Id; saved: { state: unknown; at: number } | null }[] }>();
  function takeMoment(play: ActRec) {
    const post = acts.get(play.target!)!;
    moments.set(play.id, { version: edits(post).at(-1)?.id ?? post.id, layers: layersOn(post, play.id) });
  }
  /** The layers on a post as a snapshot keeps them: every card, set and spring on it, with what it had saved. */
  const layersOn = (post: ActRec, but: Id) => [...acts.values()].filter((a) => a.id !== but && a.target === post.id && (a.kind === 'card' || a.kind === 'set' || a.kind === 'spring') && onPost(a))
    .map((a) => ({ layer: a.id, saved: effects.has(a.id) ? { ...effects.get(a.id)! } : null }));
  /** edit_states (0510), by layer: what take_edit_states copied as each edit landed, a state saved since every copy of its layer. Nothing is copied as the grace ends. */
  const editStates = new Map<Id, { state: unknown; at: number }[]>();
  /** Every copy of a layer's state that a rewind's picture reads: the plays' moments and the edits (never a spin's). */
  const copiesOf = (layer: Id): { state: unknown; at: number }[] => [
    ...[...moments.values()].flatMap((m) => m.layers.flatMap((l) => (l.layer === layer && l.saved ? [l.saved] : []))),
    ...(editStates.get(layer) ?? []),
  ];
  function takeEditStates(edit: ActRec) {
    for (const { layer, saved } of layersOn(acts.get(edit.target!)!, edit.id)) {
      if (saved && !copiesOf(layer).some((c) => c.at >= saved.at)) editStates.set(layer, [...(editStates.get(layer) ?? []), saved]);
    }
  }
  /** When the event that ended a play on a post happened (play_post.over_at): an admin's end or an open, or a cut; null where none has. No pierce: only a play on a character alone is ever spent as one (card_problems, 0506). */
  const overAt = (play: Id): number | null => {
    const times = [...acts.values()].filter((a) => (a.kind === 'card_end' || a.kind === 'open_gift') && a.target === play).map((a) => a.at);
    const cut = cutBy(play);
    if (cut) times.push(cut.at);
    return times.length === 0 ? null : Math.min(...times);
  };
  const adminEnded = (play: Id): boolean => [...acts.values()].some((a) => a.kind === 'card_end' && a.target === play);
  /**
   * A post's plays as its moments need them (rewind_plays, and rewind_offered's test of what still shows). A play is eligible where it is a card on the post's own reach that took, was not caught or over as it landed, was never ended by an admin and
   * is no rewind; it shows when it is a face-up play in force, or a back that sprang into a lockout still live, as play_post has it.
   */
  const momentPlays = (post: ActRec): MomentPlay[] => playRows(new Set([post.id])).filter((r) => onPost(r.act)).map((r) => {
    const a = r.act;
    const eligible = a.kind === 'card' && r.took && a.payload.caught === undefined && a.payload.instant !== true && !adminEnded(a.id) && instance.cards.find((c) => c.key === r.kind)?.rewind === undefined;
    const ends = Math.min(r.ends ?? Infinity, overAt(a.id) ?? Infinity);
    /* What it drew last changed by a save, a draw or a wash on its wall, or a gift to its drive, whichever of the drive's plays the gift names (rewind_offered, 0518). */
    const on = driveId(a) ?? a.id;
    const changed = Math.max(effects.get(a.id)?.at ?? -Infinity, ...[...acts.values()].filter((x) => ((x.kind === 'draw' || x.kind === 'wash') && x.target === a.id) || (x.kind === 'donation' && x.target === on)).map((x) => x.at));
    return {
      id: a.id, card: r.kind, at: iso(a.at), end: ends === Infinity ? null : iso(ends), changed: changed === -Infinity ? null : iso(changed), eligible,
      shows: (r.kind !== '' || r.sprung) && (holdsPlace(r, now()) || (r.lockUntil !== null && r.lockUntil > now())),
    };
  });
  const momentVersion = (a: ActRec): Version => ({ id: a.id, at: iso(a.at) });
  /** What `rewindMoments` and `rewindOffered` are asked of a post: its Act, its edits and its plays, against the grace and the clock. */
  const momentsAsked = (post: ActRec) => [momentVersion(post), edits(post).map(momentVersion), momentPlays(post), settings.editGrace, new Date(now())] as const;
  /** rewind_points (0510): the moments a rewind of the post may name; none for an id that is no post. */
  function rewindPoints(id: Id): readonly RewindMoment[] {
    const post = acts.get(id);
    return post && isPost(post.kind) ? rewindMoments(...momentsAsked(post)) : [];
  }
  /** The drive a play belongs to (place_cast): the one its payload names, or its own; undefined for a card with no drive. */
  const driveId = (play: ActRec): Id | undefined => (instance.cards.find((c) => c.key === play.payload.card)?.drive === undefined ? undefined : typeof play.payload.drive === 'string' ? play.payload.drive : play.id);
  /** rewind_pictures and rewind_layers (0510): for each rewind that has a picture, its layers as they stood at its point, by played time then id. A wall and a drive keep their past (0518): ids and numbers, the Acts and names read as the view is, so a veil or a hidden version masks them then as it does live. */
  type Past = { readonly covered: number; readonly older: number; readonly acts: readonly { readonly id: Id; readonly share?: number; readonly places?: SurfaceAct['places'] }[] } | { readonly drive: Id; readonly total: number; readonly count: number; readonly gifts: readonly Id[] };
  const pictures = new Map<Id, readonly { layer: Id; saved: { state: unknown; at: number } | null; past?: Past }[]>();
  /** A wall as it stood at `point` (surface_replay's rules, 0518): its draws and washes to then, applied in the order written, and each draw's groups placed in the version shown then. Null for a play with no wall. */
  function wallAt(play: ActRec, point: number): Past | undefined {
    if (!surfaceOf(play.id)) return undefined;
    const s: SurfaceRec = { grids: new Map(), live: [], washes: new Map() };
    const made = [...acts.values()].filter((a) => (a.kind === 'draw' || a.kind === 'wash') && a.target === play.id && a.at <= point).sort((a, b) => a.at - b.at || a.order - b.order);
    for (const a of made) {
      if (a.kind === 'draw') applyDraw(s, a.id, typeof a.payload.coats === 'string' ? layDraw(a.payload, a.payload.coats) : gridOfPayload(a.payload));
      else applyWash(s, a.id, a.payload.takes as readonly { draw: Id; takes: string }[]);
    }
    const post = acts.get(play.target!)!;
    const version = edits(post).filter((e) => e.at <= point).at(-1) ?? post;
    return {
      covered: coveredOf(s), older: made.filter((a) => a.kind === 'draw' && !s.live.includes(a.id)).length,
      acts: s.live.map((id) => (acts.get(id)!.kind === 'draw' ? { id, share: paintedCount(s.grids.get(id)!), places: placesIn(id, version.id) } : { id })),
    };
  }
  /** A drive as it stood at `point`: what `drive_gifts` answered then, its gifts by id. */
  function driveAt(drive: Id, point: number): Past {
    const given = giftsOf(drive).filter((a) => a.at <= point);
    return { drive, total: given.reduce((n, a) => n + Number(a.payload.amount), 0), count: given.length, gifts: given.slice(0, GIFTS_SHOWN).map((a) => a.id) };
  }
  /** A layer's past as a reader is answered it: the Acts through the public projection, the givers named as they are now; without `strokes`, a wall's counts alone. */
  const pastShown = (past: Past, strokes: boolean): SurfaceThen | DriveGifts => ('drive' in past
    ? { id: past.drive, total: past.total, count: past.count, gifts: past.gifts.map((id) => giftOf(acts.get(id)!)) }
    : { covered: past.covered, older: past.older, acts: !strokes ? null : past.acts.map((a): SurfaceAct => ({ ...withoutKeys(publicAct(acts.get(a.id)!)), ...(a.share === undefined ? {} : { share: a.share, places: a.places! }) })) });
  function takeRewindPicture(rewind: ActRec) {
    const point = Date.parse(rewind.payload.rewind_at as string);
    const up = momentPlays(acts.get(rewind.target!)!).filter((p) => p.eligible && Date.parse(p.at) <= point && (p.end === null || Date.parse(p.end) > point))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1));
    pictures.set(rewind.id, up.map((p) => {
      const current = effects.get(p.id);
      const newest = [...(current ? [current] : []), ...copiesOf(p.id)].filter((c) => c.at <= point).sort((a, b) => b.at - a.at)[0];
      const drive = driveId(acts.get(p.id)!);
      const past = drive === undefined ? wallAt(acts.get(p.id)!, point) : driveAt(drive, point);
      return { layer: p.id, saved: newest ? { ...newest } : null, ...(past === undefined ? {} : { past }) };
    }));
  }
  /** take_spin_moment (0351): a spin that names a post keeps the post's version then and every layer on it then. */
  const spinMoments = new Map<Id, { version: Id; layers: readonly { layer: Id; saved: { state: unknown; at: number } | null }[] }>();
  function takeSpinMoment(spin: ActRec) {
    const post = acts.get(spin.payload.at as Id)!;
    spinMoments.set(spin.id, { version: edits(post).at(-1)?.id ?? post.id, layers: layersOn(post, spin.id) });
  }
  /**
   * What play_moment and spin_moment answer from, once each has found its post and its snapshot: the version as the post shows it, the
   * origin play first (a play's own, or the one a spin was pressed from) then the snapshot's layers and the ends at or before the time,
   * and the plays above live at the time, the origin never one of them. `time` is the moment's own time.
   */
  function momentOf(first: ActRec, post: ActRec, version: ActRec, snapshot: readonly { layer: Id; saved: { state: unknown; at: number } | null }[], time: number, recorded: boolean): PlayMoment {
    const byLanding = (a: ActRec, b: ActRec) => a.at - b.at || a.order - b.order;
    const board = threads.get(post.thread)!.board;
    /* A play on a character names the author as its target, from either side of a duel (0516). */
    const author = shownAuthor(post, false);
    const wanted = new Set([first.id, ...snapshot.map((l) => l.layer)]);
    /* A play an admin had ended by the moment (a card_end at or before it) was not live then; one ended later was. */
    const endedBy = (p: Id) => [...acts.values()].some((a) => (a.kind === 'card_end' || a.kind === 'open_gift') && a.target === p && a.at <= time);
    return {
      version: shownVersion(post, version),
      layers: [
        { act: publicAct(first), state: null },
        ...snapshot.map((l) => ({ rec: acts.get(l.layer)!, saved: l.saved })).sort((a, b) => byLanding(a.rec, b.rec))
          .map(({ rec, saved }) => ({ act: publicAct(rec), state: saved ? { state: saved.state, savedAt: iso(saved.at) } : null })),
        /* The card_end of the play or of one of its layers written at or before the moment (momentParts counts `<=` too), as 0092 gives. */
        ...[...acts.values()].filter((a) => (a.kind === 'card_end' || a.kind === 'open_gift') && a.target !== null && wanted.has(a.target) && a.at <= time)
          .sort(byLanding).map((a) => ({ act: publicAct(a), state: null })),
      ],
      above: [...reachPlays].filter(([p, r]) => p !== first.id && r.endsAt > time && !endedBy(p) && acts.get(p)!.at < time
          && (r.reach === 'character' ? sidesOf(p, r.target).some((c) => c === author) : r.reach === 'thread' ? r.target === post.thread : r.target === board))
        .sort(([a], [b]) => byLanding(acts.get(a)!, acts.get(b)!))
        .map(([p, r]) => ({ play: p, reach: r.reach, target: r.reach === 'character' ? author! : r.target, endsAt: iso(r.endsAt), act: publicAct(acts.get(p)!) })),
      recorded,
      at: iso(time),
    };
  }
  /** A post as one of its versions shows it: the version's words through the public projection (a hidden version shows its placeholder), and its edit mark. */
  function shownVersion(post: ActRec, version: ActRec): Act {
    const edited = version.kind === 'edit' ? version : null;
    return {
      ...publicAct(post), currentPayload: publicPayload(version.payload, hiddenVersions.has(version.id), version.id), editedAt: edited ? iso(edited.at) : null,
      shownEditedAt: edited && edited.at > post.at + span(settings.editGrace) ? iso(edited.at) : null,
    };
  }
  /** rewind_view (0413): a rewind play's post as it stood at the point the play names, the latest version saved at or before it; null for an Act that is no rewind play on a post. Without `strokes`, as a thread's page carries it (rewind_view_of, 0518). */
  function rewindView(id: Id, strokes = true): Rewind | null {
    const k = acts.get(id);
    if (!k || k.kind !== 'card' || k.target === null || k.payload.caught !== undefined || !onPost(k) || instance.cards.find((c) => c.key === k.payload.card)?.rewind === undefined || typeof k.payload.rewind_at !== 'string') return null;
    const post = acts.get(k.target);
    if (!post || !isPost(post.kind)) return null;
    const point = Date.parse(k.payload.rewind_at);
    const version = shownVersion(post, edits(post).filter((e) => e.at <= point).at(-1) ?? post);
    /* A play an admin has ended since, or whose write was refunded, has left the picture; one cut, spent or run out stays. */
    const layers = pictures.get(k.id)?.filter((l) => !untakenPlays.has(l.layer) && !adminEnded(l.layer));
    const picture: PlayMoment | null = layers === undefined ? null : {
      version, above: [], recorded: true, at: iso(point),
      layers: layers.map((l) => ({ act: publicAct(acts.get(l.layer)!), state: l.saved ? { state: l.saved.state, savedAt: iso(l.saved.at) } : null, ...(l.past === undefined ? {} : { past: pastShown(l.past, strokes) }) })),
    };
    const veiled = layers?.some((l) => instance.cards.find((c) => c.key === acts.get(l.layer)!.payload.card)?.veil === 'author') === true;
    return { play: k.id, post: post.id, at: iso(point), version, picture, standIn: veiled ? standIn().id : null };
  }
  /**
   * The point a rewind's configuration names on a post, in ms, or why it is none (rewind_point_problem's three sentences, in its order): no version of the post and no eligible play on it; an edit inside the grace; or a moment that is not offered.
   * A moment `rewindPoints` leaves out for its cap is offered here.
   */
  function rewindPointOf(post: ActRec, config: unknown): string | { at: number } {
    const to = rewindConfig(config);
    if (!to.ok) return to.why;
    const named = acts.get(to.value.to);
    const asked = momentsAsked(post);
    const isVersion = named && (named.id === post.id || (named.kind === 'edit' && named.target === post.id));
    if (!named || !(isVersion || asked[2].some((p) => p.id === named.id && p.eligible))) return REWIND_PICK;
    if (named.kind === 'edit' && pointAt(asked[0], momentVersion(named), settings.editGrace) === null) return REWIND_IN_GRACE;
    const moment = rewindOffered(...asked).find((m) => m.act === named.id);
    return moment ? { at: Date.parse(moment.at) } : REWIND_SAME;
  }
  /** play_moment (0072, 0352): the moment's version as the post shows it then, the play and its layers, and the plays above live then. A play on a character is on its cast-from post. */
  function playMoment(id: Id): PlayMoment | null {
    const play = acts.get(id);
    if (!play || !(play.kind === 'card' || play.kind === 'set' || play.kind === 'spring') || play.target === null || !(onPost(play) || play.payload.reach === 'character')) return null;
    const post = acts.get(play.target);
    if (!post || !isPost(post.kind)) return null;
    const m = moments.get(id);
    const version = m ? acts.get(m.version)! : edits(post).filter((e) => e.at <= play.at).at(-1) ?? post;
    return momentOf(play, post, version, m?.layers ?? [], play.at, m !== undefined);
  }
  /** spin_moment (0351): the post as it read when the spin was written; null for an id that is no spin, or a spin that names no post. */
  function spinMoment(id: Id): PlayMoment | null {
    const spin = acts.get(id);
    const m = spinMoments.get(id);
    if (!spin || spin.kind !== 'spin' || !m || spin.target === null) return null;
    return momentOf(acts.get(spin.target)!, acts.get(spin.payload.at as Id)!, acts.get(m.version)!, m.layers, spin.at, true);
  }
  /** The live rewind plays on each of these posts, as their views, latest played first, then by play id descending (thread_page's `rewinds`). */
  function rewindsOf(posts: readonly Id[]): Rewind[] {
    return playRows(new Set(posts)).filter((r) => r.kind !== '' && instance.cards.find((c) => c.key === r.kind)?.rewind !== undefined && onPost(r.act) && holdsPlace(r, now()))
      .sort((a, b) => b.act.at - a.act.at || (a.act.id < b.act.id ? 1 : a.act.id > b.act.id ? -1 : 0))
      .flatMap((r) => rewindView(r.act.id, false) ?? []);
  }
  /** The plays an account has released itself from, as "account play". */
  const releases = new Map<string, number>();
  /** The card plays an admin has ended (a `card_end` beside each, 0092): not in force, though the play and its layer stay. */
  const reversedPlays = new Set<Id>();
  /** The card plays whose first generation failed and were refunded (a row in card_write_refunds, 0149): over, as an ended play is, and public as `untaken`. */
  const untakenPlays = new Set<Id>();
  /** The pierce plays a cast named in `pierce.by`: spent, which is ended for every reader as `card_ended` has it (0149 and Cheap Shot's pierce migration). */
  const spentPierces = new Set<Id>();
  /** card_cut_at (0405): the earliest landed card Act that names `play` in its `cut` and that no admin has ended, or undefined. It reads the admin's end itself, as card_cut_at reads `card_end`. */
  const cutters = new Map<Id, Id[]>();
  const cutBy = (play: Id): ActRec | undefined => (cutters.get(play) ?? []).map((id) => acts.get(id)!).find((a) => !reversedPlays.has(a.id));
  /** card_ended (0149, 0405): ended by an admin, or over because it did not take, was spent as a pierce or was cut. Every reader of "in force" asks this. */
  const over = (play: Id): boolean => reversedPlays.has(play) || untakenPlays.has(play) || spentPierces.has(play) || cutBy(play) !== undefined;
  /** post_under (0348): the reply each play of a card that replies carried, by the play: the post it was played on and the reply, a post of the thread with a number of its own. Never edited; the end is the play's own. */
  const underPlays = new Map<Id, { parent: Id; reply: Id }>();
  /** A reply in force: the play that draws it under its parent, or undefined where the Act is no reply or its play is over. */
  const drawnBy = (reply: Id): { play: Id; parent: Id } | undefined => {
    for (const [play, u] of underPlays) if (u.reply === reply && !over(play)) return { play, parent: u.parent };
    return undefined;
  };
  /** What a refusal says of a play that is over because it did not take: the same plain words for every caller (0149), and no card named. */
  const DID_NOT_TAKE = 'That card didn\'t take, so there is nothing of it on this post.';
  /**
   * A play as the kept row of it reads (play_post, 0408; post_kinds, 0409): its kind (a card's key, '' for a back, which never names its card), the moment an event or its time ends it, whether it took, whether a back sprang, and how much it
   * has drawn (public reaction sums and the threads spun from it). In force while no event has ended it and its time is unset or ahead. `lockUntil` is when the lockout a back's spring started ends (play_post.lock_until, the owner's answer to #993): a back that
   * sprang into one stays up on the page until then, and stays over for the stack, the limit and the counts.
   */
  interface PlayRow { readonly act: ActRec; readonly kind: string; readonly over: boolean; readonly ends: number | null; readonly took: boolean; readonly sprung: boolean; readonly drawn: number; readonly lockUntil: number | null }
  const playRows = (posts: ReadonlySet<Id>): PlayRow[] => {
    const drawOf = new Map<Id, number>();
    for (const r of reactions) drawOf.set(r.act, (drawOf.get(r.act) ?? 0) + 1);
    for (const t of threads.values()) if (t.origin !== null) drawOf.set(t.origin, (drawOf.get(t.origin) ?? 0) + 1);
    const rows: PlayRow[] = [];
    for (const a of acts.values()) {
      if ((a.kind !== 'card' && a.kind !== 'set') || a.target === null || !posts.has(a.target)) continue;
      if (a.kind === 'set') {
        const f = faceDown.get(a.id);
        const lock = [...acts.values()].find((s) => s.kind === 'spring' && s.payload.set === a.id && s.payload.did === 'lockedOut' && typeof s.payload.until === 'string' && ![...acts.values()].some((e) => e.kind === 'card_end' && e.target === s.id));
        if (f) rows.push({ act: a, kind: '', over: f.sprung !== null || f.takenBack !== undefined, ends: f.endsAt, took: true, sprung: f.sprung !== null, drawn: drawOf.get(a.id) ?? 0, lockUntil: lock === undefined ? null : Date.parse(lock.payload.until as string) });
        continue;
      }
      const p = a.payload;
      let ends: number | null = typeof p.ends === 'string' ? Date.parse(p.ends) : null;
      const beyond = reachPlays.get(a.id);
      if (beyond !== undefined) ends = ends === null ? beyond.endsAt : Math.min(ends, beyond.endsAt);
      /* A drive play is in force while its drive is open: the latest play of the drive that is not over, and the card's span after it (play_row). */
      const rules = instance.cards.find((c) => c.key === p.card);
      if (rules?.drive && onPost(a) && p.caught === undefined) {
        const mates = [...acts.values()].filter((m) => m.kind === 'card' && m.target === a.target && m.payload.card === p.card && m.payload.caught === undefined && onPost(m)
          && (typeof m.payload.drive === 'string' ? m.payload.drive : m.id) === (typeof p.drive === 'string' ? p.drive : a.id));
        const open = mates.filter((m) => !over(m.id));
        const close = Math.max(...(open.length > 0 ? open : mates).map((m) => m.at)) + spanMs(rules.drive.lasts);
        ends = ends === null ? close : Math.min(ends, close);
      }
      rows.push({ act: a, kind: typeof p.card === 'string' ? p.card : '', over: over(a.id) || p.caught !== undefined || p.instant === true, ends, took: !untakenPlays.has(a.id), sprung: false, drawn: drawOf.get(a.id) ?? 0, lockUntil: null });
    }
    return rows;
  };
  const holdsPlace = (r: PlayRow, at: number): boolean => !r.over && (r.ends === null || r.ends > at);
  /** A play a stand-in can be and a count counts: a card, or a back that sprang (a back that ran out or was taken back unsprung is drawn and counted nowhere). */
  const counted = (r: PlayRow): boolean => r.kind !== '' || r.sprung;
  const newer = (a: PlayRow, b: PlayRow): number => b.act.at - a.act.at || b.act.order - a.act.order;
  const byDate = (a: ActRec, b: ActRec): number => a.at - b.at || a.order - b.order;
  /** The Acts beside plays: the springs and take-backs of the backs among them, then the `card_end` of each play and each spring (a lockout's spring is ended as a play is). */
  const ridersOf = (plays: readonly ActRec[]): { riders: ActRec[]; ends: ActRec[] } => {
    const sets = new Set(plays.filter((p) => p.kind === 'set').map((p) => p.id));
    const riders = [...acts.values()].filter((a) => (a.kind === 'spring' || a.kind === 'take_back') && typeof a.payload.set === 'string' && sets.has(a.payload.set)).sort(byDate);
    const named = new Set([...plays, ...riders].map((a) => a.id));
    const ends = [...acts.values()].filter((a) => (a.kind === 'card_end' || a.kind === 'open_gift') && a.target !== null && named.has(a.target)).sort(byDate);
    return { riders, ends };
  };
  /**
   * post_plays (0410), the one read of what a page draws for its posts and for an ORIGIN box (design, section 1): every play that holds a place, every back whose spring's lockout is still ahead, each kind's newest play and its most-drawn play (ties to the newest) whether it is over or
   * not, the springs and take-backs of the backs, the `card_end` of each, each once in the order of their dates; and a count for each kind. A back is one kind, '' to the rows and a null card to the reader, counted once sprung.
   */
  function postPlaysOf(posts: readonly Id[], at: number): PostPlaysRead {
    if (posts.length > 200) throw new Error('ask for at most 200 posts at a time');
    const rows = playRows(new Set(posts));
    const chosen = new Set<Id>();
    const kinds = new Map<string, { post: Id; card: string | null; all: number; took: number; list: PlayRow[] }>();
    for (const r of rows) {
      if (holdsPlace(r, at) || (r.lockUntil !== null && r.lockUntil > at)) chosen.add(r.act.id);
      if (!counted(r)) continue;
      const key = `${r.act.target}\0${r.kind}`;
      const k = kinds.get(key) ?? { post: r.act.target!, card: r.kind === '' ? null : r.kind, all: 0, took: 0, list: [] };
      k.all += 1;
      if (r.took) k.took += 1;
      k.list.push(r);
      kinds.set(key, k);
    }
    for (const k of kinds.values()) {
      chosen.add([...k.list].sort(newer)[0]!.act.id);
      chosen.add([...k.list].sort((a, b) => b.drawn - a.drawn || newer(a, b))[0]!.act.id);
    }
    const plays = [...chosen].map((id) => acts.get(id)!);
    const { riders, ends } = ridersOf(plays);
    const counts: KindCount[] = [...kinds.values()].sort((a, b) => (a.post < b.post ? -1 : a.post > b.post ? 1 : a.card === b.card ? 0 : a.card === null ? -1 : b.card === null ? 1 : a.card < b.card ? -1 : 1))
      .map((k) => ({ post: k.post, card: k.card, all: k.all, took: k.took }));
    return { plays: [...plays, ...riders, ...ends].sort(byDate).map(publicAct), counts };
  }
  /** kind_plays (0410): a post's plays of a kind (null for backs) that are not in force, newest first, strictly before the cursor, at most `size` clamped to 1..50, with what a row of the Lens's Who reads. */
  function kindPage(post: Id, card: string | null, before: { readonly at: string; readonly id: Id } | null, size: number): KindPage {
    const lim = Number.isFinite(size) ? Math.max(1, Math.min(50, Math.trunc(size))) : 20;
    const at = now();
    const cursor = before === null ? null : acts.get(before.id);
    const past = (r: PlayRow): boolean => before === null || (cursor != null ? r.act.at < cursor.at || (r.act.at === cursor.at && r.act.order < cursor.order) : r.act.at < Date.parse(before.at));
    const older = playRows(new Set([post])).filter((r) => r.kind === (card ?? '') && counted(r) && !holdsPlace(r, at) && past(r)).sort(newer);
    const shown = older.slice(0, lim);
    const { riders, ends } = ridersOf(shown.map((r) => r.act));
    const everyone = [...shown.map((r) => r.act), ...riders, ...ends];
    const ids = everyone.map((a) => a.id);
    const casters = [...new Set([...shown.map((r) => r.act), ...riders].flatMap((a) => (a.character === null ? [] : [a.character])))].sort();
    const last = shown.at(-1);
    return {
      plays: everyone.map(publicAct), tallies: core.tallies(ids), mine: core.myReactions(ids), spun: core.spunFromMany(shown.map((r) => r.act.id), Infinity), cast: core.characters(casters),
      next: older.length > lim && last !== undefined ? { at: iso(last.act.at), id: last.act.id } : null,
    };
  }
  const playOf = (id: Id) => { const a = acts.get(id); return a && a.kind === 'card' ? a : null; };

  /* ------------------------------------------------------------------ surfaces (0317, 0456) ---- */
  /**
   * A surface as the database's `surfaces` and `surface_coats` rows hold it (0456): each live draw's grid of coats in tenths (a cell is painted at 2 or more), the live list, and for each live wash the live draws it changed.
   * A wall's `covered` is the sum of its live draws' painted cells.
   */
  interface SurfaceRec { readonly grids: Map<Id, Coats>; live: Id[]; readonly washes: Map<Id, Id[]> }
  const surfaceRecs = new Map<Id, SurfaceRec>();
  /** Where each group of each draw is attached in each version of its post (`surface_places`, 0456): the attachment, or null once the group has fallen to its box spot. */
  const surfacePlaces = new Map<Id, Map<Id, Map<number, Attachment | null>>>();
  /** What a draw and a wash keep in their payloads that no reader is sent: the grid of coats (or the old cells) and a wash's takes. */
  const SERVER_KEYS = ['coats', 'cells', 'takes'] as const;
  /** The words `act` answers with when the version a draw names is none of its post's (supabase/functions/act/core.ts, NOT_THOSE_WORDS). */
  const NOT_THOSE_WORDS = 'That post\'s words aren\'t the ones you drew on. Reload it and tag again.';
  /** The words `act` answers with when a draw's declared frame is bigger than its post could be (core.ts, TOO_BIG_A_FRAME). */
  const TOO_BIG_A_FRAME = 'That tag is drawn bigger than this post. Reload it and tag again.';
  /** The line a draw of the old shape lays on each cell it set (0456: 2 coats). */
  const LEGACY_LINE = 20;
  const withoutKeys = <T extends Act>(a: T): T => {
    const drop = (p: Readonly<Record<string, unknown>>) => Object.fromEntries(Object.entries(p).filter(([k]) => !(SERVER_KEYS as readonly string[]).includes(k)));
    return { ...a, payload: drop(a.payload), currentPayload: drop(a.currentPayload) };
  };
  /** A draw's grid as the server lays it (surface_lay): its coats with a cell held below PAINTED (1 tenth) kept at 0, or for a draw of the old shape (no groups) 20 tenths on each cell it set (0456, surface_apply). */
  const layDraw = (payload: Readonly<Record<string, unknown>>, coats: string): Coats =>
    (Array.isArray(payload.groups) ? fromCoatString(coats).map((v) => (v < PAINTED ? 0 : v)) : legacyCoats(fromBits([...fromCoatString(coats)].map((v) => (v > 0 ? '1' : '0')).join('')), LEGACY_LINE));
  /** A stored draw's grid: its coats, or for one of the old shape its cells laid at 20 tenths. */
  const gridOfPayload = (payload: Readonly<Record<string, unknown>>): Coats => (typeof payload.coats === 'string' ? fromCoatString(payload.coats) : legacyCoats(fromBits(String(payload.cells)), LEGACY_LINE));
  /** The surface of a play of a card with one: opened with the play (open_surface), here the first time it is asked for. Null for any other Act. */
  function surfaceOf(play: Id): SurfaceRec | null {
    const p = playOf(play);
    if (!p || p.target === null || typeof p.payload.card !== 'string' || instance.cards.find((c) => c.key === p.payload.card)?.surface === undefined) return null;
    let s = surfaceRecs.get(play);
    if (!s) { s = { grids: new Map(), live: [], washes: new Map() }; surfaceRecs.set(play, s); }
    return s;
  }
  const coveredOf = (s: SurfaceRec): number => { let n = 0; for (const g of s.grids.values()) n += paintedCount(g); return n; };
  /** The id of a post's current version: its latest edit, or the post. */
  const versionOf = (post: ActRec): ActRec => edits(post).at(-1) ?? post;
  /** A version's words as the wall reads them: the text and the images the renderer draws, under the verdict that version holds. */
  const contentAt = (v: ActRec) => (hiddenVersions.has(v.id) ? contentOf('', forgedSet(undefined)) : contentOf(String(v.payload.body ?? ''), forgedSet(forgedList(v.payload))));
  /**
   * Where each group of a draw sits in the post's current version, as the act function works it out (core.ts, placesOfDraw): a group drawn on the current version is where it was drawn; one drawn on an older version is
   * mapped through the words' diff, null where its words were touched; a box group has no row; a version the post never had is refused. A version an admin hid keeps its row with no words (surface_version_pair reads acts_public),
   * so a group drawn on it, or on a post whose current version is hidden, is mapped against no words and its place is null, never refused.
   */
  function placesOfDraw(post: ActRec, payload: Readonly<Record<string, unknown>>): Answer<Map<number, Attachment | null>> {
    const groups = Array.isArray(payload.groups) ? payload.groups as unknown[] : [];
    const current = versionOf(post);
    const anchored: { grp: number; at: Attachment & { version: string } }[] = [];
    groups.forEach((g, grp) => {
      const at = typeof g === 'object' && g !== null ? (g as { anchor?: Attachment }).anchor : undefined;
      if (at !== undefined && at.kind !== 'box') anchored.push({ grp, at });
    });
    const placed = new Map<number, Attachment | null>();
    for (const { grp, at } of anchored) {
      const drawn = at.version === post.id ? post : edits(post).find((e) => e.id === at.version);
      if (!drawn) return refuse(NOT_THOSE_WORDS);
      placed.set(grp, drawn.id === current.id ? at : mapPlace(contentAt(drawn), contentAt(current), at));
    }
    return ok(placed);
  }
  /**
   * A draw's declared frame held to its post, as the act function holds it (core.ts, frameHeld; surface_frame_of, 0456): every version's words (a hidden one has none), the signature the post is shown with, its current poll
   * and the instance's reactions. A box taller than that could lay out at its width, or an image group wider than its box, is refused in TOO_BIG_A_FRAME; a frame the card sets itself (a stencil) and a spun thread's opening Act are not held.
   */
  function frameHeldOn(rules: CardRules, post: ActRec, payload: Readonly<Record<string, unknown>>): Answer<null> {
    const frame = rules.surface?.frameOf?.({ ...payload }) ?? null;
    if (frame === null || post.kind === 'spin') return ok(null);
    const versions = [post, ...edits(post)].map((v) => ({ body: hiddenVersions.has(v.id) ? '' : String(v.payload.body ?? ''), forged: forgedSet(forgedList(v.payload)) }));
    const shown = shownAuthor(post, false);
    const poll = currentPoll(post.id);
    const problem = frameProblem({
      versions, signature: shown === null ? '' : characters.get(shown)?.signature ?? '',
      poll: poll ? { question: String(poll.payload.question ?? ''), options: (poll.payload.options as unknown[] ?? []).map(String) } : null,
      reactions: instance.reactions.length,
    }, frame);
    return problem === null ? ok(null) : refuse(TOO_BIG_A_FRAME);
  }
  const placesIn = (draw: Id, version: Id): { grp: number; place: Attachment | null }[] =>
    [...(surfacePlaces.get(draw)?.get(version) ?? [])].map(([grp, place]) => ({ grp, place })).sort((x, y) => x.grp - y.grp);
  /** surface_prune (0456): the live list once the draws with no grid have gone; a wash stays while a draw it changed is alive. */
  function prune(s: SurfaceRec): void {
    s.live = s.live.filter((id) => s.grids.has(id) || (s.washes.get(id) ?? []).some((d) => s.grids.has(d)));
    for (const w of [...s.washes.keys()]) if (!s.live.includes(w)) s.washes.delete(w);
  }
  /* The one way a draw and a wash change a surface, for the write and for a rewind's replay alike (surface_apply): a draw with nothing painted takes no place; a wash takes each draw it names down, and a draw left with nothing goes. */
  function applyDraw(s: SurfaceRec, id: Id, grid: Coats): void {
    if (paintedCount(grid) > 0) { s.grids.set(id, grid); s.live = [...s.live, id]; }
  }
  function applyWash(s: SurfaceRec, id: Id, takes: readonly { readonly draw: Id; readonly takes: string }[]): void {
    const touched: Id[] = [];
    for (const t of takes) {
      const had = s.grids.get(t.draw);
      if (!had) continue;
      const next = minusCoats(had, fromCoatString(t.takes));
      if (next.every((v, i) => v === had[i])) continue;
      touched.push(t.draw);
      if (paintedCount(next) === 0) s.grids.delete(t.draw); else s.grids.set(t.draw, next);
    }
    if (touched.length > 0) { s.live = [...s.live, id]; s.washes.set(id, touched); }
    prune(s);
  }
  /** What the wash's `validateWash` is shown of the live draws: each one's payload, as `surface_acts` gives it. */
  const liveDraws = (s: SurfaceRec): ReadonlyMap<Id, unknown> => new Map(s.live.filter((id) => s.grids.has(id)).map((id) => [id, withoutKeys(publicAct(acts.get(id)!)).payload]));
  /**
   * draw_on_surface and wash_surface (0456), in the order they refuse: the character, the wall, the lock, then the limits; a draw alone is held to them. A draw's grid is its coats (a draw of the old shape lays
   * 20 tenths on each cell it set), costs its painted cells against the wall's limit and its place in the live count, and writes its groups' places against the post's current version. A wash takes each live draw
   * it names down by its takes, and a draw left with nothing painted goes with its washes.
   */
  function writeSurface(kind: 'draw' | 'wash', play: Id, character: Id, input: unknown): Answer<SurfaceWritten> {
    const account = me();
    if (!account) return refuse('sign in to act');
    const p = playOf(play);
    const rules = p && typeof p.payload.card === 'string' ? instance.cards.find((c) => c.key === p.payload.card) : undefined;
    const author = p?.target == null ? undefined : acts.get(p.target)?.character;
    if (kind === 'wash') {
      /* The post's own player answers for the mask that wrote it, retired or not (0038); every other case is acting()'s. */
      const mine = characters.get(character);
      if (!(author === character && mine !== undefined && mine.owner === account.id && mine.debutedAt !== null)) {
        const c = acting(character);
        if (isRefusal(c)) return c;
      }
    } else {
      const c = acting(character);
      if (isRefusal(c)) return c;
    }
    const s = rules?.surface === undefined ? null : surfaceOf(play);
    if (!p || !rules || !s || author === undefined) return refuse('there is no wall on that post');
    if (kind === 'wash' && author !== character) return refuse('only the post\'s author washes what is on it');
    if (reversedPlays.has(play)) return refuse('an admin ended that card');
    if (untakenPlays.has(play)) return refuse(DID_NOT_TAKE);
    const post = acts.get(p.target!)!;
    const drawn = kind === 'draw' ? decideDraw(rules, settings, input) : null;
    const washed = kind === 'wash' ? decideWash(rules, settings, input, liveDraws(s)) : null;
    const decided = drawn ?? washed!;
    if (!decided.ok) return refuse(decided.why);
    const written = uuid();
    const sent = Object.fromEntries(Object.entries(decided.value.payload).filter(([k]) => !['cells', 'coats', 'takes', 'uncovered', 'cut'].includes(k)));
    let payload: Record<string, unknown>;
    let places = new Map<number, Attachment | null>();
    let grid: Coats | null = null;
    let kept: { draw: Id; takes: string }[] = [];
    let cut: { draw: Id; took: number }[] = [];
    if (drawn?.ok) {
      const legacy = !Array.isArray(sent.groups);
      grid = layDraw(sent, drawn.value.coats);
      const painted = paintedCount(grid);
      const covered = coveredOf(s);
      const most = drawn.value.most;
      if (painted > 0 && covered + painted > most) {
        return refuse(`this wall is ${Math.floor(covered / 100)}% covered, and its limit is ${Math.floor(most / 100)}%; this tag would take it to ${Math.ceil((covered + painted) / 100)}%`);
      }
      const mostLive = rules.surface!.mostLive;
      if (painted > 0 && s.grids.size + 1 > mostLive) return refuse(`This wall is full: it holds ${mostLive} tags. It has room again when its author washes one off.`);
      const where = placesOfDraw(post, sent);
      if (isRefusal(where)) return where;
      const held = frameHeldOn(rules, post, sent);
      if (isRefusal(held)) return held;
      places = where.value;
      payload = legacy ? { ...sent, cells: [...grid].map((v) => (v > 0 ? '1' : '0')).join('') } : { ...sent, coats: drawn.value.coats };
    } else {
      /* Each live draw a wash names, and the cells that went from painted to clean (surface_apply): what changes nothing is left out, and the Act keeps the takes that changed something. */
      for (const t of washed!.ok ? washed!.value.takes : []) {
        const had = s.grids.get(t.draw);
        if (!had) continue;
        const next = minusCoats(had, fromCoatString(t.takes));
        if (next.every((v, i) => v === had[i])) continue;
        kept.push(t);
        const took = paintedCount(had) - paintedCount(next);
        if (took > 0) cut.push({ draw: t.draw, took });
      }
      payload = { ...sent, takes: kept, uncovered: cut.reduce((n, c) => n + c.took, 0), cut };
    }
    const rec = write({ id: written, character, kind, thread: p.thread, target: play, payload });
    if (kind === 'draw') {
      if (grid !== null) applyDraw(s, written, grid);
      if (places.size > 0 || Array.isArray(sent.groups)) surfacePlaces.set(written, new Map([[versionOf(post).id, places]]));
    } else applyWash(s, written, kept);
    if (kind === 'draw') sendAlerts(rec);
    const covered = coveredOf(s);
    send(`thread:${p.thread}`, 'surface', () => { for (const l of [...(threadListeners.get(p.thread) ?? [])]) l.onSurface?.(play, covered); });
    return ok({ ...withoutKeys(publicAct(rec)), covered, live: [...s.live] });
  }
  /** surface_acts (0456): a play's live draws and washes, oldest first, each draw with its own painted cells and where its groups are in the post's current version; null where the play has no surface. */
  function surfaceActs(play: Id): SurfaceActs | null {
    const s = surfaceOf(play);
    if (!s) return null;
    const post = acts.get(playOf(play)!.target!)!;
    const shown = s.live.map((id): SurfaceAct => {
      const a = withoutKeys(publicAct(acts.get(id)!));
      return a.kind === 'draw' ? { ...a, share: paintedCount(s.grids.get(id)!), places: placesIn(id, versionOf(post).id) } : a;
    });
    const older = [...acts.values()].filter((a) => a.kind === 'draw' && a.target === play && !s.live.includes(a.id)).length;
    return { covered: coveredOf(s), acts: shown, older };
  }
  /**
   * `my_draws` and `my_walls_drawn_on` (0317) for an account, as the views read them: the account's characters' draws and the washes that cut them (not by the account's own washer), and the draws and washes on
   * walls on the account's own posts (not the account's own characters' draws). Newest first is the log's: the caller sorts.
   */
  function surfaceLog(account: Id): { readonly draws: { ms: number; order: number; r: SurfaceLogRow }[]; readonly walls: { ms: number; order: number; r: SurfaceLogRow }[] } {
    const owns = (character: Id | null, a: ActRec): boolean => heldThen(account, character, a);
    /* A cut row's `character` is the washer as the post shows its author (my_draws, 0357): the stand-in while an author veil is up on the wall's post. */
    const row = (a: ActRec, kind: SurfaceLogRow['kind'], play: Id, mine: Id, cells: number) => ({ ms: a.at, order: a.order, r: { act: a.id, kind, play, post: playOf(play)!.target!, character: (kind === 'cut' ? shownAuthor(a) : null) ?? a.character!, mine, at: iso(a.at), cells } satisfies SurfaceLogRow });
    const onSurface = (a: ActRec): boolean => (a.kind === 'draw' || a.kind === 'wash') && a.target !== null && a.character !== null && surfaceRecs.has(a.target) && playOf(a.target) !== undefined;
    const draws: { ms: number; order: number; r: SurfaceLogRow }[] = [];
    const walls: { ms: number; order: number; r: SurfaceLogRow }[] = [];
    const all = [...acts.values()].filter(onSurface);
    for (const a of all) {
      const play = a.target!;
      const author = acts.get(playOf(play)!.target ?? '')?.character ?? null;
      if (a.kind === 'draw') {
        if (owns(a.character, a)) draws.push(row(a, 'draw', play, a.character!, paintedCount(gridOfPayload(a.payload))));
        else if (owns(author, a)) walls.push(row(a, 'draw', play, author!, paintedCount(gridOfPayload(a.payload))));
        continue;
      }
      if (owns(author, a)) walls.push(row(a, 'wash', play, author!, typeof a.payload.uncovered === 'number' ? a.payload.uncovered : 0));
      if (owns(a.character, a)) continue;
      /* One row for each of the account's characters whose draws it cut, with the cells of theirs it took. */
      const cut = Array.isArray(a.payload.cut) ? a.payload.cut as { draw: Id; took: number }[] : [];
      const by = new Map<Id, number>();
      for (const c of cut) { const drawer = acts.get(c.draw)?.character; if (drawer && owns(drawer, a)) by.set(drawer, (by.get(drawer) ?? 0) + c.took); }
      for (const [drawer, cells] of by) draws.push(row(a, 'cut', play, drawer, cells));
    }
    return { draws, walls };
  }
  /** thread_page's `surfaces`: for each surface play among the page's plays, its covered cells and its live Acts' ids, never a stroke or an owner. */
  const surfacesOn = (plays: readonly Act[]): Readonly<Record<Id, SurfaceNow>> => Object.fromEntries(plays.flatMap((a): [Id, SurfaceNow][] => {
    const s = a.kind === 'card' ? surfaceOf(a.id) : null;
    return s ? [[a.id, { covered: coveredOf(s), live: [...s.live] }]] : [];
  }));

  /* The player's log: the settlements' ledger with its shares, every wallet event and the card ledger, each by account (0003, 0006, 0034). */
  interface SettlementRec { readonly id: number; readonly startsAt: number; readonly endsAt: number; readonly sharesKept: boolean; readonly multiplier?: number; readonly lines: readonly (LedgerLine & { readonly account: Id })[] }
  interface LedgerLine { readonly character: Id; readonly reason: string; readonly amount: number; readonly params?: Readonly<Record<string, number | string>>; readonly shares: readonly LogShare[] }
  const settlements: SettlementRec[] = [];
  const walletEvents: { readonly account: Id; readonly order: number; readonly event: WalletEvent; readonly ms: number }[] = [];
  const packLedger: { readonly account: Id; readonly order: number; readonly ms: number; event: PackEvent }[] = [];
  /** A welcome pack not yet opened: the cards it holds, which no read shows until it is opened (`packs.contents`, read by no one before). */
  /** Who opened each pack: the holder at the time, which a later trade does not change. */
  const openedBy = new Map<Id, Id>();
  const sealed = new Map<Id, { readonly account: Id; readonly contents: readonly string[] }>();
  /* A pack as my_packs answers `account` (0486): its buyer reads the row; another account it reached by trade (it holds it, or opened it) reads its kind and the first instant of the month it was bought (UTC),
     `traded`, at no price, and its cards only when it opened it; a buyer reads no cards of a pack another account opened. Its `ms` is that month's, so the log pages it where the database does. Undefined for an account the pack never reached. */
  const monthStart = (ms: number): number => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
  const packAs = (e: (typeof packLedger)[number], account: Id): { readonly ms: number; readonly order: number; readonly event: PackEvent } | undefined => {
    const opener = openedBy.get(e.event.pack);
    /* The buyer's own row, but for a pack another account opened after a trade: its cards and its opening are the opener's, as in my_packs. */
    if (e.account === account) return opener === undefined || opener === account ? e : { ...e, event: { ...e.event, contents: [], openedAt: null } };
    if (sealed.get(e.event.pack)?.account !== account && opener !== account) return undefined;
    const ms = monthStart(e.ms);
    return { ms, order: e.order, event: { ...e.event, price: 0, repriced: false, at: iso(ms), source: 'traded', contents: opener === account ? e.event.contents : [], openedAt: opener === account ? e.event.openedAt : null } };
  };
  const cardLedger: { readonly account: Id; readonly order: number; readonly event: CardEvent; readonly ms: number }[] = [];
  let logOrder = 0;
  const recordWallet = (account: Id, at: number, e: Omit<WalletEvent, 'at'>) => { walletEvents.push({ account, order: ++logOrder, ms: at, event: { ...e, at: iso(at) } }); if (e.settlement === null) sendSelf(account); };
  /*
   * The Vending Machine's slots (machine_slots, 0139_machine.sql), seeded from the instance in its order and changed only by `seed.slot`, as the
   * database keeps an admin's choices. Their ids are their own count, so the ids of everything else are as they were. A pack is rolled with a
   * fixed-seed generator: the fake is deterministic, and a test that wants other cards seeds the hand.
   */
  interface SlotRec { readonly id: Id; position: number; readonly item: Slot['item']; availability: 'onSale' | 'soldOut' | 'hidden'; price: number; move: SlotMove | null }
  const slotRecs: SlotRec[] = instance.machine.map((m, i): SlotRec => ({ id: `00000000-0000-4000-9000-${(i + 1).toString(16).padStart(12, '0')}`, position: i + 1, item: m.item, availability: m.availability, price: m.price, move: null }));
  let rolls = 0x9e3779b9;
  const random = (): number => { rolls = (rolls + 0x6d2b79f5) | 0; let t = Math.imul(rolls ^ (rolls >>> 15), 1 | rolls); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rarityOf = (item: Slot['item']): Slot['rarity'] => ('card' in item ? instance.cards.find((c) => c.key === item.card)?.rarity ?? null : null);
  /** What admin_machine says of a slot's item: a card the instance no longer lists is out of print, and says which card it became or that it was withdrawn; a pack kind it no longer lists is out of print. */
  const slotRetirement = (item: Slot['item']): Pick<AdminSlot, 'retired' | 'became' | 'withdrawn'> => {
    if ('card' in item) {
      const listed = instance.cards.find((c) => c.key === item.card);
      const went = wentTo(item.card);
      return { retired: listed?.retired === true || went !== null, became: went && 'became' in went ? went.became : null, withdrawn: went !== null && 'refund' in went };
    }
    return { retired: !instance.packs.some((p) => p.key === item.pack), became: null, withdrawn: false };
  };
  const machine = (): Slot[] => slotRecs.filter((r) => r.availability !== 'hidden').sort((x, y) => x.position - y.position).map((r): Slot => ({
    id: r.id, position: r.position, item: r.item, rarity: rarityOf(r.item), availability: r.availability as Slot['availability'], price: r.price, move: r.move,
  }));
  /** A price as the server's refusals say it: hundredths of an orb as orbs (`orbs`, 0139). */
  const orbsOf = (hundredths: number): string => (hundredths / 100).toFixed(2);
  /** What is wrong with a slot's availability and price (`machine_apply_slot`, 0141), in the server's words, and which of the two. */
  function slotWords(availability: unknown, price: unknown): { readonly error: string; readonly field: 'availability' | 'price' } | null {
    if (availability !== 'onSale' && availability !== 'soldOut' && availability !== 'hidden') return { error: 'a slot is on sale, sold out or hidden', field: 'availability' };
    if (typeof price !== 'number' || !Number.isInteger(price) || price < 1) return { error: 'a price is at least 0.01', field: 'price' };
    if (price > 100000000) return { error: 'a price is at most 1000000.00', field: 'price' };
    return null;
  }
  /** The availability and price an admin sees on a slot: a Pull's sold out and a Boss's price are the Boss's, not the admin's. */
  const adminAvailability = (r: SlotRec): SlotRec['availability'] => (r.move?.kind === 'pullSlot' && r.availability === 'soldOut' ? 'onSale' : r.availability);
  const adminPrice = (r: SlotRec): number => (r.move ? r.move.was : r.price);
  /** Writes what an admin changed on a slot, and only what changed, so a Boss's move over it stays. True where a pack just left sale. */
  function applySlot(rec: SlotRec, availability: SlotRec['availability'], price: number): boolean {
    const was = adminAvailability(rec);
    if (availability !== was) rec.availability = availability;
    if (price !== adminPrice(rec)) {
      rec.price = price;
      if (rec.move) rec.move = { ...rec.move, was: price };
    }
    return 'pack' in rec.item && was === 'onSale' && availability !== 'onSale';
  }
  /** `card_in_open_pack` (0139): whether a pack on sale can still give the card. */
  function cardInOpenPack(card: string): boolean {
    const rules = instance.cards.find((c) => c.key === card);
    const rarity = rules?.rarity;
    /* A card the instance withholds is never rolled (roll_pack, 0149; packOdds), so no pack can give it. */
    if (!rules || !rarity || withheld(rules, instance.settings)) return false;
    return slotRecs.some((r) => {
      if (!('pack' in r.item) || r.availability !== 'onSale') return false;
      const key = r.item.pack;
      const pack = instance.packs.find((p) => p.key === key);
      if (pack === undefined) return false;
      if (isFixed(pack)) return pack.contents.includes(card);
      return !(pack.leaves ?? []).includes(card) && pack.pulls.some((pull) => rarity in pull.weights);
    });
  }
  /** After a pack leaves sale: ends, as reversed by the admin, every Pull whose card is then in no pack on sale. Returns how many. */
  function endUnfloored(): number {
    let ended = 0;
    for (const r of [...slotRecs].sort((x, y) => x.position - y.position)) {
      const m = r.move;
      if (!m || m.kind !== 'pullSlot' || !('card' in r.item) || cardInOpenPack(r.item.card)) continue;
      const a = acts.get(m.act);
      if (a && a.kind === 'move' && !moveEnds.has(m.act)) {
        moveEnds.set(m.act, { why: 'reversed', by: 'admin', at: now() });
        write({ character: null, kind: 'move_end', thread: a.thread, target: m.act, payload: endPayload(a, 'reversed', 'admin') });
      }
      r.availability = adminAvailability(r);
      r.move = null;
      ended += 1;
    }
    return ended;
  }
  /** `slot_for_sale` (0139): the slot as the machine shows it now, from the slot alone and in the same words for every caller, or a refusal. */
  function slotForSale(shown: Slot, wants: 'card' | 'pack'): SlotRec | Refusal {
    const seen = slotRecs.find((r) => r.id === shown.id && r.availability !== 'hidden');
    if (!seen) return refuse('the machine has no such slot');
    if (wants === 'card' && 'card' in seen.item) {
      const sold = instance.cards.find((c) => c.key === (seen.item as { card: string }).card);
      if (sold && withheld(sold, instance.settings)) return refuse(OLD_VOICE_OFF);
    }
    if (wants === 'card' && !('card' in seen.item)) return refuse('this slot sells a pack, not a card');
    if (wants === 'pack' && !('pack' in seen.item)) return refuse('this slot sells a card, not a pack');
    if (seen.availability === 'soldOut') return refuse('this slot is sold out');
    if (shown.price !== seen.price) return refuse(`the price is now ${orbsOf(seen.price)}, not ${orbsOf(shown.price)}`);
    return seen;
  }
  /** Whether a purchase is at a price the Boss moved: a Reprice in force whose result is not the admin's price (as buy_card and buy_pack, 0139, write it). */
  const movedPrice = (seen: SlotRec): boolean => seen.move?.kind === 'repriceSlot' && seen.price !== seen.move.was;
  const recordCard = (account: Id, at: number, e: Omit<CardEvent, 'at'>) => { cardLedger.push({ account, order: ++logOrder, ms: at, event: { ...e, at: iso(at) } }); sendSelf(account); };

  /** A value with every object's keys in order, so two equal JSON values stringify alike. */
  const sortedKeys = (v: unknown): unknown => Array.isArray(v) ? v.map(sortedKeys) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, sortedKeys(x)])) : v;

  function saveEffect(play: Id, character: Id, state: Readonly<Record<string, unknown>>): Answer<{ play: Id; savedAt: string }> {
    const bad = request({ action: 'saveEffect', character, play, state });
    if (bad) return bad;
    const played = playOf(play);
    const mine = characters.get(character);
    /* The post's own player answers for the mask that wrote it, retired or not (0038); every other case is acting()'s. */
    const author = played !== null && acts.get(played.target!)?.character === character && mine !== undefined && mine.owner === me()?.id && mine.debutedAt !== null;
    if (!author) {
      const c = acting(character);
      if (isRefusal(c)) return c;
    }
    if (!played) return refuse('there is no such card on a post');
    if (acts.get(played.target!)?.character !== character) return refuse('only the post\'s author saves what is on it');
    if (reversedPlays.has(play)) return refuse('an admin ended that card');
    if (untakenPlays.has(play)) return refuse(DID_NOT_TAKE);
    /* A final clear stays: the card says its saved state clears the play for every version (drawsEffect.final), and nothing saves over it. */
    const rule = instance.cards.find((c) => c.key === acts.get(play)!.payload.card)?.drawsEffect;
    if (rule?.final === true && rule.cleared?.(effects.get(play)?.state) === true) {
      /* An exact repeat of the kept state is a quiet success that changes nothing. */
      const kept = effects.get(play)!;
      if (JSON.stringify(sortedKeys(kept.state)) === JSON.stringify(sortedKeys(state))) return ok({ play, savedAt: iso(kept.at) });
      return refuse('that effect was cleared for good, and stays cleared');
    }
    const at = now();
    effects.set(play, { state, at });
    send(`thread:${played.thread}`, 'effect', () => { for (const l of [...(threadListeners.get(played.thread) ?? [])]) l.onEffect?.(play, iso(at)); });
    return ok({ play, savedAt: iso(at) });
  }

  function releaseEffect(play: Id): Answer<{ play: Id; releasedAt: string }> {
    const account = me();
    if (!account) return refuse('sign in to act');
    if (!playOf(play)) return refuse('there is no such card on a post');
    if (reversedPlays.has(play)) return refuse('an admin ended that card');
    if (untakenPlays.has(play)) return refuse(DID_NOT_TAKE);
    /* Kept from the first release. */
    const key = `${account.id} ${play}`;
    if (!releases.has(key)) releases.set(key, now());
    return ok({ play, releasedAt: iso(releases.get(key)!) });
  }

  /**
   * What a wallet debit refuses, in the words of `wallet_spend` (0006_cards.sql): the amounts are hundredths, as the server says them.
   * Returns the balance left, or the refusal.
   */
  function spend(account: AccountRec, amount: number, what: 'purchase' | 'play' | 'report' | 'appeal' | 'bribe', ref: Id | null): number | Refusal {
    const short = covers(account, amount);
    if (short) return short;
    /* As wallet_spend: a price of nothing moves nothing, and writes no event. */
    if (amount === 0) return account.wallet;
    account.wallet -= amount;
    recordWallet(account.id, stamp ?? now(), { settlement: null, kind: what, change: -amount, overflow: 0, floored: 0, balanceAfter: account.wallet, ref });
    return account.wallet;
  }
  /** A price going back (`refund_report`, an overturned appeal): the wallet and its event, as the server writes them. */
  function giveBack(account: AccountRec, amount: number, ref: Id): number {
    if (amount === 0) return 0;
    /* As wallet_move: the wallet holds at most its cap, and the event records what moved. */
    const after = Math.min(settings.walletCap, account.wallet + amount);
    const moved = after - account.wallet;
    recordWallet(account.id, stamp ?? now(), { settlement: null, kind: 'refund', change: moved, overflow: amount - moved, floored: 0, balanceAfter: after, ref });
    account.wallet = after;
    return moved;
  }
  /** The reports whose judgment failed and were refunded: they do not count toward the day's quota (open_report). */
  const refundedReports = new Map<Id, ReportRefund>();
  /** The appeals whose judgment failed and were refunded: the punishment can be appealed again. */
  const refundedAppeals = new Set<Id>();
  /** `wallet_spend`'s refusal of a price the wallet does not hold, or nothing. */
  const covers = (account: AccountRec, amount: number): Refusal | null => (account.wallet < amount ? refuse(`that costs ${orbsOf(amount)}, and your wallet holds ${orbsOf(account.wallet)}`) : null);

  /** `buy_card` (0139_machine.sql): the slot's card at the price the screen showed, from the settled wallet, and one more of it in the hand. */
  function buyCard(shown: Slot): Answer<Bought> {
    const bad = request({ action: 'buyCard', slot: shown.id, price: shown.price });
    if (bad) return bad;
    const account = me()!;
    const seen = slotForSale(shown, 'card');
    if (isRefusal(seen)) return seen;
    const card = (seen.item as { card: string }).card;
    const left = spend(account, seen.price, 'purchase', null);
    if (typeof left !== 'number') return left;
    account.cards[card] = (account.cards[card] ?? 0) + 1;
    recordCard(account.id, stamp ?? now(), { card, kind: 'bought', act: null, price: seen.price, ...(movedPrice(seen) ? { repriced: true } : {}) });
    return ok({ card, balance: left, held: account.cards[card]! });
  }

  /** `buy_pack` (0139_machine.sql): the same checks, then the roll; the cards it gave, in pull order, are in the hand. */
  function buyPack(shown: Slot): Answer<Opened> {
    const bad = request({ action: 'buyPack', slot: shown.id, price: shown.price });
    if (bad) return bad;
    const account = me()!;
    const seen = slotForSale(shown, 'pack');
    if (isRefusal(seen)) return seen;
    const pack = instance.packs.find((p) => p.key === (seen.item as { pack: string }).pack);
    if (!pack) return refuse('the machine has no such slot');
    const contents = rollPack(pack, instance.cards, instance.settings, random);
    const left = spend(account, seen.price, 'purchase', null);
    if (typeof left !== 'number') return left;
    for (const card of contents) account.cards[card] = (account.cards[card] ?? 0) + 1;
    /* The pack's row and one pulled row per card, in pull order, at the purchase's instant, as buy_pack writes them. */
    const made = uuid();
    const at = stamp ?? now();
    packLedger.push({ account: account.id, order: ++logOrder, ms: at, event: { pack: made, kind: pack.key, price: seen.price, repriced: movedPrice(seen), contents, at: iso(at), source: 'bought', openedAt: iso(at) } });
    for (const card of contents) recordCard(account.id, at, { card, kind: 'pulled', act: null, pack: made, packKind: pack.key, packSource: 'bought', price: 0 });
    return ok({ pack: made, contents, balance: left });
  }

  /** `open_pack` (0377): the caller's own sealed pack, opened. A pack that is not the caller's and one that does not exist are refused alike. */
  function openPack(pack: Id): Answer<Unsealed> {
    sweepOffers();
    const account = me();
    if (!account) return refuse('sign in to act');
    const held = sealed.get(pack);
    const entry = packLedger.find((e) => e.event.pack === pack);
    /* The holder is whoever the pack was bought by or traded to (`sealed`'s account); an open pack is its buyer's. */
    /* A pack in an open offer, or traded away, is no pack of the caller's: the words of one that is not there. Only the holder who opened it is told it is open. */
    if (!entry || (held ? held.account : entry.event.openedAt !== null ? openedBy.get(pack) ?? entry.account : null) !== account.id) return refuse('there is no such pack');
    if (!held) return refuse('this pack is already open');
    const at = stamp ?? now();
    sealed.delete(pack);
    openedBy.set(pack, account.id);
    /* As open_pack: a renamed card is pulled under its new key; a withdrawn one is a `withdrawn` row with its refund and no copy, and the answer says which index it was. */
    const contents: string[] = [];
    const refunds: { index: number; refund: number }[] = [];
    let refunded = 0;
    /* As my_card_ledger (0486): a pack the opener did not buy came by trade, and how its buyer came by it is the buyer's. */
    const from = entry.account === account.id ? entry.event.source : 'traded';
    held.contents.forEach((card, index) => {
      const went = wentTo(card);
      if (went && 'refund' in went) {
        contents.push(card);
        refunds.push({ index, refund: went.refund });
        refunded += went.refund;
        recordCard(account.id, at, { card, kind: 'withdrawn', act: null, pack, packKind: entry.event.kind, packSource: from, price: went.refund });
        return;
      }
      const key = went ? went.became : card;
      contents.push(key);
      account.cards[key] = (account.cards[key] ?? 0) + 1;
      recordCard(account.id, at, { card: key, kind: 'pulled', act: null, pack, packKind: entry.event.kind, packSource: from, price: 0 });
    });
    withdrawal(account, refunded, at);
    entry.event = { ...entry.event, contents, openedAt: iso(at) };
    return ok({ pack, kind: entry.event.kind, contents, refunds });
  }

  /* ---------------------------------------------------------------- the Trading Post ---- */
  /*
   * Offers in memory, with the refusals the database raises (supabase/migrations/0484_trade_moves.sql) in its words and the rules' (engine/rules/trades.ts): a post sets its give side aside (a card or a gear leaves the hand, a pack leaves
   * `sealed`), and every end returns it or hands it to the taker. An offer past its time is swept lazily, at the start of each trade call. A taker is never read by an answer.
   */
  interface OfferRec {
    readonly id: Id; readonly account: Id; readonly order: number; readonly postedAt: number; readonly endsAt: number;
    readonly give: readonly ({ readonly item: 'card'; readonly card: string; readonly n: number } | { readonly item: 'gear'; readonly gear: string; readonly n: number } | { readonly item: 'pack'; readonly pack: Id; readonly kind: string; readonly at: string; readonly contents: readonly string[] })[];
    readonly want: readonly WantLine[];
    end: null | { readonly how: 'taken' | 'withdrawn' | 'expired' | 'closed'; readonly at: number; readonly taker: Id | null; readonly picks: readonly (readonly TradePick[])[] };
  }
  const offers: OfferRec[] = [];
  const month = (iso: string) => iso.slice(0, 7);
  const cardRules = (key: string) => instance.cards.find((c) => c.key === key);
  const traded = (item: Parameters<NonNullable<Parameters<typeof offerProblem>[3]['name']>>[0]): string => (item.item === 'card' ? cardRules(item.card)?.name : item.item === 'gear' ? instance.gear.find((g) => g.key === item.gear)?.name : undefined)
    ?? (item.item === 'card' ? item.card : item.item === 'gear' ? item.gear : 'pack' in item ? item.pack : item.kind);
  /** What an account holds free to trade: cards (a kept card never), gear the account's characters do not wear, and sealed packs. */
  function holdingsOf(account: AccountRec): Holdings {
    const worn = (g: string) => [...characters.values()].filter((c) => c.owner === account.id).reduce((n, c) => n + c.outfit.filter((o) => o.gear === g).length, 0);
    return {
      cards: Object.entries(account.cards).flatMap(([card, count]) => { const r = cardRules(card); return r && count > 0 && kindOfPlay(r) !== 'keep' ? [{ card, alignment: r.alignment, play: kindOfPlay(r) as 'cast' | 'set' | 'use', rarity: r.rarity, count }] : []; }),
      gear: Object.entries(account.gear).flatMap(([gear, held]) => { const r = instance.gear.find((g) => g.key === gear); const count = held - worn(gear); return r && count > 0 ? [{ gear, rarity: r.rarity, count }] : []; }),
      packs: packLedger.filter((e) => sealed.get(e.event.pack)?.account === account.id).map((e) => ({ id: e.event.pack, kind: e.event.kind, boughtAt: e.event.at })),
    };
  }
  const openOffer = (o: OfferRec) => o.end === null && o.endsAt > (stamp ?? now());
  /** Return an offer's give side to its offerer, or hand it to `to` (the taker). */
  function release(o: OfferRec, to: Id): void {
    const account = accounts.get(to)!;
    for (const l of o.give) {
      if (l.item === 'card') account.cards[l.card] = (account.cards[l.card] ?? 0) + l.n;
      else if (l.item === 'gear') account.gear[l.gear] = (account.gear[l.gear] ?? 0) + l.n;
      else sealed.set(l.pack, { account: to, contents: l.contents });
    }
  }
  function sweepOffers(): void {
    const at = stamp ?? now();
    for (const o of offers) if (o.end === null && o.endsAt <= at) { release(o, o.account); o.end = { how: 'expired', at: o.endsAt, taker: null, picks: [] }; }
  }
  const shownGive = (o: OfferRec): TradeShown[] => o.give.map((l): TradeShown => (l.item === 'pack' ? { item: 'pack', kind: l.kind, month: month(l.at), n: 1 } : l.item === 'card' ? { item: 'card', card: l.card, n: l.n } : { item: 'gear', gear: l.gear, n: l.n }));
  /** What a taker gave, one entry for each card, gear, or kind and month of pack, in the order of the first line it filled; copies of one thing are summed. */
  function shownPicks(picks: readonly (readonly TradePick[])[]): TradeShown[] {
    const out = new Map<string, TradeShown>();
    for (const line of picks) for (const p of line) {
      const shown: TradeShown = p.item === 'pack' ? (() => { const e = packLedger.find((x) => x.event.pack === p.pack)!; return { item: 'pack' as const, kind: e.event.kind, month: month(e.event.at), n: 1 }; })() : p.item === 'card' ? { item: 'card', card: p.card, n: p.n } : { item: 'gear', gear: p.gear, n: p.n };
      const key = shown.item === 'pack' ? `pack ${shown.kind} ${shown.month}` : shown.item === 'card' ? `card ${shown.card}` : `gear ${shown.gear}`;
      const had = out.get(key);
      out.set(key, had ? { ...had, n: had.n + shown.n } as TradeShown : shown);
    }
    return [...out.values()];
  }
  const cursorOf = (o: { readonly postedAt: number; readonly id: Id }): TradeCursor => ({ at: iso(o.postedAt), id: o.id });
  const newestFirst = (a: { readonly postedAt: number; readonly id: Id }, b: { readonly postedAt: number; readonly id: Id }) => b.postedAt - a.postedAt || (a.id < b.id ? 1 : -1);

  /** `post_offer`: the shape is judged by the rules (through `request`), then the hand, then the cap. */
  function postOffer(give: readonly GiveLine[], want: readonly WantLine[]): Answer<OfferPosted> {
    const bad = request({ action: 'postOffer', give, want });
    if (bad) return bad;
    sweepOffers();
    const account = me()!;
    const held = holdingsOf(account);
    const total = (key: string, side: 'card' | 'gear') => give.reduce((n, l) => n + (l.item === side && (l as { card?: string; gear?: string })[side] === key ? (l as { n: number }).n : 0), 0);
    const mineOpen = offers.filter((o) => o.account === account.id && openOffer(o)).length;
    if (mineOpen >= settings.trading.openMost) return refuse(`You have ${mineOpen} open offer${mineOpen === 1 ? '' : 's'}; withdraw one or wait for one to end.`);
    const lines: OfferRec['give'][number][] = [];
    for (const l of give) {
      if (l.item === 'card') {
        const have = held.cards.find((c) => c.card === l.card)?.count ?? 0;
        if (have < total(l.card, 'card')) return refuse(`You hold ${have} of "${l.card}"; this gives ${total(l.card, 'card')}.`);
        lines.push({ item: 'card', card: l.card, n: l.n });
      } else if (l.item === 'gear') {
        const have = held.gear.find((g) => g.gear === l.gear)?.count ?? 0;
        if (have < total(l.gear, 'gear')) return refuse(`You hold ${have} free of "${l.gear}" (a copy a character wears is not free); this gives ${total(l.gear, 'gear')}.`);
        lines.push({ item: 'gear', gear: l.gear, n: l.n });
      } else {
        const pk = held.packs.find((p) => p.id === l.pack);
        if (!pk) return refuse('You do not hold that pack.');
        lines.push({ item: 'pack', pack: l.pack, kind: pk.kind, at: pk.boughtAt, contents: sealed.get(l.pack)!.contents });
      }
    }
    const at = stamp ?? now();
    const o: OfferRec = { id: uuid(), account: account.id, order: ++logOrder, postedAt: at, endsAt: at + settings.trading.offerHours * 3_600_000, give: lines, want: structuredClone(want) as WantLine[], end: null };
    for (const l of lines) {
      if (l.item === 'card') account.cards[l.card] = account.cards[l.card]! - l.n;
      else if (l.item === 'gear') account.gear[l.gear] = account.gear[l.gear]! - l.n;
      else sealed.delete(l.pack);
    }
    offers.push(o);
    return ok({ offer: o.id, endsAt: iso(o.endsAt) });
  }

  /** `take_offer`: the offer's state first ("no longer open" reads the same for every way an offer is not open), then whose it is, then the picks in picksProblem's words. */
  function takeOffer(offer: Id, picks: readonly (readonly TradePick[])[]): Answer<OfferTaken> {
    const bad = request({ action: 'takeOffer', offer, picks });
    if (bad) return bad;
    sweepOffers();
    const account = me()!;
    const o = offers.find((x) => x.id === offer);
    if (!o || !openOffer(o)) return refuse('This offer is no longer open.');
    if (o.account === account.id) return refuse('That\'s your own offer.');
    const why = picksProblem(o.want, picks, holdingsOf(account), traded);
    if (why !== null) return refuse(why);
    const taker = account;
    const offerer = accounts.get(o.account)!;
    for (const line of picks) for (const p of line) {
      if (p.item === 'card') { taker.cards[p.card] = taker.cards[p.card]! - p.n; offerer.cards[p.card] = (offerer.cards[p.card] ?? 0) + p.n; }
      else if (p.item === 'gear') { taker.gear[p.gear] = taker.gear[p.gear]! - p.n; offerer.gear[p.gear] = (offerer.gear[p.gear] ?? 0) + p.n; }
      else sealed.set(p.pack, { account: o.account, contents: sealed.get(p.pack)!.contents });
    }
    release(o, taker.id);
    o.end = { how: 'taken', at: stamp ?? now(), taker: taker.id, picks: structuredClone(picks) as (readonly TradePick[])[] };
    return ok({ offer: o.id, got: o.give.map((l): GiveLine => (l.item === 'pack' ? { item: 'pack', pack: l.pack } : l.item === 'card' ? { item: 'card', card: l.card, n: l.n } : { item: 'gear', gear: l.gear, n: l.n })), gave: structuredClone(picks) as (readonly TradePick[])[] });
  }

  /** `withdraw_offer`: an offer that is not the caller's, one that ended and one that never was are one sentence. */
  function withdrawOffer(offer: Id): Answer<OfferWithdrawn> {
    const bad = request({ action: 'withdrawOffer', offer });
    if (bad) return bad;
    /* No sweep first: withdraw_offer asks only whether the offer has ended, so an offer past its time that nothing has swept is still its offerer's to withdraw. */
    const o = offers.find((x) => x.id === offer);
    if (!o || o.account !== me()!.id || o.end !== null) return refuse('No such open offer.');
    release(o, o.account);
    o.end = { how: 'withdrawn', at: stamp ?? now(), taker: null, picks: [] };
    return ok({ offer: o.id, returned: o.give.map((l): GiveLine => (l.item === 'pack' ? { item: 'pack', pack: l.pack } : l.item === 'card' ? { item: 'card', card: l.card, n: l.n } : { item: 'gear', gear: l.gear, n: l.n })) });
  }

  /** `close_offer_as_admin`: any open offer, its give side back to its offerer. */
  function closeOfferAsAdmin(offer: Id): Answer<OfferClosed> {
    if (!me()) return refuse('sign in to act');
    const refused = adminOnly('closes a trade offer');
    if (refused) return refused;
    const o = offers.find((x) => x.id === offer);
    if (!o || o.end !== null) return refuse('No such open offer.');
    release(o, o.account);
    o.end = { how: 'closed', at: stamp ?? now(), taker: null, picks: [] };
    return ok({ offer: o.id });
  }

  /** The most candidate offers one `tradingPage` call looks at with `canFill` (the database's is 250): a page can hold fewer than a page of rows, even none, with `next` set. */
  function tradingPage(tab: 'open' | 'mine', item: TradeItem | null, canFill: boolean, before: TradeCursor | null): TradingPage {
    sweepOffers();
    const account = me();
    const most = settings.trading.openMost;
    if (!account) return { rows: [], next: null, open: 0, openMost: most };
    const touches = (o: OfferRec): boolean => {
      if (item === null) return true;
      if (item.item === 'card') return o.give.some((l) => l.item === 'card' && l.card === item.card) || o.want.some((w) => 'exact' in w && w.exact.item === 'card' && w.exact.card === item.card);
      if (item.item === 'gear') return o.give.some((l) => l.item === 'gear' && l.gear === item.gear) || o.want.some((w) => 'exact' in w && w.exact.item === 'gear' && w.exact.gear === item.gear);
      return o.give.some((l) => l.item === 'pack' && l.kind === item.kind) || o.want.some((w) => ('exact' in w ? w.exact.item === 'pack' && w.exact.kind === item.kind : w.group.item === 'pack' && w.group.kind === item.kind));
    };
    const candidates = offers.filter((o) => openOffer(o) && touches(o)).sort(newestFirst);
    const after = before === null ? candidates : candidates.filter((o) => newestFirst(o, { postedAt: Date.parse(before.at), id: before.id }) > 0);
    const shown = (o: OfferRec): TradeOffer => ({ id: o.id, give: shownGive(o), want: o.want, postedAt: iso(o.postedAt), endsAt: iso(o.endsAt), mine: o.account === account.id });
    const open = offers.filter((o) => o.account === account.id && openOffer(o)).length;
    if (tab === 'mine' || !canFill) {
      const pool = after.filter((o) => tab === 'open' || o.account === account.id);
      const page = pool.slice(0, 25);
      return { rows: page.map(shown), next: pool.length > 25 ? cursorOf(page[24]!) : null, open, openMost: most };
    }
    const hand = holdingsOf(account);
    const pool = after.filter((o) => o.account !== account.id);
    const rows: TradeOffer[] = [];
    let scanned = 0;
    let last: OfferRec | null = null;
    let more = false;
    for (const o of pool) {
      if (rows.length === 25 || scanned === TRADE_SCAN_MOST) { more = true; break; }
      scanned++;
      last = o;
      if (fillOffer(o.want, hand).missing.every((m) => m === 0)) rows.push(shown(o));
    }
    return { rows, next: more && last ? cursorOf(last) : null, open, openMost: most };
  }

  /** `trades_recent`: taken offers by when they were taken, newest first, 25 a page; no taker. */
  function tradesRecent(before: TradeCursor | null): TradesRecent {
    sweepOffers();
    if (!me()) return { rows: [], next: null };
    const key = (o: OfferRec) => ({ postedAt: o.end!.at, id: o.id });
    const taken = offers.filter((o) => o.end?.how === 'taken').sort((a, b) => newestFirst(key(a), key(b)))
      .filter((o) => before === null || newestFirst(key(o), { postedAt: Date.parse(before.at), id: before.id }) > 0);
    const page = taken.slice(0, 25);
    return { rows: page.map((o): TradedOffer => ({ id: o.id, give: shownGive(o), got: shownPicks(o.end!.picks), at: iso(o.end!.at) })), next: taken.length > 25 ? { at: iso(page[24]!.end!.at), id: page[24]!.id } : null };
  }

  /** `my_trade_log_rows`: one row for each trade event the caller was party to; never the other side. */
  function tradeLog(account: Id | undefined): { readonly ms: number; readonly order: number; readonly row: TradeLogRow }[] {
    if (account === undefined) return [];
    const rows: { ms: number; order: number; row: TradeLogRow }[] = [];
    for (const o of offers) {
      if (o.account === account) {
        rows.push({ ms: o.postedAt, order: o.order * 2, row: { event: 'posted', offer: o.id, at: iso(o.postedAt), gave: shownGive(o), got: null, want: o.want, endsAt: iso(o.endsAt) } });
        if (o.end) rows.push({ ms: o.end.at, order: o.order * 2 + 1, row: o.end.how === 'taken'
          ? { event: 'taken', offer: o.id, at: iso(o.end.at), gave: shownGive(o), got: shownPicks(o.end.picks), want: null, endsAt: null }
          : { event: o.end.how, offer: o.id, at: iso(o.end.at), gave: null, got: shownGive(o), want: null, endsAt: null } });
      }
      if (o.end?.taker === account) rows.push({ ms: o.end.at, order: o.order * 2 + 1, row: { event: 'took', offer: o.id, at: iso(o.end.at), gave: shownPicks(o.end.picks), got: shownGive(o), want: null, endsAt: null } });
    }
    return rows;
  }

  /** `welcome_pack_kind` and the grant in `create_character` (0377): one sealed pack per account, of the fixed pack `startingPack` names; none for null. The SQL seed's backfill is not mirrored by `seed.character`, which bypasses `createCharacter`: a screen that wants a sealed pack makes its character with `createCharacter`. */
  function grantWelcomePack(account: AccountRec): void {
    const named = settings.startingPack;
    const kind = named === null ? undefined : instance.packs.find((p) => p.key === named);
    if (!kind || !isFixed(kind)) return;
    if (packLedger.some((e) => e.account === account.id && e.event.source === 'welcome')) return;
    const made = uuid();
    const at = stamp ?? now();
    packLedger.push({ account: account.id, order: ++logOrder, ms: at, event: { pack: made, kind: kind.key, price: 0, repriced: false, contents: [], at: iso(at), source: 'welcome', openedAt: null } });
    sealed.set(made, { account: account.id, contents: kind.contents });
  }

  /** land_refusal (0357): what a card's landing on a post refuses, in plain words, or null; the same reads whatever the card is. */
  function landRefusal(rules: CardRules, on: ActRec, config: unknown): Refusal | null {
    const byStaff = on.character === null || characters.get(on.character)?.staff !== undefined;
    const visited = [...acts.values()].some((v) => v.kind === 'visit' && v.target === on.id);
    /* A reply a card that replies cut in under a post is named by that play's Act, which says whose it is; and where the post's own author cut one in under it, the derived veil would tell the author from the rest (0357). */
    const cutIn = [...underPlays.values()].some((u) => u.reply === on.id);
    const cutOwn = [...underPlays.values()].some((u) => u.parent === on.id && acts.get(u.reply)?.character === on.character);
    /* A card at character reach is stored with its Act on the post it was played from, and its payload names that post's author: a public Act that names the author (land_refusal's `played`, 0357). */
    const played = [...acts.values()].some((k) => k.kind === 'card' && k.target === on.id && k.payload.reach === 'character');
    /* A back of the post's own author that sprang on a quote laid a card of the author's there, which names the spring (land_refusal, 0357): a spring that landed a card, on this post. */
    const sprungBack = [...acts.values()].some((s) => s.kind === 'spring' && s.target === on.id && s.payload.did === 'landed');
    /* A spin pressed at the post (0351's `at`): its thread shows the play's character and the post, which spin_written let through only for a post of that character (0357). */
    const pressed = [...acts.values()].some((s) => s.kind === 'spin' && s.payload.at === on.id);
    if (rules.replies === true) {
      const hidden = liveVeils(on.id, 'author');
      if (hidden.length > 0) return refuse(`this post's author is hidden until ${refusalTime(iso(Math.max(...hidden.map((v) => v.endsAt))))}; no reply is cut in under it before then`);
    }
    if (rules.veil === 'author') {
      if (byStaff) return refuse('a post by the staff keeps its name');
      if (visited) return refuse('a Mod Bot has been to this post, so its author is on the record');
      if (played) return refuse('a card played from this post names its author, so the author is on the record');
      if (sprungBack) return refuse('a card set on this post has sprung, so its author is on the record');
      if (cutIn) return refuse('a card cut this post in under another, so its author is on the record');
      if (cutOwn) return refuse('its author cut a reply in under this post, so the author is on the record');
      if (pressed) return refuse('a spin was pressed at this post, so its author is on the record');
    }
    if (rules.reaction === true) {
      const named = localReaction(config, instance.reactions);
      if (!named.ok) return refuse(named.why, 'config');
      if (postKinds.has(postKindKey(on.id, localKey(named.value.emoji)))) return refuse('this post already has that reaction', 'config');
    }
    return null;
  }
  /** land_rows (0357): a veil card's post_veils row, a reaction card's post_reaction_kinds row. */
  function landRows(rules: CardRules, play: ActRec, on: ActRec, config: unknown, caster: Id, at: number) {
    if (rules.veil !== undefined && rules.lasts) veils.set(play.id, { post: on.id, veil: rules.veil, author: on.character, casterAccount: caster, endsAt: at + span(rules.lasts) });
    if (rules.reaction === true) {
      const named = localReaction(config, instance.reactions);
      if (named.ok) postKinds.set(postKindKey(on.id, localKey(named.value.emoji)), { post: on.id, key: localKey(named.value.emoji), emoji: named.value.emoji, quadrant: named.value.quadrant, play: play.id });
    }
  }

  /**
   * The caster's live, unspent pierce (place_cast's read of play_reach): a reach play on the character whose card's gimmick is a pierce, not ended and not named by a cast's `pierce.by`,
   * the oldest first. Read only for a character of the caller's own and not a staff one, so no refusal differs with who owns it.
   */
  function pierceOf(character: Id, cutting?: unknown): { play: Id; card: string; upTo: Rarity } | null {
    const who = characters.get(character);
    if (!who || who.staff !== undefined || who.owner !== me()?.id) return null;
    const live = [...reachPlays].filter(([play, r]) => r.reach === 'character' && r.target === character && r.endsAt > (stamp ?? now()) && !over(play) && play !== cutting)
      .map(([play]) => ({ play, act: acts.get(play)!, gimmick: instance.cards.find((k) => k.key === acts.get(play)!.payload.card)?.gimmick }))
      .filter((p) => p.gimmick?.kind === 'pierce')
      .sort((x, y) => x.act.at - y.act.at || (x.play < y.play ? -1 : x.play > y.play ? 1 : 0));
    const first = live[0];
    return first === undefined ? null : { play: first.play, card: String(first.act.payload.card), upTo: (first.gimmick as { upTo: Rarity }).upTo };
  }
  const rarityUndef = (key: string): Rarity | undefined => instance.cards.find((k) => k.key === key)?.rarity;
  /** A card's play and rarity by key: what decidePlay reads to tell a Gimmick a card that cuts may end from any other effect (place_cast's cut_refusal). */
  const rulesOf = (key: string): CardRules | undefined => instance.cards.find((k) => k.key === key);
  /** The oldest live ward the cast would have met without the pierce: one that turns the card away and whose card is at or below the pierce (place_cast's `passed_ward`). */
  function passedWard(rules: CardRules, effects: readonly CardEffect[], reach: Reach, upTo: Rarity, at: number): string | undefined {
    const e = effects.find((x) => x.gimmick?.kind === 'ward' && (x.reach ?? 'post') === reach && isLive(x, new Date(at)) && wardTurnsAway(x.gimmick, rules) && x.card !== null && atOrBelow(rarityUndef(x.card) ?? 'legendary', upTo));
    return e?.card ?? undefined;
  }
  /**
   * What an unopened present holds (`gift_box`, design 1.4): keyed by the box's play, the giver's account, the gift's card and its checked configuration.
   * Read only by the giver's own calls (an open lands it as the giver's play or returns it to them, an admin's end hands it back); no Act, payload or answer names it before the open.
   * An entry is cleared when the box is opened or ended.
   */
  const gifts = new Map<Id, { readonly account: Id; readonly how: 'spring' | 'give'; /** A card or a gear, never both (gift_box.card, gift_box.gear). */ readonly card?: string; readonly gear?: string; readonly config: Readonly<Record<string, unknown>>; readonly tokens?: number; /** The gift's own price paid at the wrap (the write's included): what a returned open gives back. */ readonly paid: number }>();
  /** Boxes whose open was written: an admin's end of one says so (reverseCard). */
  const openedBoxes = new Set<Id>();
  /** Boxes an admin ended unopened: an open of one says it is over, in the words of an open of any ended box. */
  const endedBoxes = new Set<Id>();
  /** Who gave the gift each open tried to land, by the open: the account the landed card came from. */
  const giftsLanded = new Map<Id, Id>();
  /* The row of a box an admin ended, kept as gift_box keeps it (no row is updated or deleted), so the giver's own read of the box still names what was inside. */
  const endedGifts = new Map<Id, NonNullable<ReturnType<typeof gifts.get>>>();
  /**
   * The Edge Function's reading of a play, then `play_card` (0016_cards_screens.sql): the post is read and priced by its card's rules
   * (`decidePlay`), then the character, the card in hand and the layer are the database's, in that order.
   */
  function playCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, message: string, reach: Reach = 'post', fromPost?: Id, first?: unknown, reply?: { readonly body: string; readonly framing?: readonly Id[] }, boardThread?: Id, gift?: Gift, asGiver?: { readonly account: AccountRec; readonly tokens?: number; /** The open that lands this play (place_cast's `opened` marker): the play's payload names it. */ readonly opened?: Id }): Answer<Act> {
    const bad = asGiver ? null : request({ action: 'playCard', card, character, target, config, message, ...(gift === undefined ? {} : { gift }), ...(reach !== 'post' ? { reach, post: fromPost } : {}), ...(boardThread === undefined ? {} : { boardThread }), ...(first === undefined ? {} : { first }), ...(reply === undefined ? {} : { body: reply.body, ...(reply.framing ? { framing: reply.framing } : {}) }) });
    if (bad) return bad;
    if (reach !== 'post') return gift === undefined ? playBeyond('cast', card, character, target, config, message, reach, fromPost, boardThread) : refuse('a present is left on a post', 'gift');
    const on = acts.get(target);
    if (!on) return refuse('there is no such post', 'target');
    const rules = instance.cards.find((c) => c.key === card)!;
    /* A card wrapped in another (design 1.4): a wrapper carries a gift and no other card does; the gift is one a present may hold, in giftProblem's words. */
    if (rules.wraps === true && gift === undefined) return refuse(`${rules.name} holds a card: choose the card to wrap in it`, 'gift');
    if (rules.wraps !== true && gift !== undefined) return refuse(`only a present holds a card, and ${rules.name} is not one`, 'gift');
    /* A present holds a card (to spring or to give) or a piece of gear (to give); the gear's refusals are the database's, said in the engine's words. */
    const cardGift = gift?.kind === 'card' ? gift : undefined;
    const gearGift = gift?.kind === 'gear' ? gift : undefined;
    const giftRules = cardGift === undefined ? undefined : instance.cards.find((c) => c.key === cardGift.card);
    const gearRules = gearGift === undefined ? undefined : instance.gear.find((g) => g.key === gearGift.gear);
    if (gift !== undefined) {
      if (gearGift !== undefined && !gearRules) return refuse(`there is no gear "${gearGift.gear}"`, 'gift');
      if (cardGift !== undefined) {
        if (!giftRules) return refuse(`there is no card "${cardGift.card}"`, 'gift');
        const problem = giftProblem(rules, giftRules, cardGift.config, settings, cardGift.how);
        if (problem !== null) return refuse(problem, 'gift');
      }
      /* Only a post's author opens its box, so a post no account owns (a staff character's) is turned away at the wrap, in the same words for every caster: who is on staff is public. The giver's own post is allowed. */
      if (on.character === null || !characters.get(on.character)?.owner) return refuse("a present is left on a player's post, since only its author can open it", 'target');
    }
    /* A staff character casts no card that ends a Gimmick (place_cast, 0405), said before the Ward is asked; the fake's acting() turns a staff character away anyway, so this mirrors the server's guard. */
    if (rules.cuts !== undefined && characters.get(character)?.staff !== undefined) return refuse('a staff character casts no card that ends a Gimmick');
    /* A card that replies carries its reply; its words and their length are the act function's, above, and the rest of the reply's refusals are play_card's, below (0348). */
    const carries = rules.replies === true;
    const text = (publicAct(on).currentPayload as { body?: unknown }).body;
    const forgedNow = forgedList(publicAct(on).currentPayload);
    const effects = effectsOn(target);
    /* The caster's own live, unspent pierce (place_cast): the Ward check is given its `upTo`. */
    /* A card that cuts never spends, as its pierce, the very play it names (place_cast's pierce loop leaves the named play out). */
    const shot = pierceOf(character, rules.cuts === undefined ? undefined : (config as { play?: unknown } | null)?.play);
    // Decided and written in one step, with no gap for an edit to land in, so the fake checks no version (play_card does, 0070).
    const here = postTarget(on.id, on.kind as PostTarget['kind'], text, undefined, drawnBy(on.id)?.parent, shownAuthor(on, false) ?? undefined, forgedNow);
    const decided = decidePlay(rules, settings, here, effects, config, message, { now: new Date(now()), nameOf: (k) => instance.cards.find((c) => c.key === k)?.name ?? k, rulesOf, first, caster: character, ...(shot ? { pierce: shot.upTo, rarityOf: rarityUndef } : {}) });
    if (!decided.ok) return refuse(decided.why, (message !== undefined && !casterMessage(message).ok) || decided.why === rules.needsMessage ? 'message' : 'config');
    /* The one transaction of play_surface_card: a first draw past the wall's limit refuses the whole play, so none of it is written. */
    if (decided.value.draw) {
      /* Its frame is held to the post first, as the act function holds it before play_surface_card. */
      const held = frameHeldOn(rules, on, decided.value.draw.payload);
      if (isRefusal(held)) return refuse(held.error, 'first');
      const tag = paintedCount(layDraw(decided.value.draw.payload, decided.value.draw.coats));
      if (tag > decided.value.draw.most) return refuse(`this wall is 0% covered, and its limit is ${Math.floor(decided.value.draw.most / 100)}%; this tag would take it to ${Math.ceil(tag / 100)}%`, 'first');
    }
    /* The giver's landing of a gift is not the opener's own play: the character is the box's, and nothing is bought (openGift). */
    const c = asGiver ? characters.get(character)! : acting(character);
    if (isRefusal(c)) return c;
    /* A fall is played on a player's post, never a staff character's (place_cast, 0361); a banned caster plays no discipline card (not_banned). */
    if (rules.discipline !== undefined) {
      /* Not on a post whose author is hidden, for every caster alike (place_cast, 0361): the author's own masks would otherwise meet the own-post words alone. */
      const hidden = rules.discipline.kind === 'fall' ? liveVeils(on.id, 'author') : [];
      if (hidden.length > 0) return refuse(`this post's author is hidden until ${refusalTime(iso(Math.max(...hidden.map((v) => v.endsAt))))}; nobody takes the fall for it before then`);
      if (on.character !== null && characters.get(on.character)?.staff) return refuse(`${rules.name} is played on a player's post`);
      const banned = asGiver ? null : notBanned(character);
      if (banned) return banned;
    }
    /* What the card's landing refuses on this post (land_refusal, 0357): public facts alone, the same for every caster, before anything is paid or written. */
    const landing = landRefusal(rules, on, decided.value.config);
    if (landing) return landing;
    /* A rewind names a point of this post's History, which showing must change (place_cast, rewind_point_problem). */
    let pointAtMs: number | null = null;
    if (rules.rewind !== undefined) {
      const point = rewindPointOf(on, decided.value.config);
      if (typeof point === 'string') return refuse(point, 'config');
      pointAtMs = point.at;
    }
    /* play_card's order: the character is the player's, then not banned (every play meets not_banned there; the fake holds it for a card that replies), then a reply with a letter or a digit in it, and any other card is given none. */
    if (carries) {
      const banned = notBanned(character);
      if (banned) return banned;
    }
    /* place_cast asks not_locked_out once the thread is known, before its back is met, so the Move that springs a lockout is not refused by it. */
    /* A gift's landing is the post's own checks alone, whatever has happened to its giver since: no ban, lockout, hand or wallet is asked (openGift). */
    const lockedOut = asGiver ? null : lockedOutRefusal(character, on.thread);
    if (lockedOut) return lockedOut;
    if (reply !== undefined && !carries) return refuse('only a card that carries a reply takes one', 'body');
    if (carries && !/[\p{L}\p{N}]/u.test(reply?.body ?? '')) return refuse('write the reply this card carries', 'body');
    /* The reply is a post of the card's thread, and not on The System's board (write_reply). */
    if (carries && boards.find((b) => b.id === threads.get(on.thread)!.board)!.isSystem) return refuse(SYSTEM_BOARD);
    const account = asGiver ? asGiver.account : me()!;
    settleBacks(account);
    if (!asGiver && (account.cards[card] ?? 0) < 1) return refuse(`you hold no "${card}" card; the Vending Machine sells them`);
    /* A wrapped card is held too, and its own price on this post is charged with the box's (a gift's landing is already paid for). */
    /* A card to give is no play of it: no configuration, no price and no write. A card to spring is priced on this post. */
    const giving = cardGift?.how === 'give';
    const giftConfig = giftRules === undefined ? undefined : giving ? { ok: true as const, value: {} } : giftRules.validateConfig(cardGift!.config);
    const giftPrice = giftRules === undefined || giving || !giftConfig?.ok ? 0 : Math.max(0, giftRules.playPrice(settings, here, giftConfig.value, effects));
    /* The card's own copy is still in the hand here, so a card that is the box's own kind needs a second one (play_card, 0463). */
    if (cardGift !== undefined && (account.cards[cardGift.card] ?? 0) < 1 + (cardGift.card === card ? 1 : 0)) return refuse(giftNotHeldWords(giftRules!.name), 'gift');
    /* A gear to give is one copy no mask of the account wears (play_card, 0463): gear_held minus what its characters wear. */
    const wornCopies = (g: string) => [...characters.values()].filter((c) => c.owner === account.id).reduce((n, c) => n + c.outfit.filter((o) => o.gear === g).length, 0);
    if (gearGift !== undefined && (account.gear[gearGift.gear] ?? 0) - wornCopies(gearGift.gear) < 1) return refuse(gearNotFreeWords(gearRules!.name), 'gift');
    const short = asGiver ? null : covers(account, decided.value.price + giftPrice);
    if (short) return short;
    if (!asGiver) account.cards[card]! -= 1;
    /* The layer counts every play that landed, a reversed one too (acts_card_layers refuses a reused layer); only the stack count drops it. */
    const layer = [...acts.values()].filter((a) => a.kind === 'card' && a.target === target && a.payload.card === card && a.payload.caught === undefined && onPost(a)).length + 1;
    /* A card that cuts is over when it lands: no layer, no end, no place in a stack; where it lands it names the Gimmick it ended (place_cast, 0405). */
    const cutting = rules.cuts !== undefined;
    /* A live catching set card that names this very card, whatever its rarity, catches the play and takes it (spring_traps): the spring is written first, as the server writes it. */
    /* A back whose setter waits in the Pound springs nothing (0540). */
    const trap = ((back) => (back !== null && !inPound(acts.get(back.set)!.character!) ? back : null))(liveBack(target));
    const trapRules = trap ? instance.cards.find((c) => c.key === trap.card) : undefined;
    /* It catches the card it names, or one its match holds: the flavor in `flavors`, the rarity at or below `upTo` and at or below the back's own (spring_traps, 0148). */
    const match = trapRules?.trap?.match;
    const matched = match !== undefined && (match.flavors === undefined || match.flavors.includes(rules.alignment)) && (match.upTo === undefined || atOrBelow(rules.rarity, match.upTo)) && atOrBelow(rules.rarity, trapRules!.rarity);
    /* A staff cast has no hand to hand a card back to, so a refund back passes over it and stays set; the caster's staff flag is public (spring_traps). */
    /* The fake's acting() refuses a character with no owner, so a staff cast never reaches here; the guard mirrors place_cast. */
    const staffCaster = c.staff !== undefined;
    const outcome = trapRules?.trap?.outcome?.kind;
    /* A rewind's own play meets no back, and a post under a live rewind springs none on any trigger (spring_traps); the back stays set. */
    const rewound = rules.rewind !== undefined || effects.some((e) => e.rewind !== undefined && (e.reach ?? 'post') === 'post' && isLive(e, new Date(now())));
    const wouldCatch = !rewound && trap && trapRules?.trap?.trigger.on === 'cast' && (faceDown.get(trap.set)!.catches === card || matched) && ownerOf(acts.get(trap.set)!.character!) !== undefined && !(outcome === 'refund' && staffCaster);
    /* A pierce gets the cast past a catch no rarer than it: the back stays set and unsprung, and nothing is written or told to its setter. A ride or a refund springs as before (spring_traps, `passing`). */
    const passedBack = shot !== null && !!wouldCatch && outcome === undefined && atOrBelow(trapRules!.rarity, shot.upTo);
    const catches = wouldCatch && !passedBack;
    /* A back with an outcome rides instead of catching: the cast lands as usual and the spring says it rode (spring_traps, 0151). The setter takes no card. */
    const rides = catches && outcome === 'ride';
    /* A refund back lets the cast land too, and the spring says it returned: no quadrant, and the card goes back to the caster, not the setter. */
    const returns = catches && outcome === 'refund';
    /* A cast lands where nothing caught it, or a ride or a refund back let it through. */
    /* A lockout back lets the cast land too, and the spring locks its character out of the thread; no card changes hands (spring_traps). */
    const locks = catches && outcome === 'lockout';
    const lands = !catches || rides || returns || locks;
    /* A box a trap caught holds nothing: the gift stays in the hand and is not charged. */
    const wrapped = gift !== undefined && (gearGift !== undefined || giftConfig?.ok === true) && lands;
    const charged = asGiver ? 0 : decided.value.price + (wrapped ? giftPrice : 0);
    if (wrapped && cardGift !== undefined) account.cards[cardGift.card]! -= 1;
    /* A gear wrapped is a row out of the wardrobe (gear_ledger `wrapped`). */
    if (wrapped && gearGift !== undefined) account.gear[gearGift.gear]! -= 1;
    /* A skim play carries its end, as a Use's does (place_cast, 0151). */
    const at = stamp ?? now();
    /* The play's id is chosen first, so the spring can name it and be written before it, as play_card writes them (each takes its moment then). */
    const playId = uuid();
    const replyId = carries ? uuid() : undefined;
    let spring: ActRec | null = null;
    if (catches) {
      spring = write({ character: acts.get(trap.set)!.character, kind: 'spring', thread: on.thread, target, payload: rides
        ? { card: trap.card, trigger: 'cast', did: 'rode', ...(typeof faceDown.get(trap.set)!.quadrant === 'string' ? { quadrant: faceDown.get(trap.set)!.quadrant } : {}), set: trap.set, by: playId }
        : returns ? { card: trap.card, trigger: 'cast', did: 'returned', set: trap.set, by: playId }
        : locks ? { card: trap.card, trigger: 'cast', did: 'lockedOut', set: trap.set, by: playId, locks: character, until: iso(at + (trapRules!.trap!.outcome as { hours: number }).hours * 3_600_000) }
        : { card: trap.card, trigger: 'cast', did: 'caught', set: trap.set, by: playId, caught: playId } });
      faceDown.get(trap.set)!.sprung = spring.id;
    }
    /* A caught play joins no drive and holds no end, since it is never in effect (place_cast, 0370); a play a ride back let land is a play like any other (drive_plays leaves a caught play out, 0153). */
    /* Handed back (place_cast): the Ward first, then the back, then the sign; a landed cast of a player is handed back once at most, by the back that returned it or else by the post's live refunds play with a kick left. */
    let handed: { by: Id; card: string } | null = null;
    if (lands && !staffCaster) {
      if (returns) handed = { by: trap!.set, card: trap!.card };
      else {
        /* The post's card Acts, read once. A handed-back cast uses its kick whether or not it was later ended or reversed, as place_cast counts the card Acts naming the sign. */
        const onTarget = [...acts.values()].filter((a) => a.kind === 'card' && a.target === target);
        /* A refunds Gimmick never hands back the card that cuts it, so the play a cast cuts is left out. */
        /* The latest live refunds play that qualifies: its flavor holds the cast's and its kicks are not used up, so an older one is not skipped for a newer that cannot serve. */
        const signs = onTarget.filter((a) => {
          const r = onPost(a) && !over(a.id) && !(cutting && a.id === (decided.value.config as { play?: unknown } | null)?.play) && a.payload.caught === undefined && typeof a.payload.ends === 'string' && Date.parse(a.payload.ends) > at
            ? instance.cards.find((k) => k.key === a.payload.card)?.refunds : undefined;
          return r !== undefined && r.flavors.includes(rules.alignment)
            && onTarget.filter((x) => (x.payload.handedBack as { by?: unknown } | undefined)?.by === a.id).length < r.count;
        });
        const sign = signs[signs.length - 1];
        if (sign) handed = { by: sign.id, card: String(sign.payload.card) };
      }
    }
    const drive = !lands ? undefined : driveOf(rules, target, playId);
    const wardPassed = shot === null ? undefined : passedWard(rules, effects, 'post', shot.upTo, at);
    /* A card that writes buys its tokens at the wrap, and the open lands the write with those, whatever the settings are by then (gift_box.tokens, 0458). */
    const tokensOf = asGiver?.tokens ?? decided.value.tokens;
    /* The post's public counts as the play lands (0481): none while a totals veil withholds them. */
    const tally = liveVeils(target, 'totals').length === 0 ? { tally: tallyOf(target) } : {};
    const written = write({ id: playId, character, kind: 'card', thread: on.thread, target, payload: { card, message: decided.value.message, config: decided.value.config, ...(shot === null ? {} : { pierce: { by: shot.play, card: shot.card, ...(wardPassed === undefined ? {} : { ward: wardPassed }) } }), ...(tokensOf === undefined ? {} : { tokens: tokensOf }), ...(asGiver?.opened === undefined ? {} : { opened: asGiver.opened }), ...(!lands ? { caught: trap!.set } : cutting ? {} : { layer }), ...(cutting && lands ? { instant: true } : {}), ...(cutting && lands ? { cut: { play: (decided.value.config as { play: string }).play, card: String(acts.get((decided.value.config as { play: string }).play)!.payload.card) } } : {}), ...(rides ? { rode: trap!.set } : {}), ...(spring && locks ? { lockedOut: spring.id } : {}), ...(handed ? { handedBack: handed } : {}), ...(replyId === undefined ? {} : { reply: replyId }), ...(rules.lasts && lands && !cutting ? { ends: iso(at + span(rules.lasts)) } : {}), ...(pointAtMs !== null && lands ? { rewind_at: iso(pointAtMs) } : {}), ...(drive === undefined ? {} : { drive }), ...tally } });
    if (shot !== null) spentPierces.add(shot.play);
    if (passedBack) seededAlerts.push({ account: account.id, kind: 'trapStruck', sub: 'passed', act: written.id, character, at: written.at });
    /* What a landed play on a post writes beside its Act (land_rows, 0357): not for a caught one. */
    if (lands) landRows(rules, written, on, decided.value.config, account.id, at);
    /* A cast that landed (a ride lets it) writes its reply, a post of the thread with a number of its own, and remembers it under its parent; a caught one writes none, and the id its Act names is no post's. */
    const replied = replyId !== undefined && reply !== undefined && lands
      ? write({ id: replyId, character, kind: 'post', thread: on.thread, payload: { body: reply.body } }) : null;
    if (replied) underPlays.set(written.id, { parent: target, reply: replied.id });
    /* After the Act, so the wallet's record names what the Aura went on (play_card). */
    /* A gift's landing at the open is paid for already (at the wrap) and writes no row of its own. */
    if (!asGiver) {
      spend(account, charged, 'play', written.id);
      /* The box's row carries the box's own price; the wrapped card has its own row beside it, at the extra price it costs on this post. */
      recordCard(account.id, written.at, { card, kind: 'played', act: written.id, price: decided.value.price });
      if (wrapped && cardGift !== undefined) recordCard(account.id, written.at, { card: cardGift.card, kind: 'played', act: written.id, price: giftPrice });
    }
    if (wrapped && gearGift !== undefined) gifts.set(written.id, { account: account.id, how: 'give', gear: gearGift.gear, paid: 0, config: {} });
    if (wrapped && cardGift !== undefined) gifts.set(written.id, { account: account.id, how: cardGift.how, card: cardGift.card, paid: giftPrice, config: giftConfig!.ok ? (giftConfig!.value as Record<string, unknown>) : {}, ...(giving || giftRules!.writes === undefined || !giftConfig!.ok ? {} : { tokens: giftRules!.writes.tokens(giftConfig!.value, settings) }) });
    sendAct(written);
    /* The reply is heard as `under`, after its card, and never as an act of its own: no screen draws it at the thread's tail first. */
    if (replied) {
      const shown = publicAct(replied);
      const hear = () => { for (const l of [...(threadListeners.get(on.thread) ?? [])]) l.onUnder?.(target, written.id, shown); };
      send(`thread:${on.thread}`, 'under', hear);
      /* The answer carries the reply too (the act function's `under`): handed to the thread's listeners when the answer reaches the caller, held or muted broadcast or not. */
      answeredUnder = hear;
      writeFramed(reply!.body, reply!.framing, replied);
      writeMentions(reply!.body, replied);
    }
    /* A surface card's play opens its wall with the caster's first draw (play_surface_card: play_card, then draw_on_surface as the caster); a caught play opens none. */
    if (decided.value.draw !== undefined && lands) writeSurface('draw', written.id, character, first);
    if (spring) {
      /* The caught card is the setter's (a ride takes none): one more in the hand, and a `caught` row in their own ledger (nothing is paid). */
      const setter = rides || returns || locks ? undefined : accounts.get(faceDown.get(trap!.set)!.account);
      if (setter) {
        setter.cards[card] = (setter.cards[card] ?? 0) + 1;
        recordCard(setter.id, spring.at, { card, kind: 'caught', act: spring.id, price: 0 });
      }
      sendAct(spring);
    }
    /* The card goes back to the caster's hand, with a `returned` row naming the cast and no price; the play's own price is not refunded (place_cast). */
    if (handed) {
      account.cards[card] = (account.cards[card] ?? 0) + 1;
      recordCard(account.id, written.at, { card, kind: 'returned', act: written.id, price: 0 });
    }
    return ok(publicAct(written));
  }

  /**
   * `open_gift` (design 1.4): the post's author opens a box. The box's play is marked over first, so its slot is free, then the gift is tried on the post as a cast by the giver's
   * character through playCard's own landing, at no price. A landing refused for any reason (a ward, a full post) hands the gift back to the giver's hand and says why. The open Act,
   * an `open_gift` Act, is written once, after the landing is tried, with its outcome: `did` and the landed play or the refusal's words.
   */
  function openGift(boxId: Id): Answer<{ readonly box: Id; readonly did: 'landed' | 'returned' | 'given'; readonly gift: Act | null; readonly why: string | null; readonly inside: { readonly card: string } | { readonly gear: string } }> {
    const account = me();
    if (!account) return refuse('sign in to act');
    const box = acts.get(boxId);
    const held = gifts.get(boxId);
    if (!box || box.kind !== 'card' || box.target === null || !(held || openedBoxes.has(boxId) || endedBoxes.has(boxId))) return refuse('there is no present to open');
    const post = acts.get(box.target)!;
    if (post.character === null || characters.get(post.character)?.owner !== account.id) return refuse("only this post's author can open it");
    if (over(boxId) || !held) return refuse('this present was already opened or ended');
    /* A waiting character makes no Act, an open included (0540). */
    if (inPound(post.character)) return refuse(poundWords(post.character));
    const giver = accounts.get(held.account)!;
    /* What was inside is told on the open Act for every outcome, a Move that went back included (design section 4). */
    const inside = held.gear !== undefined ? { gear: held.gear } : { card: held.card! };
    reversedPlays.add(boxId);
    if (held.how === 'give') {
      /* A card or a gear given lands nothing: the item goes to the opener's own account, at price 0, naming the open. The giver's account is not touched. */
      const open = write({ character: post.character, kind: 'open_gift', thread: box.thread, target: boxId, payload: { box: boxId, did: 'given', how: 'give', inside, gift: null, why: null } });
      sendAct(open);
      gifts.delete(boxId);
      openedBoxes.add(boxId);
      if (held.gear !== undefined) {
        account.gear[held.gear] = (account.gear[held.gear] ?? 0) + 1;
        cosmeticEvents.push({ account: account.id, ms: open.at, row: { ...NO_COSMETIC, kind: 'given', id: open.id, act: open.id, at: iso(open.at), item: held.gear } });
      } else { account.cards[held.card!] = (account.cards[held.card!] ?? 0) + 1; recordCard(account.id, open.at, { card: held.card!, kind: 'given', act: open.id, price: 0 }); }
      return ok({ box: boxId, did: 'given', gift: null, why: null, inside });
    }
    const openId = uuid();
    giftsLanded.set(openId, giver.id);
    /* A giver whose character waits casts nothing: the gift goes back, with no words to say why (0540). */
    const tried: Answer<Act> | { readonly ok: false; readonly error: null } = inPound(box.character!) ? { ok: false, error: null }
      : playCard(held.card!, box.character!, box.target, held.config, '', 'post', undefined, undefined, undefined, undefined, undefined, { account: giver, opened: openId, ...(held.tokens === undefined ? {} : { tokens: held.tokens }) });
    const open = write({ id: openId, character: post.character, kind: 'open_gift', thread: box.thread, target: boxId, payload: { box: boxId, did: tried.ok ? 'landed' : 'returned', how: 'spring', inside, gift: tried.ok ? tried.value.id : null, why: tried.ok ? null : tried.error } });
    sendAct(open);
    gifts.delete(boxId);
    openedBoxes.add(boxId);
    if (tried.ok) return ok({ box: boxId, did: 'landed', gift: tried.value, why: null, inside });
    giver.cards[held.card!] = (giver.cards[held.card!] ?? 0) + 1;
    /* The gift's own price comes back with the card, once (open_gift, 0458); the box's price stays paid. */
    const moved = giveBack(giver, held.paid, open.id);
    recordCard(giver.id, open.at, { card: held.card!, kind: 'returned', act: open.id, price: moved });
    return ok({ box: boxId, did: 'returned', gift: null, why: tried.error, inside });
  }

  /**
   * The plays that make a post's drives (drive_plays, 0153): a drive card's plays on a post still up (not caught, not ended, at the post). A play's drive is the one its
   * payload names, its opening play's id, or its own.
   */
  const drivePlays = (post: Id, card: string, at: number) => [...acts.values()].filter((a) => a.kind === 'card' && a.target === post && a.payload.card === card && a.payload.caught === undefined
    && onPost(a) && !over(a.id) && (typeof a.payload.ends !== 'string' || Date.parse(a.payload.ends) > at)).map((a) => ({ act: a, drive: typeof a.payload.drive === 'string' ? a.payload.drive : a.id }));
  /** When a drive closes: its latest play's time plus the card's span, or null with no play up. */
  const driveCloses = (rules: CardRules, post: Id, drive: Id, at: number): number | null => {
    const mine = drivePlays(post, rules.key, at).filter((p) => p.drive === drive);
    return mine.length === 0 || !rules.drive ? null : Math.max(...mine.map((p) => p.act.at)) + spanMs(rules.drive.lasts);
  };
  /** The drive a new play of a drive card on `post` belongs to: the open one with room under the stack, else its own id (place_cast). A card with no drive has none. */
  function driveOf(rules: CardRules, post: Id, own: Id, at: number = stamp ?? now()): Id | undefined {
    if (!rules.drive) return undefined;
    const open = [...new Set(drivePlays(post, rules.key, at).map((p) => p.drive))].find((d) => (driveCloses(rules, post, d, at) ?? 0) > at);
    return open ?? own;
  }
  /** A withdrawn card's refund (`withdrawal`): the wallet and its event, capped as wallet_move caps; the overflow is the event's own. */
  function withdrawal(account: AccountRec, amount: number, at: number): void {
    if (amount <= 0) return;
    const raw = account.wallet + amount;
    const after = Math.min(settings.walletCap, raw);
    recordWallet(account.id, at, { settlement: null, kind: 'withdrawal', change: after - account.wallet, overflow: Math.max(0, raw - settings.walletCap), floored: 0, balanceAfter: after, ref: null });
    account.wallet = after;
  }
  /** Where a key the instance no longer lists went: the card whose `formerly` names it, or its `withdrawn` entry's refund; null for a key nothing holds. */
  const wentTo = (key: string): { readonly became: string } | { readonly refund: number } | null => {
    if (instance.cards.some((c) => c.key === key)) return null;
    const now_ = instance.cards.find((c) => c.formerly?.some((f) => f.key === key));
    if (now_) return { became: now_.key };
    const gone = instance.withdrawn.find((w) => w.key === key);
    return gone ? { refund: gone.refund } : null;
  };
  /** One move of an account's wallet, as wallet_move clamps and records it: the cap's overflow is the event's own, and nobody else's response holds it. */
  function moveWallet(account: AccountRec, delta: number, kind: 'gift_out' | 'gift_in', ref: Id): void {
    const raw = account.wallet + delta;
    const after = Math.min(settings.walletCap, Math.max(0, raw));
    recordWallet(account.id, stamp ?? now(), { settlement: null, kind, change: after - account.wallet, overflow: Math.max(0, raw - settings.walletCap), floored: Math.max(0, -raw), balanceAfter: after, ref });
    account.wallet = after;
  }

  /**
   * The Edge Function's reading of a gift, then `donate` (0153_drives.sql), in its order of refusals: the character is the player's and not banned, the drive is a drive and open, the
   * amount is one the card offers now, and the wallet holds it. The split is `giftSplit` of the card's overhead from the economy; a staff post, which has no wallet, is all overhead; the author's
   * overflow past the cap is lost, recorded in the author's own event alone. The answer is the gift and the giver's balance, nothing of the author's wallet.
   */
  function donate(character: Id, driveId: Id, amount: number): Answer<Donated> {
    const bad = request({ action: 'donate', character, drive: driveId, amount });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const opening = acts.get(driveId);
    const rules = opening?.kind === 'card' ? instance.cards.find((k) => k.key === opening.payload.card) : undefined;
    if (!opening || !rules?.drive || opening.payload.drive !== opening.id || !onPost(opening) || opening.target === null) return refuse('that is not a drive');
    const post = acts.get(opening.target)!;
    const closes = driveCloses(rules, post.id, opening.id, now());
    if (closes === null || closes <= now()) return refuse('this drive has ended');
    const economy = settings.economy as Readonly<Record<string, unknown>>;
    const offered = [...new Set(rules.drive.gifts.map((k) => economy[k]).filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1))].sort((x, y) => x - y);
    if (offered.length === 0) return refuse('this drive takes no gifts right now');
    if (!offered.includes(amount)) return refuse(`a gift here is one of ${offered.map((o) => (o / 100).toFixed(2)).join(', ')}`);
    const pct = economy[rules.drive.overhead];
    if (typeof pct !== 'number' || pct < 0 || pct > 100) return refuse('this drive\'s overhead is not set');
    let { overhead, arrives } = giftSplit(amount, pct);
    const authorOwner = post.character === null ? undefined : characters.get(post.character);
    const author = authorOwner && !authorOwner.staff && authorOwner.owner ? accounts.get(authorOwner.owner) : undefined;
    if (!author) { overhead = amount; arrives = 0; }
    const account = me()!;
    if (account.wallet < amount) return refuse('your wallet holds less than that');
    const written = write({ character, kind: 'donation', thread: opening.thread, target: opening.id, payload: { amount, overhead, arrives } });
    moveWallet(account, -amount, 'gift_out', written.id);
    if (author && arrives > 0) moveWallet(author, arrives, 'gift_in', written.id);
    sendAct(written);
    return ok({ act: publicAct(written), balance: account.wallet });
  }
  const giftOf = (a: ActRec): DriveGift => {
    const giver = a.character === null ? undefined : characters.get(a.character);
    return { id: a.id, character: a.character, name: giver?.debutedAt != null ? giver.name : null, amount: Number(a.payload.amount), at: iso(a.at) };
  };
  /** A drive's gifts, newest first by (time, id): the order drive_gifts takes its latest 20 in and drive_gifts_page pages by. */
  const giftsOf = (drive: Id): ActRec[] => [...acts.values()].filter((a) => a.kind === 'donation' && a.target === drive).sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
  const GIFTS_SHOWN = 20;

  /**
   * The cards set face down (face_down, 0054): which card a set is, its setter's account alone; when it ends; the spring that ended it.
   * Mirrored: a catching set card catches the one card it names on a cast (the setter takes the card, a `caught` ledger row, no payout). NOT mirrored: a Move set face down never springs on a quote
   * (no card lands on the quoting post, character, thread or board, and its phrase is never matched), a Hall Pass never ends a visit, a ward does not stop a landing, an Earn lays no boost (settlement is the server's), and a staff character is not refused a cast earn or given a plain reply where its target cannot be quoted (write_staff_act). A no-quote is mirrored: a post, a new thread, a spin and an edit are refused a quote of a stopped post in noQuoteWords. Those are the server's to test
   * (supabase/tests/0135-face-down-moves.sql); a test that needs one writes the spring with `seed.spring`.
   */
  /** The back of each card set face down: `catches` is the card a catching set card names and `phrase` the words a Move waits for, both from the card's own rules (decideSet), as set_card stores them. */
  const faceDown = new Map<Id, { account: Id; card: string; post: Id; endsAt: number; sprung: Id | null; takenBack?: Id; catches?: string; quadrant?: string; phrase?: string; passage?: string; who?: readonly Id[]; whoExcept?: boolean; refunded?: true; moved?: true }>();
  function liveBack(post: Id): { set: Id; card: string } | null {
    for (const [set, f] of faceDown) if (f.post === post && f.sprung === null && f.takenBack === undefined && f.endsAt > now()) return { set, card: f.card };
    return null;
  }
  /** The account's backs whose time passed unsprung and not taken back: their cards are in the hand again (card_held, 0148), read and never written. */
  const endedBacks = (account: Id) => [...faceDown.values()].filter((f) => f.account === account && f.sprung === null && f.takenBack === undefined && f.endsAt <= now() && f.refunded !== true && f.moved !== true);
  /** What the account holds of a card: bought, pulled, caught and returned, less played, and the backs whose time passed. */
  const heldOf = (account: AccountRec, card: string): number => (account.cards[card] ?? 0) + endedBacks(account.id).filter((f) => f.card === card).length;
  /** A back whose time passed unsprung and not taken back shows as a `returned` line at its end, with no Act and no price (my_card_ledger, 0148). */
  const endedLedger = () => [...faceDown.values()].filter((f) => f.sprung === null && f.takenBack === undefined && f.endsAt <= now() && f.moved !== true)
    .map((f) => ({ account: f.account, order: 0, ms: f.endsAt, event: { card: f.card, kind: 'returned' as const, act: null, price: 0, at: iso(f.endsAt) } satisfies CardEvent }));
  /** Before a card is spent: each back whose time passed becomes a card in the hand, once. */
  const settleBacks = (account: AccountRec): void => { for (const f of endedBacks(account.id)) { account.cards[f.card] = (account.cards[f.card] ?? 0) + 1; f.refunded = true; } };
  /** What a card's rules see on a post (card_target): its plays not caught or reversed, each ward's rarity and end, and its card backs naming no card. */
  function effectsOn(target: Id): CardEffect[] {
    const out: CardEffect[] = [];
    for (const a of acts.values()) {
      if (a.target !== target) continue;
      /* A play that is over when it lands (a card that cuts) takes no place in a stack: the post's count leaves out instant plays (place_cast, 0405). */
      if (a.kind === 'card' && a.payload.caught === undefined && !over(a.id) && onPost(a) && a.payload.instant === undefined) {
        const r = instance.cards.find((c) => c.key === a.payload.card);
        /* A skim play carries the quadrant it names, so its card's rules can refuse a second for the same one (card_target, 0151). */
        const named = r?.skim ? (a.payload.config as { quadrant?: unknown } | undefined)?.quadrant : undefined;
        /* A play whose card draws an effect says so, and says it is cleared where its saved state clears it for the post as it is now (effect_cleared, post_version). */
        const answer = r?.drawsEffect?.cleared?.(effects.get(a.id)?.state);
        const version = (): Id => { const e = edits(acts.get(target)!); return e.length > 0 ? e[e.length - 1]!.id : target; };
        const cleared = answer === true || (typeof answer === 'object' && answer !== null && answer.version === version());
        out.push({ card: String(a.payload.card), act: a.id, ...(r?.drawsEffect ? { drawing: true as const } : {}), ...(cleared ? { cleared: true as const } : {}), ...(r?.gimmick ? { gimmick: r.gimmick } : {}), ...(r?.rewind ? { rewind: r.rewind, at: iso(a.at) } : {}), ...(typeof a.payload.ends === 'string' ? { ends: a.payload.ends } : {}), ...(typeof named === 'string' ? { quadrant: named as Quadrant } : {}) });
      } else if (a.kind === 'set') {
        const f = faceDown.get(a.id);
        out.push({ card: null, act: a.id, faceDown: true, ends: iso(f?.sprung ? acts.get(f.sprung)!.at : f?.takenBack ? acts.get(f.takenBack)!.at : f?.endsAt ?? a.at) });
      }
    }
    return out;
  }

  /** A card Act that is a post's play, not one beyond a post that sits on the post it was played from (0055_card_reach.sql). */
  const onPost = (a: ActRec): boolean => (a.payload.reach ?? 'post') === 'post';
  /** The plays beyond a post (play_reach, 0055): each play's reach, its target and when it ends, never edited. */
  const reachPlays = new Map<Id, { reach: BeyondPost; target: Id; endsAt: number }>();
  /** The duel plays (`duel_sides`, 0511): each one's two characters and the window it is fought in. `play_reach`, here `reachPlays`, holds the target's side alone, so every reader of a character's effects asks the caster's here. */
  const duels = new Map<Id, { readonly caster: Id; readonly target: Id; readonly opens: number; readonly closes: number }>();
  /** The duels decided, one row each (`duel_results`, 0513); a ban's id is null where that side was not banned. */
  const duelResults: { readonly settlement: number; readonly play: Id; readonly caster: Id; readonly target: Id; readonly casterAmount: number; readonly targetAmount: number; readonly casterBan: Id | null; readonly targetBan: Id | null }[] = [];
  /** `duel_last` (0511): the character's latest duel that is not ended, with its card's name and when the rest after it ends. */
  const duelLast = (who: Id): { card: string; closes: number; restsUntil: number } | undefined => {
    const [play, d] = [...duels].filter(([p, x]) => (x.caster === who || x.target === who) && !over(p)).sort((a, b) => b[1].closes - a[1].closes)[0] ?? [];
    if (play === undefined || d === undefined) return undefined;
    const rules = instance.cards.find((k) => k.key === acts.get(play)!.payload.card)!;
    return { card: rules.name, closes: d.closes, restsUntil: d.closes + rules.duel!.restDays * DAY };
  };
  /** The characters a character-reach play is on: its target, and for a duel its caster too. */
  const sidesOf = (play: Id, target: Id): Id[] => ((d) => (d === undefined ? [target] : [target, d.caster]))(duels.get(play));
  /** The live plays on one target beyond a post, as effects (reach_effects, 0055). */
  /* Beside reversedPlays, not over(): an untaken play has no play_reach row to read here, so only the ended, the spent and the cut are asked (card_ended's reach readers). */
  const reachEffects = (reach: BeyondPost, target: Id): CardEffect[] => [...reachPlays].filter(([play, r]) => r.reach === reach && (reach === 'character' ? sidesOf(play, r.target).includes(target) : r.target === target) && r.endsAt > now() && !reversedPlays.has(play) && !spentPierces.has(play) && cutBy(play) === undefined)
    .map(([play, r]) => {
      const rules = instance.cards.find((c) => c.key === acts.get(play)!.payload.card);
      const duel = reach === 'character' ? duels.get(play) : undefined;
      return { card: String(acts.get(play)!.payload.card), act: play, reach, ends: iso(r.endsAt), ...(rules?.gimmick ? { gimmick: rules.gimmick } : {}), ...(duel ? { starts: iso(duel.opens) } : {}) };
    });
  const boardOf = (thread: Id): Id => threads.get(thread)!.board;
  /**
   * A relief or unban play, as `place_cast` writes it (0361): the Act, then the rows that do the work. A relief walks the target's live infractions oldest first and takes
   * `least(what is left, what is still wanted)` from each; an unban lifts every running ban. Neither leaves a time up or a `play_reach` row.
   */
  function landInstant(rules: CardRules, account: AccountRec, price: number, message: string, config: unknown, character: Id, target: Id, from: ActRec, at: number, pierce?: Record<string, unknown>): Answer<Act> {
    /* A card that cuts has no discipline: its Act names the Gimmick it ended and nothing else is written (place_cast, 0405). */
    const effect = rules.discipline ?? { kind: 'cut' as const };
    const targetName = characters.get(target)?.name ?? null;
    const id = uuid();
    /* What the walk will take, or the bans it will lift, is known before the Act is written: the Act carries it. */
    const total = warnOf(target);
    const wanted = effect.kind === 'relief' && effect.points === 'lightestBand' ? Math.min(settings.warnBar.bands.minor, settings.warnBar.bands.moderate, settings.warnBar.bands.severe) : total;
    const took = Math.min(wanted, total);
    const running = [...acts.values()].filter((a) => a.kind === 'ban' && a.payload.character === target && banEnd(a) > at);
    const base = { card: rules.key, message, config, reach: 'character', character: target, targetName, instant: true, ...(pierce === undefined ? {} : { pierce }) };
    const named = rules.cuts === undefined ? undefined : (config as { play: string }).play;
    const written = write({ id, character, kind: 'card', thread: from.thread, target: from.id, at, payload: named !== undefined ? { ...base, cut: { play: named, card: String(acts.get(named)!.payload.card) } } : effect.kind === 'relief' ? { ...base, took } : { ...base, lifted: running.map((b) => ({ ban: b.id, until: iso(banEnd(b)) })) } });
    if (effect.kind === 'relief') {
      let want = took;
      for (const inf of liveInfractions(target)) {
        if (want <= 0) break;
        const take = Math.min(pointsLeft(inf), want);
        if (take <= 0) continue;
        warnReliefs.push({ play: id, infraction: inf.id, points: take });
        sendSelf(characters.get(selfCharacter(inf.payload['character']) ?? '')?.owner);
        want -= take;
      }
    } else if (effect.kind === 'unban') {
      for (const b of running) { banLifts.push({ play: id, ban: b.id }); sendSelf(characters.get(selfCharacter(b.payload['character']) ?? '')?.owner); }
    }
    spend(account, price, 'play', written.id);
    recordCard(account.id, written.at, { card: rules.key, kind: 'played', act: written.id, price });
    sendAct(written);
    sendReach(written);
    return ok(publicAct(written));
  }

  /**
   * `play_card` beyond a post (0055): the target is the character (played from one of its posts), the thread or the board; its rules
   * see its own live plays and the ones above it; the Act sits in the post's thread, the thread, or the thread on the board the player named,
   * and its play_reach row ends at least(the card's lasts, reachLasts).
   */
  function playBeyond(play: 'cast' | 'use', card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, message: string, reach: BeyondPost, fromPost: Id | undefined, boardThread?: Id): Answer<Act> {
    const rules = instance.cards.find((c) => c.key === card)!;
    if (rules.cuts !== undefined && characters.get(character)?.staff !== undefined) return refuse('a staff character casts no card that ends a Gimmick');
    /* A duel is between two players' characters (place_cast, 0511). */
    if (rules.duel !== undefined && characters.get(character)?.staff !== undefined) return refuse(`a staff character cannot play ${rules.name}`);
    let thread: Id;
    let on: Id | null;
    let above: EffectsAbove;
    let from: ActRec | undefined;
    /* A use card never goes on a board, before the board is looked for (place_cast, 0148). */
    if (play === 'use' && reach === 'board') return refuse(`${rules.name} is never used on a board`);
    if (reach === 'character') {
      /* The stand-in is shown in place of an author, so a card on it would be a card on whoever it stands for (place_cast, 0357). */
      if (standInRec !== null && target === standInRec.id) return refuse('no card is played on a stand-in');
      if (!characters.has(target)) return refuse('there is no such character', 'target');
      from = fromPost ? acts.get(fromPost) : undefined;
      /* The post is read as it is shown (acts_public): a post under a live author veil is the stand-in's, so a card on its real author is a card on the stand-in, in the same words (place_cast, 0359). */
      const shown = from !== undefined && isPost(from.kind) ? shownAuthor(from, false) : null;
      if (standInRec !== null && shown === standInRec.id) return refuse('no card is played on a stand-in');
      if (!from || !isPost(from.kind) || shown !== target) return refuse('a card on a character is played from one of its posts');
      thread = from.thread;
      on = from.id;
      above = { thread: reachEffects('thread', thread), board: reachEffects('board', boardOf(thread)) };
    } else if (reach === 'thread') {
      if (!threads.has(target)) return refuse('there is no such thread', 'target');
      thread = target;
      on = [...acts.values()].find((a) => a.thread === target && a.seq === 1)?.id ?? null;
      if (!on) return refuse('that thread has no post yet');
      /* A use card on a thread is a match stipulation, so only on a thread the acting character started (place_cast, 0148), before the card's own rules are asked. */
      if (play === 'use' && acts.get(on)?.character !== character) return refuse(`${rules.name} is used on a thread your own character started`);
      above = { board: reachEffects('board', boardOf(target)) };
    } else {
      const board = boards.find((b) => b.id === target);
      if (!board) return refuse('there is no such board', 'target');
      /* A board card is written in a thread on the board, the one named (place_cast, 0438): none named, or one of another board, is asked for again; a board with no thread says to start one. */
      if (boardThread === undefined || threads.get(boardThread)?.board !== target) {
        if (![...threads.values()].some((t) => t.board === target)) return refuse(`start a thread on ${board.name} first`);
        return refuse(`pick a thread on ${board.name} to play it in`);
      }
      thread = boardThread;
      on = null;
      above = {};
    }
    const at = stamp ?? now();
    /* A character's warn points and running ban are public (the postbit shows both), so the target carries them to a discipline card's rules (card_target_reach, 0361). */
    const warned = reach === 'character' && rules.discipline !== undefined ? { warnPoints: warnOf(target), bannedUntil: ((u) => (u === null ? null : iso(u)))(bannedUntilOf(target)) } : {};
    const goal = { reach, [reach]: target, ...warned } as unknown as CardTarget;
    const effects = effectsOnTarget(goal, reachEffects(reach, target), above, new Date(at));
    const nameOf = (k: string) => instance.cards.find((c) => c.key === k)?.name ?? k;
    /* Only a cast reads the caster's pierce (place_cast); a use never does. */
    const shot = play === 'cast' ? pierceOf(character, rules.cuts === undefined ? undefined : (config as { play?: unknown } | null)?.play) : null;
    const decided = play === 'use' ? decideUse(rules, settings, goal, effects, config, message, { now: new Date(at) }) : decidePlay(rules, settings, goal, effects, config, message, { now: new Date(at), nameOf, rulesOf, caster: character, ...(shot ? { pierce: shot.upTo, rarityOf: rarityUndef } : {}) });
    if (!decided.ok) return refuse(decided.why, (message !== undefined && !casterMessage(message).ok) || decided.why === rules.needsMessage ? 'message' : 'config');
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (play === 'use' && reach === 'character' && target !== character) return refuse(`${rules.name} is used on your own character`);
    /* play_card asks not_banned of the caster before anything of the landing. */
    if (rules.duel !== undefined) {
      const banned = notBanned(character);
      if (banned) return banned;
    }
    if (rules.discipline !== undefined && reach === 'character') {
      /* place_cast's order: a staff target, then not banned (play_card), then the card's own refusal, which the rules above already said from the public facts. */
      if (characters.get(target)?.staff) return refuse(`${rules.name} lands on a player's character`);
      const banned = notBanned(character);
      if (banned) return banned;
    }
    /* Every reach asks the thread it is written in (place_cast), a board card too (0438). */
    {
      const lockedOut = lockedOutRefusal(character, thread);
      if (lockedOut) return lockedOut;
    }
    const account = me()!;
    settleBacks(account);
    if ((account.cards[card] ?? 0) < 1) return refuse(`you hold no "${card}" card; the Vending Machine sells them`);
    /* The window a scored-as card names or a duel is fought in. */
    let window: { opens: number; closes: number } | null = null;
    /* place_cast's duel refusals (0511), in its order and words, after play_card's hand and before the wallet, which the Act's write spends from: a player's target, not oneself, not banned, a window, then the caster's side and the target's, each its running duel before its rest. */
    if (rules.duel !== undefined) {
      if (characters.get(target)?.staff) return refuse(`${rules.name} lands on a player's character`);
      if (target === character) return refuse(`a character cannot play ${rules.name} on itself`);
      if (inPound(target)) return refuse(`${characters.get(target)!.name} is waiting in the Pound and earns no Aura, so it cannot be in ${rules.name}`);
      const banned = bannedUntilOf(target);
      if (banned !== null) return refuse(`${characters.get(target)!.name} is banned until ${refusalTime(iso(banned))}, and a banned character cannot be in ${rules.name}`);
      const w = scoredAsWindow();
      if (typeof w === 'string') return refuse(w);
      for (const side of [character, target]) {
        const last = duelLast(side);
        if (last === undefined) continue;
        if (last.closes > now()) return refuse(`${characters.get(side)!.name} is already in ${last.card} until ${refusalTime(iso(last.closes))}`);
        if (last.restsUntil > now()) return refuse(`${characters.get(side)!.name} was in ${last.card} and rests until ${refusalTime(iso(last.restsUntil))}`);
      }
      window = w;
    }
    const short = covers(account, decided.value.price);
    if (short) return short;
    /* A scored-as card on a character names a class the instance has and a window that can be named, once for the character in that window (place_cast, 0151). */
    if (rules.scoresAs) {
      if (!instance.classes.some((k) => k.key === (decided.value.config as { class?: unknown } | null)?.class)) return refuse('there is no such class');
      const w = scoredAsWindow();
      if (typeof w === 'string') return refuse(w);
      if ([...reachPlays].some(([play, r]) => r.reach === 'character' && r.target === target && instance.cards.find((c) => c.key === acts.get(play)!.payload.card)?.scoresAs && (lastSettled === null || acts.get(play)!.at >= lastSettled) && !reversedPlays.has(play))) {
        return refuse('this character already has a class named for the window after the next settlement');
      }
      window = w;
    }
    account.cards[card]! -= 1;
    /* A heart does its work the moment it lands: no time up, no `play_reach` row, and the Act says what it did (place_cast, 0361). */
    /* A cast records the pierce it was made under and spends it, an instant one too (place_cast, 0405). */
    const passed = shot === null ? undefined : passedWard(rules, effects, reach, shot.upTo, at);
    const pierceNote = shot === null ? undefined : { by: shot.play, card: shot.card, ...(passed === undefined ? {} : { ward: passed }) };
    if (instant(rules) && reach === 'character') {
      const landed = landInstant(rules, account, decided.value.price, decided.value.message, decided.value.config, character, target, from!, at, pierceNote);
      if (shot !== null) spentPierces.add(shot.play);
      return landed;
    }
    const bound = span(settings.reachLasts[reach]);
    /* A scored-as play lasts until its window closes, not a time from now, and names where the window starts. */
    const endsAt = window ? window.closes : at + Math.min(rules.lasts ? span(rules.lasts) : bound, bound);
    const wardPassed = shot === null ? undefined : passedWard(rules, effects, reach, shot.upTo, at);
    const written = write({ character, kind: 'card', thread, target: on, at, payload: { card, message: decided.value.message, config: decided.value.config, reach, [reach]: target, ...(reach === 'board' ? { targetName: boards.find((b) => b.id === target)?.name ?? null } : {}), ...(shot === null ? {} : { pierce: { by: shot.play, card: shot.card, ...(wardPassed === undefined ? {} : { ward: wardPassed }) } }), ...(window ? { starts: iso(window.opens) } : {}), ends: iso(endsAt) } });
    reachPlays.set(written.id, { reach, target, endsAt });
    if (rules.duel !== undefined) duels.set(written.id, { caster: character, target, opens: window!.opens, closes: window!.closes });
    if (shot !== null) spentPierces.add(shot.play);
    spend(account, decided.value.price, 'play', written.id);
    recordCard(account.id, written.at, { card, kind: 'played', act: written.id, price: decided.value.price });
    sendAct(written);
    sendReach(written);
    return ok(publicAct(written));
  }

  /**
   * scored_as_window (0151): the window a scored-as card names when it is played now: the one after the next settlement, which is the same
   * for every caster (it reads only settlements, seasons and settings), or the words of why none can be named.
   */
  function scoredAsWindow(): { opens: number; closes: number } | string {
    const opens = nextSettlement;
    const unknown = 'the next settlement\'s time is not known yet, so no window can be named; play it after that settlement';
    /* next_settlement_at (0014) is null with no settlement applied, whatever time was seeded. */
    if (opens === null || lastSettled === null) return unknown;
    /* The season the next window is in, and where it ends: an open season whose length was cut past what is settled ends at that next window. */
    const lastEnd = lastSettled;
    const s = seasons.find((z) => Date.parse(z.startsAt) <= lastEnd && (z.endsAt === null || Date.parse(z.endsAt) > lastEnd));
    const longest = s === undefined ? null : Math.max(Date.parse(s.startsAt) + span(settings.seasonLength), lastEnd);
    const seasonEnd = s === undefined ? null : s.endsAt !== null ? Date.parse(s.endsAt) : longest === lastEnd ? null : longest;
    if (seasonEnd === null || seasonEnd <= opens) return 'this season ends at the next settlement, so there is no window after it to name';
    return { opens, closes: Math.min(opens + span(settings.settlementLength), seasonEnd) };
  }

  /** set_card (0142): a Move or another set card, decided by the card's rules (decideSet, whose catch and phrase the back keeps), then the author, the hand and the post's one back are the database's. */
  function setCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, when?: SetConditions): Answer<Act> {
    const bad = request({ action: 'setCard', card, character, target, config, ...(when ? { when } : {}) });
    if (bad) return bad;
    const on = acts.get(target);
    if (!on) return refuse('there is no such post', 'target');
    const rules = instance.cards.find((c) => c.key === card)!;
    const text = (publicAct(on).currentPayload as { body?: unknown }).body;
    const forgedNow = forgedList(publicAct(on).currentPayload);
    const decided = decideSet(rules, settings, postTarget(on.id, on.kind as PostTarget['kind'], text, undefined, undefined, undefined, forgedNow), effectsOn(target), config, instance.cards, when ?? {}, new Date(now()));
    if (!decided.ok) return refuse(decided.why, 'config');
    /* As set_card (0144) says it: a named id that is not a debuted character, one message for a missing and an undebuted one, by its place in the list. */
    const unknown = (decided.value.who?.characters ?? []).findIndex((id) => characters.get(id)?.debutedAt == null);
    if (unknown >= 0) return refuse(`${unknown + 1} is not a character on the board`, 'config');
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (on.character !== character) return refuse('a card is set face down on a post of your own character\'s');
    const lockedOut = lockedOutRefusal(character, on.thread);
    if (lockedOut) return lockedOut;
    const account = me()!;
    settleBacks(account);
    if ((account.cards[card] ?? 0) < 1) return refuse(`you hold no "${card}" card; the Vending Machine sells them`);
    const short = covers(account, decided.value.price);
    if (short) return short;
    account.cards[card]! -= 1;
    const written = write({ character, kind: 'set', thread: on.thread, target, payload: {} });
    faceDown.set(written.id, { account: account.id, card, post: target, endsAt: written.at + span(settings.setLasts), sprung: null, ...(decided.value.catches === undefined ? {} : { catches: decided.value.catches }), ...(rules.trap?.outcome?.kind === 'ride' && typeof (decided.value.config as { quadrant?: unknown } | null)?.quadrant === 'string' ? { quadrant: (decided.value.config as { quadrant: string }).quadrant } : {}), ...(decided.value.phrase === undefined ? {} : { phrase: decided.value.phrase }), ...(decided.value.passage === undefined ? {} : { passage: decided.value.passage }), ...(decided.value.who === undefined ? {} : { who: decided.value.who.characters, whoExcept: decided.value.who.except }) });
    spend(account, decided.value.price, 'play', written.id);
    /* As my_card_ledger (0142) says it: whether the card can spring, from the card kinds: a set card that carries a trap, or a Move (it springs on a quote). */
    recordCard(account.id, written.at, { card, kind: 'played', act: written.id, price: decided.value.price, springs: rules.trap != null || kindOfPlay(rules) === 'cast', ...(decided.value.phrase === undefined ? {} : { phrase: decided.value.phrase }), ...(decided.value.passage === undefined ? {} : { passage: decided.value.passage }), ...(decided.value.who === undefined ? {} : { who: decided.value.who.characters, whoExcept: decided.value.who.except }) });
    sendAct(written);
    return ok(publicAct(written));
  }

  /** take_back (0148): the setter's own live back goes back to the hand, free; every other back, and one that has ended, is refused in the same words. */
  function takeBack(character: Id, set: Id): Answer<Act> {
    const bad = request({ action: 'takeBack', character, set });
    if (bad) return bad;
    /* take_back (0545): a back the caller set with a character that is no longer theirs is answered before played_by. */
    const mine = faceDown.get(set);
    if (mine && mine.account === me()!.id && characters.get(acts.get(set)!.character!)!.owner !== mine.account && mine.sprung === null && mine.takenBack === undefined && mine.endsAt > now()) {
      return refuse(`the character that set that card is no longer yours, so it can't be taken back; it ends by itself on ${new Date(mine.endsAt).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })}`);
    }
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const account = me()!;
    const nothing = 'there is no face-down card to take back there';
    const f = faceDown.get(set);
    const back = acts.get(set);
    if (!f || !back || f.account !== account.id || back.character !== character) return refuse(nothing);
    if (f.sprung !== null || f.takenBack !== undefined || f.endsAt <= now()) return refuse(nothing);
    const written = write({ character, kind: 'take_back', thread: back.thread, target: f.post, payload: { set } });
    f.takenBack = written.id;
    account.cards[f.card] = (account.cards[f.card] ?? 0) + 1;
    recordCard(account.id, written.at, { card: f.card, kind: 'returned', act: written.id, price: 0 });
    sendAct(written);
    return ok(publicAct(written));
  }

  /** A Use (play_card, 0054): decided by decideUse, on a post of the character's own, carrying its end. */
  function useCard(card: string, character: Id, target: Id, config: Readonly<Record<string, unknown>>, message: string, reach: Reach = 'post', fromPost?: Id): Answer<Act> {
    const bad = request({ action: 'useCard', card, character, target, config, message, ...(reach !== 'post' ? { reach, post: fromPost } : {}) });
    if (bad) return bad;
    if (reach !== 'post') return playBeyond('use', card, character, target, config, message, reach, fromPost);
    const on = acts.get(target);
    if (!on) return refuse('there is no such post', 'target');
    const rules = instance.cards.find((c) => c.key === card)!;
    const text = (publicAct(on).currentPayload as { body?: unknown }).body;
    const forgedNow = forgedList(publicAct(on).currentPayload);
    const decided = decideUse(rules, settings, postTarget(on.id, on.kind as PostTarget['kind'], text, undefined, undefined, undefined, forgedNow), effectsOn(target), config, message, { now: new Date(now()), nameOf: (k) => instance.cards.find((c) => c.key === k)?.name ?? k });
    if (!decided.ok) return refuse(decided.why, 'config');
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (on.character !== character) return refuse(`${rules.name} is used on your own post`);
    const account = me()!;
    settleBacks(account);
    if ((account.cards[card] ?? 0) < 1) return refuse(`you hold no "${card}" card; the Vending Machine sells them`);
    const short = covers(account, decided.value.price);
    if (short) return short;
    account.cards[card]! -= 1;
    const layer = [...acts.values()].filter((a) => a.kind === 'card' && a.target === target && a.payload.card === card && onPost(a)).length + 1;
    const at = stamp ?? now();
    const written = write({ character, kind: 'card', thread: on.thread, target, payload: { card, layer, message: decided.value.message, config: decided.value.config, ...(rules.lasts ? { ends: iso(at + span(rules.lasts)) } : {}), ...(liveVeils(target, 'totals').length === 0 ? { tally: tallyOf(target) } : {}) } });
    spend(account, decided.value.price, 'play', written.id);
    recordCard(account.id, written.at, { card, kind: 'played', act: written.id, price: decided.value.price });
    sendAct(written);
    return ok(publicAct(written));
  }

  /**
   * An edit moves the walls on its post with its words (edit_post, 0456; the act function's placesOfEdit): each group of each live draw that is still placed at the version the edit replaces is mapped against the
   * new words, under the verdict the new words hold (the edit's own `forged`, as quote_forged writes it), and its place is written against the edit's id. A group already fallen has no row for the edit and stays at its
   * box spot. The version it replaces is read as surface_groups_on reads it, through acts_public: one an admin hid has no words there, so every group on it maps from nothing and falls to its box spot; the edit is not refused.
   */
  function moveWalls(post: ActRec, before: ActRec, edit: ActRec): void {
    const old = hiddenVersions.has(before.id) ? contentOf('', forgedSet(forgedList(before.payload))) : contentAt(before);
    const next = contentAt(edit);
    for (const [play, s] of surfaceRecs) {
      if (playOf(play)?.target !== post.id) continue;
      for (const draw of s.grids.keys()) {
        const here = surfacePlaces.get(draw)?.get(before.id);
        if (!here) continue;
        const alive = [...here].filter(([, place]) => place !== null);
        const moved = mapPlaces(old, next, alive.map(([, place]) => place!));
        surfacePlaces.get(draw)!.set(edit.id, new Map(alive.map(([grp], i) => [grp, moved[i] ?? null])));
      }
    }
  }

  function edit(target: Id, character: Id, body: string, poll?: PollDraft | { readonly removed: true }): Answer<Act> {
    const bad = request({ action: 'edit', post: target, character, body, ...(poll ? { poll } : {}) });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    const banned = notBanned(character);
    if (banned) return banned;
    const original = acts.get(target);
    if (!original || original.kind !== 'post' || original.character !== character) return refuse('that is not a post of this character\'s');
    /* edit_post (0545): a hidden version is edited by the account that wrote it alone. */
    const current = versionOf(original);
    if (hiddenVersions.has(current.id) && !heldThen(me()!.id, character, current)) return refuse('An admin hid this post, so it can\'t be edited. Only an admin can bring it back.');
    const stopped = stoppedQuote(original.thread, null, body, String(edits(original).at(-1)?.payload.body ?? original.payload.body ?? ''), forgedQuotes(body, stamp ?? now()));
    if (stopped) return refuse(stopped);
    /* edit_post: a poll that has a ballot, or has closed, cannot change; the words still edit (a removal on a post with no poll writes nothing). */
    const had = poll ? currentPoll(target) : undefined;
    if (had !== undefined && ballotsOn(had.id).length > 0) return refuse('a poll cannot change once a ballot is cast; you can still close it');
    if (had !== undefined && now() >= pollEnd(had)) return refuse('a closed poll cannot change');
    const before = versionOf(original);
    const written = write({ character, kind: 'edit', thread: original.thread, target, payload: { body } });
    moveWalls(original, before, written);
    if (poll && 'removed' in poll) { if (had !== undefined) write({ character, kind: 'poll', thread: original.thread, target, payload: { removed: true } }); }
    else if (poll) writePoll(original, character, poll);
    sendAct(original);
    return ok(publicAct(original));
  }

  /**
   * When an Act makes a class public (class_reveals, 0435): its own time, except an announcement written ahead of its Turn, which counts from the moment the Turn took effect
   * (its class_history row's start) and not at all while the Turn has not landed, or never will.
   */
  const revealedAt = (a: ActRec): number | null => {
    if (a.kind !== 'announce' || a.payload.ahead !== true) return a.at;
    const landed = a.character === null ? undefined : characters.get(a.character)?.history.find((h) => h.announce === a.id);
    return landed === undefined ? null : landed.at;
  };

  /** When the character's current class was made public: the latest of its unmask Acts and class-carrying announces of that class, at or after the class began (the filter `classReveals` uses). */
  function classShownAt(c: CharRec): number | null {
    const now = classNow(c);
    let latest: number | null = null;
    for (const a of acts.values()) {
      if (a.character !== c.id || a.at < now.at) continue;
      if (a.kind !== 'unmask' && !(a.kind === 'announce' && typeof a.payload.class === 'string')) continue;
      if (a.payload.class !== now.cls) continue;
      const shownAt = revealedAt(a);
      if (shownAt === null) continue;
      if (latest === null || shownAt > latest) latest = shownAt;
    }
    return latest;
  }

  function unmask(character: Id, thread: Id, message: string): Answer<Act> {
    const bad = request({ action: 'unmask', character, thread, message });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (classShownAt(c) !== null) return refuse(ALREADY_PUBLIC);
    const found = threadAndBoard(thread);
    if (isRefusal(found)) return found;
    if (found.board.isSystem) return refuse(SYSTEM_BOARD);
    const written = write({ character, kind: 'unmask', thread, payload: { class: classNow(c).cls, message: message.trim(), via: 'act' } });
    sendAct(written);
    return ok(publicAct(written));
  }

  type TurnAnswer = { class: string; loudness: 'silent' | 'announced'; showFrom: boolean; showTo: boolean; takesEffectAt: string | null; announced: { act: Id; thread: Id } | null };
  /** committed_turn_refusal (0435): a Turn a settlement passed over (`dueAt`, masks_change's unmask backstop) takes effect at the first later window it can, which no time names. */
  const stands = (c: CharRec) => `that Turn was announced, so it stands until it takes effect at ${c.pending?.dueAt !== undefined ? 'the next settlement it can' : takesEffectAt() ?? 'the next settlement'}`;

  /**
   * turn_thread_checks (0435), in its order and the SQL's words: not_banned, the thread exists, not the System's board, not_locked_out, not_closed, not_barred.
   * The fake carries every one of them; a bar is the fake's `barsOf`, a conferGroup move's, so it is refused only where such a move is in force.
   */
  function turnThreadRefusal(c: CharRec, thread: Id): Refusal | null {
    const banned = notBanned(c.id);
    if (banned) return banned;
    const found = threadAndBoard(thread);
    if (isRefusal(found)) return found;
    if (found.board.isSystem) return refuse(SYSTEM_BOARD);
    const lockedOut = lockedOutRefusal(c.id, thread);
    if (lockedOut) return lockedOut;
    const closed = closedRefusal(found.board);
    if (closed) return closed;
    /* not_barred (0880): the latest end over every bar on the board, and "a time not yet set" while any of them has none. */
    const bars = barsOf(c.id).filter((b) => b.board === found.board.id);
    if (bars.length > 0) {
      const until = barsEnd(bars);
      return refuse(`${c.name} is barred from posting on ${boardNow(found.board).name} until ${until === null ? 'a time not yet set' : refusalTime(iso(Math.ceil(Date.parse(until) / 60_000) * 60_000))}`);
    }
    return null;
  }

  /** write_announce with `ahead` (0435): the character's own announce Act of a Turn, written when it is asked; the class it Turns from is named only where `showFrom`, the class it takes only where `showTo`. */
  function writeAhead(c: CharRec, thread: Id, to: string, showFrom: boolean, showTo: boolean): Act {
    const payload: Record<string, unknown> = { what: 'turn', ahead: true };
    if (showFrom) payload.was = classNow(c).cls;
    if (showTo) payload.class = to;
    const written = write({ character: c.id, kind: 'announce', thread, payload });
    sendAct(written);
    return publicAct(written);
  }

  function turn(character: Id, to: string, loudness: 'silent' | 'announced', showFrom: boolean, showTo: boolean, thread?: Id): Answer<TurnAnswer> {
    const bad = request({ action: 'turn', character, class: to, loudness, showFrom, showTo, ...(thread === undefined ? {} : { thread }) });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (c.pending?.announced) return refuse(stands(c));
    if (classNow(c).cls === to) return refuse(c.pending ? 'this character already is one: withdraw its waiting Turn to keep it' : 'this character already is one');
    const opens = turnOpens(c);
    if (opens !== null) return refuse(`this character can Turn again at ${iso(opens).replace(/\.\d+Z$/, 'Z')}`);
    if (loudness === 'announced') {
      const barred = turnThreadRefusal(c, thread!);
      if (barred) return barred;
    }
    // Asked again before the settlement, it is the same Turn, changed (unless announced: that stands).
    let told: Act | null = null;
    if (loudness === 'announced') told = writeAhead(c, thread!, to, showFrom, showTo);
    c.pending = { class: to, loudness, showFrom, showTo, takesEffectAt: null, announced: told === null ? null : { act: told.id, thread: thread!, seq: told.seq ?? 0, title: threads.get(thread!)!.title }, asked: now() };
    return ok({ class: to, loudness, showFrom, showTo, takesEffectAt: takesEffectAt(), announced: told === null ? null : { act: told.id, thread: thread! } });
  }

  function announceTurn(character: Id, thread: Id, showFrom: boolean, showTo: boolean): Answer<TurnAnswer> {
    const bad = request({ action: 'announceTurn', character, thread, showFrom, showTo });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (!c.pending) return refuse('no Turn of that character is waiting');
    if (c.pending.announced) return refuse('that Turn was announced already');
    const barred = turnThreadRefusal(c, thread);
    if (barred) return barred;
    const told = writeAhead(c, thread, c.pending.class, showFrom, showTo);
    c.pending = { ...c.pending, loudness: 'announced', showFrom, showTo, announced: { act: told.id, thread, seq: told.seq ?? 0, title: threads.get(thread)!.title } };
    return ok({ class: c.pending.class, loudness: 'announced', showFrom, showTo, takesEffectAt: takesEffectAt(), announced: { act: told.id, thread } });
  }

  function withdrawTurn(character: Id): Answer<{ withdrawn: true }> {
    const bad = request({ action: 'withdrawTurn', character });
    if (bad) return bad;
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (!c.pending) return refuse('no Turn of that character is waiting');
    if (c.pending.announced) return refuse(stands(c));
    c.pending = null;
    return ok({ withdrawn: true });
  }

  /** The SQL's words (pronouns_hold, 0124 and 0960): a set is held and stored normalized (trimmed and lowercased, a repeat left out), as the real client sends it. The set given replaces every set: this build's client says how many there are, so the database's keeping of the others for an old tab has nothing to stand in for here. */
  const PRONOUNS_REFUSAL = 'pronouns are five words of 1 to 12 letters';
  const pronounsHold = (set: PronounSet) => pronounProblems(normalizePronouns(set)).length === 0;

  function createCharacter(name: string, cls: string, pronouns?: PronounSet): Answer<CreatedCharacter> {
    const bad = request({ action: 'createCharacter', name, class: cls });
    if (bad) return bad;
    const account = me()!;
    const named = name.replace(/^ +| +$/g, '');
    if (ownedCount(account.id) >= settings.charactersPerPlayer) return refuse(`a player runs at most ${settings.charactersPerPlayer} characters`);
    if ([...characters.values()].some((c) => sameName(c.name, named))) return refuse('that name is taken');
    if (pronouns !== undefined && !pronounsHold(pronouns)) return refuse(PRONOUNS_REFUSAL);
    // Active at once, and no Act (0436): nothing announces a new character.
    const c = addCharacter(account.id, named, cls, { debuted: true, ...(pronouns === undefined ? {} : { pronouns: normalizePronouns(pronouns) }) });
    grantWelcomePack(account);
    for (const [address, row] of applications) if (row.account === account.id) applications.delete(address);
    return ok({ id: c.id, name: c.name, class: cls });
  }

  function addCharacter(owner: Id, name: string, cls: string, o: { debuted: boolean; retired?: boolean; at?: number; pronouns?: PronounSet }): CharRec {
    const at = o.at ?? now();
    const c: CharRec = {
      id: uuid(), owner, name, createdAt: at, debutedAt: o.debuted ? at : null, retiredAt: o.retired ? at : null,
      history: [{ cls, at }], pending: null, presenceHidden: false, title: '', signature: '', pipStyle: options.instance.pipStyles[0]?.key ?? 'default',
      pronouns: o.pronouns ?? settings.pronouns,
      square: null, portrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], shown: [],
    };
    characters.set(c.id, c);
    return c;
  }

  const openInvites = (account: Id) => invites.filter((i) => i.owner === account && i.usedBy === null && now() < i.issuedAt + span(settings.inviteLifetime));
  const newCode = (id: number) => `invite-${id}-${++counter}`;

  function createInvite(): Answer<{ invite: number; code: string }> {
    const bad = request({ action: 'createInvite' });
    if (bad) return bad;
    const account = me()!;
    const open = openInvites(account.id).length;
    if (!account.admin && open >= settings.invitesPerPlayer) return refuse(`you hold ${open} open invites, the most there are: one used or expired frees one`);
    const id = invites.length + 1;
    invites.push({ id, owner: account.id, code: newCode(id), createdAt: now(), issuedAt: now(), usedBy: null });
    return ok({ invite: id, code: invites.at(-1)!.code });
  }

  function reissueInvite(invite: number): Answer<{ invite: number; code: string }> {
    const bad = request({ action: 'reissueInvite', invite });
    if (bad) return bad;
    const found = invites.find((i) => i.id === invite && i.owner === me()!.id && i.usedBy === null);
    if (!found) return refuse(`you have no unused invite ${invite}`);
    found.code = newCode(found.id);
    found.issuedAt = now();
    return ok({ invite, code: found.code });
  }

  const liveInvite = (code: string | null) => (code === null ? undefined : invites.find((i) => i.code === code && i.usedBy === null && now() < i.issuedAt + span(settings.inviteLifetime)));

  /** What opening an account with `code` for `email` does: the account, or why not and the way on. */
  function tryOpen(email: string, code: string | null): { account: Id } | { why: string; way: string } {
    if (settings.registrationMode === 'closed') return { why: 'registration is closed', way: 'when an admin opens it again, your next sign-in opens your account' };
    const valid = liveInvite(code);
    if (settings.registrationMode === 'invite' && !valid) return { why: 'that invite opens nothing', way: 'open the account with another invite' };
    const account = addAccount(email);
    if (valid) valid.usedBy = account.id;
    return { account: account.id };
  }

  /** `open_account` for an address signing in: a waiting application's invite before `code`, then its character, as that session. */
  function openFor(email: string, code: string | null): ReturnType<typeof tryOpen> {
    const found = applications.get(email);
    const waiting = found && found.account === null && now() < found.expiresAt ? found : undefined;
    const opened = tryOpen(email, waiting && liveInvite(waiting.invite) ? waiting.invite : code);
    if (!('account' in opened)) return opened;
    /* Listeners hear a session a microtask later, so the character is there when they do. */
    setSession({ email, account: opened.account });
    if (waiting) {
      if (createCharacter(waiting.name, waiting.class, waiting.pronouns).ok) applications.delete(email);
      else waiting.account = opened.account;
    }
    return opened;
  }

  /** An address whose account exists opens nothing, so a waiting application for it is dropped; a marked one stays. */
  const dropWaiting = (email: string) => { if (applications.get(email)?.account === null) applications.delete(email); };

  /** The account function's checks of a form, in its order; then the row, held over a waiting one (`save_application`). */
  function saveApplication(address: string, invite: string | null, conduct: number | null, form: { readonly name: string; readonly class: string; readonly pronouns: PronounSet }): Refusal | null {
    /* createCharacter's own parse of the name, asked with a class that holds so that only the name can fail. */
    const parsed = decide({ action: 'createCharacter', name: form.name, class: instance.classes[0]!.key }, instance);
    if (!parsed.ok) return refuse(parsed.why, parsed.field);
    const name = String(parsed.args.name);
    if (!instance.classes.some((c) => c.key === form.class)) return refuse(`there is no class ${JSON.stringify(form.class)}`, 'class');
    const lowered = Object.fromEntries(Object.entries(form.pronouns).map(([k, x]) => [k, typeof x === 'string' ? x.trim().toLowerCase() : x]));
    const problems = pronounProblems(lowered);
    if (problems.length) return refuse(problems.join('; '), 'pronouns');
    if ([...characters.values()].some((c) => sameName(c.name, name))) return refuse('that name is taken', 'name');
    if (settings.registrationMode === 'closed') return refuse('registration is closed, so no applications are taken', 'registration');
    if (settings.registrationMode === 'invite' && !liveInvite(invite)) return refuse('that invite opens nothing', 'invite');
    for (const [held, row] of applications) if (row.expiresAt <= now()) applications.delete(held);
    if ((applications.get(address)?.account ?? null) === null) {
      applications.set(address, { name, class: form.class, pronouns: normalizePronouns(form.pronouns), invite, conduct, expiresAt: now() + 7 * 86_400_000, account: null });
    }
    return null;
  }

  /* ------------------------------------------------------- gear, trophies, events ---- */
  const cosmetics = () => instance.settings.cosmetics;
  /** A trophy kind as `trophy_kinds` holds it: the instance's own, then an admin's. `art` is a URL for an admin's kind, null for the instance's (whose art is its UI's). */
  const kindOf = (key: string): { key: string; name: string; line: string | null; belt: boolean; art: string | null; sprite: TrophySprite | null } | undefined => {
    const own = instance.trophies.kinds.find((k) => k.key === key);
    if (own) return { key: own.key, name: own.name, line: own.line ?? null, belt: own.belt === true, art: null, sprite: null };
    const made = madeKinds.find((k) => k.key === key);
    /* A made kind's sprite is read as `trophy_item` reads it: its size where both sides are whole numbers from 1 to 16, else null. */
    return made ? { key: made.key, name: made.name, line: made.line, belt: made.belt, art: made.art === null ? null : `https://trophies.fake.test/${made.art}`, sprite: made.size !== null && [made.size.width, made.size.height].every((n) => Number.isInteger(n) && n >= 1 && n <= 16) ? { ...made.size } : null } : undefined;
  };
  const standing = (trophy: string) => awards.filter((a) => a.trophy === trophy && !a.reversed);
  /** The order of two awards in time, by (`at`, `id`), as every read of a belt's reigns orders them. */
  const byReign = (x: (typeof awards)[number], y: (typeof awards)[number]): number => x.at - y.at || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  /** `reign_end` (0900): the instant of the next standing award of the same belt; null where there is none, or where the trophy is no belt. */
  const reignEnd = (a: (typeof awards)[number]): number | null => {
    if (!kindOf(a.trophy)?.belt) return null;
    return standing(a.trophy).sort(byReign).find((x) => byReign(x, a) > 0)?.at ?? null;
  };
  /** Whether a standing award of a belt is held now: its reign has no end. */
  const heldNow = (a: (typeof awards)[number]): boolean => reignEnd(a) === null;
  const shownOf = (a: (typeof awards)[number]): ShownTrophy => {
    const k = kindOf(a.trophy)!;
    return { award: a.id, trophy: a.trophy, name: k.name, art: k.art, belt: k.belt, held: k.belt && heldNow(a), sprite: k.sprite };
  };
  /** `trophy_shelf`: the awards a character shows in its order, then every belt it holds that is not among them; a belt whose reign has ended is neither. */
  function shelf(character: Id): ShownTrophy[] {
    const c = charOf(character)!;
    const shown = c.shown.map((id) => awards.find((a) => a.id === id)).filter((a): a is (typeof awards)[number] => a !== undefined && !a.reversed && heldNow(a)).map(shownOf);
    const belts = awards.filter((a) => a.character === character && !a.reversed && kindOf(a.trophy)?.belt && !c.shown.includes(a.id) && heldNow(a)).sort((x, y) => y.at - x.at).map(shownOf);
    return [...shown, ...belts];
  }
  const WORDS: Record<string, string> = { season: 'the season', demand: 'a met demand', admin: 'an admin'};
  /** The link data `trophy_item` gives for a Boss's or a met demand's award: the move's Act, thread and number there. */
  const moveOf = (a: (typeof awards)[number]): TrophyItem['move'] => {
    const m = a.move === null ? undefined : acts.get(a.move);
    return m && m.kind === 'move' && m.seq !== null ? { act: m.id, thread: m.thread, seq: m.seq } : null;
  };
  /** `trophy_item`'s words for who gave: the Boss's own name, "<Name>, the Boss", where one stands. */
  const givenBy = (by: string): string => {
    if (by !== 'boss') return WORDS[by]!;
    const boss = [...characters.values()].find((c) => c.staff?.office === 'boss' && c.debutedAt !== null && c.retiredAt === null);
    return boss ? `${boss.name}, the Boss` : 'the Boss';
  };
  /** `piece_problem`'s words for the predicate `pieceProblem` names. */
  const pieceWords = (piece: Piece, most: number): string | null => {
    if (typeof piece !== 'object' || piece === null) return 'a piece is an object giving its gear, x, y, w, turn and layer';
    if (typeof piece.gear !== 'string') return 'a piece names its gear';
    const why = ((): string | null => {
      const within = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
      if (!within(piece.x, 0, 1)) return 'a piece\'s x is outside the portrait';
      if (!within(piece.y, 0, 1)) return 'a piece\'s y is outside the portrait';
      if (!within(piece.w, PIECE_WIDTH.least, PIECE_WIDTH.most)) return 'a piece\'s width is from 0.05 to 1.5 of the portrait\'s width';
      if (!within(piece.turn, -PIECE_TURN_MOST, PIECE_TURN_MOST)) return 'a piece\'s turn is from -180 to 180 degrees';
      if (piece.view != null && !(GEAR_VIEWS as readonly unknown[]).includes(piece.view)) return 'a piece\'s view is side-left, three-quarter-left, front, three-quarter-right or side-right';
      if (!Number.isInteger(piece.layer) || !within(piece.layer, 0, most - 1)) return `a piece's layer is a whole number below ${most}`;
      return null;
    })();
    return why;
  };

  /** `my_wardrobe`: each gear the player holds, with where its copies are worn among the player's own characters. */
  function wardrobe(): Answer<WardrobeItem[]> {
    sweepOffers();
    const account = me();
    if (!account) return refuse('sign in to dress a character');
    return ok(Object.entries(account.gear).filter(([, held]) => held > 0).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).map(([gear, held]): WardrobeItem => ({
      gear, rarity: instance.gear.find((g) => g.key === gear)?.rarity ?? 'common', held,
      /* One entry for each piece worn, as my_wardrobe lists them. */
      wornBy: [...characters.values()].filter((c) => c.owner === account.id).flatMap((c) => c.outfit.filter((o) => o.gear === gear).map(() => c.id)).sort(),
    })));
  }

  /** `set_outfit` (0205): the checks in the server's order and words, the whole outfit replacing the one before. */
  function setOutfit(character: Id, pieces: readonly Piece[]): Answer<{ worn: number }> {
    const c = acting(character);
    if (isRefusal(c)) return c;
    const account = me()!;
    const most = cosmetics().gear.wornMost;
    if (!Array.isArray(pieces)) return refuse('an outfit is a list of pieces');
    if (pieces.length > most) return refuse(`${pieces.length} pieces are worn; at most ${most}`);
    for (const piece of pieces) {
      const why = pieceWords(piece, most);
      if (why) return refuse(why);
      if (!instance.gear.some((g) => g.key === piece.gear)) return refuse(`there is no gear "${piece.gear}"`);
    }
    const elsewhere: Record<string, number> = {};
    for (const o of characters.values()) if (o.owner === account.id && o.id !== c.id) for (const w of o.outfit) elsewhere[w.gear] = (elsewhere[w.gear] ?? 0) + 1;
    const problems = outfitProblems(pieces, account.gear, elsewhere, cosmetics());
    if (problems.length > 0) return refuse(problems.join('; '));
    c.outfit = pieces.map((p) => ({ gear: p.gear, x: p.x, y: p.y, w: p.w, turn: p.turn, layer: p.layer, view: p.view ?? null })).sort((a, b) => a.layer - b.layer);
    return ok({ worn: pieces.length });
  }

  /** `trophies_of` (0206): a page of a character's standing awards, newest first. */
  function trophiesOf(character: Id, cursor?: TrophyCursor): TrophyPage {
    const PAGE = TROPHIES_PAGE;
    const before = cursor ? Date.parse(cursor.before) : null;
    const all = awards.filter((a) => a.character === character && !a.reversed && (before === null || a.at < before || (a.at === before && a.id < cursor!.beforeId)))
      .sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
    return {
      awards: all.slice(0, PAGE).map((a): TrophyItem => {
        const end = reignEnd(a);
        return { ...shownOf(a), line: a.line ?? (end === null ? kindOf(a.trophy)!.line : null), at: iso(a.at), ended: end === null ? null : iso(end), by: givenBy(a.by), season: a.season, move: moveOf(a), shown: end === null && characters.get(a.character)?.shown.includes(a.id) === true };
      }),
      more: all.length > PAGE,
    };
  }

  /** `belt_lineage` (0206, 0211): a page of reigns, newest first, from the cursor (the last reign's `began` and award). */
  function beltLineage(trophy: string, cursor?: BeltCursor): Answer<BeltPage> {
    const k = kindOf(trophy);
    if (!k) return refuse(`there is no trophy "${trophy}"`);
    if (!k.belt) return refuse(`"${trophy}" is not a belt`);
    const line = standing(trophy).sort(byReign);
    const before = cursor ? Date.parse(cursor.before) : null;
    const newest = line.map((a) => { const end = reignEnd(a); return { a, ended: end === null ? null : iso(end) }; }).reverse()
      .filter(({ a }) => before === null || a.at < before || (a.at === before && a.id < cursor!.beforeId));
    return ok({
      reigns: newest.slice(0, REIGNS_PAGE).map(({ a, ended }): BeltReign => ({ award: a.id, character: a.character, name: characters.get(a.character)?.name ?? '', began: iso(a.at), ended, by: givenBy(a.by) })),
      more: newest.length > REIGNS_PAGE,
    });
  }

  /** `show_trophies` (0206): the whole set replaces the one before. */
  function showTrophies(character: Id, chosen: readonly Id[]): Answer<{ shown: number }> {
    const c = acting(character);
    if (isRefusal(c)) return c;
    if (!Array.isArray(chosen)) return refuse('the awards shown are a list');
    const most = cosmetics().trophies.shownMost;
    if (chosen.length > most) return refuse(`${chosen.length} trophies are shown; at most ${most}`);
    if (new Set(chosen).size !== chosen.length) return refuse('a trophy is shown once');
    for (const id of chosen) {
      const a = awards.find((x) => x.id === id);
      if (!a || a.character !== character) return refuse('that trophy is not this character\'s');
      if (a.reversed) return refuse('that trophy has been taken back');
      if (!heldNow(a)) return refuse('a belt is shown only while it is held');
    }
    c.shown = [...chosen];
    return ok({ shown: chosen.length });
  }

  /** The weighted pick `draw_by_rarity` makes: a rarity by its weight, then one of that rarity's keys, from the fake's own random. */
  function drawByRarity(pool: readonly { key: string; rarity?: Rarity }[], weights: Readonly<Partial<Record<Rarity, number>>>): { key: string; rarity: Rarity } | null {
    const live = RARITIES.filter((r) => (weights[r] ?? 0) > 0 && pool.some((x) => x.rarity === r));
    const total = live.reduce((n, r) => n + weights[r]!, 0);
    if (total === 0) return null;
    let at = random() * total;
    const rarity = live.find((r) => (at -= weights[r]!) < 0) ?? live[live.length - 1]!;
    const keys = pool.filter((x) => x.rarity === rarity);
    return { key: keys[Math.floor(random() * keys.length)]!.key, rarity };
  }

  /** What a Random Event that names no item may draw: gear that is not `eventOnly`, cards in print, not withheld and not `eventOnly` (`draw_pool`). */
  function drawable(outcome: 'gear' | 'card'): { key: string; rarity: Rarity }[] {
    return outcome === 'gear'
      ? instance.gear.filter((g) => g.eventOnly !== true)
      : instance.cards.filter((k) => inPrint(k) && k.eventOnly !== true && !withheld(k, instance.settings)).map((k) => ({ key: k.key, rarity: k.rarity }));
  }

  /** `event_pool` (0453): a line naming an item is eligible when that item can be given now (`eventOnly` is fine); one naming none, when a weighted rarity holds a drawable item; a `line` line always. */
  function lineEligible(l: { readonly outcome: 'line' | 'gear' | 'card'; readonly item?: string }, cfg: ReturnType<typeof cosmetics>['events']): boolean {
    if (l.outcome === 'line') return true;
    if (l.item !== undefined) {
      if (l.outcome === 'gear') return instance.gear.some((g) => g.key === l.item);
      const card = instance.cards.find((k) => k.key === l.item);
      return card !== undefined && inPrint(card) && !withheld(card, instance.settings);
    }
    const weights = l.outcome === 'gear' ? cfg.gearRarity : cfg.cardRarity;
    return drawable(l.outcome).some((x) => (weights[x.rarity] ?? 0) > 0);
  }

  /** `random_event` (0207): null inside the window, at the day's most, or on a draw of nothing; a found item is the account's at once. */
  function randomEvent(character: Id): Answer<RandomEvent | null> {
    const c = acting(character);
    if (isRefusal(c)) return c;
    const account = me()!;
    const cfg = cosmetics().events;
    if (account.rolledAt !== null && account.rolledAt > now() - cfg.windowMinutes * MINUTE) return ok(null);
    if (account.eventsAt.filter((t) => t > now() - DAY).length >= cfg.dayMost) return ok(null);
    /* Nothing scripted and the odds not turned on (`Seed.eventsOn`): the roll finds nothing and uses nothing up. */
    if (scripted.length === 0 && !weightedEvents) return ok(null);
    account.rolledAt = now();
    let outcome: RandomEvent['outcome'] | 'none';
    let item: string | null = null;
    let rarity: Rarity | null = null;
    let lineKey: string | null = null;
    let eventRarity: Rarity = 'common';
    const next = scripted.shift();
    if (next === null) return ok(null);
    if (next !== undefined) {
      outcome = next.outcome;
      item = next.item ?? null;
      rarity = (outcome === 'gear' ? instance.gear.find((g) => g.key === item)?.rarity : outcome === 'card' ? instance.cards.find((k) => k.key === item)?.rarity : null) ?? null;
      lineKey = next.line ?? null;
      /* A scripted event says its own rarity, else its line's, else common. */
      const scriptedLine = lineKey === null ? undefined : instance.events.lines.find((l) => l.key === lineKey);
      eventRarity = next.eventRarity ?? (scriptedLine ? lineRarity(scriptedLine) : 'common');
    } else {
      /* `random_event`'s draw order (0453): the outcome; the event's rarity among the weighted rarities that hold an eligible line; a line of it by key; then the line's named item with no draw, else `drawByRarity`. The fake walks `RARITIES` order, and its `random()` is not SQL's `random()`: it mirrors the count and order of the draws, not a seeded replay. */
      const o = { ...cfg.outcomes, none: cfg.outcomes.none ?? 0 };
      const total = o.line + o.gear + o.card + o.none;
      let at = random() * total;
      outcome = (['line', 'gear', 'card', 'none'] as const).find((k) => (at -= o[k]) < 0 && o[k] > 0) ?? 'none';
      if (outcome === 'none') return ok(null);
      const eligible = instance.events.lines.filter((l) => l.outcome === outcome && lineEligible(l, cfg));
      const weights = cfg.eventRarity ?? { common: 1 };
      const live = RARITIES.filter((r) => (weights[r] ?? 0) > 0 && eligible.some((l) => lineRarity(l) === r));
      const sum = live.reduce((n, r) => n + weights[r]!, 0);
      if (sum === 0) return ok(null);
      let pick = random() * sum;
      eventRarity = live.find((r) => (pick -= weights[r]!) < 0) ?? live[live.length - 1]!;
      const lines = eligible.filter((l) => lineRarity(l) === eventRarity).map((l) => l.key).sort();
      lineKey = lines[Math.floor(random() * lines.length)]!;
      if (outcome !== 'line') {
        const named = instance.events.lines.find((l) => l.key === lineKey)!.item;
        if (named !== undefined) {
          item = named;
          rarity = (outcome === 'gear' ? instance.gear.find((g) => g.key === named)?.rarity : instance.cards.find((k) => k.key === named)?.rarity) ?? null;
        } else {
          const drawn = drawByRarity(drawable(outcome), outcome === 'gear' ? cfg.gearRarity : cfg.cardRarity);
          if (!drawn) return ok(null);
          item = drawn.key;
          rarity = drawn.rarity;
        }
      }
    }
    if (outcome === 'gear' && item) account.gear[item] = (account.gear[item] ?? 0) + 1;
    if (outcome === 'card' && item) account.cards[item] = (account.cards[item] ?? 0) + 1;
    account.eventsAt.push(now());
    /* The line is its text with `{item}` still in it, which the dialog fills; a key the instance does not have says nothing. */
    const said = lineKey === null ? undefined : instance.events.lines.find((l) => l.key === lineKey);
    const event = uuid();
    cosmeticEvents.push({ account: account.id, ms: now(), row: { ...NO_COSMETIC, kind: 'found', id: event, at: iso(now()), character, outcome, item, text: said?.text ?? null } });
    return ok({ event, outcome, item, rarity, eventRarity, line: said?.text ?? null, ...(said ? { lineKey: said.key } : {}), character });
  }

  /** The admin's hand over gear and trophies (0205, 0206): the words are `only_admins`'s and each function's own. */
  const adminOnly = (doing: string): Refusal | null => (me()?.admin ? null : refuse(`only an admin ${doing}`));
  /** award_trophy's checks and its row, once an admin is known to be the caller. */
  const awardByAdmin = (trophy: string, character: Id, line?: string): Answer<{ readonly award: Id }> => {
    if (!kindOf(trophy)) return refuse(`there is no trophy "${trophy}"`);
    const said = lineWords(line);
    if (typeof said === 'object' && said !== null) return said;
    const c = characters.get(character);
    if (!c) return refuse('there is no such character');
    if (c.staff) return refuse('a staff character is never given a trophy');
    if (inPound(character)) return refuse('that character is in the Pound');
    if (c.debutedAt === null) return refuse('that character has not debuted');
    const id = uuid();
    awards.push({ id, trophy, character, at: now(), by: 'admin', line: said, season: null, move: null, reversed: false });
    return ok({ award: id });
  };
  const lineWords = (said: string | null | undefined): string | Refusal | null => {
    const t = said == null ? null : said.trim() === '' ? null : said.trim();
    return t !== null && [...t].length > 200 ? refuse('a trophy\'s words are at most 200 characters') : t;
  };

  function addAccount(email: string, createdAt = now()): AccountRec {
    const a: AccountRec = {
      id: uuid(), email, createdAt, admin: false, prefs: DEFAULT_PREFERENCES, wallet: 0, cards: {}, gear: {}, rolledAt: null, eventsAt: [], reading: new Map(), follows: new Map(),
      estimate: { entries: [], lines: [], crowd: null }, asked: null,
    };
    accounts.set(a.id, a);
    byEmail.set(email, a.id);
    return a;
  }

  /* ------------------------------------------------------------------ the api ---- */
  /**
   * The season's standings, every debuted character ranked, as standings_page pages them: by standing, ties sharing a place, then by name. A place is dense (#453): one
   * more than the distinct standings above, so a tie never costs the next standing its place. Only a standing above zero is placed: 0 or below is null (#492).
   * In memory, so the whole of it.
   */
  const ranking = (): Standing[] => {
    const listed = [...characters.values()].filter((c) => c.debutedAt !== null).map((c) => ({ character: c.id, name: c.name, standing: standingOf.get(c.id) ?? 0 }));
    return listed
      .map((s): Standing => ({ ...s, face: faceOf(s.character), place: s.standing > 0 ? 1 + new Set(listed.filter((o) => o.standing > s.standing).map((o) => o.standing)).size : null }))
      .sort((a, b) => b.standing - a.standing || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  };
  /** When the open chatter session of a staff character began, or null: none open, or it is no persona in play (not a posting office, so one waiting or benched has none). */
  const inSession = (c: CharRec): number | null => {
    /* The posting offices (boss, mod, member) are in session; one waiting or benched is not listed (0415's staff_office_now test). */
    if (c.staff?.office !== 'boss' && c.staff?.office !== 'mod' && c.staff?.office !== 'member') return null;
    const at = now();
    const open = staffSessions.filter((x) => x.staff === c.staff!.key && x.startsAt <= at && at < x.endsAt);
    return open.length === 0 ? null : Math.min(...open.map((x) => x.startsAt));
  };
  /** The ids a body tags, as persona_tags_of reads them (0800): the mentions outside any quote, `[code]` and `[noparse]`, a link's words included, the first five distinct in order of first appearance. */
  const tagsOf = (body: string): Id[] => {
    const found = new Set<Id>();
    const walk = (nodes: readonly BbNode[]): void => {
      for (const n of nodes) {
        if (n.type === 'mention') found.add(n.id.toLowerCase());
        else if (n.type === 'text') for (const id of mentionIds(n.text)) found.add(id);
        else if (n.type === 'list') n.items.forEach(walk);
        else if (n.type !== 'quote' && n.type !== 'counterfeit' && 'children' in n) walk(n.children);
      }
    };
    walk(parse(body));
    return [...found].slice(0, 5);
  };
  /**
   * Whether a player's reply to a persona, or tag of it, waits in a thread or a board (pool_waiting_in_thread, pool_waiting_in_board, 0694 and 0800). A reply is a public post by a non-staff character that quotes
   * (post_quotes_of) a public post of the persona's (one of the last `priorityDays`, 28) in the same thread; a tag is a public post or spin of one whose words tag the persona (`tagsOf`), wherever it is. Either is younger than `pool.turns.waitHours` (48, the SQL's default: the fake holds no pool setting), in a thread the persona is not locked out of, and
   * not answered by it, on a board that is not the staff's own (the fake moves a closed board's threads away, so none is left on it). The fake keeps no `pool_answered` rows, so a persona's turn is its own later post in the thread: it answers every reply that came before it, for that persona alone, as the server's (reply,
   * staff) rows do.
   */
  const replyWaiting = (c: CharRec, where: { thread: Id } | { board: Id }): boolean => {
    const at = now();
    const wait = 48 * 3_600_000;
    const inPlace = (a: ActRec) => ('thread' in where ? a.thread === where.thread : threads.get(a.thread)?.board === where.board);
    const takes = (thread: Id) => !boards.find((b) => b.id === threads.get(thread)!.board)!.isSystem;
    const posted = [...acts.values()].filter((a) => a.kind === 'post' && a.character === c.id && inPlace(a));
    const mine = new Map(posted.filter((p) => p.at >= at - wait - 28 * 86_400_000 && !liveVeils(p.id, 'author').length).map((p) => [p.id, p.thread]));
    const threadsOfMine = new Set(mine.values());
    return [...acts.values()].some((r) => {
      /* The cheap conditions first: only a post that passes them has its words parsed. */
      const opening = r.kind === 'spin' && r.seq === 1;
      if ((r.kind !== 'post' && !opening) || r.at < at - wait || r.character === null || !inPlace(r)) return false;
      const who = characters.get(r.character);
      if (who === undefined || who.staff || !takes(r.thread) || liveVeils(r.id, 'author').length > 0 || lockedOutUntil(c.id, r.thread) !== null) return false;
      if (posted.some((t) => t.thread === r.thread && t.at >= r.at && t.id !== r.id)) return false;
      if (r.kind === 'post' && threadsOfMine.has(r.thread) && quotedAndAnswered(r).quoted.some((id) => mine.get(id) === r.thread)) return true;
      return typeof r.payload.body === 'string' && r.payload.body.includes('@[') && tagsOf(r.payload.body).includes(c.id.toLowerCase());
    });
  };
  /** A place's presence box (presence_box, 0093): the characters present within the window, longest there first. It marks no one present. */
  function presenceAt(where: PresencePlace): Presence {
    let place: Id | null = null;
    let board: Id | null = null;
    if (where.kind === 'thread') {
      const t = threads.get(where.thread);
      if (!t) throw new Error('there is no such thread');
      place = t.id;
      board = t.board;
    } else if (where.kind === 'board') {
      if (!boards.some((b) => b.id === where.board)) throw new Error('there is no such board');
      place = where.board;
      board = where.board;
    }
    const win = span(settings.presenceWindow);
    const at = now();
      type Listed = { id: Id; name: string; staff: boolean; since: number; visitPost?: number };
      const base: Listed[] = [...presence.entries()].flatMap(([id, row]) => {
        const c = characters.get(id)!;
        if (row.seenAt < at - win || c.debutedAt === null || c.retiredAt !== null || c.presenceHidden) return [];
        if (where.kind === 'thread' && !(row.kind === 'thread' && row.place === place)) return [];
        if (where.kind === 'board' && row.board !== board) return [];
        return [{ id, name: c.name, staff: false, since: where.kind === 'index' ? row.onlineSince : row.placeSince }];
      }).concat(
        /* A staff character (not the developer) is listed in a thread's and a board's box for the window after its own post there (0084), read from
           public posts, and a board lists it once however many of its threads it posted in. A persona in session is listed there by its posts since the session
           began, from the session's start (0415's place_since); the index lists it beside the players (below). A persona in session is also listed where a player's
           reply to its post waits (pool_waiting_in_thread, pool_waiting_in_board; see `replyWaiting`), from the session's start as well. */
        where.kind === 'index' ? [] : [...characters.values()].flatMap((c) => {
          if (!c.staff || c.staff.office === 'developer' || c.debutedAt === null || c.retiredAt !== null) return [];
          /* A persona in session is listed by its posts since the session began, not only the window's (presence_box, 0415). */
          const opened = inSession(c);
          const posts = [...acts.values()].filter((a) => a.kind === 'post' && a.character === c.id && a.at >= Math.min(at - win, opened ?? Infinity) && a.thread !== null && threads.has(a.thread)
            && (where.kind === 'thread' ? a.thread === place : threads.get(a.thread)!.board === board));
          if (posts.length === 0 && !(opened !== null && replyWaiting(c, where.kind === 'thread' ? { thread: place! } : { board: board! }))) return [];
          return [{ id: c.id, name: c.name, staff: true, since: opened ?? Math.min(...posts.map((a) => a.at)) }];
        }),
      );
      /* A Mod with an open visit in the thread is listed in its box too, with the post's number (0111); one name, though it also posted. */
      const visiting: Listed[] = where.kind !== 'thread' ? [] : [...acts.values()].flatMap((v): Listed[] => {
        const c = v.character === null ? undefined : characters.get(v.character);
        const post = v.target === null ? undefined : acts.get(v.target);
        if (v.kind !== 'visit' || v.thread !== place || !c?.staff || c.staff.office === 'developer' || c.debutedAt === null || c.retiredAt !== null || !post) return [];
        if ([...acts.values()].some((e) => e.kind === 'visit_end' && e.target === v.id)) return [];
        return [{ id: c.id, name: c.name, staff: true, since: v.at, ...(post.seq !== null ? { visitPost: post.seq } : {}) }];
      });
      const listed = [...base, ...visiting].reduce<Listed[]>((out, row) => {
        const seen = out.find((o) => o.id === row.id);
        if (!seen) return [...out, { ...row }];
        seen.since = Math.min(seen.since, row.since);
        if (row.visitPost !== undefined) seen.visitPost = seen.visitPost === undefined ? row.visitPost : Math.min(seen.visitPost, row.visitPost);
        return out;
      }, []).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const shown = listed.slice(0, settings.presenceNames);
      /* The index lists every persona in session beside the capped players, outside the cap and the "others" count (presence_box, 0415). */
      const beside: Listed[] = where.kind !== 'index' ? [] : [...characters.values()].flatMap((c) => {
        const opened = inSession(c);
        return opened === null || c.debutedAt === null || c.retiredAt !== null ? [] : [{ id: c.id, name: c.name, staff: true, since: opened }];
      }).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const names = [...shown, ...beside];
      return { names: names.map(({ id, name, staff, visitPost }) => ({ id, name, staff, group: groupOf(characters.get(id)!), ...(visitPost !== undefined ? { visitPost } : {}) })), others: listed.length - shown.length };
  }
  /** The rule an infraction was filed under, in the glass's words (punishment_words). */
  function ruleOf(inf: ActRec): string | null {
    const visit = typeof inf.payload.visit_act === 'string' ? acts.get(inf.payload.visit_act) : undefined;
    const charges = (visit?.payload.charges ?? []) as { rule?: string; rule_number?: number | null }[];
    const found = charges.find((c) => c.rule_number === (inf.payload.rule_number ?? null) && c.rule)?.rule;
    return found ?? (typeof inf.payload.rule_number === 'number' ? `Rule ${inf.payload.rule_number}` : 'the board\'s premise');
  }
  /**
   * `cosmetic_log_rows` (0213): the finds and gear grants of the account, and the awards, takings back and passed belts of its own characters, newest first. A belt passes from
   * the holder to the next award of its kind to another character, a line that stays when that award is taken back, and a belt taken back from the taker is a `beltBack` line for the holder before.
   */
  function cosmeticLogOf(account: Id | undefined, fits: (ms: number) => boolean): LogCosmetic[] {
    if (account === undefined) return [];
    const bossName = () => [...characters.values()].find((c) => c.staff?.office === 'boss' && c.debutedAt !== null && c.retiredAt === null)?.name ?? null;
    const place = (trophy: string): number | null => { const i = instance.trophies.seasonPlaces.indexOf(trophy); return i < 0 ? null : i + 1; };
    const rows: { ms: number; row: LogCosmetic }[] = cosmeticEvents.filter((e) => e.account === account && fits(e.ms)).map((e) => ({ ms: e.ms, row: e.row }));
    const own = rows.length;
    for (const a of awards) {
      const kind = kindOf(a.trophy)!;
      const given = { trophy: a.trophy, name: kind.name, by: a.by, byName: a.by === 'boss' ? bossName() : null, season: a.season, place: a.by === 'season' ? place(a.trophy) : null };
      if (fits(a.at)) rows.push({ ms: a.at, row: { ...NO_COSMETIC, ...given, kind: 'awarded', id: a.id, at: iso(a.at), character: a.character, line: a.line } });
      if (a.reversed && a.reversedAt !== undefined && fits(a.reversedAt)) rows.push({ ms: a.reversedAt, row: { ...NO_COSMETIC, trophy: a.trophy, name: kind.name, kind: 'reversed', id: a.id, at: iso(a.reversedAt), character: a.character } });
      /* A belt passes to the next award of its kind, standing or not (it happened); the holder before it is the latest award not yet taken back when it came. */
      const next = kind.belt ? awards.filter((x) => x.trophy === a.trophy && x.at > a.at).sort((x, y) => x.at - y.at)[0] : undefined;
      const heldAt = (ms: number) => !(a.reversed && a.reversedAt !== undefined && a.reversedAt <= ms);
      const latestBefore = (ms: number, x: typeof a) => !awards.some((y) => y.trophy === a.trophy && y.at > a.at && y.at < x.at && (!(y.reversed && y.reversedAt !== undefined && y.reversedAt <= ms)));
      if (next && next.character !== a.character && heldAt(next.at) && latestBefore(next.at, next) && fits(next.at)) {
        rows.push({ ms: next.at, row: { ...NO_COSMETIC, ...given, by: next.by, byName: next.by === 'boss' ? bossName() : null, season: null, place: null, kind: 'lost', id: next.id, at: iso(next.at), character: a.character, toName: characters.get(next.character)?.name ?? null } });
      }
      /* When that next award is taken back and no later one stands, the belt is back with this holder. */
      if (next && next.reversed && next.reversedAt !== undefined && next.character !== a.character && heldAt(next.reversedAt) && latestBefore(next.reversedAt, next) && fits(next.reversedAt)
        && !awards.some((y) => y.trophy === a.trophy && y.at > next.at && !(y.reversed && y.reversedAt !== undefined && y.reversedAt <= next.reversedAt!) && y.at <= next.reversedAt!)) {
        rows.push({ ms: next.reversedAt, row: { ...NO_COSMETIC, trophy: a.trophy, name: kind.name, kind: 'beltBack', id: next.id, at: iso(next.reversedAt), character: a.character, toName: characters.get(next.character)?.name ?? null } });
      }
    }
    /* An award's line is the player's who held the character at its moment. */
    return rows.filter((r, i) => i < own || heldThen(account, r.row.character, { at: r.ms })).sort((x, y) => y.ms - x.ms).map((r) => r.row);
  }
  /**
   * The log's Mod Bots sources as the views read them (my_infractions, my_bans, my_reports, my_appeals, 0111): the rows of the account's own characters, each as the view says
   * it. A seeded infraction names its Mod by `staff`, a key the fake may not hold a character for, so `mod` is then null, as the view's join is.
   */
  function modLogOf(
    account: Id | undefined,
    newest: <T extends { readonly ms: number; readonly order: number }>(rows: T[]) => T[],
    fits: (ms: number) => boolean,
  ): { infractions: LogInfraction[]; bans: LogBan[]; falls: LogFall[]; groupMoves: LogGroupMove[]; reports: LogReport[]; appeals: LogAppeal[] } {
    const owned = (id: unknown, a: ActRec): boolean => typeof id === 'string' && heldThen(account, id, a);
    const all = [...acts.values()];
    const seqOf = (post: unknown): number | null => (typeof post === 'string' ? acts.get(post)?.seq ?? null : null);
    const named = (id: Id | null): string | null => (id === null ? null : characters.get(id)?.name ?? null);
    const rulingOn = (target: Id) => all.find((r) => r.kind === 'appeal_ruling' && all.some((a) => a.id === r.target && a.kind === 'appeal' && a.target === target));
    const ruleWords = ruleOf;
    return {
      infractions: newest(all.filter((i) => i.kind === 'infraction' && owned(i.payload.character, i) && fits(i.at)).map((i) => ({ ms: i.at, order: i.order, i })))
        .map(({ i }): LogInfraction => ({
          infraction: i.id, character: i.payload.character as Id, at: iso(i.at), band: i.payload.band as VisitBand, points: i.payload.points as number,
          ruleNumber: (i.payload.rule_number as number | null) ?? null, rule: ruleWords(i),
          mod: named([...characters.values()].find((c) => c.staff?.key === i.payload.staff)?.id ?? null), post: i.payload.about_act as Id, postSeq: seqOf(i.payload.about_act), thread: i.thread,
          expiresAt: i.payload.expires_at as string, relief: Math.max(0, -(Number(rulingOn(i.id)?.payload.points_delta ?? 0))),
          cardRelief: cardRelief(i.id), fallPlay: typeof i.payload.fall_play === 'string' ? i.payload.fall_play : null,
          emptiedAt: ((b) => (b ? iso(b.at) : null))(all.filter((b) => b.kind === 'ban' && banFromBar(b) && b.payload.character === i.payload.character && b.at > i.at).sort((x, y) => x.at - y.at)[0]),
        })),
      bans: newest(all.filter((b) => b.kind === 'ban' && owned(b.payload.character, b) && fits(b.at)).map((b) => ({ ms: b.at, order: b.order, b })))
        .map(({ b }): LogBan => ({
          ban: b.id, character: b.payload.character as Id, at: iso(b.at), days: b.payload.days as number, until: iso(banEnd(b)),
          infraction: banFromBar(b) ? b.payload.infraction_act as Id : null, rule: ((i) => (i ? ruleWords(i) : null))(acts.get(String(b.payload.infraction_act))), thread: b.thread,
          ...(banFromBar(b) ? {} : { duel: duelOfBan(b) }),
          ruling: (rulingOn(b.id)?.payload.verdict as AppealVerdict | undefined) ?? null, ownUntil: b.payload.until as string,
          ...((l) => (l ? { liftedAt: iso(acts.get(l.play)!.at), liftedCard: String(acts.get(l.play)!.payload.card) } : { liftedAt: null, liftedCard: null }))(
            banLifts.filter((x) => x.ban === b.id && !over(x.play)).sort((x, y) => acts.get(x.play)!.at - acts.get(y.play)!.at)[0]),
        })),
      /* my_falls_taken (0361): a filing that landed on a character that took the fall for a post of the account's own; the taker is named by its public name. */
      falls: newest(all.filter((i) => i.kind === 'infraction' && typeof i.payload.fall_play === 'string' && fits(i.at) && owned(acts.get(String(i.payload.about_act))?.character, i)).map((i) => ({ ms: i.at, order: i.order, i })))
        .map(({ i }): LogFall => ({
          infraction: i.id, character: acts.get(String(i.payload.about_act))!.character!, at: iso(i.at), post: i.payload.about_act as Id, postSeq: seqOf(i.payload.about_act), thread: i.thread,
          rule: ruleWords(i), points: i.payload.points as number, mod: named([...characters.values()].find((c) => c.staff?.key === i.payload.staff)?.id ?? null), takerName: named(i.payload.character as Id),
        })),
      /* my_group_moves (0134): the conferGroup moves on the account's own characters, each with its end and the ruling of the appeal on it; the end is read through the ruling's `until`. */
      groupMoves: newest(all.filter((m) => m.kind === 'move' && m.payload['kind'] === 'conferGroup' && owned((m.payload['params'] as Record<string, unknown> | undefined)?.['character'], m) && fits(m.at)).map((m) => ({ ms: m.at, order: m.order, m })))
        .map(({ m }): LogGroupMove => {
          const params = (m.payload['params'] ?? {}) as Record<string, unknown>;
          const end = all.find((e) => e.kind === 'move_end' && e.target === m.id);
          const ruling = all.find((r) => r.kind === 'appeal_ruling' && all.some((a) => a.id === r.target && a.kind === 'appeal' && a.target === m.id));
          const boardId = typeof params['board'] === 'string' ? params['board'] : null;
          return {
            move: m.id, character: params['character'] as Id, at: iso(m.at), thread: m.thread, seq: m.seq ?? null, group: String(params['group'] ?? ''), board: boardId,
            boardName: boardId ? boards.find((b) => b.id === boardId)?.name ?? null : null,
            expiresAt: typeof ruling?.payload['until'] === 'string' ? ruling.payload['until'] : typeof m.payload['expires_at'] === 'string' ? m.payload['expires_at'] : null,
            landedUntil: typeof m.payload['expires_at'] === 'string' ? m.payload['expires_at'] : null,
            checkAt: typeof params['checkAt'] === 'string' ? params['checkAt'] : null,
            demand: typeof (m.payload['demand'] as { kind?: unknown } | undefined)?.kind === 'string' ? String((m.payload['demand'] as { kind: string }).kind) : null,
            office: m.payload['office'] === 'mod' ? 'mod' as const : 'boss' as const, endedWhy: (end?.payload['why'] as LogGroupMove['endedWhy'] | undefined) ?? null, endedBy: (end?.payload['by'] as string | undefined) ?? null,
            endedAt: end ? iso(end.at) : null, ruling: (ruling?.payload['verdict'] as AppealVerdict | undefined) ?? null, ruledAt: ruling ? iso(ruling.at) : null,
            ruledUntil: typeof ruling?.payload['until'] === 'string' ? ruling.payload['until'] : null,
            ruledOffice: ruling?.payload['office'] === 'boss' || ruling?.payload['office'] === 'mod' ? ruling.payload['office'] : null,
          };
        }),
      reports: newest(all.filter((r) => r.kind === 'report' && owned(r.character, r) && fits(r.at)).map((r) => ({ ms: r.at, order: r.order, r })))
        .map(({ r }): LogReport => {
          const v = all.find((x) => x.kind === 'report_verdict' && x.target === r.id);
          return {
            report: r.id, character: r.character!, at: iso(r.at), post: r.target!, postSeq: seqOf(r.target), thread: r.thread, verdict: (v?.payload.verdict as ReportVerdict | undefined) ?? null,
            verdictAt: v ? iso(v.at) : null, mod: named(v?.character ?? null), refund: refundedReports.get(r.id) ?? null, visitOpened: v ? typeof v.payload.visit_act === 'string' : null, answer: v?.id ?? null,
          };
        }),
      appeals: newest(all.filter((a) => a.kind === 'appeal' && owned(a.character, a) && fits(a.at)).map((a) => ({ ms: a.at, order: a.order, a })))
        .map(({ a }): LogAppeal => {
          const p = acts.get(a.target ?? '');
          const r = all.find((x) => x.kind === 'appeal_ruling' && x.target === a.id);
          const about = punishedPost(p);
          return {
            appeal: a.id, character: a.character!, at: iso(a.at), punishment: a.target!, punishmentKind: p?.kind === 'ban' ? 'ban' : p?.kind === 'move' ? 'move' : 'infraction', postSeq: seqOf(about), thread: a.thread,
            verdict: (r?.payload.verdict as AppealVerdict | undefined) ?? null, ruledAt: r ? iso(r.at) : null, pointsDelta: typeof r?.payload.points_delta === 'number' ? r.payload.points_delta : null,
            hearer: named(r?.character ?? null), refund: refundedAppeals.has(a.id) ? 'failed' : null, answer: r?.id ?? null,
          };
        }),
    };
  }
  /** What the next report and appeal are answered with: the Mod's judgment, which the fake does not make (`Seed.judging`). */
  const judged: { report: ReportVerdict | 'failed'; appeal: AppealVerdict | 'failed' } = { report: 'dismissed', appeal: 'upheld' };
  let meanwhile: (() => void) | undefined;
  /** my_reports_left (0517): the day's quota (UTC) less the reports the caller made with the character since midnight, none counted for one refunded for a failed judgment. */
  const reportsLeftNow = (character: Id): number => {
    const midnight = Math.floor(now() / 86_400_000) * 86_400_000;
    return Math.max(0, settings.modBots.reportsPerDay - [...acts.values()].filter((a) => a.kind === 'report' && a.character === character && a.at >= midnight && heldThen(me()?.id, character, a) && refundedReports.get(a.id) !== 'failed').length);
  };
  /* ---------------------------------------------------------------- search ---- */
  /*
   * search_posts, search_threads and search_suggest over the fake's own Acts, on a small scale and with a plain word match: a whole word,
   * case and accents apart, every word needed and `-word` leaving a post out (no stemming, phrases or `or`). The caps, the pool, the
   * cursor and the ordering are the SQL's (supabase/migrations/0117_search.sql); only the matching is cruder.
   */
  const foldText = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const wordsOf = (s: string): string[] => foldText(s).match(/[\p{L}\p{N}]+/gu) ?? [];
  const searchCmp = (sort: SearchSort) => (x: SearchRow, y: SearchRow): number => {
    const time = x.at - y.at || (x.act < y.act ? -1 : x.act > y.act ? 1 : 0);
    return sort === 'oldest' ? time : sort === 'newest' ? -time : y.rank - x.rank || -time;
  };
  interface SearchRow { readonly act: Id; readonly thread: ThreadRec; readonly rec: ActRec; readonly at: number; readonly seq: number; readonly body: string; rank: number }
  function searchKeep(q: SearchQuery): { readonly rows: SearchRow[]; readonly words: string[]; readonly sort: SearchSort; readonly perPage: number } {
    /* The SQL's refusals, in its order (search_posts, search_threads). */
    const perPage = q.perPage ?? SEARCH_PER_PAGE;
    if ([...q.q].length > 200) throw new Error('a search is at most 200 characters');
    if (q.sort != null && q.sort !== 'relevance' && q.sort !== 'newest' && q.sort !== 'oldest') throw new Error('sort is relevance, newest or oldest');
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > SEARCH_PER_PAGE_MAX) throw new Error(`a page holds 1 to ${SEARCH_PER_PAGE_MAX} results`);
    if (q.fromAt !== null && q.toAt !== null && Date.parse(q.fromAt) >= Date.parse(q.toAt)) throw new Error('the range ends before it begins');
    const include: string[] = [];
    const exclude: string[] = [];
    for (const token of q.q.split(/\s+/).filter(Boolean)) (token.startsWith('-') ? exclude : include).push(...wordsOf(token));
    /* Relevance needs keywords to rank by: without them the order is newest first. */
    const sort: SearchSort = (q.sort ?? 'relevance') === 'relevance' && include.length === 0 ? 'newest' : q.sort ?? 'relevance';
    const from = q.fromAt === null ? -Infinity : Date.parse(q.fromAt);
    const to = q.toAt === null ? Infinity : Date.parse(q.toAt);
    /* Who may be found: a character that has debuted. One that has not, and one that is no character, find nothing: the same empty answer. */
    const author = q.author === null ? null : charOf(q.author);
    if (q.author !== null && (author == null || author.debutedAt === null)) return { rows: [], words: include, sort, perPage };
    const latest = new Map<Id, ActRec>();
    for (const a of acts.values()) if (a.kind === 'edit' && a.target !== null && (!latest.has(a.target) || latest.get(a.target)!.at <= a.at)) latest.set(a.target, a);
    const rows: SearchRow[] = [];
    for (const a of acts.values()) {
      if ((a.kind !== 'post' && a.kind !== 'spin') || a.seq === null) continue;
      const thread = threads.get(a.thread);
      if (!thread || thread.id === updatesThreadId) continue;
      if (q.board !== null && thread.board !== q.board) continue;
      if (q.author !== null && shownAuthor(a, false) !== q.author) continue;
      /* A post by a character that has not debuted is kept, its name null (the SQL left-joins characters_public). */
      if (a.at < from || a.at >= to) continue;
      if (q.titlesOnly && a.seq !== 1) continue;
      const raw = (latest.get(a.id)?.payload ?? a.payload).body;
      const body = visibleText(parse(typeof raw === 'string' ? raw : '', undefined, forgedSet(forgedList(latest.get(a.id)?.payload ?? a.payload)))).replace(/\s+/g, ' ').trim();
      /* A thread's first post carries its title at the heaviest weight, so a title and a post match in one index. */
      const title = a.seq === 1 ? wordsOf(thread.title) : [];
      const here = q.titlesOnly ? title : [...title, ...wordsOf(body)];
      const counts = new Map<string, number>();
      for (const w of here) counts.set(w, (counts.get(w) ?? 0) + 1);
      if (include.some((w) => !counts.has(w)) || exclude.some((w) => counts.has(w))) continue;
      const rank = include.reduce((n, w) => n + (counts.get(w) ?? 0) + 3 * title.filter((t) => t === w).length, 0);
      rows.push({ act: a.id, thread, rec: a, at: a.at, seq: a.seq, body, rank });
    }
    return { rows, words: include, sort, perPage };
  }
  /** A snippet of about thirty words around the first matched one, the matched words between `<<` and `>>`; without keywords, the post's first 200 characters. */
  function searchSnippet(row: SearchRow, words: readonly string[]): string {
    if (words.length === 0) return row.body.slice(0, 200);
    const text = !wordsOf(row.body).some((w) => words.includes(w)) ? row.thread.title : row.body;
    const tokens = text.split(' ');
    const first = Math.max(0, tokens.findIndex((t) => wordsOf(t).some((w) => words.includes(w))));
    const start = Math.max(0, first - 8);
    return tokens.slice(start, start + 30).join(' ').replace(/[\p{L}\p{N}]+/gu, (w) => (words.includes(foldText(w)) ? `<<${w}>>` : w));
  }
  function searchPage<T>(q: SearchQuery, after: SearchCursor | null | undefined, group: boolean, make: (row: SearchRow, matches: number, words: readonly string[]) => T): SearchPage<T> {
    const { rows, words, sort, perPage } = searchKeep(q);
    /* search_cursor_ok: a time and an id that cast, a rank that is a finite number (a relevance search needs it; a time-ordered one takes one or none). */
    if (after != null && !(typeof after === 'object' && typeof after.at === 'string' && /^\d{4}-\d{2}-\d{2}[T ][0-9:.]+(Z|[+-][0-9:]+)?$/.test(after.at) && !Number.isNaN(Date.parse(after.at))
      && new Date(after.at).toISOString().slice(0, 10) === after.at.slice(0, 10)
      && typeof after.act === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(after.act)
      && (sort === 'relevance' ? typeof after.rank === 'number' && Number.isFinite(after.rank) : after.rank == null || (typeof after.rank === 'number' && Number.isFinite(after.rank))))) throw new Error('that is not a cursor this search gave');
    const pool = settings.searchRankPool;
    const relevant = sort === 'relevance';
    /* A search by relevance ranks the newest `pool` of its matches, and says so only when more matched than that; newest and oldest page by time and have no pool, posts and threads alike. */
    const pooled = relevant && rows.length > pool;
    const ranked = relevant ? [...rows].sort(searchCmp('newest')).slice(0, pool) : rows;
    if (!relevant) for (const r of rows) r.rank = 0;
    const order = searchCmp(sort);
    const per = new Map<Id, SearchRow[]>();
    for (const r of rows) per.set(r.thread.id, [...(per.get(r.thread.id) ?? []), r]);
    const cursorRow = after ? ({ act: after.act, at: Date.parse(after.at), rank: after.rank ?? 0 } as SearchRow) : null;
    if (group && !relevant) {
      /* Threads by time, as the SQL's walk (search_walk) reads them: the matches in order from the cursor, at most `pool` of them, keeping each thread's key (its first match in this order);
         at one past a page of keys it stops; at the pool with matches left it stops with the last match it read as the cursor, a page of however many keys it passed (maybe none). */
      const inOrder = [...rows].sort(order);
      const keyOf = new Set<Id>();
      const keys = new Set<Id>();
      for (const r of inOrder) if (!keys.has(r.thread.id)) { keys.add(r.thread.id); keyOf.add(r.act); }
      const window = cursorRow ? inOrder.filter((r) => order(r, cursorRow) > 0) : inOrder;
      const kept: SearchRow[] = [];
      let lastRead: SearchRow | undefined;
      let cut = false;
      let read = 0;
      for (const r of window) {
        if (read >= pool) { cut = true; break; }
        read += 1; lastRead = r;
        if (keyOf.has(r.act)) { kept.push(r); if (kept.length > perPage) break; }
      }
      const shown = kept.slice(0, perPage);
      const edge = kept.length > perPage ? shown[shown.length - 1] : cut ? lastRead : undefined;
      const walked = countThreads(rows, pool);
      return {
        count: walked.count, more: walked.more, pooled: false,
        results: shown.map((r) => make(r, per.get(r.thread.id)!.length, words)),
        next: edge ? { rank: 0, at: iso(edge.at), act: edge.act } : null,
      };
    }
    const sorted = [...ranked].sort(order);
    const seenThreads = new Set<Id>();
    const candidates = group ? sorted.filter((r) => (seenThreads.has(r.thread.id) ? false : (seenThreads.add(r.thread.id), true))) : sorted;
    /* The count is of every match, or (threads) of the threads among the first `pool` matches newest first, to 1,001 (the SQL's walk); a pooled relevance search still counts past its pool for posts. */
    const walked = group ? countThreads(rows, pool) : { count: Math.min(rows.length, SEARCH_COUNT_CAP + 1), more: rows.length > SEARCH_COUNT_CAP };
    const past = cursorRow ? candidates.filter((r) => order(r, cursorRow) > 0) : candidates;
    const shown = past.slice(0, perPage);
    const last = shown[shown.length - 1];
    return {
      count: walked.count, more: walked.more, pooled,
      results: shown.map((r) => make(r, per.get(r.thread.id)!.length, words)),
      next: last && past.length > shown.length ? { rank: sort === 'relevance' ? last.rank : 0, at: iso(last.at), act: last.act } : null,
    };
  }
  /** The threads' count, whatever the sort: the threads among the newest `pool` matches, to 1,001; `more` when past 1,000 or when matches were left unread. */
  function countThreads(rows: readonly SearchRow[], pool: number): { readonly count: number; readonly more: boolean } {
    const read = [...rows].sort(searchCmp('newest')).slice(0, pool);
    const n = new Set(read.map((r) => r.thread.id)).size;
    return { count: Math.min(n, SEARCH_COUNT_CAP + 1), more: n > SEARCH_COUNT_CAP || rows.length > pool };
  }
  function searchHit(row: SearchRow, words: readonly string[]): PostHit {
    const board = boards.find((b) => b.id === row.thread.board)!;
    const shown = shownAuthor(row.rec, false);
    const who = shown === null ? undefined : charOf(shown);
    return {
      act: row.act, thread: row.thread.id, title: row.thread.title, board: board.id, boardSlug: board.slug, boardName: board.name, seq: row.seq,
      page: pageOf(row.seq, settings.postsPerPage), character: shown, face: who?.debutedAt != null ? faceOf(shown) : null, name: who?.debutedAt != null ? who.name : null, createdAt: iso(row.at),
      snippet: searchSnippet(row, words),
      /* card and spring plays that reach the post and have no card_end, oldest first (the SQL's `cards`). */
      cards: [...acts.values()].filter((a) => (a.kind === 'card' || a.kind === 'spring') && a.target === row.act && (a.payload.reach ?? 'post') === 'post' && typeof a.payload.card === 'string'
        && ![...acts.values()].some((e) => (e.kind === 'card_end' || e.kind === 'open_gift') && e.target === a.id)).sort((x, y) => x.at - y.at || x.order - y.order).slice(0, SEARCH_CARDS_MAX).map((a) => String(a.payload.card)),
    };
  }
  /** Two same-length strings a letter apart, or two adjacent letters swapped. */
  const oneOff = (a: string, b2: string): boolean => {
    const at = [...a].flatMap((c, i) => (c === b2[i] ? [] : [i]));
    return at.length <= 1 || (at.length === 2 && at[1] === at[0]! + 1 && a[at[0]!] === b2[at[1]!] && a[at[1]!] === b2[at[0]!]);
  };
  /**
   * How well a typed prefix names a text, 0 for not at all: 2 when the text starts with it, 1.5 when a word of it does, 1 when a word starts a
   * letter off it (a stand-in for pg_trgm's similarity, which the SQL uses).
   */
  function suggestMatch(text: string, prefix: string): number {
    const f = foldText(text);
    if (f.startsWith(prefix)) return 2;
    const words = f.split(/[^\p{L}\p{N}]+/u);
    if (words.some((w) => w.startsWith(prefix))) return 1.5;
    return prefix.length >= 4 && words.some((w) => w.length >= prefix.length && oneOff(w.slice(0, prefix.length), prefix)) ? 1 : 0;
  }

  /** Signs an address in once its code or link is good: a known account, an account its invite opens, or no account and the reason. */
  function signInVerified(address: string): Answer<SignedIn> {
    const known = byEmail.get(address);
    /* Auth refuses a barred login after a correct code or link (mail/core.ts sets its ban), and nothing is signed in. */
    const held = known ? bars.get(known) : undefined;
    if (known && held && (held.until === null || held.until > now())) return ok({ account: false, barred: { until: held.until === null ? null : iso(held.until) } });
    if (known) { dropWaiting(address); setSession({ email: address, account: known }); return ok({ account: true }); }
    const opened = openFor(address, logins.get(address) ?? null);
    if ('account' in opened) return ok({ account: true });
    setSession({ email: address, account: null });
    return ok({ account: false, why: `${opened.why}; ${opened.way}` });
  }

  /** Every row of the caller's log at or before the cursor, each source newest first. */
  function logRead(before: string | null): LogRead {
    const account = me()?.id;
    const until = before === null ? Infinity : micros(before);
    const fits = (ms: number) => account !== undefined && ms * 1000 <= until;
    const newest = <T extends { readonly ms: number; readonly order: number }>(rows: T[]) => rows.sort((a, b) => b.ms - a.ms || b.order - a.order);
    const ledger: LedgerRow[] = [...settlements].sort((a, b) => b.endsAt - a.endsAt).filter((x) => fits(x.endsAt))
      .flatMap((x) => x.lines.filter((l) => l.account === account).map((l) => ({ settlement: x.id, startsAt: iso(x.startsAt), endsAt: iso(x.endsAt), sharesKept: x.sharesKept, ...(x.multiplier === undefined ? {} : { multiplier: x.multiplier }), character: l.character, reason: l.reason, amount: l.amount, ...(l.params ? { params: l.params } : {}) })));
    const read = new Set(ledger.map((l) => l.settlement));
    const shares: ShareRow[] = settlements.filter((x) => read.has(x.id))
      .flatMap((x) => x.lines.filter((l) => l.account === account).flatMap((l) => l.shares.map((sh) => ({ settlement: x.id, character: l.character, reason: l.reason, card: typeof l.params?.card === 'string' ? l.params.card : null, ...sh }))));
    /* my_posts_played_on: the plays other players landed on the player's posts, characters, and threads their characters started (0056).
       A board has no owner, so a board play is no one's row. */
    const reachOf = (a: ActRec): 'post' | 'character' | 'thread' | 'board' => (a.payload.reach ?? 'post') as 'post' | 'character' | 'thread' | 'board';
    /* Who held what the play landed on, at the play's moment or at `when`. */
    const targetOwner = (a: ActRec, when: ActRec = a): Id | undefined => {
      const holder = (id: Id | null | undefined) => (id == null ? undefined : ownerAt(id, when.at, when.order));
      switch (reachOf(a)) {
        case 'post': return holder(acts.get(a.target ?? '')?.character);
        case 'character': return holder(String(a.payload.character));
        case 'thread': return holder([...acts.values()].find((x) => x.thread === a.payload.thread && x.seq === 1)?.character);
        default: return undefined;
      }
    };
    const targetCharacter = (a: ActRec): Id | null => reachOf(a) === 'post' ? acts.get(a.target ?? '')?.character ?? null
      : reachOf(a) === 'character' ? String(a.payload.character) : [...acts.values()].find((x) => x.thread === a.payload.thread && x.seq === 1)?.character ?? null;
    const targetName = (a: ActRec): string | null => reachOf(a) === 'character' ? characters.get(String(a.payload.character))?.name ?? null
      : reachOf(a) === 'thread' ? threads.get(String(a.payload.thread))?.title ?? null : null;
    const onMine = [...acts.values()].filter((a) => a.kind === 'card' && a.target !== null && a.character !== null
      && targetOwner(a) === account && !heldThen(account, a.character, a));
    return {
      cosmetics: cosmeticLogOf(account, fits),
      ...((rows) => (rows.length === 0 ? {} : { letters: rows }))(newest(letterRows(account).filter((x) => fits(x.ms))).map(({ row }) => row)),
      ...((rows) => (rows.length === 0 ? {} : { pound: rows }))(newest(poundRows(account).filter((x) => fits(x.ms))).map(({ row }) => row)),
      ...((rows) => (rows.length === 0 ? {} : { trades: rows }))(newest(tradeLog(account).filter((x) => fits(x.ms))).map(({ row }) => row)),
      ledger,
      shares,
      wallet: newest(walletEvents.filter((e) => e.account === account && fits(e.ms))).map((e) => e.event),
      cards: newest([...cardLedger, ...endedLedger()].filter((e) => e.account === account && fits(e.ms))).map((e) => e.event),
      packs: newest(packLedger.flatMap((e) => { const seen = account === undefined ? undefined : packAs(e, account); return seen !== undefined && fits(seen.ms) ? [seen] : []; })).map((e) => e.event),
      playsOnMine: newest(onMine.filter((a) => fits(a.at)).map((a) => ({ ms: a.at, order: a.order, a }))).map(({ a }) => ({ play: a.id, post: a.target!, at: iso(a.at), reach: reachOf(a) as 'post' | 'character' | 'thread', targetName: targetName(a), targetCharacter: targetCharacter(a) })),
      /* my_draws and my_walls_drawn_on (0317): what was drawn on surfaces by the player's characters and washed off them, and what was drawn on and washed off the player's own posts. */
      ...((surfaces) => ({
        draws: newest(surfaces.draws.filter((x) => fits(x.ms))).map(({ r }) => r),
        wallsDrawn: newest(surfaces.walls.filter((x) => fits(x.ms))).map(({ r }) => r),
      }))(account === undefined ? { draws: [], walls: [] } : surfaceLog(account)),
      /* my_ballots and my_poll_closes (0395, 0396), as log_page's `ballots` and `pollCloses` read them: the caller's own ballots (a secret one's character and picks too, a withdrawal's picks empty, `changed` where the character's previous ballot on the poll picked something) and an admin's closes of the polls their characters wrote. */
      ...((rows) => ({
        ballots: newest(rows.ballots.filter((x) => fits(x.ms))).map(({ r }) => r),
        pollCloses: newest(rows.closes.filter((x) => fits(x.ms))).map(({ r }) => r),
      }))(account === undefined ? { ballots: [], closes: [] } : pollLog(account)),
      /* my_seen (0840), log_page's `seen`: by who held the post's mask when the persona passed, a veiled post's author too. */
      seen: [...acts.values()].flatMap((a) => {
        const post = a.kind === 'seen' ? acts.get(a.target!) : undefined;
        return post !== undefined && heldThen(account, post.character, a) && fits(a.at) ? [{ a, post }] : [];
      }).sort((x, y) => y.a.at - x.a.at || (x.a.id < y.a.id ? -1 : 1)).map(({ a, post }) => ({
        act: a.id, post: post.id, character: post.character!, by: a.character!, byName: characters.get(a.character!)!.name, at: iso(a.at),
        place: { thread: post.thread, title: threads.get(post.thread)!.title, seq: post.seq! },
      })),
      /* my_posts_written_on (0149): each text or failure of a card that writes on a post one of the player's characters wrote, whoever played it. */
      writes: newest(texts.flatMap((t) => {
        const play = acts.get(t.play);
        const post = play?.kind === 'card' && play.target !== null ? acts.get(play.target) : undefined;
        if (!play || !post || (play.payload.reach ?? 'post') !== 'post' || !heldThen(account, post.character, t) || !fits(t.at)) return [];
        const mine = texts.filter((x) => x.play === t.play);
        /* `opening`: no earlier text of the play; `over`: the failure that ended it (refunded, and no row after it). */
        const opening = !mine.some((x) => x.text !== null && x.order < t.order);
        const over = t.text === null && untakenPlays.has(t.play) && !mine.some((x) => x.order > t.order);
        return [{ ms: t.at, order: t.order, w: { play: t.play, post: post.id, version: t.version, failed: t.text === null, opening, over, at: iso(t.at) } }];
      })).map(({ w }) => w),
      /* my_effects_saved (0519): by who held the post's mask when the effect was saved, without the plays of a mask the caller held as they landed. */
      saves: newest([...effects].flatMap(([play, saved]) => {
        const a = acts.get(play)!;
        const post = a.kind === 'card' && a.target !== null && reachOf(a) === 'post' ? acts.get(a.target) : undefined;
        if (!post || a.character === null || !heldThen(account, post.character, { at: saved.at }) || heldThen(account, a.character, a) || !fits(saved.at)) return [];
        return [{ ms: saved.at, order: a.order, a }];
      })).map(({ a, ms }) => ({ play: a.id, post: a.target!, savedAt: iso(ms) })),
      /* The in-memory backend springs no trap, so a back ends here by its setter taking it back or by its time (my_face_down.ended_by); the caster's caught lines are the adapter's (my_caught). */
      setEnds: newest([...faceDown].filter(([, f]) => f.account === account && f.sprung === null && (f.takenBack !== undefined || f.endsAt <= now()))
        .map(([play, f]) => ({ ms: f.takenBack !== undefined ? acts.get(f.takenBack)!.at : f.endsAt, order: acts.get(play)!.order, f, play }))
        .filter((x) => fits(x.ms)))
        .map(({ f, play, ms }) => ({ play, card: f.card, post: f.post, spring: null, endedAt: iso(ms), endedBy: f.takenBack !== undefined ? 'taken back' as const : 'time' as const })),
      caught: [],
      /* my_cards_ended (0092): an admin's end of a play the player cast (`cast`, its own post's too) or of one that landed on theirs
         (`onMine`); a reversal between two other players is in neither's view. */
      ended: newest([...acts.values()].filter((e) => e.kind === 'card_end' && e.target !== null && fits(e.at)).flatMap((e) => {
        const play = acts.get(e.target!);
        /* A lockedOut spring an admin ended (my_cards_ended, 0402): the setter's player reads it as 'cast', the locked character's player as 'onMine'; no one else does. */
        if (play?.kind === 'spring' && play.payload.did === 'lockedOut') {
          const setter = heldThen(account, play.character, setOf(play) ?? play);
          const locked = typeof play.payload.locks === 'string' ? play.payload.locks : '';
          if (!setter && !heldThen(account, locked, e)) return [];
          const targetPost = acts.get(play.target ?? '');
          const targetAuthor = targetPost ? shownAuthor(targetPost, false) : undefined;
          return [{ ms: e.at, order: e.order, e: {
            cardEnd: e.id, play: play.id, card: String(play.payload.card), at: iso(e.at), side: setter ? 'cast' as const : 'onMine' as const, reach: 'post' as const, targetName: null,
            postAuthorName: targetAuthor == null ? null : charOf(targetAuthor)?.name ?? null,
            casterName: characters.get(play.character ?? '')?.name ?? null,
            character: (setter ? play.character : locked) as Id,
          } }];
        }
        if (!play || play.kind !== 'card') return [];
        const cast = heldThen(account, play.character, play);
        if (!cast && targetOwner(play, e) !== account) return [];
        const reach = reachOf(play);
        /* A play beyond a post without its play_reach row is in no one's view (the view joins it); a board is only ever the caster's. */
        if (reach !== 'post' && !reachPlays.has(play.id)) return [];
        if (!cast && reach === 'board') return [];
        const targetPost = reach === 'post' ? acts.get(play.target ?? '') : undefined;
        const targetAuthor = targetPost ? shownAuthor(targetPost, false) : undefined;
        return [{ ms: e.at, order: e.order, e: {
          cardEnd: e.id, play: play.id, card: String(play.payload.card), at: iso(e.at), side: cast ? 'cast' as const : 'onMine' as const, reach,
          targetName: reach === 'board' ? boards.find((b) => b.id === play.payload.board)?.name ?? null : targetName(play),
          postAuthorName: targetAuthor == null ? null : charOf(targetAuthor)?.name ?? null,
          /* The caller's own play keeps its own character; one on the caller's post is named as acts_public shows it (the stand-in for a card a veiled post's own back laid, while the veil is up). */
          casterName: cast ? characters.get(play.character ?? '')?.name ?? null : charOf(shownAuthor(play) ?? '')?.name ?? null,
          character: (cast ? play.character : targetCharacter(play)) as Id,
        } }];
      })).map(({ e }) => e),
      ...modLogOf(account, newest, fits),
      ...((rows) => (rows.length === 0 ? {} : { duels: rows }))(duelLog(account).filter((x) => fits(x.ms)).map(({ row }) => row)),
    };
  }

  const core: Sync<KayfaApi> = {
    now: () => now(),
    session: () => sessionNow(),
    pictureWords: (addresses) => (session.email === null ? [] : [...new Set(addresses)].flatMap((address) => {
      const told = described.get(address);
      return told ? [{ address, ...told }] : [];
    })),
    onSession(listener) { sessionListeners.add(listener); return () => { sessionListeners.delete(listener); }; },
    requestCode(email, invite, next, conduct, door, application) {
      const address = email.trim().toLowerCase();
      if (address.length < 3 || address.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(address)) return refuse('is not an email address', 'email');
      if (application) {
        const refusal = saveApplication(address, invite, conduct ?? null, application);
        if (refusal) return refusal;
      }
      if (application && !byEmail.has(address) && !logins.has(address)) logins.set(address, invite);
      lastAsked = address;
      lastNextAsked = next;
      if (door !== undefined) lastDoorAsked = door;
      // Said of nothing but what was sent: an answer that differs would say whether the address has an account.
      return ok({ message: application ? RECEIVED : SIGN_IN });
    },
    verifyCode(email, code) {
      const digits = code.replace(/\s/g, '');
      if (!/^\d{6,10}$/.test(digits)) return refuse('is the digits from the email', 'code');
      const address = email.trim().toLowerCase();
      /* An address with no login was sent no code: any is wrong for it, in the words a wrong one is. */
      if (digits !== TEST_CODE || !(byEmail.has(address) || logins.has(address))) return refuse('that code does not match, or it has expired: ask for a new one', 'code');
      return signInVerified(address);
    },
    beginProvider(provider, o) {
      const name = PROVIDERS[provider].name;
      if (!options.instance.providers?.includes(provider)) return refuse(`${name} is not offered here`, 'provider');
      if (provider === 'atproto' && typeof o.handle === 'string' && handleOf(o.handle) === null) return refuse('Type your whole handle, such as name.bsky.social.', 'handle');
      if (o.purpose === 'connect' && session.account === null) return refuse('sign in to act');
      const outcome = outcomeOf(provider);
      if (outcome === 'down') return refuse(`${name} did not answer. Try again, or use your email.`);
      const state = uuid();
      const hold = uuid();
      attempts.set(hold, { state, provider, purpose: o.purpose, account: o.purpose === 'connect' ? session.account : null, expiresAt: now() + 10 * 60_000 });
      /* This site's own address, so the dev server and the e2e build walk the whole way. */
      return ok({ url: `${CONNECT_PATH}?state=${state}&${outcome === 'canceled' ? 'error=access_denied' : `code=${uuid()}`}`, hold });
    },
    finishProvider(hold, params) {
      const attempt = attempts.get(hold);
      /* Another state leaves the attempt, as a stranger's hold leaves the row. */
      if (!attempt || attempt.state !== params['state']) return refuse(UNFINISHED);
      attempts.delete(hold);
      if (attempt.expiresAt < now()) return refuse(UNFINISHED);
      const { provider, purpose } = attempt;
      const outcome = outcomeOf(provider);
      const name = PROVIDERS[provider].name;
      if (params['error'] !== undefined) return refuse(purpose === 'connect' ? `${name} was not connected, because it was canceled there.` : `Signing in with ${name} was canceled.`);
      if (outcome === 'down') return refuse(`${name} did not answer. Try again, or use your email.`);
      if (outcome === 'canceled' || !params['code']) return refuse(UNFINISHED);
      if (purpose === 'connect') return session.account !== null && session.account === attempt.account ? connectTo(session.account, provider, outcome.subject) : refuse(UNFINISHED);
      const holder = connections.find((c) => c.provider === provider && c.subject === outcome.subject);
      if (holder) return signInVerified(accounts.get(holder.account)!.email);
      const claim = uuid();
      claims.set(claim, { provider, subject: outcome.subject, expiresAt: now() + 60 * 60_000 });
      return ok({ unknown: { provider, claim } });
    },
    claimProvider(claim) {
      if (session.account === null) return refuse('sign in to act');
      const held = claims.get(claim);
      claims.delete(claim);
      if (!held || held.expiresAt < now()) return refuse('That did not finish. Connect it from Settings.');
      return connectTo(session.account, held.provider, held.subject);
    },
    disconnectProvider(provider) {
      if (session.account === null) return refuse('sign in to act');
      const at = connections.findIndex((c) => c.account === session.account && c.provider === provider);
      if (at >= 0) connections.splice(at, 1);
      return ok({ disconnected: provider });
    },
    myConnections: () => connections.filter((c) => c.account === session.account).sort((a, b) => a.at - b.at).map((c) => ({ provider: c.provider, at: iso(c.at) })),
    verifyLink(tokenHash) {
      if (tokenHash !== TEST_LINK || lastAsked === null || !(byEmail.has(lastAsked) || logins.has(lastAsked))) return refuse('that link does not work, or it has expired: ask for a new code', 'link');
      return signInVerified(lastAsked);
    },
    openAccount(invite) {
      if (session.email === null) return refuse('sign in first');
      if (session.account !== null) { dropWaiting(session.email); return ok({ opened: false }); }
      const opened = openFor(session.email, invite);
      if ('account' in opened) return ok({ opened: true });
      return refuse(opened.why);
    },
    signOut() { setSession({ email: null, account: null }); },
    acceptConduct(version) {
      if (session.account === null) return refuse('sign in with an account first');
      if (!Number.isInteger(version) || version < 1) return refuse('that is not a version of the code');
      unaccepted.delete(session.account);
      setSession(session);
      return ok({});
    },
    signInAddress: () => session.email,
    isAdmin: () => me()?.admin ?? false,
    updates(before) {
      const until = before == null ? Infinity : Date.parse(before);
      return updateActs().filter((a) => a.at < until).slice(0, UPDATES_PAGE).map(updateOf);
    },
    seasonNews: (before) => newsPage(before, SEASON_NEWS_PAGE),
    postUpdate: (title, body, changes) => {
      if (!me()?.admin) return refuse('only an admin writes an update');
      const written = writeUpdate(title, body, changes, undefined);
      if (written.ok) sendNews(acts.get(written.value.act)!);
      return written;
    },
    adminContact: () => contact,
    setAdminContact: (links) => (me()?.admin ? writeContact(links) : refuse('only an admin sets how players reach the admins')),
    settings: () => screen,

    boards: () => boards.filter((b) => !isClosed(b)).map(boardEntry),
    board(slugOrId) {
      const found = boards.find((b) => b.slug === slugOrId || b.id === slugOrId);
      return found ? boardNow(found) : null;
    },
    moveThreadNames: (items) => Object.fromEntries(items.flatMap((i) => {
      const t = threads.get(i.thread);
      if (!t) return [];
      /* A landed move left the board it was taken from (the latest departure of the thread); a waiting one leaves the board the thread is on. */
      const left = i.act === null ? t.board : departures.filter((d) => d.thread === i.thread).at(-1)?.origin ?? null;
      return [[i.act ?? i.thread, { title: t.title, left }] as const];
    })),
    boardNames: () => boards.map((b): BoardName => ({ id: b.id, slug: b.slug, name: boardNow(b).name, was: b.name })),
    movesNow: (ids) => movesNowOf(ids),
    moveSlots(items) {
      /* The function is granted to the signed-in roles alone, as move_slots is. */
      if (!me()) throw new Error('sign in to read a move');
      const admin = me()!.admin === true;
      return Object.fromEntries(items.slice(0, 50).flatMap((i) => {
        const a = i.act === null ? undefined : acts.get(i.act);
        const move = a?.kind === 'move' && MACHINE_KINDS.includes(String(a.payload['kind'])) ? a : undefined;
        const asked = i.act === null ? (admin ? i.slot : undefined) : isObject(move?.payload['params']) ? move.payload['params']['slot'] : undefined;
        const item = slotRecs.find((r) => r.id === asked)?.item;
        if (!move && !item) return [];
        const stamp = isObject(move?.payload['slotPrice']) ? move.payload['slotPrice'] : null;
        return [[move?.id ?? i.slot, {
          card: item && 'card' in item ? item.card : null, pack: item && 'pack' in item ? item.pack : null,
          was: typeof stamp?.['was'] === 'number' ? stamp['was'] : null, price: typeof stamp?.['price'] === 'number' ? stamp['price'] : null,
        }] as const];
      }));
    },
    moveNotice(id) {
      const a = acts.get(id);
      if (!a || a.kind !== 'move') return null;
      return buildMoveNotice(publicAct(a), tallyOf(id), progressOf(a));
    },
    quoteCheck(body) {
      /* quote_check refuses a body over the longest post, as post does (`within`); the composer takes a refusal as no answer. */
      const bad = within('body', body, settings.postMaxLength);
      if (bad) throw new Error(bad);
      return forgedQuotes(body, now());
    },
    barState(character, move) {
      const account = me();
      if (!account || characters.get(character)?.owner !== account.id) return { apologies: [], appealed: false };
      /* punishments_now (0555) tells the holder of a bar in force, whoever earned it; a returned apology is its maker's alone (my_apologies). */
      const inForce = barsOf(character).some((bar) => bar.move === move);
      const every = apologyEveryMs();
      return {
        apologies: apologies.filter((a) => a.character === character && a.move === move && (a.state === 'returned' ? heldThen(account.id, character, acts.get(a.apology)!) : inForce)).sort((x, y) => y.at - x.at)
          .map((a): Apology => ({ move: a.move, state: a.state, at: iso(a.at), nextAt: a.state === 'returned' ? null : iso(a.at + every) })),
        appealed: inForce && [...acts.values()].some((a) => a.kind === 'appeal' && a.target === move && !refundedAppeals.has(a.id)),
      };
    },
    apologize(move, character, title, body, framing, boardSlug) {
      const bad = request({ action: 'apologize', move, character, title, body, ...(framing ? { framing } : {}), ...(boardSlug ? { board: boardSlug } : {}) });
      if (bad) return bad;
      const c = acting(character);
      if (isRefusal(c)) return c;
      const banned = notBanned(character);
      if (banned) return banned;
      const m = acts.get(move);
      const params = (m?.payload['params'] ?? {}) as Record<string, unknown>;
      const demand = (m?.payload['demand'] ?? {}) as Record<string, unknown>;
      const live = m !== undefined && m.kind === 'move' && !moveEnds.has(move) && m.payload['kind'] === 'conferGroup' && params['character'] === character && demand['kind'] === 'apologyAccepted'
        && Date.parse(String(m.payload['expires_at'])) > now();
      if (!live) return refuse('there is no move of this character\'s that an apology can answer');
      const mine = apologies.filter((a) => a.move === move);
      if (mine.some((a) => a.state === 'pending')) return refuse('an apology to that move is still waiting for a ruling');
      const next = Math.max(0, ...mine.filter((a) => a.character === character && a.state !== 'returned' && a.at > now() - apologyEveryMs()).map((a) => a.at + apologyEveryMs()));
      if (next > 0) return refuse(`this character has already apologized to that move in the last ${apologyEveryMs() / 3_600_000} hours; the next apology opens at ${iso(next).slice(0, 16).replace('T', ' ')} UTC`);
      /* spin_written (0444) with no bar check: today's board for the move, else the named one, which must be open. */
      const named = boardSlug ? namedBoard(boardSlug) : spinBoard(move)!;
      if (isRefusal(named)) return named;
      const shut = closedRefusal(named);
      if (shut) return shut;
      const t = openThread(named.id, title, move);
      const written = write({ character, kind: 'spin', thread: t.id, target: move, payload: { title, body } });
      apologies.push({ move, apology: written.id, character, state: 'pending', at: written.at });
      sendAct(written);
      writeFramed(body, framing, written);
      writeMentions(body, written);
      return ok({ thread: summary(t), act: publicAct(written) });
    },
    spinPlaces(origin, character) {
      const c = acting(character);
      if (isRefusal(c)) throw new Error(c.error);
      const bars = barsOf(character);
      const today = spinBoard(origin);
      return {
        default: today === null ? null : boardNow(today).slug,
        boards: boards.filter((b) => !b.isSystem && !closedBoards.has(b.id)).map((b) => {
          const here = bars.filter((x) => x.board === b.id);
          return { slug: b.slug, name: boardNow(b).name, barred: here.length > 0, until: barsEnd(here) };
        }),
      };
    },
    movesLog(staff, before) {
      const who = [...characters.values()].find((c) => c.staff?.key === staff);
      const mine = !who ? [] : [...acts.values()].filter((a) => (a.kind === 'move' || a.kind === 'visit' || a.kind === 'report_verdict' || a.kind === 'appeal_ruling') && a.character === who.id)
        .map((a) => ({ id: a.id, at: a.at, act: a as ActRec | null, req: null as StaffRequestRec | null }))
        .concat(!who ? [] : staffRequests.filter((q) => q.staff === who.id).map((q) => ({ id: q.request, at: q.at, act: null, req: q })))
        .sort((x, y) => y.at - x.at || (y.id < x.id ? -1 : y.id > x.id ? 1 : 0));
      const after = before ? mine.filter((a) => a.at < Date.parse(before.at) || (a.at === Date.parse(before.at) && a.id < before.act)) : mine;
      const page = after.slice(0, MOVES_LOG_PAGE);
      const seqOf = (id: unknown): number | null => (typeof id === 'string' ? acts.get(id)?.seq ?? null : null);
      const rows = page.map((entry): MoveLogRow => {
        /* A request the staff member ruled on (0424): the facts the code holds, never the post's words or the persona's. */
        const q = entry.req;
        if (q) {
          const post = acts.get(q.request);
          const waiting = q.ruling === 'confer' && q.ruled === null && q.lapsed === false;
          return {
            act: q.request, kind: 'request', thread: post?.thread ?? '', at: iso(q.at), demand: null, expiresAt: null, end: null, keptBy: null,
            params: { thread: post?.thread ?? null, title: post ? threads.get(post.thread)?.title ?? null : null, post: seqOf(q.request), ruling: q.ruling, by: q.by, move_kind: q.moveKind, ruled: waiting ? null : q.lapsed ? 'lapsed' : q.ruled ?? q.ruling, lapses_at: waiting ? iso(q.at + settings.staffRequests.daysMost * 86_400_000) : null },
            outcome: q.ruling === 'confer' ? (q.lapsed ? 'lapsed' : q.ruled) : null,
          };
        }
        const a = entry.act!;
        /* A Mod's visit, a report it judged and an appeal it heard are rows too (0111), each with how it ended. */
        if (a.kind === 'visit') {
          const charge = ((a.payload.charges ?? []) as { rule?: string; rule_number?: number | null; band?: string; cause?: string }[])[0] ?? {};
          const e = [...acts.values()].find((x) => x.kind === 'visit_end' && x.target === a.id);
          return { act: a.id, kind: 'visit', params: { post: seqOf(a.target), rule: charge.rule ?? null, rule_number: charge.rule_number ?? null, band: charge.band ?? null, cause: charge.cause ?? null }, demand: null,
            expiresAt: typeof a.payload.ends_at === 'string' ? a.payload.ends_at : null, at: iso(a.at), thread: a.thread, end: null, keptBy: null, outcome: (e?.payload.outcome as string | undefined) ?? null };
        }
        if (a.kind === 'report_verdict') {
          return { act: a.id, kind: 'report', params: { post: seqOf(acts.get(a.target ?? '')?.target), verdict: a.payload.verdict, visited: typeof a.payload.visit_act === 'string' }, demand: null, expiresAt: null, at: iso(a.at), thread: a.thread, end: null, keptBy: null, outcome: String(a.payload.verdict) };
        }
        if (a.kind === 'appeal_ruling') {
          const pun = acts.get(acts.get(a.target ?? '')?.target ?? '');
          const about = punishedPost(pun);
          return { act: a.id, kind: 'appeal', params: { post: seqOf(about), punishment: pun?.kind ?? null, verdict: a.payload.verdict, points_delta: a.payload.points_delta ?? null }, demand: null, expiresAt: null, at: iso(a.at), thread: a.thread, end: null, keptBy: null, outcome: String(a.payload.verdict) };
        }
        const end = moveEnds.get(a.id);
        return {
          act: a.id, kind: String(a.payload['kind'] ?? ''), params: (a.payload['params'] ?? {}) as Record<string, unknown>, demand: demandOf(a.id),
          expiresAt: typeof a.payload['expires_at'] === 'string' ? a.payload['expires_at'] : null, at: iso(a.at), thread: a.thread,
          end: end ? { why: end.why, by: end.by, at: iso(end.at) } : null, keptBy: moveKeeps.get(a.id) ?? null,
        };
      });
      const last = page.at(-1);
      const older: MovesCursor | null = after.length > MOVES_LOG_PAGE && last ? { at: iso(last.at), act: last.id } : null;
      return { rows, older } satisfies MovesLog;
    },
    staffCareer(staff) {
      return careers.get(staff) ?? { led: [], offices: [] };
    },
    staffCrowd(staff) {
      /* The same rows for every caller: the last seven by slot, newest first. */
      return (staffCrowds.get(staff) ?? []).slice().sort((a, b) => b.slot - a.slot).slice(0, 7).map((d) => ({ slot: iso(d.slot), counts: { ...d.counts }, outcome: d.outcome, stance: d.stance, about: d.about && { ...d.about }, reason: d.reason }));
    },
    staffProfile(staff) {
      const latest = staffProfiles.filter((p) => p.key === staff).sort((a, b) => b.at - a.at).at(0);
      return latest ? ({ staff, at: iso(latest.at), interests: latest.interests, favorites: latest.favorites, mood: latest.mood, signature: latest.signature } satisfies StaffProfile) : null;
    },
    adminQueue() {
      if (!me()?.admin) throw new Error('only an admin reads the queue');
      const nameOf = (staff: string | null) => (staff === null ? null : [...characters.values()].find((c) => c.staff?.key === staff)?.name ?? null);
      const pronounsOf = (staff: string | null): PronounSet => (staff === null ? undefined : staffByKey(staff)?.pronouns) ?? settings.pronouns;
      const paramsOf = moveParams;
      const demandFor = moveDemand;
      const waiting = queue.filter((q) => q.landed === null && q.heldAt === null && !q.refusal).sort((a, b) => a.goLiveAt - b.goLiveAt || a.id - b.id).map((q): QueuedMove => q.successor !== undefined ? ({
        id: q.id, staff: q.staff, boss: nameOf(q.staff), bossPronouns: pronounsOf(q.staff), kind: 'nameSuccessor', params: { boss: q.successor }, demand: null, why: q.why, goLiveAt: iso(q.goLiveAt),
        expiresAt: null, structural: true, boardName: null, failedAt: null, failure: null, replacedAt: q.replacedAt === undefined ? null : iso(q.replacedAt), adminDescription: null, waitsFor: [], ...bundleOf(q),
      }) : ({
        id: q.id, staff: q.staff, boss: nameOf(q.staff), bossPronouns: pronounsOf(q.staff), kind: q.lasting?.kind ?? 'renameBoard', params: q.lasting?.params ?? paramsOf(q.move), demand: q.lasting ? null : demandFor(q.move), why: q.why, goLiveAt: iso(q.goLiveAt),
        expiresAt: q.lasting || q.move.expiresAt === undefined ? null : iso(q.move.expiresAt), structural: q.lasting?.kind !== 'moveThread', boardName: boards.find((b) => b.slug === q.move.board) ? boardNow(boards.find((b) => b.slug === q.move.board)!).name : null,
        failedAt: q.failure ? iso(q.failure.at) : null, failure: q.failure?.text ?? null, replacedAt: null, adminDescription: q.adminDescription ?? null, ...bundleOf(q),
        waitsFor: queue.filter((d) => d !== q && d.landed === null && d.heldAt === null && !d.refusal
          && ((q.waitsOn?.includes(d.id) ?? false) || (q.bundle !== undefined && d.bundle?.id === q.bundle.id && !!d.bundle?.role && ['board', 'into', 'fallback'].some((k) => (q.lasting?.params[k] as { role?: unknown } | undefined)?.role === d.bundle!.role))))
          .map((d) => ({ id: d.id, role: d.bundle?.role ?? null, kind: d.lasting?.kind ?? 'renameBoard', name: typeof d.lasting?.params['name'] === 'string' ? d.lasting.params['name'] : null })),
      }));
      const rowOf = (a: ActRec) => {
        const q = queue.find((x) => x.landed === a.id);
        const who = a.character ? characters.get(a.character) : undefined;
        return { q, staff: who?.staff?.key ?? null, boss: who?.name ?? null, bossPronouns: who?.pronouns ?? settings.pronouns };
      };
      const live = inForce().map((a): MoveInForce => {
        const { q, staff, boss, bossPronouns } = rowOf(a);
        return {
          act: a.id, id: q?.id ?? null, staff, boss, bossPronouns, kind: String(a.payload['kind']), params: (a.payload['params'] ?? {}) as Record<string, unknown>, demand: demandOf(a.id),
          why: q?.why ?? null, landedAt: iso(a.at), expiresAt: typeof a.payload['expires_at'] === 'string' ? a.payload['expires_at'] : null, progress: toProgress(progressOf(a)), ...bundleOf(q),
        };
      });
      const since = now() - 30 * DAY;
      const ended: MoveEnded[] = [
        ...[...moveEnds.entries()].filter(([, e]) => e.at >= since).map(([id, e]): MoveEnded => {
          const a = acts.get(id)!;
          const { q, staff, boss, bossPronouns } = rowOf(a);
          return { how: e.why === 'unmet' ? 'held' : e.why, by: e.by, at: iso(e.at), act: id, id: q?.id ?? null, staff, boss, bossPronouns, kind: String(a.payload['kind']), params: (a.payload['params'] ?? {}) as Record<string, unknown>, demand: demandOf(id), why: q?.why ?? null, landedAt: iso(a.at), ...bundleOf(q) };
        }),
        ...[...acts.values()].filter((e) => e.kind === 'card_end' && e.target !== null && e.at >= since).map((e): MoveEnded => {
          const play = acts.get(e.target!)!;
          return {
            how: 'reversed', by: 'admin', at: iso(e.at), act: play.id, id: null, staff: play.character ? characters.get(play.character)?.staff?.key ?? null : null,
            boss: play.character ? characters.get(play.character)?.name ?? null : null, bossPronouns: (play.character ? characters.get(play.character)?.pronouns : undefined) ?? settings.pronouns, kind: 'card', params: {}, demand: null, why: null, landedAt: iso(play.at),
            card: instance.cards.find((c) => c.key === play.payload.card)?.name ?? String(play.payload.card ?? ''), ...bundleOf(undefined),
          };
        }),
        ...queue.filter((q) => q.refusal && q.heldAt === null && q.refusal.at >= since).map((q): MoveEnded => ({
          how: 'refused', by: 'tick', at: iso(q.refusal!.at), act: null, id: q.id, staff: q.staff, boss: nameOf(q.staff), bossPronouns: pronounsOf(q.staff), kind: 'renameBoard', params: paramsOf(q.move), demand: demandFor(q.move), why: q.why, landedAt: null, reason: q.refusal!.text, ...bundleOf(q),
        })),
        ...queue.filter((q) => q.heldAt !== null && q.heldAt >= since).map((q): MoveEnded => ({
          how: 'held', by: 'admin', at: iso(q.heldAt!), act: null, id: q.id, staff: q.staff, boss: nameOf(q.staff), bossPronouns: pronounsOf(q.staff), kind: q.lasting?.kind ?? 'renameBoard', params: q.lasting?.params ?? paramsOf(q.move), demand: q.lasting ? null : demandFor(q.move), why: q.why, landedAt: null, ...bundleOf(q),
        })),
      ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      /* The Mod Bots' cards in force: a face-up `card` Act of a staff character, from the last 30 days, not caught, not worn off, not ended. */
      const staffCards = [...acts.values()].filter((a) => {
        if (a.kind !== 'card' || a.character === null || !characters.get(a.character)?.staff || a.at < since) return false;
        const ends = reachPlays.get(a.id)?.endsAt ?? (typeof a.payload.ends === 'string' ? Date.parse(a.payload.ends) : null);
        return a.payload.caught === undefined && (ends === null || ends > now()) && !over(a.id);
      }).sort((a, b) => b.at - a.at || a.order - b.order).map((a): StaffCardPlay => {
        const who = characters.get(a.character!)!;
        const reach = reachPlays.get(a.id)?.reach;
        const named = reach === 'character' ? characters.get(reachPlays.get(a.id)!.target)?.name : reach === 'thread' ? threads.get(reachPlays.get(a.id)!.target)?.title
          : reach === 'board' ? boards.find((b) => b.id === reachPlays.get(a.id)!.target)?.name : characters.get(acts.get(a.target ?? '')?.character ?? '')?.name;
        return {
          play: a.id, card: String(a.payload.card ?? ''), cardName: instance.cards.find((c) => c.key === a.payload.card)?.name ?? String(a.payload.card ?? ''),
          staff: who.staff!.key, persona: who.name, targetName: named ?? null, thread: a.thread, threadTitle: threads.get(a.thread)?.title ?? null, at: iso(a.at),
        };
      });
      return { cap: 100, waiting, inForce: live, staffCards: staffCards.slice(0, 100), ended, todos: handoverTodos(), more: { waiting: false, inForce: false, staffCards: staffCards.length > 100, ended: false },
        roster: [...characters.values()].filter((c) => c.staff && c.staff.office !== 'developer' && c.staff.office !== 'benched' && c.retiredAt === null).map((c) => ({ staff: c.staff!.key, name: c.name, pronouns: c.pronouns })) } satisfies AdminQueue;
    },
    dismissHandoverTodo(handover) {
      if (!me()?.admin) return refuse('only an admin dismisses a to-do');
      const i = handovers.findIndex((h) => h.id === handover);
      if (i < 0 || handovers[i]!.outgoing === handovers[i]!.boss) return refuse(`there is no to-do for handover ${handover}: it did not change the Boss`);
      dismissedTodos.add(handover);
      return ok({ handover, season: seasonOfHandover(i) });
    },
    holdMove(id) {
      if (!me()?.admin) return refuse('only an admin holds a move');
      const q = queue.find((x) => x.id === id);
      if (!q) return refuse('there is no such queued move');
      if (q.landed !== null) return refuse('that move has already landed; reverse it instead');
      if (q.heldAt !== null) return refuse('that move is already held');
      q.heldAt = now();
      /* What builds on it is held with it, at the same instant; the parts it builds on are left. */
      const also = followers(q).filter((f) => f.landed === null && f.heldAt === null && !f.refusal);
      for (const f of also) f.heldAt = q.heldAt;
      return ok({ id, heldAt: iso(q.heldAt), heldAlso: also.map((f) => f.id) });
    },
    replaceSuccessor(id, boss) {
      if (!me()?.admin) return refuse('only an admin replaces a successor');
      const q = queue.find((x) => x.id === id);
      if (!q) return refuse('there is no such queued move');
      if (q.successor === undefined) return refuse('that move names no successor');
      if (q.landed !== null) return refuse('that nomination has already landed; reverse it instead');
      if (q.heldAt !== null) return refuse('that nomination is held');
      const roster = [...characters.values()].filter((c) => c.staff && c.staff.office !== 'developer' && c.staff.office !== 'benched' && c.retiredAt === null);
      if (!roster.some((c) => c.staff?.key === boss)) return refuse('that is not a Boss of the roster');
      if (boss === q.staff) return refuse('a Boss cannot succeed itself');
      q.successor = boss;
      q.replacedAt = now();
      return ok({ id, boss });
    },
    replaceQueuedDescription(id, description) {
      if (!me()?.admin) return refuse('only an admin replaces a description');
      const q = queue.find((x) => x.id === id);
      if (!q) return refuse('there is no such queued move');
      if (q.successor !== undefined) return refuse('that move renames no board');
      if (q.landed !== null) return refuse('that rename has already landed; describe the board instead');
      if (q.heldAt !== null) return refuse('that rename is held');
      if (/^\s*$/u.test(description)) return refuse('a description needs words');
      if ([...description].length > 2000) return refuse('a description is at most 2000 characters');
      q.adminDescription = description;
      return ok({ id, description });
    },
    describeBoard(board, description) {
      if (!me()?.admin) return refuse('only an admin describes a board');
      const b = boards.find((x) => x.id === board);
      if (!b) return refuse('there is no such board');
      if (/^\s*$/u.test(description)) return refuse('a description needs words');
      if ([...description].length > 2000) return refuse('a description is at most 2000 characters');
      describes.push({ board, moveAct: boardNow(b).moveAct, text: description });
      return ok({ board, description });
    },
    /* boss_roster_names (0082): the roster's own list, a waiting persona's name included, for an admin alone. */
    bosses() {
      if (!me()?.admin) throw new Error('only an admin reads the Boss list');
      return [...characters.values()].filter((c) => c.staff && c.staff.office !== 'developer' && c.staff.office !== 'benched' && c.retiredAt === null).map((c) => ({ staff: c.staff!.key, name: c.name, pronouns: c.pronouns }));
    },
    /* characters_public: staff that have debuted, for anyone. */
    staffNames() {
      return [...characters.values()].filter((c) => c.staff && c.debutedAt !== null).map((c) => ({ staff: c.staff!.key, name: c.name, pronouns: c.pronouns }));
    },
    reverseMove(act) {
      if (!me()?.admin) return refuse('only an admin reverses a move');
      const a = acts.get(act);
      if (!a || a.kind !== 'move') return refuse('that is not a move');
      if (moveEnds.has(act)) return refuse('that move has already ended');
      moveEnds.set(act, { why: 'reversed', by: 'admin', at: now() });
      const end = write({ character: null, kind: 'move_end', thread: a.thread, target: act, payload: endPayload(a, 'reversed', 'admin') });
      sendSelfFor(end);
      /* What builds on it follows: a landed part is reversed with an end of its own, and a part still waiting is held. */
      const root = queue.find((x) => x.landed === act);
      const alsoEnded: Id[] = [];
      const heldAlso: number[] = [];
      for (const f of root ? followers(root) : []) {
        if (f.landed !== null && !moveEnds.has(f.landed)) {
          const fa = acts.get(f.landed)!;
          moveEnds.set(f.landed, { why: 'reversed', by: 'admin', at: now() });
          sendSelfFor(write({ character: null, kind: 'move_end', thread: fa.thread, target: f.landed, payload: endPayload(fa, 'reversed', 'admin') }));
          alsoEnded.push(f.landed);
        } else if (f.landed === null && f.heldAt === null && !f.refusal) {
          f.heldAt = now();
          heldAlso.push(f.id);
        }
      }
      return ok({ act, endedBy: end.id, alsoEnded, heldAlso });
    },
    reverseCard(play) {
      if (!me()?.admin) return refuse('only an admin ends a card');
      const p = acts.get(play);
      /* A live lockout spring is ended as a card play is (reverse_card, 0402), with the same refusals. */
      if (p?.kind === 'spring' && p.payload.did === 'lockedOut') {
        if (reversedPlays.has(play)) return refuse('an admin has already ended that card');
        if (Date.parse(String(p.payload.until)) <= now()) return refuse('that card has already worn off');
        const end = write({ character: null, kind: 'card_end', thread: p.thread, target: play, payload: { why: 'reversed', by: 'admin' } });
        sendAct(end);
        return ok({ act: end.id, play });
      }
      if (!p || p.kind !== 'card') return refuse('that is not a card play');
      if (p.payload.caught !== undefined) return refuse('that card was caught by a trap, so it never landed');
      const ends = reachPlays.get(play)?.endsAt ?? (typeof p.payload.ends === 'string' ? Date.parse(p.payload.ends) : null);
      /* A play of a card that keeps can be ended after its time too: its level still counts on the posts it was up over, and an admin takes it off (reverse_card, 0348's page). */
      if (ends !== null && ends <= now() && instance.cards.find((c) => c.key === p.payload.card)?.keeps !== true) return refuse('that card has already worn off');
      if (openedBoxes.has(play)) return refuse('that present was already opened');
      if (reversedPlays.has(play)) return refuse('an admin has already ended that card');
      if (untakenPlays.has(play)) return refuse(DID_NOT_TAKE);
      /* A play that is over for another reason says so (reverse_card, 0405): a card that cut it names itself, any other (a spent Cheap Shot) is over. */
      const cutter = cutBy(play);
      if (cutter !== undefined) return refuse(`a ${instance.cards.find((c) => c.key === cutter.payload.card)?.name ?? String(cutter.payload.card)} already ended that card; end that card to bring this one back`);
      if (spentPierces.has(play)) return refuse('that card is already over');
      const end = write({ character: null, kind: 'card_end', thread: p.thread, target: play, payload: { why: 'reversed', by: 'admin' } });
      sendAct(end);
      /* An unopened present ended by an admin gives its gift back to the giver's hand (design 1.4). */
      const kept = gifts.get(play);
      if (kept !== undefined) { gifts.delete(play); endedBoxes.add(play); endedGifts.set(play, kept); }
      const giver = kept === undefined ? undefined : accounts.get(kept.account);
      if (kept?.card !== undefined && giver) { giver.cards[kept.card] = (giver.cards[kept.card] ?? 0) + 1; recordCard(giver.id, end.at, { card: kept.card, kind: 'returned', act: end.id, price: 0 }); }
      /* A gear box gives its copy back, unworn (gear_ledger `unwrapped`). */
      if (kept?.gear !== undefined && giver) {
        giver.gear[kept.gear] = (giver.gear[kept.gear] ?? 0) + 1;
        cosmeticEvents.push({ account: giver.id, ms: end.at, row: { ...NO_COSMETIC, kind: 'unwrapped', id: end.id, act: end.id, at: iso(end.at), item: kept.gear } });
      }
      if (!onPost(p)) { const shown = publicAct(end); send('reach', 'effect', () => { for (const l of [...reachListeners]) l.onPlay?.(shown); }); }
      return ok({ act: end.id, play });
    },
    visitStory(thread, visit, post): VisitStory {
      const mine = [...acts.values()].filter((a) => a.thread === thread);
      const attempts = mine.filter((a) => a.kind === 'intercept' && a.target === post && a.payload.visit_act === visit).sort((a, b) => a.order - b.order).map(publicAct);
      const verdict = mine.find((a) => a.kind === 'report_verdict' && a.payload.visit_act === visit);
      const report = verdict?.target ? mine.find((a) => a.id === verdict.target && a.kind === 'report') : undefined;
      const end = mine.find((a) => a.kind === 'visit_end' && a.target === visit);
      const inf = mine.find((a) => a.kind === 'infraction' && a.payload.visit_act === visit);
      const appeal = inf ? mine.filter((a) => a.kind === 'appeal' && a.target === inf.id).sort((a, b) => a.order - b.order)[0] : undefined;
      const ruling = appeal ? mine.find((a) => a.kind === 'appeal_ruling' && a.target === appeal.id) : undefined;
      return {
        report: report ? publicAct(report) : null, verdict: verdict ? publicAct(verdict) : null, attempts, end: end ? visitEndOf(end) : null,
        infraction: inf ? { act: inf.id, character: inf.payload.character as Id, points: inf.payload.points as number, band: inf.payload.band as VisitBand, ruleNumber: (inf.payload.rule_number as number | null) ?? null, expiresAt: inf.payload.expires_at as string, at: iso(inf.at) } : null,
        appeal: appeal ? publicAct(appeal) : null, ruling: ruling ? publicAct(ruling) : null,
        warnPoints: inf ? warnOf(inf.payload.character as Id) : null,
        outcomePosts: end ? (outcomePosts.get(visit) ?? []).filter((o) => acts.has(o.post)).map((o) => ({ kind: o.kind, about: o.about, post: publicAct(acts.get(o.post)!) })) : [],
      };
    },
    exchange(origin): Exchange {
      const here = acts.get(origin);
      const kind = here?.kind;
      if (here === undefined || (kind !== 'report' && kind !== 'report_verdict' && kind !== 'appeal' && kind !== 'appeal_ruling')) throw new Error('that is not a report or an appeal');
      const isAsk = kind === 'report' || kind === 'appeal';
      const ask = isAsk ? here : acts.get(here.target ?? '');
      if (ask === undefined) throw new Error('that exchange could not be found');
      const answer = isAsk ? [...acts.values()].find((a) => a.kind === (kind === 'report' ? 'report_verdict' : 'appeal_ruling') && a.target === origin) : here;
      const punishment = ask.kind === 'appeal' ? acts.get(ask.target ?? '') : undefined;
      return { ask: publicAct(ask), answer: answer ? publicAct(answer) : null, punishment: punishment ? publicAct(punishment) : null };
    },
    intercept(through, visit, answer) {
      const who = acting(through);
      if (isRefusal(who)) return who;
      const v = acts.get(visit);
      if (!v || v.kind !== 'visit') return refuse('there is no such visit');
      if ([...acts.values()].some((a) => a.kind === 'visit_end' && a.target === visit)) return refuse('this visit is over');
      if ([...acts.values()].some((a) => a.kind === 'intercept' && a.character === through && a.payload.visit_act === visit)) return refuse('this character has already tried this visit');
      const challenge = v.payload.challenge as { kind: string; price?: number };
      /* A quiz is one try for each player, not each mask (0500), by who held each interceptor when it tried (0519). */
      if (challenge.kind === 'quiz' && [...acts.values()].some((a) => a.kind === 'intercept' && a.payload.visit_act === visit && heldThen(who.owner, a.character, a))) return refuse('you\'ve already answered this quiz with one of your characters');
      const quiz = visitQuizzes.get(visit);
      let worked: boolean;
      let bribed = 0;
      if (challenge.kind === 'quiz') {
        if (!quiz) return refuse('the question is still being written; try again in a few minutes');
        const said = (answer ?? '').trim();
        if (said === '') return refuse('pick an answer');
        if (!quiz.choices.includes(said)) return refuse('pick one of the answers shown');
        worked = said === quiz.answer;
      } else if (challenge.kind === 'bribe') {
        const account = me()!;
        const short = covers(account, challenge.price ?? 0);
        if (short) return short;
        bribed = challenge.price ?? 0;
        worked = true;
      } else return refuse('this Mod is moved by a card played on the thread, not by an answer or a payment');
      const written = write({ character: through, kind: 'intercept', thread: v.thread, target: v.target, payload: { visit_act: visit, kind: challenge.kind, succeeded: worked, ...(challenge.kind === 'quiz' ? { answer: (answer ?? '').trim() } : {}) } });
      if (bribed > 0) spend(me()!, bribed, 'bribe', written.id);
      let tailUntil: string | null = null;
      const ended = worked ? write({ character: null, kind: 'visit_end', thread: v.thread, target: visit, payload: { visit_act: visit, outcome: 'intercepted', by_act: written.id, line: `${who.name} got past ${characters.get(v.character!)?.name ?? 'the Mod'}'s ${challenge.kind === 'quiz' ? 'quiz' : 'price'}.` } }) : null;
      if (ended) postOutcome(v, 'intercepted', ended.id, v.character, concessionLine(v, who.name), v.target);
      else tailUntil = iso(now() + 24 * 3_600_000);
      return ok({ act: written.id, succeeded: worked, tailUntil });
    },
    fileReport(through, post, reason) {
      const who = acting(through);
      if (isRefusal(who)) return who;
      const banned = notBanned(through);
      if (banned) return banned;
      const said = reason.trim();
      if (said === '') return refuse('say why you are reporting this post', 'reason');
      if (said.length > 280) return refuse('a reason is at most 280 characters', 'reason');
      const p = acts.get(post);
      if (!p || (p.kind !== 'post' && p.kind !== 'spin')) return refuse('there is no such post to report');
      if (characters.get(p.character ?? '')?.staff) return refuse('a post by the staff is not reported');
      const mod = [...characters.values()].find((c) => c.staff?.office === 'mod' && c.debutedAt !== null && c.retiredAt === null);
      if (!mod) return refuse('there is no one on duty to hear a report right now');
      /* A report asks a Mod Bot to visit, which names the author: refused while the author is hidden, before anything is paid (open_report, 0357). */
      const hidden = liveVeils(post, 'author');
      if (hidden.length > 0) return refuse(`this post's author is hidden until ${refusalTime(iso(Math.max(...hidden.map((v) => v.endsAt))))}; report it after`);
      if (reportsLeftNow(through) <= 0) return refuse(`this character has made its ${settings.modBots.reportsPerDay} reports for today`);
      const account = me()!;
      const short = covers(account, settings.modBots.reportPrice);
      if (short) return short;
      const report = write({ character: through, kind: 'report', thread: p.thread, target: post, payload: { reason: said } });
      spend(account, settings.modBots.reportPrice, 'report', report.id);
      /* The window hook is taken and cleared here, so a judgment that failed never leaves it for the next report; it runs only when there is a verdict to come. */
      const run = meanwhile;
      meanwhile = undefined;
      /* A judgment that failed: the price goes back, the report stays with no verdict, and it can be made again (staff/report.ts). */
      if (judged.report === 'failed') {
        giveBack(account, settings.modBots.reportPrice, report.id);
        refundedReports.set(report.id, 'failed');
        return refuse('The Mod could not hear this report. Your Aura has been refunded, and you can make it again.');
      }
      run?.();
      const verdict = judged.report;
      /* A visit verdict opens no visit where the author is now hidden (`veiled`) or an earlier visit of the post carries this charge (`visited`, once it has ended not reversed; an open one is joined). The price goes back, the quota stays spent. */
      let visit: Id | null = null;
      let why: NoVisit | null = null;
      type Charged = { cause?: string; rule?: string; rule_number?: number | null };
      /* What start_visit (0437) reads of a post before it writes: its open visit, and whether a visit of it that was not reversed, ended or open, carries a charge. (The server passes over a `dropped` visit too; the fake counts it.) */
      const visitsOn = (id: Id) => {
        const on = [...acts.values()].filter((v) => v.kind === 'visit' && v.target === id).sort((x, y) => y.at - x.at);
        const ended = (v: ActRec) => [...acts.values()].find((e) => e.kind === 'visit_end' && e.target === v.id);
        return { open: on.find((v) => !ended(v)), repeats: (same: (c: Charged) => boolean) => on.some((v) => ended(v)?.payload.outcome !== 'reversed' && ((v.payload.charges ?? []) as Charged[]).some(same)) };
      };
      if (verdict === 'visit') {
        /* The author veiled opens nothing; a repeat of the charge answers the post's open visit, any charge, or is `visited` when none is open; else a new one starts (the fake does not model a join). */
        const { open, repeats } = visitsOn(post);
        if (liveVeils(post, 'author').length > 0) why = 'veiled';
        else if (repeats((c) => c.cause === 'report' && (c.rule_number === REPORT_CHARGE.rule_number || (c.rule_number == null && c.rule === REPORT_CHARGE.rule)))) { if (open) visit = open.id; else why = 'visited'; }
        else visit = seed.visit(mod.id, post, { charges: [{ cause: 'report', rule: REPORT_CHARGE.rule, ruleNumber: REPORT_CHARGE.rule_number }] });
      } else if (verdict === 'backfire') {
        /* close_report (0423) visits the reporter's newest post or spin, in any thread. Where none opens there is nothing to give back: the price stays spent. */
        const latest = [...acts.values()].filter((x) => x.character === through && (x.kind === 'post' || x.kind === 'spin')).sort((x, y) => y.at - x.at || y.order - x.order)[0];
        if (latest && liveVeils(latest.id, 'author').length === 0) {
          /* An open visit answers whatever it is charged with: start_visit joins the backfire to it, and the fake does not model a join. */
          const { open, repeats } = visitsOn(latest.id);
          if (open) visit = open.id;
          else if (!repeats((c) => c.cause === 'backfire')) visit = seed.visit(mod.id, latest.id, { charges: [{ cause: 'backfire', rule: 'wasting the staff\'s time', ruleNumber: null }] });
        }
      }
      let refund: ReportResult['refund'] = null;
      if (why) {
        giveBack(account, settings.modBots.reportPrice, report.id);
        refundedReports.set(report.id, why);
        refund = { why, amount: settings.modBots.reportPrice };
      }
      const line = verdict === 'visit' ? 'Noted. A visit is on its way.' : verdict === 'dismissed' ? 'Dismissed. Do not waste the staff\'s time.' : 'That report is a waste of the staff\'s time, and it will be remembered.';
      const given = write({ character: mod.id, kind: 'report_verdict', thread: p.thread, target: report.id, payload: { report_act: report.id, verdict, line, ...(visit ? { visit_act: visit } : {}) } });
      return ok<ReportResult>({ report: report.id, verdict, line, visit, refund, answer: given.id });
    },
    fileAppeal(through, punishment, plea) {
      const who = acting(through);
      if (isRefusal(who)) return who;
      const said = plea.trim();
      if (said === '') return refuse('say why this punishment should change', 'plea');
      if (said.length > 1000) return refuse('a plea is at most 1000 characters', 'plea');
      const pun = acts.get(punishment);
      /* A group move that punishes (its group's tone, the instance's) and has not ended, of this character's: appealed by the character it moved (params.character). */
      const params = (pun?.payload['params'] ?? {}) as Record<string, unknown>;
      const movePunishes = pun?.kind === 'move' && pun.payload['kind'] === 'conferGroup' && params['character'] === through
        && instance.groups.conferred.find((g) => g.key === params['group'])?.tone === 'punishment';
      if (!pun || !((pun.kind === 'infraction' || pun.kind === 'ban') && pun.payload.character === through) && !movePunishes) return refuse('that is not a punishment of this character');
      if (movePunishes) {
        const end = moveEndsAt(pun);
        if (moveEnds.has(pun.id) || (end !== null && Date.parse(end) <= now())) return refuse('that punishment has already run out');
      }
      if ([...acts.values()].some((a) => a.kind === 'appeal' && a.target === punishment && !refundedAppeals.has(a.id))) return refuse('this punishment has already been appealed; each punishment is appealed once');
      const hearer = (movePunishes ? characters.get(pun.character ?? '') : undefined)
        ?? [...characters.values()].find((c) => c.staff && c.staff.office === (pun.kind === 'ban' ? 'boss' : 'mod') && c.debutedAt !== null && c.retiredAt === null)
        ?? [...characters.values()].find((c) => c.staff && c.debutedAt !== null && c.retiredAt === null && c.staff.office !== 'developer');
      if (!hearer) return refuse('there is no one on duty to hear an appeal right now');
      const account = me()!;
      const short = covers(account, settings.modBots.appealPrice);
      if (short) return short;
      const appeal = write({ character: through, kind: 'appeal', thread: pun.thread, target: punishment, payload: { plea: said } });
      spend(account, settings.modBots.appealPrice, 'appeal', appeal.id);
      if (judged.appeal === 'failed') {
        giveBack(account, settings.modBots.appealPrice, appeal.id);
        refundedAppeals.add(appeal.id);
        return refuse('No one could hear this appeal. Your Aura has been refunded, and you can appeal again.');
      }
      const verdict = judged.appeal;
      const points = pun.kind === 'infraction' ? Number(pun.payload.points) : 0;
      const delta = verdict === 'overturned' ? -points : verdict === 'reduced' ? -Math.ceil(points / 2) : verdict === 'increased' ? points : 0;
      const line = `${hearer.name} has heard it: ${verdict}.`;
      /* A ban's ruling names its new end (close_appeal): overturned ends it now, reduced halves it from its start, increased runs it half again. */
      let until: string | undefined;
      if (movePunishes) {
        /* A move's length is from its landing to its own end; none has no length, so reduced and increased are upheld (close_appeal). Increased adds half the length, never past moveExpiryMostDays from landing. Overturned ends it now, why overturned. */
        const own = typeof pun.payload['expires_at'] === 'string' ? Date.parse(pun.payload['expires_at']) : null;
        const length = own === null ? null : own - pun.at;
        const end = verdict === 'overturned' ? now() : length === null ? null : verdict === 'reduced' ? pun.at + length / 2 : verdict === 'increased' ? own! + Math.min(length / 2, Math.max(0, settings.moveExpiryMostDays * DAY - length)) : null;
        if (end !== null) until = iso(end);
      } else if (pun.kind === 'ban') {
        const days = Number(pun.payload.days);
        const start = pun.at;
        const was = Date.parse(String(pun.payload.until));
        const end = verdict === 'overturned' ? now() : verdict === 'reduced' ? start + (days * 86_400_000) / 2 : verdict === 'increased' ? was + (days * 86_400_000) / 2 : null;
        if (end !== null) until = iso(end);
      }
      const ruled = write({ character: hearer.id, kind: 'appeal_ruling', thread: pun.thread, target: appeal.id, payload: { appeal_act: appeal.id, verdict, points_delta: delta, line, ...(until ? { until } : {}), ...(hearer.staff?.office === 'boss' || hearer.staff?.office === 'mod' ? { office: hearer.staff.office } : {}) } });
      sendSelfFor(ruled);
      /* close_appeal's post: an infraction's ruling is the hearer's line in the punished post's thread, quoting the post, and answers the visit that filed it; a ban's or a move's has no visit and no mark. */
      const filedBy = pun.kind === 'infraction' && typeof pun.payload['visit_act'] === 'string' ? acts.get(pun.payload['visit_act']) : undefined;
      if (filedBy?.kind === 'visit') postOutcome(filedBy, 'ruling', ruled.id, hearer.id, line, typeof pun.payload['about_act'] === 'string' ? pun.payload['about_act'] : filedBy.target);
      if (movePunishes) {
        if (verdict === 'overturned') {
          moveEnds.set(pun.id, { why: 'overturned', by: 'appeal', at: now() });
          sendSelfFor(write({ character: null, kind: 'move_end', thread: pun.thread, target: pun.id, payload: endPayload(pun, 'overturned', 'appeal') }));
        } else if (verdict === 'reduced' && until !== undefined && Date.parse(until) <= now()) {
          moveEnds.set(pun.id, { why: 'expired', by: 'appeal', at: now() });
          sendSelfFor(write({ character: null, kind: 'move_end', thread: pun.thread, target: pun.id, payload: endPayload(pun, 'expired', 'appeal') }));
        }
      }
      const refunded = verdict === 'overturned' ? settings.modBots.appealPrice : 0;
      giveBack(account, refunded, appeal.id);
      return ok<AppealResult>({ appeal: appeal.id, verdict, line, pointsDelta: delta, refunded, answer: ruled.id });
    },
    reportsLeft: (character) => reportsLeftNow(character),
    beatMod(board) {
      const mod = [...characters.values()].find((c) => c.staff?.office === 'mod' && c.debutedAt !== null && c.retiredAt === null);
      const b = boards.find((x) => x.id === board);
      return mod && b ? { mod: mod.name, pronouns: mod.pronouns, board: boardNow(b).name } : null;
    },
    myBan(character) {
      const mine = characters.get(character);
      const account = me();
      if (!account || mine?.owner !== account.id) return null;
      const endOf = (a: ActRec): number => Date.parse(String([...acts.values()].find((r) => r.kind === 'appeal_ruling' && typeof r.payload.until === 'string' && acts.get(r.target ?? '')?.target === a.id)?.payload.until ?? a.payload.until));
      const ban = [...acts.values()].filter((a) => a.kind === 'ban' && a.payload.character === character && endOf(a) > now()).sort((a, b) => b.at - a.at)[0];
      if (!ban) return null;
      const inf = acts.get(String(ban.payload.infraction_act));
      const ruled = [...acts.values()].find((r) => r.kind === 'appeal_ruling' && typeof r.payload.until === 'string' && acts.get(r.target ?? '')?.target === ban.id);
      return { ban: ban.id, character, until: String(ruled?.payload.until ?? ban.payload.until), days: Number(ban.payload.days), rule: inf ? ruleOf(inf) : null, appealed: [...acts.values()].some((a) => a.kind === 'appeal' && a.target === ban.id && !refundedAppeals.has(a.id)) };
    },
    threads(board, page) {
      const all = [...threads.values()].filter((t) => t.board === board && listed(t)).map(summary)
        .sort((x, y) => Date.parse(y.lastAt) - Date.parse(x.lastAt) || y.id.localeCompare(x.id));
      return { threads: all.slice(page.offset, page.offset + page.limit), total: all.length };
    },
    thread: (id) => (threads.has(id) && id !== updatesThreadId ? summary(threads.get(id)!) : null),
    acts: (thread, from, to) => placed(thread).filter((a) => a.seq! >= from && a.seq! <= to).map(publicAct),
    act: (id) => (acts.has(id) ? publicAct(acts.get(id)!) : null),
    openingActs: (threads) => [...acts.values()].filter((a) => a.seq === 1 && threads.includes(a.thread)).map(publicAct),
    actsById: (ids) => [...new Set(ids)].filter((id) => acts.has(id)).map((id) => publicAct(acts.get(id)!)),
    actsCutting: (plays) => [...acts.values()].filter((a) => a.kind === 'card' && a.payload.caught === undefined && plays.includes(String((a.payload.cut as { play?: unknown } | undefined)?.play))).map(publicAct),
    history(id) {
      const original = acts.get(id);
      if (!original || original.kind !== 'post') return [];
      const versions = edits(original).map((e): Act => ({
        id: e.id, character: shownAuthor(e), kind: 'edit', thread: e.thread, targetActId: id, seq: null, createdAt: iso(e.at), payload: publicPayload(e.payload, hiddenVersions.has(e.id), e.id),
        currentPayload: publicPayload(e.payload, hiddenVersions.has(e.id), e.id), editedAt: null, shownEditedAt: null, hidden: hiddenVersions.has(e.id),
        ...(concealingActs.has(e.id) && !hiddenVersions.has(e.id) ? { concealing: true, payloadConcealing: true } : {}),
        ...(hiddenVersions.has(e.id) ? { payloadHidden: true } : {}),
      }));
      return [{ ...publicAct(original), currentPayload: publicPayload(original.payload, hiddenVersions.has(id), id), editedAt: null, shownEditedAt: null, hidden: hiddenVersions.has(id) }, ...versions];
    },
    spunFrom: (act, limit = SPUN_FROM_MAX) => [...threads.values()].filter((t) => t.origin === act).sort((a, b) => a.at - b.at).slice(0, limit).map(summary),
    spunFromMany(ids, limit) {
      const wanted = new Set(ids);
      return [...threads.values()].filter((t) => t.origin !== null && wanted.has(t.origin)).sort((a, b) => a.at - b.at).slice(0, limit).map(summary);
    },
    postPlays: (posts) => postPlaysOf(posts, now()),
    kindPlays: (post, card, before, size) => kindPage(post, card, before, size),
    cardEnds(targets) {
      const wanted = new Set(targets);
      return [...acts.values()].filter((a) => (a.kind === 'card_end' || a.kind === 'open_gift') && a.target !== null && wanted.has(a.target)).sort((a, b) => a.at - b.at || a.order - b.order).map(publicAct);
    },
    tails: (posts) => tails(posts),
    effectStates(plays) {
      const out: Record<Id, EffectState> = {};
      for (const play of plays) {
        const saved = effects.get(play);
        if (saved) out[play] = { state: saved.state, savedAt: iso(saved.at) };
      }
      return out;
    },
    log: (before) => core.logPage(before ?? null).log,
    playMoment,
    rewindView: (id: Id) => rewindView(id),
    rewindPoints,
    spinMoment,
    myReleases: (plays) => plays.filter((play) => me() !== null && releases.has(`${me()!.id} ${play}`)),
    releaseEffect,
    saveEffect,
    draw: (play, character, input) => writeSurface('draw', play, character, input),
    wash: (play, character, input) => writeSurface('wash', play, character, input),
    surfaceActs,
    buyCard,
    buyPack,
    postOffer, takeOffer, withdrawOffer, closeOfferAsAdmin: lossy(closeOfferAsAdmin),
    tradingPage, tradesRecent,
    sealedPacks: () => { sweepOffers(); const account = me(); return account ? packLedger.filter((e) => sealed.get(e.event.pack)?.account === account.id).sort((a, b) => b.order - a.order).map((e): SealedPack => (e.account === account.id ? { pack: e.event.pack, kind: e.event.kind, at: e.event.at } : { pack: e.event.pack, kind: e.event.kind, at: iso(monthStart(e.ms)), traded: true })) : []; },
    openPack,
    machine: () => machine(),
    adminMachine() {
      if (!me()?.admin) throw new Error('only an admin reads the machine');
      /* The admin's own availability and price: a seeded move is already applied to the slot's (see `seed.slot`), so a Pull reads on sale again here and `was` is the price. */
      return [...slotRecs].sort((x, y) => x.position - y.position).map((r): AdminSlot => ({
        id: r.id, position: r.position, item: r.item, rarity: rarityOf(r.item), availability: adminAvailability(r),
        price: adminPrice(r), move: r.move ? { kind: r.move.kind, act: r.move.act, ends: r.move.ends, percent: r.move.percent, hours: r.move.hours } : null,
        ...slotRetirement(r.item),
      }));
    },
    adminStaffPins() {
      if (!me()?.admin) throw new Error('only an admin reads the staff pins');
      return [...staffPins].sort((x, y) => x.at - y.at).map((p): StaffPin => ({ thread: p.thread, title: core.thread(p.thread)?.title ?? '', pinnedAt: iso(p.at) }));
    },
    unpinStaffThread(thread) {
      if (!me()?.admin) return refuse('only an admin unpins a staff thread');
      const at = staffPins.findIndex((p) => p.thread === thread);
      if (at < 0) return refuse('That thread has no live pin.');
      staffPins.splice(at, 1);
      return ok({ thread });
    },
    setSlot(slot, availability, price) {
      if (!me()?.admin) return refuse('only an admin changes the machine');
      const words = slotWords(availability, price);
      if (words) return refuse(words.error);
      const rec = slotRecs.find((r) => r.id === slot);
      if (!rec) return refuse('the machine has no such slot');
      const left = applySlot(rec, availability, price);
      return ok({ slot, ended: left ? endUnfloored() : 0 });
    },
    saveMachine(changes) {
      if (!me()?.admin) return refuse('only an admin changes the machine');
      if (!Array.isArray(changes)) return refuse('the machine is saved as a list of its slots');
      /* All of it or none: every word is checked before anything is written. */
      const seen = new Set<string>();
      for (const c of changes) {
        const words = slotWords(c.availability, c.price);
        if (words) return refuse(words.error, `${c.slot}/${words.field}`);
        if (!slotRecs.some((r) => r.id === c.slot)) return refuse('the machine has no such slot');
        if (seen.has(c.slot)) return refuse('a slot is named once');
        seen.add(c.slot);
      }
      if (seen.size !== slotRecs.length) return refuse('the machine has changed since this page was read: reload the page');
      const places = slotRecs.map((r) => r.position).sort((x, y) => x - y);
      let left = false;
      changes.forEach((c, i) => {
        const rec = slotRecs.find((r) => r.id === c.slot)!;
        rec.position = places[i]!;
        if (applySlot(rec, c.availability, c.price)) left = true;
      });
      return ok({ ended: left ? endUnfloored() : 0 });
    },
    moveSlot(slot, direction) {
      if (!me()?.admin) return refuse('only an admin moves a slot');
      if (direction !== 'up' && direction !== 'down') return refuse('a slot moves up or down');
      const grid = [...slotRecs].sort((x, y) => x.position - y.position);
      const at = grid.findIndex((r) => r.id === slot);
      if (at < 0) return refuse('the machine has no such slot');
      const other = grid[direction === 'up' ? at - 1 : at + 1];
      if (!other) return ok({ slot, moved: false });
      [grid[at]!.position, other.position] = [other.position, grid[at]!.position];
      return ok({ slot, moved: true });
    },
    openGift,
    settle,
    onPress(listener) {
      pressListeners.add(listener);
      return () => { pressListeners.delete(listener); };
    },
    playCard,
    donate,
    driveGifts: (drives) => drives.slice(0, 100).map((id): DriveGifts => {
      const all = giftsOf(id);
      return { id, total: all.reduce((n, a) => n + Number(a.payload.amount), 0), count: all.length, gifts: all.slice(0, GIFTS_SHOWN).map(giftOf) };
    }),
    driveGiftsPage: (drive, before) => {
      const at = Date.parse(before.at);
      const after = giftsOf(drive).filter((a) => a.at < at || (a.at === at && a.id < before.id));
      return { gifts: after.slice(0, GIFTS_SHOWN).map(giftOf), more: after.length > GIFTS_SHOWN };
    },
    setCard,
    takeBack,
    giveUp, reclaim, writeLetter, poundPage,
    useCard,
    myFaceDown: (sets) => {
      const account = me()?.id;
      return Object.fromEntries(sets.filter((s) => faceDown.get(s)?.account === account).map((s) => [s, faceDown.get(s)!.card]));
    },
    pinnedThreads: (board) => [...reachPlays]
      .filter(([play, r]) => r.reach === 'thread' && r.endsAt > now() && !reversedPlays.has(play) && threads.get(r.target)?.board === board && instance.cards.find((c) => c.key === acts.get(play)!.payload.card)?.pins === true)
      .map(([play, r]) => ({ thread: summary(threads.get(r.target)!), play, endsAt: iso(r.endsAt), act: publicAct(acts.get(play)!) }))
      .sort((a, b) => acts.get(b.play)!.at - acts.get(a.play)!.at || acts.get(b.play)!.order - acts.get(a.play)!.order),
    effectsAbove: (chars, thread, board) => {
      /* Beside reversedPlays, not over(): a reach play is never untaken, so the ended, the spent and the cut are asked, as in reachEffects. */
      const wanted = new Set(chars);
      return [...reachPlays].filter(([play, r]) => r.endsAt > now() && !reversedPlays.has(play) && !spentPierces.has(play) && cutBy(play) === undefined)
        /* One row for each character or place asked for that the play is on; a duel is on both its characters. */
        .flatMap(([play, r]) => (r.reach === 'character' ? sidesOf(play, r.target).filter((c) => wanted.has(c)) : r.target === (r.reach === 'thread' ? thread : board) ? [r.target] : [])
          .map((target) => ({ play, reach: r.reach, target, endsAt: iso(r.endsAt), act: publicAct(acts.get(play)!) })))
        .sort((a, b) => acts.get(a.play)!.at - acts.get(b.play)!.at || acts.get(a.play)!.order - acts.get(b.play)!.order || a.target.localeCompare(b.target));
    },
    characters: (ids) => ids.map(charOf).filter((c): c is CharRec => c !== undefined && c.debutedAt !== null).map(publicCharacter),
    characterCounts(id) {
      const c = charOf(id);
      const counts = { posts: 0, threads: 0, spins: 0, cards: 0 };
      if (!c || c.debutedAt === null) return counts;
      for (const a of acts.values()) {
        if (shownAuthor(a) !== id) continue;
        if (a.kind === 'post') { counts.posts++; if (a.seq === 1) counts.threads++; }
        else if (a.kind === 'spin') counts.spins++;
        else if (a.kind === 'card') counts.cards++;
      }
      return counts satisfies CharacterCounts;
    },
    characterStats(ids) {
      const out: Record<Id, { posts: number }> = Object.fromEntries(ids.map((id) => [id, { posts: 0 }]));
      for (const a of acts.values()) {
        const shown = a.kind === 'post' ? shownAuthor(a, false) : null;
        if (shown === null || charOf(shown)?.debutedAt == null) continue;
        const counted = out[shown];
        if (counted) counted.posts++;
      }
      return out;
    },
    characterActs(id, kinds, page) {
      const c = charOf(id);
      const all = c && c.debutedAt !== null
        ? [...acts.values()].filter((a) => shownAuthor(a) === id && kinds.includes(a.kind)).sort((x, y) => y.at - x.at || y.order - x.order)
        : [];
      return all.slice(page.offset, page.offset + page.limit).map(publicAct);
    },
    finishedSeasons: () => [...results.entries()].sort(([x], [y]) => y - x).slice(0, 200).map(([number, r]): SeasonFinished => {
      const season = seasons.find((s) => s.number === number);
      return { number, startsAt: season?.startsAt ?? iso(r.at), endsAt: season?.endsAt ?? iso(r.at), resultsAt: iso(r.at), characters: r.rows.length };
    }),
    resultsPage: (season, page) => resultOrder(results.get(season)?.rows ?? []).slice((Math.min(Math.max(Math.floor(page) || 1, 1), 10_000) - 1) * 50).slice(0, 50).map((x): SeasonResultRow => ({ ...x, face: faceOf(x.character) })),
    resultPlace(season, character) {
      const index = resultOrder(results.get(season)?.rows ?? []).findIndex((r) => r.character === character);
      return index < 0 ? null : index;
    },
    /* A blind post's totals are its author's player's and its caster's alone (reaction_tallies' policy, 0357). */
    tallies: (ids) => Object.fromEntries(ids.map((id) => [id, totalsWithheld(id, me()?.id) ? {} : tallyOf(id)])),
    viewCounts: (ids) => Object.fromEntries(ids.map((id) => [id, views.get(id) ?? 0])),
    /* The open season, else the one that started last: standings_season()'s rule, never the highest number. */
    season: () => seasons.find((s) => s.endsAt === null) ?? [...seasons].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))[0] ?? null,
    standingAmounts: (ids) => Object.fromEntries(ids.map((id) => [id, standingOf.get(id) ?? 0])),
    standingPlace(id) {
      const s = ranking().find((x) => x.character === id);
      return s ? { standing: s.standing, place: s.place, of: [...characters.values()].filter((c) => c.debutedAt !== null).length } : null;
    },
    standingsPage: (offset, limit) => ranking().slice(Math.max(0, Math.floor(offset)), Math.max(0, Math.floor(offset)) + Math.max(0, Math.min(Math.floor(limit), 1000))),
    standingsCount: () => [...characters.values()].filter((c) => c.debutedAt !== null).length,
    lastSettledAt: () => (lastSettled === null ? null : iso(lastSettled)),
    entrances: (ids) => entrancesOf(ids),
    classReveals: (ids) => [...acts.values()].filter((a) => a.character !== null && ids.includes(a.character) && (a.kind === 'unmask' || (a.kind === 'announce' && typeof a.payload.class === 'string')) && revealedAt(a) !== null)
      .sort((a, b) => revealedAt(a)! - revealedAt(b)! || a.order - b.order)
      .map((a): ClassReveal => ({
        act: a.id, character: a.character!, class: String(a.payload.class), at: iso(revealedAt(a)!), via: (a.kind === 'announce' ? a.payload.what : a.payload.via) as ClassReveal['via'], thread: a.thread,
      })),
    placements: (ids) => placementsOf(ids),
    turnsAnnounced(ids) {
      /* The old tallies' Turns beside the announce Acts that are Turns (0100), in the order they were written. */
      const out: { at: number; order: number; turn: TurnAnnounced }[] = [];
      for (const a of acts.values()) {
        if (a.kind === 'announce' && a.payload.what === 'turn' && a.character !== null && ids.includes(a.character) && revealedAt(a) !== null) {
          out.push({ at: revealedAt(a)!, order: a.order, turn: { act: a.id, character: a.character, at: iso(revealedAt(a)!), was: typeof a.payload.was === 'string' ? a.payload.was : null } });
        }
        if (a.kind !== 'tally') continue;
        const turns = Array.isArray(a.payload.turns) ? (a.payload.turns as readonly Record<string, unknown>[]) : [];
        for (const t of turns) {
          if (typeof t.character === 'string' && ids.includes(t.character)) {
            out.push({ at: a.at, order: a.order, turn: { act: a.id, character: t.character, at: iso(a.at), was: typeof t.was === 'string' ? t.was : null } });
          }
        }
      }
      return out.sort((x, y) => x.at - y.at || x.order - y.order).map((x) => x.turn);
    },
    nextSettlementAt: () => takesEffectAt(),

    myApplication() {
      const account = me();
      const row = account && [...applications.values()].find((r) => r.account === account.id && now() < r.expiresAt);
      return row ? { name: row.name, class: row.class, pronouns: { ...row.pronouns } } : null;
    },

    myCharacters() {
      const account = me();
      if (!account) return [];
      return [...characters.values()].filter((c) => c.owner === account.id).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).map((c): MyCharacter => {
        const opens = turnOpens(c);
        const shown = classShownAt(c);
        const locked = lockoutsOf(c.id);
        return {
          id: c.id, name: c.name, pronouns: c.pronouns, class: classNow(c).cls, classSince: iso(classNow(c).at), classShownAt: shown === null ? null : iso(shown), classDueAt: classNow(c).dueAt === undefined ? null : iso(classNow(c).dueAt!),
          turnOpensAt: opens === null ? null : iso(opens),
          debutedAt: c.debutedAt === null ? null : iso(c.debutedAt), retiredAt: c.retiredAt === null ? null : iso(c.retiredAt),
          pendingTurn: c.pending ? { class: c.pending.class, loudness: c.pending.loudness, showFrom: c.pending.showFrom, showTo: c.pending.showTo, takesEffectAt: takesEffectAt(), announced: c.pending.announced } : null,
          presenceHidden: c.presenceHidden,
          ...((stay, file) => (stay === undefined ? {} : { inPoundSince: iso(stay.at), ...(file === undefined ? {} : { fileClosesAt: iso(file.closesAt), ...(file.reclaim === null ? {} : { reclaimWaits: true as const }) }) }))(openStay(c.id), openFile(openStay(c.id))),
          ...((back, up) => ({ ...(back === null || now() >= back ? {} : { takeBackOpensAt: iso(back) }), ...(up === null || now() >= up ? {} : { giveUpOpensAt: iso(up) }) }))(takeBackAt(openStay(c.id)), giveUpAt(c.id)),
          ...(bannedUntilOf(c.id) !== null ? { bannedUntil: iso(bannedUntilOf(c.id)!) } : {}),
          ...(barsOf(c.id).length > 0 ? { bars: barsOf(c.id) } : {}),
          ...(locked.length > 0 ? { lockouts: locked.map((l) => ({ thread: l.thread, until: iso(l.until) })) } : {}),
        };
      });
    },
    wallet: (): Wallet => ({ balance: me()?.wallet ?? 0, cap: settings.walletCap }),
    myReactions(ids) {
      const account = me();
      return account ? reactions.filter((r) => r.account === account.id && ids.includes(r.act)).map((r): MyReaction => ({ act: r.act, kind: r.kind, character: r.character })) : [];
    },
    myCards: () => { sweepOffers(); const account = me(); return account ? [...new Set([...Object.keys(account.cards), ...endedBacks(account.id).map((f) => f.card)])].map((card): HeldCard => ({ card, held: heldOf(account, card) })).filter((c) => c.held > 0) : []; },
    reading(ids) {
      const account = me();
      const out: Record<Id, number> = {};
      if (account) for (const id of ids) if (account.reading.has(id)) out[id] = account.reading.get(id)!;
      return out;
    },
    markRead(thread, seq, through) {
      // A refusal is dropped, as the adapter drops the server's.
      const account = me();
      const t = threads.get(thread);
      if (!account || !t) return false;
      if (through !== null && isRefusal(acting(through))) return false;
      const clamped = Math.max(0, Math.min(seq, t.nextSeq - 1));
      account.reading.set(thread, Math.max(account.reading.get(thread) ?? 0, clamped));
      return true;
    },
    here(where, through): Presence {
      // here() (0041): a refusal rejects, as the adapter throws the server's.
      if (!me()) throw new Error('sign in with an account first');
      let place: Id | null = null;
      let board: Id | null = null;
      if (where.kind === 'thread') {
        const t = threads.get(where.thread);
        if (!t) throw new Error('there is no such thread');
        place = t.id;
        board = t.board;
      } else if (where.kind === 'board') {
        if (!boards.some((b) => b.id === where.board)) throw new Error('there is no such board');
        place = where.board;
        board = where.board;
      }
      const win = span(settings.presenceWindow);
      const at = now();
      if (through !== null) {
        const c = presenceMask(through);
        if (isRefusal(c)) throw new Error(c.error);
        // This mask's row and no other: a swap leaves the old mask to age out by itself.
        if (c.retiredAt === null && !c.presenceHidden && !inPound(c.id)) {
          const was = presence.get(c.id);
          const fresh = !was || was.seenAt < at - win;
          const moved = fresh || was.kind !== where.kind || was.place !== place;
          presence.set(c.id, { kind: where.kind, place, board, placeSince: moved ? at : was.placeSince, onlineSince: fresh ? at : was.onlineSince, seenAt: at });
        }
      }
      return presenceAt(where);
    },
    presenceBox: (place) => presenceAt(place),

    /* The screens' documents, each composed of the fake's own methods the document's types name, so a screen sees the same answers either way. */
    boot(): Boot {
      if (session.email === null) throw new Error('sign in first');
      /* Refused with the bar's hint (refuse_if_barred), on which the adapter reads the session again and tells it. */
      if (barNow(session.account)) { setSession(session); throw new ReadFailure('server'); }
      const mine = core.myCharacters();
      return {
        settings: core.settings(), account: session.account, preferences: core.preferences(), characters: mine, faces: core.characters(mine.map((c) => c.id)),
        wallet: core.wallet(), cards: core.myCards(), boards: core.boards(), unread: me() ? core.alertsUnread() : 0, admin: me()?.admin ?? false,
        nextSettlementAt: core.nextSettlementAt(), lastSettledAt: core.lastSettledAt(), newestSettlement: core.log().settlements[0]?.endsAt ?? null,
        /* With no next settlement seeded the end is left out, as not said, and not null: null would have every log read boot again. */
        auraMultiplier, ...(auraMultiplier === null || core.nextSettlementAt() === null ? {} : { auraMultiplierUntil: core.nextSettlementAt() }),
      };
    },
    indexPage(): IndexPage {
      const boards = core.boards();
      const people = [...new Set(boards.flatMap((b) => (b.lastCharacter === null ? [] : [b.lastCharacter])))];
      return { boards, characters: core.characters(people), presence: presenceAt({ kind: 'index' }), unread: core.alertsUnread() };
    },
    searchPosts: (q, after) => searchPage(q, after, false, (row, _n, words) => searchHit(row, words)),
    searchThreads: (q, after) => searchPage(q, after, true, (row, n, words): ThreadHit => ({ ...searchHit(row, words), matches: Math.min(n, SEARCH_MATCHES_CAP), matchesMore: n > SEARCH_MATCHES_CAP })),
    suggest(prefix, o) {
      const kinds = o?.kinds ?? ['threads', 'characters', 'boards'];
      const most = o?.most ?? 5;
      /* The SQL's refusals, in its order (search_suggest); the prefix is measured trimmed. */
      if (kinds.length === 0 || !kinds.every((k) => k === 'threads' || k === 'characters' || k === 'boards')) throw new Error('kinds are threads, characters and boards');
      if (!Number.isInteger(most) || most < 1 || most > 10) throw new Error('a list holds 1 to 10 suggestions');
      const length = [...prefix.trim()].length;
      if (length > 100) throw new Error('a prefix is at most 100 characters');
      if (length === 1) throw new Error('a prefix is at least 2 characters');
      /* An empty prefix lists the newest threads, and only where threads alone are asked (the Reveal field's empty state). */
      if (length === 0 && !(kinds.length === 1 && kinds[0] === 'threads')) throw new Error('only the threads list takes an empty prefix');
      const empty = length === 0;
      const p = foldText(prefix.trim());
      const score = (text: string): number => (empty ? 1 : suggestMatch(text, p));
      const systemBoard = (id: Id): boolean => boards.find((b) => b.id === id)?.isSystem === true;
      const best = <T,>(items: readonly { readonly item: T; readonly text: string; readonly at: number }[]): T[] =>
        items.map((x) => ({ ...x, s: score(x.text) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s || y.at - x.at).slice(0, most).map((x) => x.item);
      return {
        threads: kinds.includes('threads')
          ? best([...threads.values()].filter((t) => t.id !== updatesThreadId && (o?.board == null || t.board === o.board) && !(o?.excludeSystem && systemBoard(t.board)))
            .map((t) => ({ item: { id: t.id, title: t.title, board: t.board, boardName: boards.find((b) => b.id === t.board)!.name }, text: t.title, at: t.at })))
          : [],
        characters: kinds.includes('characters') && !empty
          ? best([...characters.values()].filter((c) => c.debutedAt !== null && !inPound(c.id)).map((c) => ({ item: { id: c.id, name: c.name }, text: c.name, at: c.debutedAt! })))
          : [],
        boards: kinds.includes('boards') && !empty
          ? best(boards.filter((b) => !(o?.excludeSystem && b.isSystem)).map((b) => ({ item: { id: b.id, slug: b.slug, name: b.name }, text: b.name, at: 0 })))
          : [],
      };
    },
    boardPage(slug, page, effectCards): BoardPage | null {
      const board = core.board(slug);
      if (!board) return null;
      /* A closed board lists no thread and no stub, and says where its threads went (board_page, 0326). */
      const gone = closedBoards.get(board.id);
      if (gone) {
        const ref = (id: Id | null): BoardRef | null => { const b = boards.find((x) => x.id === id); return b ? { id: b.id, slug: b.slug, name: boardNow(b).name } : null; };
        return {
          board, closed: { mergedInto: ref(gone.mergedInto), fallback: ref(gone.fallback), goesTo: ref(openEnd(board.id)) }, stubs: [], total: 0, page: 1, threads: [], pins: [], stickies: [], banner: [], states: {}, releases: [], tallies: {}, mine: [],
          reading: {}, views: {}, characters: [], presence: presenceAt({ kind: 'board', board: board.id }), unread: core.alertsUnread(),
        };
      }
      const THREADS = 20; // THREADS_PER_PAGE (engine/ui/board/Board.tsx), which the SQL's board_page also holds.
      const want = Math.max(1, page);
      let listed = core.threads(board.id, { offset: (want - 1) * THREADS, limit: THREADS });
      const shown = Math.min(want, Math.max(1, Math.ceil(listed.total / THREADS)));
      if (shown !== want) listed = core.threads(board.id, { offset: (shown - 1) * THREADS, limit: THREADS });
      const pins = shown === 1 ? core.pinnedThreads(board.id) : [];
      const banner = core.effectsAbove([], null, board.id);
      const marked = [...banner.map((p) => p.act), ...pins.map((p) => p.act)];
      const wanted = marked.filter((a) => typeof a.payload.card === 'string' && effectCards.includes(a.payload.card)).map((a) => a.id);
      const stickies = shown !== 1 || !board.isSystem ? [] : [...staffPins].sort((x, y) => x.at - y.at).flatMap((p) => { const t = core.thread(p.thread); return t && t.board === board.id ? [t] : []; });
      const threads = [...stickies, ...pins.map((p) => p.thread), ...listed.threads];
      const ids = [...new Set(threads.map((t) => t.id))];
      const people = [...new Set([...threads.flatMap((t) => [t.firstCharacter, t.lastCharacter]), ...marked.map((a) => a.character)].filter((c): c is Id => c !== null))];
      /* The threads moved away within movedStubDays, newest move first, each once (the latest move of it away from here) and only if it is not back: the stub says where it is now. */
      const since = now() - settings.movedStubDays * 86_400_000;
      const stubs = shown !== 1 ? [] : [...departures].filter((d) => d.origin === board.id && d.at >= since).sort((x, y) => y.at - x.at)
        .filter((d, i, all) => all.findIndex((e) => e.thread === d.thread) === i && core.thread(d.thread)!.board !== board.id)
        .map(stubOf);
      return {
        board, closed: null, stubs, total: listed.total, page: shown, threads: listed.threads, pins, stickies, banner, states: core.effectStates(wanted), releases: core.myReleases(wanted),
        tallies: core.tallies(marked.map((a) => a.id)), mine: core.myReactions(marked.map((a) => a.id)), reading: core.reading(ids), views: core.viewCounts(ids),
        characters: core.characters(people), presence: presenceAt({ kind: 'board', board: board.id }), unread: core.alertsUnread(),
      };
    },
    threadPage(thread, at, askedPerPage, effectCards): ThreadPage | null {
      const summary = core.thread(thread);
      if (!summary) return null;
      /* No per_page is the instance's own setting, as the server reads it. */
      const perPage = askedPerPage ?? settings.postsPerPage;
      if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) throw new Error('a page holds 1 to 100 Acts');
      const last = Math.max(1, Math.ceil(summary.lastSeq / perPage));
      const want = at.seq != null ? Math.max(1, Math.ceil(at.seq / perPage)) : at.page ?? 1;
      const page = Math.min(last, Math.max(1, want));
      const range = core.acts(thread, (page - 1) * perPage + 1, page * perPage);
      /* A reply a play in force draws under its parent is left out of its own number's page (page_acts), and the number is named in `cut`. */
      const drawn = range.map((a) => [a, drawnBy(a.id)] as const);
      const cut = drawn.flatMap(([a, u]) => (u === undefined ? [] : [{ seq: a.seq!, parentSeq: acts.get(u.parent)!.seq! }]));
      const shownActs = drawn.filter(([, u]) => u === undefined).map(([a]) => a);
      /* The replies drawn under the page's posts, one level deep and one for each post, so a nested reply's marks, plays and author arrive with the page. */
      const onPage = new Set(shownActs.map((a) => a.id));
      const under = [...underPlays].filter(([play, u]) => onPage.has(u.parent) && !over(play))
        .sort(([a], [b]) => acts.get(a)!.at - acts.get(b)!.at || acts.get(a)!.order - acts.get(b)!.order)
        .map(([play, u]) => ({ parent: u.parent, play, act: publicAct(acts.get(u.reply)!) }));
      const posts = [...shownActs.filter((a) => isPost(a.kind)), ...under.map((u) => u.act)];
      const read = postPlaysOf(posts.map((a) => a.id), now());
      const plays = read.plays;
      const above = core.effectsAbove([...new Set(posts.flatMap((a) => (a.character === null ? [] : [a.character])))], thread, summary.board);
      /* The plays at thread reach that wore off by time (not an admin's end) and keep their level on a post written while they were up: the page's posts' dates, nested replies' too, oldest play first, at most 100. */
      /* Plays at character reach too (docs/plans/2026-11-12-glitter-keeps-plan.md, Task 2): each held to the posts its own character wrote, never another author's in the same window. */
      const kept: PlayAbove[] = [...reachPlays]
        .filter(([play, r]) => (r.reach === 'thread' ? r.target === thread : r.reach === 'character') && r.endsAt <= now() && !over(play) && instance.cards.find((c) => c.key === acts.get(play)!.payload.card)?.keeps === true
          && posts.some((p) => (r.reach === 'thread' || p.character === r.target) && fallsOn({ at: iso(acts.get(play)!.at), ends: iso(r.endsAt) }, { at: p.createdAt }, true, new Date(now()))))
        .sort(([a], [b]) => acts.get(a)!.at - acts.get(b)!.at || acts.get(a)!.order - acts.get(b)!.order).slice(0, 100)
        .map(([play, r]) => ({ play, reach: r.reach, target: r.target, endsAt: iso(r.endsAt), act: publicAct(acts.get(play)!) }));
      const played = [...plays, ...above.map((p) => p.act), ...kept.map((p) => p.act)];
      /* The board cards written in this thread (they sit on no post; thread_page, 0438): from the page's first Act up to the next page's first (the first page from the start, the last to the end), oldest first, at most 100. */
      const atSeq = (seq: number): number | undefined => [...acts.values()].find((a) => a.thread === thread && a.seq === seq)?.at;
      const from = page === 1 ? -Infinity : atSeq((page - 1) * perPage + 1) ?? -Infinity;
      const until = atSeq(page * perPage + 1) ?? Infinity;
      const boardCards = [...acts.values()].filter((a) => a.thread === thread && a.kind === 'card' && a.payload.reach === 'board' && !('caught' in a.payload) && a.at >= from && a.at < until)
        .sort((x, y) => x.at - y.at || x.order - y.order).slice(0, 100).map((a) => publicAct(a));
      /* The origin of a spun thread rides the page that holds the thread's first Act (thread_page, 0372): what the box read in pieces, its Act and its first 20 plays with their ends, whether there are more, the
         moment as the box chooses it (the spin's where a play on a character was pressed at a post, else the play's), the post a play is on, and the characters it names. */
      const origin = ((): PageOrigin | null => {
        const id = summary.originActId;
        if (id === null || summary.firstAct === null || !shownActs.some((a) => a.id === summary.firstAct)) return null;
        const act = core.act(id);
        const read = postPlaysOf([id], now());
        const shown = read.plays.filter((a) => a.kind !== 'card_end' && a.kind !== 'open_gift');
        const place = summary.origin;
        const play = place?.kind === 'play' ? place : null;
        const pressed = play !== null && play.on?.kind === 'character' && play.at !== null;
        const moment = play === null || (play.on?.kind !== 'post' && play.on?.kind !== 'character') ? null : pressed ? core.spinMoment(summary.firstAct) : core.playMoment(id);
        const spot = play === null ? null : play.at ?? (play.on?.kind === 'post' ? play.on : play[PLAY_FROM]);
        const passed = act !== null && isPost(act.kind) ? seenOn([id]) : [];
        const named = [...passed.map((s) => s.by), act?.character ?? null, ...shown.map((a) => a.character), ...(act !== null && (act.kind === 'card' || act.kind === 'set' || act.kind === 'spring') && act.payload.reach === 'character' ? [String(act.payload.character)] : [])];
        return {
          act, plays: read.plays, counts: read.counts, moment,
          at: spot === null ? null : { thread: spot.thread, seq: spot.seq }, cast: core.characters([...new Set(named.filter((c): c is Id => c !== null))].sort()),
          polls: [], voters: [], votersMore: [], myBallots: [], seen: passed,
        };
      })();
      /* A spun poll or ballot: the box draws the poll its post has, with the voters it lists (their faces join the origin's cast). */
      const originPoll = ((): PageOrigin | null => {
        const from = origin?.act ?? null;
        const post = from === null ? undefined : from.kind === 'poll' ? from.targetActId : from.kind === 'ballot' ? acts.get(from.targetActId!)?.target : undefined;
        if (origin === null || post == null) return origin;
        const parts = pollParts([post]);
        const spot = acts.get(post);
        return { ...origin, at: spot === undefined ? origin.at : { thread: spot.thread, seq: spot.seq! }, cast: [...origin.cast, ...core.characters(parts.cast.filter((c) => !origin.cast.some((k) => k.id === c)))].sort((x, y) => (x.id < y.id ? -1 : 1)), polls: parts.polls, voters: parts.voters, votersMore: parts.votersMore, myBallots: parts.myBallots };
      })();
      const originPlays = origin === null ? [] : origin.plays.filter((a) => a.kind !== 'card_end' && a.kind !== 'open_gift');
      const wanted = [...played, ...originPlays].filter((a) => typeof a.payload.card === 'string' && effectCards.includes(a.payload.card)).map((a) => a.id);
      const ids = [...shownActs, ...under.map((u) => u.act), ...played, ...boardCards, ...(origin?.act ? [origin.act] : []), ...originPlays].map((a) => a.id);
      const pagePolls = pollParts(posts.map((a) => a.id));
      /* The moves the page's Acts are, and the ones its ends and keeps point at (movesNowOf drops what repeats). */
      const moveIds = shownActs.flatMap((a) => (a.kind === 'move' ? [a.id] : (a.kind === 'move_end' || a.kind === 'move_keep') && a.targetActId !== null ? [a.targetActId] : []));
      const visits = visitsOn(shownActs.filter((a) => a.kind === 'post' || a.kind === 'spin').concat(under.map((u) => u.act)).map((a) => a.id));
      const passed = seenOn(posts.map((a) => a.id));
      /* A visit's Mod is named on the page (`who` in thread_page, 0108), though it has no post there, and so is a persona that passed over a post (0840). */
      const who = [...new Set([...shownActs, ...under.map((u) => u.act), ...played, ...boardCards].flatMap((a) => (a.character === null ? [] : [a.character])).concat(visits.map((v) => v.mod), passed.map((s) => s.by)))].sort();
      const [chars, stats, standings, reveals, turns] = [core.characters(who), core.characterStats(who), core.standingAmounts(who), core.classReveals(who), core.turnsAnnounced(who)];
      const entered = new Map(entrancesOf(who).map((e) => [e.character, e]));
      return {
        thread: summary, page, acts: shownActs, boardCards,
        people: chars.map((character): ThreadPerson => ({
          character: ((until) => (until === null ? character : { ...character, lockedUntil: iso(until) }))(lockedOutUntil(character.id, thread)), posts: stats[character.id]?.posts ?? 0, standing: standings[character.id] ?? 0,
          reveals: reveals.filter((r) => r.character === character.id), turns: turns.filter((t) => t.character === character.id), placements: placementsOf([character.id]),
          entrance: entered.get(character.id)?.entrance ?? null, entered: entered.get(character.id)?.entered ?? false,
          returns: entered.get(character.id)?.returns ?? [], returning: entered.get(character.id)?.returning ?? false,
        })),
        moves: movesNowOf(moveIds),
        plays, counts: read.counts, surfaces: surfacesOn(plays), above, under, cut, kept, faces: core.myFaceDown(played.filter((a) => a.kind === 'set').map((a) => a.id)), veiled: myVeiled(posts.map((a) => a.id)),
        states: core.effectStates(wanted), releases: core.myReleases(wanted), spent: plays.filter((a) => spentPlays().has(a.id)).map((a) => a.id),
        visits, seen: passed,
        tallies: core.tallies(ids), mine: core.myReactions(ids), spun: core.spunFromMany([...ids, ...pagePolls.polls.map((x) => x.act.id)], SPUN_FROM_MAX), reading: core.reading([thread]),
        board: core.board(summary.board), following: core.following(thread), presence: presenceAt({ kind: 'thread', thread }), unread: core.alertsUnread(), origin: originPoll, rewinds: rewindsOf([...posts.map((a) => a.id), ...(originPoll?.act && isPost(originPoll.act.kind) ? [originPoll.act.id] : [])]),
        polls: pagePolls.polls, voters: pagePolls.voters, votersMore: pagePolls.votersMore, voterCast: core.characters(pagePolls.cast), myBallots: pagePolls.myBallots,
      };
    },
    profilePage(id): ProfilePage | null {
      const character = core.characters([id])[0];
      if (!character) return null;
      const reveals = core.classReveals([id]);
      const turns = core.turnsAnnounced([id]);
      const acts = core.characterActs(id, ['post', 'spin', 'card'], { offset: 0, limit: PROFILE_ROWS });
      return {
        character, counts: core.characterCounts(id), standing: core.standingPlace(id), settledAt: core.lastSettledAt(), season: core.season(), reveals, turns, placements: placementsOf([id]), acts,
        targets: core.actsById([...acts.flatMap((a) => (a.kind === 'card' && a.targetActId !== null ? [a.targetActId] : [])), ...turns.map((t) => t.act)]),
        seasons: seasonsOf(id), titles: titlesOf(acts), unread: core.alertsUnread(), lastActive: lastActiveOf(id),
      };
    },
    membersPage(asked, page): MembersPage {
      const sort = MEMBER_SORTS.find((s) => s === asked) ?? 'name';
      const shown = Math.min(Math.max(Math.floor(page) || 1, 1), 10_000);
      const members = [...characters.values()].filter((c) => c.debutedAt !== null && c.staff?.office !== 'developer' && c.staff?.office !== 'agency').map((c) => {
        const { staff, office, group, joined } = publicCharacter(c);
        const row: MemberRow = {
          id: c.id, name: c.name, ...(staff === undefined ? {} : { staff, ...(office === undefined ? {} : { office }) }), group, joined,
          posts: core.characterCounts(c.id).posts, lastActive: lastActiveOf(c.id), inPound: inPound(c.id),
        };
        /* By the name as written, whatever its case: the name key folds lookalikes (an m reads as rn), which is no alphabet. */
        return { row, key: c.name.toLowerCase() };
      });
      const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
      members.sort((a, b) => (sort === 'joined' ? byName(b.row.joined, a.row.joined) : sort === 'posts' ? b.row.posts - a.row.posts : 0) || byName(a.key, b.key));
      return { sort, page: shown, total: members.length, rows: members.slice((shown - 1) * 50, shown * 50).map((m) => m.row) };
    },
    recordPage(id, asked, page): RecordPage | null {
      const character = core.characters([id])[0];
      if (!character) return null;
      const RECORD = RECORD_PAGE;
      const kind: RecordKind = RECORD_KINDS.find((k) => k === asked) ?? 'all';
      const shown = Math.min(Math.max(page, 1), 10_000);
      const reveals = kind === 'all' || kind === 'class' ? core.classReveals([id]) : [];
      const turns = kind === 'all' || kind === 'class' ? core.turnsAnnounced([id]) : [];
      const seasons = kind === 'all' || kind === 'seasons' ? seasonsOf(id) : [];
      const kinds: Record<RecordKind, readonly ActKind[]> = { all: ['post', 'spin', 'card'], post: ['post'], thread: ['post'], spin: ['spin'], card: ['card'], class: [], seasons: [] };
      const from = kind === 'all' ? Math.max(0, (shown - 1) * RECORD - (reveals.length + turns.length + seasons.length)) : (shown - 1) * RECORD;
      const limit = kind === 'all' ? shown * RECORD - from : RECORD;
      /* The Threads view is the posts that opened their thread: filtered before the window is cut. */
      const acts = kind === 'thread'
        ? core.characterActs(id, kinds[kind], { offset: 0, limit: Infinity }).filter((a) => a.seq === 1).slice(from, from + limit)
        : core.characterActs(id, kinds[kind], { offset: from, limit });
      return {
        kind, page: shown, character,
        /* record_page reads no counters for the class and seasons views, and the adapter reads its null as zeros. */
        counts: kind === 'class' || kind === 'seasons' ? { posts: 0, threads: 0, spins: 0, cards: 0 } : core.characterCounts(id), reveals, turns, placements: placementsOf([id]), seasons, acts, windowFrom: from,
        targets: core.actsById([...acts.flatMap((a) => (a.kind === 'card' && a.targetActId !== null ? [a.targetActId] : [])), ...turns.map((t) => t.act)]),
        titles: titlesOf(acts), unread: core.alertsUnread(),
      };
    },
    myCharactersPage(): MyCharactersPage {
      const mine = core.myCharacters();
      const debuted = mine.filter((c) => c.debutedAt !== null).map((c) => c.id);
      return {
        characters: mine, faces: core.characters(debuted), counts: Object.fromEntries(mine.map((c) => [c.id, core.characterCounts(c.id)])),
        standings: core.standingAmounts(debuted), reveals: core.classReveals(debuted), turns: core.turnsAnnounced(debuted), placements: placementsOf(debuted), nextSettlementAt: core.nextSettlementAt(),
      };
    },
    seasonPage(tab, season, character, page): SeasonPage | null {
      const now = core.season();
      const finished = core.finishedSeasons();
      const mode = tab === 'news' ? 'news' : season === null || season === now?.number ? 'standings' : finished.some((f) => f.number === season) ? 'results' : 'missing';
      if (mode === 'missing') return null;
      if (mode === 'news') return { tab: 'news', season: now, news: core.seasonNews(null) };
      const place = mode === 'results' && character !== null ? core.resultPlace(season!, character) : null;
      const shown = page !== null ? Math.min(Math.max(page, 1), 10_000) : Math.min(Math.max(place === null ? 1 : Math.floor(place / 50) + 1, 1), 10_000);
      if (mode === 'results') return { tab: 'results', season: now, finished, page: shown, place, results: core.resultsPage(season!, shown) };
      const standings = core.standingsPage((shown - 1) * 50, 50);
      const people = standings.map((x) => x.character);
      return { tab: 'standings', season: now, finished, page: shown, standings: standings.map((x) => (me() && inPound(x.character) ? { ...x, inPound: true as const } : x)), size: core.standingsCount(), reveals: core.classReveals(people), turns: core.turnsAnnounced(people), placements: placementsOf(people) };
    },
    alertsPage(before): AlertsPage {
      const alerts = core.alerts(before);
      const acts = new Map<Id, Act>();
      /*
       * The rows' Acts, and the Acts those lead to. The kinds that came before the rulings keep the fake's wide reading (three links, every author named); the new lines are held to alerts_page's own
       * rules (0423, section 9), so a gap in what the real page loads shows here as it would there: two links for a ruling and a conduct row, three for a gift and a drawing, the people only the ones named below.
       */
      const isNew = (a: Alert) => a.kind === 'ruling' || a.kind === 'gift' || a.kind === 'conduct' || (a.kind === 'cardOnYours' && a.sub === 'drew');
      const most = (a: Alert) => (!isNew(a) || a.kind === 'gift' || a.kind === 'cardOnYours' ? 3 : 2);
      const wide = new Set<Id>();
      const third = new Set<Id>();
      for (const row of alerts) {
        let id: Id | null = row.act;
        for (let depth = 1; id !== null && depth <= most(row); depth++) {
          const a: Act | undefined = acts.get(id) ?? core.actsById([id])[0];
          if (!a) break;
          acts.set(a.id, a);
          if (!isNew(row)) wide.add(a.id);
          else if (depth === 3) third.add(a.id);
          id = a.targetActId;
        }
      }
      /* The post a ruling's infraction was filed on (`about_act`), a payload id and no link; and what the new lines name, each a public Act's own: the drawer, the character a fall landed on, the Mod a warning names by staff key, the board a move names. */
      const named = (r: Alert) => (r.act === null ? undefined : acts.get(r.act));
      const text = (v: unknown): Id | null => (typeof v === 'string' && v !== '' ? v : null);
      const about = alerts.flatMap((r) => { const a = named(r); const id = r.kind === 'ruling' && a?.kind === 'infraction' ? text(a.payload['about_act']) : null; return id === null ? [] : [id]; });
      for (const a of core.actsById(about.filter((id) => !acts.has(id)))) acts.set(a.id, a);
      const authors = new Set([...acts.values()].filter((a) => wide.has(a.id) || third.has(a.id)).flatMap((a) => (a.character === null ? [] : [a.character])));
      for (const r of alerts) {
        const a = named(r);
        if (r.kind === 'cardOnYours' && r.sub === 'drew' && a?.character) authors.add(a.character);
        if (r.kind === 'ruling' && r.sub === 'fallTaken' && a?.kind === 'infraction') { const taker = text(a.payload['character']); if (taker !== null) authors.add(taker); }
        if (r.kind === 'ruling' && r.sub === 'warning' && a?.kind === 'infraction') { const key = text(a.payload['staff']); for (const c of characters.values()) if (key !== null && c.staff?.key === key && c.debutedAt !== null) authors.add(c.id); }
      }
      const moved = alerts.flatMap((r) => { const a = named(r); const id = r.kind === 'ruling' && r.sub === 'threadMoved' && a?.kind === 'move' && typeof a.payload['params'] === 'object' && a.payload['params'] !== null ? text((a.payload['params'] as { board?: unknown }).board) : null; return id === null ? [] : [id]; });
      const movedThreads = alerts.flatMap((r) => { const a = named(r); const id = r.kind === 'ruling' && r.sub === 'threadMoved' && a?.kind === 'move' && typeof a.payload['params'] === 'object' && a.payload['params'] !== null ? text((a.payload['params'] as { thread?: unknown }).thread) : null; return id === null ? [] : [id]; });
      const threads = [...new Set(alerts.flatMap((a) => (a.thread === null ? [] : [a.thread])))];
      return {
        alerts, seenAt: core.preferences().alertsSeenAt, openedAt: (() => { try { return core.accountOpenedAt(); } catch { return null; } })(), acts: [...acts.values()],
        people: core.characters([...authors]), openings: core.openingActs(threads), reading: core.reading(threads),
        boards: core.boardNames().filter((b) => moved.includes(b.id)).map((b) => ({ id: b.id, name: b.name })),
        threads: [...new Set(movedThreads)].flatMap((id) => { const t = core.thread(id); return t === null ? [] : [{ id, title: t.title }]; }),
      };
    },
    updatesPage(update, before, handover): UpdatesPage {
      const updates = core.updates(before);
      const open = update !== null && updates.some((u) => u.act === update) ? update : updates[0]?.act ?? null;
      return {
        updates, tallies: core.tallies(open === null ? [] : [open]), mine: core.myReactions(open === null ? [] : [open]),
        ...(handover !== null && core.isAdmin() ? { queue: core.adminQueue() } : {}),
      };
    },
    jobStatus(): readonly JobRow[] { return jobRowsNow(); },
    linksPage(): LinksPage | null { return links; },
    closeLinkFlag(flag, as) {
      /* As close_link_flag does: a flag that is open, 'known' only for a pair; a known link drops every open flag of the pair, in either order. */
      if (links === null) return refuse('only an admin closes a flag');
      const f = links.flags.find((x) => x.id === flag);
      if (f === undefined) return refuse('that flag is not open');
      if (as !== 'dismissed' && f.opened === false) return refuse('that login has not opened its account yet, so there is nothing to ' + (as === 'known' ? 'mark as known' : 'act on') + ' (dismiss the flag, or allow the address)');
      if (as !== 'known') { links = { ...links, flags: links.flags.filter((x) => x.id !== flag) }; return ok(null); }
      if (f.b === null) return refuse('a flag with one account cannot be a known link');
      const same = (x: LinkFlag): boolean => x.b !== null && ((x.a.account === f.a.account && x.b.account === f.b!.account) || (x.a.account === f.b!.account && x.b.account === f.a.account));
      links = { ...links, flags: links.flags.filter((x) => !same(x)), known: [{ a: f.a, b: f.b, at: iso(now()) }, ...links.known] };
      return ok(null);
    },
    allowDoorAddress(flag, address) {
      /* As allow_door_address does, but for the fold: the fake holds no account's address, so any address passes that check. */
      if (links === null) return refuse('only an admin allows an address');
      const typed = address.trim().toLowerCase();
      if (typed === '') return refuse('type the address the newcomer asked with');
      const f = links.flags.find((x) => x.id === flag);
      if (f === undefined) return refuse('that flag is not open');
      if (f.signal !== 'door') return refuse('only a door flag has an address to allow');
      const allowed = links.allowed ?? [];
      if (allowed.some((w) => w.address === typed)) return refuse('that address is already allowed');
      links = { ...links, flags: links.flags.filter((x) => x.id !== flag), allowed: [{ id: nextAllowance++, address: typed, holder: f.a, at: iso(now()) }, ...allowed] };
      return ok(null);
    },
    removeAllowedAddress(allowance) {
      if (links === null) return refuse('only an admin removes an allowed address');
      const allowed = links.allowed ?? [];
      if (!allowed.some((w) => w.id === allowance)) return refuse('that allowance is not there');
      links = { ...links, allowed: allowed.filter((w) => w.id !== allowance) };
      return ok(null);
    },
    removeKnownLink(a, b) {
      if (links === null) return refuse('only an admin removes a known link');
      const at = links.known.findIndex((k) => (k.a.account === a && k.b.account === b) || (k.a.account === b && k.b.account === a));
      if (at < 0) return refuse('those accounts have no known link');
      links = { ...links, known: links.known.filter((_, i) => i !== at) };
      return ok(null);
    },
    adminJobs(): AdminJobs | null {
      if (!core.isAdmin()) return null;
      return {
        jobs: jobRowsNow().map((r): AdminJob => {
          const run = jobRuns.has(r.job) ? jobRuns.get(r.job)! : { status: 'succeeded', message: '1 row', at: r.lastOkAt === null ? now() : Date.parse(r.lastOkAt) };
          return { ...r, lastRun: run === null ? null : { status: run.status, message: run.message, at: iso(run.at) }, lastFind: jobFinds.get(r.job) ?? null, behind: jobBehinds.get(r.job) ?? null };
        }),
        vault: { ...jobVault },
      };
    },
    adminAddressSet(): boolean | null { return core.isAdmin() ? conductAddress : null; },
    reportsPage(): ReportsPage | null {
      if (!core.isAdmin()) return null;
      const wordsOf = (v: Id): string => String(acts.get(v)?.payload['body'] ?? '');
      const reports = conductReports
        .filter((r) => !conductDecisions.some((d) => d.report === r.id))
        .sort((a, b) => b.at - a.at || b.id - a.id)
        .slice(0, REPORTS_PAGE + 1)
        .map((r): AdminReport => {
          const author = authorOf(r.version);
          const past = author === null ? [] : conductDecisions
            .filter((d) => d.account === author || (d.version !== null && authorOf(d.version) === author))
            .sort((a, b) => b.at - a.at || b.id - a.id).slice(0, 20)
            .map((d): PastDecision => ({ outcome: d.outcome, until: d.until === null ? null : iso(d.until), at: iso(d.at), note: d.note }));
          return { id: r.id, versionAct: r.version, post: postOf(r.version), thread: acts.get(r.version)?.thread ?? null, section: r.section, note: r.note, at: iso(r.at), author, words: wordsOf(r.version), past };
        });
      const reviews = conductReviews.sort((a, b) => a.at - b.at).slice(0, REPORTS_PAGE + 1).map((r): AdminReview => ({ decision: r.decision, post: r.post, versionAct: r.version, thread: acts.get(r.post)?.thread ?? null, editedAt: iso(r.at), author: authorOf(r.post), words: r.words }));
      const failed = [...conductFailed].sort((a, b) => b.atMs - a.atMs).slice(0, FAILED_PAGE + 1).map(({ atMs: _at, ...m }): FailedMail => m);
      return {
        reports: reports.slice(0, REPORTS_PAGE), moreReports: reports.length > REPORTS_PAGE, reviews: reviews.slice(0, REPORTS_PAGE), moreReviews: reviews.length > REPORTS_PAGE,
        failed: failed.slice(0, FAILED_PAGE), moreFailed: failed.length > FAILED_PAGE, waiting: conductAddress ? 0 : conductWaiting, addressSet: conductAddress,
      };
    },
    reportPost: lossy((version: Id, section: string, note: string): Answer<null> => {
      const account = me()?.id;
      if (account === undefined) return refuse('sign in with an account first');
      const open = conductReports.filter((r) => r.reporter === account && !conductDecisions.some((d) => d.report === r.id)).length;
      if (open >= CONDUCT_OPEN_MOST) return { ok: false, error: `you have ${open} reports open, the most an account can; an admin will close one`, field: REPORT_LIMIT };
      const target = acts.get(version);
      if (target === undefined || (target.kind !== 'post' && target.kind !== 'edit')) return refuse('a report names a post or an edit');
      if (section.trim() === '') return refuse('that is not a section of the code of conduct');
      const said = note.trim();
      if ([...said].length > 1000) return refuse('a note is at most 1000 characters');
      conductReports.push({ id: conductNextId++, version, section, note: said === '' ? null : said, at: now(), reporter: account });
      return ok(null);
    }),
    myOpenReports() {
      const account = me()?.id;
      return account === undefined ? null : { open: conductReports.filter((r) => r.reporter === account && !conductDecisions.some((d) => d.report === r.id)).length, most: CONDUCT_OPEN_MOST };
    },
    myHiddenVersion(post) {
      const found = acts.get(post);
      const p = found?.kind === 'edit' && found.target !== null ? acts.get(found.target) : found;
      if (p === undefined || p.kind !== 'post') return null;
      const cur = edits(p).at(-1) ?? p;
      if (!heldThen(me()?.id, p.character, cur)) return null;
      const how = hiddenVersions.get(cur.id);
      const forged = forgedList(cur.payload);
      if (how === 'hideUntilEdited') return { status: 'hiddenUntilEdited', version: cur.id, words: String(cur.payload['body'] ?? ''), ...(forged ? { forged } : {}) };
      return how === 'waiting' ? { status: 'waiting', version: cur.id, words: String(cur.payload['body'] ?? ''), ...(forged ? { forged } : {}) } : null;
    },
    decideReport(report, outcomes) {
      if (!me()?.admin) return refuse('only an admin decides a report');
      const r = conductReports.find((x) => x.id === report);
      if (!r) return refuse('there is no such report');
      if (conductDecisions.some((d) => d.report === r.id)) return refuse('that report is already decided; use decide to act further');
      if (outcomes.length === 0 || outcomes.length > 6) return refuse('outcomes is a list of one to six outcomes');
      const names = outcomes.map((o) => o.outcome);
      if (new Set(names).size !== names.length) return refuse('an outcome is given once');
      if ((names.some((n) => n === 'none' || n === 'close') && names.length > 1) || (names.includes('hide') && names.includes('hideUntilEdited')) || (names.includes('suspend') && names.includes('ban'))) return refuse('those outcomes contradict each other');
      const author = authorOf(r.version);
      if (author === null && names.some((n) => n === 'nudge' || n === 'suspend' || n === 'ban')) return refuse('that version has no player account to write to');
      for (const o of outcomes) {
        if (o.outcome === 'suspend' && (o.until === undefined || Date.parse(o.until) <= now())) return refuse('a suspension needs an end date in the future');
        if (o.outcome !== 'suspend' && o.until !== undefined) return refuse('only a suspension has an end date');
      }
      const decisions = outcomes.map((o) => recordDecision({ report: r.id, version: r.version, account: o.outcome === 'nudge' || o.outcome === 'suspend' || o.outcome === 'ban' ? author : null, outcome: o.outcome, until: o.until === undefined ? null : Date.parse(o.until), note: o.note ?? '' }));
      return ok({ decisions });
    },
    decide(on, outcome: DecideOutcome, until, note) {
      if (!me()?.admin) return refuse('only an admin decides');
      if (on.account === undefined && on.version === undefined) return refuse('name an account or a version');
      if (outcome === 'suspend' && (until === undefined || Date.parse(until) <= now())) return refuse('a suspension needs an end date in the future');
      if (outcome !== 'suspend' && until !== undefined) return refuse('only a suspension has an end date');
      const decision = recordDecision({ report: null, version: on.version ?? null, account: on.account ?? (on.version === undefined ? null : authorOf(on.version)), outcome, until: until === undefined ? null : Date.parse(until), note: note ?? '' });
      if (on.version !== undefined && (outcome === 'approve' || outcome === 'hide' || outcome === 'hideUntilEdited' || outcome === 'unhide')) {
        const at = conductReviews.findIndex((v) => v.version === on.version || v.post === postOf(on.version!));
        if (at >= 0) conductReviews.splice(at, 1);
      }
      void decision;
      return ok(null);
    },
    queuePage(): QueuePage | null {
      return core.isAdmin() ? { queue: core.adminQueue(), boardNames: core.boardNames(), bosses: core.bosses(), contact: core.adminContact() } : null;
    },
    conductLog() {
      const account = me()?.id;
      /* my_conduct_log: the decisions on versions the caller's own characters wrote, newest first; never the note, the admin or a report. */
      return account === undefined ? [] : conductDecisions
        .filter((d) => d.version !== null && authorOf(d.version) === account && (d.outcome === 'hide' || d.outcome === 'hideUntilEdited' || d.outcome === 'unhide' || d.outcome === 'approve'))
        .sort((a, b) => b.id - a.id).slice(0, 100)
        .map((d): ConductLogRow => ({ decision: d.id, outcome: d.outcome as ConductLogRow['outcome'], versionAct: d.version!, post: postOf(d.version!), thread: acts.get(d.version!)?.thread ?? '', at: iso(d.at) }));
    },
    logPage(before): LogPage {
      sweepOffers();
      /* Every row at or before the cursor, cut by the server's page rule (`log_page`, 0690). */
      const log = newestLines(logRead(before));
      const account = me()?.id;
      /* The newest settlement that holds a ledger line or crowd pay of the caller's, and the latest of its end and their wallet rows for it: a page read from there holds both. */
      const paid = new Set(walletEvents.flatMap((e) => (e.account === account && e.event.kind === 'crowd' ? [e.event.settlement] : [])));
      const newest = [...settlements].filter((x) => paid.has(x.id) || x.lines.some((l) => l.account === account)).sort((a, b) => b.endsAt - a.endsAt)[0];
      const newestSettlement = newest === undefined ? null
        : { endsAt: iso(newest.endsAt), from: iso(Math.max(newest.endsAt, ...walletEvents.filter((e) => e.account === account && e.event.settlement === newest.id).map((e) => e.ms))) };
      const mine = core.myCharacters();
      const ids = mine.map((c) => c.id);
      /* Only a character's latest Turn is a line (lines.ts), so only its announcement is named. */
      const announced = core.turnsAnnounced(ids);
      const turns = announced.filter((t) => mine.some((c) => c.id === t.character && Date.parse(c.classSince) === Date.parse(t.at)));
      const acts = new Map<Id, Act>();
      for (const a of core.actsById(actsNamed(log, null, turns))) acts.set(a.id, a);
      for (let round = 0; round < 2; round++) for (const a of core.actsById(actsFollowed(acts))) acts.set(a.id, a);
      /* What cut a Gimmick the page shows is read beside its Acts, wherever its own row paged to (glass-docs.ts's `readLogWhole`). */
      for (const a of core.actsCutting(log.cards.flatMap((c) => (c.act ? [c.act] : [])))) acts.set(a.id, a);
      const unnamed: { character: Id[]; thread: Id[]; board: Id[] } = { character: [], thread: [], board: [] };
      for (const a of acts.values()) {
        const reach = a.payload.reach;
        if (a.kind !== 'card' || typeof a.payload.targetName === 'string' || (reach !== 'character' && reach !== 'thread' && reach !== 'board')) continue;
        const target = a.payload[reach];
        if (typeof target === 'string') unnamed[reach].push(target);
      }
      /* log_page also names the characters the caller once held and does not now. */
      const once = [...moved].flatMap(([id, ms]) => (ms.some((m) => m.was === me()?.id) ? [id] : []));
      /* A draw's drawer and a wash's washer are named too, though none of their Acts is read (a draw's strokes stay out of the page). */
      const drawn = [...(log.draws ?? []), ...(log.wallsDrawn ?? [])].map((r) => r.character);
      const others = [...new Set([...acts.values()].map((a) => a.character).concat(unnamed.character, once, drawn).filter((c): c is Id => c !== null && !ids.includes(c)))];
      const threads = [...new Set(turns.map((t) => acts.get(t.act)?.thread).concat(unnamed.thread).filter((t): t is Id => t !== undefined))];
      return {
        log, newestSettlement, acts: [...acts.values()], states: core.effectStates([...new Set(log.saves.map((s) => s.play))]), people: core.characters(others),
        threads: threads.flatMap((id) => core.thread(id) ?? []), boards: [...new Set(unnamed.board)].flatMap((id) => core.board(id) ?? []),
        standings: core.standingAmounts(ids), turns: announced, season: core.season(),
        /* gift_box as log_page's `gives` reads it: the caller's own unopened boxes among the boxes the page's card rows name by Act, and no one else's. */
        gives: log.cards.flatMap((c) => { const g = c.act === null ? undefined : gifts.get(c.act) ?? endedGifts.get(c.act); return g !== undefined && g.account === me()?.id ? [{ box: c.act!, how: g.how, card: g.card ?? null, gear: g.gear ?? null }] : []; }).filter((g, i, all) => all.findIndex((x) => x.box === g.box) === i),
        /* Since when the caller has held each character of theirs that was ever away (0545). */
        heldSince: [...moved].flatMap(([id, ms]) => (characters.get(id)!.owner === me()?.id ? [{ character: id, at: iso(ms.at(-1)!.at) }] : [])),
      };
    },
    setPresenceHidden(character, hidden) {
      if (!me()) return refuse('sign in with an account first');
      const c = presenceMask(character);
      if (isRefusal(c)) return c;
      c.presenceHidden = hidden;
      /* Either way its row goes, as set_presence_hidden (0041) removes it: shown again, it is listed from its next poll. */
      presence.delete(c.id);
      return ok(hidden);
    },
    preferences: () => me()?.prefs ?? DEFAULT_PREFERENCES,
    setPreferences(p) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (p.theme !== undefined && !/^[a-z][a-z0-9-]{0,39}$/.test(p.theme)) return refuse('a theme is named in lowercase words joined by hyphens');
      if (p.postbit !== undefined && p.postbit !== 'side' && p.postbit !== 'stacked') return refuse('the postbit is side or stacked');
      if (p.motion !== undefined && p.motion !== 'system' && p.motion !== 'reduce' && p.motion !== 'full' && p.motion !== 'snappy') return refuse('motion follows the system, or is off, smooth or snappy');
      if (p.smoke !== undefined && !['full', 'low', 'off'].includes(p.smoke)) return refuse('the smoke is full, low or off');
      if (p.contrast !== undefined && p.contrast !== 'standard' && p.contrast !== 'high') return refuse('contrast is standard or high');
      if (p.textSize !== undefined && ![100, 125, 150, 200].includes(p.textSize)) return refuse('text size is 100, 125, 150 or 200 percent');
      if (p.mode !== undefined && p.mode !== 'system' && p.mode !== 'light' && p.mode !== 'dark') return refuse('the mode follows the device, or is light or dark');
      if (p.tilt !== undefined && p.tilt !== 'off' && p.tilt !== 'on') return refuse('tilt is off or on');
      if (p.effects !== undefined && p.effects !== 'standard' && p.effects !== 'bright') return refuse('effects are standard or bright');
      if (p.gameSound !== undefined && p.gameSound !== 'off' && p.gameSound !== 'on') return refuse('game sounds are off or on');
      if (p.interfaceSound !== undefined && p.interfaceSound !== 'off' && p.interfaceSound !== 'on') return refuse('interface sounds are off or on');
      if (p.captions !== undefined && p.captions !== 'off' && p.captions !== 'important' && p.captions !== 'all') return refuse('captions are off, important or all');
      for (const v of [p.gameVolume, p.interfaceVolume]) if (v !== undefined && !(Number.isInteger(v) && v >= 0 && v <= 100 && v % 5 === 0)) return refuse('a volume is 0 to 100, in steps of 5');
      /* As set_preferences (0064) keeps the toasts: the kinds of alert there are, each once in the order first named, null for the defaults. */
      let toasts = account.prefs.toasts;
      if (p.toasts === null) toasts = null;
      else if (p.toasts !== undefined) {
        const unknown = [...new Set(p.toasts.filter((k) => !(ALERT_KINDS as readonly string[]).includes(k)))];
        if (unknown.length) return refuse(`not a kind of alert: ${unknown.join(', ')}`);
        toasts = [...new Set(p.toasts)];
      }
      /* As set_preferences (0482) keeps the title bar's colors: lowercased, #rrggbb or refused, not beside titlebarDefault, kept when left null, and both cleared by the default. */
      const color = (v: string | null | undefined): string | null | undefined => (typeof v === 'string' ? v.toLowerCase() : v);
      const from = color(p.titlebarFrom);
      const to = color(p.titlebarTo);
      for (const c of [from, to]) if (typeof c === 'string' && !/^#[0-9a-f]{6}$/.test(c)) return refuse('a title bar color is #rrggbb');
      if ((typeof from === 'string' || typeof to === 'string') && p.titlebarDefault === true) return refuse('the title bar colors are chosen or put back to the defaults, not both');
      const titlebarFrom = p.titlebarDefault === true ? null : (typeof from === 'string' ? from : account.prefs.titlebarFrom);
      const titlebarTo = p.titlebarDefault === true ? null : (typeof to === 'string' ? to : account.prefs.titlebarTo);
      /* The two cue lists, the welcome mark and the tips' state are no parameters of set_preferences: a stray one in a patch is ignored, as the server would. */
      const { cuesClosed: _c, cuesFollowed: _cf, welcomedAt: _w, tips: _t, tipsSeen: _s, toasts: _toasts, titlebarFrom: _f, titlebarTo: _o, titlebarDefault: _d, ...choices } = p as PreferencesPatch & { cuesClosed?: unknown; cuesFollowed?: unknown; welcomedAt?: unknown; tips?: unknown; tipsSeen?: unknown };
      account.prefs = { ...account.prefs, ...choices, toasts, titlebarFrom, titlebarTo };
      return ok(account.prefs);
    },
    closeCue(card) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(card)) return refuse('a card is named in lowercase words joined by hyphens');
      const kept = account.prefs.cuesClosed;
      if (!kept.includes(card)) {
        if (kept.length >= 64) return refuse('at most 64 cues are kept as closed');
        account.prefs = { ...account.prefs, cuesClosed: [...kept, card] };
      }
      return ok(account.prefs);
    },
    followCue(card) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(card)) return refuse('a card is named in lowercase words joined by hyphens');
      const kept = account.prefs.cuesFollowed;
      if (!kept.includes(card)) {
        if (kept.length >= 64) return refuse('at most 64 cues are kept as followed');
        account.prefs = { ...account.prefs, cuesFollowed: [...kept, card] };
      }
      return ok(account.prefs);
    },
    seeWelcome() {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (account.prefs.welcomedAt === null) account.prefs = { ...account.prefs, welcomedAt: iso(now()) };
      return ok(account.prefs);
    },
    seeTip(key) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(key)) return refuse('a tip is named in lowercase words joined by hyphens');
      const seen = account.prefs.tipsSeen;
      if (!seen.includes(key)) {
        if (seen.length >= 64) return refuse('at most 64 tips are kept as seen');
        account.prefs = { ...account.prefs, tipsSeen: [...seen, key] };
      }
      return ok(account.prefs);
    },
    skipTips() {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      account.prefs = { ...account.prefs, tips: 'off' };
      return ok(account.prefs);
    },
    resumeTips() {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      account.prefs = { ...account.prefs, tips: 'on' };
      return ok(account.prefs);
    },
    restoreTips() {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      account.prefs = { ...account.prefs, tips: 'on', tipsSeen: [], cuesClosed: [], cuesFollowed: [] };
      return ok(account.prefs);
    },
    replayTour() {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      /* The tour waits on the welcome: an account that never saw it gets the mark, as replay_tour (0069) sets it. */
      account.prefs = { ...account.prefs, tips: 'on', welcomedAt: account.prefs.welcomedAt ?? iso(now()), tipsSeen: account.prefs.tipsSeen.filter((k) => !TOUR_TIPS.includes(k)) };
      return ok(account.prefs);
    },
    seeAlerts(at) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!Number.isFinite(Date.parse(at))) return refuse('a mark is a time');
      /* Only forward, as see_alerts (0057) keeps it. (Not held to the clock: this backend's seeded times and its clock are not one story.) */
      const held = account.prefs.alertsSeenAt;
      if (held === null || Date.parse(held) < Date.parse(at)) account.prefs = { ...account.prefs, alertsSeenAt: at };
      return ok(account.prefs.alertsSeenAt!);
    },
    following(thread) {
      const account = me();
      if (!account) throw new Error('sign in with an account first');
      return follows(account, thread);
    },
    follow(thread, on) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!threads.has(thread)) return refuse('there is no such thread');
      account.follows.set(thread, on);
      return ok(on);
    },
    followed() {
      const account = me();
      return account ? followedFor(account) : [];
    },
    alerts(before) {
      // my_alerts (0060): the newest page of the list older than `before`, extended to every line sharing the instant of its last.
      const account = me();
      if (!account) throw new Error('sign in with an account first');
      const until = before == null ? Infinity : Date.parse(before);
      const older = alertsOf(account).filter((a) => Date.parse(a.at) < until);
      const floor = older.length >= ALERTS_PAGE ? Date.parse(older[ALERTS_PAGE - 1]!.at) : -Infinity;
      return older.filter((a) => Date.parse(a.at) >= floor);
    },
    accountOpenedAt() {
      const account = me();
      if (!account) throw new Error('sign in with an account first');
      return Number.isFinite(account.createdAt) ? iso(account.createdAt) : null;
    },
    alertsUnread() {
      // my_alerts_unread (0060, 0066): what arrived after the account's mark (never set: since the account was opened), to the bound.
      const account = me();
      if (!account) throw new Error('sign in with an account first');
      const seen = account.prefs.alertsSeenAt === null ? account.createdAt : Date.parse(account.prefs.alertsSeenAt);
      return Math.min(ALERTS_UNREAD_BOUND, alertsOf(account).filter((a) => Date.parse(a.at) > seen).length);
    },
    settlementMoved(id) {
      // my_settlement_moved (0076): the caller's own ledger lines in the settlement, counted by character; none is null, as is an id nothing holds.
      const account = me();
      if (!account) throw new Error('sign in with an account first');
      if (!/^\d+$/.test(id)) throw new Error('a settlement is a whole number'); // the function takes bigint, so the database refuses the cast
      const x = settlements.find((y) => String(y.id) === id);
      const mine = x?.lines.filter((l) => l.account === account.id) ?? [];
      return x && mine.length > 0 ? { count: new Set(mine.map((l) => l.character)).size, at: iso(x.endsAt + APPLIED_AFTER) } : null;
    },
    seeSettlement(endsAt) {
      const account = me();
      if (!account) return refuse('sign in with an account first');
      if (!Number.isFinite(Date.parse(endsAt))) return refuse('a mark is a time');
      const held = account.prefs.settlementSeen;
      if (held === null || Date.parse(held) < Date.parse(endsAt)) account.prefs = { ...account.prefs, settlementSeen: endsAt };
      return ok(account.prefs.settlementSeen!);
    },
    estimate() {
      const account = me();
      if (!account) throw new Error('sign in to see your estimate');
      if (account.asked && now() < Date.parse(account.asked.freshAfter!)) return account.asked;
      account.asked = { entries: account.estimate.entries, lines: account.estimate.lines, crowd: account.estimate.crowd, asOf: iso(now()), freshAfter: iso(now() + 30_000) };
      return account.asked;
    },
    invites() {
      const account = me();
      if (!account) return [];
      return invites.filter((i) => i.owner === account.id).sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).map((i): MyInvite => {
        const expiry = i.issuedAt + span(settings.inviteLifetime);
        return { id: i.id, createdAt: iso(i.createdAt), used: i.usedBy !== null, expiresAt: i.usedBy === null ? iso(expiry) : null, expired: i.usedBy === null && now() >= expiry };
      });
    },
    createInvite, reissueInvite,

    startThread, post, edit, castBallot, closePoll, closePollAsAdmin, pollBallots, spin, react, turn, announceTurn, withdrawTurn, unmask, createCharacter,
    setProfile(character, title, signature, pipStyle, pronouns) {
      const c = acting(character);
      if (isRefusal(c)) return c;
      if ([...title].length > 40) return refuse('a title is at most 40 characters');
      if ([...signature].length > 500) return refuse('a signature is at most 500 characters');
      if (!options.instance.pipStyles.some((p) => p.key === pipStyle)) return refuse(`there is no pip style "${pipStyle}"`);
      if (pronouns !== undefined && !pronounsHold(pronouns)) return refuse(PRONOUNS_REFUSAL);
      if (pronouns !== undefined) c.pronouns = normalizePronouns(pronouns);
      c.title = title;
      c.signature = signature;
      c.pipStyle = pipStyle;
      return ok(publicCharacter(c));
    },
    setAvatar(upload: AvatarUpload) {
      if (!me()) return refuse('sign in to set an avatar');
      const c = acting(upload.character);
      if (isRefusal(c)) return c;
      if ((upload.portrait === null) !== (upload.portraitFrame === null)) return refuse('an avatar has a square crop, and a portrait crop with its frame or neither');
      const inside = (f: Frame) => f.x >= 0 && f.y >= 0 && f.w > 0 && f.h > 0 && f.x + f.w <= 1 && f.y + f.h <= 1;
      if (!inside(upload.squareFrame) || (upload.portraitFrame !== null && !inside(upload.portraitFrame))) return refuse('a crop frame lies inside its picture');
      if (upload.portrait === null && c.portrait === null) return refuse('an avatar is cut from a portrait; send it');
      // A new upload has new names, so a URL is immutable.
      const n = ++counter;
      /* A still with a moving file beside it says so in its name (`movingOf`). */
      const named = (crop: string, moves: Blob | null | undefined) => {
        const name = `${c.id}-${n}-${crop}.webp`;
        return `https://avatars.fake.test/${moves ? movesName(name) : name}`;
      };
      c.square = named('square', upload.moving?.square);
      if (upload.portrait !== null) { c.portrait = named('portrait', upload.moving?.portrait); c.portraitFrame = upload.portraitFrame; }
      c.squareFrame = upload.squareFrame;
      /* A new portrait takes its outfit off: the pieces were placed over the old picture (set_avatar, 0205). */
      if (upload.portrait !== null) c.outfit = [];
      return ok(publicCharacter(c));
    },

    wardrobe: () => wardrobe(),
    setOutfit: lossy(setOutfit),
    trophies: (character, cursor) => trophiesOf(character, cursor),
    beltLineage: (trophy, cursor) => beltLineage(trophy, cursor),
    showTrophies: lossy(showTrophies),
    /* Not lossy: the roll is taken by the page load itself (`RandomEvent`), so it would eat the loss a test armed for the write it means to lose (a report, a post). */
    randomEvent,
    grantGear(character, gear, copies) {
      const no = adminOnly('grants gear');
      if (no) return no;
      if (!Number.isInteger(copies) || copies < 1 || copies > 100) return refuse('a grant is 1 to 100 copies');
      if (!instance.gear.some((g) => g.key === gear)) return refuse(`there is no gear "${gear}"`);
      const c = characters.get(character);
      if (!c) return refuse('there is no such character');
      const owner = accounts.get(c.owner)!;
      owner.gear[gear] = (owner.gear[gear] ?? 0) + copies;
      cosmeticEvents.push({ account: owner.id, ms: now(), row: { ...NO_COSMETIC, kind: 'granted', id: uuid(), at: iso(now()), character, item: gear, copies } });
      return ok({ granted: copies });
    },
    awardTrophy(trophy, character, line) {
      const no = adminOnly('gives a trophy');
      if (no) return no;
      return awardByAdmin(trophy, character, line);
    },
    reverseAward(award) {
      const no = adminOnly('takes a trophy back');
      if (no) return no;
      const a = awards.find((x) => x.id === award);
      if (!a) return refuse('there is no such trophy');
      if (a.reversed) return refuse('that trophy was already taken back');
      a.reversed = true;
      a.reversedAt = now();
      for (const c of characters.values()) c.shown = c.shown.filter((id) => id !== award);
      return ok({ reversed: award });
    },
    makeTrophy(name, line, art, belt) {
      const no = adminOnly('makes a trophy');
      if (no) return no;
      const n = name.trim();
      if ([...n].length < 1 || [...n].length > 60) return refuse('a trophy\'s name is 1 to 60 characters');
      const said = lineWords(line);
      if (typeof said === 'object' && said !== null) return said;
      const key = `made-${uuid()}`;
      madeKinds.push({ key, name: n, line: said, belt, art: art === null ? null : `${key}.webp`, size: art === null ? null : { width: art.width, height: art.height } });
      return ok({ trophy: key });
    },
    trophyAwardFailures(cursor) {
      const no = adminOnly('reads the trophies that could not be given');
      if (no) return no;
      const view = (f: (typeof awardFailures)[number]): TrophyAwardFailure => {
        const characters = f.characters === null ? null : f.characters.map((c) => ({ ...c, given: failureGiven.has(`${f.id}:${c.id}`) }));
        return { ...f, characters, open: characters === null || characters.length === 0 || characters.some((c) => !c.given) };
      };
      /* The unresolved first, each group newest first; the cursor continues from the last row's open, instant and id. */
      const order = (x: TrophyAwardFailure, y: TrophyAwardFailure): number => Number(y.open) - Number(x.open) || (x.at < y.at ? 1 : x.at > y.at ? -1 : x.id < y.id ? 1 : x.id > y.id ? -1 : 0);
      const all = awardFailures.map(view).sort(order)
        .filter((f) => !cursor || order({ ...f, open: cursor.beforeOpen, at: cursor.before, id: cursor.beforeId }, f) < 0);
      return ok({ failures: all.slice(0, TROPHY_FAILURES_PAGE), more: all.length > TROPHY_FAILURES_PAGE });
    },
    giveFailedAward(failure, character) {
      const no = adminOnly('gives an award that could not be written');
      if (no) return no;
      const f = awardFailures.find((x) => x.id === failure);
      if (!f) return refuse('there is no such failed award');
      if (failureGiven.has(`${failure}:${character}`)) return refuse('that award was already given to that character');
      if (f.characters === null) return refuse('the characters that award was for cannot be read now; give it from Award a trophy');
      const c = f.characters.find((x) => x.id === character);
      const key = f.trophy ?? (c?.place === undefined ? undefined : instance.trophies.seasonPlaces[c.place - 1]);
      if (!c || key === undefined) return refuse('that character was not one the failed award was for');
      const done = awardByAdmin(key, character);
      if (done.ok) failureGiven.add(`${failure}:${character}`);
      return done;
    },
    adminAwards(cursor) {
      const no = adminOnly('reads the trophies given');
      if (no) return no;
      const before = cursor ? Date.parse(cursor.before) : null;
      const all = [...awards].filter((a) => before === null || a.at < before || (a.at === before && a.id < cursor!.beforeId))
        .sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
      const kinds = [...instance.trophies.kinds.map((k) => k.key), ...madeKinds.map((k) => k.key)].map((key): AdminKind => {
        const k = kindOf(key)!;
        return { key, name: k.name, belt: k.belt, made: key.startsWith('made-'), art: k.art, sprite: k.sprite };
      }).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
      return ok({
        awards: all.slice(0, ADMIN_AWARDS_PAGE).map((a): AdminAward => {
          const k = kindOf(a.trophy)!;
          return { award: a.id, trophy: a.trophy, name: k.name, belt: k.belt, art: k.art, sprite: k.sprite, character: a.character, face: faceOf(a.character), to: characters.get(a.character)?.name ?? '', by: givenBy(a.by), at: iso(a.at), line: a.line, reversed: a.reversed };
        }),
        kinds,
        more: all.length > ADMIN_AWARDS_PAGE,
      });
    },
    adminCharacterNamed(name) {
      const no = adminOnly('looks a character up by name');
      if (no) return no;
      const want = name.trim().toLowerCase();
      const c = [...characters.values()].find((x) => !x.staff && x.name.toLowerCase() === want);
      return ok(c ? { id: c.id, name: c.name } : null);
    },

    subscribeThread(thread, listener) {
      const set = threadListeners.get(thread) ?? new Set();
      threadListeners.set(thread, set);
      return attach(set, listener);
    },
    subscribeBoard(board, listener) {
      const set = boardListeners.get(board) ?? new Set();
      boardListeners.set(board, set.add(listener));
      return () => { set.delete(listener); };
    },
    subscribeIndex(listener) {
      indexListeners.add(listener);
      return () => { indexListeners.delete(listener); };
    },
    subscribeAccount(listener) {
      // The private channel is the signed-in account's own; signed out, there is none to hear.
      const account = session.account;
      if (account === null) return () => {};
      const set = accountListeners.get(account) ?? new Set();
      accountListeners.set(account, set.add(listener));
      return () => { set.delete(listener); };
    },
    subscribeReach(listener) {
      return attach(reachListeners, listener);
    },
  };

  const api = Object.fromEntries(
    Object.entries(core).map(([name, f]) => [name, NOT_PROMISED.has(name) ? f : async (...args: unknown[]) => {
      if (WRITES.has(name)) {
        if (off && name !== 'signOut') return name === 'markRead' ? false : { ok: false, error: NOT_SENT, notSent: true };
      } else {
        if (off) throw new ReadFailure('offline');
        const kind = failing;
        if (kind) { failing = null; throw new ReadFailure(kind); }
      }
      const call = f as (...a: unknown[]) => unknown;
      /* Every action of ONCE can lose its answer, decided here from the set itself. */
      const run = ONCE.has(name) ? lossy(call as (...a: unknown[]) => Answer<unknown>, name) : call;
      if (name !== 'playCard') return run(...args);
      answeredUnder = null;
      const answer = run(...args) as Answer<unknown>;
      const hear = answeredUnder as (() => void) | null;
      answeredUnder = null;
      /* Only an answer that came back hands the reply on: a lost one leaves it to the broadcast, or to `settle`. */
      if (answer.ok && hear && echoing) queueMicrotask(hear);
      return answer;
    }]),
  ) as unknown as KayfaApi;

  /* ----------------------------------------------------------------------- seed ---- */
  /** Run `act` as an account with nothing sent live, then put the session back; a refusal is a bug in the test. */
  function as<T>(account: Id, act: () => T): T {
    const before = session;
    session = { email: accounts.get(account)!.email, account };
    muted = true;
    try { return act(); } finally { session = before; muted = false; }
  }
  /** `as`, with the Acts it makes dated `at` when one is given. */
  function asAt<T>(account: Id, at: number | undefined, act: () => T): T {
    stamp = at ?? null;
    try { return as(account, act); } finally { stamp = null; }
  }
  const accepted = <T,>(a: Answer<T>): T => {
    if (!a.ok) throw new Error(`the seed was refused: ${a.error}`);
    return a.value;
  };
  const ownerOf = (character: Id) => {
    const c = characters.get(character);
    if (!c) throw new Error(`no such character ${character}`);
    return c.owner;
  };
  const systemBoard = (thread: Id) => {
    const found = threadAndBoard(thread);
    if (isRefusal(found)) throw new Error(found.error);
    if (!found.board.isSystem) throw new Error('an Act with no character is on the staff board');
    return found.t;
  };
  const systemAct = (thread: Id, o: SeedAct, body: string): ActRec => {
    systemBoard(thread);
    return write({ character: null, kind: o.kind ?? 'tally', thread, payload: { ...(o.payload ?? { body }) }, at: o.at });
  };

  const seeded = (account: Id): AccountRec => accepted(accounts.has(account) ? ok(accounts.get(account)!) : refuse(`no such account ${account}`));
  /** An account's settled wallet: whole hundredths, never under nothing, held to the cap as a settlement holds it. */
  const setWallet = (account: Id, balance: number) => {
    const a = seeded(account);
    if (!Number.isInteger(balance) || balance < 0) accepted(refuse(`a wallet is a whole number of hundredths, not ${balance}`));
    a.wallet = Math.min(balance, settings.walletCap);
  };

  /**
   * How long after its window ends a settlement is applied, for the wallet event it writes (wallet_move dates it at now(), when the
   * job runs): a second, so a settlement's lines and its wallet event are not one instant, as on the server, and a screen that
   * assumed they share a page would be caught here too. A moment seeded within that second of a settlement would read its event
   * as dated after the moment's own clock; no moment of the boards fixture is.
   */
  const APPLIED_AFTER = 1000;
  /**
   * A settlement's ledger, as apply_settlement writes it (0003, 0034): its lines and their shares, each account credited with its
   * lines' sum through wallet_move (held to the cap and the floor, the event saying what each cut off), each character's standing moved.
   * A seed that breaks what the server refuses throws in the server's words.
   */
  function settleLedger(at: number, lines: readonly SeedLine[], sharesKept: boolean, setOutright: Readonly<Record<Id, number>>, multiplier?: number) {
    const last = settlements[settlements.length - 1];
    const startsAt = last ? last.endsAt : at - span(settings.settlementLength);
    if (at <= startsAt) throw new Error('a window ends after it starts');
    const written = lines.map((l) => {
      const c = characters.get(l.character);
      if (!c) throw new Error(`no such character ${l.character}`);
      if (!Number.isInteger(l.amount) || l.amount === 0) throw new Error(`a ledger line is whole hundredths, never 0, not ${l.amount}`);
      const shares = (l.shares ?? []).map((sh) => ({ act: sh.act, quadrant: sh.quadrant ?? null, amount: sh.amount }));
      if (!sharesKept && shares.length > 0) throw new Error('a settlement made before its shares were kept carries none');
      if (shares.some((sh) => !acts.has(sh.act))) throw new Error('a share names an Act that does not exist');
      if (shares.some((sh) => !Number.isInteger(sh.amount) || sh.amount === 0)) throw new Error('a share\'s amount is whole hundredths, never 0');
      if (shares.length > 0 && shares.reduce((sum, sh) => sum + sh.amount, 0) !== l.amount) throw new Error('an entry\'s shares add up to it');
      return { account: c.owner, character: l.character, reason: l.reason, amount: l.amount, ...(l.params ? { params: l.params } : {}), shares };
    });
    const id = settlements.length + 1;
    settlements.push({ id, startsAt, endsAt: at, sharesKept, ...(multiplier === undefined ? {} : { multiplier }), lines: written });
    sendSettled(id, at);
    const credits = new Map<Id, number>();
    for (const l of written) {
      credits.set(l.account, (credits.get(l.account) ?? 0) + l.amount);
      standingOf.set(l.character, (standingOf.get(l.character) ?? 0) + l.amount);
    }
    for (const [account, delta] of credits) {
      if (Object.hasOwn(setOutright, account)) throw new Error('an account\'s wallet is credited by its lines or set outright, not both');
      if (delta === 0) continue;
      const a = seeded(account);
      const raw = a.wallet + delta;
      const after = Math.min(settings.walletCap, Math.max(0, raw));
      recordWallet(account, at + APPLIED_AFTER, { settlement: id, kind: 'settlement', change: after - a.wallet, overflow: Math.max(0, raw - settings.walletCap), floored: Math.max(0, -raw), balanceAfter: after, ref: null });
      a.wallet = after;
    }
    decideDuels(settlements[settlements.length - 1]!);
  }

  /**
   * The duels a window decides (`duel_plays` and `apply_settlement`, 0513), after its ledger: those whose window opened by its start and after the last settlement's, still open at its start and not ended by an
   * admin before its end. The lower sum of the window's lines is banned for the card's banDays, both on a tie; a side with no line is at 0.
   */
  function decideDuels(window: SettlementRec): void {
    const before = Math.max(-Infinity, ...settlements.filter((x) => x.startsAt < window.startsAt).map((x) => x.startsAt));
    const due = [...duels].filter(([play, d]) => d.opens <= window.startsAt && d.opens > before && d.closes > window.startsAt
      && ![...acts.values()].some((a) => a.kind === 'card_end' && a.target === play && a.at < window.endsAt))
      .sort(([a], [b]) => acts.get(a)!.at - acts.get(b)!.at || acts.get(a)!.order - acts.get(b)!.order);
    const sum = (who: Id): number => window.lines.reduce((n, l) => (l.character === who ? n + l.amount : n), 0);
    for (const [play, { caster, target }] of due) {
      const casterAmount = sum(caster);
      const targetAmount = sum(target);
      const ban = (who: Id): Id => playBan(who, play, { caster, target, casterAmount, targetAmount });
      duelResults.push({ settlement: window.id, play, caster, target, casterAmount, targetAmount, casterBan: casterAmount <= targetAmount ? ban(caster) : null, targetBan: targetAmount <= casterAmount ? ban(target) : null });
    }
  }
  /** `play_ban` (0507): a ban Act of no character that names the play and the match in place of an infraction, and the poke to its player. */
  function playBan(who: Id, play: Id, match: { caster: Id; target: Id; casterAmount: number; targetAmount: number }): Id {
    const from = acts.get(play)!;
    const days = instance.cards.find((k) => k.key === from.payload.card)!.duel!.banDays;
    const at = now();
    const banned = write({
      character: null, kind: 'ban', thread: from.thread, at,
      payload: {
        character: who, days, until: iso(at + days * DAY), season: Math.max(0, ...seasons.map((x) => x.number)), play_act: play,
        duel: { card: String(from.payload.card), caster: match.caster, target: match.target, caster_amount: match.casterAmount, target_amount: match.targetAmount },
      },
    });
    sendSelfFor(banned);
    return banned.id;
  }
  /** The match of a play's ban, from the banned character's side (`my_bans`, 0507). */
  const duelOfBan = (ban: ActRec): DuelFacts => {
    const match = ban.payload.duel as { card: string; caster: Id; target: Id; caster_amount: number; target_amount: number };
    const cast = match.caster === ban.payload.character;
    const against = cast ? match.target : match.caster;
    return { play: ban.payload.play_act as Id, card: match.card, against, againstName: characters.get(against)!.name, own: cast ? match.caster_amount : match.target_amount, theirs: cast ? match.target_amount : match.caster_amount };
  };
  /** `my_duels` (0513): each decided duel once for each side the account plays, newest settlement first. */
  const duelLog = (account: Id | undefined): { ms: number; row: LogDuel }[] => duelResults.flatMap((r) => {
    const window = settlements.find((x) => x.id === r.settlement)!;
    const untilOf = (ban: Id | null): string | null => (ban === null ? null : iso(banEnd(acts.get(ban)!)));
    return [r.caster, r.target].filter((c) => heldThen(account, c, { at: window.endsAt })).map((character) => {
      const cast = character === r.caster;
      const against = cast ? r.target : r.caster;
      const ban = cast ? r.casterBan : r.targetBan;
      return {
        ms: window.endsAt,
        row: {
          settlement: r.settlement, startsAt: iso(window.startsAt), endsAt: iso(window.endsAt), play: r.play, card: String(acts.get(r.play)!.payload.card), character, against, againstName: characters.get(against)!.name,
          own: cast ? r.casterAmount : r.targetAmount, theirs: cast ? r.targetAmount : r.casterAmount, ban, until: untilOf(ban), againstUntil: untilOf(cast ? r.targetBan : r.casterBan),
        },
      };
    });
  }).sort((a, b) => b.ms - a.ms || a.row.settlement - b.row.settlement || a.row.character.localeCompare(b.row.character) || a.row.play.localeCompare(b.row.play));

  /* The written alerts the fake's seeds hold (`alerts`, 0058): a trap, a hint, a ruling. A quote and a card on an account's own are read from the Acts. */
  const seededAlerts: { readonly account: Id; readonly kind: WrittenKind; readonly sub: string | null; readonly act: Id; readonly character: Id | null; readonly at: number }[] = [];

  /**
   * Every alert of the account, newest first, as `my_alerts` (0060) unions them: written (a quote of its post, a card on its post,
   * character or thread by another player, and the seeded kinds), its followed threads with new posts, and the settlements that moved
   * its characters. Every player's news joins in the updates and season-news builds.
   */
  function alertsOf(account: AccountRec): Alert[] {
    const line = (a: Pick<Alert, 'kind' | 'sub' | 'act' | 'character'> & { at: number; thread?: Id | null; count?: number | null; title?: string | null; name?: string | null }): Alert => {
      const thread = a.thread ?? (a.act === null ? null : acts.get(a.act)?.thread ?? null);
      return { kind: a.kind, sub: a.sub, act: a.act, character: a.character, at: iso(a.at), thread,
        name: a.name !== undefined ? a.name : a.character === null ? null : characters.get(a.character)?.name ?? null,
        title: a.title !== undefined ? a.title : thread === null ? null : threads.get(thread)?.title ?? null, count: a.count ?? null };
    };
    const ownerOfCharacter = (c: Id | null | undefined, a: ActRec) => (c == null ? undefined : ownerAt(c, a.at, a.order));
    const out: Alert[] = [];
    for (const a of acts.values()) {
      if ((a.character === null && a.kind !== 'card_end' && a.kind !== 'draw') || ownerOfCharacter(a.character, a) === account.id) continue;
      for (const derived of derivedAlert(a)) if (derived.account === account.id) out.push(line({ kind: derived.kind, sub: derived.sub, act: a.id, character: derived.character, at: a.at }));
    }
    for (const w of seededAlerts) if (w.account === account.id) out.push(line({ kind: w.kind, sub: w.sub, act: w.act, character: w.character, at: w.at }));
    for (const f of followedFor(account)) out.push(line({ kind: 'followed', sub: null, act: null, character: null, at: Date.parse(f.newestAt), thread: f.thread, title: f.title, count: f.newPosts }));
    /* Every player's news, the same for each (alerts_news, 0062): one line per update, and nothing of the player's in it. Season news joins here. */
    for (const n of newsItems()) out.push(line({ kind: 'seasonNews', sub: n.kind, act: n.act, character: null, at: Date.parse(n.at), thread: n.thread, title: null, name: n.name, count: n.count }));
    for (const u of updateActs()) out.push(line({ kind: 'update', sub: null, act: u.id, character: null, at: u.at, thread: u.thread, title: String(u.payload['title']), name: characters.get(u.character!)?.name ?? null }));
    for (const x of settlements) {
      const mine = x.lines.filter((l) => l.account === account.id);
      if (mine.length > 0) out.push(line({ kind: 'settlement', sub: String(x.id), act: null, character: null, at: x.endsAt + APPLIED_AFTER, count: new Set(mine.map((l) => l.character)).size }));
    }
    return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || String(a.sub ?? '').localeCompare(String(b.sub ?? '')) || String(a.act ?? '').localeCompare(String(b.act ?? '')));
  }

  /** An announce Act in the Roster Report thread of the season open at `at`, which this opens on the staff board where the season has none (`seed.announce`, `seed.debutHistory`). */
  function rosterAct(character: Id, what: 'debut' | 'turn', o: { was?: string; class?: string; ahead?: boolean; at?: number }): Id {
    if (!characters.has(character)) throw new Error(`no such character ${character}`);
    const at = o.at ?? now();
    const season = seasons.filter((x) => Date.parse(x.startsAt) <= at && (x.endsAt === null || Date.parse(x.endsAt) > at)).sort((x, y) => y.number - x.number)[0]
      ?? seasons.find((x) => x.endsAt === null) ?? seasons[seasons.length - 1]!;
    let thread = season.turnsThread;
    if (thread === null) {
      const board = boards.find((b) => b.isSystem);
      if (!board) throw new Error('the instance has no System board');
      thread = openThread(board.id, (options.instance.copy?.rosterThreadTitle ?? 'Season {season}: Roster Report').replace('{season}', String(season.number)), null, at).id;
      seasons.splice(seasons.indexOf(season), 1, { ...season, turnsThread: thread });
    }
    const payload: Record<string, unknown> = { what };
    if (o.was !== undefined) payload.was = o.was;
    if (o.class !== undefined) payload.class = o.class;
    if (o.ahead === true) payload.ahead = true;
    return write({ character, kind: 'announce', thread, payload, at }).id;
  }

  const seed: Seed = {
    provider(provider, outcome) { outcomes.set(provider, outcome); },
    connection(account, provider, subject) { connections.push({ account, provider, subject, at: now() }); },
    account(name, o) {
      const email = (o?.email ?? `${name.toLowerCase()}@example.test`).toLowerCase();
      const a = addAccount(email, o?.joinedAt ?? -Infinity);
      a.admin = o?.admin === true;
      if (o?.seasoned === true) a.prefs = { ...a.prefs, welcomedAt: SEASONED_WELCOME, tipsSeen: [...TIP_KEYS] };
      return a.id;
    },
    login(address) { logins.set(address.toLowerCase(), null); },
    admin(account, on = true) { accounts.get(account)!.admin = on; },
    bar(account, until) { if (until === undefined) bars.delete(account); else bars.set(account, { until }); },
    unaccepted(account) { unaccepted.add(account); },
    conductDecision(d) { conductDecisions.push({ id: conductNextId++, report: null, version: d.version ?? null, account: d.account, outcome: d.outcome, until: d.until ?? null, note: d.note ?? '', at: d.at ?? now() }); },
    job(job, row = {}) {
      if (row === null) { jobGone.add(job); return; }
      jobGone.delete(job);
      jobOverrides.set(job, { ...jobOverrides.get(job), ...row });
    },
    noJob(job) { jobGone.add(job); },
    jobRun(job, run) { jobRuns.set(job, run === null ? null : { status: run.status, message: run.message ?? null, at: run.at ?? now() }); },
    jobBehind(job, behind) { if (behind === null) jobBehinds.delete(job); else jobBehinds.set(job, behind); },
    jobFind(job, find) { if (find === null) jobFinds.delete(job); else jobFinds.set(job, { at: iso(find.at ?? now()), found: find.found, mended: find.mended }); },
    jobVault(v) { if (v.functionsUrl !== undefined) jobVault.functionsUrl = v.functionsUrl; if (v.jobsKey !== undefined) jobVault.jobsKey = v.jobsKey; },
    conductReport(r) {
      const id = conductNextId++;
      if (!acts.has(r.version)) throw new Error(`no such act ${r.version}`);
      conductReports.push({ id, version: r.version, section: r.section, note: r.note ?? null, at: r.at ?? now(), ...(r.reporter === undefined ? {} : { reporter: r.reporter }) });
      return id;
    },
    hide(version, how) { if (!acts.has(version)) throw new Error(`no such act ${version}`); hiddenVersions.set(version, how); },
    concealing(version) { if (!acts.has(version)) throw new Error(`no such act ${version}`); concealingActs.add(version); },
    concealed(version) { concealingActs.delete(version); },
    conductReview(r) { conductReviews.push({ decision: conductNextId++, post: r.post, version: r.version ?? r.post, words: r.words, at: r.at ?? now() }); },
    failedMail(m) { conductFailed.push({ id: conductNextId++, account: m.account, template: m.template, kind: m.kind, error: m.error, at: iso(m.at ?? now()), atMs: m.at ?? now() }); },
    mailWaiting(n) { conductWaiting = n; conductAddress = false; },
    rename(character, name) {
      const c = characters.get(character);
      if (!c) throw new Error(`no such character ${character}`);
      characters.set(character, { ...c, name });
    },
    character(account, name, cls, o) {
      if (!accounts.has(account)) throw new Error(`no such account ${account}`);
      /* An account that has a character is one from before the welcome, as 0940 leaves it: the welcome seen and the tour's tips seen. */
      const a = accounts.get(account)!;
      a.prefs = { ...a.prefs, welcomedAt: a.prefs.welcomedAt ?? SEASONED_WELCOME, tipsSeen: [...a.prefs.tipsSeen, ...TOUR_TIPS.filter((k) => !a.prefs.tipsSeen.includes(k))] };
      return addCharacter(account, name, cls, { debuted: o?.debuted ?? true, retired: o?.retired, at: o?.at, ...(o?.pronouns === undefined ? {} : { pronouns: o.pronouns }) }).id;
    },
    /** Copies of gear the account holds (`gear_ledger`): the state a seed starts from, past the Random Events and grants that would have made it. */
    gear(account, held) {
      const a = accounts.get(account);
      if (!a) throw new Error(`no such account ${account}`);
      for (const [gear, n] of Object.entries(held)) {
        if (!instance.gear.some((g) => g.key === gear)) throw new Error(`no gear ${gear}`);
        a.gear[gear] = (a.gear[gear] ?? 0) + n;
      }
    },
    /** An award a character stands with, dated `at` (else now): what the season, a met demand or the Boss would have written. */
    award(character, trophy, o) {
      if (!characters.has(character)) throw new Error(`no such character ${character}`);
      if (!kindOf(trophy)) throw new Error(`no trophy ${trophy}`);
      const id = uuid();
      awards.push({ id, trophy, character, at: o?.at ?? now(), by: o?.by ?? 'season', line: o?.line ?? null, season: o?.by === undefined || o.by === 'season' ? 1 : null, move: o?.move ?? null, reversed: false });
      return id;
    },
    /** The outcome of the next Random Event roll that comes past the window and the day's most, in place of the draw; null is a roll that finds nothing. */
    nextEvent(event) { scripted.push(event); },
    eventsOn(on = true) { weightedEvents = on; },
    awardFailure(failure) {
      const id = uuid();
      awardFailures.push({ id, ...failure });
      return id;
    },
    retire(character) {
      const c = characters.get(character)!;
      /* As retire_character (0545): an open file closes as failed first, then the stay ends. */
      const stay = openStay(character);
      if (openFile(stay)) closeFile(character, 'failed');
      c.retiredAt = now();
      if (stay && stay.leave === null) stay.leave = { how: 'retired', act: null, at: c.retiredAt, order: ++order };
      // As retire_character does: a waiting Turn of a retired mask would never be applied.
      c.pending = null;
      c.outfit = [];
    },
    restore(character) {
      const c = characters.get(character)!;
      if (rosterFull(c.owner)) throw new Error('that player\'s roster is full');
      c.retiredAt = null;
    },
    thread(slug, character, title, body = '', o = {}) {
      const board = boards.find((b) => b.slug === slug);
      if (!board) throw new Error(`no board ${slug}`);
      if (character === null) {
        if (!board.isSystem) throw new Error('an Act with no character is on the staff board');
        const t = openThread(board.id, title, null, o.at);
        return { thread: t.id, act: systemAct(t.id, o, body).id };
      }
      /* A staff character has no player to act as: its opening is written as `staffPost` writes its posts. */
      if (characters.get(character)?.staff) {
        const t = openThread(board.id, title, null, o.at);
        return { thread: t.id, act: write({ character, kind: 'post', thread: t.id, payload: { body }, at: o.at }).id };
      }
      const made = accepted(asAt(ownerOf(character), o.at, () => startThread(slug, character, title, body)));
      return { thread: made.thread.id, act: made.act.id };
    },
    post(thread, character, body, o = {}) {
      if (character === null) return systemAct(thread, o, body).id;
      judging = o.unjudged !== true;
      try {
        return accepted(asAt(ownerOf(character), o.at, () => post(thread, character, body, o.quote ?? null))).id;
      } finally { judging = true; }
    },
    poll(post, draft, o = {}) {
      const on = acts.get(post);
      if (on === undefined || on.character === null || !isPost(on.kind)) throw new Error('a poll is on a post of a character');
      const problems = pollDraftProblems(draft, settings);
      if (problems.length > 0) throw new Error(`the seed was refused: ${problems[0]}`);
      return asAt(ownerOf(on.character), o.at, () => writePoll(on, on.character!, draft)).id;
    },
    ballot(character, poll, picks, o = {}) {
      return accepted(asAt(ownerOf(character), o.at, () => castBallot(poll, character, picks))).act.id;
    },
    edit(post, character, body, o = {}) {
      accepted(asAt(ownerOf(character), o.at, () => edit(post, character, body)));
      return edits(acts.get(post)!).at(-1)!.id;
    },
    react(account, character, act, kind) { accepted(as(account, () => react(act, character, kind))); },
    settle(o) {
      const at = o.at ?? now();
      if (o.turns !== false) {
        for (const c of characters.values()) {
          if (!c.pending) continue;
          /* The backstop (masks_change, 0074): a Turn never takes effect behind a reveal dated at or after the settlement's end. It
             waits for the next, due at the first it was passed over at. */
          if ([...acts.values()].some((a) => a.kind === 'unmask' && a.character === c.id && a.at >= at)) {
            c.pending.dueAt ??= at;
            continue;
          }
          c.history.push({ cls: c.pending.class, at, ...(c.pending.dueAt === undefined ? {} : { dueAt: c.pending.dueAt }), ...(c.pending.announced ? { announce: c.pending.announced.act } : {}) });
          c.pending = null;
        }
      }
      if (o.ledger !== undefined) settleLedger(at, o.ledger, o.sharesKept ?? true, o.wallet ?? {}, o.multiplier);
      for (const [account, change] of Object.entries(o.crowd ?? {})) recordWallet(account, at + APPLIED_AFTER, { settlement: settlements.length, kind: 'crowd', change, overflow: 0, floored: 0, balanceAfter: seeded(account).wallet, ref: null });
      for (const [account, balance] of Object.entries(o.wallet ?? {})) setWallet(account, balance);
      for (const [character, amount] of Object.entries(o.standings ?? {})) standingOf.set(character, amount);
      lastSettled = at;
      auraMultiplier = o.nextMultiplier ?? null;
    },
    season(s) {
      const number = s.number ?? Math.max(...seasons.map((x) => x.number)) + (seasons.some((x) => x.number === s.number) ? 0 : 1);
      const was = seasons.find((x) => x.number === number);
      const next: Season = { id: number, number, startsAt: iso(now()), endsAt: null, turnsThread: null, revealAct: null, ...was, ...s };
      if (was) seasons.splice(seasons.indexOf(was), 1, next);
      else seasons.push(next);
    },
    nextSettlementAt(at) { nextSettlement = at; },
    seqOf(act) {
      const seq = acts.get(act)?.seq;
      if (seq === null || seq === undefined) throw new Error(`no placed Act ${act}`);
      return seq;
    },
    views(thread, count) { views.set(thread, count); },
    legacyNumber(act) {
      const a = acts.get(act);
      if (!a || !(a.kind === 'card' || a.kind === 'set' || a.kind === 'spring')) throw new Error('only a play can keep a legacy place number');
      (a as { seq: number | null }).seq = threads.get(a.thread)!.nextSeq++;
      /* The number is the thread's greatest, so the Act joins the placed index at its end, as write() does. */
      const list = placedIndex.get(a.thread);
      if (list === undefined) placedIndex.set(a.thread, [a]); else list.push(a);
      lastPlacedAt.set(a.thread, Math.max(lastPlacedAt.get(a.thread) ?? -Infinity, a.at));
    },
    alert(account, a) {
      seeded(account);
      /* A card on yours and a card an admin ended are read from the Acts that make them, but for the subs no Act of the fake's derives: a drawing, an admin's end of a card on yours, a card refunded. */
      const subOnly = a.kind === 'cardOnYours' ? a.sub === 'drew' : a.kind === 'cardEnded' ? a.sub === 'onYours' || a.sub === 'refunded' : false;
      if (!isWritten(a.kind) || a.kind === 'quote' || ((a.kind === 'cardOnYours' || a.kind === 'cardEnded') && !subOnly)) throw new Error(`a ${a.kind} alert is read from the Acts that make it, not seeded`);
      if (!acts.has(a.act)) throw new Error('an alert is about an Act that exists');
      if (a.character !== undefined && characters.get(a.character)?.owner !== account) throw new Error('an alert concerns a character of the account\'s');
      const line = { account, kind: a.kind, sub: a.sub ?? null, act: a.act, character: a.character ?? null, at: a.at ?? now() };
      seededAlerts.push(line);
      send(`account:${account}`, 'alert', () => { for (const l of [...(accountListeners.get(account) ?? [])]) l.onAlert?.({ id: crypto.randomUUID(), kind: line.kind, sub: line.sub, act: line.act, character: line.character, at: iso(line.at) }); });
    },
    handover(h) {
      if (h.outgoing !== null && h.outgoing !== undefined) staffId(h.outgoing);
      staffId(h.boss);
      /* The handover's own staff thread (0437): titled by the instance's handoverThreadTitle, holding the outgoing Boss's farewell and then the arriving Boss's words, where the seed gives them. */
      const system = boards.find((b) => b.isSystem);
      if (!system) throw new Error('the instance has no System board');
      const when = h.at ?? now();
      const season = seasons.filter((x) => Date.parse(x.startsAt) <= when).sort((x, y) => y.number - x.number)[0] ?? seasons[0]!;
      const thread = openThread(system.id, instance.system.handoverThreadTitle.replace('{boss}', characters.get(staffId(h.boss))?.name ?? '').replace('{season}', String(season.number)), null, when).id;
      if (h.farewell !== undefined && h.outgoing != null) write({ character: staffId(h.outgoing), kind: 'post', thread, payload: { body: h.farewell }, at: when });
      if (h.arrival !== undefined) write({ character: staffId(h.boss), kind: 'post', thread, payload: { body: h.arrival }, at: when });
      handovers.push({ id: handovers.length + 1, cause: h.cause ?? 'rollover', outgoing: h.outgoing ?? null, boss: h.boss, at: h.at ?? now(), how: h.how ?? 'rotation', bossWas: h.bossWas ?? null, outgoingOffice: h.outgoingOffice ?? 'member',
        note: h.note ?? null, facts: { created: [], merged: [], closed: [], beats: [], moves: [], busiest: [], quietest: [], ...h.facts }, thread });
      /* A change of Boss is two items of news, as news_announce (0063) queues them: the one who left, where there was one, and the one who arrived. */
      const at = iso(h.at ?? now());
      if (h.outgoing != null && h.outgoing !== h.boss) {
        const left = { kind: 'seasonNews' as const, sub: 'bossLeft', act: null, at };
        send('reach', 'news', () => { for (const l of [...reachListeners]) l.onNews?.(left); });
      }
      if (h.outgoing !== h.boss) {
        const arrived = { kind: 'seasonNews' as const, sub: 'bossArrived', act: null, at };
        send('reach', 'news', () => { for (const l of [...reachListeners]) l.onNews?.(arrived); });
      }
      return thread;
    },
    update(u) {
      const wrote = writeUpdate(u.title, u.body, u.changes ?? [], u.at);
      if (!wrote.ok) throw new Error(`a seeded update is refused: ${wrote.error}`);
      return wrote.value.act;
    },
    contact(links) {
      const wrote = writeContact(links);
      if (!wrote.ok) throw new Error(`a seeded contact is refused: ${wrote.error}`);
    },
    cards(account, held) { seeded(account).cards = { ...held }; },
    retireCards(o) {
      const at = o?.at ?? stamp ?? now();
      for (const account of accounts.values()) {
        /* A back whose time passed unsprung is held (card_held), so it is a held copy here: settled into the hand before the count. */
        settleBacks(account);
        const took = (key: string, act: Id | null) => {
          const went = wentTo(key);
          if (!went) return null;
          return { went, act };
        };
        let refunded = 0;
        const move = (key: string, act: Id | null): void => {
          const t = took(key, act);
          if (!t) return;
          if ('refund' in t.went) { recordCard(account.id, at, { card: key, kind: 'withdrawn', act, price: t.went.refund }); refunded += t.went.refund; return; }
          recordCard(account.id, at, { card: key, kind: 'renamedOut', act, price: 0 });
          recordCard(account.id, at, { card: t.went.became, kind: 'renamedIn', act: null, price: 0 });
          account.cards[t.went.became] = (account.cards[t.went.became] ?? 0) + 1;
        };
        for (const key of Object.keys(account.cards)) {
          if (!wentTo(key)) continue;
          for (let n = account.cards[key]!; n > 0; n--) move(key, null);
          delete account.cards[key];
        }
        for (const [set, f] of faceDown) {
          if (f.account !== account.id || f.sprung !== null || f.takenBack !== undefined || f.endsAt <= at || f.moved === true || !wentTo(f.card)) continue;
          const was = f.card;
          move(was, set);
          f.moved = true;
        }
        withdrawal(account, refunded, at);
      }
    },
    wallet(account, balance) { setWallet(account, balance); },
    invite(account, o) {
      if (!accounts.has(account)) throw new Error(`no such account ${account}`);
      const at = o?.at ?? now();
      const id = invites.length + 1;
      /* A used invite's user is an account; the seed has none to name, so the owner stands in (nothing reads who). */
      invites.push({ id, owner: account, code: newCode(id), createdAt: at, issuedAt: at, usedBy: o?.used === true ? account : null });
      return id;
    },
    buy(account, card, o) {
      const slot = machine().find((m) => 'card' in m.item && m.item.card === card);
      accepted(asAt(account, o?.at, () => (slot ? buyCard(slot) : refuse(`the machine has no slot for card ${card}`))));
    },
    slot(item, change) {
      const rec = slotRecs.find((r) => ('card' in item ? 'card' in r.item && r.item.card === item.card : 'pack' in r.item && r.item.pack === item.pack));
      if (!rec) throw new Error(`the machine has no slot for ${JSON.stringify(item)}`);
      if (change.availability) rec.availability = change.availability;
      if (change.price !== undefined) rec.price = change.price;
      if (change.move !== undefined) rec.move = change.move;
    },
    turn(character, to, o) { accepted(as(ownerOf(character), () => turn(character, to, o?.loudness ?? 'silent', o?.showFrom ?? false, o?.showTo ?? false, o?.thread))); },
    estimate(account, e) {
      const a = accounts.get(account)!;
      a.estimate = { entries: e.entries ?? [], lines: e.lines ?? [], crowd: e.crowd ?? null };
    },
    reveal(character, thread, o = {}) {
      const c = characters.get(character)!;
      const at = o.at ?? now();
      return write({ character, kind: 'unmask', thread, payload: { class: o.class ?? classAt(c, at), message: o.message ?? '', via: o.via ?? 'act' }, at }).id;
    },
    announceTurn(character, thread, o = {}) {
      if (o.since === undefined) {
        const payload: Record<string, unknown> = { what: 'turn' };
        if (o.was !== undefined) payload.was = o.was;
        if (o.class !== undefined) payload.class = o.class;
        return write({ character, kind: 'announce', thread, payload, at: o.at }).id;
      }
      const turned: Record<string, unknown> = { character, name: characters.get(character)!.name, loudness: 'announced', was: o.was, since: o.since };
      if (o.was === undefined) delete turned.was;
      return systemAct(thread, { at: o.at, kind: 'tally', payload: { turns: [turned] } }, '').id;
    },
    announce(character, what, o = {}) {
      return rosterAct(character, what, o);
    },
    debutHistory(character, o = {}) {
      return rosterAct(character, 'debut', o);
    },
    rosterEntry(post, turns, o = {}) {
      if (!acts.has(post)) throw new Error(`no such Act ${post}`);
      rosterNews.push({ post, turns, count: o.count ?? turns.length, at: o.at ?? now() });
    },
    seasonResults(season, rows, o = {}) {
      if (results.has(season)) throw new Error(`season ${season}'s results are written once, as the season ended`);
      results.set(season, { at: o.at ?? now(), rows: rows.map((r) => ({ character: r.character, name: r.name ?? characters.get(r.character)?.name ?? '', place: r.place, standing: r.standing, shown: r.shown ?? [] })) });
    },
    tally(act, counts) {
      if (!acts.has(act)) throw new Error(`no such Act ${act}`);
      for (const [kind, n] of Object.entries(counts)) for (let i = 0; i < n; i++) reactions.push({ act, account: '', character: '', kind });
    },
    staff(key, name, office, o) {
      if ([...characters.values()].some((c) => c.staff?.key === key)) throw new Error(`staff member ${key} exists`);
      const at = o?.at ?? now();
      const c: CharRec = {
        id: uuid(), owner: '', name, createdAt: at, debutedAt: o?.debuted === false ? null : at, retiredAt: null, history: [{ cls: '', at }], pending: null, presenceHidden: false,
        title: o?.title ?? '', signature: o?.signature ?? '', pipStyle: options.instance.pipStyles[0]?.key ?? 'default',
        pronouns: o?.pronouns ?? options.instance.system.roster.find((r) => r.key === key)?.pronouns ?? settings.pronouns,
        square: null, portrait: null, squareFrame: null, portraitFrame: null, portraitTallness: null, outfit: [], shown: [], staff: { key, office },
      };
      characters.set(c.id, c);
      return c.id;
    },
    staffSession(key, session) {
      staffId(key);
      staffSessions.push({ staff: key, ...session });
    },
    career(key, career) {
      staffId(key);
      careers.set(key, career);
    },
    crowdDay(key, d) {
      staffId(key);
      const counts = { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0, ...d.counts };
      const outcome = d.outcome ?? 'written';
      const rows = staffCrowds.get(key) ?? [];
      rows.push({ slot: d.slot, counts, outcome, stance: outcome === 'written' ? d.stance ?? 'listen' : null, about: d.about ?? null, reason: outcome === 'written' ? d.reason ?? null : null });
      staffCrowds.set(key, rows);
    },
    staffProfile(key, p) {
      staffId(key);
      staffProfiles.push({ key, at: p.at ?? now(), interests: [...(p.interests ?? [])], favorites: [...(p.favorites ?? [])], mood: p.mood ?? '', signature: p.signature ?? '' });
    },
    stickyPin(thread, o) {
      if (!core.thread(thread)) throw new Error('no such thread');
      /* The latest event wins: a thread pinned again has one entry, at the new time. */
      const had = staffPins.findIndex((p) => p.thread === thread);
      if (had >= 0) staffPins.splice(had, 1);
      staffPins.push({ thread, at: o?.at ?? now() });
    },
    staffPost(staff, thread, body, o) {
      if (!threads.has(thread)) throw new Error(`no such thread ${thread}`);
      if (!characters.get(staff)?.staff) throw new Error('only a staff character posts as staff');
      const [target, ...also] = typeof o?.answers === 'string' ? [o.answers] : o?.answers ?? [];
      const written = write({ character: staff, kind: 'post', thread, ...(target === undefined ? {} : { target }), payload: { body, ...(o?.ruling ? { ruling: o.ruling.verdict, apology: o.ruling.apology } : {}) }, at: o?.at });
      if (also.length > 0) {
        alsoAnswered.set(written.id, also);
        noteHidden(written);
      }
      return written.id;
    },
    setOffice(staff, office) {
      const c = characters.get(staffId(staff));
      if (!c?.staff) throw new Error(`no staff member ${staff}`);
      c.staff = { ...c.staff, office };
    },
    trophyMove(staff, m) {
      const at = m.at ?? now();
      return write({
        character: staffId(staff), kind: 'move', thread: moveThread('awardTrophy', { character: m.character, trophy: m.trophy }, at),
        payload: { kind: 'awardTrophy', office: 'boss', body: m.body ?? 'Behold, a trophy.', params: { character: m.character, trophy: m.trophy }, expires_at: iso(at + 3 * DAY) }, at,
      }).id;
    },
    groupMove(staff, m) {
      const at = m.at ?? now();
      const held = characters.get(staffId(staff))?.staff?.office;
      const office = m.office === undefined ? (held === 'boss' || held === 'mod' ? held : null) : m.office;
      const board = m.board === undefined ? undefined : boards.find((b) => b.slug === m.board)?.id;
      if (m.board !== undefined && !board) throw new Error(`no board ${m.board}`);
      return write({
        character: staffId(staff), kind: 'move', thread: moveThread('conferGroup', { character: m.character, group: m.group, ...(board ? { board } : {}) }, at),
        payload: {
          kind: 'conferGroup', ...(office ? { office } : {}), body: m.body ?? 'You have been moved.', params: { character: m.character, group: m.group, ...(board ? { board } : {}) },
          ...(m.demand === false ? {} : { demand: { kind: 'apologyAccepted', params: {} } }), ...(m.expiresAt === null ? {} : { expires_at: iso(m.expiresAt ?? at + 3 * DAY) }),
        }, at,
      }).id;
    },
    apology(character, move, state = 'pending', o) {
      const m = acts.get(move);
      if (!m || m.kind !== 'move') throw new Error(`no such move ${move}`);
      const at = o?.at ?? now();
      const t = openThread(threads.get(m.thread)!.board, 'An apology', move, at);
      const written = write({ character, kind: 'spin', thread: t.id, target: move, payload: { title: 'An apology', body: 'I am sorry.' }, at });
      apologies.push({ move, apology: written.id, character, state, at });
      return written.id;
    },
    move(staff, m) {
      const at = m.at ?? now();
      const boss = staffId(staff);
      const demand = moveDemand(m);
      const id = write({
        character: boss, kind: 'move', thread: moveThread(m.lasting?.kind ?? 'renameBoard', m.lasting ? lastingParams(m.lasting.params) : moveParams(m), at, m.bundle?.id),
        payload: m.lasting
          ? { kind: m.lasting.kind, body: m.body ?? 'It is done.', params: lastingParams(m.lasting.params), ...slotStamp(m.lasting.kind, m.lasting.params) }
          : { kind: 'renameBoard', body: m.body ?? 'This board has a new name.', params: moveParams(m), ...(demand ? { demand } : {}), expires_at: iso(m.expiresAt ?? at + 3 * DAY) }, at,
      }).id;
      if (m.uncounted) uncounted.add(id);
      if (m.bundle) queue.push({ id: queue.length + 1, staff, ...(m.lasting ? { lasting: { kind: m.lasting.kind, params: lastingParams(m.lasting.params) } } : {}), bundle: { id: m.bundle.id, name: m.bundle.name, role: m.bundle.role ?? null }, move: m, why: 'it seemed time', goLiveAt: at, failure: null, heldAt: null, landed: id });
      return id;
    },
    endMove(act, end) {
      const a = acts.get(act);
      if (!a || a.kind !== 'move') throw new Error(`no such move ${act}`);
      if (moveEnds.has(act)) throw new Error('that move has ended');
      const at = end.at ?? now();
      const by = end.by ?? (end.why === 'reversed' ? 'admin' : end.why === 'overturned' ? 'appeal' : end.why === 'superseded' ? 'boss' : end.why === 'spent' ? 'handover' : 'tick');
      moveEnds.set(act, { why: end.why, by, at });
      const ended = write({ character: null, kind: 'move_end', thread: a.thread, target: act, payload: endPayload(a, end.why, by), at });
      sendSelfFor(ended);
      return ended.id;
    },
    queueSuccessor(staff, boss, o) {
      staffId(staff);
      const rec: QueueRec = { id: queue.length + 1, staff, successor: boss, move: { board: '', name: '' }, why: o.why ?? 'it has the stamina', goLiveAt: o.goLiveAt, failure: null, heldAt: null, landed: null };
      queue.push(rec);
      return rec.id;
    },
    keepMove(act, staff, o) {
      const a = acts.get(act);
      if (!a || a.kind !== 'move') throw new Error(`no such move ${act}`);
      moveKeeps.set(act, staff);
      return write({ character: staffId(staff), kind: 'move_keep', thread: a.thread, target: act, payload: {}, at: o?.at }).id;
    },
    board(slug, name, description = `About ${name}`) {
      if (boards.some((x) => x.slug === slug)) throw new Error(`there is a board ${slug} already`);
      boards.push({ id: boardUuid(), slug, name, description, isSystem: false, moveAct: null });
    },
    moveThread(thread, slug, o) {
      const t = threads.get(thread);
      const to = boards.find((b) => b.slug === slug || b.id === slug);
      if (!t || !to) throw new Error(`cannot move ${thread} to ${slug}`);
      const from = t.board;
      departures.push({ thread, origin: from, to: to.id, at: o?.at ?? now() });
      t.board = to.id;
      if (from !== to.id && listed(t)) sendMoved(t, from, o?.at ?? now());
    },
    closeBoard(slug, how) {
      const b = boards.find((x) => x.slug === slug || x.id === slug);
      if (!b) throw new Error(`no board ${slug}`);
      const into = 'mergedInto' in how ? boards.find((x) => x.slug === how.mergedInto || x.id === how.mergedInto) : boards.find((x) => !x.isSystem && !isClosed(x) && x.id !== b.id && ('fallback' in how && how.fallback ? x.slug === how.fallback : true));
      if (!into) throw new Error('no board for its threads to go to');
      closedBoards.set(b.id, 'mergedInto' in how ? { mergedInto: into.id, fallback: null } : { mergedInto: null, fallback: into.id });
      let moved = 0;
      for (const t of threads.values()) if (t.board === b.id) { t.board = into.id; moved += 1; }
      /* More than 50 threads at once: no per-thread events, only `changed` on each of the two boards (0455). */
      if (moved > 50) for (const id of [b.id, into.id]) send(`board:${id}`, 'changed', () => { for (const l of [...(boardListeners.get(id) ?? [])]) l.onChanged?.(); });
    },
    queueMove(staff, m) {
      staffId(staff);
      const lasting = m.lasting === undefined ? undefined : { kind: m.lasting.kind, params: lastingParams(m.lasting.params) };
      const rec: QueueRec = { id: queue.length + 1, staff, ...(lasting ? { lasting } : {}), ...(m.bundle ? { bundle: { id: m.bundle.id, name: m.bundle.name, role: m.bundle.role ?? null } } : {}), ...(m.waitsOn ? { waitsOn: m.waitsOn } : {}), move: m, why: m.why ?? 'it seemed time', goLiveAt: m.goLiveAt, failure: m.failure ?? null, ...(m.refusal ? { refusal: m.refusal } : {}), heldAt: null, landed: null };
      queue.push(rec);
      return rec.id;
    },
    holdQueued(id, at) {
      const q = queue.find((x) => x.id === id);
      if (!q) throw new Error(`no queued move ${id}`);
      q.heldAt = at ?? now();
    },
    avatar(character, urls) {
      const c = characters.get(character)!;
      if (urls.square !== undefined) c.square = urls.square;
      if (urls.portrait !== undefined) c.portrait = urls.portrait;
    },
    card(character, target, card, o) {
      const on = acts.get(target);
      if (!on) throw new Error(`no such Act ${target}`);
      const payload: Record<string, unknown> = { card };
      if (o?.message !== undefined) payload.message = o.message;
      if (o?.layer !== undefined) payload.layer = o.layer;
      if (o?.config !== undefined) payload.config = o.config;
      /* The tokens a card that writes bought are the play's own fact (play_card writes them with the play): given, else what its rules say of the configuration against the settings of the seed. */
      const bought = o?.tokens ?? instance.cards.find((c) => c.key === card)?.writes?.tokens((o?.config ?? {}) as never, settings);
      if (bought !== undefined && Number.isSafeInteger(bought) && bought >= 1) payload.tokens = bought;
      /* A play a trap caught names its set, and takes no layer; a Use carries its end (0054). */
      if (o?.caught !== undefined) { payload.caught = o.caught; delete payload.layer; }
      if (o?.spring !== undefined) payload.spring = o.spring;
      /* The key the server drew for the play (`CardRules.draws`), as play_card stores it. */
      if (o?.drawn !== undefined) payload.drawn = o.drawn;
      if (o?.ends !== undefined) payload.ends = o.ends;
      /* A play that is over when it lands (a heart): it carries no end and takes no place on the post (play_card writes `instant`). */
      if (o?.instant === true) payload.instant = true;
      /* A play of a drive card joins the post's open drive, or opens one named by its own id (place_cast, 0153). */
      const driveRules = instance.cards.find((c) => c.key === card);
      /* A given id is the play's own (a test that needs to know it before the play exists); one in use is refused. */
      if (o?.id !== undefined && acts.has(o.id)) throw new Error(`an Act ${o.id} already exists`);
      const seededId = o?.id ?? uuid();
      const drive = o?.caught === undefined && driveRules ? driveOf(driveRules, target, seededId, o?.at) : undefined;
      if (drive !== undefined) payload.drive = drive;
      /* A paid play is refused before its Act is written, as play_card refuses before it writes; the hand is the seed's to set (`cards`). */
      if (o?.paid !== undefined) {
        if (!Number.isInteger(o.paid) || o.paid < 0) throw new Error(`a price is a whole amount, at least zero, not ${o.paid}`);
        const short = covers(seeded(ownerOf(character)), o.paid);
        if (short) accepted(short);
      }
      /* A staff character's play has no owner to act as (staff_play_card writes it as The System): it is written as itself, at `at`. */
      const written = characters.get(character)?.staff
        ? write({ id: seededId, character, kind: 'card', thread: on.thread, target, payload, at: o?.at })
        : asAt(ownerOf(character), o?.at, () => write({ id: seededId, character, kind: 'card', thread: on.thread, target, payload }));
      if (o?.unrecorded) moments.delete(written.id);
      if (o?.paid !== undefined) {
        const account = seeded(ownerOf(character));
        stamp = written.at;
        try { spend(account, o.paid, 'play', written.id); } finally { stamp = null; }
        recordCard(account.id, written.at, { card, kind: 'played', act: written.id, price: o.paid });
      }
      if (o?.live) sendAct(written);
      return written.id;
    },
    reach(character, reach, target, card, o) {
      const rules = instance.cards.find((c) => c.key === card);
      const at = o?.at ?? stamp ?? now();
      let thread: Id;
      let on: Id | null;
      if (reach === 'character') {
        const from = o?.post ? acts.get(o.post) : undefined;
        if (!from || from.character !== target) throw new Error('a character play is played from one of its posts');
        thread = from.thread; on = from.id;
      } else if (reach === 'thread') {
        thread = target; on = [...acts.values()].find((a) => a.thread === target && a.seq === 1)?.id ?? null;
      } else {
        /* A board card is written in a thread on its board (0438): the one given, else the board's first. */
        const home = o?.thread ?? [...threads.values()].find((t) => t.board === target && t.id !== updatesThreadId)?.id;
        if (home === undefined) throw new Error(`a board play needs a thread on its board: seed one on ${target} or pass \`thread\``);
        thread = home; on = null;
      }
      const bound = span(settings.reachLasts[reach]);
      const endsAt = o?.ends ?? at + Math.min(rules?.lasts ? span(rules.lasts) : bound, bound);
      const written = asAt(ownerOf(character), at, () => write({ character, kind: 'card', thread, target: on, at, payload: { card, message: o?.message ?? '', config: o?.config ?? {}, reach, [reach]: target, ...(reach === 'board' ? { targetName: boards.find((b) => b.id === target)?.name ?? null } : {}), ends: iso(endsAt) } }));
      reachPlays.set(written.id, { reach, target, endsAt });
      if (o?.unrecorded) moments.delete(written.id);
      if (o?.live) { sendAct(written); sendReach(written); }
      return written.id;
    },
    set(character, target, card, o) {
      const on = acts.get(target);
      if (!on) throw new Error(`no such Act ${target}`);
      if (on.character !== character) throw new Error('a card is set face down on a post of its own author\'s');
      const written = asAt(ownerOf(character), o?.at, () => write({ character, kind: 'set', thread: on.thread, target, payload: {} }));
      faceDown.set(written.id, { account: ownerOf(character), card, post: target, endsAt: o?.endsAt ?? written.at + span(settings.setLasts), sprung: null });
      return written.id;
    },
    spring(set, o) {
      const f = faceDown.get(set);
      const back = acts.get(set);
      if (!f || !back) throw new Error(`no such card set face down ${set}`);
      const rules = instance.cards.find((c) => c.key === f.card);
      /* A Move springs on a quote, and a set card on its own trigger (a cast, or a visit). */
      const trigger = o?.trigger ?? (rules && kindOfPlay(rules) === 'cast' ? 'quote' : rules?.trap?.trigger.on ?? 'cast');
      const written = asAt(f.account, o?.at, () => write({
        character: back.character, kind: 'spring', thread: back.thread, target: f.post,
        payload: { card: f.card, trigger, did: trigger === 'quote' ? 'landed' : trigger === 'visit' ? 'ended' : 'caught', set, ...(o?.by ? { by: o.by } : {}), ...(o?.caught ? { by: o.caught, caught: o.caught } : {}) },
      }));
      f.sprung = written.id;
      return written.id;
    },
    loseNextAnswer(went) { losing = { went }; },
    failNextRead(kind) { failing = kind; },
    offline(on) { off = on; },
    visit(mod, post, o) {
      const p = acts.get(post);
      if (!p || (p.kind !== 'post' && p.kind !== 'spin')) throw new Error(`no such post ${post}`);
      if (!characters.get(mod)?.staff) throw new Error('only a staff character visits');
      const at = o?.at ?? now();
      const ch = o?.challenge ?? { kind: 'distraction' as const };
      const id = write({
        character: mod, kind: 'visit', thread: p.thread, target: post, at,
        payload: {
          charges: (o?.charges ?? [{}]).map((c) => ({ rule: c.rule ?? 'Rule 2: No double posting', rule_number: c.ruleNumber === undefined ? 2 : c.ruleNumber, band: c.band ?? 'minor', cause: c.cause ?? 'rule', about_act: post })),
          ends_at: iso(at + (o?.endsInMs ?? 3 * 3_600_000)), line: o?.line ?? 'Routine inspection.',
          challenge: ch.kind === 'quiz' ? { kind: 'quiz', question_index: 0, ...('pending' in ch ? { pending: true } : {}) } : ch.kind === 'bribe' ? { kind: 'bribe', price: ch.price } : { kind: 'distraction' },
        },
      }).id;
      if (ch.kind === 'quiz' && !('pending' in ch)) visitQuizzes.set(id, { question: ch.question, choices: ch.choices, answer: ch.answer });
      return id;
    },
    seen(persona, post, o) {
      const who = characters.get(persona)?.staff;
      if (!who || who.office === 'developer' || who.office === 'anonymous' || who.office === 'agency') throw new Error('a seen mark is a persona\'s Act');
      if (who.office === 'benched' || who.office === 'waiting') throw new Error(`a ${who.office} persona writes nothing`);
      const p = acts.get(post);
      if (!p || !(p.kind === 'post' || (p.kind === 'spin' && p.seq === 1)) || characters.get(p.character!)?.staff) throw new Error('a seen mark is on a player\'s post, in its thread');
      const written = write({ character: persona, kind: 'seen', thread: p.thread, target: post, at: o?.at, payload: {} });
      if (o?.live) sendAct(written);
      return written.id;
    },
    staffRequest(staff, post, o) {
      const who = [...characters.values()].find((c) => c.staff?.key === staff);
      if (!who || !acts.get(post)) throw new Error(`no such staff member ${staff} or post ${post}`);
      staffRequests.push({ request: post, staff: who.id, ruling: o.ruling, by: o.by ?? 'mod', moveKind: o.ruling === 'fulfill' ? o.moveKind ?? 'moveThread' : null, ruled: o.ruled ?? null, lapsed: o.lapsed === true, at: o.at ?? now() });
    },
    concession(visit, body) {
      if (acts.get(visit)?.kind !== 'visit') throw new Error(`no such visit ${visit}`);
      writtenConcessions.set(visit, body);
    },
    stockConcessions(staff, lines) { stockLines.set(staff, [...lines]); },
    outcomePost(visit, post, kind = 'intercepted', about) {
      const v = acts.get(visit);
      if (v?.kind !== 'visit' || !acts.has(post)) throw new Error(`no such visit ${visit} or post ${post}`);
      const end = [...acts.values()].find((a) => a.kind === 'visit_end' && a.target === visit);
      outcomePosts.set(visit, [...(outcomePosts.get(visit) ?? []), { kind, about: about ?? end?.id ?? visit, post }]);
    },
    visitEnd(visit, e) {
      const v = acts.get(visit);
      if (!v || v.kind !== 'visit') throw new Error(`no such visit ${visit}`);
      const ended = write({ character: null, kind: 'visit_end', thread: v.thread, target: visit, at: e.at, payload: { visit_act: visit, outcome: e.outcome, ...(e.by ? { by_act: e.by } : {}), line: e.line ?? '' } });
      /* file_visit: a filing posts its line at once, as the Mod, quoting the visited post. */
      if (e.outcome === 'filed' && e.unposted !== true) postOutcome(v, 'filed', ended.id, v.character, e.line, v.target);
      return ended.id;
    },
    report(character, post, reason, o) {
      const p = acts.get(post);
      if (!p) throw new Error(`no such post ${post}`);
      return write({ character, kind: 'report', thread: p.thread, target: post, at: o?.at, payload: { reason } }).id;
    },
    verdict(report, mod, verdict, o) {
      const r = acts.get(report);
      if (!r || r.kind !== 'report') throw new Error(`no such report ${report}`);
      return write({ character: mod, kind: 'report_verdict', thread: r.thread, target: report, at: o?.at, payload: { report_act: report, verdict, line: o?.line ?? '', ...(o?.visit ? { visit_act: o.visit } : {}) } }).id;
    },
    infraction(visit, o) {
      const v = acts.get(visit);
      const post = v?.target ? acts.get(v.target) : undefined;
      if (!v || v.kind !== 'visit' || !post) throw new Error(`no such visit ${visit}`);
      /* Filed by its visit, so dated by the visit's own clock: a visit seeded on any clock keeps its infraction's two weeks on that same clock. */
      const at = o?.at ?? v.at;
      /* file_visit (0361): the oldest live fall on the post, not caught or ended, that no infraction names yet; the filing is the fall caster's. */
      const fall = [...acts.values()].filter((a) => a.kind === 'card' && a.target === post.id && a.payload.caught === undefined && onPost(a) && !over(a.id)
        && instance.cards.find((c) => c.key === a.payload.card)?.discipline?.kind === 'fall' && !spentPlays().has(a.id)).sort((x, y) => x.at - y.at || x.order - y.order)[0];
      const filed = write({
        character: null, kind: 'infraction', thread: v.thread, at,
        payload: { character: fall ? fall.character : post.character, ...(fall ? { fall_play: fall.id, fall_for: post.character } : {}), band: o?.band ?? 'minor', points: o?.points ?? 2, rule_number: o?.ruleNumber === undefined ? 2 : o.ruleNumber, about_act: post.id, visit_act: visit, staff: (v.character ? characters.get(v.character)?.staff?.key : undefined) ?? 'seed', expires_at: iso(o?.expiresAt ?? at + 14 * 86_400_000) },
      });
      sendSelfFor(filed);
      return filed.id;
    },
    appeal(character, infraction, plea, o) {
      const i = acts.get(infraction);
      if (!i || (i.kind !== 'infraction' && i.kind !== 'ban' && !(i.kind === 'move' && i.payload['kind'] === 'conferGroup'))) throw new Error(`no such infraction ${infraction}`);
      return write({ character, kind: 'appeal', thread: i.thread, target: infraction, at: o?.at, payload: { plea } }).id;
    },
    ruling(appeal, mod, verdict, o) {
      const a = acts.get(appeal);
      if (!a || a.kind !== 'appeal') throw new Error(`no such appeal ${appeal}`);
      const ruled = write({ character: mod, kind: 'appeal_ruling', thread: a.thread, target: appeal, at: o?.at, payload: { appeal_act: appeal, verdict, line: o?.line ?? '', ...(o?.until !== undefined ? { until: iso(o.until) } : {}) } });
      sendSelfFor(ruled);
      return ruled.id;
    },
    relief(play, infraction, points) {
      if (acts.get(play)?.kind !== 'card') throw new Error(`no such card play ${play}`);
      if (acts.get(infraction)?.kind !== 'infraction') throw new Error(`no such infraction ${infraction}`);
      if (!Number.isInteger(points) || points < 1) throw new Error('a relief takes at least one point');
      warnReliefs.push({ play, infraction, points });
      sendSelf(characters.get(selfCharacter(acts.get(infraction)!.payload['character']) ?? '')?.owner);
    },
    lift(play, ban) {
      if (acts.get(play)?.kind !== 'card') throw new Error(`no such card play ${play}`);
      if (acts.get(ban)?.kind !== 'ban') throw new Error(`no such ban ${ban}`);
      banLifts.push({ play, ban });
      sendSelf(characters.get(selfCharacter(acts.get(ban)!.payload['character']) ?? '')?.owner);
    },
    ban(character, until, o) {
      const inf = o?.infraction ? acts.get(o.infraction) : [...acts.values()].filter((a) => a.kind === 'infraction' && a.payload.character === character).sort((x, y) => y.at - x.at)[0];
      if (!inf) throw new Error('a ban follows an infraction that filled the bar');
      const at = o?.at ?? now();
      const banned = write({ character: null, kind: 'ban', thread: inf.thread, at, payload: { character, days: o?.days ?? 1, until: iso(until), infraction_act: inf.id, season: 1 } });
      sendSelfFor(banned);
      return banned.id;
    },
    donation(character, drive, amount, o) {
      const d = acts.get(drive);
      if (!d || d.kind !== 'card') throw new Error(`no such drive ${drive}`);
      const arrives = o?.arrives ?? amount;
      return write({ character, kind: 'donation', thread: d.thread, target: drive, at: o?.at, payload: { amount, overhead: amount - arrives, arrives } }).id;
    },
    draw(character, wall, o) {
      const w = acts.get(wall);
      if (!w || w.kind !== 'card') throw new Error(`no such wall ${wall}`);
      return write({ character, kind: 'draw', thread: w.thread, target: wall, at: o?.at, payload: { strokes: [{ width: 0.01, points: [[0.1, 0.1]] }], cells: '0'.repeat(10_000) } }).id;
    },
    pollClose(poll, o) {
      const p = acts.get(poll);
      if (!p || p.kind !== 'poll') throw new Error(`no such poll ${poll}`);
      return write({ character: null, kind: 'poll_close', thread: p.thread, target: poll, at: o?.at, payload: { by: 'admin' } }).id;
    },
    cardEnd(play, o) {
      const p = acts.get(play);
      if (!p || p.kind !== 'card') throw new Error(`no such card play ${play}`);
      const ended = write({ character: null, kind: 'card_end', thread: p.thread, target: play, at: o?.at, payload: {} });
      sendSelfFor(ended);
      return ended.id;
    },
    judging(answers) {
      if (answers.report) judged.report = answers.report;
      if (answers.appeal) judged.appeal = answers.appeal;
      if (answers.meanwhile) meanwhile = answers.meanwhile;
    },
    text(play, version, result, o) {
      const k = acts.get(play);
      if (!k || !writingPlay(k)) throw new Error(`no such writing play ${play}`);
      if (!acts.has(version)) throw new Error(`no such version ${version}`);
      /* A play that is over (an admin ended it, or its first generation failed and it was refunded) makes no text: a late finish writes nothing (finish_card_write, 0149). */
      if (over(play)) return;
      const job = jobs.get(play);
      texts.push({ play, version, text: 'text' in result ? result.text : null, at: now(), order: ++order });
      if (job && job.version === version) jobs.delete(play);
      /* finish_card_write (0149): a failure with no newer job waiting, for a play that never made a text, refunds it, and the play is over. */
      if (!('text' in result) && !jobs.has(play) && !texts.some((t) => t.play === play && t.text !== null) && !reversedPlays.has(play)) untakenPlays.add(play);
      if (o?.quiet) return;
      send(`thread:${k.thread}`, 'card_text', () => { for (const l of [...(threadListeners.get(k.thread) ?? [])]) l.onText?.(play, version); });
    },
    piece(play, version, sofar, o) {
      const k = acts.get(play);
      const job = jobs.get(play);
      if (!k || !job || job.version !== version || over(play)) throw new Error(`no waiting job for play ${play} at version ${version}`);
      if (!sofar.startsWith(job.sofar ?? '')) throw new Error(`the words so far of play ${play} only grow`);
      job.sofar = sofar;
      if (o?.quiet) return;
      send(`thread:${k.thread}`, 'card_text', () => { for (const l of [...(threadListeners.get(k.thread) ?? [])]) l.onText?.(play, version); });
    },
    effect(thread, play) {
      const savedAt = iso(now());
      send(`thread:${thread}`, 'effect', () => { for (const l of [...(threadListeners.get(thread) ?? [])]) l.onEffect?.(play, savedAt); });
    },
  };

  const built = Object.assign(api, {
    closeFile,
    signInAs(account: Id | null) {
      if (account === null) return setSession({ email: null, account: null });
      const a = accounts.get(account);
      if (!a) throw new Error(`no such account ${account}`);
      setSession({ email: a.email, account });
    },
    emailOf: (account: Id) => accounts.get(account)!.email,
    lastNext: () => lastNextAsked,
    setLinks: (page: LinksPage | null) => { links = page; },
    describePicture: (address: string, told: PictureWords) => { described.set(address, told); },
    clock: { now, advance: (ms: number) => { offset += ms; } },
    broadcast: {
      log,
      reachListeners: () => reachListeners.size,
      holdJoins() { joinsHeld = true; },
      join() {
        joinsHeld = false;
        let joined = 0;
        for (const join of waiting.splice(0)) if (join()) joined++;
        return joined;
      },
      rejoin() {
        for (const l of [...threadListeners.values()].flatMap((set) => [...set])) l.onJoined?.();
        for (const l of [...reachListeners]) l.onJoined?.();
      },
      echoAnswers(on: boolean) { echoing = on; },
      hold() { held ??= []; },
      flush(o: { reverse?: boolean; twice?: boolean } = {}) {
        const batch = held ?? [];
        held = null;
        for (const deliver of o.reverse ? [...batch].reverse() : batch) {
          queueMicrotask(deliver);
          if (o.twice) queueMicrotask(deliver);
        }
        return batch.length;
      },
    },
    seed,
    marker: FAKE_BACKEND_MARKER,
    connectionsOf: (account: Id) => connections.filter((c) => c.account === account).map(({ provider, subject }) => ({ provider, subject })),
  });
  /* A getter, which Object.assign would have read once and frozen. */
  Object.defineProperty(built, 'lastDoor', { get: () => lastDoorAsked, enumerable: true });
  return built;
}
