import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANONYMOUS_STAFF_KEY, BRIBE_BOUNDS, DEFAULT_ANONYMOUS, DEFAULT_DEVELOPER, SETTING_FIELDS, deepFreeze, dropUnknownFields, instanceProblems, offeredReactions, serverContentProblems, settingsProblems, withOverrides } from './instance.ts';
import { ANNOUNCING_MOST } from '../system/prompt.ts';
import type { Instance, Persona, Settings, SystemContent } from './types.ts';
import { PHASE_CAPS } from '../system/phases.ts';
import { ANNOUNCE_MOST, LEAD_IN_BRIEF_MOST, MOOD_MOST, PITCH_MOST, PUSH_MOST } from '../system/beats.ts';
import { DUTIES } from '../system/duties.ts';
import { STOCK_LINE_KEYS } from '../system/stock.ts';
import { DIGEST_MOST } from '../system/digest.ts';
import { testGroups } from './test-system.ts';
import { PRONOUN_PRESETS } from './pronouns.ts';
import { JOBS } from './jobs.ts';
import { CHATTER_WORDS_MOST } from '../system/chatter.ts';

const settings: Settings = {
  walletCap: 600,
  vote: 10,
  halving: 0.5,
  debateDays: 3,
  revealPerk: 0.2,
  reactionCap: 3,
  postEffects: 8,
  crowdPayEach: 2,
  crowdFloor: 2,
  crowdPayMost: 10,
  charactersPerPlayer: 6,
  settlementCron: '17 8 * * *',
  viewCountCron: '41 * * * *',
  invitesPerPlayer: 3,
  inviteLifetime: { unit: 'day', count: 7 },
  editGrace: { unit: 'minute', count: 2 },
  seasonLength: { unit: 'month', count: 3 },
  turnCooldown: { unit: 'day', count: 30 },
  registrationMode: 'invite',
  postMaxLength: 20000,
  pollOptionsMax: 10,
  pollQuestionMax: 200,
  pollOptionMax: 100,
  pollLastsMin: { unit: 'hour', count: 1 },
  pollLastsMax: { unit: 'day', count: 14 },
  titleMaxLength: 120,
  postsPerPage: 20,
  hotReplies: 10,
  searchLanguage: 'english',
  searchRankPool: 5000,
  cardSettings: { 'splat.clean': 95 },
  economy: { 'a.bonus': 5 },
  settlementLength: { unit: 'day', count: 1 },
  presenceWindow: { unit: 'minute', count: 5 },
  presenceNames: 15,
  presencePollSeconds: 30,
  systemEnabled: false,
  oldVoice: true,
  startingPack: null,
  cardWriteSettleSeconds: 30,
  oldVoiceWindow: 1024,
  oldVoiceTokenizer: 'gpt2',
  oldVoicePromptFloor: 256,
  cardWriteFullShare: 0.9,
  cardWriteTopUps: 3,
  pronouns: PRONOUN_PRESETS.it,
  door: { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true },
  linkSignals: { votes: 10, days: 14, share: 0.5, networkDays: 30 },
  meetingCron: '23 9 * * *',
  phases: {
    honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
    reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
    meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
  },
  inheritanceGraceDays: 3,
  rosterRecentExcluded: 2,
  structuralHoldHours: 24,
  microEventDailyCalls: 20,
  digestThreads: 10,
  digestBoards: 30,
  digestBoardDays: 21,
  movedStubDays: 7,
  bundleMostParts: 4,
  farewellWindowHours: 36,
  talkingPointsHours: 30,
  meetingFloorDays: 1,
  bundleAuthoredMostParts: 8,
  digestExcerpts: 8,
  digestConversations: 6,
  digestPolls: 5, digestSpins: 5, digestPlays: 5, digestStandoutDays: 7,
  digestExcerptChars: 280,
  memoryOpinions: 40,
  memoryGrudges: 20,
  memoryWheelhouse: 30,
  memoryRealWorld: 30,
  pool: { weekly: 20, holdback: 0.2, threadsWeekly: 1, cardRarityMost: 'common', priorityDays: 28, notesRead: 12, chatterThreadPosts: 8, pitchesWeekly: 2, strengths: { named: 5, quoted: 5, legacy: 5, successorStumbles: 5, oldFlame: 5, homeTurf: 2, seasonTurn: 2, hotOnBeat: 2 }, sessions: { perDay: 3, minutes: { least: 20, most: 60 }, waking: { from: 13, to: 5 } }, turns: { waitHours: 48, perThread: 2, perSession: 4 }, charsPerDay: 800_000, readMost: 40_000, chatterCron: '37 17 * * *', backoff: { keep: 0.5 } },
  modBots: { allowanceMost: 3, ruleDaysMost: 7, visitHours: { least: 2, most: 12 }, patrolsPerDay: 6, patrolSample: 5, patrolPool: 20, reportPrice: 25, reportsPerDay: 3, judgmentsPerDay: 60, filingLinesPerDay: 60, appealPrice: 50, tailHours: 24, cap: { punishments: 3, days: 7 }, filingCron: '*/5 * * * *', filingGraceMinutes: 10, quizQuestionsPerDay: 60, quizWriteMinutes: 15, concessionsPerDay: 60, concessionWriteMinutes: 15 },
  warnBar: { size: 10, bands: { minor: 2, moderate: 4, severe: 7 }, decay: { unit: 'day', count: 14 }, banDays: [1, 3, 7] },
  apology: { apologyEveryHours: 24, apologyJudgeBatch: 10, apologyRulingMaxWords: 80 },
  owedLines: { graceMinutes: 15, perDay: 60, perRun: 20 },
  pictures: { dollarsPerDay: 1, perCharacterPerDay: 40 },
  conduct: { openReportsMost: 3, adminAddress: null },
  staffRequests: { daysMost: 3, meetingMost: 10 },
  boardNameMaxLength: 60,
  moveExpiryMostDays: 42,
  demandCheckMinutes: 5,
  demandChecksPerTick: 40,
  moveExpiryLeastHours: 24,
  modelTiers: { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' },
  recap: { pivotalSiteFactor: 2, pivotalCrowdFactor: 2, pivotalCrowdLeast: 10, diaryDays: 7, itemsMost: 6, looseEndsMost: 4, changesMost: 3, looseEndDays: 5, threadsMost: 8, postsMost: 6, repliesMost: 8 },
  trading: { offerHours: 168, openMost: 5, linesMost: 8, copiesMost: 60 },
  pound: { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: 20 },
  poundWaits: { takeBack: { unit: 'day', count: 3 }, giveUp: { unit: 'day', count: 7 } },
  auraMultiplier: { reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 },
  cosmetics: {
    gear: { wornMost: 12, reach: 0.4 },
    trophies: { shownMost: 3 },
    events: { windowMinutes: 15, dayMost: 4, outcomes: { line: 70, gear: 20, card: 10 }, gearRarity: { common: 80, uncommon: 17, rare: 3 }, cardRarity: { common: 80, uncommon: 17, rare: 3 }, eventRarity: { common: 80, uncommon: 15, rare: 4, legendary: 1 } },
  },
  setLasts: { unit: 'day', count: 7 },
  reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' },
  reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } },
  jobGraceMinutes: { 'kayfabb-mail': 10 },
  hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } },
  toastDefaults: ['quote', 'cardOnYours', 'cardEnded', 'trapStruck', 'trapSprang', 'ruling', 'settlement', 'update'],
};

const bossFields = { startingHobby: 'tomatoes', temperament: 'petty' };
const botFields = {
  beats: ['general'], petRules: ['noBump'], strictness: { visitHours: { least: 2, most: 12 }, bands: ['small'] },
  weakness: { kind: 'quiz', questions: [{ question: 'Which is a number?', choices: ['one', 'cat'], answer: 'one' }] },
  voice: 'chat', persuadedBy: 'Pedantry.', takesTheCrowd: 'You count every reaction as a verdict.', takesACard: 'You read a card\'s words as the author\'s own.', concessions: ['Fine, {who}.', 'Have it your way, {who}.', 'You win this one.'],
} as const;
const personaLines = Object.fromEntries(STOCK_LINE_KEYS.map((k) => [k, ['A line.']])) as unknown as Persona['stockLines'];
const boss: Persona = { key: 'boss-a', name: 'Boss A', title: 'The Boss', signature: 'Hi.', selfPrompt: 'You are a boss.', stockLines: personaLines, ...bossFields, ...botFields };
const bot: Persona = { key: 'bot-a', name: 'Bot A', title: 'Hall monitor', signature: 'Walk.', selfPrompt: 'You are a bot.', stockLines: personaLines, ...bossFields, ...botFields };

const system: SystemContent = {
  roster: [boss, bot],
  firstBoss: 'boss-a',
  firstStaff: ['bot-a'],
  duties: { meeting: 'boss', standingOrderLine: 'boss', microEvent: 'boss', renameJudge: 'boss', appeal: 'beat', chatter: 'boss', filing: 'beat', reportJudge: 'beat', patrolJudge: 'beat', apologyJudge: 'beat', conversation: 'boss', roster: 'boss', quizQuestion: 'filer', concession: 'filer', banEntry: 'filer', recap: 'boss', adoption: 'boss' },
  stockLines: Object.fromEntries(STOCK_LINE_KEYS.map((k) => [k, ['A line.']])) as unknown as SystemContent['stockLines'],
  feeds: [],
  realWorld: ['politics'],
  scrubWords: ['badword'],
  wheelhouse: ['games'],
  nameStyle: () => [],
  nameStyleBrief: 'any name',
  offices: { boss: { premise: 'B.', answerRules: 'Br.' }, mod: { premise: 'M.', answerRules: 'Mr.' }, member: { premise: 'E.', answerRules: 'Er.' } },
  threadTitles: { setRule: 'New rule in {board}' },
  handoverThreadTitle: '{boss} takes the chair',
  rosterHeadings: { newcomers: 'New faces', announced: 'Turns announced', landed: 'Turns taking effect', reveals: 'Reveals' },
  rosterStockHeading: 'The roster, as of the last settlement.',
};

const testCard = (over: Record<string, unknown>) => ({ key: 'splat', name: 'Splat', alignment: 'salty' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }), ...over });
const packCards = [
  testCard({ key: 'a', rarity: 'common' }), testCard({ key: 'b', rarity: 'uncommon' }), testCard({ key: 'c', rarity: 'rare' }),
] as unknown as Instance['cards'];

const good: Instance = {
  key: 'test-world',
  name: 'Test World',
  withdrawn: [],
  classes: [{ key: 'a', name: 'A', earn: () => [] }],
  cards: packCards,
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'zzz', emoji: '💤', quadrant: 'boredNegative' },
  ],
  settings,
  boards: [{ slug: 'general', name: 'General', description: 'Anything.' }, { slug: 'announcements', name: 'The System', description: 'Its own.', system: true }],
  ranks: [{ name: 'Rookie', from: 0 }, { name: 'Regular', from: 100 }, { name: 'Legend', from: 1000 }],
  pipStyles: [{ key: 'default', name: 'Default', full: 'pip-full.svg', empty: 'pip-empty.svg' }],
  groups: testGroups,
  copy: { rosterThreadTitle: 'Season {season}: Roster Report', meetingsThreadTitle: 'Season {season}: Staff Meetings' },
  system,
  packs: [],
  machine: [],
  gear: [
    { key: 'cap', name: 'Cap', line: 'A cap.', rarity: 'common' },
    { key: 'monocle', name: 'Monocle', line: 'A monocle.', rarity: 'uncommon' },
    { key: 'crown', name: 'Crown', line: 'A crown.', rarity: 'rare' },
  ],
  trophies: {
    kinds: [{ key: 'first', name: 'First' }, { key: 'second', name: 'Second' }, { key: 'third', name: 'Third' }, { key: 'pet', name: 'Pet' }, { key: 'met', name: 'Met' }, { key: 'belt', name: 'Belt', belt: true }],
    seasonPlaces: ['first', 'second', 'third'],
    boss: ['pet', 'belt'],
    demandMet: 'met',
  },
  events: { lines: [
    { key: 'plain', outcome: 'line', text: 'Something happened.' },
    { key: 'found', outcome: 'gear', text: 'You found a {item}.' },
    { key: 'stuck', outcome: 'card', text: 'A {item} was stuck to your shoe.' },
  ] },
};

test('a whole instance has no problems', () => {
  assert.deepEqual(instanceProblems(good), []);
});

test('exactly one board is The System\'s, and at least one is not', () => {
  const ordinary = good.boards.filter((b) => !b.system);
  assert.match(instanceProblems({ ...good, boards: ordinary }).join('\n'), /no board is The System's/);
  const twice = [...good.boards, { slug: 'also-system', name: 'Also', description: '', system: true }];
  assert.match(instanceProblems({ ...good, boards: twice }).join('\n'), /2 boards are The System's \(announcements, also-system\); exactly one is/);
  const onlySystem = good.boards.filter((b) => b.system);
  assert.match(instanceProblems({ ...good, boards: onlySystem }).join('\n'), /no board for players/);
});

test('a card\'s stack is a whole number, at least 1', () => {
  const card = (stack: unknown) => ({ ...good, cards: [testCard({ stack }), ...packCards] }) as unknown as Instance;
  assert.deepEqual(instanceProblems(card(3)), []);
  assert.deepEqual(instanceProblems(card(undefined)), []);
  for (const bad of [0, 1.5, '3', -1]) assert.match(instanceProblems(card(bad)).join('\n'), /card "splat" stacks .*; a stack is a whole number, at least 1/, String(bad));
});

test('the owed lines settings: each a whole number within its bounds, nothing else, and the object present', () => {
  const o = settings.owedLines;
  const bad = (v: unknown) => settingsProblems({ ...settings, owedLines: v as typeof o }).join('\n');
  assert.match(bad({ ...o, perRun: 0 }), /owedLines.*"perRun" is not/);
  assert.match(bad({ ...o, perRun: 201 }), /owedLines.*"perRun" is not/);
  assert.match(bad({ ...o, graceMinutes: 0 }), /owedLines.*"graceMinutes" is not/);
  assert.match(bad({ ...o, graceMinutes: 1441 }), /owedLines.*"graceMinutes" is not/);
  assert.match(bad({ ...o, perDay: -1 }), /owedLines.*"perDay" is not/);
  assert.match(bad({ ...o, perDay: 1.5 }), /owedLines.*"perDay" is not/);
  assert.match(bad({ ...o, other: 1 }), /owedLines.*"other" is not one of its fields/);
  assert.deepEqual(settingsProblems({ ...settings, owedLines: { graceMinutes: 1, perDay: 0, perRun: 1 } }), [], 'perDay 0 turns the voice off');
  const { owedLines: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "owedLines" is missing/);
  assert.match(instanceProblems({ ...good, settings: { ...good.settings, owedLines: { ...o, perRun: 0 } } }).join('\n'), /owedLines/);
});

test('the view counts are recounted on a cron of their own', () => {
  const { viewCountCron: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "viewCountCron" is missing/);
  assert.match(settingsProblems({ ...settings, viewCountCron: 'hourly' }).join('\n'), /viewCountCron/);
});

test('a thread\'s page and what makes it hot are whole numbers, at least 1', () => {
  for (const key of ['postsPerPage', 'hotReplies'] as const) {
    const { [key]: _gone, ...without } = settings;
    assert.match(settingsProblems(without as Settings).join('\n'), new RegExp(`setting "${key}" is missing`));
    for (const bad of [0, 2.5, '20', null, Number.NaN]) {
      assert.match(settingsProblems({ ...settings, [key]: bad as number }).join('\n'), new RegExp(`setting "${key}"`), `${String(bad)}`);
    }
  }
});

test('the search language names a text search configuration and the rank pool is a whole number from 100 to 100,000', () => {
  for (const key of ['searchLanguage', 'searchRankPool'] as const) {
    const { [key]: _gone, ...without } = settings;
    assert.match(settingsProblems(without as Settings).join('\n'), new RegExp(`setting "${key}" is missing`));
  }
  assert.deepEqual(settingsProblems({ ...settings, searchLanguage: 'simple', searchRankPool: 100 }), []);
  assert.deepEqual(settingsProblems({ ...settings, searchRankPool: 100_000 }), []);
  for (const bad of ['', 5, null, ' english', 'English', 'a b', 'english;']) {
    assert.match(settingsProblems({ ...settings, searchLanguage: bad as never }).join('\n'), /setting "searchLanguage" is .*text search configuration/, JSON.stringify(bad));
  }
  for (const bad of [99, 100_001, 2.5, '5000', null, Number.NaN, -1]) {
    assert.match(settingsProblems({ ...settings, searchRankPool: bad as never }).join('\n'), /setting "searchRankPool" is .*; it must be a whole number of matches from 100 to 100,000/, String(bad));
  }
});

test('the numbers a card gives the screens are an object of named numbers, like the economy', () => {
  const { cardSettings: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "cardSettings" is missing/);
  for (const bad of [null, [1], 'x', { 'splat.clean': 'ninety' }, { 'splat.clean': Number.NaN }]) {
    assert.match(settingsProblems({ ...settings, cardSettings: bad as never }).join('\n'), /setting "cardSettings"/, JSON.stringify(bad));
  }
  assert.deepEqual(settingsProblems({ ...settings, cardSettings: {} }), []);
});

test('a number a card reads for the screens is one the settings hold, within the card\'s bounds', () => {
  const card = (screenReads: unknown) => ({ ...good, cards: [testCard({ screenReads }), ...packCards] }) as unknown as Instance;
  const reads = [{ key: 'splat.clean', whole: true, min: 1, max: 100 }];
  assert.deepEqual(instanceProblems(card(reads)), []);
  assert.match(instanceProblems(card([{ key: 'splat.other' }])).join('\n'), /card "splat" reads card setting "splat\.other", which the settings do not hold/);
  const held = (n: number) => ({ ...card(reads), settings: { ...settings, cardSettings: { 'splat.clean': n } } }) as Instance;
  assert.match(instanceProblems(held(101)).join('\n'), /card "splat" reads card setting "splat\.clean" as 101; it must be at most 100/);
  assert.match(instanceProblems(held(0)).join('\n'), /at least 1/);
  assert.match(instanceProblems(held(94.5)).join('\n'), /whole number/);
});

test('a surface card is a cast card with a stack of 1, and its limit is a number it reads for the screens', () => {
  const surface = { limitKey: 'splat.clean', mostLive: 48, validateDraw: () => ({ ok: true as const, value: { strokes: [], payload: {} } }), validateWash: () => ({ ok: true as const, value: { strokes: [], payload: {} } }) };
  const card = (extra: object) => ({ ...good, cards: [{ key: 'wall', name: 'Wall', alignment: 'salty' as const, rarity: 'rare' as const, surface, screenReads: ['splat.clean'], playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }), ...extra }, ...packCards] }) as unknown as Instance;
  assert.deepEqual(instanceProblems(card({ stack: 1 })), []);
  assert.match(instanceProblems(card({ stack: 2 })).join('\n'), /card "wall" has a surface and a stack of 2; a surface card has a stack of 1/);
  assert.deepEqual(instanceProblems(card({})), [], 'a stack left out is 1');
  assert.match(instanceProblems(card({ stack: 1, play: 'use' })).join('\n'), /card "wall" has a surface, and only a cast card does/);
  assert.match(instanceProblems(card({ stack: 1, screenReads: [] })).join('\n'), /card "wall" has a surface whose limit "splat\.clean" is not one of its screenReads/);
});

test('ranks start at 0 and rise, each named', () => {
  assert.match(instanceProblems({ ...good, ranks: [] }).join('\n'), /no rank/);
  assert.match(instanceProblems({ ...good, ranks: [{ name: 'Late', from: 50 }] }).join('\n'), /the first rank is from 0/);
  assert.match(instanceProblems({ ...good, ranks: [{ name: 'A', from: 0 }, { name: 'B', from: 100 }, { name: 'C', from: 100 }] }).join('\n'), /rank "C" is from 100, not above the rank before it/);
  assert.match(instanceProblems({ ...good, ranks: [{ name: 'A', from: 0 }, { name: ' ', from: 10 }] }).join('\n'), /a rank has no name/);
  assert.match(instanceProblems({ ...good, ranks: [{ name: 'A', from: 0 }, { name: 'B', from: 1.5 }] }).join('\n'), /rank "B" is from 1.5/);
});

test('groups with a problem make the instance have one, in words', () => {
  const noDefault = { ...good.groups, ladder: good.groups.ladder.filter((r) => r.when.kind !== 'default') };
  assert.match(instanceProblems({ ...good, groups: noDefault }).join('\n'), /0 default rungs/);
});

test('pip styles hold a default, each with a key, a name and a full and an empty', () => {
  assert.match(instanceProblems({ ...good, pipStyles: [{ key: 'gold', name: 'Gold', full: 'g', empty: 'e' }] }).join('\n'), /no pip style "default"/);
  assert.match(instanceProblems({ ...good, pipStyles: [...good.pipStyles, { key: 'default', name: 'Again', full: 'f', empty: 'e' }] }).join('\n'), /pip style "default" is used twice/);
  assert.match(instanceProblems({ ...good, pipStyles: [...good.pipStyles, { key: 'Bad Key', name: 'Bad', full: 'f', empty: 'e' }] }).join('\n'), /pip style key "Bad Key"/);
  assert.match(instanceProblems({ ...good, pipStyles: [...good.pipStyles, { key: 'blank', name: 'Blank', full: '', empty: 'e' }] }).join('\n'), /pip style "blank" has no full/);
});

test('the developer persona: a name a character can bear, a tagline a profile holds, an avatar key if any; the engine\'s own is plain', () => {
  assert.deepEqual(DEFAULT_DEVELOPER, { name: 'The developers', tagline: '' }, 'the engine\'s default names no one');
  assert.deepEqual(instanceProblems({ ...good, developer: { name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe' } }), []);
  assert.deepEqual(instanceProblems(good), [], 'an instance with no persona stands on the default');
  assert.match(instanceProblems({ ...good, developer: { name: ' ', tagline: '' } }).join('\n'), /developer has no name/);
  assert.match(instanceProblems({ ...good, developer: { name: 'G'.repeat(41), tagline: '' } }).join('\n'), /developer name .* 41 characters.* at most 40/);
  assert.match(instanceProblems({ ...good, developer: { name: ' Padded ', tagline: '' } }).join('\n'), /developer name .*space/);
  assert.match(instanceProblems({ ...good, developer: { name: 'Gabe', tagline: 'x'.repeat(41) } }).join('\n'), /developer tagline .* 41 characters.* at most 40/);
  assert.match(instanceProblems({ ...good, developer: { name: 'Gabe', tagline: 'Fine', avatar: ' ' } }).join('\n'), /developer avatar/);
  assert.match(instanceProblems({ ...good, developer: { name: 'Gabe', tagline: 3 as unknown as string } }).join('\n'), /developer tagline/);
});

test('a player holds a whole number of open invites, each open for a span', () => {
  assert.match(settingsProblems({ ...settings, invitesPerPlayer: 0 }).join('\n'), /invitesPerPlayer/);
  assert.match(settingsProblems({ ...settings, invitesPerPlayer: 2.5 }).join('\n'), /invitesPerPlayer/);
  assert.match(settingsProblems({ ...settings, inviteLifetime: { unit: 'day', count: 0 } }).join('\n'), /inviteLifetime/);
  assert.deepEqual(settingsProblems({ ...settings, invitesPerPlayer: 1, inviteLifetime: { unit: 'week', count: 2 } }), []);
});

test('an edit\'s grace is a span that may count minutes; the windows, seasons and cooldowns never do', () => {
  assert.deepEqual(settingsProblems({ ...settings, editGrace: { unit: 'minute', count: 2 } }), []);
  assert.deepEqual(settingsProblems({ ...settings, editGrace: { unit: 'day', count: 1 } }), []);
  assert.match(settingsProblems({ ...settings, editGrace: { unit: 'second', count: 90 } } as unknown as Settings).join('\n'), /editGrace/);
  assert.match(settingsProblems({ ...settings, settlementLength: { unit: 'minute', count: 5 } }).join('\n'), /settlementLength/);
});

test('two reactions with one key are a problem', () => {
  const bad = { ...good, reactions: [...good.reactions, { key: 'fire', emoji: '🌶️', quadrant: 'excitedPositive' as const }] };
  assert.match(instanceProblems(bad).join('\n'), /reaction key "fire" is used twice/);
});

test('two reactions with one emoji are a problem', () => {
  const bad = { ...good, reactions: [...good.reactions, { key: 'flame', emoji: '🔥', quadrant: 'excitedPositive' as const }] };
  assert.match(instanceProblems(bad).join('\n'), /emoji "🔥" is used twice/);
});

test('a reaction with no quadrant, or one that is not a quadrant, is a problem', () => {
  const bad = { ...good, reactions: [{ key: 'meh', emoji: '😐', quadrant: 'lukewarm' }] } as unknown as Instance;
  assert.match(instanceProblems(bad).join('\n'), /reaction "meh" has no quadrant/);
});

test('two classes with one key are a problem', () => {
  const bad = { ...good, classes: [...good.classes, { key: 'a', name: 'Also A', earn: () => [] }] };
  assert.match(instanceProblems(bad).join('\n'), /class key "a" is used twice/);
});

test('a class name the postbit\'s bar cannot hold is a problem: too wide for either bar, or a character the face lacks', () => {
  const named = (name: string) => instanceProblems({ ...good, classes: [{ key: 'a', name, earn: () => [] }] }).join('\n');
  assert.doesNotMatch(named('Technician'), /class "a"/);
  assert.match(named('The Unreasonably Long One'), /class "a": its name is \d+ art pixels wide; the bar has room for/);
  assert.match(named('OOOOOOOOOOOOOOO'), /class "a": its name is \d+ pixels wide on the gel and flat bars/);
  assert.match(named('Café'), /class "a": its name uses "é"/);
});

test('an instance with no class or no board is a problem', () => {
  assert.match(instanceProblems({ ...good, classes: [] }).join('\n'), /no class/);
  assert.match(instanceProblems({ ...good, boards: [] }).join('\n'), /no board/);
});

test('every setting the engine reads must be present', () => {
  for (const key of Object.keys(settings) as (keyof Settings)[]) {
    if (OPTIONAL_SETTINGS.includes(key)) continue; // optional (one-account plan, Task 3): see the tests at the end of this file
    const { [key]: _gone, ...rest } = settings;
    assert.match(settingsProblems(rest as Settings).join('\n'), new RegExp(`setting "${key}"`), `dropping ${key} should be a problem`);
  }
});

test('settings out of range are problems', () => {
  assert.match(settingsProblems({ ...settings, walletCap: 0 }).join('\n'), /walletCap/);
  assert.match(settingsProblems({ ...settings, vote: 2.5 }).join('\n'), /vote/);
  assert.match(settingsProblems({ ...settings, halving: 1.5 }).join('\n'), /halving/);
  for (const bad of [-0.1, 1.5, '0.2', null]) assert.match(settingsProblems({ ...settings, revealPerk: bad as number }).join('\n'), /revealPerk/, `revealPerk ${JSON.stringify(bad)}`);
  for (const good of [0, 0.2, 1]) assert.deepEqual(settingsProblems({ ...settings, revealPerk: good }).filter((p) => /revealPerk/.test(p)), [], `revealPerk ${good}`);
  assert.match(settingsProblems({ ...settings, reactionCap: 0 }).join('\n'), /reactionCap/);
  for (const bad of [0, 17, 2.5, undefined]) assert.match(settingsProblems({ ...settings, postEffects: bad as number }).join('\n'), /postEffects/, `postEffects ${String(bad)}`);
  for (const good of [1, 8, 16]) assert.deepEqual(settingsProblems({ ...settings, postEffects: good }).filter((p) => /postEffects/.test(p)), [], `postEffects ${good}`);
  for (const bad of [0, 1.5, -2, '3', NaN, 366, 3_000_000_000]) assert.match(settingsProblems({ ...settings, debateDays: bad as number }).join('\n'), /debateDays/, `debateDays ${String(bad)}`);
  assert.deepEqual(settingsProblems({ ...settings, debateDays: 1 }), [], 'one day is the least');
  assert.deepEqual(settingsProblems({ ...settings, debateDays: 365 }), [], 'a year is the most');
  for (const cron of ['daily', '* * * * * *', '99 99 * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '* * * * 8', '*/0 * * * *', '5-1 * * * *', 'MON * * * *', ''])
    assert.match(settingsProblems({ ...settings, settlementCron: cron }).join('\n'), /settlementCron/, `cron ${JSON.stringify(cron)}`);
  for (const cron of ['17 8 * * *', '*/15 0-6 * * 1-5', '0 0 1,15 * 0', '0 12 * * 7'])
    assert.deepEqual(settingsProblems({ ...settings, settlementCron: cron }), [], `cron ${JSON.stringify(cron)}`);
  assert.match(settingsProblems({ ...settings, walletCap: 1e300 }).join('\n'), /walletCap/);
  assert.match(settingsProblems({ ...settings, seasonLength: { unit: 'year', count: 1 } as never }).join('\n'), /seasonLength/);
  assert.match(settingsProblems({ ...settings, turnCooldown: { unit: 'day', count: 0 } }).join('\n'), /turnCooldown/);
  assert.match(settingsProblems({ ...settings, registrationMode: 'shut' as never }).join('\n'), /registrationMode/);
  for (const mode of ['open', 'invite', 'closed'] as const) assert.deepEqual(settingsProblems({ ...settings, registrationMode: mode }), [], mode);
});

test('settings that are not an object are a problem, not a crash', () => {
  assert.match(settingsProblems(null as unknown as Settings).join('\n'), /settings are missing/);
  assert.match(instanceProblems({ ...good, settings: undefined } as unknown as Instance).join('\n'), /settings are missing/);
});

test('an instance missing a list is a problem, not a crash', () => {
  for (const key of ['classes', 'cards', 'reactions', 'boards', 'ranks', 'pipStyles'] as const) {
    const { [key]: _gone, ...rest } = good;
    assert.match(instanceProblems(rest as Instance).join('\n'), new RegExp(`no ${key} list`), key);
  }
});

test('the economy is a setting of named numbers, which the engine checks are numbers and never reads', () => {
  const { economy: _, ...none } = settings;
  assert.match(settingsProblems(none as Settings).join('\n'), /economy/);
  assert.match(settingsProblems({ ...settings, economy: { 'a.bonus': 'five' } as never }).join('\n'), /a\.bonus/);
  assert.match(settingsProblems({ ...settings, economy: { 'a.bonus': Number.NaN } }).join('\n'), /a\.bonus/);
  assert.match(settingsProblems({ ...settings, economy: [] as never }).join('\n'), /economy/);
});

test('an economy override that is not an object of numbers reaches the check, never dropped in silence', () => {
  for (const bad of ['lots', null, [1, 2]]) {
    assert.match(settingsProblems(withOverrides(settings, { economy: bad as never })).join('\n'), /economy/, JSON.stringify(bad));
  }
});

test('a number a class reads can carry its bounds', () => {
  const bounded = { ...good, classes: [{ key: 'a', name: 'A', reads: [{ key: 'a.bonus', whole: true, min: 6 }], earn: () => [] }] };
  assert.match(instanceProblems(bounded).join('\n'), /class "a" reads economy "a\.bonus" as 5; it must be at least 6/);
  assert.match(instanceProblems({ ...bounded, settings: { ...settings, economy: { ...settings.economy, 'a.bonus': 6.5 } } }).join('\n'), /a whole number/);
});

test('a number a class reads can carry a most', () => {
  const bounded = { ...good, classes: [{ key: 'a', name: 'A', reads: [{ key: 'a.bonus', whole: true, min: 1, max: 4 }], earn: () => [] }] };
  assert.match(instanceProblems(bounded).join('\n'), /class "a" reads economy "a\.bonus" as 5; it must be at most 4/);
});

test('a settlement window\'s length is a span', () => {
  assert.match(settingsProblems({ ...settings, settlementLength: { unit: 'hour', count: 1 } as never }).join('\n'), /settlementLength/);
  // A count the database's span_interval cannot hold would break every window: refused here as there.
  assert.match(settingsProblems({ ...settings, seasonLength: { unit: 'month', count: 1001 } }).join('\n'), /seasonLength/);
  assert.deepEqual(settingsProblems({ ...settings, seasonLength: { unit: 'month', count: 1000 } }), []);
});

test('an override of one economy number keeps the others', () => {
  const tuned = withOverrides(settings, { economy: { 'a.bonus': 9 } });
  assert.deepEqual(tuned.economy, { 'a.bonus': 9 });
  assert.deepEqual(settings.economy, { 'a.bonus': 5 });
});

test('a class or card reading an economy number the settings lack is a problem', () => {
  const reads = { ...good, classes: [{ key: 'a', name: 'A', reads: ['a.bonus', 'a.missing'], earn: () => [] }] };
  assert.match(instanceProblems(reads).join('\n'), /class "a" reads economy "a\.missing"/);
});

test('an override left undefined keeps the default', () => {
  assert.deepEqual(withOverrides(settings, { vote: undefined }).vote, settings.vote);
});

test('overrides make a new settings object and leave the defaults as they were', () => {
  const before = JSON.stringify(settings);
  const playtest = withOverrides(settings, { turnCooldown: { unit: 'day', count: 7 } });
  assert.deepEqual(playtest.turnCooldown, { unit: 'day', count: 7 });
  assert.equal(playtest.walletCap, settings.walletCap);
  assert.equal(JSON.stringify(settings), before);
  assert.ok(Object.isFrozen(playtest));
  assert.ok(Object.isFrozen(playtest.turnCooldown) && Object.isFrozen(playtest.seasonLength), 'frozen all the way down');
});

test('deepFreeze reaches inside an object already frozen at the top, and survives a cycle', () => {
  const shallow = Object.freeze({ a: { b: 1 } });
  deepFreeze(shallow);
  assert.ok(Object.isFrozen(shallow.a));
  const loop: { self?: unknown } = {};
  loop.self = loop;
  assert.doesNotThrow(() => deepFreeze(loop));
  assert.ok(Object.isFrozen(loop));
});

test('an instance says the copy the Roster Report and the Staff Meetings are titled with, each title naming its season and filling no other token', () => {
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, rosterThreadTitle: ' ' } }).join('\n'), /no copy for rosterThreadTitle/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, poundThreadTitle: 'The Pound' } }).join('\n'), /poundThreadTitle does not say which season/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, poundThreadTitle: ' ' } }).join('\n'), /no copy for poundThreadTitle/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, rosterThreadTitle: 'Roster Report' } }).join('\n'), /rosterThreadTitle does not say which season/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, meetingsThreadTitle: 'Staff Meetings' } }).join('\n'), /meetingsThreadTitle does not say which season/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, meetingsThreadTitle: ' ' } }).join('\n'), /no copy for meetingsThreadTitle/);
  assert.match(instanceProblems({ ...good, copy: { ...good.copy, rosterThreadTitle: 'Season {season}: {boss} Report' } }).join('\n'), /copy for rosterThreadTitle uses \{boss\}/);
  // meetingsThreadTitle is optional (Copy.meetingsThreadTitle?, and 0439 skips the minutes without it): its absence is no problem, a blank one is.
  const { meetingsThreadTitle: _m, ...noMeetings } = good.copy!;
  assert.deepEqual(instanceProblems({ ...good, copy: noMeetings }), [], 'an instance with no meetings title is whole');
  assert.match(instanceProblems({ ...good, copy: undefined } as unknown as Instance).join('\n'), /no copy for rosterThreadTitle/);
  // A copy written before 0099 holds only the old keys, and so lacks the one now asked for (unknown keys are not refused).
  assert.match(instanceProblems({ ...good, copy: { revealTitle: 'Season {season}', revealBody: 'x', turnsThreadTitle: 'S{season}' } } as unknown as Instance).join('\n'), /no copy for rosterThreadTitle/);
  // The key it was called before the Roster Report (0440) no longer counts.
  assert.match(instanceProblems({ ...good, copy: { announcementsThreadTitle: 'Season {season}: Promos', meetingsThreadTitle: 'Season {season}: Staff Meetings' } } as unknown as Instance).join('\n'), /no copy for rosterThreadTitle/);
  assert.deepEqual(instanceProblems(good), []);
});

