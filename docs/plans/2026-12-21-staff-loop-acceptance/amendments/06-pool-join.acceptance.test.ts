import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as poolModule from './pool.ts';
import { chatterPrompt, type ChatterInput } from './chatter.ts';
import { settingsProblems } from '../rules/instance.ts';

// The staff loop, Task 4 (docs/plans/2026-12-21-staff-loop-plan.md): the pull on a core outside a chain: `joinOdds`, `joiners`, `CHAIN_STRENGTH`, the `chain` trigger's strength in `pick`,
// its reason in the prompt and its setting. The new exports are read through the module's namespace, so the file type-checks on a base without them (a trigger of `chain` is not a PoolTrigger
// there, and is written with a cast); each case then fails on its assertion that the export exists. (`pick` already scores a trigger by `strengths[trigger]`, so the two cases of it that give a strength are `[holds]`; only the default is new.)
//
// Not decided by the Spec, so not asserted: the order of the candidates `joiners` returns; whether a persona whose office is boss, mod or member but that has no character in `ctx.characters` can be
// locked out (no case here has one); what `joiners` does with two chains of a thread that are the same post; the prompt of a re-aimed `chain` pick (a `chain` candidate is never re-aimed).

type Pool = typeof poolModule & {
  joinOdds?: (depth: number, keep: number) => number;
  joiners?: (chains: readonly poolModule.Chain[], roster: readonly { key: string }[], ctx: poolModule.PoolContext, keep: number, day: string) => poolModule.Candidate[];
  CHAIN_STRENGTH?: number;
};
const pool = poolModule as Pool;
const need = <F,>(f: F | undefined, name: string): F => {
  assert.equal(typeof f, 'function', `engine/system/pool.ts has no ${name}`);
  return f as F;
};
const joinOdds = (depth: number, keep: number) => need(pool.joinOdds, 'joinOdds')(depth, keep);
const joinersOf = (chains: readonly poolModule.Chain[], roster: readonly string[], ctx: Partial<poolModule.PoolContext> & { offices: Record<string, string> }, keep: number, day = DAY) =>
  need(pool.joiners, 'joiners')(chains, roster.map((key) => ({ key })), { boards: {}, characters: {}, lockouts: [], ...ctx }, keep, day);

const DAY = '2026-11-04';
const T = 'thread-T';
const LEAST = 1e-9;
const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-9, `${what}: ${got}, not ${want}`);
const chain = (act: string, depth: number, o: Partial<poolModule.Chain> = {}): poolModule.Chain => ({ act, thread: T, depth, authors: ['fangame', 'ontopic', 'x', 'y'].slice(0, Math.max(depth, 1)), reaim: null, ...o });
const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
const staffOf = (cs: readonly poolModule.Candidate[]) => cs.map((c) => c.staff).sort();
const joined = (staff: string, thread: string, act: string, office = 'member') => ({ staff, office, trigger: 'chain', thread, quoting: act, act, subject: null, mustSpin: false });

// ---- joinOdds and the strength ----

test('CHAIN_STRENGTH is 5', () => {
  assert.equal(pool.CHAIN_STRENGTH, 5);
});

test('joinOdds is 0 below depth 2', () => {
  for (const keep of [0, 0.5, 0.9]) for (const depth of [-1, 0, 1]) assert.equal(joinOdds(depth, keep), 0, `depth ${depth}, keep ${keep}`);
});

test('joinOdds is 0 at any depth with keep 1', () => {
  for (const depth of [2, 3, 5, 12]) assert.equal(joinOdds(depth, 1), 0, `depth ${depth}`);
});

test('joinOdds is one less keepOdds of the depth below it: 0.5 at depth 2 and 0.75 at depth 3 with keep 0.5', () => {
  near(joinOdds(2, 0.5), 0.5, 'depth 2');
  near(joinOdds(3, 0.5), 0.75, 'depth 3');
  near(joinOdds(4, 0.5), 0.875, 'depth 4');
  near(joinOdds(12, 0.5), 1 - 0.5 ** 11, 'depth 12');
  near(joinOdds(3, 0.9), 1 - 0.9 ** 2, 'depth 3, keep 0.9');
  assert.equal(joinOdds(2, 0), 1, 'keep 0, depth 2');
  assert.equal(joinOdds(5, 0), 1, 'keep 0, depth 5');
});

