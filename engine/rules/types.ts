/**
 * The types every instance implements, and the shapes the settlement reads.
 *
 * The engine is written against `Instance` and never names one: an instance's classes,
 * cards, reactions, settings and board seed arrive through this interface, handed to the
 * engine by the composition root (supabase/functions/). See CLAUDE.md, "KayfaBB never knows
 * which instance it runs".
 *
 * Aura is an integer count of hundredths of an orb wherever it is stored or returned. Times
 * are epoch milliseconds.
 */
import type { ReadySprite } from '../system/canvas.ts';
import type { GroupsContent } from './groups.ts';
import type { BeyondPost, CardRules, Rarity } from './cards.ts';
import type { PackRules, SlotSeed } from './packs.ts';
import type { EventLine, GearRules, TrophyCatalog } from './cosmetics.ts';
import type { Pace } from '../system/summons.ts';
import type { StockLineKey } from '../system/stock.ts';
import type { Duty } from '../system/duties.ts';
import type { HintSettings } from './hints.ts';
import type { AlertKind } from './alerts.ts';
import type { PhaseName, PhaseOverrides, PhaseSettings } from '../system/phases.ts';
import type { Condition, Due } from '../system/conditions.ts';
import type { PostingOffice, SettingTrigger } from '../system/pool.ts';
import type { PronounSet } from './pronouns.ts';
import type { ProviderKey } from './providers.ts';
import type { Calendar } from '../system/calendar.ts';

export type { PronounSet };

/** Where a reaction sits on the two axes the classes read: how excited, how positive. */
export type Quadrant = 'excitedPositive' | 'excitedNegative' | 'calmPositive' | 'boredNegative';

export const QUADRANTS: readonly Quadrant[] = ['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'];

/** One reaction a player can leave: its stable key, the emoji shown, its quadrant. */
export interface ReactionKind {
  readonly key: string;
  readonly emoji: string;
  readonly quadrant: Quadrant;
  /** A retired kind is no longer offered: a player cannot leave it, and the Acts that hold it keep it, scored and drawn as before. */
  readonly retired?: true;
}

/** One secret emoji as the rules see it: the codeword's hash (never the codeword), its name, and the quadrant it scores in. */
export interface SecretEmoji { readonly hash: string; readonly name: string; readonly quadrant: Quadrant }

/** A card's alignment: Sweet enhances, Salty defuses, Pepperoni depends on context. */
export type Alignment = 'sweet' | 'salty' | 'pepperoni';

export const ALIGNMENTS: readonly Alignment[] = ['sweet', 'salty', 'pepperoni'];

/** Aura, in hundredths of an orb. */
export type Hundredths = number;

/** A length of time in calendar units, so "3 months" stays three months in SQL too. */
export interface Span {
  /** Minutes only where a setting says it takes them (editGrace, presenceWindow, hints.window); a window, a season and a cooldown count days or more. */
  readonly unit: 'minute' | 'hour' | 'day' | 'week' | 'month';
  readonly count: number;
}

/** The posting pool's numbers (`Settings.pool`). */
export interface PoolSettings {
  /** How many posts a week the pool pays for, in all: every unprompted post at every office. */
  readonly weekly: number;
  /** The share of a day's posts held back for personas with little history, from 0 to 0.5; the first favorites cannot hold every slot forever. */
  readonly holdback: number;
  /** How many new threads a week the pool may start; zero is none, and then every pool post is a reply. */
  readonly threadsWeekly: number;
  /**
   * How many threads a week the staff meeting may pitch for a persona to start (the staff pitches design, section 2): a whole number from 0 to 7, and
   * zero is none. A pitch counts against its week when it is written; a pitch passed, lapsed or dropped gives its place back.
   */
  readonly pitchesWeekly: number;
  /** The rarest card a pool persona plays (`staff_play_card`, `staff_set_card`): a card above it is refused. */
  readonly cardRarityMost: Rarity;
  /** How many days back a persona's priority reads its posts and the reactions to them (`pool_signals`'s `tallies`). */
  readonly priorityDays: number;
  /** The most of its own recent notes (`staff_notes`) the Boss's meeting reads, newest kept. A note is read, never acted on. */
  readonly notesRead: number;
  /** How many of a thread's newest public posts a pool persona is shown when it writes in it (`chatter`), each cut to `digestExcerptChars`. */
  readonly chatterThreadPosts: number;
  /**
   * Each trigger's strength: a candidate's score is its trigger's strength times its persona's priority. A whole number, at least 1. `mentioned` and `chain` may be left
   * out (the staff mentions design, section 5; the staff loop's design, section 3): the engine's `MENTIONED_STRENGTH` and `CHAIN_STRENGTH` stand for them.
   */
  readonly strengths: Readonly<Record<SettingTrigger, number>> & { readonly mentioned?: number; readonly chain?: number };
  /**
   * The back-off (the staff loop's design, section 1): a persona's reason to quote a post that sits on `d` staff posts in a row is kept with odds `keep` to the
   * power `d` (`keepOdds`). `keep` is above 0 and at most 1; 1 backs nothing off.
   */
  readonly backoff: { readonly keep: number };
  /**
   * A persona's visits (the chattier staff design): the defaults a persona without `habits` takes. `perDay` visits a day (a whole number, 0 to 8), each
   * lasting a whole number of minutes from `minutes.least` to `minutes.most` (10 to 180), inside the waking span, whole UTC hours 0 to 23 that wrap
   * past midnight when `to` is below `from` (`to` is exclusive; `from` equal to `to` is the whole day).
   */
  readonly sessions: {
    readonly perDay: number;
    readonly minutes: { readonly least: number; readonly most: number };
    readonly waking: { readonly from: number; readonly to: number };
  };
  /**
   * What the replies are held to (the chattier staff design; the summoned staff design): a reply waits `waitHours` (1 to 168) for a turn; a persona takes at most `perThread` turns
   * (1 to 6) in one thread and `perSession` (`perThread` to 12) in one session, and their spend is `charsPerDay`, not a count of turns.
   */
  readonly turns: { readonly waitHours: number; readonly perThread: number; readonly perSession: number };
  /**
   * The characters the replies may spend in any 24 hours, across every persona (the summoned staff design, section 6): a whole number from 0 to 20,000,000. A turn is charged the size of the prompt it
   * sent, and is spent as it is needed, never released by the hour. Picks are held by their weekly count and do not draw on it.
   */
  readonly charsPerDay: number;
  /**
   * The most characters of a thread a persona is shown when it writes in it (`ThreadReadResult`, whole posts design, section 5): a whole number from
   * 1,000 to 200,000. The read keeps whole posts, never a cut body.
   */
  readonly readMost: number;
  /** When a round runs, as a five-field cron expression in UTC. */
  readonly chatterCron: string;
}

/**
 * The Mod Bots' numbers (`Settings.modBots`; the Mod Bots design, sections 2 to 8). A starting point each: the owner tunes them with a row,
 * never a deploy. Money is in hundredths of an orb.
 */
export interface ModBotSettings {
  /** The most moves the Boss hands one Mod at a meeting (and the most one Mod holds at once); the code clamps and records a trim. */
  readonly allowanceMost: number;
  /** The most days a rule set by a Mod lasts. */
  readonly ruleDaysMost: number;
  /** How long a visit lasts before the Mod files, in hours: the range every persona's own strictness is clamped into. */
  readonly visitHours: { readonly least: number; readonly most: number };
  /** The most patrols the Boss's meeting schedules for the Mods in a day; the rest are cut from the end. */
  readonly patrolsPerDay: number;
  /** How many of a board's recent posts one patrol's judgment reads (a bounded read of public posts). */
  readonly patrolSample: number;
  /** How many of the newest eligible posts on the Mod's beat one patrol draws its sample from, a whole number from `patrolSample` to 100. Each is equally likely unless a card (a watch) weights its author. */
  readonly patrolPool: number;
  /** What a report costs the reporter: spent on every judged report, whatever the verdict, and refunded only when the judgment fails. */
  readonly reportPrice: Hundredths;
  /** The most reports one character may file in a day. */
  readonly reportsPerDay: number;
  /** The most Mod judgments (patrols, reports, appeals) the instance pays for in a day. */
  readonly judgmentsPerDay: number;
  /** The most filing calls the instance pays for in a day: one a filing, and a second for an old voice's move. Counted from the ledger. */
  readonly filingLinesPerDay: number;
  /** What an appeal costs, and is refunded when it is upheld. */
  readonly appealPrice: Hundredths;
  /** How long a tail on a character lasts, in hours. */
  readonly tailHours: number;
  /** The targeting cap: no more than this many public punishments of one character in this many days. */
  readonly cap: { readonly punishments: number; readonly days: number };
  /** When the filing run looks for visits due, as a five-field cron expression in UTC. */
  readonly filingCron: string;
  /** How long past its due time a visit may wait before the filing run files it as it stands, in minutes. */
  readonly filingGraceMinutes: number;
  /** The most quiz questions the instance pays a model to write in a day; 0 means every quiz visit asks from its persona's bank. Counted from the ledger. */
  readonly quizQuestionsPerDay: number;
  /** How long a quiz visit may wait for its written question before the bank's question is used, in minutes. */
  readonly quizWriteMinutes: number;
  /** The most concession posts the instance pays a model to write in a day; 0 means every talk-down posts the persona's stock. Counted from the ledger. */
  readonly concessionsPerDay: number;
  /** How long a visit may wait for its written concession before the stock is used, in minutes. */
  readonly concessionWriteMinutes: number;
}

/**
 * The warn bar's numbers (`Settings.warnBar`; the Mod Bots design, section 5). An infraction adds its band's points when a visit files, drops off
 * `decay` after it lands, and a bar that reaches `size` brings a timed ban whose length is the season's ladder step.
 */