test('an instance says the Banlist\'s words as a pair: a title naming its season and an entry naming its post once inside a link, with the four tokens only', () => {
  const title = 'Season {season}: Banlist';
  const entry = '{character} is banned for {days} days under {rule}. [url={post}]The post[/url]';
  const withBan = (c: Record<string, unknown>) => instanceProblems({ ...good, copy: { ...good.copy, ...c } } as unknown as Instance).join('\n');
  assert.equal(withBan({ banlistThreadTitle: title, banlistEntry: entry }), '', 'a whole pair');
  assert.match(withBan({ banlistThreadTitle: title }), /banlistThreadTitle and banlistEntry come as a pair/);
  assert.match(withBan({ banlistEntry: entry }), /banlistThreadTitle and banlistEntry come as a pair/);
  assert.match(withBan({ banlistThreadTitle: 'Banlist', banlistEntry: entry }), /banlistThreadTitle does not say which season/);
  assert.match(withBan({ banlistThreadTitle: 'Season {season} {boss}', banlistEntry: entry }), /copy for banlistThreadTitle uses \{boss\}/);
  assert.match(withBan({ banlistThreadTitle: ' ', banlistEntry: entry }), /no copy for banlistThreadTitle/);
  assert.match(withBan({ banlistThreadTitle: title, banlistEntry: ' ' }), /no copy for banlistEntry/);
  assert.match(withBan({ banlistThreadTitle: title, banlistEntry: '{character} is banned for {days} days under {rule}.' }), /banlistEntry does not link the post \(\{post\} once, inside a \[url=/);
  assert.match(withBan({ banlistThreadTitle: title, banlistEntry: '{character} {days} {rule} {post}' }), /banlistEntry does not link the post/, 'a {post} outside a link');
  assert.match(withBan({ banlistThreadTitle: title, banlistEntry: `${entry} [url={post}]again[/url]` }), /banlistEntry does not link the post/, 'twice');
  assert.match(withBan({ banlistThreadTitle: title, banlistEntry: `${entry} {season} {boss}` }), /banlistEntry uses \{season\}.*\n.*banlistEntry uses \{boss\}|banlistEntry uses \{season\}/s);
});

test('each thread title is a move kind the engine has, and fills only the tokens that move carries', () => {
  const titled = (threadTitles: Record<string, string>) => said(withSystem({ threadTitles }));
  assert.deepEqual(instanceProblems(withSystem({ threadTitles: { renameBoard: '{board} is now {name}', createBoard: 'New board: {name}', awardTrophy: '{trophyName} goes to {characterName}', conferGroup: 'Welcome to {groupName}', nameSuccessor: 'On the matter of succession' } })), []);
  assert.match(titled({ nonsenseKind: 'A thread.' }), /threadTitles names "nonsenseKind", which is not a move kind/);
  assert.match(titled({ setRule: 'New rule in {board}, {nonsense}' }), /thread title for "setRule" uses \{nonsense\}/);
  assert.match(titled({ createBoard: 'New board: {board}' }), /thread title for "createBoard" uses \{board\}/, 'a board is not a parameter of making one');
  assert.match(titled({ setRule: 'Season {season} rule' }), /thread title for "setRule" uses \{season\}/, 'the season is filled in the copy, not in a move\'s title');
  assert.match(titled({ setRule: '   ' }), /thread title for "setRule" is blank/);
  assert.match(said(withSystem({ handoverThreadTitle: ' ' })), /handoverThreadTitle is empty/);
  assert.match(said(withSystem({ handoverThreadTitle: '{boss} takes the chair, {board}' })), /handoverThreadTitle uses \{board\}/);
  assert.deepEqual(instanceProblems(withSystem({ handoverThreadTitle: 'Season {season}: {boss} takes the chair' })), [], 'the season and the Boss are what a handover is given');
});

test('a thread title fills only tokens the database fills: strings, a readable board, the Boss and its pronouns, never a raw uuid or an optional field', () => {
  const titled = (threadTitles: Record<string, string>) => said(withSystem({ threadTitles }));
  // Numbers are filled (system_line_fill writes a number as its digits), so these are good.
  assert.deepEqual(instanceProblems(withSystem({ threadTitles: { repriceSlot: 'Prices cut {percent}%', flashSale: 'Flash sale for {hours} hours' } })), []);
  // The pronoun forms of the Boss, and {rule} on the rule move, are filled.
  assert.deepEqual(instanceProblems(withSystem({ threadTitles: { setRule: '{boss} makes {boss.their} rule: {rule}', moveThread: '{boss.They} moved a thread to {board}' } })), []);
  assert.match(titled({ setRule: '{boss.nonsense} rule' }), /thread title for "setRule" uses \{boss\.nonsense\}/);
  assert.match(titled({ createBoard: '{rule} for {name}' }), /thread title for "createBoard" uses \{rule\}/, 'only the rule move is given a rule');
  // A raw uuid is no words: the message points at the readable form.
  assert.match(titled({ moveThread: 'Moved {thread}' }), /uses \{thread\}, which is a raw id/);
  assert.match(titled({ mergeBoard: '{board} into {into}' }), /uses \{into\}, which is a raw id/);
  assert.match(titled({ awardTrophy: '{trophyName} to {character}' }), /uses \{character\}, which is a raw id.*\{characterName\}/);
  assert.match(titled({ pullSlot: 'Pulled {slot}' }), /uses \{slot\}, which is a raw id/);
  // An optional field may be absent, and a token for it would stay as written.
  assert.match(titled({ setRule: 'Rule for {predicate}: {param}' }), /uses \{param\}, which that move may not carry/);
  assert.match(titled({ conferGroup: 'Welcome to {groupName} in {board}' }), /uses \{board\}, which that move may not carry/);
  assert.deepEqual(instanceProblems(withSystem({ threadTitles: { setRule: 'New rule in {board}' } })), [], 'a rule move always has a board name (every board where it has none)');
});

test('the staff board\'s headings and stock heading are said for each list the Roster Report has', () => {
  assert.match(said(withSystem({ rosterHeadings: { ...system.rosterHeadings, reveals: ' ' } })), /rosterHeadings has no heading for "reveals"/);
  assert.match(said(withSystem({ rosterStockHeading: '' })), /rosterStockHeading is empty/);
});

/* ------------------------------------------------------------------------ The System's content ---- */

const withSystem = (change: Partial<SystemContent>): Instance => ({ ...good, system: { ...system, ...change } });
const withBot = (change: Partial<Persona>): Instance => withSystem({ roster: [boss, { ...bot, ...change }] });
const withBoss = (change: Partial<Persona>): Instance => withSystem({ roster: [{ ...boss, ...change }, bot] });
const said = (i: Instance) => instanceProblems(i).join('\n');

test('a duty assigned to a staff key that does not exist is a problem; a key that does, and the beat and the filer, are not', () => {
  assert.match(said(withSystem({ duties: { ...system.duties, appeal: 'ghost' } })), /duty "appeal".*"ghost"/);
  assert.deepEqual(instanceProblems(withSystem({ duties: { ...system.duties, appeal: 'bot-a', renameJudge: 'filer' } })), []);
  assert.deepEqual(instanceProblems(withSystem({ duties: { ...system.duties, meeting: 'boss-a' } })), [], 'a Boss\'s key is a staff key too');
});

test('a duty left unassigned is a problem, one for each', () => {
  const { appeal: _a, ...rest } = system.duties;
  assert.match(said(withSystem({ duties: rest as SystemContent['duties'] })), /duty "appeal" is assigned to no one/);
  assert.equal(DUTIES.length, 17);
});

test('a standing order with no stock line is a problem, and so is one with an empty list', () => {
  const { moveExpired: _x, ...rest } = system.stockLines;
  assert.match(said(withSystem({ stockLines: rest as SystemContent['stockLines'] })), /^stock line "moveExpired"/m);
  assert.match(said(withSystem({ stockLines: { ...system.stockLines, moveMet: [] } })), /^stock line "moveMet"/m);
  assert.match(said(withSystem({ stockLines: { ...system.stockLines, moveMet: ['  '] } })), /^stock line "moveMet"/m);
});

test('a stock line naming a token its key does not offer is a problem', () => {
  assert.match(said(withSystem({ stockLines: { ...system.stockLines, moveMet: ['Well done, {boss}.'] } })), /stock line "moveMet".*\{boss\}/);
  assert.deepEqual(instanceProblems(withSystem({ stockLines: { ...system.stockLines, moveMet: ['The {move} is over.'] } })), []);
});

test('a persona\'s own stock lines are checked as the instance\'s are, each problem naming the persona and the key', () => {
  assert.match(said(withBot({ stockLines: undefined as never })), /bot-a has no stock lines/);
  const { moveExpired: _x, ...rest } = personaLines;
  assert.match(said(withBot({ stockLines: rest as Persona['stockLines'] })), /bot-a's stock line "moveExpired"/);
  assert.match(said(withBoss({ stockLines: { ...personaLines, moveMet: [] } })), /boss-a's stock line "moveMet"/);
  assert.match(said(withBot({ stockLines: { ...personaLines, moveMet: ['  '] } })), /bot-a's stock line "moveMet"/);
  assert.match(said(withBot({ stockLines: { ...personaLines, bogus: ['A line.'] } as never })), /bot-a's stock line "bogus" is for no standing order/);
  assert.match(said(withBot({ stockLines: { ...personaLines, moveLanded: ['Hi {appellant}.'] } })), /bot-a's stock line "moveLanded" uses \{appellant\}/);
  assert.match(said(withBot({ stockLines: { ...personaLines, visitFiled: ['Note from {boss.their} desk.'] } })), /bot-a's stock line "visitFiled" uses \{boss\.their\}/);
  assert.deepEqual(instanceProblems(withBot({ stockLines: { ...personaLines, moveMet: ['The {move} is over.'] } })), []);
});

test('firstBoss must be in the roster, and an empty roster is flagged', () => {
  assert.match(said(withSystem({ firstBoss: 'nobody' })), /firstBoss "nobody"/);
  assert.match(said(withSystem({ roster: [], firstBoss: 'boss-a' })), /roster is empty/);
});

test('a feed is read over https: a plain http or malformed address is a problem naming the feed', () => {
  assert.equal(said(withSystem({ feeds: [{ name: 'Site', url: 'https://example.com/feed.xml' }] })), '');
  assert.match(said(withSystem({ feeds: [{ name: 'Old Site', url: 'http://example.com/feed.xml' }] })), /feed "Old Site".*https/);
  assert.match(said(withSystem({ feeds: [{ name: 'Odd', url: 'not a url' }] })), /feed "Odd".*https/);
});

test('firstStaff must hold at least one key', () => {
  assert.match(said(withSystem({ firstStaff: [] })), /firstStaff.*at least one/);
});

test('every firstStaff key must be in the roster, and firstBoss is not among them', () => {
  assert.match(said(withSystem({ firstStaff: ['bot-a', 'ghost'] })), /firstStaff.*"ghost"/);
  assert.match(said(withSystem({ firstStaff: ['bot-a', 'boss-a'] })), /firstStaff.*"boss-a".*firstBoss/);
});

test('a key used twice in the roster is a problem, and so is the developer\'s key', () => {
  assert.match(said(withBot({ key: 'boss-a' })), /persona key "boss-a" is used twice/);
  assert.match(said(withSystem({ roster: [boss, bot, bot] })), /persona key "bot-a" is used twice/);
  assert.match(said(withBoss({ key: 'developer' })), /persona key "developer" is reserved/);
  assert.match(said(withBot({ key: 'developer' })), /persona key "developer" is reserved/);
});

test('a persona has every field: a bot field missing from a Boss and a Boss field missing from a bot are each named', () => {
  const without = (p: Persona, field: string) => { const { [field as keyof Persona]: _gone, ...rest } = p; return rest as unknown as Persona; };
  for (const field of ['beats', 'petRules', 'strictness', 'weakness', 'voice', 'persuadedBy', 'takesTheCrowd', 'takesACard']) {
    assert.match(said(withSystem({ roster: [without(boss, field), bot] })), new RegExp(`persona "boss-a" has no ${field}`), field);
  }
  for (const field of ['startingHobby', 'temperament']) {
    assert.match(said(withSystem({ roster: [boss, without(bot, field)] })), new RegExp(`persona "bot-a" has no ${field}`), field);
  }
});

test('a persona with no takesTheCrowd or takesACard, or only spaces in either, is named', () => {
  for (const field of ['takesTheCrowd', 'takesACard']) {
    assert.match(said(withBot({ [field]: '' })), new RegExp(`persona "bot-a" has no ${field}`), `${field} empty`);
    assert.match(said(withBot({ [field]: '   ' })), new RegExp(`persona "bot-a" has no ${field}`), `${field} spaces`);
    assert.match(said(withBoss({ [field]: '  ' })), new RegExp(`persona "boss-a" has no ${field}`), `${field} spaces on a Boss`);
  }
});

test('a persona with no weakness is reported (poison: today a Boss with none passes)', () => {
  const { weakness: _w, ...rest } = boss;
  assert.match(said(withSystem({ roster: [rest as unknown as Persona, bot] })), /persona "boss-a" has no weakness/);
});

test('the staff group is the ladder\'s staff rung, so the system content names none (a leftover staffGroup is not read)', () => {
  assert.deepEqual(instanceProblems(withSystem({ staffGroup: { name: '' } } as unknown as Partial<SystemContent>)), []);
});

test('a quiz needs a question, and each question\'s answer must be one of its choices', () => {
  const quiz = (questions: readonly { question: string; choices: readonly string[]; answer: string }[]) => withBot({ weakness: { kind: 'quiz', questions } });
  assert.match(said(quiz([{ question: 'Q?', choices: ['a', 'b'], answer: 'c' }])), /quiz.*"c".*not one of its choices/);
  assert.match(said(quiz([])), /quiz.*at least one question/);
  assert.match(said(quiz([{ question: 'Q?', choices: ['a'], answer: 'a' }])), /quiz.*at least two choices/);
  assert.match(said(quiz([{ question: 'Q?', choices: ['a', 'a'], answer: 'a' }])), /quiz.*twice/);
  assert.match(said(quiz([{ question: ' ', choices: ['a', 'b'], answer: 'a' }])), /quiz.*no question to ask/);
  assert.match(said(quiz([{ question: 'Q?', choices: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], answer: 'a' }])), /quiz.*more than eight choices/);
  assert.match(said(quiz([{ question: 'Q? ', choices: ['a', 'b'], answer: 'a' }])), /quiz.*space at the start or the end of its question/);
  assert.match(said(quiz([{ question: 'Q?', choices: ['a', ' b'], answer: 'a' }])), /quiz.*choice with a space/);
  assert.deepEqual(instanceProblems(quiz([{ question: 'Q?', choices: ['a', 'b'], answer: 'b' }])), []);
});

test('a bribe\'s price must be inside the engine\'s bounds and something the wallet can hold', () => {
  const bribe = (price: number) => withBot({ weakness: { kind: 'bribe', price } });
  assert.match(said(bribe(BRIBE_BOUNDS.least - 1)), /bribe.*price/);
  assert.match(said(bribe(BRIBE_BOUNDS.most + 1)), /bribe.*price/);
  assert.match(said(bribe(1.5)), /bribe.*price/);
  assert.deepEqual(instanceProblems(bribe(BRIBE_BOUNDS.least)), []);
  assert.deepEqual(instanceProblems({ ...bribe(BRIBE_BOUNDS.most), settings: { ...settings, walletCap: BRIBE_BOUNDS.most } }), []);
  assert.match(said({ ...bribe(BRIBE_BOUNDS.most), settings: { ...settings, walletCap: BRIBE_BOUNDS.most - 1 } }), /wallet/);
});

test('a distraction needs nothing more', () => {
  assert.deepEqual(instanceProblems(withBot({ weakness: { kind: 'distraction' } })), []);
});

test('a Boss\'s phase override past a cap is a problem, naming the number; one inside is not', () => {
  const boss = (phases: NonNullable<Persona['phases']>) => withBoss({ phases });
  assert.match(said(boss({ reign: { weeklyMoves: PHASE_CAPS.reign.weeklyMoves + 1 } })), /persona "boss-a".*reign.*weeklyMoves/);
  assert.match(said(boss({ reign: { bankCap: 0 } })), /persona "boss-a".*reign.*bankCap/);
  assert.deepEqual(instanceProblems(boss({ reign: { weeklyMoves: PHASE_CAPS.reign.weeklyMoves }, honeymoon: { days: 7 } })), []);
});

test('a persona that inherits the memory of one that is not in the roster, or of itself, is a problem', () => {
  const boss = (inheritsMemoryOf: string) => withBoss({ inheritsMemoryOf });
  assert.match(said(boss('ghost')), /"boss-a" inherits the memory of "ghost"/);
  assert.match(said(boss('boss-a')), /"boss-a" inherits the memory of "boss-a"/);
});

test('a title over 40 characters or a signature over 500 is a problem, for a Boss and for a bot (the seed cuts them in silence)', () => {
  assert.match(said(withBoss({ title: 'x'.repeat(41) })), /persona "boss-a".*title.*41.*at most 40/);
  assert.match(said(withBoss({ signature: 'x'.repeat(501) })), /persona "boss-a".*signature.*501.*at most 500/);
  assert.match(said(withBot({ title: 'x'.repeat(41) })), /persona "bot-a".*title/);
  assert.match(said(withBot({ signature: 'x'.repeat(501) })), /persona "bot-a".*signature/);
  assert.deepEqual(instanceProblems(withBot({ title: 'x'.repeat(40), signature: 'x'.repeat(500) })), []);
});

test('a staff member needs a name, a title and a persona', () => {
  assert.match(said(withBot({ name: ' ' })), /persona "bot-a" has no name/);
  assert.match(said(withBot({ selfPrompt: '' })), /persona "bot-a" has no selfPrompt/);
  assert.match(said(withBoss({ title: '' })), /persona "boss-a" has no title/);
});

test('a persona in each office\'s frame: every posting office has a premise and answer rules, and an office line names an office that posts', () => {
  const { member: _gone, ...noMember } = system.offices;
  assert.match(said(withSystem({ offices: noMember as SystemContent['offices'] })), /system\.offices has no "member" frame/);
  assert.match(said(withSystem({ offices: { ...system.offices, boss: { premise: ' ', answerRules: 'r' } } })), /system\.offices\.boss has a blank premise/);
  assert.match(said(withSystem({ offices: { ...system.offices, mod: { premise: 'p', answerRules: '' } } })), /system\.offices\.mod has a blank answerRules/);
  assert.match(said(withBoss({ officeLines: { janitor: 'Mop.' } as unknown as Persona['officeLines'] })), /persona "boss-a" has an office line for "janitor", which is not an office that posts \(boss, mod, member\)/);
  assert.match(said(withBoss({ officeLines: { boss: ' ' } })), /persona "boss-a" has a blank office line for "boss"/);
  assert.deepEqual(instanceProblems(withBoss({ officeLines: { boss: 'You run it.', mod: 'You patrol.' } })), []);
});

test('the name style must also be said in words for the meeting\'s prompt', () => {
  assert.match(said(withSystem({ nameStyleBrief: ' ' })), /nameStyleBrief/);
  assert.doesNotMatch(said(withSystem({ nameStyleBrief: 'x' })), /announcementsTitle/, 'no announcements thread is named by the system (0437)');
});

test('nameStyle must be a function', () => {
  assert.match(said(withSystem({ nameStyle: 'PPP' as never })), /nameStyle/);
  assert.doesNotMatch(said(withSystem({ nameStyleBrief: 'x' })), /oldVoice/, 'a whole system names no oldVoice problem');
});

test('no system content at all is a problem, not a crash', () => {
  assert.match(said({ ...good, system: undefined as never }), /no system content/);
});

test('a phase\'s longest move may not outrun the setting for any move, and the least cannot exceed the most', () => {
  const phased = (change: object) => ({ ...good, settings: { ...settings, ...change } }) as Instance;
  assert.match(said(phased({ moveExpiryMostDays: 10 })), /phase "meltdown".*moveExpiryMostDays/);
  assert.match(said(phased({ moveExpiryLeastHours: 24 * 42 + 1 })), /moveExpiryLeastHours/);
});

test('the pool\'s settings are checked: whole numbers, a holdback from 0 to 0.5, a rarity, a strength for every trigger, a cron', () => {
  const pool = settings.pool;
  const bad = (change: object) => settingsProblems({ ...settings, pool: { ...pool, ...change } } as unknown as Settings).join('\n');
  const good = (change: object) => settingsProblems({ ...settings, pool: { ...pool, ...change } } as unknown as Settings);
  for (const k of ['weekly', 'priorityDays', 'notesRead', 'chatterThreadPosts']) for (const v of [0, -1, 1.5, '5', null, 2 ** 53]) assert.match(bad({ [k]: v }), /setting "pool"/, `${k} = ${String(v)}`);
  for (const v of [-1, 1.5, '1', null]) assert.match(bad({ threadsWeekly: v }), /"threadsWeekly" is not/, String(v));
  assert.deepEqual(good({ threadsWeekly: 0 }), [], 'zero new threads a week is allowed');
  for (const v of [-1, 8, 1.5, '2', null, undefined]) assert.match(bad({ pitchesWeekly: v }), /"pitchesWeekly" is not/, String(v));
  for (const v of [0, 7]) assert.deepEqual(good({ pitchesWeekly: v }), [], `pitchesWeekly ${v}`);
  for (const v of [-0.1, 0.51, 1, '0.2', null]) assert.match(bad({ holdback: v }), /holdback/, String(v));
  for (const v of [0, 0.5]) assert.deepEqual(good({ holdback: v }), [], `holdback ${v}`);
  for (const v of ['mythic', '', 'Common', 1, null]) assert.match(bad({ cardRarityMost: v }), /cardRarityMost/, String(v));
  for (const v of ['daily', '61 * * * *', '* * * *', 5, null]) assert.match(bad({ chatterCron: v }), /chatterCron/, String(v));
  for (const t of Object.keys(pool.strengths)) {
    const { [t as keyof typeof pool.strengths]: _gone, ...rest } = pool.strengths;
    assert.match(bad({ strengths: rest }), new RegExp(`strengths.${t}`), `no strength for ${t}`);
    for (const v of [0, 1.5, '5', null]) assert.match(bad({ strengths: { ...pool.strengths, [t]: v } }), new RegExp(`strengths.${t}`), `${t} = ${String(v)}`);
  }
  assert.match(bad({ strengths: { ...pool.strengths, shouting: 5 } }), /strengths.shouting/);
  assert.match(bad({ stray: 1 }), /stray/);
  assert.match(settingsProblems({ ...settings, pool: [] } as unknown as Settings).join('\n'), /setting "pool"/);
});

test('pool.strengths.chain is optional: a whole number of at least 1 where it is set (the staff loop\'s design, section 3)', () => {
  const run = (strengths: object) => settingsProblems({ ...settings, pool: { ...settings.pool, strengths } } as unknown as Settings).join('\n');
  assert.equal(run(settings.pool.strengths), '', 'absent');
  for (const chain of [1, 3, 12]) assert.equal(run({ ...settings.pool.strengths, chain }), '', `chain ${chain}`);
  for (const chain of [0, 1.5, '5', null]) assert.match(run({ ...settings.pool.strengths, chain }), /"strengths\.chain" is not/, String(chain));
  assert.match(run({ ...settings.pool.strengths, shouting: 5 }), /optionally chain/);
});

test('pool.strengths.mentioned is optional: a whole number of at least 1 where it is set', () => {
  const run = (strengths: object) => settingsProblems({ ...settings, pool: { ...settings.pool, strengths } } as unknown as Settings).join('\n');
  assert.equal('mentioned' in settings.pool.strengths, false);
  assert.equal(run(settings.pool.strengths), '', 'absent');
  for (const mentioned of [1, 8]) assert.equal(run({ ...settings.pool.strengths, mentioned }), '', `mentioned ${mentioned}`);
  for (const mentioned of [0, 1.5, '5', null]) assert.match(run({ ...settings.pool.strengths, mentioned }), /"strengths\.mentioned" is not$/, String(mentioned));
  assert.ok(run({ ...settings.pool.strengths, shouting: 5 }).includes('for each of named, quoted, legacy, successorStumbles, oldFlame, homeTurf, seasonTurn, hotOnBeat, and optionally chain and mentioned)'));
});

test('the pool\'s backoff is an object of exactly keep, above 0 and at most 1 (the staff loop\'s design, section 1)', () => {
  const run = (backoff: unknown) => settingsProblems({ ...settings, pool: { ...settings.pool, backoff } } as unknown as Settings).join('\n');
  for (const keep of [0.001, 0.5, 1]) assert.equal(run({ keep }), '', `keep ${keep}`);
  for (const v of [undefined, null, 0.5, [], {}, { keep: 0 }, { keep: -0.1 }, { keep: 1.5 }, { keep: '0.5' }, { keep: 0.5, more: 1 }]) assert.match(run(v), /"backoff" is not/, JSON.stringify(v) ?? 'absent');
  assert.match(run({ keep: 0 }), /sessions \(perDay, a whole number from 0 to 8; .* and backoff \(an object of exactly keep, a number above 0 and at most 1\); "backoff" is not$/, 'the shape words name backoff');
});

test('the pool\'s sessions and turns are checked at each edge (chattier staff design, Task 1)', () => {
  const pool = settings.pool as unknown as { sessions: { perDay: number; minutes: { least: number; most: number }; waking: { from: number; to: number } }; turns: { waitHours: number; perThread: number; perSession: number } };
  const run = (change: object) => settingsProblems({ ...settings, pool: { ...pool, ...change } } as unknown as Settings).join('\n');
  const sessions = (change: object) => run({ sessions: { ...pool.sessions, ...change } });
  const turns = (change: object) => run({ turns: { ...pool.turns, ...change } });
  for (const v of [-1, 9, 1.5, '3', null]) assert.match(sessions({ perDay: v }), /setting "pool"/, `perDay ${String(v)}`);
  for (const v of [0, 8]) assert.deepEqual(sessions({ perDay: v }), '', `perDay ${v}`);
  for (const v of [9, 181, 15.5]) assert.match(sessions({ minutes: { least: v, most: 180 } }) + sessions({ minutes: { least: 10, most: v } }), /setting "pool"/, `minutes ${v}`);
  assert.match(sessions({ minutes: { least: 60, most: 30 } }), /setting "pool"/, 'least above most');
  assert.equal(sessions({ minutes: { least: 10, most: 10 } }), '');
  assert.equal(sessions({ minutes: { least: 180, most: 180 } }), '');
  for (const v of [24, -1, 1.5, null]) {
    assert.match(sessions({ waking: { from: v, to: 5 } }), /setting "pool"/, `waking.from ${String(v)}`);
    assert.match(sessions({ waking: { from: 13, to: v } }), /setting "pool"/, `waking.to ${String(v)}`);
  }
  for (const w of [{ from: 0, to: 23 }, { from: 23, to: 0 }, { from: 13, to: 5 }]) assert.equal(sessions({ waking: w }), '');
  assert.match(run({ sessions: undefined }), /setting "pool"/);
  assert.match(sessions({ extra: 1 }), /setting "pool"/);
  for (const v of [0, 169, 1.5]) assert.match(turns({ waitHours: v }), /setting "pool"/, `waitHours ${v}`);
  for (const v of [1, 168]) assert.equal(turns({ waitHours: v }), '');
  for (const v of [0, 7]) assert.match(turns({ perThread: v, perSession: 12 }), /setting "pool"/, `perThread ${v}`);
  assert.match(turns({ perThread: 3, perSession: 2 }), /setting "pool"/, 'perSession below perThread');
  assert.match(turns({ perSession: 13 }), /setting "pool"/);
  assert.equal(turns({ perThread: 6, perSession: 12 }), '');
  assert.equal(turns({ perThread: 1, perSession: 1 }), '');
  assert.match(turns({ perDay: 60 }), /setting "pool"/, 'turns.perDay is gone (whole posts design, section 5)');
  for (const v of [-1, 20_000_001, 1.5, '5', null]) assert.match(run({ charsPerDay: v }), /setting "pool"/, `charsPerDay ${String(v)}`);
  for (const v of [0, 20_000_000]) assert.equal(run({ charsPerDay: v }), '', `charsPerDay ${v}`);
  for (const v of [999, 200_001, 1.5, '5', null]) assert.match(run({ readMost: v }), /setting "pool"/, `readMost ${String(v)}`);
  for (const v of [1000, 200_000]) assert.equal(run({ readMost: v }), '', `readMost ${v}`);
  assert.match(run({ charsPerDay: undefined }), /setting "pool"/);
  assert.match(run({ readMost: undefined }), /setting "pool"/);
  assert.match(run({ turns: undefined }), /setting "pool"/);
  assert.match(turns({ extra: 1 }), /setting "pool"/);
});

test('digestConversations is a whole number from 0 to the digest\'s ceiling', () => {
  const bad = (v: unknown) => settingsProblems({ ...settings, digestConversations: v } as unknown as Settings).join('\n');
  for (const v of [-1, 1.5, '6', null, DIGEST_MOST.conversations + 1]) assert.match(bad(v), /digestConversations/, String(v));
  for (const v of [0, DIGEST_MOST.conversations]) assert.equal(bad(v), '');
  assert.equal(DIGEST_MOST.conversations, 12);
});

test('the digest\'s polls, spins, plays and standout days are whole numbers from 1 to their ceilings', () => {
  const ceilings = { digestPolls: DIGEST_MOST.polls, digestSpins: DIGEST_MOST.spins, digestPlays: DIGEST_MOST.plays, digestStandoutDays: DIGEST_MOST.standoutDays } as const;
  for (const key of Object.keys(ceilings) as (keyof typeof ceilings)[]) {
    const most = ceilings[key];
    const bad = (v: unknown) => settingsProblems({ ...settings, [key]: v } as unknown as Settings).join('\n');
    const { [key]: _gone, ...without } = settings;
    assert.match(settingsProblems(without as Settings).join('\n'), new RegExp(`setting "${key}" is missing`));
    for (const v of [0, -1, 1.5, '5', null, true, most + 1]) assert.match(bad(v), new RegExp(key), `${key} = ${String(v)}`);
    for (const v of [1, most]) assert.equal(bad(v), '', `${key} = ${v}`);
  }
  assert.equal(DIGEST_MOST.polls, 20);
  assert.equal(DIGEST_MOST.spins, 20);
  assert.equal(DIGEST_MOST.plays, 20);
  assert.equal(DIGEST_MOST.standoutDays, 30);
  assert.equal(DIGEST_MOST.standouts, 3);
});

test('a persona\'s habits are held like the pool\'s sessions: an hour favored once, whole, from 0 to 23', () => {
  const habits = (h: unknown) => said(withBot({ habits: h } as never));
  assert.equal(habits(undefined), '');
  assert.equal(habits({ perDay: 2, minutes: { least: 15, most: 45 }, hours: [3, 4, 22] }), '');
  assert.equal(habits({}), '');
  assert.match(habits({ hours: [] }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ hours: [3, 3] }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ hours: [24] }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ hours: [1.5] }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ perDay: 9 }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ minutes: { least: 9, most: 30 } }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ minutes: { least: 60, most: 30 } }), /persona "bot-a" has habits that fail/);
  assert.match(habits({ minutes: { least: 10, most: 181 } }), /persona "bot-a" has habits that fail/);
});

test('the new settings are checked like the others', () => {
  const bad = (k: string, v: unknown) => settingsProblems({ ...settings, [k]: v } as unknown as Settings).join('\n');
  assert.match(bad('systemEnabled', 'yes'), /systemEnabled/);
  assert.match(bad('oldVoice', 'yes'), /oldVoice/);
  assert.match(bad('meetingCron', 'daily'), /meetingCron/);
  assert.match(bad('phases', { ...settings.phases, reign: { weeklyMoves: 0, bankCap: 10, moveExpiryMostDays: 28 } }), /phases/);
  assert.match(bad('phases', { ...settings.phases, honeymoon: { weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 } }), /phases/);
  for (const k of ['inheritanceGraceDays', 'rosterRecentExcluded', 'structuralHoldHours', 'microEventDailyCalls', 'digestThreads', 'digestBoards', 'digestBoardDays', 'movedStubDays', 'farewellWindowHours', 'talkingPointsHours', 'bundleMostParts', 'bundleAuthoredMostParts', 'digestExcerpts', 'digestExcerptChars', 'memoryOpinions', 'memoryGrudges', 'memoryWheelhouse', 'memoryRealWorld', 'boardNameMaxLength', 'moveExpiryMostDays', 'moveExpiryLeastHours', 'demandCheckMinutes', 'demandChecksPerTick']) {
    assert.match(bad(k, -1), new RegExp(k), k);
    assert.match(bad(k, 1.5), new RegExp(k), k);
  }
  for (const k of ['memoryOpinions', 'memoryGrudges', 'memoryWheelhouse', 'memoryRealWorld']) {
    assert.match(bad(k, 0), new RegExp(k), k);
    assert.match(bad(k, 2.5), new RegExp(k), k);
  }
  // The digest settings have a ceiling too: an admin setting cannot grow the meeting's prompt without bound.
  for (const [k, most] of [['digestThreads', DIGEST_MOST.threads], ['digestBoards', DIGEST_MOST.boards], ['digestBoardDays', DIGEST_MOST.boardDays], ['digestExcerpts', DIGEST_MOST.excerpts], ['digestExcerptChars', DIGEST_MOST.excerptChars]] as const) {
    assert.match(bad(k, most + 1), new RegExp(k), k);
    assert.deepEqual(settingsProblems({ ...settings, [k]: most }), [], `${k} may be its ceiling`);
  }
  // The tick's demand-check pacing: at least 1, and a ceiling so a setting cannot make the per-minute transaction unbounded.
  // How long a moved thread's stub stays on the board it left: at least a day, at most a year, as the migration's check holds.
  assert.match(bad('movedStubDays', 0), /movedStubDays/);
  assert.match(bad('movedStubDays', 366), /movedStubDays/);
  assert.deepEqual(settingsProblems({ ...settings, movedStubDays: 365 }), []);
  // The bundle bounds: a composed bundle and an authored one each hold from one part to sixteen, so a setting cannot make a bundle unbounded.
  for (const k of ['bundleMostParts', 'bundleAuthoredMostParts']) {
    assert.match(bad(k, 0), new RegExp(k), k);
    assert.match(bad(k, 17), new RegExp(k), k);
    assert.deepEqual(settingsProblems({ ...settings, [k]: 16 }), [], `${k} may be 16`);
    assert.deepEqual(settingsProblems({ ...settings, [k]: 1 }), [], `${k} may be 1`);
  }
  for (const [k, most] of [['demandCheckMinutes', 1440], ['demandChecksPerTick', 1000]] as const) {
    assert.match(bad(k, 0), new RegExp(k), k);
    assert.match(bad(k, most + 1), new RegExp(k), k);
    assert.deepEqual(settingsProblems({ ...settings, [k]: most }), [], `${k} may be its ceiling`);
  }
  assert.match(bad('modelTiers', { strong: 'a' }), /modelTiers/);
  assert.match(bad('modelTiers', { strong: 'a', light: '' }), /modelTiers/);
  assert.match(bad('modelTiers', { strong: 'a', light: 'b' }), /modelTiers/);
  assert.match(bad('modelTiers', { strong: 'a', steady: '', light: 'b' }), /modelTiers/);
  assert.match(bad('modelTiers', { strong: 'a', steady: '   ', light: 'b' }), /modelTiers/);
  // The warn bar: a band above the bar's size is a problem, as is an empty ladder, a ladder step below one day and a decay that is no span.
  const wb = settings.warnBar;
  assert.match(bad('warnBar', { ...wb, bands: { ...wb.bands, severe: wb.size + 1 } }), /warnBar.*bands\.severe/);
  assert.match(bad('warnBar', { ...wb, size: 0 }), /warnBar.*size/);
  assert.match(bad('warnBar', { ...wb, banDays: [] }), /warnBar.*banDays/);
  assert.match(bad('warnBar', { ...wb, banDays: [1, 0] }), /warnBar.*banDays/);
  assert.match(bad('warnBar', { ...wb, decay: { unit: 'year', count: 1 } }), /warnBar.*decay/);
  assert.deepEqual(settingsProblems({ ...settings, warnBar: { ...wb, bands: { ...wb.bands, severe: wb.size }, decay: { unit: 'minute', count: 1 } } }), [], 'a band may fill the bar, and a decay may be minutes');
  // The apology's numbers: each a whole number, at least 1, and nothing else in the object.
  const gs = settings.apology;
  for (const k of ['apologyEveryHours', 'apologyJudgeBatch', 'apologyRulingMaxWords'] as const) {
    for (const v of [0, -1, 1.5, '24', null]) assert.match(bad('apology', { ...gs, [k]: v }), new RegExp(`apology.*"${k}" is not`), `${k} = ${String(v)}`);
    assert.deepEqual(settingsProblems({ ...settings, apology: { ...gs, [k]: 1 } }), [], `${k} may be 1`);
  }
  assert.match(bad('apology', { ...gs, other: 1 }), /apology.*"other" is not one of its fields/);
  assert.match(bad('apology', { apologyEveryHours: 24, apologyJudgeBatch: 10 }), /apology.*"apologyRulingMaxWords" is not/);
  assert.match(bad('apology', 'x'), /apology/);
  assert.match(bad('apology', null), /apology/);
  // The hours before the tick hands an unruled apology back: may be left out, else a whole number from 1 to 720.
  const { apologyStaleHours: _, ...unset } = gs;
  assert.deepEqual(settingsProblems({ ...settings, apology: unset }), [], 'apologyStaleHours may be left out');
  assert.deepEqual(settingsProblems({ ...settings, apology: { ...gs, apologyStaleHours: undefined } }), [], 'undefined is left out');
  for (const v of [0, -1, 721, 1.5, '48', null, true]) assert.match(bad('apology', { ...gs, apologyStaleHours: v }), /apology.*"apologyStaleHours" is not/, `apologyStaleHours = ${String(v)}`);
  for (const v of [1, 48, 720]) assert.deepEqual(settingsProblems({ ...settings, apology: { ...gs, apologyStaleHours: v } }), [], `apologyStaleHours may be ${v}`);
  assert.deepEqual(settingsProblems({ ...settings, microEventDailyCalls: 0, rosterRecentExcluded: 0, inheritanceGraceDays: 0 }), [], 'zero is allowed where it means none');
});

test('the conduct settings: openReportsMost a whole number of at least 1, adminAddress null or an address, and nothing else in the object', () => {
  const bad = (k: string, v: unknown) => settingsProblems({ ...settings, [k]: v } as unknown as Settings).join('\n');
  const gs = settings.conduct;
  for (const v of [0, -1, 1.5, '3', null]) assert.match(bad('conduct', { ...gs, openReportsMost: v }), new RegExp('conduct.*"openReportsMost" is not'), `openReportsMost = ${String(v)}`);
  assert.deepEqual(settingsProblems({ ...settings, conduct: { ...gs, openReportsMost: 1 } }), [], 'openReportsMost may be 1');
  for (const v of ['', 'admin', 3, undefined]) assert.match(bad('conduct', { ...gs, adminAddress: v }), /conduct.*"adminAddress" is not/, `adminAddress = ${String(v)}`);
  assert.deepEqual(settingsProblems({ ...settings, conduct: { ...gs, adminAddress: 'admins@dw.gripe' } }), [], 'an address is allowed');
  assert.deepEqual(settingsProblems({ ...settings, conduct: { ...gs, adminAddress: null } }), [], 'null means not set yet');
  assert.match(bad('conduct', { ...gs, other: 1 }), /conduct.*"other" is not one of its fields/);
  assert.match(bad('conduct', { openReportsMost: 3 }), /conduct.*"adminAddress" is not/);
  assert.match(bad('conduct', 'x'), /conduct/);
  assert.match(bad('conduct', null), /conduct/);
});

test('the staff requests settings: daysMost and meetingMost whole numbers of at least 1, and nothing else in the object', () => {
  const bad = (v: unknown) => settingsProblems({ ...settings, staffRequests: v } as unknown as Settings).join('\n');
  const gs = settings.staffRequests;
  for (const k of ['daysMost', 'meetingMost'] as const) {
    for (const v of [0, -1, 1.5, '3', null, true, 9007199254740992]) assert.match(bad({ ...gs, [k]: v }), new RegExp(`staffRequests.*"${k}" is not`), `${k} = ${JSON.stringify(v)}`);
    for (const v of [1, 3]) assert.deepEqual(settingsProblems({ ...settings, staffRequests: { ...gs, [k]: v } }), [], `${k} may be ${v}`);
  }
  assert.match(bad({ ...gs, other: 1 }), /staffRequests.*"other" is not one of its fields/);
  assert.match(bad({ daysMost: 3 }), /staffRequests.*"meetingMost" is not/);
  for (const v of ['x', [], null]) assert.match(bad(v), /staffRequests/, JSON.stringify(v));
});

test('a bot voice that is neither chat nor oldVoice is a problem', () => {
  assert.match(said(withBot({ voice: 'shout' as never })), /persona "bot-a" has the voice "shout"/);
});

test('visit hours with the least above the most, or below 1, are a problem', () => {
  assert.match(said(withBot({ strictness: { ...bot.strictness, visitHours: { least: 13, most: 12 } } })), /persona "bot-a" has visit hours/);
  assert.match(said(withBot({ strictness: { ...bot.strictness, visitHours: { least: 0, most: 12 } } })), /persona "bot-a" has visit hours/);
});

test('a bot with no weakness is a problem', () => {
  assert.match(said(withBot({ weakness: undefined as never })), /persona "bot-a" has no weakness/);
});

test('duties naming a key that is not a duty are a problem', () => {
  assert.match(said(withSystem({ duties: { ...system.duties, bogus: 'boss' } as never })), /the duties name "bogus", which is not a duty/);
});

test('a stock line for no standing order is a problem', () => {
  assert.match(said(withSystem({ stockLines: { ...system.stockLines, bogus: ['A line.'] } as never })), /stock line "bogus" is for no standing order/);
});

test('presence: a window that may count minutes, a most of names, and a poll between 10 and 300 seconds', () => {
  for (const key of ['presenceWindow', 'presenceNames', 'presencePollSeconds'] as const) {
    const { [key]: _gone, ...without } = settings;
    assert.match(settingsProblems(without as Settings).join('\n'), new RegExp(`setting "${key}" is missing`));
  }
  for (const bad of [5, 9, 301, 400, 30.5]) {
    assert.match(settingsProblems({ ...settings, presencePollSeconds: bad }).join('\n'), /setting "presencePollSeconds"/, String(bad));
  }
  assert.deepEqual(settingsProblems({ ...settings, presencePollSeconds: 10 }), []);
  assert.deepEqual(settingsProblems({ ...settings, presencePollSeconds: 300 }), []);
  for (const bad of [0, 2.5, '15']) {
    assert.match(settingsProblems({ ...settings, presenceNames: bad as number }).join('\n'), /setting "presenceNames"/, String(bad));
  }
  assert.deepEqual(settingsProblems({ ...settings, presenceWindow: { unit: 'day', count: 1 } }), []);
  assert.match(settingsProblems({ ...settings, presenceWindow: { unit: 'second', count: 300 } } as unknown as Settings).join('\n'), /presenceWindow/);
});

test('hints: a least of whole reactions, a share above a half, a split of at most a half, a window that may count minutes', () => {
  const { hints: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "hints" is missing/);
  assert.deepEqual(settingsProblems({ ...settings, hints: { ...settings.hints, least: 1, share: 1, split: 0.5 } }), []);
  const bad = (over: Record<string, unknown>) => settingsProblems({ ...settings, hints: { ...settings.hints, ...over } as never }).join('\n');
  for (const least of [0, 2.5, '10']) assert.match(bad({ least }), /setting "hints"/, `least ${least}`);
  for (const share of [0.5, 0, 1.1, '0.6']) assert.match(bad({ share }), /setting "hints"/, `share ${share}`);
  for (const split of [0, 0.51, 1, -0.1]) assert.match(bad({ split }), /setting "hints"/, `split ${split}`);
  for (const window of [{ unit: 'second', count: 30 }, { unit: 'minute', count: 0 }, 360, null]) assert.match(bad({ window }), /setting "hints"/, JSON.stringify(window));
  assert.match(settingsProblems({ ...settings, hints: [] as never }).join('\n'), /setting "hints"/);
  assert.match(settingsProblems({ ...settings, hints: { least: 10, share: 0.6, split: 0.3 } as never }).join('\n'), /setting "hints"/, 'a missing window');
});

test('toastDefaults: the kinds that toast until a player chooses, each a kind of alert named once; none at all is allowed', () => {
  const { toastDefaults: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "toastDefaults" is missing/);
  assert.deepEqual(settingsProblems({ ...settings, toastDefaults: [] }), []);
  assert.deepEqual(settingsProblems({ ...settings, toastDefaults: ['seasonNews', 'hint'] }), []);
  for (const bad of [['confetti'], ['quote', 'quote'], 'quote', null, [1], ['quote', null], { quote: true }]) {
    assert.match(settingsProblems({ ...settings, toastDefaults: bad as never }).join('\n'), /setting "toastDefaults"/, JSON.stringify(bad));
  }
  assert.match(settingsProblems({ ...settings, toastDefaults: ['quote', 'confetti'] as never }).join('\n'), /confetti/, 'the unknown kind is named');
});

// The card mechanic's pairings (docs/plans/2026-11-01-card-plays-plan.md, Task 1): each refused, naming the card.
// The cards under test, beside the three whose rarities the event odds name.
const withCards = (...cards: Record<string, unknown>[]) => ({ ...good, cards: [...cards.map(testCard), ...packCards] }) as unknown as Instance;

test('a card that draws an effect reaches a post and is not a set card', () => {
  assert.deepEqual(instanceProblems(withCards({ drawsEffect: {} })), []);
  assert.match(instanceProblems(withCards({ drawsEffect: {}, reaches: ['character'], lasts: { unit: 'day', count: 1 } })).join('\n'), /card "splat" draws an effect and reaches no post/);
  assert.match(instanceProblems(withCards({ drawsEffect: {}, play: 'set', trap: { trigger: { on: 'visit' } } })).join('\n'), /card "splat" draws an effect and is a set card/);
});

test('a card whose clear is final gives a cleared', () => {
  assert.deepEqual(instanceProblems(withCards({ drawsEffect: { final: true, cleared: () => true } })), []);
  assert.deepEqual(instanceProblems(withCards({ drawsEffect: { cleared: () => true } })), []);
  assert.match(instanceProblems(withCards({ drawsEffect: { final: true } })).join('\n'), /card "splat" says its clear is final and gives no cleared; a clear is read from cleared/);
});

test('a card carries one of the four rarities', () => {
  assert.deepEqual(instanceProblems(withCards({ rarity: 'legendary' })), []);
  assert.match(instanceProblems(withCards({ rarity: undefined })).join('\n'), /card "splat" has no rarity/);
  assert.match(instanceProblems(withCards({ rarity: 'mythic' })).join('\n'), /card "splat" has the rarity "mythic"; a rarity is common, uncommon, rare or legendary/);
});

test('a trap is a set card\'s, and a gimmick and a time up are a use card\'s', () => {
  const trap = { trigger: { on: 'visit' } };
  const ward = { kind: 'ward', upTo: 'common' };
  const day = { unit: 'day', count: 7 };
  assert.deepEqual(instanceProblems(withCards({ play: 'set', trap })), []);
  assert.match(instanceProblems(withCards({ play: 'set' })).join('\n'), /card "splat" is a set card with no trap/);
  assert.match(instanceProblems(withCards({ trap })).join('\n'), /card "splat" has a trap, and only a set card has one/);
  assert.match(instanceProblems(withCards({ play: 'use', trap, gimmick: ward, lasts: day })).join('\n'), /card "splat" has a trap, and only a set card has one/);
  assert.deepEqual(instanceProblems(withCards({ play: 'use', gimmick: ward, lasts: day })), []);
  assert.match(instanceProblems(withCards({ play: 'use', lasts: day })).join('\n'), /card "splat" is a use card with no gimmick/);
  assert.match(instanceProblems(withCards({ gimmick: ward })).join('\n'), /card "splat" has a gimmick, and only a use card has one/);
  assert.match(instanceProblems(withCards({ play: 'use', gimmick: ward })).join('\n'), /card "splat" is a use card with no time up \(lasts\)/);
  assert.match(instanceProblems(withCards({ play: 'use', gimmick: ward, lasts: day, reaches: ['board'] })).join('\n'), /card "splat" is a use card and reaches a board; a use card reaches a post, a character or a thread/);
  assert.match(instanceProblems(withCards({ play: 'use', gimmick: ward, lasts: day, reaches: ['post', 'moon'] })).join('\n'), /a use card reaches a post, a character or a thread/);
  assert.deepEqual(instanceProblems(withCards({ play: 'use', gimmick: ward, lasts: { unit: 'day', count: 1 }, rarity: 'rare', reaches: ['post', 'character', 'thread'] })), []);
  assert.match(instanceProblems(withCards({ play: 'set', trap, lasts: day })).join('\n'), /card "splat" has a time up \(lasts\), and only a use card, a cast card or a card reaching beyond a post does/);
  assert.deepEqual(instanceProblems(withCards({ lasts: day })), [], 'a cast on a post may end');
  assert.match(instanceProblems(withCards({ play: 'use', gimmick: ward, lasts: { unit: 'minute', count: 7 } })).join('\n'), /card "splat" lasts .*; it must be a span/);
  assert.deepEqual(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'], lasts: { unit: 'hour', count: 36 } })), [], 'a card may last hours');
  assert.match(instanceProblems(withCards({ play: 'deal' })).join('\n'), /card "splat" is played "deal"; a card is cast, used, set or kept/);
});

test('a cast card on a character or a post alone may carry an earn, and nothing else a gimmick', () => {
  const earn = { kind: 'earn', quadrants: ['calmPositive'], by: 0.1 };
  const hours = { unit: 'hour', count: 36 };
  const cast = (over: Record<string, unknown>) => instanceProblems(withCards({ rarity: 'uncommon', lasts: hours, ...over })).join('\n');
  assert.equal(cast({ reaches: ['character'], gimmick: earn }), '', 'a cast earn on a character passes');
  assert.equal(cast({ reaches: ['character'], gimmick: { kind: 'earn', quadrants: ['calmPositive'], flat: 0.1 } }), '', 'a cast flat earn passes');
  assert.match(cast({ reaches: ['character'], gimmick: { kind: 'cushion', share: 0.5 } }), /card "splat" has a gimmick, and only a use card has one, or a cast card on a character alone or a post alone an earn/, 'a cast cushion is refused');
  const gimmickWords = /card "splat" has a gimmick, and only a use card has one, or a cast card on a character alone or a post alone an earn/;
  const days3 = { unit: 'day', count: 3 };
  assert.equal(cast({ gimmick: earn, lasts: days3 }), '', 'a cast earn on a post, reaches left out');
  assert.equal(cast({ reaches: ['post'], gimmick: earn, lasts: days3 }), '', 'a cast earn on a post alone');
  assert.match(cast({ gimmick: earn, lasts: undefined }), /card "splat" has an earn with no time up \(lasts\); an earn on a cast card ends at its time/, 'a cast earn on a post with no time up');
  assert.match(cast({ reaches: ['character'], gimmick: { kind: 'ward', flavors: ['salty'] } }), gimmickWords, 'a cast ward');
  assert.match(cast({ gimmick: { kind: 'ward', flavors: ['salty'] }, lasts: days3 }), gimmickWords, 'a cast ward on a post');
  assert.match(cast({ rarity: 'rare', reaches: ['character', 'post'], gimmick: earn, lasts: days3 }), gimmickWords, 'a cast earn on a character and a post');
});

test('a pierce is a use card on a character alone, up to no rarer than itself', () => {
  const hours = { unit: 'hour', count: 36 };
  const pierce = (over: Record<string, unknown>, gimmick: Record<string, unknown> = { upTo: 'uncommon' }) => instanceProblems(withCards({ play: 'use', rarity: 'uncommon', reaches: ['character'], lasts: hours, gimmick: { kind: 'pierce', ...gimmick }, ...over })).join('\n');
  assert.equal(pierce({}), '', 'a use card reaching a character, up to its own rarity');
  assert.match(pierce({}, {}), /card "splat" has a pierce up to undefined; a rarity is common, uncommon, rare or legendary/);
  assert.match(pierce({}, { upTo: 'mythic' }), /card "splat" has a pierce up to "mythic"; a rarity is common, uncommon, rare or legendary/);
  assert.match(pierce({ play: 'cast' }), /card "splat" has a pierce and is not a use card/);
  assert.match(pierce({ reaches: ['post'] }), /card "splat" has a pierce and reaches more than a character/);
  assert.match(pierce({ reaches: ['character', 'post'] }), /card "splat" has a pierce and reaches more than a character/);
  assert.doesNotMatch(pierce({}, { upTo: 'mythic' }), /rarer than the card/, 'an unknown rarity is one problem, not two');
  assert.match(pierce({}, { upTo: 'rare' }), /card "splat" has a pierce up to rare, rarer than the card/);
});

test('a card that stops quotes reaches a post alone', () => {
  const week = { unit: 'day', count: 7 };
  const stop = (over: Record<string, unknown>) => instanceProblems(withCards({ play: 'use', lasts: week, gimmick: { kind: 'noQuote' }, ...over })).join('\n');
  assert.equal(stop({}), '', 'no reaches is a post');
  assert.equal(stop({ reaches: ['post'] }), '');
  assert.match(stop({ reaches: ['character'] }), /card "splat" stops quotes, and a card that stops quotes reaches a post alone/);
  assert.match(stop({ rarity: 'rare', reaches: ['post', 'thread'] }), /card "splat" stops quotes, and a card that stops quotes reaches a post alone/);
});

test('a gimmick is a ward, an earn or a price, each with its numbers', () => {
  const lasts = { unit: 'day', count: 7 };
  const use = (gimmick: unknown) => instanceProblems(withCards({ play: 'use', lasts, gimmick })).join('\n');
  assert.equal(use({ kind: 'ward', flavors: ['salty'] }), '');
  assert.equal(use({ kind: 'ward', cards: ['splat'] }), '');
  assert.match(use({ kind: 'ward' }), /card "splat" has a ward that names no rarity, flavor or card/);
  assert.match(use({ kind: 'ward', upTo: 'mythic' }), /card "splat" has a ward up to "mythic"/);
  assert.match(use({ kind: 'ward', flavors: ['bitter'] }), /card "splat" has a ward of the flavors \["bitter"\]/);
  assert.match(use({ kind: 'sneeze' }), /card "splat" has a gimmick of kind "sneeze"; a gimmick is ward, earn, price, ride, noQuote, cushion or pierce/);
  assert.equal(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 0.5 }), '');
  assert.equal(use({ kind: 'earn', reactions: ['fire'], by: 1 }), '');
  assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 0 }), /card "splat" has an earn of 0; by is above 0 and at most 1/);
  assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 1.5 }), /card "splat" has an earn of 1.5; by is above 0 and at most 1/);
  assert.match(use({ kind: 'earn', by: 0.5 }), /card "splat" has an earn that names no quadrant and no reaction/);
  assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'] }), /card "splat" has an earn with no size; an earn has by or flat, and not both/);
  assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 0.5, flat: 0.5 }), /card "splat" has an earn with no size; an earn has by or flat, and not both/);
  assert.equal(use({ kind: 'earn', quadrants: ['excitedPositive'], flat: 0.25 }), '');
  assert.equal(use({ kind: 'earn', reactions: ['fire'], flat: 1, acts: ['post', 'card'] }), '');
  for (const bad of [0, 1.5, -1, '0.5', null]) assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], flat: bad }), new RegExp(`card "splat" has an earn of flat ${JSON.stringify(bad)}; flat is above 0 and at most 1`), JSON.stringify(bad));
  assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 0.5, acts: ['post'] }), /card "splat" has an earn with acts and by; only a flat earn names acts/);
  for (const bad of [[], 'post', null, ['post', 'sneeze'], [3]]) assert.ok(use({ kind: 'earn', quadrants: ['excitedPositive'], flat: 0.5, acts: bad }).includes(`card "splat" has an earn naming the acts ${JSON.stringify(bad)}; an act is a kind of Act`), JSON.stringify(bad));
  for (const bad of ['warm', '', 3]) assert.match(use({ kind: 'earn', quadrants: ['excitedPositive'], by: 0.5, group: bad }), /card "splat" has an earn with a group; no earn has one, and of the flat earns on one vote the largest applies/);
  assert.equal(use({ kind: 'cushion', share: 0.5 }), '');
  assert.equal(use({ kind: 'cushion', share: 1 }), '');
  for (const bad of [0, 1.5, -1, '0.5', undefined]) assert.match(use({ kind: 'cushion', share: bad }), new RegExp(`card "splat" has a cushion of ${bad === undefined ? 'undefined' : JSON.stringify(bad)}; share is above 0 and at most 1`), String(bad));
  for (const bad of [[], 'excitedPositive', null]) assert.match(use({ kind: 'earn', quadrants: bad, by: 0.5 }), /card "splat" has an earn naming no quadrant/, JSON.stringify(bad));
  for (const bad of [[], 'fire', null]) assert.match(use({ kind: 'earn', reactions: bad, by: 0.5 }), /card "splat" has an earn naming no reaction/, JSON.stringify(bad));
  for (const bad of [[], [1], ['splat', 2]]) assert.match(use({ kind: 'ward', cards: bad }), /card "splat" has a ward of the cards .*; cards are named by key/, JSON.stringify(bad));
  assert.match(use({ kind: 'earn', reactions: ['laugh'], by: 0.5 }), /card "splat" has an earn naming the reaction "laugh", which the instance does not have/);
  assert.match(use({ kind: 'earn', quadrants: ['spicy'], by: 0.5 }), /card "splat" has an earn naming the quadrant "spicy"/);
  assert.equal(use({ kind: 'price', flavors: ['salty'], add: 100 }), '');
  assert.match(use({ kind: 'price', flavors: ['salty'], add: 0 }), /card "splat" has a price that adds 0; add is a positive whole number/);
  assert.match(use({ kind: 'price', flavors: ['salty'], add: 1.5 }), /card "splat" has a price that adds 1.5; add is a positive whole number/);
  assert.match(use({ kind: 'price', flavors: [], add: 100 }), /card "splat" has a price with no flavors/);
  assert.match(use({ kind: 'price', add: 100 }), /card "splat" has a price with no flavors/);
});