// ---- joiners ----

const OFFICES = { fangame: 'member', ontopic: 'member', 'quality-control': 'member', 'a-mod': 'mod', 'a-boss': 'boss', 'a-benched': 'benched', 'a-waiting': 'waiting' };
const ROSTER = ['fangame', 'ontopic', 'quality-control', 'a-mod', 'a-boss', 'a-benched', 'a-waiting', 'not-in-offices'];

test('a deep chain pulls every persona that holds a posting office and is not among its authors, each once, quoting the chain\'s post', () => {
  const out = joinersOf([chain('A', 3, { authors: ['fangame', 'ontopic'] })], ROSTER, { offices: OFFICES }, LEAST);
  assert.deepEqual(staffOf(out), ['a-boss', 'a-mod', 'quality-control']);
  const byStaff = Object.fromEntries(out.map((c) => [c.staff, c]));
  assert.deepEqual(byStaff['quality-control'], joined('quality-control', T, 'A', 'member'));
  assert.deepEqual(byStaff['a-mod'], joined('a-mod', T, 'A', 'mod'));
  assert.deepEqual(byStaff['a-boss'], joined('a-boss', T, 'A', 'boss'));
});

test('a chain of depth 0 or 1 pulls no one', () => {
  assert.deepEqual(joinersOf([chain('A', 0)], ROSTER, { offices: OFFICES }, LEAST), []);
  assert.deepEqual(joinersOf([chain('A', 1, { authors: ['fangame'] })], ROSTER, { offices: OFFICES }, LEAST), []);
  assert.equal(staffOf(joinersOf([chain('A', 2, { authors: ['fangame', 'ontopic'] })], ROSTER, { offices: OFFICES }, LEAST)).length, 3, 'and depth 2 pulls');
});

test('with keep 1 nothing pulls, at any depth', () => {
  assert.deepEqual(joinersOf([chain('A', 3, { authors: ['fangame', 'ontopic'] }), chain('B', 12, { thread: 'other', authors: ['fangame'] })], ROSTER, { offices: OFFICES }, 1), []);
  assert.equal(staffOf(joinersOf([chain('A', 3, { authors: ['fangame', 'ontopic'] })], ROSTER, { offices: OFFICES }, LEAST)).length, 3, 'and it does with the least keep');
});

test('a thread on The System\'s board pulls no one', () => {
  const chains = [chain('A', 3, { authors: ['fangame', 'ontopic'] }), chain('B', 3, { thread: 'other', authors: ['fangame', 'ontopic'] })];
  const out = joinersOf(chains, ROSTER, { offices: OFFICES, systemThreads: new Set([T]) }, LEAST);
  assert.deepEqual([...new Set(out.map((c) => c.thread))], ['other']);
  assert.equal(out.length, 3);
});

test('a persona locked out of the thread is not pulled into it, and is pulled into another', () => {
  const chains = [chain('A', 3, { authors: ['fangame', 'ontopic'] }), chain('B', 3, { thread: 'other', authors: ['fangame', 'ontopic'] })];
  const ctx = { offices: OFFICES, characters: { 'quality-control': 'char-qc', 'a-mod': 'char-mod' }, lockouts: [{ staff: 'char-qc', thread: T }] };
  const out = joinersOf(chains, ROSTER, ctx, LEAST);
  assert.deepEqual(out.filter((c) => c.thread === T).map((c) => c.staff).sort(), ['a-boss', 'a-mod']);
  assert.deepEqual(out.filter((c) => c.thread === 'other').map((c) => c.staff).sort(), ['a-boss', 'a-mod', 'quality-control']);
});