export interface WarnBarSettings {
  /** What the bar holds: it brings a ban when the points not yet expired reach this many. A whole number, at least 1. */
  readonly size: number;
  /** What an infraction of each band adds. Whole numbers from 1 to `size`. */
  readonly bands: { readonly minor: number; readonly moderate: number; readonly severe: number };
  /** How long an infraction counts after it lands. */
  readonly decay: Span;
  /** The days of a character's first ban in a season, its second, its third; the last step repeats. Whole numbers, at least 1, and at least one step. */
  readonly banDays: readonly number[];
}

/**
 * The member groups' numbers (`Settings.apology`; the member groups design, section 5). A barred character apologizes to the move that bars it; these bound how
 * often, how many the judge hears at once, and how long its ruling runs. Not the groups themselves, which are `Instance.groups`.
 */
export interface ApologySettings {
  /** The hours a character waits between apologies to one move, once the last was accepted, rejected or is still waiting. A whole number, at least 1. */
  readonly apologyEveryHours: number;
  /** The most apologies one run of the apology judge hears; the rest wait for the next run. A whole number, at least 1. */
  readonly apologyJudgeBatch: number;
  /** The most words of a ruling on an apology; a longer one is trimmed, and the trim recorded. A whole number, at least 1. */
  readonly apologyRulingMaxWords: number;
  /** The hours an apology waits for a ruling before the tick hands it back. A whole number, 1 to 720; 48 when left out. */
  readonly apologyStaleHours?: number;
}

/**
 * The owed lines' numbers (`Settings.owedLines`; the persona-lines design, section 1.4). A line owed for an act that has happened is voiced by the staff run, or paid from the
 * speaker's stock once it has waited too long; these bound how long, how many a day and how many a run.
 */
export interface OwedLineSettings {
  /** The minutes an owed line waits for the staff run before the tick pays it from stock. A whole number, 1 to 1440. */
  readonly graceMinutes: number;
  /** The most voiced owed lines the instance pays for in a day, counted from the ledger; past it a line is paid from stock. A whole number, 0 to 10000. */
  readonly perDay: number;
  /** The most owed lines one run of the staff run takes. A whole number, 1 to 200. */
  readonly perRun: number;
}

/**
 * The code of conduct's numbers (`Settings.conduct`; the conduct design, sections 5 and 7). Not the code itself, which is the instance's UI content
 * (`InstanceUi.conduct`); the seed carries its version and section keys beside these (`conductVersion`, `conductSections`).
 */
export interface ConductSettings {
  /** The most reports to admins one account holds open at once; an admin's decision closes one. A whole number, at least 1. */
  readonly openReportsMost: number;
  /** The address replies to a moderation email go to, so an appeal reaches a person; null until the owner sets it at deploy. A string with an "@". */
  readonly adminAddress: string | null;
}

/**
 * The staff requests' numbers (`Settings.staffRequests`; the staff requests design). `daysMost` is how long a request waits for a ruling before it
 * lapses by itself; `meetingMost` is how many of the waiting requests one meeting rules on. Mirrors `setting_staffrequests` in SQL.
 */
export interface StaffRequestSettings {
  /** The most days a request waits for a ruling before the tick lapses it, a whole number, at least 1. */
  readonly daysMost: number;
  /** The most waiting requests one meeting rules on, a whole number, at least 1. */
  readonly meetingMost: number;
}