test('a ride is a gimmick with a share of a vote, on a card that reaches a post alone', () => {
  const lasts = { unit: 'day', count: 7 };
  const use = (gimmick: unknown, more: Record<string, unknown> = {}) => instanceProblems(withCards({ play: 'use', lasts, gimmick, ...more })).join('\n');
  assert.equal(use({ kind: 'ride', share: 0.5 }), '');
  assert.equal(use({ kind: 'ride', share: 1 }), '');
  assert.match(use({ kind: 'ride', share: 0 }), /card "splat" has a ride of 0; share is above 0 and at most 1/);
  assert.match(use({ kind: 'ride', share: 1.5 }), /card "splat" has a ride of 1.5; share is above 0 and at most 1/);
  assert.match(use({ kind: 'ride' }), /card "splat" has a ride with no share; share is above 0 and at most 1/);
  assert.match(use({ kind: 'ride', share: 0.5 }, { reaches: ['character'], rarity: 'rare' }), /card "splat" has a ride, and a card with a ride reaches a post alone/);
  assert.equal(use({ kind: 'ride', share: 0.5 }, { reaches: ['post'] }), '');
});

test('a trap outcome is a ride on a set card that springs on a cast and names its card', () => {
  const cast = { on: 'cast' };
  const catches = () => 'splat';
  const set = (trap: unknown, more: Record<string, unknown> = { catches }) => instanceProblems(withCards({ play: 'set', trap, ...more })).join('\n');
  assert.equal(set({ trigger: cast, outcome: { kind: 'ride', share: 1 } }), '');
  assert.match(set({ trigger: cast, outcome: { kind: 'ride', share: 0 } }), /card "splat" has an outcome of share 0; share is above 0 and at most 1/);
  assert.match(set({ trigger: cast, outcome: { kind: 'ride', share: 2 } }), /card "splat" has an outcome of share 2; share is above 0 and at most 1/);
  assert.match(set({ trigger: cast, outcome: { kind: 'ride' } }), /card "splat" has an outcome with no share/);
  assert.match(set({ trigger: cast, outcome: { kind: 'sneeze', share: 1 } }), /card "splat" has an outcome of kind "sneeze"; an outcome is ride, refund or lockout/);
  assert.match(set({ trigger: cast, outcome: 'ride' }), /card "splat" has an outcome that is not an object/);
  assert.match(set({ trigger: { on: 'visit' }, outcome: { kind: 'ride', share: 1 } }, {}), /card "splat" has an outcome, and only a set card that springs on a cast does/);
  const everyRide = (every: unknown) => set({ trigger: cast, match: { upTo: 'common' }, outcome: { kind: 'ride', share: 0.25, every } }, {});
  assert.doesNotMatch(set({ trigger: cast, match: { upTo: 'common' }, outcome: { kind: 'ride', share: 0.25, every: true } }, {}), /card "splat"/);
  assert.match(everyRide('yes'), /card "splat" has an outcome whose every is "yes"; every is true or left out/);
  assert.match(everyRide(false), /card "splat" has an outcome whose every is false; every is true or left out/);
  // An every left undefined is left out, as it is once the card is JSON in the database.
  assert.doesNotMatch(everyRide(undefined), /card "splat"/);
  assert.match(set({ trigger: cast, outcome: { kind: 'ride', share: 1 } }, {}), /card "splat" springs on a cast and names no card to catch/);
  assert.match(instanceProblems(withCards({ trap: { trigger: cast, outcome: { kind: 'ride', share: 1 } } })).join('\n'), /card "splat" has a trap, and only a set card has one/);
});