test('a thread\'s deepest chain is the one that counts, and a tie goes to the lower act in code-unit order', () => {
  const deeper = joinersOf([chain('A', 2, { authors: ['fangame', 'ontopic'] }), chain('Z', 4, { authors: ['fangame', 'a-mod', 'a-boss', 'x'] })], ROSTER, { offices: OFFICES }, LEAST);
  assert.ok(deeper.every((c) => c.quoting === 'Z' && c.act === 'Z'), 'quotes the deepest');
  assert.deepEqual(staffOf(deeper), ['ontopic', 'quality-control'], 'and its authors are the ones left out');
  const tied = joinersOf([chain('b', 3, { authors: ['a-mod', 'a-boss'] }), chain('a', 3, { authors: ['fangame', 'ontopic'] })], ROSTER, { offices: OFFICES }, LEAST);
  assert.ok(tied.every((c) => c.quoting === 'a'), 'the lower act');
  assert.deepEqual(staffOf(tied), ['a-boss', 'a-mod', 'quality-control']);
  const upper = joinersOf([chain('B', 3, { authors: ['a-mod'] }), chain('a', 3, { authors: ['fangame'] })], ROSTER, { offices: OFFICES }, LEAST);
  assert.ok(upper.every((c) => c.quoting === 'B'), 'in code-unit order an upper-case B is before a lower-case a');
});

test('no persona gets two candidates for one thread, however many chains the thread has', () => {
  const out = joinersOf([chain('A', 3, { authors: ['fangame'] }), chain('B', 3, { authors: ['ontopic'] }), chain('C', 2, { authors: ['x'] })], ROSTER, { offices: OFFICES }, LEAST);
  assert.equal(new Set(out.map((c) => `${c.staff}|${c.thread}`)).size, out.length);
  assert.ok(out.length > 0);
});

test('each deep thread pulls on its own, one candidate a persona a thread', () => {
  const chains = [chain('A', 3, { thread: 't1', authors: ['fangame', 'ontopic'] }), chain('B', 3, { thread: 't2', authors: ['fangame', 'ontopic'] }), chain('C', 1, { thread: 't3', authors: ['fangame'] })];
  const out = joinersOf(chains, ['quality-control'], { offices: OFFICES }, LEAST);
  assert.deepEqual(out.map((c) => [c.thread, c.quoting]).sort(), [['t1', 'A'], ['t2', 'B']]);
});

test('the draw is the Spec\'s: a persona joins a thread when the seeded draw for the day, persona and thread is below joinOdds', () => {
  let joinedAt2 = 0;
  let joinedAt3 = 0;
  for (let i = 0; i < 60; i++) {
    const thread = `t-${i}`;
    const draw = poolModule.seededRng(`kayfabb-join:${DAY}:quality-control:${thread}`);
    const d = draw();
    for (const [depth, odds] of [[2, 0.5], [3, 0.75]] as const) {
      const out = joinersOf([chain('A', depth, { thread, authors: ['fangame', 'ontopic', 'x'] })], ['quality-control'], { offices: OFFICES }, 0.5);
      assert.equal(out.length, d < odds ? 1 : 0, `thread ${thread}, depth ${depth}, draw ${d}`);
      if (out.length) { if (depth === 2) joinedAt2++; else joinedAt3++; }
    }
  }
  assert.ok(joinedAt2 > 10 && joinedAt2 < 50, `depth 2 joined ${joinedAt2} of 60`);
  assert.ok(joinedAt3 >= joinedAt2, 'a deeper chain pulls at least as often');
});

test('the draw does not depend on the other personas, the other chains or the order of either', () => {
  const chains = [chain('A', 2, { authors: ['fangame', 'ontopic'] }), chain('B', 3, { thread: 'other', authors: ['fangame', 'ontopic', 'x'] })];
  for (const day of days(30)) {
    const alone = joinersOf([chains[0]!], ['quality-control'], { offices: OFFICES }, 0.5, day).some((c) => c.thread === T);
    const among = joinersOf([...chains].reverse(), [...ROSTER].reverse(), { offices: OFFICES }, 0.5, day).some((c) => c.staff === 'quality-control' && c.thread === T);
    assert.equal(among, alone, day);
    assert.equal(alone, poolModule.seededRng(`kayfabb-join:${day}:quality-control:${T}`)() < 0.5, `${day}: the draw`);
  }
});