/** The settings the engine itself reads. A class's own numbers live with the class. */
export interface Settings {
  /** The most a wallet holds; Aura past it leaves the wallet and stays in the standing. */
  readonly walletCap: Hundredths;
  /** What one whole vote on a class's favored or hostile reactions is worth. */
  readonly vote: Hundredths;
  /** Each further Act by one character a player votes on in a window weighs this times the one before. */
  readonly halving: number;
  /** How many days after a post the settlement follows the debate it sparked. Whole, at least 1. */
  readonly debateDays: number;
  /** What a character's earnings from reactions count more while its reveal is current, as a share (0.2 is a fifth). 0 for none. */
  readonly revealPerk: number;
  /** The most distinct reactions one player leaves on one Act, across all their characters. */
  readonly reactionCap: number;
  /** The most effects one post draws at once in force: plays of cards that declare `drawsEffect`, and live card backs (`roomOnPost`). Whole, 1 to 16. */
  readonly postEffects: number;
  /** What each Act a player reacts to pays their wallet at the settlement (crowd pay), in hundredths; 0 switches crowd pay off. */
  readonly crowdPayEach: Hundredths;
  /** What a vote on the character's own Act pays it when its class neither pays nor charges that vote (the crowd floor), in hundredths; 0 switches it off. */
  readonly crowdFloor: Hundredths;
  /** The most Acts one player is paid crowd pay for in one settlement window, across all their characters. */
  readonly crowdPayMost: number;
  /** The most characters one player runs. */
  readonly charactersPerPlayer: number;
  /** When The System settles, as a five-field cron expression in UTC. */
  readonly settlementCron: string;
  /**
   * When each thread's view count is recounted, as a five-field cron expression in UTC: hourly by
   * default, never live, since a live count says whether a new poster's player had already read.
   */
  readonly viewCountCron: string;
  /**
   * How long one settlement window is: a day for a daily settlement. The cron says when a run
   * comes; this says how finely it settles, each missed length its own window, a window settled
   * once its whole length has passed. A season's first window, where it did not begin at a
   * window's end, ends at the first run, so the windows after it end when the cron comes.
   */
  readonly settlementLength: Span;
  readonly seasonLength: Span;
  readonly turnCooldown: Span;
  /** Who may open an account: anyone, someone with an invite, or nobody new. */
  readonly registrationMode: 'open' | 'invite' | 'closed';
  /** The most unused, unexpired invites a player holds at once; an admin holds any number. */
  readonly invitesPerPlayer: number;
  /** How long an invite opens an account for, from when it was made or last reissued. */
  readonly inviteLifetime: Span;
  /**
   * How long after a post is made an edit records a version without setting "Last edited", so a
   * typo fixed at once is not a confession. Every edit is still a public Act in the post's history.
   */
  readonly editGrace: Span;
  /** The longest a post's text may be, in characters (code points). */
  readonly postMaxLength: number;
  /** The most options a poll may have (2 to 100). */
  readonly pollOptionsMax: number;
  /** The longest a poll's question may be, in characters. */
  readonly pollQuestionMax: number;
  /** The longest one of a poll's options may be, in characters. */
  readonly pollOptionMax: number;
  /** The least a poll may last, from the moment it is written until it closes by itself. A span, which may count hours. */
  readonly pollLastsMin: Span;
  /** The most a poll may last. A span, which may count hours. */
  readonly pollLastsMax: Span;
  /** The longest a thread's title may be, in characters. */
  readonly titleMaxLength: number;
  /** How many posts a thread shows on one page. */
  readonly postsPerPage: number;
  /** A thread is HOT when it has had at least this many replies in the last 7 days. */
  readonly hotReplies: number;
  /**
   * The text search configuration a post's words are stemmed in (a name Postgres's pg_ts_config holds: `english`, `simple`), so the engine assumes no language. Changing it
   * rebuilds the search index in the background (supabase/migrations/0117_search.sql).
   */
  readonly searchLanguage: string;
  /** How many of the newest matches a relevance search ranks (100 to 100,000); a common word fills it at once, which bounds the work at any size. */
  readonly searchRankPool: number;
  /**
   * How long after a character's last poll it stays listed in "Who is online" and "Users browsing":
   * a mask arrives on its first poll and leaves only by aging out this long after its last, so a
   * swap of masks is never shown as one leaving as another arrives.
   */
  readonly presenceWindow: Span;
  /** The most names a presence box shows, longest present first; past it the box says "and N others". */
  readonly presenceNames: number;
  /**
   * How often, in seconds, a page asks who is there, which also marks the viewer's current mask
   * present: how quickly a player sees an arrival, and how often each viewer calls the server.
   */
  readonly presencePollSeconds: number;
  /**
   * How long a card set face down stays set if nothing springs it: the same for every Set card, so a
   * back's end says nothing about which card it is (the card mechanic's design, section 3).
   */
  readonly setLasts: Span;
  /**
   * The least rarity a card must be to reach beyond a post, per reach (the card mechanic's design, section 7): a card reaching
   * further than its rarity allows is refused at seeding (instanceProblems, seed_instance).
   */
  readonly reachRarity: Readonly<Record<BeyondPost, Rarity>>;
  /** The longest a play beyond a post lasts, per reach: a card's own `lasts` is at most this, and every such effect ends on its timer. */
  readonly reachLasts: Readonly<Record<BeyondPost, Span>>;
  /**
   * How many minutes late a scheduled job may be before it reads as stopped, keyed by job name (`JOBS` in
   * engine/rules/jobs.ts); a job left out keeps its default there. See docs/plans/2026-11-20-job-health-design.md, section 2.
   */
  readonly jobGraceMinutes: Readonly<Record<string, number>>;
  /**
   * The numbers a card gives the screens, each named by the instance ("whoops.clean"): a card's effect
   * decides something on the client (how much of a layer counts as washed clean), so the number is one the
   * screens read (`screen_settings`). The screens read the economy there too, but only for words that state its
   * numbers and for prices (0073, 0039); no screen decides anything by it. The engine checks each is a number;
   * the cards that name them in `screenReads` check their range.
   */
  readonly cardSettings: Readonly<Record<string, number>>;
  /**
   * The instance's own numbers (a class's bonus, a card's price), each named by the instance
   * ("lurker.earlyMatch"). The engine checks each is a number and never reads one; the classes
   * and cards that name them do, so an override or a settings row retunes them without a deploy.
   */
  readonly economy: Readonly<Record<string, number>>;
  /**
   * Whether The System runs at all. While false it holds no meeting and lands no move, and nothing it would
   * do is seen by a player. An instance turns it on only once the screens that show a move's way out exist.
   */
  readonly systemEnabled: boolean;
  /**
   * Whether the instance runs a completion endpoint (the old voice). A card that writes (`CardRules.writes`) is withheld where there is none:
   * not sold, not offered to the pool, and a play of one already held is refused in plain words. Switching The System off may keep it.
   */
  readonly oldVoice: boolean;
  /** The key of the fixed pack a new account opens on arrival, or null for none. It names a fixed pack of the instance's own (`Instance.packs`). */
  readonly startingPack: string | null;
  /**
   * How long a card that writes waits after its post's last edit before its text is made again, in seconds. A tail is made for each version of the
   * post, so a run of edits would make one for each; this waits for the editing to stop, and the first text after a cast is never made to wait.
   * A player sees the typing cursor for about this long after an edit. 0 makes it at once. A starting point.
   */
  readonly cardWriteSettleSeconds: number;
  /**
   * The old voice's context window in tokens, the prompt and the generated text together. A card that writes may buy no more than this less
   * `oldVoicePromptFloor` (`writeTokensMost`, design section 4 of docs/plans/2026-11-12-old-voice-window-design.md), so a length a player is offered
   * always fits. A whole number from 64 to 1,000,000. Divided World's model has 1024. A starting point.
   */
  readonly oldVoiceWindow: number;
  /**
   * The counter the instance's model takes (design section 2): `gpt2` for GPT-2, GPT-Neo, GPT-J and any model sharing GPT-2's byte-level BPE, which
   * counts exactly; `bytes` for any other model, which counts one token for each UTF-8 byte, a bound a byte-level BPE never exceeds but a conservative one.
   */
  readonly oldVoiceTokenizer: 'gpt2' | 'bytes';
  /**
   * The least prompt a play leaves room for, in tokens, so a long play never starves the post it continues. A whole number, at least 1. Keep it below
   * `oldVoiceWindow`: a floor at or above it leaves plays one token long (`writeTokensMost`). A starting point.
   */
  readonly oldVoicePromptFloor: number;
  /**
   * A call that comes back under this share of the tokens it asked for was ended by the voice: it had begun a new post, so the next call opens a new
   * paragraph (docs/plans/2026-12-24-old-voice-pieces-design.md §3.6). A call that used its length is carried straight on from. A tail
   * that holds this share of the length bought is finished, so a lower share also makes shorter tails. A number from 0 to 1; 0 never reads a call as
   * ended, and finishes a tail at its first piece. A starting point.
   */
  readonly cardWriteFullShare: number;
  /** The most times a tail goes on in a new paragraph after the voice ended a call: a whole number from 0 to 5, and 0 ends the tail there. A starting point. */
  readonly cardWriteTopUps: number;
  /**
   * The tokens one call of a card that writes asks for, so its words land in pieces: a whole number from 16 to 256. Optional; read through
   * writePiecesOf, which gives the default where it is left out. A starting point.
   */
  readonly cardWritePieceTokens?: number;
  /**
   * The seconds a tail may go with no new words before it ends, counted from when the writer first takes the cast up and again from each piece:
   * one with words keeps them, one with none is refunded. A whole number from 60 to 3600. Optional; read through writePiecesOf. A starting point.
   */
  readonly cardWriteQuietSeconds?: number;
  /** The pronouns a staff character has when its persona file names none, and the ones a character has when nobody said. */
  readonly pronouns: PronounSet;
  /** When the Boss's meeting runs, as a five-field cron expression in UTC: daily by default, an hour after the settlement so the digest holds the newest standings. */
  readonly meetingCron: string;
  /**
   * The three phases of a season (the Boss's ramp): how long the honeymoon and the meltdown last, and in each phase
   * how many moves the Boss earns a week, how many it can bank, and the longest a move of that phase may run. A
   * player feels it as a Boss that starts gentle, settles into its reign and finishes loud.
   */
  readonly phases: PhaseSettings;
  /** Days after a handover that an outgoing Boss's moves stay in force while the new Boss reviews them. */
  readonly inheritanceGraceDays: number;
  /** How many of the most recent Bosses are left out of the draw when the outgoing Boss's successor is chosen, so a Boss does not come straight back. */
  readonly rosterRecentExcluded: number;
  /** Hours a move that reshapes a board waits in the admin queue before it lands, in which an admin can hold it. */
  readonly structuralHoldHours: number;
  /** The most model calls a day that fill in small in-character lines; past it, stock lines stand in, so cost never grows with activity. A starting point. */
  readonly microEventDailyCalls: number;
  /** How many threads the Boss's digest of public play holds per day of its window (the meeting's window, in days rounded up, at least one, times this, within `DIGEST_MOST.threads`). A starting point. */
  readonly digestThreads: number;
  /** How many boards the Boss's digest lines: when there are more open boards, the busiest half and the quietest half. A starting point. */
  readonly digestBoards: number;
  /** How many days back, from the digest's end, a board line counts its posts. A starting point. */
  readonly digestBoardDays: number;
  /** How many days a board lists a thread that was moved away from it, as a stub row that says where it went (board_page). After that the board forgets it; the thread is on its new board for good. */
  readonly movedStubDays: number;
  /** How many hours before a season's end a Boss's meeting is told to write its farewell (in character) and its handoff note (out of character); a meeting outside the window is not. The bound is held in SQL's settings_held too. */
  readonly farewellWindowHours: number;
  /** How many hours a meeting's talking point is read by a persona's posts after the meeting's slot, from 1 to 168 (a week); past it the persona has none until the next meeting. The bound is held in SQL's settings_held too. */
  readonly talkingPointsHours: number;
  /** The most days between two meetings (the staff recap design, section 8): a run holds a meeting when this many days have passed since the last one that closed ok, whatever else is true. A whole number from 1 to CATCH_UP_DAYS (7); 1 is a meeting every day, as before this. The bound is held in SQL's settings_held too. */
  readonly meetingFloorDays: number;
  /** The most parts a bundle the Boss composes in a meeting holds (the design's section 5; 4 by default). The bound is held in SQL's settings_held too. */
  readonly bundleMostParts: number;
  /** The most parts a bundle a persona's file authors (an arc beat's template) holds. An authored bundle costs nothing from the bank, so it is bounded by what a writer may write (8 by default). */
  readonly bundleAuthoredMostParts: number;
  /** How many top posts the digest quotes per day of its window (within `DIGEST_MOST.excerpts`); also the cap, unscaled, of the lists that are no window's flow (standings, moves, quotes, the Boss's reactions). A starting point. */
  readonly digestExcerpts: number;
  /** How many conversations (a persona's thread with waiting replies) the digest shows a pool persona per day of its window, a whole number from 0 to `DIGEST_MOST.conversations`, which also holds the scaled count. */
  readonly digestConversations: number;
  /** How many polls the digest shows per day of its window, a whole number from 1 to `DIGEST_MOST.polls`. */
  readonly digestPolls: number;
  /** How many threads with an origin (spun threads) the digest shows per day of its window, a whole number from 1 to `DIGEST_MOST.spins`. */
  readonly digestSpins: number;
  /** How many plays the digest shows per day of its window, a whole number from 1 to `DIGEST_MOST.plays`. */
  readonly digestPlays: number;
  /** The span in days the digest's standouts count over, whatever the window; a whole number from 1 to `DIGEST_MOST.standoutDays`. */
  readonly digestStandoutDays: number;
  /** How many characters of a post the digest quotes. A starting point. */
  readonly digestExcerptChars: number;
  /** The most opinions of characters a Boss's memory keeps; the Boss orders them most important first and the rest are cut. A starting point. */
  readonly memoryOpinions: number;
  /** The most grudges a Boss's memory keeps, most important first. A starting point. */
  readonly memoryGrudges: number;
  /** The most subjects in the userbase's wheelhouse a Boss's memory keeps, most important first. A starting point. */
  readonly memoryWheelhouse: number;
  /** The most real-world subjects a Boss's memory leaves alone, most important first. A starting point. */
  readonly memoryRealWorld: number;
  /**
   * The staff roster's posting pool (the staff roster design, sections 4 and 6; its plan, Task 9): how many posts a week the pool pays
   * for, how a day's pick is made, and the numbers the pool's other readers share (notes, cards, priority). A starting point each.
   */
  readonly pool: PoolSettings;
  /**
   * The Door's numbers (the one-account plan, Task 3), read through doorOf: the header a proxy sets the caller's address in (null for none), how many
   * asks for a code from one IP (perIp) and for one address from one IP (perAddress), an hour, how many seconds a sign-in must wait, and whether throwaway addresses are refused. Optional; the default where left out.
   */
  readonly door?: { readonly ipHeader: string | null; readonly perIp: number; readonly perAddress: number; readonly minSeconds: number; readonly throwaway: boolean };
  /**
   * The link signals' numbers (the one-account plan, Task 3), read through linkSignalsOf: the votes a link needs, its days, the share of them that must agree,
   * and the days a network is counted over. Optional; the default where left out.
   */
  readonly linkSignals?: { readonly votes: number; readonly days: number; readonly share: number; readonly networkDays: number };
  /** The Mod Bots' numbers: allowances, rule lengths, visits, patrols, reports, appeals, tails and the targeting cap. */
  readonly modBots: ModBotSettings;
  /** The warn bar and the ban ladder: points by band, how long they last, and how long each ban in a season runs. */
  readonly warnBar: WarnBarSettings;
  /** The apology's numbers: how often a barred character may apologize, how many the judge hears at once, how long a ruling runs. */
  readonly apology: ApologySettings;
  /** The owed lines' numbers: how long a line waits for the staff run, how many are voiced a day, and how many a run takes. */
  readonly owedLines: OwedLineSettings;
  /** The code of conduct's numbers: how many reports to admins an account holds open, and where replies to a moderation email go. */
  readonly conduct: ConductSettings;
  /** The staff requests' numbers: how long a request waits for a ruling, and how many one meeting rules on. A starting point each. */
  readonly staffRequests: StaffRequestSettings;
  /** The longest a board's name may be, in characters, whether The System or a player proposes it. */
  readonly boardNameMaxLength: number;
  /** The most days any move may last, whatever its phase allows. A starting point. */
  readonly moveExpiryMostDays: number;
  /** The fewest hours any move lasts before it may expire, so a player always has time to meet its demand. A starting point. */
  readonly moveExpiryLeastHours: number;
  /**
   * How often the tick looks at whether a move in force has had its demand met, in minutes. A player feels it as the delay between meeting a
   * demand and the move ending: about this long, and longer when many moves are in force (see `demandChecksPerTick`). A move's expiry is
   * checked every minute whatever this says. A starting point.
   */
  readonly demandCheckMinutes: number;
  /**
   * The most moves the tick checks the demand of in one minute, oldest check first, so the tick's one transaction stays short however many
   * moves are in force. The rest wait for the next minute. A player feels it only when more moves are in force than this each
   * `demandCheckMinutes` allow: a met demand then ends a few minutes later. A starting point.
   */
  readonly demandChecksPerTick: number;
  /**
   * When a post's or a card's reactions earn their player a hint (the alerts design's section 5): the fewest reactions, the share
   * that makes one quadrant lead, the share that makes it divisive, and how far back reactions count. Computed from public counts only.
   */
  readonly hints: HintSettings;
  /**
   * The alert kinds that toast for a player who has not chosen (Settings › Notifications; the alerts design's section 8). A kind that does not
   * toast still counts and still has its row in Alerts, and a player's own choice replaces this list whole.
   */
  readonly toastDefaults: readonly AlertKind[];
  /** The model each tier of a call uses (the meeting runs on `strong`, a persona's ordinary recap on `steady`, small lines on `light`), as the provider names it. */
  readonly modelTiers: { readonly strong: string; readonly steady: string; readonly light: string };
  /**
   * A persona's daily recap (the staff recap design, sections 1, 4 and 7). `pivotal*`: when a day runs on the strong tier. `diaryDays`: how many of its
   * entries a later prompt reads. `itemsMost`, `looseEndsMost`, `changesMost`: the most an entry holds and the most opinions and grudges a day may change.
   * `looseEndDays`: how long a loose end stands with no answer. `threadsMost`, `postsMost`, `repliesMost`: the caps of the day's record.
   */
  readonly recap: {
    readonly pivotalSiteFactor: number; readonly pivotalCrowdFactor: number; readonly pivotalCrowdLeast: number;
    readonly diaryDays: number; readonly itemsMost: number; readonly looseEndsMost: number; readonly changesMost: number; readonly looseEndDays: number;
    readonly threadsMost: number; readonly postsMost: number; readonly repliesMost: number;
  };
  /**
   * The cosmetics' numbers (the cosmetics design): how much gear a character wears and how far past the portrait it reaches, how many
   * trophies a postbit shows, and how often and how oddly a Random Event strikes. Each is a starting point the season review replaces.
   */
  readonly cosmetics: CosmeticsSettings;
  /** The Trading Post's numbers: how long an offer stays open, how many one account holds open, and how large an offer may be. */
  readonly trading: TradingSettings;
  /** The Pound's numbers: what a letter costs, how long a file takes letters and waits for its ruling, and how many letters and rulings there are. */
  readonly pound: PoundSettings;
  /** The Pound's two waits (`docs/plans/2026-12-23-pound-waits-design.md`). Left out, there are none. */
  readonly poundWaits?: PoundWaits;
  /** The numbers the Aura multiplier is set by (`docs/plans/2026-12-27-aura-multiplier-design.md`). Left out, none is set. */
  readonly auraMultiplier?: AuraMultiplier;
  /**
   * How many of the Data API's pooled connections a scheduled job keeps ready, with their plans made, so the first page after a quiet spell is quick
   * (`docs/plans/2026-12-28-first-arrival-design.md`). 0, or left out, is off; a whole number from 0 to 10.
   */
  readonly warmConnections?: number;
  /** The limits on describing pictures (`docs/plans/2027-01-01-picture-descriptions-plan.md`). Left out, none is described: SQL's picture_claim claims nothing. */
  readonly pictures?: PictureSettings;
}