test('the anonymous poster: the developer\'s checks again, with its own subject and its own reserved key', () => {
  assert.deepEqual(DEFAULT_ANONYMOUS, { name: 'Anonymous', tagline: '' });
  assert.equal(ANONYMOUS_STAFF_KEY, 'anonymous');
  assert.deepEqual(instanceProblems({ ...good, anonymous: { name: 'A. Nonymous', tagline: 'Nobody', avatar: 'anon' } }), []);
  const bad = (anonymous: unknown) => instanceProblems({ ...good, anonymous } as Instance).join('\n');
  assert.match(bad({ name: ' ' }), /the anonymous poster has no name/);
  assert.match(bad({ name: 'G'.repeat(41) }), /the anonymous poster name is 41 characters; a character's name is at most 40/);
  assert.match(bad({ name: ' Padded ' }), /the anonymous poster name has a space/);
  assert.match(bad({ name: 'Anon', tagline: 'x'.repeat(41) }), /the anonymous poster tagline is 41 characters/);
  assert.match(bad({ name: 'Anon', avatar: ' ' }), /the anonymous poster avatar is blank/);
  assert.match(said(withBoss({ key: 'anonymous' })), /persona key "anonymous" is reserved for the anonymous poster/);
  assert.match(said(withBot({ key: 'anonymous' })), /persona key "anonymous" is reserved for the anonymous poster/);
});

test('a reaction key of an instance may not start with x-, which a card keeps for one post', () => {
  const kind = (key: string, emoji: string) => ({ key, emoji, label: key, quadrant: 'calmPositive' as const });
  const base = good.reactions;
  assert.match(instanceProblems({ ...good, reactions: [...base, kind('x-1f480', '💀')] }).join('\n'), /reaction key "x-1f480" starts with x-, which is kept for reactions a card adds to one post/);
  assert.deepEqual(instanceProblems({ ...good, reactions: [...base, kind('xylophone', '🎼')] }), []);
});

test('a veil or a reaction is a cast card on a post, a veil ends, and the two never meet', () => {
  const week = { unit: 'day', count: 3 };
  const reaction = { reaction: true as const };
  const bad = (more: Record<string, unknown>) => instanceProblems(withCards({ lasts: week, ...more })).join('\n');
  assert.deepEqual(instanceProblems(withCards({ veil: 'author', lasts: week })), []);
  assert.deepEqual(instanceProblems(withCards({ veil: 'totals', lasts: week })), []);
  assert.deepEqual(instanceProblems(withCards({ ...reaction })), [], 'a reaction card need not end');
  assert.match(bad({ veil: 'author', play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" has a veil, and only a cast card does/);
  assert.match(bad({ reaction: true, play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" has a reaction, and only a cast card does/);
  assert.match(bad({ veil: 'author', reaches: ['post', 'thread'], rarity: 'rare' }), /card "splat" has a veil, and a card with a veil reaches a post alone/);
  assert.match(bad({ reaction: true, reaches: ['character'], rarity: 'rare' }), /card "splat" has a reaction, and a card with a reaction reaches a post alone/);
  assert.match(instanceProblems(withCards({ veil: 'author' })).join('\n'), /card "splat" has a veil with no time up \(lasts\); a veil ends at its time/);
  assert.match(bad({ veil: 'everyone' }), /card "splat" has a veil of "everyone"; a veil is author or totals/);
  assert.match(bad({ veil: 'author', reaction: true }), /card "splat" has both a veil and a reaction; a card has one of the two/);
  assert.match(bad({ reaction: true, writes: { tokens: () => 1, frame: () => ({ prompt: '', stop: [] }) } }), /card "splat" has a reaction and writes; a card with a reaction does not write/);
  assert.match(bad({ reaction: true, seeded: true }), /card "splat" has a reaction and is seeded; a card with a reaction is not/);
  assert.match(bad({ reaction: 'yes' }), /card "splat" has a reaction of "yes"; a reaction is true or left out/);
});

test('a lockout outcome has whole hours from 1 to 168 and nothing else', () => {
  const cast = { on: 'cast' };
  const match = { flavors: ['sweet'], upTo: 'uncommon' };
  const set = (outcome: unknown) => instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match, outcome } })).join('\n');
  assert.equal(set({ kind: 'lockout', hours: 24 }), '');
  assert.equal(set({ kind: 'lockout', hours: 1 }), '');
  assert.equal(set({ kind: 'lockout', hours: 168 }), '');
  for (const hours of [0, 169, 1.5, -1, NaN, Infinity]) assert.equal(set({ kind: 'lockout', hours }), `card "splat" locks out for ${hours} hours; a lockout is a whole number of hours from 1 to 168`);
  assert.equal(set({ kind: 'lockout', hours: '24' }), 'card "splat" locks out for "24" hours; a lockout is a whole number of hours from 1 to 168');
  assert.equal(set({ kind: 'lockout', hours: null }), 'card "splat" locks out for null hours; a lockout is a whole number of hours from 1 to 168');
  assert.equal(set({ kind: 'lockout' }), 'card "splat" has a lockout outcome with no hours; a lockout is a whole number of hours from 1 to 168');
  assert.match(set({ kind: 'lockout', hours: 24, share: 1 }), /card "splat" has a lockout outcome with share; a lockout outcome has hours alone/);
  assert.match(set({ kind: 'lockout', hours: 24, every: true }), /card "splat" has a lockout outcome with every; a lockout outcome has hours alone/);
  assert.match(set({ kind: 'lock', hours: 24 }), /card "splat" has an outcome of kind "lock"; an outcome is ride, refund or lockout/);
});

test('a refund outcome has a kind alone, and refunds is a use card on a post alone with a time up', () => {
  const cast = { on: 'cast' };
  const match = { flavors: ['sweet'], upTo: 'uncommon' };
  const set = (outcome: unknown) => instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match, outcome } })).join('\n');
  assert.equal(set({ kind: 'refund' }), '');
  assert.match(set({ kind: 'refund', share: 1 }), /card "splat" has a refund outcome with share; a refund outcome has a kind alone/);
  assert.equal(set({ kind: 'refund', every: true }), 'card "splat" has a refund outcome with every; a refund outcome has a kind alone');
  assert.equal(set({ kind: 'refund', every: 'x' }), 'card "splat" has a refund outcome with every; a refund outcome has a kind alone');
  assert.match(set({ kind: 'gift' }), /card "splat" has an outcome of kind "gift"; an outcome is ride, refund or lockout/);
  const lasts = { unit: 'day', count: 7 };
  const refunds = { flavors: ['salty'], count: 3 };
  const use = (r: unknown, more: Record<string, unknown> = {}) => instanceProblems(withCards({ play: 'use', reaches: ['post'], lasts, gimmick: { kind: 'ward', upTo: 'common' }, refunds: r, ...more })).join('\n');
  assert.equal(use(refunds), '');
  assert.match(use('x'), /card "splat" has refunds that are not an object/);
  assert.match(use(null), /card "splat" has refunds that are not an object/);
  assert.match(instanceProblems(withCards({ play: 'cast', reaches: ['post'], lasts, refunds })).join('\n'), /card "splat" has refunds, and only a use card does/);
  assert.match(use(refunds, { reaches: ['post', 'thread'], rarity: 'rare' }), /card "splat" has refunds, and a card with refunds reaches a post alone/);
  assert.match(use(refunds, { lasts: undefined }), /card "splat" has refunds with no time up \(lasts\)/);
  assert.match(use({ flavors: [], count: 3 }), /card "splat" has refunds whose flavors are \[\]; flavors are one or more of sweet, salty and pepperoni/);
  assert.match(use({ flavors: ['salty', 'salty'], count: 3 }), /card "splat" has refunds whose flavors are \["salty","salty"\]; flavors are one or more of sweet, salty and pepperoni/);
  assert.match(use({ flavors: ['bitter'], count: 3 }), /card "splat" has refunds whose flavors are \["bitter"\]; flavors are one or more of sweet, salty and pepperoni/);
  assert.match(use({ count: 3 }), /card "splat" has refunds whose flavors are undefined; flavors are one or more of sweet, salty and pepperoni/);
  for (const count of [0, 11, 1.5, '3']) assert.match(use({ flavors: ['salty'], count }), new RegExp(`card "splat" has refunds whose count is ${JSON.stringify(count).replace(/"/g, '\\"')}; count is a whole number from 1 to 10`));
});

test('a skim is a cast card that reaches a post alone, lasts, and does not write', () => {
  const lasts = { unit: 'week', count: 1 };
  const skim = { share: 0.1 };
  const bad = (more: Record<string, unknown>) => instanceProblems(withCards({ skim, lasts, ...more })).join('\n');
  assert.deepEqual(instanceProblems(withCards({ skim, lasts })), []);
  assert.deepEqual(instanceProblems(withCards({ skim: { share: 1 }, lasts, reaches: ['post'] })), []);
  assert.match(bad({ skim: { share: 0 } }), /card "splat" has a skim of 0; share is above 0 and at most 1/);
  assert.match(bad({ skim: { share: 1.2 } }), /card "splat" has a skim of 1.2; share is above 0 and at most 1/);
  assert.match(bad({ skim: {} }), /card "splat" has a skim with no share/);
  assert.match(bad({ skim: 0.1 }), /card "splat" has a skim that is not an object/);
  assert.match(bad({ play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" has a skim, and only a cast card does/);
  assert.match(instanceProblems(withCards({ skim })).join('\n'), /card "splat" has a skim with no time up \(lasts\)/);
  assert.match(bad({ reaches: ['thread'], rarity: 'rare' }), /card "splat" has a skim, and a card with a skim reaches a post alone/);
  assert.match(bad({ reaches: ['post', 'thread'], rarity: 'rare' }), /card "splat" has a skim, and a card with a skim reaches a post alone/);
  assert.match(bad({ writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 1, frame: () => ({ prompt: '', stop: [] }) } }), /card "splat" has a skim and writes; a card with a skim does not write/);
});

test('scoresAs is true or left out, on a cast card that reaches a character alone', () => {
  const lasts = { unit: 'day', count: 2 };
  const on = (more: Record<string, unknown>) => instanceProblems(withCards({ scoresAs: true, lasts, reaches: ['character'], rarity: 'rare', ...more })).join('\n');
  assert.equal(on({}), '');
  assert.match(instanceProblems(withCards({ scoresAs: true })).join('\n'), /card "splat" scores as a class, and a card that does reaches a character alone/);
  assert.match(on({ reaches: ['character', 'thread'] }), /card "splat" scores as a class, and a card that does reaches a character alone/);
  assert.match(on({ scoresAs: false }), /card "splat" has scoresAs false; scoresAs is true or left out/);
  assert.match(on({ scoresAs: 1 }), /card "splat" has scoresAs 1; scoresAs is true or left out/);
  assert.match(on({ play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" scores as a class, and only a cast card does/);
});

test('a set card springs on a cast or a visit', () => {
  const catches = () => 'splat';
  assert.deepEqual(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'cast' } }, catches })), []);
  assert.deepEqual(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'visit' } } })), []);
  for (const on of ['sneeze', 'quote', 'reply', 'reaction']) {
    assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on } } })).join('\n'), new RegExp(`card "splat" springs on "${on}"; a set card springs on cast or visit`), on);
  }
  assert.match(instanceProblems(withCards({ play: 'set', trap: {} })).join('\n'), /card "splat" springs on nothing; a set card springs on cast or visit/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: {} } })).join('\n'), /card "splat" springs on nothing; a set card springs on cast or visit/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 5 } } })).join('\n'), /card "splat" springs on 5; a set card springs on cast or visit/);
  assert.match(instanceProblems(withCards({ trap: { trigger: { on: 'quote' } } })).join('\n'), /card "splat" has a trap, and only a set card has one/);
});

test('a cast trap names its card or matches cards, never both; a visit trap does neither', () => {
  const cast = { on: 'cast' };
  const catches = () => 'splat';
  assert.deepEqual(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { flavors: ['salty'], upTo: 'common' } } })), []);
  assert.deepEqual(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { upTo: 'common' } } })), []);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'visit' } , match: { upTo: 'common' } } })).join('\n'), /card "splat" has a match, and only a set card that springs on a cast does/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { upTo: 'common' } }, catches })).join('\n'), /card "splat" names a card \(catches\) and has a match; a set card has one of the two/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: {} } })).join('\n'), /card "splat" has a match that names no flavor and no rarity/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { flavors: [] } } })).join('\n'), /card "splat" has a match of the flavors \[\]; a flavor is/);
  for (const bad of ['salty', 5, null]) assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: bad } })).join('\n'), /card "splat" has a match that is not an object/, String(bad));
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { upTo: 'mythic' } } })).join('\n'), /card "splat" has a match up to "mythic"/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: cast, match: { flavors: ['bitter'] } } })).join('\n'), /card "splat" has a match of the flavors \["bitter"\]/);
});

test('a cast set card has a catch, and nothing else has one; a phrase is a cast card\'s alone', () => {
  const catches = () => 'splat';
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'cast' } } })).join('\n'), /card "splat" springs on a cast and names no card to catch \(catches\) or match \(match\)/);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'visit' } }, catches })).join('\n'), /card "splat" has a catch, and only a set card that springs on a cast does/);
  assert.match(instanceProblems(withCards({ play: 'set', catches })).join('\n'), /card "splat" has a catch, and only a set card that springs on a cast does/);
  assert.match(instanceProblems(withCards({ catches })).join('\n'), /card "splat" has a catch, and only a set card that springs on a cast does/);
  assert.match(instanceProblems(withCards({ catches: 'splat', play: 'set', trap: { trigger: { on: 'cast' } } })).join('\n'), /card "splat" has a catch that is not a function/);
  const setPhrase = () => 'a phrase';
  assert.deepEqual(instanceProblems(withCards({ setPhrase })), []);
  assert.match(instanceProblems(withCards({ play: 'set', trap: { trigger: { on: 'visit' } }, setPhrase })).join('\n'), /card "splat" has a set phrase, and only a cast card has one/);
  assert.match(instanceProblems(withCards({ play: 'use', setPhrase })).join('\n'), /card "splat" has a set phrase, and only a cast card has one/);
  assert.match(instanceProblems(withCards({ setPhrase: 'a phrase' })).join('\n'), /card "splat" has a set phrase that is not a function/);
});

test('setAs is a function, on a card that can be set face down as a Move, and answers what the card accepts', () => {
  const setAs = (c: unknown) => c;
  const said = (...cards: Record<string, unknown>[]) => instanceProblems(withCards(...cards)).join('\n');
  assert.deepEqual(instanceProblems(withCards({ setAs })), []);
  assert.match(said({ setAs: 'free' }), /card "splat" has a setAs that is not a function/);
  for (const over of [{ play: 'use' }, { play: 'set', trap: { trigger: { on: 'visit' } } }, { needsMessage: 'say why' }]) {
    assert.match(said({ ...over, setAs }), /card "splat" has a setAs, and only a Move that can be set face down does/, JSON.stringify(over));
  }
  const validateConfig = (c: unknown) => ((c as { size?: number }).size! > 3 ? { ok: false as const, why: 'a size up to 3' } : { ok: true as const, value: c });
  assert.match(said({ validateConfig, setAs: () => ({ size: 9 }) }), /card "splat" has a setAs whose answer for its default configuration it refuses: a size up to 3/);
  assert.match(said({ validateConfig, setAs: () => { throw new Error('no size'); } }), /card "splat" has a setAs that fails on its default configuration: no size/);
  /* A card with no default is not asked: there is nothing to try setAs on. */
  assert.deepEqual(instanceProblems(withCards({ validateConfig: () => ({ ok: false as const, why: 'choose a size' }), setAs: () => { throw new Error('asked'); } })), []);
});

test('no card is a Keep, until Keep is designed', () => {
  assert.match(instanceProblems(withCards({ play: 'keep' })).join('\n'), /card "splat" is kept, and Keep is not built until it is designed/);
});

test('every Set lasts the same span, setLasts', () => {
  const { setLasts: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "setLasts" is missing/);
  for (const bad of [{ unit: 'minute', count: 5 }, { unit: 'day', count: 0 }, 7]) {
    assert.match(settingsProblems({ ...settings, setLasts: bad as never }).join('\n'), /setting "setLasts"/, JSON.stringify(bad));
  }
});

test('a card that writes reaches a post alone', () => {
  const writes = { tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) };
  const lasts = { unit: 'day', count: 1 };
  assert.deepEqual(instanceProblems(withCards({ rarity: 'rare', writes })), []);
  assert.deepEqual(instanceProblems(withCards({ rarity: 'rare', writes, reaches: ['post'] })), []);
  assert.match(instanceProblems(withCards({ rarity: 'rare', writes, reaches: ['character'], lasts })).join('\n'), /card "splat" writes, and a card that writes reaches a post alone/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', writes, reaches: ['post', 'thread'], lasts })).join('\n'), /card "splat" writes, and a card that writes reaches a post alone/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', writes: 'yes' })).join('\n'), /card "splat" has writes that are not a tokens function and a frame function/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', writes, play: 'set', trap: { trigger: { on: 'visit' } } })).join('\n'), /card "splat" writes, and only a cast card does: it is cast face up, never set face down/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', writes, play: 'use', lasts })).join('\n'), /card "splat" writes, and only a cast card does: it is cast face up, never set face down/);
});

// Reach (docs/plans/2026-11-01-card-reach-plan.md, Task 1): each refused, naming the card.
test('a card reaches no further than its rarity allows', () => {
  const lasts = { unit: 'day', count: 1 };
  assert.deepEqual(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'], lasts })), []);
  assert.deepEqual(instanceProblems(withCards({ rarity: 'legendary', reaches: ['post', 'board'], lasts })), []);
  assert.match(instanceProblems(withCards({ rarity: 'common', reaches: ['character'], lasts })).join('\n'), /card "splat" reaches a character, which takes a card of uncommon or rarer; it is common/);
  assert.match(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['post', 'thread'], lasts })).join('\n'), /card "splat" reaches a thread, which takes a card of rare or rarer; it is uncommon/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', reaches: ['board'], lasts })).join('\n'), /card "splat" reaches a board, which takes a card of legendary or rarer; it is rare/);
});

test('a card\'s reaches are a list of a post, a character, a thread or a board', () => {
  for (const bad of [[], ['room'], 'post', ['post', 'post']]) {
    assert.match(instanceProblems(withCards({ reaches: bad })).join('\n'), /card "splat" reaches .*; a card reaches a list of post, character, thread or board, each once/, JSON.stringify(bad));
  }
  assert.deepEqual(instanceProblems(withCards({ reaches: ['post'] })), []);
});

test('a card beyond a post ends at its time, and no later than its reach\'s bound', () => {
  assert.match(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'] })).join('\n'), /card "splat" reaches beyond a post with no time up \(lasts\); every effect beyond a post ends at its time/);
  assert.deepEqual(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'], lasts: { unit: 'week', count: 1 } })), []);
  assert.match(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'], lasts: { unit: 'day', count: 8 } })).join('\n'), /card "splat" lasts 8 days, longer than a character effect may \(reachLasts\.character, 7 days\)/);
  assert.match(instanceProblems(withCards({ rarity: 'legendary', reaches: ['thread', 'board'], lasts: { unit: 'week', count: 1 } })).join('\n'), /card "splat" lasts 1 week, longer than a thread effect may \(reachLasts\.thread, 1 day\)/);
});

test('a Cast on a post alone may have a time up, and a Set may not', () => {
  assert.deepEqual(instanceProblems(withCards({ reaches: ['post'], lasts: { unit: 'day', count: 1 } })), []);
});

test('a set card lands on a post alone', () => {
  assert.match(instanceProblems(withCards({ rarity: 'legendary', play: 'set', reaches: ['post', 'board'], lasts: { unit: 'day', count: 1 } })).join('\n'), /card "splat" is a set card, and a set card lands only on a post/);
});

test('each reach\'s least rarity and longest time are settings', () => {
  const { reachRarity: _r, reachLasts: _l, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "reachRarity" is missing/);
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "reachLasts" is missing/);
  for (const bad of [{ character: 'uncommon', thread: 'rare' }, { character: 'mythic', thread: 'rare', board: 'legendary' }, ['rare'], 'rare', { character: 'uncommon', thread: 'rare', board: 'legendary', room: 'rare' }]) {
    assert.match(settingsProblems({ ...settings, reachRarity: bad as never }).join('\n'), /setting "reachRarity" .*; it must be an object giving character, thread and board each a rarity/, JSON.stringify(bad));
  }
  for (const bad of [{ character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 } }, { character: { unit: 'minute', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, 7]) {
    assert.match(settingsProblems({ ...settings, reachLasts: bad as never }).join('\n'), /setting "reachLasts" .*; it must be an object giving character, thread and board each a span/, JSON.stringify(bad));
  }
});

test('talkingPointsHours is a whole number of hours from 1 to 168', () => {
  for (const good of [30, 168]) assert.deepEqual(settingsProblems({ ...settings, talkingPointsHours: good }), [], String(good));
  for (const bad of [0, 169, 1.5, '30', null, true]) assert.match(settingsProblems({ ...settings, talkingPointsHours: bad as never }).join('\n'), /setting "talkingPointsHours"/, String(bad));
});

test('meetingFloorDays is a whole number of days from 1 to the catch-up days, and the Boss\'s word outlasts it', () => {
  for (const good of [1, 3, 6]) assert.deepEqual(settingsProblems({ ...settings, meetingFloorDays: good, talkingPointsHours: good * 24 + 6 }), [], String(good));
  // A floor of 7 passes its own rule, but the word's week ceiling (168 hours) is under 7 * 24 + 6: the pair is always named.
  assert.match(settingsProblems({ ...settings, meetingFloorDays: 7, talkingPointsHours: 168 }).join('\n'), /setting "talkingPointsHours"/);
  for (const bad of [0, 8, 1.5, '3', null, true]) assert.match(settingsProblems({ ...settings, meetingFloorDays: bad as never }).join('\n'), /setting "meetingFloorDays"/, String(bad));
  const lapses = settingsProblems({ ...settings, meetingFloorDays: 3, talkingPointsHours: 30 }).join('\n');
  assert.match(lapses, /setting "talkingPointsHours" is 30; it must be at least 78 hours \(meetingFloorDays \* 24 \+ 6\)/);
  assert.deepEqual(settingsProblems({ ...settings, meetingFloorDays: 3, talkingPointsHours: 78 }), []);
});

test('jobGraceMinutes is keyed by job name, each a whole number of minutes from 1 to 1440', () => {
  const { jobGraceMinutes: _j, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "jobGraceMinutes" is missing/);
  const all = Object.fromEntries(JOBS.map((j) => [j.name, j.defaultGraceMinutes]));
  assert.deepEqual(settingsProblems({ ...settings, jobGraceMinutes: all }), []);
  assert.deepEqual(settingsProblems({ ...settings, jobGraceMinutes: { 'kayfabb-mail': 1440 } }), [], 'a key may be left to the default');
  assert.match(settingsProblems({ ...settings, jobGraceMinutes: { 'kayfabb-ghost': 10 } }).join('\n'), /setting "jobGraceMinutes" .*; it must be .*"kayfabb-ghost" is not a job/);
  for (const bad of [0, 1441, 1.5, -3, '10', null, NaN]) {
    assert.match(settingsProblems({ ...settings, jobGraceMinutes: { 'kayfabb-mail': bad as never } }).join('\n'), /setting "jobGraceMinutes" .*; it must be .*"kayfabb-mail" is not a whole number of minutes from 1 to 1440/, String(bad));
  }
  for (const bad of [7, 'kayfabb-mail', null, ['kayfabb-mail']]) {
    assert.match(settingsProblems({ ...settings, jobGraceMinutes: bad as never }).join('\n'), /setting "jobGraceMinutes" .*; it must be an object giving some of the jobs/, JSON.stringify(bad));
  }
});

test('only a card that reaches a thread pins', () => {
  const lasts = { unit: 'day', count: 1 };
  assert.deepEqual(instanceProblems(withCards({ rarity: 'rare', reaches: ['thread'], lasts, pins: true })), []);
  assert.match(instanceProblems(withCards({ pins: true })).join('\n'), /card "splat" pins true; only a card that reaches a thread pins/);
  assert.match(instanceProblems(withCards({ rarity: 'uncommon', reaches: ['character'], lasts, pins: true })).join('\n'), /card "splat" pins true; only a card that reaches a thread pins/);
  assert.match(instanceProblems(withCards({ rarity: 'rare', reaches: ['thread'], lasts, pins: 'yes' })).join('\n'), /card "splat" pins "yes"/);
});

// Packs and the machine's slots (docs/plans/2026-11-04-booster-packs-plan.md, Task 1).
const stocked = (over: Partial<Instance>): Instance => ({ ...good, cards: packCards, packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }, { weights: { uncommon: 3, rare: 1 } }] }], machine: [{ item: { card: 'a' }, availability: 'onSale', price: 100 }, { item: { pack: 'p' }, availability: 'onSale', price: 300 }], ...over });

test('an instance with packs and slots that agree has no problems', () => {
  assert.deepEqual(instanceProblems(stocked({})), []);
});

test('a pull weight is a positive whole number', () => {
  for (const w of [0, -1, 1.5, Number.NaN]) {
    assert.match(said(stocked({ packs: [{ key: 'p', pulls: [{ weights: { common: w } }] }], machine: [] })), /pack "p".*weight/, String(w));
  }
});

test('a pull naming a rarity with no eligible card is a problem, and a legendary over today\'s cards is one', () => {
  assert.match(said(stocked({ packs: [{ key: 'p', pulls: [{ weights: { legendary: 1 } }] }], machine: [] })), /pack "p".*legendary.*no (eligible )?card/);
  assert.match(said(stocked({ packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }], leaves: ['a'] }], machine: [] })), /pack "p".*common.*no (eligible )?card/);
});

test('a pack has pulls, and leaves only cards that exist', () => {
  assert.match(said(stocked({ packs: [{ key: 'p', pulls: [] }], machine: [] })), /pack "p" has no pulls/);
  assert.match(said(stocked({ packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }], leaves: ['ghost'] }], machine: [] })), /pack "p" leaves out "ghost".*no such card/);
});

test('a pack\'s name, where it has one, is text of 1 to 60 characters that is not blank, whatever else is wrong with the pack', () => {
  const pulls = [{ weights: { common: 1 } }];
  assert.deepEqual(instanceProblems(stocked({ packs: [{ key: 'p', name: 'Bag', pulls }, { key: 'q', pulls }] })), []);
  for (const name of ['', '  ', 'n'.repeat(61), 7, null]) {
    assert.match(said(stocked({ packs: [{ key: 'p', name, pulls } as never], machine: [] })), /pack "p" has a name/, JSON.stringify(name));
  }
  assert.match(said(stocked({ packs: [{ key: 'p', name: '', pulls, contents: ['a'] } as never], machine: [] })), /pack "p" has a name/, 'a pack that is both');
  assert.match(said(stocked({ packs: [{ key: 'p', name: '' } as never], machine: [] })), /pack "p" has a name/, 'a pack that is neither');
});

