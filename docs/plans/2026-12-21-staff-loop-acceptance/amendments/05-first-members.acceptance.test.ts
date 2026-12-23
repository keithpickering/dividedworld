import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { instanceSeed } from '../../supabase/functions/_shared/seed.ts';

// The instance is the engine's own and is written out here: an acceptance test under engine/ may not import an instance (tools/check-engine-boundary.mjs),
// and reaches only its task's boundary, so the whole instance below is a literal with a Boss and two staff, none of Divided World's content (the same one engine/rules/test-instance.ts holds).
type Instance = Parameters<typeof instanceProblems>[0];
const STOCK_LINE_KEYS = ['moveLanded', 'moveMet', 'moveExpired', 'moveReversed', 'moveSuperseded', 'moveUnmet', 'moveOverturned', 'bossFarewell', 'bossArrival', 'boardDescription', 'ruleSet', 'visitArrived', 'visitFiled', 'reportDismissed', 'reportBackfired', 'appealOverturned', 'appealUpheld', 'appealReduced', 'appealIncreased', 'requestGranted', 'requestRefused', 'requestLapsed', 'banEntry'] as const;
const testGroups = {
  ladder: [{ key: 'members', name: 'Members', color: '#7a7a7a', when: { kind: 'default' } }, { key: 'staff', name: 'Test Cores', color: '#d4a017', when: { kind: 'staff' } }],
  conferred: [
    { key: 'trialMembers', name: 'Trial Members', badge: 'Trial Member', color: '#d2691e', stripe: true, tone: 'punishment' },
    { key: 'teachersPet', name: 'Teacher\'s Pet', color: '#c2408f', tone: 'favor' },
  ],
};
const settings = {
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
  pronouns: { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false },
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
const personaLines = Object.fromEntries(STOCK_LINE_KEYS.map((k) => [k, ['A line.']])) as unknown;
const boss = { key: 'boss-a', name: 'Boss A', title: 'The Boss', signature: 'Hi.', selfPrompt: 'You are a boss.', stockLines: personaLines, ...bossFields, ...botFields };
const bot = { key: 'bot-a', name: 'Bot A', title: 'Hall monitor', signature: 'Walk.', selfPrompt: 'You are a bot.', stockLines: personaLines, ...bossFields, ...botFields };
const bot2 = { key: 'bot-b', name: 'Bot B', title: 'Lunch monitor', signature: 'Eat.', selfPrompt: 'You are another bot.', stockLines: personaLines, ...bossFields, ...botFields };

const system = {
  roster: [boss, bot, bot2],
  firstBoss: 'boss-a',
  firstStaff: ['bot-a', 'bot-b'],
  duties: { meeting: 'boss', standingOrderLine: 'boss', microEvent: 'boss', renameJudge: 'boss', appeal: 'beat', chatter: 'boss', filing: 'beat', reportJudge: 'beat', patrolJudge: 'beat', apologyJudge: 'beat', conversation: 'boss', roster: 'boss', quizQuestion: 'filer', concession: 'filer', banEntry: 'filer', recap: 'boss', adoption: 'boss' },
  stockLines: Object.fromEntries(STOCK_LINE_KEYS.map((k) => [k, ['A line.']])) as unknown,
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
] as unknown;

const testInstance = {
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
const instance = testInstance as unknown as Instance;

// The staff loop, Task 5 (docs/plans/2026-12-21-staff-loop-plan.md): `system.firstMembers`, its check and the seed's payload.
// `firstMembers` is written through a cast, so the file type-checks on a base whose SystemContent has no such field.
//
// The test instance's three personas are the first Boss and the two first staff, so the cases that need a persona listed in neither take a copy of the third under a key of its own.
// Not decided by the Spec, so not asserted: how many problems a key that breaks two of the rules at once (not in the roster is one; being firstBoss and also in firstStaff is two different keys) gives;
// the words of a problem beyond that they name `firstMembers`; whether an empty list is a problem (it is taken as no one); a list that is not an array.

const roster = instance.system.roster;
const EXTRA = 'extra';
const extra = { ...roster[2]!, key: EXTRA, name: 'Extra One' };
const withExtra = { ...instance, system: { ...instance.system, roster: [...roster, extra] } } as typeof instance;
const { firstBoss } = instance.system;
const staffKey = instance.system.firstStaff[0]!;

const withMembers = (list: unknown, base: typeof instance = withExtra): typeof instance =>
  ({ ...base, system: { ...base.system, ...(list === undefined ? {} : { firstMembers: list }) } }) as typeof instance;
const about = (i: typeof instance) => instanceProblems(i).filter((p) => p.includes('firstMembers'));
const conduct = { version: 1, sections: [] };
const membersOfSeed = (i: typeof instance) => (instanceSeed(i, conduct).system as unknown as { firstMembers?: unknown }).firstMembers;

test('[holds] an instance with no firstMembers has no problem for it, and neither has one that lists a persona in neither list', () => {
  assert.deepEqual(instanceProblems(instance), []);
  assert.deepEqual(instanceProblems(withExtra), []);
  assert.deepEqual(about(withMembers(undefined)), []);
  assert.deepEqual(about(withMembers([EXTRA])), [], 'a roster persona that is neither the Boss nor on staff is a fine member');
  assert.deepEqual(instanceProblems(withMembers([EXTRA])), []);
});

test('a firstMembers key that is not in the roster is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, 'ghost']));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes('ghost'), problems[0]);
  assert.deepEqual(about(withMembers([EXTRA])), [], 'with the same list but the ghost, none');
});

test('a firstMembers key that is firstBoss is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, firstBoss]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(firstBoss), problems[0]);
});

test('a firstMembers key that is also in firstStaff is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, staffKey]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(staffKey), problems[0]);
});

test('a firstMembers key that appears twice is one problem naming firstMembers and the key', () => {
  const problems = about(withMembers([EXTRA, EXTRA]));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes(EXTRA), problems[0]);
});

test('each bad key is its own problem: a ghost, the Boss and a staff key together are three', () => {
  const problems = about(withMembers(['ghost', firstBoss, staffKey, EXTRA]));
  assert.equal(problems.length, 3, problems.join('\n'));
});

test('the seed\'s payload holds system.firstMembers: the instance\'s list, or []', () => {
  assert.deepEqual(membersOfSeed(withMembers([EXTRA])), [EXTRA]);
  assert.deepEqual(membersOfSeed(withMembers(undefined)), []);
  assert.deepEqual(membersOfSeed(instance), []);
});

test('[holds] the seed\'s payload keeps firstStaff and firstBoss as the instance gives them', () => {
  const { system } = instanceSeed(withMembers([EXTRA]), conduct);
  assert.deepEqual(system.firstStaff, [...instance.system.firstStaff]);
  assert.equal(system.firstBoss, firstBoss);
  assert.deepEqual(system.staff.map((s) => s.key), [...roster.map((p) => p.key), EXTRA]);
});