export interface PictureSettings {
  /** The most a day's descriptions may cost, in dollars, from 0 to 100 with at most two decimals. A day is a UTC day. */
  readonly dollarsPerDay: number;
  /** The most pictures one character's posts may have tried in a day, a whole number from 1 to 1,000. By character, never by player. */
  readonly perCharacterPerDay: number;
}

/**
 * `Settings.auraMultiplier` (`docs/plans/2026-12-27-aura-multiplier-design.md`): how many times over a window's Aura counts, set from how many
 * reactions the last days' posts drew. All five are given.
 */
export interface AuraMultiplier {
  /** The average reactions a post at which the multiplier is 1, above 0 and at most 100. A fraction is taken. */
  readonly reactionsPerPost: number;
  /** How many days are averaged, a whole number from 1 to 90. */
  readonly days: number;
  /** How many posts at that average are mixed in, so that a few posts move it little. A whole number from 1 to 1000. */
  readonly typicalPosts: number;
  /** The least the multiplier may be, a multiple of 0.05 from 0.05 to 1. */
  readonly least: number;
  /** The most the multiplier may be, a multiple of 0.05 from 1 to 10. */
  readonly most: number;
}

/**
 * `Settings.poundWaits`: how long the Pound holds a character before its player can take it back, and how long after it comes out before it can go in again. A wait
 * left out is none. Each is in hours, days or weeks and at most 60 days long.
 */
export interface PoundWaits {
  readonly takeBack?: Span;
  readonly giveUp?: Span;
}

/** `Settings.pound` (the Pound design, `docs/plans/2026-12-21-the-pound-design.md`). Each a whole number. */
export interface PoundSettings {
  /** What one letter costs, 1 to 10000. */
  readonly letterPrice: Hundredths;
  /** How long a file takes letters, from its first, before it closes to be ruled on, in hours, 1 to 720. */
  readonly fileHours: number;
  /** How long after it closes a file not ruled on is given up: every letter's price comes back and the character waits again. Hours, 1 to 720. */
  readonly staleHours: number;
  /** The most letters one file holds, 2 to 20. */
  readonly lettersMost: number;
  /** The most files the agency rules on in a day, 0 to 1000. */
  readonly rulingsPerDay: number;
}

/** `Settings.trading` (the Trading Post design, `docs/plans/2026-11-21-trading-post-design.md`). Each a whole number. */
export interface TradingSettings {
  /** How long an offer stays open before it ends by itself, in hours, 1 to 720. */
  readonly offerHours: number;
  /** The most offers one account holds open at once, 1 to 50. */
  readonly openMost: number;
  /** The most lines on each side of an offer, 1 to 20. */
  readonly linesMost: number;
  /** The most copies on each side of an offer, counting every line, 1 to 500. */
  readonly copiesMost: number;
}

/** `Settings.cosmetics`. Weights are positive whole numbers; `outcomes.none` may be 0 (and is 0 when left out). */
export interface CosmeticsSettings {
  readonly gear: {
    /** The most pieces one character wears; a piece's layer is a whole number below it. */
    readonly wornMost: number;
    /** How far a piece may reach past each edge of the portrait, as a fraction of the portrait's width. */
    readonly reach: number;
  };
  readonly trophies: {
    /** The most trophies a postbit shows; the rest are on the character's page. */
    readonly shownMost: number;
  };
  readonly events: {
    /** How long a Random Event's window is: one chance at most per character in it. */
    readonly windowMinutes: number;
    /** The most Random Events one character gets in a rolling 24 hours. */
    readonly dayMost: number;
    /** The weight of each outcome of an event; `none` is an event that happens to nobody. */
    readonly outcomes: { readonly line: number; readonly gear: number; readonly card: number; readonly none?: number };
    /** The weight of each rarity of a found piece of gear; a rarity the instance has no gear at is never named. */
    readonly gearRarity: Readonly<Partial<Record<Rarity, number>>>;
    /** The weight of each rarity of a found card. */
    readonly cardRarity: Readonly<Partial<Record<Rarity, number>>>;
    /** The weight of each rarity of an event, rolled among the rarities that hold an event of the rolled outcome. */
    readonly eventRarity: Readonly<Partial<Record<Rarity, number>>>;
  };
}

/**
 * The kinds of Act the settlement reads. An `unmask` is a character's reveal of its own class
 * (supabase/migrations/0027_unmask.sql): an Act of its character like a card, whose reactions are
 * scored and which counts in the halving, and no post. An `announce` is a character's announced
 * debut or Turn, written by The System on its behalf at the moment it takes effect
 * (supabase/migrations/0100_announce.sql): an Act of its character like an unmask, whose reactions
 * are scored and which counts in the halving, and no post. A set is a card set face down, naming no
 * card; a spring is a trap sprung, naming it (supabase/migrations/0054_card_plays.sql).
 */
export type ActKind = 'post' | 'spin' | 'card' | 'edit' | 'unmask' | 'announce' | 'set' | 'spring';
export const ACT_KINDS: readonly ActKind[] = ['post', 'spin', 'card', 'edit', 'unmask', 'announce', 'set', 'spring'];