test('different days pull differently: the same persona joins on some days and not on others', () => {
  const seen = new Set(days(40).map((day) => joinersOf([chain('A', 2, { authors: ['fangame', 'ontopic'] })], ['quality-control'], { offices: OFFICES }, 0.5, day).length));
  assert.deepEqual([...seen].sort(), [0, 1]);
});

test('joiners changes nothing it is given', () => {
  const chains = Object.freeze([Object.freeze(chain('A', 3, { authors: Object.freeze(['fangame', 'ontopic']) as unknown as string[] }))]);
  const roster = Object.freeze(ROSTER.map((key) => Object.freeze({ key })));
  const ctx = Object.freeze({ offices: Object.freeze({ ...OFFICES }), boards: Object.freeze({}), characters: Object.freeze({}), lockouts: Object.freeze([]), systemThreads: new Set<string>() });
  const out = need(pool.joiners, 'joiners')(chains, roster, ctx as never, LEAST, DAY);
  assert.equal(out.length, 3);
});

// ---- pick ----

const settingsWith = (chainStrength: number | undefined, hotOnBeat: number) =>
  ({ strengths: { ...poolModule.DEFAULT_STRENGTHS, hotOnBeat, ...(chainStrength === undefined ? {} : { chain: chainStrength }) }, holdback: 0 }) as unknown as Parameters<typeof poolModule.pick>[5];
const cand = (staff: string, trigger: string): poolModule.Candidate => ({ staff, office: 'member', trigger: trigger as never, thread: `t-${staff}`, quoting: 'A', act: 'A', subject: null, mustSpin: false });
/** The one post of the day, between a chain candidate and a hotOnBeat candidate, when hotOnBeat is `hot` and the settings give the chain `chainStrength` (or none). */
const winner = (chainStrength: number | undefined, hot: number) => poolModule.pick([cand('chainer', 'chain'), cand('rival', 'hotOnBeat')], {}, 1, 0, poolModule.dayRng(DAY), settingsWith(chainStrength, hot)).picks.map((p) => p.staff);

test('[holds] pick scores a chain candidate with pool.strengths.chain when the settings give it', () => {
  assert.deepEqual(winner(7, 6), ['chainer'], 'chain 7 over a rival of 6');
  assert.deepEqual(winner(3, 4), ['rival'], 'a rival of 4 over chain 3');
  assert.deepEqual(winner(9, 8), ['chainer'], 'chain 9 over a rival of 8');
  assert.deepEqual(winner(3, 2), ['chainer'], 'chain 3 over a rival of 2');
});

test('pick scores a chain candidate with CHAIN_STRENGTH when the settings do not give a strength', () => {
  assert.equal(pool.CHAIN_STRENGTH, 5);
  assert.deepEqual(winner(undefined, 4), ['chainer'], 'the default 5 over a rival of 4');
  assert.deepEqual(winner(undefined, 6), ['rival'], 'a rival of 6 over the default 5');
});

test('[holds] a chain pick keeps its thread, its quoted post and its trigger', () => {
  const picked = poolModule.pick([cand('chainer', 'chain')], {}, 1, 0, poolModule.dayRng(DAY), settingsWith(undefined, 2)).picks;
  assert.equal(picked.length, 1);
  assert.equal(picked[0]!.trigger, 'chain');
  assert.equal(picked[0]!.thread, 't-chainer');
  assert.equal(picked[0]!.quoting, 'A');
});

// ---- the prompt ----