test('a pack key is used once', () => {
  const p = { key: 'p', pulls: [{ weights: { common: 1 } }] };
  assert.match(said(stocked({ packs: [p, p], machine: [] })), /pack key "p" is used twice/);
});

test('a slot names a card or a pack the instance has, once', () => {
  assert.match(said(stocked({ machine: [{ item: { card: 'ghost' }, availability: 'onSale', price: 100 }] })), /slot.*card "ghost".*no such card/);
  assert.match(said(stocked({ machine: [{ item: { pack: 'ghost' }, availability: 'onSale', price: 100 }] })), /slot.*pack "ghost".*no such pack/);
  const twice = [{ item: { card: 'a' }, availability: 'onSale' as const, price: 100 }, { item: { card: 'a' }, availability: 'hidden' as const, price: 50 }];
  assert.match(said(stocked({ machine: twice })), /two slots.*card "a"/);
});

test('a slot\'s price is a positive whole number at most INT4_MAX', () => {
  for (const price of [0, -5, 2.5, 2 ** 31, Number.NaN]) {
    assert.match(said(stocked({ machine: [{ item: { card: 'a' }, availability: 'onSale', price }] })), /slot.*price/, String(price));
  }
  assert.deepEqual(instanceProblems(stocked({ machine: [{ item: { card: 'a' }, availability: 'onSale', price: 2 ** 31 - 1 }] })), []);
  assert.match(said(stocked({ machine: [{ item: { card: 'a' }, availability: 'sometimes' as never, price: 1 }] })), /slot.*availability/);
});

/* ------------------------------------------------------------------------------------- Pronouns ---- */

test('the pronouns setting is held by pronounProblems', () => {
  assert.deepEqual(settingsProblems(settings), []);
  assert.match(settingsProblems({ ...settings, pronouns: { ...PRONOUN_PRESETS.it, subject: 'it ' } }).join('\n'), /setting "pronouns".*subject holds a space/);
  assert.match(settingsProblems({ ...settings, pronouns: 'it' as never }).join('\n'), /setting "pronouns"/);
  assert.match(settingsProblems({ ...settings, pronouns: undefined } as never).join('\n'), /setting "pronouns" is missing/);
});

test('a persona or the developer with a bad pronoun set is named; a good or missing one is not', () => {
  assert.deepEqual(instanceProblems(withBot({ pronouns: PRONOUN_PRESETS.she })), []);
  assert.match(said(withBot({ pronouns: { ...PRONOUN_PRESETS.she, reflexive: 'x3' } })), /persona "bot-a".*reflexive holds a character that is not a letter/);
  assert.match(said(withBoss({ pronouns: { subject: 'a' } as never })), /persona "boss-a".*no object/);
  assert.match(said({ ...good, developer: { name: 'Gabe', tagline: '', pronouns: { ...PRONOUN_PRESETS.he, plural: 'yes' as never } } }), /developer.*plural is not true or false/);
  assert.deepEqual(instanceProblems({ ...good, developer: { name: 'Gabe', tagline: '', pronouns: PRONOUN_PRESETS.he } }), []);
});

test('a stock line may use a staff token\'s pronoun forms and no other token\'s', () => {
  const line = (key: 'visitFiled' | 'moveMet' | 'reportDismissed', text: string) => withSystem({ stockLines: { ...system.stockLines, [key]: [text] } });
  assert.deepEqual(instanceProblems(line('visitFiled', '{mod} forgot how {mod.they} felt; {mod.They} {mod.is} sorry, {mod.Their} {mod.themself} watch{mod.s}.')), []);
  assert.match(said(line('reportDismissed', 'Sorry, {reporter.they}.')), /stock line "reportDismissed".*\{reporter\.they\}/);
  assert.match(said(line('visitFiled', '{mod.thei} left.')), /stock line "visitFiled".*\{mod\.thei\}.*one of: they, They, them/);
  assert.match(said(line('moveMet', '{boss.they} won.')), /stock line "moveMet".*\{boss\.they\}/);
  assert.match(said(line('visitFiled', '{rule.they}')), /\{rule\.they\}/);
  assert.deepEqual(instanceProblems(line('visitFiled', '{mod} filed it.')), []);
  assert.match(said(line('visitFiled', '{mod.} left.')), /stock line "visitFiled".*\{mod\.\}/);
  assert.match(said(line('visitFiled', '{mod.they.x} left.')), /stock line "visitFiled".*\{mod\.they\.x\}/);
});

test('a scrubWords entry that is empty or not lower case is a problem', () => {
  const withWords = (scrubWords: string[]) => ({ ...good, system: { ...system, scrubWords } }) as Instance;
  assert.deepEqual(instanceProblems(withWords(['badword', 'two words'])), []);
  assert.match(instanceProblems(withWords(['badword', ''])).join('\n'), /scrubWords entry is empty/);
  assert.match(instanceProblems(withWords(['  '])).join('\n'), /scrubWords entry is empty/);
  assert.match(instanceProblems(withWords(['BadWord'])).join('\n'), /scrubWords entry "BadWord" is not lower case/);
  assert.match(instanceProblems({ ...good, system: { ...system, scrubWords: undefined } } as unknown as Instance).join('\n'), /no system\.scrubWords list/);
});

/* ------------------------------------------------------------------------ arcs: beats, conditions, held-back kinds ---- */

const split = {
  key: 'split',
  unlock: [{ kind: 'phase', phase: 'reign' }],
  due: { phase: 'reign', daysIntoPhase: 7 },
  brief: 'Make two boards.',
  bundle: {
    name: 'The Split',
    parts: [
      { role: 'minus', kind: 'createBoard', params: { name: 'World -1', premise: 'Everything else.', description: 'Not fangames.' } },
      { role: 'fangames', kind: 'createBoard', params: {}, slots: { name: { default: 'Palace', hint: 'a board name' } } },
    ],
  },
} as const;
const picking = { key: 'picking-apart', unlock: [{ kind: 'beatLanded', beat: 'split' }], brief: 'Move threads.' } as const;
const everything = {
  key: 'everything',
  unlock: [{ kind: 'phase', daysBeforeEnd: 7 }, { kind: 'beatLanded', beat: 'split' }],
  due: { daysBeforeEnd: 2 },
  brief: 'Merge it all.',
  bundle: { name: 'Everything', parts: [{ role: 'final', kind: 'mergeBoard', params: { board: { role: 'fangames', beat: 'split' }, into: { role: 'minus', beat: 'split' } } }] },
} as const;
const lap = {
  key: 'victory-lap',
  unlock: [{ kind: 'boardActivity', board: { role: 'fangames', beat: 'split' }, days: 7, above: { role: 'minus', beat: 'split' } }],
  brief: 'Tidy.',
} as const;
const arcFields = {
  arc: [split, picking, everything],
  miniArcs: [lap],
  holdsBack: [{ kind: 'createBoard', until: 'split' }, { kind: 'moveThread', until: 'picking-apart' }],
} as unknown as Partial<Persona>;
const arcOf = (change: Record<string, unknown>) => said(withBoss({ ...arcFields, ...change } as Partial<Persona>));
const arcWith = (arc: unknown[], extra: Record<string, unknown> = {}) => arcOf({ arc, ...extra });

test('a persona with an arc, a mini-arc and held-back kinds passes; one with none runs as every persona does', () => {
  assert.deepEqual(instanceProblems(withBoss(arcFields)), []);
  assert.deepEqual(instanceProblems(withBoss({})), []);
});

test('two beats with one key are a problem, across the arc and the mini-arcs', () => {
  assert.match(arcWith([split, { ...picking, key: 'split' }]), /persona "boss-a".*beat "split" is used twice.*\(isUnique\)/);
  assert.match(arcOf({ miniArcs: [{ ...lap, key: 'split' }] }), /persona "boss-a".*beat "split" is used twice.*\(isUnique\)/);
});

test('a beat key is a lowercase key, and a beat needs a brief and an unlock', () => {
  assert.match(arcWith([{ ...split, key: 'The Split' }]), /persona "boss-a".*beat "The Split".*\(isKey\)/);
  assert.match(arcWith([{ ...split, brief: ' ' }]), /persona "boss-a".*beat "split".*brief.*\(required\)/);
  assert.match(arcWith([{ ...split, unlock: [] }]), /persona "boss-a".*beat "split".*unlock.*\(atLeast\(1\)\)/);
});

test('a beat whose condition key is unknown is a problem naming the key and the list', () => {
  assert.match(arcWith([{ ...split, unlock: [{ kind: 'fullMoon' }] }]), /persona "boss-a".*beat "split".*unlock 1.*"fullMoon".*\(oneOf\(phase, beatLanded, boardActivity, moveReversed, demandResolved\)\)/);
  assert.match(arcWith([{ ...split, unlock: [{ kind: 'demandResolved', outcome: 'late' }] }]), /persona "boss-a".*beat "split".*unlock 1.*\(oneOf\(met, failed\)\)/);
});

test('a beatLanded that names no beat of the persona, itself or a later beat is a problem', () => {
  assert.match(arcWith([split, { ...picking, unlock: [{ kind: 'beatLanded', beat: 'ghost' }] }]), /persona "boss-a".*beat "picking-apart".*"ghost".*\(beatOfPersona\)/);
  assert.match(arcWith([split, { ...picking, unlock: [{ kind: 'beatLanded', beat: 'picking-apart' }] }]), /persona "boss-a".*beat "picking-apart".*\(earlierBeat\)/);
  assert.match(arcWith([{ ...split, unlock: [{ kind: 'beatLanded', beat: 'picking-apart' }] }, picking]), /persona "boss-a".*beat "split".*"picking-apart".*\(earlierBeat\)/);
});

test('a bundle template part whose kind is not in the catalog is a problem', () => {
  const bundle = { ...split.bundle, parts: [{ ...split.bundle.parts[0], kind: 'burnBoard' }, split.bundle.parts[1]] };
  assert.match(arcWith([{ ...split, bundle }]), /persona "boss-a".*beat "split".*part "minus".*"burnBoard".*\(oneOf\(renameBoard, .*createBoard.*\)\)/);
});

test('a role used and never made is a problem: in its bundle, or from another beat', () => {
  const lost = { ...split, bundle: { ...split.bundle, parts: [{ ...split.bundle.parts[0], params: { ...split.bundle.parts[0].params, board: { role: 'nowhere' } } }, split.bundle.parts[1]] } };
  assert.match(arcWith([lost]), /persona "boss-a".*beat "split".*part "minus".*role "nowhere".*\(roleMade\)/);
  // A part names the parts before it only: the role is made by a later part.
  const later = { ...split, bundle: { ...split.bundle, parts: [{ role: 'a', kind: 'mergeBoard', params: { board: { role: 'b' }, into: { role: 'b' } } }, { role: 'b', kind: 'createBoard', params: {} }] } };
  assert.match(arcWith([later]), /persona "boss-a".*beat "split".*part "a".*role "b".*\(roleMade\)/);
  // {role, beat}: the beat must be an earlier one of the persona's with a bundle that has the role.
  const wrongRole = { ...everything, bundle: { ...everything.bundle, parts: [{ role: 'final', kind: 'mergeBoard', params: { board: { role: 'fangames', beat: 'split' }, into: { role: 'void', beat: 'split' } } }] } };
  assert.match(arcWith([split, picking, wrongRole]), /persona "boss-a".*beat "everything".*role "void".*beat "split".*\(roleMade\)/);
  assert.match(arcWith([split, { ...picking, unlock: [{ kind: 'boardActivity', board: { role: 'fangames', beat: 'picking-apart' }, days: 7, above: 1 }] }]), /persona "boss-a".*beat "picking-apart".*role "fangames".*beat "picking-apart".*\(roleMade\)/);
  assert.match(arcOf({ miniArcs: [{ ...lap, unlock: [{ kind: 'boardActivity', board: { role: 'fangames', beat: 'ghost' }, days: 7, above: 1 }] }] }), /persona "boss-a".*beat "victory-lap".*beat "ghost".*\(beatOfPersona\)/);
});

test('a role made twice in one bundle is a problem', () => {
  const twice = { ...split, bundle: { ...split.bundle, parts: [split.bundle.parts[0], { ...split.bundle.parts[1], role: 'minus' }] } };
  assert.match(arcWith([twice]), /persona "boss-a".*beat "split".*role "minus" is used twice.*\(isUnique\)/);
});

test('a slot that is also a fixed param is a problem', () => {
  const both = { ...split, bundle: { ...split.bundle, parts: [split.bundle.parts[0], { ...split.bundle.parts[1], params: { name: 'Fixed' } }] } };
  assert.match(arcWith([both]), /persona "boss-a".*beat "split".*part "fangames".*slot "name".*\(notFixed\)/);
});

test('holdsBack naming an unknown kind or an unknown beat is a problem', () => {
  assert.match(arcOf({ holdsBack: [{ kind: 'burnBoard', until: 'split' }] }), /persona "boss-a".*holdsBack.*"burnBoard".*\(oneOf\(renameBoard, .*createBoard.*\)\)/);
  assert.match(arcOf({ holdsBack: [{ kind: 'createBoard', until: 'ghost' }] }), /persona "boss-a".*holdsBack.*"createBoard".*"ghost".*\(beatOfPersona\)/);
  assert.match(arcOf({ holdsBack: [{ kind: 'createBoard', until: 'split' }, { kind: 'createBoard', until: 'picking-apart' }] }), /persona "boss-a".*holdsBack.*"createBoard".*twice.*\(isUnique\)/);
});

test('a due point on a mini-arc is a problem, and so is repeatable on an arc beat', () => {
  assert.match(arcOf({ miniArcs: [{ ...lap, due: { daysBeforeEnd: 2 } }] }), /persona "boss-a".*beat "victory-lap".*mini-arc.*due.*\(noDueOnMiniArc\)/);
  assert.match(arcWith([{ ...split, repeatable: true }]), /persona "boss-a".*beat "split".*repeatable.*\(miniArcOnly\)/);
  assert.deepEqual(instanceProblems(withBoss({ ...arcFields, miniArcs: [{ ...lap, repeatable: true }] } as Partial<Persona>)), []);
});

test('a due point is held to its shape', () => {
  assert.match(arcWith([{ ...split, due: {} }]), /persona "boss-a".*beat "split".*due.*\(atLeastOneOf\(phase, daysIntoPhase, daysBeforeEnd\)\)/);
  assert.match(arcWith([{ ...split, due: { daysIntoPhase: 3 } }]), /persona "boss-a".*beat "split".*due.*\(requires\(phase\)\)/);
});

test('an authored bundle over bundleAuthoredMostParts is a problem, and a persona has a bounded number of beats', () => {
  const part = (i: number) => ({ role: `p${i}`, kind: 'createBoard', params: {} });
  const nine = { ...split, bundle: { name: 'Nine', parts: Array.from({ length: 9 }, (_, i) => part(i)) } };
  assert.match(arcWith([nine]), /persona "boss-a".*beat "split".*9 parts.*\(atMost\(8\)\)/);
  const eight = { ...split, bundle: { name: 'Eight', parts: Array.from({ length: 8 }, (_, i) => part(i)) } };
  assert.deepEqual(instanceProblems(withBoss({ ...arcFields, arc: [eight], miniArcs: [], holdsBack: [] } as Partial<Persona>)), []);
  const many = Array.from({ length: 25 }, (_, i) => ({ ...picking, key: `b${i}`, unlock: [{ kind: 'phase', phase: 'reign' }] }));
  assert.match(arcWith(many, { miniArcs: [], holdsBack: [] }), /persona "boss-a".*25 beats.*\(atMost\(24\)\)/);
});

/* ------------------------------------------------------------------------ announcements, lead-ins and aftermath ---- */

const announce = { titleHint: 'a memo title', defaultTitle: 'A big change', defaultBody: 'Here is what I am doing.', defaultPitch: 'I split the forum.', push: 'Ask how everyone likes it.' };
const leadIn = { unlock: [{ kind: 'phase', phase: 'honeymoon', daysIntoPhase: 7 }], brief: 'The threads pile up.', mood: 'Overwhelmed by threads.' };
const restore = {
  key: 'restore',
  unlock: [{ kind: 'beatLanded', beat: 'split', of: 'predecessor' }, { kind: 'beatLanded', beat: 'everything', of: 'predecessor' }],
  brief: 'Put it back.',
  announce,
  leadIn,
  bundle: { name: 'Restoration', parts: [{ role: 'home', kind: 'createBoard', params: {} }, { role: 'back', kind: 'moveThread', params: { from: { role: 'minus', beat: 'split', of: 'predecessor' }, into: { role: 'home' } } }] },
} as const;
const unfinished = { key: 'unfinished', unlock: [{ kind: 'beatLanded', beat: 'split', of: 'predecessor' }, { kind: 'beatLanded', beat: 'everything', of: 'predecessor', not: true }], brief: 'Finish it.' } as const;
const announcedFields = { ...arcFields, arc: [{ ...split, announce, leadIn }, picking, everything], aftermath: [restore, unfinished] } as unknown as Partial<Persona>;
const announcedOf = (change: Record<string, unknown>) => said(withBoss({ ...announcedFields, ...change } as Partial<Persona>));
const afterWith = (...aftermath: unknown[]) => announcedOf({ aftermath });

test('a persona with announced beats, a lead-in and an aftermath passes', () => {
  assert.deepEqual(instanceProblems(withBoss(announcedFields)), []);
});

test('an announce block with a blank field, or one over its bound, names the predicate', () => {
  const arcWithAnnounce = (a: Record<string, unknown>) => announcedOf({ arc: [{ ...split, announce: { ...announce, ...a } }, picking, everything] });
  for (const field of ['titleHint', 'defaultTitle', 'defaultBody', 'defaultPitch', 'push']) {
    assert.match(arcWithAnnounce({ [field]: ' ' }), new RegExp(`persona "boss-a".*beat "split".*announce.*${field}.*\\(required\\)`), field);
  }
  assert.match(arcWithAnnounce({ defaultTitle: 'x'.repeat(121) }), /beat "split".*announce.*defaultTitle.*\(atMost\(120\)\)/);
  assert.match(arcWithAnnounce({ defaultBody: 'x'.repeat(ANNOUNCE_MOST + 1) }), new RegExp(`beat "split".*announce.*defaultBody.*\\(atMost\\(${ANNOUNCE_MOST}\\)\\)`));
  assert.match(arcWithAnnounce({ defaultPitch: 'x'.repeat(PITCH_MOST + 1) }), new RegExp(`beat "split".*announce.*defaultPitch.*\\(atMost\\(${PITCH_MOST}\\)\\)`));
  assert.match(arcWithAnnounce({ push: 'x'.repeat(PUSH_MOST + 1) }), new RegExp(`beat "split".*announce.*push.*\\(atMost\\(${PUSH_MOST}\\)\\)`));
  assert.deepEqual(instanceProblems(withBoss({ ...announcedFields, arc: [{ ...split, announce: { ...announce, defaultTitle: 'x'.repeat(120), defaultBody: 'x'.repeat(ANNOUNCE_MOST), defaultPitch: 'x'.repeat(PITCH_MOST), push: 'x'.repeat(PUSH_MOST) } }, picking, everything] } as Partial<Persona>)), []);
});

test('a lead-in needs a condition, a brief and a mood within their bounds, and conditions the catalog accepts', () => {
  const withLeadIn = (l: Record<string, unknown>) => announcedOf({ arc: [{ ...split, leadIn: { ...leadIn, ...l } }, picking, everything] });
  assert.match(withLeadIn({ unlock: [] }), /persona "boss-a".*beat "split".*leadIn.*\(nonEmpty\)/);
  assert.match(withLeadIn({ brief: ' ' }), /beat "split".*leadIn.*brief.*\(required\)/);
  assert.match(withLeadIn({ mood: ' ' }), /beat "split".*leadIn.*mood.*\(required\)/);
  assert.match(withLeadIn({ brief: 'x'.repeat(LEAD_IN_BRIEF_MOST + 1) }), new RegExp(`beat "split".*leadIn.*brief.*\\(atMost\\(${LEAD_IN_BRIEF_MOST}\\)\\)`));
  assert.match(withLeadIn({ mood: 'x'.repeat(MOOD_MOST + 1) }), new RegExp(`beat "split".*leadIn.*mood.*\\(atMost\\(${MOOD_MOST}\\)\\)`));
  assert.match(withLeadIn({ unlock: [{ kind: 'phase', daysIntoPhase: 7 }] }), /beat "split".*leadIn unlock 1.*\(atLeastOneOf\(phase, daysBeforeEnd\)\)/);
});

test('of: predecessor outside the aftermath is a problem, in a condition and in a bundle ref', () => {
  assert.match(arcWith([split, { ...picking, unlock: [{ kind: 'beatLanded', beat: 'split', of: 'predecessor' }] }]), /beat "picking-apart".*\(aftermathOnly\)/);
  assert.match(arcOf({ miniArcs: [{ ...lap, unlock: [{ kind: 'boardActivity', board: { role: 'fangames', beat: 'split', of: 'predecessor' }, days: 7, above: 1 }] }] }), /beat "victory-lap".*\(aftermathOnly\)/);
  const reach = { ...everything, bundle: { name: 'E', parts: [{ role: 'final', kind: 'mergeBoard', params: { board: { role: 'fangames', beat: 'split', of: 'predecessor' }, into: { role: 'minus', beat: 'split' } } }] } };
  assert.match(arcWith([split, picking, reach]), /beat "everything".*part "final".*\(aftermathOnly\)/);
  assert.match(announcedOf({ arc: [{ ...split, leadIn: { ...leadIn, unlock: [{ kind: 'beatLanded', beat: 'split', of: 'predecessor' }] } }, picking, everything] }), /beat "split".*leadIn unlock 1.*\(aftermathOnly\)/);
});

test('in the aftermath, a predecessor reference names a beat of the persona\'s own arc, and a role that beat\'s bundle makes', () => {
  assert.match(afterWith({ ...restore, unlock: [{ kind: 'beatLanded', beat: 'ghost', of: 'predecessor' }] }), /persona "boss-a".*beat "restore".*"ghost".*\(beatOfPersona\)/);
  assert.match(afterWith({ ...restore, unlock: [{ kind: 'boardActivity', board: { role: 'minus', beat: 'ghost', of: 'predecessor' }, days: 7, above: 1 }] }), /beat "restore".*"ghost".*\(beatOfPersona\)/);
  assert.match(afterWith({ ...restore, unlock: [{ kind: 'boardActivity', board: { role: 'void', beat: 'split', of: 'predecessor' }, days: 7, above: 1 }] }), /beat "restore".*role "void".*beat "split".*\(roleOfBeat\)/);
  const badRef = { ...restore, bundle: { name: 'R', parts: [{ role: 'back', kind: 'moveThread', params: { from: { role: 'void', beat: 'split', of: 'predecessor' }, into: { role: 'home' } } }] } };
  assert.match(afterWith(badRef), /beat "restore".*part "back".*role "void".*\(roleOfBeat\)/);
  const noBundle = { ...restore, unlock: [{ kind: 'boardActivity', board: { role: 'x', beat: 'picking-apart', of: 'predecessor' }, days: 7, above: 1 }] };
  assert.match(afterWith(noBundle), /beat "restore".*role "x".*beat "picking-apart".*\(roleOfBeat\)/);
});

test('an aftermath beat is never due or repeatable', () => {
  assert.match(afterWith({ ...restore, due: { daysBeforeEnd: 2 } }), /persona "boss-a".*beat "restore".*due.*\(noDueOnAftermath\)/);
  assert.match(afterWith({ ...restore, repeatable: true }), /beat "restore".*repeatable.*\(miniArcOnly\)/);
});