/**
 * A post for every card: a `post` Act, or a `spin` Act, which is always seq 1 of the thread it opened and is the post a
 * spun thread opens on. Every other kind of Act (a card, an edit, an unmask, an announce, a set, a spring) is no post.
 * Its SQL twin is `post_kind(kind)`; they change together. It takes any Act's kind as text, as its twin does: the screens
 * name more kinds of Act than the rules read (a visit, a tally, a report), and each of those is no post either.
 */
export const isPost = (kind: string): boolean => kind === 'post' || kind === 'spin';

/**
 * A board the instance starts with. Exactly one is The System's (`system`): only The System posts
 * there (a season's announcements, the arrivals and farewells), and players react to it and spin threads
 * from it onto a board of their own.
 */
export interface BoardSeed {
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly system?: boolean;
}

/* ------------------------------------------------------------ the settlement's input ---- */

/**
 * An Act as the settlement reads it. `thread` is the thread it is in; for a `spin` it is the
 * thread the spin opened, and `target` the Act it was spun from. For a `card`, `target` is the
 * post it landed on, and a card beyond a post names its `reach` instead.
 */
export interface InputAct {
  readonly id: string;
  readonly character: string;
  readonly kind: ActKind;
  readonly at: number;
  readonly thread: string;
  readonly target?: string;
  readonly card?: string;
  /**
   * A card played beyond a post (0055_card_reach.sql): on a character, a thread or a board. It has no target post to outdraw, so it
   * carries no `target`; its own reactions pay its caster as any Act's do, and it is in no class's cards played or landed.
   */
  readonly reach?: BeyondPost;
  /** The Act that sprang a `spring`: the cast it caught, the visit that tripped it, or the post whose quote landed a face-down Move. A Reversal's spring (a set card's) is scored against it, not its trapped post; a face-down Move's spring keeps its own post, as older rows with no `by` do. */
  readonly by?: string;
  /** When a play of a card that carries a gimmick ends (its `payload.ends`): an earn gimmick boosts in [at, ends), and a play with no `ends` is malformed and boosts nothing; so for a ride gimmick and a skim play. An admin-ended play is not in the input. */
  readonly ends?: number;
  /** The character a character-reach play is on. */
  readonly on?: string;
  /** The quadrant a skim play names (its `config.quadrant`), or a ride spring was set with: the quadrant whose votes pay. */
  readonly quadrant?: Quadrant;
}

/** A staff post a card landed on: its author is staff, so it is named but never settled. */
export interface UnscoredTarget {
  readonly id: string;
  readonly kind: ActKind;
  readonly at: number;
  readonly thread: string;
  readonly staff: true;
  /** The card, where the Act is a card's play (a staff cast): a spring that caught it is handed the card's alignment (`PlayedCard.targetReadsAs`). */
  readonly card?: string;
}

/**
 * One reaction. Who left it (player and character) is private and never leaves the server;
 * the settlement reads it only to keep one player's reactions to one vote and to drop a
 * player's reactions to their own characters.
 */
export interface InputReaction {
  readonly act: string;
  readonly kind: string;
  readonly at: number;
  readonly player: string;
  readonly character: string;
  /** The quadrant a post-local reaction (a card added it to one post, key `x-…`) scores in; sent only for one, since an instance's own kinds name theirs. */
  readonly quadrant?: Quadrant;
}

/** A character, its player (private), and the classes it has held, oldest first. */
export interface InputCharacter {
  readonly id: string;
  /** Who holds it at the window's end, who is paid what it earns; while it waits in the Pound, the player who gave it up. */
  readonly player: string;
  /** Earlier holders, oldest first, each until the instant the next one's hold began. Absent: none. */
  readonly before?: readonly { readonly player: string; readonly until: number }[];
  /** When it was in the Pound, oldest first, each from the instant it went until the instant it came out; `to` null while it still is. Absent: never. */
  readonly away?: readonly { readonly from: number; readonly to: number | null }[];
  readonly classes: readonly { readonly class: string; readonly from: number }[];
  /** The times of the character's reveals (its `unmask` Acts) before the window's end, oldest first. */
  readonly reveals?: readonly number[];
}

/**
 * Everything one settlement window reads. `acts` holds the window's Acts and every earlier Act
 * the window touches (a post reacted to, a card's target, a spun thread's origin and earlier
 * replies); `reactions` holds the window's reactions and every earlier reaction on an Act
 * reacted to in the window. Nothing at or after `to` is read.
 */
export interface SettlementInput {
  readonly window: { readonly id: string; readonly from: number; readonly to: number };
  readonly characters: readonly InputCharacter[];
  readonly acts: readonly InputAct[];
  readonly reactions: readonly InputReaction[];
  /**
   * The System's own Acts (a tally, a season's reveal) that an input Act or reaction points at: no
   * character's, so nobody's to settle. A player may spin a thread from one, and that spin is from
   * someone else's Act; a player may react to one, and that reaction moves nobody's Aura.
   */
  readonly systemActs?: readonly string[];
  /**
   * The staff posts a window's card landed on (#122): no character's in the input, so nobody's to pay, but each with its
   * reactions as for any Act, so a card on one is judged against how many players the post drew. Its reactors are paid
   * nothing for reacting there, as for any of The System's Acts.
   */
  readonly unscoredTargets?: readonly UnscoredTarget[];
  /**
   * The plays that name a class a character is scored as for this window, at most one per character (a scored-as card's `config.class`):
   * the character earns that class's reasons in every stretch of the window, whatever class it holds. `play` is the Act that named it.
   */
  readonly scoredAs?: readonly { readonly character: string; readonly class: string; readonly play: string }[];
  /** Each quote among the input's Acts: `act` quotes `quoted`. */
  readonly quotes?: readonly { readonly act: string; readonly quoted: string }[];
  /** The sums of the tallied earnings (`Earning.tally`) of earlier windows, by Act and reason, for the Acts the input hands as sparks. */
  readonly tallied?: readonly { readonly act: string; readonly reason: string; readonly amount: number }[];
  /**
   * What earlier windows paid for each player's vote on each Act this window's reactions touch
   * (engine/rules/votes.ts's payVotes): its weight, and each quadrant's share at it.
   */
  readonly paid?: readonly {
    readonly player: string;
    readonly act: string;
    readonly weight: number;
    readonly shares: Readonly<Record<Quadrant, number>>;
    /** The net crowd floor in hundredths really paid so far on the vote (each window's multiplier included), by quadrant (absent: none), so a take-back is never more than was paid. */
    readonly floored?: Readonly<Partial<Record<Quadrant, number>>>;
  }[];
  /** What this window counts by. Absent: 1. */
  readonly multiplier?: number;
  /** The earlier settled windows that counted at anything but 1, oldest first and apart, in epoch milliseconds. Absent: none. */
  readonly multipliers?: readonly { readonly from: number; readonly to: number; readonly multiplier: number }[];
  /**
   * The spans before this window that no window settled, oldest first and apart: before the first (`from` null), and between two seasons. A reaction
   * left in one was paid by no window until the next that settled its vote. Absent: read as if every
   * earlier time was settled. An estimate's input leaves it out: with no shared vote nothing reads it.
   */
  readonly unsettled?: readonly { readonly from: number | null; readonly to: number }[];
}

/* ------------------------------------------------------ what a class's rules are given ---- */

/** A reaction one of the character's Acts received, as a weight in votes; never who left it. */
export interface ReceivedReaction {
  readonly act: string;
  readonly actKind: ActKind;
  readonly quadrant: Quadrant;
  readonly at: number;
  /** When the reacted Act was posted: public, as every post and card shows its time. */
  readonly actAt: number;
  /** The reaction's kind (its key): public as the quadrant is, and what an earn gimmick that names a reaction reads. */
  readonly kind: string;
  /**
   * What this window pays of the reacting player's one vote on the Act, in this quadrant, times
   * its halving: the difference from what earlier windows paid, so a vote that moved from this
   * quadrant to another is negative here (engine/rules/votes.ts's payVotes). A vote an earlier
   * window paid is also times its own multiplier over this window's, so the settlement's one
   * multiplication pays it at its own.
   */
  readonly votes: number;
}

/** A reaction the character gave. */
export interface GivenReaction {
  readonly act: string;
  readonly quadrant: Quadrant;
  readonly at: number;
  /** What this window adds (or, negative, takes back) of its player's one vote on the Act, in this quadrant. */
  readonly share: number;
}

/**
 * Where the character's player's vote on another's Act stands, in one quadrant, given in each
 * window in which another player first reacted to the Act, to the mask whose reaction there is
 * the player's latest: so a class can pay the window in which a crowd arrives, by the Act's
 * direction then, whether or not its player reacted again.
 */
export interface HeldVote {
  readonly act: string;
  readonly quadrant: Quadrant;
  /** When the latest other player to arrive in the window first reacted. */
  readonly at: number;
  /** When the reaction the vote is held through landed: the latest by the mask that says this quadrant. */
  readonly reactedAt: number;
  /** The player's share of their one vote on the Act in this quadrant, unhalved, at this settlement. */
  readonly share: number;
  /** Where the player came among the players who reacted to the Act, by first reaction: 1 is first. */
  readonly rank: number;
  /** How many other players had reacted to the Act before the window, and by its end. */
  readonly othersBefore: number;
  readonly othersNow: number;
  /** The Act's dominant quadrant by vote share at this settlement, without this player's vote; null on a tie or none. */
  readonly endsUp: Quadrant | null;
}

/**
 * One other player's vote on an Act as it stood: its weight times each quadrant's share. It names no player, and a
 * player with no vote there is not in a list of them.
 *
 * `ratio` is the vote's own multiplier over the window's (absent: 1). The quadrant numbers are already times it, so
 * dividing by it gives the vote's size.
 */
export type Standing = Readonly<Record<Quadrant, number>> & { readonly ratio?: number };