const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
const frame = { premise: 'OFFICE-PREMISE-MEMBER', answerRules: 'OFFICE-ANSWER-RULES' };
const promptBase = {
  premise: 'POOL-PREMISE-LINE',
  persona: { selfPrompt: 'SELF-PROMPT-LINE', officeLines: {} },
  office: 'member',
  offices: { boss: frame, mod: frame, member: frame },
  pronouns: she,
  career: { led: [], offices: [] },
  memory: null,
  notes: [],
  title: 'A thread',
  read: null,
  now: Date.parse('2026-11-04T17:37:00Z'),
  see: { now: Date.parse('2026-11-04T17:37:00Z'), seen: () => null },
  diary: [],
  looseEnds: [],
  takesACard: 'TAKES-A-CARD-LINE',
  points: null,
  offeredCards: [],
  startThread: false,
  spinning: false,
  limits: { readMost: 40_000, postMaxLength: 2000, titleMaxLength: 100 },
};
const prompted = (trigger: string) => chatterPrompt({ ...promptBase, trigger } as unknown as ChatterInput).system;

test('chatterPrompt with trigger chain says the staff have been going back and forth and the persona has not been part of it', () => {
  const system = prompted('chain');
  assert.ok(system.includes('Why you are posting: the staff have been going back and forth in this thread for a while, and you have not been part of it.'), system);
});

test('[holds] the other triggers keep their reasons', () => {
  assert.ok(prompted('named').includes('Why you are posting: a post named you.'));
  assert.ok(prompted('hotOnBeat').includes('Why you are posting: a thread on one of your beats is among the hottest today.'));
});

// ---- the setting ----

// The settings are the engine's own and are written out here: an acceptance test under engine/ may not import an instance (tools/check-engine-boundary.mjs), and reaches only its task's
// boundary, so the settings below are a literal with none of Divided World's content (the one engine/rules/first-members.acceptance.test.ts writes out). Like Divided World's, they set no strengths.chain.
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

type Settings = Parameters<typeof settingsProblems>[0];
const instance = { settings: settings as unknown as Settings };
function withChain(value: unknown): Settings {
  const strengths: Record<string, unknown> = { ...instance.settings.pool.strengths };
  if (value !== undefined) strengths.chain = value;
  return { ...instance.settings, pool: { ...instance.settings.pool, strengths } } as unknown as Settings;
}
const about = (problems: string[]) => problems.filter((p) => p.includes('strengths.chain'));

test('[holds] the instance\'s own settings, which do not set strengths.chain, raise no problem', () => {
  assert.equal('chain' in instance.settings.pool.strengths, false);
  assert.deepEqual(settingsProblems(instance.settings), []);
  assert.deepEqual(settingsProblems(withChain(undefined)), []);
});

test('strengths.chain 3 is no problem; 0 and 1.5 are one problem each, naming strengths.chain', () => {
  assert.deepEqual(settingsProblems(withChain(3)), [], 'chain 3');
  for (const bad of [0, 1.5]) {
    const problems = settingsProblems(withChain(bad));
    assert.equal(problems.length, 1, `chain ${bad}: ${problems.join('\n') || 'no problem'}`);
    assert.equal(about(problems).length, 1, `chain ${bad}: ${problems.join('\n')}`);
  }
});

test('strengths.chain of 1 and of a larger whole number are no problem', () => {
  for (const ok of [1, 5, 12]) assert.deepEqual(settingsProblems(withChain(ok)), [], String(ok));
});

test('[holds] a strengths key that is no trigger is still one problem naming it', () => {
  const strengths = { ...instance.settings.pool.strengths, nonsense: 3 };
  const problems = settingsProblems({ ...instance.settings, pool: { ...instance.settings.pool, strengths } } as unknown as Settings);
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes('nonsense'));
});

test('[holds] a pool whose strengths lack a trigger other than chain is still a problem', () => {
  const strengths: Record<string, unknown> = { ...instance.settings.pool.strengths };
  delete strengths.named;
  const problems = settingsProblems({ ...instance.settings, pool: { ...instance.settings.pool, strengths } } as unknown as Settings);
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.ok(problems[0]!.includes('strengths.named'));
});