test('an aftermath beat is checked as a beat is: key, brief, unlock, bundle, announce and lead-in', () => {
  assert.match(afterWith({ ...restore, brief: ' ' }), /beat "restore".*brief.*\(required\)/);
  assert.match(afterWith({ ...restore, unlock: [] }), /beat "restore".*unlock.*\(atLeast\(1\)\)/);
  assert.match(afterWith({ ...restore, key: 'Restore It' }), /beat "Restore It".*\(isKey\)/);
  assert.match(afterWith(restore, { ...unfinished, key: 'restore' }), /beat "restore" is used twice.*\(isUnique\)/);
  assert.match(afterWith({ ...restore, bundle: { ...restore.bundle, parts: [{ role: 'home', kind: 'burnBoard', params: {} }] } }), /beat "restore".*part "home".*"burnBoard".*\(oneOf\(/);
  assert.match(afterWith({ ...restore, announce: { ...announce, push: ' ' } }), /beat "restore".*announce.*push.*\(required\)/);
  assert.match(afterWith({ ...restore, leadIn: { ...leadIn, unlock: [] } }), /beat "restore".*leadIn.*\(nonEmpty\)/);
  assert.match(announcedOf({ aftermath: 'no' }), /aftermath that is no list \(isArray\)/);
});

test('a beat or lead-in whose every condition is a negated beatLanded would hold from the first day', () => {
  const allNot = [{ kind: 'beatLanded', beat: 'split', not: true }];
  assert.match(arcWith([split, { ...picking, unlock: allNot }]), /beat "picking-apart".*unlock.*\(notAllNegated\)/);
  assert.match(announcedOf({ arc: [{ ...split, leadIn: { ...leadIn, unlock: [{ kind: 'beatLanded', beat: 'everything', not: true }] } }, picking, everything] }), /beat "split".*leadIn.*\(notAllNegated\)/);
  assert.match(afterWith({ ...unfinished, unlock: [{ kind: 'beatLanded', beat: 'everything', of: 'predecessor', not: true }] }), /beat "unfinished".*\(notAllNegated\)/);
  assert.deepEqual(instanceProblems(withBoss({ ...arcFields, arc: [split, { ...picking, unlock: [...allNot, { kind: 'phase', phase: 'reign' }] }, everything] } as Partial<Persona>)), []);
});

test('not with any value but true names isTrue', () => {
  assert.match(arcWith([split, { ...picking, unlock: [{ kind: 'beatLanded', beat: 'split', not: false }] }]), /beat "picking-apart".*unlock 1.*\(isTrue\)/);
  assert.match(afterWith({ ...unfinished, unlock: [{ kind: 'beatLanded', beat: 'split', of: 'predecessor', not: 1 }] }), /beat "unfinished".*\(isTrue\)/);
});

test('the beat bound counts aftermath beats with the rest', () => {
  const some = (n: number, key: string) => Array.from({ length: n }, (_, i) => ({ ...unfinished, key: `${key}${i}` }));
  assert.match(announcedOf({ arc: [], miniArcs: [], holdsBack: [], aftermath: some(25, 'a') }), /25 beats.*\(atMost\(24\)\)/);
  assert.match(announcedOf({ arc: [split, picking, everything], miniArcs: [lap], holdsBack: [], aftermath: some(21, 'a') }), /25 beats.*\(atMost\(24\)\)/);
  assert.deepEqual(instanceProblems(withBoss({ ...arcFields, arc: [split, picking, everything], miniArcs: [lap], holdsBack: [], aftermath: some(20, 'a') } as Partial<Persona>)), []);
});

test('a bundle ref with an of that is not predecessor is refused, and in the aftermath a plain reference stays in the aftermath', () => {
  const bogus = { ...restore, bundle: { name: 'R', parts: [{ role: 'back', kind: 'moveThread', params: { from: { role: 'minus', beat: 'split', of: 'bogus' }, into: { role: 'home' } } }] } };
  assert.match(afterWith(bogus), /beat "restore".*part "back".*\(oneOf\(predecessor\)\)/);
  // A plain beatLanded in the aftermath names an aftermath beat, never one of the arc.
  assert.match(afterWith({ ...unfinished, unlock: [{ kind: 'beatLanded', beat: 'split' }] }), /beat "unfinished".*"split".*\(beatOfPersona\)/);
  // ...and an earlier one: waiting on itself or a later aftermath beat is refused.
  assert.match(afterWith({ ...unfinished, unlock: [{ kind: 'beatLanded', beat: 'restore' }] }, restore), /beat "unfinished".*"restore".*\(earlierBeat\)/);
  assert.deepEqual(instanceProblems(withBoss({ ...announcedFields, aftermath: [restore, { ...unfinished, unlock: [{ kind: 'beatLanded', beat: 'restore' }] }] } as Partial<Persona>)), []);
  // A plain board ref in the aftermath names an aftermath beat's bundle, not the arc's.
  assert.match(afterWith({ ...unfinished, unlock: [{ kind: 'boardActivity', board: { role: 'minus', beat: 'split' }, days: 7, above: 1 }] }), /beat "unfinished".*"split".*\(beatOfPersona\)/);
  assert.deepEqual(instanceProblems(withBoss({ ...announcedFields, aftermath: [restore, { ...unfinished, unlock: [{ kind: 'boardActivity', board: { role: 'home', beat: 'restore' }, days: 7, above: 1 }] }] } as Partial<Persona>)), []);
  const later = { ...restore, bundle: { name: 'R', parts: [{ role: 'back', kind: 'moveThread', params: { from: { role: 'home', beat: 'unfinished' }, into: { role: 'home' } } }] } };
  assert.match(afterWith(later, { ...unfinished, bundle: { name: 'U', parts: [{ role: 'home', kind: 'createBoard', params: {} }] } }), /beat "restore".*part "back".*"unfinished".*\(earlierBeat\)/);
});

// Cosmetics: gear, trophies and Random Events (docs/plans/2026-11-04-cosmetics-plan.md, Task 1).
const cosmeticsSettings = (events: Partial<Settings['cosmetics']['events']>): Settings => ({ ...settings, cosmetics: { ...settings.cosmetics, events: { ...settings.cosmetics.events, ...events } } });
const trophied = (over: Partial<Instance['trophies']>): Instance => ({ ...good, trophies: { ...good.trophies, ...over } });

test('an instance with gear, trophies and event lines that agree has no problems', () => {
  assert.deepEqual(instanceProblems(good), []);
});

test('a gear key is used once, a trophy key is used once, and no gear is named as a card is', () => {
  const cap = good.gear[0]!;
  assert.match(said({ ...good, gear: [...good.gear, cap] }), /gear key "cap" is used twice/);
  assert.match(said(trophied({ kinds: [...good.trophies.kinds, { key: 'pet', name: 'Pet again' }] })), /trophy key "pet" is used twice/);
  assert.match(said({ ...good, gear: [...good.gear, { key: 'a', name: 'A', line: 'x', rarity: 'common' }] }), /gear key "a" is also a card's key/);
  assert.match(said({ ...good, gear: [...good.gear, { ...cap, key: '3d-glasses' }] }), /gear key "3d-glasses" is not lower-case words/);
  assert.match(said({ ...good, gear: [...good.gear, { ...cap, key: undefined as unknown as string }] }), /gear key "undefined" is not lower-case words/);
});

test('a gear\'s pair setting is true or left out', () => {
  const [cap, ...rest] = good.gear;
  const with_ = (pair: unknown) => ({ ...good, gear: [{ ...cap!, pair: pair as true }, ...rest] });
  assert.deepEqual(instanceProblems(with_(true)), []);
  assert.deepEqual(instanceProblems(with_(undefined)), []);
  assert.deepEqual(instanceProblems(with_(false)), ['gear "cap" has the pair setting false; it is true or left out']);
  assert.deepEqual(instanceProblems(with_('yes')), ['gear "cap" has the pair setting "yes"; it is true or left out']);
});

test('a trophy kind is held to what the database holds: a key of lower-case words that never begins "made-", a name of 1 to 60 characters, words of at most 200 (0206)', () => {
  const kinds = (k: Partial<Instance['trophies']['kinds'][number]> & { key: string }) => trophied({ kinds: [...good.trophies.kinds, { name: 'Ok', ...k }] });
  assert.match(said(kinds({ key: 'made-1' })), /trophy key "made-1" begins "made-", which is the admin page's/);
  assert.match(said(kinds({ key: 'Bad Key' })), /trophy key "Bad Key" is not lower-case words/);
  assert.match(said(kinds({ key: 'long', name: 'x'.repeat(61) })), /trophy "long" has a name of 61 characters; a name is 1 to 60/);
  assert.match(said(kinds({ key: 'wordy', line: 'x'.repeat(201) })), /trophy "wordy" has words of 201 characters; at most 200/);
  assert.deepEqual(instanceProblems(kinds({ key: 'fine-one', line: 'x'.repeat(200) })), []);
});

test('the season places, the Boss\'s list and the demand name kinds the catalog has', () => {
  assert.match(said(trophied({ seasonPlaces: ['first', 'ghost', 'third'] })), /season place 2 names the trophy "ghost", and the instance has no such kind/);
  assert.match(said(trophied({ boss: ['pet', 'ghost'] })), /the Boss's trophies name "ghost", and the instance has no such kind/);
  assert.match(said(trophied({ demandMet: 'ghost' })), /the trophy for a met demand names "ghost", and the instance has no such kind/);
});

test('the demand\'s trophy and the season places are never belts', () => {
  assert.match(said(trophied({ demandMet: 'belt' })), /the trophy for a met demand is the belt "belt"/);
  assert.match(said(trophied({ seasonPlaces: ['first', 'belt', 'third'] })), /season place 2 is the belt "belt"/);
});

test('an event outcome has a line, and a gear or card line says {item}', () => {
  const lines = good.events.lines;
  for (const outcome of ['line', 'gear', 'card'] as const) {
    const without = lines.filter((l) => l.outcome !== outcome);
    assert.match(said({ ...good, events: { lines: without } }), new RegExp(`outcome "${outcome}" has no event line`), outcome);
  }
  const noItem = lines.map((l) => (l.outcome === 'gear' ? { ...l, text: 'You found nothing.' } : l));
  assert.match(said({ ...good, events: { lines: noItem } }), /event line "found" is a gear line and does not say \{item\}/);
  const noCardItem = lines.map((l) => (l.outcome === 'card' ? { ...l, text: 'A card.' } : l));
  assert.match(said({ ...good, events: { lines: noCardItem } }), /event line "stuck" is a card line and does not say \{item\}/);
  assert.match(said({ ...good, events: { lines: [...lines, lines[0]!] } }), /event line key "plain" is used twice/);
  assert.match(said({ ...good, events: { lines: lines.map((l) => (l.key === 'plain' ? { ...l, text: ' ' } : l)) } }), /event line "plain" has no text/);
});

test('the event odds are never a promise the draw cannot keep: a rarity with no item at it is a problem', () => {
  assert.match(said({ ...good, settings: cosmeticsSettings({ gearRarity: { legendary: 1 } }) }), /events\.gearRarity names legendary, and the instance has no gear of that rarity that can be drawn/);
  assert.match(said({ ...good, settings: cosmeticsSettings({ cardRarity: { legendary: 1 } }) }), /events\.cardRarity names legendary, and the instance has no card of that rarity that can be drawn/);
  assert.match(said({ ...good, gear: good.gear.filter((g) => g.rarity !== 'rare') }), /events\.gearRarity names rare, and the instance has no gear of that rarity that can be drawn/);
  assert.match(said({ ...good, settings: cosmeticsSettings({ gearRarity: {} }) }), /setting "cosmetics"/);
});

// Event rarity (docs/plans/2026-11-26-event-rarity-plan.md, Task 1).
test('events.eventRarity is required, weighs one or more known rarities, and each weight is a positive whole number', () => {
  const bad = (events: unknown) => settingsProblems({ ...settings, cosmetics: { ...settings.cosmetics, events } } as unknown as Settings).join('\n');
  const { eventRarity: _gone, ...without } = settings.cosmetics.events;
  assert.match(bad(without), /"events\.eventRarity"/);
  assert.match(bad({ ...settings.cosmetics.events, eventRarity: {} }), /"events\.eventRarity" must give at least one weight/);
  assert.match(bad({ ...settings.cosmetics.events, eventRarity: { epic: 1 } }), /"events\.eventRarity\.epic" is not one of events\.eventRarity.s fields \(common, uncommon, rare, legendary\)/);
  assert.match(bad({ ...settings.cosmetics.events, eventRarity: { common: 0 } }), /"events\.eventRarity\.common" has a weight of 0/);
  assert.equal(bad(settings.cosmetics.events), '');
  assert.match(settingsProblems({ ...settings, cosmetics: 5 } as unknown as Settings).join('\n'), /eventRarity/, 'the shape sentence names it');
});

const attic = { key: 'attic', outcome: 'gear', rarity: 'rare', item: 'hat', text: 'You find the {item}.' } as const;
const hat = { key: 'hat', name: 'Hat', line: 'A hat.', rarity: 'rare', eventOnly: true } as const;
const withEvents = (over: Partial<Instance> & { lines: Instance['events']['lines'] }): Instance => ({ ...good, ...over, events: { lines: over.lines } });
const lineOf = (over: Record<string, unknown>) => [...good.events.lines, { key: 'x', outcome: 'gear', text: 'A {item}.', ...over }] as Instance['events']['lines'];

test('an event-only piece of gear that an event names is whole', () => {
  assert.deepEqual(instanceProblems(withEvents({ gear: [...good.gear, hat], lines: [...good.events.lines, attic] })), []);
});

test('a rare event naming common gear passes', () => {
  assert.deepEqual(instanceProblems(withEvents({ lines: lineOf({ rarity: 'rare', item: 'cap' }) })), []);
});

test('an uncommon event naming uncommon gear passes', () => {
  assert.deepEqual(instanceProblems(withEvents({ lines: lineOf({ rarity: 'uncommon', item: 'monocle' }) })), []);
});

test('an event line\'s rarity is one of the four', () => {
  assert.match(said(withEvents({ lines: lineOf({ rarity: 'mythic' }) })), /event line "x" has the rarity "mythic"; a rarity is common, uncommon, rare or legendary/);
});

test('only a gear or card event gives an item', () => {
  assert.match(said(withEvents({ lines: [...good.events.lines, { key: 'x', outcome: 'line', text: 'Hi.', item: 'cap' }] as Instance['events']['lines'] })), /event line "x" is a line event and names the item "cap"; only a gear or card event gives an item/);
});

test('a gear event names gear the instance has', () => {
  assert.match(said(withEvents({ lines: lineOf({ item: 'ghost' }) })), /event line "x" names the gear "ghost", and the instance has no such gear/);
});

test('a card\'s key is no gear', () => {
  assert.match(said(withEvents({ lines: lineOf({ item: 'a' }) })), /event line "x" names the gear "a", and the instance has no such gear/);
});

test('a card event names a card the instance has', () => {
  assert.match(said(withEvents({ lines: lineOf({ outcome: 'card', item: 'ghost' }) })), /event line "x" names the card "ghost", and the instance has no such card/);
});

test('a gear\'s key is no card', () => {
  assert.match(said(withEvents({ lines: lineOf({ outcome: 'card', item: 'cap' }) })), /event line "x" names the card "cap", and the instance has no such card/);
});

test('a common gear event may not name rare gear', () => {
  assert.match(said(withEvents({ lines: lineOf({ item: 'crown' }) })), /event line "x" is common and names the rare gear "crown"; an event is at least as rare as the item it gives/);
});

test('a common card event may not name a rare card', () => {
  assert.match(said(withEvents({ lines: lineOf({ outcome: 'card', item: 'c' }) })), /event line "x" is common and names the rare card "c"; an event is at least as rare as the item it gives/);
});

const onlyCard = [packCards[0]!, { ...packCards[1]!, eventOnly: true }, packCards[2]!] as Instance['cards'];

test('an event-only piece of gear that no event names could never be found', () => {
  assert.match(said({ ...good, gear: [...good.gear, hat] }), /gear "hat" is event-only and no event line names it, so it could never be found/);
});

test('an event-only card that no event names could never be found', () => {
  assert.match(said({ ...good, cards: onlyCard }), /card "b" is event-only and no event line names it, so it could never be found/);
});

test('an event-only piece of gear named only at a rarity eventRarity does not weigh could never be found', () => {
  const lines = [...good.events.lines, { ...attic, rarity: 'legendary' }] as Instance['events']['lines'];
  assert.match(said({ ...withEvents({ gear: [...good.gear, hat], lines }), settings: cosmeticsSettings({ eventRarity: { common: 1 } }) }), /gear "hat" is event-only and no event line at a rarity events\.eventRarity weighs names it, so it could never be found/);
});

test('an event-only card named only at a rarity eventRarity does not weigh could never be found', () => {
  assert.match(said({ ...withEvents({ cards: onlyCard, lines: lineOf({ outcome: 'card', rarity: 'legendary', item: 'b' }) }), settings: cosmeticsSettings({ eventRarity: { common: 1 }, cardRarity: { common: 1 } }) }), /card "b" is event-only and no event line at a rarity events\.eventRarity weighs names it, so it could never be found/);
});

test('an event-only card named only by a gear event could never be found', () => {
  const lines = [...good.events.lines, { key: 'x', outcome: 'gear', text: 'A {item}.', item: 'b' }] as Instance['events']['lines'];
  assert.match(said({ ...withEvents({ cards: onlyCard, lines }), settings: cosmeticsSettings({ cardRarity: { common: 1 } }) }), /card "b" is event-only and no event line names it, so it could never be found/);
});

test('an event-only card that is also retired and named by no event passes', () => {
  assert.deepEqual(instanceProblems({ ...good, cards: [packCards[0]!, { ...packCards[1]!, eventOnly: true, retired: true }, packCards[2]!] as Instance['cards'], settings: cosmeticsSettings({ cardRarity: { common: 1 } }) }), []);
});

test('an event-only card that an event names passes', () => {
  assert.deepEqual(instanceProblems({ ...withEvents({ cards: onlyCard, lines: lineOf({ outcome: 'card', rarity: 'uncommon', item: 'b' }) }), settings: cosmeticsSettings({ cardRarity: { common: 1 } }) }), []);
});

const onlyCommon = { ...settings, cosmetics: { ...settings.cosmetics, events: { ...settings.cosmetics.events, eventRarity: { common: 1 } } } };
const rareGearLines = good.events.lines.map((l) => (l.outcome === 'gear' ? { ...l, rarity: 'rare' as const } : l));

test('an outcome whose events all sit at rarities eventRarity does not weigh would have nothing to say', () => {
  assert.match(said({ ...withEvents({ lines: rareGearLines }), settings: onlyCommon }), /the events' outcome "gear" has no event line at a rarity events\.eventRarity weighs, and a Random Event that picks it would have nothing to say/);
});

test('an outcome with one event at a rarity eventRarity weighs passes', () => {
  assert.deepEqual(instanceProblems({ ...withEvents({ lines: [...rareGearLines, { key: 'also', outcome: 'gear', text: 'A {item}.' }] }), settings: onlyCommon }), []);
});

test('a gear rarity every piece of is event-only cannot be named by the event odds', () => {
  const onlyRare = [...good.gear.filter((g) => g.rarity !== 'rare'), { ...hat, key: 'crown' }];
  assert.match(said({ ...good, gear: onlyRare, events: { lines: [...good.events.lines, { ...attic, item: 'crown' }] } }), /events\.gearRarity names rare, and the instance has no gear of that rarity that can be drawn/);
});

test('a card rarity every card of is event-only cannot be named by the event odds', () => {
  const cards = [packCards[0]!, packCards[1]!, { ...packCards[2]!, eventOnly: true }] as Instance['cards'];
  assert.match(said(withEvents({ cards, lines: lineOf({ outcome: 'card', rarity: 'rare', item: 'c' }) })), /events\.cardRarity names rare, and the instance has no card of that rarity that can be drawn/);
});

test('an event weight is a positive whole number, and only none may be 0', () => {
  for (const w of [0, -1, 1.5, Number.NaN]) {
    assert.match(said({ ...good, settings: cosmeticsSettings({ gearRarity: { common: w } }) }), /setting "cosmetics".*weight/, `gearRarity ${w}`);
    assert.match(said({ ...good, settings: cosmeticsSettings({ outcomes: { line: w, gear: 20, card: 10 } }) }), /setting "cosmetics".*weight/, `outcomes ${w}`);
  }
  assert.deepEqual(instanceProblems({ ...good, settings: cosmeticsSettings({ outcomes: { line: 70, gear: 20, card: 10, none: 0 } }) }), []);
  assert.deepEqual(instanceProblems({ ...good, settings: cosmeticsSettings({ outcomes: { line: 70, gear: 20, card: 10, none: 5 } }) }), []);
  assert.match(said({ ...good, settings: cosmeticsSettings({ outcomes: { line: 70, gear: 20, card: 10, none: -1 } }) }), /setting "cosmetics"/);
});

test('the cosmetics settings are held as their words say', () => {
  const bad = (cosmetics: unknown) => settingsProblems({ ...settings, cosmetics } as unknown as Settings).join('\n');
  const c = settings.cosmetics;
  assert.match(settingsProblems((({ cosmetics: _g, ...rest }) => rest)(settings) as unknown as Settings).join('\n'), /setting "cosmetics" is missing/);
  assert.match(bad(null), /cosmetics/);
  assert.match(bad({ ...c, gear: { ...c.gear, wornMost: 0 } }), /wornMost/);
  assert.match(bad({ ...c, gear: { ...c.gear, reach: -0.1 } }), /reach/);
  assert.match(bad({ ...c, gear: { ...c.gear, reach: 3 } }), /reach/);
  assert.match(bad({ ...c, trophies: { shownMost: 0 } }), /shownMost/);
  assert.match(bad({ ...c, events: { ...c.events, windowMinutes: 0 } }), /windowMinutes/);
  assert.match(bad({ ...c, events: { ...c.events, dayMost: 0 } }), /dayMost/);
  assert.match(bad({ ...c, events: { ...c.events, outcomes: { line: 1, gear: 1 } } }), /outcomes/);
  assert.match(bad({ ...c, events: { ...c.events, outcomes: { ...c.events.outcomes, extra: 1 } } }), /outcomes/);
  assert.match(bad({ ...c, events: { ...c.events, gearRarity: { epic: 1 } } }), /gearRarity/);
  assert.match(bad({ ...c, stray: 1 }), /stray/);
  assert.deepEqual(settingsProblems(settings), []);
});

test('a cosmetics field that fails names that one field and what it must be, and only the object failure gives the whole shape', () => {
  const one = (cosmetics: unknown) => settingsProblems({ ...settings, cosmetics } as unknown as Settings).join('\n');
  const c = settings.cosmetics;
  const wornMost = one({ ...c, gear: { ...c.gear, wornMost: 0 } });
  assert.match(wornMost, /"gear\.wornMost" must be a whole number, at least 1/);
  assert.doesNotMatch(wornMost, /an object giving/);
  assert.match(one({ ...c, gear: { ...c.gear, reach: 3 } }), /"gear\.reach" must be a number from 0 to 2/);
  assert.match(one({ ...c, trophies: { shownMost: 0 } }), /"trophies\.shownMost" must be a whole number, at least 1/);
  assert.match(one({ ...c, events: { ...c.events, windowMinutes: 2000 } }), /"events\.windowMinutes" must be a whole number from 1 to 1440/);
  assert.match(one({ ...c, events: { ...c.events, dayMost: 0 } }), /"events\.dayMost" must be a whole number, at least 1/);
  assert.match(one(null), /an object giving/);
});

// A draw and a drive (docs/plans/2026-11-03-jimmy-wails-plan.md, Task 1): each refused, naming the card.
test('a draw is a list of distinct keys, and a drive is a Cast on a post with real gifts, an overhead and a span', () => {
  const eco = { ...good, settings: { ...settings, economy: { ...settings.economy, 'g.small': 10, 'g.big': 50, 'g.over': 25 } } };
  const withDrive = (over: Record<string, unknown>, drive: Record<string, unknown> = {}) => ({ ...eco, cards: [testCard({ ...over, drive: { lasts: { unit: 'day', count: 7 }, gifts: ['g.small', 'g.big'], overhead: 'g.over', ...drive } }), ...packCards] }) as unknown as Instance;
  const withDraws = (draws: unknown) => ({ ...good, cards: [testCard({ draws }), ...packCards] }) as unknown as Instance;
  const say = (i: Instance) => instanceProblems(i).join('\n');
  assert.deepEqual(instanceProblems(withDraws(['a', 'b-2'])), []);
  assert.deepEqual(instanceProblems(withDrive({})), []);
  assert.match(say(withDraws([])), /card "splat" draws nothing/);
  assert.match(say(withDraws(['a', 'a'])), /card "splat" draws "a" twice/);
  assert.match(say(withDraws(['Bad Key'])), /card "splat" draws "Bad Key"; a draw is lowercase letters, digits and hyphens, 1 to 40/);
  assert.match(say(withDraws('a')), /card "splat" draws "a"; draws is a list/);
  assert.match(say(withDraws([7])), /card "splat" draws 7; a draw is lowercase letters/);
  assert.match(say({ ...eco, cards: [testCard({ drive: 'weekly' }), ...packCards] } as unknown as Instance), /card "splat" has a drive that is not an object of lasts, gifts and overhead/);
  assert.match(say({ ...eco, cards: [testCard({ drive: null }), ...packCards] } as unknown as Instance), /card "splat" has a drive that is not an object/);
  assert.match(say(withDrive({}, { gifts: ['g.small', 'g.small'] })), /card "splat" has a drive that lists gift "g\.small" twice/);
  assert.match(say({ ...withDrive({}), settings: { ...eco.settings, economy: { ...eco.settings.economy, 'g.small': 'ten' } } } as unknown as Instance), /card "splat" has a drive gift "g\.small", which is not a number the economy holds/);
  assert.match(say(withDrive({}, { gifts: [] })), /card "splat" has a drive with no gift amounts \(gifts\)/);
  assert.match(say(withDrive({}, { gifts: 'g.small' })), /card "splat" has a drive with no gift amounts \(gifts\)/);
  assert.match(say(withDrive({ play: 'use', gimmick: { kind: 'ward', upTo: 'common' }, lasts: { unit: 'day', count: 1 } })), /card "splat" has a drive, and only a cast card does/);
  assert.match(say(withDrive({ reaches: ['post', 'thread'], rarity: 'rare', lasts: { unit: 'day', count: 1 } })), /card "splat" has a drive, and a drive card reaches a post alone/);
  assert.match(say(withDrive({}, { gifts: ['g.small', 'g.gone'] })), /card "splat" has a drive gift "g\.gone", which is not a number the economy holds/);
  assert.match(say(withDrive({}, { overhead: 'g.gone' })), /card "splat" has a drive overhead "g\.gone", which is not a number the economy holds/);
  for (const bad of [0, -5, 2.5, 601]) {
    const over = { ...eco, settings: { ...eco.settings, economy: { ...eco.settings.economy, 'g.small': bad } } };
    const i = { ...withDrive({}), settings: over.settings } as unknown as Instance;
    assert.match(say(i), /card "splat" has a drive gift "g\.small" of .*; a gift is a positive whole number of hundredths, at most the wallet's cap \(600\)/, String(bad));
  }
  for (const bad of [-1, 101, 12.5]) {
    const i = { ...withDrive({}), settings: { ...eco.settings, economy: { ...eco.settings.economy, 'g.over': bad } } } as unknown as Instance;
    assert.match(say(i), /card "splat" has a drive overhead of .*; it is a whole number from 0 to 100/, String(bad));
  }
  assert.match(say(withDrive({}, { lasts: { unit: 'minute', count: 7 } })), /card "splat" has a drive that lasts .*; it must be a span: a unit of hour, day or week and a whole count from 1 to 1000/);
  assert.match(say(withDrive({}, { lasts: { unit: 'month', count: 1 } })), /card "splat" has a drive that lasts .*"month".*; it must be a span: a unit of hour, day or week and a whole count from 1 to 1000/);
  assert.match(say(withDrive({}, { lasts: { unit: 'day', count: 31 } })), /card "splat" has a drive that lasts 31 days, longer than the 30 days a drive may/);
  assert.deepEqual(instanceProblems(withDrive({}, { lasts: { unit: 'day', count: 30 } })), []);
});

// A card that needs a message (`needsMessage`): the refusal's words, for a card that carries a message, never a Set.
test('needsMessage is a sentence for a cast or a use, and nothing for a set', () => {
  const say = (over: Record<string, unknown>) => instanceProblems({ ...good, cards: [testCard(over), ...packCards] } as unknown as Instance).join('\n');
  assert.deepEqual(instanceProblems({ ...good, cards: [testCard({ needsMessage: 'say something' }), ...packCards] } as unknown as Instance), []);
  assert.match(say({ needsMessage: '' }), /card "splat" needs a message, and its refusal is empty/);
  assert.match(say({ needsMessage: '   ' }), /card "splat" needs a message, and its refusal is empty/);
  assert.match(say({ needsMessage: true }), /card "splat" needsMessage true; it is the sentence a blank message is refused with/);
  assert.match(say({ needsMessage: 'x'.repeat(201) }), /card "splat" needsMessage is longer than 200 characters/);
  assert.match(say({ play: 'set', trap: { trigger: { on: 'cast' } }, needsMessage: 'say something' }), /card "splat" needs a message, and only a cast or a use carries one/);
});

test('the old voice window settings each refuse a value outside their bounds, in their own words', () => {
  const bad = (k: string, v: unknown) => settingsProblems({ ...settings, [k]: v } as unknown as Settings).join('\n');
  for (const v of [63, 1_000_001, 100.5]) assert.match(bad('oldVoiceWindow', v), /setting "oldVoiceWindow" is .*; it must be a whole number of tokens from 64 to 1,000,000/, String(v));
  assert.match(bad('oldVoiceTokenizer', 'llama'), /setting "oldVoiceTokenizer" is "llama"; it must be "gpt2" or "bytes"/);
  assert.match(bad('oldVoicePromptFloor', 0), /setting "oldVoicePromptFloor" is 0; it must be a whole number of tokens, at least 1/);
  assert.match(bad('cardWriteFullShare', 1.5), /setting "cardWriteFullShare" is 1.5; it must be a number from 0 to 1/);
  for (const v of [6, 2.5, -1]) assert.match(bad('cardWriteTopUps', v), /setting "cardWriteTopUps" is .*; it must be a whole number from 0 to 5/, String(v));
  for (const [k, v] of [['oldVoiceWindow', 64], ['oldVoiceWindow', 1_000_000], ['oldVoiceTokenizer', 'bytes'], ['cardWriteFullShare', 0], ['cardWriteFullShare', 1], ['cardWriteTopUps', 0], ['cardWriteTopUps', 5]] as const) {
    assert.deepEqual(settingsProblems({ ...settings, [k]: v, ...(k === 'oldVoiceWindow' ? { oldVoicePromptFloor: 1 } : {}) } as unknown as Settings), [], `${k} = ${v}`);
  }
});

test('a prompt floor at or above the window is held: each row keeps its own bounds and no pair is refused (design section 4)', () => {
  const said = (window: number, floor: number) => settingsProblems({ ...settings, oldVoiceWindow: window, oldVoicePromptFloor: floor });
  for (const [w, f] of [[1024, 1024], [1024, 2000], [64, 256], [64, 1]] as const) assert.deepEqual(said(w, f), [], `${w} / ${f}`);
  assert.deepEqual(said(1024, 1023), []);
  const tuned = { ...good, settings: { ...good.settings, oldVoiceWindow: 64, oldVoicePromptFloor: 256 } } as Instance;
  assert.deepEqual(instanceProblems(tuned), [], 'the instance with such tuned values is whole');
  // Each side still has its own sentence.
  assert.equal(said(63, 256).length, 1);
  assert.equal(said(1024, 0).length, 1);
});

test('a card that replies is a cast card that reaches a post alone, stack 1, and never writes; a card that keeps is a cast card on one thread or one character with a time up', () => {
  const day = { unit: 'day', count: 1 };
  const writes = { tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) };
  const bad = (over: Record<string, unknown>) => instanceProblems(withCards({ rarity: 'rare', ...over })).join('\n');
  assert.equal(bad({ replies: true }), '', 'a well-formed card that replies');
  assert.equal(bad({ replies: true, reaches: ['post'], stack: 1 }), '');
  assert.match(bad({ replies: 'yes' }), /card "splat" replies "yes"; replies is true or left out/);
  assert.match(bad({ replies: false }), /card "splat" replies false; replies is true or left out/);
  assert.match(bad({ replies: true, play: 'use', gimmick: { kind: 'ward', flavors: ['salty'] }, lasts: day }), /card "splat" replies, and only a cast card does/);
  assert.match(bad({ replies: true, reaches: ['post', 'thread'], lasts: day }), /card "splat" replies, and a card that replies reaches a post alone/);
  assert.match(bad({ replies: true, reaches: ['thread'], lasts: day }), /card "splat" replies, and a card that replies reaches a post alone/);
  assert.match(bad({ replies: true, stack: 2 }), /card "splat" replies, and a card that replies has a stack of 1/);
  assert.match(bad({ replies: true, writes }), /card "splat" replies and writes; a card that replies does not write/);
  assert.equal(bad({ keeps: true, reaches: ['thread'], lasts: day }), '', 'a well-formed card that keeps');
  assert.match(bad({ keeps: 'yes', reaches: ['thread'], lasts: day }), /card "splat" keeps "yes"; keeps is true or left out/);
  assert.match(bad({ keeps: true }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'a post');
  assert.match(bad({ keeps: true, reaches: ['thread', 'board'], lasts: day, rarity: 'legendary' }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'two reaches');
  assert.equal(bad({ keeps: true, reaches: ['character'], lasts: day }), '', 'a well-formed card that keeps on a character');
  assert.match(bad({ keeps: true, reaches: ['character', 'thread'], lasts: day }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'a character and a thread');
  assert.match(bad({ keeps: true, reaches: ['post'] }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'a post named');
  assert.match(bad({ keeps: true, reaches: ['character'] }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'a character with no time up');
  assert.match(bad({ keeps: true, reaches: ['thread'] }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'no time up');
  assert.match(bad({ keeps: true, reaches: ['thread'], lasts: day, play: 'use', gimmick: { kind: 'ward', flavors: ['salty'] } }), /card "splat" keeps, and only a cast card that reaches one thread or one character, with a time up, does/, 'a use card');
});

test('a discipline is one of four kinds on a cast card, held apart from the effects that write, reply, keep, skim, score, ride on a gimmick, draw, run a drive or need a message', () => {
  const day = { unit: 'day', count: 1 };
  const week = { unit: 'week', count: 1 };
  const writes = { tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) };
  const bad = (over: Record<string, unknown>) => instanceProblems(withCards({ rarity: 'rare', ...over })).join('\n');
  const relief = { discipline: { kind: 'relief', points: 'lightestBand' }, reaches: ['character'] };
  assert.equal(bad(relief), '', 'a well-formed relief: no time up asked, since it is over when it lands');
  assert.equal(bad({ discipline: { kind: 'relief', points: 'all' }, reaches: ['character'] }), '');
  assert.equal(bad({ discipline: { kind: 'unban' }, reaches: ['character'] }), '', 'a well-formed unban');
  assert.equal(bad({ discipline: { kind: 'fall' }, reaches: ['post'] }), '', 'a well-formed fall');
  assert.equal(bad({ discipline: { kind: 'fall' }, stack: 1 }), '', 'a fall reaches a post by default');
  assert.equal(bad({ discipline: { kind: 'watch', weight: 2 }, reaches: ['character'], lasts: week }), '', 'a well-formed watch');
  assert.match(bad({ discipline: 'relief', reaches: ['character'] }), /card "splat" has a discipline that is not an object with a kind/);
  assert.match(bad({ discipline: { kind: 'smite' }, reaches: ['character'] }), /card "splat" has the discipline kind "smite"; a discipline is relief, unban, fall or watch/);
  assert.match(bad({ ...relief, play: 'use', gimmick: { kind: 'ward', flavors: ['salty'] }, lasts: day }), /card "splat" has a discipline, and only a cast card does/);
  assert.match(bad({ ...relief, play: 'set', trap: { trigger: { on: 'cast' } }, catches: () => 'a' }), /card "splat" has a discipline, and only a cast card does/);
  assert.match(bad({ discipline: { kind: 'relief', points: 'some' }, reaches: ['character'] }), /card "splat" has a relief of "some"; relief takes the lightestBand or all/);
  for (const d of [{ kind: 'relief', points: 'all' }, { kind: 'unban' }]) {
    const name = d.kind; const an = name === 'unban' ? 'an unban' : 'a relief';
    assert.match(bad({ discipline: d, reaches: ['post'] }), new RegExp(`card "splat" has ${an}, and ${an} reaches a character alone`));
    assert.match(bad({ discipline: d, reaches: ['character', 'thread'], lasts: day }), new RegExp(`${an} reaches a character alone`));
    assert.match(bad({ discipline: d }), new RegExp(`${an} reaches a character alone`), 'no reaches means a post');
    assert.match(bad({ discipline: d, reaches: ['character'], lasts: day }), new RegExp(`card "splat" has ${an} and a time up; ${an} is over when it lands and has none`));
    assert.match(bad({ discipline: d, reaches: ['character'], stack: 2 }), new RegExp(`card "splat" has ${an} and a stack; ${an} is over when it lands and has none`));
    assert.match(bad({ discipline: d, reaches: ['character'], stack: 1 }), new RegExp(`has ${an} and a stack`), 'any stack, even 1');
    assert.match(bad({ discipline: d, reaches: ['character'], pins: true }), new RegExp(`card "splat" has ${an} and pins`));
  }
  assert.doesNotMatch(bad(relief), /reaches beyond a post with no time up/, 'an instant card needs no time up');
  assert.match(bad({ discipline: { kind: 'watch', weight: 2 }, reaches: ['character'] }), /reaches beyond a post with no time up/, 'a watch is not instant');
  assert.match(bad({ discipline: { kind: 'fall' }, reaches: ['post', 'character'], lasts: day }), /card "splat" has a fall, and a fall reaches a post alone/);
  assert.match(bad({ discipline: { kind: 'fall' }, reaches: ['thread'], lasts: day }), /a fall reaches a post alone/);
  assert.match(bad({ discipline: { kind: 'fall' }, stack: 2 }), /card "splat" has a fall, and a fall has a stack of 1/);
  assert.match(bad({ discipline: { kind: 'fall' }, lasts: day }), /card "splat" has a fall and a time up; a fall lasts until a filing spends it/);
  assert.match(bad({ discipline: { kind: 'watch', weight: 2 }, reaches: ['post'], lasts: day }), /card "splat" has a watch, and a watch reaches a character alone/);
  assert.match(bad({ discipline: { kind: 'watch', weight: 2 }, reaches: ['character'] }), /card "splat" has a watch with no time up \(lasts\); a watch ends at its time/);
  for (const weight of [1, 0.5, 11, Infinity, NaN, '2', undefined]) {
    assert.match(bad({ discipline: { kind: 'watch', weight }, reaches: ['character'], lasts: week }), /card "splat" has a watch of weight .*; weight is a number above 1 and at most 10/, String(weight));
  }
  assert.equal(bad({ discipline: { kind: 'watch', weight: 10 }, reaches: ['character'], lasts: week }), '', 'ten is the most');
  const held: [string, Record<string, unknown>][] = [
    ['writes', { writes }], ['replies', { replies: true }], ['keeps', { keeps: true, reaches: ['thread'], lasts: day }], ['a skim', { skim: { share: 0.1 }, lasts: week }],
    ['scoresAs', { scoresAs: true }], ['a gimmick', { gimmick: { kind: 'earn', by: 1.2 } }], ['draws', { draws: ['a'] }], ['a message', { needsMessage: 'say why' }],
    ['a drive', { drive: {} }], ['a surface', { surface: {} }],
  ];
  for (const [what, over] of held) assert.match(bad({ discipline: { kind: 'fall' }, ...over }), /card "splat" has a fall and (writes|replies|keeps|a skim|scoresAs|a gimmick|draws|needsMessage|a drive|a surface); a card with a discipline has no other effect/, what);
});

test('a card that cuts is a cast card on a post or a character, with no time up and no other effect', () => {
  const bad = (over: Record<string, unknown>) => instanceProblems(withCards({ rarity: 'rare', reaches: ['post', 'character'], cuts: { upTo: 'rare' }, ...over })).join('\n');
  assert.equal(bad({}), '', 'a well-formed card that cuts: no time up asked, since it is over when it lands');
  assert.equal(bad({ rarity: 'legendary', cuts: { upTo: 'legendary' } }), '');
  assert.match(bad({ cuts: { upTo: 'mythic' } }), /card "splat" has cuts up to "mythic"; a rarity is common, uncommon, rare or legendary/);
  assert.match(bad({ cuts: {} }), /card "splat" has cuts up to nothing; a rarity is common/);
  assert.match(bad({ play: 'use', gimmick: { kind: 'ward', flavors: ['salty'] }, lasts: { unit: 'day', count: 1 } }), /card "splat" has cuts and is not a cast card/);
  assert.match(bad({ rarity: 'uncommon' }), /card "splat" has cuts up to rare, rarer than the card/);
  assert.match(bad({ reaches: ['post', 'thread'], lasts: { unit: 'day', count: 1 } }), /card "splat" has cuts and reaches a thread; a card that cuts reaches a post or a character/);
  assert.match(bad({ reaches: ['board'], lasts: { unit: 'day', count: 1 } }), /card "splat" has cuts and reaches a board; a card that cuts reaches a post or a character/);
  assert.match(bad({ lasts: { unit: 'day', count: 1 } }), /card "splat" has cuts and a time up \(lasts\); a card that cuts is over when it lands/);
  const held: [string, Record<string, unknown>][] = [
    ['a gimmick', { gimmick: { kind: 'earn', by: 1.2 } }], ['a skim', { skim: { share: 0.1 }, lasts: { unit: 'week', count: 1 } }], ['a discipline', { discipline: { kind: 'unban' } }],
    ['writes', { writes: { tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } }], ['replies', { replies: true }], ['scoresAs', { scoresAs: true }],
    ['draws', { draws: ['a'] }], ['a drive', { drive: {} }], ['a surface', { surface: {} }], ['needsMessage', { needsMessage: 'say why' }],
  ];
  for (const [what, over] of held) assert.match(bad(over), new RegExp(`card "splat" has cuts and ${what}; a card that cuts has no other effect`), what);
  for (const [field, said] of [['stack', 'a stack'], ['pins', 'pins']] as const) {
    assert.match(bad({ [field]: field === 'pins' ? true : 1 }), new RegExp(`card "splat" has cuts and ${said}; a card that cuts is over when it lands and has none`), field);
  }
});

test('a duel is a cast card that reaches a character alone, with its two day counts and no other effect', () => {
  const duel = { banDays: 3, restDays: 7 };
  const card = { rarity: 'legendary', reaches: ['character'], lasts: { unit: 'day', count: 2 }, duel };
  const bad = (over: Record<string, unknown>) => instanceProblems(withCards({ ...card, ...over })).filter((p) => /\bduel\b/.test(p));
  assert.deepEqual(instanceProblems(withCards(card)), [], 'a well-formed duel');
  assert.deepEqual(bad({ stack: 1 }), []);
  for (const days of [1, 365]) assert.deepEqual(bad({ duel: { banDays: days, restDays: days } }), [], `${days} is in bounds`);
  for (const [days, said] of [[0, '0'], [366, '366'], [1.5, '1.5'], ['3', '"3"'], [undefined, 'none']] as const) {
    assert.deepEqual(bad({ duel: { banDays: days, restDays: 7 } }), [`card "splat" has a duel with banDays of ${said}; banDays is a whole number from 1 to 365`]);
    assert.deepEqual(bad({ duel: { banDays: 3, restDays: days } }), [`card "splat" has a duel with restDays of ${said}; restDays is a whole number from 1 to 365`]);
  }
  for (const [value, said] of [[null, 'null'], [true, 'true'], [[3, 7], '[3,7]']] as const) {
    assert.deepEqual(bad({ duel: value, stack: 2 }), [`card "splat" has a duel of ${said}; a duel is an object of banDays and restDays`], 'nothing else is checked');
  }
  assert.deepEqual(bad({ duel: { ...duel, tie: 1, odds: 2 } }), ['card "splat" has a duel with tie and odds; a duel is an object of banDays and restDays alone']);
  assert.deepEqual(bad({ play: 'use' }), ['card "splat" has a duel, and only a cast card does']);
  for (const reaches of [undefined, ['post'], ['post', 'character'], ['character', 'thread']]) assert.deepEqual(bad({ reaches }), ['card "splat" has a duel, and a duel reaches a character alone'], String(reaches));
  assert.deepEqual(bad({ stack: 2 }), ['card "splat" has a duel and a stack of 2; a duel has a stack of 1']);
  assert.deepEqual(bad({ stack: 2.5 }), ['card "splat" has a duel and a stack of 2.5; a duel has a stack of 1'], 'any stack above 1');
  assert.deepEqual(bad({ stack: 0 }), [], 'a stack below 1 has its own problem');
  const held: [string, Record<string, unknown>][] = [
    ['scoresAs', { scoresAs: true }], ['a skim', { skim: { share: 0.1 } }], ['a gimmick', { gimmick: { kind: 'earn', by: 1.2 } }], ['a discipline', { discipline: { kind: 'unban' } }],
    ['cuts', { cuts: { upTo: 'common' } }], ['writes', { writes: true }], ['replies', { replies: true }], ['keeps', { keeps: true }], ['needsMessage', { needsMessage: 'say why' }], ['draws', { draws: ['a'] }],
  ];
  for (const [what, over] of held) assert.deepEqual(bad(over), [`card "splat" has a duel and ${what}; a duel has no other effect`], what);
  assert.equal(bad({ play: 'use', stack: 2 }).length, 2, 'two faults, two problems');
});

// Fixed packs and the starting pack (docs/plans/2026-11-18-starter-pack-plan.md, Task 1).
test('a fixed pack and a starting pack that agree have no problems', () => {
  const fixed = { key: 'starter', contents: ['a', 'a', 'c'] };
  const world = stocked({ packs: [fixed], machine: [], settings: { ...good.settings, startingPack: 'starter' } });
  assert.deepEqual(instanceProblems(world), []);
});

test('a pack is a pull pack or a fixed pack, never both and never neither', () => {
  const refusedOnce = (packs: unknown[]) => instanceProblems(stocked({ packs: packs as never, machine: [] })).filter((p) => p.includes('pack "p"'));
  assert.deepEqual(refusedOnce([{ key: 'p', pulls: [{ weights: { common: 1 } }], contents: ['a'] }]), ['pack "p" has both pulls and contents; a pack is one or the other']);
  assert.deepEqual(refusedOnce([{ key: 'p' }]), ['pack "p" has neither pulls nor contents']);
});

test('a fixed pack has cards, each one the instance has and sells', () => {
  assert.match(said(stocked({ packs: [{ key: 'f', contents: [] }], machine: [] })), /pack "f" has no cards in its contents/);
  assert.match(said(stocked({ packs: [{ key: 'f', contents: ['a', 'ghost'] }], machine: [] })), /pack "f" holds "ghost", and the instance has no such card/);
  const writer = testCard({ key: 'w', writes: { kind: 'x' } });
  const world = (oldVoice: boolean) => stocked({ cards: [writer, ...packCards], packs: [{ key: 'f', contents: ['a', 'w'] }], machine: [], settings: { ...good.settings, oldVoice } });
  assert.match(said(world(false)), /pack "f" holds "w", which this instance withholds/);
  assert.doesNotMatch(said(world(true)), /pack "f"/);
});

test('a fixed pack leaves nothing out', () => {
  assert.match(said(stocked({ packs: [{ key: 'f', contents: ['a'], leaves: ['b'] } as never], machine: [] })), /pack "f" is fixed and has a leaves list; a fixed pack leaves nothing out/);
});

test('a starting pack is a fixed pack the instance has, or null', () => {
  const withStart = (startingPack: unknown, packs: Instance['packs']) => stocked({ packs, machine: [], settings: { ...good.settings, startingPack } as never });
  const fixed = { key: 'f', contents: ['a'] };
  const pull = { key: 'p', pulls: [{ weights: { common: 1 } }] };
  assert.match(said(withStart('ghost', [fixed])), /setting "startingPack" is "ghost".*no pack of this instance's/);
  assert.match(said(withStart('p', [pull, fixed])), /setting "startingPack" is "p".*pull pack.*fixed/);
  assert.deepEqual(instanceProblems(withStart(null, [fixed, pull])), []);
  assert.match(settingsProblems({ ...settings, startingPack: 7 } as never).join('\n'), /startingPack/);
});

test('a Turn cooldown is never shorter than a settlement window (#931), a month counting 28 days in the cooldown and 31 in the window', () => {
  const pair = (turnCooldown: Settings['turnCooldown'], settlementLength: Settings['settlementLength']) =>
    settingsProblems({ ...settings, turnCooldown, settlementLength }).filter((p) => p.includes('settlementLength'));
  const refused = /^setting "turnCooldown" is .*; it must be a span no shorter than settlementLength/;
  assert.match(pair({ unit: 'day', count: 6 }, { unit: 'week', count: 1 }).join('\n'), refused, 'six days against a week');
  assert.match(pair({ unit: 'day', count: 30 }, { unit: 'month', count: 1 }).join('\n'), refused, 'a 31-day month outlasts 30 days');
  assert.match(pair({ unit: 'month', count: 1 }, { unit: 'month', count: 2 }).join('\n'), refused, 'a month against two');
  assert.match(pair({ unit: 'month', count: 1 }, { unit: 'day', count: 29 }).join('\n'), refused, 'a 28-day month is shorter than 29 days');
  assert.match(pair({ unit: 'month', count: 1 }, { unit: 'day', count: 30 }).join('\n'), refused, 'a 28-day month is shorter than 30 days');
  assert.deepEqual(pair({ unit: 'day', count: 31 }, { unit: 'month', count: 1 }), [], 'thirty-one days cover any month');
  assert.deepEqual(pair({ unit: 'month', count: 1 }, { unit: 'week', count: 4 }), [], 'any month covers four weeks');
  assert.deepEqual(pair({ unit: 'month', count: 1 }, { unit: 'month', count: 1 }), [], 'a month covers a month');
  assert.deepEqual(pair({ unit: 'week', count: 1 }, { unit: 'day', count: 7 }), [], 'a week covers seven days');
  assert.deepEqual(pair({ unit: 'day', count: 30 }, { unit: 'day', count: 1 }), [], 'the defaults');
  assert.deepEqual(settingsProblems(settings), [], 'the whole of the test settings, unfiltered');
  // A row that is not a span is its own refusal, never this one.
  assert.deepEqual(pair({ unit: 'day', count: 0 }, { unit: 'week', count: 1 }), []);
});

// Cards that have left: out of print, renamed (formerly) and withdrawn (docs/plans/2026-11-20-card-retirement-plan.md, Task 1).
const leftWith = (over: Partial<Instance>): Instance => stocked({ packs: [], machine: [], ...over });
const retiredB = [packCards[0]!, { ...packCards[1]!, retired: true }, packCards[2]!] as Instance['cards'];

test('an instance with a retired card, a formerly and a withdrawn key has no problems', () => {
  const cards = [packCards[0]!, { ...packCards[1]!, retired: true }, { ...packCards[2]!, formerly: [{ key: 'old-c', name: 'Old C' }] }] as Instance['cards'];
  assert.deepEqual(instanceProblems(leftWith({ cards, withdrawn: [{ key: 'gone', name: 'Gone', refund: 100 }] })), []);
});

test('a key is in one of cards, formerly and withdrawn, never two', () => {
  const formerly = (key: string) => [packCards[0]!, { ...packCards[1]!, formerly: [{ key, name: 'X' }] }, packCards[2]!] as Instance['cards'];
  assert.match(said(leftWith({ cards: formerly('a') })), /key "a" is a card and was a card's formerly/);
  assert.match(said(leftWith({ withdrawn: [{ key: 'a', name: 'A', refund: 100 }] })), /key "a" is a card and withdrawn/);
  assert.match(said(leftWith({ cards: formerly('old'), withdrawn: [{ key: 'old', name: 'Old', refund: 100 }] })), /key "old" is a card's formerly and withdrawn/);
  const twice = [{ ...packCards[0]!, formerly: [{ key: 'old', name: 'Old' }] }, { ...packCards[1]!, formerly: [{ key: 'old', name: 'Old' }] }, packCards[2]!] as Instance['cards'];
  assert.match(said(leftWith({ cards: twice })), /key "old" is a card's formerly twice/);
  assert.match(said(leftWith({ withdrawn: [{ key: 'g', name: 'G', refund: 1 }, { key: 'g', name: 'G', refund: 1 }] })), /withdrawn key "g" is used twice/);
});

test('a formerly or withdrawn key is a valid card key', () => {
  const formerly = [{ ...packCards[0]!, formerly: [{ key: 'Not A Key', name: 'X' }] }, packCards[1]!, packCards[2]!] as Instance['cards'];
  assert.match(said(leftWith({ cards: formerly })), /formerly key "Not A Key" is not lowercase words joined by hyphens/);
  assert.match(said(leftWith({ withdrawn: [{ key: '9x', name: 'X', refund: 1 }] })), /withdrawn key "9x" is not lowercase words joined by hyphens/);
});

test('a refund is a positive whole number of hundredths', () => {
  for (const refund of [0, -5, 1.5, Number.NaN]) assert.match(said(leftWith({ withdrawn: [{ key: 'gone', name: 'Gone', refund }] })), /withdrawn "gone" refunds .*; a refund is a positive whole number of hundredths/, String(refund));
});

test('a pack never names a card that is out of print, in its contents or its leaves, and a pull pack reaches none', () => {
  assert.match(said(leftWith({ cards: retiredB, packs: [{ key: 'f', contents: ['a', 'b'] }] })), /pack "f" holds "b", which is out of print/);
  assert.match(said(leftWith({ cards: retiredB, packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }], leaves: ['b'] }] })), /pack "p" leaves out "b", which is out of print/);
  assert.match(said(leftWith({ cards: retiredB, packs: [{ key: 'p', pulls: [{ weights: { uncommon: 1 } }] }] })), /pack "p".*uncommon.*no eligible card/);
  assert.deepEqual(instanceProblems(leftWith({ cards: retiredB, packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }, { weights: { rare: 1 } }] }] })), []);
});

test('a pack never names a card that has been renamed or withdrawn', () => {
  assert.match(said(leftWith({ withdrawn: [{ key: 'gone', name: 'Gone', refund: 100 }], packs: [{ key: 'f', contents: ['a', 'gone'] }] })), /pack "f" holds "gone", and the instance has no such card/);
});

test('a machine slot never names a card that is out of print', () => {
  const slot = { item: { card: 'b' }, availability: 'onSale', price: 100 } as const;
  assert.match(said(leftWith({ cards: retiredB, machine: [slot] })), /the slot for card "b" names a card that is out of print/);
});

// Event-only cards (docs/plans/2026-11-26-event-rarity-plan.md, Task 1).
const eventOnlyC = [packCards[0]!, packCards[1]!, { ...packCards[2]!, eventOnly: true }] as Instance['cards'];
const catches = lineOf({ outcome: 'card', rarity: 'rare', item: 'c' });

test('a fixed pack never holds an event-only card', () => {
  assert.match(said({ ...leftWith({ cards: eventOnlyC, packs: [{ key: 'p', contents: ['a', 'c'] }] }), events: { lines: catches } }), /pack "p" holds "c", which is event-only; an event-only card is found only through its events/);
});

test('the machine never sells an event-only card', () => {
  const slot = { item: { card: 'c' }, availability: 'onSale', price: 100 } as const;
  assert.match(said({ ...leftWith({ cards: eventOnlyC, machine: [slot] }), events: { lines: catches } }), /the slot for card "c" names an event-only card; an event-only card is found only through its events/);
});

test('a pull never reaches an event-only card', () => {
  assert.match(said({ ...leftWith({ cards: eventOnlyC, packs: [{ key: 'p', pulls: [{ weights: { rare: 1 } }] }] }), events: { lines: catches } }), /pack "p", pull 1 names rare, and the pack has no eligible card of that rarity/);
});

test('a pack may leave an event-only card out', () => {
  assert.deepEqual(instanceProblems({ ...leftWith({ cards: eventOnlyC, packs: [{ key: 'p', pulls: [{ weights: { common: 1 } }], leaves: ['c'] }] }), events: { lines: catches }, settings: cosmeticsSettings({ cardRarity: { common: 1 } }) }), []);
});

test('a persona\'s concessions are three to eight lines, each text of at most 280 characters with no brace token but {who}, each problem naming the persona', () => {
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `Line ${i + 1}, {who}.`);
  assert.deepEqual(instanceProblems(withBot({ concessions: lines(3) })), []);
  assert.deepEqual(instanceProblems(withBot({ concessions: lines(8) })), []);
  assert.deepEqual(instanceProblems(withBot({ concessions: ['x'.repeat(280), 'Fine.', 'Fine, {who}.'] })), []);
  assert.match(said(withBot({ concessions: lines(2) })), /persona "bot-a" has 2 concessions; it needs 3 to 8/);
  assert.match(said(withBot({ concessions: lines(9) })), /persona "bot-a" has 9 concessions; it needs 3 to 8/);
  assert.match(said(withBot({ concessions: undefined as never })), /persona "bot-a" has no concessions/);
  assert.match(said(withBot({ concessions: ['Fine.', '  ', 'Fine, {who}.'] })), /persona "bot-a"'s concession 2 is blank/);
  assert.match(said(withBot({ concessions: ['Fine.', 'x'.repeat(281), 'Fine, {who}.'] })), /persona "bot-a"'s concession 2 is 281 characters; at most 280/);
  assert.match(said(withBot({ concessions: ['Fine, {name}.', 'Fine.', 'Fine, {who}.'] })), /persona "bot-a"'s concession 1 uses \{name\}; the only token is \{who\}/);
  assert.match(said(withBoss({ concessions: [7 as never, 'Fine.', 'Fine, {who}.'] })), /persona "boss-a"'s concession 1 is not text/);
});

test('a formerly or withdrawn entry has a name, and the instance has a withdrawn list', () => {
  const formerly = [{ ...packCards[0]!, formerly: [{ key: 'old', name: ' ' }] }, packCards[1]!, packCards[2]!] as Instance['cards'];
  assert.match(said(leftWith({ cards: formerly })), /formerly key "old" has no name/);
  assert.match(said(leftWith({ withdrawn: [{ key: 'gone', name: '', refund: 100 }] })), /withdrawn "gone" has no name/);
  assert.match(said(leftWith({ withdrawn: undefined as never })), /the instance has no withdrawn list/);
});

test('a rewind is a cast card on a post alone, with a time up, and none of what a rewind cannot carry', () => {
  const week = { unit: 'day', count: 3 };
  const rewind = { upTo: 'rare' };
  const ok = { rarity: 'legendary', reaches: ['post'], lasts: week, rewind, drawsEffect: {} };
  const bad = (more: Record<string, unknown>) => instanceProblems(withCards({ ...ok, ...more })).join('\n');
  assert.deepEqual(instanceProblems(withCards(ok)), [], 'a well-formed rewind card, which draws an effect');
  assert.match(bad({ play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" has a rewind, and only a cast card does/);
  assert.match(bad({ reaches: ['post', 'thread'] }), /card "splat" has a rewind, and a card with a rewind reaches a post alone/);
  assert.match(bad({ lasts: undefined }), /card "splat" has a rewind, and a card with a rewind has a time up \(lasts\)/);
  assert.match(bad({ rewind: null }), /card "splat" has a rewind, and its upTo is one of/, 'a null rewind is a problem, not a crash');
  assert.match(bad({ rewind: ['rare'] }), /card "splat" has a rewind, and its upTo is one of/);
  assert.match(bad({ rewind: { upTo: 'mythic' } }), /card "splat" has a rewind, and its upTo is one of common, uncommon, rare or legendary/);
  for (const [name, value] of [['gimmick', { kind: 'earn', quadrants: ['calmPositive'], by: 0.1 }], ['veil', 'author'], ['reaction', true], ['writes', {}], ['replies', true], ['draws', ['a']], ['drive', {}], ['surface', {}]] as const) {
    assert.match(bad({ [name]: value }), new RegExp(`card "splat" has a rewind, and a card with a rewind has no ${name}`), name);
  }
});

test('a card that wraps another stacks one and reaches a post alone', () => {
  const bad = (more: Record<string, unknown>) => instanceProblems(withCards({ wraps: true, ...more })).join('\n');
  assert.deepEqual(instanceProblems(withCards({ wraps: true })), [], 'a well-formed wrapper');
  assert.deepEqual(instanceProblems(withCards({ wraps: true, stack: 1, reaches: ['post'] })), []);
  assert.match(bad({ play: 'use', gimmick: { kind: 'ward', upTo: 'common' } }), /card "splat" wraps a card, and a present is a cast card/);
  assert.match(bad({ stack: 2 }), /card "splat" wraps a card, and a present stacks at most 1/);
  assert.match(bad({ lasts: { unit: 'day', count: 1 } }), /card "splat" wraps a card, and a present has no time up: nothing returns the gift from a box that wears off/);
  assert.match(bad({ reaches: ['post', 'thread'] }), /card "splat" wraps a card, and a card that wraps reaches a post alone/);
  assert.match(bad({ reaches: ['character'] }), /card "splat" wraps a card, and a card that wraps reaches a post alone/);
});

test('the modBots check holds the quiz settings, naming the field', () => {
  const mod = (over: Record<string, unknown>) => settingsProblems({ ...settings, modBots: { ...settings.modBots, ...over } }).join('\n');
  assert.match(mod({ quizQuestionsPerDay: -1 }), /"quizQuestionsPerDay" is not/);
  assert.match(mod({ quizQuestionsPerDay: undefined }), /"quizQuestionsPerDay" is not/);
  assert.match(mod({ quizWriteMinutes: 0 }), /"quizWriteMinutes" is not/);
  assert.match(mod({ quizWriteMinutes: 1.5 }), /"quizWriteMinutes" is not/);
  assert.deepEqual(settingsProblems({ ...settings, modBots: { ...settings.modBots, quizQuestionsPerDay: 0 } }), [], '0 means the bank always');
  assert.match(mod({ concessionsPerDay: -1 }), /"concessionsPerDay" is not/);
  assert.match(mod({ concessionsPerDay: undefined }), /"concessionsPerDay" is not/);
  assert.match(mod({ concessionWriteMinutes: 0 }), /"concessionWriteMinutes" is not/);
  assert.match(mod({ concessionWriteMinutes: 1.5 }), /"concessionWriteMinutes" is not/);
  assert.deepEqual(settingsProblems({ ...settings, modBots: { ...settings.modBots, concessionsPerDay: 0 } }), [], '0 means the stock always');
});

test('a quiz persona\'s quizBrief is at most 300 characters, and the problem names the persona', () => {
  const quiz = (quizBrief: unknown) => withBot({ weakness: { kind: 'quiz', questions: [{ question: 'Q?', choices: ['a', 'b'], answer: 'a' }], quizBrief } as never });
  assert.match(said(quiz('x'.repeat(301))), /"bot-a".*quizBrief.*300 characters/);
  assert.match(said(quiz(7)), /"bot-a".*quizBrief/);
  assert.deepEqual(instanceProblems(quiz('x'.repeat(300))), []);
  assert.deepEqual(instanceProblems(quiz('Ask whether it is on topic.')), []);
});

/** The object at a dotted path of the settings, or undefined where the path leads nowhere. */
const at = (root: unknown, path: string): Record<string, unknown> | undefined => {
  let o: unknown = root;
  for (const k of path.split('.')) o = typeof o === 'object' && o !== null ? (o as Record<string, unknown>)[k] : undefined;
  return typeof o === 'object' && o !== null && !Array.isArray(o) ? (o as Record<string, unknown>) : undefined;
};
const withExtra = (path: string): Settings => {
  const copy = structuredClone(settings) as Settings;
  at(copy, path)!['aFieldFromANewerRelease'] = 1;
  return copy;
};

test('every strict setting in SETTING_FIELDS: one extra field is refused, dropped by name, and the rest passes (2026-11-27, D4)', () => {
  const paths = Object.keys(SETTING_FIELDS).filter((p) => at(settings, p) !== undefined);
  assert.ok(paths.length >= 25, `the table reaches ${paths.length} paths of the valid settings`);
  assert.deepEqual(Object.keys(SETTING_FIELDS).filter((p) => at(settings, p) === undefined), [], 'every entry is a path of the settings');
  for (const path of paths) {
    const given = withExtra(path);
    assert.ok(settingsProblems(given).length > 0, `${path}: an extra field is refused`);
    const { settings: cleaned, dropped } = dropUnknownFields(given);
    assert.deepEqual(dropped, [`${path}.aFieldFromANewerRelease`], path);
    assert.deepEqual(settingsProblems(cleaned), [], `${path}: whole after the drop`);
    assert.deepEqual(cleaned, settings, `${path}: nothing else changed`);
  }
});

test('a key under pool.strengths the code does not know is dropped, and a known one stays', () => {
  const given = structuredClone(settings) as Settings;
  (given.pool.strengths as Record<string, number>).newTrigger = 3;
  const { settings: cleaned, dropped } = dropUnknownFields(given);
  assert.deepEqual(dropped, ['pool.strengths.newTrigger']);
  assert.deepEqual(cleaned.pool.strengths, settings.pool.strengths);
});

test('dropUnknownFields does not change its input, and settings with nothing unknown come back equal and drop nothing', () => {
  const given = withExtra('modBots');
  const before = structuredClone(given);
  dropUnknownFields(given);
  assert.deepEqual(given, before);
  const clean = dropUnknownFields(settings);
  assert.deepEqual(clean.dropped, []);
  assert.deepEqual(clean.settings, settings);
});

test('the economy is not touched: an unknown key in it is no problem and is never dropped', () => {
  const given = { ...settings, economy: { ...settings.economy, 'a.newer.bonus': 3 } };
  const { settings: cleaned, dropped } = dropUnknownFields(given);
  assert.deepEqual(dropped, []);
  assert.deepEqual(cleaned.economy, given.economy);
});

test('a missing field is never filled: a modBots row without quizWriteMinutes still fails after the drop', () => {
  const { quizWriteMinutes: _gone, ...row } = settings.modBots;
  const given = { ...settings, modBots: { ...row, aFieldFromANewerRelease: 1 } } as unknown as Settings;
  const { settings: cleaned, dropped } = dropUnknownFields(given);
  assert.deepEqual(dropped, ['modBots.aFieldFromANewerRelease']);
  assert.match(settingsProblems(cleaned).join('\n'), /"quizWriteMinutes" is not/);
  assert.ok(!('quizWriteMinutes' in cleaned.modBots));
});

test('malformed shapes pass through dropUnknownFields without a throw, drop nothing, and settingsProblems still names them', () => {
  const bad: [string, (c: Record<string, any>) => void][] = [
    ['modBots', (c) => { c.modBots = null; }],
    ['pool', (c) => { c.pool = 'x'; }],
    ['pool.sessions.minutes', (c) => { c.pool.sessions.minutes = 5; }],
    ['pool.strengths', (c) => { c.pool.strengths = []; }],
    ['warnBar.bands', (c) => { c.warnBar.bands = []; }],
    ['cosmetics.events', (c) => { c.cosmetics.events = null; }],
    ['jobGraceMinutes', (c) => { c.jobGraceMinutes = 7; }],
  ];
  for (const [name, mangle] of bad) {
    const given = structuredClone(settings) as Settings;
    mangle(given as unknown as Record<string, any>);
    const out = dropUnknownFields(given);
    assert.deepEqual(out.dropped, [], name);
    assert.deepEqual(out.settings, given, name);
    assert.ok(settingsProblems(out.settings).length > 0, name);
  }
});

test('recap: each factor above 1, every other field a whole number at least 1, and the ceilings', () => {
  const recap = settings.recap;
  const bad = (r: unknown) => settingsProblems({ ...settings, recap: r as never }).join('\n');
  assert.deepEqual(settingsProblems(settings), []);
  for (const f of ['pivotalSiteFactor', 'pivotalCrowdFactor'] as const) {
    assert.match(bad({ ...recap, [f]: 1 }), /setting "recap"/, `${f} 1`);
    assert.match(bad({ ...recap, [f]: '2' }), /setting "recap"/, `${f} string`);
    assert.deepEqual(settingsProblems({ ...settings, recap: { ...recap, [f]: 1.5 } }), [], `${f} 1.5 is a factor`);
  }
  for (const f of ['pivotalCrowdLeast', 'diaryDays', 'itemsMost', 'looseEndsMost', 'changesMost', 'looseEndDays', 'threadsMost', 'postsMost', 'repliesMost'] as const) {
    assert.match(bad({ ...recap, [f]: 0 }), /setting "recap"/, `${f} 0`);
    assert.match(bad({ ...recap, [f]: 1.5 }), /setting "recap"/, `${f} 1.5`);
    assert.deepEqual(settingsProblems({ ...settings, recap: { ...recap, [f]: 1 } }), [], `${f} 1`);
  }
  for (const [f, most] of [['diaryDays', 30], ['looseEndDays', 30], ['itemsMost', 12], ['looseEndsMost', 8], ['changesMost', 10]] as const) {
    assert.match(bad({ ...recap, [f]: most + 1 }), /setting "recap"/, `${f} ${most + 1}`);
    assert.deepEqual(settingsProblems({ ...settings, recap: { ...recap, [f]: most } }), [], `${f} ${most}`);
  }
  const { diaryDays: _d, ...missing } = recap;
  assert.match(bad(missing), /setting "recap"/, 'a missing field');
  for (const v of [null, 'x', [], 5]) assert.match(bad(v), /setting "recap"/);
});

test('the trading settings refuse a value outside their bounds, in their own words (Trading Post, Task 1)', () => {
  const bad = (v: unknown) => settingsProblems({ ...settings, trading: v as typeof settings.trading }).join('\n');
  const ours = (s: Settings) => settingsProblems(s).filter((p) => p.includes('trading'));
  assert.deepEqual(ours(settings), []);
  assert.match(bad({ ...settings.trading, openMost: 0 }), /trading.*"openMost" is not/);
  assert.match(bad({ ...settings.trading, openMost: 51 }), /trading.*"openMost" is not/);
  assert.match(bad({ ...settings.trading, offerHours: 721 }), /trading.*"offerHours" is not/);
  assert.match(bad({ ...settings.trading, offerHours: 0 }), /trading.*"offerHours" is not/);
  assert.match(bad({ ...settings.trading, linesMost: 21 }), /trading.*"linesMost" is not/);
  assert.match(bad({ ...settings.trading, linesMost: 0 }), /trading.*"linesMost" is not/);
  assert.match(bad({ ...settings.trading, copiesMost: 501 }), /trading.*"copiesMost" is not/);
  assert.match(bad({ ...settings.trading, copiesMost: 1.5 }), /trading.*"copiesMost" is not/);
  assert.match(bad({ ...settings.trading, other: 1 }), /trading.*"other" is not one of its fields/);
  assert.match(bad(undefined), /trading/);
  assert.deepEqual(ours({ ...settings, trading: { offerHours: 720, openMost: 50, linesMost: 20, copiesMost: 500 } }), [], 'the top of each range');
  assert.deepEqual(ours({ ...settings, trading: { offerHours: 1, openMost: 1, linesMost: 1, copiesMost: 1 } }), [], 'the bottom of each range');
  const { trading: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "trading" is missing/);
});

test('offeredReactions leaves out the retired kinds, in list order, as the same objects', () => {
  const [fire] = good.reactions;
  const old = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative' as const, retired: true as const };
  const reactions = [fire!, old];
  assert.equal(offeredReactions({ reactions })[0], fire);
  assert.equal(offeredReactions({ reactions }).length, 1);
  assert.deepEqual(offeredReactions({ reactions: [old] }), []);
});

test('a reaction whose retired is not true is a problem, and a retired kind is still checked like any other', () => {
  const old = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative' as const, retired: true as const };
  const withOld = (r: unknown) => ({ ...good, reactions: [...good.reactions, r] }) as unknown as Instance;
  assert.deepEqual(instanceProblems(withOld(old)).filter((p) => p.includes('old-hat')), []);
  assert.ok(instanceProblems(withOld({ ...old, retired: 'yes' })).includes('reaction "old-hat" has retired "yes"; retired is true or left out'));
  assert.ok(instanceProblems(withOld({ ...old, retired: false })).includes('reaction "old-hat" has retired false; retired is true or left out'));
  assert.match(instanceProblems(withOld({ ...old, emoji: '🔥' })).join('\n'), /emoji "🔥" is used twice/);
  assert.match(instanceProblems(withOld({ ...old, key: 'x-1f3a9' })).join('\n'), /reaction key "x-1f3a9" starts with x-/);
  assert.match(instanceProblems(withOld({ ...old, quadrant: 'lukewarm' })).join('\n'), /reaction "old-hat" has no quadrant/);
});

test('an earn naming a retired reaction is a problem; naming a live one is not', () => {
  const old = { key: 'old-hat', emoji: '🎩', quadrant: 'boredNegative' as const, retired: true as const };
  const lasts = { unit: 'day', count: 1 };
  const use = (reactions: string[]) => instanceProblems({ ...withCards({ play: 'use', lasts, gimmick: { kind: 'earn', reactions, by: 0.5 } }), reactions: [...good.reactions, old] }).join('\n');
  assert.match(use(['old-hat']), /card "splat" has an earn naming the reaction "old-hat", which is retired/);
  assert.doesNotMatch(use(['fire']), /retired/);
});

// ---- server-only content (types.ts ServerContent) ----

const calEntry = (over: Record<string, unknown> = {}) => ({ day: '12-18', year: 2001, kind: 'event' as const, names: ['Sega'], line: 'Something happened.', source: 'Wikipedia: 2001 in video games', ...over });

test('server content with no calendar has no problem', () => {
  assert.deepEqual(serverContentProblems({}), []);
});

test('server content with a well-formed calendar has no problem', () => {
  assert.deepEqual(serverContentProblems({ calendar: { memorialYears: 10, entries: [calEntry()] } }), []);
});

test('server content whose calendar has a bad entry names the entry', () => {
  const problems = serverContentProblems({ calendar: { memorialYears: 10, entries: [calEntry(), calEntry({ day: '02-30', line: 'Other.' })] } });
  assert.ok(problems.some((p) => /calendar entry 1/.test(p)), problems.join('\n'));
});

test('server content whose calendar is not an object, or has a bad memorialYears, has a problem', () => {
  assert.ok(serverContentProblems({ calendar: 5 as never }).length >= 1);
  assert.ok(serverContentProblems({ calendar: { memorialYears: 101, entries: [calEntry()] } }).length >= 1);
});

test('server content that is not an object is a problem, never a throw', () => {
  for (const bad of [null, undefined, 5, 'x']) assert.ok(serverContentProblems(bad as never).length >= 1, String(bad));
});

test('an instance no longer carries a calendar in its system content', () => {
  assert.deepEqual(instanceProblems({ ...good, system: { ...good.system, calendar: 5 } as never }).filter((p) => /calendar/.test(p)), []);
});

// The one-account settings (plan Task 3): `door` and `linkSignals` are optional; given, every field is required and a stray key is a problem.
import { DEFAULT_DOOR, DEFAULT_LINK_SIGNALS, OPTIONAL_SETTINGS, SETTING_KEYS, doorOf, linkSignalsOf, writePiecesOf } from './instance.ts';

test('SETTING_KEYS is every setting, the optional ones among them; only the optional ones go unreported when absent', () => {
  assert.ok(SETTING_KEYS.includes('door') && SETTING_KEYS.includes('linkSignals'));
  for (const k of OPTIONAL_SETTINGS) assert.ok(SETTING_KEYS.includes(k), k);
  const missing = settingsProblems({} as Settings).map((p) => /^setting "([A-Za-z]+)" is missing$/u.exec(p)?.[1]).filter((k): k is string => !!k);
  assert.deepEqual([...missing, ...OPTIONAL_SETTINGS].sort(), [...SETTING_KEYS].sort());
});

const { door: _fixtureDoor, linkSignals: _fixtureSignals, ...bareSettings } = settings;
const oneAccountSettings = (over: Record<string, unknown>) => settingsProblems({ ...bareSettings, ...over } as unknown as Settings);
const goodDoor = { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true };
const goodSignals = { votes: 10, days: 14, share: 0.5, networkDays: 30 };

test('the two settings are optional: absent, a whole instance has no problems about them', () => {
  assert.deepEqual(oneAccountSettings({}).filter((p) => /\b(door|linkSignals)\b/u.test(p)), []);
  assert.deepEqual(oneAccountSettings({ door: goodDoor, linkSignals: goodSignals }).filter((p) => /\b(door|linkSignals)\b/u.test(p)), []);
});

test('door.ipHeader: null, or 1 to 64 lowercase letters, digits and hyphens', () => {
  const problemsFor = (ipHeader: unknown) => oneAccountSettings({ door: { ...goodDoor, ipHeader } }).filter((p) => /\bdoor\b/u.test(p));
  for (const ok of [null, 'cf-connecting-ip', 'x', 'x-real-ip-2', 'a'.repeat(64)]) assert.deepEqual(problemsFor(ok), [], `ok ${JSON.stringify(ok)}`);
  for (const bad of ['CF-Connecting-IP', '', 'x forwarded', 'a'.repeat(65), 'x_real', 'x.y', 7, undefined]) assert.notDeepEqual(problemsFor(bad), [], `bad ${JSON.stringify(bad)}`);
});

test('door numbers: perIp and perAddress whole 1 to 1000; minSeconds whole 0 to 60; throwaway boolean', () => {
  const problemsFor = (over: Record<string, unknown>) => oneAccountSettings({ door: { ...goodDoor, ...over } }).filter((p) => /\bdoor\b/u.test(p));
  for (const k of ['perIp', 'perAddress']) {
    assert.deepEqual(problemsFor({ [k]: 1 }), []);
    assert.deepEqual(problemsFor({ [k]: 1000 }), []);
    for (const bad of [0, 1001, 1.5, '3', null]) assert.notDeepEqual(problemsFor({ [k]: bad }), [], `${k} ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(problemsFor({ minSeconds: 0 }), []);
  assert.deepEqual(problemsFor({ minSeconds: 60 }), []);
  for (const bad of [-1, 61, 2.5, '2']) assert.notDeepEqual(problemsFor({ minSeconds: bad }), [], `minSeconds ${JSON.stringify(bad)}`);
  assert.deepEqual(problemsFor({ throwaway: false }), []);
  for (const bad of ['yes', 1, null]) assert.notDeepEqual(problemsFor({ throwaway: bad }), [], `throwaway ${JSON.stringify(bad)}`);
});

test('door: a stray key is a problem, and every field is required', () => {
  const problemsFor = (door: unknown) => oneAccountSettings({ door }).filter((p) => /\bdoor\b/u.test(p));
  assert.notDeepEqual(problemsFor({ ...goodDoor, extra: 1 }), [], 'door.extra');
  for (const k of Object.keys(goodDoor)) {
    const rest = Object.fromEntries(Object.entries(goodDoor).filter(([x]) => x !== k));
    assert.notDeepEqual(problemsFor(rest), [], `door without ${k}`);
  }
  assert.notDeepEqual(problemsFor(null), [], 'null door');
  assert.notDeepEqual(problemsFor('open'), [], 'string door');
});

test('linkSignals numbers: votes whole 1 to 10000; days and networkDays whole 1 to 365; share above 0 and at most 1', () => {
  const problemsFor = (over: Record<string, unknown>) => oneAccountSettings({ linkSignals: { ...goodSignals, ...over } }).filter((p) => /\blinkSignals\b/u.test(p));
  assert.deepEqual(problemsFor({ votes: 1 }), []);
  assert.deepEqual(problemsFor({ votes: 10000 }), []);
  for (const bad of [0, 10001, 1.5, '10']) assert.notDeepEqual(problemsFor({ votes: bad }), [], `votes ${JSON.stringify(bad)}`);
  for (const k of ['days', 'networkDays']) {
    assert.deepEqual(problemsFor({ [k]: 1 }), []);
    assert.deepEqual(problemsFor({ [k]: 365 }), []);
    for (const bad of [0, 366, 1.5, '14']) assert.notDeepEqual(problemsFor({ [k]: bad }), [], `${k} ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(problemsFor({ share: 1 }), []);
  for (const bad of [0, 1.01, -0.5, '0.5']) assert.notDeepEqual(problemsFor({ share: bad }), [], `share ${JSON.stringify(bad)}`);
});

test('linkSignals: a stray key is a problem, and every field is required', () => {
  const problemsFor = (linkSignals: unknown) => oneAccountSettings({ linkSignals }).filter((p) => /\blinkSignals\b/u.test(p));
  assert.notDeepEqual(problemsFor({ ...goodSignals, extra: 1 }), [], 'linkSignals.extra');
  for (const k of Object.keys(goodSignals)) {
    const rest = Object.fromEntries(Object.entries(goodSignals).filter(([x]) => x !== k));
    assert.notDeepEqual(problemsFor(rest), [], `linkSignals without ${k}`);
  }
  assert.notDeepEqual(problemsFor(null), [], 'null linkSignals');
});

test('doorOf and linkSignalsOf: the default where absent, the setting where given', () => {
  assert.deepEqual(DEFAULT_DOOR, { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true });
  assert.deepEqual(DEFAULT_LINK_SIGNALS, { votes: 10, days: 14, share: 0.5, networkDays: 30 });
  assert.deepEqual(doorOf({ ...bareSettings } as Settings), DEFAULT_DOOR);
  assert.deepEqual(linkSignalsOf({ ...bareSettings } as Settings), DEFAULT_LINK_SIGNALS);
  const tuned = { ...goodDoor, ipHeader: null, perIp: 4 };
  assert.deepEqual(doorOf({ ...bareSettings, door: tuned } as Settings), tuned);
  const tunedSignals = { ...goodSignals, votes: 3 };
  assert.deepEqual(linkSignalsOf({ ...bareSettings, linkSignals: tunedSignals } as Settings), tunedSignals);
});

test('a piece\'s size and the quiet time are optional, held to their ranges, and read through writePiecesOf', () => {
  for (const [key, least, most] of [['cardWritePieceTokens', 16, 256], ['cardWriteQuietSeconds', 60, 3600]] as const) {
    const problems = (v: unknown) => settingsProblems({ ...settings, [key]: v } as unknown as Settings);
    assert.ok(OPTIONAL_SETTINGS.includes(key), key);
    for (const v of [least - 1, most + 1, least + 0.5, String(least), null]) assert.match(problems(v).join(), new RegExp(`^setting "${key}" is `), `${key} = ${v}`);
    for (const v of [least, most, undefined]) assert.deepEqual(problems(v), [], `${key} = ${v}`);
  }
  assert.deepEqual(writePiecesOf({ ...bareSettings } as Settings), { tokens: 75, quietSeconds: 300 });
  assert.deepEqual(writePiecesOf({ ...bareSettings, cardWritePieceTokens: 16, cardWriteQuietSeconds: 60 } as Settings), { tokens: 16, quietSeconds: 60 });
});

test('warmConnections is optional, and a whole number from 0 to 10 when given', () => {
  const problems = (v: unknown) => settingsProblems({ ...settings, warmConnections: v } as unknown as Settings);
  assert.ok(OPTIONAL_SETTINGS.includes('warmConnections'));
  for (const v of [undefined, 0, 2, 10]) assert.deepEqual(problems(v), [], `warmConnections = ${v}`);
  for (const v of [-1, 11, 1.5, '2', null, true, {}, []]) {
    assert.deepEqual(problems(v), [`setting "warmConnections" is ${JSON.stringify(v)}; it must be a whole number from 0 to 10`], `warmConnections = ${JSON.stringify(v)}`);
  }
});

test('system.pitchSourceLine: left out is no problem; one line of at most 80 characters with {url} once and no other token is', () => {
  const only = (i: Instance) => instanceProblems(i).filter((p) => p.includes('system.pitchSourceLine'));
  assert.deepEqual(only(withSystem({})), []);
  for (const ok of ['Source: {url}', '{url}', 'x'.repeat(75) + '{url}']) assert.deepEqual(only(withSystem({ pitchSourceLine: ok })), [], ok);
  for (const bad of [5, null, '', 'Source:', '{board}', '{url} and {url}', 'Source: {url} {board}', 'Source:\n{url}', 'x'.repeat(76) + '{url}']) {
    assert.equal(only(withSystem({ pitchSourceLine: bad as never })).length, 1, String(bad));
  }
});

test('a roster persona\'s length is checked: one line of at most 80 characters, and a most from 100 to the engine\'s bound', () => {
  const withLength = (length: unknown) => instanceProblems({ ...good, system: { ...good.system, roster: [{ ...boss, length } as never, bot] } }).filter((p) => p.includes(`"${boss.key}"`) && p.includes('length'));
  for (const ok of [undefined, { usual: 'a line or two', most: 300 }, { usual: 'x'.repeat(80), most: 100 }, { usual: 'memo', most: CHATTER_WORDS_MOST }]) assert.deepEqual(withLength(ok), [], JSON.stringify(ok));
  for (const usual of ['', '  ', 'x'.repeat(81), 'a\nb', 'a\rb', 5, null, undefined]) assert.ok(withLength({ usual, most: 300 }).length >= 1, JSON.stringify(usual));
  for (const most of [99, 0, CHATTER_WORDS_MOST + 1, 300.5, '300', Number.NaN, null, undefined]) assert.ok(withLength({ usual: 'a line', most }).length >= 1, JSON.stringify(most));
  for (const length of [null, 'x', 300, {}, ['a line or two', 300]]) assert.ok(withLength(length).length >= 1, JSON.stringify(length));
  assert.ok(withLength({ usual: 'a line', most: -300 }).length >= 1);
});

test('only the persona whose length fails is named, and a good length leaves the instance whole', () => {
  const withBoss = (length: unknown) => instanceProblems({ ...good, system: { ...good.system, roster: [{ ...boss, length } as never, bot] } });
  const problems = withBoss({ usual: '', most: 300 });
  assert.equal(problems.length, 1);
  assert.ok(problems[0]!.includes(`"${boss.key}"`) && !problems[0]!.includes(bot.key));
  assert.deepEqual(withBoss({ usual: 'a line or two', most: 300 }), []);
});

test('a persona\'s length is held to the engine\'s bound, whatever the instance\'s postMaxLength', () => {
  const problems = instanceProblems({ ...good, settings: { ...good.settings, postMaxLength: 150 }, system: { ...good.system, roster: [{ ...boss, length: { usual: 'a memo', most: 700 } } as never, bot] } });
  assert.deepEqual(problems.filter((p) => p.includes('length')), []);
});

test('the Banlist\'s two lines for a duel are needed where a duel card and a Banlist meet, and are held to their tokens and their one linked post wherever they are', () => {
  const banlist = { banlistThreadTitle: 'Season {season}: Banlist', banlistEntry: '{character} {days} {rule} [url={post}]The post[/url]' };
  const lost = '{character} {days} {card} {against} {amount} {againstAmount} [url={post}]The post[/url]';
  const duelCard = { ...good.cards[0]!, key: 'face-off', duel: { banDays: 3, restDays: 7 } };
  const said2 = (copy: Record<string, unknown>, duels: boolean) => instanceProblems({ ...good, cards: duels ? [...good.cards, duelCard] : good.cards, copy: { ...good.copy, ...banlist, ...copy } } as unknown as Instance).filter((p) => p.includes('banlist')).join('\n');
  assert.equal(said2({ banlistDuelLost: lost, banlistDuelTied: lost }, true), '');
  assert.match(said2({}, true), /no copy for banlistDuelLost[\s\S]*no copy for banlistDuelTied/);
  assert.equal(said2({}, false), '', 'no duel card needs neither');
  // Present is checked, duel card or not.
  assert.match(said2({ banlistDuelTied: '{rule} [url={post}]x[/url]' }, false), /banlistDuelTied uses \{rule\}[\s\S]*may use \{character\}, \{days\}, \{card\}, \{against\}, \{amount\}, \{againstAmount\} and \{post\}/);
  assert.match(said2({ banlistDuelLost: ' ' }, false), /no copy for banlistDuelLost/);
  assert.match(said2({ banlistDuelLost: '{post}' }, false), /banlistDuelLost does not link the post/);
});

test('the pound settings refuse a value outside their bounds, in their own words (The Pound, Task 1)', () => {
  const bad = (v: unknown) => settingsProblems({ ...settings, pound: v as typeof settings.pound }).join('\n');
  const bounds = { letterPrice: [1, 10000], fileHours: [1, 720], staleHours: [1, 720], lettersMost: [2, 20], rulingsPerDay: [0, 1000] } as const;
  for (const [field, [least, most]] of Object.entries(bounds)) {
    for (const n of [least, most]) assert.equal(bad({ ...settings.pound, [field]: n }), '', `${field} ${n}`);
    for (const n of [least - 1, most + 1, least + 0.5, Number.POSITIVE_INFINITY, String(least), null]) {
      assert.match(bad({ ...settings.pound, [field]: n }), new RegExp(`pound.*"${field}" is not`), `${field} ${n}`);
    }
  }
  assert.match(bad({ ...settings.pound, other: 1 }), /pound.*"other" is not one of its fields/);
  assert.match(bad(null), /setting "pound"/);
  const { pound: _gone, ...without } = settings;
  assert.match(settingsProblems(without as Settings).join('\n'), /setting "pound" is missing/);
});

const agency = { key: 'the-desk', name: 'The Desk', tagline: '', selfPrompt: 'You run an adoption desk.' };
const assigned = (change: Record<string, unknown>, adoption = 'agency') => said(withSystem({ duties: { ...system.duties, adoption }, agency, ...change } as Partial<SystemContent>));

test('the adoption duty is the Boss\'s or the agency\'s, and the agency has no other (The Pound, Task 1)', () => {
  assert.equal(assigned({}), '');
  assert.equal(assigned({}, 'boss'), '');
  for (const who of ['filer', 'beat', 'bot-a']) assert.match(assigned({}, who), /duty "adoption" is assigned to "/, who);
  assert.match(assigned({ agency: undefined }), /duty "adoption" is assigned to "agency".*\(system\.agency\)/);
  assert.match(assigned({ duties: { ...system.duties, adoption: 'boss', recap: 'agency' } }), /duty "recap" is assigned to "agency"/);
});

test('an agency that is not whole is a problem and never a throw', () => {
  for (const given of [null, 'the-desk', 5, []]) assert.match(assigned({ agency: given }), /system\.agency is not/, JSON.stringify(given));
  assert.match(assigned({ agency: {} }), /the agency has no name/);
  assert.match(assigned({ agency: {} }), /the agency's key/);
  assert.match(assigned({ agency: {} }), /the agency tagline is not text/);
  assert.match(assigned({ agency: {} }), /the agency has no selfPrompt/);
  assert.match(assigned({ agency: { key: 1, name: 2, tagline: 3, selfPrompt: 4 } }), /the agency's key/);
  for (const key of ['boss-a', 'bot-a', 'developer', 'anonymous', 'the--desk', '1desk']) assert.match(assigned({ agency: { ...agency, key } }), /the agency's key/, key);
  assert.equal(assigned({ agency: { ...agency, key: 'desk-2' } }), '');
});

test('adoption lines are two lines, each on one line of 1 to 280 characters', () => {
  const lines = { placed: 'Signed.', nobody: 'No one.' };
  assert.equal(assigned({ adoptionLines: lines }), '');
  for (const given of [null, 'Signed.', []]) assert.match(assigned({ adoptionLines: given }), /system\.adoptionLines/, JSON.stringify(given));
  for (const bad of [undefined, 5, '   ', 'a\rb', 'a\u2028b', 'z'.repeat(281)]) {
    assert.match(assigned({ adoptionLines: { ...lines, nobody: bad } }), /system\.adoptionLines\.nobody/, JSON.stringify(bad));
  }
});

test('a roster persona\'s announcing is text of at most ANNOUNCING_MOST characters that is not blank', () => {
  const problems = (announcing: unknown) => instanceProblems({ ...good, system: { ...good.system, roster: [{ ...boss, announcing } as never, bot] } }).filter((p) => p.includes('announcing'));
  assert.deepEqual(problems('a'.repeat(ANNOUNCING_MOST)), []);
  assert.equal(problems('a'.repeat(ANNOUNCING_MOST + 1)).length, 1);
  assert.equal(problems(' ').length, 1);
  assert.equal(problems(null).length, 1);
});

test('the pound waits may be left out, and hold either wait or both, each a span of at most 60 days (the two waits, Task 1)', () => {
  const problems = (v: unknown) => settingsProblems({ ...settings, poundWaits: v as Settings['poundWaits'] }).filter((p) => p.includes('poundWaits')).join('\n');
  const { poundWaits: _gone, ...without } = settings;
  assert.deepEqual(settingsProblems(without as Settings).filter((p) => p.includes('poundWaits')), []);
  assert.ok(OPTIONAL_SETTINGS.includes('poundWaits'));
  for (const good of [{}, { takeBack: undefined }, { takeBack: { unit: 'hour', count: 1000 } }, { giveUp: { unit: 'day', count: 60 } }, { takeBack: { unit: 'week', count: 8 }, giveUp: { unit: 'day', count: 1 } }]) {
    assert.equal(problems(good), '', JSON.stringify(good));
  }
  for (const wait of ['takeBack', 'giveUp']) {
    for (const bad of [null, { unit: 'hour', count: 1001 }, { unit: 'day', count: 61 }, { unit: 'week', count: 9 }, { unit: 'month', count: 1 }, { unit: 'day', count: 0 }]) {
      assert.match(problems({ [wait]: bad }), new RegExp(`setting "poundWaits".*at most 1000 hours, 60 days or 8 weeks; "${wait}" is not$`), `${wait} ${JSON.stringify(bad)}`);
    }
  }
  assert.match(problems({ other: 1 }), /takeBack \(how long after a character is given up.*"other" is not one of its fields$/);
  for (const group of [null, 5, 'x', []]) assert.match(problems(group), /it must be an object giving takeBack .* 8 weeks$/, JSON.stringify(group));
  assert.deepEqual(SETTING_FIELDS.poundWaits, ['takeBack', 'giveUp']);
  assert.deepEqual(dropUnknownFields({ ...settings, poundWaits: { takeBack: { unit: 'day', count: 1 }, later: 1 } as Settings['poundWaits'] }).dropped, ['poundWaits.later']);
});

test('the Aura multiplier may be left out, and holds exactly its five fields, each in its bounds (the Aura multiplier, Task 1)', () => {
  const good = { reactionsPerPost: 4, days: 7, typicalPosts: 10, least: 0.25, most: 3 };
  const problems = (v: unknown) => settingsProblems({ ...settings, auraMultiplier: v as Settings['auraMultiplier'] }).filter((p) => p.includes('auraMultiplier')).join('\n');
  const { auraMultiplier: _gone, ...without } = settings;
  assert.deepEqual(settingsProblems(without as Settings).filter((p) => p.includes('auraMultiplier')), []);
  assert.ok(OPTIONAL_SETTINGS.includes('auraMultiplier'));
  assert.equal(problems(good), '');
  for (const field of Object.keys(good)) {
    for (const bad of [0, -1, '1', null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.match(problems({ ...good, [field]: bad }), new RegExp(`setting "auraMultiplier".*, and no other field; "${field}" is not$`), `${field} ${String(bad)}`);
    }
  }
  // Every step of 0.05, written as a decimal, is one: the arithmetic on a double is off by a little for many of them.
  const step = (k: number) => Number((k * 0.05).toFixed(2));
  for (let k = 1; k <= 20; k++) assert.equal(problems({ ...good, least: step(k) }), '', `least ${step(k)}`);
  for (let k = 20; k <= 200; k++) assert.equal(problems({ ...good, most: step(k) }), '', `most ${step(k)}`);
  assert.match(problems({ ...good, least: 0.1 + 0.2 }), /"least" is not$/);
  assert.match(problems({ ...good, later: 1 }), /reactionsPerPost \(.*"later" is not one of its fields$/);
  for (const group of [null, 5, 'x', []]) assert.match(problems(group), /it must be an object giving reactionsPerPost .* and no other field$/, JSON.stringify(group));
  assert.deepEqual(SETTING_FIELDS.auraMultiplier, Object.keys(good));
  assert.deepEqual(dropUnknownFields({ ...settings, auraMultiplier: { ...good, later: 1 } as Settings['auraMultiplier'] }).dropped, ['auraMultiplier.later']);
});

test('a persona\'s ignores is a line of at most 300 characters', () => {
  const passing = (ignores: unknown) => said(withBot({ ignores } as never));
  for (const fine of [undefined, 'Whoever is rude.', 'x'.repeat(300)]) assert.equal(passing(fine), '', JSON.stringify(fine));
  for (const bad of ['', '   ', 'x'.repeat(301), 5, null]) assert.match(passing(bad), /persona "bot-a" has an ignores that is not a line of at most 300 characters/, JSON.stringify(bad));
});

test('a persona\'s pace is held by paceProblem, and its sentence is what the check says', () => {
  const paced = (p: unknown) => said(withBot({ pace: p } as never));
  assert.equal(paced(undefined), '');
  assert.equal(paced({ least: 0, most: 30 }), '');
  assert.match(paced({ least: 5, most: 4 }), /persona "bot-a" has a pace that fails: it is \{ least, most \}/);
  assert.match(paced({ least: 1, most: 4, mean: 2 }), /"mean" is not one of its fields/);
  assert.match(paced(null), /persona "bot-a" has a pace that fails/);
});

const CUP = { name: 'cup', colors: { a: '#000000' }, rows: ['a'], about: 'a cup' };
const withDrawing = (drawing: unknown) => said(withSystem({ drawing: drawing as never }));
const withSprite = (change: Record<string, unknown>) => withDrawing({ sprites: [{ ...CUP, ...change }] });

test('an instance\'s sprites are held to spriteProblems at 64 pixels a side, each problem naming the sprite', () => {
  const square = (side: number) => Array<string>(side).fill('a'.repeat(side));
  assert.equal(said(withSystem({})), '');
  assert.equal(withDrawing({ sprites: [] }), '');
  assert.equal(withSprite({ rows: square(64) }), '');
  assert.equal(withSprite({ rows: ['a'.repeat(65)] }), 'system.drawing\'s sprite "cup": a row is longer than 64');
  assert.equal(withSprite({ rows: Array<string>(65).fill('a') }), 'system.drawing\'s sprite "cup": it is taller than 64 rows');
  assert.equal(withSprite({ rows: ['z'] }), 'system.drawing\'s sprite "cup": the letter "z" has no color');
});

test('two sprites of one name are named, whatever their case', () => {
  assert.equal(withDrawing({ sprites: [CUP, { ...CUP, name: 'CUP' }] }), 'system.drawing has two sprites named "cup"');
});

test('a sprite\'s about is 1 to 120 characters', () => {
  assert.equal(withSprite({ about: 'x'.repeat(120) }), '');
  for (const about of [undefined, null, 5, '', '  ', 'x'.repeat(121)]) {
    assert.equal(withSprite({ about }), 'system.drawing\'s sprite "cup" has an about that is not text of 1 to 120 characters', JSON.stringify(about));
  }
});

test('a sprite\'s credit may be left out, and is one line of 1 to 80 characters with no bracket', () => {
  for (const credit of [undefined, 'x'.repeat(80)]) assert.equal(withSprite({ credit }), '', JSON.stringify(credit));
  for (const credit of [null, 5, '', '  ', 'x'.repeat(81), 'one\ntwo', 'one\rtwo', 'one\u2028two', 'one\u2029two', 'one\u0085two', 'one\vtwo', 'one\ftwo', 'a [b', 'a] b']) {
    assert.equal(withSprite({ credit }), 'system.drawing\'s sprite "cup" has a credit that is not one line of 1 to 80 characters with no [ or ]', JSON.stringify(credit));
  }
});

test('a drawing that is not a list of sprites is named and does not throw', () => {
  for (const drawing of [null, 5, 'x', [], {}, { sprites: null }, { sprites: 'cup' }]) {
    assert.equal(withDrawing(drawing), 'system.drawing is not { sprites }, a list of ready-made sprites', JSON.stringify(drawing));
  }
  for (const sprite of [null, 5, 'cup', []]) assert.match(withDrawing({ sprites: [CUP, sprite] }), /^system\.drawing's sprite number 2 /m, JSON.stringify(sprite));
});

test('a persona\'s draws is at most 400 characters that are not blank', () => {
  const drawing = (draws: unknown) => said(withBot({ draws } as never));
  for (const fine of [undefined, 'Doodles.', 'x'.repeat(400)]) assert.equal(drawing(fine), '', JSON.stringify(fine));
  for (const bad of ['', '   ', 'x'.repeat(401), 5, null, ['x']]) assert.equal(drawing(bad), 'persona "bot-a" has a draws that is not text of 1 to 400 characters', JSON.stringify(bad));
});