/** One of a character's Acts a vote moved on in the window, and the votes on it at the window's start and at its end. */
export interface ActStanding {
  readonly act: string;
  readonly actKind: ActKind;
  /** The time of the latest reaction in the window that moved a vote on the Act. */
  readonly at: number;
  /** Each other player's vote at the window's start. */
  readonly before: readonly Standing[];
  /** Each other player's vote at the window's end. */
  readonly now: readonly Standing[];
}

/** A card the character played, and how it drew against the post it landed on, in the window. */
export interface PlayedCard {
  readonly act: string;
  readonly card: string;
  readonly alignment: Alignment;
  /**
   * The alignment the play reads as this window (the Autocorrect design, section 8): a Sweet or Salty card's own; a Pepperoni
   * card's by the lean of other players' votes on it in the window, Salty where the negative quadrants outweigh the positive,
   * Sweet the other way, and Pepperoni on a tie or with none. The class rules that read an alignment read this.
   */
  readonly readsAs: Alignment;
  readonly at: number;
  readonly target: string;
  /** The target's author is another player's character. */
  readonly onOthers: boolean;
  /** Votes on the card in the window. */
  readonly votes: number;
  /** Votes on the target post in the window. */
  readonly targetVotes: number;
  /** Votes on the target post after the card was played (each counted once per player and alignment, for that player's earliest card of this alignment there), by quadrant, from other players. */
  readonly targetAfter: Readonly<Record<Quadrant, number>>;
  /**
   * The votes, at the window's end, of the players whose first reaction to the target came after this play, the caster's
   * and the target author's players left out; `at` is the latest of those reactions. Null on a play that does not hold the
   * target for its player (their earliest play there, of any alignment, an earlier window's included), and where no such
   * player reacted. (A play beyond a post has no target post and is never a PlayedCard.) Like the standings' lists, it is
   * ordered by the votes' own numbers, never by player. There is no `before`: every player it drew arrived in the window.
   */
  readonly drawnAfter: { readonly at: number; readonly now: readonly Standing[] } | null;
  /**
   * How the room took what the play is scored against: positive vote shares minus negative ones on it, over every
   * reaction up to the window's end, unhalved, the caster's own player's left out (its author's own player's are never
   * counted). Above zero it was well received, below zero booed; zero is a tie or no reaction.
   */
  readonly targetLean: number;
  /** Where what the play is scored against is itself a card's play, the alignment that play reads as this window (`readsAs`). */
  readonly targetReadsAs?: Alignment;
}

/** A card another player played on one of the character's posts. */
export interface LandedCard {
  readonly act: string;
  readonly card: string;
  readonly alignment: Alignment;
  /** The alignment the play reads as this window, as `PlayedCard.readsAs`. */
  readonly readsAs: Alignment;
  readonly at: number;
  readonly on: string;
}

/** A thread the character spun, and how many other players had replied before the window and by its end. */
export interface SpunThread {
  readonly act: string;
  readonly thread: string;
  readonly at: number;
  /** It was spun from another player's Act. */
  readonly fromOthers: boolean;
  readonly repliersBefore: number;
  readonly repliersNow: number;
}

/**
 * One of the character's posts and the debate under it: every post that quotes it, or quotes a post that does, and the
 * spin and posts of each thread another player spun from it, up to the window's end, in time order. A voice is a number
 * that names no one: 0 for the post's author's player, and 1, 2, and so on for each other player in the order they
 * first posted in it. With the shared vote off a voice is a character, and 0 only the author's player's own.
 */
export interface SparkedDebate {
  readonly act: string;
  /** When the post itself was made. The debate is placed in the window by its latest member, or by the latest vote that moved on it. */
  readonly at: number;
  readonly posts: readonly { readonly at: number; readonly voice: number }[];
  /** The post is itself in the debate of an earlier post by its author's player. */
  readonly inOwnDebate: boolean;
  /** Every other player's vote on the post at the stretch's start and at its end, as `ActStanding` lists them. */
  readonly standing: { readonly before: readonly Standing[]; readonly now: readonly Standing[] };
  /** The largest share of a cushion play that has been up on the post or on its character at any time since the post was made; 0 with none. */
  readonly cushioned: number;
  /** What earlier windows' tallied earnings (`Earning.tally`) summed to on this post, by reason, in the hundredths really paid; `{}` with none. */
  readonly paid: Readonly<Record<string, number>>;
  /** True in the one stretch this debate is placed in: the one its latest member, or its latest moved vote, falls in. Every spark is handed to every stretch of the window. */
  readonly placed: boolean;
}

/**
 * What a class's rules read: only Acts, things anyone could see happen. A character that
 * Turned inside the window is given one input per class it held, each covering its stretch.
 */
export interface ClassInput {
  readonly character: string;
  readonly from: number;
  readonly to: number;
  readonly posts: readonly { readonly act: string; readonly at: number }[];
  readonly received: readonly ReceivedReaction[];
  readonly given: readonly GivenReaction[];
  readonly held: readonly HeldVote[];
  readonly cardsPlayed: readonly PlayedCard[];
  readonly cardsLanded: readonly LandedCard[];
  readonly threadsSpun: readonly SpunThread[];
  /** The character's own Acts with a vote moved in the window, each with every other player's vote there. */
  readonly standings: readonly ActStanding[];
  /** Every one of the character's posts whose debate a post reached in the window, or on which a vote moved with a tally or a debate still followed, each with its debate, in every stretch; `placed` says which stretch it falls in. */
  readonly debates: readonly SparkedDebate[];
  /** What the window counts by, where that is not 1. The settlement multiplies every earning by it, so a rule needs it only to work in the hundredths really paid. */
  readonly multiplier?: number;
}

/**
 * One thing a class's rules paid or charged. `amount` is in hundredths of a window that counts
 * at 1 and may be fractional; the settlement sums, multiplies by the window's multiplier and rounds. `reason` is the class's own key for the rule: dot-separated
 * words, each starting lowercase (`face.cheered`), as the ledger stores it.
 */
export interface Earning {
  readonly reason: string;
  readonly amount: number;
  /** A reaction to the character's own Acts, or its own early call, caused it: the reveal perk reads it. */
  readonly fromReactions?: true;
  /**
   * The economy numbers the reason's words state, by key, as this earning used them (the core loop design, section 6, #57): the
   * settlement writes them into the ledger row (`ledger.params`), so a line settled before a retune is said with the numbers it was
   * settled under. Only on a reason whose words state a tunable number (`lurker.postedTooMuch` names `lurker.postsAllowed`).
   */
  readonly params?: Readonly<Record<string, number | string>>;
  readonly act?: string;
  /**
   * Keep this earning's window sum by (`act`, `reason`): the settlement returns it as `tallied`, the store holds the running sums and hands them
   * back as `SettlementInput.tallied`, and a class reads them as `SparkedDebate.paid`. Needs `act`. The engine names no reason: it sums what a class marks.
   */
  readonly tally?: true;
  readonly quadrant?: Quadrant;
  /** The kind of the one reaction it pays for, where it pays for one: an earn gimmick that names reactions boosts by it. */
  readonly kind?: string;
  /** The signed votes of the one reaction it pays for, where it pays per vote: with a negative amount on positive votes it is a loss from a reaction, which a cushion softens; an earning without it is cushioned only as a window's loss (`ofWindow`). */
  readonly votes?: number;
  /**
   * A loss the window's reactions caused together on `act`, with no one reaction to name (a card outdrawn): it is charged as the window
   * settles, so a cushion softens it where it is up at the window's end. A class sets it on such a loss and on nothing else; with a
   * positive amount it is read by nothing.
   */
  readonly ofWindow?: true;
  /**
   * The reactions it pays for, where they are not on `act`: on this Act, after this time (a card's
   * lift is the votes on its target after it). The live estimate hangs its lines on them, and
   * without it on the reactions to `act` in `quadrant`: an earning paid for another Act's reactions
   * names them here, or its lines hang on the wrong ones.
   */
  readonly valuing?: { readonly act: string; readonly from: number };
  /**
   * The time of the one reaction it pays for, where it pays for one. An earning for one reaction
   * names it here, one for many alike votes names `valuing`, and one for no reaction names
   * neither: the live estimate shows a line with `at` at that time, whole, and never apportions it.
   */
  readonly at?: number;
}

/** A class: a playstyle, and the rules that turn what a character did and received into Aura. */
/** An economy number a class or card reads: its name, and the bounds it holds to, if any. */
export type EconomyRead = string | { readonly key: string; readonly whole?: boolean; readonly min?: number; readonly max?: number };

export interface ClassRules {
  readonly key: string;
  readonly name: string;
  /** The economy numbers its rules read, so an instance missing one, or holding one out of its bounds, is refused before it settles. */
  readonly reads?: readonly EconomyRead[];
  earn(input: ClassInput, settings: Settings): readonly Earning[];
  /**
   * Which of the character's received votes the crowd floor may pay, when the class neither paid nor charged them; every one when absent.
   * A class's per-vote earnings (`Earning.votes`) must carry the vote's `act`, `quadrant`, `at` and `kind`, since the floor's shield matches
   * a received vote to an earning on all four: an earning that leaves one out shields nothing, and the floor is paid on top of it.
   */
  floorOn?(reaction: ReceivedReaction): boolean;
}

/* ------------------------------------------------------------------- the instance ---- */

/**
 * The words The System says in the instance's own voice, each with `{season}` where the season's
 * number goes. In character, so they may bluff ("The fiction may lie; the log never does").
 */
