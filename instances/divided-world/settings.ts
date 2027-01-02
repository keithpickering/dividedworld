/**
 * Divided World's starting economy: the design's section 10 table
 * (docs/plans/2026-10-28-core-loop-design.md), in hundredths of an orb. Every number is a
 * starting point the season review replaces with what the cast does, and every one is a
 * setting, the classes' and cards' own included (`economy`), so an override, the playtest
 * profile or a settings row retunes it without a deploy.
 */
import { deepFreeze, withOverrides } from '../../engine/rules/instance.ts';
import { MACHINE_DEFAULTS } from '../../engine/rules/packs.ts';
import type { Settings } from '../../engine/rules/types.ts';
import { PRONOUN_PRESETS } from '../../engine/rules/pronouns.ts';
import { DEFAULT_STRENGTHS } from '../../engine/system/pool.ts';

/** What the engine reads. */
export const defaults: Settings = deepFreeze<Settings>({
  walletCap: 600,
  vote: 10,
  halving: 0.5,
  /** A post's debate is followed for three days: long enough for a thread to catch fire over a weekend, short enough that a stale post is not a spark. */
  debateDays: 3,
  revealPerk: 0.2,
  reactionCap: 3,
  postEffects: 8,
  /** Twice Minus World's ratio, where giving a reaction paid a fifth of getting one and a vote is 10: reacting is worth a player's while (docs/plans/2027-01-01-card-economy-design.md). */
  crowdPayEach: 4,
  /** A fifth of a vote: a reaction a class neither pays nor charges still helps the character it lands on. */
  crowdFloor: 2,
  /** At most 0.40 orb a day, near a common card a day from reacting alone. */
  crowdPayMost: 10,
  charactersPerPlayer: 6,
  /**
   * The account function's door (docs/plans/2026-12-18-one-account-design.md, section 3). The IP trusted is the one in the header
   * Cloudflare sets, as the design names for Divided World; ten asks an hour from one IP, three for one address from one IP, two seconds on the
   * page before a new login, and throwaway addresses refused.
   */
  door: { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true },
  /** The signals an admin reads on the links page (the same design, section 5): ten votes in fourteen days, half to one account; thirty days of sign-in networks. */
  linkSignals: { votes: 10, days: 14, share: 0.5, networkDays: 30 },
  /** Daily, at 10:00 UTC: overnight across the Americas and mid-morning in Europe, so Aura is waiting when players wake (the launch design, section 5). */
  settlementCron: '0 10 * * *',
  /** Hourly, at a minute of its own, so the count never lands with the settlement's. */
  viewCountCron: '41 * * * *',
  /** One day a window, matching the daily settlement. */
  settlementLength: { unit: 'day', count: 1 },
  seasonLength: { unit: 'month', count: 3 },
  /** About four Turns a season. */
  turnCooldown: { unit: 'day', count: 21 },
  registrationMode: 'invite',
  /** Three open invites a player, each open for a week; an admin any number (the screens' design, section 12). */
  invitesPerPlayer: 3,
  inviteLifetime: { unit: 'day', count: 7 },
  /** Two minutes to fix a typo without "Last edited" (the screens' design, section 6). */
  editGrace: { unit: 'minute', count: 2 },
  /** Long enough for an effortpost; short enough that one post is never a page of its own. */
  postMaxLength: 20_000,
  /** A poll: at most ten options of a hundred characters under a question of two hundred; it lasts an hour at least, so a vote is not over before it is seen, and two weeks at most, so none sits open for good. */
  pollOptionsMax: 10,
  pollQuestionMax: 200,
  pollOptionMax: 100,
  pollLastsMin: { unit: 'hour', count: 1 },
  pollLastsMax: { unit: 'day', count: 14 },
  titleMaxLength: 120,
  /** A page of a thread: long enough to read in one sitting, short enough to load at once. */
  postsPerPage: 20,
  /** HOT: ten replies in the last 7 days. */
  hotReplies: 10,
  /** The community writes in English; the stemming follows (a Postgres text search configuration, so `simple` is there for a language it has none for). */
  searchLanguage: 'english',
  /** A relevance search ranks the newest 5,000 matches: a common word fills that at once, so a busy instance pays for 5,000 rows, never for millions. */
  searchRankPool: 5000,
  /** On: the System plan's Task 13, at launch (the launch design, section 5). */
  systemEnabled: true,
  /** The instance runs a completion endpoint, so a card that writes in the old voice is sold and played. */
  oldVoice: true,
  startingPack: 'starter',
  /** An edit makes a card that writes wait half a minute for the editing to stop before it writes again. */
  cardWriteSettleSeconds: 30,
  /** The old voice's model holds 1024 tokens, the prompt and the text together. */
  oldVoiceWindow: 1024,
  /** The model is GPT-2's family, so the counter is exact. */
  oldVoiceTokenizer: 'gpt2',
  /** A play leaves room for at least 256 tokens of prompt, so a play may buy at most 768. */
  oldVoicePromptFloor: 256,
  /** A call under nine tenths of the tokens it asked for was ended by the voice. */
  cardWriteFullShare: 0.9,
  /** A tail goes on in a new paragraph up to three times after the voice ends a call. */
  cardWriteTopUps: 3,
  /** A tail's words land about 75 tokens at a time, which is about ten seconds on this server. */
  cardWritePieceTokens: 75,
  /** Five minutes with no new words ends a tail. */
  cardWriteQuietSeconds: 300,
  /** A character a player makes starts with it/its, as every character did before pronouns; its player changes it on the character's page. */
  pronouns: PRONOUN_PRESETS.it,
  /** Daily, at 11:00 UTC, an hour after the settlement, so the Boss's digest holds the newest standings. */
  meetingCron: '0 11 * * *',
  /**
   * The ramp of a season: a gentle two-week honeymoon, a long reign, a three-week meltdown. Starting points
   * the season review replaces with what the cast does. A move's longest run grows with the phase: a week in
   * the honeymoon, four in the reign, six in the meltdown.
   */
  phases: {
    honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
    reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
    meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
  },
  /** An outgoing Boss's moves stay in force three days while the new Boss reviews them. */
  inheritanceGraceDays: 3,
  /** The two most recent Bosses sit out the draw for the next one, so a Boss does not come straight back. */
  rosterRecentExcluded: 2,
  /** A move that reshapes a board waits a day for an admin to hold it. */
  structuralHoldHours: 24,
  /** A starting point: twenty in-character lines a day from the light model; past it, stock lines stand in. */
  microEventDailyCalls: 20,
  /** A starting point: the Boss's digest holds the ten hottest threads a day of its window. */
  digestThreads: 10,
  /** A starting point: the digest lines thirty boards, and the busiest half and the quietest half when there are more, so a Boss can see a forum with five posts in it. */
  digestBoards: 30,
  /** A starting point: a board line counts its posts over the last three weeks. */
  digestBoardDays: 21,
  /** A thread moved off a board is listed on it for a week as a stub that says where it went, then the board forgets it. */
  movedStubDays: 7,
  /** The Boss writes its farewell and its handoff at its last meeting, within a day and a half of the season's end. */
  farewellWindowHours: 36,
  /** The Boss's word is read for the floor's three days and a margin of a day (96 hours, at least the floor's 78): a quiet board is not met every day, and the word must not lapse before the meeting that follows it. */
  talkingPointsHours: 96,
  /** A meeting at least every third day, whatever the board did: a quiet board is not made to talk daily, and the staff never go more than three days without one. */
  meetingFloorDays: 3,
  /** A bundle the Boss composes in a meeting holds at most four parts. */
  bundleMostParts: 4,
  /** A bundle an arc's beat authors holds at most eight: it costs nothing from the bank, so a writer's bundle is bounded here and not by the bank. */
  bundleAuthoredMostParts: 8,
  /** A starting point: the digest quotes the eight top posts a day of its window, and lists eight of each list that is no window's flow (standings, moves, quotes, the Boss's reactions), unscaled. */
  digestExcerpts: 8,
  /** How many conversations with waiting replies the digest shows a pool persona (the chattier staff design): six a day of its window. */
  digestConversations: 6,
  /** A starting point: the digest shows five polls a day of its window, the most voted first. */
  digestPolls: 5,
  /** A starting point: the digest shows five spun threads a day of its window. */
  digestSpins: 5,
  /** A starting point: the digest shows five plays a day of its window. */
  digestPlays: 5,
  /** A starting point: the digest's standouts count the week before the meeting, whatever its window. */
  digestStandoutDays: 7,
  /** A starting point: each quoted post is cut to 280 characters. */
  digestExcerptChars: 280,
  /** A starting point: a Boss remembers its forty strongest opinions of characters; the rest fade, which keeps its memory (read at every meeting) small. */
  memoryOpinions: 40,
  /** A starting point: a Boss holds at most twenty grudges at a time, most important first. */
  memoryGrudges: 20,
  /** A starting point: a Boss keeps thirty subjects it has learned the community likes. */
  memoryWheelhouse: 30,
  /** A starting point: a Boss leaves thirty real-world subjects alone. */
  memoryRealWorld: 30,
  /**
   * The staff roster's posting pool (the staff roster design, sections 4 to 6). Starting points: twenty posts a week, a fifth of a day's held
   * back for personas with little history, one new thread a week, common cards only, a priority that reads the last four weeks of a
   * persona's posts, a Boss that reads its twelve newest notes at a meeting, a pool persona that reads the eight newest posts of the thread it writes in, the engine's strengths (the first five triggers outrank the
   * last three), and a round every fifteen minutes (the chattier staff design; the daily pick and its posts came at 17:37 UTC before it). Replies are not the round's: the summons run
   * answers them by the minute (the summoned staff design).
   */
  pool: {
    weekly: 20,
    holdback: 0.2,
    threadsWeekly: 1,
    // The staff pitches design, section 2: the meeting may pitch two threads a week for a persona to start, each in its own words or passed.
    pitchesWeekly: 2,
    cardRarityMost: 'common',
    priorityDays: 28,
    notesRead: 12,
    chatterThreadPosts: 8,
    strengths: { ...DEFAULT_STRENGTHS },
    // The chattier staff design: a persona visits three times a day for twenty to sixty minutes, awake from 13:00 to 05:00 UTC; a reply waits
    // two days for a turn; a persona takes six turns in a thread and ten in a visit, and replies spend characters, not turns (below); a round (picks, pitches, visits) runs every fifteen minutes.
    sessions: { perDay: 3, minutes: { least: 20, most: 60 }, waking: { from: 13, to: 5 } },
    turns: { waitHours: 48, perThread: 6, perSession: 10 },
    // The summoned staff design, section 6: the characters the replies may spend in any 24 hours, about 300 replies. With four personas the turn limits above come first.
    // Whole posts design, section 5, a DRAFT for the owner to tune: the most a persona reads of a thread.
    charsPerDay: 4_000_000,
    readMost: 40_000,
    // A database whose `pool` row an admin has tuned keeps its own cron: the release's seed fills only missing keys
    // (`seed_setting`, 0355), so the fifteen-minute rounds reach a tuned instance only when an admin sets this there.
    // A once-a-day cron still loses no pick: one kept past its day is written in the next round.
    chatterCron: '*/15 * * * *',
    // The staff loop's design (docs/plans/2026-12-21-staff-loop-design.md, section 1): a reply to a post that sits on one staff post is kept half the time,
    // on two a quarter, and so on. A first guess, tuned from play.
    backoff: { keep: 0.5 },
  },
  /**
   * The Mod Bots (the Mod Bots design): a Mod holds at most three moves the Boss hands it and sets a rule for at most a week; a visit lasts two to twelve
   * hours; six patrols a day, each reading five posts drawn from the newest twenty; a report costs 0.25 Orbs and an appeal 0.50 (refunded when upheld); sixty judgments and sixty filing
   * lines a day; a tail lasts a day; no more than three public punishments of one character in a week; the filing run looks every five minutes and files
   * a visit left ten minutes past due as it stands.
   */
  modBots: { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, reportPrice: 25, reportsPerDay: 3, judgmentsPerDay: 60, filingLinesPerDay: 60, appealPrice: 50, tailHours: 24, cap: { punishments: 3, days: 7 }, filingCron: '*/5 * * * *', filingGraceMinutes: 10, quizQuestionsPerDay: 60, quizWriteMinutes: 15, concessionsPerDay: 60, concessionWriteMinutes: 15 },
  /**
   * The warn bar (the Mod Bots design, section 5): ten points; a minor breach adds 2, a moderate one 4, a severe one 7; each drops off 14 days after it
   * lands; a full bar brings a ban of 1 day, then 3, then 7, and every later ban in the season is 7 days.
   */
  warnBar: { size: 10, bands: { minor: 2, moderate: 4, severe: 7 }, decay: { unit: 'day', count: 14 }, banDays: [1, 3, 7] },
  /**
   * The apology (the member groups design, section 5): a barred character may apologize to one move once a day, the judge hears ten at a run, and its ruling is
   * at most 80 words. One still unruled after 48 hours is handed back, and the character may write again (the apology return design).
   */
  apology: { apologyEveryHours: 24, apologyJudgeBatch: 10, apologyRulingMaxWords: 80, apologyStaleHours: 48 },
  /**
   * The owed lines (the persona-lines design, section 1.4): a line owed for an act that has happened waits 15 minutes for the staff run to voice it, then the tick pays it from the
   * speaker's stock; at most 60 are voiced a day, and a run takes 20.
   */
  owedLines: { graceMinutes: 15, perDay: 60, perRun: 20 },
  /**
   * The code of conduct's numbers (the conduct design, sections 5 and 7): an account holds at most three reports to admins open at once. The admin
   * address, where replies to a moderation email go so an appeal reaches a person, is the owner's to set when the instance deploys: null until then.
   */
  conduct: { openReportsMost: 3, adminAddress: null },
  staffRequests: { daysMost: 3, meetingMost: 10 },
  /**
   * The cosmetics (the cosmetics design): a character wears up to twelve pieces, each reaching up to 0.4 of the portrait's width past an
   * edge; a postbit shows three trophies; a Random Event gets one chance per character in a 15-minute window and at most four in a rolling
   * day, and is mostly a line, now and then a found piece of gear (about one event in twenty-six) or a found card (about one in sixteen). An event's rarity is
   * rolled after its outcome, by eventRarity, among the rarities that hold an event of that outcome; every event is common unless it says otherwise.
   * Starting points the season review replaces.
   */
  cosmetics: {
    gear: { wornMost: 12, reach: 0.4 },
    trophies: { shownMost: 3 },
    events: {
      windowMinutes: 15,
      dayMost: 4,
      outcomes: { line: 70, gear: 3, card: 5 },
      gearRarity: { common: 80, uncommon: 17, rare: 3 },
      cardRarity: { common: 80, uncommon: 17, rare: 3 },
      eventRarity: { common: 80, uncommon: 15, rare: 4, legendary: 1 },
    },
  },
  /**
   * The Trading Post (`docs/plans/2026-11-21-trading-post-design.md`): an offer stays open a week, an account holds five open at once, and an offer is at most
   * eight lines and sixty copies on each side.
   */
  trading: { offerHours: 168, openMost: 5, linesMost: 8, copiesMost: 60 },
  /**
   * The Pound (`docs/plans/2026-12-21-the-pound-design.md`): a letter costs half an orb of Aura, a file takes letters for a day and refunds them where it is still unruled two days after it closed,
   * a file holds eight letters and at most twenty files are ruled on in a day.
   */
  pound: { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: 20 },
  /**
   * The Pound's two waits (`docs/plans/2026-12-23-pound-waits-design.md`): a character given up can't be taken back for three days, so somebody else may get it, and one that came out
   * of the Pound can't be given up again for a week.
   */
  poundWaits: { takeBack: { unit: 'day', count: 3 }, giveUp: { unit: 'day', count: 7 } },
  /**
   * The Aura multiplier (`docs/plans/2026-12-27-aura-multiplier-design.md`): Aura counts once over when a week's posts average four reactions, more when they draw fewer and less when
   * they draw more, from a quarter to three times. Ten posts at the average are mixed in, so a quiet week's few posts move it little.
   */
  auraMultiplier: { reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 },
  /** Equal to `pool` in data-api.json, the Data API's pool size: changed with it, as a test holds. */
  warmConnections: 2,
  // A dollar a day is about 100 animations or 280 stills (docs/plans/2027-01-01-picture-descriptions-design.md, section 5).
  pictures: { dollarsPerDay: 1, perCharacterPerDay: 40 },
  /** A board's name is at most 60 characters, whoever proposes it. */
  boardNameMaxLength: 60,
  /** A starting point: no move runs longer than six weeks. */
  moveExpiryMostDays: 42,
  /** A starting point: no move expires sooner than a day after it lands, so a player always has time to meet its demand. */
  moveExpiryLeastHours: 24,
  /** A met demand ends its move within about five minutes (longer when more moves are in force than the cap below allows per minute). */
  demandCheckMinutes: 5,
  /** Forty demand checks a minute keeps the tick's one transaction short; an instance with more moves in force than that waits a little longer. */
  demandChecksPerTick: 40,
  /** The meeting runs on the strong model, small lines on the light one; model ids as the claude-api skill listed them on 2026-12-21. */
  modelTiers: { strong: 'claude-opus-5-6', steady: 'claude-sonnet-5-6', light: 'claude-haiku-5-5' },
  /** A starting point the season review replaces: a day is pivotal at twice the site's usual activity or the crowd's, a diary of a week, and entries that stay short. */
  recap: { pivotalSiteFactor: 2, pivotalCrowdFactor: 2, pivotalCrowdLeast: 10, diaryDays: 7, itemsMost: 6, looseEndsMost: 4, changesMost: 3, looseEndDays: 5, threadsMost: 8, postsMost: 6, repliesMost: 8 },
  /** Presence (the staff design, section 2): five minutes listed after the last poll, fifteen names, a poll every 30 seconds. */
  presenceWindow: { unit: 'minute', count: 5 },
  presenceNames: 15,
  presencePollSeconds: 30,
  /** A card set face down stays set a week if nothing springs it (the card mechanic's design, section 3). */
  setLasts: { unit: 'day', count: 7 },
  /** A card reaches a character from uncommon, a thread from uncommon (Good Vibes; Main Event is rare) and a board only as a legendary (the card mechanic's design, section 7). */
  reachRarity: { character: 'uncommon', thread: 'uncommon', board: 'legendary' },
  /**
   * A character effect lasts at most a week; a thread's at most a week too (Feelin' Glam; the owner's answer 5 in docs/plans/2026-11-11-card-notes-design.md:
   * a thread is no stronger than a character). Good Vibes and Main Event keep their own shorter times. A board's lasts at most a day.
   */
  reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 7 }, board: { unit: 'day', count: 1 } },
  /** Every minute-jobs 10 minutes, the filing job 15 (its cron is every 5), the hourly count 30, the daily jobs 30 (the job-health design, section 2). */
  jobGraceMinutes: {
    'kayfabb-chatter': 30,
    'kayfabb-conceal': 10,
    'kayfabb-log-check': 30,
    'kayfabb-mail': 10,
    'kayfabb-meet': 30,
    'kayfabb-outbox': 10,
    'kayfabb-requests': 30,
    'kayfabb-search-rebuild': 10,
    'kayfabb-settle': 30,
    'kayfabb-staff': 15,
    'kayfabb-summons': 10,
    'kayfabb-system-tick': 10,
    'kayfabb-trade-expiry': 15,
    'kayfabb-view-counts': 30,
    'kayfabb-warm-reads': 10,
    'kayfabb-write': 10,
  },
  /**
   * Hints (the alerts design's section 5): a pattern needs a crowd (eight reactions in the window, so one stray reaction is never a trend),
   * a clear lead (six in ten in one quadrant), and a real split (three in ten on each side to be divisive), counted over six hours.
   * Starting points the season review replaces.
   */
  hints: { least: 8, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } },
  /**
   * What toasts until a player chooses (the alerts design's section 8): news about their own characters and the rulings and updates that
   * concern them. Followed threads, hints and season news are the quieter kinds, and wait in Alerts unless a player turns them on.
   */
  toastDefaults: ['quote', 'mention', 'cardOnYours', 'cardEnded', 'trapStruck', 'trapSprang', 'ruling', 'settlement', 'update', 'trophy', 'beltLost', 'beltBack', 'tradeTaken', 'tradeExpired', 'tradeClosed'],
  /**
   * The numbers a card gives the screens: a Whoops! layer is washed clean at 95%, the last specks not being worth chasing across a phone.
   * Autocorrect's tape: `pace` is how fast a strip peels, in pixels a second; `pickMs` how long the author holds a press still at an
   * end before the corner is up, the held press that turns a drag's peek into a peel; `give` how far a drag goes before a strip lets
   * go, in pixels; `peekStayMs` how long a peeled corner stays curled; `peekSettle` how fast it settles back, in pixels a second. Graffiti's wall holds ink over at most `graffiti.limit` percent of its cells.
   * Laugh Track's audience: `line` is where a reader's line sits in the viewport (percent from the top),
   * `reachRem` how far a cue reaches from the line, `murmurMost` how much of a hit a murmur is (percent), `fadeMs` how long a sound fades
   * and `markMost` how much of its underline a cued place shows at its nearest (percent).
   * Heads Will Roll's orbit: `overMass` is what an Overreaction head's count is multiplied by for its mass, `suns` how many of the heaviest heads are suns, `mostTurns`
   * the most turns a second a head rolls, and the reel-in takes `reelBase` seconds plus `reelPerSpeed` for each of the head's own widths it moves a second.
   * Tune It Out's set: `snowWidth` and `rollWidth` are how far off a dial may be (a share of its range) before the snow is thickest and the roll fastest; `tolerance` is how close both must be to lock;
   * `step` is what one arrow press turns a dial and `turns` how many turns its whole range is; `channels` and `channelWidth` are the false stations on the plane and how wide each is;
   * `segmentMs` is how long a channel plays before its signal slips, and `mostRoll` the most screens a second the picture rolls.
   */
  cardSettings: { 'whoops.clean': 95, 'autocorrect.pace': 90, 'autocorrect.pickMs': 1000, 'autocorrect.give': 34, 'autocorrect.peekStayMs': 300, 'autocorrect.peekSettle': 300, 'laughTrack.line': 40, 'laughTrack.reachRem': 12, 'laughTrack.murmurMost': 35, 'laughTrack.fadeMs': 250, 'laughTrack.markMost': 100, 'youWereSaying.eraseCps': 6, 'youWereSaying.retypeMs': 2000, 'youWereSaying.typeCps': 40, 'graffiti.limit': 40, 'consoleSlog.rhythmMs': 450, 'consoleSlog.perStep': 5, 'consoleSlog.mostPerPress': 8, 'consoleSlog.drain': 12, 'consoleSlog.bands': 16, 'consoleSlog.near': 40, 'headsWillRoll.overMass': 2, 'headsWillRoll.suns': 2, 'headsWillRoll.mostTurns': 0.5, 'headsWillRoll.reelBase': 0.8, 'headsWillRoll.reelPerSpeed': 0.12, 'tuneItOut.snowWidth': 0.18, 'tuneItOut.rollWidth': 0.18, 'tuneItOut.tolerance': 0.025, 'tuneItOut.step': 0.008, 'tuneItOut.turns': 1.5, 'tuneItOut.channels': 3, 'tuneItOut.channelWidth': 0.08, 'tuneItOut.segmentMs': 12000, 'tuneItOut.mostRoll': 2.2, 'adFlock.cover': 1.1, 'adFlock.most': 9, 'adFlock.overhang': 14, 'adFlock.spawns': 3 },
  /** The classes' and cards' own numbers from the same table, each named for what reads it. */
  economy: {
    /** "Early" is among this many first players to react to a post. */
    'lurker.earlyPlayers': 3,
    /** An early reaction that matches where the post ends up. */
    'lurker.earlyMatch': 10,
    /** An early call is paid once this many other players have reacted to the post. */
    'lurker.crowd': 3,
    /** A spun thread pays once replies come from this many other players. */
    'lurker.spunThreadRepliers': 3,
    'lurker.spunThread': 20,
    /** Posts in a window before each further one costs. */
    'lurker.postsAllowed': 3,
    'lurker.overPosting': -10,
    /** A spark pays this once, in the window its debate first holds `tweener.catalystVoices` other players, `tweener.catalystReturned` of them posting twice or more. */
    'tweener.catalyst': 20,
    'tweener.catalystVoices': 3,
    'tweener.catalystReturned': 2,
    'heel.saltyOutdraws': 20,
    /** What one vote of heat pays the Heel, in votes' worth. */
    'heel.heatVotes': 2,
    'face.cardOutdraws': -20,
    'jabroni.saltyLanded': 20,
    /** What one vote of the groan pays the Jabroni, in votes' worth. */
    'jabroni.groanVotes': 2,
    /** Evergreen: what a calm-positive vote on an old post of the Technician's pays, on top of Respected. */
    'technician.evergreen': 5,
    /** How many whole days old a Technician's post is when a calm-positive vote on it first pays Evergreen. */
    'technician.evergreenDays': 3,
    /** Playing Whoops! on a long post costs 0.25 per 1,000 characters of the target, at most 1.00 on top of its price at the machine. */
    'whoops.perLength': 25,
    'whoops.lengthStep': 1000,
    'whoops.mostAdded': 100,
    /** Console Slog costs more on a long post: 0.25 per 500 characters of the target, at most 2.00 on top of its price at the machine. */
    'consoleSlog.perLength': 25,
    'consoleSlog.lengthStep': 500,
    'consoleSlog.mostAdded': 200,
    /** Autocorrect: playing it costs 0.25 per 100 characters it covers, at most 1.00 on top of its price at the machine. */
    'autocorrect.perVolume': 25,
    'autocorrect.volumeStep': 100,
    'autocorrect.mostAdded': 100,
    /** Autocorrect's author cannot save a peel until 24 hours after the play lands; 0 holds none. */
    'autocorrect.holdHours': 24,
    /** Hot Box's author cannot air it out until 24 hours after the play lands; 0 holds none. */
    'hotBox.holdHours': 24,
    /** Laugh Track: playing it costs 0.05 for each cued place past the first five, at most 1.00 on top of its price at the machine. */
    'laughTrack.perPlace': 5,
    'laughTrack.freePlaces': 5,
    'laughTrack.mostAdded': 100,
    /** You Were Saying?: a play writes 50 tokens and 50 more for each step, at most 300, and each step costs 0.25 on top of its price at the machine. */
    'youWereSaying.baseTokens': 50,
    'youWereSaying.stepTokens': 50,
    'youWereSaying.stepPrice': 25,
    'youWereSaying.mostTokens': 300,
    /** It's Curtains: the second curtain on a post costs 1.00 on top of its price at the machine, the third 2.00. */
    'itsCurtains.secondAdd': 100,
    'itsCurtains.thirdAdd': 200,
    /** Cut to Pieces: 24 pieces cost 2.00 on top of its price at the machine, 48 pieces 6.00, and 12 nothing more. */
    'cutToPieces.add24': 200,
    'cutToPieces.add48': 600,
    /** Jimmy Wails's drive: the four amounts a gift may be, in hundredths (0.10, 0.25, 0.50 and 1.00). */
    'jimmyWails.gift1': 10,
    'jimmyWails.gift2': 25,
    'jimmyWails.gift3': 50,
    'jimmyWails.gift4': 100,
    /** The percentage of every gift The System keeps as overhead, rounded up; the rest reaches the post's author. */
    'jimmyWails.overhead': 25,
    /** The Boss's moves on the machine, from the engine's own starting numbers. */
    ...MACHINE_DEFAULTS,
  },
});

/** The playtest's shorter season and cooldown, kept apart from the defaults they replace. */
export const playtestOverrides: Partial<Settings> = deepFreeze<Partial<Settings>>({
  seasonLength: { unit: 'week', count: 3 },
  turnCooldown: { unit: 'day', count: 7 },
});

export const playtest: Settings = withOverrides(defaults, playtestOverrides);