export interface Copy {
  /** The title of a season's Roster Report thread, with `{season}` where the season's number goes (the season's thread, `seasons.turns_thread`). */
  readonly rosterThreadTitle: string;
  /** The title of a season's Pound thread, with `{season}` (`seasons.pound_thread`); the season's first give-up opens it (0540). Needed once the Pound is open. */
  readonly poundThreadTitle?: string;
  /** The title of a season's Staff Meetings thread, with `{season}` (`seasons.meetings_thread`). Where it is left out, the minutes are not posted (0439). */
  readonly meetingsThreadTitle?: string;
  /** The title of a season's Banlist thread in the staff announcements, with `{season}`; the season's first ban entry opens it. Comes with `banlistEntry`, or neither. */
  readonly banlistThreadTitle?: string;
  /**
   * The code line of a ban's entry in the Banlist, which states the ban and links the post that tipped the bar: `{character}` (the banned character's name), `{days}`, `{rule}` (the rule in plain words) and
   * `{post}` (the post's link target, once, inside a `[url=…]`). A persona's own line goes under it. Comes with `banlistThreadTitle`, or neither.
   */
  readonly banlistEntry?: string;
  /**
   * The code line of the Banlist entry of a ban a card's match laid, for the side that lost it: `{character}` (the banned character's name), `{days}`, `{card}` (the card's name), `{against}` (the other side's name),
   * `{amount}` and `{againstAmount}` (what each settled at, as Aura with two decimals) and `{post}` (the post the card was played from, once, inside a `[url=…]`). Needed, with `banlistDuelTied`, where the instance
   * has a Banlist and a card with a `duel`. A persona's own line goes under it.
   */
  readonly banlistDuelLost?: string;
  /** The same line for a match that ended in a tie, which bans both sides; the same tokens. */
  readonly banlistDuelTied?: string;
}

/**
 * A member rank, as a 2003 postbit shows one: its name, from a settled season standing up.
 * Ranks are listed ascending, the first from 0; a standing below 0 holds the first.
 */
export interface Rank {
  readonly name: string;
  readonly from: Hundredths;
}

/**
 * A style of pips, the row a postbit draws beside a rank: a full and an empty image, named for the
 * screens to draw. The instance's `default` is every character's until its player picks another.
 */
export interface PipStyle {
  readonly key: string;
  readonly name: string;
  readonly full: string;
  readonly empty: string;
}

/**
 * A staff character an instance seeds (0043): a Boss or a Mod Bot, a character with no account behind it. The seed makes
 * it once; `title` and `signature` are its profile's (a title of at most 40 characters, a signature of at most 500).
 */
export interface StaffSeed {
  readonly key: string;
  readonly name: string;
  readonly title: string;
  readonly signature: string;
  /** Its pronouns; left out, the instance's default (`Settings.pronouns`). */
  readonly pronouns?: PronounSet;
}

/* ----------------------------------------------------------------- The System's content ---- */

/** The standing orders' stock lines: what The System says when a model call is out of budget or fails. */
export type StockLines = Readonly<Record<StockLineKey, readonly string[]>>;

/** One dumb multiple-choice question a Mod Bot asks of whoever tries to talk it down. */
export interface QuizQuestion {
  readonly question: string;
  readonly choices: readonly string[];
  /** The right choice; one of `choices`. */
  readonly answer: string;
}

/** How a Mod Bot's visit can be intercepted: a quiz, a bribe (in hundredths of an orb), or a distraction. */
export type Weakness =
  | {
    readonly kind: 'quiz';
    readonly questions: readonly QuizQuestion[];
    /** The instance's own steer for the question the Mod writes about a post (at most 300 characters); left out, its tastes steer. */
    readonly quizBrief?: string;
  }
  | { readonly kind: 'bribe'; readonly price: Hundredths }
  | { readonly kind: 'distraction' };

/**
 * A bundle a persona's file authors (an arc beat's, fangame split design, section 5): parts that share one id when they are queued, each an ordinary move with its own Act. A part
 * names the move kind it is and its params; a param may name the board another part of the bundle makes by that part's role (`{role}`), or one an earlier beat's bundle made
 * (`{role, beat}`). The writer's fixed params are the writer's: a name here is held to the kind's own bounds and not to the instance's board-name style. A slot is a param the Boss
 * fills in at the meeting, with a default that is played where it leaves the beat out; a name the Boss fills into a slot is held to the style.
 */
export interface BundleTemplate {
  readonly name: string;
  readonly parts: readonly {
    readonly role: string;
    readonly kind: string;
    readonly params: Readonly<Record<string, unknown>>;
    readonly slots?: Readonly<Record<string, { readonly default: unknown; readonly hint: string }>>;
  }[];
}

/**
 * One step of a persona's plan (fangame split design, sections 1 and 2). Not a Mod Bot's patrol `beats` (the boards it watches): the arc's tables in SQL are `arc_beat_events` and
 * `persona_arcs`. The brief is the Boss's private intent, shown at a meeting only once the beat has unlocked: code opens the window, and the Boss picks the moment. `due` makes it
 * required by a point of the season, and leaves it out (the beat is optional) and it lapses at the season's end. A mini-arc is a beat outside the arc's order; it plays once a season
 * unless its writer marks it `repeatable`, and is never due.
 */
export interface Beat {
  readonly key: string;
  /** Every one must hold, and the tick checks them (public facts only). */
  readonly unlock: readonly Condition[];
  readonly brief: string;
  readonly due?: Due & { readonly phase?: PhaseName };
  readonly bundle?: BundleTemplate;
  readonly repeatable?: boolean;
  /**
   * The beat announces itself (the arc announcements design, sections 2 and 3): the meeting that plays it opens a staff thread and writes a post in the Boss's voice. The hint guides the
   * title, and the defaults and `push` are authored words, bounded by `ANNOUNCE_MOST`, `PITCH_MOST` and `PUSH_MOST` (engine/system/beats.ts). The default title is held to `titleMaxLength`.
   * `push` is the line the Boss is given to push the initiative in its pool calls. A beat with no block changes nothing.
   */
  readonly announce?: {
    readonly titleHint: string;
    readonly defaultTitle: string;
    readonly defaultBody: string;
    readonly defaultPitch: string;
    readonly push: string;
  };
  /**
   * A worry shown before the beat unlocks (section 6): while every `unlock` condition holds and the beat has no event, the `brief` is at the Boss's meetings and the `mood` in its pool
   * calls. It names the worry, never the idea.
   */
  readonly leadIn?: {
    readonly unlock: readonly Condition[];
    readonly brief: string;
    readonly mood: string;
  };
}

/**
 * A persona in the instance's one roster (the staff roster design, section 1): a staff character and the mind that plays
 * it. Every persona carries every field a Boss has and every field a Mod Bot has, so any persona can hold any office
 * without a second shape.
 */
export interface Persona extends StaffSeed {
  /** Who this persona is, in its own words: no premise and no answer rules; the engine sets it in its office's frame (`personaPrompt`). */
  readonly selfPrompt: string;
  /** A line it adds in that office only. */
  readonly officeLines?: Readonly<Partial<Record<PostingOffice, string>>>;
  /** How long it writes: `usual` in words, for its prompt; `most`, the most characters of a reply. Left out, it keeps the engine's bound (staff voices design, section 3). */
  readonly length?: { readonly usual: string; readonly most: number };
  /** How soon it answers a summons while it is online: at least `least` and at most `most` minutes after it (engine/system/summons.ts). Left out, `DEFAULT_PACE`. */
  readonly pace?: Pace;
  /** Whom it passes over and why, one line of at most 300 characters: asked to answer, it may pass instead (engine/system/pass.ts). Left out, it answers everyone. */
  readonly ignores?: string;
  /** What it draws, in its own words, for the artist it hands a drawing to: at most 400 characters. Left out, it does not say. */
  readonly draws?: string;
  /**
   * How it writes about what it did itself: a move's line, how its own move ended, its minutes, announcements and descriptions, its arrival, its farewell and its line on its
   * season. The engine sets these words in its own frame (`announcingText`) and adds them only to the calls that may write such words. Some of those also answer or judge a player (a
   * filing with a move to spend, a turn that may rule on a request), and the frame says that part keeps the usual way. Left out, those prompts say nothing of it. At most `ANNOUNCING_MOST` characters.
   */
  readonly announcing?: string;
  /** What it is into on its first day. */
  readonly startingHobby: string;
  /** A line of temperament, for an admin reading the roster and for the meeting to be told. */
  readonly temperament: string;
  /** For a reinvention: the key of the persona whose memory this one picks up. */
  readonly inheritsMemoryOf?: string;
  /** Its own phase numbers as a Boss, clamped into the engine's caps (`PHASE_CAPS`). */
  readonly phases?: PhaseOverrides;
  /**
   * How often and when it visits (the chattier staff design), each field left out taking `Settings.pool.sessions`'s. `hours` are the whole UTC
   * hours it favors, at least one and none twice.
   */
  readonly habits?: { readonly perDay?: number; readonly minutes?: { readonly least: number; readonly most: number }; readonly hours?: readonly number[] };
  /** The kinds of board it likes to patrol. (Not an arc's beats: see `arc`.) */
  readonly beats: readonly string[];
  /** Its season arc: the plan for how a season goes as Boss, beat by beat, a secret even from the Boss until a beat unlocks. Left out, it runs as every persona does. */
  readonly arc?: readonly Beat[];
  /** Beats outside the arc's order, unlocked by their own conditions. */
  readonly miniArcs?: readonly Beat[];
  /**
   * Beats a successor plays (the arc announcements design, section 7): written so any persona plays them in its own voice, and unlocked by what this persona's own beats did
   * (`beatLanded` with `of: 'predecessor'`). Never `due`, never `repeatable`; each lapses at the season's end.
   */
  readonly aftermath?: readonly Beat[];
  /** Move kinds it does not use until the named beat unlocks; until then the kind is not shown at its meetings and an answer naming it is dropped and recorded. */
  readonly holdsBack?: readonly { readonly kind: string; readonly until: string }[];
  /** The predicate keys it lobbies for. */
  readonly petRules: readonly string[];
  /** How long its visits run, in hours, and which bands it pushes for. */
  readonly strictness: { readonly visitHours: { readonly least: number; readonly most: number }; readonly bands: readonly string[] };
  readonly weakness: Weakness;
  /** `chat` for the chat model, `oldVoice` for the old completion model. */
  readonly voice: 'chat' | 'oldVoice';
  /** What persuades it on appeal, a line for its appeal prompt. */
  readonly persuadedBy: string;
  /** How it takes the crowd's reactions to its own Acts, in its own voice (the staff recap design, section 6): read by its recap. */
  readonly takesTheCrowd: string;
  /** How it takes words a card put in a post, in its own voice (section 3): read by its posts, its judgments and its recap. The engine computes nothing from it. */
  readonly takesACard: string;
  /** What it says at each standing order when a model call is out of budget or fails, in its own voice; the instance's `stockLines` stand in only for a speaker the roster does not hold. */
  readonly stockLines: StockLines;
  /**
   * What it posts in the thread when it is talked down, if no concession was written for the visit (the concession post design, section 3): three to eight lines, each at most 280 characters, each
   * quoting the visited post as the post does and each free to use `{who}`, which is filled with the interceptor's character's name.
   */
  readonly concessions: readonly string[];
}

/** Who does a duty: the season's Boss, the bot on the board's beat, the bot that filed, or a staff member by key; `agency` (`SystemContent.agency`) does `adoption` alone. */
export type DutyAssignee = 'boss' | 'beat' | 'filer' | 'agency' | (string & {});

/** The agency that places characters given up: a staff character with the one duty `adoption` and no office, so `selfPrompt` is the whole of who it is (the Pound design). */
export interface Agency {
  readonly key: string;
  readonly name: string;
  readonly tagline: string;
  readonly selfPrompt: string;
}

/** The stock lines under a ruling, for when the model's line cannot stand (engine/system/adoption.ts): one for a placement, one for none. */
export interface AdoptionLines {
  readonly placed: string;
  readonly nobody: string;
}

/** A feed an instance lets The System read for outside material: plain code fetches it; no model searches the web. */
export interface FeedSource {
  readonly name: string;
  readonly url: string;
}

/** What an office is, in an instance's words: the premise a persona holding it is built on, and the rules its answer keeps. */
export interface OfficeFrame {
  readonly premise: string;
  readonly answerRules: string;
}

/**
 * Everything The System needs from an instance: its roster of personas, who does each duty, the lines it falls back
 * on, what it reads from outside, what it leaves alone, and the shape of a board's name. The engine names this
 * interface and never an instance's persona.
 */
export interface SystemContent {
  /** Every staff persona the instance seeds: Bosses, Mod Bots and any other, one shape. */
  readonly roster: readonly Persona[];
  /** The roster key of the first season's Boss. */
  readonly firstBoss: string;
  /** What each office that posts is: set around a persona's own words by the engine (`personaPrompt`). */
  readonly offices: Readonly<Record<PostingOffice, OfficeFrame>>;
  /**
   * The title of the staff thread a landed move opens, by move kind (0437), with the tokens that kind fills: its parameters, its derived names, `{boss}` and `{move}`. A kind
   * with none is titled by its plain words. The seed carries these as the setting `systemThreadTitles`.
   */
  readonly threadTitles: Partial<Record<string, string>>;
  /** The title of a handover's thread, with `{boss}` (the arriving Boss's name) and `{season}` (the new season's number). The seed carries it in `copy`. */
  readonly handoverThreadTitle: string;
  /** The Roster Report's heading for each of its four lists (engine/system/roster.ts). */
  readonly rosterHeadings: { readonly newcomers: string; readonly announced: string; readonly landed: string; readonly reveals: string };
  /** The heading an entry opens under when its commentary could not be written. */
  readonly rosterStockHeading: string;
  /** The roster keys on staff when the instance is seeded (never the first Boss). */
  readonly firstStaff: readonly string[];
  /**
   * The roster keys seated as members when the instance is seeded (staff loop design, section 4): each has no office until the seed gives it one (cause `seed`) and debuts. Never the first Boss, never also in
   * `firstStaff`, no key twice. A persona in neither list waits.
   */
  readonly firstMembers?: readonly string[];
  readonly duties: Readonly<Record<Duty, DutyAssignee>>;
  /** Who rules on the letters where `duties.adoption` is `agency`. Not in the roster, and its key is no roster key. */
  readonly agency?: Agency;
  /** The instance's stock lines under a ruling; the engine's own (`ADOPTION_LINES`) where it gives none. */
  readonly adoptionLines?: AdoptionLines;
  readonly stockLines: StockLines;
  /** What the staff draw with (engine/system/canvas.ts): `sprites`, the ready-made pictures any of them may put in a drawing, each with its `about` and any `credit` its maker is owed. */
  readonly drawing?: { readonly sprites: readonly ReadySprite[] };
  /** One sentence about the pictures this community posts, told to the model that describes them; an instance that gives none tells it nothing. */
  readonly picturesAre?: string;
  readonly feeds: readonly FeedSource[];
  /** Subjects never amplified (politics, real tragedies); a starting list admins edit. */
  readonly realWorld: readonly string[];
  /**
   * Words the old-voice scrubber (engine/system/scrub.ts) refuses in a raw completion; a moderation blocklist, lower case, a
   * starting list admins edit. An entry may be several words.
   */
  readonly scrubWords: readonly string[];
  /**
   * The line a pitched thread's opening post ends with, `{url}` standing for the headline's link (docs/plans/2026-12-21-pitch-source-links-design.md,
   * section 1). One line of at most 80 characters, holding `{url}` once and no other `{...}` token; an instance that gives none gets no line.
   */
  readonly pitchSourceLine?: string;
  /** Material the community likes, a starting list The System learns more of. */
  readonly wheelhouse: readonly string[];
  /** Problems with a board name The System proposes; empty when it is in style. */
  nameStyle(name: string): string[];
  /**
   * The same style, said in the instance's own words for the meeting's prompt: what a name must look like, with a few
   * examples. The engine composes the prompt from this and never writes a community's style itself.
   */
  readonly nameStyleBrief: string;
}

/**
 * Content an instance gives to the server alone: imported by the edge functions that need it through the composition root
 * (supabase/functions/_shared/), never by the web app, so it never reaches the browser bundle. The day-in-gaming-history
 * calendar (engine/system/calendar.ts) is its first member; an instance may leave any member out.
 */
export interface ServerContent {
  readonly calendar?: Calendar;
}

/**
 * The instance's developer persona (the alerts design, section 3): the one in-character voice the glass has, on the Updates page. It
 * is written by the instance's admins and never by a model, so it is no part of `system`, which is all a model reads. `name` is the
 * staff character's; `tagline` is its profile title (at most 40 characters, which a profile holds); `avatar` is a key the instance's UI
 * turns into a picture (`InstanceUi.avatars`), as a pip style's key is. An instance with none stands on the engine's plain default.
 */
export interface DeveloperPersona {
  readonly name: string;
  readonly tagline: string;
  readonly avatar?: string;
  /** The developer's pronouns; left out, the instance's default (`Settings.pronouns`). */
  readonly pronouns?: PronounSet;
}

/**
 * The character that stands in for an author a veil withholds (card notes, Part 3): what every read shows in place of the real one while the veil is up.
 * The same shape as the developer persona, since the seed makes it a staff character the same way; an instance with none stands on the engine's plain default.
 */
export interface AnonymousPoster {
  readonly name: string;
  readonly tagline: string;
  readonly avatar?: string;
  readonly pronouns?: PronounSet;
}

export interface Instance {
  readonly key: string;
  readonly name: string;
  /** The providers a player of this instance can connect, in the order shown. */
  readonly providers?: readonly ProviderKey[];
  readonly copy: Copy;
  readonly classes: readonly ClassRules[];
  readonly cards: readonly CardRules[];
  /**
   * Cards that have left for good, each with the name it had and the refund a holder gets for every copy (hundredths of an orb). Its key is
   * no card's, in `cards` or in a `formerly`; the name is how an old log line still says it.
   */
  readonly withdrawn: readonly { readonly key: string; readonly name: string; readonly refund: Hundredths }[];
  readonly reactions: readonly ReactionKind[];
  readonly settings: Settings;
  readonly boards: readonly BoardSeed[];
  readonly ranks: readonly Rank[];
  readonly pipStyles: readonly PipStyle[];
  readonly system: SystemContent;
  /** Member groups: the ladder a character climbs and the groups moves confer. */
  readonly groups: GroupsContent;
  /** The developer persona; left out, the engine's default ("The developers", no tagline, no avatar). */
  readonly developer?: DeveloperPersona;
  /** The anonymous poster a veil shows for a withheld author; left out, the engine's default ("Anonymous", no tagline, no avatar). */
  readonly anonymous?: AnonymousPoster;
  /** The packs the Vending Machine sells, each a list of pulls over the cards' rarities (engine/rules/packs.ts). */
  readonly packs: readonly PackRules[];
  /** The machine's slots in grid order: the cards and packs it sells, each at a price (hundredths of an orb) and an availability. */
  readonly machine: readonly SlotSeed[];
  /** The gear a character can wear (engine/rules/cosmetics.ts); its art is `InstanceUi.gear`. */
  readonly gear: readonly GearRules[];
  /** The trophy kinds the code defines, and which are the places, the Boss's and the demand's. */
  readonly trophies: TrophyCatalog;
  /** What Random Events say. */
  readonly events: { readonly lines: readonly EventLine[] };
}
